"use client";

import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { cueEnd, type Cue, type Sequence, type StudioScene } from '@/features/story-studio/model';
import { momentEndTime, nextCueOnTrackAfter, type LoopCueMode } from '@/features/story-studio/timeline-ops';
import { cueTrack, type TrackKey } from '@/features/story-studio/timing';
import styles from './TimelineContextMenu.module.css';

export type TimelineMenuTarget =
  | { kind: 'cue'; cue: Cue; track: TrackKey; clickTime: number; x: number; y: number; source: 'pointer' | 'button' }
  | { kind: 'track'; track: TrackKey; trackLabel: string; clickTime: number; x: number; y: number; source: 'pointer' | 'button' };

export type TimelineContextMenuProps = {
  target: TimelineMenuTarget | null;
  onClose: () => void;
  scene: StudioScene;
  sequence: Sequence;
  playhead: number;
  magnet: boolean;
  student: boolean;
  clipboard: Cue | null;
  canUndo: boolean;
  canRedo: boolean;
  cueLabel: (cue: Cue) => string;
  onCopyCue: (cue: Cue) => void;
  onCutCue: (cue: Cue) => void;
  onPasteCue: (options: { at: number; targetTrack?: TrackKey; avoidOverlap?: boolean }) => void;
  onDuplicateCue: (cueId: string) => void;
  onSplitCue: (cueId: string, at: number) => void;
  onTrimCue: (cueId: string, edge: 'start' | 'end', targetTime: number) => void;
  onLoopCue: (cueId: string, mode: LoopCueMode) => void;
  onResizeCue: (cueId: string, duration: number) => void;
  onMoveCueTo: (cueId: string, at: number) => void;
  onChainCueToPrevious: (cueId: string) => void;
  onDeleteCue: (cueId: string) => void;
  onRippleDeleteCue: (cueId: string) => void;
  onClearTrack: (track: TrackKey) => void;
  onAddCueOnTrack: (track: TrackKey, at: number) => void;
  onSeek: (time: number) => void;
  onToggleMagnet: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onOpenWorkshop?: (editor: 'body' | 'face', actorId?: string) => void;
  onRequestRenameTrack?: (trackId: string) => void;
  onDeleteTrack?: (trackId: string) => void;
};

const fmt = (s: number) => `${s.toFixed(2).replace('.', ',')} s`;

const ICONS: Record<string, string> = {
  copy: 'M9 9h10v10H9zM5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1',
  cut: 'M6 9a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm0 12a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM20 4 8.12 15.88M14.47 14.48 20 20M8.12 8.12 12 12',
  paste: 'M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2M9 2h6v4H9z',
  duplicate: 'M8 8h12v12H8zM4 16V4h12',
  split: 'M12 3v18M4 8l4 4-4 4M20 8l-4 4 4 4',
  loop: 'M17 2l4 4-4 4M3 11V9a4 4 0 0 1 4-4h14M7 22l-4-4 4-4M21 13v2a4 4 0 0 1-4 4H3',
  duration: 'M5 12h14M5 12l3-3M5 12l3 3M19 12l-3-3M19 12l-3 3',
  playhead: 'M12 3v18M8 5h8l-4 5z',
  chain: 'M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71',
  workshop: 'M12 4a3 3 0 1 0 0 6 3 3 0 0 0 0-6ZM6 21v-2a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v2',
  face: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20ZM8 14s1.5 2 4 2 4-2 4-2M9 9h.01M15 9h.01',
  plus: 'M12 5v14M5 12h14',
  undo: 'M9 14 4 9l5-5M4 9h10.5a5.5 5.5 0 0 1 0 11H11',
  redo: 'M15 14l5-5-5-5M20 9H9.5a5.5 5.5 0 0 0 0 11H13',
  trash: 'M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6M10 11v6M14 11v6',
  ripple: 'M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14M9 13h6M9 13l2-2M9 13l2 2',
  clear: 'M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13',
};

