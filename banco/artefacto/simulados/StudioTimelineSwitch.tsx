/**
 * Intercambia «Secuencia» del Estudio por la copia «Secuencia Pro» (components/world-lexicon/studio/secuencia-pro).
 * Solo del artefacto: el StudioDock real importa ../StudioTimeline y build.mjs lo redirige aquí. Al integrar se lleva
 * SecuenciaPro a su sitio y el dock vuelve a importar el StudioTimeline de siempre (o la versión nueva).
 */
import { useEffect, useState } from 'react';
import { StudioTimeline } from '@real/components/world-lexicon/StudioTimeline';
import { SecuenciaPro } from '@/components/world-lexicon/studio/secuencia-pro/SecuenciaPro';
import { STORE } from './entorno';

export type { StudioTimelineActions } from '@real/components/world-lexicon/StudioTimeline';
const KEY = STORE + ':pro';

export function StudioTimelineSwitch(props: Parameters<typeof StudioTimeline>[0]) {
  const [pro, setPro] = useState(() => { try { return localStorage.getItem(KEY) !== '0'; } catch { return true; } });
  useEffect(() => { try { localStorage.setItem(KEY, pro ? '1' : '0'); } catch { /* */ } }, [pro]);
  const View = pro ? SecuenciaPro : StudioTimeline;
  return (
    <>
      <button type="button" data-artefacto="pro" aria-pressed={pro} onClick={() => setPro(p => !p)}
        title="Artefacto: alterna entre la copia mejorada (Secuencia Pro) y la Secuencia original del Estudio"
        style={{ position: 'absolute', right: 176, top: 6, zIndex: 5, minHeight: 24, padding: '0 9px', fontSize: 11.5, background: pro ? '#e8efff' : undefined, borderColor: pro ? '#1d4ed8' : undefined, color: pro ? '#1d4ed8' : undefined }}>
        Secuencia Pro
      </button>
      <View {...props} />
    </>
  );
}
export { StudioTimelineSwitch as StudioTimeline };
