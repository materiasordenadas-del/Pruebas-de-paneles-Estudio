"use client";

import { useCallback, useEffect, useRef, useState } from 'react';
import { speakSpanish } from '@/features/story-reader/browser-speech';
import { createStudioDirector } from '@/features/story-studio/director';
import { sequenceList, type Cue, type Gate, type StudioProject, type StudioSource } from '@/features/story-studio/model';
import { useStudioAudio } from '../../useStudioAudio';

export type UseDirectorPlaybackParams = {
  owner: string;
  project: StudioProject;
  source: StudioSource;
  sequenceId: string;
  sceneZoneId: string;
  active: boolean;
  ready: boolean;
  editableDialogue: Extract<Cue, { kind: 'dialogue' }> | null;
  editableSentence: { id: string; text: string } | undefined;
  setStatus: (message: string) => void;
  onDirectorReset: () => void;
};

/**
 * Reproducción de la historia, estado del director, reloj a 10 Hz, modo estudiante y audio.
 */
export function useDirectorPlayback({
  owner,
  project,
  source,
  sequenceId,
  sceneZoneId,
  active,
  ready,
  editableDialogue,
  editableSentence,
  setStatus,
  onDirectorReset,
}: UseDirectorPlaybackParams) {
  const [student, setStudent] = useState(false);
  const studentRef = useRef(student);
  studentRef.current = student;

  const [answer, setAnswer] = useState('');
  const [objectTouch, setObjectTouch] = useState<{ sequenceId: string; entryId: string } | null>(null);
  const [objectOpen, setObjectOpen] = useState(false);

  const [initialDirector] = useState(() => createStudioDirector(project, source));
  const director = useRef(initialDirector);
  const directorSourceId = useRef(source.storyVersionId);
  const [playback, setPlayback] = useState(() => initialDirector.snapshot());
  const playbackRef = useRef(playback);
  useEffect(() => {
    playbackRef.current = playback;
  }, [playback]);

  const audioControls = useStudioAudio(owner, playback);
  const onDirectorResetRef = useRef(onDirectorReset);
  onDirectorResetRef.current = onDirectorReset;

  useEffect(() => {
    const previous = director.current.snapshot();
    const sameSource = directorSourceId.current === source.storyVersionId;
    director.current = createStudioDirector(project, source);
    directorSourceId.current = source.storyVersionId;
    const index = sequenceList(project).findIndex(x => x.sequence.id === sequenceId);
    setPlayback(
      director.current.seek(Math.max(0, index), sameSource && previous.stage.sequenceId === sequenceId ? previous.time : 0),
    );
    onDirectorResetRef.current();
  }, [project, source, sequenceId]);

  // Al volver al Editor se pausa la historia.
  useEffect(() => {
    if (!active) {
      setPlayback(director.current.pause());
    }
  }, [active]);

  useEffect(() => {
    if (playback.state !== 'playing' || !ready) return;
    let last = performance.now();
    let elapsed = 0;
    const tick = window.setInterval(() => {
      const now = performance.now();
      elapsed += Math.min((now - last) / 1000, 0.25);
      last = now;
      const next = director.current.tick(elapsed);
      elapsed = 0;
      setPlayback(next);
      // Advancing playback must not recreate the director at each new sequence.
    }, 100);
    return () => window.clearInterval(tick);
  }, [playback.state, ready]);

  const renderedZone = project.scenes.find(s => s.id === playback.stage.sceneId)?.zoneId ?? sceneZoneId;
  const playhead = playback.stage.sequenceId === sequenceId ? playback.time : 0;
  const sentence = source.sentences.find(s => s.id === playback.stage.caption?.sentenceId);
  const touchedObject = objectTouch?.sequenceId === playback.stage.sequenceId ? objectTouch.entryId : null;

  const play = useCallback(() => {
    if (ready) setPlayback(playback.state === 'playing' ? director.current.pause() : director.current.play());
  }, [ready, playback.state]);

  const pause = useCallback(() => {
    setPlayback(director.current.pause());
  }, []);

  const pauseIfRunning = useCallback(() => {
    if (playbackRef.current.state === 'playing' || playbackRef.current.state === 'waiting') {
      setPlayback(director.current.pause());
    }
  }, []);

  const respond = useCallback(
    (kind: Gate['kind'], value?: string) => {
      const result = director.current.respond({ kind, value });
      setPlayback(result.snapshot);
      setAnswer('');
      if (!result.accepted) setStatus('Prueba otra vez. La historia espera tu respuesta.');
    },
    [setStatus],
  );

  const listen = useCallback(() => {
    if (playback.state === 'playing') setPlayback(director.current.pause());
    const activeLine = student ? playback.stage.caption : editableDialogue;
    if (activeLine?.audioUrl) {
      void audioControls
        .preview(activeLine.audioUrl)
        .catch(error => setStatus(error instanceof Error ? error.message : 'No se pudo escuchar la intervención.'));
    } else if (!speakSpanish((student ? sentence : editableSentence)?.text ?? '')) {
      setStatus('Este navegador no dispone de voz para leer el texto. Puedes importar una grabación.');
    }
  }, [playback.state, playback.stage.caption, student, editableDialogue, audioControls, sentence, editableSentence, setStatus]);

  return {
    director,
    playback,
    setPlayback,
    playbackRef,
    student,
    setStudent,
    studentRef,
    answer,
    setAnswer,
    objectTouch,
    setObjectTouch,
    objectOpen,
    setObjectOpen,
    audioControls,
    renderedZone,
    playhead,
    sentence,
    touchedObject,
    play,
    pause,
    pauseIfRunning,
    respond,
    listen,
  };
}
