import {
  cueEnd,
  sequenceDuration,
  type Cue,
  type Sequence,
  type StudioProject,
  type StudioScene,
} from './model.ts';
import { deleteCue, snapCue } from './editing.ts';
import { cueTrack, nextCueStart, type TrackKey } from './timing.ts';
import { sliceGallopEnvelope } from '../../SpanStories-Ciudades/engine/ColinaEsmeralda/gallop-audio-contract.js';

const round = (n: number) => Math.round(n * 100) / 100;
const MIN_DURATION = 0.05;
const MAX_TIME = 3600;
const MAX_CUES = 1000;
const EPSILON = 1e-6;

function locate(project: StudioProject, sequenceId: string): { scene: StudioScene; sequence: Sequence; index: number } {
  for (const scene of project.scenes) {
    const index = scene.sequences.findIndex(s => s.id === sequenceId);
    if (index >= 0) return { scene, sequence: scene.sequences[index], index };
  }
  throw new Error('El momento ya no existe.');
}

function clampTransitions(cue: Cue): Cue {
  if (cue.kind === 'camera') {
    return { ...cue, shot: { ...cue.shot, transition: round(Math.min(cue.shot.transition, cue.duration)) } };
  }
  if (cue.kind === 'cameraSwitch' && cue.transition.kind === 'blend') {
    return {
      ...cue,
      transition: { ...cue.transition, duration: round(Math.max(MIN_DURATION, Math.min(cue.transition.duration, cue.duration))) },
    };
  }
  return cue;
}

function stripOrigin(cue: Cue): Cue {
  if (cue.kind === 'actor' || cue.kind === 'cameraSwitch') {
    const copy = structuredClone(cue);
    delete copy.origin;
    return copy;
  }
  return structuredClone(cue);
}

/**
 * Splits a cue into two contiguous cues at `splitTime`.
 * Interpolates `cameraMove` progress (`from`/`to`) and clamps camera transitions.
 */
export function splitCue(
  project: StudioProject,
  sequenceId: string,
  cueId: string,
  splitTime: number,
  uid: () => string = () => `cue-${crypto.randomUUID()}`,
): { project: StudioProject; firstId: string; secondId: string } {
  const copy = structuredClone(project);
  const { sequence } = locate(copy, sequenceId);
  const index = sequence.cues.findIndex(c => c.id === cueId);
  if (index < 0) throw new Error('La acción ya no existe.');
  if (sequence.cues.length >= MAX_CUES) throw new Error('El momento alcanzó el máximo de 1000 acciones.');

  const original = sequence.cues[index];
  const cut = round(splitTime);
  const firstDuration = round(cut - original.at);
  const secondDuration = round(original.at + original.duration - cut);
  if (firstDuration < MIN_DURATION || secondDuration < MIN_DURATION) {
    throw new Error('Coloca el corte dentro de la acción (al menos 0,05 s a cada lado).');
  }

  const ratio = firstDuration / original.duration;
  let first: Cue = { ...structuredClone(original), duration: firstDuration };
  let second: Cue = { ...stripOrigin(original), id: uid(), at: cut, duration: secondDuration };

  if (first.kind === 'actor' && second.kind === 'actor' && first.gallopEnvelope) {
    second.gallopEnvelope = sliceGallopEnvelope(first.gallopEnvelope, ratio, 1);
    first.gallopEnvelope = sliceGallopEnvelope(first.gallopEnvelope, 0, ratio);
  }
  if (first.kind === 'camera' && second.kind === 'camera') {
    first = clampTransitions(first);
    second = { ...second, shot: { ...second.shot, transition: 0 } };
  } else if (first.kind === 'cameraSwitch' && second.kind === 'cameraSwitch') {
    first = clampTransitions(first);
    second = { ...second, transition: { kind: 'cut' } };
  } else if (first.kind === 'cameraMove' && second.kind === 'cameraMove') {
    const mid = round(Math.max(0, Math.min(1, first.from + (first.to - first.from) * ratio)));
    first = { ...first, to: mid };
    second = { ...second, from: mid };
  }

  sequence.cues.splice(index, 1, first, second);
  return { project: copy, firstId: first.id, secondId: second.id };
}

