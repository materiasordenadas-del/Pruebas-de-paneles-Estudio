"use client";

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  filterCommandItems,
  type CommandItemCategory,
  type CommandPaletteItem,
} from '@/features/story-studio/studio-workspace';
import { StudioIcon } from '../StudioIcon';
import styles from './CommandPaletteModal.module.css';

export type ExecutableCommand = CommandPaletteItem & {
  run: () => void;
};

export type CommandPaletteModalProps = {
  open: boolean;
  commands: readonly ExecutableCommand[];
  onClose: () => void;
};

/**
 * Paleta de Comandos (Ctrl+K) en blanco limpio: permite saltar a actores, cámaras,
 * escenas, herramientas de gizmo, guías visuales y espacios de trabajo desde el teclado.
 */
export function CommandPaletteModal({ open, commands, onClose }: CommandPaletteModalProps) {
  const [query, setQuery] = useState('');
  const [highlightIndex, setHighlightIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const filtered = useMemo(() => {
    const matched = filterCommandItems(commands, query);
    const byId = new Map(commands.map(c => [c.id, c]));
    return matched.map(m => byId.get(m.id)!).filter(Boolean);
  }, [commands, query]);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setHighlightIndex(0);
    const raf = requestAnimationFrame(() => inputRef.current?.focus());
    return () => cancelAnimationFrame(raf);
  }, [open]);

  useEffect(() => {
    setHighlightIndex(0);
  }, [query]);

  if (!open) return null;

  const grouped = new Map<CommandItemCategory, { item: ExecutableCommand; flatIndex: number }[]>();
  filtered.forEach((item, flatIndex) => {
    const list = grouped.get(item.category) ?? [];
    list.push({ item, flatIndex });
    grouped.set(item.category, list);
  });

  const execute = (cmd: ExecutableCommand | undefined) => {
    if (!cmd) return;
    onClose();
    cmd.run();
  };

  return (
    <div
      className={styles.backdrop}
      onMouseDown={e => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={styles.dialog}
        role="dialog"
        aria-modal="true"
        aria-label="Paleta de comandos"
        data-testid="command-palette"
      >
        <div className={styles.searchHead}>
          <span className={styles.searchIcon}>
            <StudioIcon name="search" />
          </span>
          <input
            ref={inputRef}
            type="text"
            className={styles.searchInput}
            aria-label="Buscar actores, cámaras, herramientas o espacios"
            placeholder="Buscar actor, cámara, herramienta 3D, guía o espacio…"
            value={query}
            onChange={e => setQuery(e.target.value)}
            onKeyDown={e => {
              if (e.key === 'Escape') {
                e.preventDefault();
                onClose();
              } else if (e.key === 'ArrowDown') {
                e.preventDefault();
                setHighlightIndex(i => (filtered.length ? (i + 1) % filtered.length : 0));
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                setHighlightIndex(i => (filtered.length ? (i - 1 + filtered.length) % filtered.length : 0));
              } else if (e.key === 'Enter') {
                e.preventDefault();
                execute(filtered[highlightIndex]);
              }
            }}
          />
          <kbd className={styles.escHint}>Esc</kbd>
        </div>

        <div className={styles.results} role="listbox" aria-label="Resultados de comandos">
          {filtered.length === 0 ? (
            <div className={styles.empty}>No se encontraron comandos para «{query}».</div>
          ) : (
            Array.from(grouped.entries()).map(([category, entries]) => (
              <div key={category}>
                <div className={styles.groupLabel}>{category}</div>
                {entries.map(({ item, flatIndex }) => (
                  <button
                    key={item.id}
                    type="button"
                    role="option"
                    aria-selected={flatIndex === highlightIndex}
                    data-highlighted={flatIndex === highlightIndex ? 'true' : undefined}
                    className={styles.itemBtn}
                    onMouseEnter={() => setHighlightIndex(flatIndex)}
                    onClick={() => execute(item)}
                  >
                    <span className={styles.itemMain}>
                      <span className={styles.itemTitle}>{item.title}</span>
                      {item.subtitle && <span className={styles.itemSubtitle}>{item.subtitle}</span>}
                    </span>
                    <span className={styles.itemRight}>
                      {item.active && <span className={styles.activeText}>Activo</span>}
                      {item.shortcut && <kbd className={styles.shortcut}>{item.shortcut}</kbd>}
                    </span>
                  </button>
                ))}
              </div>
            ))
          )}
        </div>

        <div className={styles.footer}>
          <span>↑↓ Navegar · Intro Ejecutar</span>
          <span>{filtered.length} comandos</span>
        </div>
      </div>
    </div>
  );
}
