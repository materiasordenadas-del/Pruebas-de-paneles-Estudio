/**
 * SUSTITUTO del puente con el motor (components/world-lexicon/studio/hooks/useStudioEngineBridge.ts, 1189 líneas).
 * El Estudio real habla con el motor three.js por un bus de mensajes (PICK, CAPTURE, FOCUS_ACTOR…). En el artefacto el
 * «motor» es la escena de prueba (visor3d.ts), así que este archivo responde a lo mismo con ella. Misma firma de
 * entrada y de salida que el real: el resto del Estudio (StoryStudio.tsx y los paneles) corre SIN CAMBIOS.
 * Al integrar en la app real este archivo NO se lleva: el real sigue en su sitio.
 */
/* eslint-disable @typescript-eslint/no-explicit-any */
import { useCallback, useEffect, useRef, useState } from 'react';
import { sampleSequence } from '@/features/story-studio/director';
import { sequenceList, type Cue, type Vec3 } from '@/features/story-studio/model';
import { cloneProjectPreservingRecordings } from '@/components/world-lexicon/studio/project-clone';
import { uid } from '@/components/world-lexicon/studio/studio-constants';
import { useArtifactAudio } from '../audio';
import { Visor3D } from '../visor3d';
import { entorno } from './entorno';

const ZONAS = [{ id: 'colina-esmeralda', label: 'Escenarios / Naturaleza / Colina Esmeralda' }];
const CLIPS = ['idle', 'walk', 'turn', 'talk', 'listen', 'gallop'];
type PickHandler = (m: { position?: Vec3; entryId?: string; label?: string }) => void;

