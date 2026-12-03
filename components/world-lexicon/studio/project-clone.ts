import type { LifeRecording, SceneLife } from '@/features/story-studio/life';
import type { StudioProject } from '@/features/story-studio/model';

/**
 * Clona un `StudioProject` preservando `scene.life.recording` por referencia (compartición estructural).
 *
 * `LifeRecording.tracks` puede contener cientos de miles de coordenadas numéricas que son inmutables
 * en la práctica (solo se sustituyen completas al volver a grabar la vida ambiental, o se edita
 * `recording.lines` puntualmente con `cloneLifeRecordingLines`). Evitar `structuredClone` profundo
 * sobre `recording` elimina picos de GC y copias innecesarias en cada edición y en cada paso de Undo.
 */
export function cloneProjectPreservingRecordings(project: StudioProject): StudioProject {
  const savedRecordings = new Map<string, LifeRecording>();
  const hasRecordings = project.scenes.some(s => s.life?.recording !== undefined);
  if (!hasRecordings) return structuredClone(project);

  const stripped: StudioProject = {
    ...project,
    scenes: project.scenes.map(scene => {
      if (!scene.life?.recording) return scene;
      savedRecordings.set(scene.id, scene.life.recording);
      const { recording: _omit, ...lifeRest } = scene.life;
      return { ...scene, life: lifeRest as SceneLife };
    }),
  };

  const cloned = structuredClone(stripped);
  for (const scene of cloned.scenes) {
    const rec = savedRecordings.get(scene.id);
    if (rec && scene.life) {
      scene.life.recording = rec;
    }
  }
  return cloned;
}

/**
 * Clona solo `recording.lines` (copia superficial del resto, preservando `recording.tracks` por referencia)
 * cuando el usuario edita el texto de una frase ambiental.
 */
export function withUpdatedLifeLine(recording: LifeRecording, index: number, text: string): LifeRecording {
  const lines = recording.lines.map((line, i) => (i === index ? { ...line, text } : line));
  return { ...recording, lines };
}
