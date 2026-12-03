/**
 * Utilidades compartidas de distribución visual, divisores arrastrables y
 * sincronización geométrica coalescida para el entorno de creación (Estudio,
 * Visor compartido y Talleres).
 *
 * REGLA ARQUITECTÓNICA: estas preferencias visuales son estrictamente
 * independientes del documento de historia, poses, keyframes, historial
 * Undo/Redo y estado dirty.
 */

export interface StudioLayoutPrefs {
  leftWidth: number;
  rightWidth: number;
  leftCollapsed: boolean;
  rightCollapsed: boolean;
  dockHeight: number;
  dockCollapsed: boolean;
  focusMode: boolean;
}

export interface WorkshopStageInsets {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

export interface RectSnapshot {
  left: number;
  top: number;
  width: number;
  height: number;
}

export const STUDIO_LAYOUT_KEY = 'spanstories.studio.layout.v1';
/** Clave heredada de `dock-size.ts`: se migra una sola vez a `STUDIO_LAYOUT_KEY` y se elimina. */
export const LEGACY_DOCK_SIZE_KEY = 'estudio.alturaPanelInferior';

type DockSizeListener = (px: number) => void;
const dockSizeListeners = new Set<DockSizeListener>();

export const STUDIO_LEFT_MIN = 200;
export const STUDIO_LEFT_MAX = 440;
export const STUDIO_LEFT_DEFAULT = 280;

export const STUDIO_RIGHT_MIN = 240;
export const STUDIO_RIGHT_MAX = 480;
export const STUDIO_RIGHT_DEFAULT = 320;

export const STUDIO_DOCK_MIN = 40;
export const STUDIO_DOCK_DEFAULT = 232;
export const STUDIO_DOCK_MAX_RATIO = 0.65;

export const DEFAULT_WORKSHOP_INSETS: Record<'body' | 'face', WorkshopStageInsets> = {
  body: { left: 0, right: 296, top: 96, bottom: 184 },
  face: { left: 0, right: 336, top: 40, bottom: 0 },
};

export function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.max(min, Math.min(max, Math.round(value)));
}

export function maxDockHeight(): number {
  const vh = typeof window !== 'undefined' ? window.innerHeight : 900;
  return Math.max(STUDIO_DOCK_MIN + 80, Math.round(vh * STUDIO_DOCK_MAX_RATIO));
}

export function defaultStudioLayout(fallbackWidths?: { library?: number; inspector?: number }): StudioLayoutPrefs {
  return {
    leftWidth: clamp(fallbackWidths?.library ?? STUDIO_LEFT_DEFAULT, STUDIO_LEFT_MIN, STUDIO_LEFT_MAX),
    rightWidth: clamp(fallbackWidths?.inspector ?? STUDIO_RIGHT_DEFAULT, STUDIO_RIGHT_MIN, STUDIO_RIGHT_MAX),
    leftCollapsed: false,
    rightCollapsed: false,
    dockHeight: STUDIO_DOCK_DEFAULT,
    dockCollapsed: false,
    focusMode: false,
  };
}

