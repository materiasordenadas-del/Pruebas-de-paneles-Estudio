"use client";

import { useMemo, useState } from 'react';
import type { Sequence, StudioScene } from '@/features/story-studio/model';
import { buildSceneOutlinerTree } from '@/features/story-studio/studio-workspace';
import { StudioIcon } from '../StudioIcon';
import styles from './SceneOutliner.module.css';

export type SceneOutlinerProps = {
  scene: StudioScene;
  sequence: Sequence;
  sentences: readonly { id: string; text: string }[];
  selectedActorId: string | null;
  selectedCameraId: string | null;
  selectedCueId: string | null;
  activeCameraId?: string | null;
  pilotCameraId?: string | null;
  student: boolean;
  ready: boolean;
  onSelectActor: (actorId: string) => void;
  onFocusActor: (actorId: string) => void;
  onSelectCamera: (cameraId: string) => void;
  onFocusCamera: (cameraId: string) => void;
  onPilotCamera: (cameraId: string | null) => void;
  onSelectLighting: () => void;
  onSelectClip: (cueId: string) => void;
  onAddActorClick: () => void;
  onAddCameraClick: () => void;
};

/**
 * Jerarquía de Escena (Outliner) para el panel izquierdo:
 * muestra Personajes (con monturas anidadas), Cámaras y Rigs, Iluminación y Clips del Momento.
 */
