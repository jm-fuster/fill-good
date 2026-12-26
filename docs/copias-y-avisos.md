# Copias de la base y avisos de fallos

Dos cosas que la app no tenía y que no se notan hasta que hacen falta: poder volver
atrás si se pierden datos, y enterarse de que algo falla sin que lo cuente un
usuario.

Las dos viven en un repositorio **privado** de GitHub, `jm-fuster/fill-good-copias`,
con dos tareas programadas. El código está aquí, en este repositorio; allí solo hay
cuándo se ejecuta y las claves. Está fuera de Vercel y de Supabase a propósito:
quien guarda la copia o avisa de una caída no puede caerse con ello. No cuesta
dinero: entra en lo que GitHub da gratis y, si se pasara, se para en vez de cobrar.

## Las copias

Cada noche, a las 4 o las 5 de la mañana según sea invierno o verano, se leen todas
las tablas y se guarda un archivo cifrado. Se conservan **treinta días** y luego se
borran solas. Si una noche no sale, GitHub manda un correo.

- **Qué va dentro:** todo lo que hay en la base. No van las cuentas (correo y
  contraseña), que son de Clerk, ni las fotos de los tickets, que no se guardan.
- **Quién puede leerlas:** solo quien tenga la clave secreta, que no está en ningún
  servidor: la guarda quien lleva el proyecto. **Si se pierde, las copias no se pueden
  abrir**; se hace un par nuevo y valen las que vengan después.
- **Una copia que no vale no se guarda.** Si falta una tabla, o si salen vacías las
  que nunca lo están, la tarea falla y avisa. Es lo que pasaría con la clave
  equivocada: la base contesta «cero filas» a todo y no da ningún error.

### Recuperar algo

1. En `fill-good-copias`, pestaña **Actions** → **Copia diaria** → el día que
   interese → descarga el archivo de abajo del todo y descomprímelo.
2. Guarda la clave secreta en un archivo, fuera del repositorio.
3. Mira qué hay dentro:

   ```bash
   npm run copia:abrir -- <archivo.copia> --clave <archivo de la clave>
   ```

4. Prepara lo que hay que devolver. Con `--casa`, solo lo de una:

   ```bash
   npm run copia:abrir -- <archivo.copia> --clave <clave> --casa <id> --sql devolver.sql
   ```

5. Lee `devolver.sql` y ejecútalo en Supabase (**SQL Editor**), o con `psql` si es
   grande.
6. Borra `devolver.sql` y el archivo de la clave: ahí los datos van sin cifrar.

El SQL **devuelve lo que falta y no toca lo que ya está**, así que se puede ejecutar
sin miedo dos veces. Va en una transacción: o entra todo o no entra nada. Para
deshacer un cambio (un valor que se estropeó, no una fila que se borró) hay que
quitar antes la fila estropeada, o sacar el valor bueno de la copia a mano.

Si lo que se ha perdido es el proyecto entero: proyecto nuevo en Supabase, aplicar
las migraciones de `supabase/migrations/` y ejecutar el SQL de la copia completa. En
la cabecera del archivo pone qué migración era la última cuando se hizo.

### Hacer una a mano

`npm run copia` deja una en `./copias` (que git ignora). Conviene antes de aplicar
una migración que toque datos. Necesita `BACKUP_PUBLIC_KEY` en `.env.local`.

### Cómo se sabe que sirven

`npm run check:copias` fija el cifrado, qué copia se rechaza y el SQL que sale. Lo que
hace Postgres con ese SQL se ensayó el 26-dic-2026 con los datos de verdad, en una
base vacía montada con todas las migraciones (PGlite): las 2.002 filas volvieron
idénticas, también sin permiso para apagar los disparadores, y al quitar cada una de
las 8 casas y devolverla sola, la base quedó igual que antes. Hay que repetirlo si
cambia `scripts/backup-format.mjs` o si una migración estrena algo raro (una columna
calculada, un disparador que escribe en otra tabla).

## Los avisos

Cada tres horas se miran cuatro cosas: que la web conteste, que la base conteste y no
se esté llenando, qué fallos ha apuntado la app y de cuándo es la última copia. Lo
que va mal es una **incidencia** en `fill-good-copias`, y GitHub manda el correo.

- **Los que se cierran solos:** la web caída, la base caída o llena y la falta de
  copias. Cuando se arreglan, lo dice y se cierra.
- **Los que se cierran a mano:** los fallos de la app («Algo falla: …»). Que uno no se
  repita en tres horas no quiere decir que esté arreglado. Si después de cerrarlo
  vuelve a pasar, llega otro.
- **No insiste.** Un fallo que sigue pasando pone al día su aviso y vuelve a escribir
  como mucho una vez al día. Los de Google saturado, que van y vienen, solo avisan a
  partir de cinco en un día.

`npm run vigila` enseña, sin escribir nada, lo que avisaría ahora.

### Qué apunta la app

La tabla `app_failures`: una fila por día, sitio y tipo de fallo, con cuántas veces ha
pasado. Hace falta porque los registros de Vercel duran una hora en el plan gratuito.
Entran cuatro clases:

| Qué | Por dónde |
|---|---|
| Lo que se rompe en el servidor y no captura nadie | `src/instrumentation.ts` |
| Lo que se captura y se le cuenta al usuario, o se sigue sin más | `logFailure`, `serverFailureMessage`, `logAiFailure` |
| Cualquier error de la base que el código no esperase | `watchDatabase`, en los dos clientes de Supabase |
| Una pantalla que se rompe en el móvil | `reportScreenFailure` → `/api/fallos` |

**Ahí no va nada de nadie**: ni persona, ni casa, ni el valor que hizo fallar.
`src/lib/failure-shape.ts` tapa lo que va entre comillas, los correos y los ids antes
de escribir, y de la IA solo apunta el tipo. Se borra a los treinta días. Lo fija
`npm run check:fallos`, junto con cuándo se avisa.
