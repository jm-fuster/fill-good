# Fill Good · Design System en Figma

Archivo: «Fill Good · Design System», key `KIBYRhH4Fq2gWhklVfYn6g`. Aquí están los scripts que llevan a Figma lo que sale del código y los que comprueban que siguen iguales.

Desde el 26-dic-2026 el archivo tiene la identidad nueva. El de antes está en su historial de versiones, con el nombre «Antes de Nivel · 26-dic-2026», y los scripts que lo montaban, en el historial de este repo.

**En el archivo no se escribe «Nivel».** Así llamamos nosotros a la identidad, y quien lo abre no lo conoce. Lo que en el código empieza por `n-` está allí en la carpeta `brand/` (`--n-ink` es `brand/ink`), y `NivelJar` y `NivelCount` son `Jar` y `Count`.

## Qué hay en el archivo

| Página | Qué tiene |
|---|---|
| Portada, Empieza aquí, Changelog | Para orientarse. |
| ◆ FUNDAMENTOS, de 00 a 07 | Marca, color, tipografía, espacio y formas, elevación y foco, movimiento, iconos y layout. |
| ◆ COMPONENTES, de 01 a 06 | 45 componentes, con el nombre que tienen en el código. |
| ◆ PATRONES | 50 piezas de las features (la fila de la lista, el plato del menú, la línea de un ticket…), con nombre en español. |
| ◆ PANTALLAS | 136 pantallas en 13 secciones: 101 de móvil, 27 de escritorio y 8 en oscuro. Cada una lleva su identificador en `pluginData`, con la clave `pantalla`. |
| Playground, Propuestas | Para probar. |
| Archivo | Lo que ya no vale y dos secciones de otro proyecto que no hay que tocar. |

**Lo que sale del código se regenera y no se toca a mano:** las variables de color, las formas y medidas, los estilos de texto, los iconos de Lucide y los dibujos de producto. **Los componentes, los patrones y las pantallas no**: se montaron una vez leyendo la app en marcha, elemento a elemento, y desde ahí se editan en Figma como cualquier archivo. Si cambia la app, hay que cambiarlos.

## Los scripts

| Ruta | Qué hace |
|---|---|
| `gen-tokens.mjs` | Lee `globals.css` y `nivel.css`, pasa los colores de oklch a sRGB (avisa si alguno se sale de gama) y escribe `data/tokens.json`. |
| `gen-icons.mjs` | Los iconos de Lucide que la app importa de verdad, contra el `lucide-react` instalado. Si dos nombres dan el mismo dibujo los funde y los lista en `aliasesMerged`, que tiene que salir vacío: el lint rechaza los alias (`fillgood/lucide-nombres-canonicos`). |
| `gen-drawings.mjs` | Los dibujos de producto, de los SVG de `assets/nivel`. |
| `text-styles.mjs` | La tabla de los estilos de texto. Es el sitio donde se cambian. |
| `serve.mjs`, `run.mjs` | El servidor local y el que lanza cosas dentro de Figma. |
| `plugin/worker.js` | Se queda dentro de Figma esperando encargos. |
| `plugin/ds-lib.js` | Ayudas compartidas. `run.mjs` la pone delante de cada script. |
| `plugin/sync-tokens.js` | Lleva a Figma las variables. |
| `plugin/sync-text-styles.js` | Lleva los estilos de texto. |
| `plugin/sync-lucide.js`, `plugin/build-drawings.js` | Llevan los iconos y los dibujos. Actualizan los que hay sin cambiarles el id, así que las copias no se rompen. |
| `plugin/verify-colors.js` | Compara las variables con el código. No escribe. |
| `plugin/contrast.js` | Busca textos y dibujos que no se leen sobre su fondo, en claro o en oscuro. También por secciones, con `s`. No escribe. |
| `plugin/audit.js` | Busca copias sin componente, colores escritos a mano, colores enlazados que se siguen viendo como antes de enlazarlos, textos sin estilo y capas sin nombre. No escribe. |
| `analysis/*.mjs` | Tres análisis del código que sostienen decisiones del archivo: qué clases se usan, qué colores se salen de sRGB y para qué sirve cada token. |

`data/` no se versiona: sale de `npm run figma:datos`.

## Cómo se usa

Hace falta Figma Desktop con el archivo abierto y el plugin **Desktop Bridge** de figma-console en marcha.

