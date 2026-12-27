# Repaso semanal de despensa

> **Documento para un agente de IA.** Léelo completo antes de tocar esta feature.
> Lee también `AGENTS.md` (raíz del repo) y la guía de Next.js en
> `node_modules/next/dist/docs/` — este proyecto usa Next.js 16 con cambios que
> pueden diferir de tus datos de entrenamiento.
>
> Estado: **implementado** (ago-2026; ponerla al día de una vez y lo que puede que ya
> no quede, dic-2026). Este documento es el porqué, no un backlog.

## De dónde sale

De un análisis de por qué la gente deja de usar la app (ago-2026). El
diagnóstico: **Fill Good cobra por adelantado y paga a 30 días** — el esfuerzo
(escanear tickets, mantener la despensa) es inmediato y recurrente, y casi toda
la recompensa (hucha, precios, resumen, compras perfectas) necesita semanas de
historial para encenderse. De las tres soluciones planteadas, esta es la que
sostiene la credibilidad de todo lo demás a largo plazo.

## El problema

**El inventario se desactualiza solo.** Fuera del stepper de la tarjeta y del
descuento al cocinar, nada registra el consumo del día a día: el yogur del
desayuno no lo apunta nadie. A las dos o tres semanas la despensa deja de
parecerse a la casa.

Y eso no es una pantalla equivocada, es una cascada:

- el push diario de caducidades avisa de cosas que ya no están;
- el menú cree que tienes lo que no tienes, y «añadir a la lista lo que falte»
  se calla lo que hace falta;
- las sugerencias de la lista no reclaman lo que se ha acabado.

El usuario aprende entonces a desconfiar de las señales de la app, que es la
antesala exacta de desinstalarla. Es el fallo que mata a casi todas las apps de
despensa, y no se arregla con más recordatorios: se arregla no exigiendo que la
gente apunte cada movimiento.

## La decisión de producto

**Diseñar para la despensa desactualizada en vez de fingir que es exacta.** Un
ritual barato y recurrente: una vez por semana, ocho productos —los que llevan
más tiempo sin que nadie confirme su número— y tres respuestas posibles de un
toque: **queda / poco / se acabó**.

Y el cierre del círculo: lo que se ha acabado o queda poco se ofrece para
apuntar en la lista sin salir del gesto. El repaso no solo corrige la despensa,
**genera la compra de la semana**. Corregir el inventario y no comprar lo que
falta deja el trabajo a medias.

### Lo que gobierna todo el diseño

**El hueco es pequeño y caro.** Se interrumpe al usuario una vez por semana con
sitio para ocho preguntas, así que cada hueco gastado en algo que la app ya sabe
—o que acabas de contar a mano— es una pregunta que no se le hace a lo que de
verdad está mal. Casi todo el código de `pantry-review.ts` es esa aritmética.

### Decisiones que no se ven en el código

1. **El repaso es de cantidades, no de caducidades.** Mezclarlas empeora las dos:
   la caducidad ya tiene su propio flujo (`/inventario/revision`, tras la compra)
   y su propio push diario. Aquí no se pregunta por fechas.
2. **«Poco» no inventa un número.** El usuario está diciendo «cómpralo», no
   «tengo 1,5». Representar «poco» con una cifra metería en el inventario un
   número que nadie ha contado y del que luego se restaría al cocinar. «Poco» y
   «se acabó» hacen lo mismo (ir a la lista); la diferencia es solo si queda algo
   en casa mientras tanto.
3. **El rótulo de lo que se apunta sale de la RESPUESTA, no de
   `suggestionReasonLabel`.** Es la única pantalla de la app que se salta ese
   rótulo compartido, y a propósito: aquí no hay nada que inferir —el usuario
   acaba de decirlo— y «poco» no equivale a «bajo tu mínimo», que es lo que ese
   rótulo diría de un producto sin mínimo definido. Reutilizarlo habría obligado
   a añadir un motivo a un `SuggestionReason` que ninguna otra fuente emite.
4. **Se apunta sin cantidad**, como «lo que falte» del menú: el usuario ha dicho
   que hace falta, no cuánto.
5. **La cadencia semanal es de la casa, aplazar es del dispositivo.** Si tu
   pareja repasó el lunes, a ti no se te pregunta
   (`households.pantry_reviewed_at`). Pero «hoy no» y «no esta semana» son
   molestia personal y van en cookies, igual que en el repaso de platos.
