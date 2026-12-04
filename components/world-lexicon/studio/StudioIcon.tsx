"use client";

import type { ReactNode } from 'react';

const ICON_PATHS: Record<string, string> = {
  world: 'M12 3 3 8v9l9 5 9-5V8L12 3Zm0 0v19M3 8l9 5 9-5',
  build: 'M3 8h18v13H3V8Zm5 0V4h8v4M3 13h18',
  flow: 'M5 5h5v5H5zM14 14h5v5h-5zM8 10v6h6M10 7h7v7',
  hierarchy: 'M4 5h6v4H4zM14 11h6v4h-6zM14 17h6v4h-6zM7 9v10h7M7 13h7',
  play: 'm8 5 11 7-11 7V5Z',
  save: 'M5 3h13l3 3v15H3V3h2Zm2 0v7h10V3M7 21v-7h10v7',
  plus: 'M12 4v16M4 12h16',
  camera: 'M3 7h12v12H3V7Zm12 4 6-4v12l-6-4M6 4h6',
  person: 'M16 6a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM5 22v-4a7 7 0 0 1 14 0v4',
  chat: 'M3 4h18v13H9l-6 4V4Zm4 5h10M7 12h7',
  sound: 'M3 9h4l5-5v16l-5-5H3V9Zm13-2a7 7 0 0 1 0 10m3-13a11 11 0 0 1 0 16',
  undo: 'M8 4 3 9l5 5M3 9h11a7 7 0 0 1 0 14',
  check: 'm5 12 4 4L20 5',
  look: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12Zm13 0a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z',
  cursor: 'm5 3 13 8-5.5 1.5L10 18 5 3Z',
  move: 'M12 3v18M3 12h18M9 6l3-3 3 3M9 18l3 3 3-3M6 9l-3 3 3 3M18 9l3 3-3 3',
  rotate: 'M20 12a8 8 0 1 1-2.34-5.66M20 4v5h-5',
  grid: 'M4 4h16v16H4zM9.33 4v16M14.67 4v16M4 9.33h16M4 14.67h16',
  search: 'M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16Zm10 2-4.35-4.35',
  sun: 'M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM12 2v2m0 16v2M4.93 4.93l1.41 1.41m11.32 11.32 1.41 1.41M2 12h2m16 0h2M4.93 19.07l1.41-1.41m11.32-11.32 1.41-1.41',
  sliders: 'M4 6h16M4 12h16M4 18h16M9 4v4M15 10v4M11 16v4',
  focus: 'M4 8V4h4M20 8V4h-4M4 16v4h4M20 16v4h-4M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z',
  layout: 'M3 4h18v16H3V4Zm6 0v16M9 14h12',
  lock: 'M7 11V7a5 5 0 0 1 10 0v4M5 11h14v10H5V11Z',
};

export function StudioIcon({ name }: { name: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={ICON_PATHS[name] ?? ICON_PATHS.flow} />
    </svg>
  );
}

export function buttonIcon(name: string, label: string): ReactNode {
  return <><StudioIcon name={name} /><span>{label}</span></>;
}
