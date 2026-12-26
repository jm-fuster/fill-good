import { takeAsked } from "@/lib/panel-history";

/** `/recetas?receta=<id>` abre la ficha de esa receta al llegar (`RecipesList`). */
const PARAM = "receta";

export const recipeSheetHref = (id: string) => `/recetas?${PARAM}=${id}`;

/** La receta que pide la dirección en la que se está, si pide alguna. */
export const takeAskedRecipe = () => takeAsked(PARAM);
