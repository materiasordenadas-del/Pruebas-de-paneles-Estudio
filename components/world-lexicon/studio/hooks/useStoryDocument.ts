"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { IndexedDBStoryRepository } from '@/features/story-engine';
import { buildStudioRehearsal } from '@/features/story-studio/demo';
import { sampleSequence } from '@/features/story-studio/director';
import {
  analyzeFlow,
  autoStageDialogue,
  createSequence,
  deleteActor,
  deleteCue,
  deleteScene,
  deleteSequence,
  duplicateCue,
  duplicateSequence,
  guessSpeaker,
  incomingReferences,
  moveSequence,
  placeDialogue,
  sentenceCoverage,
} from '@/features/story-studio/editing';
import { DEFAULT_LIGHT, type SceneLight } from '@/features/story-studio/light';
import type { SceneLife } from '@/features/story-studio/life';
import {
  sequenceDuration,
  sequenceList,
  validateProject,
  type Cue,
  type StudioProject,
  type StudioSource,
  type Vec3,
} from '@/features/story-studio/model';
import { mountProblem } from '@/features/story-studio/mount';
import { readStoredSources } from '@/features/story-studio/sources';
import type { HistoriaAbierta } from '../../HistoriaInicio';
import { cloneProjectPreservingRecordings, withUpdatedLifeLine } from '../project-clone';
import { initialDirection, uid, type Confirmation, type FlowView, type StudioTab } from '../studio-constants';

export type UseStoryDocumentParams = {
  historia: HistoriaAbierta;
  owner: string;
  sources: StudioSource[];
  setStatus: (message: string) => void;
  setTab: (tab: StudioTab) => void;
  setFlowView: (view: FlowView) => void;
  setConfirmation: (confirmation: Confirmation | null) => void;
  onProjectMutated: () => void;
  onSelectSequenceReset?: () => void;
  isDirty: () => boolean;
  isStudent: () => boolean;
  getPlayhead: () => number;
};

/**
 * Estado del documento de dirección: proyecto, catálogo de Stories, historial Undo/Redo,
 * selección actual y mutaciones validadas preservando `SceneLife.recording` por referencia.
 */
