# Banco de trabajo del Estudio (SpanStories)

Este repo es un **espejo 1:1** del código real del Estudio, corriendo sobre la escena de prueba (Don Quijote · Colina Esmeralda).
Sirve para que personas e IAs prueben cambios del Estudio y luego los lleven al repo real **sin incompatibilidades**.

## Regla de oro: los archivos reales no se tocan aquí de forma distinta a como se tocarán en el real
Cada archivo fuera de `banco/` tiene **la misma ruta y los mismos bytes** que en el repo real (`ESPEJO.json` guarda su sha256).
Para llevar un cambio al real basta copiar ese archivo a la misma ruta.

| Qué | Dónde | Estado |
|---|---|---|
| Código real del Estudio (163 archivos: `components/`, `features/`, `lib/`, `shared/`, `SpanStories-Ciudades/…`) | mismas rutas que el real | idéntico al real (`ESPEJO.json → archivos_reales`) |
| **Secuencia Pro** (carriles de sonido y luz) | `components/world-lexicon/studio/secuencia-pro/*`, `features/story-studio/secuencia-pro.ts` | **nuevo**: aún no existe en el real (`ESPEJO.json → archivos_nuevos`) |
| Simulacros (motor 3D, guardado, talleres) y escena de prueba | `banco/artefacto/` | solo del banco: **no se lleva al real** |
| Compilado | `app.js`, `app.css`, `index.html`, `estudio-css/`, `audio/`, `media/` (raíz) | solo del banco |

Los 5 módulos reales que dependen del motor 3D o del disco (`useStudioEngineBridge`, `useStoryPersistence`, `useStudioWorkshops`, `StudioWorkshop`, y el conmutador de `StudioTimeline`) **no se espejan**: `banco/build.mjs` los sustituye por `banco/artefacto/simulados/*`.

## Usar
```
npm install
npm run build      # compila banco/artefacto/main.tsx → app.js + app.css
npm run serve      # http://localhost:8903/  (abrir a 1440×900)
```

## Antes de integrar al real (evita incompatibilidades)
```
node banco/verificar-espejo.mjs "<ruta al repo real>"
```
Dice, archivo por archivo: `CAMBIADO EN EL REAL` (el real avanzó desde el espejo: re-espejar antes de seguir), `MODIFICADO EN EL BANCO` (alguien editó un archivo real aquí: llévalo como cambio explícito) y cuáles archivos `nuevo (a integrar)` siguen sin existir en el real.

- Si modificas un archivo real aquí, hazlo **mínimo y localizado**; lista en tu mensaje qué rutas tocaste.
- No añadas dependencias ni cambies rutas. Los archivos propios del banco viven solo en `banco/` y la raíz compilada.
- En el real, antes de tocar el Estudio lee `docs/architecture/CONSERVACION-TRABAJO.md` y al terminar ejecuta `npm run verify:conservacion -- --tipos`.

## Limitaciones conocidas (lo que NO es el motor real)
Vista 3D de prueba con `OrbitControls` simple; «Capturar plano», selección de suelo y trazado de caminos leen esa vista; revisión de paredes, «Ver desde aquí», grabación de vida, talleres y guardado en disco no existen (mensaje «solo en el Estudio real»). Una sola zona: `colina-esmeralda`.
Origen del espejo: working tree de `D:\Español\Generador,visor, estudio` sobre el commit base indicado en `ESPEJO.json`.
