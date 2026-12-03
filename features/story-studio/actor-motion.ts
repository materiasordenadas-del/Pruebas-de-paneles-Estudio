import type { Actor, Cue, MountFrame, Vec3 } from './model.ts';
import { routePoint } from './path.ts';
import { carryRiders } from './mount.ts';
import { sampleRootMotion, localToWorld, validRootMotion, compensatedPlacement } from './root-motion.ts';
import { cueReleaseTime } from '../../shared/contracts/mounted-motion.js';

export const mix = (a: Vec3, b: Vec3, t: number): Vec3 => a.map((v, i) => v + (b[i] - v) * t) as unknown as Vec3;

/**
 * Posición y rumbo que un cue de actor deja en `actors` cuando ha transcurrido la fracción `t` (0–1).
 * Única fuente de esta matemática: la usan el director (snapshot) y las cámaras (actores en cualquier instante).
 * Modifica `actors` en sitio, como hacía el director.
 */
export function applyActorMotion(actors: Actor[], cue: Extract<Cue, { kind: 'actor' }>, t: number) {
  const actor = actors.find(a => a.id === cue.actorId)!;
  // Jinete montado: su propio cue cambia su desfase sobre la silla; los cues de su montura lo llevan después (mount.ts).
  const before = { position: actor.position, rotation: actor.rotation };
  moveActor(actors, actor, cue, t);
  carryRiders(actors, actor.id, before);
}

function moveActor(actors: Actor[], actor: Actor, cue: Extract<Cue, { kind: 'actor' }>, t: number) {
  // Actuación que transporta al personaje (root motion declarado por el Taller, root-motion.ts): su avance se suma UNA
  // vez a la posición narrativa, en el espacio del actor al empezar el cue y escalado por su estatura. Al terminar,
  // el actor queda donde acabó (antes volvía al origen). Un camino o un destino explícitos mandan sobre él.
  const rm = cue.behavior?.rootMotion;
  if (rm && validRootMotion(rm) && !cue.path?.length && !cue.destination) {
    const d = sampleRootMotion(rm, t), [wx, wz] = localToWorld(d.x * actor.height, d.z * actor.height, actor.rotation);
    actor.position = [actor.position[0] + wx, actor.position[1], actor.position[2] + wz];
    actor.rotation += d.yaw;
  }
  if (cue.path?.length) {
    // Camino: pasa por sus puntos (y termina en el destino, si lo hay) mirando hacia donde anda.
    const route = routePoint(actor.position, cue.destination ? [...cue.path, cue.destination] : cue.path, t);
    actor.position = route.position;
    if (route.heading !== null && cue.rotation === undefined && !cue.lookAt) actor.rotation += Math.atan2(Math.sin(route.heading - actor.rotation), Math.cos(route.heading - actor.rotation)) * Math.min(1, t * 12);
  } else if (cue.destination) actor.position = mix(actor.position, cue.destination, t);
  if (cue.rotation !== undefined) actor.rotation += Math.atan2(Math.sin(cue.rotation - actor.rotation), Math.cos(cue.rotation - actor.rotation)) * t;
  if (cue.lookAt) {
    const other = actors.find(a => a.id === cue.lookAt)!;
    const facing = Math.atan2(other.position[0] - actor.position[0], other.position[2] - actor.position[2]);
    actor.rotation += Math.atan2(Math.sin(facing - actor.rotation), Math.cos(facing - actor.rotation)) * t;
  }
}

/**
 * Orden de aplicación de los cues de un momento: por inicio y, A IGUAL INICIO, primero los de un jinete y después los
 * de su montura, sea cual sea el orden de la lista. Es la política del ADR de la pelvis: «los cues propios del jinete
 * se aplican; después, el caballo lo lleva consigo» (jinete = caballo ∘ desfase). Así un giro simultáneo de caballo y
 * jinete da siempre el mismo resultado: el giro propio del jinete más el del caballo (antes 45° o 135° según la lista).
 * Cues que empiezan en instantes distintos se aplican en orden cronológico. El orden es estable en lo demás.
 */
export function motionOrder<C extends { at: number; kind: string; actorId?: string }>(cues: readonly C[], actors: readonly Pick<Actor, 'id' | 'montura'>[]): C[] {
  const rider = new Set(actors.filter(a => a.montura).map(a => a.id));
  const rank = (c: C) => (c.kind === 'actor' && c.actorId && rider.has(c.actorId) ? 0 : 1);
  return [...cues].map((c, i) => [c, i] as const).sort((a, b) => a[0].at - b[0].at || rank(a[0]) - rank(b[0]) || a[1] - b[1]).map(x => x[0]);
}

type Placement = { position: Vec3; rotation: number };
type ActorCue = Extract<Cue, { kind: 'actor' }>;
const placement = (actor: Actor): Placement => ({ position: [...actor.position] as unknown as Vec3, rotation: actor.rotation });

