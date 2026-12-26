import type { CatalogProduct } from "@/features/shopping-list/queries";
import { UNIT_OPTIONS } from "@/lib/units";
import {
  MEAL_TYPE_OPTIONS,
  SEASON_OPTIONS,
  seasonsToChoice,
} from "./constants";
import {
  NO_UNIT,
  toRow,
  type IngredientRow,
  type RecipeDraft,
  type StepRow,
} from "./paste-recipe";
import type { MealTypeValue, RecipeForEdit, SeasonValue } from "./queries";

/**
 * Lo que hay escrito en el formulario de una receta: cómo empieza, cuándo merece la pena
 * guardarlo en el dispositivo y cómo se recupera (`useUnsaved`). Lo fija `check:borradores`.
 */
export type RecipeWriting = RecipeDraft & {
  mealTypes: MealTypeValue[];
  season: SeasonValue;
};

/** @param householdId La casa: una receta nueva a medias es de esa, y no sale en otra. */
export const unsavedRecipeKey = (
  recipeId: string | undefined,
  householdId: string | null,
) => (recipeId ? `receta:${recipeId}` : `receta:nueva:${householdId}`);

export function emptyRow(key: number): IngredientRow {
  return {
    key,
    name: "",
    quantity: "",
    unit: NO_UNIT,
    optional: false,
    productId: null,
  };
}

export function emptyStep(key: number): StepRow {
  return { key, text: "" };
}

/** Las listas nunca salen vacías: siempre hay una fila donde escribir. */
const orOneRow = (rows: IngredientRow[]) => (rows.length > 0 ? rows : [emptyRow(0)]);
const orOneStep = (steps: StepRow[]) => (steps.length > 0 ? steps : [emptyStep(0)]);

/** Lo que pone el formulario al abrirlo: la receta, o casi nada si es nueva. */
export function writingOf(recipe: RecipeForEdit | undefined): RecipeWriting {
  return {
    name: recipe?.name ?? "",
    description: recipe?.description ?? "",
    servings: String(recipe?.servings ?? 2),
    minutes: recipe?.prepMinutes != null ? String(recipe.prepMinutes) : "",
    asksServings: false,
    mealTypes: mealTypesIn(recipe?.mealTypes ?? ["lunch"]),
    season: seasonsToChoice(recipe?.seasons ?? ["all"]),
    rows: orOneRow((recipe?.ingredients ?? []).map(toRow)),
    steps: orOneStep((recipe?.steps ?? []).map((text, key) => ({ key, text }))),
  };
}

const writtenRows = ({ rows }: RecipeWriting) =>
  rows.filter((row) => row.name.trim() || row.quantity.trim());
const writtenSteps = ({ steps }: RecipeWriting) =>
  steps.map(({ text }) => text.trim()).filter(Boolean);

/**
 * Lo que se lee en el formulario, para saber si ha cambiado algo. Sin las filas vacías, que
 * no son nada, y sin a qué producto apunta cada ingrediente, que lo cambia la app sola.
 */
export function contentOf(writing: RecipeWriting): string {
  const { name, description, servings, minutes, mealTypes, season } = writing;
  return JSON.stringify([
    name.trim(),
    description.trim(),
    servings,
    minutes,
    [...mealTypes].sort(),
    season,
    writtenRows(writing).map((row) => [
      row.name.trim(),
      row.quantity,
      row.unit,
      row.optional,
    ]),
    writtenSteps(writing),
  ]);
}

/** Haber tocado solo «Cena» o las raciones no es haber escrito nada. */
function hasText(writing: RecipeWriting): boolean {
  const { name, description, minutes } = writing;
  return (
    [name, description, minutes].some((text) => text.trim()) ||
    writtenRows(writing).length > 0 ||
    writtenSteps(writing).length > 0
  );
}

/** @param saved Lo que hay guardado (`contentOf`). */
export function isUnsaved(writing: RecipeWriting, saved: string): boolean {
  return hasText(writing) && contentOf(writing) !== saved;
}

type Loose = Record<string, unknown>;
const isObject = (value: unknown): value is Loose =>
  typeof value === "object" && value !== null;
const listIn = (value: unknown): Loose[] =>
  Array.isArray(value) ? value.filter(isObject) : [];
const textIn = (value: unknown): string => (typeof value === "string" ? value : "");
const mealTypesIn = (values: unknown): MealTypeValue[] =>
  MEAL_TYPE_OPTIONS.map(({ value }) => value).filter(
    (value) => Array.isArray(values) && values.includes(value),
  );

/**
 * Lo que se dejó sin guardar, tal como se dejó. Lo que no se entienda sale vacío: pudo
 * escribirlo otra versión de la app.
 *
 * @param catalog Los productos de la casa que se está viendo: con otra casa abierta, o si se
 *   ha borrado uno, el ingrediente se queda con su nombre y sin apuntar a nada.
 */
export function readWriting(
  value: unknown,
  catalog: readonly Pick<CatalogProduct, "id">[],
): RecipeWriting | null {
  if (!isObject(value)) return null;
  const writing: RecipeWriting = {
    name: textIn(value.name),
    description: textIn(value.description),
    servings: textIn(value.servings),
    minutes: textIn(value.minutes),
    asksServings: value.asksServings === true,
    mealTypes: mealTypesIn(value.mealTypes),
    season:
      SEASON_OPTIONS.find((option) => option.value === value.season)?.value ?? "all",
    rows: orOneRow(
      listIn(value.rows).map((row, key) => ({
        key,
        name: textIn(row.name),
        quantity: textIn(row.quantity),
        unit: UNIT_OPTIONS.find((unit) => unit.value === row.unit)?.value ?? NO_UNIT,
        optional: row.optional === true,
        productId: catalog.some(({ id }) => id === row.productId)
          ? textIn(row.productId)
          : null,
        source: textIn(row.source) || null,
      })),
    ),
    steps: orOneStep(
      listIn(value.steps).map((step, key) => ({ key, text: textIn(step.text) })),
    ),
  };
  return hasText(writing) ? writing : null;
}
