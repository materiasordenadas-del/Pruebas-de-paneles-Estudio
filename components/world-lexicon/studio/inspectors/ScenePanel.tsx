"use client";

import { resizeScene, setSceneEntries } from '@/features/story-studio/editing';
import { DEFAULT_LIGHT, type SceneLight } from '@/features/story-studio/light';
import { SCENE_AMBIENTS, type SceneAmbient, type StudioProject, type StudioScene } from '@/features/story-studio/model';
import { StudioLightLevels } from '../../StudioLightControls';
import { StudioSceneInspector } from '../../StudioSceneInspector';
import { StudioVariantPicker } from '../../StudioVariantPicker';
import { InspectorSection, InspectorSubgroup } from '../controls/InspectorSection';
import { ambientNames } from '../studio-constants';
import styles from './ScenePanel.module.css';

export type ScenePanelProps = {
  project: StudioProject;
  scene: StudioScene;
  student: boolean;
  connected: boolean;
  picking: boolean;
  entryLabel: (id: string) => string;
  edit: (fn: (copy: StudioProject) => void) => void;
  apply: <T>(op: () => T, then?: (result: T) => void) => T | null;
  change: (next: StudioProject) => boolean;
  markObject: () => void;
  removeScene: () => void;
  setStatus: (message: string) => void;
  onPreviewLight?: (light: SceneLight | null) => void;
  searchQuery?: string;
};

/** Inspector modular de propiedades de la escena: duración, transición, iluminación y objetos tocables. */
export function ScenePanel({
  project,
  scene,
  student,
  connected,
  picking,
  entryLabel,
  edit,
  apply,
  change,
  markObject,
  removeScene,
  setStatus,
  onPreviewLight,
  searchQuery = '',
}: ScenePanelProps) {
  return (
    <>
      <InspectorSection
        id="scene-general"
        title="Escena y Transición"
        meta={scene.name}
        defaultOpen
        searchQuery={searchQuery}
        keywords="nombre duracion transicion variante escena"
      >
        <InspectorSubgroup title="Datos y duración">
          <StudioSceneInspector
            scene={scene}
            onChange={next =>
              edit(copy => {
                copy.scenes[copy.scenes.findIndex(s => s.id === scene.id)] = next;
              })
            }
            onResize={(duration, mode) => {
              try {
                const next = resizeScene(scene, duration, mode);
                edit(copy => {
                  copy.scenes[copy.scenes.findIndex(s => s.id === scene.id)] = next;
                });
                setStatus(
                  mode === 'pad'
                    ? 'Duración actualizada sin mover las acciones.'
                    : 'Tiempos de la escena reescalados. Revisa la sincronía con el audio.',
                );
              } catch (error) {
                setStatus(error instanceof Error ? error.message : 'No se pudo ajustar la duración.');
              }
            }}
          />
        </InspectorSubgroup>
        {!student && (
          <InspectorSubgroup title="Variante del escenario">
            <StudioVariantPicker
              zoneId={scene.zoneId}
              value={scene.variantId}
              onChange={id =>
                edit(copy => {
                  const target = copy.scenes.find(s => s.id === scene.id)!;
                  if (id) target.variantId = id;
                  else delete target.variantId;
                })
              }
            />
          </InspectorSubgroup>
        )}
      </InspectorSection>

      {!student && (
        <>
          <InspectorSection
            id="scene-lighting"
            title="Iluminación y Sol/Luna"
            meta={scene.ambient ? ambientNames[scene.ambient].split(' · ')[0] : scene.light ? 'Sol/Luna' : 'Por defecto'}
            defaultOpen
            dataSection="scene-light"
            searchQuery={searchQuery}
            keywords="luz iluminacion sol luna atmosfera dia noche tarde manana"
          >
            <InspectorSubgroup title="Ambiente general">
              <label>
                Luz de la escena
                <select
                  aria-label="Luz de la escena"
                  value={scene.ambient ?? ''}
                  onChange={e =>
                    edit(copy => {
                      const target = copy.scenes.find(s => s.id === scene.id)!;
                      if (e.target.value) target.ambient = e.target.value as SceneAmbient;
                      else delete target.ambient;
                    })
                  }
                >
                  <option value="">Luz actual del visor</option>
                  {SCENE_AMBIENTS.map(a => (
                    <option key={a} value={a}>
                      {ambientNames[a]}
                    </option>
                  ))}
                </select>
              </label>
              <label className={styles.check}>
                <input
                  type="checkbox"
                  checked={!!scene.light}
                  onChange={e =>
                    edit(copy => {
                      const target = copy.scenes.find(s => s.id === scene.id)!;
                      if (e.target.checked) target.light = { ...DEFAULT_LIGHT };
                      else delete target.light;
                    })
                  }
                />
                Dirigir el sol y la luna en esta escena
              </label>
            </InspectorSubgroup>
            {scene.light && (
              <InspectorSubgroup title="Niveles de Sol y Luna">
                <StudioLightLevels
                  light={scene.light}
                  label="Luz inicial"
                  onPreview={onPreviewLight}
                  onChange={next =>
                    edit(copy => {
                      copy.scenes.find(s => s.id === scene.id)!.light = next;
                    })
                  }
                />
              </InspectorSubgroup>
            )}
            <p className={styles.hint}>
              Para un anochecer o un amanecer, añade una acción «Luz» en el momento: la pista «Luz» de la línea de tiempo pasa de esta luz a
              la que elijas durante lo que dure el clip.
            </p>
          </InspectorSection>

          <InspectorSection
            id="scene-entries"
            title="Objetos Tocables"
            meta={`${scene.entryIds.length}`}
            defaultOpen={false}
            searchQuery={searchQuery}
            keywords="objetos tocar palabras vocabulario interaccion"
          >
            <div className={styles.chips}>
              {scene.entryIds.map(id => (
                <span className={styles.chip} key={id}>
                  {entryLabel(id)}
                  <button
                    aria-label={`Quitar ${entryLabel(id)}`}
                    onClick={() =>
                      apply(
                        () =>
                          setSceneEntries(
                            project,
                            scene.id,
                            scene.entryIds.filter(e => e !== id),
                          ),
                        change,
                      )
                    }
                  >
                    ×
                  </button>
                </span>
              ))}
              {!scene.entryIds.length && <small>Ninguno todavía.</small>}
            </div>
            <button className={styles.wideButton} disabled={!connected || picking} onClick={markObject}>
              Marcar objeto en el visor
            </button>
            <p className={styles.hint}>
              Haz clic sobre un objeto del escenario y su palabra quedará disponible para el estudiante en esta escena.
            </p>
          </InspectorSection>

          <button className={`${styles.wideButton} ${styles.danger}`} disabled={project.scenes.length === 1} onClick={removeScene}>
            Eliminar escena
          </button>
        </>
      )}
    </>
  );
}
