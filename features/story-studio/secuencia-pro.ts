/**
 * Secuencia Pro: operaciones puras para editar luz (incluyendo temperatura, ángulo solar y niebla),
 * sonido (forma de onda y envolvente multipunto de volumen), galope, velocidad/ritmo de cámaras
 * y filtrado compacto de pistas. Produce exclusivamente cues válidos y retrocompatibles del modelo actual.
 */
import type { CameraEasing } from './motion-easing.ts';
import { LIGHT_LIMITS, sampleLight, type LightEnvelopePoint, type SceneLight } from './light.ts';
import type { Cue, CustomTrack, CustomTrackKind, Sequence } from './model.ts';
import { sampleEnvelopeAt, type SoundEnvelopePoint } from './audio-waveform.ts';
import {
  GALLOP_MAX_POINTS, GALLOP_MAX_VOLUME, gallopVolumeAt, type GallopPoint,
} from '../../SpanStories-Ciudades/engine/ColinaEsmeralda/gallop-audio-contract.js';

type LightCue = Extract<Cue, { kind: 'light' }>;
type SoundCue = Extract<Cue, { kind: 'sound' }>;

export const SOUND_ENVELOPE_MAX = 1.5;
export const SOUND_ENVELOPE_MAX_POINTS = 64;

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));
const round = (v: number, step = 100) => Math.round(v * step) / step;

function clampLight(light: SceneLight): SceneLight {
  const out: SceneLight = {
    sol: round(clamp(light.sol, ...LIGHT_LIMITS.sol)),
    luna: round(clamp(light.luna, ...LIGHT_LIMITS.luna)),
  };
  if (light.temperatura !== undefined) out.temperatura = round(clamp(light.temperatura, ...LIGHT_LIMITS.temperatura));
  if (light.anguloSol !== undefined) out.anguloSol = Math.round(clamp(light.anguloSol, ...LIGHT_LIMITS.anguloSol));
  if (light.niebla !== undefined) out.niebla = round(clamp(light.niebla, ...LIGHT_LIMITS.niebla));
  return out;
}

/** Curva de sol y luna (y parámetros atmosféricos) entre `from` y `to` (segundos), muestreada como la reproduce el motor. */
export function lightCurve(cues: readonly Cue[], start: SceneLight, from: number, to: number, samples = 48) {
  const out: (SceneLight & { t: number })[] = [];
  const span = Math.max(1e-6, to - from);
  for (let i = 0; i <= samples; i++) {
    const t = from + span * i / samples;
    out.push({ t, ...sampleLight(cues, t, start) });
  }
  return out;
}

/** Nueva transición de luz en `at` que lleva hasta `light`. Si no se da luz, mantiene la que había (una clave plana). */
export function insertLightCue(
  cues: readonly Cue[], start: SceneLight, at: number,
  opts: { light?: SceneLight; label?: string; duration?: number; easing?: CameraEasing; trackId?: string } = {},
  uid: () => string = () => `cue-${crypto.randomUUID()}`,
): { cues: Cue[]; id: string } {
  const light = opts.light ?? sampleLight(cues, Math.max(0, at), start);
  const id = uid();
  const cue: LightCue = {
    id, kind: 'light', at: round(Math.max(0, at)), duration: Math.max(.1, opts.duration ?? 2),
    light: clampLight(light),
    easing: opts.easing ?? 'easeInOut', label: opts.label ?? 'Luz',
    ...(opts.trackId ? { trackId: opts.trackId } : {}),
  };
  return { cues: [...cues, cue], id };
}

