/**
 * La cuenta de platos mientras se marca lo que hay en casa, la primera vez
 * (`StarterPicker`) o al ponerla al día (`CatchUp`). Va aparte de `cookable.ts`
 * porque corre en el navegador, a cada toque: el servidor manda ya resuelto qué
 * productos valen por cada cosa (`dishNeeds`) y aquí solo queda mirar cuáles están
 * marcados.
 */

/** Por cada cosa que lleva un plato, los ids de los productos que valen por ella. */
export type DishNeeds = string[][];

/** La noticia, con las mismas palabras en el botón y en el aviso del inventario. */
export function dishesLabel(ready: boolean, count: number): string {
  const dishes = count === 1 ? "un plato" : `${count} platos`;
  return ready
    ? `Ya puedes cocinar ${dishes}`
    : `Te falta una cosa para ${dishes}`;
}

/** Cuántos platos salen ya con lo marcado y a cuántos les falta una sola cosa. */
export function countDishes(
  dishes: readonly DishNeeds[],
  selected: ReadonlySet<string>,
): { ready: number; almost: number } {
  let ready = 0;
  let almost = 0;
  for (const needs of dishes) {
    const away = needs.filter((ids) => !ids.some((id) => selected.has(id)));
    if (away.length === 0) ready += 1;
    // Si solo lleva una cosa y no está, no hay nada de ese plato en casa.
    else if (away.length === 1 && needs.length > 1) almost += 1;
  }
  return { ready, almost };
}

/** Lo que se dice de lo marcado, o null si todavía no sale ningún plato. */
export function dishesNews(
  dishes: readonly DishNeeds[],
  selected: ReadonlySet<string>,
): string | null {
  const { ready, almost } = countDishes(dishes, selected);
  if (ready > 0) return dishesLabel(true, ready);
  return almost > 0 ? dishesLabel(false, almost) : null;
}
