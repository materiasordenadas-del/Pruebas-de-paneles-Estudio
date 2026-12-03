"use client";

import type { RefObject } from 'react';
import type { StudioDirector } from '@/features/story-studio/director';
import type { Gate, Sequence, Shot, StudioProject, StudioScene, StudioSource, Vec3 } from '@/features/story-studio/model';
import type { EngineHost } from '../../EngineStage';
import stageStyles from '../../engine-stage.module.css';
import { SafeZonesOverlay } from '../../StudioCameraRigs';
import { StudioReading } from '../../StudioReading';
import { StudioSceneTransition } from '../../StudioSceneTransition';
import {
  STUDIO_LEFT_MAX,
  STUDIO_LEFT_MIN,
  STUDIO_RIGHT_MAX,
  STUDIO_RIGHT_MIN,
  type StudioLayoutPrefs,
} from '../../workspace-layout';
import { StudioIcon, buttonIcon } from '../StudioIcon';
import styles from './StudioViewport.module.css';

export type StudioViewportProps = {
  host?: EngineHost;
  inWorkspace?: boolean;
  renderedZone: string;
  student: boolean;
  zoneOptions: { id: string; label: string }[];
  chooseScenario: (zoneId: string) => void;
  registerStudioStageSlot: (el: HTMLDivElement | null) => void;
  ownFrame: RefObject<HTMLIFrameElement | null>;
  viewerAttempt: number;
  viewerHref: string;
  playback: ReturnType<StudioDirector['snapshot']>;
  safeZones: boolean;
  ready: boolean;
  slowViewer: boolean;
  retryViewer: () => void;
  activeWorkshopEditor: 'body' | 'face' | null;
  studioLayout: StudioLayoutPrefs;
  focusMode: boolean;
  setFocusMode: (v: boolean | ((old: boolean) => boolean)) => void;
  updateStudioLayout: (updater: Partial<StudioLayoutPrefs> | ((prev: StudioLayoutPrefs) => StudioLayoutPrefs)) => void;
  panelWidths: { library: number; inspector: number };
  setPanelWidths: (v: { library: number; inspector: number } | ((old: { library: number; inspector: number }) => { library: number; inspector: number })) => void;
  resetLayout: () => void;
  scene: StudioScene;
  sequence: Sequence;
  cameraView: 'camera' | 'free';
  setCameraView?: (view: 'camera' | 'free') => void;
  pilotCamera?: string | null;
  onStopPilot?: () => void;
  studentInset: boolean;
  setStudentInset: (v: boolean | ((old: boolean) => boolean)) => void;
  toggleCameraLock: () => void;
  captureCamera: (fn: (value: { shot: Shot; position: Vec3 }) => void) => void;
  edit: (fn: (copy: StudioProject) => void) => void;
  picking: { requestId: string; message: string } | null;
  cancelPick: () => void;
  cameraGizmo: { cameraId: string; index: number; name: string; count: number; mode: 'translate' | 'rotate' } | null;
  onCameraGizmoMode: (mode: 'translate' | 'rotate') => void;
  onClearCameraGizmo: () => void;
  onPrevMoment: () => void;
  onPlay: () => void;
  onPause: () => void;
  onReplay: () => void;
  currentItem: { scene: StudioScene; sequence: Sequence };
  source: StudioSource;
  sentence: { id: string; text: string } | undefined;
  owner: string;
  gate: Gate;
  answer: string;
  setAnswer: (v: string) => void;
  respond: (kind: Gate['kind'], value?: string) => void;
  touchedObject: string | null;
  objectOpen: boolean;
  onListen: () => void;
};

/**
 * Visor 3D del Estudio: iframe o hueco compartido, controles superiores de cámara/paneles,
 * barra de transporte y subtítulos/interacciones del modo estudiante.
 */