export function useStudioEngineBridge(p: any) {
  const { scene, sequence, project, list, projectRef, changeRef, edit, setStatus, setCharacters, setCharacterClips, setCharacterModels, playback, playbackRef, setTab, setSelectedCueId, editLife } = p;
  const [connected, setConnected] = useState(false);
  const [ready, setReady] = useState(false);
  const [cameraView, setCameraView] = useState<'camera' | 'free'>('camera');
  const [studentInset, setStudentInset] = useState(true);
  const [pilotCamera, setPilotCamera] = useState<string | null>(null);
  const [safeZones, setSafeZones] = useState(false);
  const [cameraAuditing] = useState(false);
  const [cameraAuditNote, setCameraAuditNote] = useState<string | null>(null);
  const [picking, setPicking] = useState<{ requestId: string; message: string } | null>(null);
  const [pathPoint, setPathPoint] = useState<{ cueId: string; index: number } | null>(null);
  const [recordingLife] = useState(false);
  const sharedStageSlot = useRef<HTMLElement | null>(null);
  const standaloneEngineRef = useRef<any>(null);
  const pending = useRef<PickHandler | null>(null);

  // «Conexión» con la escena de prueba.
  useEffect(() => {
    const host = document.querySelector<HTMLElement>('[data-artefacto=engine]');
    if (host && !entorno.visor) entorno.visor = new Visor3D(host);
    setCharacters([{ id: 'don-quijote', label: 'Don Quijote' }, { id: 'rocinante', label: 'Rocinante' }]);
    setCharacterClips({ 'don-quijote': CLIPS, rocinante: CLIPS });
    setCharacterModels({});
    setConnected(true); setReady(true);
    setStatus('Escenario conectado · escena de prueba del artefacto (colinas y figuras de caja).');
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Cada cambio de proyecto o de tiempo se dibuja en la escena de prueba (cámaras, luz y actores con el código real).
  useEffect(() => { if (connected) entorno.visor?.update(scene, sequence, playback.time); }, [connected, scene, sequence, playback.time]);
  useEffect(() => { entorno.visor?.setFree(cameraView === 'free'); }, [cameraView]);
  useArtifactAudio(sequence, playback.time, playback.state === 'playing');

  const send = useCallback((type: string, data?: Record<string, any>) => {
    const v = entorno.visor; if (!v) return false;
    if (type === 'PLACE') {
      v.pickGround(pos => { v.cancelPick(); edit((c: any) => { const a = c.scenes.find((s: any) => s.id === scene.id).actors.find((x: any) => x.id === data?.actorId); if (a) a.position = pos; }); setStatus('Personaje colocado.'); });
    } else if (type === 'CANCEL_PLACE' || type === 'PICK_CANCEL') v.cancelPick();
    else if (type === 'FOCUS_ACTOR' && data?.actorId) { v.frameActorById(String(data.actorId)); setStatus('Encuadre libre sobre el personaje (en el Estudio real fija el plano del momento).'); }
    else if (type === 'VIEW') setStatus('«Ver desde aquí» mueve la vista libre en el Estudio real.');
    return true;
  }, [edit, scene.id, setStatus]);

  const capture = useCallback((fn: (v: { shot: any; position: Vec3 }) => void) => { const c = entorno.visor?.currentShot(); if (c) fn(c); }, []);
  const captureCamera = useCallback((fn: (v: { shot: any; position: Vec3 }) => void) => {
    if (scene.cameraLocked) { setStatus('La cámara del estudiante está fijada. Desbloquéala (candado sobre el visor) para cambiarla desde tu vista.'); return; }
    capture(fn);
  }, [scene.cameraLocked, setStatus, capture]);

  const startPick = useCallback((mode: 'point' | 'entry', message: string, handler: PickHandler) => {
    if (mode === 'entry') { setStatus('La escena de prueba no tiene palabras del mapa léxico: esto solo existe en el escenario real.'); return; }
    const requestId = uid(); pending.current = handler; setPicking({ requestId, message });
    entorno.visor?.pickGround(pos => { entorno.visor?.cancelPick(); setPicking(null); const h = pending.current; pending.current = null; h?.({ position: pos }); });
  }, [setStatus]);
  const cancelPick = useCallback(() => { entorno.visor?.cancelPick(); pending.current = null; setPicking(null); }, []);
  const markObject = useCallback(() => setStatus('Los objetos tocables dependen del mapa léxico del escenario real.'), [setStatus]);

  const cueStart = useCallback((cueId: string): Vec3 | null => {
    const cue = sequence.cues.find((c: Cue) => c.id === cueId);
    if (cue?.kind !== 'actor') return null;
    try { return sampleSequence(project, list.findIndex((x: any) => x.sequence.id === sequence.id), cue.at).actors.find((a: any) => a.id === cue.actorId)?.position ?? null; } catch { return null; }
  }, [sequence, project, list]);
  const cueRoute = useCallback((cue: Cue): Vec3[] => (cue.kind === 'actor' ? [...(cue.path ?? []), ...(cue.destination ? [cue.destination] : [])] : []), []);

  const pickWalkDestination = useCallback((cueId: string) => {
    startPick('point', 'Haz clic en el suelo donde debe terminar de caminar.', m => {
      if (!m.position) return;
      const next = cloneProjectPreservingRecordings(projectRef.current);
      const cue = sequenceList(next).flatMap(x => x.sequence.cues).find(c => c.id === cueId);
      if (cue?.kind === 'actor') { cue.destination = m.position; changeRef.current(next); setStatus('Destino de la caminata establecido.'); }
    });
  }, [startPick, projectRef, changeRef, setStatus]);

  const drawWalkPath = useCallback((cueId: string, insertAt?: number) => {
    const again = () => startPick('point', insertAt === undefined ? 'Haz clic en el suelo para añadir puntos. Esc termina el camino.' : 'Toca el suelo donde quieres insertar el punto.', m => {
      if (!m.position) return;
      const next = cloneProjectPreservingRecordings(projectRef.current);
      const cue = sequenceList(next).flatMap(x => x.sequence.cues).find(c => c.id === cueId);
      if (cue?.kind !== 'actor') return;
      if ((cue.path?.length ?? 0) >= 64) { setStatus('El camino ya tiene el máximo de 64 puntos.'); return; }
      cue.path ??= [];
      const index = Math.min(insertAt ?? cue.path.length, cue.path.length);
      cue.path.splice(index, 0, m.position);
      changeRef.current(next); setPathPoint({ cueId, index }); setStatus(`Punto ${index + 1} del camino añadido.`);
      if (insertAt === undefined && cue.path.length < 64) again();
    });
    again();
  }, [startPick, projectRef, changeRef, setStatus]);

  const frameActor = useCallback((id: string) => send('FOCUS_ACTOR', { actorId: id }), [send]);
  const focusSpeaker = useCallback(() => undefined, []);
  const auditCameras = useCallback(() => setCameraAuditNote('La revisión de paredes necesita el motor real; en el artefacto no hay colisiones.'), []);
  const toggleCameraLock = useCallback(() => {
    const locking = !scene.cameraLocked;
    edit((c: any) => { const t = c.scenes.find((s: any) => s.id === scene.id); if (locking) t.cameraLocked = true; else delete t.cameraLocked; });
    if (locking) { setCameraView('free'); setPilotCamera(null); setStatus('Cámara del estudiante fijada. Muévete y acércate libremente.'); } else setStatus('Cámara del estudiante desbloqueada.');
  }, [scene.cameraLocked, scene.id, edit, setStatus]);
  const addCameraKey = useCallback(() => {
    captureCamera(({ shot }) => {
      const id = uid();
      const cue: Cue = { id, kind: 'camera', at: playbackRef.current.time, duration: 1, label: 'Plano de cámara', shot: { ...shot, transition: 1, easing: 'easeInOut' } } as Cue;
      const next = cloneProjectPreservingRecordings(projectRef.current);
      next.scenes.find(s => s.id === scene.id)!.sequences.find(s => s.id === sequence.id)!.cues.push(cue);
      changeRef.current(next); setSelectedCueId(id); setTab('camera'); setStatus('Plano añadido en el cabezal.');
    });
  }, [captureCamera, playbackRef, projectRef, scene.id, sequence.id, changeRef, setSelectedCueId, setTab, setStatus]);
  const addLifePoint = useCallback(() => capture(({ position }) => editLife?.((l: any) => { l.points.push({ id: uid(), kind: 'pasear', position, rotation: 0, slots: 2 }); })), [capture, editLife]);
  const recordLife = useCallback(() => setStatus('La grabación de vida ambiental necesita el motor real.'), [setStatus]);

  return {
    ownFrame: null, standaloneEngineRef, sharedStageSlot, registerStudioStageSlot: () => undefined,
    viewerHref: '', viewerAttempt: 0, retryViewer: () => undefined, ready, setReady, connected, slowViewer: false,
    scenarios: ZONAS, zoneOptions: ZONAS, entries: [] as { id: string; label: string }[],
    send, capture, captureCamera, chooseScenario: () => setStatus('El artefacto solo trae la Colina Esmeralda de prueba.'),
    picking, startPick, cancelPick, markObject, pathPoint, setPathPoint,
    cameraGizmo: null, setCameraGizmoMode: () => undefined, clearCameraGizmo: () => undefined,
    cueStart, cueRoute, pickWalkDestination, drawWalkPath, frameActor, focusSpeaker,
    cameraView, setCameraView, studentInset, setStudentInset, pilotCamera, setPilotCamera, safeZones, setSafeZones,
    cameraAuditing, cameraAuditNote, auditCameras, toggleCameraLock, addCameraKey, recordingLife, addLifePoint, recordLife,
  };
}
