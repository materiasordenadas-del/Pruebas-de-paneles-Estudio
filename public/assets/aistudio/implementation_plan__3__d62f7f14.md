# SpanStories Story Studio — Interfaz Blanca Ordenada y Dirección Avanzada de Escenas 3D

Mejora integral de la organización visual y las herramientas de dirección de **Story Studio**, conservando estrictamente la **interfaz blanca y luminosa** propia de SpanStories e incorporando un flujo de paneles claro, predecible y capacidades avanzadas de edición 3D inspiradas en **Unity, Unreal Engine y Godot**.

---

## Decisiones Confirmadas y Revisión del Usuario

> [!IMPORTANT]
> Plan actualizado según tu indicación: **la interfaz se mantiene blanca** (paleta clara, limpia y editorial-técnica en todo el Estudio, sin cambiar a tema oscuro). Puedes aprobar el plan o pedir cualquier otro ajuste antes de pasar a la implementación.

- **Identidad visual blanca preservada**: Se mantiene el fondo blanco puro (`#ffffff`) y superficies neutras muy suaves (`#fafaf9` / `#f4f4f1`) con separadores finos de 1px (`#e5e5e0`), texto de alta legibilidad (`#141413`) y acentos sobrios (azul director `#2563eb` para selección activa, rojo/verde/azul en ejes X/Y/Z y ámbar `#d97706` para avisos/pilotaje).
- **Paneles ordenados y bien distribuidos**: Se añade una **Jerarquía de Escena (Outliner)** en el panel izquierdo, se limpia y estructura el **Inspector derecho en componentes colapsables**, y se agregan **Presets de espacio de trabajo** (*Dirección*, *Cinematografía*, *Montaje*, *Enfoque*) con persistencia de anchos y alturas.
- **Opciones avanzadas de dirección 3D (Unity / Unreal / Godot)**: Manipulación directa 3D con gizmos (`Q` Seleccionar, `W` Mover, `E` Rotar) tanto para **personajes** como para **cámaras y waypoints**, selector **Mundo / Local**, **Snap** configurable, encuadre rápido (`F`), vistas rápidas (Superior, Frontal, Lateral), guías cinematográficas (rejilla 3D, regla de tercios, máscara 2.39:1 / 16:9, zonas seguras) y **Paleta de Comandos (`Ctrl+K`)**.
- **Compatibilidad modular con el espejo real**: Los componentes nuevos viven en módulos encapsulados y los ajustes sobre archivos existentes son limpios y localizados para integrarlos sin fricción en el repositorio real.

---

## 1. Visión General y Concepto Central

- **Qué ofrece**: Convierte **Story Studio** en un entorno de dirección 3D blanco, sereno y altamente estructurado. Elimina la dispersión de controles y ofrece al director una jerarquía completa de la escena, herramientas de transformación 3D en el visor, un inspector por componentes con precisión numérica arrastrable y atajos rápidos de motor 3D.
- **Público objetivo**: Directores de historias interactivas, guionistas visuales y artistas técnicos que montan escenas 3D, encuadres, iluminación y secuencias en SpanStories.
- **Valor principal**: Interfaz mucho más fácil de seguir a primera vista (menos ruido vertical, cero controles repetidos entre pestañas, paneles claramente jerarquizados) y control directo sobre actores, cámaras y ritmo cinematográfico.

---

## 2. Experiencia de Usuario y Diseño Visual

### Flujos Principales del Director

1. **Jerarquía de Escena (Outliner) en el Panel Izquierdo**:
   - Se incorpora **Escena (Outliner)** como pestaña principal del rail izquierdo junto a *Historia*, *Recursos*, *Acciones* y *Diálogo*.
   - Presenta un árbol limpio, claro y filtrable con todos los elementos activos de la escena: **Personajes** (mostrando monturas anidadas, p. ej. Rocinante → Don Quijote), **Cámaras y Rigs** (indicando cámara activa y tipo de movimiento), **Iluminación y Atmósfera**, y **Clips del Momento**.
   - Cada elemento permite en un clic: seleccionar y abrir su inspector exacto, **Enfocar (`F`)** en el visor 3D, **Pilotar** (en cámaras) o **Añadir** nuevos actores/cámaras desde la cabecera de cada grupo.
