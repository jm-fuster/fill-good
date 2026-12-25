import { nameList } from "@/lib/name-list";
import { normalizeName } from "@/lib/normalize";
import type { Dish, DishIngredient } from "./cookable";

/**
 * Lo que se dice de un plato en una línea. Va aparte de `cookable.ts` porque
 * esto corre en el navegador, y aquello arrastra las reglas de emparejar.
 */

/** Qué falta para hacerlo, o null si está todo en casa. */
export function missingLine(dish: Dish): string | null {
  const needed = dish.ingredients.filter((i) => !i.optional);
  const names = (status: DishIngredient["status"]) =>
    needed.filter((i) => i.status === status).map((i) => i.name);
  const toBuy = names("missing");
  const onList = names("list");
  return (
    [
      toBuy.length > 0 ? `Te falta: ${nameList(toBuy)}` : null,
      onList.length > 0 ? `Ya en la lista: ${nameList(onList)}` : null,
    ]
      .filter(Boolean)
      .join(" · ") || null
  );
}

/** Lo que sale de la despensa, o lo que no: es lo que explica por qué está ahí. */
export function dishLine(dish: Dish): string {
  return (
    missingLine(dish) ??
    dish.ingredients
      .filter((i) => !i.optional && i.status === "stock" && !i.basic)
      .map((i) => i.name)
      .join(", ")
  );
}

/** El ingrediente que antes se pasa; sin fecha va detrás de los que la tienen. */
export function mostUrgent(dish: Dish): DishIngredient | null {
  const when = (i: DishIngredient) => i.urgency?.days ?? Infinity;
  return dish.ingredients
    .filter((i) => i.urgency !== null)
    .reduce<DishIngredient | null>(
      (first, i) => (first === null || when(i) < when(first) ? i : first),
      null,
    );
}

/**
 * El mismo plato con la lista de la compra tal como está AHORA en la pantalla.
 * En Hoy el plato y la lista se ven a la vez, así que apuntar pollo abajo no
 * puede dejar un «Te falta: pollo» arriba hasta la próxima carga.
 *
 * Solo mira el mismo producto o el mismo nombre. Que «Leche semidesnatada» valga
 * por «Leche» lo decide el servidor (`classifyIngredients`), y llega con ella.
 */
export function withList(
  dish: Dish,
  list: { productIds: ReadonlySet<string>; names: ReadonlySet<string> },
): Dish {
  // La clave de un ingrediente emparejado es `p:` y el id de su producto.
  const onList = (i: DishIngredient) =>
    (i.key.startsWith("p:") && list.productIds.has(i.key.slice(2))) ||
    list.names.has(normalizeName(i.name));
  return {
    ...dish,
    ingredients: dish.ingredients.map((i) => {
      if (i.status === "missing" && onList(i)) return { ...i, status: "list" };
      if (i.status === "list" && !onList(i)) {
        return { ...i, status: "missing", madeWith: null };
      }
      return i;
    }),
  };
}
