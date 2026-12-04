"use client";

import type { RefObject } from 'react';
import type { StudioAudioAsset } from '@/features/story-studio/browser-media';
import type { FlowIssue } from '@/features/story-studio/editing';
import type { Actor, Cue, Sequence, StudioProject, StudioScene, StudioSource } from '@/features/story-studio/model';
import type { PointerSplitEvent } from '../hooks/useStudioLayout';
import { StudioIcon, buttonIcon } from '../StudioIcon';
import { actionNames, kindNames, uid, type LibraryTab, type RailPanel, type StudioTab } from '../studio-constants';
import { SceneOutliner } from './SceneOutliner';
import styles from './StudioLeftDock.module.css';

export type StudioLeftDockProps = {
  railPanel: RailPanel;
  setRailPanel: (panel: RailPanel) => void;
  leftCollapsed: boolean;
  onSetLeftCollapsed: (collapsed: boolean) => void;
  onLeftGripDown: (e: PointerSplitEvent) => void;
  onResetLeftWidth: () => void;
  project: StudioProject;
  source: StudioSource;
  sourceId: string;
  catalog: StudioSource[];
  scene: StudioScene;
  sequenceId: string;
  zoneOptions: { id: string; label: string }[];
  issues: Map<string, FlowIssue[]>;
  dragSequence: string | null;
  setDragSequence: (id: string | null) => void;
  chooseSource: (id: string) => void;
  select: (sequenceId: string) => void;
  reorderSequence: (id: string, to: number) => void;
  addScene: () => void;
  onOpenTransfer: () => void;
  library: LibraryTab;
  setLibrary: (tab: LibraryTab) => void;
  characters: { id: string; label: string }[];
  student: boolean;
  libraryDropHot: boolean;
  setLibraryDropHot: (hot: boolean) => void;
  libraryFileInput: RefObject<HTMLInputElement | null>;
  folderPicker: boolean;
  characterFolder: string | null;
  addCharacter: (characterId: string, name: string) => void;
  browseLibraryCharacters: () => Promise<void>;
  importLibraryCharacters: (files: File[]) => Promise<void>;
  pickCharacterFolder: () => Promise<void>;
  actor: Actor | undefined;
  supportsAction: (action: string, characterId?: string) => boolean;
  editSequence: (fn: (copy: Sequence) => void) => void;
  setSelectedCueId: (id: string | null) => void;
  setTab: (tab: StudioTab) => void;
  setStatus: (message: string) => void;
  addCue: (kind: Cue['kind']) => void;
  editableDialogue: Extract<Cue, { kind: 'dialogue' }> | null;
  editableSentence: { id: string; text: string } | undefined;
  coverage: { used: number; total: number; unused: number };
  canonicalReady: boolean;
  importingAudio: boolean;
  audioAssets: readonly StudioAudioAsset[];
  onEditSentence: (sentenceId: string, text: string) => void;
  onListen: () => void;
  onOpenScript: () => void;
  onImportVoice: (file: File) => void;
  onBindVoiceAsset: (asset: StudioAudioAsset) => void;
  // Jerarquía de escena (Outliner)
  sequence: Sequence;
  ready: boolean;
  selectedActorId: string | null;
  selectedCameraId: string | null;
  selectedCueId: string | null;
  activeCameraId?: string | null;
  pilotCameraId?: string | null;
  onOutlinerSelectActor: (actorId: string) => void;
  onOutlinerFocusActor: (actorId: string) => void;
  onOutlinerSelectCamera: (cameraId: string) => void;
  onOutlinerFocusCamera: (cameraId: string) => void;
  onOutlinerPilotCamera: (cameraId: string | null) => void;
  onOutlinerSelectLighting: () => void;
  onOutlinerSelectClip: (cueId: string) => void;
  onOutlinerAddCamera: () => void;
};

/**
 * Barra lateral izquierda (Rail) y panel izquierdo desplegable (Historia, Recursos, Acciones y Diálogo).
 */
