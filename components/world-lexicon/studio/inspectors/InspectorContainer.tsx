"use client";

import { Fragment, useEffect, useRef, type ReactNode } from 'react';
import type { Cue, StudioScene } from '@/features/story-studio/model';
import type { EngineHost } from '../../EngineStage';
import { InspectorSection } from '../controls/InspectorSection';
import type { PointerSplitEvent } from '../hooks/useStudioLayout';
import { STUDIO_TABS, type StudioTab } from '../studio-constants';
import { StudioIcon } from '../StudioIcon';
import styles from './InspectorContainer.module.css';

const TAB_LABELS: Record<StudioTab, string> = {
  scene: 'Escena',
  moment: 'Momento',
  camera: 'Cámara',
  actors: 'Personajes',
  interaction: 'Interacción',
  life: 'Vida',
};

export type InspectorFocusRequest = {
  section: string;
  nonce: number;
};

export type InspectorContainerProps = {
  rightCollapsed: boolean;
  onRightGripDown: (e: PointerSplitEvent) => void;
  onResetRightWidth: () => void;
  onCollapseRight: () => void;
  tab: StudioTab;
  setTab: (tab: StudioTab) => void;
  student: boolean;
  scene: StudioScene;
  connected: boolean;
  zoneOptions: { id: string; label: string }[];
  chooseScenario: (zoneId: string) => void;
  openWorkshop: (editor?: 'body' | 'face') => Promise<void>;
  host?: EngineHost;
  selectedCue: Cue | undefined;
  sceneContent: ReactNode;
  activeTabContent: ReactNode;
  focusRequest?: InspectorFocusRequest | null;
  breadcrumb?: readonly string[];
  searchQuery?: string;
  onSearchQueryChange?: (q: string) => void;
};

/**
 * Contenedor de la columna derecha (Propiedades): divisor arrastrable, cabecera,
 * pestañas de inspector, miga de pan contextual y filtro rápido de secciones.
 * El bloque de Escenario y Taller vive exclusivamente en la pestaña Escena.
 */
export function InspectorContainer({
  rightCollapsed,
  onRightGripDown,
  onResetRightWidth,
  onCollapseRight,
  tab,
  setTab,
  student,
  scene,
  connected,
  zoneOptions,
  chooseScenario,
  openWorkshop,
  host,
  selectedCue,
  sceneContent,
  activeTabContent,
  focusRequest,
  breadcrumb,
  searchQuery = '',
  onSearchQueryChange,
}: InspectorContainerProps) {
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!focusRequest || rightCollapsed) return;
    let timer = 0;
    const raf = requestAnimationFrame(() => {
      const container = scrollRef.current;
      if (!container) return;
      const target = container.querySelector<HTMLElement>(`[data-inspector-section="${focusRequest.section}"]`);
      if (!target) return;
      target.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      target.classList.remove(styles.sectionFlash);
      void target.offsetWidth;
      target.classList.add(styles.sectionFlash);
      timer = window.setTimeout(() => target.classList.remove(styles.sectionFlash), 950);
    });
    return () => {
      cancelAnimationFrame(raf);
      if (timer) window.clearTimeout(timer);
    };
  }, [focusRequest, rightCollapsed, tab]);

  const crumbs = breadcrumb?.length ? breadcrumb : [scene.name || 'Escena', TAB_LABELS[tab]];

  return (
    <aside className={styles.rightDock} data-studio-role="right" aria-label="Dirección y acciones" aria-hidden={rightCollapsed || undefined}>
      {!rightCollapsed && (
        <div
          className={styles.rightGrip}
          role="separator"
          aria-orientation="vertical"
          aria-label="Anchura del inspector de propiedades"
          title="Arrastra para ajustar el ancho · doble clic: restablecer"
          onPointerDown={onRightGripDown}
          onDoubleClick={onResetRightWidth}
        />
      )}
      <section className={`${styles.panel} ${styles.properties}`}>
        <div className={styles.panelHeading}>
          <h2>Propiedades</h2>
          <button aria-label="Ocultar Propiedades" title="Ocultar Propiedades" onClick={onCollapseRight}>
            »
          </button>
        </div>
        <div className={styles.tabs}>
          {STUDIO_TABS.map(k => (
            <button key={k} aria-pressed={tab === k} onClick={() => setTab(k)}>
              {TAB_LABELS[k]}
            </button>
          ))}
        </div>
        <div className={styles.contextBar}>
          <nav className={styles.breadcrumb} aria-label="Contexto de selección">
            {crumbs.map((part, idx) => (
              <Fragment key={`${idx}-${part}`}>
                {idx > 0 && <span className={styles.breadcrumbSep} aria-hidden="true">›</span>}
                <span className={idx === crumbs.length - 1 ? styles.breadcrumbCurrent : styles.breadcrumbPart} title={part}>
                  {part}
                </span>
              </Fragment>
            ))}
          </nav>
          {onSearchQueryChange && (
            <div className={styles.filterWrap}>
              <span className={styles.filterIcon} aria-hidden="true">
                <StudioIcon name="search" />
              </span>
              <input
                type="search"
                className={styles.filterInput}
                aria-label="Filtrar secciones de propiedades"
                placeholder="Filtrar propiedades…"
                value={searchQuery}
                onChange={e => onSearchQueryChange(e.target.value)}
              />
              {searchQuery && (
                <button
                  type="button"
                  className={styles.filterClear}
                  aria-label="Limpiar filtro"
                  onClick={() => onSearchQueryChange('')}
                >
                  ✕
                </button>
              )}
            </div>
          )}
        </div>
        <div className={styles.inspector} ref={scrollRef}>
          {tab === 'scene' && (
            <>
              {!student && (
                <InspectorSection
                  id="scene-stage"
                  title="Escenario y Taller"
                  meta={zoneOptions.find(z => z.id === scene.zoneId)?.label.split(' / ').at(-1) ?? (scene.zoneId || 'Sin escenario')}
                  defaultOpen
                  searchQuery={searchQuery}
                  keywords="escenario zona taller editor visor"
                >
                  <label>
                    Escenario de esta escena
                    <select
                      aria-label="Escenario de la escena"
                      value={scene.zoneId}
                      disabled={!connected && !!scene.zoneId}
                      onChange={e => chooseScenario(e.target.value)}
                    >
                      {!scene.zoneId && <option value="">Sin escenario</option>}
                      {!!scene.zoneId && !zoneOptions.some(z => z.id === scene.zoneId) && <option value={scene.zoneId}>{scene.zoneId}</option>}
                      {zoneOptions.map(z => (
                        <option key={z.id} value={z.id}>
                          {z.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <button className={styles.wideButton} onClick={() => void openWorkshop()}>
                    Taller · cuerpo, rostro y comportamientos ↗
                  </button>
                  <div className={styles.worldLinks}>
                    <a href={scene.zoneId ? `?modo=visor&zone=${encodeURIComponent(scene.zoneId)}` : '?modo=visor'}>Ver escenario ↗</a>
                    <a
                      href="?modo=editor"
                      onClick={event => {
                        if (host) {
                          event.preventDefault();
                          host.setMode('editor');
                        }
                      }}
                    >
                      Editar escenario ↗
                    </a>
                  </div>
                </InspectorSection>
              )}
              {sceneContent}
            </>
          )}
          {tab !== 'scene' && (
            <>
              {!student && selectedCue?.kind === 'actor' && selectedCue.behavior && (
                <p className={styles.hint}>{selectedCue.behavior.name} · variante del Taller · pendiente de revisión visual</p>
              )}
              {activeTabContent}
            </>
          )}
        </div>
      </section>
    </aside>
  );
}
