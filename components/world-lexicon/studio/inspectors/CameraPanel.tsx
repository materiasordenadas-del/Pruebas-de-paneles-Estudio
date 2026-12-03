"use client";

import type { Cue, Sequence, Shot, StudioProject, StudioScene, Vec3 } from '@/features/story-studio/model';
import { SPEED_PRESETS } from '@/features/story-studio/secuencia-pro';
import { StudioCameraProperties } from '../../StudioCameraProperties';
import { CameraCueInspector, StudioCameraRigs } from '../../StudioCameraRigs';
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
  selectedCameraId?: string | null;
  onSelectCameraId?: (id: string | null) => void;
  onCameraGizmo?: (cameraId: string, mode: 'translate' | 'rotate') => void;
};

/** Inspector de cámara: plano inicial/animado, clip de cámara seleccionado, permiso de mirar alrededor y cámaras con nombre. */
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
  selectedCameraId,
  onSelectCameraId,
  onCameraGizmo,
}: CameraPanelProps) {
  return (
    <>
      <h3>Dirección de cámara</h3>
      {(selectedCue?.kind === 'cameraSwitch' || selectedCue?.kind === 'cameraMove') && (
        <div data-inspector-section="camera-cue" style={{ padding: '8px 0 12px', borderBottom: '1px solid var(--line)', marginBottom: 10 }}>
          <h4 style={{ marginTop: 0, paddingTop: 0, borderTop: 0 }}>
            Clip seleccionado · {selectedCue.duration.toFixed(2)} s
          </h4>
          <CameraCueInspector scene={scene} cue={selectedCue} editCue={editCue} />
          <label>
            Velocidad del clip
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginTop: 6 }}>
              {SPEED_PRESETS.map(mult => (
                <button
                  key={mult}
                  type="button"
                  style={{ minHeight: 28, padding: '0 9px', fontSize: 12, fontVariantNumeric: 'tabular-nums' }}
                  onClick={() =>
                    editCue(c => {
                      const nextDur = Math.max(0.05, Math.round((c.duration / mult) * 100) / 100);
                      c.duration = nextDur;
                      if (c.kind === 'cameraSwitch' && c.transition.kind === 'blend') {
                        c.transition.duration = Math.max(0.05, Math.min(nextDur, Math.round((c.transition.duration / mult) * 100) / 100));
                      }
                    })
                  }
                >
                  {mult}×
                </button>
              ))}
            </div>
          </label>
        </div>
      )}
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
        <div data-inspector-section="camera-rigs">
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
            selectedCameraId={selectedCameraId}
            onSelectCameraId={onSelectCameraId}
            onCameraGizmo={onCameraGizmo}
          />
        </div>
      )}
    </>
  );
}
