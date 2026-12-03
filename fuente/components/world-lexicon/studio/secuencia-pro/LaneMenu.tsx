"use client";

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import styles from './SecuenciaPro.module.css';

export type LaneMenuItem =
  | { kind: 'heading'; label: string }
  | { kind: 'separator' }
  | { kind: 'item'; label: string; hint?: string; checked?: boolean; disabled?: boolean; danger?: boolean; onSelect: () => void }
  | { kind: 'row'; label: string; options: { label: string; checked?: boolean; onSelect: () => void }[] };

/** Menú contextual de los carriles de luz, sonido y galope de Secuencia Pro. Esc o clic fuera lo cierran. */
export function LaneMenu({ x, y, title, items, onClose }: { x: number; y: number; title: string; items: LaneMenuItem[]; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ left: x, top: y });
  useLayoutEffect(() => {
    const r = ref.current?.getBoundingClientRect();
    if (!r) return;
    setPos({ left: Math.max(8, Math.min(x, innerWidth - r.width - 8)), top: Math.max(8, Math.min(y, innerHeight - r.height - 8)) });
  }, [x, y]);
  useEffect(() => {
    const down = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) onClose(); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    addEventListener('pointerdown', down, true);
    addEventListener('keydown', key);
    ref.current?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus();
    return () => { removeEventListener('pointerdown', down, true); removeEventListener('keydown', key); };
  }, [onClose]);
  const pick = (fn: () => void) => { fn(); onClose(); };
  return (
    <div ref={ref} className={styles.laneMenu} role="menu" aria-label={title} style={pos} onContextMenu={e => e.preventDefault()}>
      <div className={styles.laneMenuTitle}>{title}</div>
      {items.map((it, i) => it.kind === 'heading' ? (
        <div key={i} className={styles.laneMenuHeading}>{it.label}</div>
      ) : it.kind === 'separator' ? (
        <hr key={i} />
      ) : it.kind === 'row' ? (
        <div key={i} className={styles.laneMenuRow}>
          <span>{it.label}</span>
          <div>
            {it.options.map(o => (
              <button key={o.label} type="button" role="menuitemradio" aria-checked={!!o.checked} onClick={() => pick(o.onSelect)}>{o.label}</button>
            ))}
          </div>
        </div>
      ) : (
        <button
          key={i}
          type="button"
          role="menuitem"
          disabled={it.disabled}
          data-danger={it.danger || undefined}
          data-checked={it.checked || undefined}
          onClick={() => pick(it.onSelect)}
        >
          <span>{it.label}</span>
          {it.hint && <small>{it.hint}</small>}
        </button>
      ))}
    </div>
  );
}