function MenuIcon({ name }: { name: keyof typeof ICONS }) {
  return (
    <span className={styles.icon} aria-hidden="true">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
        <path d={ICONS[name]} />
      </svg>
    </span>
  );
}

function supportsPopoverApi(): boolean {
  return typeof HTMLElement !== 'undefined' && Object.hasOwn(HTMLElement.prototype, 'popover');
}

function supportsAnchorPositioning(): boolean {
  return typeof CSS !== 'undefined' && typeof CSS.supports === 'function' && CSS.supports('position-area: block-end');
}

function supportsNativeFocusgroup(): boolean {
  return typeof HTMLElement !== 'undefined' && 'focusGroup' in HTMLElement.prototype;
}

function positionFixedWithinViewport(el: HTMLElement, x: number, y: number) {
  const pad = 8;
  const rect = el.getBoundingClientRect();
  const w = rect.width || 248;
  const h = rect.height || 300;
  const left = Math.max(pad, Math.min(x, window.innerWidth - w - pad));
  const top = Math.max(pad, Math.min(y, window.innerHeight - h - pad));
  el.style.left = `${left}px`;
  el.style.top = `${top}px`;
}

function positionSubmenuBesideTrigger(submenu: HTMLElement, trigger: HTMLElement) {
  const pad = 8;
  const tRect = trigger.getBoundingClientRect();
  const sRect = submenu.getBoundingClientRect();
  const w = sRect.width || 220;
  const h = sRect.height || 220;
  const rightFits = tRect.right + w + pad <= window.innerWidth;
  const left = rightFits ? tRect.right + 2 : Math.max(pad, tRect.left - w - 2);
  const top = Math.max(pad, Math.min(tRect.top - 4, window.innerHeight - h - pad));
  submenu.style.left = `${left}px`;
  submenu.style.top = `${top}px`;
}

function ownMenuItems(group: HTMLElement): HTMLButtonElement[] {
  return Array.from(group.querySelectorAll<HTMLButtonElement>('button')).filter(
    item => item.closest('[focusgroup]') === group && !item.disabled && item.getAttribute('aria-disabled') !== 'true',
  );
}

/**
 * Menú contextual completo de la sección Secuencia (clic derecho sobre clips, pistas o botón ⋮).
 */
