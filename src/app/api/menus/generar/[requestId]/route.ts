import {
  generateMenuAction,
  generateSlotEntryAction,
  rerollMenuEntryAction,
} from "@/features/menus/actions";
import { getMenuRequestAnswer } from "@/features/menus/queries";
import { menuRequestSchema, type MenuRequest } from "@/features/menus/schemas";
import { answer, answerWhenDone, refuseForeign } from "@/lib/ai/slow-answer";

/*
  Pedirle a la IA la semana, el plato de un hueco u otra idea para uno: el POST lo
  pide y el GET dice si ya está. El id lo pone el navegador y acaba siendo el de un
  plato (`getMenuRequestAnswer`). Lo demás que hay que saber de estas rutas, en
  `slow-answer.ts`.
*/
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
/** Los 60 s del modelo, y las lecturas y escrituras de alrededor. */
export const maxDuration = 90;

type Props = { params: Promise<{ requestId: string }> };

export async function POST(request: Request, { params }: Props) {
  const refusal = refuseForeign(request);
  if (refusal) return refusal;
  const parsed = menuRequestSchema.safeParse({
    id: (await params).requestId,
    asked: await request.json().catch(() => null),
  });
  if (!parsed.success) return answer({ error: "Datos no válidos." }, 400);
  return answerWhenDone(run(parsed.data));
}

export async function GET(_request: Request, { params }: Props) {
  return answer(await getMenuRequestAnswer((await params).requestId));
}

function run({ id, asked }: MenuRequest) {
  switch (asked.kind) {
    case "week":
      return generateMenuAction(asked.weekStart, asked.mode, id);
    case "slot":
      return generateSlotEntryAction(asked.weekStart, asked.date, asked.slot, id);
    case "dish":
      return rerollMenuEntryAction(asked.entryId, id);
  }
}
