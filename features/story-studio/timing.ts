import type { Cue, Sequence } from './model.ts';

/** 'camera' = Switcher (cues `camera` antiguos y `cameraSwitch`); `camera:<id>` = movimientos de una cámara; `custom:<id>` = pista añadida por el usuario. */
export type TrackKey = 'camera' | 'dialogue' | 'sound' | 'light' | `actor:${string}` | `camera:${string}` | `custom:${string}`;
export const cueTrack = (cue: Cue): TrackKey =>
  cue.trackId
    ? `custom:${cue.trackId}`
    : cue.kind === 'actor'
      ? `actor:${cue.actorId}`
      : cue.kind === 'cameraSwitch'
        ? 'camera'
        : cue.kind === 'cameraMove'
          ? `camera:${cue.cameraId}`
          : cue.kind;

const round = (n: number) => Math.round(n * 100) / 100;
const EPSILON = 1e-6;

/** First free instant on a track at or after the playhead, so new cues never stack at 0 s. */
export function nextCueStart(sequence: Sequence, track: TrackKey, playhead: number): number {
  const busy = sequence.cues.filter(c => cueTrack(c) === track);
  let at = Math.max(0, Number.isFinite(playhead) ? playhead : 0);
  for (let guard = 0; guard <= busy.length; guard++) {
    const overlap = busy.find(c => at >= c.at - EPSILON && at < c.at + c.duration - EPSILON);
    if (!overlap) break;
    at = overlap.at + overlap.duration;
  }
  return round(at);
}
