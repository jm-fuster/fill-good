import "server-only";

import { auth } from "@clerk/nextjs/server";

import type { AiLook } from "@/lib/ask-ai";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import {
  getActiveHouseholdId,
  getCurrentHousehold,
} from "@/features/household/queries";
import {
  kitchenContent,
  typicalContent,
  type KitchenContent,
} from "@/features/inventory/typical-content";
import { loadHouseholdMatchData, suggestForReceiptLine } from "@/lib/matching";
import type { AliasSighting } from "@/lib/alias-rename";
import { findPendingTrip } from "@/features/shopping-list/trips";
import type { UnitType } from "@/lib/supabase/types";
import type { ScanState } from "./actions";

export type ReceiptHeader = {
  id: string;
  storeName: string | null;
  storeChain: string | null;
  purchasedAt: string | null;
  total: number | null;
  status: string;
  /** Lo que la IA ha visto raro al leerlo. Al confirmarlo ya no queda. */
  warnings: string[];
};

export type ReceiptItem = {
  id: string;
  rawText: string | null;
  description: string;
  quantity: number;
  unit: UnitType;
  isWeighted: boolean;
  totalPrice: number | null;
  pricePerKg: number | null;
  productId: string | null;
  suggestedProductId: string | null;
  matchStatus: string;
  matchedProductName: string | null;
};

type ItemRow = {
  id: string;
  raw_text: string | null;
  description: string;
  quantity: number;
  unit: UnitType;
  is_weighted: boolean;
  total_price: number | null;
  price_per_kg: number | null;
  product_id: string | null;
  suggested_product_id: string | null;
  match_status: string;
  product: { name: string } | null;
};

export type PendingReceipt = {
  id: string;
  storeName: string | null;
  purchasedAt: string | null;
  createdAt: string;
  total: number | null;
  itemCount: number;
};

/**
 * Tickets del hogar aún sin confirmar (`needs_review`), más recientes primero.
 * Alimenta la sección «Pendientes de revisar» de /escanear para que un ticket
 * escaneado y abandonado no quede inaccesible. El count de líneas va embebido
 * (supabase-js lo devuelve como `[{ count: number }]`).
 */
export async function getPendingReceipts(): Promise<PendingReceipt[]> {
  const household = await getCurrentHousehold();
  if (!household) return [];
  const supabase = createServerSupabaseClient();
  const { data, error } = await supabase
    .from("receipts")
    .select(
      "id, store_name, purchased_at, created_at, total_amount, receipt_items(count)",
    )
    .eq("household_id", household.id)
    .eq("status", "needs_review")
    .order("created_at", { ascending: false });
  if (error) throw error;
  return (data ?? []).map((r) => {
    const counts = r.receipt_items as unknown as { count: number }[] | null;
    return {
      id: r.id,
      storeName: r.store_name,
      purchasedAt: r.purchased_at,
      createdAt: r.created_at,
      total: r.total_amount === null ? null : Number(r.total_amount),
      itemCount: counts?.[0]?.count ?? 0,
    };
  });
}

/**
 * Lo que tarda como mucho en leerse un ticket (`maxDuration` de su ruta). Si pasado
 * esto sigue sin leer, quien lo leía murió a medias y ya no lo está leyendo nadie.
 */
const READING_MAX_MS = 90_000;

/** Cómo va la lectura de un ticket que se acaba de mandar. */
export async function getTicketProgress(
  receiptId: string,
): Promise<AiLook<ScanState>> {
  const householdId = await getActiveHouseholdId();
  if (!householdId) return { working: false };
  const { data, error } = await createServerSupabaseClient()
    .from("receipts")
    .select("status, store_name, created_at")
    .eq("household_id", householdId)
    .eq("id", receiptId)
    .maybeSingle();
  if (error) throw error;
  if (data?.status === "needs_review" || data?.status === "confirmed") {
    return { done: { receiptId, store: data.store_name } };
  }
  const age = data ? Date.now() - Date.parse(data.created_at) : Infinity;
  return { working: age < READING_MAX_MS };
}

/**
 * El ticket que mandaste y se está leyendo ahora mismo, si lo hay. Con esto
 * /escanear sigue esperándolo aunque se recargue la página o el móvil haya cerrado
 * la app entre medias.
 */