export function SceneOutliner({
  scene,
  sequence,
  sentences,
  selectedActorId,
  selectedCameraId,
  selectedCueId,
  activeCameraId = null,
  pilotCameraId = null,
  student,
  ready,
  onSelectActor,
  onFocusActor,
  onSelectCamera,
  onFocusCamera,
  onPilotCamera,
  onSelectLighting,
  onSelectClip,
  onAddActorClick,
  onAddCameraClick,
}: SceneOutlinerProps) {
  const [query, setQuery] = useState('');
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});

  const tree = useMemo(
    () =>
      buildSceneOutlinerTree({
        scene,
        sequence,
        activeCameraId,
        query,
        sentences,
      }),
    [scene, sequence, activeCameraId, query, sentences],
  );

  const toggleGroup = (id: string) => setCollapsed(prev => ({ ...prev, [id]: !prev[id] }));
  const isOpen = (id: string) => !!query.trim() || !collapsed[id];
  const actorTotal = scene.actors.length;
  const cameraTotal = scene.cameras?.length ?? 0;

  return (
    <div className={styles.root} data-testid="scene-outliner">
      <div className={styles.searchBar}>
        <div className={styles.searchWrap}>
          <input
            type="search"
            className={styles.searchInput}
            aria-label="Filtrar jerarquía de escena"
            placeholder="Filtrar personajes, cámaras, clips…"
            value={query}
            onChange={e => setQuery(e.target.value)}
          />
          {query && (
            <button
              type="button"
              className={styles.clearBtn}
              aria-label="Limpiar filtro de escena"
              onClick={() => setQuery('')}
            >
              ✕
            </button>
          )}
        </div>
      </div>

      <div className={styles.tree}>
        {query.trim() && tree.totalMatches === 0 ? (
          <div className={styles.emptySearch}>
            <span>Sin elementos que coincidan con «{query.trim()}».</span>
            <button type="button" onClick={() => setQuery('')}>
              Limpiar filtro
            </button>
          </div>
        ) : (
          <>
            {/* Personajes */}
            {(!query.trim() || tree.actors.length > 0) && (
              <div className={styles.group}>
                <div className={styles.groupHead}>
                  <button
                    type="button"
                    className={styles.groupToggle}
                    aria-expanded={isOpen('actors')}
                    onClick={() => toggleGroup('actors')}
                  >
                    <span aria-hidden="true">{isOpen('actors') ? '▾' : '▸'}</span>
                    <span>Personajes</span>
                    <span className={styles.groupCount}>{actorTotal}</span>
                  </button>
                  {!student && (
                    <button
                      type="button"
                      className={styles.groupAddBtn}
                      aria-label="Añadir personaje desde Recursos"
                      title="Añadir personaje desde Recursos"
                      onClick={onAddActorClick}
                    >
                      +
                    </button>
                  )}
                </div>
                {isOpen('actors') && (
                  <>
                    {tree.actors.length === 0 ? (
                      <div className={styles.emptyGroup}>Sin personajes en esta escena.</div>
                    ) : (
                      tree.actors.map(({ actor, riders }) => (
                        <div key={actor.id}>
                          <div className={styles.row} data-selected={selectedActorId === actor.id ? 'true' : undefined}>
                            <button
                              type="button"
                              className={styles.rowMain}
                              onClick={() => onSelectActor(actor.id)}
                              onDoubleClick={() => onFocusActor(actor.id)}
                            >
                              <span className={styles.rowIcon}>
                                <StudioIcon name="person" />
                              </span>
                              <span className={styles.rowText}>
                                <span className={styles.rowTitle}>{actor.name}</span>
                                <span className={styles.rowMeta}>
                                  {riders.length > 0
                                    ? `Montura · ${riders.length} jinete`
                                    : `${actor.position[0].toFixed(1)}, ${actor.position[2].toFixed(1)} m`}
                                </span>
                              </span>
                            </button>
                            <div className={styles.rowActions}>
                              <button
                                type="button"
                                className={styles.iconAction}
                                disabled={!ready}
                                aria-label={`Enfocar a ${actor.name}`}
                                title="Enfocar en el visor (F)"
                                onClick={() => {
                                  onSelectActor(actor.id);
                                  onFocusActor(actor.id);
                                }}
                              >
                                F
                              </button>
                            </div>
                          </div>

                          {riders.map(rider => (
                            <div
                              key={rider.id}
                              className={`${styles.row} ${styles.rowNested}`}
                              data-selected={selectedActorId === rider.id ? 'true' : undefined}
                            >
                              <button
                                type="button"
                                className={styles.rowMain}
                                onClick={() => onSelectActor(rider.id)}
                                onDoubleClick={() => onFocusActor(rider.id)}
                              >
                                <span className={styles.rowIcon}>
                                  <StudioIcon name="person" />
                                </span>
                                <span className={styles.rowText}>
                                  <span className={styles.rowTitle}>{rider.name}</span>
                                  <span className={styles.rowMeta}>Montado en {actor.name}</span>
                                </span>
                              </button>
                              <div className={styles.rowActions}>
                                <button
                                  type="button"
                                  className={styles.iconAction}
                                  disabled={!ready}
                                  aria-label={`Enfocar a ${rider.name}`}
                                  title="Enfocar en el visor (F)"
                                  onClick={() => {
                                    onSelectActor(rider.id);
                                    onFocusActor(rider.id);
                                  }}
                                >
                                  F
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      ))
                    )}
                  </>
                )}
              </div>
            )}

            {/* Cámaras y Rigs */}
            {(!query.trim() || tree.cameras.length > 0) && (
              <div className={styles.group}>
                <div className={styles.groupHead}>
                  <button
                    type="button"
                    className={styles.groupToggle}
                    aria-expanded={isOpen('cameras')}
                    onClick={() => toggleGroup('cameras')}
                  >
                    <span aria-hidden="true">{isOpen('cameras') ? '▾' : '▸'}</span>
                    <span>Cámaras y rigs</span>
                    <span className={styles.groupCount}>{cameraTotal}</span>
                  </button>
                  {!student && (
                    <button
                      type="button"
                      className={styles.groupAddBtn}
                      disabled={!ready}
                      aria-label="Nueva cámara desde la vista"
                      title="Nueva cámara desde la vista actual"
                      onClick={onAddCameraClick}
                    >
                      +
                    </button>
                  )}
                </div>
                {isOpen('cameras') && (
                  <>
                    {tree.cameras.length === 0 ? (
                      <div className={styles.emptyGroup}>Solo cámara inicial de escena.</div>
                    ) : (
                      tree.cameras.map(({ camera, isActive, bodyLabel, aimLabel }) => {
                        const isPiloting = pilotCameraId === camera.id;
                        return (
                          <div
                            key={camera.id}
                            className={styles.row}
                            data-selected={selectedCameraId === camera.id ? 'true' : undefined}
                          >
                            <button
                              type="button"
                              className={styles.rowMain}
                              onClick={() => onSelectCamera(camera.id)}
                              onDoubleClick={() => onFocusCamera(camera.id)}
                            >
                              <span className={styles.rowIcon}>
                                <StudioIcon name="camera" />
                              </span>
                              <span className={styles.rowText}>
                                <span className={styles.rowTitle}>{camera.name}</span>
                                <span className={styles.rowMeta}>
                                  {isPiloting ? (
                                    <span className={styles.pilotMark}>Pilotando</span>
                                  ) : isActive ? (
                                    <span className={styles.activeMark}>Activa</span>
                                  ) : (
                                    bodyLabel
                                  )}{' '}
                                  · {isPiloting || isActive ? bodyLabel : aimLabel}
                                </span>
                              </span>
                            </button>
                            <div className={styles.rowActions}>
                              <button
                                type="button"
                                className={styles.iconAction}
                                disabled={!ready}
                                aria-label={`Enfocar cámara ${camera.name}`}
                                title="Ver desde esta cámara (F)"
                                onClick={() => {
                                  onSelectCamera(camera.id);
                                  onFocusCamera(camera.id);
                                }}
                              >
                                F
                              </button>
                              {!student && (
                                <button
                                  type="button"
                                  className={styles.iconAction}
                                  disabled={!ready}
                                  aria-pressed={isPiloting}
                                  aria-label={isPiloting ? `Salir de pilotaje de ${camera.name}` : `Pilotar cámara ${camera.name}`}
                                  title={isPiloting ? 'Detener pilotaje' : 'Pilotar cámara (WASD / órbita)'}
                                  onClick={() => onPilotCamera(isPiloting ? null : camera.id)}
                                >
                                  <StudioIcon name="look" />
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })
                    )}
                  </>
                )}
              </div>
            )}

            {/* Iluminación y Atmósfera */}
            {tree.lightingMatches && (
              <div className={styles.group}>
                <div className={styles.groupHead}>
                  <button
                    type="button"
                    className={styles.groupToggle}
                    aria-expanded={isOpen('lighting')}
                    onClick={() => toggleGroup('lighting')}
                  >
                    <span aria-hidden="true">{isOpen('lighting') ? '▾' : '▸'}</span>
                    <span>Iluminación y atmósfera</span>
                  </button>
                </div>
                {isOpen('lighting') && (
                  <div className={styles.row}>
                    <button type="button" className={styles.rowMain} onClick={onSelectLighting}>
                      <span className={styles.rowIcon}>
                        <StudioIcon name="sun" />
                      </span>
                      <span className={styles.rowText}>
                        <span className={styles.rowTitle}>Sol, luna y niebla</span>
                        <span className={`${styles.rowMeta} ${styles.mono}`}>{tree.lightingSummary}</span>
                      </span>
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* Clips del Momento */}
            {(!query.trim() || tree.clips.length > 0) && (
              <div className={styles.group}>
                <div className={styles.groupHead}>
                  <button
                    type="button"
                    className={styles.groupToggle}
                    aria-expanded={isOpen('clips')}
                    onClick={() => toggleGroup('clips')}
                  >
                    <span aria-hidden="true">{isOpen('clips') ? '▾' : '▸'}</span>
                    <span>Clips del momento</span>
                    <span className={styles.groupCount}>{sequence.cues.length}</span>
                  </button>
                </div>
                {isOpen('clips') && (
                  <>
                    {tree.clips.length === 0 ? (
                      <div className={styles.emptyGroup}>Sin clips en este momento.</div>
                    ) : (
                      tree.clips.map(({ cue, label, kindLabel }) => (
                        <div
                          key={cue.id}
                          className={styles.row}
                          data-selected={selectedCueId === cue.id ? 'true' : undefined}
                        >
                          <button type="button" className={styles.rowMain} onClick={() => onSelectClip(cue.id)}>
                            <span className={styles.rowIcon}>
                              <StudioIcon
                                name={
                                  cue.kind === 'dialogue'
                                    ? 'chat'
                                    : cue.kind === 'sound'
                                      ? 'sound'
                                      : cue.kind === 'light'
                                        ? 'sun'
                                        : cue.kind === 'actor'
                                          ? 'person'
                                          : 'camera'
                                }
                              />
                            </span>
                            <span className={styles.rowText}>
                              <span className={styles.rowTitle}>{label}</span>
                              <span className={styles.rowMeta}>
                                <span className={styles.mono}>{cue.at.toFixed(1)}s</span> · {kindLabel}
                              </span>
                            </span>
                          </button>
                        </div>
                      ))
                    )}
                  </>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
