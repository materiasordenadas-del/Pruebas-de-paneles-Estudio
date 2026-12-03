"use client";

import type { Cue, Sequence, Shot, StudioProject, StudioScene, Vec3 } from '@/features/story-studio/model';
import { StudioCameraProperties } from '../../StudioCameraProperties';
import { StudioCameraRigs } from '../../StudioCameraRigs';
import type { PickHandler } from '../hooks/useStudioEngineBridge';
import styles from './CameraPanel.module.css';

export type CameraPanelProps = {
  project: StudioProject;
  scene: StudioScene;
  sequence: Sequence;
  selectedCue: Cue | undefined;
  playbackTime: number;
  ready: boolean;
  student: boolean;
  cameraView: 'camera' | 'free';
  setCameraView: (view: 'camera' | 'free') => void;
  pilotCamera: string | null;
  setPilotCamera: (id: string | null) => void;
  safeZones: boolean;
  setSafeZones: (on: boolean) => void;
  cameraAuditing: boolean;
  cameraAuditNote: string | null;
  setSelectedCueId: (id: string | null) => void;
  addCameraKey: () => void;
  edit: (fn: (copy: StudioProject) => void) => void;
  editCue: (fn: (cue: Cue) => void) => void;
  change: (next: StudioProject) => boolean;
  setStatus: (message: string) => void;
  captureCamera: (fn: (value: { shot: Shot; position: Vec3 }) => void) => void;
  startPick: (mode: 'point' | 'entry', message: string, handler: PickHandler) => void;
  sendView: (shot: Shot) => void;
  auditCameras: () => void;
  autoDirect: () => void;
};

/** Inspector de cámara: plano inicial/animado, permiso de mirar alrededor y cámaras con nombre. */
export function CameraPanel({
  project,
  scene,
  sequence,
  selectedCue,
  playbackTime,
  ready,
  student,
  cameraView,
  setCameraView,
  pilotCamera,
  setPilotCamera,
  safeZones,
  setSafeZones,
  cameraAuditing,
  cameraAuditNote,
  setSelectedCueId,
  addCameraKey,
  edit,
  editCue,
  change,
  setStatus,
  captureCamera,
  startPick,
  sendView,
  auditCameras,
  autoDirect,
}: CameraPanelProps) {
  return (
    <>
      <h3>Dirección de cámara</h3>
      <label>
        Plano que editas
        <select
          aria-label="Plano que editas"
          value={selectedCue?.kind === 'camera' ? selectedCue.id : 'scene'}
          onChange={e => setSelectedCueId(e.target.value === 'scene' ? null : e.target.value)}
        >
          <option value="scene">Cámara inicial de la escena</option>
          {sequence.cues
            .filter(c => c.kind === 'camera')
            .map(c => (
              <option key={c.id} value={c.id}>
                {c.label} · {c.at.toFixed(1)} s
              </option>
            ))}
        </select>
      </label>
      <button className={styles.wideButton} disabled={!ready} onClick={addCameraKey}>
        ＋ Plano en {playbackTime.toFixed(1)} s
      </button>
      <StudioCameraProperties
        shot={selectedCue?.kind === 'camera' ? selectedCue.shot : scene.shot}
        animated={selectedCue?.kind === 'camera'}
        onChange={shot => {
          if (selectedCue?.kind === 'camera') {
            editCue(c => {
              if (c.kind === 'camera') c.shot = shot;
            });
          } else {
            edit(copy => {
              copy.scenes.find(s => s.id === scene.id)!.shot = shot;
            });
          }
        }}
        onCapture={() =>
          captureCamera(({ shot }) => {
            if (selectedCue?.kind === 'camera') {
              editCue(c => {
                if (c.kind === 'camera') c.shot = { ...shot, transition: c.shot.transition, easing: c.shot.easing };
              });
            } else {
              edit(copy => {
                copy.scenes.find(s => s.id === scene.id)!.shot = shot;
              });
            }
          })
        }
      />
      <label className={styles.check}>
        <input
          type="checkbox"
          checked={project.navigation.allowLook}
          onChange={e =>
            edit(copy => {
              copy.navigation.allowLook = e.target.checked;
            })
          }
        />
        El estudiante puede mirar alrededor
      </label>
      {!student && (
        <StudioCameraRigs
          project={project}
          scene={scene}
          sequence={sequence}
          time={playbackTime}
          ready={ready}
          view={cameraView}
          onView={setCameraView}
          pilot={pilotCamera}
          onPilot={id => {
            if (id && scene.cameraLocked) {
              setStatus('La cámara del estudiante está fijada: desbloquéala para pilotar una cámara.');
              return;
            }
            setPilotCamera(id);
            setStatus(id ? 'Pilotando: mueve la vista y la cámara se actualiza al soltar.' : 'Pilotaje terminado.');
          }}
          safeZones={safeZones}
          onSafeZones={setSafeZones}
          change={change}
          status={setStatus}
          capture={captureCamera}
          startPick={startPick}
          goTo={shot => {
            if (cameraView === 'camera') setCameraView('free');
            sendView(shot);
          }}
          select={setSelectedCueId}
          audit={auditCameras}
          auditing={cameraAuditing}
          auditNote={cameraAuditNote}
          autoDirect={autoDirect}
          onPace={pace =>
            edit(copy => {
              const target = copy.scenes.find(s => s.id === scene.id)!;
              target.autoDirection = { ...(target.autoDirection ?? { suppressed: [] }), pace };
            })
          }
        />
      )}
    </>
  );
}
