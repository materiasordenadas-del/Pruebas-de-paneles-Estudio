"use client";

import { useRef, useState, type PointerEvent } from 'react';
import type { Cue } from '@/features/story-studio/model';
import { dbLabel } from '@/features/story-studio/secuencia-pro';
import styles from './SecuenciaPro.module.css';

type SoundCue = Extract<Cue, { kind: 'sound' }>;
const PAD = 6;

/**
 * Clip de sonido con su línea de volumen: arrastra la línea para subir o bajar (0–100 %, muestra dB).
 * Los bordes del clip alargan o acortan el sonido como siempre (el reproductor sigue la duración del clip).
 */
export function SoundLane({ cue, editable, onVolume }: { cue: SoundCue; editable: boolean; onVolume: (v: number) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const drag = useRef<{ pointer: number; value: number } | null>(null);
  const [draft, setDraft] = useState<number | null>(null);
  const volume = draft ?? cue.volume;

  const read = (e: PointerEvent) => {
    const r = box.current!.getBoundingClientRect();
    const v = 1 - (e.clientY - r.top - PAD) / Math.max(1, r.height - PAD * 2);
    return Math.round(Math.min(1, Math.max(0, v)) * 100) / 100;
  };
  const end = (e: PointerEvent, commit: boolean) => {
    const d = drag.current;
    if (d?.pointer !== e.pointerId) return;
    e.stopPropagation();
    drag.current = null;
    setDraft(null);
    if (commit && d.value !== cue.volume) onVolume(d.value);
  };

  return (
    <div
      ref={box}
      className={styles.soundLane}
      onPointerMove={e => {
        const d = drag.current;
        if (d?.pointer !== e.pointerId) return;
        e.stopPropagation();
        d.value = read(e);
        setDraft(d.value);
      }}
      onPointerUp={e => end(e, true)}
      onPointerCancel={e => end(e, false)}
      onLostPointerCapture={e => end(e, false)}
      title={`${cue.label} · ${Math.round(volume * 100)} % (${dbLabel(volume)}) · clic derecho: volumen, alargar, recortar`}
    >
      <span className={styles.soundBody} style={{ height: `calc(${volume * 100}% - ${PAD * volume * 2}px)` }} />
      <span className={styles.soundLabel}>{cue.label}<em>{Math.round(volume * 100)} % · {dbLabel(volume)}</em></span>
      {editable && (
        <button
          type="button"
          className={styles.volumeLine}
          style={{ bottom: `calc(${PAD}px + ${volume} * (100% - ${PAD * 2}px) - 5px)` }}
          aria-label={`Volumen ${Math.round(volume * 100)} %`}
          title="Arrastra para cambiar el volumen · flechas ±5 %"
          onPointerDown={e => {
            if (e.button !== 0) return;
            e.stopPropagation();
            e.preventDefault();
            drag.current = { pointer: e.pointerId, value: cue.volume };
            try { box.current?.setPointerCapture(e.pointerId); } catch { /* puntero ya liberado: el arrastre sigue por eventos del carril */ }
          }}
          onMouseDown={e => e.stopPropagation()}
          onClick={e => e.stopPropagation()}
          onKeyDown={e => {
            const step = e.shiftKey ? .2 : .05;
            const delta = e.key === 'ArrowUp' ? step : e.key === 'ArrowDown' ? -step : 0;
            if (!delta) return;
            e.preventDefault();
            e.stopPropagation();
            onVolume(Math.min(1, Math.max(0, cue.volume + delta)));
          }}
        />
      )}
    </div>
  );
}
