"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { checkDirection } from '@/features/story-studio/checks';
import { aimFor, bodyFor, createCamera, editCamera, placeCameraMove, placeCameraSwitch } from '@/features/story-studio/camera-editing';
import type { CameraAim, CameraBody } from '@/features/story-studio/camera-model';
import type { SceneLight } from '@/features/story-studio/light';
import type { Cue, Shot, StudioSource, Vec3 } from '@/features/story-studio/model';
import {
  DEFAULT_VIEWPORT_GUIDES,
  WORKSPACE_PRESETS,
  buildProjectNavigationCommands,
  type GizmoSpace,
  type GizmoTool,
  type QuickCameraView,
  type ViewportGuidesState,
  type WorkspacePresetId,
} from '@/features/story-studio/studio-workspace';
import type { WorldLexiconService } from '@/features/world-lexicon';
import type { EngineHost } from '../EngineStage';
import type { HistoriaAbierta } from '../HistoriaInicio';
import type { WorkshopRequest } from '../shell-contracts';
import type { WorkspaceHistoriaPresentation, WorkspaceHistoriaSlots } from '../workspace/WorkspaceManager';
import { StudioWorkshop } from '../StudioWorkshop';
import { normalizeWorkshopInsets } from '../workspace-layout';
import { StudioDock } from './chrome/StudioDock';
import { StudioLeftDock } from './chrome/StudioLeftDock';
import { StudioToolbar } from './chrome/StudioToolbar';
import { StudioViewport } from './chrome/StudioViewport';
import type { RenderStatsSnapshot } from './chrome/ViewportGuidesOverlay';
import { useCharacterImport } from './hooks/useCharacterImport';
import { useDirectorPlayback } from './hooks/useDirectorPlayback';
import { useStoryDocument } from './hooks/useStoryDocument';
import { useStoryPersistence } from './hooks/useStoryPersistence';
import { useStudioCommands } from './hooks/useStudioCommands';
import { useStudioEngineBridge } from './hooks/useStudioEngineBridge';
import { useStudioLayout } from './hooks/useStudioLayout';
import { useStudioShortcuts } from './hooks/useStudioShortcuts';
import { useStudioWorkshops } from './hooks/useStudioWorkshops';
import { ActorPanel } from './inspectors/ActorPanel';
import { CameraPanel } from './inspectors/CameraPanel';
import { InspectorContainer, type InspectorFocusRequest } from './inspectors/InspectorContainer';
import { InteractionPanel } from './inspectors/InteractionPanel';
import { LifePanel } from './inspectors/LifePanel';
import { MomentPanel } from './inspectors/MomentPanel';
import { ScenePanel } from './inspectors/ScenePanel';
import { WorkshopPathPanel } from './inspectors/WorkshopPathPanel';
import { CommandPaletteModal, type ExecutableCommand } from './modals/CommandPaletteModal';
import { StudioModals } from './modals/StudioModals';
import { LaneMenu, type LaneMenuItem } from './secuencia-pro/LaneMenu';
import {
  FLOW_VIEWS,
  STUDIO_TABS,
  type Confirmation,
  type DockTab,
  type FlowView,
  type LibraryTab,
  type RailPanel,
  type StudioTab,
} from './studio-constants';
import './tokens.css';
import styles from './StoryStudio.module.css';

export type StoryStudioProps = {
  viewerUrl: string;
  service: WorldLexiconService;
  owner: string;
  sources?: StudioSource[];
  host?: EngineHost;
  historia: HistoriaAbierta;
  onOpenHistoria: (h: HistoriaAbierta) => void;
  onCloseHistoria: () => void;
  toolbar?: HTMLElement | null;
  workshopRequest?: WorkshopRequest;
  onWorkshopChange?: (editor: 'body' | 'face' | null) => void;
  flushWorkshopRef?: { current: ((reason: string) => Promise<boolean>) | null };
  onDirtyChange?: (dirty: boolean) => void;
  workspaceSlots?: WorkspaceHistoriaSlots | null;
  inWorkspaceHost?: boolean;
  onWorkspacePresentation?: (presentation: WorkspaceHistoriaPresentation) => void;
};

/**
 * Orquestador ligero de Story Studio (<300 L): conecta los hooks de documento, reproducción,
 * motor 3D, talleres, persistencia, importación de personajes, atajos y layout con las vistas aisladas.
 */
