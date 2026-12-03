# Mejoras Integrales de Cámara, Secuencia, Audio, Iluminación y Sincronización del Estudio

Este plan transforma el flujo de dirección del Estudio con controles interactivos de cámara tanto en la escena 3D como en la línea de tiempo, navegación compacta de pistas por desplegable y zoom en Secuencia, edición de sonido por forma de onda con envolventes de volumen, iluminación avanzada en secuencia y sincronización automática con el panel de Propiedades.

---

## Revisión del Usuario y Decisiones Críticas

> [!IMPORTANT]
> Confirma si deseas ajustar alguno de los enfoques por defecto antes de iniciar la implementación. El requisito del desplegable de pistas ya refleja tu elección explícita.

- **Navegación de pistas en Secuencia (Confirmado)**: Se añadirá un selector desplegable (`dropdown`) compacto en la cabecera de Secuencia para filtrar y cambiar al instante entre *Todas las pistas*, *Cámara*, *Audio*, *Iluminación*, *Actuación y diálogo*, o saltar a cualquier pista concreta sin agrandar la altura del panel inferior.
- **Edición de cámaras en la escena 3D (Recomendado)**: Combinaremos **Gizmo 3D interactivo (Mover X/Y/Z y Rotar)** sobre las cámaras y sus puntos de ruta en *Vista libre*, junto con **pilotaje libre** funcional y menú contextual con clic derecho para asignar movimientos y velocidad.
- **Volumen por ondas en Sonido (Recomendado)**: Cada clip de sonido mostrará su **forma de onda real decodificada** con una **curva de volumen multipunto** arrastrable (fundidos y ganancia en `%` y `dB`), preservando total retrocompatibilidad con `volume` base del modelo actual.
- **Controles de iluminación (Recomendado)**: Mantendremos las curvas de **Sol** y **Luna** ampliándolas con controles opcionales y retrocompatibles de **temperatura de color**, **ángulo solar** y **densidad de niebla**, con vista previa inmediata en el visor 3D al arrastrar.

---

## 1. Visión General y Concepto Central

- **Qué resuelve**: Hoy la dirección en el Estudio exige saltar manualmente entre pestañas de Propiedades, carece de manipulación directa de cámaras en la escena 3D de prueba y de controles de movimiento/velocidad desde la secuencia, muestra los sonidos como barras planas sin forma de onda ni envolventes, y oculta pistas cuando la secuencia crece sin ofrecer un filtro rápido.
- **Usuario objetivo**: Autores y directores de historias interactivas en 3D que coreografían planos, luz y sonido en sesiones rápidas sin querer expandir el panel inferior ni perder contexto entre el visor 3D, Secuencia y Propiedades.
- **Valor principal**: Dirección directa y sincronizada: cada gesto en el visor 3D o en la secuencia actualiza la escena en tiempo real y abre exactamente el panel de propiedades correspondiente.

---

## 2. Experiencia de Usuario y Diseño Visual

### Flujos Principales de Usuario

1. **Dirección de cámaras en escena 3D y Secuencia**:
   - En *Vista libre*, al hacer clic sobre la pirámide de una cámara o sobre un punto de su recorrido aparece el gizmo 3D con la barra superior `Mover (X/Y/Z)` (`G`) y `Rotar (X/Y/Z)` (`R`). Arrastrar actualiza la cámara en vivo y confirma un único paso de deshacer al soltar.
   - Al hacer **clic derecho** sobre una cámara en la escena o sobre un clip/pista de cámara en Secuencia, se despliega un menú contextual con: tipo de movimiento (*Fija*, *Seguir personaje*, *Camino*, *Órbita*), orientación (*Fija*, *Mirar personaje*, *Grupo*, *Punto*), inserción de *Corte ✂*, *Mezcla ⤳* o *Movimiento*, regulador rápido de **velocidad** (`0.5×`, `0.75×`, `1×`, `1.5×`, `2×`), curva de ritmo (*Lineal*, *Entra*, *Sale*, *Suave*) y accesos directos para *Mover en visor*, *Girar en visor* o *Pilotar*.
