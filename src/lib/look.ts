/**
 * El aspecto de la app: el de siempre o «Nivel», la identidad nueva, que se
 * enciende en Ajustes y solo cambia el dispositivo donde se enciende.
 *
 * Nació así para probarla con la despensa de verdad sin cambiarle la app a nadie más,
 * y desde el 25-dic-2026 se queda. El día que sea la de todos sobra la otra mitad. Se
 * encuentra siguiendo los usos de `useLook` y `getLook`, que es donde se elige pieza, y
 * los de la variante `nivel:`, donde solo cambia una clase; los colores están en
 * `nivel.css` y los dibujos, en `assets/nivel`.
 *
 * Va en una cookie y no en `localStorage` porque el servidor tiene que saberlo al
 * pintar: elegido en el navegador, la página llegaría con un aspecto y cambiaría al
 * otro al hidratar.
 */
export type Look = "classic" | "nivel";

/** Dura un año, y se borra al volver al de siempre. */
export const LOOK_COOKIE = "look";

export const parseLook = (value: string | undefined): Look =>
  value === "nivel" ? "nivel" : "classic";
