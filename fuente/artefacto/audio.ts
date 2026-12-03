/**
 * Audio del arnés. Sonidos: como useStudioAudio.ts (un <audio> por cue, volume = cue.volume, sincronizado al tiempo).
 * Galope: los cuatro WAV reales de Rocinante en los contactos de ROCINANTE_CONTACTS con la intensidad de
 * gallopVolumeAt (mismo contrato que HorseGallopAudio3D.js, sin el posicionamiento 3D).
 */
import { useEffect, useRef } from 'react';
import {
  GALLOP_STRIDES_PER_CLIP, ROCINANTE_CONTACTS, gallopVolumeAt,
} from '@/SpanStories-Ciudades/engine/ColinaEsmeralda/gallop-audio-contract.js';
import { cueEnd, type Cue, type Sequence } from '@/features/story-studio/model';

const HOOF_FILES = ['trasero-izquierdo', 'trasero-derecho', 'delantero-derecho', 'delantero-izquierdo'];
type ActorCue = Extract<Cue, { kind: 'actor' }>;
const isGallop = (c: Cue): c is ActorCue => c.kind === 'actor' && c.behavior?.characterId === 'rocinante' &&
  (/\bgalope\b/i.test(c.behavior.name) || c.gallopEnvelope !== undefined || c.gallopVolume !== undefined);

export function useArtifactAudio(sequence: Sequence, time: number, playing: boolean) {
  const ctx = useRef<AudioContext | null>(null);
  const buffers = useRef<AudioBuffer[] | null>(null);
  const hits = useRef(new Set<string>());
  const clock = useRef({ ctx: 0, seq: 0 });
  const media = useRef(new Map<string, HTMLAudioElement>());
  const lastTime = useRef(0);

  useEffect(() => {
    if (!playing) { for (const a of media.current.values()) a.pause(); hits.current.clear(); return; }
    if (!ctx.current) {
      ctx.current = new AudioContext();
      void Promise.all(HOOF_FILES.map(async n => {
        const r = await fetch(`audio/${n}.wav`); if (!r.ok) throw new Error(String(r.status));
        return ctx.current!.decodeAudioData(await r.arrayBuffer());
      })).then(b => { buffers.current = b; }).catch(() => { buffers.current = null; });
    }
    void ctx.current.resume();
    clock.current = { ctx: ctx.current.currentTime, seq: time };
    hits.current.clear();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing]);

  useEffect(() => {
    // Un salto del cabezal (no el avance normal) reinicia el reloj del audio.
    if (playing && ctx.current && Math.abs(time - lastTime.current) > .3) { clock.current = { ctx: ctx.current.currentTime, seq: time }; hits.current.clear(); }
    lastTime.current = time;
    if (!playing || !ctx.current) return;
    const ac = ctx.current;
    if (buffers.current) for (const cue of sequence.cues.filter(isGallop)) {
      const clipDuration = cue.behavior?.duration ?? cue.duration;
      const stride = (cue.loop ? clipDuration : cue.duration) / GALLOP_STRIDES_PER_CLIP;
      if (!(stride > 0)) continue;
      for (let s = 0; s * stride < cue.duration + stride; s++) ROCINANTE_CONTACTS.forEach(([phase, sample], i) => {
        const at = cue.at + (s + phase) * stride;
        if (at < cue.at || at >= cueEnd(cue) || at < time - .02 || at > time + .25) return;
        const key = `${cue.id}:${s}:${i}`; if (hits.current.has(key)) return; hits.current.add(key);
        const gain = ac.createGain();
        gain.gain.value = gallopVolumeAt(cue.gallopEnvelope, (at - cue.at) / cue.duration, cue.gallopVolume ?? 1) * .8;
        const src = ac.createBufferSource(); src.buffer = buffers.current![sample]; src.connect(gain); gain.connect(ac.destination);
        src.start(Math.max(ac.currentTime, clock.current.ctx + (at - clock.current.seq)));
      });
    }
    const active = new Set<string>();
    for (const cue of sequence.cues) {
      if (cue.kind !== 'sound' || time < cue.at || time >= cueEnd(cue)) continue;
      active.add(cue.id);
      let el = media.current.get(cue.id);
      if (!el || el.dataset.src !== cue.audioUrl) { el?.pause(); el = new Audio(cue.audioUrl); el.loop = true; el.dataset.src = cue.audioUrl; media.current.set(cue.id, el); }
      el.volume = Math.max(0, Math.min(1, cue.volume));
      const target = (time - cue.at) % (el.duration || Infinity);
      if (Math.abs(el.currentTime - target) > .4) el.currentTime = target;
      if (el.paused) void el.play().catch(() => {});
    }
    for (const [id, el] of media.current) if (!active.has(id)) el.pause();
  }, [sequence, time, playing]);
}
