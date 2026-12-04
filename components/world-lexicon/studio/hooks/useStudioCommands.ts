"use client";

import { useRef, type MutableRefObject } from 'react';
import { applyDirection, describeDirection, proposeDirection } from '@/features/story-studio/auto-director';
import {
  autoStageDialogue,
  dialogueDuration,
  guessSpeaker,
  nextCueStart,
  stageUnusedSentences,
  suggestSentence,
} from '@/features/story-studio/editing';
import {
  addCustomTrack,
  findCustomTrack,
  removeCustomTrack,
  renameCustomTrack,
} from '@/features/story-studio/secuencia-pro';
import {
  chainCueToPrevious,
  clearTrack,
  loopCue,
  moveCueTo,
  pasteCue,
  resizeCueDuration,
  rippleDeleteCue,
  splitCue,
  trimCueEdge,
  type LoopCueMode,
} from '@/features/story-studio/timeline-ops';
import type { TrackKey } from '@/features/story-studio/timing';
import { LIGHT_PRESETS } from '@/features/story-studio/light';
import {
  sequenceList,
  validateProject,
  type Actor,
  type Cue,
  type CustomTrackKind,
  type Sequence,
  type Shot,
  type StudioProject,
  type StudioScene,
  type StudioSource,
  type Vec3,
} from '@/features/story-studio/model';
import { cloneProjectPreservingRecordings } from '../project-clone';
import { uid, type Confirmation } from '../studio-constants';
import type { CharacterOption } from './useCharacterImport';

export type UseStudioCommandsParams = {
  project: StudioProject;
  projectRef: MutableRefObject<StudioProject>;
  source: StudioSource;
  scene: StudioScene;
  sequence: Sequence;
  sequenceId: string;
  actor: Actor | undefined;
  characters: readonly CharacterOption[];
  lastSpeakerId: string | null;
  playhead: number;
  ready: boolean;
  focusWithLine: boolean;
  soundUrl: string;
  setSoundUrl: (url: string) => void;
  setSoundPicker: (open: boolean) => void;
  setSelectedCueId: (id: string | null) => void;
  setConfirmation: (c: Confirmation | null) => void;
  setStatus: (msg: string) => void;
  edit: (fn: (copy: StudioProject) => void) => void;
  editSequence: (fn: (copy: Sequence) => void) => void;
  apply: <T>(op: () => T, then?: (result: T) => void) => T | null;
  change: (next: StudioProject) => boolean;
  syncAutoActing: (next: StudioProject, seqId: string, cueIds: readonly string[]) => StudioProject;
  captureCamera: (fn: (value: { shot: Shot; position: Vec3 }) => void) => void;
  focusSpeaker: (at: number, speakerId: string) => void;
};

