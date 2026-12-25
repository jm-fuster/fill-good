import { scanReceiptAction } from "@/features/receipts/actions";
import { getTicketProgress } from "@/features/receipts/queries";
import { answer, answerWhenDone, refuseForeign } from "@/lib/ai/slow-answer";

/*
  Leer un ticket: el POST lo manda y el GET dice cómo va. El id lo pone el móvil
  (`scanReceiptAction`). Lo demás que hay que saber de estas rutas, en
  `slow-answer.ts`.
*/
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
/** Los 60 s del modelo, y las lecturas y escrituras de alrededor. */
export const maxDuration = 90;

type Props = { params: Promise<{ receiptId: string }> };

export async function POST(request: Request, { params }: Props) {
  const refusal = refuseForeign(request);
  if (refusal) return refusal;
  const { receiptId } = await params;
  return answerWhenDone(scanReceiptAction(receiptId, await request.formData()));
}

export async function GET(_request: Request, { params }: Props) {
  return answer(await getTicketProgress((await params).receiptId));
}