6. **Los dos repasos no se apilan: cede el de despensa, pero con tope.** Dos
   tarjetas encima del `<h1>` no son dos recordatorios, son ruido — la segunda no
   se lee. El de platos pregunta por los últimos siete días y su respuesta se
   pierde con el tiempo (nadie recuerda si cenó eso el martes pasado); la
   despensa sigue ahí mañana. Pero **la cesión está acotada a `YIELD_MAX_DAYS`
   (14)**, ver la sección siguiente: sin tope no aplazaba la pregunta, la
   eliminaba.
7. **Se guarda respuesta por respuesta, no en lote.** Quien abandona a la cuarta
   pregunta no pierde las tres anteriores. Es un ritual que se gana o se pierde
   por lo que cuesta la primera vez.

## Qué se tocó

| Archivo | Papel |
|---|---|
| `supabase/migrations/20260813120000_repaso_despensa.sql` | `inventory_items.reviewed_at`, índice parcial, y `households.pantry_review_enabled` / `pantry_reviewed_at` |
| `src/features/inventory/pantry-review.ts` | **El núcleo**: a quién se pregunta, en qué orden, qué escribe cada respuesta. Puro, sin I/O |
| `src/features/inventory/catch-up.ts` | Qué puede que ya no quede, cómo se reparte el repaso (`planWeeklyReview`) y qué se escribe al ponerla al día. Puro, sin I/O |
| `scripts/pantry-review.check.ts` + `check-pantry-review.mjs` | `npm run check:repaso` |
| `src/features/inventory/queries.ts` | `getPantryReviewCandidates`, `getPantryReviewPrefs` |
| `src/features/inventory/actions.ts` | `savePantryReviewAction`, `savePantryCatchUpAction`, `setPantryReviewEnabledAction` |
| `.../components/pantry-review-{banner,card,modal,setting-row}.tsx` | Portero en servidor, tarjeta, repaso y la fila de Ajustes |
| `.../components/doubtful-group.tsx`, `still-there.tsx` | Las dos formas de preguntar si algo sigue en casa: todo junto, en el repaso, y suelto, en su ficha |
| `src/components/layout/app-shell.tsx` | Montaje en el shell, en `Suspense` |

La migración **está aplicada** en el proyecto remoto (`db push`, 2026-08-13:
`local` y `remote` coinciden y no queda nada pendiente). Verificado además contra
PostgREST, que es la vía por la que la app lee: las tres columnas se devuelven,
con `pantry_review_enabled` a `true` en las filas que ya existían. Las tres son
aditivas y con default, así que la base admitió el cambio sin que el código
desplegado supiera nada de ellas — ese es el orden seguro cuando el esquema va
por delante del deploy.

## Por qué hay un `check:*` y qué fija

Porque aquí todo son decisiones de atención, no de tipos: quitar cualquiera de
los filtros deja los tipos intactos, el lint callado y el build verde. Lo que
cambia es que el repaso empieza a preguntar por lo que acabas de contar a mano, y
un repaso que hace perder el tiempo se apaga a la segunda semana.

El caso que justifica media comprobación: **contestar «queda» tiene que sacar la
fila del repaso siguiente.** Es la respuesta más común y la única que no cambia
ningún valor de la fila, así que es fácil tratarla como un no-op — y entonces
vuelve la misma pregunta cada semana, castigando justo a quien contesta. Eso es
lo que hace `reviewed_at`, y también por qué la frescura de un número es **la más
reciente de `reviewed_at` y `updated_at`**: mirando solo la primera se pregunta
por lo que acabas de tocar con el stepper, y mirando solo la segunda el efecto de
«queda» quedaría colgando del trigger `inventory_touch_updated_at`.

El otro matiz que se fija: **el tope por categoría reordena, no encoge** (dos
vueltas, la segunda rellena con los apartados), porque si recortara, una despensa
monotemática tendría repasos de tres preguntas; y cuando no hay de dónde sacar,
el tope cede antes que dejar el repaso corto.

## El fallo que solo se vio midiendo

Merece sección propia porque es el único que no se encontró leyendo el código.
Tras aplicar la migración se midió contra la base real cuántos hogares verían la
tarjeta, y salieron **4 de 8**. Los 4 bloqueados no lo estaban por falta de
candidatos: tres eran los hogares con MÁS despensa (126, 52 y 7 filas; entre 6 y
95 productos sin mirar desde hacía días) y los frenaba la regla de ceder ante el
repaso de platos, con 11, 3 y 8 platos pasados sin resolver.

