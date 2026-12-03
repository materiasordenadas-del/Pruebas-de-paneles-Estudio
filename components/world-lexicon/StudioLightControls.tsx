"use client";

import {
  LIGHT_DEFAULTS,
  LIGHT_LIMITS,
  LIGHT_PRESETS,
  lightLabel,
  type LightPreset,
  type SceneLight,
} from '@/features/story-studio/light';
import { CAMERA_EASINGS, type CameraEasing } from '@/features/story-studio/motion-easing';
import styles from './studio/inspectors/StudioLightControls.module.css';

const easingNames: Record<CameraEasing, string> = {
  linear: 'Ritmo constante',
  easeIn: 'Empieza despacio',
  easeOut: 'Termina despacio',
  easeInOut: 'Suave al empezar y al terminar',
};
const r2 = (n: number) => Math.round(n * 100) / 100;

function tempText(t: number): string {
  const pct = Math.round(t * 100);
  if (Math.abs(pct) < 8) return 'Neutra (0 %)';
  return pct > 0 ? `Cálida (+${pct} %)` : `Fría (${pct} %)`;
}

/** Controles de iluminación (sol, luna, temperatura, ángulo solar y niebla) con preajustes y vista previa en vivo. */
export function StudioLightLevels({
  light,
  onChange,
  onPreview,
  label,
}: {
  light: SceneLight;
  onChange: (next: SceneLight) => void;
  onPreview?: (light: SceneLight | null) => void;
  label: string;
}) {
  const temp = light.temperatura ?? LIGHT_DEFAULTS.temperatura;
  const sunAngle = light.anguloSol ?? LIGHT_DEFAULTS.anguloSol;
  const fog = light.niebla ?? LIGHT_DEFAULTS.niebla;

  const update = (patch: Partial<SceneLight>) => {
    const next: SceneLight = { ...light, ...patch };
    onPreview?.(next);
    onChange(next);
  };

  return (
    <>
      <div className={styles.inlineButtons} role="group" aria-label={`${label}: puntos de partida`} style={{ flexWrap: 'wrap' }}>
        {(Object.keys(LIGHT_PRESETS) as LightPreset[]).map(k => {
          const p = LIGHT_PRESETS[k];
          const on = Math.abs(p.light.sol - light.sol) < 0.02 && Math.abs(p.light.luna - light.luna) < 0.02;
          return (
            <button
              key={k}
              type="button"
              aria-pressed={on}
              onClick={() => {
                onPreview?.(null);
                onChange({ ...p.light });
              }}
            >
              {p.label}
            </button>
          );
        })}
      </div>
      <label>
        Sol · <span style={{ fontVariantNumeric: 'tabular-nums' }}>{Math.round(light.sol * 100)} %</span>
        <input
          aria-label={`${label}: Sol`}
          type="range"
          min={LIGHT_LIMITS.sol[0]}
          max={LIGHT_LIMITS.sol[1]}
          step=".01"
          value={light.sol}
          onChange={e => update({ sol: r2(Number(e.target.value)) })}
          onPointerUp={() => onPreview?.(null)}
        />
      </label>
      <label>
        Luna · <span style={{ fontVariantNumeric: 'tabular-nums' }}>{Math.round(light.luna * 100)} %</span>
        <input
          aria-label={`${label}: Luna`}
          type="range"
          min={LIGHT_LIMITS.luna[0]}
          max={LIGHT_LIMITS.luna[1]}
          step=".01"
          value={light.luna}
          onChange={e => update({ luna: r2(Number(e.target.value)) })}
          onPointerUp={() => onPreview?.(null)}
        />
      </label>
      <label>
        Temperatura · <span style={{ fontVariantNumeric: 'tabular-nums' }}>{tempText(temp)}</span>
        <input
          aria-label={`${label}: Temperatura`}
          type="range"
          min={LIGHT_LIMITS.temperatura[0]}
          max={LIGHT_LIMITS.temperatura[1]}
          step=".02"
          value={temp}
          onChange={e => update({ temperatura: r2(Number(e.target.value)) })}
          onPointerUp={() => onPreview?.(null)}
        />
      </label>
      <label>
        Ángulo solar · <span style={{ fontVariantNumeric: 'tabular-nums' }}>{Math.round(sunAngle)}°</span>
        <input
          aria-label={`${label}: Ángulo solar`}
          type="range"
          min={LIGHT_LIMITS.anguloSol[0]}
          max={LIGHT_LIMITS.anguloSol[1]}
          step="1"
          value={sunAngle}
          onChange={e => update({ anguloSol: Math.round(Number(e.target.value)) })}
          onPointerUp={() => onPreview?.(null)}
        />
      </label>
      <label>
        Densidad de niebla · <span style={{ fontVariantNumeric: 'tabular-nums' }}>{Math.round(fog * 100)} %</span>
        <input
          aria-label={`${label}: Densidad de niebla`}
          type="range"
          min={LIGHT_LIMITS.niebla[0]}
          max={LIGHT_LIMITS.niebla[1]}
          step=".01"
          value={fog}
          onChange={e => update({ niebla: r2(Number(e.target.value)) })}
          onPointerUp={() => onPreview?.(null)}
        />
      </label>
    </>
  );
}

/**
 * Transición de luz seleccionada en la pista «Luz»: lleva la luz desde la que había al empezar (`from`)
 * hasta la elegida, a lo largo de la duración del clip y con la curva indicada.
 */
export function StudioLightCueInspector({
  from,
  light,
  easing,
  name,
  onLight,
  onEasing,
  onName,
  onPreview,
}: {
  from: SceneLight;
  light: SceneLight;
  easing?: CameraEasing;
  name: string;
  onLight: (next: SceneLight) => void;
  onEasing: (e: CameraEasing) => void;
  onName: (name: string) => void;
  onPreview?: (light: SceneLight | null) => void;
}) {
  return (
    <>
      <label>
        Nombre de la transición
        <input value={name} maxLength={180} onChange={e => onName(e.target.value)} />
      </label>
      <p className={styles.hint}>
        Desde {lightLabel(from)} → hasta {lightLabel(light)}. Alarga o acorta el clip en la pista «Luz» para cambiar su duración.
      </p>
      <StudioLightLevels light={light} onChange={onLight} onPreview={onPreview} label="Luz al terminar" />
      <label>
        Ritmo de la transición
        <select aria-label="Ritmo de la transición de luz" value={easing ?? 'linear'} onChange={e => onEasing(e.target.value as CameraEasing)}>
          {CAMERA_EASINGS.map(k => (
            <option key={k} value={k}>
              {easingNames[k]}
            </option>
          ))}
        </select>
      </label>
    </>
  );
}