/** Cambia el destino de una transición de luz (sol, luna, temperatura, ángulo solar o niebla), dentro de los límites del modelo. */
export function setLightTarget(cues: readonly Cue[], id: string, patch: Partial<SceneLight>): Cue[] {
  return cues.map(c => {
    if (c.kind !== 'light' || c.id !== id) return c;
    const merged: SceneLight = {
      sol: patch.sol === undefined ? c.light.sol : patch.sol,
      luna: patch.luna === undefined ? c.light.luna : patch.luna,
    };
    const temp = patch.temperatura !== undefined ? patch.temperatura : c.light.temperatura;
    const ang = patch.anguloSol !== undefined ? patch.anguloSol : c.light.anguloSol;
    const fog = patch.niebla !== undefined ? patch.niebla : c.light.niebla;
    if (temp !== undefined) merged.temperatura = temp;
    if (ang !== undefined) merged.anguloSol = ang;
    if (fog !== undefined) merged.niebla = fog;
    return { ...c, light: clampLight(merged) };
  });
}

export function setCueEasing(cues: readonly Cue[], id: string, easing: CameraEasing): Cue[] {
  return cues.map(c => c.kind === 'light' && c.id === id ? { ...c, easing } : c);
}

export function setLightLabel(cues: readonly Cue[], id: string, label: string): Cue[] {
  const clean = label.trim().slice(0, 180);
  return clean ? cues.map(c => c.kind === 'light' && c.id === id ? { ...c, label: clean } : c) : [...cues];
}

// ——— Sonido (volumen base + envolvente multipunto retrocompatible) ———

/** Volumen base de un sonido (0–1, totalmente compatible con el reproductor original). */
export function setSoundVolume(cues: readonly Cue[], id: string, volume: number): Cue[] {
  return cues.map(c => c.kind === 'sound' && c.id === id ? { ...c, volume: round(clamp(volume, 0, 1)) } as SoundCue : c);
}

export const toDb = (gain: number) => gain <= 0.0001 ? -Infinity : 20 * Math.log10(gain);
export const fromDb = (db: number) => Math.pow(10, db / 20);
export const dbLabel = (gain: number) => {
  const db = toDb(gain);
  return Number.isFinite(db) ? `${db > 0 ? '+' : ''}${db.toFixed(1)} dB` : '−∞ dB';
};

/** Devuelve la envolvente efectiva del sonido (0–1,5 relativo al volumen base). */
export function soundEnvelopePoints(cue: SoundCue): SoundEnvelopePoint[] {
  if (cue.volumeEnvelope && cue.volumeEnvelope.length >= 2) return cue.volumeEnvelope;
  return [{ at: 0, volume: 1 }, { at: 1, volume: 1 }];
}

/** Ganancia real de un sonido en `progress` ∈ [0, 1], combinando `cue.volume` y `cue.volumeEnvelope`. */
export function soundVolumeAt(cue: Pick<SoundCue, 'volume' | 'volumeEnvelope'>, progress: number): number {
  const envGain = sampleEnvelopeAt(cue.volumeEnvelope, progress, 1);
  return clamp(cue.volume * envGain, 0, SOUND_ENVELOPE_MAX);
}

/** Normaliza puntos de envolvente de sonido para cumplir estrictamente las reglas de validateProject. */
export function normalizeSoundEnvelope(points: readonly SoundEnvelopePoint[]): SoundEnvelopePoint[] {
  const sorted = points
    .map(p => ({ at: round(clamp(p.at, 0, 1), 1000), volume: round(clamp(p.volume, 0, SOUND_ENVELOPE_MAX)) }))
    .sort((a, b) => a.at - b.at)
    .filter((p, i, all) => i === 0 || p.at - all[i - 1].at > 0.0005);
  if (!sorted.length) return [{ at: 0, volume: 1 }, { at: 1, volume: 1 }];
  if (sorted[0].at !== 0) sorted.unshift({ at: 0, volume: sorted[0].volume });
  if (sorted[sorted.length - 1].at !== 1) sorted.push({ at: 1, volume: sorted[sorted.length - 1].volume });
  const capped = sorted.slice(0, SOUND_ENVELOPE_MAX_POINTS);
  capped[capped.length - 1] = { at: 1, volume: capped[capped.length - 1].volume };
  return capped;
}