/** Evaluación sin liberaciones: registra las transformaciones de cada cue en un instante preciso. */
function motionAt(start: readonly Actor[], ordered: readonly Cue[], time: number) {
  const actors = structuredClone(start) as Actor[];
  const steps = new Map<string, { before: Placement; after: Actor }>();
  for (const cue of ordered) {
    if (cue.at > time || cue.kind !== 'actor') continue;
    const actor = actors.find(a => a.id === cue.actorId)!;
    const before = placement(actor);
    moveActor(actors, actor, cue, Math.min(1, (time - cue.at) / cue.duration));
    steps.set(cue.id, { before, after: structuredClone(actor) });
    carryRiders(actors, actor.id, before);
  }
  return { actors, steps };
}

/**
 * Único muestreo narrativo de actores para Director, cámaras y Taller. Un desmonte limita las transformaciones
 * que recibe el jinete a las del caballo al terminar la bajada; sus propios cues conservan su libertad y orden.
 */
export function sampleActorMotion(start: readonly Actor[], cues: readonly Cue[], localTime: number, carried: readonly MountFrame[] = []) {
  const ordered = motionOrder(cues, start), actors = structuredClone(start) as Actor[];
  const releases = new Map<string, { cue: ActorCue; at: number; horseId: string; sample: ReturnType<typeof motionAt>; frame: MountFrame }>();
  for (const cue of ordered) {
    if (cue.kind !== 'actor') continue;
    const actor = start.find(a => a.id === cue.actorId), at = cueReleaseTime(cue);
    if (!actor?.montura || at === undefined || at > localTime || releases.has(actor.id)) continue;
    const sample = motionAt(start, ordered, at), horse = sample.actors.find(a => a.id === actor.montura!.caballoId)!;
    const source = ordered.findLast((c): c is ActorCue => c.kind === 'actor' && c.actorId === horse.id && c.at <= at);
    const duration = source?.behavior?.duration ?? source?.duration ?? 1, elapsed = Math.max(0, at - (source?.at ?? 0));
    const u = source?.loop ? (elapsed % duration) / duration : Math.min(1, elapsed / Math.max(.05, source?.duration ?? duration));
    const frame: MountFrame = { actorId: actor.id, horseId: horse.id, cueId: cue.id, at, ...placement(horse), height: horse.height,
      ...(source?.behavior?.rootMotion ? { rootMotion: structuredClone(source.behavior.rootMotion) } : {}), u,
      ...(cue.behavior?.releasePose ? { releasePose: structuredClone(cue.behavior.releasePose) } : {}) };
    releases.set(actor.id, { cue, at, horseId: horse.id, sample, frame });
  }
  const landed = new Set<string>();
  const land = (actor: Actor, frame: MountFrame) => {
    const pose = frame.releasePose;
    if (pose) {
      const h = validRootMotion(frame.rootMotion) ? compensatedPlacement(frame.position, frame.rotation, frame.height, frame.rootMotion!, frame.u) : frame;
      const turn = h.rotation - frame.rotation;
      const [rx, rz] = localToWorld(actor.position[0] - frame.position[0], actor.position[2] - frame.position[2], turn);
      const rotation = actor.rotation + turn, [dx, dz] = localToWorld(pose.position[0] * actor.height, pose.position[2] * actor.height, rotation);
      actor.position = [h.position[0] + rx + dx, actor.position[1] + pose.position[1] * actor.height, h.position[2] + rz + dz];
      actor.rotation = rotation + pose.rotation;
    }
    delete actor.montura; landed.add(actor.id);
  };
  for (const cue of ordered) {
    if (cue.at > localTime || cue.kind !== 'actor') continue;
    const actor = actors.find(a => a.id === cue.actorId)!, release = releases.get(actor.id);
    if (release && cue.at >= release.at && cue.id !== release.cue.id && !landed.has(actor.id)) land(actor, release.frame);
    const before = placement(actor);
    moveActor(actors, actor, cue, Math.min(1, (localTime - cue.at) / cue.duration));
    for (const rider of actors) {
      if (rider.montura?.caballoId !== actor.id) continue;
      const release = releases.get(rider.id);
      if (!release) carryRiders([actor, rider], actor.id, before);
      else {
        const step = release.sample.steps.get(cue.id);
        if (step) carryRiders([step.after, rider], actor.id, step.before);
      }
    }
  }
  let mountFrames = structuredClone(carried).map(frame => ({ ...frame, at: 0 })) as MountFrame[];
  for (const [actorId, release] of releases) {
    const actor = actors.find(a => a.id === actorId)!;
    if (!landed.has(actorId)) land(actor, release.frame);
    mountFrames = mountFrames.filter(f => f.actorId !== actorId);
    mountFrames.push(release.frame);
  }
  // Otra acción corporal sustituye la pose terminal y su marco horneado. La posición narrativa liberada permanece.
  mountFrames = mountFrames.flatMap(frame => {
    const replaced = ordered.some(c => c.kind === 'actor' && c.actorId === frame.actorId && c.at <= localTime &&
      c.id !== frame.cueId && (!releases.has(frame.actorId) || c.at >= releases.get(frame.actorId)!.at));
    return !replaced ? [frame] : frame.releasePose ? [{ ...frame, poseHeld: false }] : [];
  });
  return { actors, mountFrames };
}

/** Actores al cabo de `localTime` segundos de un momento, desde `start` (no se modifica). */
export function actorsAfter(start: readonly Actor[], sorted: readonly Cue[], localTime: number): Actor[] {
  return sampleActorMotion(start, sorted, localTime).actors;
}