/** Comandos compuestos de dirección (añadir cues, actuación automática, autodirección, cambiar modelo y sonido por URL). */
export function useStudioCommands({
  project,
  projectRef,
  source,
  scene,
  sequence,
  sequenceId,
  actor,
  characters,
  lastSpeakerId,
  playhead,
  ready,
  focusWithLine,
  soundUrl,
  setSoundUrl,
  setSoundPicker,
  setSelectedCueId,
  setConfirmation,
  setStatus,
  edit,
  editSequence,
  apply,
  change,
  syncAutoActing,
  captureCamera,
  focusSpeaker,
}: UseStudioCommandsParams) {
  const pendingSoundTargetRef = useRef<{ trackId?: string; at?: number } | null>(null);

  const replaceActorModel = (characterId: string) => {
    if (!actor) return;
    if (scene.sequences.some(s => s.cues.some(c => c.kind === 'actor' && c.actorId === actor.id && c.behavior && c.behavior.characterId !== characterId))) {
      setStatus('Este papel tiene actuaciones propias de su modelo. Añade el nuevo personaje para conservarlas.');
      return;
    }
    edit(copy => {
      const target = copy.scenes.find(s => s.id === scene.id)!.actors.find(a => a.id === actor.id)!;
      if (target.name === characters.find(c => c.id === target.characterId)?.label) {
        target.name = characters.find(c => c.id === characterId)?.label ?? target.name;
      }
      target.characterId = characterId;
    });
    setStatus('Modelo cambiado para este papel. Se conservan posición, diálogos y acciones. Revisa sus clips en el Taller.');
  };

  const autoActing = (cueId: string) => {
    apply(() => autoStageDialogue(project, sequence.id, cueId), ({ project: next, created, skipped }) => {
      change(next);
      const line = sequence.cues.find(c => c.id === cueId);
      if (focusWithLine && line?.kind === 'dialogue' && line.speakerId && ready) {
        focusSpeaker(line.at, line.speakerId);
      }
      setStatus(
        !line || line.kind !== 'dialogue' || !line.speakerId
          ? 'Asigna quién habla para generar la actuación.'
          : `Actuación generada para ${created} personaje(s).${skipped.length ? ` Se respetó la dirección manual de ${skipped.join(', ')}.` : ''}`,
      );
    });
  };

  const autoDirect = () => {
    apply(
      () => {
        const proposal = proposeDirection(projectRef.current, scene.id, source, uid());
        return { proposal, ...applyDirection(projectRef.current, proposal) };
      },
      ({ project: next, summary }) => {
        if (!summary.created && !summary.replaced && !summary.removed) {
          setStatus('No hay diálogos nuevos que dirigir en esta escena.');
          return;
        }
        setConfirmation({
          title: `Proponer planos · ${scene.name}`,
          confirmLabel: 'Aplicar planos',
          message: `${describeDirection(summary)}. Lo hecho o editado a mano no se toca, y lo que borraste a propósito no vuelve. Puedes deshacerlo con Ctrl + Z.`,
          run: () => {
            change(next);
            setStatus('Planos propuestos aplicados. Revísalos en la pista «Cámara».');
          },
        });
      },
    );
  };

  const addCue = (kind: Cue['kind']) => {
    const base = { id: uid(), duration: 3 };
    if (kind === 'camera') {
      const at = nextCueStart(sequence, 'camera', playhead);
      captureCamera(({ shot }) => {
        editSequence(s => s.cues.push({ ...base, at, kind, shot, label: `Plano ${s.cues.filter(c => c.kind === 'camera').length + 1}` }));
        setSelectedCueId(base.id);
      });
      return;
    }
    if (kind === 'actor') {
      if (!actor) {
        setStatus('Añade primero un personaje desde la biblioteca.');
        return;
      }
      editSequence(s => s.cues.push({ ...base, at: nextCueStart(s, `actor:${actor.id}`, playhead), kind, actorId: actor.id, action: 'idle' }));
    }
    if (kind === 'dialogue') {
      const sentenceId = suggestSentence(project, source);
      if (!sentenceId) {
        setStatus('La Story no tiene frases todavía.');
        return;
      }
      const text = source.sentences.find(s => s.id === sentenceId)?.text ?? '';
      editSequence(s =>
        s.cues.push({
          ...base,
          at: nextCueStart(s, 'dialogue', playhead),
          duration: dialogueDuration(text),
          kind,
          sentenceId,
          speakerId: guessSpeaker(text, scene.actors, lastSpeakerId),
        }),
      );
    }
    if (kind === 'sound') {
      pendingSoundTargetRef.current = null;
      setSoundPicker(true);
      return;
    }
    if (kind === 'light') {
      editSequence(s =>
        s.cues.push({
          ...base,
          duration: 8,
          at: nextCueStart(s, 'light', playhead),
          kind,
          light: { ...LIGHT_PRESETS.anochecer.light },
          easing: 'easeInOut',
          label: LIGHT_PRESETS.anochecer.label,
        }),
      );
    }
    setSelectedCueId(base.id);
  };

  const editTimelineCues = (cues: Cue[]) => {
    const moved = cues
      .filter(c => c.kind === 'dialogue' && sequence.cues.some(o => o.id === c.id && (o.at !== c.at || o.duration !== c.duration)))
      .map(c => c.id);
    const copy = cloneProjectPreservingRecordings(project);
    sequenceList(copy).find(x => x.sequence.id === sequence.id)!.sequence.cues = cues;
    change(syncAutoActing(copy, sequence.id, moved));
  };

  const submitSoundUrl = () => {
    const pending = pendingSoundTargetRef.current;
    const targetTrack: TrackKey = pending?.trackId ? `custom:${pending.trackId}` : 'sound';
    const at = pending?.at !== undefined ? pending.at : nextCueStart(sequence, targetTrack, playhead);
    const cue: Cue = {
      id: uid(),
      kind: 'sound',
      at,
      duration: 3,
      audioUrl: soundUrl,
      volume: 0.5,
      label: 'Sonido ambiente',
      ...(pending?.trackId ? { trackId: pending.trackId } : {}),
    };
    const copy = cloneProjectPreservingRecordings(project);
    sequenceList(copy).find(x => x.sequence.id === sequenceId)!.sequence.cues.push(cue);
    try {
      validateProject(copy, source);
      change(copy);
      setSelectedCueId(cue.id);
      pendingSoundTargetRef.current = null;
      setSoundPicker(false);
      setSoundUrl('');
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Archivo no válido.');
    }
  };

  const stageUnused = () => {
    apply(
      () => stageUnusedSentences(project, source, scene.id, sequence.id, lastSpeakerId),
      ({ project: next, created }) => {
        change(next);
        setStatus(`${created} momento(s) creados con las frases sin usar.`);
      },
    );
  };

  const addCueOnTrack = (track: TrackKey, at: number) => {
    const start = Math.round(Math.max(0, at) * 100) / 100;
    const base = { id: uid(), duration: 3 };
    if (track.startsWith('custom:')) {
      const custom = findCustomTrack(sequence, track);
      if (!custom) {
        setStatus('La pista personalizada ya no existe en este momento.');
        return;
      }
      if (custom.kind === 'camera') {
        captureCamera(({ shot }) => {
          editSequence(s =>
            s.cues.push({
              ...base,
              at: start,
              trackId: custom.id,
              kind: 'camera',
              shot,
              label: `Plano ${s.cues.filter(c => c.kind === 'camera').length + 1}`,
            }),
          );
          setSelectedCueId(base.id);
          setStatus(`Plano capturado en «${custom.name}» (${start.toFixed(2)} s).`);
        });
        return;
      }
      if (custom.kind === 'actor') {
        const targetActorId = custom.actorId ?? actor?.id ?? scene.actors[0]?.id;
        if (!targetActorId || !scene.actors.some(a => a.id === targetActorId)) {
          setStatus('Añade primero un personaje a la escena para crear una actuación.');
          return;
        }
        editSequence(s =>
          s.cues.push({ ...base, at: start, trackId: custom.id, kind: 'actor', actorId: targetActorId, action: 'idle' }),
        );
        setSelectedCueId(base.id);
        setStatus(`Actuación añadida en «${custom.name}» (${start.toFixed(2)} s).`);
        return;
      }
      if (custom.kind === 'dialogue') {
        const sentenceId = suggestSentence(project, source);
        if (!sentenceId) {
          setStatus('La Story no tiene frases todavía.');
          return;
        }
        const text = source.sentences.find(s => s.id === sentenceId)?.text ?? '';
        editSequence(s =>
          s.cues.push({
            ...base,
            at: start,
            trackId: custom.id,
            duration: dialogueDuration(text),
            kind: 'dialogue',
            sentenceId,
            speakerId: guessSpeaker(text, scene.actors, lastSpeakerId),
          }),
        );
        setSelectedCueId(base.id);
        setStatus(`Intervención añadida en «${custom.name}» (${start.toFixed(2)} s).`);
        return;
      }
      if (custom.kind === 'sound') {
        pendingSoundTargetRef.current = { trackId: custom.id, at: start };
        setSoundPicker(true);
        return;
      }
      if (custom.kind === 'light') {
        editSequence(s =>
          s.cues.push({
            ...base,
            duration: 8,
            at: start,
            trackId: custom.id,
            kind: 'light',
            light: { ...LIGHT_PRESETS.anochecer.light },
            easing: 'easeInOut',
            label: LIGHT_PRESETS.anochecer.label,
          }),
        );
        setSelectedCueId(base.id);
        setStatus(`Transición de luz añadida en «${custom.name}» (${start.toFixed(2)} s).`);
        return;
      }
    }
    if (track === 'camera') {
      captureCamera(({ shot }) => {
        editSequence(s =>
          s.cues.push({ ...base, at: start, kind: 'camera', shot, label: `Plano ${s.cues.filter(c => c.kind === 'camera').length + 1}` }),
        );
        setSelectedCueId(base.id);
        setStatus(`Plano capturado en ${start.toFixed(2)} s.`);
      });
      return;
    }
    if (track.startsWith('camera:')) {
      const cameraId = track.slice(7);
      if (!scene.cameras?.some(c => c.id === cameraId)) {
        setStatus('La cámara ya no existe en esta escena.');
        return;
      }
      editSequence(s => s.cues.push({ ...base, at: start, kind: 'cameraMove', cameraId, from: 0, to: 1, easing: 'easeInOut' }));
      setSelectedCueId(base.id);
      setStatus(`Movimiento de cámara añadido en ${start.toFixed(2)} s.`);
      return;
    }
    if (track.startsWith('actor:')) {
      const targetActorId = track.slice(6);
      if (!scene.actors.some(a => a.id === targetActorId)) {
        setStatus('El personaje ya no existe en esta escena.');
        return;
      }
      editSequence(s => s.cues.push({ ...base, at: start, kind: 'actor', actorId: targetActorId, action: 'idle' }));
      setSelectedCueId(base.id);
      setStatus(`Actuación añadida en ${start.toFixed(2)} s.`);
      return;
    }
    if (track === 'dialogue') {
      const sentenceId = suggestSentence(project, source);
      if (!sentenceId) {
        setStatus('La Story no tiene frases todavía.');
        return;
      }
      const text = source.sentences.find(s => s.id === sentenceId)?.text ?? '';
      editSequence(s =>
        s.cues.push({
          ...base,
          at: start,
          duration: dialogueDuration(text),
          kind: 'dialogue',
          sentenceId,
          speakerId: guessSpeaker(text, scene.actors, lastSpeakerId),
        }),
      );
      setSelectedCueId(base.id);
      setStatus(`Intervención añadida en ${start.toFixed(2)} s.`);
      return;
    }
    if (track === 'sound') {
      pendingSoundTargetRef.current = { at: start };
      setSoundPicker(true);
      return;
    }
    if (track === 'light') {
      editSequence(s =>
        s.cues.push({
          ...base,
          duration: 8,
          at: start,
          kind: 'light',
          light: { ...LIGHT_PRESETS.anochecer.light },
          easing: 'easeInOut',
          label: LIGHT_PRESETS.anochecer.label,
        }),
      );
      setSelectedCueId(base.id);
      setStatus(`Transición de luz añadida en ${start.toFixed(2)} s.`);
    }
  };

  const addTimelineTrack = (opts: { kind: CustomTrackKind; name?: string; actorId?: string }) => {
    const resolvedActor = opts.kind === 'actor' ? scene.actors.find(a => a.id === opts.actorId) : undefined;
    try {
      let createdName = '';
      editSequence(s => {
        const res = addCustomTrack(s, {
          kind: opts.kind,
          name: opts.name,
          actorId: resolvedActor?.id,
          actorName: resolvedActor?.name,
        });
        createdName = res.track.name;
        s.customTracks = res.sequence.customTracks;
      });
      if (createdName) setStatus(`Nueva pista «${createdName}» añadida al momento.`);
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'No se pudo añadir la pista.');
    }
  };

  const renameTimelineTrack = (trackId: string, name: string) => {
    const clean = name.trim();
    if (!clean) return;
    editSequence(s => {
      const next = renameCustomTrack(s, trackId, clean);
      s.customTracks = next.customTracks;
    });
    setStatus(`Pista renombrada a «${clean}».`);
  };

  const deleteTimelineTrack = (trackId: string) => {
    const target = sequence.customTracks?.find(t => t.id === trackId);
    if (!target) return;
    let removedCount = 0;
    editSequence(s => {
      const res = removeCustomTrack(s, trackId);
      removedCount = res.removedCues;
      s.cues = res.sequence.cues;
      if (res.sequence.customTracks) s.customTracks = res.sequence.customTracks;
      else delete s.customTracks;
    });
    setSelectedCueId(null);
    setStatus(
      removedCount > 0
        ? `Pista «${target.name}» eliminada (${removedCount} ${removedCount === 1 ? 'acción eliminada' : 'acciones eliminadas'}). Ctrl + Z para deshacer.`
        : `Pista «${target.name}» eliminada. Ctrl + Z para deshacer.`,
    );
  };

  const splitTimelineCue = (cueId: string, at: number) => {
    apply(
      () => splitCue(projectRef.current, sequence.id, cueId, at),
      ({ project: next, secondId }) => {
        if (change(next)) {
          setSelectedCueId(secondId);
          setStatus(`Acción dividida en ${at.toFixed(2)} s. Ctrl + Z para deshacer.`);
        }
      },
    );
  };

  const trimTimelineCue = (cueId: string, edge: 'start' | 'end', targetTime: number) => {
    apply(
      () => trimCueEdge(projectRef.current, sequence.id, cueId, edge, targetTime),
      next => {
        if (change(next)) {
          setStatus(edge === 'start' ? `Inicio recortado a ${targetTime.toFixed(2)} s.` : `Fin recortado a ${targetTime.toFixed(2)} s.`);
        }
      },
    );
  };

  const loopTimelineCue = (cueId: string, mode: LoopCueMode) => {
    apply(
      () => loopCue(projectRef.current, sequence.id, cueId, mode),
      ({ project: next, createdIds }) => {
        if (change(next)) {
          setSelectedCueId(createdIds.at(-1) ?? cueId);
          setStatus(`Loop generado: ${createdIds.length} ${createdIds.length === 1 ? 'copia añadida' : 'copias añadidas'}. Ctrl + Z para deshacer.`);
        }
      },
    );
  };

  const pasteTimelineCue = (clipboard: Cue, options: { at: number; targetTrack?: TrackKey; snap?: boolean; avoidOverlap?: boolean }) => {
    apply(
      () => pasteCue(projectRef.current, sequence.id, clipboard, options),
      ({ project: next, id, note }) => {
        if (change(next)) {
          setSelectedCueId(id);
          setStatus(note ?? `Acción pegada en ${options.at.toFixed(2)} s.`);
        }
      },
    );
  };

  const rippleDeleteTimelineCue = (cueId: string) => {
    apply(
      () => rippleDeleteCue(projectRef.current, sequence.id, cueId),
      next => {
        if (change(next)) {
          setSelectedCueId(null);
          setStatus('Acción eliminada y hueco cerrado en su pista. Ctrl + Z para deshacer.');
        }
      },
    );
  };

  const moveTimelineCueTo = (cueId: string, at: number, snap = false) => {
    apply(
      () => moveCueTo(projectRef.current, sequence.id, cueId, at, snap),
      next => {
        if (change(next)) {
          setStatus(`Acción movida a ${at.toFixed(2)} s.`);
        }
      },
    );
  };

  const chainTimelineCueToPrevious = (cueId: string) => {
    apply(
      () => chainCueToPrevious(projectRef.current, sequence.id, cueId),
      next => {
        if (change(next)) {
          setStatus('Acción encadenada tras la acción anterior.');
        }
      },
    );
  };

  const resizeTimelineCue = (cueId: string, duration: number) => {
    apply(
      () => resizeCueDuration(projectRef.current, sequence.id, cueId, duration),
      next => {
        if (change(next)) {
          setStatus(`Duración ajustada a ${duration.toFixed(2)} s.`);
        }
      },
    );
  };

  const clearTimelineTrack = (track: TrackKey) => {
    apply(
      () => clearTrack(projectRef.current, sequence.id, track),
      ({ project: next, removed }) => {
        if (change(next)) {
          setSelectedCueId(null);
          setStatus(`Pista limpiada (${removed} ${removed === 1 ? 'acción eliminada' : 'acciones eliminadas'}). Ctrl + Z para deshacer.`);
        }
      },
    );
  };

  return {
    replaceActorModel,
    autoActing,
    autoDirect,
    addCue,
    addCueOnTrack,
    editTimelineCues,
    submitSoundUrl,
    stageUnused,
    splitTimelineCue,
    trimTimelineCue,
    loopTimelineCue,
    pasteTimelineCue,
    rippleDeleteTimelineCue,
    moveTimelineCueTo,
    chainTimelineCueToPrevious,
    resizeTimelineCue,
    clearTimelineTrack,
    addTimelineTrack,
    renameTimelineTrack,
    deleteTimelineTrack,
  };
}
