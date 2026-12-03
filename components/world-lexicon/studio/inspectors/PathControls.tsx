"use client";

import { useEffect, useRef } from 'react';
import type { Cue, Vec3 } from '@/features/story-studio/model';
import { routeLength } from '@/features/story-studio/path';
import type { MomentPanelProps } from './MomentPanel';
import styles from './MomentPanel.module.css';

type ActorCue = Extract<Cue, { kind: 'actor' }>;
type Props = Pick<MomentPanelProps, 'scene' | 'sequence' | 'connected' | 'picking' | 'editSequence' | 'capture'> & {
  cue: ActorCue;
  start: Vec3 | null;
  index: number | null;
  clearSelection: () => void;
  draw: MomentPanelProps['drawWalkPath'];
  pickDestination: MomentPanelProps['pickWalkDestination'];
};

export function PathControls({ cue, scene, sequence, start, index, clearSelection, connected, picking, draw, editSequence, capture, pickDestination }: Props) {
  const heading = useRef<HTMLHeadingElement>(null);
  const points = cue.path ?? [];
  const route = cue.destination ? [...points, cue.destination] : points;
  const selected = index !== null && index >= 0 && index < route.length;
  useEffect(() => {
    if (selected) heading.current?.scrollIntoView({ block: 'nearest' });
  }, [selected, index, cue.id]);
  const meters = start ? routeLength(start, route) : 0;
  const cycle = cue.behavior?.duration;
  const mount = scene.actors.find(a => a.id === cue.actorId);
  const riders = scene.actors.filter(a => a.montura?.caballoId === cue.actorId);
  const paired = sequence.cues.filter(c => c.kind === 'actor' && riders.some(r => r.id === c.actorId) &&
    c.behavior && c.at === cue.at && c.duration === cue.duration && !c.path?.length && !c.destination);
  const synchronized = new Set([cue.id, ...paired.map(c => c.id)]);
  const edit = (fn: (c: ActorCue) => void, pair = false) => editSequence(s => {
    for (const c of s.cues) if (c.kind === 'actor' && (pair ? synchronized.has(c.id) : c.id === cue.id)) fn(c);
  });
  const repeat = (duration: number) => edit(c => { c.loop = true; c.duration = Math.min(3600, duration); }, true);
  const delta = cue.behavior?.rootMotion?.samples.slice(-4);
  const stride = delta && mount ? Math.hypot(delta[1], delta[2]) * mount.height : 0;
  const travelTime = cycle && stride > 0.05 ? meters * cycle / stride : meters / 1.3;
  const destination = selected && index === points.length;

  return <section className={styles.pathControls} aria-label="Camino del personaje">
    {selected && <h3 ref={heading}>Camino · {destination ? 'Destino' : `Punto ${index + 1}`}</h3>}
    {!!route.length && <small className={styles.coordinates}>{route.length} {route.length === 1 ? 'punto' : 'puntos'} · {meters.toFixed(1)} m. Arrastra un círculo sobre el terreno para moverlo.</small>}
    <button disabled={!connected || picking || points.length >= 64} onClick={() => draw(cue.id)}>
      {route.length ? 'Añadir puntos al camino' : 'Dibujar camino punto a punto'}
    </button>
    {selected && <button disabled={!connected || picking || points.length >= 64} onClick={() => draw(cue.id, Math.min(index + 1, points.length))}>
      {destination ? 'Insertar punto antes del destino' : `Insertar punto después del ${index + 1}`}
    </button>}
    {!!route.length && <button onClick={() => {
      edit(c => {
        if (destination || !points.length) delete c.destination;
        else if (c.path) {
          c.path.splice(selected ? index : c.path.length - 1, 1);
          if (!c.path.length) delete c.path;
        }
      });
      clearSelection();
    }}>{destination || !points.length ? 'Quitar destino' : selected ? `Quitar el punto ${index + 1}` : 'Quitar el último punto'}</button>}
    <label className={styles.check}><input type="checkbox" checked={cue.loop === true}
      onChange={e => edit(c => { if (e.target.checked) c.loop = true; else delete c.loop; }, true)} />
      Repetir animación en bucle continuo
    </label>
    {paired.length > 0 && <small>Los bucles se aplican también al jinete montado.</small>}
    {cycle && <button disabled={cue.duration >= 3600} onClick={() => repeat(cue.duration + cycle)}>Añadir un ciclo ({cycle.toFixed(1)} s)</button>}
    {meters > 0.2 && <button onClick={() => repeat(Math.max(.05, Math.round(travelTime * 100) / 100))}>
      Repetir hasta el final del camino ({travelTime.toFixed(1)} s)
    </button>}
    {selected ? <button onClick={clearSelection}>Volver al momento</button> : <>
      <button onClick={() => capture(({ position }) => edit(c => { c.destination = position; }))}>Caminar hasta el centro de la vista</button>
      <button disabled={!connected || picking} onClick={() => pickDestination(cue.id)}>Elegir destino con un clic</button>
      {cue.destination && <small className={styles.coordinates}>Destino: {cue.destination.map(v => v.toFixed(1)).join(' · ')}</small>}
      {meters > 0.2 && <button onClick={() => edit(c => { c.duration = Math.max(.5, Math.round(meters / 1.3 * 10) / 10); })}>
        Ajustar la duración al recorrido ({(meters / 1.3).toFixed(1)} s)
      </button>}
      {!!route.length && <button onClick={() => edit(c => { delete c.path; delete c.destination; })}>Borrar el camino</button>}
    </>}
  </section>;
}
