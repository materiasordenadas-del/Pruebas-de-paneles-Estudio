/**
 * SUSTITUTO del puente con el motor (components/world-lexicon/studio/hooks/useStudioEngineBridge.ts).
 * Conecta StoryStudio con el visor 3D del artefacto (visor3d.ts): gizmo 3D (Mover/Rotar),
 * pilotaje de cámara, menú contextual 3D, recuadro PiP del estudiante y vista previa de luz.
 */
/* eslint-disable @typescript-eslint/no-explicit-any */
import { useCallback, useEffect, useRef, useState } from 'react';
import { sampleSequence } from '@/features/story-studio/director';
import type { SceneLight } from '@/features/story-studio/light';
import { sequenceList, type Cue, type Vec3 } from '@/features/story-studio/model';
import { placeActor } from '@/features/story-studio/mount';
import type { GizmoSpace, GizmoTool, QuickCameraView } from '@/features/story-studio/studio-workspace';
import type { RenderStatsSnapshot } from '@/components/world-lexicon/studio/chrome/ViewportGuidesOverlay';
import { cloneProjectPreservingRecordings } from '@/components/world-lexicon/studio/project-clone';
import { uid } from '@/components/world-lexicon/studio/studio-constants';
import { useArtifactAudio } from '../audio';
import { Visor3D, type CameraGizmoInfo, type CameraTransformCommit } from '../visor3d';
import { entorno } from './entorno';

const ZONAS = [{ id: 'colina-esmeralda', label: 'Escenarios / Naturaleza / Colina Esmeralda' }];
const CLIPS = ['idle', 'walk', 'turn', 'talk', 'listen', 'gallop'];
type PickHandler = (m: { position?: Vec3; entryId?: string; label?: string }) => void;

