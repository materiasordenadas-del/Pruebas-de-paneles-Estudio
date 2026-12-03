import { useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import {
  GALLOP_MAX_POINTS, GALLOP_MAX_VOLUME, GALLOP_STRIDES_PER_CLIP, ROCINANTE_CONTACTS, gallopVolumeAt, type GallopPoint,
} from '@/SpanStories-Ciudades/engine/ColinaEsmeralda/gallop-audio-contract.js';
import type { Cue } from '@/features/story-studio/model';
import samples from './gallop-wave-peaks.json';
import styles from './StudioTimeline.module.css';

type ActorCue = Extract<Cue, { kind: 'actor' }>;
const CHART_WIDTH = 1000;
const CHART_HEIGHT = 48;
const POINT_GAP = 0.001;
const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));
const yAt = (volume: number) => 4 + (1 - volume / GALLOP_MAX_VOLUME) * (CHART_HEIGHT - 8);

function waveformBins(duration: number, clipDuration: number, loop: boolean) {
  const stride = (loop ? clipDuration : duration) / GALLOP_STRIDES_PER_CLIP;
  const bins = new Float32Array(CHART_WIDTH);
  if (!(stride > 0)) return bins;
  const strides = Math.ceil(duration / stride);
  if (strides > CHART_WIDTH) return bins.fill(Math.max(...samples.flatMap(sample => sample.peaks)));
  for (let step = 0; step < strides; step++) {
    for (const [phase, index] of ROCINANTE_CONTACTS) {
      const sample = samples[index], contact = (step + phase) * stride;
      sample.peaks.forEach((peak, i) => {
        const start = Math.floor((contact + i * sample.duration / sample.peaks.length) / duration * CHART_WIDTH);
        const end = Math.min(CHART_WIDTH, Math.ceil((contact + (i + 1) * sample.duration / sample.peaks.length) / duration * CHART_WIDTH));
        for (let x = start; x < end; x++) bins[x] = Math.max(bins[x], peak);
      });
    }
  }
  return bins;
}

function waveformPath(bins: Float32Array, points: GallopPoint[]) {
  const middle = CHART_HEIGHT / 2;
  const amplitudes = Array.from(bins, (peak, x) => Math.min(1, peak * gallopVolumeAt(points, x / (CHART_WIDTH - 1))) * 23);
  const top = amplitudes.map((peak, x) => `${x} ${(middle - peak).toFixed(1)}`);
  const bottom = amplitudes.map((peak, x) => `${x} ${(middle + peak).toFixed(1)}`).reverse();
  return `M ${top.concat(bottom).join(' L ')} Z`;
}

function movePoint(points: GallopPoint[], index: number, at: number, volume: number) {
  const left = points[index - 1], right = points[index + 1];
  const margin = left && right ? Math.min(POINT_GAP, (right.at - left.at) / 4) : 0;
  return points.map((point, i) => i !== index ? point : {
    at: left && right ? clamp(at, left.at + margin, right.at - margin) : point.at,
    volume: Math.round(clamp(volume, 0, GALLOP_MAX_VOLUME) * 100) / 100,
  });
}

