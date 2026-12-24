/**
 * Qué platos del pack se le proponen a un hogar que ha dicho cómo come (puro,
 * sin I/O). Solo el pack: lo que hay en el recetario lo ha guardado el hogar, y
 * sus recetas no se le esconden.
 *
 * La dieta sale de los datos de cada receta. Los «ingredientes a evitar» son
 * texto libre, y con las recetas del hogar la app no se atreve a interpretarlos
 * (`menus/recent-repeats.ts`). Aquí sí se puede, porque el pack es una lista
 * cerrada de ingredientes: basta con saber cuáles son marisco o llevan leche. Aun
 * así es una preferencia y no un control de alergias, y la pantalla lo dice.
 */
import { isAssumedBasic } from "@/features/menus/ingredient-match";
import type { DietStyle } from "@/features/menus/queries";
import { normalizeName, numberVariants } from "@/lib/normalize";

/** Lo que hace falta saber de un plato del pack para decidir si se propone. */
export type PackDish = {
  vegetarian: boolean;
  vegan: boolean;
  glutenFree: boolean;
  ingredients: readonly { name: string }[];
};

/**
 * Lo que se dice al hablar de comida y no aparece en el nombre de ningún
 * ingrediente. A la izquierda, cómo lo escribe la gente; a la derecha, qué
 * ingredientes del pack lo son. La carne picada cuenta como cerdo porque casi
 * siempre es mezcla.
 */
const FAMILIES: readonly { said: RegExp; ingredients: RegExp }[] = [
  {
    said: /\bcarnes?\b(?! rojas?\b| de\b)/,
    ingredients: /pollo|carne|cerdo|jamon/,
  },
  { said: /\b(aves?|pollos?)\b/, ingredients: /pollo/ },
  {
    said: /\b(carnes? rojas?|cerdos?)\b/,
    ingredients: /cerdo|jamon|carne picada/,
  },
  { said: /\b(terneras?|vacunos?)\b/, ingredients: /carne picada/ },
  { said: /\b(embutidos?|fiambres?)\b/, ingredients: /jamon/ },
  { said: /\bpescados?\b/, ingredients: /merluza|salmon|atun/ },
  { said: /\b(mariscos?|crustaceos?)\b/, ingredients: /gambas/ },
  {
    said: /\b(lacteos?|lactosa|leche)\b/,
    ingredients: /leche|nata|queso|mantequilla|yogur/,
  },
  { said: /\bhuevos?\b/, ingredients: /huevo|mayonesa/ },
  { said: /\blegumbres?\b/, ingredients: /lentejas|garbanzos|guisantes/ },
  {
    said: /\b(nueces|nuez|almendras?|avellanas?|cacahuetes?|pistachos?)\b/,
    ingredients: /frutos secos/,
  },
  { said: /\bpastas?\b/, ingredients: /macarrones|espaguetis/ },
];

/**
 * ¿Lleva el plato algo de lo que el hogar evita? Mira las familias de arriba y la
 * primera palabra de cada ingrediente: «frito» en «nada frito» no puede tumbar el
 * tomate frito, ni «aceite de palma» o «poca sal» todos los platos del pack.
 */
function hasAvoided(dish: PackDish, avoidText: string | null): boolean {
  const said = normalizeName(avoidText ?? "");
  if (!said) return false;
  if (/\b(gluten|trigo)\b/.test(said) && !dish.glutenFree) return true;

  const families = FAMILIES.filter((f) => f.said.test(said));
  const words = new Set(said.split(/[^a-z0-9]+/));
  return dish.ingredients.some(({ name }) => {
    const ingredient = normalizeName(name);
    if (isAssumedBasic(ingredient)) return false;
    return (
      families.some((f) => f.ingredients.test(ingredient)) ||
      numberVariants(ingredient.split(" ")[0]).some((w) => words.has(w))
    );
  });
}

export function packDishFits(
  dish: PackDish,
  prefs: { dietStyle: DietStyle; avoidText: string | null },
): boolean {
  if (prefs.dietStyle === "vegetarian" && !dish.vegetarian) return false;
  if (prefs.dietStyle === "vegan" && !dish.vegan) return false;
  if (prefs.dietStyle === "gluten_free" && !dish.glutenFree) return false;
  return !hasAvoided(dish, prefs.avoidText);
}