export async function getTicketBeingRead(): Promise<string | null> {
  const [householdId, { userId }] = await Promise.all([
    getActiveHouseholdId(),
    auth(),
  ]);
  if (!householdId || !userId) return null;
  const { data, error } = await createServerSupabaseClient()
    .from("receipts")
    .select("id")
    .eq("household_id", householdId)
    .eq("uploaded_by", userId)
    .eq("status", "processing")
    .gt("created_at", new Date(Date.now() - READING_MAX_MS).toISOString())
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  return data?.id ?? null;
}

export async function getReceipt(
  receiptId: string,
): Promise<ReceiptHeader | null> {
  const householdId = await getActiveHouseholdId();
  if (!householdId) return null;
  const supabase = createServerSupabaseClient();
  const { data, error } = await supabase
    .from("receipts")
    .select(
      "id, store_name, store_chain, purchased_at, total_amount, status, raw_extraction",
    )
    .eq("household_id", householdId)
    .eq("id", receiptId)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const read = data.raw_extraction as { warnings?: unknown } | null;
  return {
    id: data.id,
    storeName: data.store_name,
    storeChain: data.store_chain,
    purchasedAt: data.purchased_at,
    total: data.total_amount === null ? null : Number(data.total_amount),
    status: data.status,
    warnings: Array.isArray(read?.warnings)
      ? read.warnings.filter((w): w is string => typeof w === "string" && w !== "")
      : [],
  };
}

export async function getReceiptItems(
  receiptId: string,
): Promise<ReceiptItem[]> {
  const householdId = await getActiveHouseholdId();
  if (!householdId) return [];
  const supabase = createServerSupabaseClient();
  const { data, error } = await supabase
    .from("receipt_items")
    .select(
      // receipt_items tiene DOS FKs a products (product_id y suggested_product_id,
      // esta última de E7): hay que nombrar la relación o PostgREST da PGRST201.
      "id, raw_text, description, quantity, unit, is_weighted, total_price, price_per_kg, product_id, suggested_product_id, match_status, product:products!receipt_items_product_id_fkey(name)",
    )
    .eq("household_id", householdId)
    .eq("receipt_id", receiptId)
    .order("position", { ascending: true });
  if (error) throw error;

  const rows = (data ?? []) as unknown as ItemRow[];
  return rows.map((r) => ({
    id: r.id,
    rawText: r.raw_text,
    description: r.description,
    quantity: Number(r.quantity),
    unit: r.unit,
    isWeighted: r.is_weighted,
    totalPrice: r.total_price === null ? null : Number(r.total_price),
    pricePerKg: r.price_per_kg === null ? null : Number(r.price_per_kg),
    productId: r.product_id,
    suggestedProductId: r.suggested_product_id,
    matchStatus: r.match_status,
    matchedProductName: r.product?.name ?? null,
  }));
}

/**
 * Productos que YA entraron al inventario al pulsar «Finalizar compra» en la
 * lista, y que por tanto este ticket no debe volver a sumar.
 *
 * El checkout de la lista (`checkoutAction`) y la confirmación de un ticket
 * (`confirmReceiptAction`) son dos vías independientes de entrada al inventario.
 * Quien sigue el aviso «¿Tienes el ticket?» las encadena, y sin esta lista el
 * stock entraría dos veces. Con ella, esas líneas se revisan igual —precio,
 * historial, hucha— pero no vuelven a sumar existencias.
 *
 * Devuelve vacío cuando el ticket no se corresponde con ninguna compra cerrada
 * desde la lista, que es lo normal en quien escanea tickets sin usarla.
 */
export async function getAlreadyStockedProductIds(
  receipt: ReceiptHeader,
): Promise<string[]> {
  const householdId = await getActiveHouseholdId();
  if (!householdId) return [];
  const supabase = createServerSupabaseClient();
  const trip = await findPendingTrip(supabase, {
    householdId,
    purchasedAt: receipt.purchasedAt,
  });
  return trip?.productIds ?? [];
}

