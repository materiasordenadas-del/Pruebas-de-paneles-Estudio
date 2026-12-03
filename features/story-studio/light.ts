import { CAMERA_EASINGS, cameraEase, type CameraEasing } from './motion-easing.ts';

/**
 * Luz dirigida de una escena: niveles de sol y de luna (0 = apagada, 1 = plena; el sol llega a 1,5 = mediodía),
 * más controles opcionales y retrocompatibles de temperatura de color, ángulo solar (azimut) y densidad de niebla.
 * La pista «Luz» de la línea de tiempo la cambia con transiciones: cada cue lleva la luz desde donde estaba
 * hasta la suya a lo largo de su duración (un anochecer, un amanecer, una nube que tapa la luna…).
 * Los escenarios que la entienden (la colina de Don Quijote) la aplican a cielo, bruma, hierba y personajes;
 * los demás la ignoran y siguen con su «Luz de la escena».
 */
export type LightEnvelopePoint = { at: number; value: number };

export type SceneLight = {
  sol: number;
  luna: number;
  /** Temperatura relativa de color: -1 (fría/azulada) · 0 (neutra) · +1 (cálida/dorada). Opcional. */
  temperatura?: number;
  /** Azimut del sol en grados (-180° a 180°). Opcional. */
  anguloSol?: number;
  /** Densidad de bruma atmosférica (0 = despejado, 1 = densa). Opcional. */
  niebla?: number;
};

export const LIGHT_LIMITS = {
  sol: [0, 1.5],
  luna: [0, 1.5],
  temperatura: [-1, 1],
  anguloSol: [-180, 180],
  niebla: [0, 1],
} as const;

export const LIGHT_DEFAULTS = {
  temperatura: 0,
  anguloSol: -130,
  niebla: 0.35,
} as const;

/** Luz del escenario cuando la escena no fija ninguna: la madrugada con luna llena de la colina. */
export const DEFAULT_LIGHT: SceneLight = { sol: .25, luna: 1 };

/** Puntos de partida con nombre; el autor afina después los niveles. */
export const LIGHT_PRESETS = {
  nocheCerrada: { label: 'Noche cerrada', light: { sol: 0, luna: .05, temperatura: -0.35, anguloSol: -145, niebla: 0.45 } },
  nocheLuna: { label: 'Noche de luna', light: { sol: 0, luna: 1, temperatura: -0.25, anguloSol: -140, niebla: 0.3 } },
  antesDelAlba: { label: 'Antes del alba', light: { sol: .25, luna: 1, temperatura: -0.1, anguloSol: -120, niebla: 0.38 } },
  amanecer: { label: 'Amanecer', light: { sol: .45, luna: .3, temperatura: 0.45, anguloSol: -95, niebla: 0.42 } },
  dia: { label: 'Día', light: { sol: 1.2, luna: 0, temperatura: 0.05, anguloSol: -45, niebla: 0.18 } },
  atardecer: { label: 'Atardecer', light: { sol: .55, luna: .1, temperatura: 0.65, anguloSol: 75, niebla: 0.35 } },
  // Sol tocando el horizonte, cielo encendido y la luna asomando (cielo de la «Colina al amanecer», al revés).
  anochecer: { label: 'Anochecer', light: { sol: .38, luna: .35, temperatura: 0.35, anguloSol: 105, niebla: 0.4 } },
} as const satisfies Record<string, { label: string; light: SceneLight }>;
export type LightPreset = keyof typeof LIGHT_PRESETS;

export type LightCueFields = {
  kind: 'light';
  light: SceneLight;
  easing?: CameraEasing;
  label: string;
  /** Curva multipunto opcional para Sol (0–1,5) a lo largo de la duración del cue. */
  solEnvelope?: LightEnvelopePoint[];
  /** Curva multipunto opcional para Luna (0–1,5) a lo largo de la duración del cue. */
  lunaEnvelope?: LightEnvelopePoint[];
};

const finite = (v: unknown, [min, max]: readonly [number, number]) => typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max;
const optFinite = (v: unknown, limits: readonly [number, number]) => v === undefined || finite(v, limits);

