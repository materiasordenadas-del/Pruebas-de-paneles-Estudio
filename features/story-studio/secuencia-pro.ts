/**
 * Secuencia Pro (copia de prueba del panel «Secuencia»): operaciones puras que la copia usa para editar luz,
 * sonido y galope DENTRO de la línea de tiempo. No cambia el modelo: solo produce cues válidos del modelo actual
 * (light.ts, model.ts y gallop-audio-contract.js), así que lo editado aquí se guarda y se reabre igual que siempre.
 */
import type { CameraEasing } from './motion-easing.ts';
import { LIGHT_LIMITS, sampleLight, type SceneLight } from './light.ts';
import type { Cue } from './model.ts';
import {
  GALLOP_MAX_POINTS, GALLOP_MAX_VOLUME, gallopVolumeAt, type GallopPoint,
} from '../../SpanStories-Ciudades/engine/ColinaEsmeralda/gallop-audio-contract.js';

type LightCue = Extract<Cue, { kind: 'light' }>;
type SoundCue = Extract<Cue, { kind: 'sound' }>;

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));
const round = (v: number, step = 100) => Math.round(v * step) / step;

/** Curva de sol y luna entre `from` y `to` (segundos), muestreada como la reproduce el motor. */
export function lightCurve(cues: readonly Cue[], start: SceneLight, from: number, to: number, samples = 48) {
  const out: { t: number; sol: number; luna: number }[] = [];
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
  opts: { light?: SceneLight; label?: string; duration?: number; easing?: CameraEasing } = {},
  uid: () => string = () => `cue-${crypto.randomUUID()}`,
): { cues: Cue[]; id: string } {
  const light = opts.light ?? sampleLight(cues, Math.max(0, at), start);
  const id = uid();
  const cue: LightCue = {
    id, kind: 'light', at: round(Math.max(0, at)), duration: Math.max(.1, opts.duration ?? 2),
    light: { sol: round(clamp(light.sol, ...LIGHT_LIMITS.sol)), luna: round(clamp(light.luna, ...LIGHT_LIMITS.luna)) },
    easing: opts.easing ?? 'easeInOut', label: opts.label ?? 'Luz',
  };
  return { cues: [...cues, cue], id };
}

/** Cambia el destino (sol y/o luna) de una transición de luz, dentro de los límites del modelo. */
export function setLightTarget(cues: readonly Cue[], id: string, patch: Partial<SceneLight>): Cue[] {
  return cues.map(c => c.kind === 'light' && c.id === id ? {
    ...c,
    light: {
      sol: patch.sol === undefined ? c.light.sol : round(clamp(patch.sol, ...LIGHT_LIMITS.sol)),
      luna: patch.luna === undefined ? c.light.luna : round(clamp(patch.luna, ...LIGHT_LIMITS.luna)),
    },
  } : c);
}

export function setCueEasing(cues: readonly Cue[], id: string, easing: CameraEasing): Cue[] {
  return cues.map(c => c.kind === 'light' && c.id === id ? { ...c, easing } : c);
}

export function setLightLabel(cues: readonly Cue[], id: string, label: string): Cue[] {
  const clean = label.trim().slice(0, 180);
  return clean ? cues.map(c => c.kind === 'light' && c.id === id ? { ...c, label: clean } : c) : [...cues];
}

/** Volumen de un sonido (0–1, el máximo que acepta el reproductor del navegador). */
export function setSoundVolume(cues: readonly Cue[], id: string, volume: number): Cue[] {
  return cues.map(c => c.kind === 'sound' && c.id === id ? { ...c, volume: round(clamp(volume, 0, 1)) } as SoundCue : c);
}

export const toDb = (gain: number) => gain <= 0.0001 ? -Infinity : 20 * Math.log10(gain);
export const fromDb = (db: number) => Math.pow(10, db / 20);
export const dbLabel = (gain: number) => {
  const db = toDb(gain);
  return Number.isFinite(db) ? `${db > 0 ? '+' : ''}${db.toFixed(1)} dB` : '−∞ dB';
};

// ——— Galope ———

export const gallopPoints = (cue: Extract<Cue, { kind: 'actor' }>): GallopPoint[] =>
  cue.gallopEnvelope ?? [{ at: 0, volume: cue.gallopVolume ?? 1 }, { at: 1, volume: cue.gallopVolume ?? 1 }];

const tidy = (points: GallopPoint[]): GallopPoint[] => {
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
  return tidy(points.map(p => ({ at: p.at, volume: p.volume * k })));
}

export const flatGallop = (volume = 1): GallopPoint[] => [{ at: 0, volume }, { at: 1, volume }];

/** Fundido de entrada o salida: `seconds` sobre una actuación de `duration` segundos. */
export function fadeGallop(points: readonly GallopPoint[], edge: 'in' | 'out', seconds: number, duration: number): GallopPoint[] {
  const f = clamp(seconds / Math.max(.05, duration), 0.001, .5);
  if (edge === 'in') {
    const keep = points.filter(p => p.at > f);
    return tidy([{ at: 0, volume: 0 }, { at: f, volume: gallopVolumeAt([...points], f, 1) }, ...keep]);
  }
  const keep = points.filter(p => p.at < 1 - f);
  return tidy([...keep, { at: 1 - f, volume: gallopVolumeAt([...points], 1 - f, 1) }, { at: 1, volume: 0 }]);
}
