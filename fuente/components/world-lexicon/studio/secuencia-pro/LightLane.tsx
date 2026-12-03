"use client";

import { useMemo, useRef, useState, type PointerEvent } from 'react';
import { LIGHT_LIMITS, type SceneLight } from '@/features/story-studio/light';
import { cueEnd, type Cue } from '@/features/story-studio/model';
import { lightCurve } from '@/features/story-studio/secuencia-pro';
import styles from './SecuenciaPro.module.css';

type LightCue = Extract<Cue, { kind: 'light' }>;
const W = 1000, H = 64, PAD = 6;
const MAX = LIGHT_LIMITS.sol[1];
const yAt = (v: number) => PAD + (1 - v / MAX) * (H - PAD * 2);
const easingShort = { linear: 'Lineal', easeIn: 'Entra', easeOut: 'Sale', easeInOut: 'Suave' } as const;

/**
 * Clip de la pista «Luz» dibujado como dos curvas (sol y luna). Los dos puntos del final son la clave: arrástralos
 * arriba o abajo para cambiar la intensidad a la que llega la transición. El cuerpo del clip se sigue moviendo y
 * estirando como cualquier otro clip (empieza antes, dura más).
 */
export function LightLane({ cue, cues, start, editable, onTarget }: {
  cue: LightCue;
  cues: readonly Cue[];
  start: SceneLight;
  editable: boolean;
  onTarget: (patch: Partial<SceneLight>) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const drag = useRef<{ pointer: number; channel: 'sol' | 'luna'; value: number } | null>(null);
  const [draft, setDraft] = useState<Partial<SceneLight> | null>(null);
  const preview = useMemo(
    () => draft ? cues.map(c => c.id === cue.id && c.kind === 'light' ? { ...c, light: { ...c.light, ...draft } } : c) : cues,
    [cues, cue.id, draft],
  );
  const target = { ...cue.light, ...draft };
  const curve = useMemo(() => lightCurve(preview, start, cue.at, cueEnd(cue), 64), [preview, start, cue]);
  const line = (k: 'sol' | 'luna') => curve.map((p, i) => `${(i / (curve.length - 1)) * W},${yAt(p[k])}`).join(' ');
  const area = `0,${H} ${line('sol')} ${W},${H}`;

  const read = (e: PointerEvent) => {
    const r = box.current!.getBoundingClientRect();
    const v = (1 - ((e.clientY - r.top) / r.height * H - PAD) / (H - PAD * 2)) * MAX;
    return Math.round(Math.min(MAX, Math.max(0, v)) * 100) / 100;
  };
  const begin = (e: PointerEvent<HTMLButtonElement>, channel: 'sol' | 'luna') => {
    if (!editable || e.button !== 0) return;
    e.stopPropagation();
    e.preventDefault();
    drag.current = { pointer: e.pointerId, channel, value: cue.light[channel] };
    try { box.current?.setPointerCapture(e.pointerId); } catch { /* puntero ya liberado: el arrastre sigue por eventos del carril */ }
  };
  const move = (e: PointerEvent) => {
    const d = drag.current;
    if (d?.pointer !== e.pointerId) return;
    e.stopPropagation();
    d.value = read(e);
    setDraft({ [d.channel]: d.value });
  };
  const end = (e: PointerEvent, commit: boolean) => {
    const d = drag.current;
    if (d?.pointer !== e.pointerId) return;
    e.stopPropagation();
    drag.current = null;
    setDraft(null);
    if (commit && d.value !== cue.light[d.channel]) onTarget({ [d.channel]: d.value });
  };

  return (
    <div
      ref={box}
      className={styles.lightLane}
      onPointerMove={move}
      onPointerUp={e => end(e, true)}
      onPointerCancel={e => end(e, false)}
      onLostPointerCapture={e => end(e, false)}
      title={`${cue.label} · Sol ${Math.round(target.sol * 100)} % · Luna ${Math.round(target.luna * 100)} % · clic derecho: curva, preajustes y duración`}
    >
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true">
        <line className={styles.lightGrid} x1="0" x2={W} y1={yAt(1)} y2={yAt(1)} />
        <polygon className={styles.sunArea} points={area} />
        <polyline className={styles.sunLine} points={line('sol')} />
        <polyline className={styles.moonLine} points={line('luna')} />
      </svg>
      <span className={styles.lightLabel}>{cue.label}<em>{easingShort[cue.easing ?? 'easeInOut'] ?? 'Suave'}</em></span>
      {editable && (['sol', 'luna'] as const).map(k => (
        <button
          key={k}
          type="button"
          className={styles.lightKey}
          data-channel={k}
          style={{ top: `${yAt(target[k]) / H * 100}%` }}
          aria-label={`${k === 'sol' ? 'Sol' : 'Luna'} al final: ${Math.round(target[k] * 100)} %`}
          title={`${k === 'sol' ? 'Sol' : 'Luna'} ${Math.round(target[k] * 100)} % · arrastra arriba/abajo · flechas ±5 %`}
          onPointerDown={e => begin(e, k)}
          onMouseDown={e => e.stopPropagation()}
          onClick={e => e.stopPropagation()}
          onKeyDown={e => {
            const step = e.shiftKey ? .2 : .05;
            const delta = e.key === 'ArrowUp' ? step : e.key === 'ArrowDown' ? -step : 0;
            if (!delta) return;
            e.preventDefault();
            e.stopPropagation();
            onTarget({ [k]: Math.min(MAX, Math.max(0, target[k] + delta)) });
          }}
        />
      ))}
    </div>
  );
}