export function StudioViewport({
  host,
  inWorkspace = false,
  renderedZone,
  student,
  zoneOptions,
  chooseScenario,
  registerStudioStageSlot,
  ownFrame,
  viewerAttempt,
  viewerHref,
  playback,
  safeZones,
  ready,
  slowViewer,
  retryViewer,
  activeWorkshopEditor,
  studioLayout,
  focusMode,
  setFocusMode,
  updateStudioLayout,
  panelWidths,
  setPanelWidths,
  resetLayout,
  scene,
  sequence,
  cameraView,
  setCameraView,
  pilotCamera,
  onStopPilot,
  studentInset,
  setStudentInset,
  toggleCameraLock,
  captureCamera,
  edit,
  picking,
  cancelPick,
  cameraGizmo,
  onCameraGizmoMode,
  onClearCameraGizmo,
  onPrevMoment,
  onPlay,
  onPause,
  onReplay,
  currentItem,
  source,
  sentence,
  owner,
  gate,
  answer,
  setAnswer,
  respond,
  touchedObject,
  objectOpen,
  onListen,
}: StudioViewportProps) {
  const optionText = (o: { label: string; sentenceId?: string }) =>
    (o.sentenceId && source.sentences.find(s => s.id === o.sentenceId)?.text) || o.label;

  return (
    <section
      className={`${styles.viewport} ${inWorkspace ? styles.inWorkspace : ''} ${host ? stageStyles.transparent : ''}`}
      data-studio-role="viewport"
      aria-label="Visor 3D de Story Studio"
      data-animation-menu={activeWorkshopEditor ?? undefined}
    >
      {!renderedZone ? (
        <div className={styles.noScenario}>
          <strong>Esta escena todavía no tiene escenario</strong>
          <p>No se carga ningún lugar hasta que elijas uno.</p>
          {!student && (
            <select
              aria-label="Elegir escenario"
              value=""
              onChange={e => {
                if (e.target.value) chooseScenario(e.target.value);
              }}
            >
              <option value="">Elegir escenario…</option>
              {zoneOptions.map(z => (
                <option key={z.id} value={z.id}>
                  {z.label}
                </option>
              ))}
            </select>
          )}
        </div>
      ) : host ? (
        inWorkspace ? null : <div ref={registerStudioStageSlot} className={stageStyles.slot} />
      ) : (
        <iframe
          key={viewerAttempt}
          ref={ownFrame}
          src={viewerHref}
          title="Escenario de la historia"
          allow="autoplay"
          sandbox="allow-scripts allow-same-origin allow-downloads"
        />
      )}
      {(student || playback.state === 'playing') && !activeWorkshopEditor && (
        <StudioSceneTransition effect={playback.stage.sceneEntry} />
      )}
      {safeZones && !student && <SafeZonesOverlay />}
      {!ready && slowViewer && !!renderedZone && (
        <button className={styles.retryViewer} onClick={retryViewer}>
          Reintentar escenario
        </button>
      )}
      {!student && !activeWorkshopEditor && studioLayout.rightCollapsed && !focusMode && (
        <button
          type="button"
          className={styles.edgeRevealRight}
          aria-label="Mostrar Propiedades"
          title="Mostrar Propiedades"
          onClick={() => updateStudioLayout({ rightCollapsed: false })}
        >
          « Propiedades
        </button>
      )}
      {!student && (
        <div className={styles.viewportTop}>
          <div className={styles.cameraChip}>
            <StudioIcon name="camera" />
            <span>
              Cámara de dirección<strong>{sequence.name}</strong>
            </span>
          </div>
          <div className={styles.viewportTools}>
            <button aria-pressed={focusMode} onClick={() => setFocusMode(value => !value)}>
              {focusMode ? 'Mostrar paneles' : 'Enfocar'}
            </button>
            <details className={styles.layoutOptions}>
              <summary>Paneles</summary>
              <div>
                <label className={styles.layoutCheck}>
                  <input
                    type="checkbox"
                    checked={!studioLayout.leftCollapsed}
                    onChange={e => updateStudioLayout({ leftCollapsed: !e.target.checked, focusMode: false })}
                  />
                  Panel izquierdo
                </label>
                <label className={styles.layoutCheck}>
                  <input
                    type="checkbox"
                    checked={!studioLayout.rightCollapsed}
                    onChange={e => updateStudioLayout({ rightCollapsed: !e.target.checked, focusMode: false })}
                  />
                  Propiedades
                </label>
                <label className={styles.layoutCheck}>
                  <input
                    type="checkbox"
                    checked={!studioLayout.dockCollapsed}
                    onChange={e => updateStudioLayout({ dockCollapsed: !e.target.checked, focusMode: false })}
                  />
                  Secuencia y dirección
                </label>
                <label>
                  Biblioteca · {panelWidths.library} px
                  <input
                    aria-label="Ancho de biblioteca"
                    type="range"
                    min={STUDIO_LEFT_MIN}
                    max={STUDIO_LEFT_MAX}
                    step="8"
                    value={panelWidths.library}
                    onChange={e => setPanelWidths(value => ({ ...value, library: Number(e.target.value) }))}
                  />
                </label>
                <label>
                  Inspector · {panelWidths.inspector} px
                  <input
                    aria-label="Ancho del inspector"
                    type="range"
                    min={STUDIO_RIGHT_MIN}
                    max={STUDIO_RIGHT_MAX}
                    step="8"
                    value={panelWidths.inspector}
                    onChange={e => setPanelWidths(value => ({ ...value, inspector: Number(e.target.value) }))}
                  />
                </label>
                <button onClick={resetLayout}>Restablecer paneles</button>
              </div>
            </details>
            <button
              aria-pressed={!!scene.cameraLocked}
              title={
                scene.cameraLocked
                  ? 'La cámara del estudiante no cambia aunque muevas tu vista. Pulsa para desbloquearla.'
                  : 'Fija la cámara del estudiante y pasa a «Vista libre»: te mueves, te acercas y editas de cerca sin cambiar lo que verá el estudiante.'
              }
              onClick={toggleCameraLock}
            >
              {scene.cameraLocked ? '🔒 Fijada' : '🔓 Fijar cámara'}
            </button>
            {setCameraView && (
              <button
                type="button"
                data-artefacto="libre"
                aria-pressed={cameraView === 'free'}
                title="Alterna entre la cámara de la historia y la Vista libre (para manipular cámaras 3D con gizmo o menú contextual)"
                onClick={() => setCameraView(cameraView === 'free' ? 'camera' : 'free')}
              >
                {cameraView === 'free' ? 'Vista libre' : 'Ver libre'}
              </button>
            )}
            {cameraView === 'free' && (
              <button
                aria-pressed={studentInset}
                title="Recuadro abajo a la izquierda con lo que ve el estudiante en este instante"
                onClick={() => setStudentInset(v => !v)}
              >
                Recuadro del estudiante
              </button>
            )}
            <button
              title="Guardar el encuadre actual"
              disabled={!!scene.cameraLocked}
              onClick={() =>
                captureCamera(({ shot }) =>
                  edit(copy => {
                    copy.scenes.find(s => s.id === scene.id)!.shot = shot;
                  }),
                )
              }
            >
              {buttonIcon('camera', 'Capturar plano')}
            </button>
          </div>
        </div>
      )}
      {picking && !student && (
        <div className={styles.pickBanner} role="status">
          <span>{picking.message}</span>
          <button onClick={cancelPick}>Cancelar (Esc)</button>
        </div>
      )}
      {!picking && pilotCamera && !student && (
        <div className={styles.cameraGizmoBar} role="status" aria-label="Pilotando cámara">
          <span className={styles.cameraGizmoLabel}>
            <strong>Pilotando: {scene.cameras?.find(c => c.id === pilotCamera)?.name ?? 'Cámara'}</strong> · Arrastra para orbitar · WASD/QE para volar
          </span>
          {onStopPilot && (
            <button type="button" className={styles.pilotStopBtn} onClick={onStopPilot}>
              Salir (Esc)
            </button>
          )}
        </div>
      )}
      {!picking && !pilotCamera && cameraGizmo && !student && (
        <div className={styles.cameraGizmoBar} role="toolbar" aria-label="Manipulador de cámara">
          <span className={styles.cameraGizmoLabel} title="Atajos: G para mover, R para rotar, Esc para soltar">
            <span className={styles.cameraGizmoDot} />
            {cameraGizmo.count > 1 ? (
              <strong>{cameraGizmo.count} puntos seleccionados</strong>
            ) : cameraGizmo.index >= 0 ? (
              <>
                <strong>{cameraGizmo.name}</strong> · Punto {cameraGizmo.index + 1}
              </>
            ) : (
              <>
                <strong>{cameraGizmo.name}</strong> · Cámara
              </>
            )}
          </span>
          <div className={styles.cameraGizmoModes} role="group" aria-label="Modo de transformación">
            <button
              type="button"
              aria-pressed={cameraGizmo.mode === 'translate'}
              title="Mover un eje a la vez: X (rojo), Y (verde) o Z (azul) · Atajo G"
              onClick={() => onCameraGizmoMode('translate')}
            >
              Mover (X/Y/Z)
            </button>
            <button
              type="button"
              aria-pressed={cameraGizmo.mode === 'rotate'}
              title="Rotar eje por eje (X, Y o Z) · Atajo R"
              onClick={() => onCameraGizmoMode('rotate')}
            >
              Rotar (X/Y/Z)
            </button>
          </div>
          <button type="button" className={styles.cameraGizmoClose} title="Soltar selección (Esc)" onClick={onClearCameraGizmo}>
            ✕
          </button>
        </div>
      )}
      {cameraView === 'free' && studentInset && !student && (
        <div className={styles.studentInsetLabel} aria-hidden="true">
          Vista del estudiante
        </div>
      )}
      <div className={styles.stageCorner}>
        <span className={styles.liveDot} />
        {ready ? (student ? 'Mirar y tocar · recorrido dirigido' : 'Escenario del visor') : 'Preparando escenario…'}
      </div>
      <div className={`${styles.transport} ${student ? styles.studentTransport : ''}`}>
        <button onClick={onPrevMoment} disabled={!ready || (student ? !playback.canGoBack : playback.index === 0)} aria-label="Momento anterior">
          |◀
        </button>
        <button disabled={!ready} onClick={onPlay} aria-label={playback.state === 'playing' ? 'Pausar historia' : 'Reproducir momento'}>
          {playback.state === 'playing' ? 'Ⅱ' : '▶'}
        </button>
        <span>
          {playback.time.toFixed(1)}s / {playback.duration.toFixed(1)}s
        </span>
        <span className={styles.transportDivider} />
        <span>
          {playback.state === 'waiting'
            ? 'Esperando al estudiante'
            : playback.state === 'finished'
              ? 'Historia terminada'
              : 'Momento ' + (playback.index + 1)}
        </span>
      </div>
      {student && (
        <div className={`${styles.studentDialogue} ${objectOpen ? styles.studentDialogueObjectOpen : ''}`} aria-live="polite">
          <small>
            {playback.stage.caption?.speakerId
              ? currentItem.scene.actors.find(a => a.id === playback.stage.caption!.speakerId)?.name
              : 'Narrador'}
          </small>
          <div className={styles.readingLine}>
            {sentence ? <StudioReading source={source} sentenceId={sentence.id} owner={owner} onPause={onPause} /> : currentItem.sequence.name}
          </div>
          {playback.state === 'waiting' && (
            <>
              <p className={styles.gatePrompt}>{gate.kind !== 'auto' ? gate.prompt : ''}</p>
              {gate.kind === 'continue' && (
                <button className={styles.primary} onClick={() => respond('continue')}>
                  Continuar →
                </button>
              )}
              {gate.kind === 'choice' &&
                gate.options.map(o => (
                  <button key={o.id} onClick={() => respond('choice', o.id)}>
                    {optionText(o)}
                  </button>
                ))}
              {gate.kind === 'answer' && (
                <form
                  onSubmit={e => {
                    e.preventDefault();
                    respond('answer', answer);
                  }}
                >
                  <input aria-label="Tu respuesta" value={answer} onChange={e => setAnswer(e.target.value)} />
                  <button>Responder</button>
                </form>
              )}
            </>
          )}
          {playback.state === 'finished' && <button onClick={onReplay}>Volver a empezar</button>}
        </div>
      )}
      {student && playback.state === 'waiting' && gate.kind === 'object' && touchedObject && (
        <button className={styles.objectContinue} onClick={() => respond('object', touchedObject)}>
          Objeto observado · Continuar →
        </button>
      )}
      {student && sentence && (
        <button className={styles.studentReplay} onClick={onListen}>
          {buttonIcon('sound', 'Escuchar de nuevo')}
        </button>
      )}
    </section>
  );
}
