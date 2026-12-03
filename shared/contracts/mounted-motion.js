/** Fin del vínculo de transporte, en segundos del clip. `attachedUntil` sigue siendo el inicio del desmonte/riendas. */
export function mountedReleaseAt(mounted, duration) {
  if (!mounted || typeof mounted !== 'object' || !(Number.isFinite(duration) && duration > 0)) return undefined;
  const valid = value => Number.isFinite(value) && value >= 0 && value <= duration;
  if (mounted.releaseAt !== undefined) return valid(mounted.releaseAt) ? mounted.releaseAt : undefined;
  const doc = mounted.doc;
  if (!(Number.isFinite(doc?.fps) && doc.fps > 0) || !Array.isArray(doc.strips)) return undefined;
  const strip = doc.strips.find(item => item?.label === 'Desmonte' && !item.mute);
  if (!strip || !Number.isFinite(strip.start) || !Number.isFinite(strip.len) || strip.start < 0 || strip.len <= 0) return undefined;
  const releaseAt = (strip.start + strip.len) / doc.fps;
  return valid(releaseAt) ? releaseAt : undefined;
}

/** Transformación del contenedor narrativo al aterrizar, medida en estaturas; no es root motion del jinete. */
export function validMountedReleasePose(value) {
  return !!value && value.unit === 'stature' && Array.isArray(value.position) && value.position.length === 3 &&
    value.position.every(Number.isFinite) && Number.isFinite(value.rotation);
}

/** Fin de una escena montada que aún se está editando, antes de existir una referencia horneada. */
export function mountedSceneReleaseAt(pasos) {
  if (!Array.isArray(pasos)) return undefined;
  const standing = pasos.find(step => step?.depie && Number.isFinite(step.t0) && step.t0 >= 0);
  if (standing) return standing.t0;
  const dismount = pasos.find(step => step?.desmonte && Number.isFinite(step.t0) && step.t0 >= 0 && Number.isFinite(step.dur) && step.dur > 0);
  return dismount ? dismount.t0 + dismount.dur : undefined;
}

/** Primer final del desmonte expresado en el reloj narrativo del cue, sin depender de la reproducción anterior. */
export function cueReleaseTime(cue) {
  const releaseAt = cue?.behavior?.releaseAt, duration = cue?.behavior?.duration;
  if (!Number.isFinite(releaseAt) || releaseAt < 0 || !Number.isFinite(duration) || duration <= 0 || releaseAt > duration ||
      !Number.isFinite(cue?.at) || !Number.isFinite(cue?.duration) || cue.duration <= 0) return undefined;
  const time = cue.at + (cue.loop ? releaseAt : releaseAt / duration * cue.duration);
  return time <= cue.at + cue.duration ? time : undefined;
}

/** Un reloj de clip compartido por motor y Taller: el desmonte llega al final y permanece allí. */
export function behaviorPlaybackTime(time, cue, duration) {
  if (Number.isFinite(cue?.holdTime)) time = cue.holdTime;
  if (cue?.loop) {
    if (!Number.isFinite(duration) || duration <= 0) return 0;
    const elapsed = Math.max(0, time - (cue.at || 0));
    return cueReleaseTime(cue) !== undefined ? Math.min(duration, elapsed) : elapsed % duration;
  }
  return Math.min(duration, Math.max(0, (time - (cue?.at || 0)) / Math.max(.05, cue?.duration ?? duration) * duration));
}
