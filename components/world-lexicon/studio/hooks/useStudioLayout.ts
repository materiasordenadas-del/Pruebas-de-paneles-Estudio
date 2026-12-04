"use client";

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  detectWorkspacePreset,
  getWorkspacePreset,
  type WorkspacePresetId,
} from '@/features/story-studio/studio-workspace';
import type { EngineHost } from '../../EngineStage';
import {
  DEFAULT_WORKSHOP_INSETS,
  STUDIO_DOCK_DEFAULT,
  STUDIO_DOCK_MIN,
  STUDIO_LEFT_DEFAULT,
  STUDIO_LEFT_MAX,
  STUDIO_LEFT_MIN,
  STUDIO_RIGHT_DEFAULT,
  STUDIO_RIGHT_MAX,
  STUDIO_RIGHT_MIN,
  defaultStudioLayout,
  loadStudioLayout,
  maxDockHeight,
  normalizeWorkshopInsets,
  saveStudioLayout,
  setDockSize,
  startSplitDrag,
  subscribeDockSize,
  type StudioLayoutPrefs,
  type WorkshopStageInsets,
} from '../../workspace-layout';

export type PointerSplitEvent = {
  button: number;
  pointerId: number;
  clientX: number;
  clientY: number;
  currentTarget: HTMLDivElement;
  preventDefault(): void;
};

/**
 * Estado y gestos de distribución visual del Estudio (anchos de paneles, altura del dock,
 * modo enfoque y márgenes del visor compartido con los Talleres).
 * Persistido únicamente en `workspace-layout.ts` (sin duplicación en `dock-size.ts`).
 */
