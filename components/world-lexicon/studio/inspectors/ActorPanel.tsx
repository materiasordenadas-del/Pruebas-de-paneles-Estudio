"use client";

import {
  defaultActorLife,
  describeActorLife,
  LIFE_MOODS,
  LIFE_MOOD_LABELS,
  type LifeMood,
} from '@/features/story-studio/actor-life';
import type { Actor, StudioProject, StudioScene } from '@/features/story-studio/model';
import { placeActor } from '@/features/story-studio/mount';
import { commitPlacement } from '@/features/story-studio/staging';
import {
  BUILTIN_PROP_CATALOG,
  createBuiltinAttachment,
  type BuiltinPropId,
} from '@/shared/contracts/attachments';
import { StudioActorPlacement } from '../../StudioActorPlacement';
import { InspectorSection, InspectorSubgroup } from '../controls/InspectorSection';
import { ScrubNumberInput } from '../controls/ScrubNumberInput';
import { Vec3Field } from '../controls/Vec3Field';
import styles from './ActorPanel.module.css';

export type ActorPanelProps = {
  scene: StudioScene;
  actor: Actor | undefined;
  characters: { id: string; label: string }[];
  connected: boolean;
  ready: boolean;
  setActorId: (id: string | null) => void;
  replaceActorModel: (characterId: string) => void;
  edit: (fn: (copy: StudioProject) => void) => void;
  frameActor: (actorId: string, shotType: string) => void;
  openWorkshop: (editor?: 'body' | 'face') => Promise<void>;
  setMount: (riderId: string, horseId: string | null) => void;
  removeActor: (actorId: string) => void;
  sendPlaceActor: (actorId: string, name: string) => void;
  setStatus: (message: string) => void;
  searchQuery?: string;
};

/**
 * Inspector modular de personajes: selector, transformación 3D con scrubbing por eje,
 * colocación y montura, encuadre rápido, vida en reposo y objetos vinculados.
 */
