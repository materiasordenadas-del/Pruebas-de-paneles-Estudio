"use client";

import type { RefObject } from 'react';
import type { StudioDirector } from '@/features/story-studio/director';
import type { Gate, Sequence, Shot, StudioProject, StudioScene, StudioSource, Vec3 } from '@/features/story-studio/model';
import {
  DEFAULT_VIEWPORT_GUIDES,
  type AspectMask,
  type GizmoSpace,
  type GizmoTool,
  type QuickCameraView,
  type ViewportGuidesState,
} from '@/features/story-studio/studio-workspace';
import type { EngineHost } from '../../EngineStage';
import stageStyles from '../../engine-stage.module.css';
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
import { ViewportGuidesOverlay, type RenderStatsSnapshot } from './ViewportGuidesOverlay';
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
  gizmoTool?: GizmoTool;
  onGizmoToolChange?: (tool: GizmoTool) => void;
  gizmoSpace?: GizmoSpace;
  onGizmoSpaceChange?: (space: GizmoSpace) => void;
  snapEnabled?: boolean;
  onSnapEnabledChange?: (enabled: boolean) => void;
  viewportGuides?: ViewportGuidesState;
  onViewportGuidesChange?: (patch: Partial<ViewportGuidesState>) => void;
  onQuickView?: (view: QuickCameraView) => void;
  onFrameSelected?: () => void;
  renderStats?: RenderStatsSnapshot | null;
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
 * Visor 3D del Estudio: lienzo compartido, barra de dirección 3D blanca de 3 bloques
 * (Transformación, Cámara y Encuadre, Vistas y Guías), guías cinematográficas 2D y transporte.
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
  gizmoTool = 'select',
  onGizmoToolChange,
  gizmoSpace = 'world',
  onGizmoSpaceChange,
  snapEnabled = false,
  onSnapEnabledChange,
  viewportGuides,
  onViewportGuidesChange,
  onQuickView,
  onFrameSelected,
  renderStats,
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

  const guides: ViewportGuidesState = viewportGuides ?? { ...DEFAULT_VIEWPORT_GUIDES, safeZones };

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
      ) : host || inWorkspace ? (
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
      {!student && <ViewportGuidesOverlay guides={guides} renderStats={renderStats} />}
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
        <div className={styles.viewportTop} data-testid="viewport-director-bar">
          {/* Bloque Izquierdo: Transformación 3D */}
          <div className={styles.barGroup} role="toolbar" aria-label="Herramientas de transformación 3D">
            <button
              type="button"
              aria-label="Seleccionar (Q)"
              aria-pressed={gizmoTool === 'select'}
              title="Seleccionar en 3D (Q)"
              onClick={() => onGizmoToolChange?.('select')}
            >
              <StudioIcon name="cursor" />
              <span className={styles.toolLabel}>Seleccionar</span>
              <span className={styles.kbdHint}>Q</span>
            </button>
            <button
              type="button"
              aria-label="Mover (W)"
              aria-pressed={gizmoTool === 'translate'}
              title="Mover en 3D por ejes X/Y/Z (W)"
              onClick={() => onGizmoToolChange?.('translate')}
            >
              <StudioIcon name="move" />
              <span className={styles.toolLabel}>Mover</span>
              <span className={styles.kbdHint}>W</span>
            </button>
            <button
              type="button"
              aria-label="Rotar (E)"
              aria-pressed={gizmoTool === 'rotate'}
              title="Rotar en 3D (E)"
              onClick={() => onGizmoToolChange?.('rotate')}
            >
              <StudioIcon name="rotate" />
              <span className={styles.toolLabel}>Rotar</span>
              <span className={styles.kbdHint}>E</span>
            </button>
            <span className={styles.barDivider} aria-hidden="true" />
            <button
              type="button"
              aria-pressed={gizmoSpace === 'local'}
              title="Alternar coordenadas Mundo / Local (X)"
              onClick={() => onGizmoSpaceChange?.(gizmoSpace === 'world' ? 'local' : 'world')}
            >
              {gizmoSpace === 'world' ? 'Mundo' : 'Local'}
            </button>
            <button
              type="button"
              aria-pressed={snapEnabled}
              title="Ajuste magnético a rejilla: 0,5 m / 15°"
              onClick={() => onSnapEnabledChange?.(!snapEnabled)}
            >
              Snap
            </button>
          </div>

          {/* Bloque Central: Cámara y Encuadre */}
          <div className={styles.barGroup} role="toolbar" aria-label="Cámara y encuadre">
            {setCameraView && (
              <button
                type="button"
                data-artefacto="libre"
                aria-pressed={cameraView === 'free'}
                title="Alterna entre la cámara de la historia y la Vista libre"
                onClick={() => setCameraView(cameraView === 'free' ? 'camera' : 'free')}
              >
                <StudioIcon name="look" />
                <span>{cameraView === 'free' ? 'Vista libre' : 'Cámara activa'}</span>
              </button>
            )}
            <button
              type="button"
              className={scene.cameraLocked ? styles.lockActive : undefined}
              aria-pressed={!!scene.cameraLocked}
              title={
                scene.cameraLocked
                  ? 'La cámara del estudiante está fijada. Pulsa para desbloquearla.'
                  : 'Fija la cámara del estudiante y pasa a Vista libre para editar sin alterar el plano.'
              }
              onClick={toggleCameraLock}
            >
              <StudioIcon name="lock" />
              <span>{scene.cameraLocked ? 'Fijada' : 'Fijar cámara'}</span>
            </button>
            {cameraView === 'free' && (
              <button
                type="button"
                aria-label="PiP estudiante"
                aria-pressed={studentInset}
                title="Mostrar u ocultar el recuadro PiP de lo que ve el estudiante"
                onClick={() => setStudentInset(v => !v)}
              >
                PiP<span className={styles.toolLabel}> estudiante</span>
              </button>
            )}
            <button
              type="button"
              aria-label="Capturar plano"
              title="Guardar el encuadre actual en el plano de la escena"
              disabled={!!scene.cameraLocked}
              onClick={() =>
                captureCamera(({ shot }) =>
                  edit(copy => {
                    copy.scenes.find(s => s.id === scene.id)!.shot = shot;
                  }),
                )
              }
            >
              <StudioIcon name="camera" />
              <span>Capturar<span className={styles.toolLabel}> plano</span></span>
            </button>
          </div>

          {/* Bloque Derecho: Vistas y Guías */}
          <div className={styles.barGroup}>
            {focusMode && (
              <button
                type="button"
                aria-pressed={focusMode}
                title="Salir del modo Enfoque y restaurar paneles"
                onClick={() => setFocusMode(false)}
              >
                Salir de Enfoque
              </button>
            )}
            <details className={styles.layoutOptions}>
              <summary>
                <StudioIcon name="grid" />
                <span>Vistas y guías</span>
              </summary>
              <div className={styles.menuPopover}>
                <div className={styles.menuSection}>
                  <span className={styles.menuHeading}>Vistas rápidas</span>
                  <div className={styles.quickViewsGrid}>
                    <button type="button" onClick={() => onQuickView?.('perspective')}>
                      Perspectiva
                    </button>
                    <button type="button" onClick={() => onQuickView?.('top')}>
                      Superior
                    </button>
                    <button type="button" onClick={() => onQuickView?.('front')}>
                      Frontal
                    </button>
                    <button type="button" onClick={() => onQuickView?.('side')}>
                      Lateral
                    </button>
                  </div>
                  <button type="button" className={styles.menuResetBtn} onClick={() => onFrameSelected?.()}>
                    Encuadrar selección (F)
                  </button>
                </div>

                <div className={styles.menuSection}>
                  <span className={styles.menuHeading}>Guías del visor</span>
                  <label className={styles.layoutCheck}>
                    <input
                      type="checkbox"
                      checked={guides.grid}
                      onChange={e => onViewportGuidesChange?.({ grid: e.target.checked })}
                    />
                    Rejilla 3D
                  </label>
                  <label className={styles.layoutCheck}>
                    <input
                      type="checkbox"
                      checked={guides.ruleOfThirds}
                      onChange={e => onViewportGuidesChange?.({ ruleOfThirds: e.target.checked })}
                    />
                    Regla de tercios
                  </label>
                  <label className={styles.layoutCheck}>
                    <input
                      type="checkbox"
                      checked={guides.safeZones}
                      onChange={e => onViewportGuidesChange?.({ safeZones: e.target.checked })}
                    />
                    Zonas seguras
                  </label>
                  <label className={styles.layoutCheck}>
                    <input
                      type="checkbox"
                      checked={guides.stats}
                      onChange={e => onViewportGuidesChange?.({ stats: e.target.checked })}
                    />
                    Métricas de render
                  </label>
                  <span className={styles.menuHeading} style={{ marginTop: 4 }}>
                    Máscara cinematográfica
                  </span>
                  <div className={styles.maskRow}>
                    {(['none', '16:9', '2.39:1'] as AspectMask[]).map(mode => (
                      <button
                        key={mode}
                        type="button"
                        aria-pressed={guides.aspectMask === mode}
                        onClick={() => onViewportGuidesChange?.({ aspectMask: mode })}
                      >
                        {mode === 'none' ? 'Libre' : mode}
                      </button>
                    ))}
                  </div>
                </div>

                <div className={styles.menuSection}>
                  <span className={styles.menuHeading}>Paneles del espacio</span>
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
                    Izquierda · {panelWidths.library} px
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
                  <button type="button" className={styles.menuResetBtn} onClick={resetLayout}>
                    Restablecer paneles
                  </button>
                </div>
              </div>
            </details>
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
