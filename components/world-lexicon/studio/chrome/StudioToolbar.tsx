"use client";

import { createPortal } from 'react-dom';
import type { AutosaveState } from '@/features/story-studio/historias-client';
import { WORKSPACE_PRESETS, type WorkspacePresetId } from '@/features/story-studio/studio-workspace';
import type { EngineHost } from '../../EngineStage';
import { StudioIcon, buttonIcon } from '../StudioIcon';
import { STUDIO_SHORTCUTS } from '../studio-constants';
import styles from './StudioToolbar.module.css';

export type StudioToolbarProps = {
  toolbar: HTMLElement | null;
  active: boolean;
  host?: EngineHost;
  historiaId: string;
  historiaName: string;
  zoneLabel: string;
  student: boolean;
  saving: boolean;
  dirty: boolean;
  savedAt: string | null;
  autosave: AutosaveState;
  backupCount: number;
  canUndo: boolean;
  canRedo: boolean;
  unusedSentences: number;
  publishing: boolean;
  fileMenu: boolean;
  setFileMenu: (open: boolean) => void;
  shortcutsOpen: boolean;
  setShortcutsOpen: (open: boolean) => void;
  onToggleStudent: () => void;
  onSetStudent: (student: boolean) => void;
  onOpenWorkshop: (editor: 'body' | 'face') => void;
  onUndo: () => void;
  onRedo: () => void;
  onOpenScript: () => void;
  onSave: () => void;
  onSaveAs: () => void;
  onRevert: () => void;
  onOpenBackup: (n: number) => void;
  onOpenTransfer: () => void;
  onExportProject: () => void;
  onCloseToMenu: () => void;
  onPublish: () => void;
  activePreset?: WorkspacePresetId | null;
  onApplyPreset?: (presetId: WorkspacePresetId) => void;
  onOpenCommandPalette?: () => void;
};

/**
 * Barra superior de acciones del Estudio (Archivo, estado de guardado, reproducir,
 * deshacer/rehacer, guion, atajos, guardar y publicar), portaleada a CreationShell o
 * renderizada en cabecera propia.
 */
