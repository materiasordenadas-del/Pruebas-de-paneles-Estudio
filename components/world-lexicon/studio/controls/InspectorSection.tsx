"use client";

import { useState, type ReactNode } from 'react';
import styles from './InspectorSection.module.css';

const STORAGE_PREFIX = 'spanstories.studio.section.';

function readInitialOpen(sectionId: string, defaultOpen: boolean): boolean {
  if (typeof window === 'undefined') return defaultOpen;
  try {
    const raw = localStorage.getItem(STORAGE_PREFIX + sectionId);
    if (raw === '0') return false;
    if (raw === '1') return true;
  } catch {
    // Ignorar errores de almacenamiento
  }
  return defaultOpen;
}

export type InspectorSectionProps = {
  id: string;
  title: string;
  description?: string;
  meta?: string;
  defaultOpen?: boolean;
  dataSection?: string;
  searchQuery?: string;
  keywords?: string;
  children: ReactNode;
};

export type InspectorSubgroupProps = {
  title: string;
  description?: string;
  meta?: string;
  className?: string;
  children: ReactNode;
};

function matchesSection(title: string, keywords: string | undefined, query: string | undefined): boolean {
  const q = (query ?? '').trim().toLowerCase();
  if (!q) return true;
  const hay = `${title} ${keywords ?? ''}`.toLowerCase();
  return hay.includes(q);
}

/**
 * Nivel 1 (Categoría principal): bloque colapsable con cabecera contrastada,
 * tipografía en negrita y separación nítida respecto a otros segmentos verticales.
 */
export function InspectorSection({
  id,
  title,
  description,
  meta,
  defaultOpen = true,
  dataSection,
  searchQuery,
  keywords,
  children,
}: InspectorSectionProps) {
  const [open, setOpen] = useState<boolean>(() => readInitialOpen(id, defaultOpen));
  const visible = matchesSection(title, keywords, searchQuery);
  const forceOpen = !!searchQuery?.trim();
  const isOpen = forceOpen || open;

  const toggle = () => {
    setOpen(prev => {
      const next = !prev;
      try {
        localStorage.setItem(STORAGE_PREFIX + id, next ? '1' : '0');
      } catch {
        // Ignorar
      }
      return next;
    });
  };

  return (
    <section
      className={`${styles.section} ${!visible ? styles.sectionHidden : ''}`}
      data-inspector-section={dataSection}
      data-section-id={id}
      data-open={isOpen ? 'true' : 'false'}
    >
      <button
        type="button"
        className={styles.header}
        aria-expanded={isOpen}
        onClick={toggle}
      >
        <span className={`${styles.chevron} ${isOpen ? styles.chevronOpen : ''}`} aria-hidden="true">
          ▸
        </span>
        <span className={styles.headerText}>
          <span className={styles.title}>{title}</span>
          {description && <span className={styles.description}>{description}</span>}
        </span>
        {meta && <span className={styles.meta}>{meta}</span>}
      </button>
      {isOpen && <div className={styles.body}>{children}</div>}
    </section>
  );
}

/**
 * Nivel 2 (Subcategoría / Subtítulo): divide visualmente un segmento grande
 * en bloques temáticos más pequeños y legibles por encima de las opciones (Nivel 3).
 */
export function InspectorSubgroup({
  title,
  description,
  meta,
  className,
  children,
}: InspectorSubgroupProps) {
  return (
    <div className={`${styles.subgroup} ${className ?? ''}`}>
      <div className={styles.subgroupHead}>
        <h4 className={styles.subgroupTitle}>{title}</h4>
        {meta && <span className={styles.subgroupMeta}>{meta}</span>}
      </div>
      {description && <p className={styles.subgroupDesc}>{description}</p>}
      <div className={styles.subgroupBody}>{children}</div>
    </div>
  );
}
