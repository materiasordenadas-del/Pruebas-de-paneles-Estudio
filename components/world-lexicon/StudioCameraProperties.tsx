import type { Shot } from '@/features/story-studio/model';
import { InspectorSubgroup } from './studio/controls/InspectorSection';
import { ScrubNumberInput } from './studio/controls/ScrubNumberInput';
import { Vec3Field } from './studio/controls/Vec3Field';
import styles from './studio/inspectors/StudioCameraProperties.module.css';

export function StudioCameraProperties({
  shot,
  animated,
  onChange,
  onCapture,
}: {
  shot: Shot;
  animated: boolean;
  onChange: (shot: Shot) => void;
  onCapture: () => void;
}) {
  return (
    <>
      <InspectorSubgroup title="Encuadre 3D">
        <button style={{ width: '100%' }} onClick={onCapture}>
          Capturar encuadre en este plano
        </button>
        <Vec3Field
          label="Posición de cámara"
          unit="m"
          value={shot.position}
          step={0.1}
          precision={2}
          onChange={position => onChange({ ...shot, position })}
        />
        <Vec3Field
          label="Objetivo de cámara"
          unit="m"
          value={shot.target}
          step={0.1}
          precision={2}
          onChange={target => onChange({ ...shot, target })}
        />
      </InspectorSubgroup>

      <InspectorSubgroup title={animated ? 'Óptica y transición' : 'Óptica'} meta={`${shot.fov.toFixed(0)}°`}>
        <label style={{ fontVariantNumeric: 'tabular-nums' }}>
          Campo de visión · {shot.fov.toFixed(0)}°
          <input
            aria-label="Campo de visión del plano"
            type="range"
            min="15"
            max="80"
            step="1"
            value={shot.fov}
            onChange={e => onChange({ ...shot, fov: Number(e.target.value) })}
          />
        </label>
        {animated && (
          <>
            <div>
              <label style={{ margin: '0 0 4px', display: 'block' }}>Duración del movimiento</label>
              <ScrubNumberInput
                prefix="T"
                unit="s"
                ariaLabel="Duración del movimiento de cámara"
                value={shot.transition}
                min={0}
                max={30}
                step={0.1}
                precision={2}
                onChange={transition => onChange({ ...shot, transition })}
              />
            </div>
            <label>
              Suavizado del movimiento
              <select
                aria-label="Suavizado del plano"
                value={shot.easing ?? 'linear'}
                onChange={e => onChange({ ...shot, easing: e.target.value as Shot['easing'] })}
              >
                <option value="linear">Velocidad constante</option>
                <option value="easeIn">Arranque suave</option>
                <option value="easeOut">Llegada suave</option>
                <option value="easeInOut">Arranque y llegada suaves</option>
              </select>
            </label>
            <p className={styles.animatedHint}>
              El plano es una pose de cámara en el tiempo del momento. Se interpola desde el plano anterior y conserva su resultado al buscar
              cualquier segundo.
            </p>
          </>
        )}
      </InspectorSubgroup>
    </>
  );
}