export function StudioToolbar({
  toolbar,
  active,
  host,
  historiaId,
  historiaName,
  zoneLabel,
  student,
  saving,
  dirty,
  savedAt,
  autosave,
  backupCount,
  canUndo,
  canRedo,
  unusedSentences,
  publishing,
  fileMenu,
  setFileMenu,
  shortcutsOpen,
  setShortcutsOpen,
  onToggleStudent,
  onSetStudent,
  onOpenWorkshop,
  onUndo,
  onRedo,
  onOpenScript,
  onSave,
  onSaveAs,
  onRevert,
  onOpenBackup,
  onOpenTransfer,
  onExportProject,
  onCloseToMenu,
  onPublish,
  activePreset,
  onApplyPreset,
  onOpenCommandPalette,
}: StudioToolbarProps) {
  const statusSubtitle = saving
    ? 'Guardando…'
    : dirty
      ? autosave.error
        ? 'Sin conexión con el disco · copia en el navegador'
        : autosave.at
          ? `Sin guardar · autoguardado ${new Date(autosave.at).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })}`
          : 'Cambios sin guardar'
      : savedAt
        ? `Guardada ${new Date(savedAt).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })}`
        : 'Guardada';

  const fileMenuControl = (
    <span className={styles.fileWrap}>
      <button
        className={styles.fileButton}
        aria-haspopup="menu"
        aria-expanded={fileMenu}
        onClick={() => setFileMenu(!fileMenu)}
        title="Archivo: guardar, abrir, recuperar"
      >
        Archivo ▾
      </button>
      {fileMenu && (
        <>
          <div className={styles.fileShade} onClick={() => setFileMenu(false)} />
          <div className={styles.fileMenu} role="menu">
            <button role="menuitem" onClick={onCloseToMenu}>
              Abrir otra historia…<kbd>Ctrl O</kbd>
            </button>
            <button role="menuitem" onClick={onCloseToMenu}>
              Nueva historia…
            </button>
            <hr />
            <button
              role="menuitem"
              disabled={saving || student}
              onClick={() => {
                setFileMenu(false);
                onSave();
              }}
            >
              Guardar<kbd>Ctrl S</kbd>
            </button>
            <button
              role="menuitem"
              disabled={student}
              onClick={() => {
                setFileMenu(false);
                onSaveAs();
              }}
            >
              Guardar como…<kbd>Ctrl Mayús S</kbd>
            </button>
            <button role="menuitem" disabled={!dirty || !savedAt} onClick={onRevert}>
              Volver al último guardado
            </button>
            <hr />
            <span className={styles.fileLabel}>Recuperar</span>
            <button role="menuitem" disabled={backupCount < 1} onClick={() => onOpenBackup(1)}>
              Guardado anterior
            </button>
            <button role="menuitem" disabled={backupCount < 2} onClick={() => onOpenBackup(2)}>
              Guardado de hace dos
            </button>
            <button role="menuitem" disabled={backupCount < 3} onClick={() => onOpenBackup(3)}>
              Guardado de hace tres
            </button>
            <hr />
            <button
              role="menuitem"
              onClick={() => {
                setFileMenu(false);
                onOpenTransfer();
              }}
            >
              Exportar o importar paquete…
            </button>
            <button
              role="menuitem"
              onClick={() => {
                setFileMenu(false);
                onExportProject();
              }}
            >
              Exportar puesta en escena (.json)
            </button>
            <hr />
            <button role="menuitem" onClick={onCloseToMenu}>
              Volver al menú de historias
            </button>
          </div>
        </>
      )}
    </span>
  );

  const historiaBadge = (
    <span className={styles.historiaName} title={`Estudio/Historias/${historiaId}`}>
      {historiaName}
      <small>{statusSubtitle}</small>
    </span>
  );

  const presetSwitcher = !student && onApplyPreset ? (
    <div className={styles.presetGroup} role="group" aria-label="Espacios de trabajo">
      {WORKSPACE_PRESETS.map(preset => (
        <button
          key={preset.id}
          type="button"
          aria-pressed={activePreset === preset.id}
          title={`${preset.label}: ${preset.description}`}
          onClick={() => onApplyPreset(preset.id)}
        >
          {preset.shortLabel}
        </button>
      ))}
    </div>
  ) : null;

  const commandPaletteTrigger = !student && onOpenCommandPalette ? (
    <button
      type="button"
      className={styles.commandBtn}
      aria-label="Abrir paleta de comandos (Ctrl+K)"
      title="Paleta de comandos (Ctrl + K)"
      onClick={onOpenCommandPalette}
    >
      <StudioIcon name="search" />
      <span>Buscar</span>
      <kbd className={styles.commandKbd}>Ctrl K</kbd>
    </button>
  ) : null;

  const trailingActions = (
    <>
      {presetSwitcher}
      {commandPaletteTrigger}
      <span className={styles.location}>{zoneLabel}⌄</span>
      <button aria-label="Deshacer" title="Deshacer (Ctrl + Z)" disabled={!canUndo || student} onClick={onUndo}>
        <StudioIcon name="undo" />
      </button>
      <button aria-label="Rehacer" title="Rehacer (Ctrl + Y)" disabled={!canRedo || student} onClick={onRedo}>
        <span>↪</span>
      </button>
      <button onClick={onOpenScript} disabled={student} title="Guion de la Story: frases, puesta en escena y voces">
        {buttonIcon('chat', 'Guion')}
        {unusedSentences > 0 && (
          <span className={styles.countBadge} aria-label={`${unusedSentences} frases sin usar`}>
            {unusedSentences}
          </span>
        )}
      </button>
      <span className={styles.shortcutsWrap}>
        <button aria-label="Atajos de teclado" aria-expanded={shortcutsOpen} onClick={() => setShortcutsOpen(!shortcutsOpen)}>
          ?
        </button>
        {shortcutsOpen && (
          <div className={styles.shortcuts} role="dialog" aria-label="Atajos de teclado">
            <h3>Atajos de teclado</h3>
            <dl>
              {STUDIO_SHORTCUTS.map(([k, v]) => (
                <div key={k}>
                  <dt>{k}</dt>
                  <dd>{v}</dd>
                </div>
              ))}
            </dl>
          </div>
        )}
      </span>
      <button onClick={onSave} disabled={student || saving} aria-label={dirty ? 'Guardar (hay cambios sin guardar)' : 'Guardar'}>
        {buttonIcon('save', saving ? 'Guardando…' : 'Guardar')}
        {dirty && <span className={styles.dirtyDot} aria-hidden="true" />}
      </button>
      <button className={styles.primary} onClick={onPublish} disabled={student || publishing}>
        {publishing ? 'Publicando…' : 'Publicar'}
      </button>
    </>
  );

  if (toolbar) {
    if (!active) return null;
    return createPortal(
      <div className={`${styles.headerActions} ${styles.toolbar}`}>
        {fileMenuControl}
        {historiaBadge}
        <button
          aria-pressed={student}
          title={student ? 'Volver a editar la historia' : 'Reproducir la historia como el estudiante'}
          onClick={onToggleStudent}
        >
          {buttonIcon(student ? 'flow' : 'play', student ? 'Editar' : 'Reproducir')}
        </button>
        {trailingActions}
      </div>,
      toolbar,
    );
  }

  return (
    <header className={styles.header}>
      <a
        className={styles.brand}
        href="?modo=editor"
        onClick={event => {
          if (host) {
            event.preventDefault();
            host.setMode('editor');
          }
        }}
      >
        <span className={styles.brandIcon}>
          <StudioIcon name="world" />
        </span>
        <strong>SpanStories</strong>
        <span>Story Studio</span>
      </a>
      <nav aria-label="Espacios de creación">
        <button aria-pressed={!student} onClick={() => onSetStudent(false)}>
          {buttonIcon('flow', 'Estudio')}
        </button>
        <button disabled={student} onClick={() => onOpenWorkshop('body')}>
          {buttonIcon('person', 'Taller de animación')}
        </button>
        <button disabled={student} onClick={() => onOpenWorkshop('face')}>
          Taller facial
        </button>
        <button aria-pressed={student} onClick={() => onSetStudent(true)}>
          {buttonIcon('play', 'Reproducir historia')}
        </button>
      </nav>
      <div className={styles.headerActions}>
        {fileMenuControl}
        {historiaBadge}
        {trailingActions}
      </div>
    </header>
  );
}
