/**
 * Lógica pura del espacio de trabajo de Story Studio:
 * - Presets de espacio (Dirección, Cinematografía, Montaje, Enfoque)
 * - Árbol de jerarquía de escena (Outliner) con monturas anidadas y filtrado
 * - Precisión numérica arrastrable (scrubbing X/Y/Z) y ajuste (snap)
 * - Vistas rápidas de cámara 3D y encuadre (F)
 * - Paleta de comandos (Ctrl+K) con búsqueda y ordenación determinista
 */
import type { Actor, Cue, Sequence, StudioProject, StudioScene, Vec3 } from './model';
import type { CameraRig } from './camera-model';

export type WorkspacePresetId = 'director' | 'cinematography' | 'editing' | 'focus';
export type GizmoTool = 'select' | 'translate' | 'rotate';
export type GizmoSpace = 'world' | 'local';
export type AspectMask = 'none' | '16:9' | '2.39:1';
export type QuickCameraView = 'perspective' | 'top' | 'front' | 'side';

export type ViewportGuidesState = {
  grid: boolean;
  ruleOfThirds: boolean;
  aspectMask: AspectMask;
  safeZones: boolean;
  stats: boolean;
};

export const DEFAULT_VIEWPORT_GUIDES: ViewportGuidesState = {
  grid: false,
  ruleOfThirds: false,
  aspectMask: 'none',
  safeZones: false,
  stats: false,
};

export type WorkspacePresetSpec = {
  id: WorkspacePresetId;
  label: string;
  shortLabel: string;
  description: string;
  layout: {
    leftWidth: number;
    rightWidth: number;
    leftCollapsed: boolean;
    rightCollapsed: boolean;
    dockHeight: number;
    dockCollapsed: boolean;
    focusMode: boolean;
  };
};

export const WORKSPACE_PRESETS: readonly WorkspacePresetSpec[] = [
  {
    id: 'director',
    label: 'Dirección',
    shortLabel: 'Dirección',
    description: 'Distribución equilibrada con jerarquía, visor, inspector y secuencia',
    layout: {
      leftWidth: 256,
      rightWidth: 336,
      leftCollapsed: false,
      rightCollapsed: false,
      dockHeight: 248,
      dockCollapsed: false,
      focusMode: false,
    },
  },
  {
    id: 'cinematography',
    label: 'Cinematografía',
    shortLabel: 'Cine',
    description: 'Visor 3D amplio con inspector de cámara y dock compacto',
    layout: {
      leftWidth: 224,
      rightWidth: 320,
      leftCollapsed: true,
      rightCollapsed: false,
      dockHeight: 168,
      dockCollapsed: false,
      focusMode: false,
    },
  },
  {
    id: 'editing',
    label: 'Montaje',
    shortLabel: 'Montaje',
    description: 'Secuencia Pro ampliada para edición multipista de clips, luz y audio',
    layout: {
      leftWidth: 236,
      rightWidth: 300,
      leftCollapsed: false,
      rightCollapsed: false,
      dockHeight: 372,
      dockCollapsed: false,
      focusMode: false,
    },
  },
  {
    id: 'focus',
    label: 'Enfoque',
    shortLabel: 'Enfoque',
    description: 'Visor 3D a pantalla completa sin paneles laterales',
    layout: {
      leftWidth: 256,
      rightWidth: 336,
      leftCollapsed: true,
      rightCollapsed: true,
      dockHeight: 40,
      dockCollapsed: true,
      focusMode: true,
    },
  },
] as const;

export function getWorkspacePreset(id: WorkspacePresetId): WorkspacePresetSpec {
  return WORKSPACE_PRESETS.find(p => p.id === id) ?? WORKSPACE_PRESETS[0];
}