export function ActorPanel({
  scene,
  actor,
  characters,
  connected,
  ready,
  setActorId,
  replaceActorModel,
  edit,
  frameActor,
  openWorkshop,
  setMount,
  removeActor,
  sendPlaceActor,
  setStatus,
  searchQuery = '',
}: ActorPanelProps) {
  const rotationDeg = actor ? Math.round((actor.rotation * 180) / Math.PI) : 0;
  const mountName = actor?.montura ? scene.actors.find(a => a.id === actor.montura!.caballoId)?.name : undefined;

  return (
    <>
      <InspectorSection
        id="actor-identity"
        title="Personaje y Modelo"
        meta={actor ? actor.name : `${scene.actors.length}`}
        defaultOpen
        searchQuery={searchQuery}
        keywords="personaje actor nombre modelo papel"
      >
        <InspectorSubgroup title="Selección">
          <label>
            Personaje seleccionado
            <select value={actor?.id ?? ''} onChange={e => setActorId(e.target.value)}>
              {!scene.actors.length && <option>Añade un personaje de la biblioteca</option>}
              {scene.actors.map(a => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          </label>
        </InspectorSubgroup>
        {actor && (
          <InspectorSubgroup title="Identidad y modelo">
            <label>
              Nombre del papel
              <input
                value={actor.name}
                onChange={e =>
                  edit(copy => {
                    copy.scenes.find(s => s.id === scene.id)!.actors.find(a => a.id === actor.id)!.name = e.target.value;
                  })
                }
              />
            </label>
            <label>
              Modelo del personaje
              <select aria-label="Modelo del personaje" value={actor.characterId} onChange={e => replaceActorModel(e.target.value)}>
                {characters.map(c => (
                  <option key={c.id} value={c.id}>
                    {c.label}
                  </option>
                ))}
              </select>
            </label>
          </InspectorSubgroup>
        )}
      </InspectorSection>

      {actor && (
        <>
          <InspectorSection
            id="actor-transform"
            title="Transformación"
            meta={`${actor.position[0].toFixed(1)}, ${actor.position[2].toFixed(1)} · ${rotationDeg}°`}
            defaultOpen
            dataSection="actor-transform"
            searchQuery={searchQuery}
            keywords="posicion coordenadas rotacion orientacion colocar mover girar xyz"
          >
            <InspectorSubgroup title="Colocación rápida">
              <button
                className={styles.wideButton}
                disabled={!connected}
                title={connected ? 'Después, un clic en el suelo lo coloca (Esc cancela)' : 'El escenario aún no está conectado'}
                onClick={() => sendPlaceActor(actor.id, actor.name)}
              >
                Colocar con un clic en el escenario
              </button>
              {actor.montura && (
                <p className={styles.hint}>
                  Va montado en {mountName ?? 'su montura'}: la pelvis sigue a la silla. Moverlo o girarlo aquí ajusta su sitio sobre la montura.
                </p>
              )}
            </InspectorSubgroup>

            <InspectorSubgroup title="Coordenadas 3D">
              <Vec3Field
                label="Posición"
                unit="m"
                value={actor.position}
                step={0.1}
                precision={2}
                onChange={position =>
                  edit(copy => {
                    placeActor(copy.scenes.find(s => s.id === scene.id)!.actors, actor.id, { position });
                  })
                }
              />
              <div style={{ marginTop: 10 }}>
                <label style={{ margin: '0 0 4px', display: 'block' }}>Orientación (Y)</label>
                <ScrubNumberInput
                  prefix="RY"
                  unit="°"
                  ariaLabel="Orientación (grados)"
                  value={rotationDeg}
                  step={5}
                  precision={0}
                  onChange={deg =>
                    edit(copy => {
                      placeActor(copy.scenes.find(s => s.id === scene.id)!.actors, actor.id, {
                        rotation: (deg * Math.PI) / 180,
                      });
                    })
                  }
                />
              </div>
            </InspectorSubgroup>
          </InspectorSection>

          <InspectorSection
            id="actor-placement"
            title="Colocación y Montura"
            meta={mountName ? `Monta a ${mountName}` : 'A pie'}
            defaultOpen={false}
            searchQuery={searchQuery}
            keywords="montura caballo jinete distancia suelo mirar"
          >
            <InspectorSubgroup title="Alineación en el escenario">
              <StudioActorPlacement
                actor={actor}
                actors={scene.actors}
                onChange={next => edit(copy => commitPlacement(copy.scenes.find(s => s.id === scene.id)!.actors, next))}
                onError={setStatus}
              />
            </InspectorSubgroup>
            <InspectorSubgroup title="Montura">
              <label>
                Va montado en
                <select
                  value={actor.montura?.caballoId ?? ''}
                  disabled={!actor.montura && scene.actors.some(r => r.montura?.caballoId === actor.id)}
                  title={
                    scene.actors.some(r => r.montura?.caballoId === actor.id)
                      ? 'Lleva un jinete: una montura no puede ir montada.'
                      : 'La pelvis del jinete sigue a la silla; el jinete se puede mover, girar y animar.'
                  }
                  onChange={e => setMount(actor.id, e.target.value || null)}
                >
                  <option value="">(a pie)</option>
                  {scene.actors
                    .filter(a => a.id !== actor.id && !a.montura && !scene.actors.some(r => r.id !== actor.id && r.montura?.caballoId === a.id))
                    .map(a => (
                      <option key={a.id} value={a.id}>
                        {a.name}
                      </option>
                    ))}
                </select>
              </label>
            </InspectorSubgroup>
          </InspectorSection>

          <InspectorSection
            id="actor-framing"
            title="Encuadre Rápido"
            meta={actor.name}
            defaultOpen
            searchQuery={searchQuery}
            keywords="encuadrar plano general medio primero camara"
          >
            <div className={styles.inlineButtons}>
              {[
                ['general', 'General'],
                ['medio', 'Medio'],
                ['primero', 'Primer plano'],
              ].map(([type, label]) => (
                <button
                  key={type}
                  disabled={!ready}
                  title={`Plano «${label} · ${actor.name}» para este momento`}
                  onClick={() => frameActor(actor.id, type)}
                >
                  {label}
                </button>
              ))}
            </div>
            <p className={styles.hint}>El encuadre se calcula con el tamaño real del personaje y fija el plano de este momento.</p>
          </InspectorSection>

          <InspectorSection
            id="actor-life"
            title="Vida y Comportamiento"
            meta={actor.vida?.activa ? LIFE_MOOD_LABELS[actor.vida.animo] : 'Inactivo'}
            defaultOpen={false}
            searchQuery={searchQuery}
            keywords="vida reposo animo respirar parpadear rostro taller facial"
          >
            <InspectorSubgroup title="Comportamiento en reposo">
              <label className={styles.check}>
                <input
                  type="checkbox"
                  checked={!!actor.vida?.activa}
                  onChange={e =>
                    edit(copy => {
                      const a = copy.scenes.find(s => s.id === scene.id)!.actors.find(x => x.id === actor.id)!;
                      if (e.target.checked) a.vida = { ...(a.vida ?? defaultActorLife()), activa: true };
                      else if (a.vida) a.vida.activa = false;
                    })
                  }
                />
                {' '}Vivo cuando está quieto
              </label>
              {actor.vida?.activa && (
                <label>
                  Ánimo en la escena
                  <select
                    aria-label="Ánimo en reposo en la escena"
                    value={actor.vida.animo}
                    onChange={e =>
                      edit(copy => {
                        const a = copy.scenes.find(s => s.id === scene.id)!.actors.find(x => x.id === actor.id)!;
                        if (a.vida) a.vida.animo = e.target.value as LifeMood;
                      })
                    }
                  >
                    {LIFE_MOODS.map(m => (
                      <option key={m} value={m}>
                        {LIFE_MOOD_LABELS[m]}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <p className={styles.hint}>
                {describeActorLife(actor.vida, id => scene.actors.find(a => a.id === id)?.name)}
                {actor.vida?.activa ? ' Respira, parpadea, mira y hace gestos pequeños mientras no tiene una actuación.' : ''}
              </p>
            </InspectorSubgroup>
            <InspectorSubgroup title="Edición avanzada">
              <button className={styles.wideButton} disabled={!ready} onClick={() => void openWorkshop('face')}>
                Ajustar vida y rostro en el Taller facial ↗
              </button>
            </InspectorSubgroup>
          </InspectorSection>

          <InspectorSection
            id="actor-props"
            title="Objetos Vinculados"
            meta={`${(actor.attachments ?? []).length}`}
            defaultOpen={false}
            searchQuery={searchQuery}
            keywords="objetos accesorios props mano espada lanza libro"
          >
            <InspectorSubgroup title="Objetos actuales">
              {(actor.attachments ?? []).length ? (
                <div style={{ display: 'grid', gap: 4, marginBottom: 6 }}>
                  {(actor.attachments ?? []).map(att => (
                    <div key={att.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                      <span>
                        {att.name || att.assetUrl} · <small>{att.bone}</small>
                      </span>
                      <button
                        type="button"
                        aria-label={`Quitar ${att.name || att.id}`}
                        onClick={() =>
                          edit(copy => {
                            const a = copy.scenes.find(s => s.id === scene.id)!.actors.find(x => x.id === actor.id)!;
                            const rest = (a.attachments ?? []).filter(x => x.id !== att.id);
                            if (rest.length) a.attachments = rest;
                            else delete a.attachments;
                          })
                        }
                      >
                        ✕
                      </button>
                    </div>
                  ))}
                </div>
              ) : (
                <p className={styles.hint}>Sin objetos vinculados. Puedes añadir uno aquí o ajustarlo en el Taller de animación.</p>
              )}
            </InspectorSubgroup>
            <InspectorSubgroup title="Añadir accesorio">
              <label>
                Añadir objeto a la mano
                <select
                  aria-label="Añadir objeto vinculado"
                  value=""
                  onChange={e => {
                    const propId = e.target.value as BuiltinPropId | '';
                    if (!propId) return;
                    edit(copy => {
                      const a = copy.scenes.find(s => s.id === scene.id)!.actors.find(x => x.id === actor.id)!;
                      const list = a.attachments ?? [];
                      const att = createBuiltinAttachment(propId, { id: `att_${propId}_${Date.now().toString(36)}` });
                      a.attachments = [...list, att];
                    });
                  }}
                >
                  <option value="">Elegir objeto…</option>
                  {BUILTIN_PROP_CATALOG.map(p => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.defaultBone === 'handL' ? 'mano izq.' : 'mano der.'})
                    </option>
                  ))}
                </select>
              </label>
            </InspectorSubgroup>
          </InspectorSection>

          <button className={`${styles.wideButton} ${styles.danger}`} onClick={() => removeActor(actor.id)}>
            Quitar a {actor.name} de la escena
          </button>
        </>
      )}
    </>
  );
}
