"use client";

import type { ViewportGuidesState } from '@/features/story-studio/studio-workspace';
import { SafeZonesOverlay } from '../../StudioCameraRigs';
import styles from './ViewportGuidesOverlay.module.css';

export type RenderStatsSnapshot = {
  calls: number;
  triangles: number;
  geometries: number;
  textures: number;
};

export type ViewportGuidesOverlayProps = {
  guides: ViewportGuidesState;
  renderStats?: RenderStatsSnapshot | null;
};

/**
 * Guías cinematográficas 2D sobre el visor WebGL (sin backdrop-filter):
 * - Regla de tercios SVG
 * - Máscara cinematográfica 2.39:1 o 16:9
 * - Zonas seguras (16:9, 4:3, subtítulos)
 * - Métricas reales de renderizado (`renderer.info.render`) opcionales
 */
export function ViewportGuidesOverlay({ guides, renderStats }: ViewportGuidesOverlayProps) {
  const hasAny =
    guides.ruleOfThirds ||
    guides.aspectMask !== 'none' ||
    guides.safeZones ||
    (guides.stats && !!renderStats);

  if (!hasAny) return null;

  return (
    <div className={styles.overlay} aria-hidden="true" data-testid="viewport-guides-overlay">
      {guides.aspectMask !== 'none' && (
        <div className={styles.aspectMaskFrame}>
          <div
            className={styles.aspectWindow}
            style={{ aspectRatio: guides.aspectMask === '2.39:1' ? '2.39 / 1' : '16 / 9' }}
          >
            <span className={styles.aspectTag}>{guides.aspectMask}</span>
          </div>
        </div>
      )}

      {guides.ruleOfThirds && (
        <svg className={styles.thirdsSvg} viewBox="0 0 100 100" preserveAspectRatio="none">
          <line x1="33.333" y1="0" x2="33.333" y2="100" className={styles.thirdsShadow} />
          <line x1="66.666" y1="0" x2="66.666" y2="100" className={styles.thirdsShadow} />
          <line x1="0" y1="33.333" x2="100" y2="33.333" className={styles.thirdsShadow} />
          <line x1="0" y1="66.666" x2="100" y2="66.666" className={styles.thirdsShadow} />
          <line x1="33.333" y1="0" x2="33.333" y2="100" className={styles.thirdsLine} />
          <line x1="66.666" y1="0" x2="66.666" y2="100" className={styles.thirdsLine} />
          <line x1="0" y1="33.333" x2="100" y2="33.333" className={styles.thirdsLine} />
          <line x1="0" y1="66.666" x2="100" y2="66.666" className={styles.thirdsLine} />
        </svg>
      )}

      {guides.safeZones && <SafeZonesOverlay />}

      {guides.stats && renderStats && (
        <div className={styles.statsBox} data-testid="viewport-render-stats">
          <span>
            <span className={styles.statsLabel}>Draw calls</span>
            {renderStats.calls}
          </span>
          <span className={styles.statsSep}>·</span>
          <span>
            <span className={styles.statsLabel}>Triángulos</span>
            {renderStats.triangles.toLocaleString('es-ES')}
          </span>
          <span className={styles.statsSep}>·</span>
          <span>
            <span className={styles.statsLabel}>Geometrías</span>
            {renderStats.geometries}
          </span>
        </div>
      )}
    </div>
  );
}
