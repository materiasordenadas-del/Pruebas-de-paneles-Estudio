/**
 * Arnés del artefacto «Estudio · banco de trabajo». NO es código del Estudio.
 * Monta el StoryStudio REAL (components/world-lexicon/studio/StoryStudio.tsx, tal como está en el repo) en los huecos de la
 * ventana del Estudio (index.html: HTML copiado del DOM vivo de :3000). Solo se sustituye lo que depende del motor o del
 * disco, mediante build.mjs → fuente/artefacto/simulados/:
 *   useStudioEngineBridge  → la escena de prueba (visor3d.ts)        useStoryPersistence → localStorage + historia.json
 *   useStudioWorkshops / StudioWorkshop → vacíos (Talleres no incluidos)
 *   StudioTimeline         → conmutador Secuencia / Secuencia Pro
 * Todo lo demás (barra, paneles izquierdo y derecho, dock, modales, hooks de documento, reproducción, comandos,
 * atajos) es el código real: lo que cambies ahí se lleva al Estudio archivo por archivo.
 */
import { Component, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { StoryStudio } from '@/components/world-lexicon/studio/StoryStudio';
import type { HistoriaAbierta } from '@/components/world-lexicon/HistoriaInicio';
import type { WorkspaceHistoriaPresentation, WorkspaceHistoriaSlots } from '@/components/world-lexicon/workspace/WorkspaceManager';
import seedProject from './proyecto.json';
import seedStory from './story-semilla.json';
import { STORE } from './simulados/entorno';

const $ = <T extends Element = HTMLElement>(s: string) => document.querySelector<T>(s)!;
const nuevo = (parent: HTMLElement) => parent.appendChild(document.createElement('div'));

function abrir(): HistoriaAbierta {
  const semilla = {
    schema: 'spanstories.historia', version: 1, id: 'artefacto', name: 'Don Quijote · Colina Esmeralda (banco de trabajo)',
    createdAt: new Date(0).toISOString(), savedAt: new Date(0).toISOString(), revision: 1, source: seedStory, project: { navigation: { allowLook: true, travel: 'directed' }, ...seedProject },
    ui: { sequenceId: 'momento-1', tab: 'actors', flowView: 'scenes' },
  };
  try {
    // versiones anteriores del artefacto guardaban 'audio/x.wav' (el validador real exige ./)
    const arreglar = (t: string | null) => t && t.replace(/"audioUrl":"audio\//g, '"audioUrl":"./audio/');
    const guardado = arreglar(localStorage.getItem(STORE)), auto = arreglar(localStorage.getItem(STORE + ':auto'));
    const g = guardado && JSON.parse(guardado), a = auto && JSON.parse(auto);
    if (a && (!g || a.savedAt > g.savedAt)) return { file: a, saved: g || null, recovered: true } as unknown as HistoriaAbierta;
    if (g) return { file: g, saved: g, recovered: false } as unknown as HistoriaAbierta;
  } catch { /* se usa la semilla */ }
  return { file: semilla, saved: null, recovered: false } as unknown as HistoriaAbierta;
}

// Lo que hace WorkspaceManager en el Estudio: anchos de los paneles y el motor siguiendo el hueco del visor.
function presentacion(p: WorkspaceHistoriaPresentation) {
  const left = $('.workspace-manager-module__ju8GzG__leftDock'), right = $('.workspace-manager-module__ju8GzG__rightDock'), bottom = $('[data-artefacto=dock-alto]');
  if (p.focusMode) {
    left.style.width = '0px';
    right.style.width = '0px';
    bottom.style.height = '0px';
    left.style.overflow = 'hidden';
    right.style.overflow = 'hidden';
    bottom.style.overflow = 'hidden';
  } else {
    left.style.width = (p.leftCollapsed ? 56 : p.leftWidth + 56) + 'px';
    right.style.width = (p.rightCollapsed ? 0 : p.rightWidth) + 'px';
    bottom.style.height = p.bottomHeight + 'px';
    left.style.overflow = '';
    right.style.overflow = '';
    bottom.style.overflow = '';
  }
}
const TRANSPARENTE = 'engine-stage-module__Ok3nGW__transparent';
function motorSigueAlVisor() {
  const engine = $('.engine-stage-module__Ok3nGW__engine');
  let ultimo = '';
  const paso = () => {
    const v = document.querySelector('[data-studio-role=viewport]');
    if (v) {
      // WorkspaceManager (real) deja el visor transparente para ver el motor detrás; aquí lo hace el arnés.
      if (!v.classList.contains(TRANSPARENTE)) v.classList.add(TRANSPARENTE);
      const r = v.getBoundingClientRect(), k = [r.left, r.top, r.width, r.height].join();
      if (k !== ultimo) { ultimo = k; Object.assign(engine.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' }); }
    }
    requestAnimationFrame(paso);
  };
  paso();
}

class Guardia extends Component<{ children: ReactNode }, { error: string | null }> {
  state = { error: null as string | null };
  static getDerivedStateFromError(e: unknown) { return { error: e instanceof Error ? `${e.message}\n${e.stack ?? ''}` : String(e) }; }
  render() { return this.state.error ? <pre style={{ position: 'fixed', inset: 60, zIndex: 99, background: '#fff', color: '#b91c1c', padding: 12, fontSize: 12, whiteSpace: 'pre-wrap', overflow: 'auto' }}>{this.state.error}</pre> : this.props.children; }
}

const slots: WorkspaceHistoriaSlots = {
  left: $('[data-slot=left]'), center: $('[data-slot=center]'), right: $('[data-slot=right]'), bottom: $('[data-slot=bottom]'),
  status: $('[data-slot=status]'), overlays: nuevo(document.body), workshops: nuevo(document.body), centerSlotEl: $('[data-slot=centerSlot]'),
};
const toolbar = $('#studio-header-actions');
motorSigueAlVisor();
const historia = abrir();
createRoot(nuevo(document.body)).render(
  <Guardia>
    <StoryStudio
      viewerUrl="" service={{} as never} owner="artefacto" historia={historia} onOpenHistoria={() => undefined} onCloseHistoria={() => undefined}
      toolbar={toolbar} workspaceSlots={slots} inWorkspaceHost onWorkspacePresentation={presentacion}
    />
  </Guardia>,
);
addEventListener('error', e => { const s = document.querySelector('[role=status]'); if (s) s.textContent = `Error: ${e.message}`; });
