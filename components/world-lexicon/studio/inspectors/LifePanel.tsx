"use client";

import {
  defaultLife,
  LIFE_AFFORDANCES,
  LIFE_ROLES,
  lifeIsStale,
  type LifeAffordance,
  type LifeRole,
  type SceneLife,
} from '@/features/story-studio/life';
import type { StudioProject, StudioScene } from '@/features/story-studio/model';
import { InspectorSection, InspectorSubgroup } from '../controls/InspectorSection';
import { parseNumber, uid } from '../studio-constants';
import styles from './LifePanel.module.css';

export type LifePanelProps = {
  scene: StudioScene;
  characters: { id: string; label: string }[];
  connected: boolean;
  ready: boolean;
  recordingLife: boolean;
  edit: (fn: (copy: StudioProject) => void) => void;
  editLife: (fn: (life: SceneLife) => void) => void;
  editLifeLine: (index: number, text: string) => void;
  addLifePoint: () => void;
  recordLife: () => void;
  searchQuery?: string;
};

/** Inspector de vida ambiental de la escena: reparto de NPC, puntos de uso y grabación en bucle. */
export function LifePanel({
  scene,
  characters,
  connected,
  ready,
  recordingLife,
  edit,
  editLife,
  editLifeLine,
  addLifePoint,
  recordLife,
  searchQuery = '',
}: LifePanelProps) {
  const life = scene.life;
  const lifeRecording = life?.recording;
  const lifeStale = life ? lifeIsStale(life) : false;
  const npcName = (id: string) => {
    const i = life?.cast.findIndex(c => c.id === id) ?? -1;
    return i < 0 || !life ? 'NPC' : `${LIFE_ROLES[life.cast[i].roleId]} ${i + 1}`;
  };

  if (!life) {
    return (
      <InspectorSection
        id="life-setup"
        title="Vida Ambiental"
        meta="Inactiva"
        defaultOpen
        searchQuery={searchQuery}
        keywords="vida ambiental npc reparto escenario grabacion"
      >
        <p className={styles.hint}>
          NPC con su propio papel que dan vida al lugar. Se graban una sola vez: el estudiante y el tutor siempre ven la misma escena.
        </p>
        <button
          className={styles.wideButton}
          onClick={() =>
            edit(copy => {
              copy.scenes.find(s => s.id === scene.id)!.life = defaultLife(Math.floor(Math.random() * 0xffffffff));
            })
          }
        >
          Añadir vida ambiental a esta escena
        </button>
      </InspectorSection>
    );
  }

  return (
    <>
      <InspectorSection
        id="life-cast"
        title="Reparto de NPC"
        meta={`${life.cast.length}`}
        defaultOpen
        searchQuery={searchQuery}
        keywords="vida ambiental npc reparto personaje papel"
      >
        <p className={styles.hint}>
          NPC con su propio papel que dan vida al lugar. Se graban una sola vez: el estudiante y el tutor siempre ven la misma escena.
        </p>
        {life.cast.map((c, i) => (
          <label key={c.id}>
            {npcName(c.id)}
            <select
              aria-label={`Papel del NPC ${i + 1}`}
              value={c.roleId}
              onChange={e =>
                editLife(l => {
                  l.cast[i].roleId = e.target.value as LifeRole;
                })
              }
            >
              {Object.entries(LIFE_ROLES).map(([id, label]) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
            </select>
            <select
              aria-label={`Personaje del NPC ${i + 1}`}
              value={c.characterId}
              onChange={e =>
                editLife(l => {
                  l.cast[i].characterId = e.target.value;
                })
              }
            >
              {[...characters, ...(characters.some(x => x.id === c.characterId) ? [] : [{ id: c.characterId, label: c.characterId }])].map(
                x => (
                  <option key={x.id} value={x.id}>
                    {x.label}
                  </option>
                ),
              )}
            </select>
            <button
              onClick={() =>
                editLife(l => {
                  l.cast.splice(i, 1);
                })
              }
            >
              Quitar
            </button>
          </label>
        ))}
        <div className={styles.inlineButtons}>
          <button
            disabled={!characters.length}
            onClick={() =>
              editLife(l => {
                l.cast.push({
                  id: uid(),
                  roleId: 'transeunte',
                  characterId: characters[0].id,
                  height: Math.round((1.6 + Math.random() * 0.25) * 100) / 100,
                });
              })
            }
          >
            Añadir NPC
          </button>
        </div>
      </InspectorSection>

      <InspectorSection
        id="life-points"
        title="Puntos del Escenario"
        meta={`${life.points.length}`}
        defaultOpen
        searchQuery={searchQuery}
        keywords="puntos escenario plazas orientacion uso npc"
      >
        <p className={styles.hint}>Cada punto declara qué se puede hacer en él. Los NPC eligen según su papel.</p>
        {life.points.map((p, i) => (
          <label key={p.id}>
            Punto {i + 1}
            <select
              aria-label={`Uso del punto ${i + 1}`}
              value={p.kind}
              onChange={e =>
                editLife(l => {
                  l.points[i].kind = e.target.value as LifeAffordance;
                })
              }
            >
              {Object.entries(LIFE_AFFORDANCES).map(([id, label]) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
            </select>
            <span className={styles.twoColumns}>
              <input
                aria-label={`Plazas del punto ${i + 1}`}
                type="number"
                min={1}
                max={8}
                value={p.slots}
                onChange={e =>
                  editLife(l => {
                    l.points[i].slots = Math.min(8, Math.max(1, Math.round(parseNumber(e.target.value, 1))));
                  })
                }
              />
              <input
                aria-label={`Orientación del punto ${i + 1} (grados)`}
                type="number"
                step="5"
                value={Math.round((p.rotation * 180) / Math.PI)}
                onChange={e =>
                  editLife(l => {
                    l.points[i].rotation = (parseNumber(e.target.value, 0) * Math.PI) / 180;
                  })
                }
              />
            </span>
            <button
              onClick={() =>
                editLife(l => {
                  l.points.splice(i, 1);
                })
              }
            >
              Quitar
            </button>
          </label>
        ))}
        <button className={styles.wideButton} disabled={!ready} onClick={addLifePoint}>
          Añadir punto donde mira la cámara
        </button>
      </InspectorSection>

      <InspectorSection
        id="life-recording"
        title="Grabación y Bucle"
        meta={`${life.duration} s`}
        defaultOpen
        searchQuery={searchQuery}
        keywords="grabacion bucle duracion radio variacion semilla frases"
      >
        <InspectorSubgroup title="Parámetros del bucle">
          <div className={styles.twoColumns}>
            <label>
              Duración del bucle (s)
              <input
                type="number"
                min={20}
                max={600}
                value={life.duration}
                onChange={e =>
                  editLife(l => {
                    l.duration = Math.min(600, Math.max(20, parseNumber(e.target.value, 90)));
                  })
                }
              />
            </label>
            <label>
              Radio del área (m)
              <input
                type="number"
                min={8}
                max={80}
                value={life.radius}
                onChange={e =>
                  editLife(l => {
                    l.radius = Math.min(80, Math.max(8, parseNumber(e.target.value, 25)));
                  })
                }
              />
            </label>
          </div>
          <label>
            Variación
            <input
              type="number"
              min={0}
              value={life.seed}
              onChange={e =>
                editLife(l => {
                  l.seed = Math.min(0xffffffff, Math.max(0, Math.round(parseNumber(e.target.value, 0))));
                })
              }
            />
          </label>
        </InspectorSubgroup>

        <InspectorSubgroup title="Acciones de grabación">
          <div className={styles.inlineButtons}>
            <button
              onClick={() =>
                editLife(l => {
                  l.seed = Math.floor(Math.random() * 0xffffffff);
                })
              }
            >
              Otra variación
            </button>
            <button disabled={!connected || !ready || recordingLife || !life.cast.length} onClick={recordLife}>
              {recordingLife ? 'Grabando…' : lifeRecording ? 'Volver a grabar' : 'Grabar vida ambiental'}
            </button>
          </div>
          <p className={styles.hint}>
            {!lifeRecording
              ? 'Sin grabar: el estudiante no verá NPC ambientales.'
              : lifeStale
                ? 'La configuración cambió después de grabar. Vuelve a grabar para que el estudiante vea los NPC.'
                : `Grabado · ${lifeRecording.tracks.length} NPC · bucle de ${Math.round(lifeRecording.loop)} s · ${lifeRecording.lines.length} frases.`}
          </p>
          {lifeRecording &&
            lifeRecording.warnings.map(w => (
              <p className={styles.hint} key={w}>
                ⚠ {w}
              </p>
            ))}
        </InspectorSubgroup>

        {lifeRecording && !lifeStale && lifeRecording.lines.length > 0 && (
          <InspectorSubgroup title="Frases ambientales" meta={`${lifeRecording.lines.length}`}>
            {lifeRecording.lines.map((l, i) => (
              <label key={l.id}>
                {l.at.toFixed(1)} s · {npcName(l.npcId)}
                <input value={l.text} maxLength={240} onChange={e => editLifeLine(i, e.target.value)} />
              </label>
            ))}
          </InspectorSubgroup>
        )}
      </InspectorSection>

      <button
        className={styles.wideButton}
        onClick={() =>
          edit(copy => {
            delete copy.scenes.find(s => s.id === scene.id)!.life;
          })
        }
      >
        Quitar la vida ambiental de esta escena
      </button>
    </>
  );
}