2. **Navegación compacta y Zoom en Secuencia**:
   - La barra superior de Secuencia integra: el **desplegable de filtro de pistas** (*Todas*, *Cámara*, *Audio*, *Iluminación*, *Personajes y diálogo*, o pista individual), un **control de zoom completo** (`−`, deslizador continuo, `＋`, porcentaje tabular, `Ajustar todo` y `Acercar selección`), y desplazamiento vertical fluido sincronizado entre etiquetas y carriles cuando se ven todas las pistas.
3. **Edición de sonido por ondas y duración**:
   - Los clips de la pista *Sonido* renderizan su **forma de onda real** modulada en altura por la curva de volumen. El usuario puede estirar cualquiera de los dos bordes para alargar o disminuir la duración, hacer clic en la onda para crear nodos de volumen, arrastrarlos para dibujar subidas, bajadas o fundidos, y abrir con **clic derecho** el menú de ganancia (`±3/±6 dB`), niveles rápidos, fundidos de entrada/salida (`0.5 s`, `1 s`, `2 s`), recorte, división, bucle y ajuste al cursor.
4. **Iluminación avanzada en Secuencia y Propiedades**:
   - Los clips de la pista *Luz* muestran un fondo con gradiente atmosférico real de inicio a fin, curvas de **Sol** y **Luna** arrastrables con vista previa en vivo en la escena 3D, y acceso por clic derecho y desde Propiedades a preajustes (*Amanecer*, *Día*, *Atardecer*, *Anochecer*, *Noche de luna*, *Noche cerrada*), ritmo de transición, duración, temperatura de color, ángulo solar y densidad de niebla.
5. **Sincronización bidireccional Secuencia ↔ Propiedades**:
   - Tocar un clip o la cabecera de una pista en Secuencia (o elegir una categoría dedicada en el desplegable) despliega automáticamente el panel derecho de **Propiedades** si estaba cerrado, cambia a la pestaña adecuada (*Cámara* para cámaras y movimientos, *Momento* enfocado en *Luz* o *Sonido* o *Actuación* para clips, *Escena* en su bloque de luz inicial cuando se toca la pista *Luz* vacía) y hace scroll suave hasta la sección exacta con un realce temporal limpio. Seleccionar una cámara o acción en Propiedades resalta su pista y clip en Secuencia.

### Identidad Visual y Tema

- **Dirección estética**: Continuidad fiel con la estética luminosa y editorial del Estudio actual (superficie neutra clara, precisión técnica sin ruido visual ni elementos ornamentales).
- **Paleta y contraste (regla 60-30-10)**:
  - **60 % Lienzo neutro**: `--studio-bg` (`#ffffff`) y `--studio-side` (`#fafaf9`) en paneles y carriles.
  - **30 % Superficies estructurales**: `--studio-sunk` (`#f3f3f1`), divisores de `1px` en `--studio-line` (`#e7e7e3`) y texto principal `--studio-text` (`#111110`) con secundario `--studio-text-secondary` (`#4f4f4a`) por encima de contraste 4.5:1.
  - **10 % Acentos semánticos por dominio**: Ámbar cálido (`#b86a00`) para Sol/Iluminación, Índigo-Violeta (`#5b47c2`) para Luna, Verde azulado (`#1f6f6a`) para Ondas de Audio, Azul dirección (`#1d4ed8`) para Cámara activa y controles seleccionados. Nunca se comunica estado solo por color: siempre va acompañado de etiqueta textual o icono funcional.
- **Tipografía y ritmo numérico**: Se mantiene la familia configurada del Estudio con cifras tabulares (`font-variant-numeric: tabular-nums`) en tiempos, porcentajes de zoom, decibelios (`dB`), grados, focales (`mm`) y duraciones para evitar saltos horizontales al arrastrar.
- **Ergonomía sobre el Visor 3D**: La barra del gizmo de cámara y las ayudas flotan de forma compacta en el borde superior del visor con fondos sólidos/translúcidos ligeros sin `backdrop-filter` costoso sobre WebGL, manteniendo el centro del escenario 3D 100 % despejado.
- **Feedback e interacción**: Respuesta instantánea (`≤ 16 ms` durante arrastre mediante estado de borrador local sin reconstruir toda la secuencia en cada píxel), anillos de foco visibles (`focus-visible`), controles de una sola línea sin envolturas rotas y cero indicadores parpadeantes.