export function TimelineContextMenu({
  target,
  onClose,
  scene,
  sequence,
  playhead,
  magnet,
  student,
  clipboard,
  canUndo,
  canRedo,
  cueLabel,
  onCopyCue,
  onCutCue,
  onPasteCue,
  onDuplicateCue,
  onSplitCue,
  onTrimCue,
  onLoopCue,
  onResizeCue,
  onMoveCueTo,
  onChainCueToPrevious,
  onDeleteCue,
  onRippleDeleteCue,
  onClearTrack,
  onAddCueOnTrack,
  onSeek,
  onToggleMagnet,
  onUndo,
  onRedo,
  onOpenWorkshop,
  onRequestRenameTrack,
  onDeleteTrack,
}: TimelineContextMenuProps) {
  const baseId = useId();
  const menuId = `timeline-ctx-${baseId}`;
  const loopSubId = `timeline-loop-${baseId}`;
  const durSubId = `timeline-dur-${baseId}`;

  const anchorRef = useRef<HTMLSpanElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const loopSubRef = useRef<HTMLDivElement>(null);
  const durSubRef = useRef<HTMLDivElement>(null);
  const loopTriggerRef = useRef<HTMLButtonElement>(null);
  const durTriggerRef = useRef<HTMLButtonElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  const [fallbackOpen, setFallbackOpen] = useState(false);
  const [openSubmenu, setOpenSubmenu] = useState<'loop' | 'dur' | null>(null);

  const hideSubmenus = useCallback(() => {
    setOpenSubmenu(null);
    for (const sub of [loopSubRef.current, durSubRef.current]) {
      if (!sub) continue;
      if (supportsPopoverApi()) {
        try {
          if (sub.matches(':popover-open')) sub.hidePopover();
        } catch {
          /* ignore */
        }
      }
      sub.removeAttribute('data-fallback-open');
    }
  }, []);

  const closeMenu = useCallback(() => {
    hideSubmenus();
    const pop = popoverRef.current;
    if (pop && supportsPopoverApi()) {
      try {
        if (pop.matches(':popover-open')) pop.hidePopover();
      } catch {
        /* ignore */
      }
    }
    setFallbackOpen(false);
    onClose();
    const prev = previousFocusRef.current;
    previousFocusRef.current = null;
    if (prev && document.contains(prev)) {
      prev.focus({ preventScroll: true });
    }
  }, [hideSubmenus, onClose]);

  const showSubmenu = useCallback(
    (which: 'loop' | 'dur', focusFirst = false) => {
      const sub = which === 'loop' ? loopSubRef.current : durSubRef.current;
      const trigger = which === 'loop' ? loopTriggerRef.current : durTriggerRef.current;
      const other = which === 'loop' ? durSubRef.current : loopSubRef.current;
      if (!sub || !trigger) return;
      if (other) {
        if (supportsPopoverApi()) {
          try {
            if (other.matches(':popover-open')) other.hidePopover();
          } catch {
            /* ignore */
          }
        }
        other.removeAttribute('data-fallback-open');
      }
      setOpenSubmenu(which);
      if (supportsPopoverApi()) {
        try {
          if (!sub.matches(':popover-open')) {
            (sub as HTMLElement & { showPopover: (opts?: { source?: HTMLElement }) => void }).showPopover({ source: trigger });
          }
        } catch {
          sub.setAttribute('data-fallback-open', 'true');
        }
      } else {
        sub.setAttribute('data-fallback-open', 'true');
      }
      if (!supportsAnchorPositioning()) {
        requestAnimationFrame(() => positionSubmenuBesideTrigger(sub, trigger));
      }
      if (focusFirst) {
        requestAnimationFrame(() => {
          const group = sub.querySelector<HTMLElement>('[focusgroup]');
          if (group) ownMenuItems(group)[0]?.focus({ preventScroll: true });
        });
      }
    },
    [],
  );

  // Abrir popover cuando cambia `target`
  useEffect(() => {
    const pop = popoverRef.current;
    const anchor = anchorRef.current;
    if (!target || !pop || !anchor) {
      setFallbackOpen(false);
      return;
    }

    previousFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    hideSubmenus();

    anchor.style.left = `${target.x}px`;
    anchor.style.top = `${target.y}px`;
    pop.setAttribute('data-source', target.source);

    if (supportsPopoverApi()) {
      try {
        if (pop.matches(':popover-open')) pop.hidePopover();
        (pop as HTMLElement & { showPopover: (opts?: { source?: HTMLElement }) => void }).showPopover({ source: anchor });
      } catch {
        setFallbackOpen(true);
      }
    } else {
      setFallbackOpen(true);
    }

    if (!supportsAnchorPositioning()) {
      requestAnimationFrame(() => positionFixedWithinViewport(pop, target.x, target.y));
    }

    requestAnimationFrame(() => {
      const group = menuRef.current;
      if (group) ownMenuItems(group)[0]?.focus({ preventScroll: true });
    });
  }, [target, hideSubmenus]);

  // Sincronizar light-dismiss nativo del popover
  useEffect(() => {
    const pop = popoverRef.current;
    if (!pop) return;
    const onToggle = (e: Event) => {
      const ev = e as ToggleEvent;
      if (ev.newState === 'closed') {
        hideSubmenus();
        setFallbackOpen(false);
        onClose();
      }
    };
    pop.addEventListener('toggle', onToggle);
    return () => pop.removeEventListener('toggle', onToggle);
  }, [hideSubmenus, onClose]);

  // Light-dismiss manual cuando el navegador no soporta Popover API
  useEffect(() => {
    if (!fallbackOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      const pop = popoverRef.current;
      if (pop && !pop.contains(e.target as Node)) closeMenu();
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        closeMenu();
      }
    };
    window.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('keydown', onKeyDown, true);
    };
  }, [fallbackOpen, closeMenu]);

  // Fallback de teclado y roles ARIA cuando el navegador no soporta focusgroup nativo
  useEffect(() => {
    const pop = popoverRef.current;
    if (!pop || !target) return;
    const hasNative = supportsNativeFocusgroup();
    const groups = Array.from(pop.querySelectorAll<HTMLElement>('[focusgroup]'));

    if (!hasNative) {
      for (const group of groups) {
        group.setAttribute('role', 'menu');
        for (const btn of ownMenuItems(group)) {
          if (!btn.hasAttribute('role')) btn.setAttribute('role', 'menuitem');
        }
      }
    }

    const onKeyDown = (e: KeyboardEvent) => {
      const active = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      const group = active?.closest<HTMLElement>('[focusgroup]');
      if (!group || !pop.contains(group)) return;

      if (e.key === 'Tab') {
        closeMenu();
        return;
      }

      if (e.key === 'ArrowRight' && active === loopTriggerRef.current) {
        e.preventDefault();
        showSubmenu('loop', true);
        return;
      }
      if (e.key === 'ArrowRight' && active === durTriggerRef.current) {
        e.preventDefault();
        showSubmenu('dur', true);
        return;
      }

      const inLoopSub = loopSubRef.current?.contains(group);
      const inDurSub = durSubRef.current?.contains(group);
      if ((e.key === 'ArrowLeft' || e.key === 'Escape') && (inLoopSub || inDurSub)) {
        e.preventDefault();
        e.stopPropagation();
        const trigger = inLoopSub ? loopTriggerRef.current : durTriggerRef.current;
        hideSubmenus();
        trigger?.focus({ preventScroll: true });
        return;
      }

      if (!hasNative && ['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) {
        const items = ownMenuItems(group);
        if (!items.length) return;
        const current = items.indexOf(active as HTMLButtonElement);
        const next =
          e.key === 'Home'
            ? 0
            : e.key === 'End'
              ? items.length - 1
              : (current + (e.key === 'ArrowUp' ? -1 : 1) + items.length) % items.length;
        e.preventDefault();
        e.stopImmediatePropagation();
        items[next]?.focus({ preventScroll: true });
      }
    };

    pop.addEventListener('keydown', onKeyDown, true);
    return () => pop.removeEventListener('keydown', onKeyDown, true);
  }, [target, closeMenu, hideSubmenus, showSubmenu]);

  const run = (fn: () => void) => {
    fn();
    closeMenu();
  };

  const renderCueMenu = (cue: Cue, track: TrackKey, clickTime: number): ReactNode => {
    const end = cueEnd(cue);
    const momentEnd = momentEndTime(sequence);
    const nextOnTrack = nextCueOnTrackAfter(sequence, cue);
    const canSplitAtPlayhead = playhead > cue.at + 0.05 && playhead < cue.at + cue.duration - 0.05;
    const canSplitAtClick = clickTime > cue.at + 0.05 && clickTime < cue.at + cue.duration - 0.05;
    const distinctSplitPoints = canSplitAtPlayhead && canSplitAtClick && Math.abs(playhead - clickTime) > 0.08;
    const canFillMoment = momentEnd > end + 0.05;
    const canFillPlayhead = playhead > end + 0.05;
    const canFillGap = nextOnTrack !== null && nextOnTrack > end + 0.05;
    const canExtendPlayhead = playhead > cue.at + 0.05 && Math.abs(playhead - end) > 0.05;
    const canExtendMoment = momentEnd > end + 0.05;
    const nativeBehaviorDuration = cue.kind === 'actor' ? cue.behavior?.duration : undefined;
    const canRestoreNative =
      nativeBehaviorDuration !== undefined && Math.abs(nativeBehaviorDuration - cue.duration) > 0.02;

    return (
      <>
        <div className={styles.header}>
          <span className={styles.headerTitle}>{cueLabel(cue)}</span>
          <span className={styles.headerMeta}>
            {fmt(cue.at)} → {fmt(end)} ({fmt(cue.duration)})
          </span>
        </div>

        <button type="button" disabled={student} onClick={() => run(() => onCopyCue(cue))}>
          <MenuIcon name="copy" />
          <span className={styles.label}>Copiar</span>
          <span className={styles.hint} aria-hidden="true">Ctrl+C</span>
        </button>
        <button type="button" disabled={student} onClick={() => run(() => onCutCue(cue))}>
          <MenuIcon name="cut" />
          <span className={styles.label}>Cortar</span>
          <span className={styles.hint} aria-hidden="true">Ctrl+X</span>
        </button>
        <button type="button" disabled={student} onClick={() => run(() => onDuplicateCue(cue.id))}>
          <MenuIcon name="duplicate" />
          <span className={styles.label}>Duplicar a continuación</span>
          <span className={styles.hint} aria-hidden="true">Ctrl+D</span>
        </button>
        <button
          type="button"
          disabled={student || !clipboard}
          onClick={() => run(() => onPasteCue({ at: end, targetTrack: track, avoidOverlap: true }))}
        >
          <MenuIcon name="paste" />
          <span className={styles.label}>Pegar a continuación</span>
          <span className={styles.hint} aria-hidden="true">Ctrl+V</span>
        </button>

        <hr />

        {canSplitAtPlayhead ? (
          <button type="button" disabled={student} onClick={() => run(() => onSplitCue(cue.id, playhead))}>
            <MenuIcon name="split" />
            <span className={styles.label}>Dividir en el cabezal</span>
            <span className={styles.hint} aria-hidden="true">{fmt(playhead)}</span>
          </button>
        ) : null}
        {(!canSplitAtPlayhead || distinctSplitPoints) && (
          <button
            type="button"
            disabled={student || !canSplitAtClick}
            onClick={() => run(() => onSplitCue(cue.id, clickTime))}
          >
            <MenuIcon name="split" />
            <span className={styles.label}>Dividir aquí</span>
            <span className={styles.hint} aria-hidden="true">{fmt(clickTime)}</span>
          </button>
        )}

        {/* Submenú: Generar loop */}
        <button
          ref={loopTriggerRef}
          type="button"
          disabled={student}
          aria-haspopup="menu"
          aria-expanded={openSubmenu === 'loop'}
          aria-controls={loopSubId}
          onPointerEnter={() => !student && showSubmenu('loop', false)}
          onClick={e => {
            e.stopPropagation();
            if (openSubmenu === 'loop') hideSubmenus();
            else showSubmenu('loop', false);
          }}
        >
          <MenuIcon name="loop" />
          <span className={styles.label}>Generar loop</span>
          <span className={styles.hint} aria-hidden="true">›</span>
        </button>
        <div
          ref={loopSubRef}
          id={loopSubId}
          className={styles.submenu}
          {...({ popover: 'auto' } as Record<string, unknown>)}
        >
          <div
            className={styles.menu}
            aria-label="Generar loop"
            {...({ focusgroup: 'menu nomemory' } as Record<string, unknown>)}
          >
            {[2, 3, 4, 5, 8].map(count => (
              <button
                key={count}
                type="button"
                disabled={student}
                onClick={() => run(() => onLoopCue(cue.id, { kind: 'count', count }))}
              >
                <MenuIcon name="loop" />
                <span className={styles.label}>Repetir ×{count}</span>
                <span className={styles.hint} aria-hidden="true">{fmt(cue.duration * count)}</span>
              </button>
            ))}
            <hr />
            <button
              type="button"
              disabled={student || !canFillMoment}
              onClick={() => run(() => onLoopCue(cue.id, { kind: 'until', endTime: momentEnd, stopAtNext: true }))}
            >
              <MenuIcon name="loop" />
              <span className={styles.label}>Llenar hasta el fin del momento</span>
              <span className={styles.hint} aria-hidden="true">{fmt(momentEnd)}</span>
            </button>
            <button
              type="button"
              disabled={student || !canFillPlayhead}
              onClick={() => run(() => onLoopCue(cue.id, { kind: 'until', endTime: playhead, stopAtNext: true }))}
            >
              <MenuIcon name="playhead" />
              <span className={styles.label}>Llenar hasta el cabezal</span>
              <span className={styles.hint} aria-hidden="true">{fmt(playhead)}</span>
            </button>
            {canFillGap && nextOnTrack !== null && (
              <button
                type="button"
                disabled={student}
                onClick={() => run(() => onLoopCue(cue.id, { kind: 'until', endTime: nextOnTrack, stopAtNext: true }))}
              >
                <MenuIcon name="chain" />
                <span className={styles.label}>Llenar hasta la siguiente acción</span>
                <span className={styles.hint} aria-hidden="true">{fmt(nextOnTrack)}</span>
              </button>
            )}
          </div>
        </div>

        {/* Submenú: Ajustar duración */}
        <button
          ref={durTriggerRef}
          type="button"
          disabled={student}
          aria-haspopup="menu"
          aria-expanded={openSubmenu === 'dur'}
          aria-controls={durSubId}
          onPointerEnter={() => !student && showSubmenu('dur', false)}
          onClick={e => {
            e.stopPropagation();
            if (openSubmenu === 'dur') hideSubmenus();
            else showSubmenu('dur', false);
          }}
        >
          <MenuIcon name="duration" />
          <span className={styles.label}>Ajustar duración</span>
          <span className={styles.hint} aria-hidden="true">›</span>
        </button>
        <div
          ref={durSubRef}
          id={durSubId}
          className={styles.submenu}
          {...({ popover: 'auto' } as Record<string, unknown>)}
        >
          <div
            className={styles.menu}
            aria-label="Ajustar duración"
            {...({ focusgroup: 'menu nomemory' } as Record<string, unknown>)}
          >
            <button
              type="button"
              disabled={student || cue.duration <= 0.1}
              onClick={() => run(() => onResizeCue(cue.id, Math.max(0.05, cue.duration * 0.5)))}
            >
              <MenuIcon name="duration" />
              <span className={styles.label}>Mitad (×0,5)</span>
              <span className={styles.hint} aria-hidden="true">{fmt(Math.max(0.05, cue.duration * 0.5))}</span>
            </button>
            <button
              type="button"
              disabled={student}
              onClick={() => run(() => onResizeCue(cue.id, cue.duration * 2))}
            >
              <MenuIcon name="duration" />
              <span className={styles.label}>Doble (×2)</span>
              <span className={styles.hint} aria-hidden="true">{fmt(cue.duration * 2)}</span>
            </button>
            {canRestoreNative && nativeBehaviorDuration !== undefined && (
              <button
                type="button"
                disabled={student}
                onClick={() => run(() => onResizeCue(cue.id, nativeBehaviorDuration))}
              >
                <MenuIcon name="duration" />
                <span className={styles.label}>Duración original del clip</span>
                <span className={styles.hint} aria-hidden="true">{fmt(nativeBehaviorDuration)}</span>
              </button>
            )}
            <hr />
            <button
              type="button"
              disabled={student || !canSplitAtPlayhead}
              onClick={() => run(() => onTrimCue(cue.id, 'start', playhead))}
            >
              <MenuIcon name="split" />
              <span className={styles.label}>Recortar inicio al cabezal</span>
              <span className={styles.hint} aria-hidden="true">{fmt(playhead)}</span>
            </button>
            <button
              type="button"
              disabled={student || !canSplitAtPlayhead}
              onClick={() => run(() => onTrimCue(cue.id, 'end', playhead))}
            >
              <MenuIcon name="split" />
              <span className={styles.label}>Recortar fin al cabezal</span>
              <span className={styles.hint} aria-hidden="true">{fmt(playhead)}</span>
            </button>
            <button
              type="button"
              disabled={student || !canExtendPlayhead}
              onClick={() => run(() => onResizeCue(cue.id, playhead - cue.at))}
            >
              <MenuIcon name="playhead" />
              <span className={styles.label}>Extender hasta el cabezal</span>
              <span className={styles.hint} aria-hidden="true">{fmt(playhead)}</span>
            </button>
            <button
              type="button"
              disabled={student || !canExtendMoment}
              onClick={() => run(() => onResizeCue(cue.id, momentEnd - cue.at))}
            >
              <MenuIcon name="duration" />
              <span className={styles.label}>Extender hasta el fin del momento</span>
              <span className={styles.hint} aria-hidden="true">{fmt(momentEnd)}</span>
            </button>
          </div>
        </div>

        <hr />

        <button type="button" disabled={student} onClick={() => run(() => onMoveCueTo(cue.id, playhead))}>
          <MenuIcon name="playhead" />
          <span className={styles.label}>Mover al cabezal</span>
          <span className={styles.hint} aria-hidden="true">{fmt(playhead)}</span>
        </button>
        <button type="button" disabled={student} onClick={() => run(() => onChainCueToPrevious(cue.id))}>
          <MenuIcon name="chain" />
          <span className={styles.label}>Pegar tras la acción anterior</span>
        </button>
        <button type="button" onClick={() => run(() => onSeek(cue.at))}>
          <MenuIcon name="playhead" />
          <span className={styles.label}>Ir al inicio</span>
          <span className={styles.hint} aria-hidden="true">{fmt(cue.at)}</span>
        </button>

        {cue.kind === 'actor' && onOpenWorkshop && (
          <>
            <hr />
            <button type="button" disabled={student} onClick={() => run(() => onOpenWorkshop('body', cue.actorId))}>
              <MenuIcon name="workshop" />
              <span className={styles.label}>Editar en Taller de animación</span>
            </button>
            <button type="button" disabled={student} onClick={() => run(() => onOpenWorkshop('face', cue.actorId))}>
              <MenuIcon name="face" />
              <span className={styles.label}>Editar en Taller facial</span>
            </button>
          </>
        )}

        <hr />

        <button type="button" className={styles.danger} disabled={student} onClick={() => run(() => onDeleteCue(cue.id))}>
          <MenuIcon name="trash" />
          <span className={styles.label}>Eliminar</span>
          <span className={styles.hint} aria-hidden="true">Supr</span>
        </button>
        <button
          type="button"
          className={styles.danger}
          disabled={student}
          onClick={() => run(() => onRippleDeleteCue(cue.id))}
        >
          <MenuIcon name="ripple" />
          <span className={styles.label}>Eliminar y cerrar hueco</span>
        </button>
      </>
    );
  };

  const renderTrackMenu = (track: TrackKey, trackLabel: string, clickTime: number): ReactNode => {
    const customTrack = track.startsWith('custom:')
      ? sequence.customTracks?.find(t => t.id === track.slice(7))
      : undefined;
    const trackCount = sequence.cues.filter(c => cueTrack(c) === track).length;

    const actorId = track.startsWith('actor:')
      ? track.slice(6)
      : customTrack?.kind === 'actor'
        ? customTrack.actorId ?? null
        : null;
    const actorExists = actorId ? scene.actors.some(a => a.id === actorId) : false;

    const effectiveKind = customTrack?.kind ?? (track.startsWith('camera:') ? 'cameraMove' : track.startsWith('actor:') ? 'actor' : track);
    const addLabel =
      effectiveKind === 'camera'
        ? 'Capturar plano actual aquí'
        : effectiveKind === 'cameraMove'
          ? 'Añadir movimiento de cámara aquí'
          : effectiveKind === 'actor'
            ? 'Añadir actuación aquí'
            : effectiveKind === 'dialogue'
              ? 'Añadir intervención aquí'
              : effectiveKind === 'sound'
                ? 'Añadir sonido…'
                : 'Añadir transición de luz aquí';

    return (
      <>
        <div className={styles.header}>
          <span className={styles.headerTitle}>{trackLabel}</span>
          <span className={styles.headerMeta}>
            {fmt(clickTime)} · {trackCount} {trackCount === 1 ? 'acción' : 'acciones'}
          </span>
        </div>

        <button
          type="button"
          disabled={student || !clipboard}
          onClick={() => run(() => onPasteCue({ at: clickTime, targetTrack: track }))}
        >
          <MenuIcon name="paste" />
          <span className={styles.label}>Pegar aquí</span>
          <span className={styles.hint} aria-hidden="true">Ctrl+V</span>
        </button>
        <button type="button" onClick={() => run(() => onSeek(clickTime))}>
          <MenuIcon name="playhead" />
          <span className={styles.label}>Ir a este instante</span>
          <span className={styles.hint} aria-hidden="true">{fmt(clickTime)}</span>
        </button>

        <hr />

        <button type="button" disabled={student} onClick={() => run(() => onAddCueOnTrack(track, clickTime))}>
          <MenuIcon name="plus" />
          <span className={styles.label}>{addLabel}</span>
        </button>

        {actorId && actorExists && onOpenWorkshop && (
          <>
            <button type="button" disabled={student} onClick={() => run(() => onOpenWorkshop('body', actorId))}>
              <MenuIcon name="workshop" />
              <span className={styles.label}>Abrir en Taller de animación</span>
            </button>
            <button type="button" disabled={student} onClick={() => run(() => onOpenWorkshop('face', actorId))}>
              <MenuIcon name="face" />
              <span className={styles.label}>Abrir en Taller facial</span>
            </button>
          </>
        )}

        <hr />

        <button type="button" disabled={student || !canUndo} onClick={() => run(onUndo)}>
          <MenuIcon name="undo" />
          <span className={styles.label}>Deshacer</span>
          <span className={styles.hint} aria-hidden="true">Ctrl+Z</span>
        </button>
        <button type="button" disabled={student || !canRedo} onClick={() => run(onRedo)}>
          <MenuIcon name="redo" />
          <span className={styles.label}>Rehacer</span>
          <span className={styles.hint} aria-hidden="true">Ctrl+Y</span>
        </button>
        <button
          type="button"
          role="menuitemcheckbox"
          aria-checked={magnet}
          onClick={() => {
            onToggleMagnet();
            window.setTimeout(() => closeMenu(), 140);
          }}
        >
          <span className={styles.label}>Imán · ajustar a bordes</span>
        </button>

        <hr />

        <button
          type="button"
          className={styles.danger}
          disabled={student || trackCount === 0}
          onClick={() => run(() => onClearTrack(track))}
        >
          <MenuIcon name="clear" />
          <span className={styles.label}>Limpiar pista</span>
          <span className={styles.hint} aria-hidden="true">{trackCount}</span>
        </button>

        {customTrack && (
          <>
            <hr />
            {onRequestRenameTrack && (
              <button
                type="button"
                disabled={student}
                onClick={() => run(() => onRequestRenameTrack(customTrack.id))}
              >
                <MenuIcon name="duration" />
                <span className={styles.label}>Renombrar pista…</span>
              </button>
            )}
            {onDeleteTrack && (
              <button
                type="button"
                className={styles.danger}
                disabled={student}
                onClick={() => run(() => onDeleteTrack(customTrack.id))}
              >
                <MenuIcon name="trash" />
                <span className={styles.label}>Eliminar pista</span>
              </button>
            )}
          </>
        )}
      </>
    );
  };

  return (
    <>
      <span ref={anchorRef} className={styles.anchor} aria-hidden="true" />
      <div
        ref={popoverRef}
        id={menuId}
        className={styles.popover}
        data-fallback-open={fallbackOpen ? 'true' : undefined}
        onContextMenu={e => e.preventDefault()}
        {...({ popover: 'auto' } as Record<string, unknown>)}
      >
        <div
          ref={menuRef}
          className={styles.menu}
          aria-label="Opciones de secuencia"
          {...({ focusgroup: 'menu nomemory' } as Record<string, unknown>)}
        >
          {target?.kind === 'cue'
            ? renderCueMenu(target.cue, target.track, target.clickTime)
            : target?.kind === 'track'
              ? renderTrackMenu(target.track, target.trackLabel, target.clickTime)
              : null}
        </div>
      </div>
    </>
  );
}
