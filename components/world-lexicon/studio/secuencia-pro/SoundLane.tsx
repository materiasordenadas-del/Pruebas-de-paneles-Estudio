"use client";

import { useEffect, useMemo, useRef, useState, type PointerEvent } from 'react';
import {
  buildSoundWaveformPath,
  fallbackWaveformPeaks,
  getCachedWaveformPeaks,
  loadWaveformPeaks,
  sampleEnvelopeAt,
  type SoundEnvelopePoint,
} from '@/features/story-studio/audio-waveform';
import type { Cue } from '@/features/story-studio/model';
import {
  dbLabel,
  findNearestSoundPoint,
  normalizeSoundEnvelope,
  shiftSoundEnvelope,
  soundEnvelopePoints,
  upsertSoundEnvelopePoint,
} from '@/features/story-studio/secuencia-pro';
import styles from './SecuenciaPro.module.css';

type SoundCue = Extract<Cue, { kind: 'sound' }>;

const W = 1000;
const H = 50;
const PAD = 5;
const MAX_VOL = 1.5;
const EDGE_GUARD_PX = 8;

const yForVol = (v: number) => PAD + (1 - Math.max(0, Math.min(MAX_VOL, v)) / MAX_VOL) * (H - PAD * 2);

type DragState =
  | {
      mode: 'point';
      pointer: number;
      index: number;
      points: SoundEnvelopePoint[];
      moved: boolean;
      startX: number;
      startY: number;
    }
  | {
      mode: 'pending-insert';
      pointer: number;
      points: SoundEnvelopePoint[];
      startX: number;
      startY: number;
      startAt: number;
    }
  | {
      mode: 'shift';
      pointer: number;
      basePoints: SoundEnvelopePoint[];
      points: SoundEnvelopePoint[];
      startY: number;
      startVol: number;
      moved: boolean;
    };

/**
 * Clip de sonido con forma de onda real decodificada (y respaldo determinista instantáneo)
 * modulada en altura por el volumen base y su curva multipunto (0–150 %).
 * - Arrastrar arriba/abajo en cualquier parte de la onda: crea/mueve un nodo en ese punto (Shift+arrastrar mueve toda la curva).
 * - Arrastrar un nodo existente: ajusta ganancia relativa (0–150 %) y posición sin bloquear el estiramiento de bordes.
 * - Arrastrar desde la etiqueta superior izquierda: mueve el clip en el tiempo.
 * - Clic derecho en nodo intermedio o Supr/Retroceso: elimina el nodo.
 */
