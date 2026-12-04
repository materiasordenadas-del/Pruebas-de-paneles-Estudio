"use client";

import { LIFE_MOODS, LIFE_MOOD_LABELS, type LifeMood } from '@/features/story-studio/actor-life';
import type { StudioAudioAsset } from '@/features/story-studio/browser-media';
import { chainCue, dialogueDuration, type FlowIssue } from '@/features/story-studio/editing';
import type { SceneLight } from '@/features/story-studio/light';
import type { Cue, Sequence, Shot, StudioProject, StudioScene, StudioSource, Vec3 } from '@/features/story-studio/model';
import { dbLabel, fadeSoundEnvelope, setSoundEnvelope, soundEnvelopePoints } from '@/features/story-studio/secuencia-pro';
import { PathControls } from './PathControls';
import { CameraCueInspector } from '../../StudioCameraRigs';
import { StudioLightCueInspector } from '../../StudioLightControls';
import { StudioMomentDuration } from '../../StudioMomentDuration';
import { InspectorSection, InspectorSubgroup } from '../controls/InspectorSection';
import { actionNames, cueText, kindNames, parseNumber } from '../studio-constants';
import styles from './MomentPanel.module.css';

export type MomentPanelProps = {
  project: StudioProject;
  source: StudioSource;
  scene: StudioScene;
  sequence: Sequence;
  sequenceIndex: number;
  selectedCue: Cue | undefined;
  issues: Map<string, FlowIssue[]>;
  coverage: { uses: Map<string, unknown[]> };
  characterClips: Record<string, string[]>;
  audioAssets: readonly StudioAudioAsset[];
  connected: boolean;
  picking: boolean;
  focusWithLine: boolean;
  setFocusWithLine: (on: boolean) => void;
  pathPoint: { cueId: string; index: number } | null;
  setPathPoint: (p: { cueId: string; index: number } | null) => void;
  supportsAction: (action: string, characterId?: string) => boolean;
  cueStart: (cueId: string) => Vec3 | null;
  cueRoute: (cue: Cue) => Vec3[];
  lightAt: (at: number) => SceneLight;
  setSelectedCueId: (id: string | null) => void;
  setLastSpeakerId: (id: string | null) => void;
  edit: (fn: (copy: StudioProject) => void) => void;
  editSequence: (fn: (copy: Sequence) => void) => void;
  editCue: (fn: (cue: Cue) => void) => void;
  apply: <T>(op: () => T, then?: (result: T) => void) => T | null;
  change: (next: StudioProject) => boolean;
  syncAutoActing: (next: StudioProject, seqId: string, cueIds: readonly string[]) => StudioProject;
  moveCurrentSequence: (to: number) => void;
  copySequence: () => void;
  removeSequence: () => void;
  copyCue: (id: string) => void;
  removeCue: (id: string) => void;
  autoActing: (cueId: string) => void;
  capture: (fn: (value: { shot: Shot; position: Vec3 }) => void) => void;
  pickWalkDestination: (cueId: string) => void;
  drawWalkPath: (cueId: string, insertAt?: number) => void;
  setStatus: (message: string) => void;
  onPreviewLight?: (light: SceneLight | null) => void;
  searchQuery?: string;
};

