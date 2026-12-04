"use client";

/**
 * Secuencia Pro: línea de tiempo profesional del Estudio.
 * - Barra compacta integrada con selector desplegable de pistas (categorías e individuales) y zoom completo
 *   (−, slider continuo, ＋, %, Ajustar, Enfocar) sin incrementar la altura del dock inferior.
 * - Pista «Luz» con gradiente atmosférico real, curvas de Sol y Luna y vista previa en vivo en el visor 3D.
 * - Pista «Sonido» con forma de onda real decodificada y curva de volumen multipunto (0–150 %).
 * - Pistas de «Cámara» con menú contextual completo (cuerpo, orientación, corte/mezcla, velocidad, curva y visor 3D).
 * - Sincronización bidireccional con Propiedades y visor 3D al hacer clic en clips, pistas o categorías.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Timeline, type TimelineState } from '@xzdarcy/react-timeline-editor';
import type { TimelineRow } from '@xzdarcy/timeline-engine';
import '@xzdarcy/react-timeline-editor/dist/react-timeline-editor.css';
import { cueEnd, type Cue, type CustomTrackKind } from '@/features/story-studio/model';
import { cueTrack, snapCue } from '@/features/story-studio/editing';
import { DEFAULT_LIGHT, LIGHT_PRESETS, type SceneLight } from '@/features/story-studio/light';
import type { CameraEasing } from '@/features/story-studio/motion-easing';
import {
  CUSTOM_TRACK_KIND_OPTIONS,
  SPEED_PRESETS,
  TRACK_FILTER_OPTIONS,
  customTrackKindLabel,
  fadeGallop,
  fadeSoundEnvelope,
  filterTrackRows,
  findCustomTrack,
  flatGallop,
  flatSoundEnvelope,
  gainGallop,
  gainSoundEnvelope,
  gallopPoints,
  insertLightCue,
  resetLightEnvelopes,
  scaleCueSpeed,
  setCameraCueEasing,
  setCameraSwitchKind,
  setCueEasing,
  setLightChannelEnvelope,
  setLightTarget,
  setSoundEnvelope,
  setSoundVolume,
  soundEnvelopePoints,
  suggestCustomTrackName,
  type TrackFilter,
} from '@/features/story-studio/secuencia-pro';
import type { TrackKey } from '@/features/story-studio/timing';
import { TimelineContextMenu, type TimelineMenuTarget } from '../chrome/TimelineContextMenu';
import { GallopWaveform } from '../chrome/GallopWaveform';
import base from '../chrome/StudioTimeline.module.css';
import { LightLane } from './LightLane';
import { SoundLane } from './SoundLane';
import { LaneMenu, type LaneMenuItem } from './LaneMenu';
import styles from './SecuenciaPro.module.css';

type Props = Parameters<typeof import('../../StudioTimeline').StudioTimeline>[0];
type ActorCue = Extract<Cue, { kind: 'actor' }>;
type LaneTarget = {
  x: number;
  y: number;
  time: number;
  track: 'light' | 'sound' | 'gallop' | 'camera';
  trackKey?: TrackKey;
  cueId?: string;
  cameraId?: string;
};

const names = { camera: 'Cámara', actor: 'Actuación', dialogue: 'Diálogo', sound: 'Sonido', light: 'Luz' };
const actorNames = { idle: 'Esperar', walk: 'Caminar', turn: 'Girar', look: 'Mirar', talk: 'Hablar', listen: 'Escuchar', wave: 'Saludar', nod: 'Asentir' };
const GALLOP_ROW = 'gallop-audio';
const HEIGHTS: Record<string, number> = { light: 58, sound: 50, [GALLOP_ROW]: 50 };
const ROW = 30;
const EASINGS: [CameraEasing, string][] = [
  ['linear', 'Lineal'],
  ['easeIn', 'Entra'],
  ['easeOut', 'Sale'],
  ['easeInOut', 'Suave'],
];
const BODY_MODES: ['static' | 'follow' | 'path' | 'orbit', string][] = [
  ['static', 'Fija'],
  ['follow', 'Seguir'],
  ['path', 'Camino'],
  ['orbit', 'Órbita'],
];
const AIM_MODES: ['fixed' | 'actor' | 'group' | 'point', string][] = [
  ['fixed', 'Fija'],
  ['actor', 'Actor'],
  ['group', 'Grupo'],
  ['point', 'Punto'],
];

export function SecuenciaPro({ scene, sequence, time, selectedId, snap = true, onSeek, onEdit, onSelect, actions }: Props) {
  const ref = useRef<TimelineState>(null);
  const body = useRef<HTMLDivElement>(null);
  const trackRows = useRef<HTMLDivElement>(null);
  const [scaleWidth, setScaleWidth] = useState(100);
  const [trackFilter, setTrackFilter] = useState<TrackFilter>('all');
  const [activeTrack, setActiveTrack] = useState<string | null>(null);
  const [menuTarget, setMenuTarget] = useState<TimelineMenuTarget | null>(null);
  const [lane, setLane] = useState<LaneTarget | null>(null);
  const [addTrackPos, setAddTrackPos] = useState<{ left: number; bottom: number } | null>(null);
  const [newTrackKind, setNewTrackKind] = useState<CustomTrackKind>('sound');
  const [newTrackName, setNewTrackName] = useState('');
  const [newTrackActorId, setNewTrackActorId] = useState('');
  const [renamingTrackId, setRenamingTrackId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const addTrackPopRef = useRef<HTMLFormElement>(null);
  const editable = !actions?.student;
  const start: SceneLight = scene.light ?? DEFAULT_LIGHT;

  // Cerrar el popover de «Nueva pista» con Escape o clic fuera
  useEffect(() => {
    if (!addTrackPos) return;
    const onDown = (e: PointerEvent) => {
      if (addTrackPopRef.current && !addTrackPopRef.current.contains(e.target as Node)) {
        setAddTrackPos(null);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setAddTrackPos(null);
      }
    };
    window.addEventListener('pointerdown', onDown, true);
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('pointerdown', onDown, true);
      window.removeEventListener('keydown', onKey, true);
    };
  }, [addTrackPos]);

  const openAddTrackPopover = (anchor: HTMLElement) => {
    if (!editable || !actions?.onAddTrack) return;
    const rect = anchor.getBoundingClientRect();
    const width = 316;
    const left = Math.max(8, Math.min(rect.left, window.innerWidth - width - 8));
    const bottom = Math.max(8, window.innerHeight - rect.top + 6);
    setNewTrackKind('sound');
    setNewTrackName('');
    setNewTrackActorId(scene.actors[0]?.id ?? '');
    setAddTrackPos({ left, bottom });
  };

  const startRenameTrack = (trackId: string) => {
    const tr = sequence.customTracks?.find(t => t.id === trackId);
    if (!tr || !editable) return;
    setRenamingTrackId(trackId);
    setRenameDraft(tr.name);
  };

  const commitRenameTrack = () => {
    if (renamingTrackId && renameDraft.trim() && actions?.onRenameTrack) {
      actions.onRenameTrack(renamingTrackId, renameDraft.trim());
    }
    setRenamingTrackId(null);
    setRenameDraft('');
  };

  useEffect(() => {
    ref.current?.setTime(time);
  }, [time]);

  // Ctrl + rueda: zoom continuo de la línea de tiempo (la rueda sola desplaza).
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

  const moving = (scene.cameras ?? []).filter(
    c => c.body.kind === 'path' || c.body.kind === 'orbit' || sequence.cues.some(q => q.kind === 'cameraMove' && q.cameraId === c.id),
  );
  const customTracks = sequence.customTracks ?? [];
  const rowHeightFor = (id: string) => {
    if (HEIGHTS[id]) return HEIGHTS[id];
    if (id.startsWith('custom:')) {
      const custom = findCustomTrack(sequence, id);
      if (custom?.kind === 'light') return HEIGHTS.light;
      if (custom?.kind === 'sound') return HEIGHTS.sound;
    }
    return ROW;
  };

  const keys: TrackKey[] = [
    'camera',
    ...moving.map(c => `camera:${c.id}` as TrackKey),
    ...scene.actors.map(a => `actor:${a.id}` as TrackKey),
    'dialogue',
    'sound',
    'light',
    ...customTracks.map(t => `custom:${t.id}` as TrackKey),
  ];

  const allRows: TimelineRow[] = keys.map(id => ({
    id,
    rowHeight: rowHeightFor(id),
    actions: sequence.cues
      .filter(c => cueTrack(c) === id)
      .map(c => ({ id: c.id, start: c.at, end: cueEnd(c), effectId: c.kind, selected: c.id === selectedId })),
  }));

  const waves = new Map<string, ActorCue>();
  if (scene.zoneId === 'colina-esmeralda') {
    for (const cue of sequence.cues) {
      if (
        cue.kind === 'actor' &&
        cue.behavior?.characterId === 'rocinante' &&
        (/\bgalope\b/i.test(cue.behavior.name) || cue.gallopEnvelope !== undefined || cue.gallopVolume !== undefined)
      ) {
        waves.set(`${GALLOP_ROW}:${cue.id}`, cue);
      }
    }
  }
  if (waves.size) {
    const first = waves.values().next().value!;
    allRows.splice(allRows.findIndex(row => row.id === `actor:${first.actorId}`) + 1, 0, {
      id: GALLOP_ROW,
      rowHeight: HEIGHTS[GALLOP_ROW],
      actions: Array.from(waves, ([id, cue]) => ({
        id,
        start: cue.at,
        end: cueEnd(cue),
        effectId: GALLOP_ROW,
        flexible: editable,
        movable: false,
      })),
    });
  }

  // Si el filtro apunta a una pista individual que ya no existe, volvemos a 'all'
  const effectiveFilter: TrackFilter = useMemo(() => {
    if (trackFilter.startsWith('track:')) {
      const targetId = trackFilter.slice(6);
      if (!allRows.some(r => r.id === targetId)) return 'all';
    }
    return trackFilter;
  }, [trackFilter, allRows]);

  const rows = useMemo(
    () => filterTrackRows(allRows, effectiveFilter, customTracks),
    [allRows, effectiveFilter, customTracks],
  );

  const trackLabel = useCallback(
    (k: string) =>
      k === GALLOP_ROW
        ? 'Galope · audio'
        : k.startsWith('custom:')
          ? customTracks.find(t => t.id === k.slice(7))?.name ?? 'Pista personalizada'
          : k.startsWith('actor:')
            ? scene.actors.find(a => a.id === k.slice(6))?.name ?? 'Personaje'
            : k.startsWith('camera:')
              ? `↳ ${scene.cameras?.find(c => c.id === k.slice(7))?.name ?? 'Cámara'}`
              : names[k as keyof typeof names] ?? k,
    [customTracks, scene.actors, scene.cameras],
  );

  const cueLabel = useCallback(
    (cue: Cue) =>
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
                : cue.label,
    [scene.cameras],
  );

  const edit = useCallback(
    (next: Cue[]) => {
      if (editable) onEdit(next);
    },
    [editable, onEdit],
  );

  const fit = () => {
    const w = body.current?.clientWidth ?? 800;
    const span = Math.max(4, ...sequence.cues.map(cueEnd), sequence.duration ?? 0);
    setScaleWidth(Math.round(Math.min(400, Math.max(20, (w - 196) / (span / 2)))));
    ref.current?.setScrollLeft(0);
  };

  const focusSelection = () => {
    const w = body.current?.clientWidth ?? 800;
    const sel = selectedId ? sequence.cues.find(c => c.id === selectedId) : undefined;
    if (sel) {
      const span = Math.max(1.5, sel.duration * 2.2);
      const nextScale = Math.round(Math.min(400, Math.max(40, (w - 220) / (span / 2))));
      setScaleWidth(nextScale);
      const leftPx = Math.max(0, ((sel.at - sel.duration * 0.35) / 2) * nextScale);
      requestAnimationFrame(() => ref.current?.setScrollLeft(leftPx));
    } else {
      const nextScale = Math.max(scaleWidth, 120);
      setScaleWidth(nextScale);
      const leftPx = Math.max(0, (time / 2) * nextScale - (w - 220) * 0.35);
      requestAnimationFrame(() => ref.current?.setScrollLeft(leftPx));
    }
  };

  const openClipMenu = (cue: Cue, x: number, y: number, clickTime: number) =>
    setMenuTarget({
      kind: 'cue',
      cue,
      track: cueTrack(cue),
      clickTime: Math.max(0, clickTime),
      x,
      y,
      source: 'pointer',
    });

  const openRowMenu = (track: TrackKey, x: number, y: number, clickTime: number) =>
    setMenuTarget({
      kind: 'track',
      track,
      trackLabel: trackLabel(track),
      clickTime: Math.max(0, clickTime),
      x,
      y,
      source: 'pointer',
    });

  const handleTrackFilterChange = (val: TrackFilter) => {
    setTrackFilter(val);
    if (val === 'camera') actions?.onInspectTrack?.('camera');
    else if (val === 'light') actions?.onInspectTrack?.('light');
    else if (val === 'audio') actions?.onInspectTrack?.('sound');
    else if (val.startsWith('track:')) {
      const tr = val.slice(6);
      setActiveTrack(tr);
      actions?.onInspectTrack?.(tr);
    }
  };

  const handleTrackHeaderClick = (k: string) => {
    setActiveTrack(k);
    if (k.startsWith('camera:')) {
      const camId = k.slice(7);
      actions?.onSelectCameraRig?.(camId);
    }
    actions?.onInspectTrack?.(k);
  };

  const laneItems = (t: LaneTarget): { title: string; items: LaneMenuItem[] } => {
    const cue = t.cueId ? sequence.cues.find(c => c.id === t.cueId) : undefined;
    const customTarget = t.trackKey ? findCustomTrack(sequence, t.trackKey) : undefined;
    const customTrackActions: LaneMenuItem[] = customTarget
      ? [
          { kind: 'separator' },
          { kind: 'item', label: 'Renombrar pista…', onSelect: () => startRenameTrack(customTarget.id) },
          ...(actions?.onDeleteTrack
            ? [{ kind: 'item' as const, label: 'Eliminar pista', danger: true, onSelect: () => actions.onDeleteTrack!(customTarget.id) }]
            : []),
        ]
      : [];

    const more: LaneMenuItem[] = actions
      ? [
          ...customTrackActions,
          { kind: 'separator' },
          cue
            ? { kind: 'item', label: 'Más opciones del clip…', hint: 'copiar, dividir, bucle…', onSelect: () => openClipMenu(cue, t.x, t.y, t.time) }
            : {
                kind: 'item',
                label: 'Más opciones de la pista…',
                onSelect: () => openRowMenu((t.trackKey ?? (t.track === 'gallop' ? 'sound' : t.track)) as TrackKey, t.x, t.y, t.time),
              },
        ]
      : [];

    const lightTrackId = customTarget?.kind === 'light' ? customTarget.id : undefined;
    const presetAt = (at: number, duration: number): LaneMenuItem[] =>
      Object.values(LIGHT_PRESETS).map(p => ({
        kind: 'item',
        label: p.label,
        hint: `${duration} s`,
        onSelect: () => {
          const r = insertLightCue(sequence.cues, start, at, { light: p.light, label: p.label, duration, trackId: lightTrackId });
          edit(r.cues);
          onSelect(r.id);
        },
      }));

    if (t.track === 'camera') {
      const camId =
        t.cameraId ??
        (cue?.kind === 'cameraSwitch' || cue?.kind === 'cameraMove' ? cue.cameraId : undefined) ??
        (t.trackKey?.startsWith('camera:') ? t.trackKey.slice(7) : undefined) ??
        actions?.selectedCameraId ??
        scene.cameras?.[0]?.id;
      const rig = camId ? scene.cameras?.find(c => c.id === camId) : undefined;
      const items: LaneMenuItem[] = [];

      if (rig) {
        items.push(
          {
            kind: 'row',
            label: 'Cuerpo',
            options: BODY_MODES.map(([kind, label]) => ({
              label,
              checked: rig.body.kind === kind,
              onSelect: () => actions?.onEditCameraBody?.(rig.id, kind),
            })),
          },
          {
            kind: 'row',
            label: 'Mirar',
            options: AIM_MODES.map(([kind, label]) => ({
              label,
              checked: rig.aim.kind === kind,
              onSelect: () => actions?.onEditCameraAim?.(rig.id, kind),
            })),
          },
        );
      }

      if (cue && (cue.kind === 'cameraSwitch' || cue.kind === 'cameraMove' || cue.kind === 'camera')) {
        if (cue.kind === 'cameraSwitch') {
          items.push({
            kind: 'row',
            label: 'Cambio',
            options: [
              { label: '✂ Corte', checked: cue.transition.kind === 'cut', onSelect: () => edit(setCameraSwitchKind(sequence.cues, cue.id, 'cut')) },
              { label: '⤳ Mezcla', checked: cue.transition.kind === 'blend', onSelect: () => edit(setCameraSwitchKind(sequence.cues, cue.id, 'blend')) },
            ],
          });
        }
        items.push({
          kind: 'row',
          label: 'Velocidad',
          options: SPEED_PRESETS.map(mult => ({
            label: `${mult}×`,
            onSelect: () => edit(scaleCueSpeed(sequence.cues, cue.id, mult)),
          })),
        });
        const currentEasing: CameraEasing =
          cue.kind === 'cameraMove'
            ? cue.easing
            : cue.kind === 'cameraSwitch'
              ? cue.transition.kind === 'blend'
                ? cue.transition.easing
                : 'easeInOut'
              : cue.shot.easing ?? 'easeInOut';
        items.push({
          kind: 'row',
          label: 'Curva',
          options: EASINGS.map(([e, label]) => ({
            label,
            checked: currentEasing === e,
            onSelect: () => edit(setCameraCueEasing(sequence.cues, cue.id, e)),
          })),
        });
      }

      if (rig) {
        items.push(
          { kind: 'separator' },
          { kind: 'heading', label: 'Insertar en el cursor' },
          {
            kind: 'row',
            label: 'Añadir',
            options: [
              { label: '✂ Corte', onSelect: () => actions?.onAddCameraCue?.('cut', rig.id, t.time) },
              { label: '⤳ Mezcla', onSelect: () => actions?.onAddCameraCue?.('blend', rig.id, t.time) },
              { label: '＋ Movimiento', onSelect: () => actions?.onAddCameraCue?.('move', rig.id, t.time) },
            ],
          },
          { kind: 'separator' },
          { kind: 'heading', label: 'Visor 3D' },
          { kind: 'item', label: 'Mover en visor', hint: 'G', onSelect: () => actions?.onCameraGizmo?.(rig.id, 'translate') },
          { kind: 'item', label: 'Girar en visor', hint: 'R', onSelect: () => actions?.onCameraGizmo?.(rig.id, 'rotate') },
          { kind: 'item', label: 'Pilotar cámara', hint: 'WASD / órbita', onSelect: () => actions?.onPilotCamera?.(rig.id) },
        );
      }

      if (cue) {
        items.push(
          { kind: 'separator' },
          { kind: 'item', label: 'Eliminar clip de cámara', danger: true, onSelect: () => actions?.onDeleteCue(cue.id) },
        );
      }

      return {
        title: rig ? `Cámara · ${rig.name}` : cue ? `Cámara · ${cueLabel(cue)}` : `Cámara · ${t.time.toFixed(2)} s`,
        items: [...items, ...more],
      };
    }

    if (t.track === 'light' && cue?.kind === 'light') {
      const tempVal = cue.light.temperatura ?? 0;
      const sunAngleVal = cue.light.anguloSol ?? -38;
      const fogVal = cue.light.niebla ?? 0.2;
      return {
        title: `Luz · ${cue.label}`,
        items: [
          {
            kind: 'row',
            label: 'Curva',
            options: EASINGS.map(([e, l]) => ({
              label: l,
              checked: (cue.easing ?? 'easeInOut') === e,
              onSelect: () => edit(setCueEasing(sequence.cues, cue.id, e)),
            })),
          },
          {
            kind: 'row',
            label: 'Duración',
            options: [1, 2, 4, 8].map(d => ({
              label: `${d} s`,
              checked: Math.abs(cue.duration - d) < 0.01,
              onSelect: () => actions?.onResizeCue(cue.id, d),
            })),
          },
          {
            kind: 'row',
            label: 'Sol',
            options: [0, 0.5, 1, 1.5].map(v => ({
              label: `${Math.round(v * 100)}`,
              checked: Math.abs(cue.light.sol - v) < 0.02,
              onSelect: () => edit(setLightTarget(sequence.cues, cue.id, { sol: v })),
            })),
          },
          {
            kind: 'row',
            label: 'Luna',
            options: [0, 0.5, 1, 1.5].map(v => ({
              label: `${Math.round(v * 100)}`,
              checked: Math.abs(cue.light.luna - v) < 0.02,
              onSelect: () => edit(setLightTarget(sequence.cues, cue.id, { luna: v })),
            })),
          },
          {
            kind: 'row',
            label: 'Temp.',
            options: [
              { label: 'Fría', checked: tempVal <= -0.3, onSelect: () => edit(setLightTarget(sequence.cues, cue.id, { temperatura: -0.55 })) },
              { label: 'Neutra', checked: Math.abs(tempVal) < 0.3, onSelect: () => edit(setLightTarget(sequence.cues, cue.id, { temperatura: 0 })) },
              { label: 'Cálida', checked: tempVal >= 0.3, onSelect: () => edit(setLightTarget(sequence.cues, cue.id, { temperatura: 0.65 })) },
            ],
          },
          {
            kind: 'row',
            label: 'Ángulo sol',
            options: [
              { label: 'Este', checked: sunAngleVal < -35, onSelect: () => edit(setLightTarget(sequence.cues, cue.id, { anguloSol: -75 })) },
              { label: 'Sur', checked: sunAngleVal >= -35 && sunAngleVal <= 35, onSelect: () => edit(setLightTarget(sequence.cues, cue.id, { anguloSol: 0 })) },
              { label: 'Oeste', checked: sunAngleVal > 35, onSelect: () => edit(setLightTarget(sequence.cues, cue.id, { anguloSol: 75 })) },
            ],
          },
          {
            kind: 'row',
            label: 'Niebla',
            options: [
              { label: 'Clara', checked: fogVal < 0.2, onSelect: () => edit(setLightTarget(sequence.cues, cue.id, { niebla: 0.05 })) },
              { label: 'Media', checked: fogVal >= 0.2 && fogVal < 0.55, onSelect: () => edit(setLightTarget(sequence.cues, cue.id, { niebla: 0.35 })) },
              { label: 'Densa', checked: fogVal >= 0.55, onSelect: () => edit(setLightTarget(sequence.cues, cue.id, { niebla: 0.75 })) },
            ],
          },
          { kind: 'heading', label: 'Llevar la luz a…' },
          ...Object.values(LIGHT_PRESETS).map(p => ({
            kind: 'item' as const,
            label: p.label,
            checked: Math.abs(p.light.sol - cue.light.sol) < 0.02 && Math.abs(p.light.luna - cue.light.luna) < 0.02,
            onSelect: () =>
              edit(
                sequence.cues.map(c => {
                  if (c.id !== cue.id || c.kind !== 'light') return c;
                  const next = { ...c, light: { ...p.light }, label: p.label };
                  delete next.solEnvelope;
                  delete next.lunaEnvelope;
                  return next;
                }),
              ),
          })),
          {
            kind: 'item',
            label: 'Restablecer curvas Sol/Luna',
            disabled: !cue.solEnvelope && !cue.lunaEnvelope,
            onSelect: () => edit(resetLightEnvelopes(sequence.cues, cue.id)),
          },
          { kind: 'separator' },
          { kind: 'item', label: 'Alargar hasta el cursor', disabled: time <= cue.at + 0.05, onSelect: () => actions?.onResizeCue(cue.id, time - cue.at) },
          { kind: 'item', label: 'Empezar en el cursor', onSelect: () => actions?.onMoveCueTo(cue.id, time) },
          { kind: 'item', label: 'Eliminar transición', danger: true, onSelect: () => actions?.onDeleteCue(cue.id) },
          ...more,
        ],
      };
    }

    if (t.track === 'light') {
      return {
        title: `${customTarget ? customTarget.name : 'Luz'} · ${t.time.toFixed(2)} s`,
        items: [
          {
            kind: 'item',
            label: 'Añadir clave aquí',
            hint: 'mantiene la luz; luego arrastra',
            onSelect: () => {
              const r = insertLightCue(sequence.cues, start, t.time, { trackId: lightTrackId });
              edit(r.cues);
              onSelect(r.id);
            },
          },
          {
            kind: 'item',
            label: 'Amanecer lento',
            hint: '8 s → Día',
            onSelect: () => {
              const r = insertLightCue(sequence.cues, start, t.time, { light: LIGHT_PRESETS.dia.light, label: 'Amanecer', duration: 8, trackId: lightTrackId });
              edit(r.cues);
              onSelect(r.id);
            },
          },
          {
            kind: 'item',
            label: 'Anochecer lento',
            hint: '8 s → Noche de luna',
            onSelect: () => {
              const r = insertLightCue(sequence.cues, start, t.time, { light: LIGHT_PRESETS.nocheLuna.light, label: 'Anochecer', duration: 8, trackId: lightTrackId });
              edit(r.cues);
              onSelect(r.id);
            },
          },
          { kind: 'heading', label: 'Insertar preajuste (2 s)' },
          ...presetAt(t.time, 2),
          ...more,
        ],
      };
    }

    if (t.track === 'sound' && !cue) {
      const targetKey = (t.trackKey ?? 'sound') as TrackKey;
      return {
        title: `${customTarget ? customTarget.name : 'Sonido'} · ${t.time.toFixed(2)} s`,
        items: [
          ...(actions
            ? [
                {
                  kind: 'item' as const,
                  label: 'Añadir sonido aquí…',
                  onSelect: () => actions.onAddCueOnTrack(targetKey, t.time),
                },
              ]
            : []),
          ...more,
        ],
      };
    }

    if (t.track === 'sound' && cue?.kind === 'sound') {
      const pts = soundEnvelopePoints(cue);
      const applyEnv = (nextPts: ReturnType<typeof soundEnvelopePoints>) => edit(setSoundEnvelope(sequence.cues, cue.id, nextPts));
      return {
        title: `Sonido · ${cue.label}`,
        items: [
          {
            kind: 'row',
            label: 'Ganancia',
            options: [
              [-6, '−6 dB'],
              [-3, '−3 dB'],
              [3, '+3 dB'],
              [6, '+6 dB'],
            ].map(([db, label]) => ({
              label: label as string,
              onSelect: () => applyEnv(gainSoundEnvelope(pts, db as number)),
            })),
          },
          {
            kind: 'row',
            label: 'Nivel plano',
            options: [
              [0, '0 %'],
              [0.25, '25 %'],
              [0.5, '50 %'],
              [1, '100 %'],
              [1.25, '125 %'],
            ].map(([v, label]) => ({
              label: label as string,
              checked: !cue.volumeEnvelope && Math.abs(cue.volume - (v as number)) < 0.02,
              onSelect: () => applyEnv(flatSoundEnvelope(v as number)),
            })),
          },
          {
            kind: 'row',
            label: 'Fade entrada',
            options: [0.5, 1, 2].map(s => ({
              label: `${s} s`,
              onSelect: () => applyEnv(fadeSoundEnvelope(pts, 'in', s, cue.duration)),
            })),
          },
          {
            kind: 'row',
            label: 'Fade salida',
            options: [0.5, 1, 2].map(s => ({
              label: `${s} s`,
              onSelect: () => applyEnv(fadeSoundEnvelope(pts, 'out', s, cue.duration)),
            })),
          },
          {
            kind: 'item',
            label: 'Restablecer curva de volumen',
            disabled: !cue.volumeEnvelope,
            onSelect: () =>
              edit(
                sequence.cues.map(c => {
                  if (c.kind !== 'sound' || c.id !== cue.id) return c;
                  const copy = { ...c };
                  delete copy.volumeEnvelope;
                  return copy;
                }),
              ),
          },
          { kind: 'separator' },
          { kind: 'item', label: 'Alargar / acortar hasta el cursor', disabled: time <= cue.at + 0.05, onSelect: () => actions?.onResizeCue(cue.id, time - cue.at) },
          { kind: 'item', label: 'Recortar inicio en el cursor', disabled: time <= cue.at || time >= cueEnd(cue), onSelect: () => actions?.onTrimCue(cue.id, 'start', time) },
          { kind: 'item', label: 'Dividir en el cursor', disabled: time <= cue.at || time >= cueEnd(cue), onSelect: () => actions?.onSplitCue(cue.id, time) },
          {
            kind: 'item',
            label: 'Repetir hasta el final del momento',
            onSelect: () =>
              actions?.onLoopCue(cue.id, {
                kind: 'until',
                endTime: Math.max(sequence.duration ?? 0, ...sequence.cues.map(cueEnd)),
                stopAtNext: true,
              }),
          },
          { kind: 'item', label: 'Eliminar sonido', danger: true, onSelect: () => actions?.onDeleteCue(cue.id) },
          ...more,
        ],
      };
    }

    const gallop = cue?.kind === 'actor' ? cue : undefined;
    if (t.track === 'gallop' && gallop) {
      const pts = gallopPoints(gallop);
      const set = (p: typeof pts) =>
        edit(sequence.cues.map(c => (c.id === gallop.id && c.kind === 'actor' ? { ...c, gallopEnvelope: p } : c)));
      return {
        title: `Galope · ${gallop.behavior?.name ?? 'audio'}`,
        items: [
          {
            kind: 'row',
            label: 'Ganancia',
            options: [
              [-6, '−6 dB'],
              [-3, '−3 dB'],
              [3, '+3 dB'],
              [6, '+6 dB'],
            ].map(([db, l]) => ({ label: l as string, onSelect: () => set(gainGallop(pts, db as number)) })),
          },
          {
            kind: 'row',
            label: 'Plano a',
            options: [
              [0.5, '50 %'],
              [1, '100 %'],
              [1.5, '150 %'],
              [0, 'Mudo'],
            ].map(([v, l]) => ({ label: l as string, onSelect: () => set(flatGallop(v as number)) })),
          },
          {
            kind: 'row',
            label: 'Fundido entrada',
            options: [0.5, 1, 2].map(s => ({ label: `${s} s`, onSelect: () => set(fadeGallop(pts, 'in', s, gallop.duration)) })),
          },
          {
            kind: 'row',
            label: 'Fundido salida',
            options: [0.5, 1, 2].map(s => ({ label: `${s} s`, onSelect: () => set(fadeGallop(pts, 'out', s, gallop.duration)) })),
          },
          { kind: 'separator' },
          {
            kind: 'item',
            label: 'Alargar / acortar hasta el cursor',
            hint: 'también la actuación',
            disabled: time <= gallop.at + 0.1,
            onSelect: () => actions?.onResizeCue(gallop.id, time - gallop.at),
          },
          {
            kind: 'item',
            label: 'Repetir en bucle (continuo)',
            checked: gallop.loop === true,
            onSelect: () => edit(sequence.cues.map(c => (c.id === gallop.id && c.kind === 'actor' ? { ...c, loop: !gallop.loop } : c))),
          },
          ...(actions?.onOpenWorkshop
            ? [{ kind: 'item' as const, label: 'Abrir en el taller de cuerpo', onSelect: () => actions.onOpenWorkshop!('body', gallop.actorId) }]
            : []),
          ...more,
        ],
      };
    }

    return { title: 'Pista', items: more };
  };

  return (
    <div className={styles.proShell}>
      <div className={styles.proToolbar} role="toolbar" aria-label="Navegación y zoom de secuencia">
        <div className={styles.proToolbarGroup}>
          <b className={styles.badge} title="Secuencia Pro">
            Pro
          </b>
          <label className={styles.filterLabel} htmlFor="secuencia-track-filter">
            Pista
          </label>
          <select
            id="secuencia-track-filter"
            aria-label="Filtrar pistas"
            className={styles.filterSelect}
            value={effectiveFilter}
            onChange={e => handleTrackFilterChange(e.target.value as TrackFilter)}
          >
            {TRACK_FILTER_OPTIONS.map(opt => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
            <optgroup label="Pista individual">
              {allRows.map(r => (
                <option key={r.id} value={`track:${r.id}`}>
                  {trackLabel(r.id)}
                </option>
              ))}
            </optgroup>
          </select>
          <span className={styles.trackCount}>
            {rows.length === allRows.length ? `${rows.length} pistas` : `${rows.length} / ${allRows.length}`}
          </span>
          {actions?.onAddTrack && (
            <button
              type="button"
              className={styles.addTrackBtn}
              disabled={!editable}
              aria-haspopup="dialog"
              aria-expanded={addTrackPos !== null}
              title="Añadir una nueva pista de sonido, luz, cámara, diálogo o actuación"
              onClick={e => {
                if (addTrackPos) setAddTrackPos(null);
                else openAddTrackPopover(e.currentTarget);
              }}
            >
              ＋ Nueva pista
            </button>
          )}
        </div>

        <div className={styles.zoomBar}>
          <button
            type="button"
            aria-label="Alejar línea de tiempo"
            title="Alejar (Ctrl + rueda)"
            onClick={() => setScaleWidth(v => Math.max(20, v - 25))}
          >
            −
          </button>
          <input
            type="range"
            className={styles.zoomRange}
            aria-label="Zoom de la secuencia"
            min={20}
            max={400}
            step={5}
            value={scaleWidth}
            onChange={e => setScaleWidth(Number(e.target.value))}
          />
          <button
            type="button"
            aria-label="Acercar línea de tiempo"
            title="Acercar (Ctrl + rueda)"
            onClick={() => setScaleWidth(v => Math.min(400, v + 25))}
          >
            ＋
          </button>
          <span className={styles.zoomReadout}>{Math.round(scaleWidth)}%</span>
          <button type="button" className={styles.toolbarBtn} title="Ajustar todo el momento al ancho" onClick={fit}>
            Ajustar
          </button>
          <button type="button" className={styles.toolbarBtn} title="Enfocar el clip seleccionado o el cabezal" onClick={focusSelection}>
            Enfocar
          </button>
          {actions && (
            <button
              type="button"
              className={base.menuButton}
              aria-label="Opciones rápidas de secuencia"
              aria-haspopup="menu"
              onClick={e => {
                const r = e.currentTarget.getBoundingClientRect();
                const sel = selectedId ? sequence.cues.find(c => c.id === selectedId) : undefined;
                if (sel) openClipMenu(sel, r.right, r.top, time);
                else openRowMenu((rows[0]?.id as TrackKey) ?? keys[0], r.right, r.top, time);
              }}
            >
              ⋮
            </button>
          )}
        </div>
      </div>

      <div className={`${base.timelineBody} ${styles.proBody}`} ref={body}>
        <div className={base.trackLabels}>
          <span>Pistas</span>
          <div
            className={base.trackRows}
            ref={trackRows}
            onWheel={e => {
              const editGrid = body.current?.querySelector<HTMLElement>('.ReactVirtualized__Grid');
              if (editGrid) {
                editGrid.scrollTop += e.deltaY;
              }
            }}
          >
            {rows.map(({ id: k }) => {
              const h = rowHeightFor(k);
              const custom = findCustomTrack(sequence, k);
              const effectiveKind = custom?.kind ?? k;
              const isTall = h > ROW;
              const isCameraMatch = k.startsWith('camera:') && actions?.selectedCameraId === k.slice(7);
              const isActive = activeTrack === k || isCameraMatch;
              if (k === GALLOP_ROW) {
                return (
                  <button
                    key={k}
                    type="button"
                    className={`${styles.trackLabelBtn} ${base.gallopTrackLabel} ${styles.tallLabel}`}
                    style={{ height: h }}
                    data-active={isActive || undefined}
                    onClick={() => handleTrackHeaderClick(k)}
                    title="Arrastra los bordes para alargar. Clic derecho: ganancia y fundidos."
                  >
                    Galope · audio<small>clic derecho: ganancia, fundidos</small>
                  </button>
                );
              }
              if (custom && renamingTrackId === custom.id) {
                return (
                  <form
                    key={k}
                    className={styles.trackRenameForm}
                    style={isTall ? { height: h } : undefined}
                    onSubmit={e => {
                      e.preventDefault();
                      commitRenameTrack();
                    }}
                  >
                    <input
                      type="text"
                      className={styles.trackRenameInput}
                      value={renameDraft}
                      autoFocus
                      maxLength={180}
                      aria-label="Nuevo nombre de la pista"
                      onChange={e => setRenameDraft(e.target.value)}
                      onBlur={commitRenameTrack}
                      onKeyDown={e => {
                        if (e.key === 'Escape') {
                          e.preventDefault();
                          setRenamingTrackId(null);
                          setRenameDraft('');
                        }
                      }}
                    />
                  </form>
                );
              }
              return (
                <button
                  key={k}
                  type="button"
                  className={`${styles.trackLabelBtn} ${isTall ? styles.tallLabel : ''}`}
                  style={isTall ? { height: h } : undefined}
                  data-active={isActive || undefined}
                  title={custom ? `${custom.name} (${customTrackKindLabel(custom.kind)}) · Doble clic para renombrar · Clic derecho para opciones` : undefined}
                  onClick={() => handleTrackHeaderClick(k)}
                  onDoubleClick={() => {
                    if (custom) startRenameTrack(custom.id);
                  }}
                  onContextMenu={e => {
                    if (!actions) return;
                    e.preventDefault();
                    if (effectiveKind === 'light' || effectiveKind === 'sound') {
                      setLane({ x: e.clientX, y: e.clientY, time, track: effectiveKind, trackKey: k as TrackKey });
                    } else if (effectiveKind === 'camera' || k.startsWith('camera:')) {
                      setLane({
                        x: e.clientX,
                        y: e.clientY,
                        time,
                        track: 'camera',
                        trackKey: k as TrackKey,
                        cameraId: k.startsWith('camera:') ? k.slice(7) : undefined,
                      });
                    } else {
                      openRowMenu(k as TrackKey, e.clientX, e.clientY, time);
                    }
                  }}
                >
                  {isTall ? (
                    <>
                      <span className={styles.trackLabelName}>{trackLabel(k)}</span>
                      {effectiveKind === 'light' && (
                        <small>
                          <i className={styles.dotSun} /> Sol <i className={styles.dotMoon} /> Luna
                        </small>
                      )}
                      {effectiveKind === 'sound' && <small>onda + curva dB</small>}
                    </>
                  ) : (
                    <span className={styles.trackLabelRow}>
                      <span className={styles.trackLabelName}>{trackLabel(k)}</span>
                      {custom && <span className={styles.trackKindHint}>{customTrackKindLabel(custom.kind)}</span>}
                    </span>
                  )}
                </button>
              );
            })}
            {actions?.onAddTrack && (
              <button
                type="button"
                className={styles.addTrackFooterBtn}
                disabled={!editable}
                onClick={e => openAddTrackPopover(e.currentTarget)}
              >
                ＋ Añadir pista
              </button>
            )}
          </div>
        </div>

        <Timeline
          key={`${sequence.id}:${effectiveFilter}:${customTracks.map(t => t.id).join(',')}`}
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
          rowHeight={ROW}
          minScaleCount={8}
          gridSnap={snap}
          dragLine
          style={{ flex: 1, width: '100%', height: '100%', minHeight: 140, background: '#ffffff' }}
          getScaleRender={v => `${v}s`}
          getActionRender={action => {
            const wave = waves.get(action.id);
            if (wave) {
              return (
                <GallopWaveform
                  key={wave.id}
                  cue={wave}
                  editable={editable}
                  onChange={points =>
                    edit(sequence.cues.map(c => (c.kind === 'actor' && c.id === wave.id ? { ...c, gallopEnvelope: points } : c)))
                  }
                />
              );
            }
            const cue = sequence.cues.find(c => c.id === action.id);
            if (!cue) return null;
            if (cue.kind === 'light') {
              return (
                <div className={styles.clipFrame} data-selected={cue.id === selectedId}>
                  <LightLane
                    cue={cue}
                    cues={sequence.cues}
                    start={start}
                    editable={editable}
                    onEnvelope={(channel, points, sLight) => edit(setLightChannelEnvelope(sequence.cues, cue.id, channel, points, sLight))}
                    onPreviewLight={actions?.onPreviewLight}
                  />
                </div>
              );
            }
            if (cue.kind === 'sound') {
              return (
                <div className={styles.clipFrame} data-selected={cue.id === selectedId}>
                  <SoundLane
                    cue={cue}
                    editable={editable}
                    onVolume={v => edit(setSoundVolume(sequence.cues, cue.id, v))}
                    onEnvelope={pts => edit(setSoundEnvelope(sequence.cues, cue.id, pts))}
                  />
                </div>
              );
            }
            const text = cueLabel(cue);
            const isCamCue = cue.kind === 'cameraSwitch' || cue.kind === 'cameraMove' || cue.kind === 'camera';
            const matchesSelectedCamera =
              !!actions?.selectedCameraId &&
              ((cue.kind === 'cameraSwitch' && cue.cameraId === actions.selectedCameraId) ||
                (cue.kind === 'cameraMove' && cue.cameraId === actions.selectedCameraId));
            return (
              <span
                title={`${text} · ${cue.at.toFixed(2)} s → ${(cue.at + cue.duration).toFixed(2)} s (${cue.duration.toFixed(1)} s) · Clic derecho para opciones`}
                className={`${base.timelineClip} ${matchesSelectedCamera ? styles.cameraClipHighlight : ''}`}
                data-kind={isCamCue ? 'camera' : cue.kind}
                data-selected={cue.id === selectedId}
              >
                <span>{text}</span>
                {isCamCue && <span className={styles.clipMeta}>{cue.duration.toFixed(1)}s</span>}
              </span>
            );
          }}
          onClickAction={(_, { action }) => {
            const wave = waves.get(action.id);
            if (wave) {
              setActiveTrack(GALLOP_ROW);
              onSelect(wave.id);
              actions?.onInspectTrack?.(GALLOP_ROW, wave.id);
              return;
            }
            const cue = sequence.cues.find(c => c.id === action.id);
            if (cue) {
              const tr = cueTrack(cue);
              setActiveTrack(tr);
              if (cue.kind === 'cameraSwitch' || cue.kind === 'cameraMove') {
                actions?.onSelectCameraRig?.(cue.cameraId);
              }
              onSelect(cue.id);
              actions?.onInspectTrack?.(tr, cue.id);
            }
          }}
          onDoubleClickRow={(e, { row, time: t }) => {
            if (!editable || (e.target as HTMLElement).closest('button')) return;
            const custom = findCustomTrack(sequence, row.id);
            if (row.id === 'light' || custom?.kind === 'light') {
              const r = insertLightCue(sequence.cues, start, Math.max(0, t), { trackId: custom?.id });
              edit(r.cues);
              onSelect(r.id);
              actions?.onInspectTrack?.(row.id, r.id);
            }
          }}
          onScroll={({ scrollTop }) => {
            if (trackRows.current) trackRows.current.scrollTop = scrollTop;
          }}
          onContextMenuAction={(e, { action, time: clickTime }) => {
            if (!actions) return;
            e.preventDefault();
            e.stopPropagation();
            const gallop = waves.get(action.id);
            const cue = gallop ?? sequence.cues.find(c => c.id === action.id);
            if (!cue) return;
            if (!gallop) onSelect(cue.id);
            if (gallop) {
              setLane({ x: e.clientX, y: e.clientY, time: clickTime, track: 'gallop', cueId: gallop.id });
            } else if (cue.kind === 'light' || cue.kind === 'sound') {
              setLane({ x: e.clientX, y: e.clientY, time: clickTime, track: cue.kind, trackKey: cueTrack(cue), cueId: cue.id });
            } else if (cue.kind === 'camera' || cue.kind === 'cameraSwitch' || cue.kind === 'cameraMove') {
              const camId = cue.kind === 'cameraSwitch' || cue.kind === 'cameraMove' ? cue.cameraId : undefined;
              if (camId) actions.onSelectCameraRig?.(camId);
              setLane({
                x: e.clientX,
                y: e.clientY,
                time: clickTime,
                track: 'camera',
                trackKey: cueTrack(cue),
                cueId: cue.id,
                cameraId: camId,
              });
            } else {
              openClipMenu(cue, e.clientX, e.clientY, clickTime);
            }
          }}
          onContextMenuRow={(e, { row, time: clickTime }) => {
            if (!actions || row.id === GALLOP_ROW) return;
            e.preventDefault();
            const custom = findCustomTrack(sequence, row.id);
            const effectiveKind = custom?.kind ?? row.id;
            if (effectiveKind === 'light' || effectiveKind === 'sound') {
              setLane({ x: e.clientX, y: e.clientY, time: Math.max(0, clickTime), track: effectiveKind, trackKey: row.id as TrackKey });
            } else if (effectiveKind === 'camera' || row.id.startsWith('camera:')) {
              setLane({
                x: e.clientX,
                y: e.clientY,
                time: Math.max(0, clickTime),
                track: 'camera',
                trackKey: row.id as TrackKey,
                cameraId: row.id.startsWith('camera:') ? row.id.slice(7) : undefined,
              });
            } else {
              openRowMenu(row.id as TrackKey, e.clientX, e.clientY, clickTime);
            }
          }}
          onClickTimeArea={t => {
            onSeek(t);
            return true;
          }}
          onChange={next => {
            const positions = new Map(next.flatMap(r => r.actions.map(a => [a.id, a] as const)));
            for (const [id, cue] of waves) {
              const a = positions.get(id);
              if (a && (Math.abs(a.start - cue.at) > 1e-6 || Math.abs(a.end - cueEnd(cue)) > 1e-6)) positions.set(cue.id, a);
            }
            edit(
              sequence.cues.map(c => {
                const action = positions.get(c.id);
                if (!action) return c;
                const at = Math.max(0, action.start);
                const duration = Math.max(0.05, action.end - action.start);
                if (Math.abs(at - c.at) < 1e-6 && Math.abs(duration - c.duration) < 1e-6) return c;
                const snapped = snap ? snapCue(sequence, c.id, at, duration) : { at, duration };
                return {
                  ...c,
                  ...snapped,
                  ...(c.kind === 'camera' ? { shot: { ...c.shot, transition: Math.min(c.shot.transition, snapped.duration) } } : {}),
                  ...(c.kind === 'cameraSwitch' && c.transition.kind === 'blend'
                    ? { transition: { ...c.transition, duration: Math.max(0.05, Math.min(c.transition.duration, snapped.duration)) } }
                    : {}),
                } as Cue;
              }),
            );
          }}
        />

        {lane &&
          (() => {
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
            onRequestRenameTrack={startRenameTrack}
            onDeleteTrack={actions.onDeleteTrack}
          />
        )}

        {addTrackPos && actions?.onAddTrack && (
          <form
            ref={addTrackPopRef}
            className={styles.addTrackPopover}
            style={{ left: addTrackPos.left, bottom: addTrackPos.bottom }}
            aria-label="Crear nueva pista"
            onSubmit={e => {
              e.preventDefault();
              actions.onAddTrack?.({
                kind: newTrackKind,
                name: newTrackName.trim() || undefined,
                actorId: newTrackKind === 'actor' ? newTrackActorId || undefined : undefined,
              });
              setTrackFilter('all');
              setAddTrackPos(null);
            }}
          >
            <div className={styles.addTrackPopoverHead}>
              <strong>Añadir nueva pista</strong>
              <button
                type="button"
                className={styles.addTrackCloseBtn}
                aria-label="Cerrar"
                onClick={() => setAddTrackPos(null)}
              >
                ×
              </button>
            </div>

            <div className={styles.addTrackKinds} role="radiogroup" aria-label="Tipo de pista">
              {CUSTOM_TRACK_KIND_OPTIONS.map(opt => (
                <button
                  key={opt.kind}
                  type="button"
                  role="radio"
                  aria-checked={newTrackKind === opt.kind}
                  className={styles.addTrackKindBtn}
                  onClick={() => setNewTrackKind(opt.kind)}
                >
                  <b>{opt.label}</b>
                  <small>{opt.hint}</small>
                </button>
              ))}
            </div>

            {newTrackKind === 'actor' && scene.actors.length > 0 && (
              <label className={styles.addTrackField}>
                Personaje principal de la pista
                <select value={newTrackActorId} onChange={e => setNewTrackActorId(e.target.value)}>
                  {scene.actors.map(a => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </select>
              </label>
            )}

            <label className={styles.addTrackField}>
              Nombre de la pista (opcional)
              <input
                type="text"
                maxLength={180}
                value={newTrackName}
                placeholder={suggestCustomTrackName(
                  sequence,
                  newTrackKind,
                  newTrackKind === 'actor' ? scene.actors.find(a => a.id === newTrackActorId)?.name : undefined,
                )}
                onChange={e => setNewTrackName(e.target.value)}
              />
            </label>

            <div className={styles.addTrackActions}>
              <button type="button" className={styles.addTrackCancelBtn} onClick={() => setAddTrackPos(null)}>
                Cancelar
              </button>
              <button type="submit" className={styles.addTrackConfirmBtn}>
                Crear pista
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
