"use client";

import { useCallback, useEffect, useRef, useState, type MutableRefObject } from 'react';
import {
  canPickFolders,
  chooseCharacterFolder,
  pickCharacterFiles,
  savedFolderName,
} from '@/features/story-studio/character-folder';
import { validateProject, type StudioProject, type StudioScene, type StudioSource, type Vec3 } from '@/features/story-studio/model';
import { cloneProjectPreservingRecordings } from '../project-clone';
import { uid, type StudioTab } from '../studio-constants';

export type CharacterOption = { id: string; label: string };

export type UseCharacterImportParams = {
  scene: StudioScene;
  connected: boolean;
  activeRef: MutableRefObject<boolean>;
  studentRef: MutableRefObject<boolean>;
  projectRef: MutableRefObject<StudioProject>;
  sourceRef: MutableRefObject<StudioSource>;
  playbackSceneIdRef: () => string;
  change: (next: StudioProject) => boolean;
  changeRef: MutableRefObject<(next: StudioProject) => boolean>;
  send: (type: string, data?: Record<string, unknown>) => boolean;
  capture: (fn: (value: { shot: StudioScene['shot']; position: Vec3 }) => void) => void;
  setActorId: (id: string | null) => void;
  setTab: (tab: StudioTab) => void;
  setStatus: (message: string) => void;
  defaultCharacterId?: string;
};

/**
 * Catálogo de personajes, modelos GLB, clips disponibles e importación desde archivo o drag & drop.
 */