/** Inspector del momento actual y de la acción (cue) seleccionada en la secuencia. */
export function MomentPanel({
  project,
  source,
  scene,
  sequence,
  sequenceIndex,
  selectedCue,
  issues,
  coverage,
  characterClips,
  audioAssets,
  connected,
  picking,
  focusWithLine,
  setFocusWithLine,
  pathPoint,
  setPathPoint,
  supportsAction,
  cueStart,
  cueRoute,
  lightAt,
  setSelectedCueId,
  setLastSpeakerId,
  edit,
  editSequence,
  editCue,
  apply,
  change,
  syncAutoActing,
  moveCurrentSequence,
  copySequence,
  removeSequence,
  copyCue,
  removeCue,
  autoActing,
  capture,
  pickWalkDestination,
  drawWalkPath,
  setStatus,
  onPreviewLight,
  searchQuery = '',
}: MomentPanelProps) {
  const pointIndex = selectedCue && pathPoint?.cueId === selectedCue.id ? pathPoint.index : null;
  const pathControls = selectedCue?.kind === 'actor' && (
    <PathControls cue={selectedCue} scene={scene} sequence={sequence} start={cueStart(selectedCue.id)}
      index={pointIndex} connected={connected} picking={picking} draw={drawWalkPath}
      editSequence={editSequence} clearSelection={() => setPathPoint(null)}
      capture={capture} pickDestination={pickWalkDestination} />
  );
  if (selectedCue?.kind === 'actor' && pointIndex !== null && pointIndex < cueRoute(selectedCue).length) return pathControls;

  const selectedActorName =
    selectedCue?.kind === 'actor'
      ? scene.actors.find(a => a.id === selectedCue.actorId)?.name
      : undefined;

  return (
    <>
      <InspectorSection
        id="moment-general"
        title="Momento y Duración"
        meta={sequence.name}
        defaultOpen
        searchQuery={searchQuery}
        keywords="momento secuencia nombre orden duplicar eliminar duracion"
      >
        <InspectorSubgroup title="Identidad y orden">
          <label>
            Nombre del momento
            <input
              value={sequence.name}
              onChange={e =>
                editSequence(s => {
                  s.name = e.target.value;
                })
              }
            />
          </label>
          <div className={styles.buttonGrid}>
            <button disabled={sequenceIndex === 0} onClick={() => moveCurrentSequence(sequenceIndex - 1)} title="Mover antes">
              ↑ Antes
            </button>
            <button
              disabled={sequenceIndex === scene.sequences.length - 1}
              onClick={() => moveCurrentSequence(sequenceIndex + 1)}
              title="Mover después"
            >
              ↓ Después
            </button>
            <button onClick={copySequence}>Duplicar momento</button>
            <button className={styles.danger} disabled={scene.sequences.length === 1} onClick={removeSequence}>
              Eliminar momento
            </button>
          </div>
          {(issues.get(sequence.id) ?? []).map(issue => (
            <p
              key={issue.code}
              className={styles.issueNote}
              data-severe={issue.code === 'unreachable' || issue.code === 'trapped' || issue.code === 'auto-loop'}
            >
              ⚠ {issue.message}
            </p>
          ))}
        </InspectorSubgroup>

        <InspectorSubgroup title="Duración del momento">
          <StudioMomentDuration
            key={sequence.id}
            scene={scene}
            sequenceId={sequence.id}
            onChange={next =>
              edit(copy => {
                copy.scenes[copy.scenes.findIndex(s => s.id === scene.id)] = next;
              })
            }
            onError={setStatus}
          />
        </InspectorSubgroup>
      </InspectorSection>

      <InspectorSection
        id="moment-cue"
        title="Acción Seleccionada"
        meta={selectedCue ? kindNames[selectedCue.kind] : `${sequence.cues.length} acciones`}
        defaultOpen
        searchQuery={searchQuery}
        keywords="accion clip seleccionar tiempos inicio duracion encadenar duplicar eliminar"
      >
        <InspectorSubgroup title="Selección y acciones rápidas">
          <label>
            Acción seleccionada
            <select value={selectedCue?.id ?? ''} onChange={e => setSelectedCueId(e.target.value)}>
              <option value="" disabled>
                Selecciona una acción
              </option>
              {sequence.cues.map(c => (
                <option value={c.id} key={c.id}>
                  {kindNames[c.kind]} · {c.kind === 'actor' ? actionNames[c.action] : cueText(c, scene, source.sentences, 30)}
                </option>
              ))}
            </select>
          </label>
          {selectedCue && (
            <div className={styles.inlineButtons}>
              <button onClick={() => copyCue(selectedCue.id)} title="Duplicar (Ctrl + D)">
                Duplicar acción
              </button>
              <button className={styles.danger} onClick={() => removeCue(selectedCue.id)} title="Eliminar (Supr)">
                Eliminar acción
              </button>
            </div>
          )}
        </InspectorSubgroup>

        {selectedCue && (
          <InspectorSubgroup title="Tiempos y encadenado" meta={`${selectedCue.at.toFixed(1)} s · ${selectedCue.duration.toFixed(1)} s`}>
            {sequence.cues.length > 1 && (
              <label>
                Empezar después de
                <select
                  aria-label="Empezar después de"
                  value=""
                  onChange={e => {
                    if (e.target.value) {
                      apply(
                        () => chainCue(project, sequence.id, selectedCue.id, e.target.value),
                        next => change(selectedCue.kind === 'dialogue' ? syncAutoActing(next, sequence.id, [selectedCue.id]) : next),
                      );
                    }
                  }}
                >
                  <option value="">Elige una acción…</option>
                  {sequence.cues
                    .filter(c => c.id !== selectedCue.id)
                    .sort((a, b) => a.at + a.duration - (b.at + b.duration))
                    .map(c => (
                      <option key={c.id} value={c.id}>
                        {kindNames[c.kind]} ·{' '}
                        {c.kind === 'actor'
                          ? `${scene.actors.find(a => a.id === c.actorId)?.name ?? ''} ${actionNames[c.action]}`
                          : cueText(c, scene, source.sentences, 26)}{' '}
                        · termina {(c.at + c.duration).toFixed(1)} s
                      </option>
                    ))}
                </select>
              </label>
            )}
            <div className={styles.twoColumns}>
              <label>
                Inicio (s)
                <input
                  type="number"
                  min="0"
                  step="0.1"
                  value={selectedCue.at}
                  onChange={e =>
                    editCue(c => {
                      c.at = Math.max(0, parseNumber(e.target.value, c.at));
                    })
                  }
                />
              </label>
              <label>
                Duración (s)
                <input
                  type="number"
                  min="0.05"
                  step="0.1"
                  value={selectedCue.duration}
                  onChange={e =>
                    editCue(c => {
                      c.duration = Math.max(0.05, parseNumber(e.target.value, c.duration));
                    })
                  }
                />
              </label>
            </div>
          </InspectorSubgroup>
        )}
      </InspectorSection>

      {selectedCue?.kind === 'dialogue' && (
        <InspectorSection
          id="moment-dialogue"
          title="Diálogo y Voz"
          meta={selectedCue.speakerId ? (scene.actors.find(a => a.id === selectedCue.speakerId)?.name ?? 'Personaje') : 'Narrador'}
          defaultOpen
          dataSection="dialogue"
          searchQuery={searchQuery}
          keywords="dialogo voz frase texto hablante narrador actuacion audio"
        >
          <InspectorSubgroup title="Frase y sincronía">
            <label>
              Intervención de la Story
              <select
                value={selectedCue.sentenceId}
                onChange={e =>
                  editCue(c => {
                    if (c.kind === 'dialogue') {
                      c.sentenceId = e.target.value;
                      if (!c.audioUrl) c.duration = dialogueDuration(source.sentences.find(s => s.id === e.target.value)?.text ?? '');
                    }
                  })
                }
              >
                {source.sentences.map(s => (
                  <option key={s.id} value={s.id}>
                    {(coverage.uses.get(s.id)?.length ?? 0) > (s.id === selectedCue.sentenceId ? 1 : 0) ? '● ' : '○ '}
                    {s.text}
                  </option>
                ))}
              </select>
            </label>
            <div className={styles.inlineButtons}>
              <button
                title="Duración según la longitud del texto (unas 2 palabras por segundo)"
                onClick={() =>
                  editCue(c => {
                    if (c.kind === 'dialogue') c.duration = dialogueDuration(source.sentences.find(s => s.id === c.sentenceId)?.text ?? '');
                  })
                }
              >
                Ajustar al texto
              </button>
              <button
                disabled={!selectedCue.audioUrl?.startsWith('studio-audio:') || !audioAssets.some(a => `studio-audio:${a.id}` === selectedCue.audioUrl)}
                title="Duración exacta de la grabación vinculada"
                onClick={() => {
                  const asset = audioAssets.find(a => `studio-audio:${a.id}` === selectedCue.audioUrl);
                  if (asset)
                    editCue(c => {
                      c.duration = Math.max(0.05, Math.round(asset.duration * 100) / 100);
                    });
                }}
              >
                Ajustar al audio
              </button>
            </div>
          </InspectorSubgroup>

          <InspectorSubgroup title="Hablante y actuación">
            <label>
              Quién habla
              <select
                value={selectedCue.speakerId ?? ''}
                onChange={e => {
                  const speaker = e.target.value || null;
                  if (speaker) setLastSpeakerId(speaker);
                  editCue(c => {
                    if (c.kind === 'dialogue') c.speakerId = speaker;
                  });
                }}
              >
                <option value="">Narrador</option>
                {scene.actors.map(a => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
            </label>
            <div className={styles.autoActing}>
              <button
                disabled={!selectedCue.speakerId}
                onClick={() => autoActing(selectedCue.id)}
                title="El hablante habla; los demás escuchan y lo miran. Se respeta la dirección manual."
              >
                Generar actuación
              </button>
              <label className={styles.check}>
                <input type="checkbox" checked={focusWithLine} onChange={e => setFocusWithLine(e.target.checked)} />
                con plano medio
              </label>
            </div>
            {sequence.cues.some(c => c.id.startsWith(`auto:${selectedCue.id}:`)) && (
              <p className={styles.hint}>Actuación automática activa: sigue a la intervención al moverla o cambiar quién habla.</p>
            )}
          </InspectorSubgroup>

          <InspectorSubgroup title="Audio de voz">
            <label>
              Archivo de voz (URL)
              <input
                placeholder="/audio/intervencion.mp3"
                value={selectedCue.audioUrl ?? ''}
                onChange={e =>
                  editCue(c => {
                    if (c.kind === 'dialogue') {
                      if (e.target.value) c.audioUrl = e.target.value;
                      else delete c.audioUrl;
                    }
                  })
                }
              />
            </label>
          </InspectorSubgroup>
        </InspectorSection>
      )}

      {selectedCue?.kind === 'actor' && (
        <InspectorSection
          id="moment-actor"
          title="Actuación del Personaje"
          meta={selectedActorName ? `${selectedActorName} · ${actionNames[selectedCue.action]}` : actionNames[selectedCue.action]}
          defaultOpen
          dataSection="actor"
          searchQuery={searchQuery}
          keywords="personaje actor actuacion caminar girar mirar expresion animo animacion corporal"
        >
          <InspectorSubgroup title="Acción y recorrido">
            <label>
              Actuación
              <select
                value={selectedCue.action}
                onChange={e =>
                  editCue(c => {
                    if (c.kind === 'actor') c.action = e.target.value as keyof typeof actionNames;
                  })
                }
              >
                {Object.entries(actionNames).map(([k, v]) => (
                  <option key={k} value={k} disabled={!supportsAction(k, scene.actors.find(a => a.id === selectedCue.actorId)?.characterId)}>
                    {v}
                  </option>
                ))}
              </select>
            </label>
            {selectedCue.action === 'turn' && (
              <label>
                Orientación final (grados)
                <input
                  type="number"
                  step="5"
                  value={Math.round(((selectedCue.rotation ?? scene.actors.find(a => a.id === selectedCue.actorId)?.rotation ?? 0) * 180) / Math.PI)}
                  onChange={e =>
                    editCue(c => {
                      if (c.kind === 'actor') c.rotation = (parseNumber(e.target.value, 0) * Math.PI) / 180;
                    })
                  }
                />
              </label>
            )}
            {selectedCue.action === 'look' && (
              <label>
                Mirar a
                <select
                  value={selectedCue.lookAt ?? ''}
                  onChange={e =>
                    editCue(c => {
                      if (c.kind === 'actor') {
                        if (e.target.value) c.lookAt = e.target.value;
                        else delete c.lookAt;
                      }
                    })
                  }
                >
                  <option value="">Selecciona un personaje</option>
                  {scene.actors
                    .filter(a => a.id !== selectedCue.actorId)
                    .map(a => (
                      <option key={a.id} value={a.id}>
                        {a.name}
                      </option>
                    ))}
                </select>
              </label>
            )}
            {(selectedCue.action === 'walk' || selectedCue.path?.length || selectedCue.destination || selectedCue.behavior) ? pathControls : null}
            <p className={styles.hint}>Se reutilizan los clips disponibles del modelo. Los gestos requieren su animación correspondiente.</p>
          </InspectorSubgroup>

          <InspectorSubgroup title="Expresión y ánimo">
            <label>
              Expresión del modelo
              <select
                value={selectedCue.expression ?? ''}
                onChange={e =>
                  editCue(c => {
                    if (c.kind === 'actor') {
                      if (e.target.value) c.expression = e.target.value;
                      else delete c.expression;
                    }
                  })
                }
              >
                <option value="">Mantener expresión actual</option>
                {(characterClips[scene.actors.find(a => a.id === selectedCue.actorId)?.characterId ?? ''] ?? [])
                  .filter(name => /facial|expression|face/i.test(name))
                  .map(name => (
                    <option key={name} value={name}>
                      {name.replace(/Samuel_Juan_Facial_/, '')}
                    </option>
                  ))}
              </select>
            </label>
            <label>
              Ánimo en reposo desde este momento
              <select
                aria-label="Ánimo en reposo desde este momento"
                value={selectedCue.vida?.animo ?? ''}
                onChange={e =>
                  editCue(c => {
                    if (c.kind !== 'actor') return;
                    const v = e.target.value as LifeMood | '';
                    if (v) c.vida = { ...(c.vida ?? {}), animo: v };
                    else if (c.vida) {
                      delete c.vida.animo;
                      if (!Object.keys(c.vida).length) delete c.vida;
                    }
                  })
                }
              >
                <option value="">Como en la escena</option>
                {LIFE_MOODS.map(m => (
                  <option key={m} value={m}>
                    {LIFE_MOOD_LABELS[m]}
                  </option>
                ))}
              </select>
            </label>
          </InspectorSubgroup>

          <InspectorSubgroup title="Animación corporal">
            <label>
              Clip corporal
              <select
                value={selectedCue.clipName ?? ''}
                onChange={e =>
                  editCue(c => {
                    if (c.kind === 'actor') {
                      if (e.target.value) c.clipName = e.target.value;
                      else delete c.clipName;
                    }
                  })
                }
              >
                <option value="">Según la actuación</option>
                {(characterClips[scene.actors.find(a => a.id === selectedCue.actorId)?.characterId ?? ''] ?? [])
                  .filter(name => !/facial|expression|face/i.test(name))
                  .map(name => (
                    <option key={name} value={name}>
                      {name === 'Catching_Breath'
                        ? 'Respirar'
                        : name === 'Slap_Reaction'
                          ? 'Reaccionar'
                          : name === 'Excited_Walk_M'
                            ? 'Caminar con entusiasmo'
                            : name === 'Walking'
                              ? 'Caminar'
                              : name === 'restpose'
                                ? 'Pose base'
                                : name}
                    </option>
                  ))}
              </select>
            </label>
          </InspectorSubgroup>
        </InspectorSection>
      )}

      {selectedCue?.kind === 'light' && (
        <InspectorSection
          id="moment-light"
          title="Iluminación del Clip"
          meta={selectedCue.label}
          defaultOpen
          dataSection="light"
          searchQuery={searchQuery}
          keywords="luz iluminacion sol luna atmosfera temperatura niebla"
        >
          <StudioLightCueInspector
            from={lightAt(selectedCue.at)}
            light={selectedCue.light}
            easing={selectedCue.easing}
            name={selectedCue.label}
            onPreview={onPreviewLight}
            onLight={next =>
              editCue(c => {
                if (c.kind === 'light') c.light = next;
              })
            }
            onEasing={e =>
              editCue(c => {
                if (c.kind === 'light') c.easing = e;
              })
            }
            onName={n =>
              editCue(c => {
                if (c.kind === 'light' && n.trim()) c.label = n;
              })
            }
          />
        </InspectorSection>
      )}

      {selectedCue?.kind === 'sound' && (
        <InspectorSection
          id="moment-sound"
          title="Sonido y Envolvente"
          meta={`${Math.round(selectedCue.volume * 100)} %`}
          defaultOpen
          dataSection="sound"
          searchQuery={searchQuery}
          keywords="sonido audio archivo volumen fade envolvente curva"
        >
          <InspectorSubgroup title="Fuente de audio">
            <label>
              Archivo de sonido
              <input
                value={selectedCue.audioUrl}
                onChange={e =>
                  editCue(c => {
                    if (c.kind === 'sound') c.audioUrl = e.target.value;
                  })
                }
              />
            </label>
          </InspectorSubgroup>

          <InspectorSubgroup title="Volumen y fundidos" meta={dbLabel(selectedCue.volume)}>
            <label>
              Volumen · <span style={{ fontVariantNumeric: 'tabular-nums' }}>{Math.round(selectedCue.volume * 100)} % ({dbLabel(selectedCue.volume)})</span>
              <input
                type="range"
                min="0"
                max="1"
                step=".02"
                value={selectedCue.volume}
                onChange={e =>
                  editCue(c => {
                    if (c.kind === 'sound') c.volume = Number(e.target.value);
                  })
                }
              />
            </label>
            <div className={styles.inlineButtons} style={{ marginTop: 8, flexWrap: 'wrap' }}>
              <button
                type="button"
                onClick={() =>
                  editSequence(s => {
                    const nextEnv = fadeSoundEnvelope(soundEnvelopePoints(selectedCue), 'in', 1, selectedCue.duration);
                    s.cues = setSoundEnvelope(s.cues, selectedCue.id, nextEnv);
                  })
                }
              >
                Fade entrada (1 s)
              </button>
              <button
                type="button"
                onClick={() =>
                  editSequence(s => {
                    const nextEnv = fadeSoundEnvelope(soundEnvelopePoints(selectedCue), 'out', 1, selectedCue.duration);
                    s.cues = setSoundEnvelope(s.cues, selectedCue.id, nextEnv);
                  })
                }
              >
                Fade salida (1 s)
              </button>
              {selectedCue.volumeEnvelope && (
                <button
                  type="button"
                  onClick={() =>
                    editCue(c => {
                      if (c.kind === 'sound') delete c.volumeEnvelope;
                    })
                  }
                >
                  Restablecer curva
                </button>
              )}
            </div>
            <p className={styles.hint}>
              {selectedCue.volumeEnvelope
                ? `Curva de volumen activa con ${selectedCue.volumeEnvelope.length} nodos. Haz doble clic sobre la onda en Secuencia para añadir más.`
                : 'Arrastra los nodos sobre la forma de onda en Secuencia o usa los fundidos rápidos.'}
            </p>
          </InspectorSubgroup>
        </InspectorSection>
      )}

      {(selectedCue?.kind === 'cameraSwitch' || selectedCue?.kind === 'cameraMove') && (
        <InspectorSection
          id="moment-camera-rig"
          title="Cámara del Clip"
          meta={kindNames[selectedCue.kind]}
          defaultOpen
          dataSection="camera-cue"
          searchQuery={searchQuery}
          keywords="camara corte movimiento transicion suavizado"
        >
          <CameraCueInspector scene={scene} cue={selectedCue} editCue={editCue} />
        </InspectorSection>
      )}

      {selectedCue?.kind === 'camera' && (
        <InspectorSection
          id="moment-camera-shot"
          title="Cámara del Clip"
          meta={`${selectedCue.shot.transition} s`}
          defaultOpen
          dataSection="camera-cue"
          searchQuery={searchQuery}
          keywords="camara transicion movimiento suavizado"
        >
          <InspectorSubgroup title="Transición y movimiento">
            <label>
              Transición de cámara (s)
              <input
                aria-label="Transición de cámara"
                type="number"
                min="0"
                max="30"
                step=".1"
                value={selectedCue.shot.transition}
                onChange={e =>
                  editCue(c => {
                    if (c.kind === 'camera') c.shot.transition = Math.min(30, Math.max(0, parseNumber(e.target.value, c.shot.transition)));
                  })
                }
              />
            </label>
            <label>
              Movimiento de cámara
              <select
                aria-label="Suavizado de cámara"
                value={selectedCue.shot.easing ?? 'linear'}
                onChange={e =>
                  editCue(c => {
                    if (c.kind === 'camera') c.shot.easing = e.target.value as 'linear' | 'easeIn' | 'easeOut' | 'easeInOut';
                  })
                }
              >
                <option value="linear">Velocidad constante</option>
                <option value="easeIn">Arranque suave</option>
                <option value="easeOut">Llegada suave</option>
                <option value="easeInOut">Arranque y llegada suaves</option>
              </select>
            </label>
          </InspectorSubgroup>
        </InspectorSection>
      )}
    </>
  );
}