---

## 3. Decisiones Clave de Producto y Compromisos

- **Preservación de la compatibilidad del modelo (Espejo 1:1)**:
  - *Enfoque elegido*: Todos los campos nuevos (envolvente multipunto en `sound`, temperatura/ángulo/niebla opcionales en `SceneLight`, ajustes de velocidad derivados de duración/rango) son **estrictamente opcionales y retrocompatibles** con la validación existente.
  - *Por qué*: Los proyectos guardados en el Estudio real siguen abriendo y guardando sin migraciones forzadas, y los cambios en archivos espejados quedan mínimos y localizados.
  - *Alternativa descartada*: Rediseñar el esquema de cues de raíz, lo que rompería la compatibilidad con el repositorio principal.
- **Cálculo y caché de formas de onda de audio**:
  - *Enfoque elegido*: Decodificar cada URL de audio una única vez con `AudioContext.decodeAudioData` y almacenar un arreglo ligero de picos normalizados en memoria; mientras carga o si una URL externa bloquea CORS, generar una envolvente visual determinista de respaldo para no mostrar cajas vacías.
  - *Por qué*: Evita bloqueos del hilo principal, cero re-decodificaciones al hacer zoom y respuesta inmediata a 60 FPS.
- **Rendimiento 3D y control de cámara en el visor**:
  - *Enfoque elegido*: Mantener un único `WebGLRenderer` y renderizado bajo demanda (solo al interactuar, cambiar tiempo o arrastrar gizmo/curvas), reutilizando vectores/matrices preasignados y `TransformControls` desacoplado de `OrbitControls` durante el arrastre.
  - *Por qué*: Garantiza fluidez a 60 FPS en equipos de gama media sin consumo de GPU en reposo ni conflictos entre órbita libre y edición de cámaras.

---

## 4. Arquitectura Técnica y Estrategia de Datos *(Referencia Técnica)*

### Diagrama de Arquitectura y Flujo de Sincronización

```
┌────────────────────────────────────────────────────────────────────────────┐
│                           ORQUESTADOR DEL ESTUDIO                          │
│  Estado del proyecto · Historial (Deshacer/Rehacer) · Sincronización UI    │
│  selectedCueId · selectedCameraId · activeInspectorSection · activeTab     │
└───────────────┬─────────────────────────────┬──────────────────────────────┘
                │                             │
                ▼                             ▼
┌──────────────────────────────┐   ┌─────────────────────────────────────────┐
│     VISOR 3D Y PUENTE        │   │       PANEL DE PROPIEDADES (DERECHA)    │
│ • Visor WebGL + OrbitControls│   │ • Pestaña Cámara (rigs + movimiento +   │
│ • TransformControls (Mover/  │◄──┤   velocidad + botón Mover/Girar/Pilotar)│
│   Rotar cámaras y puntos)    │   │ • Pestaña Momento (Luz, Sonido+onda,    │
│ • Pilotaje libre + Raycast   │   │   Cámara, Actuación, Diálogo)           │
│ • Menú contextual 3D cámara  │   │ • Pestaña Escena (Luz inicial avanzada) │
│ • Iluminación dinámica (Sol, │   │ • Auto-apertura y scroll a sección      │
│   Luna, Temp, Ángulo, Niebla)│   └───────────────────▲─────────────────────┘
└───────────────▲──────────────┘                       │
                │ Vista previa en vivo                 │ Sincronización
                │ (cámara, gizmo, luz)                 │ bidireccional
┌───────────────┴──────────────────────────────────────┴─────────────────────┐
│                         SECUENCIA PRO (PANEL INFERIOR)                     │
│  Barra compacta: [Dropdown Pistas ▾] [− ━━●━━ ＋ 100% | Ajustar | Enfocar] │
├────────────────────────────────────────────────────────────────────────────┤
│  • Pistas Cámara y Subpistas: clip con tipo, velocidad y clic derecho      │
│  • Pista Sonido: onda real + curva multipunto + bordes duración + menú     │
│  • Pista Galope: onda + envolvente + estiramiento de bordes + menú         │
│  • Pista Luz: gradiente atmosférico + curvas Sol/Luna + menú avanzado      │
│  • Motor de Audio WebAudio: GainNode guiado por envolvente en tiempo real  │
└────────────────────────────────────────────────────────────────────────────┘
```