export function setSoundEnvelope(cues: readonly Cue[], id: string, points: readonly SoundEnvelopePoint[]): Cue[] {
  const clean = normalizeSoundEnvelope(points);
  return cues.map(c => c.kind === 'sound' && c.id === id ? { ...c, volumeEnvelope: clean } : c);
}

export function gainSoundEnvelope(points: readonly SoundEnvelopePoint[], db: number): SoundEnvelopePoint[] {
  const k = fromDb(db);
  return normalizeSoundEnvelope(points.map(p => ({ at: p.at, volume: p.volume * k })));
}

export const flatSoundEnvelope = (gain = 1): SoundEnvelopePoint[] => {
  const v = round(clamp(gain, 0, SOUND_ENVELOPE_MAX));
  return [{ at: 0, volume: v }, { at: 1, volume: v }];
};

export function fadeSoundEnvelope(
  points: readonly SoundEnvelopePoint[],
  edge: 'in' | 'out',
  seconds: number,
  duration: number,
): SoundEnvelopePoint[] {
  const f = clamp(seconds / Math.max(0.05, duration), 0.005, 0.5);
  if (edge === 'in') {
    const keep = points.filter(p => p.at > f);
    return normalizeSoundEnvelope([{ at: 0, volume: 0 }, { at: f, volume: sampleEnvelopeAt(points, f, 1) }, ...keep]);
  }
  const keep = points.filter(p => p.at < 1 - f);
  return normalizeSoundEnvelope([...keep, { at: 1 - f, volume: sampleEnvelopeAt(points, 1 - f, 1) }, { at: 1, volume: 0 }]);
}

/** Busca el nodo más cercano a `(at, volume)` dentro de los radios normalizados indicados, o `-1` si no hay ninguno. */
export function findNearestSoundPoint(
  points: readonly SoundEnvelopePoint[],
  at: number,
  volume: number,
  maxDistAt = 0.035,
  maxDistVol = 0.28,
): number {
  let best = -1;
  let bestScore = Infinity;
  for (let i = 0; i < points.length; i++) {
    const da = Math.abs(points[i].at - at) / Math.max(1e-4, maxDistAt);
    const dv = Math.abs(points[i].volume - volume) / Math.max(1e-4, maxDistVol);
    if (da <= 1 && dv <= 1) {
      const score = da * da + dv * dv;
      if (score < bestScore) {
        bestScore = score;
        best = i;
      }
    }
  }
  return best;
}

/** Inserta o actualiza un nodo de volumen en cualquier posición `at` ∈ [0, 1] de la onda y devuelve la lista y su índice. */
export function upsertSoundEnvelopePoint(
  points: readonly SoundEnvelopePoint[],
  at: number,
  volume: number,
): { points: SoundEnvelopePoint[]; index: number } {
  const base = normalizeSoundEnvelope(points);
  const clampedVol = round(clamp(volume, 0, SOUND_ENVELOPE_MAX));
  const clampedAt = round(clamp(at, 0.02, 0.98), 1000);
  if (base.length >= SOUND_ENVELOPE_MAX_POINTS) {
    const nearest = findNearestSoundPoint(base, at, clampedVol, 1, SOUND_ENVELOPE_MAX);
    const idx = nearest >= 0 ? nearest : 0;
    const copy = base.map((p, i) => (i === idx ? { ...p, volume: clampedVol } : { ...p }));
    return { points: copy, index: idx };
  }
  // Evita colisionar con un vecino demasiado próximo; si hay margen, inserta exactamente en `clampedAt`.
  let targetAt = clampedAt;
  for (let i = 0; i < base.length; i++) {
    if (Math.abs(base[i].at - targetAt) < 0.015) {
      if (i === 0) targetAt = Math.min(0.98, base[0].at + 0.02);
      else if (i === base.length - 1) targetAt = Math.max(0.02, base[base.length - 1].at - 0.02);
      else {
        const copy = base.map((p, idx) => (idx === i ? { ...p, volume: clampedVol } : { ...p }));
        return { points: copy, index: i };
      }
    }
  }
  const inserted = normalizeSoundEnvelope([...base, { at: targetAt, volume: clampedVol }]);
  const index = inserted.findIndex(p => Math.abs(p.at - targetAt) < 0.0015);
  return { points: inserted, index: index >= 0 ? index : 1 };
}

