import { buildStudioRehearsal } from '@/features/story-studio/demo';
import type { Cue, SceneAmbient, StudioProject, StudioSource } from '@/features/story-studio/model';

export type StudioTab = 'scene' | 'moment' | 'camera' | 'actors' | 'interaction' | 'life';
export type RailPanel = 'scene' | 'story' | 'resources' | 'actions' | 'dialogue';
export type DockTab = 'sequence' | 'direction';
export type FlowView = 'scenes' | 'moments' | 'routes' | 'actions';
export type LibraryTab = 'characters' | 'scenarios' | 'actions';

export type Confirmation = {
  title: string;
  message: string;
  confirmLabel: string;
  run: () => void;
};

export const STUDIO_TABS: readonly StudioTab[] = ['scene', 'moment', 'camera', 'actors', 'interaction', 'life'];
export const FLOW_VIEWS: readonly FlowView[] = ['scenes', 'moments', 'routes', 'actions'];

export const kindNames = {
  camera: 'Cámara',
  cameraSwitch: 'Cambio de cámara',
  cameraMove: 'Movimiento de cámara',
  actor: 'Actuación',
  dialogue: 'Diálogo',
  sound: 'Sonido',
  light: 'Luz',
} as const;

export const actionNames = {
  idle: 'Esperar',
  walk: 'Caminar',
  turn: 'Girarse',
  look: 'Mirar',
  talk: 'Hablar',
  listen: 'Escuchar',
  wave: 'Saludar',
  nod: 'Asentir',
} as const;

export const ambientNames: Record<SceneAmbient, string> = {
  manana: 'Mañana · sol cálido',
  mediodia: 'Mediodía · luz neutra',
  tarde: 'Tarde · luz rasante',
  nublado: 'Nublado · luz difusa',
  noche: 'Noche · lámparas',
};

export const STUDIO_SHORTCUTS: readonly [string, string][] = [
  ['Ctrl + K', 'Abrir paleta de comandos'],
  ['Q / W / E', 'Herramienta 3D: Seleccionar / Mover / Rotar'],
  ['F', 'Enfocar suavemente el elemento seleccionado'],
  ['X', 'Alternar coordenadas Mundo / Local'],
  ['Ctrl + Z', 'Deshacer'],
  ['Ctrl + Y · Ctrl + Mayús + Z', 'Rehacer'],
  ['Ctrl + S', 'Guardar la historia'],
  ['Ctrl + Mayús + S', 'Guardar como…'],
  ['Ctrl + O', 'Volver al menú de historias'],
  ['Espacio', 'Reproducir o pausar el momento'],
  ['Supr', 'Borrar la acción seleccionada'],
  ['Ctrl + D', 'Duplicar la acción seleccionada'],
  ['← / →', 'Mover el cabezal 0,1 s (Mayús: 1 s)'],
  ['Mayús / Alt (al arrastrar número)', 'Precisión fina (0,01) o paso rápido (1,0)'],
  ['Esc', 'Cancelar la selección o cerrar paleta'],
];

export const uid = () => crypto.randomUUID();

export const parseNumber = (text: string, fallback: number): number =>
  Number.isFinite(Number(text)) && text.trim() ? Number(text) : fallback;

/** Texto corto de un cue para listas y selectores. */
export function cueText(
  c: Cue,
  scene: StudioProject['scenes'][number],
  sentences: readonly { id: string; text: string }[],
  length: number,
): string | undefined {
  if (c.kind === 'dialogue') return sentences.find(s => s.id === c.sentenceId)?.text.slice(0, length);
  if (c.kind === 'cameraMove') return scene.cameras?.find(x => x.id === c.cameraId)?.name ?? 'Cámara';
  if (c.kind === 'cameraSwitch') return scene.cameras?.find(x => x.id === c.cameraId)?.name ?? c.label;
  if (c.kind === 'actor') return c.action;
  return c.label;
}

export function initialDirection(
  source: StudioSource,
  rehearsal: ReturnType<typeof buildStudioRehearsal>,
): StudioProject {
  if (source.storyVersionId === rehearsal.source.storyVersionId) return structuredClone(rehearsal.project);
  const baseId = source.storyId === rehearsal.source.storyId ? rehearsal.project.id : `studio-${source.storyId}`;
  return {
    ...structuredClone(rehearsal.project),
    id: baseId + ((source.versionNumber ?? 1) > 1 ? `-storyv${source.versionNumber}` : ''),
    name: source.title,
    storyId: source.storyId,
    storyVersionId: source.storyVersionId,
    scenes: [
      {
        ...structuredClone(rehearsal.project.scenes[0]),
        id: `scene-${source.storyVersionId}`,
        actors: [],
        sequences: source.sentences.map(s => ({
          id: `sequence-${s.id}`,
          name: s.text.slice(0, 36),
          cues: [{ id: `dialogue-${s.id}`, at: 0, duration: 3, kind: 'dialogue', sentenceId: s.id, speakerId: null }],
          gate: { kind: 'continue', prompt: 'Continúa cuando quieras.' },
        })),
      },
    ],
  };
}
