# Estudio SpanStories · banco de trabajo (para personas e IA)

Réplica **funcional** del Estudio real (`?modo=estudio`, espacio «Historia») que corre en un solo `index.html`, sin Next ni servidor de la app,
con una **escena de prueba** (colinas, árboles y figuras de caja: Don Quijote + Rocinante, cámaras con nombre, luz, sonido y galope).
Sirve para que varias IA modifiquen paneles y comportamiento aquí y luego **se lleven los cambios archivo por archivo al repo real**.

## Qué es real y qué es simulado
| Parte | Origen |
| --- | --- |
| Barra, panel izquierdo, Propiedades, dock, modales, hooks de documento/reproducción/comandos/atajos (`StoryStudio.tsx` y todo `components/world-lexicon/studio/**`, `features/story-studio/**`) | **Código real del repo** (`../..` = raíz del proyecto), compilado tal cual |
| `fuente/components/world-lexicon/studio/secuencia-pro/**`, `fuente/features/story-studio/secuencia-pro.ts` | Código **nuevo** que aún no está en el repo (Secuencia Pro). Es lo que se mejora y se lleva al Estudio |
| `fuente/artefacto/simulados/useStudioEngineBridge.ts` | SUSTITUYE al puente con el motor: responde a PICK/CAPTURE/FOCUS con la escena de prueba (`fuente/artefacto/visor3d.ts`) |
| `fuente/artefacto/simulados/useStoryPersistence.ts` | SUSTITUYE al guardado en disco: localStorage + «Exportar proyecto» (baja un `historia.json` real) |
| `fuente/artefacto/simulados/useStudioWorkshops.ts`, `StudioWorkshop.tsx` | Vacíos: los Talleres no van aquí |
| `fuente/artefacto/simulados/StudioTimelineSwitch.tsx` | Conmutador Secuencia ↔ Secuencia Pro (botón arriba a la derecha de la línea de tiempo) |
| `index.html` + `estudio-css/*.css` | HTML literal y CSS real copiados del DOM vivo de `localhost:3000` (cabecera, huecos del `WorkspaceManager`) |
| `fuente/artefacto/main.tsx` | Arnés: monta `StoryStudio` real en los huecos y hace lo que hace `WorkspaceManager` (anchos, motor siguiendo el visor) |

**Regla de oro:** no edites los simulados para «arreglar» algo del Estudio. Si algo del Estudio real falla aquí, corrígelo en el archivo REAL
(`components/world-lexicon/studio/...`, `features/story-studio/...`) y se compila con el cambio. Los simulados solo imitan al motor y al disco.

## Cómo trabajar
1. `node build.mjs` (desde esta carpeta; usa esbuild del Taller: `Estudio/Talleres/taller-animacion/node_modules`) → regenera `app.js` y `app.css`.
2. Sirve la carpeta (`python -m http.server 8903`) y abre `index.html` a **1440×900**.
3. Cambios de UI/comportamiento: edita los `.tsx`/`.ts` reales; cambios nuevos que no existen en el repo van en `fuente/` con la **misma ruta** que tendrán en el repo.
4. Pruebas: la historia se guarda en localStorage (`estudio-banco.artefacto.v1`). Menú Archivo → Restablecer vuelve a la semilla (`fuente/artefacto/proyecto.json`).
5. Para llevar el trabajo al repo: copia cada archivo de `fuente/components/**` y `fuente/features/**` a la misma ruta bajo la raíz del proyecto
   (los archivos del repo ya compilados desde `../..` no se copian: ya están allí). Antes de tocar el Estudio real lee `docs/architecture/CONSERVACION-TRABAJO.md`
   y al terminar ejecuta `npm run verify:conservacion -- --tipos`.

## Límites conocidos (no son bugs)
- La escena 3D es de prueba (no es Colina Esmeralda real): sin hierba, sin colisiones, sin mapa léxico, sin Talleres, sin guardado en disco.
- Clic en el suelo (colocar personaje, caminos, destino) y «Capturar plano» funcionan contra esta escena.
- Si el Estudio real cambia su cabecera o los huecos del workspace, hay que volver a copiar `index.html`/`estudio-css` del DOM vivo.