/** Desplaza toda la envolvente de sonido hacia arriba o abajo conservando su forma. */
export function shiftSoundEnvelope(
  points: readonly SoundEnvelopePoint[],
  deltaVolume: number,
): SoundEnvelopePoint[] {
  return normalizeSoundEnvelope(points.map(p => ({ at: p.at, volume: p.volume + deltaVolume })));
}

export const LIGHT_ENVELOPE_MAX = LIGHT_LIMITS.sol[1];
export const LIGHT_ENVELOPE_MAX_POINTS = 64;

/** Elige el canal de luz (`sol` o `luna`) más cercano al puntero en `u`, o respeta el canal fijado. */
export function pickLightChannelAt(
  solAtU: number,
  lunaAtU: number,
  pointerVal: number,
  pinned?: 'sol' | 'luna' | null,
): 'sol' | 'luna' {
  if (pinned === 'sol' || pinned === 'luna') return pinned;
  return Math.abs(pointerVal - lunaAtU) < Math.abs(pointerVal - solAtU) ? 'luna' : 'sol';
}

/** Normaliza puntos de curva de luz (Sol/Luna) para cumplir estrictamente las reglas de validateProject. */
export function normalizeLightEnvelope(points: readonly LightEnvelopePoint[]): LightEnvelopePoint[] {
  const sorted = points
    .map(p => ({ at: round(clamp(p.at, 0, 1), 1000), value: round(clamp(p.value, 0, LIGHT_ENVELOPE_MAX)) }))
    .sort((a, b) => a.at - b.at)
    .filter((p, i, all) => i === 0 || p.at - all[i - 1].at > 0.0005);
  if (!sorted.length) return [{ at: 0, value: 0 }, { at: 1, value: 0 }];
  if (sorted[0].at !== 0) sorted.unshift({ at: 0, value: sorted[0].value });
  if (sorted[sorted.length - 1].at !== 1) sorted.push({ at: 1, value: sorted[sorted.length - 1].value });
  const capped = sorted.slice(0, LIGHT_ENVELOPE_MAX_POINTS);
  capped[capped.length - 1] = { at: 1, value: capped[capped.length - 1].value };
  return capped;
}

/** Devuelve la curva efectiva de `sol` o `luna` de un cue de luz (manteniendo sincronizado `at = 1` con `cue.light[channel]`). */
export function lightEnvelopePoints(
  cue: LightCue,
  channel: 'sol' | 'luna',
  startLight: SceneLight,
): LightEnvelopePoint[] {
  const raw = channel === 'sol' ? cue.solEnvelope : cue.lunaEnvelope;
  const endVal = round(clamp(cue.light[channel], 0, LIGHT_ENVELOPE_MAX));
  if (raw && raw.length >= 2) {
    const copy = raw.map((p, i) => (i === raw.length - 1 ? { at: 1, value: endVal } : { ...p }));
    return normalizeLightEnvelope(copy);
  }
  return [
    { at: 0, value: round(clamp(startLight[channel], 0, LIGHT_ENVELOPE_MAX)) },
    { at: 1, value: endVal },
  ];
}

