/**
 * La ponen las páginas que ya piden poner la despensa al día: esconde la tarjeta que
 * lo pide desde el shell (`CatchUpCard`), que no sabe qué página tiene debajo.
 *
 * Es una hoja de estilo suelta y no un `main:has(…)`, que haría recalcular la
 * pantalla entera cada vez que aparece o desaparece un icono (ver `AGENTS.md`).
 */
export function HideCatchUpCard() {
  return <style>{`[data-slot=catch-up-card] { display: none; }`}</style>;
}