export function useStudioLayout(
  host: EngineHost | undefined,
  fallbackWidths?: { library?: number; inspector?: number },
) {
  // Preferencias visuales de distribución: independientes del documento de historia, Undo/Redo y estado dirty.
  const [studioLayout, setStudioLayout] = useState<StudioLayoutPrefs>(() => loadStudioLayout(fallbackWidths));
  const studioLayoutRef = useRef(studioLayout);
  studioLayoutRef.current = studioLayout;

  const updateStudioLayout = useCallback(
    (updater: Partial<StudioLayoutPrefs> | ((prev: StudioLayoutPrefs) => StudioLayoutPrefs)) => {
      setStudioLayout(prev => {
        const next = typeof updater === 'function' ? updater(prev) : { ...prev, ...updater };
        if (
          next.leftWidth === prev.leftWidth &&
          next.rightWidth === prev.rightWidth &&
          next.leftCollapsed === prev.leftCollapsed &&
          next.rightCollapsed === prev.rightCollapsed &&
          next.dockHeight === prev.dockHeight &&
          next.dockCollapsed === prev.dockCollapsed &&
          next.focusMode === prev.focusMode
        ) {
          return prev;
        }
        saveStudioLayout(next);
        return next;
      });
      host?.syncLayout();
    },
    [host],
  );

  // Sincroniza cambios de altura del dock solicitados por el Taller (`SCENE {op:'dock'}`).
  useEffect(() => {
    return subscribeDockSize(px => {
      updateStudioLayout(prev =>
        px <= STUDIO_DOCK_MIN + 4 ? { ...prev, dockCollapsed: true } : { ...prev, dockCollapsed: false, dockHeight: px },
      );
    });
  }, [updateStudioLayout]);

  const [wsInsets, setWsInsets] = useState<Record<'body' | 'face', WorkshopStageInsets>>(() => ({
    body: { ...DEFAULT_WORKSHOP_INSETS.body },
    face: { ...DEFAULT_WORKSHOP_INSETS.face },
  }));

  const handleWorkshopLayout = useCallback(
    (ed: 'body' | 'face', partial: Partial<WorkshopStageInsets>) => {
      setWsInsets(prev => {
        const cur = prev[ed];
        const merged = normalizeWorkshopInsets(ed, { ...cur, ...partial });
        if (merged.left === cur.left && merged.right === cur.right && merged.top === cur.top && merged.bottom === cur.bottom) {
          return prev;
        }
        return { ...prev, [ed]: merged };
      });
      host?.syncLayout();
    },
    [host],
  );

  const dockBefore = useRef(STUDIO_DOCK_DEFAULT);

  const dockGripDown = useCallback(
    (e: PointerSplitEvent) => {
      const dock = e.currentTarget.parentElement;
      if (!dock) return;
      startSplitDrag({
        event: e,
        axis: 'y',
        direction: -1,
        startSize: dock.getBoundingClientRect().height,
        min: STUDIO_DOCK_MIN,
        max: maxDockHeight,
        onSize: px => {
          setDockSize(px, false);
          updateStudioLayout(prev =>
            px <= STUDIO_DOCK_MIN + 4 ? { ...prev, dockCollapsed: true } : { ...prev, dockCollapsed: false, dockHeight: px },
          );
        },
        onEnd: px => {
          if (px > STUDIO_DOCK_MIN + 4) {
            dockBefore.current = px;
            setDockSize(px, true);
          }
        },
      });
    },
    [updateStudioLayout],
  );

  const dockGripToggle = useCallback(() => {
    const cur = studioLayoutRef.current;
    if (!cur.dockCollapsed && cur.dockHeight > STUDIO_DOCK_MIN + 4) {
      dockBefore.current = cur.dockHeight;
      updateStudioLayout({ dockCollapsed: true });
    } else {
      const target = dockBefore.current > STUDIO_DOCK_MIN + 4 ? dockBefore.current : STUDIO_DOCK_DEFAULT;
      setDockSize(target, true);
      updateStudioLayout({ dockCollapsed: false, dockHeight: target });
    }
  }, [updateStudioLayout]);

  const leftGripDown = useCallback(
    (e: PointerSplitEvent) => {
      startSplitDrag({
        event: e,
        axis: 'x',
        direction: 1,
        startSize: studioLayoutRef.current.leftWidth,
        min: STUDIO_LEFT_MIN,
        max: STUDIO_LEFT_MAX,
        onSize: px => updateStudioLayout({ leftWidth: px, leftCollapsed: false }),
      });
    },
    [updateStudioLayout],
  );

  const rightGripDown = useCallback(
    (e: PointerSplitEvent) => {
      startSplitDrag({
        event: e,
        axis: 'x',
        direction: -1,
        startSize: studioLayoutRef.current.rightWidth,
        min: STUDIO_RIGHT_MIN,
        max: STUDIO_RIGHT_MAX,
        onSize: px => updateStudioLayout({ rightWidth: px, rightCollapsed: false }),
      });
    },
    [updateStudioLayout],
  );

  const focusMode = studioLayout.focusMode;
  const setFocusMode = useCallback(
    (v: boolean | ((old: boolean) => boolean)) =>
      updateStudioLayout(prev => ({ ...prev, focusMode: typeof v === 'function' ? v(prev.focusMode) : v })),
    [updateStudioLayout],
  );

  const showTime = !studioLayout.dockCollapsed;
  const setShowTime = useCallback(
    (v: boolean | ((old: boolean) => boolean)) =>
      updateStudioLayout(prev => {
        const nextShow = typeof v === 'function' ? v(!prev.dockCollapsed) : v;
        return { ...prev, dockCollapsed: !nextShow };
      }),
    [updateStudioLayout],
  );

  const panelWidths = { library: studioLayout.leftWidth, inspector: studioLayout.rightWidth };
  const setPanelWidths = useCallback(
    (v: { library: number; inspector: number } | ((old: { library: number; inspector: number }) => { library: number; inspector: number })) =>
      updateStudioLayout(prev => {
        const next = typeof v === 'function' ? v({ library: prev.leftWidth, inspector: prev.rightWidth }) : v;
        return { ...prev, leftWidth: next.library, rightWidth: next.inspector };
      }),
    [updateStudioLayout],
  );

  const resetLayout = useCallback(() => {
    const d = defaultStudioLayout();
    setDockSize(d.dockHeight, true);
    updateStudioLayout(d);
  }, [updateStudioLayout]);

  const activePreset = detectWorkspacePreset(studioLayout);
  const applyPreset = useCallback(
    (presetId: WorkspacePresetId) => {
      const preset = getWorkspacePreset(presetId);
      if (!preset.layout.dockCollapsed) {
        setDockSize(preset.layout.dockHeight, true);
      }
      updateStudioLayout(preset.layout);
      return preset;
    },
    [updateStudioLayout],
  );

  const effectiveDockHeight = studioLayout.dockCollapsed ? STUDIO_DOCK_MIN : studioLayout.dockHeight;

  return {
    studioLayout,
    updateStudioLayout,
    activePreset,
    applyPreset,
    focusMode,
    setFocusMode,
    showTime,
    setShowTime,
    panelWidths,
    setPanelWidths,
    resetLayout,
    effectiveDockHeight,
    wsInsets,
    handleWorkshopLayout,
    dockGripDown,
    dockGripToggle,
    leftGripDown,
    rightGripDown,
    STUDIO_LEFT_DEFAULT,
    STUDIO_RIGHT_DEFAULT,
  };
}
