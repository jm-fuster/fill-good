import {
  fillRecipeDetailsAction,
  getRecipeCookingAction,
} from "@/features/recipes/actions";
import { answer, answerWhenDone, refuseForeign } from "@/lib/ai/slow-answer";

/*
  Los pasos de una receta que no los tiene: el POST se los pide a la IA y el GET dice
  si ya están. Lo demás que hay que saber de estas rutas, en `slow-answer.ts`.
*/
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
/** Los 45 s del modelo, y las lecturas y escrituras de alrededor. */
export const maxDuration = 60;

type Props = { params: Promise<{ recipeId: string }> };

export async function POST(request: Request, { params }: Props) {
  const refusal = refuseForeign(request);
  if (refusal) return refusal;
  return answerWhenDone(fillRecipeDetailsAction((await params).recipeId));
}

export async function GET(_request: Request, { params }: Props) {
  const { recipe } = await getRecipeCookingAction((await params).recipeId);
  return answer(recipe?.steps.length ? { done: { recipe } } : {});
}