2. **Barra de Dirección 3D Ordenada sobre el Visor**:
   - Se reemplaza el agrupamiento desordenado actual del visor por una barra superior limpia en tonos blancos sobre superficie sólida (`rgba(255, 255, 255, 0.96)`, sin `backdrop-filter` sobre WebGL) organizada en tres bloques claros:
     - **Izquierda — Transformación 3D**: `Q` Seleccionar · `W` Mover · `E` Rotar · `Mundo / Local` · `Snap` (`0.5 m / 15°`).
     - **Centro — Cámara y Encuadre**: Selector de cámara activa / Vista libre · `Fijar cámara` · `PiP estudiante` · `Capturar plano`.
     - **Derecha — Vistas y Guías**: Menú ordenado con vistas rápidas (*Perspectiva*, *Superior*, *Frontal*, *Lateral*, *Encuadrar F*), guías visuales (*Rejilla 3D*, *Regla de tercios*, *Máscara 2.39:1 / 16:9*, *Zonas seguras*) y opción de *Métricas reales de render*.
   - Clic directo sobre un personaje o una cámara en el visor 3D activa un aro limpio de selección en el suelo, acopla el gizmo `TransformControls` y sincroniza el Inspector.
3. **Inspector Derecho Modular y Fácil de Seguir**:
   - Se elimina la cabecera repetitiva («Escenario de esta escena / Taller / Ver escenario») que aparecía duplicada en todas las pestañas; se mueve exclusivamente a la pestaña **Escena** (y queda siempre a mano desde la barra superior y `Ctrl+K`), recuperando ~150 px de espacio útil inmediato.
   - Cabecera contextual limpia con **miga de pan** (p. ej. `Escena 01 › Personajes › Don Quijote`) y un buscador rápido para filtrar secciones del inspector.
   - Propiedades agrupadas en **componentes colapsables** bien separados con líneas finas de 1px: *Transformación*, *Colocación y Montura*, *Encuadre Rápido*, *Vida y Comportamiento*, *Objetos Vinculados*, *Clip de Cámara*, *Lente y Rig*, *Iluminación y Sol/Luna*.
   - **Campos vectoriales X / Y / Z con arrastre (*scrubbing*)**: Entradas blancas limpias con pestaña de color por eje (**Rojo X**, **Verde Y**, **Azul Z**); arrastrar horizontalmente sobre la letra ajusta el valor en vivo (`Shift` precisión fina `0.01`, normal `0.1`, `Alt` paso `1.0`) y hacer clic permite escribir el número exacto.
4. **Presets de Espacio de Trabajo y Paleta de Comandos (`Ctrl+K`)**:
   - Selector limpio de **Espacios** en la barra superior / menú de paneles: **Dirección** (distribución equilibrada), **Cinematografía** (visor amplio + inspector de cámara + dock compacto), **Montaje** (Secuencia Pro ampliada) y **Enfoque** (visor completo).
   - **Paleta de Comandos (`Ctrl+K`)**: Modal blanco limpio y veloz para saltar a cualquier actor, cámara o secuencia, alternar herramientas de gizmo, activar guías o insertar acciones en el cabezal.

### Identidad Visual y Tema (Blanco Limpio y Técnico)

- **Dirección estética**: Minimalismo técnico luminoso (estética de estudio editorial y herramienta CAD/3D en blanco puro), donde el marco neutro resalta el color y la luz atmosférica de la escena 3D.
- **Paleta 60-30-10 (100 % Interfaz Blanca)**:
  - **60 % Lienzo blanco dominante**: `--studio-bg: #ffffff` en inspector, tarjetas de propiedades, entradas y barras principales.
  - **30 % Superficies estructurales neutras**: `--studio-side: #fafaf9` en docks laterales, `--studio-sunk: #f3f3f0` en segmentos/controles agrupados, `--studio-hover: #ecece8` en hover y divisores hairline de 1px (`--studio-line: #e5e5e0`, `--studio-line-strong: #d4d4ce`).
  - **10 % Acento focal**: Azul director (`--studio-accent: #2563eb` con tinte suave `#eff6ff`) estrictamente en elemento seleccionado, pestaña/herramienta activa y foco de teclado; ámbar (`#d97706`) para avisos y pilotaje; verde (`#16a34a`) para conexión activa.
  - **Ejes espaciales X / Y / Z**: Rojo (`#dc2626`), Verde (`#16a34a`), Azul (`#2563eb`) solo como micro-indicadores de eje en campos de transformación.
- **Tipografía y jerarquía**:
  - Interfaz y títulos: **`Plus Jakarta Sans`** (pesos 500 y 600, limpia y geométrica, sin encabezados en mayúsculas ni prefijos mecánicos).
  - Valores numéricos, coordenadas, FOV, tiempo y atajos: **`JetBrains Mono`** con **`font-variant-numeric: tabular-nums`** para alineación vertical sin vibraciones.
