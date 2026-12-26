import type { CatalogProduct } from "@/features/shopping-list/queries";
import type { UnitType } from "@/lib/supabase/types";
import {
  MAX_RECIPE_DESCRIPTION,
  MAX_RECIPE_INGREDIENTS,
  MAX_RECIPE_MINUTES,
  MAX_RECIPE_STEPS,
} from "./limits";
import type { PastedIngredient } from "./read-ingredient-line";
import { readRecipeText, type PastedRecipe } from "./read-recipe-text";
import { withLink } from "./recipe-link";

/**
 * Qué hace el formulario de una receta con un texto pegado, o con la página de un enlace.
 * Da igual en qué campo caiga: los ingredientes van a los ingredientes y la preparación, a
 * los pasos. Lo que ya estaba escrito no se toca. Lo fijan `npm run check:receta-pegada` y
 * `npm run check:receta-enlace`.
 */

export const NO_UNIT = "none";

/** Los dos llevan `key` propia para que el foco no se caiga al mover o meter filas. */
export type IngredientRow = {
  key: number;
  name: string;
  quantity: string;
  unit: typeof NO_UNIT | UnitType;
  optional: boolean;
  productId: string | null;
  /** Lo que ponía al pegarlo, si al leerlo se ha quitado o convertido algo. */
  source?: string | null;
};
export type StepRow = { key: number; text: string };

export type RecipeDraft = {
  name: string;
  description: string;
  servings: string;
  minutes: string;
  /** Hay cantidades pegadas de un texto que no decía para cuántos eran. */
  asksServings: boolean;
  rows: IngredientRow[];
  steps: StepRow[];
};

export type PasteTarget = {
  field: "name" | "ingredient" | "step";
  /** La fila, si es de una lista. */
  key?: number;
  /** Lo que queda escrito en el campo, sin lo seleccionado. */
  rest: string;
};

export type PastedDraft = RecipeDraft & {
  /** Qué decirle, o `null` si lo pegado se ve entero donde se ha pegado. */
  message: { title: string; notes: string[] } | null;
};

export const toRow = (
  { quantity, unit, ...ingredient }: Omit<PastedIngredient, "source">,
  key: number,
): IngredientRow => ({
  ...ingredient,
  key,
  quantity: quantity === null ? "" : String(quantity),
  unit: unit ?? NO_UNIT,
});

const count = (n: number, noun: string) => `${n} ${noun}${n === 1 ? "" : "s"}`;

/** Lo nuevo, en la fila donde se pega si estaba vacía y, si no, detrás de ella. */
function insert<T extends { key: number }>(
  list: T[],
  isBlank: (item: T) => boolean,
  target: number | undefined,
  added: T[],
): T[] {
  if (added.length === 0) return list;
  // Pegado en otra parte del formulario: aquí solo se entra si no había nada escrito.
  if (target === undefined) return added;
  const [first, ...rest] = added;
  return list.flatMap((item) => {
    if (item.key !== target) return [item];
    return isBlank(item) ? [{ ...first, key: item.key }, ...rest] : [item, ...added];
  });
}

/** @returns Cómo queda el formulario, o `null` si hay que pegarlo como siempre. */
export function pasteRecipe(
  draft: RecipeDraft,
  { field, key, rest }: PasteTarget,
  text: string,
  catalog: CatalogProduct[],
  nextKey: () => number,
): PastedDraft | null {
  const read = readRecipeText(text, catalog, field === "name" && !rest.trim());
  // Unos pasos sueltos van uno por línea, y un nombre con sus comas es un nombre.
  if (field === "step" && !read.isLabelled) return null;
  if (
    field === "name" &&
    !read.isLabelled &&
    !(/\S\s*\n\s*\S/.test(text) && read.ingredients.some((i) => i.quantity !== null))
  ) {
    return null;
  }

  return fillRecipe(draft, { field, key, rest }, read, nextKey);
}

/**
 * Reparte por el formulario una receta ya leída. De un enlace trae además los minutos y la
 * dirección, que se queda en la descripción.
 *
 * @returns Cómo queda, o `null` si no trae nada que falte.
 */