/** Busca el nodo de luz más cercano a `(at, value)` dentro de los radios normalizados indicados, o `-1` si no hay ninguno. */
export function findNearestLightPoint(
  points: readonly LightEnvelopePoint[],
  at: number,
  value: number,
  maxDistAt = 0.035,
  maxDistVal = 0.28,
): number {
  let best = -1;
  let bestScore = Infinity;
  for (let i = 0; i < points.length; i++) {
    const da = Math.abs(points[i].at - at) / Math.max(1e-4, maxDistAt);
    const dv = Math.abs(points[i].value - value) / Math.max(1e-4, maxDistVal);
    if (da <= 1 && dv <= 1) {
      const score = da * da + dv * dv;
      if (score < bestScore) {
        bestScore = score;
        best = i;
      }
    }
  }
  return best;
}

/** Inserta o actualiza un nodo en la curva de luz en cualquier posición `at` ∈ [0, 1] y devuelve lista + índice. */
export function upsertLightEnvelopePoint(
  points: readonly LightEnvelopePoint[],
  at: number,
  value: number,
): { points: LightEnvelopePoint[]; index: number } {
  const base = normalizeLightEnvelope(points);
  const clampedVal = round(clamp(value, 0, LIGHT_ENVELOPE_MAX));
  const clampedAt = round(clamp(at, 0.02, 0.98), 1000);
  if (base.length >= LIGHT_ENVELOPE_MAX_POINTS) {
    const nearest = findNearestLightPoint(base, at, clampedVal, 1, LIGHT_ENVELOPE_MAX);
    const idx = nearest >= 0 ? nearest : 0;
    const copy = base.map((p, i) => (i === idx ? { ...p, value: clampedVal } : { ...p }));
    return { points: copy, index: idx };
  }
  let targetAt = clampedAt;
  for (let i = 0; i < base.length; i++) {
    if (Math.abs(base[i].at - targetAt) < 0.015) {
      if (i === 0) targetAt = Math.min(0.98, base[0].at + 0.02);
      else if (i === base.length - 1) targetAt = Math.max(0.02, base[base.length - 1].at - 0.02);
      else {
        const copy = base.map((p, idx) => (idx === i ? { ...p, value: clampedVal } : { ...p }));
        return { points: copy, index: i };
      }
    }
  }
  const inserted = normalizeLightEnvelope([...base, { at: targetAt, value: clampedVal }]);
  const index = inserted.findIndex(p => Math.abs(p.at - targetAt) < 0.0015);
  return { points: inserted, index: index >= 0 ? index : 1 };
}

/** Desplaza toda la curva de Sol o Luna hacia arriba o abajo conservando su forma. */
export function shiftLightEnvelope(
  points: readonly LightEnvelopePoint[],
  deltaValue: number,
): LightEnvelopePoint[] {
  return normalizeLightEnvelope(points.map(p => ({ at: p.at, value: p.value + deltaValue })));
}

/** Actualiza la curva multipunto de `sol` o `luna` y sincroniza el valor final en `cue.light`. */
export function setLightChannelEnvelope(
  cues: readonly Cue[],
  id: string,
  channel: 'sol' | 'luna',
  points: readonly LightEnvelopePoint[],
  startLight?: SceneLight,
): Cue[] {
  const clean = normalizeLightEnvelope(points);
  const endValue = clean[clean.length - 1].value;
  const isDefaultTwoPoint =
    startLight !== undefined && clean.length === 2 && Math.abs(clean[0].value - round(clamp(startLight[channel], 0, LIGHT_ENVELOPE_MAX))) < 0.005;
  const envKey = channel === 'sol' ? 'solEnvelope' : 'lunaEnvelope';
  return cues.map(c => {
    if (c.kind !== 'light' || c.id !== id) return c;
    const next: LightCue = {
      ...c,
      light: clampLight({ ...c.light, [channel]: endValue }),
    };
    if (isDefaultTwoPoint) {
      delete next[envKey];
    } else {
      next[envKey] = clean;
    }
    return next;
  });
}