export function loadStudioLayout(fallbackWidths?: { library?: number; inspector?: number }): StudioLayoutPrefs {
  const base = defaultStudioLayout(fallbackWidths);
  if (typeof window === 'undefined') return base;
  try {
    const raw = localStorage.getItem(STUDIO_LAYOUT_KEY);
    const legacyRaw = localStorage.getItem(LEGACY_DOCK_SIZE_KEY);
    const legacyDock = legacyRaw !== null ? Number(legacyRaw) : NaN;
    if (!raw) {
      if (Number.isFinite(legacyDock) && legacyDock > 0) {
        const migrated: StudioLayoutPrefs = {
          ...base,
          dockHeight: clamp(legacyDock, STUDIO_DOCK_MIN, maxDockHeight()),
          dockCollapsed: legacyDock <= STUDIO_DOCK_MIN + 4,
        };
        saveStudioLayout(migrated);
        try {
          localStorage.removeItem(LEGACY_DOCK_SIZE_KEY);
        } catch {}
        return migrated;
      }
      return base;
    }
    const parsed = JSON.parse(raw) as Partial<StudioLayoutPrefs> | null;
    if (!parsed || typeof parsed !== 'object') return base;
    let dockHeight = typeof parsed.dockHeight === 'number' ? clamp(parsed.dockHeight, STUDIO_DOCK_MIN, maxDockHeight()) : base.dockHeight;
    let dockCollapsed = typeof parsed.dockCollapsed === 'boolean' ? parsed.dockCollapsed : base.dockCollapsed;
    let migratedLegacy = false;
    if (Number.isFinite(legacyDock) && legacyDock > 0) {
      if (dockHeight === STUDIO_DOCK_DEFAULT && legacyDock > STUDIO_DOCK_MIN + 4) {
        dockHeight = clamp(legacyDock, STUDIO_DOCK_MIN, maxDockHeight());
        migratedLegacy = true;
      }
      try {
        localStorage.removeItem(LEGACY_DOCK_SIZE_KEY);
      } catch {}
    }
    const loaded: StudioLayoutPrefs = {
      leftWidth: typeof parsed.leftWidth === 'number' ? clamp(parsed.leftWidth, STUDIO_LEFT_MIN, STUDIO_LEFT_MAX) : base.leftWidth,
      rightWidth: typeof parsed.rightWidth === 'number' ? clamp(parsed.rightWidth, STUDIO_RIGHT_MIN, STUDIO_RIGHT_MAX) : base.rightWidth,
      leftCollapsed: typeof parsed.leftCollapsed === 'boolean' ? parsed.leftCollapsed : base.leftCollapsed,
      rightCollapsed: typeof parsed.rightCollapsed === 'boolean' ? parsed.rightCollapsed : base.rightCollapsed,
      dockHeight,
      dockCollapsed,
      focusMode: typeof parsed.focusMode === 'boolean' ? parsed.focusMode : base.focusMode,
    };
    if (migratedLegacy) saveStudioLayout(loaded);
    return loaded;
  } catch {
    return base;
  }
}

export function saveStudioLayout(prefs: StudioLayoutPrefs): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(STUDIO_LAYOUT_KEY, JSON.stringify(prefs));
  } catch {
    // Almacenamiento bloqueado o lleno: la sesión sigue funcionando sin afectar a la historia.
  }
}

/** Altura actual del panel inferior del Estudio (compartida con el adaptador `SCENE {op:'dock'}` del Taller). */
export function getDockSize(): number {
  if (typeof document !== 'undefined') {
    const v = parseFloat(document.documentElement.style.getPropertyValue('--dock-size'));
    if (Number.isFinite(v) && v > 0) return v;
  }
  return loadStudioLayout().dockHeight;
}

export function setDockSize(px: number, save = true): number {
  if (!Number.isFinite(px)) return getDockSize();
  const v = clamp(px, STUDIO_DOCK_MIN, maxDockHeight());
  if (typeof document !== 'undefined') {
    document.documentElement.style.setProperty('--dock-size', `${v}px`);
  }
  if (save) {
    const cur = loadStudioLayout();
    saveStudioLayout({ ...cur, dockHeight: v, dockCollapsed: v <= STUDIO_DOCK_MIN + 4 });
  }
  for (const fn of dockSizeListeners) fn(v);
  return v;
}

export function subscribeDockSize(listener: DockSizeListener): () => void {
  dockSizeListeners.add(listener);
  return () => {
    dockSizeListeners.delete(listener);
  };
}

export function normalizeWorkshopInsets(
  editor: 'body' | 'face',
  raw?: Partial<WorkshopStageInsets> | null,
  viewportWidth = typeof window !== 'undefined' ? window.innerWidth : 1280,
  viewportHeight = typeof window !== 'undefined' ? window.innerHeight : 800,
): WorkshopStageInsets {
  const base = DEFAULT_WORKSHOP_INSETS[editor];
  const minW = 200;
  const minH = 140;
  let left = clamp(typeof raw?.left === 'number' ? raw.left : base.left, 0, Math.max(0, viewportWidth - minW));
  let right = clamp(typeof raw?.right === 'number' ? raw.right : base.right, 0, Math.max(0, viewportWidth - minW));
  if (left + right > viewportWidth - minW) {
    const scale = Math.max(0, viewportWidth - minW) / Math.max(1, left + right);
    left = Math.round(left * scale);
    right = Math.round(right * scale);
  }
  let top = clamp(typeof raw?.top === 'number' ? raw.top : base.top, 0, Math.max(0, viewportHeight - minH));
  let bottom = clamp(typeof raw?.bottom === 'number' ? raw.bottom : base.bottom, 0, Math.max(0, viewportHeight - minH));
  if (top + bottom > viewportHeight - minH) {
    const avail = Math.max(0, viewportHeight - minH);
    top = Math.min(top, avail);
    bottom = Math.max(0, avail - top);
  }
  return { left, right, top, bottom };
}