/**
 * Nombres de ticket ya aprendidos que pueden generar un aviso de renombrado:
 * los que tienen cadena conocida y el usuario no ha descartado ya.
 *
 * Se manda el conjunto del hogar (no solo el de los productos que trae el
 * ticket) porque la detección corre en el CLIENTE: la cadena del ticket y el
 * producto de cada línea se corrigen en vivo en esa misma pantalla, y un
 * snapshot calculado en el servidor se quedaría obsoleto en el primer toque. El
 * volumen es del mismo orden que el catálogo completo, que ya viaja a esta
 * pantalla para el combobox.
 *
 * Degrada en suave: mientras la migración de `store_chain` no esté aplicada, la
 * consulta devuelve error y aquí se traduce a "sin candidatos" (no hay avisos,
 * nada más).
 */
export async function getAliasSightings(): Promise<AliasSighting[]> {
  const householdId = await getActiveHouseholdId();
  if (!householdId) return [];
  const supabase = createServerSupabaseClient();
  const { data, error } = await supabase
    .from("product_aliases")
    .select("id, product_id, alias, alias_normalized, store_chain, last_seen_at")
    .eq("household_id", householdId)
    .not("store_chain", "is", null)
    .is("rename_dismissed_at", null);
  if (error) {
    console.error("No se pudieron cargar los nombres por cadena:", error);
    return [];
  }
  return (data ?? [])
    .filter((a) => a.store_chain !== null)
    .map((a) => ({
      id: a.id,
      productId: a.product_id,
      alias: a.alias,
      aliasNormalized: a.alias_normalized,
      storeChain: a.store_chain as string,
      lastSeenAt: a.last_seen_at,
    }));
}

/**
 * Cuánto pesa una pieza, para que 0,99 kg de plátanos entren como los 6 que son
 * (`ReviewContext.contentOf`). Va el de todos los productos y no solo el de los del ticket,
 * porque el de una línea se corrige en la pantalla; y el de lo que aún no es ninguno, por
 * el nombre que se ha leído. La tabla de pesos no viaja al navegador: solo lo que sale de
 * ella.
 */
export async function getReviewContents(
  items: readonly ReceiptItem[],
): Promise<Record<string, KitchenContent>> {
  const householdId = await getActiveHouseholdId();
  if (!householdId || items.every((i) => i.unit === "ud")) return {};
  const { data, error } = await createServerSupabaseClient()
    .from("products")
    .select("id, name, pack_size, content_size, content_unit, content_is_estimate")
    .eq("household_id", householdId);
  if (error) throw error;

  const contents: [id: string, content: KitchenContent | null][] = [
    ...(data ?? []).map((p): [string, KitchenContent | null] => [
      p.id,
      kitchenContent(p),
    ]),
    ...items
      .filter((i) => i.productId === null)
      .map((i): [string, KitchenContent | null] => [
        i.id,
        typicalContent(i.description),
      ]),
  ];
  return Object.fromEntries(
    contents.flatMap(([id, content]) => (content ? [[id, content]] : [])),
  );
}

/** Sugerencia fuzzy (E6): id del producto candidato para una línea sin match. */
export type ReceiptSuggestion = { itemId: string; productId: string };

/**
 * Candidatos fuzzy (E6) para las líneas del ticket que quedaron como producto
 * nuevo: top-1 por similitud de trigramas contra el catálogo Y los aliases del
 * hogar. Se calcula al cargar la revisión (sin migración: recomputar es trivial)
 * y NUNCA auto-asocia — la UI lo ofrece como sugerencia de un toque.
 */
export async function getReceiptSuggestions(
  items: ReceiptItem[],
): Promise<ReceiptSuggestion[]> {
  const targets = items.filter(
    (i) => i.productId === null && i.matchStatus === "new_product",
  );
  if (targets.length === 0) return [];
  const household = await getCurrentHousehold();
  if (!household) return [];

  const supabase = createServerSupabaseClient();
  const matchData = await loadHouseholdMatchData(supabase, household.id);
  const productIds = new Set(matchData.products.map((p) => p.id));

  const out: ReceiptSuggestion[] = [];
  for (const it of targets) {
    // Precedencia del candidato: sugerencia de la IA persistida (E7), si sigue
    // siendo un producto válido del hogar; si no, top-1 fuzzy por trigramas (E6).
    if (it.suggestedProductId && productIds.has(it.suggestedProductId)) {
      out.push({ itemId: it.id, productId: it.suggestedProductId });
      continue;
    }
    const similar = suggestForReceiptLine(matchData, it.rawText, it.description);
    if (similar) out.push({ itemId: it.id, productId: similar });
  }
  return out;
}
