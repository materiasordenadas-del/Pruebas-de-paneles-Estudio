/**
 * Audio del arnés.
 * - Sonidos: cada cue de sonido pasa por Web Audio (MediaElementAudioSourceNode → GainNode)
 *   para aplicar en tiempo real el volumen base y la envolvente multipunto (0–150%, incluyendo
 *   fades y ganancia >100%), con respaldo seguro a HTMLAudioElement.volume.
 * - Galope: los cuatro WAV reales de Rocinante en los contactos de ROCINANTE_CONTACTS con la
 *   intensidad de gallopVolumeAt.
 */
import { useEffect, useRef } from 'react';
import {
  GALLOP_STRIDES_PER_CLIP,
  ROCINANTE_CONTACTS,
  gallopVolumeAt,
} from '@/SpanStories-Ciudades/engine/ColinaEsmeralda/gallop-audio-contract.js';
import { cueEnd, type Cue, type Sequence } from '@/features/story-studio/model';
import { soundVolumeAt } from '@/features/story-studio/secuencia-pro';

const HOOF_FILES = ['trasero-izquierdo', 'trasero-derecho', 'delantero-derecho', 'delantero-izquierdo'];
type ActorCue = Extract<Cue, { kind: 'actor' }>;
const isGallop = (c: Cue): c is ActorCue =>
  c.kind === 'actor' &&
  c.behavior?.characterId === 'rocinante' &&
  (/\bgalope\b/i.test(c.behavior.name) || c.gallopEnvelope !== undefined || c.gallopVolume !== undefined);

type SoundTrackNode = {
  el: HTMLAudioElement;
  src: string;
  gain: GainNode | null;
};

export function useArtifactAudio(sequence: Sequence, time: number, playing: boolean) {
  const ctx = useRef<AudioContext | null>(null);
  const buffers = useRef<AudioBuffer[] | null>(null);
  const hits = useRef(new Set<string>());
  const clock = useRef({ ctx: 0, seq: 0 });
  const media = useRef(new Map<string, SoundTrackNode>());
  const lastTime = useRef(0);

  useEffect(() => {
    if (!playing) {
      for (const n of media.current.values()) n.el.pause();
      hits.current.clear();
      return;
    }
    if (!ctx.current) {
      ctx.current = new AudioContext();
      void Promise.all(
        HOOF_FILES.map(async n => {
          const r = await fetch(`audio/${n}.wav`);
          if (!r.ok) throw new Error(String(r.status));
          return ctx.current!.decodeAudioData(await r.arrayBuffer());
        }),
      )
        .then(b => {
          buffers.current = b;
        })
        .catch(() => {
          buffers.current = null;
        });
    }
    void ctx.current.resume();
    clock.current = { ctx: ctx.current.currentTime, seq: time };
    hits.current.clear();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing]);

  useEffect(() => {
    if (playing && ctx.current && Math.abs(time - lastTime.current) > 0.3) {
      clock.current = { ctx: ctx.current.currentTime, seq: time };
      hits.current.clear();
    }
    lastTime.current = time;
    if (!playing || !ctx.current) return;
    const ac = ctx.current;

    if (buffers.current) {
      for (const cue of sequence.cues.filter(isGallop)) {
        const clipDuration = cue.behavior?.duration ?? cue.duration;
        const stride = (cue.loop ? clipDuration : cue.duration) / GALLOP_STRIDES_PER_CLIP;
        if (!(stride > 0)) continue;
        for (let s = 0; s * stride < cue.duration + stride; s++) {
          ROCINANTE_CONTACTS.forEach(([phase, sample], i) => {
            const at = cue.at + (s + phase) * stride;
            if (at < cue.at || at >= cueEnd(cue) || at < time - 0.02 || at > time + 0.25) return;
            const key = `${cue.id}:${s}:${i}`;
            if (hits.current.has(key)) return;
            hits.current.add(key);
            const gain = ac.createGain();
            gain.gain.value = gallopVolumeAt(cue.gallopEnvelope, (at - cue.at) / cue.duration, cue.gallopVolume ?? 1) * 0.8;
            const src = ac.createBufferSource();
            src.buffer = buffers.current![sample];
            src.connect(gain);
            gain.connect(ac.destination);
            src.start(Math.max(ac.currentTime, clock.current.ctx + (at - clock.current.seq)));
          });
        }
      }
    }

    const active = new Set<string>();
    for (const cue of sequence.cues) {
      if (cue.kind !== 'sound' || time < cue.at || time >= cueEnd(cue)) continue;
      active.add(cue.id);
      let node = media.current.get(cue.id);
      if (!node || node.src !== cue.audioUrl) {
        node?.el.pause();
        const el = new Audio(cue.audioUrl);
        el.crossOrigin = 'anonymous';
        el.loop = true;
        let gain: GainNode | null = null;
        try {
          const sourceNode = ac.createMediaElementSource(el);
          gain = ac.createGain();
          sourceNode.connect(gain);
          gain.connect(ac.destination);
        } catch {
          gain = null;
        }
        node = { el, src: cue.audioUrl, gain };
        media.current.set(cue.id, node);
      }

      const tNorm = cue.duration > 0 ? Math.max(0, Math.min(1, (time - cue.at) / cue.duration)) : 0;
      const effectiveVol = soundVolumeAt(cue, tNorm);
      if (node.gain) {
        node.el.volume = 1;
        node.gain.gain.setTargetAtTime(Math.max(0, Math.min(1.5, effectiveVol)), ac.currentTime, 0.02);
      } else {
        node.el.volume = Math.max(0, Math.min(1, effectiveVol));
      }

      const target = (time - cue.at) % (node.el.duration || Infinity);
      if (Math.abs(node.el.currentTime - target) > 0.4) node.el.currentTime = target;
      if (node.el.paused) void node.el.play().catch(() => {});
    }

    for (const [id, node] of media.current) {
      if (!active.has(id)) node.el.pause();
    }
  }, [sequence, time, playing]);
}