export function detectWorkspacePreset(layout: {
  leftCollapsed: boolean;
  rightCollapsed: boolean;
  dockHeight: number;
  dockCollapsed: boolean;
  focusMode: boolean;
}): WorkspacePresetId | null {
  if (layout.focusMode) return 'focus';
  if (layout.leftCollapsed && !layout.rightCollapsed && !layout.dockCollapsed && layout.dockHeight <= 200) {
    return 'cinematography';
  }
  if (!layout.leftCollapsed && !layout.rightCollapsed && !layout.dockCollapsed && layout.dockHeight >= 320) {
    return 'editing';
  }
  if (!layout.leftCollapsed && !layout.rightCollapsed && !layout.dockCollapsed && layout.dockHeight > 200 && layout.dockHeight < 320) {
    return 'director';
  }
  return null;
}

/**
 * Calcula un nuevo valor numérico tras arrastrar horizontalmente un campo ScrubNumberInput.
 * - Normal: paso base (p. ej. 0.1)
 * - Shift: precisión fina (0.1× paso base, p. ej. 0.01)
 * - Alt: paso grueso (10× paso base, p. ej. 1.0)
 */
export function computeScrubValue(params: {
  startValue: number;
  deltaPx: number;
  baseStep?: number;
  pixelsPerStep?: number;
  shiftKey?: boolean;
  altKey?: boolean;
  min?: number;
  max?: number;
  precision?: number;
}): number {
  const {
    startValue,
    deltaPx,
    baseStep = 0.1,
    pixelsPerStep = 6,
    shiftKey = false,
    altKey = false,
    min = -Infinity,
    max = Infinity,
    precision = 3,
  } = params;
  const multiplier = shiftKey ? 0.1 : altKey ? 10 : 1;
  const effectiveStep = baseStep * multiplier;
  const steps = Math.trunc(deltaPx / Math.max(1, pixelsPerStep));
  const raw = startValue + steps * effectiveStep;
  const clamped = Math.min(max, Math.max(min, raw));
  const factor = 10 ** precision;
  return Math.round(clamped * factor) / factor;
}

/** Ajusta un valor al múltiplo de snap especificado. */
export function snapValue(value: number, step: number): number {
  if (!Number.isFinite(step) || step <= 0) return value;
  return Math.round(value / step) * step;
}

/** Calcula una pose de cámara libre para vistas rápidas (Perspectiva, Superior, Frontal, Lateral). */
export function computeQuickViewPose(
  view: QuickCameraView,
  focusTarget: Vec3,
  distance = 16,
): { position: Vec3; target: Vec3 } {
  const [tx, ty, tz] = focusTarget;
  const d = Math.max(3, distance);
  const r2 = (n: number) => Math.round(n * 100) / 100;
  switch (view) {
    case 'top':
      return {
        position: [r2(tx), r2(ty + d * 1.45), r2(tz + 0.01)],
        target: [r2(tx), r2(ty), r2(tz)],
      };
    case 'front':
      return {
        position: [r2(tx), r2(ty + 2.2), r2(tz + d)],
        target: [r2(tx), r2(ty + 1.1), r2(tz)],
      };
    case 'side':
      return {
        position: [r2(tx + d), r2(ty + 2.2), r2(tz)],
        target: [r2(tx), r2(ty + 1.1), r2(tz)],
      };
    case 'perspective':
    default:
      return {
        position: [r2(tx + d * 0.72), r2(ty + d * 0.52), r2(tz + d * 0.78)],
        target: [r2(tx), r2(ty + 1.0), r2(tz)],
      };
  }
}

export type OutlinerActorNode = {
  actor: Actor;
  riders: Actor[];
};

export type OutlinerCameraNode = {
  camera: CameraRig;
  isActive: boolean;
  bodyLabel: string;
  aimLabel: string;
};

export type OutlinerClipNode = {
  cue: Cue;
  label: string;
  kindLabel: string;
};

export type SceneOutlinerTree = {
  actors: OutlinerActorNode[];
  cameras: OutlinerCameraNode[];
  clips: OutlinerClipNode[];
  lightingSummary: string;
  lightingMatches: boolean;
  totalMatches: number;
};