export function SoundLane({
  cue,
  editable,
  onEnvelope,
}: {
  cue: SoundCue;
  editable: boolean;
  onVolume: (v: number) => void;
  onEnvelope: (points: SoundEnvelopePoint[]) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const drag = useRef<DragState | null>(null);
  const [draft, setDraft] = useState<SoundEnvelopePoint[] | null>(null);
  const [activeIdx, setActiveIdx] = useState<number | null>(null);
  const [hover, setHover] = useState<{ at: number; volume: number } | null>(null);
  const [peaks, setPeaks] = useState<ArrayLike<number>>(
    () => getCachedWaveformPeaks(cue.audioUrl) ?? fallbackWaveformPeaks(cue.audioUrl),
  );

  useEffect(() => {
    const cached = getCachedWaveformPeaks(cue.audioUrl);
    if (cached) {
      setPeaks(cached);
      return;
    }
    setPeaks(fallbackWaveformPeaks(cue.audioUrl));
    let alive = true;
    void loadWaveformPeaks(cue.audioUrl).then(decoded => {
      if (alive) setPeaks(decoded);
    });
    return () => {
      alive = false;
    };
  }, [cue.audioUrl]);

  const points = draft ?? soundEnvelopePoints(cue);
  const avgEnv = points.reduce((sum, p) => sum + p.volume, 0) / Math.max(1, points.length);
  const activePoint = activeIdx !== null ? points[activeIdx] : null;
  const effectiveVolume = activePoint ? cue.volume * activePoint.volume : cue.volume * avgEnv;

  const wavePath = useMemo(
    () => buildSoundWaveformPath(peaks, points, cue.volume, W, H, PAD),
    [peaks, points, cue.volume],
  );

  const envelopeLine = useMemo(
    () => points.map(p => `${(p.at * W).toFixed(1)},${yForVol(p.volume).toFixed(1)}`).join(' '),
    [points],
  );

  const readCoords = (e: PointerEvent) => {
    const r = box.current!.getBoundingClientRect();
    const at = Math.max(0, Math.min(1, (e.clientX - r.left) / Math.max(1, r.width)));
    const vol = (1 - (e.clientY - r.top - PAD) / Math.max(1, r.height - PAD * 2)) * MAX_VOL;
    return {
      at: Math.round(at * 1000) / 1000,
      volume: Math.round(Math.max(0, Math.min(MAX_VOL, vol)) * 100) / 100,
      width: r.width,
      height: r.height,
      localX: e.clientX - r.left,
    };
  };

  const commitEnvelope = (next: SoundEnvelopePoint[]) => {
    onEnvelope(normalizeSoundEnvelope(next));
  };

  const updatePoint = (list: SoundEnvelopePoint[], index: number, at: number, volume: number): SoundEnvelopePoint[] => {
    const copy = list.map(p => ({ ...p }));
    if (index === 0) {
      copy[0] = { at: 0, volume };
    } else if (index === copy.length - 1) {
      copy[index] = { at: 1, volume };
    } else {
      const minAt = copy[index - 1].at + 0.015;
      const maxAt = copy[index + 1].at - 0.015;
      copy[index] = { at: Math.max(minAt, Math.min(maxAt, at)), volume };
    }
    return copy;
  };

  const endDrag = (e: PointerEvent, commit: boolean) => {
    const d = drag.current;
    if (!d || d.pointer !== e.pointerId) return;
    e.stopPropagation();
    drag.current = null;
    setDraft(null);
    setActiveIdx(null);
    const r = box.current?.getBoundingClientRect();
    if (!r || e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) {
      setHover(null);
    }
    if (commit && d.mode !== 'pending-insert' && d.moved) {
      commitEnvelope(d.points);
    }
  };

  const removePoint = (index: number) => {
    if (!editable || index <= 0 || index >= points.length - 1) return;
    commitEnvelope(points.filter((_, i) => i !== index));
  };

  const startPointDrag = (e: PointerEvent<HTMLButtonElement>, index: number) => {
    if (!editable || e.button !== 0) return;
    e.stopPropagation();
    e.preventDefault();
    const startPts = points.map(p => ({ ...p }));
    drag.current = {
      mode: 'point',
      pointer: e.pointerId,
      index,
      points: startPts,
      moved: false,
      startX: e.clientX,
      startY: e.clientY,
    };
    setActiveIdx(index);
    setDraft(startPts);
    try {
      box.current?.setPointerCapture(e.pointerId);
    } catch {
      /* el puntero sigue en eventos del carril */
    }
  };

  const startWaveDrag = (e: PointerEvent<HTMLDivElement>) => {
    if (!editable || e.button !== 0 || !box.current) return;
    const target = e.target as HTMLElement;
    if (target.closest('button') || target.closest('[data-clip-drag="true"]')) return;
    const pos = readCoords(e);
    if (pos.localX <= EDGE_GUARD_PX || pos.localX >= pos.width - EDGE_GUARD_PX) return;

    e.stopPropagation();
    const startPts = points.map(p => ({ ...p }));

    if (e.shiftKey) {
      drag.current = {
        mode: 'shift',
        pointer: e.pointerId,
        basePoints: startPts,
        points: startPts,
        startY: e.clientY,
        startVol: pos.volume,
        moved: false,
      };
      setDraft(startPts);
      try {
        box.current.setPointerCapture(e.pointerId);
      } catch {
        /* fallback */
      }
      return;
    }

    const hitIdx = findNearestSoundPoint(
      startPts,
      pos.at,
      pos.volume,
      Math.max(0.025, 13 / Math.max(40, pos.width)),
      Math.max(0.2, (13 / Math.max(24, pos.height)) * MAX_VOL),
    );

    if (hitIdx >= 0) {
      drag.current = {
        mode: 'point',
        pointer: e.pointerId,
        index: hitIdx,
        points: startPts,
        moved: false,
        startX: e.clientX,
        startY: e.clientY,
      };
      setActiveIdx(hitIdx);
      setDraft(startPts);
    } else {
      drag.current = {
        mode: 'pending-insert',
        pointer: e.pointerId,
        points: startPts,
        startX: e.clientX,
        startY: e.clientY,
        startAt: pos.at,
      };
    }

    try {
      box.current.setPointerCapture(e.pointerId);
    } catch {
      /* fallback */
    }
  };

  const indicator = activePoint
    ? { at: activePoint.at, volume: activePoint.volume, dragging: true }
    : hover
      ? { at: hover.at, volume: hover.volume, dragging: false }
      : null;

  return (
    <div
      ref={box}
      className={styles.soundLane}
      data-sound-clip={cue.id}
      data-dragging={activeIdx !== null || undefined}
      onPointerDown={startWaveDrag}
      onMouseDown={e => {
        const target = e.target as HTMLElement;
        if (target.closest('button') || target.closest('[data-clip-drag="true"]') || !box.current) return;
        const r = box.current.getBoundingClientRect();
        const lx = e.clientX - r.left;
        if (lx > EDGE_GUARD_PX && lx < r.width - EDGE_GUARD_PX) e.stopPropagation();
      }}
      onPointerMove={e => {
        const d = drag.current;
        const pos = readCoords(e);
        if (!d) {
          if (editable && pos.localX > EDGE_GUARD_PX && pos.localX < pos.width - EDGE_GUARD_PX) {
            const curveVol = sampleEnvelopeAt(points, pos.at, 1);
            setHover({ at: pos.at, volume: curveVol });
          } else {
            setHover(null);
          }
          return;
        }
        if (d.pointer !== e.pointerId) return;
        e.stopPropagation();

        if (d.mode === 'shift') {
          if (Math.abs(e.clientY - d.startY) >= 2) d.moved = true;
          d.points = shiftSoundEnvelope(d.basePoints, pos.volume - d.startVol);
          setDraft(d.points);
          setHover({ at: pos.at, volume: sampleEnvelopeAt(d.points, pos.at, 1) });
          return;
        }

        if (d.mode === 'pending-insert') {
          if (Math.hypot(e.clientX - d.startX, e.clientY - d.startY) < 3) return;
          const inserted = upsertSoundEnvelopePoint(d.points, d.startAt, pos.volume);
          drag.current = {
            mode: 'point',
            pointer: d.pointer,
            index: inserted.index,
            points: inserted.points,
            moved: true,
            startX: d.startX,
            startY: d.startY,
          };
          setActiveIdx(inserted.index);
          setDraft(inserted.points);
          return;
        }

        if (Math.hypot(e.clientX - d.startX, e.clientY - d.startY) >= 2) d.moved = true;
        d.points = updatePoint(d.points, d.index, pos.at, pos.volume);
        setDraft(d.points);
      }}
      onPointerLeave={() => {
        if (!drag.current) setHover(null);
      }}
      onPointerUp={e => endDrag(e, true)}
      onPointerCancel={e => endDrag(e, false)}
      onLostPointerCapture={e => endDrag(e, false)}
      onDoubleClick={e => {
        if (!editable) return;
        const target = e.target as HTMLElement;
        if (target.closest('button') || target.closest('[data-clip-drag="true"]')) return;
        e.stopPropagation();
        if (points.length >= 64) return;
        const pos = readCoords(e as unknown as PointerEvent);
        const inserted = upsertSoundEnvelopePoint(points, pos.at, pos.volume);
        onEnvelope(inserted.points);
      }}
      title={`${cue.label} · ${Math.round(effectiveVolume * 100)} % (${dbLabel(effectiveVolume)}) · Arrastra arriba/abajo en cualquier parte de la onda · Shift+arrastrar mueve todo · Clic derecho: fades y ganancia`}
    >
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true">
        <line className={styles.soundBaseline} x1="0" x2={W} y1={yForVol(1)} y2={yForVol(1)} />
        <path className={styles.soundWavePath} d={wavePath} />
        <polyline className={styles.soundEnvelopeLine} points={envelopeLine} />
      </svg>

      {editable && indicator && (
        <>
          <span
            className={styles.waveGuideX}
            style={{ left: `clamp(10px, ${indicator.at * 100}%, calc(100% - 10px))` }}
            aria-hidden="true"
          />
          {!activePoint && (
            <span
              className={styles.soundHoverThumb}
              style={{
                left: `clamp(12px, ${indicator.at * 100}%, calc(100% - 12px))`,
                top: `${(yForVol(indicator.volume) / H) * 100}%`,
              }}
              aria-hidden="true"
            />
          )}
          <span
            className={styles.laneLiveBadge}
            data-dragging={indicator.dragging || undefined}
            style={{ left: `clamp(44px, ${indicator.at * 100}%, calc(100% - 44px))` }}
          >
            {Math.round(indicator.volume * 100)}% · {dbLabel(cue.volume * indicator.volume)}
          </span>
        </>
      )}

      <span
        className={`${styles.soundLabel} ${styles.laneDragHandle}`}
        data-clip-drag="true"
        title="Arrastra desde aquí para mover el clip en el tiempo"
      >
        <i className={styles.gripDots} aria-hidden="true">⋮⋮</i>
        {cue.label}
        <em>
          {Math.round(effectiveVolume * 100)} % · {dbLabel(effectiveVolume)}
        </em>
      </span>

      {editable &&
        points.map((pt, i) => (
          <button
            key={i}
            type="button"
            className={styles.soundPoint}
            data-endpoint={i === 0 || i === points.length - 1 ? 'true' : undefined}
            data-active={activeIdx === i || undefined}
            style={{
              left: `clamp(12px, ${pt.at * 100}%, calc(100% - 12px))`,
              top: `${(yForVol(pt.volume) / H) * 100}%`,
            }}
            aria-label={`Nodo de volumen ${i + 1}: ${Math.round(pt.volume * 100)} % en ${Math.round(pt.at * 100)} %`}
            title={`Curva ${Math.round(pt.volume * 100)} % · Final ${Math.round(cue.volume * pt.volume * 100)} % (${dbLabel(cue.volume * pt.volume)}) · Arrastra${i > 0 && i < points.length - 1 ? ' · Clic derecho o Supr elimina' : ''}`}
            onPointerDown={e => startPointDrag(e, i)}
            onMouseDown={e => e.stopPropagation()}
            onClick={e => e.stopPropagation()}
            onContextMenu={e => {
              if (i <= 0 || i >= points.length - 1) return;
              e.preventDefault();
              e.stopPropagation();
              removePoint(i);
            }}
            onKeyDown={e => {
              if ((e.key === 'Delete' || e.key === 'Backspace') && i > 0 && i < points.length - 1) {
                e.preventDefault();
                e.stopPropagation();
                removePoint(i);
                return;
              }
              const step = e.shiftKey ? 0.15 : 0.05;
              const dv = e.key === 'ArrowUp' ? step : e.key === 'ArrowDown' ? -step : 0;
              const dt = e.key === 'ArrowRight' ? 0.02 : e.key === 'ArrowLeft' ? -0.02 : 0;
              if (!dv && !dt) return;
              e.preventDefault();
              e.stopPropagation();
              const next = updatePoint(points, i, pt.at + dt, Math.max(0, Math.min(MAX_VOL, pt.volume + dv)));
              commitEnvelope(next);
            }}
          />
        ))}
    </div>
  );
}