- **Reglas de claridad y orden**:
  - Cero píldoras decorativas en metadatos (texto limpio con separadores `·`).
  - Cero tarjetas dentro de tarjetas: una sola elevación plana con divisores de 1px y aire consistente entre secciones.
  - Controles de una sola línea (`whitespace-nowrap shrink-0`), transiciones rápidas ($\le 180\text{ms}$) y sin `backdrop-filter` sobre el lienzo WebGL.

---

## 3. Decisiones Clave de Producto y Trade-Offs

- **Decisión 1: Mantener la interfaz estrictamente blanca con contraste refinado**
  - *Enfoque elegido*: Unificar todos los paneles, modales, controles del visor y *Secuencia Pro* sobre tokens claros de alto contraste (`#ffffff` / `#fafaf9` / `#141413`), añadiendo el azul director `#2563eb` para hacer inconfundibles las selecciones activas.
  - *Por qué*: Respeta tu preferencia explícita y la identidad visual de SpanStories, a la vez que mejora notablemente la legibilidad y separación entre paneles frente al estado actual donde varios controles se confundían entre gris y negro.
  - *Alternativas descartadas*: Introducir un tema oscuro por defecto.

- **Decisión 2: Jerarquía de Escena (Outliner) integrada en el panel izquierdo**
  - *Enfoque elegido*: Añadir **Escena** como primera vista del rail izquierdo sin eliminar *Historia*, *Recursos*, *Acciones* ni *Diálogo*.
  - *Por qué*: Brinda la orientación espacial inmediata típica de Unity/Godot/Unreal manteniendo la estructura de 4 áreas sin estrechar el visor 3D.
  - *Alternativas descartadas*: Abrir una segunda columna fija adicional a la izquierda.

- **Decisión 3: Manipulador 3D unificado para Actores y Cámaras**
  - *Enfoque elegido*: Extender `TransformControls` en el visor para editar **Personajes** (posición sobre el suelo y rotación Y), **Cámaras** (posición y orientación) y **Waypoints** (posición), con espacio `Mundo/Local` y `Snap`.
  - *Por qué*: Permite dirigir físicamente toda la escena desde el visor 3D manteniendo un único manipulador sin conflictos con `OrbitControls`.

- **Decisión 4: Inspector limpio sin duplicación de cabecera**
  - *Enfoque elegido*: Mover el bloque de escenario y enlaces al Taller únicamente a la pestaña **Escena** y estructurar cada inspector con secciones colapsables reutilizables (`InspectorSection`) y campos vectoriales con arrastre.
  - *Por qué*: Aporta orden inmediato, evita scroll innecesario y hace mucho más intuitivo encontrar cada propiedad.

---

## 4. Arquitectura Técnica y Estrategia de Datos *(Referencia Técnica)*

### Diagrama de Arquitectura y Distribución de Paneles

```
┌──────────────────────────────────────────────────────────────────────────────┐
│                Barra Superior Blanca (CreationShell + Toolbar)               │
│  [SpanStories]  [Espacios]  [Presets: Dirección|Cine|Montaje|Enfoque]        │
│  [Buscar Ctrl+K]  [Archivo]  [Deshacer/Rehacer]  [Guion]  [Guardar|Publicar] │
└───────────────────────────────────────┬──────────────────────────────────────┘
                                        │
┌──────────────────┬────────────────────┴────────────────────┬─────────────────┐
│ Panel Izquierdo  │            Visor 3D Central             │  Panel Derecho  │
│ (Blanco / #faf9) │                                         │  (Blanco #fff)  │
│                  │ ┌─────────────────────────────────────┐ │                 │
│ • Escena         │ │ [Q|W|E] [Mundo/Local] [Snap]        │ │ Miga de pan:    │
│   (Outliner) ────┼─┼─▶ Selección · Foco (F) · Pilotaje   │ │ Escena › Objeto │
│   - Personajes   │ │ [Cámara|Libre] [Fijar] [PiP] [Guías]│ │ [Filtrar...]    │
│   - Cámaras      │ └─────────────────────────────────────┘ │                 │
│   - Iluminación  │       ┌─────────────────────────┐       │ Pestañas:       │
│   - Clips        │       │   Motor WebGL (Visor3D) │       │ Escena|Momento| │
│                  │       │  • Raycast Actores/Cams │       │ Cámara|Actores| │
│ • Historia       │       │  • TransformControls    │       │ Interac.|Vida   │
│ • Recursos       │       │  • Aro selección + Grid │       │                 │
│ • Acciones       │       │  • Guías 2D (Tercios /  │       │ Componentes     │
│ • Diálogo        │       │    2.39:1 / Safe Zones) │       │ Colapsables:    │
│                  │       │  • PiP Scissor Viewport │       │ ▾ Transformación│
│                  │       └─────────────────────────┘       │   [X][Y][Z]     │
│                  │  [ Transporte: |◀ ▶ 0.0s / 12.0s ]      │ ▾ Encuadre      │
└──────────────────┴────────────────────┬────────────────────┴─────────────────┘
                                        │
┌───────────────────────────────────────┴──────────────────────────────────────┐
│                   Dock Inferior (Secuencia Pro / Dirección)                  │
│  [Secuencia | Dirección] · Escena / Momento · [Imán] [Zoom] [Pistas ▾]       │
│  [Tira de Historia] + [Línea de Tiempo Multipista / Storyboard / Flujo]      │
└──────────────────────────────────────────────────────────────────────────────┘
                                        │
┌───────────────────────────────────────┴──────────────────────────────────────┐
│                   Overlay Global: Paleta de Comandos (Ctrl+K)                │
│     Búsqueda rápida → Actores · Cámaras · Escenas · Herramientas · Presets   │
└──────────────────────────────────────────────────────────────────────────────┘
```