const BODY_SHORT: Record<CameraRig['body']['kind'], string> = {
  static: 'Fija',
  follow: 'Seguir',
  path: 'Camino',
  orbit: 'Órbita',
};

const AIM_SHORT: Record<CameraRig['aim']['kind'], string> = {
  fixed: 'Dirección fija',
  actor: 'Mira actor',
  group: 'Grupo',
  point: 'Punto',
};

const CUE_KIND_SHORT: Record<Cue['kind'], string> = {
  camera: 'Plano',
  cameraSwitch: 'Corte/Mezcla',
  cameraMove: 'Mov. cámara',
  actor: 'Actuación',
  dialogue: 'Diálogo',
  sound: 'Sonido',
  light: 'Luz',
};

function normalizeQuery(q: string): string {
  return q
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

function matchesSearch(text: string, normQuery: string): boolean {
  if (!normQuery) return true;
  return normalizeQuery(text).includes(normQuery);
}

/** Construye la jerarquía de escena para el Outliner izquierdo, agrupando jinetes bajo su montura. */
export function buildSceneOutlinerTree(params: {
  scene: StudioScene;
  sequence: Sequence;
  activeCameraId?: string | null;
  query?: string;
  sentences?: readonly { id: string; text: string }[];
}): SceneOutlinerTree {
  const { scene, sequence, activeCameraId = null, query = '', sentences = [] } = params;
  const q = normalizeQuery(query);

  // Anidar jinetes debajo de su montura (p. ej. Rocinante → Don Quijote)
  const ridersByMount = new Map<string, Actor[]>();
  const mountedIds = new Set<string>();
  const actorIds = new Set(scene.actors.map(a => a.id));

  for (const actor of scene.actors) {
    const horseId = actor.montura?.caballoId;
    if (horseId && actorIds.has(horseId) && horseId !== actor.id) {
      mountedIds.add(actor.id);
      const list = ridersByMount.get(horseId) ?? [];
      list.push(actor);
      ridersByMount.set(horseId, list);
    }
  }

  const actors: OutlinerActorNode[] = [];
  for (const actor of scene.actors) {
    if (mountedIds.has(actor.id)) continue;
    const allRiders = ridersByMount.get(actor.id) ?? [];
    const selfMatches = matchesSearch(`${actor.name} ${actor.characterId}`, q);
    const matchingRiders = q ? allRiders.filter(r => matchesSearch(`${r.name} ${r.characterId}`, q)) : allRiders;
    if (selfMatches || matchingRiders.length > 0) {
      actors.push({
        actor,
        riders: selfMatches ? allRiders : matchingRiders,
      });
    }
  }

  const cameras: OutlinerCameraNode[] = (scene.cameras ?? [])
    .map(camera => ({
      camera,
      isActive: camera.id === activeCameraId,
      bodyLabel: BODY_SHORT[camera.body.kind],
      aimLabel: AIM_SHORT[camera.aim.kind],
    }))
    .filter(item => matchesSearch(`${item.camera.name} ${item.bodyLabel} ${item.aimLabel}`, q));

  const clips: OutlinerClipNode[] = [...sequence.cues]
    .sort((a, b) => a.at - b.at)
    .map(cue => {
      let label = CUE_KIND_SHORT[cue.kind];
      if (cue.kind === 'dialogue') {
        const sentence = sentences.find(s => s.id === cue.sentenceId)?.text;
        label = sentence ? sentence.slice(0, 42) : 'Diálogo';
      } else if (cue.kind === 'actor') {
        const actorName = scene.actors.find(a => a.id === cue.actorId)?.name ?? 'Actor';
        label = `${actorName} · ${cue.behavior?.name ?? cue.action}`;
      } else if (cue.kind === 'cameraSwitch' || cue.kind === 'cameraMove') {
        const camName = scene.cameras?.find(c => c.id === cue.cameraId)?.name ?? 'Cámara';
        label = camName;
      } else if ('label' in cue && cue.label) {
        label = cue.label;
      }
      return {
        cue,
        label,
        kindLabel: CUE_KIND_SHORT[cue.kind],
      };
    })
    .filter(item => matchesSearch(`${item.label} ${item.kindLabel}`, q));

  const lightingSummary = scene.light
    ? `Sol ${Math.round(scene.light.sol * 100)}% · Luna ${Math.round(scene.light.luna * 100)}%`
    : scene.ambient
      ? `Ambiente · ${scene.ambient}`
      : 'Luz predeterminada';

  const lightingMatches = matchesSearch(`iluminacion atmosfera sol luna luz ${lightingSummary}`, q);

  const actorCount = actors.reduce((acc, n) => acc + 1 + n.riders.length, 0);
  const totalMatches = actorCount + cameras.length + clips.length + (lightingMatches ? 1 : 0);

  return {
    actors,
    cameras,
    clips,
    lightingSummary,
    lightingMatches,
    totalMatches,
  };
}

export type CommandItemCategory = 'Escena' | 'Actores' | 'Cámaras' | 'Herramientas 3D' | 'Guías' | 'Espacios' | 'Acciones';

export type CommandPaletteItem = {
  id: string;
  category: CommandItemCategory;
  title: string;
  subtitle?: string;
  shortcut?: string;
  keywords?: string;
  active?: boolean;
};

/** Filtra y puntúa elementos de la Paleta de Comandos (Ctrl+K) de forma determinista. */
export function filterCommandItems(items: readonly CommandPaletteItem[], query: string): CommandPaletteItem[] {
  const q = normalizeQuery(query);
  if (!q) return [...items];
  const tokens = q.split(/\s+/).filter(Boolean);

  const scored: { item: CommandPaletteItem; score: number; index: number }[] = [];
  items.forEach((item, index) => {
    const title = normalizeQuery(item.title);
    const haystack = normalizeQuery(`${item.title} ${item.subtitle ?? ''} ${item.category} ${item.keywords ?? ''}`);
    if (!tokens.every(tok => haystack.includes(tok))) return;

    let score = 0;
    if (title === q) score += 100;
    else if (title.startsWith(q)) score += 60;
    else if (title.includes(q)) score += 35;
    else score += 15;

    if (item.active) score += 4;
    scored.push({ item, score, index });
  });

  scored.sort((a, b) => b.score - a.score || a.index - b.index);
  return scored.map(s => s.item);
}

/** Construye una lista base de comandos navegables del proyecto (para tests y UI). */
export function buildProjectNavigationCommands(project: StudioProject, scene: StudioScene): CommandPaletteItem[] {
  const items: CommandPaletteItem[] = [];
  for (const actor of scene.actors) {
    items.push({
      id: `actor:${actor.id}`,
      category: 'Actores',
      title: actor.name,
      subtitle: actor.montura ? 'Personaje montado · seleccionar y enfocar' : 'Personaje en escena · seleccionar',
      keywords: `${actor.characterId} personaje actor`,
    });
  }
  for (const cam of scene.cameras ?? []) {
    items.push({
      id: `camera:${cam.id}`,
      category: 'Cámaras',
      title: cam.name,
      subtitle: `${BODY_SHORT[cam.body.kind]} · ${AIM_SHORT[cam.aim.kind]}`,
      keywords: 'camara rig plano',
    });
  }
  project.scenes.forEach((s, si) => {
    s.sequences.forEach((seq, qi) => {
      items.push({
        id: `sequence:${seq.id}`,
        category: 'Escena',
        title: `Escena ${String(si + 1).padStart(2, '0')} · ${seq.name}`,
        subtitle: `${s.name} · Momento ${qi + 1}`,
        keywords: `escena momento secuencia ${s.name}`,
      });
    });
  });
  return items;
}
