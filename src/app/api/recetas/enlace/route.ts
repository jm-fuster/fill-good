import type { NextRequest } from "next/server";

import { readRecipePage } from "@/features/recipes/read-recipe-page";
import type { LinkAnswer } from "@/features/recipes/use-recipe-link";
import { answer, refuseForeign } from "@/lib/ai/slow-answer";
import { fetchPage } from "@/lib/fetch-page";

/*
  La receta que hay en un enlace, leída sin IA. Es una ruta y no una Server Action por lo
  mismo que las que esperan a la IA (`slow-answer.ts`): la otra web puede tardar, y Next
  pone en cola las acciones de cada navegador.

  Contesta la receta y nunca la página, que puede ser cualquiera. A dónde se deja ir lo
  decide `lib/fetch-page.ts`. Sin sesión no se llega: no está en `isPublicRoute`.
*/
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
/** Los diez segundos que se le dan a la otra web, y lo que se tarda en leerla. */
export const maxDuration = 20;

const MAX_BODY_LENGTH = 4096;

export async function POST(request: NextRequest): Promise<Response> {
  const refusal = refuseForeign(request);
  if (refusal) return refusal;

  const reply = (body: LinkAnswer) => answer(body);
  const link = await request.text();
  if (link.length > MAX_BODY_LENGTH) return reply({ error: "invalid" });

  const page = await fetchPage(link);
  if ("error" in page) return reply(page);
  const recipe = readRecipePage(page.html);
  return reply(recipe ? { recipe, url: page.url } : { error: "no-recipe" });
}
