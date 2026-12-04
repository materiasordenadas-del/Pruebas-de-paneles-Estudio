"use client";

import type { Vec3 } from '@/features/story-studio/model';
import { ScrubNumberInput } from './ScrubNumberInput';
import styles from './ScrubField.module.css';

export type Vec3FieldProps = {
  label: string;
  value: Vec3;
  onChange: (next: Vec3) => void;
  step?: number;
  precision?: number;
  unit?: string;
  disabled?: boolean;
};

const AXES = ['X', 'Y', 'Z'] as const;

/**
 * Campo vectorial X / Y / Z con pestañas de color por eje (Rojo X, Verde Y, Azul Z)
 * y arrastre numérico de precisión.
 */
export function Vec3Field({
  label,
  value,
  onChange,
  step = 0.1,
  precision = 2,
  unit,
  disabled = false,
}: Vec3FieldProps) {
  return (
    <div className={styles.fieldGroup}>
      <div className={styles.fieldLabel}>
        <span>{label}</span>
        {unit && <span className={styles.fieldHint}>{unit}</span>}
      </div>
      <div className={styles.vec3Grid}>
        {AXES.map((axis, idx) => (
          <ScrubNumberInput
            key={axis}
            axis={axis}
            ariaLabel={`${label} ${axis}`}
            value={value[idx]}
            step={step}
            precision={precision}
            disabled={disabled}
            onChange={num => {
              const next: Vec3 = [
                idx === 0 ? num : value[0],
                idx === 1 ? num : value[1],
                idx === 2 ? num : value[2],
              ];
              onChange(next);
            }}
          />
        ))}
      </div>
    </div>
  );
}