export function useCharacterImport({
  scene,
  connected,
  activeRef,
  studentRef,
  projectRef,
  sourceRef,
  playbackSceneIdRef,
  change,
  changeRef,
  send,
  capture,
  setActorId,
  setTab,
  setStatus,
  defaultCharacterId,
}: UseCharacterImportParams) {
  const [characters, setCharacters] = useState<CharacterOption[]>([]);
  const [characterClips, setCharacterClips] = useState<Record<string, string[]>>({});
  const [characterModels, setCharacterModels] = useState<Record<string, string>>({});
  const [libraryDropHot, setLibraryDropHot] = useState(false);
  const [characterFolder, setCharacterFolder] = useState<string | null>(null);
  const [folderPicker, setFolderPicker] = useState(false);

  const libraryFileInput = useRef<HTMLInputElement>(null);
  const characterImports = useRef(new Map<string, { resolve: () => void; reject: (error: Error) => void }>());
  const importingCharacters = useRef(false);
  const characterDrop = useRef<(files: File[], position: Vec3, sceneId: string, zoneId: string) => Promise<void>>(async () => {});

  useEffect(() => {
    if (canPickFolders()) {
      setFolderPicker(true);
      void savedFolderName().then(setCharacterFolder);
    }
  }, []);

  // Catálogo de personajes directo del visor: se puede elegir personaje sin esperar a que cargue el escenario.
  useEffect(() => {
    let live = true;
    fetch('/api/studio-characters', { cache: 'no-store' })
      .then(r => r.json())
      .then((data: { characters?: { id: string; label: string; modelUrl: string | null }[] }) => {
        if (!live || !Array.isArray(data.characters)) return;
        setCharacters(old => (old.length ? old : data.characters!.map(c => ({ id: c.id, label: c.label }))));
        setCharacterModels(old => ({
          ...Object.fromEntries(data.characters!.filter(c => c.modelUrl).map(c => [c.id, c.modelUrl as string])),
          ...old,
        }));
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);

  const supportsAction = useCallback(
    (action: string, characterId = defaultCharacterId) => {
      if (!characterId) return false;
      const clips = characterClips[characterId] ?? [];
      if (action === 'wave') return clips.some(name => /wave|greet/i.test(name));
      if (action === 'nod') return clips.some(name => /nod|agree/i.test(name));
      if (action === 'look') return scene.actors.length > 1;
      return true;
    },
    [characterClips, defaultCharacterId, scene.actors.length],
  );

  // Los talleres solo necesitan el personaje, no el escenario: si el escenario aún no lo ha preparado, el modelo
  // se toma del catálogo de personajes del visor (así el Taller facial abre directamente desde el Estudio).
  const catalogModel = useCallback(async (characterId: string) => {
    const data = (await (await fetch('/api/studio-characters', { cache: 'no-store' })).json()) as {
      characters?: { id: string; modelUrl: string | null }[];
    };
    return data.characters?.find(c => c.id === characterId)?.modelUrl ?? null;
  }, []);

  const addCharacter = useCallback(
    (characterId: string, name: string) => {
      // Sin escenario todavía: el personaje se añade ya (los talleres no necesitan el escenario) y se coloca después.
      if (!connected) {
        const id = uid();
        const next = cloneProjectPreservingRecordings(projectRef.current);
        const current = next.scenes.find(s => s.id === scene.id)!;
        current.actors.push({ id, characterId, name, position: [0, 0, 0], rotation: 0, height: 1.72 });
        change(next);
        setActorId(id);
        setTab('actors');
        setStatus(name + ' añadido. Ya puedes abrir el Taller; colócalo en el escenario cuando termine de cargar.');
        return;
      }
      capture(({ position }) => {
        const id = uid();
        const next = cloneProjectPreservingRecordings(projectRef.current);
        const current = next.scenes.find(s => s.id === scene.id)!;
        current.actors.push({ id, characterId, name, position, rotation: 0, height: 1.72 });
        change(next);
        setActorId(id);
        setTab('actors');
        send('PLACE', { actorId: id });
        setStatus('Haz clic en el suelo para colocar a ' + name + '.');
      });
    },
    [connected, projectRef, scene.id, change, setActorId, setTab, setStatus, capture, send],
  );

  const importDroppedCharacters = useCallback(
    async (files: File[], position: Vec3, sceneId: string, zoneId: string) => {
      if (importingCharacters.current) {
        setStatus('Espera a que termine la importación de personajes.');
        return;
      }
      importingCharacters.current = true;
      const projectId = projectRef.current.id;
      const storyVersionId = sourceRef.current.storyVersionId;
      const failures: string[] = [];
      let added = 0;
      try {
        for (const file of files) {
          try {
            if (!/\.glb$/i.test(file.name) || !file.size || file.size > 100 * 1024 * 1024) {
              throw Error('Se necesita un GLB de hasta 100 MB.');
            }
            const current = projectRef.current.scenes.find(s => s.id === sceneId);
            if (
              !activeRef.current ||
              studentRef.current ||
              projectRef.current.id !== projectId ||
              sourceRef.current.storyVersionId !== storyVersionId ||
              playbackSceneIdRef() !== sceneId ||
              current?.zoneId !== zoneId
            ) {
              throw Error('La escena cambió. Vuelve a soltar el personaje en la escena que quieres editar.');
            }
            if (current.actors.length >= 20) throw Error('La escena admite hasta 20 personajes.');
            setStatus('Importando personaje: ' + file.name + '…');
            const response = await fetch('/api/studio-characters?name=' + encodeURIComponent(file.name), {
              method: 'POST',
              body: file,
            });
            const data = await response.json();
            if (!response.ok) throw Error(data.error || 'No se pudo guardar el personaje.');
            setCharacters(old => (old.some(c => c.id === data.character.id) ? old : [...old, { id: data.character.id, label: data.character.label }]));
            setCharacterModels(old => ({ ...old, [data.character.id]: data.modelUrl }));
            if (
              !activeRef.current ||
              studentRef.current ||
              projectRef.current.id !== projectId ||
              sourceRef.current.storyVersionId !== storyVersionId ||
              playbackSceneIdRef() !== sceneId
            ) {
              throw Error('Personaje guardado en la biblioteca. La escena cambió durante la importación; añádelo desde Personajes.');
            }
            await new Promise<void>((resolve, reject) => {
              const requestId = uid();
              const timer = window.setTimeout(() => {
                characterImports.current.delete(requestId);
                reject(Error('No se pudo preparar el personaje a tiempo. Sigue guardado en la biblioteca.'));
              }, 120000);
              characterImports.current.set(requestId, {
                resolve: () => {
                  window.clearTimeout(timer);
                  resolve();
                },
                reject: error => {
                  window.clearTimeout(timer);
                  reject(error);
                },
              });
              send('REGISTER_CHARACTER', { requestId, character: data.character });
            });
            const next = cloneProjectPreservingRecordings(projectRef.current);
            const target = next.scenes.find(s => s.id === sceneId);
            if (
              !activeRef.current ||
              studentRef.current ||
              sourceRef.current.storyVersionId !== storyVersionId ||
              next.id !== projectId ||
              playbackSceneIdRef() !== sceneId ||
              target?.zoneId !== zoneId
            ) {
              throw Error('Personaje guardado en la biblioteca; añádelo a la escena elegida.');
            }
            if (target.actors.length >= 20) throw Error('La escena admite hasta 20 personajes.');
            const id = uid();
            target.actors.push({ id, characterId: data.character.id, name: data.character.label, position: [...position], rotation: 0, height: 1.72 });
            validateProject(next, sourceRef.current);
            changeRef.current(next);
            projectRef.current = next;
            setActorId(id);
            setTab('actors');
            added++;
          } catch (error) {
            failures.push(file.name + ': ' + (error instanceof Error ? error.message : 'No se pudo importar.'));
          }
        }
        setStatus(
          (added ? `${added} personaje(s) añadido(s) donde los soltaste. Guarda la historia para conservar su colocación. ` : '') +
            failures.join(' · '),
        );
      } finally {
        importingCharacters.current = false;
      }
    },
    [activeRef, studentRef, projectRef, sourceRef, playbackSceneIdRef, send, changeRef, setActorId, setTab, setStatus],
  );
  characterDrop.current = importDroppedCharacters;

  // Añade GLB a la biblioteca de personajes sin colocarlos en ninguna escena (selector de archivos o arrastre sobre «+»).
  const importLibraryCharacters = useCallback(
    async (files: File[]) => {
      if (studentRef.current) return;
      if (importingCharacters.current) {
        setStatus('Espera a que termine la importación de personajes.');
        return;
      }
      const glbs = files.filter(f => /\.glb$/i.test(f.name));
      if (!glbs.length) {
        setStatus(files.length ? 'Solo se pueden añadir archivos GLB.' : 'No se eligió ningún archivo.');
        return;
      }
      importingCharacters.current = true;
      const failures: string[] = [];
      const names: string[] = [];
      try {
        for (const file of glbs) {
          try {
            if (!file.size || file.size > 100 * 1024 * 1024) throw Error('Se necesita un GLB de hasta 100 MB.');
            setStatus('Importando personaje: ' + file.name + '…');
            const response = await fetch('/api/studio-characters?name=' + encodeURIComponent(file.name), {
              method: 'POST',
              body: file,
            });
            const data = await response.json();
            if (!response.ok) throw Error(data.error || 'No se pudo guardar el personaje.');
            setCharacters(old => (old.some(c => c.id === data.character.id) ? old : [...old, { id: data.character.id, label: data.character.label }]));
            setCharacterModels(old => ({ ...old, [data.character.id]: data.modelUrl }));
            names.push(data.character.label);
            if (connected && activeRef.current) {
              // El motor lo prepara en segundo plano: si tarda, el personaje ya está guardado en la biblioteca.
              await new Promise<void>(resolve => {
                const requestId = uid();
                const timer = window.setTimeout(() => {
                  characterImports.current.delete(requestId);
                  resolve();
                }, 120000);
                characterImports.current.set(requestId, {
                  resolve: () => {
                    window.clearTimeout(timer);
                    resolve();
                  },
                  reject: () => {
                    window.clearTimeout(timer);
                    resolve();
                  },
                });
                send('REGISTER_CHARACTER', { requestId, character: data.character });
              });
            }
          } catch (error) {
            failures.push(file.name + ': ' + (error instanceof Error ? error.message : 'No se pudo importar.'));
          }
        }
        setStatus((names.length ? `${names.join(', ')} añadido(s) a Personajes. ` : '') + failures.join(' · '));
      } finally {
        importingCharacters.current = false;
      }
    },
    [studentRef, setStatus, connected, activeRef, send],
  );

  const browseLibraryCharacters = useCallback(async () => {
    try {
      const picked = await pickCharacterFiles();
      if (picked === null) {
        libraryFileInput.current?.click();
        return;
      }
      if (picked.length) await importLibraryCharacters(picked);
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'No se pudo abrir el selector de archivos.');
    }
  }, [importLibraryCharacters, setStatus]);

  const pickCharacterFolder = useCallback(async () => {
    try {
      const name = await chooseCharacterFolder();
      if (name) {
        setCharacterFolder(name);
        setStatus('Carpeta de personajes: ' + name + '. El botón + se abrirá siempre ahí.');
      }
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'No se pudo elegir la carpeta.');
    }
  }, [setStatus]);

  return {
    characters,
    setCharacters,
    characterClips,
    setCharacterClips,
    characterModels,
    setCharacterModels,
    libraryDropHot,
    setLibraryDropHot,
    characterFolder,
    folderPicker,
    libraryFileInput,
    characterImports,
    characterDrop,
    supportsAction,
    catalogModel,
    addCharacter,
    importLibraryCharacters,
    browseLibraryCharacters,
    pickCharacterFolder,
  };
}