/** Elimina las curvas multipunto personalizadas de Sol y Luna en un cue de luz. */
export function resetLightEnvelopes(cues: readonly Cue[], id: string): Cue[] {
  return cues.map(c => {
    if (c.kind !== 'light' || c.id !== id) return c;
    const copy: LightCue = { ...c };
    delete copy.solEnvelope;
    delete copy.lunaEnvelope;
    return copy;
  });
}

/**
 * Calcula el nuevo nivel objetivo (`sol` o `luna`) al arrastrar verticalmente en cualquier parte `u` ∈ [0, 1] de la curva.
 * Cerca del extremo derecho (`u >= 0.88`) sigue el puntero en posición absoluta; en el resto de la onda aplica delta 1:1 suave.
 */
export function computeLightDragTarget(
  startTarget: number,
  startPointerVal: number,
  currentPointerVal: number,
  u: number,
  max = LIGHT_LIMITS.sol[1],
): number {
  const next = u >= 0.88 ? currentPointerVal : startTarget + (currentPointerVal - startPointerVal);
  return round(clamp(next, 0, max));
}

// ——— Galope ———

export const gallopPoints = (cue: Extract<Cue, { kind: 'actor' }>): GallopPoint[] =>
  cue.gallopEnvelope ?? [{ at: 0, volume: cue.gallopVolume ?? 1 }, { at: 1, volume: cue.gallopVolume ?? 1 }];

const tidyGallop = (points: GallopPoint[]): GallopPoint[] => {
  const sorted = points
    .map(p => ({ at: round(clamp(p.at, 0, 1), 1000), volume: round(clamp(p.volume, 0, GALLOP_MAX_VOLUME)) }))
    .sort((a, b) => a.at - b.at)
    .filter((p, i, all) => i === 0 || p.at - all[i - 1].at > 0.0005);
  if (sorted[0]?.at !== 0) sorted.unshift({ at: 0, volume: sorted[0]?.volume ?? 1 });
  if (sorted.at(-1)!.at !== 1) sorted.push({ at: 1, volume: sorted.at(-1)!.volume });
  return sorted.slice(0, GALLOP_MAX_POINTS);
};

/** Sube o baja TODA la envolvente en decibelios (conserva la forma). */
export function gainGallop(points: readonly GallopPoint[], db: number): GallopPoint[] {
  const k = fromDb(db);
  return tidyGallop(points.map(p => ({ at: p.at, volume: p.volume * k })));
}

export const flatGallop = (volume = 1): GallopPoint[] => [{ at: 0, volume }, { at: 1, volume }];

/** Fundido de entrada o salida: `seconds` sobre una actuación de `duration` segundos. */
export function fadeGallop(points: readonly GallopPoint[], edge: 'in' | 'out', seconds: number, duration: number): GallopPoint[] {
  const f = clamp(seconds / Math.max(.05, duration), 0.001, .5);
  if (edge === 'in') {
    const keep = points.filter(p => p.at > f);
    return tidyGallop([{ at: 0, volume: 0 }, { at: f, volume: gallopVolumeAt([...points], f, 1) }, ...keep]);
  }
  const keep = points.filter(p => p.at < 1 - f);
  return tidyGallop([...keep, { at: 1 - f, volume: gallopVolumeAt([...points], 1 - f, 1) }, { at: 1, volume: 0 }]);
}

// ——— Cámara en Secuencia (velocidad y curva retrocompatibles) ———

export const SPEED_PRESETS = [0.5, 0.75, 1, 1.5, 2] as const;

/**
 * Regula la velocidad de un clip multiplicando su ritmo por `factor` (>1 = más rápido / menor duración; <1 = más lento / mayor duración).
 * Opera de forma determinista sobre `duration` y transiciones internas, manteniendo compatibilidad total con el modelo.
 */