export function StudioLeftDock({
  railPanel,
  setRailPanel,
  leftCollapsed,
  onSetLeftCollapsed,
  onLeftGripDown,
  onResetLeftWidth,
  project,
  source,
  sourceId,
  catalog,
  scene,
  sequenceId,
  zoneOptions,
  issues,
  dragSequence,
  setDragSequence,
  chooseSource,
  select,
  reorderSequence,
  addScene,
  onOpenTransfer,
  library,
  setLibrary,
  characters,
  student,
  libraryDropHot,
  setLibraryDropHot,
  libraryFileInput,
  folderPicker,
  characterFolder,
  addCharacter,
  browseLibraryCharacters,
  importLibraryCharacters,
  pickCharacterFolder,
  actor,
  supportsAction,
  editSequence,
  setSelectedCueId,
  setTab,
  setStatus,
  addCue,
  editableDialogue,
  editableSentence,
  coverage,
  canonicalReady,
  importingAudio,
  audioAssets,
  onEditSentence,
  onListen,
  onOpenScript,
  onImportVoice,
  onBindVoiceAsset,
  sequence,
  ready,
  selectedActorId,
  selectedCameraId,
  selectedCueId,
  activeCameraId,
  pilotCameraId,
  onOutlinerSelectActor,
  onOutlinerFocusActor,
  onOutlinerSelectCamera,
  onOutlinerFocusCamera,
  onOutlinerPilotCamera,
  onOutlinerSelectLighting,
  onOutlinerSelectClip,
  onOutlinerAddCamera,
}: StudioLeftDockProps) {
  return (
    <>
      <nav className={styles.rail} data-studio-role="rail" aria-label="Paneles del Estudio">
        {(
          [
            ['scene', 'Escena', 'hierarchy'],
            ['story', 'Historia', 'flow'],
            ['resources', 'Recursos', 'build'],
            ['actions', 'Acciones', 'plus'],
            ['dialogue', 'Diálogo', 'chat'],
          ] as const
        ).map(([id, label, icon]) => (
          <button
            key={id}
            aria-pressed={railPanel === id && !leftCollapsed}
            title={railPanel === id && !leftCollapsed ? `Ocultar ${label}` : `Mostrar ${label}`}
            onClick={() => {
              if (railPanel === id && !leftCollapsed) onSetLeftCollapsed(true);
              else {
                setRailPanel(id);
                onSetLeftCollapsed(false);
              }
            }}
          >
            <StudioIcon name={icon} />
            <span>{label}</span>
          </button>
        ))}
      </nav>

      <aside className={styles.leftDock} data-studio-role="left" aria-label="Jerarquía, historia y recursos" aria-hidden={leftCollapsed || undefined}>
        {railPanel === 'scene' && (
          <section className={`${styles.panel} ${styles.storyPanel}`}>
            <div className={styles.panelHeading}>
              <h2>Escena</h2>
              <button aria-label="Ocultar panel izquierdo" title="Ocultar panel izquierdo" onClick={() => onSetLeftCollapsed(true)}>
                «
              </button>
            </div>
            <SceneOutliner
              scene={scene}
              sequence={sequence}
              sentences={source.sentences}
              selectedActorId={selectedActorId}
              selectedCameraId={selectedCameraId}
              selectedCueId={selectedCueId}
              activeCameraId={activeCameraId}
              pilotCameraId={pilotCameraId}
              student={student}
              ready={ready}
              onSelectActor={onOutlinerSelectActor}
              onFocusActor={onOutlinerFocusActor}
              onSelectCamera={onOutlinerSelectCamera}
              onFocusCamera={onOutlinerFocusCamera}
              onPilotCamera={onOutlinerPilotCamera}
              onSelectLighting={onOutlinerSelectLighting}
              onSelectClip={onOutlinerSelectClip}
              onAddActorClick={() => {
                setLibrary('characters');
                setRailPanel('resources');
                onSetLeftCollapsed(false);
              }}
              onAddCameraClick={onOutlinerAddCamera}
            />
          </section>
        )}

        {railPanel === 'story' && (
          <section className={`${styles.panel} ${styles.storyPanel}`}>
            <div className={styles.panelHeading}>
              <h2>Historia</h2>
              <span className={styles.panelHeadActions}>
                <button aria-label="Archivos de puesta en escena" title="Exportar o abrir puesta en escena" onClick={onOpenTransfer}>
                  ↥
                </button>
                <button aria-label="Ocultar panel izquierdo" title="Ocultar panel izquierdo" onClick={() => onSetLeftCollapsed(true)}>
                  «
                </button>
              </span>
            </div>
            <div className={styles.storySelect}>
              <label>
                Story del proyecto
                <select aria-label="Elegir Story" value={sourceId} onChange={e => chooseSource(e.target.value)}>
                  {catalog.map(s => (
                    <option key={s.storyVersionId} value={s.storyVersionId}>
                      {s.title}
                      {(s.versionNumber ?? 1) > 1 ? ` · borrador v${s.versionNumber}` : ''}
                    </option>
                  ))}
                </select>
              </label>
              <span className={styles.badge}>
                {source.status === 'DRAFT' ? (source.blueprintId ? 'Borrador · pendiente de revisión' : 'Ensayo · sin publicar') : 'Story publicada'}
              </span>
            </div>
            <div className={styles.sceneTree}>
              {project.scenes.map((s, si) => (
                <div key={s.id} className={styles.sceneGroup} data-active={s.id === scene.id}>
                  <button className={styles.sceneButton} onClick={() => select(s.sequences[0].id)}>
                    <span className={styles.sceneNumber}>{String(si + 1).padStart(2, '0')}</span>
                    <span>
                      <strong>{s.name}</strong>
                      <small>
                        {s.zoneId ? zoneOptions.find(z => z.id === s.zoneId)?.label.split(' / ').at(-1) ?? 'Escenario' : 'Sin escenario'} ·{' '}
                        {s.sequences.length} momentos
                      </small>
                    </span>
                    <span>⌄</span>
                  </button>
                  {s.id === scene.id && (
                    <div className={styles.sequenceTree}>
                      {s.sequences.map((seq, i) => {
                        const problems = issues.get(seq.id) ?? [];
                        return (
                          <button
                            key={seq.id}
                            className={styles.sequenceButton}
                            aria-pressed={seq.id === sequenceId}
                            onClick={() => select(seq.id)}
                            draggable
                            title={problems.length ? problems.map(p => '⚠ ' + p.message).join('\n') : 'Arrastra para reordenar'}
                            data-over={dragSequence !== null && dragSequence !== seq.id ? 'target' : undefined}
                            onDragStart={e => {
                              setDragSequence(seq.id);
                              e.dataTransfer.effectAllowed = 'move';
                              e.dataTransfer.setData('text/plain', seq.id);
                            }}
                            onDragOver={e => {
                              if (dragSequence && dragSequence !== seq.id && s.sequences.some(q => q.id === dragSequence)) e.preventDefault();
                            }}
                            onDrop={e => {
                              e.preventDefault();
                              if (dragSequence && dragSequence !== seq.id) reorderSequence(dragSequence, i);
                              setDragSequence(null);
                            }}
                            onDragEnd={() => setDragSequence(null)}
                          >
                            <span>◇</span>
                            <span>
                              <strong>Secuencia {i + 1}</strong>
                              <small>{seq.name}</small>
                            </span>
                            <span
                              className={styles.sequenceDot}
                              data-issue={
                                problems.length
                                  ? problems.some(p => p.code === 'unreachable' || p.code === 'trapped' || p.code === 'auto-loop')
                                    ? 'error'
                                    : 'warning'
                                  : undefined
                              }
                            />
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              ))}
            </div>
            <div className={styles.panelBottom}>
              <button onClick={addScene}>{buttonIcon('plus', 'Añadir escena')}</button>
            </div>
          </section>
        )}

        {railPanel === 'resources' && (
          <section className={`${styles.panel} ${styles.libraryPanel}`}>
            <div className={styles.panelHeading}>
              <h2>Recursos del proyecto</h2>
              <button aria-label="Ocultar panel izquierdo" title="Ocultar panel izquierdo" onClick={() => onSetLeftCollapsed(true)}>
                «
              </button>
            </div>
            <div className={styles.tabs}>
              {(['characters', 'scenarios', 'actions'] as const).map(k => (
                <button key={k} aria-pressed={library === k} onClick={() => setLibrary(k)}>
                  {k === 'characters' ? 'Personajes' : k === 'scenarios' ? 'Escenarios' : 'Actuaciones'}
                </button>
              ))}
            </div>
            <div className={styles.resourceGrid}>
              {library === 'characters'
                ? characters
                    .map(c => (
                      <button className={styles.resourceCard} key={c.id} onClick={() => addCharacter(c.id, c.label)}>
                        <div className={styles.characterPortrait}>
                          <StudioIcon name="person" />
                        </div>
                        <strong>{c.label}</strong>
                        <small>Añadir al escenario</small>
                      </button>
                    ))
                    .concat(
                      student
                        ? []
                        : [
                            <button
                              type="button"
                              key="__add"
                              className={`${styles.resourceCard} ${styles.addCard}${libraryDropHot ? ' ' + styles.addCardHot : ''}`}
                              aria-label="Añadir personaje desde un archivo GLB"
                              title="Haz clic para elegir un GLB o suéltalo aquí"
                              onClick={() => void browseLibraryCharacters()}
                              onDragOver={e => {
                                if (Array.from(e.dataTransfer.types).includes('Files')) {
                                  e.preventDefault();
                                  e.dataTransfer.dropEffect = 'copy';
                                  setLibraryDropHot(true);
                                }
                              }}
                              onDragLeave={() => setLibraryDropHot(false)}
                              onDrop={e => {
                                e.preventDefault();
                                setLibraryDropHot(false);
                                void importLibraryCharacters(Array.from(e.dataTransfer.files));
                              }}
                            >
                              <div className={styles.characterPortrait}>
                                <span className={styles.addPlus} aria-hidden="true">
                                  +
                                </span>
                              </div>
                              <strong>Añadir personaje</strong>
                              <small>Clic o suelta un GLB</small>
                            </button>,
                          ],
                    )
                : library === 'scenarios' ? (
                    <button className={styles.resourceCard} onClick={() => setTab('moment')}>
                      <div className={styles.cityThumb} />
                      <strong>Escenario de la escena</strong>
                      <small>Elegir en Propiedades</small>
                    </button>
                  ) : (
                    Object.entries(actionNames).map(([key, label]) => (
                      <button
                        key={key}
                        disabled={!supportsAction(key)}
                        title={supportsAction(key) ? label : 'Este modelo todavía no dispone de esta actuación.'}
                        onClick={() => {
                          if (!actor) {
                            setStatus('Añade un personaje primero.');
                            return;
                          }
                          const cue: Cue = { id: uid(), kind: 'actor', actorId: actor.id, action: key as keyof typeof actionNames, at: 0, duration: 3 };
                          editSequence(s => s.cues.push(cue));
                          setSelectedCueId(cue.id);
                          setTab('moment');
                        }}
                      >
                        {label}
                      </button>
                    ))
                  )}
            </div>
            {library === 'characters' && (
              <>
                <input
                  ref={libraryFileInput}
                  type="file"
                  accept=".glb,model/gltf-binary"
                  multiple
                  hidden
                  aria-label="Elegir personajes GLB"
                  onChange={e => {
                    const files = Array.from(e.target.files ?? []);
                    e.target.value = '';
                    if (files.length) void importLibraryCharacters(files);
                  }}
                />
                {!student && folderPicker && (
                  <p className={styles.hint}>
                    <button
                      type="button"
                      className={styles.linkButton}
                      title={characterFolder ? 'Carpeta actual: ' + characterFolder : 'Carpeta donde se abrirá el «+»'}
                      onClick={() => void pickCharacterFolder()}
                    >
                      Elegir carpeta
                    </button>
                  </p>
                )}
              </>
            )}
          </section>
        )}

        {railPanel === 'actions' && (
          <section className={`${styles.panel} ${styles.actionsPanel}`}>
            <div className={styles.panelHeading}>
              <h2>Añadir acciones al momento</h2>
              <button aria-label="Ocultar panel izquierdo" title="Ocultar panel izquierdo" onClick={() => onSetLeftCollapsed(true)}>
                «
              </button>
            </div>
            <div className={styles.actionButtons}>
              {(['dialogue', 'camera', 'actor', 'sound', 'light'] as const).map(kind => (
                <button
                  key={kind}
                  onClick={() => {
                    setTab('moment');
                    addCue(kind);
                  }}
                >
                  {buttonIcon(kind === 'actor' ? 'person' : kind === 'dialogue' ? 'chat' : kind, kindNames[kind])}
                </button>
              ))}
              <button onClick={() => setTab('interaction')}>{buttonIcon('look', 'Interacción')}</button>
            </div>
          </section>
        )}

        {railPanel === 'dialogue' && (
          <section className={`${styles.panel} ${styles.dialoguePanel}`}>
            <div className={styles.panelHeading}>
              <h2>Diálogo y voz</h2>
              <button aria-label="Ocultar panel izquierdo" title="Ocultar panel izquierdo" onClick={() => onSetLeftCollapsed(true)}>
                «
              </button>
            </div>
            <div className={styles.dialogueCard}>
              <span className={styles.speakerAvatar}>
                <StudioIcon name="person" />
              </span>
              <div>
                <small>{editableDialogue?.speakerId ? scene.actors.find(a => a.id === editableDialogue.speakerId)?.name : 'Narrador'}</small>
                <p>{editableSentence?.text ?? 'Añade una intervención de la Story.'}</p>
              </div>
            </div>
            <small className={styles.sourceNote}>
              Vinculado a la versión de la Story · {coverage.used}/{coverage.total} frases en escena
              {coverage.unused ? ` · ${coverage.unused} sin usar` : ''}
            </small>
            <div className={styles.dialogueActions}>
              <button
                disabled={!editableSentence || !canonicalReady}
                onClick={() => {
                  if (editableSentence) onEditSentence(editableSentence.id, editableSentence.text);
                }}
              >
                Editar texto
              </button>
              <button disabled={!editableSentence} onClick={onListen}>
                {buttonIcon('sound', 'Escuchar')}
              </button>
              <button onClick={onOpenScript}>Abrir guion</button>
              <label className={styles.fileControl}>
                {importingAudio ? 'Importando…' : 'Importar voz'}
                <input
                  aria-label="Importar voz"
                  type="file"
                  accept="audio/*"
                  disabled={importingAudio || !editableDialogue}
                  onChange={e => {
                    const file = e.target.files?.[0];
                    if (file) onImportVoice(file);
                    e.target.value = '';
                  }}
                />
              </label>
            </div>
            {audioAssets.length > 0 && (
              <details className={styles.audioAssets}>
                <summary>Grabaciones disponibles ({audioAssets.length})</summary>
                {audioAssets.map(asset => (
                  <button key={asset.id} onClick={() => onBindVoiceAsset(asset)}>
                    {asset.name} · {asset.duration.toFixed(1)}s
                  </button>
                ))}
              </details>
            )}
          </section>
        )}

        {!leftCollapsed && (
          <div
            className={styles.leftGrip}
            role="separator"
            aria-orientation="vertical"
            aria-label="Anchura del panel izquierdo"
            title="Arrastra para ajustar el ancho · doble clic: restablecer"
            onPointerDown={onLeftGripDown}
            onDoubleClick={onResetLeftWidth}
          />
        )}
      </aside>
    </>
  );
}