/**
 * Trims the start or end of a cue to `targetTime`.
 * Preserves camera transitions within bounds and interpolates `cameraMove` endpoints.
 */
export function trimCueEdge(
  project: StudioProject,
  sequenceId: string,
  cueId: string,
  edge: 'start' | 'end',
  targetTime: number,
): StudioProject {
  const copy = structuredClone(project);
  const { sequence } = locate(copy, sequenceId);
  const index = sequence.cues.findIndex(c => c.id === cueId);
  if (index < 0) throw new Error('La acción ya no existe.');

  const original = sequence.cues[index];
  const t = round(Math.max(0, Math.min(MAX_TIME, targetTime)));
  const end = round(original.at + original.duration);

  if (edge === 'start') {
    const nextDuration = round(end - t);
    if (nextDuration < MIN_DURATION) {
      throw new Error('El recorte dejaría la acción con menos de 0,05 s.');
    }
    const ratio = (t - original.at) / original.duration;
    let updated: Cue = { ...structuredClone(original), at: t, duration: nextDuration };
    if (updated.kind === 'actor' && updated.gallopEnvelope && ratio > 0 && ratio < 1)
      updated.gallopEnvelope = sliceGallopEnvelope(updated.gallopEnvelope, ratio, 1);
    if (updated.kind === 'cameraMove' && ratio >= 0 && ratio <= 1) {
      const nextFrom = round(Math.max(0, Math.min(1, updated.from + (updated.to - updated.from) * ratio)));
      updated = { ...updated, from: nextFrom };
    }
    sequence.cues[index] = clampTransitions(updated);
    return copy;
  }

  const nextDuration = round(t - original.at);
  if (nextDuration < MIN_DURATION) {
    throw new Error('El recorte dejaría la acción con menos de 0,05 s.');
  }
  const ratio = nextDuration / original.duration;
  let updated: Cue = { ...structuredClone(original), duration: nextDuration };
  if (updated.kind === 'actor' && updated.gallopEnvelope && ratio < 1)
    updated.gallopEnvelope = sliceGallopEnvelope(updated.gallopEnvelope, 0, ratio);
  if (updated.kind === 'cameraMove' && ratio >= 0 && ratio <= 1) {
    const nextTo = round(Math.max(0, Math.min(1, updated.from + (updated.to - updated.from) * ratio)));
    updated = { ...updated, to: nextTo };
  }
  sequence.cues[index] = clampTransitions(updated);
  return copy;
}

export type LoopCueMode =
  | { kind: 'count'; count: number }
  | { kind: 'until'; endTime: number; stopAtNext?: boolean };

/**
 * Repeats a cue contiguously right after itself, either a fixed total number of cycles (`count`, e.g. 2..20)
 * or filling up to `endTime` (trims the final cycle if needed, optionally stopping before the next cue on the same track).
 */