El problema es que esa cola solo se vacía **si alguien la contesta**, que es
exactamente lo que la feature del repaso de platos asume que nadie hace. La
cesión no era «hoy no», era «nunca»: la despensa quedaba callada para siempre en
las casas que más la necesitan, que son las que más productos tienen.

Arreglado con `shouldYieldToDishes` y `YIELD_MAX_DAYS = 14`: pasadas dos semanas
sin haber podido repasar, la despensa toma su turno aunque coincidan. Dos
tarjetas una vez cada dos semanas es un precio pequeño al lado de no preguntar
nunca. Con el tope, 7 de 8 hogares ven la tarjeta; el que no, tiene el inventario
vacío.

**La lección general**, más allá de esta feature: una regla de prioridad entre dos
avisos hay que medirla contra datos reales, porque su fallo no es un error sino un
silencio. Ni el compilador ni un check lo habrían visto — `platos.length > 0` y la
versión con tope devuelven las dos un booleano, y el check solo sabe lo que le
cuentas. Lo que lo destapó fue preguntarle a la base «¿esto saldría?» en vez de
«¿esto compila?».

## Cuando lleva meses parada: ponerla al día de una vez

El repaso corrige ocho filas por semana y da por bueno el resto. Le vale a una casa
que usa la app. Medido en la base el 25-dic-2026, ya no quedaba ninguna así:

- las 266 filas con existencias, en siete hogares, llevaban más de tres meses sin
  tocarse;
- la despensa más grande tiene 81: once semanas de repasos para verla entera;
- la app daba por hechos 29 platos y, quitando lo que ya no puede estar bueno, salían
  tres.

O sea que quien vuelve se encuentra una app que propone cenar comida de agosto. Con la
despensa parada, la tarjeta del shell y el menú de Hoy llevan a `/inventario/al-dia`:
el inventario entero, con una casilla por producto. Marcado es que hay.

1. **Parada son dos tercios de lo que hay sin tocar en 30 días.** Con la mitad, a una
   casa que usa la app se le pediría repasar cien cosas por culpa de la sal y el laurel.
   Los días cuentan más en la nevera y menos en el congelador, con los pesos del
   repaso.
2. **Sale sin marcar lo que ya no puede seguir en casa** (`probablyGone`): pasado el
   doble de lo que suele aguantar (`shelf-life.ts`), o dos meses en la nevera si no se
   sabe. El congelador sale entero. Con una copia de la despensa más grande, la nevera
   salía a cero de 48 y la despensa con 34 de 43: lo que hay que hacer es mirar la
   nevera.
3. **Va también lo que está a cero**, porque tras unos meses es lo que más veces se ha
   vuelto a comprar. Lo que no está en la lista se añade desde la propia pantalla y
   aparece ya marcado.
4. **No se preguntan cantidades.** Lo que sigue ahí conserva la suya y lo que vuelve
   entra con lo que suma un «+» en su unidad.
5. **Se guarda todo al final**, al revés que el repaso (decisión 7): a medio mirar, lo
   que está sin marcar no quiere decir «no hay». A cambio, lo marcado se guarda en el
   dispositivo durante un día, para que no lo tire una llamada.
6. **Una fila que ha cambiado desde que se abrió la pantalla no se toca**, y se dice. Se
   compara su `updated_at`, en la acción y otra vez al escribir.
7. **Marcar algo que no podía seguir es haberlo comprado otra vez**: la fila estrena
   fecha de entrada y pierde la caducidad de la anterior.
8. **Filas y no fichas**, que es como pregunta el primer día: los nombres vienen de los
   tickets, no caben dos en una línea, y con casi todo marcado las fichas eran un muro
   verde.

Se quedó fuera el «Deshacer». Lo que pasa a agotado sigue en el inventario y se puede
volver a marcar en la misma pantalla, pero sin la cantidad que tenía.

## Lo que puede que ya no quede

Ponerla al día arregla una despensa parada. En una casa que sí usa la app pasa lo mismo
a otra escala: la compra entra sola (ticket, lista) y lo que se come no lo apunta nadie,
así que lo fresco solo sube. Medido el 26-dic-2026 en los tickets guardados, 20 de las 27
veces que se volvió a comprar algo fresco ya había pasado lo que suele aguantar, y las dos
compras se sumaban: tomates de hace tres semanas y de hoy, en el mismo número.