1. `npm run figma:datos`
2. `npm run figma:serve`, y dejarlo corriendo. Dice en qué dirección ha quedado: la 9232 o, si está cogida, la 80.
3. Desde Claude Code, una vez por sesión, `figma_execute` con esto:

```js
const base = 'http://localhost:9232/'; // la que haya dicho figma:serve
const src = await (await fetch(base + 'plugin/worker.js?t=' + Date.now())).text();
const AsyncFn = Object.getPrototypeOf(async function () {}).constructor;
return await new AsyncFn('figma', 'ARGS', src)(figma, { base });
```

4. Y ya desde la terminal: `npm run figma:run -- verify-colors.js`.

**Después de cambiar un color, una forma o la letra:** `figma:datos`, `sync-tokens.js '{"dry":true}'` para ver qué cambiaría, `sync-tokens.js` y `verify-colors.js`, que tiene que dar cero diferencias. Todo lo demás está enlazado a esas variables y cambia solo. Pasa también `contrast.js` con `{"modo":"Dark"}` y con `{"modo":"Light"}`.

**Después de añadir un icono o un dibujo:** `figma:datos` y `sync-lucide.js` o `build-drawings.js`. Un icono nuevo se coloca solo en la rejilla; un dibujo nuevo sale en un marco aparte de la página de iconografía, «dibujos (en obras)», hasta que alguien le hace sitio.

**Después de tocar componentes o pantallas a mano:** `audit.js` y `contrast.js`. La página de pantallas entera le lleva a `audit.js` más de cuatro minutos, así que se le pide por secciones: `'{"p":["5:263"],"s":["Recetas"]}'`.

## Reglas medidas (no las cambies sin volver a medir)

### Color

- **Opacidades.** Con un color enlazado, Figma pone la opacidad de la pintura a la alfa de la variable cada vez que resuelve el modo: al crear una copia o al pasar a oscuro. Una opacidad puesta a mano se pierde. Por eso `bg-success/15` es la variable `alpha/success/15`, con el `color-mix` que emite Tailwind en su sintaxis de código, y `border-transparent` es la variable `transparent`. `setPaints` las crea si faltan.
- **Hay tokens que en claro valen lo mismo** y solo se distinguen en oscuro: `card`, `popover` y `brand/on-jar`; `foreground` y `brand/on-liquid`; `primary` y `brand/jar`. Al enlazar por color es fácil coger el que no es, y en claro no se nota. Eso es lo que busca `contrast.js`.
- **Dentro de una copia y en el fondo de una sección, Figma pinta el color literal** aunque la pintura esté enlazada. `solid()` deja el del tema claro; en una copia se usa `solidFor(token, nodo)`, que lo escribe ya resuelto para el tema en el que esté. Lo mismo al pintar un conjunto de variantes o al duplicar un marco y cambiarle el color.
- **Un dibujo de producto tiene tres juegos de color**, que son los modos de la colección `Dibujo`: el normal, el de encima de la jarra y el de encima del color principal. Se eligen en la copia o en el marco que la lleva, no pintando sus capas.
- **`fills` de un texto con estilo puede decir negro** aunque sus tramos estén bien enlazados. Se lee con `getStyledTextSegments(['fills'])`.
- **`dark:` de una clase.** Si una clase cambia de token en oscuro, lo expresa una variable `component/*` con un valor por modo.
- **Foco.** Figma no proyecta sombras desde un frame sin relleno. El anillo es una capa hija `focus-ring` con trazo exterior de 3 px, y su color sale de `effect/*`.
- **El `spread` de una sombra** solo se aplica si el marco recorta su contenido (`clipsContent`). Sin eso, las de los avisos y los menús salen más grandes que en la app.
- **Un degradado se guarda en proporción a su caja**, así que al estirarla cambia de ángulo: los 115° de `--ai-fill` salían casi tumbados en un botón ancho. Cada medida lleva su `gradientTransform` calculado.

### Texto