export function loopCue(
  project: StudioProject,
  sequenceId: string,
  cueId: string,
  mode: LoopCueMode,
  uid: () => string = () => `cue-${crypto.randomUUID()}`,
): { project: StudioProject; createdIds: string[] } {
  const copy = structuredClone(project);
  const { sequence } = locate(copy, sequenceId);
  const original = sequence.cues.find(c => c.id === cueId);
  if (!original) throw new Error('La acción ya no existe.');

  const step = original.duration;
  const startCursor = round(original.at + step);
  const track = cueTrack(original);
  const createdIds: string[] = [];

  if (mode.kind === 'count') {
    const total = Math.floor(mode.count);
    if (!Number.isFinite(total) || total < 2) throw new Error('Indica al menos 2 repeticiones para el loop.');
    const extra = total - 1;
    if (sequence.cues.length + extra > MAX_CUES) {
      throw new Error('El loop superaría el máximo de 1000 acciones en este momento.');
    }
    for (let i = 0; i < extra; i++) {
      const at = round(startCursor + i * step);
      if (at > MAX_TIME) break;
      const id = uid();
      const cloned = clampTransitions({ ...stripOrigin(original), id, at });
      sequence.cues.push(cloned);
      createdIds.push(id);
    }
    if (!createdIds.length) throw new Error('No hay espacio temporal disponible para repetir esta acción.');
    return { project: copy, createdIds };
  }

  let limit = round(Math.min(MAX_TIME, mode.endTime));
  if (mode.stopAtNext) {
    const nextStart = sequence.cues
      .filter(c => c.id !== original.id && cueTrack(c) === track && c.at >= startCursor - EPSILON)
      .reduce((min, c) => Math.min(min, c.at), Infinity);
    if (Number.isFinite(nextStart)) {
      limit = Math.min(limit, round(nextStart));
    }
  }

  if (limit <= startCursor + MIN_DURATION - EPSILON) {
    throw new Error('No hay espacio libre después de esta acción para generar el loop.');
  }

  let cursor = startCursor;
  while (cursor < limit - MIN_DURATION + EPSILON) {
    if (sequence.cues.length >= MAX_CUES) break;
    const remaining = round(limit - cursor);
    const dur = remaining >= step - EPSILON ? step : remaining;
    if (dur < MIN_DURATION) break;
    const id = uid();
    let cloned: Cue = { ...stripOrigin(original), id, at: cursor, duration: round(dur) };
    if (cloned.kind === 'cameraMove' && dur < step - EPSILON) {
      const ratio = dur / step;
      const partialTo = round(Math.max(0, Math.min(1, cloned.from + (cloned.to - cloned.from) * ratio)));
      cloned = { ...cloned, to: partialTo };
    }
    sequence.cues.push(clampTransitions(cloned));
    createdIds.push(id);
    cursor = round(cursor + dur);
  }

  if (!createdIds.length) {
    throw new Error('No hay espacio suficiente para generar el loop.');
  }
  return { project: copy, createdIds };
}

/**
 * Pastes a copied cue into the sequence at `at` (or next free slot if `avoidOverlap` is true).
 * Adapts `actorId` or `cameraId` when targeting a compatible track; rejects incompatible behavior models cleanly.
 */