export function fillRecipe(
  draft: RecipeDraft,
  { field, key, rest }: PasteTarget,
  read: PastedRecipe & { minutes?: number | null; url?: string },
  nextKey: () => number,
): PastedDraft | null {
  const isTarget = (part: PasteTarget["field"], item: { key: number }) =>
    field === part && item.key === key;
  const isBlankRow = (row: IngredientRow) =>
    !(isTarget("ingredient", row) ? rest : row.name).trim();
  const isBlankStep = (step: StepRow) =>
    !(isTarget("step", step) ? rest : step.text).trim();
  const hadRows = !draft.rows.every(isBlankRow);
  const hadSteps = !draft.steps.every(isBlankStep);

  const takesRows = field === "ingredient" || !hadRows;
  const takesSteps = field === "step" || !hadSteps;
  const ingredients = takesRows
    ? read.ingredients.slice(
        0,
        MAX_RECIPE_INGREDIENTS - draft.rows.filter((row) => !isBlankRow(row)).length,
      )
    : [];
  const steps = takesSteps
    ? read.steps.slice(
        0,
        MAX_RECIPE_STEPS - draft.steps.filter((step) => !isBlankStep(step)).length,
      )
    : [];
  if (ingredients.length + steps.length === 0) return null;

  const isOne =
    !read.url && ingredients.length === 1 && steps.length === 0 && !read.title;
  // Una sola cosa sin cantidad se pega tal cual, que es como se busca un producto.
  if (isOne && (ingredients[0].quantity === null || rest.trim())) return null;

  // Con otras cantidades ya escritas, las raciones son las de esas.
  const setsServings = ingredients.length > 0 && !hadRows && !isOne;
  const asksServings = setsServings && read.servings === null;
  const notes: string[] = [];
  if (read.url) notes.push("Revísala antes de guardar.");
  if (asksServings) notes.push("No dice para cuántas raciones es.");
  if (read.url && takesSteps && read.steps.length === 0) {
    notes.push("Los pasos no se han encontrado.");
  }
  if (ingredients.length > 0 && ingredients.length < read.ingredients.length) {
    notes.push(`No caben más de ${MAX_RECIPE_INGREDIENTS} ingredientes.`);
  }
  if (steps.length > 0 && steps.length < read.steps.length) {
    notes.push(`No caben más de ${MAX_RECIPE_STEPS} pasos.`);
  }
  if (!takesRows && read.ingredients.length > 0) {
    notes.push("Tus ingredientes se quedan como estaban.");
  }
  if (!takesSteps && read.steps.length > 0) {
    notes.push("Tus pasos se quedan como estaban.");
  }
  const what = [
    ingredients.length > 0 && count(ingredients.length, "ingrediente"),
    steps.length > 0 && count(steps.length, "paso"),
  ].filter(Boolean);

  const isNameBlank = !(field === "name" ? rest : draft.name).trim();
  const takesMinutes =
    !draft.minutes.trim() && read.minutes && read.minutes <= MAX_RECIPE_MINUTES;
  return {
    name: isNameBlank ? (read.title ?? "") : draft.name,
    description: read.url
      ? withLink(draft.description, read.url, MAX_RECIPE_DESCRIPTION)
      : draft.description,
    minutes: takesMinutes ? String(read.minutes) : draft.minutes,
    servings:
      setsServings && read.servings !== null ? String(read.servings) : draft.servings,
    asksServings: setsServings ? asksServings : draft.asksServings,
    rows: insert(
      draft.rows,
      isBlankRow,
      field === "ingredient" ? key : undefined,
      ingredients.map((ingredient) => ({
        ...toRow(ingredient, nextKey()),
        source: ingredient.source,
      })),
    ),
    steps: insert(
      draft.steps,
      isBlankStep,
      field === "step" ? key : undefined,
      steps.map((step) => ({ key: nextKey(), text: step })),
    ),
    message: isOne
      ? null
      : {
          title: read.url
            ? `Receta leída: ${what.join(" y ")}`
            : `${what.join(" y ")} pegado${ingredients.length + steps.length === 1 ? "" : "s"}`,
          notes,
        },
  };
}