export interface SplitDragOptions {
  event: {
    button: number;
    pointerId: number;
    clientX: number;
    clientY: number;
    currentTarget: HTMLElement;
    preventDefault(): void;
  };
  axis: 'x' | 'y';
  /** +1 si arrastrar hacia +X/+Y agranda el panel; -1 si lo agranda arrastrar hacia -X/-Y. */
  direction: 1 | -1;
  startSize: number;
  min: number;
  max: number | (() => number);
  onSize: (size: number) => void;
  onEnd?: (size: number) => void;
}

/**
 * Controlador de arrastre para divisores de paneles:
 * - Captura el puntero e instala un escudo transparente sobre los iframes para no perder pointermove/pointerup.
 * - Coalesce las actualizaciones mediante requestAnimationFrame.
 * - Garantiza la liberación ante pointerup, pointercancel, lostpointercapture, blur, visibilitychange y Escape.
 */
export function startSplitDrag(opts: SplitDragOptions): () => void {
  const { event, axis, direction, startSize, min, onSize, onEnd } = opts;
  if (event.button !== 0) return () => {};
  event.preventDefault();

  const handle = event.currentTarget;
  const pointerId = event.pointerId;
  const origin = axis === 'x' ? event.clientX : event.clientY;
  const maxVal = () => (typeof opts.max === 'function' ? opts.max() : opts.max);

  let latest = clamp(startSize, min, maxVal());
  let rafId = 0;
  let active = true;

  try {
    handle.setPointerCapture(pointerId);
  } catch {
    // Algunos entornos sintéticos o pruebas no permiten pointer capture.
  }
  handle.dataset.dragging = 'true';

  // Escudo invisible sobre iframes durante el arrastre para que los eventos del puntero no se pierdan.
  const shield = document.createElement('div');
  shield.style.cssText = `position:fixed;inset:0;z-index:2147483646;cursor:${axis === 'x' ? 'col-resize' : 'row-resize'};background:transparent;touch-action:none;`;
  document.body.appendChild(shield);

  const flush = () => {
    rafId = 0;
    if (!active) return;
    onSize(latest);
  };

  const onMove = (ev: PointerEvent) => {
    if (!active) return;
    const pos = axis === 'x' ? ev.clientX : ev.clientY;
    const next = clamp(startSize + (pos - origin) * direction, min, maxVal());
    if (next === latest) return;
    latest = next;
    if (!rafId) rafId = window.requestAnimationFrame(flush);
  };

  const onKeyDown = (ev: KeyboardEvent) => {
    if (ev.key === 'Escape') cleanup();
  };

  const cleanup = () => {
    if (!active) return;
    active = false;
    if (rafId) {
      window.cancelAnimationFrame(rafId);
      rafId = 0;
    }
    delete handle.dataset.dragging;
    try {
      if (handle.hasPointerCapture?.(pointerId)) handle.releasePointerCapture(pointerId);
    } catch {
      // Ya liberado.
    }
    shield.remove();
    window.removeEventListener('pointermove', onMove, true);
    window.removeEventListener('pointerup', cleanup, true);
    window.removeEventListener('pointercancel', cleanup, true);
    window.removeEventListener('blur', cleanup);
    window.removeEventListener('keydown', onKeyDown, true);
    document.removeEventListener('visibilitychange', cleanup);
    handle.removeEventListener('lostpointercapture', cleanup);
    onSize(latest);
    onEnd?.(latest);
  };

  window.addEventListener('pointermove', onMove, true);
  window.addEventListener('pointerup', cleanup, true);
  window.addEventListener('pointercancel', cleanup, true);
  window.addEventListener('blur', cleanup);
  window.addEventListener('keydown', onKeyDown, true);
  document.addEventListener('visibilitychange', cleanup);
  handle.addEventListener('lostpointercapture', cleanup);

  return cleanup;
}