export function pasteCue(
  project: StudioProject,
  sequenceId: string,
  clipboard: Cue,
  options: { at: number; targetTrack?: TrackKey; snap?: boolean; avoidOverlap?: boolean },
  uid: () => string = () => `cue-${crypto.randomUUID()}`,
): { project: StudioProject; id: string; note?: string } {
  const copy = structuredClone(project);
  const { scene, sequence } = locate(copy, sequenceId);
  if (sequence.cues.length >= MAX_CUES) throw new Error('El momento alcanzó el máximo de 1000 acciones.');

  let pasted = stripOrigin(clipboard);
  pasted.id = uid();
  let note: string | undefined;

  const targetCustom = options.targetTrack?.startsWith('custom:')
    ? sequence.customTracks?.find(t => t.id === options.targetTrack!.slice(7))
    : undefined;

  const isCompatibleCustom = (cue: Cue, kind: NonNullable<typeof targetCustom>['kind']) => {
    if (kind === 'camera') return cue.kind === 'camera' || cue.kind === 'cameraSwitch' || cue.kind === 'cameraMove';
    return cue.kind === kind;
  };

  if (pasted.kind === 'actor') {
    let actorCue = pasted;
    const requestedActorId = options.targetTrack?.startsWith('actor:')
      ? options.targetTrack.slice(6)
      : targetCustom?.kind === 'actor'
        ? targetCustom.actorId
        : undefined;
    const targetActor = requestedActorId ? scene.actors.find(a => a.id === requestedActorId) : undefined;
    const originalActor = scene.actors.find(a => a.id === actorCue.actorId);

    if (targetActor) {
      if (actorCue.behavior && actorCue.behavior.characterId !== targetActor.characterId) {
        if (originalActor && actorCue.behavior.characterId === originalActor.characterId) {
          note = `La actuación «${actorCue.behavior.name}» es exclusiva del modelo de ${originalActor.name}; se pegó en su pista.`;
        } else {
          throw new Error(`La actuación «${actorCue.behavior.name}» no es compatible con el modelo de ${targetActor.name}.`);
        }
      } else {
        actorCue = { ...actorCue, actorId: targetActor.id };
      }
    } else if (!originalActor) {
      const compatible = actorCue.behavior
        ? scene.actors.find(a => a.characterId === actorCue.behavior!.characterId)
        : scene.actors[0];
      if (!compatible) {
        throw new Error('No hay un personaje compatible en esta escena para pegar esta actuación.');
      }
      actorCue = { ...actorCue, actorId: compatible.id };
    }
    if (actorCue.lookAt && !scene.actors.some(a => a.id === actorCue.lookAt)) {
      delete actorCue.lookAt;
    }
    pasted = actorCue;
  } else if (pasted.kind === 'cameraMove') {
    let moveCue = pasted;
    const requestedCamId = options.targetTrack?.startsWith('camera:') ? options.targetTrack.slice(7) : undefined;
    const targetCam = requestedCamId ? scene.cameras?.find(c => c.id === requestedCamId) : undefined;
    if (targetCam) {
      moveCue = { ...moveCue, cameraId: targetCam.id };
    } else if (!scene.cameras?.some(c => c.id === moveCue.cameraId)) {
      throw new Error('La cámara de este movimiento no existe en esta escena.');
    }
    pasted = moveCue;
  } else if (pasted.kind === 'cameraSwitch') {
    const switchCamId = pasted.cameraId;
    if (!scene.cameras?.some(c => c.id === switchCamId)) {
      throw new Error('La cámara referenciada no existe en esta escena.');
    }
  } else if (pasted.kind === 'dialogue') {
    const speakerId = pasted.speakerId;
    if (speakerId && !scene.actors.some(a => a.id === speakerId)) {
      pasted = { ...pasted, speakerId: null };
    }
  }

  if (targetCustom && isCompatibleCustom(pasted, targetCustom.kind)) {
    pasted.trackId = targetCustom.id;
  } else if (options.targetTrack && !options.targetTrack.startsWith('custom:')) {
    delete pasted.trackId;
  } else if (pasted.trackId && !sequence.customTracks?.some(t => t.id === pasted.trackId)) {
    delete pasted.trackId;
  }

  const track = cueTrack(pasted);
  const rawAt = Math.max(0, Math.min(MAX_TIME, Number.isFinite(options.at) ? options.at : 0));
  let at = options.avoidOverlap ? nextCueStart(sequence, track, rawAt) : round(rawAt);
  if (options.snap && !options.avoidOverlap) {
    at = snapCue(sequence, pasted.id, at, pasted.duration).at;
  }
  pasted.at = round(Math.max(0, Math.min(MAX_TIME, at)));
  sequence.cues.push(clampTransitions(pasted));
  return { project: copy, id: pasted.id, note };
}

/**
 * Deletes a cue and shifts all later cues on the same track earlier by the removed cue's duration (ripple delete).
 */
export function rippleDeleteCue(project: StudioProject, sequenceId: string, cueId: string): StudioProject {
  const { sequence: beforeSeq } = locate(project, sequenceId);
  const removed = beforeSeq.cues.find(c => c.id === cueId);
  if (!removed) throw new Error('La acción ya no existe.');
  const track = cueTrack(removed);
  const removedEnd = cueEnd(removed);
  const shift = removed.duration;

  const afterDelete = deleteCue(project, sequenceId, cueId);
  const { sequence } = locate(afterDelete, sequenceId);
  for (const cue of sequence.cues) {
    if (cueTrack(cue) === track && cue.at >= removedEnd - EPSILON) {
      cue.at = round(Math.max(0, cue.at - shift));
    }
  }
  return afterDelete;
}

