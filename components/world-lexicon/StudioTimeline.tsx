"use client";

import { useEffect, useRef, useState } from 'react';
import { Timeline, type TimelineState } from '@xzdarcy/react-timeline-editor';
import type { TimelineRow } from '@xzdarcy/timeline-engine';
import '@xzdarcy/react-timeline-editor/dist/react-timeline-editor.css';
import { cueEnd, type Cue, type CustomTrackKind, type Sequence, type StudioScene } from '@/features/story-studio/model';
import { cueTrack, snapCue } from '@/features/story-studio/editing';
import type { LoopCueMode } from '@/features/story-studio/timeline-ops';
import type { TrackKey } from '@/features/story-studio/timing';
import { TimelineContextMenu, type TimelineMenuTarget } from './studio/chrome/TimelineContextMenu';
import { GallopWaveform } from './studio/chrome/GallopWaveform';
import styles from './studio/chrome/StudioTimeline.module.css';

const names = { camera: 'Cámara', actor: 'Actuación', dialogue: 'Diálogo', sound: 'Sonido', light: 'Luz' };
const actorNames = { idle: 'Esperar', walk: 'Caminar', turn: 'Girar', look: 'Mirar', talk: 'Hablar', listen: 'Escuchar', wave: 'Saludar', nod: 'Asentir' };
const GALLOP_ROW = 'gallop-audio';
const GALLOP_ROW_HEIGHT = 48;

export type StudioTimelineActions = {
  student: boolean;
  clipboard: Cue | null;
  canUndo: boolean;
  canRedo: boolean;
  onCopyCue: (cue: Cue) => void;
  onCutCue: (cue: Cue) => void;
  onPasteCue: (options: { at: number; targetTrack?: TrackKey; avoidOverlap?: boolean }) => void;
  onDuplicateCue: (cueId: string) => void;
  onSplitCue: (cueId: string, at: number) => void;
  onTrimCue: (cueId: string, edge: 'start' | 'end', targetTime: number) => void;
  onLoopCue: (cueId: string, mode: LoopCueMode) => void;
  onResizeCue: (cueId: string, duration: number) => void;
  onMoveCueTo: (cueId: string, at: number) => void;
  onChainCueToPrevious: (cueId: string) => void;
  onDeleteCue: (cueId: string) => void;
  onRippleDeleteCue: (cueId: string) => void;
  onClearTrack: (track: TrackKey) => void;
  onAddCueOnTrack: (track: TrackKey, at: number) => void;
  onToggleMagnet: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onOpenWorkshop?: (editor: 'body' | 'face', actorId?: string) => void;
  selectedCameraId?: string | null;
  onInspectTrack?: (track: string, cueId?: string) => void;
  onPreviewLight?: (light: { sol: number; luna: number; temperatura?: number; anguloSol?: number; niebla?: number } | null) => void;
  onSelectCameraRig?: (cameraId: string) => void;
  onCameraGizmo?: (cameraId: string, mode: 'translate' | 'rotate') => void;
  onPilotCamera?: (cameraId: string) => void;
  onEditCameraBody?: (cameraId: string, kind: 'static' | 'follow' | 'path' | 'orbit') => void;
  onEditCameraAim?: (cameraId: string, kind: 'fixed' | 'actor' | 'group' | 'point') => void;
  onAddCameraCue?: (kind: 'cut' | 'blend' | 'move', cameraId: string, at: number) => void;
  onAddTrack?: (opts: { kind: CustomTrackKind; name?: string; actorId?: string }) => void;
  onRenameTrack?: (trackId: string, name: string) => void;
  onDeleteTrack?: (trackId: string) => void;
};