export function scaleCueSpeed(cues: readonly Cue[], id: string, factor: number): Cue[] {
  if (!(factor > 0) || !Number.isFinite(factor)) return [...cues];
  return cues.map(c => {
    if (c.id !== id) return c;
    const duration = round(clamp(c.duration / factor, 0.1, 3600));
    if (c.kind === 'camera') {
      const transition = round(clamp(c.shot.transition / factor, 0, Math.min(30, duration)));
      return { ...c, duration, shot: { ...c.shot, transition } };
    }
    if (c.kind === 'cameraSwitch' && c.transition.kind === 'blend') {
      const blendDur = round(clamp(c.transition.duration / factor, 0.05, Math.min(30, duration)));
      return { ...c, duration, transition: { ...c.transition, duration: blendDur } };
    }
    return { ...c, duration };
  });
}

/** Cambia la curva de ritmo de cualquier clip de cámara (`camera`, `cameraMove` o `cameraSwitch` con mezcla). */
export function setCameraCueEasing(cues: readonly Cue[], id: string, easing: CameraEasing): Cue[] {
  return cues.map(c => {
    if (c.id !== id) return c;
    if (c.kind === 'cameraMove') return { ...c, easing };
    if (c.kind === 'camera') return { ...c, shot: { ...c.shot, easing } };
    if (c.kind === 'cameraSwitch' && c.transition.kind === 'blend') {
      return { ...c, transition: { ...c.transition, easing } };
    }
    return c;
  });
}

/** Cambia el tipo de transición de un `cameraSwitch` (corte ↔ mezcla). */
export function setCameraSwitchKind(cues: readonly Cue[], id: string, kind: 'cut' | 'blend', route: 'linear' | 'arc' = 'linear'): Cue[] {
  return cues.map(c => {
    if (c.id !== id || c.kind !== 'cameraSwitch') return c;
    if (kind === 'cut') return { ...c, transition: { kind: 'cut' } };
    const existing = c.transition.kind === 'blend' ? c.transition : null;
    const duration = existing ? existing.duration : round(clamp(Math.min(1, c.duration), 0.1, 30));
    return {
      ...c,
      duration: Math.max(c.duration, duration),
      transition: { kind: 'blend', duration, easing: existing?.easing ?? 'easeInOut', route: existing?.route ?? route },
    };
  });
}

// ——— Navegación compacta de pistas por desplegable ———

export type TrackFilterGroup = 'all' | 'camera' | 'audio' | 'light' | 'acting';
export type TrackFilter = TrackFilterGroup | `track:${string}`;

export const TRACK_FILTER_OPTIONS: { value: TrackFilterGroup; label: string }[] = [
  { value: 'all', label: 'Todas las pistas' },
  { value: 'camera', label: 'Cámara' },
  { value: 'audio', label: 'Audio' },
  { value: 'light', label: 'Iluminación' },
  { value: 'acting', label: 'Actuación y diálogo' },
];

export function matchesTrackFilter(
  rowId: string,
  filter: TrackFilter,
  customTracks?: readonly CustomTrack[],
): boolean {
  if (filter === 'all') return true;
  if (filter.startsWith('track:')) return rowId === filter.slice(6);
  if (rowId.startsWith('custom:')) {
    const tr = customTracks?.find(t => t.id === rowId.slice(7));
    if (!tr) return false;
    switch (filter) {
      case 'camera': return tr.kind === 'camera';
      case 'audio': return tr.kind === 'sound';
      case 'light': return tr.kind === 'light';
      case 'acting': return tr.kind === 'actor' || tr.kind === 'dialogue';
      default: return true;
    }
  }
  switch (filter) {
    case 'camera': return rowId === 'camera' || rowId.startsWith('camera:');
    case 'audio': return rowId === 'sound' || rowId === 'gallop-audio';
    case 'light': return rowId === 'light';
    case 'acting': return rowId.startsWith('actor:') || rowId === 'dialogue';
    default: return true;
  }
}

export function filterTrackRows<T extends { id: string }>(
  rows: readonly T[],
  filter: TrackFilter,
  customTracks?: readonly CustomTrack[],
): T[] {
  const filtered = rows.filter(r => matchesTrackFilter(r.id, filter, customTracks));
  return filtered.length ? filtered : [...rows];
}