/** Moves a cue to `at`, optionally snapping to other cue edges. */
export function moveCueTo(
  project: StudioProject,
  sequenceId: string,
  cueId: string,
  at: number,
  snap = false,
): StudioProject {
  const copy = structuredClone(project);
  const { sequence } = locate(copy, sequenceId);
  const cue = sequence.cues.find(c => c.id === cueId);
  if (!cue) throw new Error('La acción ya no existe.');
  const clamped = round(Math.max(0, Math.min(MAX_TIME, at)));
  cue.at = snap ? snapCue(sequence, cue.id, clamped, cue.duration).at : clamped;
  return copy;
}

/** Snaps a cue directly after the immediately preceding cue on the same track. */
export function chainCueToPrevious(project: StudioProject, sequenceId: string, cueId: string): StudioProject {
  const copy = structuredClone(project);
  const { sequence } = locate(copy, sequenceId);
  const cue = sequence.cues.find(c => c.id === cueId);
  if (!cue) throw new Error('La acción ya no existe.');
  const track = cueTrack(cue);
  const prev = sequence.cues
    .filter(c => c.id !== cue.id && cueTrack(c) === track && c.at < cue.at + EPSILON)
    .sort((a, b) => cueEnd(b) - cueEnd(a))[0];
  if (!prev) {
    cue.at = 0;
    return copy;
  }
  cue.at = round(Math.min(MAX_TIME, cueEnd(prev)));
  return copy;
}

/** Resizes a cue's duration cleanly while keeping camera transitions valid. */
export function resizeCueDuration(
  project: StudioProject,
  sequenceId: string,
  cueId: string,
  duration: number,
): StudioProject {
  const copy = structuredClone(project);
  const { sequence } = locate(copy, sequenceId);
  const index = sequence.cues.findIndex(c => c.id === cueId);
  if (index < 0) throw new Error('La acción ya no existe.');
  const nextDuration = round(Math.max(MIN_DURATION, Math.min(MAX_TIME, duration)));
  sequence.cues[index] = clampTransitions({ ...sequence.cues[index], duration: nextDuration });
  return copy;
}

/** Removes all cues on a specific track in the sequence (preserving autoDirection.suppressed via deleteCue). */
export function clearTrack(
  project: StudioProject,
  sequenceId: string,
  track: TrackKey,
): { project: StudioProject; removed: number } {
  const { sequence } = locate(project, sequenceId);
  const targets = sequence.cues.filter(c => cueTrack(c) === track).map(c => c.id);
  if (!targets.length) throw new Error('Esta pista ya está vacía.');
  let current = project;
  let removed = 0;
  for (const id of targets) {
    const seq = locate(current, sequenceId).sequence;
    if (seq.cues.some(c => c.id === id)) {
      current = deleteCue(current, sequenceId, id);
      removed++;
    }
  }
  return { project: current, removed };
}

/** Computes the next cue start on the same track after `cue` (or `null` if none). */
export function nextCueOnTrackAfter(sequence: Sequence, cue: Cue): number | null {
  const track = cueTrack(cue);
  const end = cue.at + cue.duration;
  const next = sequence.cues
    .filter(c => c.id !== cue.id && cueTrack(c) === track && c.at >= end - EPSILON)
    .reduce((min, c) => Math.min(min, c.at), Infinity);
  return Number.isFinite(next) ? round(next) : null;
}

/** Helper to get moment end time cleanly. */
export function momentEndTime(sequence: Sequence): number {
  return round(sequenceDuration(sequence));
}