### Modelo de Datos y Estado

- **Documento del Proyecto (`useStoryDocument`)**: Fuente única de verdad sin cambios en el esquema de guardado (`StudioProject`). Los cambios desde el gizmo 3D (actores o cámaras) y los campos arrastrables X/Y/Z confirman mediante `edit` / `change`, manteniendo Undo/Redo y compatibilidad 1:1 con el repositorio real.
- **Preferencias de Espacio y Dirección (no ensucian el documento)**:
  - `workspacePreset`: `'director' | 'cinematography' | 'editing' | 'focus'`.
  - `gizmoTool`: `'select' | 'translate' | 'rotate'`, `gizmoSpace`: `'world' | 'local'`, `snapEnabled`: `boolean`.
  - `viewportGuides`: `{ grid: boolean, ruleOfThirds: boolean, aspectMask: 'none' | '16:9' | '2.39:1', safeZones: boolean, stats: boolean }`.
  - `commandPaletteOpen`: estado del modal `Ctrl+K`.

### Mapeo de Interacciones y Manejadores

- **Outliner (Jerarquía de Escena)**:
  - Seleccionar actor → fija `actorId`, abre pestaña `Personajes`, muestra aro de selección en el visor 3D y acopla el gizmo si el modo es `W`/`E`.
  - Botón «Enfocar» o doble clic (`F`) → activa Vista libre y desplaza suavemente la cámara hacia el actor o rig seleccionado.
  - Seleccionar cámara → fija `selectedCameraId`, abre pestaña `Cámara` y resalta frustum en 3D; botón «Pilotar» activa navegación WASD/QE + órbita.
  - Búsqueda en tiempo real → filtra actores, cámaras y clips con estado vacío claro.
- **Barra 3D del Visor y Manipulador**:
  - `Q / W / E` (clic o teclado fuera de inputs/pilotaje) → cambia entre selección, traslación y rotación en `TransformControls`.
  - `Mundo / Local` → actualiza `TransformControls.setSpace`.
  - `Snap` → configura `setTranslationSnap(0.5)` y `setRotationSnap(Math.PI / 12)`.
  - Vistas rápidas (`Perspectiva`, `Superior`, `Frontal`, `Lateral`, `Encuadrar F`) → animan la cámara libre con amortiguación exponencial (`THREE.MathUtils.damp`), cancelable al instante al arrastrar con el ratón.
  - Menú de Guías → activa `GridHelper`, regla de tercios SVG, máscara cinematográfica 2.39:1 / 16:9, zonas seguras y panel opcional con datos reales de `renderer.info.render`.
- **Inspector Modular (`InspectorSection` + `ScrubNumberInput` + `Vec3Field`)**:
  - Secciones colapsables con estado persistente y encabezados claros en blanco/gris muy suave.
  - Arrastrar sobre la insignia `X` / `Y` / `Z` modifica el valor continuamente y actualiza el visor 3D al instante; al soltar confirma en el historial.
- **Paleta de Comandos (`Ctrl+K`)**:
  - Navegación con flechas `↑/↓`, `Enter` y `Esc` sobre entidades de la escena, herramientas 3D y presets de paneles.

### Rendimiento 3D y Ciclo de Vida WebGL

- **Un único `WebGLRenderer` eficiente**: Reutilización de geometrías/materiales para el aro de selección y la rejilla (`GridHelper`), cero asignaciones dentro del bucle de render (vectores y cuaterniones reutilizados) y limpieza completa en `dispose()`.
- **Render bajo demanda**: Se preserva el renderizado coalescente con soporte para WebGL por software, ejecutando frames intermedios solo durante transiciones suaves de encuadre o pilotaje activo.