### Modelo de Datos y Estado

- **Cámara (`CameraRig`, `cameraSwitch`, `cameraMove`, `camera`)**: Se utilizan los tipos existentes de cuerpo (`static`, `follow`, `path`, `orbit`), orientación (`fixed`, `actor`, `group`, `point`), transiciones (`cut`, `blend` lineal/arco) y ritmo (`linear`, `easeIn`, `easeOut`, `easeInOut`). La regulación de velocidad en secuencia opera de forma determinista sobre la duración del clip/transición y el rango `from → to`, preservando compatibilidad total.
- **Sonido (`sound` cue)**: Conserva `volume` (`0–1`) como ganancia base y admite opcionalmente `volumeEnvelope?: { at: number; volume: number }[]` (misma estructura normalizada que la envolvente de galope, acotada en `0–1.5` de ganancia relativa), evaluada en tiempo real por el motor de audio mediante `GainNode`.
- **Iluminación (`SceneLight`)**: Conserva `sol` (`0–1.5`) y `luna` (`0–1.5`) e incorpora parámetros opcionales interpolados en `sampleLight`: `temperatura` (`-1` frío a `+1` cálido), `anguloSol` (azimut en grados) y `niebla` (`0–1` densidad de bruma).
- **Estado de sincronización de interfaz**: Estado ligero de navegación (`selectedCameraId`, `inspectorFocus: 'light' | 'sound' | 'camera' | 'actor' | 'dialogue' | null`, `trackFilter`) que enlaza sin re-renders innecesarios los clics de Secuencia, el visor 3D y las secciones de Propiedades.

### Mapeo de Componentes Interactivos y Manejadores

- **Dropdown de pistas y barra de Zoom en Secuencia**: Filtra las filas visibles en el editor de línea de tiempo sin alterar la altura del dock; al seleccionar una categoría única (*Iluminación*, *Audio*, *Cámara*) opcionalmente sincroniza el foco en Propiedades; el deslizador y los botones `− / ＋ / Ajustar / Enfocar` recalculan `scaleWidth` y desplazan el scroll horizontal al rango objetivo.
- **Carril y menú de Cámara en Secuencia + Visor 3D**: Cada acción del menú contextual (cambiar tipo de movimiento, cambiar orientación, aplicar multiplicador de velocidad `0.5×–2×`, elegir curva, insertar corte/mezcla/movimiento, abrir gizmo Mover/Rotar o Pilotar) muta el proyecto vía `change`/`edit` con registro en historial de deshacer y actualiza `Visor3D` al instante.
- **Manipulador 3D de cámaras (`TransformControls`) y pilotaje**: Seleccionar una cámara o punto de camino en Vista Libre activa el gizmo; arrastrar en modo `translate` mueve la posición (desplazando también el objetivo o solo el punto según corresponda) y en modo `rotate` gira la dirección de mira (`target`) alrededor de la cámara; soltar guarda el cambio en el proyecto y deshabilita/rehabilita `OrbitControls` limpiamente.
- **Carril de Sonido por ondas (`SoundLane`) y motor WebAudio**: Decodifica y cachea picos, permite insertar/arrastrar/eliminar nodos de la curva con puntero y teclado, redimensionar la duración desde ambos extremos del clip y reproducir la ganancia interpolada cuadro a cuadro con `GainNode` (con respaldo limpio si el navegador bloquea el contexto de audio).
- **Carril de Luz (`LightLane`) e inspector sincronizado**: Arrastrar los manejadores de Sol/Luna o ajustar Temperatura/Ángulo/Niebla actualiza una vista previa en vivo en `Visor3D` antes de confirmar al soltar; hacer clic en cualquier clip o cabecera de pista llama al sincronizador central que abre el panel derecho, activa la pestaña correspondiente y desplaza el scroll a la tarjeta editada.