export function useStoryDocument({
  historia,
  owner,
  sources,
  setStatus,
  setTab,
  setFlowView,
  setConfirmation,
  onProjectMutated,
  onSelectSequenceReset,
  isDirty,
  isStudent,
  getPlayhead,
}: UseStoryDocumentParams) {
  // Plantilla de forma para «vincular otra Story» (initialDirection); ya no decide qué se abre.
  const rehearsal = useMemo(() => buildStudioRehearsal('airport'), []);
  const [historiaSnapshot, setHistoriaSnapshot] = useState(() => historia.file.source);
  const baseCatalog = useMemo(
    () => [
      ...(sources.some(s => s.storyVersionId === historiaSnapshot.storyVersionId) ? [] : [historiaSnapshot]),
      ...sources,
    ],
    [historiaSnapshot, sources],
  );
  const [localSources, setLocalSources] = useState<StudioSource[]>([]);
  const catalog = useMemo(() => [...baseCatalog, ...localSources], [baseCatalog, localSources]);
  const [sourceId, setSourceId] = useState(historia.file.project.storyVersionId);
  // Mientras el catálogo se recarga (fuentes del visor o historias locales) la fuente elegida puede faltar un
  // instante: se usa el ensayo base en lugar de romper todo el Estudio con «storyVersionId» indefinido.
  const source = catalog.find(s => s.storyVersionId === sourceId) ?? historiaSnapshot;
  const [project, setProject] = useState(historia.file.project);
  const [sequenceId, setSequenceId] = useState(() => {
    const wanted = historia.file.ui?.sequenceId;
    return wanted && sequenceList(historia.file.project).some(x => x.sequence.id === wanted)
      ? wanted
      : historia.file.project.scenes[0].sequences[0].id;
  });
  const [selectedCueId, setSelectedCueId] = useState<string | null>(null);
  const [actorId, setActorId] = useState<string | null>(null);
  const [lastSpeakerId, setLastSpeakerId] = useState<string | null>(null);
  const [history, setHistory] = useState<StudioProject[]>([]);
  const [future, setFuture] = useState<StudioProject[]>([]);
  const [canonicalReady, setCanonicalReady] = useState(false);

  const sourceRepository = useRef<IndexedDBStoryRepository | null>(null);
  const selectionTouched = useRef(false);
  const projectRef = useRef(project);
  const sourceRef = useRef(source);
  useEffect(() => {
    projectRef.current = project;
    sourceRef.current = source;
  }, [project, source]);

  useEffect(() => {
    let cancelled = false;
    const repository = new IndexedDBStoryRepository(owner);
    sourceRepository.current = repository;
    void readStoredSources(repository, baseCatalog)
      .then(stored => {
        if (!cancelled) {
          setLocalSources(stored);
          setCanonicalReady(true);
        }
      })
      .catch(error => {
        if (!cancelled) setStatus(error instanceof Error ? error.message : 'No se pudo abrir el archivo de historias.');
      });
    return () => {
      cancelled = true;
      if (sourceRepository.current === repository) sourceRepository.current = null;
      void repository.close().catch(() => {});
    };
  }, [owner, baseCatalog, setStatus]);

  const list = useMemo(() => sequenceList(project), [project]);
  const item = list.find(x => x.sequence.id === sequenceId) ?? list[0];
  const { scene, sequence } = item;
  const sceneIndex = project.scenes.findIndex(s => s.id === scene.id);
  const sequenceIndex = scene.sequences.findIndex(s => s.id === sequence.id);
  const duration = sequenceDuration(sequence);

  const selectedCue = sequence.cues.find(c => c.id === selectedCueId) ?? sequence.cues.find(c => c.kind === 'dialogue');
  const dialogue = sequence.cues.find(c => c.kind === 'dialogue');
  const actor = scene.actors.find(a => a.id === actorId) ?? scene.actors[0];
  const editableDialogue = selectedCue?.kind === 'dialogue' ? selectedCue : dialogue?.kind === 'dialogue' ? dialogue : null;
  const editableSentence = source.sentences.find(s => s.id === editableDialogue?.sentenceId);
  const explicitCue = sequence.cues.find(c => c.id === selectedCueId) ?? null;

  const issues = useMemo(() => analyzeFlow(project), [project]);
  const coverage = useMemo(() => sentenceCoverage(project, source), [project, source]);

  const lightAt = useCallback(
    (at: number): SceneLight => {
      try {
        return sampleSequence(project, list.findIndex(x => x.sequence.id === sequence.id), at).light ?? scene.light ?? DEFAULT_LIGHT;
      } catch {
        return scene.light ?? DEFAULT_LIGHT;
      }
    },
    [project, list, sequence.id, scene.light],
  );

  const onProjectMutatedRef = useRef(onProjectMutated);
  onProjectMutatedRef.current = onProjectMutated;

  /** Aplica un cambio validado. Devuelve false (y lo explica) si no es válido: quien lo pidió no debe darlo por hecho. */
  const change = useCallback(
    (next: StudioProject): boolean => {
      try {
        validateProject(next, source);
        const previous = projectRef.current;
        setHistory(h => [...h.slice(-39), cloneProjectPreservingRecordings(previous)]);
        setFuture([]);
        // Se adelanta la referencia: una segunda edición (o una respuesta asíncrona del motor) parte de este cambio.
        projectRef.current = next;
        setProject(next);
        onProjectMutatedRef.current();
        return true;
      } catch (error) {
        setStatus(error instanceof Error ? error.message : 'Cambio inválido.');
        return false;
      }
    },
    [source, setStatus],
  );
  const changeRef = useRef(change);
  useEffect(() => {
    changeRef.current = change;
  }, [change]);

  /** Automatic acting follows its line: regenerate it after the line moves or changes speaker. */
  const syncAutoActing = useCallback((next: StudioProject, seqId: string, cueIds: readonly string[]) => {
    let result = next;
    const target = sequenceList(next).find(x => x.sequence.id === seqId)?.sequence;
    for (const id of cueIds) {
      if (target?.cues.some(c => c.id.startsWith(`auto:${id}:`))) {
        result = autoStageDialogue(result, seqId, id).project;
      }
    }
    return result;
  }, []);

  const edit = useCallback(
    (fn: (copy: StudioProject) => void) => {
      const copy = cloneProjectPreservingRecordings(projectRef.current);
      fn(copy);
      changeRef.current(copy);
    },
    [],
  );

  const editSequence = useCallback(
    (fn: (copy: typeof sequence) => void) => {
      edit(copy => fn(sequenceList(copy).find(x => x.sequence.id === sequence.id)!.sequence));
    },
    [edit, sequence.id],
  );

  const editCue = useCallback(
    (fn: (cue: Cue) => void) => {
      if (!selectedCue) return;
      const copy = cloneProjectPreservingRecordings(projectRef.current);
      const target = sequenceList(copy).find(x => x.sequence.id === sequence.id)?.sequence;
      const cue = target?.cues.find(c => c.id === selectedCue.id);
      if (!cue) return;
      fn(cue);
      changeRef.current(selectedCue.kind === 'dialogue' ? syncAutoActing(copy, sequence.id, [selectedCue.id]) : copy);
    },
    [selectedCue, sequence.id, syncAutoActing],
  );

  const editLife = useCallback(
    (fn: (life: SceneLife) => void) => {
      const next = cloneProjectPreservingRecordings(projectRef.current);
      const target = next.scenes.find(s => s.id === scene.id)?.life;
      if (!target) return;
      fn(target);
      changeRef.current(next);
    },
    [scene.id],
  );

  const editLifeLine = useCallback(
    (index: number, text: string) => {
      editLife(l => {
        if (l.recording) l.recording = withUpdatedLifeLine(l.recording, index, text);
      });
    },
    [editLife],
  );

  const apply = useCallback(
    <T,>(operation: () => T, then?: (result: T) => void) => {
      try {
        const result = operation();
        then?.(result);
        return result;
      } catch (error) {
        setStatus(error instanceof Error ? error.message : 'No se pudo aplicar el cambio.');
        return null;
      }
    },
    [setStatus],
  );

  const undo = useCallback(() => {
    if (!history.length || isStudent()) return;
    const previous = history.at(-1)!;
    const next = { ...previous, revision: project.revision };
    projectRef.current = next;
    setFuture(f => [...f, project]);
    setHistory(h => h.slice(0, -1));
    setProject(next);
  }, [history, project, isStudent]);

  const redo = useCallback(() => {
    if (!future.length || isStudent()) return;
    const restored = future.at(-1)!;
    const next = { ...restored, revision: project.revision };
    projectRef.current = next;
    setHistory(h => [...h, project]);
    setProject(next);
    setFuture(f => f.slice(0, -1));
  }, [future, project, isStudent]);

  const select = useCallback(
    (id: string) => {
      setSequenceId(id);
      setSelectedCueId(null);
      setTab('moment');
      onSelectSequenceReset?.();
    },
    [setTab, onSelectSequenceReset],
  );

  const addScene = useCallback(() => {
    const id = uid();
    const first = uid();
    edit(copy =>
      copy.scenes.push({
        id,
        name: 'Nueva escena',
        zoneId: scene.zoneId,
        actors: structuredClone(scene.actors),
        shot: structuredClone(scene.shot),
        entryIds: [...scene.entryIds],
        sequences: [{ id: first, name: 'Primer momento', duration: 3, cues: [], gate: { kind: 'continue', prompt: 'Continuar' } }],
      }),
    );
    select(first);
    setTab('scene');
    setFlowView('scenes');
  }, [edit, scene, select, setTab, setFlowView]);

  const addMoment = useCallback(() => {
    const id = uid();
    edit(copy =>
      copy.scenes.find(s => s.id === scene.id)!.sequences.push({
        id,
        name: 'Nuevo momento',
        duration: 3,
        cues: [],
        gate: { kind: 'continue', prompt: 'Continuar' },
      }),
    );
    select(id);
    setFlowView('moments');
  }, [edit, scene.id, select, setFlowView]);

  const removeCue = useCallback(
    (id: string) => {
      apply(() => deleteCue(project, sequence.id, id), next => {
        change(next);
        setSelectedCueId(null);
        setStatus('Acción eliminada. Ctrl + Z para deshacer.');
      });
    },
    [apply, project, sequence.id, change, setStatus],
  );

  const copyCue = useCallback(
    (id: string) => {
      apply(() => duplicateCue(project, sequence.id, id), ({ project: next, id: copy }) => {
        change(next);
        setSelectedCueId(copy);
        setStatus('Acción duplicada a continuación en su pista.');
      });
    },
    [apply, project, sequence.id, change, setStatus],
  );

  const copySequence = useCallback(() => {
    apply(() => duplicateSequence(project, sequence.id), ({ project: next, id }) => {
      change(next);
      select(id);
      setStatus('Momento duplicado.');
    });
  }, [apply, project, sequence.id, change, select, setStatus]);

  const removeSequence = useCallback(() => {
    if (scene.sequences.length === 1) {
      setStatus('Una escena necesita al menos un momento. Para quitarlo, borra la escena.');
      return;
    }
    const incoming = incomingReferences(project, [sequence.id]);
    const neighbour = scene.sequences[sequenceIndex + 1] ?? scene.sequences[sequenceIndex - 1];
    setConfirmation({
      title: `Eliminar «${sequence.name}»`,
      confirmLabel: 'Eliminar momento',
      message: `Se borrarán sus ${sequence.cues.length} acciones.${
        incoming.length
          ? ` ${incoming.length} camino(s) que llevaban aquí (${incoming.map(s => s.name).join(', ')}) pasarán al siguiente momento en orden.`
          : ''
      } Puedes deshacerlo con Ctrl + Z.`,
      run: () =>
        apply(() => deleteSequence(project, sequence.id), next => {
          change(next);
          select(neighbour.id);
          setStatus('Momento eliminado.');
        }),
    });
  }, [scene, project, sequence, sequenceIndex, setStatus, setConfirmation, apply, change, select]);

  const moveCurrentSequence = useCallback(
    (to: number) => {
      apply(() => moveSequence(project, sequence.id, to), change);
    },
    [apply, project, sequence.id, change],
  );

  const reorderSequence = useCallback(
    (id: string, to: number) => {
      apply(() => moveSequence(project, id, to), next => {
        change(next);
        setStatus('Momento reordenado. El «siguiente momento» sigue el nuevo orden.');
      });
    },
    [apply, project, change, setStatus],
  );

  const removeScene = useCallback(() => {
    if (project.scenes.length === 1) {
      setStatus('La historia necesita al menos una escena.');
      return;
    }
    const neighbour = project.scenes[sceneIndex + 1] ?? project.scenes[sceneIndex - 1];
    const incoming = incomingReferences(project, scene.sequences.map(s => s.id));
    setConfirmation({
      title: `Eliminar la escena «${scene.name}»`,
      confirmLabel: 'Eliminar escena',
      message: `Se borrarán ${scene.sequences.length} momentos y ${scene.actors.length} personajes de esta escena.${
        incoming.length ? ` ${incoming.length} camino(s) desde otras escenas dejarán de apuntar aquí.` : ''
      } Puedes deshacerlo con Ctrl + Z.`,
      run: () =>
        apply(() => deleteScene(project, scene.id), next => {
          change(next);
          select(neighbour.sequences[0].id);
          setStatus('Escena eliminada.');
        }),
    });
  }, [project, scene, sceneIndex, setStatus, setConfirmation, apply, change, select]);

  /** Vincula (o suelta) un jinete con su montura. Al montar, el jinete se coloca donde está su montura. */
  const setMount = useCallback(
    (riderId: string, horseId: string | null) => {
      edit(copy => {
        const actors = copy.scenes.find(s => s.id === scene.id)!.actors;
        const rider = actors.find(a => a.id === riderId);
        const horse = actors.find(a => a.id === horseId);
        if (!rider) return;
        if (!horse) {
          delete rider.montura;
          return;
        }
        const trial = actors.map(a => (a.id === rider.id ? { ...a, montura: { caballoId: horse.id } } : a));
        const problem = mountProblem(trial.find(a => a.id === rider.id)!, trial);
        if (problem) {
          setStatus(problem);
          return;
        }
        rider.montura = { caballoId: horse.id };
        if (Math.hypot(rider.position[0] - horse.position[0], rider.position[2] - horse.position[2]) > 0.75) {
          rider.position = [...horse.position] as unknown as Vec3;
          rider.rotation = horse.rotation;
        }
      });
      setStatus(horseId ? 'Jinete vinculado: se mueve con su montura.' : 'El personaje va a pie.');
    },
    [edit, scene.id, setStatus],
  );

  const removeActor = useCallback(
    (targetActorId: string) => {
      const target = scene.actors.find(a => a.id === targetActorId);
      if (!target) return;
      const cues = scene.sequences.flatMap(s => s.cues).filter(c => c.kind === 'actor' && c.actorId === targetActorId).length;
      const lines = scene.sequences.flatMap(s => s.cues).filter(c => c.kind === 'dialogue' && c.speakerId === targetActorId).length;
      setConfirmation({
        title: `Quitar a ${target.name}`,
        confirmLabel: 'Quitar personaje',
        message: `Se borrarán sus ${cues} actuaciones${lines ? ` y sus ${lines} intervenciones pasarán al narrador` : ''}. Puedes deshacerlo con Ctrl + Z.`,
        run: () =>
          apply(() => deleteActor(project, scene.id, targetActorId), next => {
            change(next);
            setActorId(null);
            setStatus(`${target.name} ya no está en la escena.`);
          }),
      });
    },
    [scene, project, setConfirmation, apply, change, setStatus],
  );

  const placeSentence = useCallback(
    (sentenceId: string, targetSeqId = sequence.id) => {
      const target = sequenceList(project).find(x => x.sequence.id === targetSeqId);
      const text = source.sentences.find(s => s.id === sentenceId)?.text ?? '';
      apply(
        () =>
          placeDialogue(
            project,
            targetSeqId,
            sentenceId,
            guessSpeaker(text, target?.scene.actors ?? [], lastSpeakerId),
            targetSeqId === sequence.id ? getPlayhead() : 0,
            source,
          ),
        ({ project: next, id }) => {
          change(next);
          select(targetSeqId);
          setSelectedCueId(id);
          setStatus('Frase colocada en el momento.');
        },
      );
    },
    [project, source, sequence.id, lastSpeakerId, getPlayhead, apply, change, select, setStatus],
  );

  const sentenceAsMoment = useCallback(
    (sentenceId: string) => {
      const text = source.sentences.find(s => s.id === sentenceId)?.text ?? '';
      apply(
        () => {
          const made = createSequence(project, scene.id, sequence.id, { name: text.slice(0, 36) || 'Nuevo momento' });
          return {
            made,
            placed: placeDialogue(made.project, made.id, sentenceId, guessSpeaker(text, scene.actors, lastSpeakerId), 0, source),
          };
        },
        ({ made, placed }) => {
          change(placed.project);
          select(made.id);
          setSelectedCueId(placed.id);
          setStatus('Momento nuevo creado con la frase.');
        },
      );
    },
    [project, source, scene, sequence.id, lastSpeakerId, apply, change, select, setStatus],
  );

  const setLineSpeaker = useCallback(
    (targetSeqId: string, cueId: string, speakerId: string | null) => {
      apply(
        () => {
          const next = cloneProjectPreservingRecordings(project);
          const cue = sequenceList(next)
            .find(x => x.sequence.id === targetSeqId)
            ?.sequence.cues.find(c => c.id === cueId);
          if (cue?.kind !== 'dialogue') throw new Error('La intervención ya no existe.');
          cue.speakerId = speakerId;
          return syncAutoActing(next, targetSeqId, [cueId]);
        },
        next => {
          change(next);
          if (speakerId) setLastSpeakerId(speakerId);
        },
      );
    },
    [project, apply, syncAutoActing, change],
  );

  const chooseSource = useCallback(
    (id: string) => {
      if (isDirty()) {
        setStatus('Guarda el borrador actual antes de elegir otra Story.');
        return;
      }
      selectionTouched.current = true;
      const nextSource = catalog.find(s => s.storyVersionId === id);
      if (!nextSource) {
        setStatus('Esa Story ya no está en el archivo de historias; elige otra.');
        return;
      }
      const initial = { ...initialDirection(nextSource, rehearsal), id: project.id, revision: project.revision };
      if (project.scenes[0]) {
        initial.scenes[0] = {
          ...initial.scenes[0],
          zoneId: project.scenes[0].zoneId,
          shot: structuredClone(project.scenes[0].shot),
          entryIds: [],
        };
      }
      try {
        validateProject(initial, nextSource);
        setSourceId(id);
        setProject(initial);
        setSequenceId(initial.scenes[0].sequences[0].id);
        setHistory([]);
        setFuture([]);
        onProjectMutatedRef.current();
        setStatus('Story vinculada a esta historia. Cambio sin guardar: pulsa Guardar para conservarlo.');
      } catch (error) {
        setStatus(error instanceof Error ? error.message : 'No se pudo abrir.');
      }
    },
    [isDirty, catalog, rehearsal, project, setStatus],
  );

  return {
    historiaSnapshot,
    setHistoriaSnapshot,
    localSources,
    setLocalSources,
    catalog,
    sourceId,
    setSourceId,
    source,
    sourceRef,
    project,
    setProject,
    projectRef,
    sequenceId,
    setSequenceId,
    selectedCueId,
    setSelectedCueId,
    actorId,
    setActorId,
    lastSpeakerId,
    setLastSpeakerId,
    history,
    setHistory,
    future,
    setFuture,
    canonicalReady,
    sourceRepository,
    selectionTouched,
    list,
    item,
    scene,
    sequence,
    sceneIndex,
    sequenceIndex,
    duration,
    selectedCue,
    dialogue,
    actor,
    editableDialogue,
    editableSentence,
    explicitCue,
    issues,
    coverage,
    lightAt,
    change,
    changeRef,
    syncAutoActing,
    edit,
    editSequence,
    editCue,
    editLife,
    editLifeLine,
    apply,
    undo,
    redo,
    select,
    addScene,
    addMoment,
    removeCue,
    copyCue,
    copySequence,
    removeSequence,
    moveCurrentSequence,
    reorderSequence,
    removeScene,
    setMount,
    removeActor,
    placeSentence,
    sentenceAsMoment,
    setLineSpeaker,
    chooseSource,
  };
}
