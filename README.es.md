<p align="center">
  <img src="public/brand/fillgood-logo.svg" alt="" width="72" height="72">
</p>

<h1 align="center">Fill Good</h1>

<p align="center">
  Compra lo justo, ahorra más<br>
  <a href="https://fillgood.jorgemolinafuster.com"><strong>Abrir la app</strong></a><br>
  <a href="README.md">Read in English</a>
</p>

Fill Good es una app web instalable para llevar la casa entre varias personas:
qué hay en la despensa y cuándo caduca, qué falta en la lista de la compra,
cuánto costó cada cosa en cada súper y qué se come esta semana. La foto del
ticket al salir del súper pone al día la despensa y el historial de precios de
una vez.

Está en producción desde julio de 2026, en español. El registro está cerrado por
ahora, pero [la lista de la compra](https://fillgood.jorgemolinafuster.com/lista-sin-cuenta)
se puede probar sin cuenta.

**Quién hizo qué.** Soy [Jorge Molina Fuster](https://jorgemolinafuster.com),
diseñador de producto. Yo decidí qué construir, qué cambiar y qué quitar, y fui
corrigiendo las pantallas usándolas en mi móvil. El código y los dibujos de los
productos los hizo Claude Code, y por eso casi todos los commits llevan las dos
firmas.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/capturas/escritorio-oscuro.png">
  <img src="docs/capturas/escritorio-claro.png" alt="Portada de Fill Good en escritorio: una jarra medidora con el titular «Compra lo justo, ahorra más» y seis productos que se tocan; con dos ya en el carro, el líquido llega a la marca del 2">
</picture>

## Qué hace

- **Hoy.** La app se abre aquí: qué se come, qué conviene gastar y qué falta por
  comprar, para contestar a un toque. Si no hay nada planificado, propone platos
  con lo que hay en casa.
- **Tickets.** Haces una foto del ticket (o subes el PDF, o lo compartes desde
  otra app) y Gemini lo convierte en productos con cantidad y precio. Lo revisas,
  lo confirmas y entra en la despensa y en el historial de precios. Los nombres
  que corriges se recuerdan para el siguiente ticket.
- **Despensa.** El color de cada producto dice qué corre prisa y, de lo fresco sin
  fecha, la app calcula lo que suele aguantar desde el día de la compra. Si activas
  las notificaciones, avisa por la mañana de lo que toca gastar. Una vez por semana
  pregunta por un máximo de ocho productos que llevan tiempo sin tocarse, porque
  fuera de los tickets y del modo cocinado nadie apunta el yogur que se come.
- **Qué puedes cocinar.** Con lo que hay en la despensa dice qué platos salen ya y
  a cuáles les falta una cosa, sin IA. En una casa recién creada, la cuenta sube
  mientras marcas lo que tienes en la cocina.
- **Lista de la compra.** Se comparte con toda la casa y los cambios llegan al
  momento a todos los móviles. Tiene modo compra y sugiere lo que se está acabando.
  Se puede escribir «leche, pan y huevos» seguido o pegar la que te han mandado y,
  si va al súper alguien sin la app, se le manda por WhatsApp. Sin cuenta también
  funciona: se guarda en el navegador, se ordena por pasillos, se abre sin
  cobertura y, al crear la casa, pasa a la suya.
- **Precios.** Cada compra queda en el historial del producto, súper a súper, y la
  app señala dónde sale más barato. El perfil enseña el gasto del mes frente al
  presupuesto, y el día 1 un aviso lleva al resumen del mes que acaba de cerrarse.
- **Menú de la semana.** Gemini lo propone con el recetario de la casa, lo que hay
  en la despensa y lo que ya está en la lista, y respeta reglas del tipo «lentejas
  al menos una vez por semana». La app calcula lo que cuesta la semana, avisa si un
  plato lleva algo que en esa casa no se come y apunta en la lista lo que falta.
- **Recetas.** Se escriben, se pegan enteras o se traen de otra web con solo pegar
  su enlace, sin IA. La ficha de cada una dice qué hay en casa, qué falta y qué
  alérgenos llevan sus ingredientes, y desde ella se pone en un día del menú.
  Tienen modo cocinado: paso a paso, con temporizadores sacados del propio texto,
  y al terminar propone qué descontar de la despensa. La IA rellena las
  cantidades y los pasos que falten.
- **Varias personas.** Una casa se comparte con un enlace, y una misma persona
  puede estar en varias.
- **Alexa.** «Alexa, dile a mi despensa que reste dos yogures». De momento solo
  funciona en mis altavoces, porque la skill está en modo desarrollo.
- **Privacidad.** Antes de mandar nada a Gemini, la app pide permiso. Usa la cuota
  gratuita y, para quien está en el Espacio Económico Europeo, los términos de
  Google no dejan que use lo que recibe para mejorar sus productos. De las fotos se
  quitan antes los metadatos, ubicación incluida. Los datos se pueden exportar y la
  cuenta se borra desde los ajustes.

## El diseño

El nombre está tomado al pie de la letra: cada producto es un recipiente y el
líquido dice cuánto queda. De ahí salen tres reglas.

- **El dibujo es la cantidad.** Lleno es lo máximo que ha habido desde la última
  compra, así que sabes cuánto queda antes de leer nada. Debajo lo dice también con
  palabras, para quien no lo ve.
- **El color solo avisa.** Amarillo mientras no haya prisa, naranja si conviene
  gastarlo ya y rojo si se ha pasado. No hay un color por categoría: con la fruta
  en rojo y la verdura en verde, el yogur que caduca mañana no destacaría.
- **Gastar es un toque.** Hacer que el dibujo bajara poco a poco costaba tres toques
  por brik. Un dibujo más bonito no vale dos toques de más.

Todo tiene forma de vaso, casi recto por arriba y redondo por abajo, y los 208
dibujos están hechos para la app.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/capturas/movil-oscuro.png">
  <img src="docs/capturas/movil-claro.png" alt="Tres pantallas de la portada en el móvil: el titular con los productos de la lista, el dibujo de una botella de aceite que se va vaciando junto a lo que está a punto de caducar, y el historial de precios del aceite de oliva">
</picture>

<sub>Capturas de la portada pública, con datos de ejemplo. Menos la lista de la compra, el resto de la app necesita cuenta.</sub>

El sistema de diseño está desde el primer día, antes que ninguna función: colores
que se llaman por lo que significan y no por cómo son, dos temas, botones de 44 px
para el dedo y contraste AA. El muestrario está en `/styleguide` al arrancar la app
en local, y las reglas, al principio de [AGENTS.md](AGENTS.md).

## Stack

- Next.js 16 con App Router, Server Components y Server Actions, sobre React 19
  y TypeScript.
- Tailwind CSS 4 y shadcn/ui, con tokens semánticos para los dos temas.
- Supabase: Postgres con Row Level Security por hogar, y Realtime para la lista,
  la despensa y el menú.
- Clerk para la autenticación, conectado a Supabase con su integración nativa:
  las políticas de RLS evalúan el propio token de Clerk.
- Vercel AI SDK con Gemini en el plan gratuito: 3.5 Flash-Lite para tickets y
  menús, Helium para recetas (Flash-Lite de relevo si falla o tarda más de 25 s). El
  modelo de cada tarea se cambia con una variable de entorno.
- Serwist para la PWA (instalación, la lista de la compra sin conexión y
  compartir tickets desde otras apps) y Web Push para los avisos.
- Vercel y Supabase en Fráncfort, con Vercel Cron para los avisos de caducidad y
  el resumen mensual.

Las lecturas van en Server Components y las escrituras en Server Actions, menos
las de la lista de la compra, que tienen que aguantar sin cobertura, y lo que
escribe la IA, que tarda hasta un minuto. Toda consulta a una tabla con
`household_id` filtra además por el hogar activo: la RLS solo comprueba que eres
miembro, y quien está en dos hogares vería las filas de los dos mezcladas.

## Algunas decisiones técnicas

**El calendario es el de España, corra donde corra el código.** El servidor está
en UTC y el móvil en Madrid. Mientras cada uno leyó su propio reloj, entre las
00:00 y las 02:00 las pantallas se contradecían: la interfaz ofrecía «Lo
cocinamos» y la acción respondía que ese día todavía no había pasado. Ahora
todas las fechas salen de `src/lib/dates.ts`, y `npm run check:fechas` lo
comprueba en UTC, Madrid y Nueva York, porque en un portátil español el fallo
no existe. Rompiendo la función a propósito, salen 0 fallos en Madrid y 11 en
UTC.

**Un `export type` tumbó toda la IA en producción.** En un módulo
`"use server"`, Next.js trata cada exportación como una acción, y un
`export type { X };` sin `from` apunta a algo que TypeScript ya ha borrado. El
módulo muere al evaluarse y se lleva por delante todas las acciones de las
páginas que lo importan. `tsc`, el lint y `next build` lo dieron por bueno,
porque el módulo no se evalúa hasta que alguien pulsa un botón. Desde entonces
`npm run check:acciones` va en el CI.

**La lista de la compra es del cliente.** Con dos personas cambiándola a la vez,
recargar la ruta en cada cambio daba tirones y resucitaba cosas, como la
respuesta tardía del servidor que devolvía lo que acababas de quitar. El
servidor manda cambios de una fila, las instantáneas completas se funden con las
reglas de `list-sync.ts` y `npm run check:lista` reproduce las carreras que
rompían la lista.

**Y funciona sin cobertura.** En un supermercado la red va y viene, y cada toque
que fallaba desmarcaba lo que acababas de coger. Ahora se apunta en el móvil y se
envía cuando se puede. Sin red no hay forma de saber si un envío llegó, así que
repetirlo no puede cambiar nada: se manda «cantidad 3» y no «suma 1», y el id de
cada fila nueva lo pone el móvil. Va por una ruta propia y no por Server Actions,
porque Next las pone en cola y una que no contesta retiene a las demás.

**Bloquear el móvil no estropea lo que está haciendo la IA.** Leer un ticket o
montar la semana puede tardar un minuto. Bastaba con apagar la pantalla para que
la app dijera «No se pudo leer el ticket» de uno que el servidor estaba acabando,
y quien lo repetía lo tenía dos veces. Ahora el id lo pone el móvil y, si se
corta la conexión, pregunta por él hasta que está. Mientras tanto se puede seguir
usando la app.

**Un cambio de modelo se mide antes de hacerlo.** `npm run compare:menu` genera
semanas reales con varios modelos, con el mismo prompt y el schema de
producción, y las puntúa con el código del repo, sin que ningún modelo juzgue a
otro. En agosto de 2026, Gemini 3.6 Flash empató con 3.5 en todo lo que se
podía contar, pero tardó entre 35 y 105 segundos por menú frente a 31–38, y la
Server Action corta a los 60. Se quedó 3.5. De paso salieron tres fallos del
prompt, dos de ellos tapados por un rescate silencioso. En diciembre Google
redirigió 3.5 Flash a 3.6 y la mayoría de los menús dejaron de llegar a tiempo;
al medir otra vez, 3.5 Flash-Lite entregó cinco de cinco.

**El nombre de una línea de ticket es la clave con la que se reconoce el
producto.** Con el peso y el importe dentro, 119 de los 125 nombres aprendidos
de un hogar no podían volver a coincidir nunca. `src/lib/receipt-label.ts`
recorta lo que añade la báscula y deja el gramaje del nombre comercial
(`ESPIRALES 500G` se queda, `0,990 kg x 2,29 €/kg` se va), y
`npm run check:rotulos` lo fija con líneas reales de Mercadona, Alipende y
tickets en catalán.

[AGENTS.md](AGENTS.md) cuenta el porqué de estas y del resto de reglas, con los
fallos que las motivaron.

## Calidad

Cada push a `main` y cada pull request pasan por tres trabajos de CI: lint y
tipos, comprobaciones de reglas, y build de producción con presupuesto de
bundle.

El lint lleva `jsx-a11y` en modo estricto y no admite ni un aviso, así que una
regresión de accesibilidad rompe el CI. Lo que el lint no ve de WCAG 2.2 AA (el
foco, el contraste real en los dos temas, los objetivos táctiles de 44 px) se
revisa a mano.

Las comprobaciones `check:*` ejecutan el TypeScript del repo con Supabase y
Clerk falseados, sin base de datos ni credenciales, y tardan segundos. Cada una
defiende una regla que ni el compilador ni el lint pueden ver.

<details>
<summary>Las comprobaciones, una a una</summary>

| Comprobación | Qué defiende |
| --- | --- |
| `check:fechas` | El calendario español, ejecutado en tres zonas horarias |
| `check:lista` | La lista compartida frente a respuestas tardías, cambios cruzados y cobertura que va y viene, cómo se lee lo que se escribe o se pega en ella y el texto con el que se manda por WhatsApp |
| `check:sin-cuenta` | La lista de quien no tiene cuenta: que no se pierda nada al guardarla ni al pasarla a un hogar, y que se abra sin cobertura |
| `check:sesion` | Lo que se le pregunta a Clerk: cuándo vale el dato que ya va en el token, que ese token se renueve si la IA tarda más de lo que dura, y que solo se ofrezca crear una cuenta, o dejar el correo en la lista de espera, si se puede |
| `check:atras` | El «atrás» del móvil: que con un panel abierto lo cierre sin irse de la pantalla, que no haya uno que no haga nada y que no traiga otra vez la pantalla que se acaba de dejar ni el formulario ya guardado |
| `check:refresco` | Cuándo se vuelve a pedir una pantalla con la despensa o el menú: si la otra persona cambia algo y al volver a la app o a una guardada, y nunca con un panel abierto, con el dedo encima ni en bucle |
| `check:borradores` | Lo que se deja sin guardar en una receta o corrigiendo un ticket: que vuelva entero, que solo salga donde se dejó y que se vaya al guardarlo, al descartarlo y al cerrar sesión |
| `check:guardas` | Server Actions reales: no pisan lo ya cocinado ni dan por hecha una escritura que no tocó nada; guardar dos veces lo mismo en la lista no lo duplica, lo comprado hoy no hereda la fecha de lo que se acabó y cada cosa vuelve a entrar donde se guarda; lo fresco de la compra anterior no se suma a la nueva si ya no podía quedar; la dieta que ya ha puesto alguien de casa no la pisa quien contesta después; lo que hace la IA no pisa lo que alguien haya cambiado mientras tanto, y si se corta la conexión ni se da por perdido ni se hace dos veces |
| `check:menu` | Lo que sabe la IA antes de planificar, por qué se cambian los platos que lleven algo que se evita en casa y las reglas que reescriben la semana |
| `check:evita` | Lo que no se come en casa: qué es cada alimento según su nombre, cómo se lee lo escrito en «Evitar ingredientes», qué platos lo llevan y qué alérgenos tiene cada uno |
| `check:aguanta` | Cuánto se dice que aguanta lo fresco sin fecha, y que nunca se dé por caducado |
| `check:platos` | Qué platos salen con la despensa, sin contar con lo que puede que ya no quede, y qué producto vale por otro, que el botón prometa lo que luego enseña la pantalla y que las recetas del pack digan cómo se hacen |
| `check:hoy` | Lo que propone la primera pantalla: qué gastar y en qué orden, cuándo preguntar qué se come, que diga lo mismo que la lista y qué semana toca planificar según el día |
| `check:cocinado` | Cuánto se descuenta de la despensa al cocinar y cuánto entra al comprar, en qué unidad, y lo que suele pesar o traer cada cosa |
| `check:cocina` | El modo cocinado: por dónde se retoma, qué ofrece al terminar y qué tiempos detecta |
| `check:repaso` | Por qué productos pregunta el repaso semanal de despensa, qué puede que ya no quede en casa, cuándo está parada la despensa entera y cuánto aguanta lo que se deja a medio marcar |
| `check:motivos` | Con qué cuenta la lista que hay en casa, el texto que explica por qué se sugiere algo y cuánto se propone apuntar |
| `check:rotulos` | La clave con la que se reconocen los nombres de los tickets |
| `check:ticket` | La revisión de un ticket: qué se reconoce al leerlo, que un producto nuevo no sea una decisión, por qué parecidos se pregunta y que lo que se lee sea lo que entra |
| `check:receta-ia` | Que la IA complete cantidades sin renombrar los ingredientes |
| `check:receta-pegada` | Cómo se lee una receta copiada de una web o de un mensaje, y a qué campo va cada cosa |
| `check:receta-enlace` | Pegar el enlace de una receta: a qué direcciones se deja ir al servidor, qué líneas de la página son la receta y cómo queda el formulario |
| `check:alexa` | El estado de la conversación con Alexa |
| `check:acciones` | Que un módulo `"use server"` solo exporte acciones |
| `check:fallos` | Lo que se apunta cuando algo falla: que no lleve nada de nadie, que un registro caído no rompa nada y cuándo se manda un aviso |
| `check:copias` | Las copias de la base: que solo las abra quien tiene la clave, que una copia a medias no se dé por buena y el SQL con el que se recupera |
| `check:nivel` | Hasta dónde llega el líquido de cada producto y qué dibujo le toca a cada nombre |
| `check:adivina` | El icono de cada producto, con nombres reales |
| `check:iconos` | Que los dibujos que usa la app salgan de los originales |

</details>

`check:bundle` compara con un presupuesto el JavaScript que comparten todas las
rutas y el de cada layout, y `check:legal` impide desplegar los textos legales
sin los datos del responsable.

Antes de cualquier `git push` que lance Claude Code, un hook ejecuta el build de
producción con esas comprobaciones y bloquea la subida si falla, porque `main`
despliega directo a producción.

Fuera de la app, dos tareas programadas en un repositorio privado hacen cada noche
una copia cifrada de la base y avisan por correo cuando algo falla
([cómo funcionan y cómo se recupera algo](docs/copias-y-avisos.md)).

## Estructura

```
src/app/                  Rutas (App Router); (app)/ es la parte con sesión
src/features/<feature>/   components/, actions.ts, queries.ts y schemas.ts
src/components/           UI compartida; ui/ son los componentes de shadcn
src/lib/                  Clientes de Supabase, IA, fechas, medición de uso…
supabase/migrations/      Esquema, políticas de RLS y funciones
scripts/                  Las comprobaciones check:* y utilidades
docs/                     Skill de Alexa, copias y avisos, especificaciones y planes cerrados
```

## Ejecutarlo en local

El repo está publicado para enseñarlo, pero se puede arrancar. Hace falta
Node 24 y cuentas gratuitas en Supabase, Clerk y
[Google AI Studio](https://aistudio.google.com/apikey).

```bash
npm ci
cp .env.example .env.local        # cada variable lleva su explicación
npx supabase login
npx supabase link --project-ref <tu-proyecto>
npx supabase db push              # aplica las migraciones
npm run dev
```

Clerk se conecta a Supabase como proveedor externo de autenticación
([guía de Supabase](https://supabase.com/docs/guides/auth/third-party/clerk)).
Las notificaciones y Alexa son opcionales: sin sus variables quedan apagadas. La
skill tiene su propia guía en [docs/alexa](docs/alexa/README.md).

## Documentación

[AGENTS.md](AGENTS.md) es la documentación técnica: convenciones, reglas del
sistema de diseño y qué vigila cada comprobación. Es también lo que lee Claude
Code antes de tocar nada. En `docs/historico/` quedan los planes ya ejecutados,
como registro de cómo se decidió cada cosa.

## Licencia

El repositorio es público para que se pueda leer, pero no tiene licencia de
uso: todos los derechos reservados ([LICENSE](LICENSE)). Sí puedes clonarlo y
arrancarlo en tu equipo para evaluarlo o proponer cambios, sin desplegarlo para
otros ni redistribuirlo.

Los dibujos de los productos están hechos para la app y viven en
`assets/nivel/`. Los del aspecto anterior, que se puede volver a poner en Ajustes,
son de [Fluent Emoji](https://github.com/microsoft/fluentui-emoji), de Microsoft,
con licencia MIT, salvo 55 propios en `assets/product-icons/`. Sus avisos de
licencia, y los de los componentes de shadcn/ui, están en
[THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).