- **Tamaño de letra enlazado.** `setBoundVariable('fontSize')` sobre un texto con estilo no tiene efecto. Hay que usar `setRangeBoundVariable` sobre todo el texto, con su altura de línea, que es lo que hace `bind`.
- **`loadFontAsync` se cuelga** la segunda vez que se pide la misma letra dentro de una ejecución, sin dar error. `ds-lib.js` las carga todas de una vez y nadie más las pide. Los textos de una copia van como propiedades del componente y se ponen con `setProperties`, que no carga nada.
- **Los textos enlazados a la misma propiedad comparten el estilo** entre variantes: tachar el de una los tacha en todas. Por eso hay estilos `… · tachado`.
- **`textAutoResize = 'HEIGHT'` borra el recorte** con puntos suspensivos, así que el recorte se pone al final.
- **Poner las mayúsculas con `textCase`** suelta el texto de su estilo. Se escriben a mano, tal como se ven en la app.
- **Las listas con puntos** (las páginas legales) son listas de Figma, `setRangeListOptions`, con el marco sin margen a la izquierda: con el punto escrito como un carácter más, las líneas se parten por otro sitio.
- **Los titulares llevan saltos de línea** (U+2028) donde los pone `text-balance` en la app, que Figma no sabe repartir.

### Medidas

- **`resize()` deja el eje fijo.** Después hay que volver a ponerlo en HUG donde tenga que crecer.
- **Un hijo en FILL dentro de un padre en HUG** deja al padre con el ancho fijo.
- **Una copia de medida fija encoge si se le pone HUG** (FAB, casilla, jarra, botón de icono).
- **Cambiar `layoutMode`** intercambia los modos de los dos ejes.
- **El borde de 1 px cuenta en el ancho**, como con `box-sizing: border-box`: `strokesIncludedInLayout`.
- **Con el espacio repartido (SPACE_BETWEEN), `itemSpacing` no se aplica.**
- **La altura de un texto se redondea hacia arriba.** Tres líneas que en la app suman 81,13 px aquí son 82, y en una página larga eso acaba en veinte o treinta píxeles. No es un fallo del montaje.

### Copias y componentes

- **Cambiar el icono de una copia** le devuelve su color por defecto y le cambia el nombre a la capa. Si el nuevo tiene más trazos que el anterior, unos conservan el color y otros no.
- **Clonar una variante** suelta sus textos de las propiedades del componente: hay que volver a enlazarlos.
- **El valor por defecto de una propiedad de texto es uno para todo el conjunto**: cada copia pone el suyo.
- **Las capas de una copia que está dentro de otra** no admiten propiedades. Se marca la de dentro con `isExposedInstance`.
- **Lo que una copia tiene oculto** sale en `children` y da error al leerlo: `try`/`catch`.
- **El envase con dos letras** tiene dos interruptores, «con letras» y «con etiqueta». La app quita las letras por debajo de 40 px y la etiqueta por debajo de 28; aquí se apagan en la copia.

### Rendimiento

- **Nunca un bucle largo sin soltar el hilo.** Congela la aplicación entera y no se puede parar. Entre pantalla y pantalla, `await pausa()`, que está en `ds-lib.js` y es una petición al servidor: 2 ms. Con `setTimeout`, si la ventana de Figma está detrás de otra, cada pausa es un segundo aunque se le pida cero, y un repaso de medio minuto parece colgado.
- **Nunca cambiar el modo de una pantalla entera para mirarla en oscuro.** Hacerlo con las 129 seguidas dejó Figma parado más de media hora. El valor de cada variable en el otro modo se puede calcular.
- **Leer el nombre de una variable cuesta 0,1 ms**: con quinientas, buscar por nombre recorriéndolas todas son 50 ms cada vez. `V()` las apunta una sola vez.
- **`figma.skipInvisibleInstanceChildren = true`** dobla la velocidad de todo lo que toca copias.
- **Buscar entre los hijos de una página**, no con `findOne` sobre el árbol: «◆ PANTALLAS» tiene decenas de miles de capas. Y si se busca por tipo, `findAllWithCriteria({ types: ['TEXT'] })`: 4 ms donde `findAll` con una función tarda 14, y los 7.073 textos de la página en 0,2 s.
- **Las respuestas de red se acaban.** Figma reparte 32.768 números por sesión del plugin y cada respuesta de `fetch` gasta tres, también las de `pausa()`: unas once mil. Después, leer cualquiera da «Attempted to invoke callback with invalid id» y el worker deja de contestar. Se cierra el plugin, se vuelve a abrir y se carga otra vez `worker.js`.
- **Un encargo que se pasa de tiempo sigue corriendo dentro de Figma** y puede dejar algo a medias. Los nodos nuevos nacen en la página que esté abierta, así que ahí es donde hay que mirar.

### Puertos

- El manifiesto del plugin solo deja pasar de la 9223 a la 9232 y la 80. Las primeras las usan los servidores de figma-console, uno por sesión abierta, y el plugin las sondea: un receptor que conteste a un `GET` cualquiera recibe esos sondeos.