// ——— Pistas personalizadas añadibles por el usuario ———

export const CUSTOM_TRACK_KIND_OPTIONS: { kind: CustomTrackKind; label: string; hint: string }[] = [
  { kind: 'sound', label: 'Sonido / Música', hint: 'Audio con forma de onda y curva de volumen' },
  { kind: 'light', label: 'Luz / Atmósfera', hint: 'Transiciones de Sol, Luna y clima' },
  { kind: 'camera', label: 'Cámara / Planos', hint: 'Encuadres y planos adicionales' },
  { kind: 'dialogue', label: 'Diálogo / Voz', hint: 'Intervenciones y subtítulos paralelos' },
  { kind: 'actor', label: 'Actuación', hint: 'Capa adicional de acciones de personaje' },
];

export function customTrackKindLabel(kind: CustomTrackKind): string {
  switch (kind) {
    case 'sound': return 'Sonido';
    case 'light': return 'Luz';
    case 'camera': return 'Cámara';
    case 'dialogue': return 'Diálogo';
    case 'actor': return 'Actuación';
  }
}

export function suggestCustomTrackName(sequence: Pick<Sequence, 'customTracks'>, kind: CustomTrackKind, actorName?: string): string {
  const existing = sequence.customTracks ?? [];
  const sameKindCount = existing.filter(t => t.kind === kind).length;
  const base = kind === 'actor' && actorName ? `${actorName} (capa)` : customTrackKindLabel(kind);
  return `${base} ${sameKindCount + 2}`;
}

export function findCustomTrack(sequence: Pick<Sequence, 'customTracks'>, trackKey: string): CustomTrack | undefined {
  if (!trackKey.startsWith('custom:')) return undefined;
  const id = trackKey.slice(7);
  return sequence.customTracks?.find(t => t.id === id);
}

export function addCustomTrack(
  sequence: Sequence,
  opts: { kind: CustomTrackKind; name?: string; actorId?: string; actorName?: string },
  uid: () => string = () => `trk-${crypto.randomUUID().slice(0, 8)}`,
): { sequence: Sequence; track: CustomTrack } {
  const existing = sequence.customTracks ?? [];
  if (existing.length >= 64) {
    throw new Error('Se alcanzó el máximo de 64 pistas personalizadas en este momento.');
  }
  const cleanName = (opts.name ?? '').trim().slice(0, 180) || suggestCustomTrackName(sequence, opts.kind, opts.actorName);
  const track: CustomTrack = {
    id: uid(),
    kind: opts.kind,
    name: cleanName,
    ...(opts.kind === 'actor' && opts.actorId ? { actorId: opts.actorId } : {}),
  };
  return {
    track,
    sequence: { ...sequence, customTracks: [...existing, track] },
  };
}

export function renameCustomTrack(sequence: Sequence, trackId: string, name: string): Sequence {
  const clean = name.trim().slice(0, 180);
  if (!clean) return sequence;
  const existing = sequence.customTracks ?? [];
  if (!existing.some(t => t.id === trackId)) return sequence;
  return {
    ...sequence,
    customTracks: existing.map(t => (t.id === trackId ? { ...t, name: clean } : t)),
  };
}

export function removeCustomTrack(sequence: Sequence, trackId: string): { sequence: Sequence; removedCues: number } {
  const existing = sequence.customTracks ?? [];
  const nextTracks = existing.filter(t => t.id !== trackId);
  const nextCues = sequence.cues.filter(c => c.trackId !== trackId);
  const removedCues = sequence.cues.length - nextCues.length;
  const nextSeq: Sequence = { ...sequence, cues: nextCues };
  if (nextTracks.length) nextSeq.customTracks = nextTracks;
  else delete nextSeq.customTracks;
  return { sequence: nextSeq, removedCues };
}