export function StudioTimeline({
  scene,
  sequence,
  time,
  selectedId,
  snap = true,
  onSeek,
  onEdit,
  onSelect,
  actions,
}: {
  scene: StudioScene;
  sequence: Sequence;
  time: number;
  selectedId?: string | null;
  snap?: boolean;
  onSeek: (time: number) => void;
  onEdit: (cues: Cue[]) => void;
  onSelect: (id: string) => void;
  actions?: StudioTimelineActions;
}) {
  const ref = useRef<TimelineState>(null);
  const trackRows = useRef<HTMLDivElement>(null);
  const [scaleWidth, setScaleWidth] = useState(100);
  const [menuTarget, setMenuTarget] = useState<TimelineMenuTarget | null>(null);
  useEffect(() => { ref.current?.setTime(time); }, [time]);

  // «Cámara» es el Switcher (cues antiguos y cambios de cámara); cada cámara que se mueve tiene su pista de movimientos.
  const moving = (scene.cameras ?? []).filter(c => c.body.kind === 'path' || c.body.kind === 'orbit' || sequence.cues.some(q => q.kind === 'cameraMove' && q.cameraId === c.id));
  const customTracks = sequence.customTracks ?? [];
  const keys: TrackKey[] = [
    'camera',
    ...moving.map(c => `camera:${c.id}` as TrackKey),
    ...scene.actors.map(a => `actor:${a.id}` as TrackKey),
    'dialogue',
    'sound',
    'light',
    ...customTracks.map(t => `custom:${t.id}` as TrackKey),
  ];
  const rows: TimelineRow[] = keys.map(id => ({
    id,
    actions: sequence.cues
      .filter(c => cueTrack(c) === id)
      .map(c => ({ id: c.id, start: c.at, end: cueEnd(c), effectId: c.kind, selected: c.id === selectedId })),
  }));
  const waves = new Map<string, Extract<Cue, { kind: 'actor' }>>();
  if (scene.zoneId === 'colina-esmeralda') for (const cue of sequence.cues) {
    if (cue.kind === 'actor' && cue.behavior?.characterId === 'rocinante' &&
      (/\bgalope\b/i.test(cue.behavior.name) || cue.gallopEnvelope !== undefined || cue.gallopVolume !== undefined)) {
      waves.set(`${GALLOP_ROW}:${cue.id}`, cue);
    }
  }
  if (waves.size) {
    const first = waves.values().next().value!;
    rows.splice(rows.findIndex(row => row.id === `actor:${first.actorId}`) + 1, 0, {
      id: GALLOP_ROW,
      rowHeight: GALLOP_ROW_HEIGHT,
      actions: Array.from(waves, ([id, cue]) => ({
        id, start: cue.at, end: cueEnd(cue), effectId: GALLOP_ROW, flexible: false, movable: false,
      })),
    });
  }
  const trackLabel = (k: string) =>
    k.startsWith('custom:')
      ? customTracks.find(t => t.id === k.slice(7))?.name ?? 'Pista personalizada'
      : k.startsWith('actor:')
        ? scene.actors.find(a => a.id === k.slice(6))?.name ?? 'Personaje'
        : k.startsWith('camera:')
          ? `↳ ${scene.cameras?.find(c => c.id === k.slice(7))?.name ?? 'Cámara'}`
          : names[k as keyof typeof names] ?? k;

  const cueLabel = (cue: Cue) =>
    cue.kind === 'camera'
      ? cue.label
      : cue.kind === 'cameraSwitch'
        ? `${cue.transition.kind === 'cut' ? '✂' : '⤳'} ${scene.cameras?.find(c => c.id === cue.cameraId)?.name ?? cue.label}`
        : cue.kind === 'cameraMove'
          ? `Movimiento ${Math.round(cue.from * 100)}→${Math.round(cue.to * 100)} %`
          : cue.kind === 'actor'
            ? cue.behavior?.name ?? actorNames[cue.action]
            : cue.kind === 'dialogue'
              ? 'Intervención'
              : cue.label;

  const openQuickMenuFromButton = (e: React.MouseEvent<HTMLButtonElement>) => {
    if (!actions) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const selectedCue = selectedId ? sequence.cues.find(c => c.id === selectedId) : undefined;
    if (selectedCue) {
      setMenuTarget({
        kind: 'cue',
        cue: selectedCue,
        track: cueTrack(selectedCue),
        clickTime: time,
        x: rect.right,
        y: rect.top,
        source: 'button',
      });
    } else {
      const firstTrack = keys[0];
      setMenuTarget({
        kind: 'track',
        track: firstTrack,
        trackLabel: trackLabel(firstTrack),
        clickTime: time,
        x: rect.right,
        y: rect.top,
        source: 'button',
      });
    }
  };

  return (
    <div className={styles.timelineBody}>
      <div className={styles.trackLabels}>
        <span>
          Tiempo local
          <button type="button" aria-label="Alejar línea de tiempo" onClick={() => setScaleWidth(value => Math.max(25, value - 25))}>−</button>
          <button type="button" aria-label="Acercar línea de tiempo" onClick={() => setScaleWidth(value => Math.min(300, value + 25))}>＋</button>
          {actions && (
            <button
              type="button"
              className={styles.menuButton}
              aria-label="Opciones rápidas de secuencia"
              aria-haspopup="menu"
              aria-expanded={menuTarget !== null}
              title="Opciones rápidas (también disponibles con clic derecho en cualquier clip o pista)"
              onClick={openQuickMenuFromButton}
            >
              ⋮
            </button>
          )}
        </span>
        <div className={styles.trackRows} ref={trackRows}>
        {rows.map(({ id: k }) => k === GALLOP_ROW ? (
          <span key={k} className={styles.gallopTrackLabel} style={{ height: GALLOP_ROW_HEIGHT }} title="Clic para añadir puntos. Arrastra para ajustar la intensidad.">
            Galope · audio
          </span>
        ) : (
          <span
            key={k}
            onContextMenu={e => {
              if (!actions) return;
              e.preventDefault();
              setMenuTarget({
                kind: 'track',
                track: k as TrackKey,
                trackLabel: trackLabel(k),
                clickTime: time,
                x: e.clientX,
                y: e.clientY,
                source: 'pointer',
              });
            }}
          >
            {trackLabel(k)}
          </span>
        ))}
        </div>
      </div>
      <Timeline
        key={sequence.id}
        ref={ref}
        editorData={rows}
        effects={{
          camera: { id: 'camera' },
          cameraSwitch: { id: 'cameraSwitch' },
          cameraMove: { id: 'cameraMove' },
          actor: { id: 'actor' },
          dialogue: { id: 'dialogue' },
          sound: { id: 'sound' },
          light: { id: 'light' },
          [GALLOP_ROW]: { id: GALLOP_ROW },
        }}
        scale={2}
        scaleWidth={scaleWidth}
        rowHeight={30}
        minScaleCount={8}
        gridSnap={snap}
        dragLine
        style={{ flex: 1, width: '100%', height: '100%', minHeight: 156, background: '#ffffff' }}
        getScaleRender={v => `${v}s`}
        getActionRender={action => {
          const wave = waves.get(action.id);
          if (wave) {
            return <GallopWaveform
              key={wave.id}
              cue={wave}
              editable={!actions?.student}
              onChange={points => onEdit(sequence.cues.map(c => c.kind === 'actor' && c.id === wave.id ? { ...c, gallopEnvelope: points } : c))}
            />;
          }
          const cue = sequence.cues.find(c => c.id === action.id);
          if (!cue) return null;
          const text = cueLabel(cue);
          return (
            <span
              title={`${text} · ${cue.at.toFixed(2)} s → ${(cue.at + cue.duration).toFixed(2)} s · Clic derecho para opciones`}
              className={styles.timelineClip}
              data-kind={cue.kind === 'cameraSwitch' || cue.kind === 'cameraMove' ? 'camera' : cue.kind}
              data-selected={cue.id === selectedId}
            >
              {text}
            </span>
          );
        }}
        onClickAction={(_, { action }) => { if (!waves.has(action.id)) onSelect(action.id); }}
        onScroll={({ scrollTop }) => { if (trackRows.current) trackRows.current.scrollTop = scrollTop; }}
        onContextMenuAction={(e, { action, time: clickTime }) => {
          if (!actions) return;
          e.preventDefault();
          e.stopPropagation();
          const cue = sequence.cues.find(c => c.id === action.id);
          if (!cue) return;
          onSelect(cue.id);
          setMenuTarget({
            kind: 'cue',
            cue,
            track: cueTrack(cue),
            clickTime: Math.max(0, clickTime),
            x: e.clientX,
            y: e.clientY,
            source: 'pointer',
          });
        }}
        onContextMenuRow={(e, { row, time: clickTime }) => {
          if (!actions || row.id === GALLOP_ROW) return;
          e.preventDefault();
          const track = row.id as TrackKey;
          setMenuTarget({
            kind: 'track',
            track,
            trackLabel: trackLabel(track),
            clickTime: Math.max(0, clickTime),
            x: e.clientX,
            y: e.clientY,
            source: 'pointer',
          });
        }}
        onClickTimeArea={t => { onSeek(t); return true; }}
        onChange={next => {
          const positions = new Map(next.flatMap(r => r.actions.map(a => [a.id, a] as const)));
          onEdit(sequence.cues.map(c => {
            const action = positions.get(c.id);
            if (!action) return c;
            const at = Math.max(0, action.start), duration = Math.max(.05, action.end - action.start);
            if (Math.abs(at - c.at) < 1e-6 && Math.abs(duration - c.duration) < 1e-6) return c;
            // Magnetic edges: a moved or resized cue sticks to the start/end of the others.
            const snapped = snap ? snapCue(sequence, c.id, at, duration) : { at, duration };
            // La transición de una cámara nunca supera la duración de su toma.
            return {
              ...c,
              ...snapped,
              ...(c.kind === 'camera' ? { shot: { ...c.shot, transition: Math.min(c.shot.transition, snapped.duration) } } : {}),
              ...(c.kind === 'cameraSwitch' && c.transition.kind === 'blend'
                ? { transition: { ...c.transition, duration: Math.max(.05, Math.min(c.transition.duration, snapped.duration)) } }
                : {}),
            } as Cue;
          }));
        }}
      />
      {actions && (
        <TimelineContextMenu
          target={menuTarget}
          onClose={() => setMenuTarget(null)}
          scene={scene}
          sequence={sequence}
          playhead={time}
          magnet={snap}
          student={actions.student}
          clipboard={actions.clipboard}
          canUndo={actions.canUndo}
          canRedo={actions.canRedo}
          cueLabel={cueLabel}
          onCopyCue={actions.onCopyCue}
          onCutCue={actions.onCutCue}
          onPasteCue={actions.onPasteCue}
          onDuplicateCue={actions.onDuplicateCue}
          onSplitCue={actions.onSplitCue}
          onTrimCue={actions.onTrimCue}
          onLoopCue={actions.onLoopCue}
          onResizeCue={actions.onResizeCue}
          onMoveCueTo={actions.onMoveCueTo}
          onChainCueToPrevious={actions.onChainCueToPrevious}
          onDeleteCue={actions.onDeleteCue}
          onRippleDeleteCue={actions.onRippleDeleteCue}
          onClearTrack={actions.onClearTrack}
          onAddCueOnTrack={actions.onAddCueOnTrack}
          onSeek={onSeek}
          onToggleMagnet={actions.onToggleMagnet}
          onUndo={actions.onUndo}
          onRedo={actions.onRedo}
          onOpenWorkshop={actions.onOpenWorkshop}
          onDeleteTrack={actions.onDeleteTrack}
        />
      )}
    </div>
  );
}
