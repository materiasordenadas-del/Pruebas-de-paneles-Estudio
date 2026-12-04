"use client";

import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { computeScrubValue } from '@/features/story-studio/studio-workspace';
import styles from './ScrubField.module.css';

export type ScrubNumberInputProps = {
  value: number;
  onChange: (value: number) => void;
  ariaLabel: string;
  axis?: 'X' | 'Y' | 'Z';
  prefix?: string;
  unit?: string;
  step?: number;
  min?: number;
  max?: number;
  precision?: number;
  disabled?: boolean;
};

/**
 * Entrada numérica blanca con arrastre horizontal (scrubbing) sobre la pestaña de eje:
 * - Normal: paso base (p. ej. 0.1)
 * - Shift: precisión fina (0.01)
 * - Alt: paso grueso (1.0)
 * - Clic en el campo: edición directa por teclado
 */
export function ScrubNumberInput({
  value,
  onChange,
  ariaLabel,
  axis,
  prefix,
  unit,
  step = 0.1,
  min = -Infinity,
  max = Infinity,
  precision = 2,
  disabled = false,
}: ScrubNumberInputProps) {
  const formatVal = (n: number) => {
    if (!Number.isFinite(n)) return '0';
    const factor = 10 ** precision;
    return String(Math.round(n * factor) / factor);
  };

  const [draft, setDraft] = useState(() => formatVal(value));
  const [focused, setFocused] = useState(false);
  const [scrubbing, setScrubbing] = useState(false);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  useEffect(() => {
    if (!focused) {
      setDraft(formatVal(value));
    }
  }, [value, focused, precision]);

  const commitDraft = (raw: string) => {
    const parsed = Number(raw.replace(',', '.'));
    if (Number.isFinite(parsed) && raw.trim() !== '') {
      const clamped = Math.min(max, Math.max(min, parsed));
      const factor = 10 ** precision;
      const rounded = Math.round(clamped * factor) / factor;
      onChangeRef.current(rounded);
      setDraft(formatVal(rounded));
    } else {
      setDraft(formatVal(value));
    }
  };

  const handleBadgePointerDown = (e: ReactPointerEvent<HTMLSpanElement>) => {
    if (disabled || e.button !== 0) return;
    e.preventDefault();
    const startX = e.clientX;
    const startValue = Number.isFinite(value) ? value : 0;
    const target = e.currentTarget;
    try {
      target.setPointerCapture(e.pointerId);
    } catch {
      // Ignorar en entornos sintéticos
    }
    setScrubbing(true);

    const onMove = (ev: PointerEvent) => {
      const next = computeScrubValue({
        startValue,
        deltaPx: ev.clientX - startX,
        baseStep: step,
        pixelsPerStep: 5,
        shiftKey: ev.shiftKey,
        altKey: ev.altKey,
        min,
        max,
        precision,
      });
      setDraft(formatVal(next));
      onChangeRef.current(next);
    };

    const cleanup = () => {
      setScrubbing(false);
      try {
        if (target.hasPointerCapture(e.pointerId)) target.releasePointerCapture(e.pointerId);
      } catch {
        // Ignorar
      }
      window.removeEventListener('pointermove', onMove, true);
      window.removeEventListener('pointerup', cleanup, true);
      window.removeEventListener('pointercancel', cleanup, true);
    };

    window.addEventListener('pointermove', onMove, true);
    window.addEventListener('pointerup', cleanup, true);
    window.addEventListener('pointercancel', cleanup, true);
  };

  const badgeText = axis ?? prefix;

  return (
    <div className={styles.scrubWrap} data-scrubbing={scrubbing ? 'true' : undefined}>
      {badgeText && (
        <span
          className={styles.axisBadge}
          data-axis={axis}
          title="Arrastra horizontalmente para ajustar · Mayús: fino · Alt: rápido"
          onPointerDown={handleBadgePointerDown}
          aria-hidden="true"
        >
          {badgeText}
        </span>
      )}
      <input
        className={styles.scrubInput}
        type="text"
        inputMode="decimal"
        aria-label={ariaLabel}
        value={draft}
        disabled={disabled}
        onFocus={e => {
          setFocused(true);
          e.currentTarget.select();
        }}
        onChange={e => {
          const text = e.target.value;
          setDraft(text);
          const parsed = Number(text.replace(',', '.'));
          if (Number.isFinite(parsed) && text.trim() !== '' && !text.endsWith('.') && !text.endsWith(',')) {
            const clamped = Math.min(max, Math.max(min, parsed));
            onChangeRef.current(clamped);
          }
        }}
        onBlur={() => {
          setFocused(false);
          commitDraft(draft);
        }}
        onKeyDown={e => {
          if (e.key === 'Enter') {
            commitDraft(draft);
            e.currentTarget.blur();
          } else if (e.key === 'Escape') {
            setDraft(formatVal(value));
            e.currentTarget.blur();
          } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
            e.preventDefault();
            const mult = e.shiftKey ? 0.1 : e.altKey ? 10 : 1;
            const delta = (e.key === 'ArrowUp' ? 1 : -1) * step * mult;
            const next = Math.min(max, Math.max(min, value + delta));
            const factor = 10 ** precision;
            const rounded = Math.round(next * factor) / factor;
            onChangeRef.current(rounded);
            setDraft(formatVal(rounded));
          }
        }}
      />
      {unit && <span className={styles.unitSuffix}>{unit}</span>}
    </div>
  );
}
