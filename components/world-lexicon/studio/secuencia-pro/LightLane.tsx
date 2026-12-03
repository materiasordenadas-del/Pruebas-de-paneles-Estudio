"use client";

import { useMemo, useRef, useState, type PointerEvent } from 'react';
import {
  LIGHT_LIMITS,
  lightAtmosphereColors,
  sampleLight,
  type LightEnvelopePoint,
  type SceneLight,
} from '@/features/story-studio/light';
import { cueEnd, type Cue } from '@/features/story-studio/model';
import {
  findNearestLightPoint,
  lightCurve,
  lightEnvelopePoints,
  normalizeLightEnvelope,
  pickLightChannelAt,
  shiftLightEnvelope,
  upsertLightEnvelopePoint,
} from '@/features/story-studio/secuencia-pro';
import styles from './SecuenciaPro.module.css';

type LightCue = Extract<Cue, { kind: 'light' }>;
type Channel = 'sol' | 'luna';

const W = 1000;
const H = 58;
const PAD = 6;
const MAX = LIGHT_LIMITS.sol[1];
const EDGE_GUARD_PX = 8;
const yAt = (v: number) => PAD + (1 - Math.max(0, Math.min(MAX, v)) / MAX) * (H - PAD * 2);
const easingShort = { linear: 'Lineal', easeIn: 'Entra', easeOut: 'Sale', easeInOut: 'Suave' } as const;

type DragState =
  | {
      mode: 'point';
      pointer: number;
      channel: Channel;
      index: number;
      points: LightEnvelopePoint[];
      moved: boolean;
      startX: number;
      startY: number;
    }
  | {
      mode: 'pending-insert';
      pointer: number;
      channel: Channel;
      points: LightEnvelopePoint[];
      startX: number;
      startY: number;
      startAt: number;
    }
  | {
      mode: 'shift';
      pointer: number;
      channel: Channel;
      basePoints: LightEnvelopePoint[];
      points: LightEnvelopePoint[];
      startY: number;
      startVal: number;
      moved: boolean;
    };

function sampleCurvePoint(curve: readonly (SceneLight & { t: number })[], u: number): { sol: number; luna: number } {
  if (!curve.length) return { sol: 0, luna: 0 };
  const clamped = Math.max(0, Math.min(1, u));
  const scaled = clamped * (curve.length - 1);
  const lo = Math.floor(scaled);
  const hi = Math.min(curve.length - 1, lo + 1);
  const frac = scaled - lo;
  return {
    sol: curve[lo].sol + (curve[hi].sol - curve[lo].sol) * frac,
    luna: curve[lo].luna + (curve[hi].luna - curve[lo].luna) * frac,
  };
}

/**
 * Clip de la pista «Luz» con gradiente atmosférico, curvas multipunto para Sol y Luna
 * controlables igual que la pista de sonido (nodos directos en cualquier parte de la onda,
 * doble clic para añadir, clic derecho/Supr para eliminar, Shift+arrastrar para desplazar todo).
 */