export function useStudioEngineBridge(p: any) {
  const {
    scene,
    sequence,
    project,
    list,
    projectRef,
    changeRef,
    edit,
    setStatus,
    setCharacters,
    setCharacterClips,
    setCharacterModels,
    playback,
    playbackRef,
    setTab,
    setSelectedCueId,
    editLife,
    onOpenRightPanel,
    selectedCameraId,
    selectedActorId,
    onSelectCameraFromViewport,
    onSelectActorFromViewport,
    onCameraContextMenuFromViewport,
  } = p;

  const [connected, setConnected] = useState(false);
  const [ready, setReady] = useState(false);
  const [cameraView, setCameraView] = useState<'camera' | 'free'>('camera');
  const [studentInset, setStudentInset] = useState(true);
  const [pilotCamera, setPilotCamera] = useState<string | null>(null);
  const [safeZones, setSafeZones] = useState(false);
  const [gizmoTool, setGizmoToolState] = useState<GizmoTool>('select');
  const [gizmoSpace, setGizmoSpaceState] = useState<GizmoSpace>('world');
  const [snapEnabled, setSnapEnabledState] = useState(false);
  const [gridVisible, setGridVisibleState] = useState(false);
  const [statsEnabled, setStatsEnabledState] = useState(false);
  const [renderStats, setRenderStats] = useState<RenderStatsSnapshot | null>(null);
  const [cameraAuditing] = useState(false);
  const [cameraAuditNote, setCameraAuditNote] = useState<string | null>(null);
  const [picking, setPicking] = useState<{ requestId: string; message: string } | null>(null);
  const [pathPoint, setPathPoint] = useState<{ cueId: string; index: number } | null>(null);
  const [cameraGizmo, setCameraGizmo] = useState<CameraGizmoInfo | null>(null);
  const [recordingLife] = useState(false);
  const sharedStageSlot = useRef<HTMLElement | null>(null);
  const standaloneEngineRef = useRef<any>(null);
  const pending = useRef<PickHandler | null>(null);

  const editRef = useRef(edit);
  editRef.current = edit;
  const sceneIdRef = useRef(scene.id);
  sceneIdRef.current = scene.id;
  const setStatusRef = useRef(setStatus);
  setStatusRef.current = setStatus;
  const onSelectCameraRef = useRef(onSelectCameraFromViewport);
  onSelectCameraRef.current = onSelectCameraFromViewport;
  const onSelectActorRef = useRef(onSelectActorFromViewport);
  onSelectActorRef.current = onSelectActorFromViewport;
  const onCameraContextMenuRef = useRef(onCameraContextMenuFromViewport);
  onCameraContextMenuRef.current = onCameraContextMenuFromViewport;
  const onOpenRightPanelRef = useRef(onOpenRightPanel);
  onOpenRightPanelRef.current = onOpenRightPanel;

  // Conexión con la escena de prueba y registro de callbacks 3D.
  useEffect(() => {
    const host = document.querySelector<HTMLElement>('[data-artefacto=engine]');
    if (host && !entorno.visor) entorno.visor = new Visor3D(host);
    entorno.visor?.setCallbacks({
      onCameraSelect: info => {
        setCameraGizmo(info);
        if (info) {
          onSelectCameraRef.current?.(info.cameraId);
          onOpenRightPanelRef.current?.();
          setStatusRef.current(
            info.index >= 0
              ? `Manipulador en ${info.name} · Punto ${info.index + 1} (G mover · Esc soltar).`
              : `Manipulador en ${info.name} (G mover · R rotar · Esc soltar).`,
          );
        }
      },
      onCameraContextMenu: (cameraId, clientX, clientY) => {
        onCameraContextMenuRef.current?.(cameraId, clientX, clientY);
      },
      onCameraTransformCommit: (commit: CameraTransformCommit) => {
        editRef.current((copy: any) => {
          const s = copy.scenes.find((x: any) => x.id === sceneIdRef.current);
          const rig = s?.cameras?.find((c: any) => c.id === commit.cameraId);
          if (!rig) return;
          if (commit.kind === 'waypoint' && rig.body.kind === 'path') {
            if (commit.index >= 0 && commit.index < rig.body.points.length) {
              rig.body.points[commit.index] = commit.point;
            }
          } else if (commit.kind === 'camera') {
            rig.base.position = commit.position;
            rig.base.target = commit.target;
          }
        });
        setStatusRef.current(commit.kind === 'waypoint' ? 'Punto de camino de cámara actualizado.' : 'Posición y orientación de cámara actualizadas.');
      },
      onPilotCommit: (cameraId, shot) => {
        editRef.current((copy: any) => {
          const s = copy.scenes.find((x: any) => x.id === sceneIdRef.current);
          const rig = s?.cameras?.find((c: any) => c.id === cameraId);
          if (!rig) return;
          rig.base.position = shot.position;
          rig.base.target = shot.target;
          rig.base.fov = shot.fov;
        });
        setStatusRef.current('Encuadre pilotado guardado en la cámara.');
      },
      onFreeChange: free => {
        setCameraView(free ? 'free' : 'camera');
        if (!free) {
          setPilotCamera(null);
          setCameraGizmo(null);
        }
      },
      onActorSelect: actorId => {
        onSelectActorRef.current?.(actorId);
        onOpenRightPanelRef.current?.();
      },
      onActorTransformCommit: (actorId, position, rotation) => {
        editRef.current((copy: any) => {
          const s = copy.scenes.find((x: any) => x.id === sceneIdRef.current);
          if (!s) return;
          placeActor(s.actors, actorId, { position, rotation });
        });
        setStatusRef.current('Transformación 3D del personaje actualizada.');
      },
      onRenderStats: stats => {
        setRenderStats(stats);
      },
    });
    setCharacters([
      { id: 'don-quijote', label: 'Don Quijote' },
      { id: 'rocinante', label: 'Rocinante' },
    ]);
    setCharacterClips({ 'don-quijote': CLIPS, rocinante: CLIPS });
    setCharacterModels({});
    setConnected(true);
    setReady(true);
    setStatus('Escenario conectado · Vista libre lista para manipular cámaras, luz y audio.');
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Sincronización con el visor 3D
  useEffect(() => {
    if (!connected) return;
    entorno.visor?.update(scene, sequence, playback.time);
    if (!ready) setReady(true);
  }, [connected, ready, scene, sequence, playback.time]);

  useEffect(() => {
    entorno.visor?.setFree(cameraView === 'free');
  }, [cameraView]);

  useEffect(() => {
    entorno.visor?.setStudentInset(studentInset);
  }, [studentInset]);

  useEffect(() => {
    entorno.visor?.setPilotCamera(pilotCamera);
    if (pilotCamera) {
      setCameraView('free');
      setStatus('Pilotando cámara: arrastra para orbitar, rueda para acercar, W/A/S/D/Q/E para volar · Esc sale.');
    }
  }, [pilotCamera, setStatus]);

  useEffect(() => {
    entorno.visor?.setSelectedCameraId(selectedCameraId ?? null);
  }, [selectedCameraId]);

  useEffect(() => {
    entorno.visor?.setSelectedActorId(selectedActorId ?? null);
  }, [selectedActorId]);

  useEffect(() => {
    entorno.visor?.setGridVisible(gridVisible);
  }, [gridVisible]);

  useEffect(() => {
    entorno.visor?.setStatsEnabled(statsEnabled);
    if (!statsEnabled) setRenderStats(null);
  }, [statsEnabled]);

  useArtifactAudio(sequence, playback.time, playback.state === 'playing');

  // Atajos G / R / Escape para el manipulador 3D y pilotaje
  useEffect(() => {
    if (!cameraGizmo && !pilotCamera) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const k = e.key.toLowerCase();
      if (k === 'escape') {
        if (pilotCamera) {
          setPilotCamera(null);
          setStatus('Pilotaje terminado.');
        } else if (cameraGizmo) {
          entorno.visor?.clearGizmo();
          setCameraGizmo(null);
        }
      } else if (cameraGizmo && k === 'g') {
        e.preventDefault();
        entorno.visor?.setGizmoMode('translate');
      } else if (cameraGizmo && k === 'r') {
        e.preventDefault();
        entorno.visor?.setGizmoMode('rotate');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [cameraGizmo, pilotCamera, setStatus]);

  const setGizmoTool = useCallback((tool: GizmoTool) => {
    setGizmoToolState(tool);
    entorno.visor?.setGizmoTool(tool);
  }, []);

  const setGizmoSpace = useCallback((space: GizmoSpace) => {
    setGizmoSpaceState(space);
    entorno.visor?.setGizmoSpace(space);
  }, []);

  const setSnapEnabled = useCallback((enabled: boolean) => {
    setSnapEnabledState(enabled);
    entorno.visor?.setSnapEnabled(enabled);
  }, []);

  const setGridVisible = useCallback((visible: boolean) => {
    setGridVisibleState(visible);
  }, []);

  const setStatsEnabled = useCallback((enabled: boolean) => {
    setStatsEnabledState(enabled);
  }, []);

  const setQuickView = useCallback(
    (view: QuickCameraView) => {
      setPilotCamera(null);
      setCameraView('free');
      entorno.visor?.setQuickView(view);
      const labels: Record<QuickCameraView, string> = {
        perspective: 'Perspectiva',
        top: 'Vista superior',
        front: 'Vista frontal',
        side: 'Vista lateral',
      };
      setStatus(`Encuadre libre: ${labels[view]}.`);
    },
    [setStatus],
  );

  const frameSelected = useCallback(() => {
    setPilotCamera(null);
    setCameraView('free');
    entorno.visor?.frameSelected();
    setStatus('Encuadre enfocado sobre la selección.');
  }, [setStatus]);

  const focusCameraById = useCallback(
    (cameraId: string) => {
      setPilotCamera(null);
      setCameraView('free');
      entorno.visor?.focusCameraById(cameraId);
      setStatus('Vista libre enfocada sobre la cámara seleccionada.');
    },
    [setStatus],
  );

  const setCameraGizmoMode = useCallback((mode: 'translate' | 'rotate') => {
    setGizmoToolState(mode);
    entorno.visor?.setGizmoMode(mode);
  }, []);

  const clearCameraGizmo = useCallback(() => {
    entorno.visor?.clearGizmo();
    setCameraGizmo(null);
  }, []);

  const selectCameraGizmo = useCallback((cameraId: string, mode: 'translate' | 'rotate' = 'translate', index = -1) => {
    setPilotCamera(null);
    setCameraView('free');
    setGizmoToolState(mode);
    entorno.visor?.setFree(true);
    entorno.visor?.selectGizmo(cameraId, index, mode);
  }, []);

  const previewLight = useCallback((light: SceneLight | null) => {
    entorno.visor?.previewLight(light);
  }, []);

  const send = useCallback(
    (type: string, data?: Record<string, any>) => {
      const v = entorno.visor;
      if (!v) return false;
      if (type === 'PLACE') {
        v.pickGround(pos => {
          v.cancelPick();
          edit((c: any) => {
            const a = c.scenes.find((s: any) => s.id === scene.id).actors.find((x: any) => x.id === data?.actorId);
            if (a) a.position = pos;
          });
          setStatus('Personaje colocado.');
        });
      } else if (type === 'CANCEL_PLACE' || type === 'PICK_CANCEL') {
        v.cancelPick();
      } else if (type === 'FOCUS_ACTOR' && data?.actorId) {
        v.frameActorById(String(data.actorId));
        setStatus('Encuadre libre sobre el personaje.');
      } else if (type === 'VIEW' && data?.position && data?.target) {
        v.goToShot({ position: data.position, target: data.target, fov: data.fov });
        setStatus('Vista libre movida al encuadre seleccionado.');
      }
      return true;
    },
    [edit, scene.id, setStatus],
  );

  const capture = useCallback((fn: (v: { shot: any; position: Vec3 }) => void) => {
    const c = entorno.visor?.currentShot();
    if (c) fn(c);
  }, []);

  const captureCamera = useCallback(
    (fn: (v: { shot: any; position: Vec3 }) => void) => {
      if (scene.cameraLocked) {
        setStatus('La cámara del estudiante está fijada. Desbloquéala (candado sobre el visor) para cambiarla desde tu vista.');
        return;
      }
      capture(fn);
    },
    [scene.cameraLocked, setStatus, capture],
  );

  const startPick = useCallback(
    (mode: 'point' | 'entry', message: string, handler: PickHandler) => {
      if (mode === 'entry') {
        setStatus('La escena de prueba no tiene palabras del mapa léxico: esto solo existe en el escenario real.');
        return;
      }
      const requestId = uid();
      pending.current = handler;
      setPicking({ requestId, message });
      entorno.visor?.pickGround(pos => {
        entorno.visor?.cancelPick();
        setPicking(null);
        const h = pending.current;
        pending.current = null;
        h?.({ position: pos });
      });
    },
    [setStatus],
  );

  const cancelPick = useCallback(() => {
    entorno.visor?.cancelPick();
    pending.current = null;
    setPicking(null);
  }, []);

  const markObject = useCallback(() => setStatus('Los objetos tocables dependen del mapa léxico del escenario real.'), [setStatus]);

  const cueStart = useCallback(
    (cueId: string): Vec3 | null => {
      const cue = sequence.cues.find((c: Cue) => c.id === cueId);
      if (cue?.kind !== 'actor') return null;
      try {
        return (
          sampleSequence(project, list.findIndex((x: any) => x.sequence.id === sequence.id), cue.at).actors.find(
            (a: any) => a.id === cue.actorId,
          )?.position ?? null
        );
      } catch {
        return null;
      }
    },
    [sequence, project, list],
  );

  const cueRoute = useCallback((cue: Cue): Vec3[] => (cue.kind === 'actor' ? [...(cue.path ?? []), ...(cue.destination ? [cue.destination] : [])] : []), []);

  const pickWalkDestination = useCallback(
    (cueId: string) => {
      startPick('point', 'Haz clic en el suelo donde debe terminar de caminar.', m => {
        if (!m.position) return;
        const next = cloneProjectPreservingRecordings(projectRef.current);
        const cue = sequenceList(next).flatMap(x => x.sequence.cues).find(c => c.id === cueId);
        if (cue?.kind === 'actor') {
          cue.destination = m.position;
          changeRef.current(next);
          setStatus('Destino de la caminata establecido.');
        }
      });
    },
    [startPick, projectRef, changeRef, setStatus],
  );

  const drawWalkPath = useCallback(
    (cueId: string, insertAt?: number) => {
      const again = () =>
        startPick(
          'point',
          insertAt === undefined ? 'Haz clic en el suelo para añadir puntos. Esc termina el camino.' : 'Toca el suelo donde quieres insertar el punto.',
          m => {
            if (!m.position) return;
            const next = cloneProjectPreservingRecordings(projectRef.current);
            const cue = sequenceList(next).flatMap(x => x.sequence.cues).find(c => c.id === cueId);
            if (cue?.kind !== 'actor') return;
            if ((cue.path?.length ?? 0) >= 64) {
              setStatus('El camino ya tiene el máximo de 64 puntos.');
              return;
            }
            cue.path ??= [];
            const index = Math.min(insertAt ?? cue.path.length, cue.path.length);
            cue.path.splice(index, 0, m.position);
            changeRef.current(next);
            setPathPoint({ cueId, index });
            setStatus(`Punto ${index + 1} del camino añadido.`);
            if (insertAt === undefined && cue.path.length < 64) again();
          },
        );
      again();
    },
    [startPick, projectRef, changeRef, setStatus],
  );

  const frameActor = useCallback((id: string) => send('FOCUS_ACTOR', { actorId: id }), [send]);
  const focusSpeaker = useCallback(() => undefined, []);
  const auditCameras = useCallback(() => setCameraAuditNote('La revisión de paredes necesita el motor real; en el artefacto no hay colisiones.'), []);

  const toggleCameraLock = useCallback(() => {
    const locking = !scene.cameraLocked;
    edit((c: any) => {
      const t = c.scenes.find((s: any) => s.id === scene.id);
      if (locking) t.cameraLocked = true;
      else delete t.cameraLocked;
    });
    if (locking) {
      setCameraView('free');
      setPilotCamera(null);
      setStatus('Cámara del estudiante fijada. Muévete y acércate libremente.');
    } else {
      setStatus('Cámara del estudiante desbloqueada.');
    }
  }, [scene.cameraLocked, scene.id, edit, setStatus]);

  const addCameraKey = useCallback(() => {
    captureCamera(({ shot }) => {
      const id = uid();
      const cue: Cue = {
        id,
        kind: 'camera',
        at: playbackRef.current.time,
        duration: 1,
        label: 'Plano de cámara',
        shot: { ...shot, transition: 1, easing: 'easeInOut' },
      } as Cue;
      const next = cloneProjectPreservingRecordings(projectRef.current);
      next.scenes.find(s => s.id === scene.id)!.sequences.find(s => s.id === sequence.id)!.cues.push(cue);
      changeRef.current(next);
      setSelectedCueId(id);
      setTab('camera');
      setStatus('Plano añadido en el cabezal.');
    });
  }, [captureCamera, playbackRef, projectRef, scene.id, sequence.id, changeRef, setSelectedCueId, setTab, setStatus]);

  const addLifePoint = useCallback(
    () => capture(({ position }) => editLife?.((l: any) => { l.points.push({ id: uid(), kind: 'pasear', position, rotation: 0, slots: 2 }); })),
    [capture, editLife],
  );
  const recordLife = useCallback(() => setStatus('La grabación de vida ambiental necesita el motor real.'), [setStatus]);

  return {
    ownFrame: null,
    standaloneEngineRef,
    sharedStageSlot,
    registerStudioStageSlot: () => undefined,
    viewerHref: '',
    viewerAttempt: 0,
    retryViewer: () => undefined,
    ready,
    setReady,
    connected,
    slowViewer: false,
    scenarios: ZONAS,
    zoneOptions: ZONAS,
    entries: [] as { id: string; label: string }[],
    send,
    capture,
    captureCamera,
    chooseScenario: () => setStatus('El artefacto solo trae la Colina Esmeralda de prueba.'),
    picking,
    startPick,
    cancelPick,
    markObject,
    pathPoint,
    setPathPoint,
    cameraGizmo,
    setCameraGizmoMode,
    clearCameraGizmo,
    selectCameraGizmo,
    gizmoTool,
    setGizmoTool,
    gizmoSpace,
    setGizmoSpace,
    snapEnabled,
    setSnapEnabled,
    gridVisible,
    setGridVisible,
    statsEnabled,
    setStatsEnabled,
    renderStats,
    setQuickView,
    frameSelected,
    focusCameraById,
    previewLight,
    cueStart,
    cueRoute,
    pickWalkDestination,
    drawWalkPath,
    frameActor,
    focusSpeaker,
    cameraView,
    setCameraView,
    studentInset,
    setStudentInset,
    pilotCamera,
    setPilotCamera,
    safeZones,
    setSafeZones,
    cameraAuditing,
    cameraAuditNote,
    auditCameras,
    toggleCameraLock,
    addCameraKey,
    recordingLife,
    addLifePoint,
    recordLife,
  };
}
