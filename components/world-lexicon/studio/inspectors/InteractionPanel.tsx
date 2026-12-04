"use client";

import { setSceneEntries } from '@/features/story-studio/editing';
import type { Gate, Sequence, StudioProject, StudioScene, StudioSource } from '@/features/story-studio/model';
import { InspectorSection, InspectorSubgroup } from '../controls/InspectorSection';
import { buttonIcon } from '../StudioIcon';
import { uid } from '../studio-constants';
import styles from './InteractionPanel.module.css';

export type InteractionPanelProps = {
  project: StudioProject;
  source: StudioSource;
  scene: StudioScene;
  sequence: Sequence;
  list: { scene: StudioScene; sequence: Sequence }[];
  entries: { id: string; label: string }[];
  entryLabel: (id: string) => string;
  editSequence: (fn: (copy: Sequence) => void) => void;
  apply: <T>(op: () => T, then?: (result: T) => void) => T | null;
  change: (next: StudioProject) => boolean;
  searchQuery?: string;
};

const gateKindLabels: Record<Gate['kind'], string> = {
  continue: 'Esperar',
  auto: 'Automático',
  choice: 'Opciones',
  answer: 'Respuesta',
  object: 'Tocar objeto',
};

/** Inspector de interacción del momento: condición de avance (gate) y objetos tocables. */
export function InteractionPanel({
  project,
  source,
  scene,
  sequence,
  list,
  entries,
  entryLabel,
  editSequence,
  apply,
  change,
  searchQuery = '',
}: InteractionPanelProps) {
  return (
    <>
      <InspectorSection
        id="interaction-gate"
        title="Condición de Avance"
        meta={gateKindLabels[sequence.gate.kind]}
        defaultOpen
        searchQuery={searchQuery}
        keywords="avance gate continuar opciones respuesta instruccion objeto interaccion"
      >
        <InspectorSubgroup title="Modo e instrucción">
          <label>
            Avance
            <select
              value={sequence.gate.kind}
              onChange={e => {
                const kind = e.target.value as Gate['kind'];
                editSequence(s => {
                  s.gate =
                    kind === 'auto'
                      ? { kind }
                      : kind === 'continue'
                        ? { kind, prompt: 'Continúa cuando quieras.' }
                        : kind === 'choice'
                          ? {
                              kind,
                              prompt: 'Elige una respuesta.',
                              options: [
                                { id: 'option-a', label: 'Primera respuesta' },
                                { id: 'option-b', label: 'Segunda respuesta' },
                              ],
                            }
                          : kind === 'answer'
                            ? { kind, prompt: 'Escribe tu respuesta.', answers: ['Hola'] }
                            : { kind, prompt: 'Toca el objeto indicado.', entryIds: scene.entryIds.slice(0, 1) };
                });
              }}
            >
              <option value="continue">Esperar al estudiante</option>
              <option value="auto">Al terminar las acciones</option>
              <option value="choice">Elegir entre opciones</option>
              <option value="answer">Escribir una respuesta</option>
              <option value="object">Tocar un objeto</option>
            </select>
          </label>
          {sequence.gate.kind !== 'auto' && (
            <label>
              Instrucción
              <input
                value={sequence.gate.prompt}
                onChange={e =>
                  editSequence(s => {
                    if (s.gate.kind !== 'auto') s.gate.prompt = e.target.value;
                  })
                }
              />
            </label>
          )}
        </InspectorSubgroup>

        {sequence.gate.kind === 'choice' && (
          <InspectorSubgroup title="Opciones de respuesta" meta={`${sequence.gate.options.length}`}>
            {sequence.gate.options.map((o, i) => (
              <div key={o.id} className={styles.optionEditor}>
                <label>
                  Opción {i + 1}
                  <input
                    value={o.label}
                    onChange={e =>
                      editSequence(s => {
                        if (s.gate.kind === 'choice') {
                          s.gate.options[i].label = e.target.value;
                          delete s.gate.options[i].sentenceId;
                        }
                      })
                    }
                  />
                </label>
                <select
                  aria-label={`Frase de la Story para la opción ${i + 1}`}
                  value={o.sentenceId ?? ''}
                  onChange={e =>
                    editSequence(s => {
                      if (s.gate.kind === 'choice') {
                        const option = s.gate.options[i];
                        if (e.target.value) {
                          option.sentenceId = e.target.value;
                          option.label = (source.sentences.find(x => x.id === e.target.value)?.text ?? option.label).slice(0, 180);
                        } else delete option.sentenceId;
                      }
                    })
                  }
                >
                  <option value="">Texto libre</option>
                  {source.sentences.map(x => (
                    <option key={x.id} value={x.id}>
                      Frase: {x.text}
                    </option>
                  ))}
                </select>
                <select
                  aria-label={`Destino de opción ${i + 1}`}
                  value={o.nextSequenceId ?? ''}
                  onChange={e =>
                    editSequence(s => {
                      if (s.gate.kind === 'choice') s.gate.options[i].nextSequenceId = e.target.value || undefined;
                    })
                  }
                >
                  <option value="">Siguiente momento</option>
                  {list.map(x => (
                    <option key={x.sequence.id} value={x.sequence.id}>
                      {x.sequence.name}
                    </option>
                  ))}
                </select>
                {sequence.gate.kind === 'choice' && sequence.gate.options.length > 2 && (
                  <button
                    className={styles.danger}
                    onClick={() =>
                      editSequence(s => {
                        if (s.gate.kind === 'choice') s.gate.options.splice(i, 1);
                      })
                    }
                  >
                    Quitar opción {i + 1}
                  </button>
                )}
              </div>
            ))}
            {sequence.gate.options.length < 8 && (
              <button
                onClick={() =>
                  editSequence(s => {
                    if (s.gate.kind === 'choice') s.gate.options.push({ id: `option-${uid()}`, label: `Opción ${s.gate.options.length + 1}` });
                  })
                }
              >
                {buttonIcon('plus', 'Añadir opción')}
              </button>
            )}
            <p className={styles.hint}>Si eliges una frase de la Story, el estudiante verá su texto tal como está en la versión vinculada.</p>
          </InspectorSubgroup>
        )}

        {sequence.gate.kind === 'object' && (
          <InspectorSubgroup title="Objetos requeridos">
            {scene.entryIds.length ? (
              scene.entryIds.map(id => (
                <label className={styles.check} key={id}>
                  <input
                    type="checkbox"
                    checked={sequence.gate.kind === 'object' && sequence.gate.entryIds.includes(id)}
                    onChange={e =>
                      editSequence(s => {
                        if (s.gate.kind === 'object') {
                          const next = e.target.checked ? [...s.gate.entryIds, id] : s.gate.entryIds.filter(x => x !== id);
                          if (next.length) s.gate.entryIds = next;
                        }
                      })
                    }
                  />
                  {entryLabel(id)}
                </label>
              ))
            ) : (
              <p className={styles.hint}>Primero añade objetos tocables a la escena.</p>
            )}
          </InspectorSubgroup>
        )}

        {sequence.gate.kind === 'answer' && (
          <InspectorSubgroup title="Respuestas válidas">
            <label>
              Respuestas aceptadas (separadas por |)
              <input
                value={sequence.gate.answers.join(' | ')}
                onChange={e =>
                  editSequence(s => {
                    if (s.gate.kind === 'answer')
                      s.gate.answers = e.target.value
                        .split('|')
                        .map(x => x.trim())
                        .filter(Boolean);
                  })
                }
              />
            </label>
          </InspectorSubgroup>
        )}

        <p className={styles.hint}>El alumno puede mirar y tocar. El desplazamiento y los caminos se definen en la historia.</p>
      </InspectorSection>

      <InspectorSection
        id="interaction-objects"
        title="Objetos Tocables de la Escena"
        meta={`${scene.entryIds.length}`}
        defaultOpen
        searchQuery={searchQuery}
        keywords="objetos tocar palabras vocabulario escena"
      >
        {entries.map(entry => (
          <label className={styles.check} key={entry.id}>
            <input
              type="checkbox"
              checked={scene.entryIds.includes(entry.id)}
              onChange={e =>
                apply(
                  () =>
                    setSceneEntries(
                      project,
                      scene.id,
                      e.target.checked ? [...scene.entryIds, entry.id] : scene.entryIds.filter(id => id !== entry.id),
                    ),
                  change,
                )
              }
            />
            {entry.label}
          </label>
        ))}
      </InspectorSection>
    </>
  );
}