La decisión: **lo que ya no puede seguir en casa deja de contar hasta que alguien diga
que sigue.** No se borra ni se pone a cero. El inventario lo enseña con su cantidad y
pregunta «¿Sigue en casa?»; los platos, el menú y la lista hacen como si no estuviera.

1. **Es dudoso lo que lleva sin tocarse más del doble de lo que suele aguantar**
   (`probablyGone`), o dos meses si está en la nevera y no se sabe cuánto dura. Con lo
   justo se dudaría de un tomate de ocho días, que puede estar perfectamente. El
   congelador, el arroz y lo que lleva una fecha por delante no se ponen en duda.
2. **Se dice como duda.** «Puede que ya no quede», y no «Se ha agotado»: el inventario lo
   sigue enseñando, y afirmar que no hay se leería como un fallo.
3. **Comprar más de lo mismo da por gastado lo de antes** (`usedUpBy`), y aquí sí basta con
   lo justo: quien vuelve a por tomates a la semana es que se los ha comido. Es lo único
   que la app pone a cero sin que se lo pidan, y por eso lo dice al momento, con los
   nombres.
4. **En el repaso de la semana van delante y todos juntos**, sin marcar, con un botón que
   dice «No queda nada». De uno en uno eran ocho toques para decir ocho veces lo mismo, y
   con el hueco gastado en eso no se preguntaba por nada más. Primero lo que se vio hace
   menos, que es lo que con más probabilidad sigue ahí. Detrás, cuatro de los de siempre
   como poco.
5. **Lo que pasa a agotado ahí no se ofrece para la lista** al terminar, al revés que lo
   que se contesta de uno en uno: nadie ha dicho que lo quiera otra vez, y doce cosas
   marcadas de golpe es una lista que hay que limpiar. La lista ya lo sugiere.
6. **Al cocinar no se pregunta.** Si lo has cocinado es que había, así que el descuento
   usa la fila entera.

Lo que hay que vigilar si se cambia un umbral es cuánto queda en duda. Con una copia de
la base, a los 14 días de la última vez que se tocó algo: 8 filas de 57, 5 de 31, 10 de
25, 1 de 6, 23 de 81, 3 de 48 y 4 de 18. Si pasara a ser media despensa, la app dejaría
de proponer platos y volvería a parecer que no sabe nada de la casa.

## Sin validar

- **Poner la despensa al día solo se ha hecho con dobles y con una copia de una casa.**
  Los 30 días, los dos tercios y el doble de lo que aguanta son conjeturas razonadas. Si
  alguien la usa se ve en la base sin medir nada nuevo: muchas filas con el mismo
  `reviewed_at`.
- **Lo que puede que ya no quede se ha medido con una copia de la base, no con gente.** Lo
  que dirá si acierta es cuántos seguían en casa: de los que se contestan de golpe en el
  repaso, lo cuenta `npm run informe:uso`.

- **Nada de esto se ha probado con una despensa real.** Los pesos de
  `driftScore` (nevera ×1,6, congelador ×0,6, mínimo +6, habitualidad ×0,8 con
  tope 10) son un punto de partida razonado, no medido.
- **Los ocho productos y los tres días de ventana** son la misma clase de
  conjetura. El número que habría que mirar es cuántos repasos se terminan frente
  a cuántos se abren.
- **Si el repaso se usa** lo dice `npm run informe:uso` desde sep-2026
  (`usage_events`): abierto, contestado y aplazado.

## Lo que se dejó fuera a propósito

- **Push del repaso.** Existe `pref_restock` en `push_subscriptions` sin emisor,
  y sería el sitio natural. No se ha hecho porque primero hay que saber si el
  ritual funciona cuando el usuario ya está dentro; un push semanal más sobre una
  mecánica no validada es la forma rápida de que se apaguen todas las
  notificaciones.
- **Entrada permanente al repaso de ocho.** El único acceso es la tarjeta del
  shell. Lo que sí está siempre, al final del inventario, es el enlace para ponerlo
  entero al día.
- **Cadencia de compra como señal.** `getSuggestions` ya calcula la mediana de
  intervalos entre compras desde `receipt_items`, y sería la mejor señal de «esto
  ya se ha acabado». Se deja fuera porque depende de tickets escaneados, que es
  precisamente la dependencia que esta feature intenta no tener. Los helpers
  (`medianOf`, `daysBetween`) no están exportados; extraerlos sería el primer
  paso.