export function GallopWaveform({ cue, editable, onChange }: {
  cue: ActorCue; editable: boolean; onChange: (points: GallopPoint[]) => void;
}) {
  const surface = useRef<HTMLDivElement>(null);
  const drag = useRef<{ pointer: number; index: number; points: GallopPoint[]; changed: boolean } | null>(null);
  const [draft, setDraft] = useState<GallopPoint[] | null>(null);
  const base = cue.gallopVolume ?? 1;
  const flat = useMemo(() => [{ at: 0, volume: base }, { at: 1, volume: base }], [base]);
  const points = draft ?? cue.gallopEnvelope ?? flat;
  const clipDuration = cue.behavior?.duration ?? cue.duration;
  const bins = useMemo(() => waveformBins(cue.duration, clipDuration, cue.loop === true), [cue.duration, clipDuration, cue.loop]);
  const path = useMemo(() => waveformPath(bins, points), [bins, points]);

  function readPosition(e: PointerEvent) {
    const rect = surface.current!.getBoundingClientRect();
    return {
      at: clamp((e.clientX - rect.left) / rect.width, 0, 1),
      volume: clamp(1 - ((e.clientY - rect.top) / rect.height * CHART_HEIGHT - 4) / (CHART_HEIGHT - 8), 0, 1) * GALLOP_MAX_VOLUME,
    };
  }

  function begin(e: PointerEvent, index?: number) {
    if (!editable || e.button !== 0 || !surface.current) return;
    e.stopPropagation();
    if (drag.current) return;
    let next = points;
    const inserted = index === undefined;
    if (index === undefined) {
      const { at, volume } = readPosition(e);
      index = points.findIndex(point => point.at > at);
      if (index < 1 || points.length >= GALLOP_MAX_POINTS ||
        at - points[index - 1].at < POINT_GAP || points[index].at - at < POINT_GAP) return;
      next = points.slice();
      next.splice(index, 0, { at, volume: Math.round(volume * 100) / 100 });
      setDraft(next);
    }
    drag.current = { pointer: e.pointerId, index, points: next, changed: inserted };
    surface.current.setPointerCapture(e.pointerId);
  }

  function move(e: PointerEvent) {
    const active = drag.current;
    if (active?.pointer !== e.pointerId) return;
    e.stopPropagation();
    const { at, volume } = readPosition(e);
    active.points = movePoint(active.points, active.index, at, volume);
    active.changed = true;
    setDraft(active.points);
  }

  function finish(e: PointerEvent, commit: boolean) {
    const active = drag.current;
    if (active?.pointer !== e.pointerId) return;
    e.stopPropagation();
    drag.current = null;
    setDraft(null);
    if (commit && active.changed) onChange(active.points);
  }

  function editWithKey(e: KeyboardEvent, index: number) {
    const point = points[index], step = e.shiftKey ? 0.1 : 0.01;
    const offsets = { ArrowUp: [0, step], ArrowDown: [0, -step], ArrowLeft: [-step, 0], ArrowRight: [step, 0] };
    const offset = offsets[e.key as keyof typeof offsets];
    if (offset) {
      e.preventDefault();
      e.stopPropagation();
      onChange(movePoint(points, index, point.at + offset[0], point.volume + offset[1]));
    } else if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault();
      e.stopPropagation();
      if (index > 0 && index < points.length - 1) onChange(points.filter((_, i) => i !== index));
    }
  }

  return (
    <div
      ref={surface}
      className={styles.gallopWaveform}
      role="group"
      aria-label={`Forma de onda del galope · ${cue.behavior?.name ?? ''}`}
      title="Clic para añadir un punto. Arrastra para ajustar tiempo e intensidad. Supr elimina el punto enfocado."
      onPointerDown={begin}
      onPointerMove={move}
      onPointerUp={e => finish(e, true)}
      onPointerCancel={e => finish(e, false)}
      onLostPointerCapture={e => finish(e, false)}
      onMouseDown={e => e.stopPropagation()}
      onClick={e => e.stopPropagation()}
      onContextMenu={e => { e.preventDefault(); e.stopPropagation(); }}
    >
      <svg viewBox={`0 0 ${CHART_WIDTH} ${CHART_HEIGHT}`} preserveAspectRatio="none" aria-hidden="true">
        <path className={styles.gallopPeaks} d={path} />
        <line className={styles.gallopBaseline} x1="0" x2={CHART_WIDTH} y1={yAt(1)} y2={yAt(1)} />
        <polyline className={styles.gallopEnvelope} points={points.map(p => `${p.at * CHART_WIDTH},${yAt(p.volume)}`).join(' ')} />
      </svg>
      {editable && points.map((point, index) => {
        const description = `${(cue.at + point.at * cue.duration).toFixed(2)} s · ${Math.round(point.volume * 100)} %`;
        return (
          <button
            type="button"
            key={index}
            className={styles.gallopPoint}
            aria-label={`Punto de volumen ${description}`}
            title={description}
            style={{ left: `clamp(5px, ${point.at * 100}%, calc(100% - 5px))`, top: `${yAt(point.volume) / CHART_HEIGHT * 100}%` }}
            onPointerDown={e => begin(e, index)}
            onKeyDown={e => editWithKey(e, index)}
            onContextMenu={e => {
              e.preventDefault();
              e.stopPropagation();
              if (index > 0 && index < points.length - 1) onChange(points.filter((_, i) => i !== index));
            }}
          />
        );
      })}
    </div>
  );
}
