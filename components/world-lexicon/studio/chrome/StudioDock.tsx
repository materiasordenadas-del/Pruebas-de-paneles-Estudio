"use client";

import dynamic from 'next/dynamic';
import type { FlowIssue } from '@/features/story-studio/editing';
import type { Cue, Sequence, StudioProject, StudioScene, StudioSource } from '@/features/story-studio/model';
import type { StudioTimelineActions } from '../../StudioTimeline';
import { StudioStoryboard } from '../../StudioStoryboard';
import { StudioStoryStrip } from '../../StudioStoryStrip';
import type { PointerSplitEvent } from '../hooks/useStudioLayout';
import { buttonIcon } from '../StudioIcon';
import type { DockTab, FlowView } from '../studio-constants';
import styles from './StudioDock.module.css';

const Flow = dynamic(() => import('../../StudioFlow').then(m => m.StudioFlow), { ssr: false });
const Timeline = dynamic(() => import('../../StudioTimeline').then(m => m.StudioTimeline), { ssr: false });

export type StudioDockProps = {
  dockTab: DockTab;
  setDockTab: (tab: DockTab) => void;
  flowView: FlowView;
  setFlowView: (view: FlowView) => void;
  showTime: boolean;
  setShowTime: (show: boolean) => void;
  magnet: boolean;
  setMagnet: (on: boolean) => void;
  student: boolean;
  project: StudioProject;
  source: StudioSource;
  scene: StudioScene;
  sequence: Sequence;
  duration: number;
  playbackTime: number;
  playingSequenceId: string | null;
  selectedCueId: string | null;
  explicitCueId: string | null;
  issues: Map<string, FlowIssue[]>;
  scenarios: { id: string; label: string }[];
  onDockGripDown: (e: PointerSplitEvent) => void;
  onDockGripToggle: () => void;
  onSelectSequence: (id: string) => void;
  onReorderSequence: (id: string, to: number) => void;
  onAddScene: () => void;
  onAddMoment: () => void;
  onSeek: (time: number) => void;
  onEditCues: (cues: Cue[]) => void;
  onSelectCue: (id: string) => void;
  onSelectSceneFromBoard: (sceneId: string) => void;
  onSelectFlowNode: (id: string, gate?: boolean) => void;
  onSelectFlowCue: (id: string) => void;
  onChangeProject: (next: StudioProject) => boolean;
  timelineActions?: StudioTimelineActions;
};

/**
 * Panel inferior del Estudio: cronología de historia (`StudioStoryStrip`),
 * línea de tiempo (`StudioTimeline`) y vistas de dirección (`StudioStoryboard` / `StudioFlow`).
 */
export function StudioDock({
  dockTab,
  setDockTab,
  flowView,
  setFlowView,
  showTime,
  setShowTime,
  magnet,
  setMagnet,
  student,
  project,
  source,
  scene,
  sequence,
  duration,
  playbackTime,
  playingSequenceId,
  selectedCueId,
  explicitCueId,
  issues,
  scenarios,
  onDockGripDown,
  onDockGripToggle,
  onSelectSequence,
  onReorderSequence,
  onAddScene,
  onAddMoment,
  onSeek,
  onEditCues,
  onSelectCue,
  onSelectSceneFromBoard,
  onSelectFlowNode,
  onSelectFlowCue,
  onChangeProject,
  timelineActions,
}: StudioDockProps) {
  return (
    <section className={styles.dock} data-studio-role="dock" aria-label={dockTab === 'sequence' ? 'Sincronización del momento' : 'Flujo narrativo'}>
      <div
        className={styles.dockGrip}
        role="separator"
        aria-orientation="horizontal"
        aria-label="Altura del panel inferior"
        title="Arrastra para cambiar la altura del panel · doble clic: solo la cabecera / restaurar"
        onPointerDown={onDockGripDown}
        onDoubleClick={onDockGripToggle}
      />
      <div className={styles.dockHead}>
        <div className={styles.dockTabs} role="tablist" aria-label="Panel inferior">
          <button role="tab" aria-selected={dockTab === 'sequence'} onClick={() => setDockTab('sequence')}>
            Secuencia
          </button>
          <button role="tab" aria-selected={dockTab === 'direction'} onClick={() => setDockTab('direction')}>
            Dirección
          </button>
        </div>
        <span className={styles.subtle}>
          <strong>
            Escena {String(project.scenes.findIndex(s => s.id === scene.id) + 1).padStart(2, '0')} · {sequence.name}
          </strong>{' '}
          · {duration.toFixed(1)} s
        </span>
        <span className={styles.spacer} />
        {dockTab === 'sequence' ? (
          <button
            className={styles.switch}
            aria-pressed={magnet}
            title="Imán: las acciones se pegan a los bordes de las demás"
            onClick={() => setMagnet(!magnet)}
          >
            Imán
            <i aria-hidden="true" />
          </button>
        ) : (
          <button onClick={flowView === 'scenes' ? onAddScene : onAddMoment}>
            {buttonIcon('plus', flowView === 'scenes' ? 'Escena' : 'Momento')}
          </button>
        )}
        <button aria-expanded={showTime} onClick={() => setShowTime(!showTime)}>
          {showTime ? 'Ocultar' : 'Mostrar'}
        </button>
      </div>
      <StudioStoryStrip
        project={project}
        selectedId={sequence.id}
        playingId={playingSequenceId}
        issues={issues}
        onSelect={onSelectSequence}
        onMove={onReorderSequence}
      />
      {showTime &&
        (dockTab === 'sequence' ? (
          <Timeline
            scene={scene}
            sequence={sequence}
            time={playbackTime}
            selectedId={explicitCueId}
            snap={magnet}
            onSeek={onSeek}
            onEdit={onEditCues}
            onSelect={onSelectCue}
            actions={timelineActions}
          />
        ) : (
          <>
            <div className={styles.directionTabs} role="tablist" aria-label="Vistas de dirección">
              {(
                [
                  ['scenes', 'Escenas'],
                  ['moments', 'Momentos'],
                  ['routes', 'Rutas y decisiones'],
                  ['actions', 'Acciones'],
                ] as const
              ).map(([id, label]) => (
                <button key={id} role="tab" aria-selected={flowView === id} onClick={() => setFlowView(id)}>
                  {label}
                </button>
              ))}
            </div>
            <div className={styles.flowCanvas}>
              {!student &&
                (flowView === 'scenes' || flowView === 'moments' ? (
                  <StudioStoryboard
                    project={project}
                    sceneId={scene.id}
                    sequenceId={sequence.id}
                    view={flowView}
                    scenarios={scenarios}
                    onScene={onSelectSceneFromBoard}
                    onMoment={onSelectSequence}
                    onEdit={onChangeProject}
                    onAdd={flowView === 'scenes' ? onAddScene : onAddMoment}
                  />
                ) : (
                  <Flow
                    project={project}
                    source={source}
                    sceneId={scene.id}
                    selectedId={sequence.id}
                    selectedCueId={selectedCueId}
                    detail={flowView === 'actions'}
                    issues={issues}
                    onSelect={onSelectFlowNode}
                    onCueSelect={onSelectFlowCue}
                    onChange={onChangeProject}
                  />
                ))}
            </div>
          </>
        ))}
    </section>
  );
}