export function lightProblem(v: unknown): string | null {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return 'Luz inválida.';
  const l = v as Record<string, unknown>;
  if (!finite(l.sol, LIGHT_LIMITS.sol) || !finite(l.luna, LIGHT_LIMITS.luna)) {
    return 'Niveles de sol o luna fuera de rango.';
  }
  if (!optFinite(l.temperatura, LIGHT_LIMITS.temperatura)) return 'Temperatura de color fuera de rango.';
  if (!optFinite(l.anguloSol, LIGHT_LIMITS.anguloSol)) return 'Ángulo solar fuera de rango.';
  if (!optFinite(l.niebla, LIGHT_LIMITS.niebla)) return 'Densidad de niebla fuera de rango.';
  return null;
}

function lightEnvelopeProblem(raw: unknown, label: string): string | null {
  if (raw === undefined) return null;
  if (!Array.isArray(raw) || raw.length < 2 || raw.length > 64) return `Curva de ${label} inválida.`;
  const pts = raw as Record<string, unknown>[];
  if (pts[0]?.at !== 0 || pts[pts.length - 1]?.at !== 1) return `Curva de ${label} inválida.`;
  for (let i = 0; i < pts.length; i++) {
    const pt = pts[i];
    if (!pt || typeof pt !== 'object' || Array.isArray(pt)) return `Curva de ${label} inválida.`;
    if (!finite(pt.at, [0, 1]) || (i > 0 && (pt.at as number) <= (pts[i - 1].at as number)) || !finite(pt.value, LIGHT_LIMITS.sol)) {
      return `Curva de ${label} inválida.`;
    }
  }
  return null;
}

