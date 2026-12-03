"use client";

/**
 * Secuencia Pro: COPIA de prueba del panel «Secuencia» (StudioTimeline.tsx), que no se toca.
 * Diferencias con el original:
 *  - Pista «Luz» alta con las curvas de sol y luna dibujadas dentro de cada transición; se editan arrastrando sus
 *    claves; doble clic en la pista añade una clave; clic derecho: preajustes, curva, duración.
 *  - Pista «Sonido» con línea de volumen arrastrable (y dB); clic derecho: volumen, alargar/recortar al cursor.
 *  - «Galope · audio» se puede estirar por los bordes (alarga o acorta la actuación) y tiene ganancia y fundidos.
 *  - Zoom con Ctrl + rueda y botón «Ajustar»; leyenda de colores.
 * Todo produce cues del modelo actual: se guarda, se reabre y se reproduce como lo editado en el panel original.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { Timeline, type TimelineState } from '@xzdarcy/react-timeline-editor';
import type { TimelineRow } from '@xzdarcy/timeline-engine';
import '@xzdarcy/react-timeline-editor/dist/react-timeline-editor.css';
import { cueEnd, type Cue } from '@/features/story-studio/model';
import { cueTrack, snapCue } from '@/features/story-studio/editing';
import { DEFAULT_LIGHT, LIGHT_PRESETS, type SceneLight } from '@/features/story-studio/light';
import type { CameraEasing } from '@/features/story-studio/motion-easing';
import {
  fadeGallop, flatGallop, gainGallop, gallopPoints, insertLightCue, setCueEasing, setLightTarget, setSoundVolume,
} from '@/features/story-studio/secuencia-pro';
import type { TrackKey } from '@/features/story-studio/timing';
import type { StudioTimelineActions } from '../../StudioTimeline';
import { TimelineContextMenu, type TimelineMenuTarget } from '../chrome/TimelineContextMenu';
import { GallopWaveform } from '../chrome/GallopWaveform';
import base from '../chrome/StudioTimeline.module.css';
import { LightLane } from './LightLane';
import { SoundLane } from './SoundLane';
import { LaneMenu, type LaneMenuItem } from './LaneMenu';
import styles from './SecuenciaPro.module.css';

type Props = Parameters<typeof import('../../StudioTimeline').StudioTimeline>[0];
type ActorCue = Extract<Cue, { kind: 'actor' }>;
type LaneTarget = { x: number; y: number; time: number; track: 'light' | 'sound' | 'gallop'; cueId?: string };

const names = { camera: 'Cámara', actor: 'Actuación', dialogue: 'Diálogo', sound: 'Sonido', light: 'Luz' };
const actorNames = { idle: 'Esperar', walk: 'Caminar', turn: 'Girar', look: 'Mirar', talk: 'Hablar', listen: 'Escuchar', wave: 'Saludar', nod: 'Asentir' };
const GALLOP_ROW = 'gallop-audio';
const HEIGHTS: Record<string, number> = { light: 68, sound: 46, [GALLOP_ROW]: 56 };
const ROW = 30;
const EASINGS: [CameraEasing, string][] = [['linear', 'Lineal'], ['easeIn', 'Entra'], ['easeOut', 'Sale'], ['easeInOut', 'Suave']];
const VOLUMES: [number, string][] = [[1, '100 %'], [.71, '−3 dB'], [.5, '−6 dB'], [.25, '−12 dB'], [0, 'Silencio']];

export function SecuenciaPro({ scene, sequence, time, selectedId, snap = true, onSeek, onEdit, onSelect, actions }: Props) {
  const ref = useRef<TimelineState>(null);
  const body = useRef<HTMLDivElement>(null);
  const trackRows = useRef<HTMLDivElement>(null);
  const [scaleWidth, setScaleWidth] = useState(100);
  const [menuTarget, setMenuTarget] = useState<TimelineMenuTarget | null>(null);
  const [lane, setLane] = useState<LaneTarget | null>(null);
  const editable = !actions?.student;
  const start: SceneLight = scene.light ?? DEFAULT_LIGHT;
  useEffect(() => { ref.current?.setTime(time); }, [time]);

  // Ctrl + rueda: zoom de la línea de tiempo (la rueda sola sigue desplazando).
  useEffect(() => {
    const el = body.current;
    if (!el) return;
    const wheel = (e: WheelEvent) => {
      if (!e.ctrlKey) return;
      e.preventDefault();
      setScaleWidth(v => Math.round(Math.min(400, Math.max(20, v * (e.deltaY < 0 ? 1.15 : 1 / 1.15)))));
    };
    el.addEventListener('wheel', wheel, { passive: false });
    return () => el.removeEventListener('wheel', wheel);
  }, []);

  const moving = (scene.cameras ?? []).filter(c => c.body.kind === 'path' || c.body.kind === 'orbit' || sequence.cues.some(q => q.kind === 'cameraMove' && q.cameraId === c.id));
  const keys: TrackKey[] = [
    'camera',
    ...moving.map(c => `camera:${c.id}` as TrackKey),
    ...scene.actors.map(a => `actor:${a.id}` as TrackKey),
    'dialogue',
    'sound',
    'light',
  ];
  const rows: TimelineRow[] = keys.map(id => ({
    id,
    rowHeight: HEIGHTS[id] ?? ROW,
    actions: sequence.cues
      .filter(c => cueTrack(c) === id)
      .map(c => ({ id: c.id, start: c.at, end: cueEnd(c), effectId: c.kind, selected: c.id === selectedId })),
  }));
  const waves = new Map<string, ActorCue>();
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
      rowHeight: HEIGHTS[GALLOP_ROW],
      // A diferencia del original, los bordes se pueden estirar: alargan o acortan la actuación del galope.
      actions: Array.from(waves, ([id, cue]) => ({
        id, start: cue.at, end: cueEnd(cue), effectId: GALLOP_ROW, flexible: editable, movable: false,
      })),
    });
  }
  const trackLabel = (k: string) =>
    k.startsWith('actor:')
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

  const edit = useCallback((next: Cue[]) => { if (editable) onEdit(next); }, [editable, onEdit]);
  const fit = () => {
    const w = body.current?.clientWidth ?? 800;
    const span = Math.max(4, ...sequence.cues.map(cueEnd), sequence.duration ?? 0);
    // scale=2 s por división; deja 140 px para las etiquetas y un margen.
    setScaleWidth(Math.round(Math.min(400, Math.max(20, (w - 170) / (span / 2)))));
  };

  const openClipMenu = (cue: Cue, x: number, y: number, clickTime: number) => setMenuTarget({
    kind: 'cue', cue, track: cueTrack(cue), clickTime: Math.max(0, clickTime), x, y, source: 'pointer',
  });
  const openRowMenu = (track: TrackKey, x: number, y: number, clickTime: number) => setMenuTarget({
    kind: 'track', track, trackLabel: trackLabel(track), clickTime: Math.max(0, clickTime), x, y, source: 'pointer',
  });

  const laneItems = (t: LaneTarget): { title: string; items: LaneMenuItem[] } => {
    const cue = t.cueId ? sequence.cues.find(c => c.id === t.cueId) : undefined;
    const more: LaneMenuItem[] = actions ? [
      { kind: 'separator' },
      cue
        ? { kind: 'item', label: 'Más opciones del clip…', hint: 'copiar, dividir, bucle…', onSelect: () => openClipMenu(cue, t.x, t.y, t.time) }
        : { kind: 'item', label: 'Más opciones de la pista…', onSelect: () => openRowMenu(t.track === 'gallop' ? 'sound' : t.track, t.x, t.y, t.time) },
    ] : [];
    const presetAt = (at: number, duration: number): LaneMenuItem[] => Object.values(LIGHT_PRESETS).map(p => ({
      kind: 'item', label: p.label, hint: `${duration} s`,
      onSelect: () => { const r = insertLightCue(sequence.cues, start, at, { light: p.light, label: p.label, duration }); edit(r.cues); onSelect(r.id); },
    }));

    if (t.track === 'light' && cue?.kind === 'light') return {
      title: `Luz · ${cue.label}`,
      items: [
        { kind: 'row', label: 'Curva', options: EASINGS.map(([e, l]) => ({ label: l, checked: (cue.easing ?? 'easeInOut') === e, onSelect: () => edit(setCueEasing(sequence.cues, cue.id, e)) })) },
        { kind: 'row', label: 'Duración', options: [1, 2, 4, 8].map(d => ({ label: `${d} s`, checked: Math.abs(cue.duration - d) < .01, onSelect: () => actions?.onResizeCue(cue.id, d) })) },
        { kind: 'row', label: 'Sol', options: [0, .5, 1, 1.5].map(v => ({ label: `${v * 100}`, checked: cue.light.sol === v, onSelect: () => edit(setLightTarget(sequence.cues, cue.id, { sol: v })) })) },
        { kind: 'row', label: 'Luna', options: [0, .5, 1, 1.5].map(v => ({ label: `${v * 100}`, checked: cue.light.luna === v, onSelect: () => edit(setLightTarget(sequence.cues, cue.id, { luna: v })) })) },
        { kind: 'heading', label: 'Llevar la luz a…' },
        ...Object.values(LIGHT_PRESETS).map(p => ({
          kind: 'item' as const, label: p.label, checked: p.light.sol === cue.light.sol && p.light.luna === cue.light.luna,
          onSelect: () => edit(sequence.cues.map(c => c.id === cue.id && c.kind === 'light' ? { ...c, light: { ...p.light }, label: p.label } : c)),
        })),
        { kind: 'separator' },
        { kind: 'item', label: 'Alargar hasta el cursor', disabled: time <= cue.at + .05, onSelect: () => actions?.onResizeCue(cue.id, time - cue.at) },
        { kind: 'item', label: 'Empezar en el cursor', onSelect: () => actions?.onMoveCueTo(cue.id, time) },
        { kind: 'item', label: 'Eliminar transición', danger: true, onSelect: () => actions?.onDeleteCue(cue.id) },
        ...more,
      ],
    };
    if (t.track === 'light') return {
      title: `Luz · ${t.time.toFixed(2)} s`,
      items: [
        { kind: 'item', label: 'Añadir clave aquí', hint: 'mantiene la luz; luego arrastra', onSelect: () => { const r = insertLightCue(sequence.cues, start, t.time); edit(r.cues); onSelect(r.id); } },
        { kind: 'item', label: 'Amanecer lento', hint: '8 s → Día', onSelect: () => { const r = insertLightCue(sequence.cues, start, t.time, { light: LIGHT_PRESETS.dia.light, label: 'Amanecer', duration: 8 }); edit(r.cues); onSelect(r.id); } },
        { kind: 'item', label: 'Anochecer lento', hint: '8 s → Noche de luna', onSelect: () => { const r = insertLightCue(sequence.cues, start, t.time, { light: LIGHT_PRESETS.nocheLuna.light, label: 'Anochecer', duration: 8 }); edit(r.cues); onSelect(r.id); } },
        { kind: 'heading', label: 'Insertar preajuste (2 s)' },
        ...presetAt(t.time, 2),
        ...more,
      ],
    };
    if (t.track === 'sound' && cue?.kind === 'sound') return {
      title: `Sonido · ${cue.label}`,
      items: [
        { kind: 'row', label: 'Volumen', options: VOLUMES.map(([v, l]) => ({ label: l, checked: Math.abs(cue.volume - v) < .01, onSelect: () => edit(setSoundVolume(sequence.cues, cue.id, v)) })) },
        { kind: 'item', label: 'Subir 3 dB', onSelect: () => edit(setSoundVolume(sequence.cues, cue.id, cue.volume * 1.413)) },
        { kind: 'item', label: 'Bajar 3 dB', onSelect: () => edit(setSoundVolume(sequence.cues, cue.id, cue.volume / 1.413)) },
        { kind: 'separator' },
        { kind: 'item', label: 'Alargar / acortar hasta el cursor', disabled: time <= cue.at + .05, onSelect: () => actions?.onResizeCue(cue.id, time - cue.at) },
        { kind: 'item', label: 'Recortar el inicio en el cursor', disabled: time <= cue.at || time >= cueEnd(cue), onSelect: () => actions?.onTrimCue(cue.id, 'start', time) },
        { kind: 'item', label: 'Dividir en el cursor', disabled: time <= cue.at || time >= cueEnd(cue), onSelect: () => actions?.onSplitCue(cue.id, time) },
        { kind: 'item', label: 'Repetir hasta el final del momento', onSelect: () => actions?.onLoopCue(cue.id, { kind: 'until', endTime: Math.max(sequence.duration ?? 0, ...sequence.cues.map(cueEnd)), stopAtNext: true }) },
        { kind: 'item', label: 'Eliminar sonido', danger: true, onSelect: () => actions?.onDeleteCue(cue.id) },
        ...more,
      ],
    };
    const gallop = cue?.kind === 'actor' ? cue : undefined;
    if (t.track === 'gallop' && gallop) {
      const pts = gallopPoints(gallop);
      const set = (p: typeof pts) => edit(sequence.cues.map(c => c.id === gallop.id && c.kind === 'actor' ? { ...c, gallopEnvelope: p } : c));
      return {
        title: `Galope · ${gallop.behavior?.name ?? 'audio'}`,
        items: [
          { kind: 'row', label: 'Ganancia', options: [[-6, '−6 dB'], [-3, '−3 dB'], [3, '+3 dB'], [6, '+6 dB']].map(([db, l]) => ({ label: l as string, onSelect: () => set(gainGallop(pts, db as number)) })) },
          { kind: 'row', label: 'Plano a', options: [[.5, '50 %'], [1, '100 %'], [1.5, '150 %'], [0, 'Mudo']].map(([v, l]) => ({ label: l as string, onSelect: () => set(flatGallop(v as number)) })) },
          { kind: 'row', label: 'Fundido entrada', options: [.5, 1, 2].map(s => ({ label: `${s} s`, onSelect: () => set(fadeGallop(pts, 'in', s, gallop.duration)) })) },
          { kind: 'row', label: 'Fundido salida', options: [.5, 1, 2].map(s => ({ label: `${s} s`, onSelect: () => set(fadeGallop(pts, 'out', s, gallop.duration)) })) },
          { kind: 'separator' },
          { kind: 'item', label: 'Alargar / acortar hasta el cursor', hint: 'también la actuación', disabled: time <= gallop.at + .1, onSelect: () => actions?.onResizeCue(gallop.id, time - gallop.at) },
          { kind: 'item', label: 'Repetir en bucle (continuo)', checked: gallop.loop === true, onSelect: () => edit(sequence.cues.map(c => c.id === gallop.id && c.kind === 'actor' ? { ...c, loop: !gallop.loop } : c)) },
          ...(actions?.onOpenWorkshop ? [{ kind: 'item' as const, label: 'Abrir en el taller de cuerpo', onSelect: () => actions.onOpenWorkshop!('body', gallop.actorId) }] : []),
          ...more,
        ],
      };
    }
    return { title: 'Pista', items: more };
  };

  return (
    <div className={`${base.timelineBody} ${styles.pro}`} ref={body}>
      <div className={base.trackLabels}>
        <span>
          <b className={styles.badge} title="Copia de prueba del panel Secuencia">Pro</b>
          <button type="button" aria-label="Alejar línea de tiempo" title="Alejar (Ctrl + rueda)" onClick={() => setScaleWidth(v => Math.max(20, v - 25))}>−</button>
          <button type="button" aria-label="Acercar línea de tiempo" title="Acercar (Ctrl + rueda)" onClick={() => setScaleWidth(v => Math.min(400, v + 25))}>＋</button>
          <button type="button" className={styles.fit} title="Ajustar todo el momento al ancho" onClick={fit}>Ajustar</button>
          {actions && (
            <button
              type="button"
              className={base.menuButton}
              aria-label="Opciones rápidas de secuencia"
              aria-haspopup="menu"
              onClick={e => {
                const r = e.currentTarget.getBoundingClientRect();
                const sel = selectedId ? sequence.cues.find(c => c.id === selectedId) : undefined;
                if (sel) openClipMenu(sel, r.right, r.top, time); else openRowMenu(keys[0], r.right, r.top, time);
              }}
            >⋮</button>
          )}
        </span>
        <div className={base.trackRows} ref={trackRows}>
          {rows.map(({ id: k }) => {
            const h = HEIGHTS[k] ?? ROW;
            if (k === GALLOP_ROW) return (
              <span key={k} className={`${base.gallopTrackLabel} ${styles.tallLabel}`} style={{ height: h }} title="Arrastra los bordes para alargar. Clic derecho: ganancia y fundidos.">
                Galope · audio<small>clic derecho: ganancia, fundidos</small>
              </span>
            );
            return (
              <span
                key={k}
                className={HEIGHTS[k] ? styles.tallLabel : undefined}
                style={HEIGHTS[k] ? { height: h } : undefined}
                onContextMenu={e => {
                  if (!actions) return;
                  e.preventDefault();
                  if (k === 'light' || k === 'sound') setLane({ x: e.clientX, y: e.clientY, time, track: k });
                  else openRowMenu(k as TrackKey, e.clientX, e.clientY, time);
                }}
              >
                {trackLabel(k)}
                {k === 'light' && <small><i className={styles.dotSun} /> Sol <i className={styles.dotMoon} /> Luna</small>}
                {k === 'sound' && <small>línea = volumen</small>}
              </span>
            );
          })}
        </div>
      </div>
      <Timeline
        key={sequence.id}
        ref={ref}
        editorData={rows}
        effects={{
          camera: { id: 'camera' }, cameraSwitch: { id: 'cameraSwitch' }, cameraMove: { id: 'cameraMove' },
          actor: { id: 'actor' }, dialogue: { id: 'dialogue' }, sound: { id: 'sound' }, light: { id: 'light' },
          [GALLOP_ROW]: { id: GALLOP_ROW },
        }}
        scale={2}
        scaleWidth={scaleWidth}
        rowHeight={ROW}
        minScaleCount={8}
        gridSnap={snap}
        dragLine
        style={{ flex: 1, width: '100%', height: '100%', minHeight: 200, background: '#ffffff' }}
        getScaleRender={v => `${v}s`}
        getActionRender={action => {
          const wave = waves.get(action.id);
          if (wave) return (
            <GallopWaveform
              key={wave.id}
              cue={wave}
              editable={editable}
              onChange={points => edit(sequence.cues.map(c => c.kind === 'actor' && c.id === wave.id ? { ...c, gallopEnvelope: points } : c))}
            />
          );
          const cue = sequence.cues.find(c => c.id === action.id);
          if (!cue) return null;
          if (cue.kind === 'light') return (
            <div className={styles.clipFrame} data-selected={cue.id === selectedId}>
              <LightLane cue={cue} cues={sequence.cues} start={start} editable={editable} onTarget={p => edit(setLightTarget(sequence.cues, cue.id, p))} />
            </div>
          );
          if (cue.kind === 'sound') return (
            <div className={styles.clipFrame} data-selected={cue.id === selectedId}>
              <SoundLane cue={cue} editable={editable} onVolume={v => edit(setSoundVolume(sequence.cues, cue.id, v))} />
            </div>
          );
          const text = cueLabel(cue);
          return (
            <span
              title={`${text} · ${cue.at.toFixed(2)} s → ${(cue.at + cue.duration).toFixed(2)} s · Clic derecho para opciones`}
              className={base.timelineClip}
              data-kind={cue.kind === 'cameraSwitch' || cue.kind === 'cameraMove' ? 'camera' : cue.kind}
              data-selected={cue.id === selectedId}
            >
              {text}
            </span>
          );
        }}
        onClickAction={(_, { action }) => { if (!waves.has(action.id)) onSelect(action.id); }}
        onDoubleClickRow={(e, { row, time: t }) => {
          if (!editable || row.id !== 'light' || (e.target as HTMLElement).closest('button')) return;
          const r = insertLightCue(sequence.cues, start, Math.max(0, t));
          edit(r.cues);
          onSelect(r.id);
        }}
        onScroll={({ scrollTop }) => { if (trackRows.current) trackRows.current.scrollTop = scrollTop; }}
        onContextMenuAction={(e, { action, time: clickTime }) => {
          if (!actions) return;
          e.preventDefault();
          e.stopPropagation();
          const gallop = waves.get(action.id);
          const cue = gallop ?? sequence.cues.find(c => c.id === action.id);
          if (!cue) return;
          if (!gallop) onSelect(cue.id);
          if (gallop) setLane({ x: e.clientX, y: e.clientY, time: clickTime, track: 'gallop', cueId: gallop.id });
          else if (cue.kind === 'light' || cue.kind === 'sound') setLane({ x: e.clientX, y: e.clientY, time: clickTime, track: cue.kind, cueId: cue.id });
          else openClipMenu(cue, e.clientX, e.clientY, clickTime);
        }}
        onContextMenuRow={(e, { row, time: clickTime }) => {
          if (!actions || row.id === GALLOP_ROW) return;
          e.preventDefault();
          if (row.id === 'light' || row.id === 'sound') setLane({ x: e.clientX, y: e.clientY, time: Math.max(0, clickTime), track: row.id });
          else openRowMenu(row.id as TrackKey, e.clientX, e.clientY, clickTime);
        }}
        onClickTimeArea={t => { onSeek(t); return true; }}
        onChange={next => {
          const positions = new Map(next.flatMap(r => r.actions.map(a => [a.id, a] as const)));
          // Galope estirado: su clip de audio lleva la actuación de Rocinante con él.
          for (const [id, cue] of waves) {
            const a = positions.get(id);
            if (a && (Math.abs(a.start - cue.at) > 1e-6 || Math.abs(a.end - cueEnd(cue)) > 1e-6)) positions.set(cue.id, a);
          }
          edit(sequence.cues.map(c => {
            const action = positions.get(c.id);
            if (!action) return c;
            const at = Math.max(0, action.start), duration = Math.max(.05, action.end - action.start);
            if (Math.abs(at - c.at) < 1e-6 && Math.abs(duration - c.duration) < 1e-6) return c;
            const snapped = snap ? snapCue(sequence, c.id, at, duration) : { at, duration };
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
      {lane && (() => {
        const { title, items } = laneItems(lane);
        return <LaneMenu x={lane.x} y={lane.y} title={title} items={items} onClose={() => setLane(null)} />;
      })()}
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
        />
      )}
    </div>
  );
}
