"use client";

import { useEffect, type MutableRefObject } from 'react';
import type { StudioDirector } from '@/features/story-studio/director';
import type { Cue, Sequence, StudioScene } from '@/features/story-studio/model';
import type { GizmoTool } from '@/features/story-studio/studio-workspace';

export type UseStudioShortcutsParams = {
  keyHandler: MutableRefObject<(e: KeyboardEvent) => void>;
  activeRef: MutableRefObject<boolean>;
  student: boolean;
  disabled: boolean;
  workshopOpen?: boolean;
  pilotActive?: boolean;
  explicitCue: Cue | null;
  ready: boolean;
  picking: boolean;
  playbackState: string;
  playhead: number;
  duration: number;
  sequenceId: string;
  list: { scene: StudioScene; sequence: Sequence }[];
  director: MutableRefObject<StudioDirector>;
  setPlayback: (next: ReturnType<StudioDirector['snapshot']>) => void;
  save: () => Promise<boolean>;
  saveAs: () => Promise<void>;
  closeToMenu: () => Promise<void>;
  undo: () => void;
  redo: () => void;
  copyCue: (id: string) => void;
  removeCue: (id: string) => void;
  copyCueToClipboard?: (cue: Cue) => void;
  cutCueToClipboard?: (cue: Cue) => void;
  pasteFromClipboard?: () => void;
  hasClipboard?: boolean;
  sendCancelPlace: () => void;
  cancelPick: () => void;
  setSelectedCueId: (id: string | null) => void;
  setShortcutsOpen: (open: boolean) => void;
  onToggleCommandPalette?: () => void;
  onSetGizmoTool?: (tool: GizmoTool) => void;
  onToggleGizmoSpace?: () => void;
  onFrameSelected?: () => void;
};

/** Atajos globales de teclado del Estudio (Ctrl+S/O/Z/Y/D, Espacio, Supr, flechas y Esc). */
export function useStudioShortcuts({
  keyHandler,
  activeRef,
  student,
  disabled,
  workshopOpen = false,
  pilotActive = false,
  explicitCue,
  ready,
  picking,
  playbackState,
  playhead,
  duration,
  sequenceId,
  list,
  director,
  setPlayback,
  save,
  saveAs,
  closeToMenu,
  undo,
  redo,
  copyCue,
  removeCue,
  copyCueToClipboard,
  cutCueToClipboard,
  pasteFromClipboard,
  hasClipboard = false,
  sendCancelPlace,
  cancelPick,
  setSelectedCueId,
  setShortcutsOpen,
  onToggleCommandPalette,
  onSetGizmoTool,
  onToggleGizmoSpace,
  onFrameSelected,
}: UseStudioShortcutsParams) {
  useEffect(() => {
    const listener = (e: KeyboardEvent) => keyHandler.current(e);
    window.addEventListener('keydown', listener);
    return () => window.removeEventListener('keydown', listener);
  }, [keyHandler]);

  useEffect(() => {
    keyHandler.current = (e: KeyboardEvent) => {
      // El Estudio sigue montado (oculto) en el Editor y el Generador: sus atajos solo actúan cuando está delante.
      if (!activeRef.current || student || e.defaultPrevented || disabled) return;
      const target = e.target as HTMLElement | null;
      const typing = !!target && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName));
      const mod = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();
      if (mod && key === 's') {
        e.preventDefault();
        if (e.shiftKey) void saveAs();
        else void save();
        return;
      }
      if (workshopOpen) return;
      if (mod && key === 'k' && onToggleCommandPalette) {
        e.preventDefault();
        onToggleCommandPalette();
        return;
      }
      if (mod && key === 'o') {
        e.preventDefault();
        void closeToMenu();
        return;
      }
      if (typing) return;
      if (mod && key === 'z' && !e.shiftKey) {
        e.preventDefault();
        undo();
        return;
      }
      if (mod && (key === 'y' || (key === 'z' && e.shiftKey))) {
        e.preventDefault();
        redo();
        return;
      }
      if (mod && key === 'd') {
        e.preventDefault();
        if (explicitCue) copyCue(explicitCue.id);
        return;
      }
      const hasTextSelection = typeof window !== 'undefined' && !!window.getSelection()?.toString();
      if (mod && key === 'c' && !hasTextSelection && explicitCue && copyCueToClipboard) {
        e.preventDefault();
        copyCueToClipboard(explicitCue);
        return;
      }
      if (mod && key === 'x' && !hasTextSelection && explicitCue && cutCueToClipboard) {
        e.preventDefault();
        cutCueToClipboard(explicitCue);
        return;
      }
      if (mod && key === 'v' && hasClipboard && pasteFromClipboard) {
        e.preventDefault();
        pasteFromClipboard();
        return;
      }
      if (mod || e.altKey) return;
      if (!pilotActive && onSetGizmoTool) {
        if (key === 'q') {
          e.preventDefault();
          onSetGizmoTool('select');
          return;
        }
        if (key === 'w') {
          e.preventDefault();
          onSetGizmoTool('translate');
          return;
        }
        if (key === 'e') {
          e.preventDefault();
          onSetGizmoTool('rotate');
          return;
        }
      }
      if (!pilotActive && key === 'f' && onFrameSelected) {
        e.preventDefault();
        onFrameSelected();
        return;
      }
      if (!pilotActive && key === 'x' && onToggleGizmoSpace) {
        e.preventDefault();
        onToggleGizmoSpace();
        return;
      }
      if (e.key === ' ') {
        e.preventDefault();
        if (ready) setPlayback(playbackState === 'playing' ? director.current.pause() : director.current.play());
        return;
      }
      if ((e.key === 'Delete' || e.key === 'Backspace') && explicitCue) {
        e.preventDefault();
        removeCue(explicitCue.id);
        return;
      }
      if (e.key === 'Escape') {
        sendCancelPlace();
        if (picking) cancelPick();
        else setSelectedCueId(null);
        setShortcutsOpen(false);
        return;
      }
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        e.preventDefault();
        const step = (e.shiftKey ? 1 : 0.1) * (e.key === 'ArrowLeft' ? -1 : 1);
        setPlayback(
          director.current.seek(
            list.findIndex(x => x.sequence.id === sequenceId),
            Math.max(0, Math.min(duration, playhead + step)),
          ),
        );
      }
    };
  });
}