export function lightCueProblem(cue: Record<string, unknown>): string | null {
  return lightProblem(cue.light)
    ?? lightEnvelopeProblem(cue.solEnvelope, 'sol')
    ?? lightEnvelopeProblem(cue.lunaEnvelope, 'luna')
    ?? (cue.easing !== undefined && !CAMERA_EASINGS.includes(cue.easing as CameraEasing) ? 'Curva de la transición de luz inválida.' : null)
    ?? (typeof cue.label !== 'string' || !cue.label || cue.label.length > 180 ? 'La transición de luz necesita un nombre.' : null);
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

function lerpAngleDeg(a: number, b: number, t: number): number {
  let diff = ((b - a + 540) % 360) - 180;
  if (diff < -180) diff += 360;
  let res = a + diff * t;
  while (res > 180) res -= 360;
  while (res < -180) res += 360;
  return res;
}

// Al terminar, exactamente la luz pedida (sin residuos de coma flotante que se arrastren al siguiente momento).
function mixLight(a: SceneLight, b: SceneLight, t: number): SceneLight {
  if (t >= 1) return { ...b };
  const out: SceneLight = {
    sol: lerp(a.sol, b.sol, t),
    luna: lerp(a.luna, b.luna, t),
  };
  if (a.temperatura !== undefined || b.temperatura !== undefined) {
    out.temperatura = lerp(a.temperatura ?? LIGHT_DEFAULTS.temperatura, b.temperatura ?? LIGHT_DEFAULTS.temperatura, t);
  }
  if (a.anguloSol !== undefined || b.anguloSol !== undefined) {
    out.anguloSol = lerpAngleDeg(a.anguloSol ?? LIGHT_DEFAULTS.anguloSol, b.anguloSol ?? LIGHT_DEFAULTS.anguloSol, t);
  }
  if (a.niebla !== undefined || b.niebla !== undefined) {
    out.niebla = lerp(a.niebla ?? LIGHT_DEFAULTS.niebla, b.niebla ?? LIGHT_DEFAULTS.niebla, t);
  }
  return out;
}

function sampleLightEnvelope(points: readonly LightEnvelopePoint[] | undefined, progress: number, endFallback: number): number | null {
  if (!points || points.length < 2) return null;
  const u = Math.min(1, Math.max(0, progress));
  const last = points.length - 1;
  const valAt = (i: number) => (i === last ? endFallback : points[i].value);
  if (u <= points[0].at) return valAt(0);
  if (u >= points[last].at) return valAt(last);
  for (let i = 1; i <= last; i++) {
    if (u <= points[i].at) {
      const span = Math.max(1e-6, points[i].at - points[i - 1].at);
      return lerp(valAt(i - 1), valAt(i), (u - points[i - 1].at) / span);
    }
  }
  return valAt(last);
}

/** Luz en `time` dentro de un momento, partiendo de `start`. Las transiciones encadenadas parten de donde iba la anterior. */
type Timed = { at: number; duration: number; kind: string };
export function sampleLight(cues: readonly Timed[], time: number, start: SceneLight): SceneLight {
  let light = { ...start };
  const list = cues.filter((c): c is Timed & LightCueFields => c.kind === 'light' && c.at <= time).sort((a, b) => a.at - b.at);
  for (let i = 0; i < list.length; i++) {
    const cue = list[i], next = list[i + 1];
    // Si otra transición empieza antes de que esta acabe, esta se corta donde iba.
    const until = Math.min(time, next ? next.at : Infinity);
    const p = Math.min(1, Math.max(0, (until - cue.at) / cue.duration));
    const t = cameraEase(p, cue.easing);
    const mixed = mixLight(light, cue.light, t);
    const solEnv = sampleLightEnvelope(cue.solEnvelope, p, cue.light.sol);
    if (solEnv !== null) mixed.sol = solEnv;
    const lunaEnv = sampleLightEnvelope(cue.lunaEnvelope, p, cue.light.luna);
    if (lunaEnv !== null) mixed.luna = lunaEnv;
    light = mixed;
  }
  return light;
}

/** Devuelve los colores de cielo y horizonte (RGB 0–255) que corresponden a una iluminación dada. */
export function lightAtmosphereColors(l: SceneLight): { top: [number, number, number]; horizon: [number, number, number] } {
  const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
  const mixRgb = (a: [number, number, number], b: [number, number, number], k: number): [number, number, number] => [
    a[0] + (b[0] - a[0]) * k,
    a[1] + (b[1] - a[1]) * k,
    a[2] + (b[2] - a[2]) * k,
  ];
  const day = clamp(l.sol / 1.2, 0, 1);
  const moon = clamp(l.luna, 0, 1.5);
  const temp = clamp(l.temperatura ?? LIGHT_DEFAULTS.temperatura, -1, 1);
  const fog = clamp(l.niebla ?? LIGHT_DEFAULTS.niebla, 0, 1);

  let top = mixRgb(mixRgb([8, 14, 38], [24, 38, 84], clamp(moon, 0, 1) * 0.5), [110, 165, 225], day);
  const warm = Math.exp(-((l.sol - 0.45) ** 2) / 0.05);
  let horizon = mixRgb(
    mixRgb(mixRgb([18, 26, 58], [40, 56, 110], clamp(moon, 0, 1) * 0.5), [190, 220, 245], day),
    [255, 168, 110],
    warm * 0.7,
  );

  // Ajuste de temperatura de color (-1 frío, +1 cálido).
  if (temp > 0) {
    top = mixRgb(top, [238, 166, 98], temp * 0.28);
    horizon = mixRgb(horizon, [255, 178, 108], temp * 0.42);
  } else if (temp < 0) {
    const cool = -temp;
    top = mixRgb(top, [58, 112, 198], cool * 0.34);
    horizon = mixRgb(horizon, [132, 178, 232], cool * 0.36);
  }

  // Bruma densa suaviza y desatura el horizonte hacia una neblina luminosa acorde al día/noche.
  if (fog > 0.35) {
    const mist = (fog - 0.35) / 0.65;
    const mistColor: [number, number, number] = [
      Math.round(70 + day * 155),
      Math.round(78 + day * 148),
      Math.round(98 + day * 130),
    ];
    horizon = mixRgb(horizon, mistColor, mist * 0.45);
    top = mixRgb(top, mistColor, mist * 0.2);
  }

  return {
    top: [Math.round(clamp(top[0], 0, 255)), Math.round(clamp(top[1], 0, 255)), Math.round(clamp(top[2], 0, 255))],
    horizon: [Math.round(clamp(horizon[0], 0, 255)), Math.round(clamp(horizon[1], 0, 255)), Math.round(clamp(horizon[2], 0, 255))],
  };
}

export const lightLabel = (l: SceneLight) => `Sol ${Math.round(l.sol * 100)} % · Luna ${Math.round(l.luna * 100)} %`;