export function roundRect(rect: DOMRect | RectSnapshot | null | undefined): RectSnapshot | null {
  if (!rect) return null;
  const width = Math.round(rect.width);
  const height = Math.round(rect.height);
  if (width <= 0 || height <= 0) return null;
  return {
    left: Math.round(rect.left),
    top: Math.round(rect.top),
    width,
    height,
  };
}

export function rectKey(rect: RectSnapshot | null): string {
  return rect ? `${rect.left},${rect.top},${rect.width},${rect.height}` : 'hidden';
}

export interface CoalescedRectSync {
  schedule(force?: boolean): void;
  flush(force?: boolean): void;
  observe(el: Element | null | undefined): void;
  unobserve(el: Element | null | undefined): void;
  observeAttributes(el: Element | null | undefined, attributeFilter?: string[]): void;
  disconnect(): void;
}

const DEFAULT_ATTR_FILTER = ['class', 'style', 'data-mode', 'data-animation-menu', 'data-workshop-active'];

/**
 * Sincronizador geométrico coalescido mediante ResizeObserver + MutationObserver (sin subtree) + rAF.
 * Deduplica cambios con coordenadas enteras redondeadas para evitar mensajes y recálculos redundantes.
 */
export function createRectSync(
  measure: () => RectSnapshot | null,
  apply: (rect: RectSnapshot | null, key: string, meta?: { force: boolean }) => void,
  options?: {
    mutationTargets?: () => (Element | null | undefined)[];
    attributeFilter?: string[];
    maxEmptyRetries?: number;
  },
): CoalescedRectSync {
  let lastKey = '__init__';
  let rafId = 0;
  let disposed = false;
  let forceNext = false;
  let emptyRetries = 0;
  const maxEmptyRetries = options?.maxEmptyRetries ?? 0;
  const observed = new Set<Element>();
  const attrObserved = new Set<Element>();

  const flush = (force = false) => {
    if (disposed) return;
    if (rafId) {
      window.cancelAnimationFrame(rafId);
      rafId = 0;
    }
    const shouldForce = force || forceNext;
    forceNext = false;
    const rect = measure();
    if (!rect && maxEmptyRetries > 0) {
      forceNext = shouldForce;
      if (emptyRetries < maxEmptyRetries) {
        emptyRetries++;
        rafId = window.requestAnimationFrame(() => flush(true));
      }
      return;
    }
    emptyRetries = 0;
    const key = rectKey(rect);
    if (!shouldForce && key === lastKey) return;
    lastKey = key;
    apply(rect, key, { force: shouldForce });
  };

  const schedule = (force = false) => {
    if (disposed) return;
    if (force) {
      forceNext = true;
      emptyRetries = 0;
    }
    if (rafId) return;
    rafId = window.requestAnimationFrame(() => flush(false));
  };

  const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => schedule(false)) : null;
  const mo = typeof MutationObserver !== 'undefined' ? new MutationObserver(() => schedule(false)) : null;

  const observe = (el: Element | null | undefined) => {
    if (disposed || !el || observed.has(el)) return;
    observed.add(el);
    ro?.observe(el);
  };

  const unobserve = (el: Element | null | undefined) => {
    if (!el || !observed.has(el)) return;
    observed.delete(el);
    ro?.unobserve(el);
  };

  const observeAttributes = (el: Element | null | undefined, attributeFilter = options?.attributeFilter ?? DEFAULT_ATTR_FILTER) => {
    if (disposed || !mo || !el || attrObserved.has(el)) return;
    attrObserved.add(el);
    mo.observe(el, { attributes: true, subtree: false, attributeFilter });
  };

  if (mo && options?.mutationTargets) {
    for (const target of options.mutationTargets()) {
      observeAttributes(target);
    }
  }

  const onWindow = () => schedule(false);
  window.addEventListener('resize', onWindow, { passive: true });
  window.addEventListener('scroll', onWindow, { passive: true, capture: true });

  return {
    schedule,
    flush,
    observe,
    unobserve,
    observeAttributes,
    disconnect() {
      if (disposed) return;
      disposed = true;
      if (rafId) window.cancelAnimationFrame(rafId);
      rafId = 0;
      ro?.disconnect();
      mo?.disconnect();
      observed.clear();
      attrObserved.clear();
      window.removeEventListener('resize', onWindow);
      window.removeEventListener('scroll', onWindow, true);
    },
  };
}