export function StoryStudio({
  viewerUrl, service, owner, sources = [], historia, onOpenHistoria, onCloseHistoria, host, toolbar = null, workshopRequest, onWorkshopChange,
  flushWorkshopRef, onDirtyChange, workspaceSlots = null, inWorkspaceHost = false, onWorkspacePresentation,
}: StoryStudioProps) {
  const [historiaName] = useState(historia.file.name);
  const [tab, setTab] = useState<StudioTab>(() => STUDIO_TABS.find(t => t === historia.file.ui?.tab) ?? 'scene');
  const [railPanel, setRailPanel] = useState<RailPanel>('scene');
  const [dockTab, setDockTab] = useState<DockTab>('sequence');
  const [flowView, setFlowView] = useState<FlowView>(() => FLOW_VIEWS.find(v => v === historia.file.ui?.flowView) ?? 'scenes');
  const [library, setLibrary] = useState<LibraryTab>('characters');
  const [status, setStatus] = useState('Conectando con el escenario…');
  const [fileMenu, setFileMenu] = useState(false);
  const [soundUrl, setSoundUrl] = useState('');
  const [soundPicker, setSoundPicker] = useState(false);
  const [transferOpen, setTransferOpen] = useState(false);
  const [scriptOpen, setScriptOpen] = useState(false);
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [focusWithLine, setFocusWithLine] = useState(true);
  const [magnet, setMagnet] = useState(true);
  const [cueClipboard, setCueClipboard] = useState<Cue | null>(null);
  const [dragSequence, setDragSequence] = useState<string | null>(null);
  const [hasWorkshopFlag, setHasWorkshopFlag] = useState(false);
  const [sceneLiveFlag, setSceneLiveFlag] = useState(false);
  const [selectedCameraId, setSelectedCameraId] = useState<string | null>(null);
  const [inspectorFocus, setInspectorFocus] = useState<InspectorFocusRequest | null>(null);
  const [viewportCameraMenu, setViewportCameraMenu] = useState<{ cameraId: string; x: number; y: number } | null>(null);
  const [viewportGuides, setViewportGuides] = useState<ViewportGuidesState>(DEFAULT_VIEWPORT_GUIDES);
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const [inspectorSearch, setInspectorSearch] = useState('');

  const active = !host || host.mode === 'estudio';
  const activeRef = useRef(active); activeRef.current = active;
  const keyHandler = useRef<(e: KeyboardEvent) => void>(() => {});
  const dirtyProxy = useRef(false);
  const studentProxy = useRef(false);
  const playheadProxy = useRef(0);
  const setReleaseIdProxy = useRef<(id: string | null) => void>(() => {});
  const resetAnswerProxy = useRef<() => void>(() => {});
  const resetReadyProxy = useRef<() => void>(() => {});
  const sendProxy = useRef<(type: string, data?: Record<string, unknown>) => boolean>(() => false);
  const captureProxy = useRef<(fn: (value: { shot: Shot; position: Vec3 }) => void) => void>(() => {});
  const connectedProxy = useRef(false);
  const playbackSceneIdProxy = useRef<() => string>(() => '');

  const layout = useStudioLayout(host, historia.file.ui?.panelWidths);
  const doc = useStoryDocument({
    historia, owner, sources, setStatus, setTab, setFlowView, setConfirmation,
    onProjectMutated: () => setReleaseIdProxy.current(null),
    onSelectSequenceReset: () => resetAnswerProxy.current(),
    isDirty: () => dirtyProxy.current, isStudent: () => studentProxy.current, getPlayhead: () => playheadProxy.current,
  });
  const pb = useDirectorPlayback({
    owner, project: doc.project, source: doc.source, sequenceId: doc.sequenceId, sceneZoneId: doc.scene.zoneId,
    active, ready: false, editableDialogue: doc.editableDialogue, editableSentence: doc.editableSentence,
    setStatus, onDirectorReset: () => resetReadyProxy.current(),
  });
  studentProxy.current = pb.student;
  playheadProxy.current = pb.playhead;
  resetAnswerProxy.current = () => pb.setAnswer('');
  playbackSceneIdProxy.current = () => pb.playbackRef.current.stage.sceneId;

  const chars = useCharacterImport({
    scene: doc.scene, connected: connectedProxy.current, activeRef, studentRef: pb.studentRef,
    projectRef: doc.projectRef, sourceRef: doc.sourceRef, playbackSceneIdRef: () => playbackSceneIdProxy.current(),
    change: doc.change, changeRef: doc.changeRef,
    send: useCallback((t, d) => sendProxy.current(t, d), []),
    capture: useCallback(fn => captureProxy.current(fn), []),
    setActorId: doc.setActorId, setTab, setStatus, defaultCharacterId: doc.actor?.characterId,
  });
  const openInspector = useCallback(
    (nextTab: StudioTab, section?: string) => {
      layout.setFocusMode(false);
      layout.updateStudioLayout({ rightCollapsed: false });
      setTab(nextTab);
      if (section) {
        setInspectorFocus(prev => ({ section, nonce: (prev?.nonce ?? 0) + 1 }));
      }
    },
    [layout],
  );

  const engine = useStudioEngineBridge({
    viewerUrl, service, host, externalStageSlotEl: workspaceSlots?.centerSlotEl ?? null, active, activeRef, hasWorkshop: hasWorkshopFlag, sceneLive: sceneLiveFlag,
    project: doc.project, projectRef: doc.projectRef, source: doc.source, scene: doc.scene, sequence: doc.sequence,
    list: doc.list, renderedZone: pb.renderedZone, student: pb.student, studentRef: pb.studentRef,
    playback: pb.playback, playbackRef: pb.playbackRef, director: pb.director, setPlayback: pb.setPlayback,
    setObjectTouch: pb.setObjectTouch, setObjectOpen: pb.setObjectOpen, tab, setTab,
    onOpenRightPanel: () => {
      layout.setFocusMode(false);
      layout.updateStudioLayout({ rightCollapsed: false });
    },
    selectedCameraId,
    selectedActorId: doc.actorId,
    onSelectCameraFromViewport: (cameraId: string) => {
      setSelectedCameraId(cameraId);
      openInspector('camera', 'camera-rigs');
    },
    onSelectActorFromViewport: (actorId: string) => {
      doc.setActorId(actorId);
      openInspector('actors', 'actor-transform');
    },
    onCameraContextMenuFromViewport: (cameraId: string, x: number, y: number) => {
      setSelectedCameraId(cameraId);
      setViewportCameraMenu({ cameraId, x, y });
    },
    actorId: doc.actorId, setActorId: doc.setActorId, selectedCueId: doc.selectedCueId, setSelectedCueId: doc.setSelectedCueId,
    select: doc.select, edit: doc.edit, editLife: doc.editLife, apply: doc.apply, changeRef: doc.changeRef,
    keyHandler, setStatus, setCharacters: chars.setCharacters, setCharacterClips: chars.setCharacterClips,
    setCharacterModels: chars.setCharacterModels, characterImports: chars.characterImports, characterDrop: chars.characterDrop,
  } as Parameters<typeof useStudioEngineBridge>[0]);
  sendProxy.current = engine.send;
  captureProxy.current = engine.capture;
  connectedProxy.current = engine.connected;
  resetReadyProxy.current = () => engine.setReady(false);
  useEffect(() => {
    if (!engine.connected || !host) return;
    let raf2 = 0;
    const raf1 = requestAnimationFrame(() => {
      raf2 = requestAnimationFrame(() => host.notifyStudioSynced());
    });
    return () => {
      cancelAnimationFrame(raf1);
      cancelAnimationFrame(raf2);
    };
  }, [engine.connected, host]);

  useEffect(() => {
    if (pb.playback.state !== 'playing' || !engine.ready) return;
    let last = performance.now(), elapsed = 0;
    const tick = window.setInterval(() => {
      const now = performance.now(); elapsed += Math.min((now - last) / 1000, 0.25); last = now;
      pb.setPlayback(pb.director.current.tick(elapsed)); elapsed = 0;
    }, 100);
    return () => window.clearInterval(tick);
  }, [pb.playback.state, engine.ready, pb.director, pb.setPlayback]);

  const ws = useStudioWorkshops({
    historiaId: historia.file.id, historiaName, host, active, connected: engine.connected, ready: engine.ready,
    student: pb.student, setStudent: pb.setStudent, playbackState: pb.playback.state, playbackTime: pb.playback.time,
    playhead: pb.playhead, project: doc.project, projectRef: doc.projectRef, scene: doc.scene, sequence: doc.sequence,
    actor: doc.actor, selectedCue: doc.selectedCue, characterModels: chars.characterModels, catalogModel: chars.catalogModel,
    changeRef: doc.changeRef, pause: pb.pause, pauseIfRunning: pb.pauseIfRunning,
    setActorId: doc.setActorId, setSelectedCueId: doc.setSelectedCueId, setTab, setStatus,
    setFileMenu, setShortcutsOpen, workshopRequest, onWorkshopChange,
  });
  useEffect(() => { setHasWorkshopFlag(!!ws.workshop); }, [ws.workshop]);
  useEffect(() => { setSceneLiveFlag(ws.sceneLive); }, [ws.sceneLive]);

  const persist = useStoryPersistence({
    historia, historiaName, owner, host, standaloneEngineRef: engine.standaloneEngineRef,
    project: doc.project, projectRef: doc.projectRef, source: doc.source, sourceRef: doc.sourceRef,
    sequenceId: doc.sequenceId, tab, flowView, hasWorkshop: !!ws.workshop, prepareWorkshops: ws.prepareWorkshops,
    audioControls: pb.audioControls, editableDialogue: doc.editableDialogue,
    getPlaybackInfo: () => ({ sequenceId: pb.playbackRef.current.stage.sequenceId, time: pb.playbackRef.current.time }),
    sourceRepository: doc.sourceRepository, selectionTouched: doc.selectionTouched,
    setProject: doc.setProject, setHistoriaSnapshot: doc.setHistoriaSnapshot, setLocalSources: doc.setLocalSources,
    setSourceId: doc.setSourceId, setSequenceId: doc.setSequenceId, setSelectedCueId: doc.setSelectedCueId,
    setHistory: doc.setHistory, setFuture: doc.setFuture, change: doc.change, changeRef: doc.changeRef,
    setStatus, setConfirmation, setFileMenu, setSoundPicker, setTransferOpen, onOpenHistoria, onCloseHistoria,
  });
  dirtyProxy.current = persist.dirty;
  setReleaseIdProxy.current = persist.setReleaseId;
  useEffect(() => {
    onDirtyChange?.(persist.dirty);
  }, [onDirtyChange, persist.dirty]);
  useEffect(() => {
    if (!flushWorkshopRef) return;
    const run = async (reason: string) => {
      if (!ws.workshopRef.current) return true;
      const ok = await ws.prepareWorkshops(reason);
      if (ok) ws.handleWorkshopClose();
      else ws.workshopClose.current?.();
      return ok;
    };
    flushWorkshopRef.current = run;
    return () => {
      if (flushWorkshopRef.current === run) flushWorkshopRef.current = null;
    };
  }, [flushWorkshopRef, ws.workshopRef, ws.prepareWorkshops, ws.handleWorkshopClose]);

  const cmds = useStudioCommands({
    project: doc.project, projectRef: doc.projectRef, source: doc.source, scene: doc.scene, sequence: doc.sequence,
    sequenceId: doc.sequenceId, actor: doc.actor, characters: chars.characters, lastSpeakerId: doc.lastSpeakerId,
    playhead: pb.playhead, ready: engine.ready, focusWithLine, soundUrl, setSoundUrl, setSoundPicker,
    setSelectedCueId: doc.setSelectedCueId, setConfirmation, setStatus, edit: doc.edit, editSequence: doc.editSequence,
    apply: doc.apply, change: doc.change, syncAutoActing: doc.syncAutoActing, captureCamera: engine.captureCamera,
    focusSpeaker: engine.focusSpeaker,
  });
  const copyCueToClipboard = useCallback(
    (cue: Cue) => {
      setCueClipboard(structuredClone(cue));
      setStatus('Acción copiada al portapapeles. Usa Ctrl + V o clic derecho → Pegar.');
    },
    [],
  );
  const cutCueToClipboard = useCallback(
    (cue: Cue) => {
      setCueClipboard(structuredClone(cue));
      doc.removeCue(cue.id);
      setStatus('Acción cortada al portapapeles. Usa Ctrl + V o clic derecho → Pegar.');
    },
    [doc.removeCue],
  );
  const pasteFromClipboard = useCallback(() => {
    if (!cueClipboard) return;
    cmds.pasteTimelineCue(cueClipboard, { at: pb.playhead, snap: magnet });
  }, [cueClipboard, cmds.pasteTimelineCue, pb.playhead, magnet]);

  const engineExtras = engine as typeof engine & {
    selectCameraGizmo?: (cameraId: string, mode?: 'translate' | 'rotate', index?: number) => void;
    previewLight?: (light: SceneLight | null) => void;
    gizmoTool?: GizmoTool;
    setGizmoTool?: (tool: GizmoTool) => void;
    gizmoSpace?: GizmoSpace;
    setGizmoSpace?: (space: GizmoSpace) => void;
    snapEnabled?: boolean;
    setSnapEnabled?: (enabled: boolean) => void;
    gridVisible?: boolean;
    setGridVisible?: (visible: boolean) => void;
    statsEnabled?: boolean;
    setStatsEnabled?: (enabled: boolean) => void;
    renderStats?: RenderStatsSnapshot | null;
    setQuickView?: (view: QuickCameraView) => void;
    frameSelected?: () => void;
    focusCameraById?: (cameraId: string) => void;
  };

  useEffect(() => {
    setViewportGuides(prev => (prev.safeZones === engine.safeZones ? prev : { ...prev, safeZones: engine.safeZones }));
  }, [engine.safeZones]);

  const updateViewportGuides = useCallback(
    (patch: Partial<ViewportGuidesState>) => {
      setViewportGuides(prev => ({ ...prev, ...patch }));
      if (patch.safeZones !== undefined) engine.setSafeZones(patch.safeZones);
      if (patch.grid !== undefined) engineExtras.setGridVisible?.(patch.grid);
      if (patch.stats !== undefined) engineExtras.setStatsEnabled?.(patch.stats);
    },
    [engine, engineExtras],
  );

  const handleApplyPreset = useCallback(
    (presetId: WorkspacePresetId) => {
      const preset = layout.applyPreset(presetId);
      if (presetId === 'cinematography') {
        setTab('camera');
      } else if (presetId === 'director') {
        setRailPanel('scene');
      }
      setStatus(`Espacio de trabajo: ${preset.label}`);
    },
    [layout],
  );

  const handleOutlinerAddCamera = useCallback(() => {
    if (!engine.ready) {
      openInspector('camera', 'camera-rigs');
      return;
    }
    engine.captureCamera(({ shot }) => {
      try {
        const res = createCamera(doc.projectRef.current, doc.scene.id, shot);
        doc.change(res.project);
        setSelectedCameraId(res.id);
        openInspector('camera', 'camera-rigs');
        setStatus('Nueva cámara creada con el encuadre actual.');
      } catch (error) {
        setStatus(error instanceof Error ? error.message : 'No se pudo crear la cámara.');
      }
    });
  }, [doc, engine, openInspector]);

  const handleCameraGizmo = useCallback(
    (cameraId: string, mode: 'translate' | 'rotate') => {
      setSelectedCameraId(cameraId);
      engineExtras.selectCameraGizmo?.(cameraId, mode);
    },
    [engineExtras],
  );

  const handlePilotCamera = useCallback(
    (cameraId: string | null) => {
      if (cameraId && doc.scene.cameraLocked) {
        setStatus('La cámara del estudiante está fijada: desbloquéala para pilotar una cámara.');
        return;
      }
      if (cameraId) setSelectedCameraId(cameraId);
      engine.setPilotCamera(cameraId);
    },
    [doc.scene.cameraLocked, engine],
  );

  const handleEditCameraBody = useCallback(
    (cameraId: string, kind: CameraBody['kind']) => {
      try {
        const next = editCamera(doc.project, doc.scene.id, cameraId, cam => {
          cam.body = bodyFor(kind, doc.scene, cam);
        });
        doc.change(next);
        setSelectedCameraId(cameraId);
        setStatus('Movimiento de cámara actualizado.');
      } catch (error) {
        setStatus(error instanceof Error ? error.message : 'No se pudo cambiar el movimiento de la cámara.');
      }
    },
    [doc],
  );

  const handleEditCameraAim = useCallback(
    (cameraId: string, kind: CameraAim['kind']) => {
      try {
        const next = editCamera(doc.project, doc.scene.id, cameraId, cam => {
          cam.aim = aimFor(kind, doc.scene, cam);
        });
        doc.change(next);
        setSelectedCameraId(cameraId);
        setStatus('Orientación de cámara actualizada.');
      } catch (error) {
        setStatus(error instanceof Error ? error.message : 'No se pudo cambiar la orientación de la cámara.');
      }
    },
    [doc],
  );

  const handleAddCameraCue = useCallback(
    (kind: 'cut' | 'blend' | 'move', cameraId: string, at: number) => {
      try {
        const res =
          kind === 'move'
            ? placeCameraMove(doc.project, doc.sequence.id, cameraId, at)
            : placeCameraSwitch(
                doc.project,
                doc.sequence.id,
                cameraId,
                at,
                kind === 'cut' ? { kind: 'cut' } : { kind: 'blend', duration: 1, easing: 'easeInOut', route: 'linear' },
              );
        doc.change(res.project);
        doc.setSelectedCueId(res.id);
        setSelectedCameraId(cameraId);
        openInspector('camera', 'camera-cue');
        setStatus(kind === 'move' ? 'Movimiento de cámara añadido.' : kind === 'cut' ? 'Corte de cámara añadido.' : 'Mezcla de cámara añadida.');
      } catch (error) {
        setStatus(error instanceof Error ? error.message : 'No se pudo insertar el clip de cámara.');
      }
    },
    [doc, openInspector],
  );

  const handleInspectTrack = useCallback(
    (track: string, cueId?: string) => {
      if (cueId) {
        const cue = doc.sequence.cues.find(c => c.id === cueId);
        if (!cue) return;
        if (cue.kind === 'camera' || cue.kind === 'cameraSwitch' || cue.kind === 'cameraMove') {
          if (cue.kind === 'cameraSwitch' || cue.kind === 'cameraMove') setSelectedCameraId(cue.cameraId);
          openInspector('camera', cue.kind === 'camera' ? 'camera-rigs' : 'camera-cue');
          return;
        }
        if (cue.kind === 'light') {
          openInspector('moment', 'light');
          return;
        }
        if (cue.kind === 'sound') {
          openInspector('moment', 'sound');
          return;
        }
        if (cue.kind === 'dialogue') {
          openInspector('moment', 'dialogue');
          return;
        }
        if (cue.kind === 'actor') {
          doc.setActorId(cue.actorId);
          openInspector('moment', 'actor');
          return;
        }
      }

      if (track === 'camera' || track.startsWith('camera:')) {
        if (track.startsWith('camera:')) setSelectedCameraId(track.slice(7));
        openInspector('camera', 'camera-rigs');
        return;
      }
      if (track === 'light') {
        const lightCue = doc.sequence.cues.find(c => c.kind === 'light');
        if (lightCue) {
          doc.setSelectedCueId(lightCue.id);
          openInspector('moment', 'light');
        } else {
          openInspector('scene', 'scene-light');
        }
        return;
      }
      if (track === 'sound') {
        const soundCue = doc.sequence.cues.find(c => c.kind === 'sound');
        if (soundCue) doc.setSelectedCueId(soundCue.id);
        openInspector('moment', 'sound');
        return;
      }
      if (track === 'gallop-audio') {
        const gallopCue = doc.sequence.cues.find(
          c => c.kind === 'actor' && (c.gallopEnvelope !== undefined || c.gallopVolume !== undefined || /\bgalope\b/i.test(c.behavior?.name ?? '')),
        );
        if (gallopCue) doc.setSelectedCueId(gallopCue.id);
        openInspector('moment', 'actor');
        return;
      }
      if (track.startsWith('actor:')) {
        doc.setActorId(track.slice(6));
        openInspector('actors');
        return;
      }
      if (track.startsWith('custom:')) {
        const custom = doc.sequence.customTracks?.find(t => t.id === track.slice(7));
        if (!custom) return;
        const firstCue = doc.sequence.cues.find(c => c.trackId === custom.id);
        if (firstCue) doc.setSelectedCueId(firstCue.id);
        if (custom.kind === 'camera') {
          openInspector('camera', 'camera-rigs');
        } else if (custom.kind === 'light') {
          if (firstCue) openInspector('moment', 'light');
          else openInspector('scene', 'scene-light');
        } else if (custom.kind === 'actor') {
          if (custom.actorId) doc.setActorId(custom.actorId);
          openInspector(firstCue ? 'moment' : 'actors', firstCue ? 'actor' : undefined);
        } else {
          openInspector('moment', custom.kind);
        }
        return;
      }
      if (track === 'dialogue') {
        const dlg = doc.sequence.cues.find(c => c.kind === 'dialogue');
        if (dlg) doc.setSelectedCueId(dlg.id);
        openInspector('moment', 'dialogue');
      }
    },
    [doc, openInspector],
  );

  const handleSelectCueFromTimeline = useCallback(
    (id: string) => {
      doc.setSelectedCueId(id);
      const cue = doc.sequence.cues.find(c => c.id === id);
      if (!cue) {
        openInspector('moment');
        return;
      }
      if (cue.kind === 'camera' || cue.kind === 'cameraSwitch' || cue.kind === 'cameraMove') {
        if (cue.kind === 'cameraSwitch' || cue.kind === 'cameraMove') setSelectedCameraId(cue.cameraId);
        openInspector('camera', cue.kind === 'camera' ? 'camera-rigs' : 'camera-cue');
      } else {
        openInspector('moment', cue.kind);
      }
    },
    [doc, openInspector],
  );

  useStudioShortcuts({
    keyHandler, activeRef, student: pb.student,
    // Con un Taller a la vista (misma ventana), sus atajos son los del Taller, excepto Ctrl+S que coordina el guardado.
    disabled: scriptOpen || !!confirmation || !!persist.editorial || soundPicker,
    workshopOpen: !!ws.workshop,
    pilotActive: !!engine.pilotCamera,
    explicitCue: doc.explicitCue, ready: engine.ready, picking: !!engine.picking, playbackState: pb.playback.state,
    playhead: pb.playhead, duration: doc.duration, sequenceId: doc.sequence.id, list: doc.list, director: pb.director,
    setPlayback: pb.setPlayback, save: persist.save, saveAs: persist.saveAs, closeToMenu: persist.closeToMenu,
    undo: doc.undo, redo: doc.redo, copyCue: doc.copyCue, removeCue: doc.removeCue,
    copyCueToClipboard, cutCueToClipboard, pasteFromClipboard, hasClipboard: !!cueClipboard,
    sendCancelPlace: () => engine.send('CANCEL_PLACE'), cancelPick: engine.cancelPick,
    setSelectedCueId: doc.setSelectedCueId, setShortcutsOpen,
    onToggleCommandPalette: () => setCommandPaletteOpen(v => !v),
    onSetGizmoTool: tool => engineExtras.setGizmoTool?.(tool),
    onToggleGizmoSpace: () => engineExtras.setGizmoSpace?.(engineExtras.gizmoSpace === 'local' ? 'world' : 'local'),
    onFrameSelected: () => engineExtras.frameSelected?.(),
  });

  const dialogueFocus = tab === 'moment' && doc.explicitCue?.kind === 'dialogue' ? doc.explicitCue.id : null;
  const [lastDialogueFocus, setLastDialogueFocus] = useState<string | null>(null);
  if (dialogueFocus !== lastDialogueFocus) { setLastDialogueFocus(dialogueFocus); if (dialogueFocus) setRailPanel('dialogue'); }

  const directionChecks = useMemo(
    () => checkDirection(doc.project, doc.source, { characters: chars.characters.map(c => c.id), scenarios: engine.scenarios.map(s => s.id), audio: pb.audioControls.assets.map(a => a.id) }),
    [doc.project, doc.source, chars.characters, engine.scenarios, pb.audioControls.assets],
  );
  const entryLabel = (id: string) => engine.entries.find(e => e.id === id)?.label ?? id;
  const currentItem = doc.list[pb.playback.index] ?? doc.item;
  const activeWorkshopEditor = host && ws.workshop && !ws.workshop.sinPersonaje ? ws.workshop.editor ?? 'body' : null;
  const activeWsInsets = activeWorkshopEditor ? normalizeWorkshopInsets(activeWorkshopEditor, layout.wsInsets[activeWorkshopEditor]) : null;
  const zoneLabel = doc.scene.zoneId ? engine.zoneOptions.find(z => z.id === doc.scene.zoneId)?.label.split(' / ').at(-1) ?? 'Escenario' : 'Sin escenario';
  const activeCameraId =
    (pb.playback.stage as { cameraId?: string | null }).cameraId ?? selectedCameraId ?? doc.scene.cameras?.[0]?.id ?? null;

  const inspectorBreadcrumb = useMemo(() => {
    const sceneTitle = doc.scene.name || 'Escena';
    if (tab === 'scene') return [sceneTitle, 'Escena'];
    if (tab === 'actors') return [sceneTitle, 'Personajes', doc.actor?.name ?? 'Sin selección'];
    if (tab === 'camera') {
      const cam = doc.scene.cameras?.find(c => c.id === selectedCameraId) ?? doc.scene.cameras?.[0];
      return [sceneTitle, 'Cámara', cam?.name ?? 'Encuadre inicial'];
    }
    if (tab === 'moment') return [sceneTitle, 'Momento', doc.sequence.name || 'Secuencia'];
    if (tab === 'interaction') return [sceneTitle, 'Interacción', doc.sequence.name || 'Secuencia'];
    return [sceneTitle, 'Vida'];
  }, [doc.actor?.name, doc.scene.cameras, doc.scene.name, doc.sequence.name, selectedCameraId, tab]);

  const paletteCommands = useMemo<ExecutableCommand[]>(() => {
    const navItems = buildProjectNavigationCommands(doc.project, doc.scene).map<ExecutableCommand>(item => {
      if (item.id.startsWith('actor:')) {
        const actorId = item.id.slice(6);
        return {
          ...item,
          active: doc.actorId === actorId,
          run: () => {
            doc.setActorId(actorId);
            openInspector('actors', 'actor-transform');
            if (engine.ready) engine.frameActor(actorId);
          },
        };
      }
      if (item.id.startsWith('camera:')) {
        const cameraId = item.id.slice(7);
        return {
          ...item,
          active: selectedCameraId === cameraId,
          run: () => {
            setSelectedCameraId(cameraId);
            openInspector('camera', 'camera-rigs');
            engineExtras.focusCameraById?.(cameraId);
          },
        };
      }
      const seqId = item.id.slice(9);
      return {
        ...item,
        active: doc.sequenceId === seqId,
        run: () => doc.select(seqId),
      };
    });

    const toolItems: ExecutableCommand[] = [
      {
        id: 'tool:select',
        category: 'Herramientas 3D',
        title: 'Herramienta Seleccionar',
        subtitle: 'Selección directa en el visor 3D',
        shortcut: 'Q',
        active: (engineExtras.gizmoTool ?? 'select') === 'select',
        run: () => engineExtras.setGizmoTool?.('select'),
      },
      {
        id: 'tool:translate',
        category: 'Herramientas 3D',
        title: 'Herramienta Mover (X/Y/Z)',
        subtitle: 'Manipulador de traslación 3D',
        shortcut: 'W',
        active: engineExtras.gizmoTool === 'translate',
        run: () => engineExtras.setGizmoTool?.('translate'),
      },
      {
        id: 'tool:rotate',
        category: 'Herramientas 3D',
        title: 'Herramienta Rotar (X/Y/Z)',
        subtitle: 'Manipulador de rotación 3D',
        shortcut: 'E',
        active: engineExtras.gizmoTool === 'rotate',
        run: () => engineExtras.setGizmoTool?.('rotate'),
      },
      {
        id: 'tool:space',
        category: 'Herramientas 3D',
        title: `Cambiar coordenadas a ${engineExtras.gizmoSpace === 'local' ? 'Mundo' : 'Local'}`,
        subtitle: 'Alternar orientación del manipulador 3D',
        shortcut: 'X',
        run: () => engineExtras.setGizmoSpace?.(engineExtras.gizmoSpace === 'local' ? 'world' : 'local'),
      },
      {
        id: 'tool:snap',
        category: 'Herramientas 3D',
        title: engineExtras.snapEnabled ? 'Desactivar ajuste Snap' : 'Activar ajuste Snap (0,5 m / 15°)',
        subtitle: 'Imantado a rejilla y ángulos',
        active: !!engineExtras.snapEnabled,
        run: () => engineExtras.setSnapEnabled?.(!engineExtras.snapEnabled),
      },
      {
        id: 'tool:frame',
        category: 'Herramientas 3D',
        title: 'Encuadrar selección',
        subtitle: 'Centrar la cámara en el actor o cámara seleccionada',
        shortcut: 'F',
        run: () => engineExtras.frameSelected?.(),
      },
      {
        id: 'view:perspective',
        category: 'Herramientas 3D',
        title: 'Vista Perspectiva',
        subtitle: 'Cámara 3D en ángulo editorial',
        run: () => engineExtras.setQuickView?.('perspective'),
      },
      {
        id: 'view:top',
        category: 'Herramientas 3D',
        title: 'Vista Superior',
        subtitle: 'Encuadre cenital del escenario',
        run: () => engineExtras.setQuickView?.('top'),
      },
      {
        id: 'view:front',
        category: 'Herramientas 3D',
        title: 'Vista Frontal',
        subtitle: 'Alzado frontal de la escena',
        run: () => engineExtras.setQuickView?.('front'),
      },
      {
        id: 'view:side',
        category: 'Herramientas 3D',
        title: 'Vista Lateral',
        subtitle: 'Perfil lateral del escenario',
        run: () => engineExtras.setQuickView?.('side'),
      },
    ];

    const guideItems: ExecutableCommand[] = [
      {
        id: 'guide:grid',
        category: 'Guías',
        title: viewportGuides.grid ? 'Ocultar Rejilla 3D' : 'Mostrar Rejilla 3D',
        subtitle: 'Referencia métrica sobre el plano del suelo',
        active: viewportGuides.grid,
        run: () => updateViewportGuides({ grid: !viewportGuides.grid }),
      },
      {
        id: 'guide:thirds',
        category: 'Guías',
        title: viewportGuides.ruleOfThirds ? 'Ocultar Regla de tercios' : 'Mostrar Regla de tercios',
        subtitle: 'Retícula compositiva 3×3 en el visor',
        active: viewportGuides.ruleOfThirds,
        run: () => updateViewportGuides({ ruleOfThirds: !viewportGuides.ruleOfThirds }),
      },
      {
        id: 'guide:mask-239',
        category: 'Guías',
        title: viewportGuides.aspectMask === '2.39:1' ? 'Quitar máscara 2.39:1' : 'Activar máscara cinematográfica 2.39:1',
        subtitle: 'Relación panorámica anamórfica',
        active: viewportGuides.aspectMask === '2.39:1',
        run: () => updateViewportGuides({ aspectMask: viewportGuides.aspectMask === '2.39:1' ? 'none' : '2.39:1' }),
      },
      {
        id: 'guide:mask-169',
        category: 'Guías',
        title: viewportGuides.aspectMask === '16:9' ? 'Quitar máscara 16:9' : 'Activar máscara 16:9',
        subtitle: 'Encuadre panorámico estándar',
        active: viewportGuides.aspectMask === '16:9',
        run: () => updateViewportGuides({ aspectMask: viewportGuides.aspectMask === '16:9' ? 'none' : '16:9' }),
      },
      {
        id: 'guide:safe',
        category: 'Guías',
        title: viewportGuides.safeZones ? 'Ocultar Zonas seguras' : 'Mostrar Zonas seguras',
        subtitle: 'Márgenes de subtítulos y 4:3',
        active: viewportGuides.safeZones,
        run: () => updateViewportGuides({ safeZones: !viewportGuides.safeZones }),
      },
      {
        id: 'guide:stats',
        category: 'Guías',
        title: viewportGuides.stats ? 'Ocultar Métricas de render' : 'Mostrar Métricas de render',
        subtitle: 'Draw calls, triángulos y geometrías reales de WebGL',
        active: viewportGuides.stats,
        run: () => updateViewportGuides({ stats: !viewportGuides.stats }),
      },
    ];

    const presetItems: ExecutableCommand[] = WORKSPACE_PRESETS.map(p => ({
      id: `preset:${p.id}`,
      category: 'Espacios',
      title: `Espacio: ${p.label}`,
      subtitle: p.description,
      active: layout.activePreset === p.id,
      run: () => handleApplyPreset(p.id),
    }));

    const actionItems: ExecutableCommand[] = [
      {
        id: 'action:add-dialogue',
        category: 'Acciones',
        title: 'Añadir Diálogo al momento',
        subtitle: 'Inserta un nuevo clip de intervención',
        run: () => {
          setTab('moment');
          cmds.addCue('dialogue');
        },
      },
      {
        id: 'action:add-camera',
        category: 'Acciones',
        title: 'Crear Cámara desde vista actual',
        subtitle: 'Añade un rig nombrado con el encuadre del visor',
        run: handleOutlinerAddCamera,
      },
      {
        id: 'action:add-light',
        category: 'Acciones',
        title: 'Añadir cambio de Luz',
        subtitle: 'Inserta un clip de iluminación en el momento',
        run: () => {
          setTab('moment');
          cmds.addCue('light');
        },
      },
      {
        id: 'action:save',
        category: 'Acciones',
        title: 'Guardar historia',
        shortcut: 'Ctrl S',
        run: () => void persist.save(),
      },
    ];

    return [...navItems, ...toolItems, ...guideItems, ...presetItems, ...actionItems];
  }, [
    cmds,
    doc,
    engine,
    engineExtras,
    handleApplyPreset,
    handleOutlinerAddCamera,
    layout.activePreset,
    openInspector,
    persist,
    selectedCameraId,
    updateViewportGuides,
    viewportGuides,
  ]);

  useLayoutEffect(() => {
    if (!onWorkspacePresentation) return;
    onWorkspacePresentation({
      leftWidth: layout.studioLayout.leftWidth,
      rightWidth: layout.studioLayout.rightWidth,
      bottomHeight: layout.effectiveDockHeight,
      leftCollapsed: layout.studioLayout.leftCollapsed,
      rightCollapsed: layout.studioLayout.rightCollapsed,
      bottomCollapsed: layout.studioLayout.dockCollapsed,
      focusMode: layout.focusMode,
      studentMode: pb.student,
      workshopActive: activeWorkshopEditor,
      workshopInsets: activeWsInsets,
    });
  }, [
    onWorkspacePresentation,
    layout.studioLayout.leftWidth,
    layout.studioLayout.rightWidth,
    layout.studioLayout.leftCollapsed,
    layout.studioLayout.rightCollapsed,
    layout.studioLayout.dockCollapsed,
    layout.effectiveDockHeight,
    layout.focusMode,
    pb.student,
    activeWorkshopEditor,
    activeWsInsets?.left,
    activeWsInsets?.right,
    activeWsInsets?.top,
    activeWsInsets?.bottom,
  ]);

  const toolbarNode = (
    <StudioToolbar
      toolbar={toolbar} active={active} host={host} historiaId={historia.file.id} historiaName={historiaName}
      zoneLabel={zoneLabel} student={pb.student} saving={persist.saving} dirty={persist.dirty} savedAt={persist.savedAt}
      autosave={persist.autosave} backupCount={persist.backupCount} canUndo={!!doc.history.length} canRedo={!!doc.future.length}
      unusedSentences={doc.coverage.unused} publishing={persist.publishing} fileMenu={fileMenu} setFileMenu={setFileMenu}
      shortcutsOpen={shortcutsOpen} setShortcutsOpen={setShortcutsOpen}
      activePreset={layout.activePreset} onApplyPreset={handleApplyPreset}
      onOpenCommandPalette={() => setCommandPaletteOpen(true)}
      onToggleStudent={() => { if (pb.student) { pb.setStudent(false); pb.pause(); } else { pb.setStudent(true); pb.setPlayback(pb.director.current.play()); } }}
      onSetStudent={next => { pb.setStudent(next); pb.setPlayback(next ? pb.director.current.play() : pb.director.current.pause()); }}
      onOpenWorkshop={ed => void ws.openWorkshop(ed)} onUndo={doc.undo} onRedo={doc.redo}
      onOpenScript={() => setScriptOpen(true)} onSave={() => void persist.save()} onSaveAs={() => void persist.saveAs()}
      onRevert={() => void persist.revert()} onOpenBackup={n => void persist.openBackup(n)}
      onOpenTransfer={() => setTransferOpen(true)} onExportProject={persist.exportProject}
      onCloseToMenu={() => void persist.closeToMenu()} onPublish={() => void persist.publish()}
    />
  );

  const workshopNode = ws.shownWorkshop ? (
    <>
    <StudioWorkshop
      key={ws.shownWorkshop.storyId ?? 'workshop'} hidden={!ws.workshop || !active} context={ws.shownWorkshop}
      stage={host ? { origin: host.origin, frame: host.frame, bus: host.bus, send: engine.send, setOverlay: host.setOverlay, slot: pb.renderedZone ? engine.sharedStageSlot : undefined, syncLayout: host.syncLayout } : undefined}
      onSceneLive={ws.setSceneLive} onLayout={layout.handleWorkshopLayout} onApply={ws.applyBehavior}
      onApplyMounted={ws.applyMountedBehaviors} onAttachments={ws.applyAttachments} onLife={ws.applyLife} onReplaceBehaviors={ws.replaceBehaviors}
      flushRef={ws.workshopFlush} closeRef={ws.workshopClose} onSelectActor={id => ws.openWorkshop('body', id)}
      onClose={ws.handleWorkshopClose} onEditor={ws.handleWorkshopEditor} inShell={!!toolbar}
      onSaveStory={asNew => (asNew ? persist.saveAs().then(() => true) : persist.save())}
    />
    {activeWorkshopEditor === 'body' && <WorkshopPathPanel selectedCue={doc.selectedCue}
      pathPoint={engine.pathPoint} setPathPoint={engine.setPathPoint} scene={doc.scene} sequence={doc.sequence}
      cueStart={engine.cueStart} connected={engine.connected} picking={!!engine.picking}
      drawWalkPath={engine.drawWalkPath} editSequence={doc.editSequence} capture={engine.capture}
      pickWalkDestination={engine.pickWalkDestination} />}
    </>
  ) : null;

  const leftDockNode = (
    <StudioLeftDock
      railPanel={railPanel} setRailPanel={setRailPanel} leftCollapsed={layout.studioLayout.leftCollapsed}
      onSetLeftCollapsed={collapsed => layout.updateStudioLayout({ leftCollapsed: collapsed })}
      onLeftGripDown={layout.leftGripDown} onResetLeftWidth={() => layout.updateStudioLayout({ leftWidth: layout.STUDIO_LEFT_DEFAULT })}
      project={doc.project} source={doc.source} sourceId={doc.sourceId} catalog={doc.catalog} scene={doc.scene}
      sequenceId={doc.sequenceId} zoneOptions={engine.zoneOptions} issues={doc.issues} dragSequence={dragSequence}
      setDragSequence={setDragSequence} chooseSource={doc.chooseSource} select={doc.select} reorderSequence={doc.reorderSequence}
      addScene={doc.addScene} onOpenTransfer={() => setTransferOpen(true)} library={library} setLibrary={setLibrary}
      characters={chars.characters} student={pb.student} libraryDropHot={chars.libraryDropHot} setLibraryDropHot={chars.setLibraryDropHot}
      libraryFileInput={chars.libraryFileInput} folderPicker={chars.folderPicker} characterFolder={chars.characterFolder}
      addCharacter={chars.addCharacter} browseLibraryCharacters={chars.browseLibraryCharacters}
      importLibraryCharacters={chars.importLibraryCharacters} pickCharacterFolder={chars.pickCharacterFolder}
      actor={doc.actor} supportsAction={chars.supportsAction} editSequence={doc.editSequence}
      setSelectedCueId={doc.setSelectedCueId} setTab={setTab} setStatus={setStatus} addCue={cmds.addCue}
      editableDialogue={doc.editableDialogue} editableSentence={doc.editableSentence} coverage={doc.coverage}
      canonicalReady={doc.canonicalReady} importingAudio={persist.importingAudio} audioAssets={pb.audioControls.assets}
      onEditSentence={(sentenceId, text) => persist.setEditorial({ sentenceId, text })} onListen={pb.listen}
      onOpenScript={() => setScriptOpen(true)} onImportVoice={file => void persist.importAudio(file, 'voice')}
      onBindVoiceAsset={asset => persist.bindAudioAsset(asset, 'voice')}
      sequence={doc.sequence}
      ready={engine.ready}
      selectedActorId={doc.actorId}
      selectedCameraId={selectedCameraId}
      selectedCueId={doc.selectedCueId}
      activeCameraId={activeCameraId}
      pilotCameraId={engine.pilotCamera}
      onOutlinerSelectActor={actorId => {
        doc.setActorId(actorId);
        openInspector('actors', 'actor-transform');
      }}
      onOutlinerFocusActor={actorId => {
        doc.setActorId(actorId);
        openInspector('actors', 'actor-transform');
        if (engine.ready) engine.frameActor(actorId);
      }}
      onOutlinerSelectCamera={cameraId => {
        setSelectedCameraId(cameraId);
        openInspector('camera', 'camera-rigs');
      }}
      onOutlinerFocusCamera={cameraId => {
        setSelectedCameraId(cameraId);
        openInspector('camera', 'camera-rigs');
        engineExtras.focusCameraById?.(cameraId);
      }}
      onOutlinerPilotCamera={handlePilotCamera}
      onOutlinerSelectLighting={() => openInspector('scene', 'scene-light')}
      onOutlinerSelectClip={handleSelectCueFromTimeline}
      onOutlinerAddCamera={handleOutlinerAddCamera}
    />
  );

  const viewportNode = (
    <StudioViewport
      host={host} inWorkspace={!!workspaceSlots} renderedZone={pb.renderedZone} student={pb.student} zoneOptions={engine.zoneOptions}
      chooseScenario={engine.chooseScenario} registerStudioStageSlot={engine.registerStudioStageSlot} ownFrame={engine.ownFrame}
      viewerAttempt={engine.viewerAttempt} viewerHref={engine.viewerHref} playback={pb.playback} safeZones={engine.safeZones}
      ready={engine.ready} slowViewer={engine.slowViewer} retryViewer={engine.retryViewer} activeWorkshopEditor={activeWorkshopEditor}
      studioLayout={layout.studioLayout} focusMode={layout.focusMode} setFocusMode={layout.setFocusMode}
      updateStudioLayout={layout.updateStudioLayout} panelWidths={layout.panelWidths} setPanelWidths={layout.setPanelWidths}
      resetLayout={layout.resetLayout} scene={doc.scene} sequence={doc.sequence} cameraView={engine.cameraView}
      setCameraView={engine.setCameraView} pilotCamera={engine.pilotCamera} onStopPilot={() => engine.setPilotCamera(null)}
      studentInset={engine.studentInset} setStudentInset={engine.setStudentInset} toggleCameraLock={engine.toggleCameraLock}
      captureCamera={engine.captureCamera} edit={doc.edit} picking={engine.picking} cancelPick={engine.cancelPick}
      cameraGizmo={engine.cameraGizmo} onCameraGizmoMode={engine.setCameraGizmoMode} onClearCameraGizmo={engine.clearCameraGizmo}
      gizmoTool={engineExtras.gizmoTool ?? 'select'}
      onGizmoToolChange={tool => engineExtras.setGizmoTool?.(tool)}
      gizmoSpace={engineExtras.gizmoSpace ?? 'world'}
      onGizmoSpaceChange={space => engineExtras.setGizmoSpace?.(space)}
      snapEnabled={!!engineExtras.snapEnabled}
      onSnapEnabledChange={enabled => engineExtras.setSnapEnabled?.(enabled)}
      viewportGuides={viewportGuides}
      onViewportGuidesChange={updateViewportGuides}
      onQuickView={view => engineExtras.setQuickView?.(view)}
      onFrameSelected={() => engineExtras.frameSelected?.()}
      renderStats={engineExtras.renderStats}
      onPrevMoment={() => pb.setPlayback(pb.student ? pb.director.current.back() : pb.director.current.seek(Math.max(0, pb.playback.index - 1)))}
      onPlay={() => { if (engine.ready) pb.setPlayback(pb.playback.state === 'playing' ? pb.director.current.pause() : pb.director.current.play()); }}
      onPause={pb.pause} onReplay={() => pb.setPlayback(pb.director.current.play())}
      currentItem={currentItem} source={doc.source} sentence={pb.sentence} owner={owner} gate={pb.playback.gate}
      answer={pb.answer} setAnswer={pb.setAnswer} respond={pb.respond} touchedObject={pb.touchedObject}
      objectOpen={pb.objectOpen} onListen={pb.listen}
    />
  );

  const inspectorNode = (
    <InspectorContainer
      rightCollapsed={layout.studioLayout.rightCollapsed} onRightGripDown={layout.rightGripDown}
      onResetRightWidth={() => layout.updateStudioLayout({ rightWidth: layout.STUDIO_RIGHT_DEFAULT })}
      onCollapseRight={() => layout.updateStudioLayout({ rightCollapsed: true })} tab={tab} setTab={setTab}
      student={pb.student} scene={doc.scene} connected={engine.connected} zoneOptions={engine.zoneOptions}
      chooseScenario={engine.chooseScenario} openWorkshop={ws.openWorkshop} host={host} selectedCue={doc.selectedCue}
      focusRequest={inspectorFocus}
      breadcrumb={inspectorBreadcrumb}
      searchQuery={inspectorSearch}
      onSearchQueryChange={setInspectorSearch}
      sceneContent={<ScenePanel project={doc.project} scene={doc.scene} student={pb.student} connected={engine.connected} picking={!!engine.picking} entryLabel={entryLabel} edit={doc.edit} apply={doc.apply} change={doc.change} markObject={engine.markObject} removeScene={doc.removeScene} setStatus={setStatus} onPreviewLight={engineExtras.previewLight} searchQuery={inspectorSearch} />}
      activeTabContent={
        tab === 'moment' ? <MomentPanel project={doc.project} source={doc.source} scene={doc.scene} sequence={doc.sequence} sequenceIndex={doc.sequenceIndex} selectedCue={doc.selectedCue} issues={doc.issues} coverage={doc.coverage} characterClips={chars.characterClips} audioAssets={pb.audioControls.assets} connected={engine.connected} picking={!!engine.picking} focusWithLine={focusWithLine} setFocusWithLine={setFocusWithLine} pathPoint={engine.pathPoint} setPathPoint={engine.setPathPoint} supportsAction={chars.supportsAction} cueStart={engine.cueStart} cueRoute={engine.cueRoute} lightAt={doc.lightAt} setSelectedCueId={doc.setSelectedCueId} setLastSpeakerId={doc.setLastSpeakerId} edit={doc.edit} editSequence={doc.editSequence} editCue={doc.editCue} apply={doc.apply} change={doc.change} syncAutoActing={doc.syncAutoActing} moveCurrentSequence={doc.moveCurrentSequence} copySequence={doc.copySequence} removeSequence={doc.removeSequence} copyCue={doc.copyCue} removeCue={doc.removeCue} autoActing={cmds.autoActing} capture={engine.capture} pickWalkDestination={engine.pickWalkDestination} drawWalkPath={engine.drawWalkPath} setStatus={setStatus} onPreviewLight={engineExtras.previewLight} searchQuery={inspectorSearch} />
        : tab === 'actors' ? <ActorPanel scene={doc.scene} actor={doc.actor} characters={chars.characters} connected={engine.connected} ready={engine.ready} setActorId={doc.setActorId} replaceActorModel={cmds.replaceActorModel} edit={doc.edit} frameActor={engine.frameActor} openWorkshop={ws.openWorkshop} setMount={doc.setMount} removeActor={doc.removeActor} sendPlaceActor={(id, name) => { engine.send('PLACE', { actorId: id }); setStatus('Haz clic en el suelo para colocar a ' + name + ' · Esc cancela.'); }} setStatus={setStatus} searchQuery={inspectorSearch} />
        : tab === 'camera' ? <CameraPanel project={doc.project} scene={doc.scene} sequence={doc.sequence} selectedCue={doc.selectedCue} playbackTime={pb.playback.time} ready={engine.ready} student={pb.student} cameraView={engine.cameraView} setCameraView={engine.setCameraView} pilotCamera={engine.pilotCamera} setPilotCamera={engine.setPilotCamera} safeZones={engine.safeZones} setSafeZones={engine.setSafeZones} cameraAuditing={engine.cameraAuditing} cameraAuditNote={engine.cameraAuditNote} setSelectedCueId={doc.setSelectedCueId} addCameraKey={engine.addCameraKey} edit={doc.edit} editCue={doc.editCue} change={doc.change} setStatus={setStatus} captureCamera={engine.captureCamera} startPick={engine.startPick} sendView={shot => engine.send('VIEW', { position: shot.position, target: shot.target, fov: shot.fov })} auditCameras={engine.auditCameras} autoDirect={cmds.autoDirect} selectedCameraId={selectedCameraId} onSelectCameraId={setSelectedCameraId} onCameraGizmo={handleCameraGizmo} searchQuery={inspectorSearch} />
        : tab === 'interaction' ? <InteractionPanel project={doc.project} source={doc.source} scene={doc.scene} sequence={doc.sequence} list={doc.list} entries={engine.entries} entryLabel={entryLabel} editSequence={doc.editSequence} apply={doc.apply} change={doc.change} searchQuery={inspectorSearch} />
        : tab === 'life' ? <LifePanel scene={doc.scene} characters={chars.characters} connected={engine.connected} ready={engine.ready} recordingLife={engine.recordingLife} edit={doc.edit} editLife={doc.editLife} editLifeLine={doc.editLifeLine} addLifePoint={engine.addLifePoint} recordLife={engine.recordLife} searchQuery={inspectorSearch} />
        : null
      }
    />
  );

  const bottomDockNode = (
    <StudioDock
      dockTab={dockTab} setDockTab={setDockTab} flowView={flowView} setFlowView={setFlowView} showTime={layout.showTime}
      setShowTime={layout.setShowTime} magnet={magnet} setMagnet={setMagnet} student={pb.student} project={doc.project}
      source={doc.source} scene={doc.scene} sequence={doc.sequence} duration={doc.duration} playbackTime={pb.playback.time}
      playingSequenceId={pb.playback.stage.sequenceId} selectedCueId={doc.selectedCueId} explicitCueId={doc.explicitCue?.id ?? null}
      issues={doc.issues} scenarios={engine.scenarios} onDockGripDown={layout.dockGripDown} onDockGripToggle={layout.dockGripToggle}
      onSelectSequence={doc.select} onReorderSequence={doc.reorderSequence} onAddScene={doc.addScene} onAddMoment={doc.addMoment}
      onSeek={time => pb.setPlayback(pb.director.current.seek(doc.list.findIndex(x => x.sequence.id === doc.sequenceId), time))}
      onEditCues={cmds.editTimelineCues} onSelectCue={handleSelectCueFromTimeline}
      onSelectSceneFromBoard={id => { doc.select(doc.project.scenes.find(s => s.id === id)!.sequences[0].id); setTab('scene'); }}
      onSelectFlowNode={(id, g) => { doc.select(id); if (g) setTab('interaction'); }}
      onSelectFlowCue={id => { doc.setSelectedCueId(id); openInspector('moment'); layout.setShowTime(true); }}
      onChangeProject={doc.change}
      timelineActions={{
        student: pb.student,
        clipboard: cueClipboard,
        canUndo: !!doc.history.length,
        canRedo: !!doc.future.length,
        onCopyCue: copyCueToClipboard,
        onCutCue: cutCueToClipboard,
        onPasteCue: opts => { if (cueClipboard) cmds.pasteTimelineCue(cueClipboard, { ...opts, snap: magnet }); },
        onDuplicateCue: doc.copyCue,
        onSplitCue: cmds.splitTimelineCue,
        onTrimCue: cmds.trimTimelineCue,
        onLoopCue: cmds.loopTimelineCue,
        onResizeCue: cmds.resizeTimelineCue,
        onMoveCueTo: (id, at) => cmds.moveTimelineCueTo(id, at, magnet),
        onChainCueToPrevious: cmds.chainTimelineCueToPrevious,
        onDeleteCue: doc.removeCue,
        onRippleDeleteCue: cmds.rippleDeleteTimelineCue,
        onClearTrack: cmds.clearTimelineTrack,
        onAddCueOnTrack: cmds.addCueOnTrack,
        onToggleMagnet: () => setMagnet(m => !m),
        onUndo: doc.undo,
        onRedo: doc.redo,
        onOpenWorkshop: (editor, targetActorId) => void ws.openWorkshop(editor, targetActorId),
        selectedCameraId,
        onInspectTrack: handleInspectTrack,
        onPreviewLight: engineExtras.previewLight,
        onSelectCameraRig: id => setSelectedCameraId(id),
        onCameraGizmo: handleCameraGizmo,
        onPilotCamera: id => handlePilotCamera(id),
        onEditCameraBody: handleEditCameraBody,
        onEditCameraAim: handleEditCameraAim,
        onAddCameraCue: handleAddCameraCue,
        onAddTrack: cmds.addTimelineTrack,
        onRenameTrack: cmds.renameTimelineTrack,
        onDeleteTrack: cmds.deleteTimelineTrack,
      }}
    />
  );

  const footerContent = (
    <>
      <span><span className={styles.liveDot} />{pb.student ? 'Modo: Reproducir historia' : 'Modo: Editar historia'}</span>
      <span role="status">{pb.audioControls.error ?? status}</span>
      <span>
        {persist.releaseId && <a href={'?modo=reproducir&publicacion=' + encodeURIComponent(persist.releaseId)} target="_blank" rel="noopener">Abrir publicación · </a>}
        {persist.dirty ? 'Cambios sin guardar' : `Revisión ${doc.project.revision}`}
        {persist.releaseId ? ' · publicada localmente' : ''}
      </span>
    </>
  );

  const viewportCamRig = viewportCameraMenu ? doc.scene.cameras?.find(c => c.id === viewportCameraMenu.cameraId) : undefined;
  const viewportCamMenuItems: LaneMenuItem[] = viewportCamRig
    ? [
        {
          kind: 'row',
          label: 'Cuerpo',
          options: (
            [
              ['static', 'Fija'],
              ['follow', 'Seguir'],
              ['path', 'Camino'],
              ['orbit', 'Órbita'],
            ] as const
          ).map(([kind, label]) => ({
            label,
            checked: viewportCamRig.body.kind === kind,
            onSelect: () => handleEditCameraBody(viewportCamRig.id, kind),
          })),
        },
        {
          kind: 'row',
          label: 'Mirar',
          options: (
            [
              ['fixed', 'Fija'],
              ['actor', 'Actor'],
              ['group', 'Grupo'],
              ['point', 'Punto'],
            ] as const
          ).map(([kind, label]) => ({
            label,
            checked: viewportCamRig.aim.kind === kind,
            onSelect: () => handleEditCameraAim(viewportCamRig.id, kind),
          })),
        },
        { kind: 'separator' },
        { kind: 'heading', label: 'Manipulación 3D' },
        { kind: 'item', label: 'Mover (X/Y/Z)', hint: 'G', onSelect: () => handleCameraGizmo(viewportCamRig.id, 'translate') },
        { kind: 'item', label: 'Rotar (X/Y/Z)', hint: 'R', onSelect: () => handleCameraGizmo(viewportCamRig.id, 'rotate') },
        { kind: 'item', label: 'Pilotar cámara', hint: 'WASD / órbita', onSelect: () => handlePilotCamera(viewportCamRig.id) },
        { kind: 'separator' },
        { kind: 'heading', label: 'Insertar en Secuencia' },
        {
          kind: 'row',
          label: 'En cursor',
          options: [
            { label: '✂ Corte', onSelect: () => handleAddCameraCue('cut', viewportCamRig.id, pb.playhead) },
            { label: '⤳ Mezcla', onSelect: () => handleAddCameraCue('blend', viewportCamRig.id, pb.playhead) },
            { label: '＋ Movimiento', onSelect: () => handleAddCameraCue('move', viewportCamRig.id, pb.playhead) },
          ],
        },
        { kind: 'separator' },
        {
          kind: 'item',
          label: 'Ver propiedades de cámara',
          onSelect: () => {
            setSelectedCameraId(viewportCamRig.id);
            openInspector('camera', 'camera-rigs');
          },
        },
      ]
    : [];

  const modalsNode = (
    <>
      <StudioModals
        project={doc.project} source={doc.source} sequence={doc.sequence} soundPicker={soundPicker} soundUrl={soundUrl}
        setSoundUrl={setSoundUrl} importingAudio={persist.importingAudio} audioAssets={pb.audioControls.assets}
        onImportSound={file => void persist.importAudio(file, 'sound')} onBindSoundAsset={asset => persist.bindAudioAsset(asset, 'sound')}
        onCloseSoundPicker={() => setSoundPicker(false)} onSubmitSoundUrl={cmds.submitSoundUrl} confirmation={confirmation}
        onCancelConfirmation={() => setConfirmation(null)} onConfirmConfirmation={() => { const run = confirmation!.run; setConfirmation(null); run(); }}
        scriptOpen={scriptOpen} onCloseScript={() => setScriptOpen(false)}
        onGoToCue={(seqId, cueId) => { doc.select(seqId); doc.setSelectedCueId(cueId); setScriptOpen(false); }}
        onPlaceSentence={sentenceId => doc.placeSentence(sentenceId)} onCreateMomentFromSentence={doc.sentenceAsMoment}
        onStageUnused={cmds.stageUnused} onLineSpeaker={doc.setLineSpeaker} editorial={persist.editorial}
        editingEditorial={persist.editing} onChangeEditorialText={text => persist.setEditorial(ed => ed ? { ...ed, text } : ed)}
        onSaveEditorial={() => void persist.saveEditorial()} onCancelEditorial={() => persist.setEditorial(null)}
        transferOpen={transferOpen} directionChecks={directionChecks} transferring={persist.transferring}
        onGoToSequenceFromTransfer={seqId => { doc.select(seqId); setTransferOpen(false); }}
        onExportPackage={() => void persist.exportPackage()} onExportProject={persist.exportProject}
        onImportPackage={file => void persist.importPackage(file)} onCloseTransfer={() => setTransferOpen(false)}
      />
      {viewportCameraMenu && viewportCamRig && (
        <LaneMenu
          x={viewportCameraMenu.x}
          y={viewportCameraMenu.y}
          title={`Cámara 3D · ${viewportCamRig.name}`}
          items={viewportCamMenuItems}
          onClose={() => setViewportCameraMenu(null)}
        />
      )}
      <CommandPaletteModal
        open={commandPaletteOpen}
        commands={paletteCommands}
        onClose={() => setCommandPaletteOpen(false)}
      />
    </>
  );

  if (inWorkspaceHost) {
    if (!workspaceSlots) return null;
    return (
      <>
        {toolbarNode}
        {createPortal(leftDockNode, workspaceSlots.left)}
        {createPortal(viewportNode, workspaceSlots.center)}
        {createPortal(inspectorNode, workspaceSlots.right)}
        {createPortal(bottomDockNode, workspaceSlots.bottom)}
        {createPortal(footerContent, workspaceSlots.status)}
        {createPortal(modalsNode, workspaceSlots.overlays)}
        {createPortal(workshopNode, workspaceSlots.workshops)}
      </>
    );
  }

  return (
    <div
      className={`${styles.studio} ${toolbar ? styles.inShell : ''} ${pb.student ? styles.studentMode : ''} ${layout.focusMode ? styles.focusMode : ''} ${layout.studioLayout.leftCollapsed ? styles.leftCollapsed : ''} ${layout.studioLayout.rightCollapsed ? styles.rightCollapsed : ''} ${layout.studioLayout.dockCollapsed ? styles.dockCollapsed : ''}`}
      data-workshop-active={activeWorkshopEditor ?? undefined}
      style={{
        '--timeline-size': layout.showTime ? '156px' : '0px',
        '--dock-size': layout.effectiveDockHeight + 'px',
        '--library-width': (layout.studioLayout.leftCollapsed ? 0 : layout.studioLayout.leftWidth) + 'px',
        '--inspector-width': (layout.studioLayout.rightCollapsed ? 0 : layout.studioLayout.rightWidth) + 'px',
        ...(activeWsInsets ? { '--ws-left': activeWsInsets.left + 'px', '--ws-right': activeWsInsets.right + 'px', '--ws-top': activeWsInsets.top + 'px', '--ws-bottom': activeWsInsets.bottom + 'px' } : {}),
      } as CSSProperties}
    >
      {toolbarNode}
      {workshopNode}
      {leftDockNode}
      {viewportNode}
      {inspectorNode}
      {bottomDockNode}
      <footer className={styles.footer} data-studio-role="footer">
        {footerContent}
      </footer>
      {modalsNode}
    </div>
  );
}