export function LightLane({
  cue,
  cues,
  start,
  editable,
  onEnvelope,
  onPreviewLight,
}: {
  cue: LightCue;
  cues: readonly Cue[];
  start: SceneLight;
  editable: boolean;
  onEnvelope: (channel: Channel, points: LightEnvelopePoint[], startLight: SceneLight) => void;
  onPreviewLight?: (light: SceneLight | null) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const drag = useRef<DragState | null>(null);
  const [draft, setDraft] = useState<{ channel: Channel; points: LightEnvelopePoint[] } | null>(null);
  const [pinnedChannel, setPinnedChannel] = useState<Channel | null>(null);
  const [active, setActive] = useState<{ channel: Channel; index: number } | null>(null);
  const [hover, setHover] = useState<{ at: number; value: number; channel: Channel } | null>(null);

  const startLight = useMemo(() => sampleLight(cues, Math.max(0, cue.at - 0.001), start), [cues, cue.at, start]);
  const solPoints = useMemo(
    () => (draft?.channel === 'sol' ? draft.points : lightEnvelopePoints(cue, 'sol', startLight)),
    [cue, startLight, draft],
  );
  const lunaPoints = useMemo(
    () => (draft?.channel === 'luna' ? draft.points : lightEnvelopePoints(cue, 'luna', startLight)),
    [cue, startLight, draft],
  );

  const previewCues = useMemo(() => {
    if (!draft) return cues;
    const clean = normalizeLightEnvelope(draft.points);
    const endValue = clean[clean.length - 1].value;
    const envKey = draft.channel === 'sol' ? 'solEnvelope' : 'lunaEnvelope';
    const isDefaultTwoPoint =
      clean.length === 2 && Math.abs(clean[0].value - Math.round(startLight[draft.channel] * 100) / 100) < 0.005;
    return cues.map(c => {
      if (c.id !== cue.id || c.kind !== 'light') return c;
      const next: LightCue = {
        ...c,
        light: { ...c.light, [draft.channel]: endValue },
      };
      if (isDefaultTwoPoint) delete next[envKey];
      else next[envKey] = clean;
      return next;
    });
  }, [cues, cue.id, draft, startLight]);

  const target: SceneLight = {
    ...cue.light,
    sol: solPoints[solPoints.length - 1]?.value ?? cue.light.sol,
    luna: lunaPoints[lunaPoints.length - 1]?.value ?? cue.light.luna,
  };
  const curve = useMemo(() => lightCurve(previewCues, start, cue.at, cueEnd(cue), 64), [previewCues, start, cue]);
  const line = (k: Channel) => curve.map((p, i) => `${((i / (curve.length - 1)) * W).toFixed(1)},${yAt(p[k]).toFixed(1)}`).join(' ');
  const area = `0,${H} ${line('sol')} ${W},${H}`;

  const gradStart = useMemo(() => {
    const first = { ...startLight, sol: solPoints[0]?.value ?? startLight.sol, luna: lunaPoints[0]?.value ?? startLight.luna };
    return lightAtmosphereColors(first);
  }, [startLight, solPoints, lunaPoints]);
  const gradEnd = useMemo(() => lightAtmosphereColors(target), [target]);
  const rgb = (c: [number, number, number]) => `rgb(${c[0]}, ${c[1]}, ${c[2]})`;
  const isDarkAvg = ((solPoints[0]?.value ?? startLight.sol) + target.sol) * 0.5 < 0.35;

  const readCoords = (e: PointerEvent) => {
    const r = box.current!.getBoundingClientRect();
    const at = Math.max(0, Math.min(1, (e.clientX - r.left) / Math.max(1, r.width)));
    const val = (1 - (e.clientY - r.top - PAD) / Math.max(1, r.height - PAD * 2)) * MAX;
    return {
      at: Math.round(at * 1000) / 1000,
      value: Math.round(Math.min(MAX, Math.max(0, val)) * 100) / 100,
      width: r.width,
      height: r.height,
      localX: e.clientX - r.left,
    };
  };

  const commitEnvelope = (channel: Channel, next: LightEnvelopePoint[]) => {
    onEnvelope(channel, normalizeLightEnvelope(next), startLight);
  };

  const updatePoint = (list: LightEnvelopePoint[], index: number, at: number, value: number): LightEnvelopePoint[] => {
    const copy = list.map(p => ({ ...p }));
    if (index === 0) {
      copy[0] = { at: 0, value };
    } else if (index === copy.length - 1) {
      copy[index] = { at: 1, value };
    } else {
      const minAt = copy[index - 1].at + 0.015;
      const maxAt = copy[index + 1].at - 0.015;
      copy[index] = { at: Math.max(minAt, Math.min(maxAt, at)), value };
    }
    return copy;
  };

  const endDrag = (e: PointerEvent, commit: boolean) => {
    const d = drag.current;
    if (!d || d.pointer !== e.pointerId) return;
    e.stopPropagation();
    drag.current = null;
    setDraft(null);
    setActive(null);
    onPreviewLight?.(null);
    const r = box.current?.getBoundingClientRect();
    if (!r || e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) {
      setHover(null);
    }
    if (commit && d.mode !== 'pending-insert' && d.moved) {
      commitEnvelope(d.channel, d.points);
    }
  };

  const removePoint = (channel: Channel, index: number) => {
    const pts = channel === 'sol' ? solPoints : lunaPoints;
    if (!editable || index <= 0 || index >= pts.length - 1) return;
    commitEnvelope(channel, pts.filter((_, i) => i !== index));
  };

  const startPointDrag = (e: PointerEvent<HTMLButtonElement>, channel: Channel, index: number) => {
    if (!editable || e.button !== 0) return;
    e.stopPropagation();
    e.preventDefault();
    const pts = (channel === 'sol' ? solPoints : lunaPoints).map(p => ({ ...p }));
    drag.current = {
      mode: 'point',
      pointer: e.pointerId,
      channel,
      index,
      points: pts,
      moved: false,
      startX: e.clientX,
      startY: e.clientY,
    };
    setActive({ channel, index });
    setDraft({ channel, points: pts });
    onPreviewLight?.({ ...target, [channel]: pts[index]?.value ?? target[channel] });
    try {
      box.current?.setPointerCapture(e.pointerId);
    } catch {
      /* fallback en contenedor */
    }
  };

  const startWaveDrag = (e: PointerEvent<HTMLDivElement>) => {
    if (!editable || e.button !== 0 || !box.current) return;
    const el = e.target as HTMLElement;
    if (el.closest('button') || el.closest('[data-clip-drag="true"]')) return;
    const pos = readCoords(e);
    if (pos.localX <= EDGE_GUARD_PX || pos.localX >= pos.width - EDGE_GUARD_PX) return;

    e.stopPropagation();
    const hitTolAt = Math.max(0.025, 13 / Math.max(40, pos.width));
    const hitTolVal = Math.max(0.2, (13 / Math.max(24, pos.height)) * MAX);

    let channel: Channel;
    if (pinnedChannel) {
      channel = pinnedChannel;
    } else {
      const hitSol = findNearestLightPoint(solPoints, pos.at, pos.value, hitTolAt, hitTolVal);
      const hitLuna = findNearestLightPoint(lunaPoints, pos.at, pos.value, hitTolAt, hitTolVal);
      if (hitSol >= 0 && hitLuna < 0) channel = 'sol';
      else if (hitLuna >= 0 && hitSol < 0) channel = 'luna';
      else if (hitSol >= 0 && hitLuna >= 0) {
        const dSol = Math.hypot((solPoints[hitSol].at - pos.at) / hitTolAt, (solPoints[hitSol].value - pos.value) / hitTolVal);
        const dLuna = Math.hypot((lunaPoints[hitLuna].at - pos.at) / hitTolAt, (lunaPoints[hitLuna].value - pos.value) / hitTolVal);
        channel = dLuna < dSol ? 'luna' : 'sol';
      } else {
        const sampled = sampleCurvePoint(curve, pos.at);
        channel = pickLightChannelAt(sampled.sol, sampled.luna, pos.value, null);
      }
    }

    const startPts = (channel === 'sol' ? solPoints : lunaPoints).map(p => ({ ...p }));

    if (e.shiftKey) {
      drag.current = {
        mode: 'shift',
        pointer: e.pointerId,
        channel,
        basePoints: startPts,
        points: startPts,
        startY: e.clientY,
        startVal: pos.value,
        moved: false,
      };
      setDraft({ channel, points: startPts });
      try {
        box.current.setPointerCapture(e.pointerId);
      } catch {
        /* fallback */
      }
      return;
    }

    const hitIdx = findNearestLightPoint(startPts, pos.at, pos.value, hitTolAt, hitTolVal);
    if (hitIdx >= 0) {
      drag.current = {
        mode: 'point',
        pointer: e.pointerId,
        channel,
        index: hitIdx,
        points: startPts,
        moved: false,
        startX: e.clientX,
        startY: e.clientY,
      };
      setActive({ channel, index: hitIdx });
      setDraft({ channel, points: startPts });
      onPreviewLight?.({ ...target, [channel]: startPts[hitIdx]?.value ?? target[channel] });
    } else {
      drag.current = {
        mode: 'pending-insert',
        pointer: e.pointerId,
        channel,
        points: startPts,
        startX: e.clientX,
        startY: e.clientY,
        startAt: pos.at,
      };
      setHover({ at: pos.at, value: pos.value, channel });
    }

    try {
      box.current.setPointerCapture(e.pointerId);
    } catch {
      /* fallback */
    }
  };

  const activePoints = active ? (active.channel === 'sol' ? solPoints : lunaPoints) : null;
  const activePoint = active && activePoints ? activePoints[active.index] : null;
  const indicator = active && activePoint
    ? { at: activePoint.at, value: activePoint.value, channel: active.channel, dragging: true }
    : hover
      ? { at: hover.at, value: hover.value, channel: hover.channel, dragging: false }
      : null;

  const displayChannel: Channel = active?.channel ?? hover?.channel ?? pinnedChannel ?? 'sol';
  const fogPct = target.niebla !== undefined ? Math.round(target.niebla * 100) : null;

  return (
    <div
      ref={box}
      className={styles.lightLane}
      data-light-clip={cue.id}
      data-dark={isDarkAvg || undefined}
      data-dragging={active !== null || undefined}
      style={{
        background: `linear-gradient(90deg, ${rgb(gradStart.top)} 0%, ${rgb(gradStart.horizon)} 28%, ${rgb(gradEnd.horizon)} 72%, ${rgb(gradEnd.top)} 100%)`,
      }}
      onPointerDown={startWaveDrag}
      onMouseDown={e => {
        const el = e.target as HTMLElement;
        if (el.closest('button') || el.closest('[data-clip-drag="true"]') || !box.current) return;
        const r = box.current.getBoundingClientRect();
        const lx = e.clientX - r.left;
        if (lx > EDGE_GUARD_PX && lx < r.width - EDGE_GUARD_PX) e.stopPropagation();
      }}
      onPointerMove={e => {
        const d = drag.current;
        if (!box.current) return;
        const pos = readCoords(e);
        if (!d) {
          if (editable && pos.localX > EDGE_GUARD_PX && pos.localX < pos.width - EDGE_GUARD_PX) {
            const sampled = sampleCurvePoint(curve, pos.at);
            const ch = pickLightChannelAt(sampled.sol, sampled.luna, pos.value, pinnedChannel);
            setHover({ at: pos.at, value: ch === 'sol' ? sampled.sol : sampled.luna, channel: ch });
          } else {
            setHover(null);
          }
          return;
        }
        if (d.pointer !== e.pointerId) return;
        e.stopPropagation();

        if (d.mode === 'shift') {
          if (Math.abs(e.clientY - d.startY) >= 2) d.moved = true;
          d.points = shiftLightEnvelope(d.basePoints, pos.value - d.startVal);
          setDraft({ channel: d.channel, points: d.points });
          const nextSampled = sampleCurvePoint(curve, pos.at);
          const val = d.channel === 'sol' ? nextSampled.sol : nextSampled.luna;
          setHover({ at: pos.at, value: val, channel: d.channel });
          onPreviewLight?.({ ...target, [d.channel]: val });
          return;
        }

        if (d.mode === 'pending-insert') {
          if (Math.hypot(e.clientX - d.startX, e.clientY - d.startY) < 3) return;
          const inserted = upsertLightEnvelopePoint(d.points, d.startAt, pos.value);
          drag.current = {
            mode: 'point',
            pointer: d.pointer,
            channel: d.channel,
            index: inserted.index,
            points: inserted.points,
            moved: true,
            startX: d.startX,
            startY: d.startY,
          };
          setActive({ channel: d.channel, index: inserted.index });
          setDraft({ channel: d.channel, points: inserted.points });
          onPreviewLight?.({ ...target, [d.channel]: inserted.points[inserted.index]?.value ?? pos.value });
          return;
        }

        if (Math.hypot(e.clientX - d.startX, e.clientY - d.startY) >= 2) d.moved = true;
        d.points = updatePoint(d.points, d.index, pos.at, pos.value);
        setDraft({ channel: d.channel, points: d.points });
        onPreviewLight?.({ ...target, [d.channel]: d.points[d.index]?.value ?? pos.value });
      }}
      onPointerLeave={() => {
        if (!drag.current) setHover(null);
      }}
      onPointerUp={e => endDrag(e, true)}
      onPointerCancel={e => endDrag(e, false)}
      onLostPointerCapture={e => endDrag(e, false)}
      onDoubleClick={e => {
        if (!editable) return;
        const el = e.target as HTMLElement;
        if (el.closest('button') || el.closest('[data-clip-drag="true"]')) return;
        e.stopPropagation();
        const pos = readCoords(e as unknown as PointerEvent);
        const sampled = sampleCurvePoint(curve, pos.at);
        const ch = pickLightChannelAt(sampled.sol, sampled.luna, pos.value, pinnedChannel);
        const pts = ch === 'sol' ? solPoints : lunaPoints;
        if (pts.length >= 64) return;
        const inserted = upsertLightEnvelopePoint(pts, pos.at, pos.value);
        commitEnvelope(ch, inserted.points);
      }}
      title={`${cue.label} · Sol ${Math.round(target.sol * 100)} % · Luna ${Math.round(target.luna * 100)} %${fogPct !== null ? ` · Niebla ${fogPct} %` : ''} · Arrastra en cualquier parte de la curva para crear/mover nodos · Clic derecho en nodo intermedio lo elimina`}
    >
      <span className={styles.lightVeil} aria-hidden="true" />
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true">
        <line className={styles.lightGrid} x1="0" x2={W} y1={yAt(1)} y2={yAt(1)} />
        <polygon className={styles.sunArea} points={area} />
        <polyline
          className={styles.sunLine}
          data-active={displayChannel === 'sol' || undefined}
          points={line('sol')}
        />
        <polyline
          className={styles.moonLine}
          data-active={displayChannel === 'luna' || undefined}
          points={line('luna')}
        />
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
              className={styles.lightHoverThumb}
              data-channel={indicator.channel}
              style={{
                left: `clamp(12px, ${indicator.at * 100}%, calc(100% - 12px))`,
                top: `${(yAt(indicator.value) / H) * 100}%`,
              }}
              aria-hidden="true"
            />
          )}
          <span
            className={styles.laneLiveBadge}
            data-dragging={indicator.dragging || undefined}
            style={{ left: `clamp(44px, ${indicator.at * 100}%, calc(100% - 44px))` }}
          >
            {indicator.channel === 'sol' ? '☀ Sol' : '☾ Luna'} {Math.round(indicator.value * 100)}%
          </span>
        </>
      )}

      <div className={styles.lightHeader}>
        <span
          className={`${styles.lightLabel} ${styles.laneDragHandle}`}
          data-clip-drag="true"
          title="Arrastra desde aquí para mover el clip en el tiempo"
        >
          <i className={styles.gripDots} aria-hidden="true">⋮⋮</i>
          <span className={styles.laneTitleText}>{cue.label}</span>
          <em>{easingShort[cue.easing ?? 'easeInOut'] ?? 'Suave'}</em>
        </span>

        <div className={styles.lightChannels} role="group" aria-label="Canal de luz activo">
          <button
            type="button"
            className={styles.lightChannelBtn}
            data-channel="sol"
            aria-pressed={pinnedChannel === 'sol'}
            title="Fijar o alternar control sobre Sol al arrastrar en la onda"
            onPointerDown={e => e.stopPropagation()}
            onMouseDown={e => e.stopPropagation()}
            onClick={e => {
              e.stopPropagation();
              setPinnedChannel(prev => (prev === 'sol' ? null : 'sol'));
            }}
          >
            ☀ {Math.round(target.sol * 100)}%
          </button>
          <button
            type="button"
            className={styles.lightChannelBtn}
            data-channel="luna"
            aria-pressed={pinnedChannel === 'luna'}
            title="Fijar o alternar control sobre Luna al arrastrar en la onda"
            onPointerDown={e => e.stopPropagation()}
            onMouseDown={e => e.stopPropagation()}
            onClick={e => {
              e.stopPropagation();
              setPinnedChannel(prev => (prev === 'luna' ? null : 'luna'));
            }}
          >
            ☾ {Math.round(target.luna * 100)}%
          </button>
        </div>
      </div>

      {editable &&
        (['sol', 'luna'] as const).map(ch => {
          const pts = ch === 'sol' ? solPoints : lunaPoints;
          const isChannelFocused = displayChannel === ch;
          return pts.map((pt, i) => {
            const isEndpoint = i === 0 || i === pts.length - 1;
            const isNodeActive = active?.channel === ch && active?.index === i;
            return (
              <button
                key={`${ch}-${i}`}
                type="button"
                className={styles.lightPoint}
                data-channel={ch}
                data-endpoint={isEndpoint ? 'true' : undefined}
                data-active={isNodeActive || undefined}
                data-focused={isChannelFocused || undefined}
                style={{
                  left: `clamp(12px, ${pt.at * 100}%, calc(100% - 12px))`,
                  top: `${(yAt(pt.value) / H) * 100}%`,
                }}
                aria-label={`Nodo de ${ch === 'sol' ? 'Sol' : 'Luna'} ${i + 1}: ${Math.round(pt.value * 100)} % en ${Math.round(pt.at * 100)} %`}
                title={`${ch === 'sol' ? 'Sol' : 'Luna'} ${Math.round(pt.value * 100)} % (${Math.round(pt.at * 100)} %) · Arrastra${!isEndpoint ? ' · Clic derecho o Supr elimina' : ''}`}
                onPointerDown={e => startPointDrag(e, ch, i)}
                onMouseDown={e => e.stopPropagation()}
                onClick={e => e.stopPropagation()}
                onContextMenu={e => {
                  if (isEndpoint) return;
                  e.preventDefault();
                  e.stopPropagation();
                  removePoint(ch, i);
                }}
                onKeyDown={e => {
                  if ((e.key === 'Delete' || e.key === 'Backspace') && !isEndpoint) {
                    e.preventDefault();
                    e.stopPropagation();
                    removePoint(ch, i);
                    return;
                  }
                  const step = e.shiftKey ? 0.2 : 0.05;
                  const dv = e.key === 'ArrowUp' ? step : e.key === 'ArrowDown' ? -step : 0;
                  const dt = e.key === 'ArrowRight' ? 0.02 : e.key === 'ArrowLeft' ? -0.02 : 0;
                  if (!dv && !dt) return;
                  e.preventDefault();
                  e.stopPropagation();
                  const next = updatePoint(pts, i, pt.at + dt, Math.max(0, Math.min(MAX, pt.value + dv)));
                  commitEnvelope(ch, next);
                }}
              />
            );
          });
        })}
    </div>
  );
}
