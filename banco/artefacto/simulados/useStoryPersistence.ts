/**
 * SUSTITUTO de hooks/useStoryPersistence.ts (guardado en disco por /api/historias, autoguardado, publicación).
 * En el artefacto se guarda en el navegador (localStorage) y «Exportar proyecto» baja un historia.json con la forma del
 * archivo real, que es lo que se lleva de vuelta al Estudio.
 */
/* eslint-disable @typescript-eslint/no-explicit-any */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { STORE } from './entorno';

const signature = (p: unknown) => JSON.stringify(p);

export function useStoryPersistence(p: any) {
  const { historia, historiaName, project, projectRef, source, sequenceId, tab, flowView, setStatus, setProject, setHistory, setFuture } = p;
  const base = useRef(signature(historia.saved?.project ?? historia.file.project));
  const [savedAt, setSavedAt] = useState<string | null>(historia.saved?.savedAt ?? null);
  const [saving, setSaving] = useState(false);
  const [autosave, setAutosave] = useState<{ at: string | null; error: string | null; saving: boolean }>({ at: null, error: null, saving: false });
  const [editorial, setEditorial] = useState<any>(null);
  const dirty = useMemo(() => signature(project) !== base.current, [project, savedAt]); // eslint-disable-line react-hooks/exhaustive-deps
  const dirtyRef = useRef(dirty); dirtyRef.current = dirty;

  const archivo = useCallback(() => ({
    schema: 'spanstories.historia', version: 1, id: historia.file.id, name: historiaName, createdAt: historia.file.createdAt,
    savedAt: new Date().toISOString(), revision: projectRef.current.revision, source, project: projectRef.current,
    ui: { sequenceId, tab, flowView },
  }), [historia.file.id, historia.file.createdAt, historiaName, projectRef, source, sequenceId, tab, flowView]);

  // Autoguardado local: 1,5 s después de cada cambio.
  useEffect(() => {
    if (!dirty) return;
    const t = window.setTimeout(() => {
      try { localStorage.setItem(STORE + ':auto', JSON.stringify(archivo())); setAutosave({ at: new Date().toISOString(), error: null, saving: false }); } catch { setAutosave({ at: null, error: 'Sin almacenamiento', saving: false }); }
    }, 1500);
    return () => window.clearTimeout(t);
  }, [project, dirty, archivo]);

  const save = useCallback(async () => {
    setSaving(true);
    try {
      const doc = archivo(); localStorage.setItem(STORE, JSON.stringify(doc));
      base.current = signature(projectRef.current); setSavedAt(doc.savedAt); setStatus('Guardado en este navegador (artefacto). «Exportar proyecto» baja el historia.json.');
      return true;
    } catch { setStatus('No se pudo guardar en el navegador.'); return false; } finally { setSaving(false); }
  }, [archivo, projectRef, setStatus]);

  const exportProject = useCallback(() => {
    const doc = archivo(); const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(doc, null, 1)], { type: 'application/json' })); a.download = 'historia.json'; a.click();
    setStatus('historia.json exportado: es el mismo formato que Estudio/Historias/<id>/historia.json.');
  }, [archivo, setStatus]);

  const revert = useCallback(async () => {
    try { localStorage.removeItem(STORE); localStorage.removeItem(STORE + ':auto'); } catch { /* */ }
    setProject(structuredClone(historia.file.project)); setHistory([]); setFuture([]); base.current = signature(historia.file.project);
    setStatus('Restablecido a la copia original del artefacto.');
  }, [historia.file.project, setProject, setHistory, setFuture, setStatus]);

  const nope = (msg: string) => async () => { setStatus(msg); return false as boolean; };
  return {
    backupCount: 0, savedAt, saving, dirty, dirtyRef, autosave, releaseId: null as string | null, setReleaseId: () => undefined,
    publishing: false, transferring: false, editorial, setEditorial, editing: false, importingAudio: false,
    save, saveAs: save, closeToMenu: nope('«Volver al menú» es del Estudio real; el artefacto abre siempre esta historia.'), revert,
    openBackup: nope('Los guardados anteriores viven en disco en el Estudio real.'), publish: nope('Publicar es del Estudio real.'),
    exportProject, exportPackage: nope('Paquetes: solo en el Estudio real.'), importPackage: nope('Paquetes: solo en el Estudio real.'),
    saveEditorial: nope('Editorial: solo en el Estudio real.'), bindAudioAsset: () => undefined, importAudio: nope('Importar audio: solo en el Estudio real.'),
  };
}
