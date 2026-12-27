"use server";

import { auth } from "@clerk/nextjs/server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { createServerSupabaseClient } from "@/lib/supabase/server";
import { normalizeName } from "@/lib/normalize";
import { isKnownIcon } from "@/lib/product-icons/catalog";
import { earliestDate, nowMs, shiftDays, todayLocalISO } from "@/lib/dates";
import { trackUsage } from "@/lib/usage";
import { getCurrentHousehold } from "@/features/household/queries";
import { refreshPriceInsights } from "@/features/prices/materialize";
import { getProductCatalog } from "@/features/shopping-list/queries";
import type { LocationType, UnitType } from "@/lib/supabase/types";
import {
  formatQuantity,
  LOCATION_LABELS,
  quantityStep,
  roundQuantity,
  UNIT_LABELS,
} from "@/lib/units";
import {
  evidenceOf,
  planCatchUp,
  usedUpBy,
  type CatchUpAnswer,
} from "./catch-up";
import {
  addInventorySchema,
  catchUpSchema,
  editInventorySchema,
  expiryReviewSchema,
  starterItemsSchema,
} from "./schemas";
import {
  EVENT_FOLD_WINDOW_MS,
  recordStockEvent,
  recordStockEvents,
} from "./events";
import { getPlaceFinder } from "./queries";
import { answerToQuantity, type PantryAnswer } from "./pantry-review";
import { addPurchase } from "./restock";
import { estimateFreshness, restocked } from "./shelf-life";
import { freshnessLabel, readFreshness } from "./status";
import { kitchenContent, starterQuantity } from "./typical-content";

export type ActionState = { error?: string; ok?: boolean };

/**
 * `location`: dónde ha entrado, que casi nunca lo elige quien añade. `due`: lo que
 * suele aguantar, si no lleva fecha y se sabe. `usedUp`: lo que había se da por gastado.
 */
export async function addInventoryAction(
  _prev: ActionState,
  formData: FormData,
): Promise<
  ActionState & { location?: LocationType; due?: string; usedUp?: boolean }
> {
  const household = await getCurrentHousehold();
  if (!household) return { error: "No perteneces a ningún hogar." };
  const { userId } = await auth();

  const parsed = addInventorySchema.safeParse({
    name: formData.get("name"),
    categoryId: formData.get("categoryId") || undefined,
    location: formData.get("location") || undefined,
    unit: formData.get("unit"),
    quantity: formData.get("quantity"),
    expiryDate: formData.get("expiryDate") || undefined,
    minQuantity: formData.get("minQuantity") || undefined,
    packSize: formData.get("packSize") || undefined,
    contentSize: formData.get("contentSize") || undefined,
    contentUnit: formData.get("contentUnit") || undefined,
    contentIsEstimate: formData.get("contentIsEstimate") || undefined,
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Datos no válidos." };
  }
  const d = parsed.data;
  if (d.contentSize !== null && d.contentUnit === null) {
    return { error: "Elige la unidad del contenido (ml, l, g o kg)." };
  }
  const supabase = createServerSupabaseClient();
  const normalized = normalizeName(d.name);

  // Resolver el producto: reutilizar si ya existe en el catálogo, si no crearlo.
  // El contenido del catálogo hace de puente ud↔medida al sumar existencias.
  const { data: existing, error: selErr } = await supabase
    .from("products")
    .select(
      "id, default_location, pack_size, content_size, content_unit, content_is_estimate",
    )
    .eq("household_id", household.id)
    .eq("normalized_name", normalized)
    .maybeSingle();
  if (selErr) return { error: "Error al buscar el producto." };
  const location =
    d.location ?? existing?.default_location ?? (await getPlaceFinder())(d.name);

  // Pack (F4): solo aplica a productos contables (ud). El multiplicador de
  // entrada se usa en la compra (checkout / ticket), no en el alta manual: aquí
  // solo se PERSISTE el tamaño de pack para futuras compras.
  const packSize = d.unit === "ud" ? d.packSize : null;

  // Contenido por unidad: describe el envase de un producto que se CUENTA, así
  // que solo tiene sentido en 'ud' (en kg la medida ya es la cantidad). Se
  // guarda en pareja o no se guarda.
  const content =
    d.unit === "ud" && d.contentSize !== null && d.contentUnit !== null
      ? {
          content_size: d.contentSize,
          content_unit: d.contentUnit,
          content_is_estimate: d.contentIsEstimate,
        }
      : {
          content_size: null,
          content_unit: null,
          content_is_estimate: false,
        };

  let productId: string;
  if (existing) {
    productId = existing.id;
    const updates: {
      default_location?: LocationType;
      min_quantity?: number | null;
      category_id?: string;
      pack_size?: number | null;
      content_size?: number | null;
      content_unit?: UnitType | null;
      content_is_estimate?: boolean;
    } = {};
    // Elegir el sitio aquí también dice dónde se guarda (`rememberLocation`).
    if (d.location) updates.default_location = d.location;
    if (d.minQuantity !== null) updates.min_quantity = d.minQuantity;
    if (d.categoryId) updates.category_id = d.categoryId;
    if (d.unit === "ud") {
      updates.pack_size = packSize;
      // Solo si el alta trae contenido: un alta rápida sin ese campo no debe
      // borrar el que ya tenía el producto del catálogo.
      if (content.content_size !== null) Object.assign(updates, content);
    }
    if (Object.keys(updates).length > 0) {
      await supabase
        .from("products")
        .update(updates)
        .eq("household_id", household.id)
        .eq("id", productId);
    }
  } else {
    const { data: created, error: insErr } = await supabase
      .from("products")
      .insert({
        household_id: household.id,
        name: d.name,
        normalized_name: normalized,
        category_id: d.categoryId,
        default_unit: d.unit,
        default_location: location,
        min_quantity: d.minQuantity,
        pack_size: packSize,
        ...content,
      })
      .select("id")
      .single();
    if (insErr || !created) return { error: "No se pudo crear el producto." };
    productId = created.id;
  }

  // Existencias: si ya hay una fila en esa ubicación, sumar; si no, crearla.
  const { data: invExisting } = await supabase
    .from("inventory_items")
    .select("id, quantity, unit, expiry_date, reviewed_at, updated_at")
    .eq("household_id", household.id)
    .eq("product_id", productId)
    .eq("location", location)
    .maybeSingle();

  let expiry = d.expiryDate;
  let usedUp = false;
  if (invExisting) {
    // Lo que contiene cada unidad, de lo que se ha escrito ahora o de su ficha.
    const written = content.content_size === null ? existing : content;
    const recorded = Number(invExisting.quantity);
    usedUp =
      recorded > 0 &&
      usedUpBy(
        evidenceOf({ ...invExisting, location }, d.name),
        todayLocalISO(),
      );
    const left = usedUp ? 0 : recorded;
    const merged = addPurchase(
      { quantity: left, unit: invExisting.unit },
      { quantity: d.quantity, unit: d.unit },
      kitchenContent({
        name: d.name,
        pack_size: packSize ?? existing?.pack_size ?? null,
        content_size: written?.content_size ?? null,
        content_unit: written?.content_unit ?? null,
        content_is_estimate: written?.content_is_estimate ?? false,
      }),
    );
    if (merged === null) {
      return {
        error: `En esa ubicación ya lo tienes en ${UNIT_LABELS[invExisting.unit]}: añade en esa unidad, o edita la fila si quieres cambiarla.`,
      };
    }
    // De las caducidades, la MÁS PRÓXIMA: el aviso de «caduca pronto» no se
    // pierde porque el lote nuevo dure más (mismo criterio que la fusión).
    // Salvo que no quedara nada: esa fecha era del lote que se acabó.
    if (left > 0) expiry = earliestDate([expiry, invExisting.expiry_date]);
    const { error: updErr } = await supabase
      .from("inventory_items")
      .update({
        quantity: merged.quantity,
        unit: merged.unit,
        updated_by: userId,
        ...restocked(left === 0),
        expiry_date: expiry,
      })
      .eq("id", invExisting.id);
    if (updErr) return { error: "No se pudo añadir al inventario." };
  } else {
    const { error: invErr } = await supabase.from("inventory_items").insert({
      household_id: household.id,
      product_id: productId,
      location,
      quantity: d.quantity,
      unit: d.unit,
      expiry_date: d.expiryDate,
      updated_by: userId,
    });
    if (invErr) return { error: "No se pudo añadir al inventario." };
  }

  revalidatePath("/inventario");
  const freshness = readFreshness(
    estimateFreshness(d.name, {
      location,
      quantity: d.quantity,
      expiry_date: expiry,
      stocked_at: todayLocalISO(),
    }),
  );
  return {
    ok: true,
    location,
    due: freshness ? freshnessLabel(freshness) : undefined,
    usedUp,
  };
}

/**
 * Selector inicial "¿Qué tienes ya en casa?" (E12): crea en un gesto los
 * `inventory_items` reales de los productos que el usuario marca en el empty
 * state. Lo habitual de cada cosa (`starterQuantity`), unidad/ubicación por defecto
 * del producto, sin caducidad. `updated_by` = usuario actual.
 *
 * Los ids llegan del cliente pero se re-leen del catálogo del hogar (RLS +
 * filtro por household_id): el cliente solo dice QUÉ productos, nunca sus datos.
 * `on conflict (household_id, product_id, location) do nothing` lo hace
 * idempotente por si el producto ya tuviera existencias en esa ubicación.
 *
 * Con `toDishes` acaba en «Qué puedes cocinar» y no en el inventario. Va con
 * `redirect` porque así la pantalla nueva llega en la misma respuesta: navegando
 * después, desde el móvil, entre medias se veía el esqueleto del inventario.
 */
export async function addStarterItemsAction(
  productIds: string[],
  toDishes = false,
): Promise<ActionState & { added?: number }> {
  const household = await getCurrentHousehold();
  if (!household) return { error: "No perteneces a ningún hogar." };
  const { userId } = await auth();

  const parsed = starterItemsSchema.safeParse({ productIds });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Datos no válidos." };
  }

  const supabase = createServerSupabaseClient();
  const { data: products, error: prodErr } = await supabase
    .from("products")
    .select("id, name, default_unit, default_location")
    .eq("household_id", household.id)
    .in("id", parsed.data.productIds);
  if (prodErr) return { error: "No se pudieron cargar los productos." };
  if (!products || products.length === 0) {
    return { error: "No hay productos que añadir." };
  }

  const rows = products.map((p) => ({
    household_id: household.id,
    product_id: p.id,
    location: p.default_location,
    quantity: starterQuantity(p.name, p.default_unit),
    unit: p.default_unit,
    // Ya estaba en casa cuando se marcó, así que lleva por lo menos un día.
    stocked_at: shiftDays(todayLocalISO(), -1),
    updated_by: userId,
  }));

  const { data: inserted, error: insErr } = await supabase
    .from("inventory_items")
    .upsert(rows, {
      onConflict: "household_id,product_id,location",
      ignoreDuplicates: true,
    })
    .select("id");
  if (insErr) return { error: "No se pudieron añadir los productos." };

  revalidatePath("/inventario");
  if (toDishes) redirect("/inventario/platos");
  return { ok: true, added: inserted?.length ?? rows.length };
}

/** Lo que devuelve el stepper: la cantidad que quedó DE VERDAD en la fila. */
export type QuantityState = ActionState & {
  quantity?: number;
  /** `updated_at` de la fila tras escribir: fecha el número para la tarjeta. */
  updatedAt?: string;
};

/**
 * Subir de cero es haber comprado más, salvo que la fila se quedara a cero hace un
 * momento: entonces es corregir un «−» de más y todo sigue como estaba.
 */
function isNewStock(
  before: { quantity: number; updated_at: string },
  next: number,
): boolean {
  return (
    Number(before.quantity) === 0 &&
    next > 0 &&
    Date.now() - Date.parse(before.updated_at) > EVENT_FOLD_WINDOW_MS
  );
}

/** Cuántas veces se reintenta si la fila cambia entre la lectura y la escritura. */
const QUANTITY_ATTEMPTS = 3;

/**
 * El stepper de la tarjeta: suma o resta `delta` a lo que hay en la fila.
 *
 * Recibe un DELTA y no la cantidad final, y eso es todo el arreglo. Antes el
 * cliente mandaba el número absoluto que calculaba sobre el que tenía en
 * pantalla, y ese número podía ser viejo: la tarjeta se remonta al cambiar el
 * chip de estado, al plegar una ubicación o al buscar, y vuelve al valor con el
 * que cargó la página (esta acción no revalida). Leche en 3, dos «−» (base: 1),
 * tocar un chip → la tarjeta vuelve a decir 3, y el siguiente «−» escribía 2:
 * la base SUBÍA al pulsar menos y el historial apuntaba «Repuesto +1». Lo mismo
 * pasaba contra el otro móvil o contra lo dictado a Alexa, que la pantalla no
 * ve. Con un delta, lo que se escribe sale de lo que hay en la base, no de lo
 * que cree la pantalla.
 *
 * Leer y escribir son dos sentencias, así que la escritura va condicionada a
 * que la cantidad siga siendo la leída; si otra escritura se coló en medio, se
 * vuelve a leer (`QUANTITY_ATTEMPTS`). Devuelve la cantidad resultante para que
 * la tarjeta se ponga al día aunque partiera de un número viejo.
 */
export async function changeInventoryQuantityAction(
  id: string,
  delta: number,
): Promise<QuantityState> {
  if (!Number.isFinite(delta) || delta === 0 || Math.abs(delta) > 100_000) {
    return { error: "Cantidad no válida." };
  }
  const household = await getCurrentHousehold();
  if (!household) return { error: "No perteneces a ningún hogar." };
  const { userId } = await auth();
  const supabase = createServerSupabaseClient();

  for (let attempt = 0; attempt < QUANTITY_ATTEMPTS; attempt += 1) {
    const { data: prev, error: readErr } = await supabase
      .from("inventory_items")
      .select("household_id, product_id, quantity, unit, updated_at")
      .eq("household_id", household.id)
      .eq("id", id)
      .maybeSingle();
    if (readErr) return { error: "No se pudo actualizar la cantidad." };
    // Leer antes también cuenta filas: el otro móvil pudo borrar el producto, y
    // sin esto el número de la pantalla no lo respaldaría ninguna fila.
    if (!prev) return { error: "Ese producto ya no está en tu inventario." };

    const before = Number(prev.quantity);
    const next = Math.max(0, roundQuantity(before + delta));

    const { data: written, error } = await supabase
      .from("inventory_items")
      .update({
        quantity: next,
        updated_by: userId,
        ...(isNewStock(prev, next) ? restocked(true) : {}),
      })
      .eq("household_id", household.id)
      .eq("id", id)
      .eq("quantity", prev.quantity)
      .select("quantity, updated_at");
    if (error) return { error: "No se pudo actualizar la cantidad." };
    // Cero filas con la fila delante = alguien cambió la cantidad entre las dos
    // sentencias. Otra vuelta, sobre lo que haya ahora.
    if (!written || written.length === 0) continue;

    // Evento de movimiento con folding anti-ruido (F5): lo que cambió DE VERDAD
    // (el recorte a 0 cuenta), nunca lo que pidió el cliente.
    const moved = roundQuantity(next - before);
    if (moved !== 0) {
      await recordStockEvent(supabase, {
        householdId: prev.household_id,
        productId: prev.product_id,
        quantity: Math.abs(moved),
        unit: prev.unit,
        kind: moved < 0 ? "consumed" : "restocked",
        userId,
        fold: true,
      });
    }

    // Sin revalidatePath: el stepper es optimista en el cliente y persiste en
    // segundo plano; evita un refetch de toda la página en cada pulsación.
    return {
      ok: true,
      quantity: Number(written[0].quantity),
      updatedAt: written[0].updated_at,
    };
  }
  return { error: "La cantidad ha cambiado en otro dispositivo. Vuelve a intentarlo." };
}

export async function updateInventoryAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const household = await getCurrentHousehold();
  if (!household) return { error: "No perteneces a ningún hogar." };
  const { userId } = await auth();
  const parsed = editInventorySchema.safeParse({
    inventoryId: formData.get("inventoryId"),
    productId: formData.get("productId"),
    name: formData.get("name"),
    // OJO al quitar esta línea: sin ella el esquema da la categoría por ausente
    // y la resuelve a null, así que el update de abajo no es que ignore el
    // cambio, es que BORRA la categoría en cada guardado del panel.
    categoryId: formData.get("categoryId") || undefined,
    location: formData.get("location"),
    quantity: formData.get("quantity"),
    levelPicked: formData.get("levelPicked") || undefined,
    expiryDate: formData.get("expiryDate") || undefined,
    useSoon: formData.get("useSoon") || undefined,
    minQuantity: formData.get("minQuantity") || undefined,
    packSize: formData.get("packSize") || undefined,
    contentSize: formData.get("contentSize") || undefined,
    contentUnit: formData.get("contentUnit") || undefined,
    contentIsEstimate: formData.get("contentIsEstimate") || undefined,
    unit: formData.get("unit") || undefined,
    preferredChain: formData.get("preferredChain") || undefined,
    icon: formData.get("icon") || undefined,
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Datos no válidos." };
  }
  const d = parsed.data;
  if (d.contentSize !== null && d.contentUnit === null) {
    return { error: "Elige la unidad del contenido (ml, l, g o kg)." };
  }
  // Icono manual (L16): solo se acepta un slug conocido del registro; cualquier
  // otra cosa se ignora (null = automático), nunca bloquea el guardado.
  const icon = isKnownIcon(d.icon) ? d.icon : null;
  const supabase = createServerSupabaseClient();

  // Renombrar el producto si cambió el nombre. La unicidad es por
  // (household_id, normalized_name): si el nuevo nombre choca con otro producto
  // del catálogo, rechazamos en vez de fusionar (evita perder datos enlazados).
  const normalized = normalizeName(d.name);
  const { data: clash } = await supabase
    .from("products")
    .select("id")
    .eq("household_id", household.id)
    .eq("normalized_name", normalized)
    .neq("id", d.productId)
    .maybeSingle();
  if (clash) {
    return { error: "Ya existe otro producto con ese nombre." };
  }
  const productUpdate: {
    name: string;
    normalized_name: string;
    category_id: string | null;
    min_quantity: number | null;
    preferred_chain: string | null;
    icon: string | null;
    pack_size?: number | null;
    content_size?: number | null;
    content_unit?: UnitType | null;
    content_is_estimate?: boolean;
    default_unit?: UnitType;
  } = {
    name: d.name,
    normalized_name: normalized,
    category_id: d.categoryId,
    min_quantity: d.minQuantity,
    // Tienda preferida (L15); null lo limpia (sin preferencia).
    preferred_chain: d.preferredChain,
    // Icono manual (L16); null lo limpia (vuelve al automático).
    icon,
  };
  // Pack (F4): solo se toca para filas contables (ud); null lo limpia.
  if (d.unit === "ud") productUpdate.pack_size = d.packSize;
  // Contenido por unidad: mismo trato. Aquí el campo SÍ está en el formulario,
  // así que vaciarlo limpia el contenido (a diferencia del alta rápida).
  if (d.unit === "ud") {
    const hasContent = d.contentSize !== null && d.contentUnit !== null;
    productUpdate.content_size = hasContent ? d.contentSize : null;
    productUpdate.content_unit = hasContent ? d.contentUnit : null;
    // Sin contenido la bandera no puede quedar en true (lo impide la
    // restricción `products_content_estimate_needs_content`).
    productUpdate.content_is_estimate = hasContent && d.contentIsEstimate;
  }
  // La unidad de la fila editada pasa a ser la del producto: es la que usarán
  // las próximas compras y sugerencias, y dejarlas desalineadas reproduciría el
  // conflicto de unidades en el siguiente ticket.
  if (d.unit) productUpdate.default_unit = d.unit;
  const { error: prodErr } = await supabase
    .from("products")
    .update(productUpdate)
    .eq("household_id", household.id)
    .eq("id", d.productId);
  if (prodErr) return { error: "No se pudo guardar el nombre." };

  // La tienda preferida entra en la cadena efectiva del aviso de ahorro; al poder
  // cambiar aquí, rematerializamos las señales de precio de este producto
  // (best-effort; el aviso reaparece igualmente al confirmar el próximo ticket).
  await refreshPriceInsights(supabase, household.id, [d.productId]);

  const saved = await saveRow(supabase, household.id, userId, {
    id: d.inventoryId,
    location: d.location,
    quantity: d.quantity,
    isMove: d.levelPicked,
    unit: d.unit,
    expiryDate: d.expiryDate,
    useSoon: d.useSoon,
  });
  if (saved.error) return { error: saved.error };
  /*
    Aquí el «ok» sobre cero filas era peor que en el stepper, porque este
    formulario ya ha escrito ANTES en `products` (nombre, unidad, mínimo,
    envase). Si la fila de inventario desapareció entre tanto, el producto
    quedaba renombrado y la fila sin actualizar —un guardado a medias— y la
    pantalla decía «Cambios guardados» sobre las dos cosas.

    No se puede deshacer lo de `products` (no hay transacción), así que lo que
    toca es decir exactamente qué pasó en vez de fingir que todo fue bien.
  */
  if (saved.gone) {
    return {
      error:
        "Ese producto ya no está en tu inventario: se guardaron sus datos, pero no la cantidad ni la caducidad.",
    };
  }

  revalidatePath("/inventario");
  return { ok: true };
}

/**
 * Guarda una fila del inventario y, si cambia de sitio, la junta con la que ya
 * hubiera allí: hay una por producto y sitio (unique household_id, product_id,
 * location). Lo comparten la ficha y «Qué gastar primero», que no toca ni la
 * cantidad ni la unidad.
 *
 * `gone` es que la fila ya no estaba; qué se dice entonces lo sabe quien llama.
 */
async function saveRow(
  supabase: ReturnType<typeof createServerSupabaseClient>,
  householdId: string,
  userId: string | null,
  next: {
    id: string;
    location: LocationType;
    expiryDate: string | null;
    useSoon: boolean;
    quantity?: number;
    /** El cambio de cantidad es algo gastado o repuesto (ver `events.ts`). */
    isMove?: boolean;
    unit?: UnitType;
  },
): Promise<{ error?: string; gone?: boolean }> {
  const { data: before, error: readErr } = await supabase
    .from("inventory_items")
    .select("product_id, location, quantity, unit, stocked_at, updated_at")
    .eq("household_id", householdId)
    .eq("id", next.id)
    .maybeSingle();
  if (readErr) return { error: "No se pudo guardar." };
  if (!before) return { gone: true };

  const quantity = next.quantity ?? Number(before.quantity);
  const unit = next.unit ?? before.unit;
  const moves = before.location !== next.location;
  const leavesFreezer = moves && before.location === "freezer";
  // Cuenta desde hoy lo recién comprado y lo que sale del congelador, donde el
  // tiempo no corría. Lo demás sigue con el día que tenía.
  const startsToday = isNewStock(before, quantity) || leavesFreezer;
  const stockedAt = startsToday ? todayLocalISO() : before.stocked_at;

  const { data: occupant } = moves
    ? await supabase
        .from("inventory_items")
        .select("id, quantity, unit, expiry_date, use_soon, stocked_at")
        .eq("household_id", householdId)
        .eq("product_id", before.product_id)
        .eq("location", next.location)
        .maybeSingle()
    : { data: null };

  // Sumar magnitudes de unidades distintas (2 ud + 0,7 kg) daría un número sin
  // significado, así que se rechaza en vez de fusionar a ciegas. Pero solo hay
  // conflicto REAL si ambas filas tienen stock: una fila a cero no aporta
  // magnitud, así que se elimina y el movimiento sigue (su historial vive en
  // inventory_events, no se pierde). Sin esto, la fila agotada que dejaba una
  // fusión de duplicados bloqueaba el movimiento sin nada visible que unificar.
  let target = occupant;
  if (target && target.unit !== unit) {
    if (Number(target.quantity) === 0) {
      const { error: delErr } = await supabase
        .from("inventory_items")
        .delete()
        .eq("household_id", householdId)
        .eq("id", target.id);
      if (delErr) return { error: "No se pudo mover el producto." };
      target = null;
    } else if (quantity === 0) {
      // La fila movida es la vacía: quitarla y dejar intacta la del destino.
      const { error: delErr } = await supabase
        .from("inventory_items")
        .delete()
        .eq("household_id", householdId)
        .eq("id", next.id);
      return delErr ? { error: "No se pudo mover el producto." } : {};
    } else {
      return {
        error: `En ${LOCATION_LABELS[next.location].toLowerCase()} ya tienes ${formatQuantity(Number(target.quantity), target.unit)} de este producto, y esta fila va en ${UNIT_LABELS[unit]}. Unifica las unidades antes de moverlo.`,
      };
    }
  }

  if (target) {
    // De las caducidades, la MÁS PRÓXIMA, y «gastar pronto» sobrevive si
    // cualquiera de las dos filas lo tenía: fusionar no puede apagar un aviso
    // (mismo criterio que mergeInventoryRowsAction). Antes los valores del
    // formulario pisaban los del destino: mover una fila sin fecha encima de
    // «caduca el sábado» borraba la fecha.
    // Un destino a cero no aporta lote: su fecha y su aviso eran de lo que se
    // acabó, así que mandan los de la fila movida.
    const targetEmpty = Number(target.quantity) === 0;
    const { error: mergeErr } = await supabase
      .from("inventory_items")
      .update({
        quantity: Number(target.quantity) + quantity,
        expiry_date: targetEmpty
          ? next.expiryDate
          : earliestDate([next.expiryDate, target.expiry_date]),
        use_soon: next.useSoon || (!targetEmpty && target.use_soon),
        stocked_at: earliestDate([
          quantity > 0 ? stockedAt : null,
          targetEmpty ? null : target.stocked_at,
        ]),
        updated_by: userId,
      })
      .eq("household_id", householdId)
      .eq("id", target.id);
    if (mergeErr) return { error: "No se pudo mover el producto." };
    await supabase
      .from("inventory_items")
      .delete()
      .eq("household_id", householdId)
      .eq("id", next.id);
  } else {
    const { data: written, error: invErr } = await supabase
      .from("inventory_items")
      .update({
        location: next.location,
        ...(next.quantity === undefined ? {} : { quantity }),
        ...(next.unit ? { unit } : {}),
        expiry_date: next.expiryDate,
        use_soon: next.useSoon,
        ...(startsToday ? { stocked_at: stockedAt } : {}),
        updated_by: userId,
      })
      .eq("household_id", householdId)
      .eq("id", next.id)
      .select("id");
    if (invErr) return { error: "No se pudo guardar." };
    if (!written || written.length === 0) return { gone: true };
  }

  if (next.isMove && unit === before.unit) {
    const moved = roundQuantity(quantity - Number(before.quantity));
    await recordStockEvent(supabase, {
      householdId,
      productId: before.product_id,
      quantity: Math.abs(moved),
      unit,
      kind: moved < 0 ? "consumed" : "restocked",
      userId,
      fold: true,
    });
  }

  // Lo que sale del congelador para gastarlo no cambia de sitio habitual: la
  // próxima vez se congelará igual. Salvo que entrara hoy, que es corregir.
  if (moves && (!leavesFreezer || before.stocked_at === todayLocalISO())) {
    await rememberLocation(
      supabase,
      householdId,
      before.product_id,
      next.location,
    );
  }
  return {};
}

/**
 * Apunta dónde se guarda un producto, que es donde entrará la próxima compra. Sin
 * esto todo volvía a su sitio de nacimiento, casi siempre la despensa: lo movido
 * salía duplicado y el pollo que se congela cada semana avisaba cada semana.
 *
 * No se mira si falla: lo que se ha pedido, mover la fila, ya está hecho.
 */
async function rememberLocation(
  supabase: ReturnType<typeof createServerSupabaseClient>,
  householdId: string,
  productId: string,
  location: LocationType,
): Promise<void> {
  await supabase
    .from("products")
    .update({ default_location: location })
    .eq("household_id", householdId)
    .eq("id", productId);
}

/**
 * Ancla/desancla un producto en "Mis habituales" del usuario actual (E5). Es un
 * toggle: si ya está anclado lo quita, si no lo añade. La RLS garantiza que un
 * usuario solo toca sus propios pines dentro de su hogar.
 */
export async function togglePinAction(
  productId: string,
): Promise<ActionState & { pinned?: boolean }> {
  const household = await getCurrentHousehold();
  if (!household) return { error: "No perteneces a ningún hogar." };
  const { userId } = await auth();
  if (!userId) return { error: "No autenticado." };
  const supabase = createServerSupabaseClient();

  // El productId llega del cliente: comprobamos que es del hogar activo antes de
  // anclarlo (la RLS del pin solo mira user_id + membresía, no que el producto
  // sea de ESTE hogar), para no crear pines inconsistentes entre hogares.
  const { data: product } = await supabase
    .from("products")
    .select("id")
    .eq("household_id", household.id)
    .eq("id", productId)
    .maybeSingle();
  if (!product) return { error: "Producto no válido." };

  const { data: existing } = await supabase
    .from("user_pinned_products")
    .select("product_id")
    .eq("user_id", userId)
    .eq("product_id", productId)
    .maybeSingle();

  if (existing) {
    const { error } = await supabase
      .from("user_pinned_products")
      .delete()
      .eq("user_id", userId)
      .eq("product_id", productId);
    if (error) return { error: "No se pudo desanclar." };
    revalidatePath("/inventario");
    return { ok: true, pinned: false };
  }

  const { error } = await supabase.from("user_pinned_products").insert({
    user_id: userId,
    household_id: household.id,
    product_id: productId,
  });
  if (error) return { error: "No se pudo anclar." };
  revalidatePath("/inventario");
  return { ok: true, pinned: true };
}

/** Producto candidato para fusionar (forma mínima del combobox). */
export type MergeCandidate = {
  id: string;
  name: string;
  normalizedName: string;
  defaultLocation: LocationType;
  defaultUnit: UnitType;
  purchaseCount: number;
};

/** Otros productos del hogar (todos menos el actual), para el combobox de fusión (E9). */
export async function getMergeCandidatesAction(
  excludeProductId: string,
): Promise<MergeCandidate[]> {
  const catalog = await getProductCatalog();
  return catalog
    .filter((p) => p.id !== excludeProductId)
    .map((p) => ({
      id: p.id,
      name: p.name,
      normalizedName: p.normalizedName,
      defaultLocation: p.defaultLocation,
      defaultUnit: p.defaultUnit,
      purchaseCount: p.purchaseCount,
    }));
}

/** Fila del MISMO producto viviendo en otra ubicación. */
export type SameProductRow = {
  id: string;
  location: LocationType;
  quantity: number;
  unit: UnitType;
};

/**
 * Otras filas del mismo producto, en otras ubicaciones.
 *
 * El inventario es POR ubicación (unique household_id, product_id, location),
 * así que ver «Plátano» dos veces en la lista no significa que haya dos
 * productos en el catálogo: casi siempre es uno solo repartido entre la nevera
 * y la despensa. Y esa lectura no se puede hacer desde la ficha, porque el
 * combobox de «Fusionar con otro producto» —que arregla el otro problema, el
 * del catálogo duplicado— excluye precisamente el producto que se está mirando.
 * El resultado era un callejón sin salida: dos filas idénticas y un buscador
 * que nunca encuentra la de al lado.
 */
export async function getSameProductRowsAction(
  productId: string,
  excludeInventoryId: string,
): Promise<SameProductRow[]> {
  const household = await getCurrentHousehold();
  if (!household) return [];
  const supabase = createServerSupabaseClient();
  const { data } = await supabase
    .from("inventory_items")
    .select("id, location, quantity, unit")
    .eq("household_id", household.id)
    .eq("product_id", productId)
    .neq("id", excludeInventoryId);
  return (data ?? []).map((r) => ({
    id: r.id,
    location: r.location,
    quantity: Number(r.quantity),
    unit: r.unit,
  }));
}

/**
 * Junta en UNA sola fila el mismo producto repartido por varias ubicaciones:
 * todo se acumula en la de `targetInventoryId` y las demás desaparecen. No es
 * una fusión de catálogo (el producto siempre fue uno), así que no toca precios
 * ni aliases; tampoco anota un evento de stock, porque el total del hogar no
 * cambia — solo deja de estar en dos sitios.
 */
export async function mergeInventoryRowsAction(
  targetInventoryId: string,
): Promise<ActionState> {
  const household = await getCurrentHousehold();
  if (!household) return { error: "No perteneces a ningún hogar." };
  const { userId } = await auth();
  const supabase = createServerSupabaseClient();

  const { data: target } = await supabase
    .from("inventory_items")
    .select(
      "id, product_id, location, quantity, unit, expiry_date, use_soon, stocked_at",
    )
    .eq("household_id", household.id)
    .eq("id", targetInventoryId)
    .maybeSingle();
  if (!target) return { error: "Producto no encontrado." };

  const { data: othersData, error: othersErr } = await supabase
    .from("inventory_items")
    .select("id, location, quantity, unit, expiry_date, use_soon, stocked_at")
    .eq("household_id", household.id)
    .eq("product_id", target.product_id)
    .neq("id", target.id);
  if (othersErr) return { error: "No se pudo juntar el producto." };
  const others = othersData ?? [];
  if (others.length === 0) return { ok: true };

  // Sumar magnitudes de unidades distintas (2 ud + 0,7 kg) daría un número sin
  // significado. Pero solo hay conflicto REAL entre filas CON stock: una a cero
  // no aporta magnitud, así que se absorbe sin mirar su unidad (su historial
  // vive en inventory_events, no se pierde). Ese detalle importa porque la fila
  // agotada es justo el residuo que dejan las compras y los ajustes.
  const stocked = [target, ...others].filter((r) => Number(r.quantity) > 0);
  const units = new Set(stocked.map((r) => r.unit));
  if (units.size > 1) {
    const detail = stocked
      .map(
        (r) =>
          `${formatQuantity(Number(r.quantity), r.unit)} en ${LOCATION_LABELS[
            r.location
          ].toLowerCase()}`,
      )
      .join(" y ");
    return {
      error: `No se pueden sumar unidades distintas (${detail}). Unifica las unidades antes de juntarlo.`,
    };
  }

  // Caducidad y avisos los ponen SOLO las filas con stock: la fecha de una fila
  // agotada describe un lote que ya no existe, y heredarla dejaría 10 plátanos
  // recién comprados marcados como caducados. Con todo a cero no hay nada que
  // heredar y sobrevive lo que ya tenía el destino.
  const contributing = stocked.length > 0 ? stocked : [target];
  // La unidad la manda el stock, que puede no ser la del destino: absorber 2 kg
  // en una fila vacía marcada en «ud» la dejaría mintiendo.
  const mergedUnit = contributing[0].unit;
  const mergedQuantity = stocked.reduce((sum, r) => sum + Number(r.quantity), 0);
  // De las fechas, la MÁS PRÓXIMA: quedarse la del destino escondería el lote
  // que caduca esta semana, que es el aviso por el que existe la pantalla.
  const mergedExpiry = earliestDate(contributing.map((r) => r.expiry_date));
  const mergedUseSoon = contributing.some((r) => r.use_soon);

  const { error: updErr } = await supabase
    .from("inventory_items")
    .update({
      quantity: mergedQuantity,
      unit: mergedUnit,
      expiry_date: mergedExpiry,
      use_soon: mergedUseSoon,
      stocked_at: earliestDate(contributing.map((r) => r.stocked_at)),
      updated_by: userId,
    })
    .eq("household_id", household.id)
    .eq("id", target.id);
  if (updErr) return { error: "No se pudo juntar el producto." };

  const { error: delErr } = await supabase
    .from("inventory_items")
    .delete()
    .eq("household_id", household.id)
    .in(
      "id",
      others.map((r) => r.id),
    );
  if (delErr) return { error: "No se pudo juntar el producto." };
  await rememberLocation(
    supabase,
    household.id,
    target.product_id,
    target.location,
  );

  revalidatePath("/inventario");
  return { ok: true };
}

/**
 * Fusiona un producto (origen) en otro (destino) vía el RPC transaccional
 * `merge_products` (E9): repunta historial de precios, inventario, aliases,
 * recetas, lista y pines; suma habitualidad; borra el origen. Las guardas de
 * hogar viven en el RPC (security definer).
 */
export async function mergeProductsAction(
  sourceProductId: string,
  targetProductId: string,
): Promise<ActionState> {
  const supabase = createServerSupabaseClient();
  const { error } = await supabase.rpc("merge_products", {
    p_source: sourceProductId,
    p_target: targetProductId,
  });
  if (error) {
    const messages: Record<string, string> = {
      same_product: "No puedes fusionar un producto consigo mismo.",
      product_not_found: "Producto no encontrado.",
      different_household: "Los productos son de hogares distintos.",
      not_a_member: "No perteneces a este hogar.",
      not_authenticated: "No autenticado.",
      // Desde 20260923150000: antes se perdía el stock del origen.
      unit_conflict:
        "Los dos tienen existencias en el mismo sitio con unidades distintas. Unifica las unidades antes de fusionarlos.",
    };
    const key = Object.keys(messages).find((k) => error.message.includes(k));
    return { error: key ? messages[key] : "No se pudieron fusionar los productos." };
  }

  // El destino absorbe el histórico del origen → sus señales de precio cambian.
  // Rematerializamos solo el destino (best-effort).
  const household = await getCurrentHousehold();
  if (household) {
    await refreshPriceInsights(supabase, household.id, [targetProductId]);
  }

  revalidatePath("/inventario");
  revalidatePath("/precios");
  revalidatePath("/perfil");
  return { ok: true };
}

/**
 * Elimina un ítem del inventario y registra la baja. Toda baja desde la app se
 * anota como 'consumed': la app ya no distingue si lo que quedaba se consumió o
 * se tiró, así que tampoco se pregunta. El valor 'discarded' sigue existiendo en
 * la base porque hay eventos antiguos y porque la skill de Alexa lo usa, pero
 * ninguna pantalla lo cuenta aparte. Solo se registra evento si quedaba
 * cantidad > 0.
 */
export async function deleteInventoryAction(id: string): Promise<ActionState> {
  const household = await getCurrentHousehold();
  if (!household) return { error: "No perteneces a ningún hogar." };
  const { userId } = await auth();
  const supabase = createServerSupabaseClient();

  // Cantidad/unidad/producto antes de borrar, para el evento de baja.
  const { data: item } = await supabase
    .from("inventory_items")
    .select("product_id, quantity, unit")
    .eq("household_id", household.id)
    .eq("id", id)
    .maybeSingle();

  const { error } = await supabase
    .from("inventory_items")
    .delete()
    .eq("household_id", household.id)
    .eq("id", id);
  if (error) return { error: "No se pudo eliminar." };

  if (item && Number(item.quantity) > 0) {
    await supabase.from("inventory_events").insert({
      household_id: household.id,
      product_id: item.product_id,
      quantity: Number(item.quantity),
      unit: item.unit,
      kind: "consumed",
      created_by: userId,
    });
  }

  revalidatePath("/inventario");
  revalidatePath("/precios");
  revalidatePath("/perfil");
  return { ok: true };
}

export type ExpiryReviewUpdate = {
  id: string;
  expiryDate: string | null;
  useSoon: boolean;
  location: LocationType;
};

/**
 * Lo que se ha corregido en «Qué gastar primero», tras la compra: la fecha del
 * envase, el «consumir pronto» y si va al congelador, solo de las filas que se han
 * tocado y si son del hogar activo. Sin nada tocado, la pantalla no llama aquí.
 */
export async function saveExpiryReviewAction(
  updates: ExpiryReviewUpdate[],
): Promise<ActionState> {
  const household = await getCurrentHousehold();
  if (!household) return { error: "No perteneces a ningún hogar." };
  const { userId } = await auth();

  const parsed = expiryReviewSchema.safeParse({ updates });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Datos no válidos." };
  }

  const supabase = createServerSupabaseClient();
  let guardadas = 0;
  let fallo: string | undefined;
  for (const update of parsed.data.updates) {
    const saved = await saveRow(supabase, household.id, userId, update);
    if (saved.error) fallo ??= saved.error;
    else if (!saved.gone) guardadas += 1;
  }
  if (guardadas > 0) revalidatePath("/inventario");
  if (fallo) return { error: fallo };

  /*
    A esta pantalla se llega con una lista de ids en la URL, así que entre que se
    abre y se pulsa «Listo» cabe de todo: que el otro móvil borre esos productos,
    o que la URL se haya compartido y lleve ids de otro hogar. Con el bucle sin
    contar nada, la app decía que las fechas estaban guardadas y no lo estaban.

    No se exige que se guarden TODAS —que una fila de tres haya desaparecido no
    invalida las otras dos— pero ninguna de tres no es un éxito, es no haber
    hecho nada.
  */
  if (guardadas === 0) {
    return { error: "Esos productos ya no están en tu inventario." };
  }
  return { ok: true };
}

/**
 * Guarda UNA respuesta del repaso semanal de despensa.
 *
 * Va de una en una y no en lote a propósito: el repaso son ocho preguntas que se
 * contestan de un toque, y quien abandona a la cuarta no debe perder las tres
 * anteriores. En lote, cerrar el sheet a medias tiraría todo el trabajo — y este
 * es un ritual que se gana o se pierde por lo que cuesta la primera vez.
 *
 * Las tres respuestas sellan `reviewed_at`, incluida «queda», que no cambia
 * ningún otro valor de la fila: ese sello es lo único que impide que la semana
 * siguiente vuelva la misma pregunta (ver `pantry-review.ts` y
 * `npm run check:repaso`). Solo «se acabó» toca la cantidad.
 */
export async function savePantryReviewAction(
  id: string,
  answer: PantryAnswer,
): Promise<ActionState> {
  if (answer !== "have" && answer !== "low" && answer !== "out") {
    return { error: "Respuesta no válida." };
  }
  const household = await getCurrentHousehold();
  if (!household) return { error: "No perteneces a ningún hogar." };
  const { userId } = await auth();
  const supabase = createServerSupabaseClient();

  // Se lee antes de escribir por dos motivos: el evento necesita el producto, la
  // unidad y la cantidad que había (el delta se calcula SIEMPRE en el servidor),
  // y hace falta saber si la fila sigue existiendo en ESTE hogar. Sin la lectura,
  // un update que no encuentra fila no es un error para Supabase y la pantalla
  // daría por guardada una respuesta que no se escribió en ninguna parte —basta
  // que el otro móvil haya borrado el producto mientras tenías el repaso abierto.
  //
  // La escritura va condicionada a la cantidad leída (como el stepper): «Se
  // acabó» deja la fila a cero pase lo que pase, pero el consumo que se anota
  // es lo que había, y si el otro móvil tocó el stepper entre medias el evento
  // contaría un número viejo. Si la fila cambió, se relee y se reintenta.
  const nueva = answerToQuantity(answer);
  let prev: { product_id: string; quantity: number; unit: UnitType } | null =
    null;
  for (let intento = 0; intento < 3 && !prev; intento++) {
    const { data: leida } = await supabase
      .from("inventory_items")
      .select("product_id, quantity, unit")
      .eq("household_id", household.id)
      .eq("id", id)
      .maybeSingle();
    if (!leida) return { error: "Ese producto ya no está en tu inventario." };

    const { data: tocadas, error } = await supabase
      .from("inventory_items")
      .update({
        reviewed_at: new Date().toISOString(),
        updated_by: userId,
        ...(nueva === null ? {} : { quantity: nueva }),
      })
      .eq("household_id", household.id)
      .eq("id", id)
      .eq("quantity", leida.quantity)
      .select("id");
    if (error) return { error: "No se pudo guardar la respuesta." };
    if (tocadas && tocadas.length > 0) prev = leida;
  }
  if (!prev) return { error: "No se pudo guardar la respuesta." };

  // Lo que se ha acabado salió de casa de verdad, aunque nadie sepa cuándo: se
  // anota igual que el borrado de una fila con stock. SIN `fold`, porque agrupar
  // esta corrección con el último movimiento del stepper mezclaría dos cosas
  // distintas (ver el aviso de `events.ts`).
  if (answer === "out" && Number(prev.quantity) > 0) {
    await recordStockEvent(supabase, {
      householdId: household.id,
      productId: prev.product_id,
      quantity: Number(prev.quantity),
      unit: prev.unit,
      kind: "consumed",
      userId,
    });
  }

  // El sello del hogar se pone en CADA respuesta, no al cerrar el repaso: es lo
  // que hace que la tarjeta no vuelva a salir esta semana, y si dependiera de un
  // paso final, quien contesta cuatro y se va se encontraría la pregunta otra
  // vez. Es un timestamp, así que reescribirlo ocho veces no cuesta nada.
  await sealPantryReview(supabase, household.id);

  // Medición de uso: una respuesta por evento, y es de ahí de donde sale si el
  // repaso se termina (respuestas frente a los productos ofrecidos al abrirlo).
  // Solo la respuesta, no el producto: el informe cuenta, no mira qué hay en
  // casa de nadie.
  trackUsage(household.id, {
    name: "pantry_review_answered",
    props: { answer },
  });

  // Sin revalidatePath: el repaso vive en el shell y pinta lo que ya tiene en
  // memoria; refrescar en cada respuesta haría desaparecer el sheet a media
  // pregunta (el mismo motivo por el que el repaso de platos aplaza el refresco
  // al cierre). Lo refresca el cliente al cerrar.
  return { ok: true };
}

/**
 * Anota que en esta casa se ha repasado la despensa: calla la tarjeta hasta la semana
 * que viene.
 *
 * Su fallo NO se devuelve como error: las respuestas ya están guardadas en su fila,
 * y revertirlas en pantalla por el sello del hogar sería mentir al revés. Pero
 * tampoco se calla: sin sello la tarjeta vuelve con los ocho siguientes. Así estuvo
 * en producción desde el primer día sin que nada lo dijera: faltaba el grant de la
 * columna (migración `20260923085437_repaso_despensa_permisos.sql`) y el `await`
 * tiraba el error.
 */
async function sealPantryReview(
  supabase: ReturnType<typeof createServerSupabaseClient>,
  householdId: string,
): Promise<void> {
  const { error } = await supabase
    .from("households")
    .update({ pantry_reviewed_at: new Date().toISOString() })
    .eq("id", householdId);
  if (error) {
    console.error("Repaso de despensa: no se pudo sellar la semana:", error);
  }
}

/** Ids por escritura al poner la despensa al día: van en la dirección. */
const CATCH_UP_CHUNK = 100;

/**
 * Guarda «¿Qué tienes en casa?»: lo marcado sigue ahí y lo demás se ha acabado. Qué
 * le toca a cada fila lo decide `planCatchUp`.
 *
 * Aquí las respuestas van juntas, al revés que en el repaso: sin marcar quiere decir
 * «no hay» solo cuando se ha terminado de mirar. Si se corta a medias, basta con
 * volver a guardar: lo ya escrito dice lo mismo que lo marcado.
 *
 * @param from La pantalla entera; lo que el repaso de la semana pregunta de golpe,
 * porque puede que ya no quede; o un producto desde su ficha, que no cuenta como haber
 * repasado la despensa.
 * @returns `gone`: cuántas se han acabado. `conflicts`: cuántas no se han tocado
 * porque alguien las ha cambiado mientras tanto y dice lo contrario.
 */
export async function savePantryCatchUpAction(
  answers: CatchUpAnswer[],
  from: "page" | "review" | "item" = "page",
): Promise<ActionState & { gone?: number; conflicts?: number }> {
  const household = await getCurrentHousehold();
  if (!household) return { error: "No perteneces a ningún hogar." };
  const { userId } = await auth();

  const parsed = catchUpSchema.safeParse({ answers, from });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Datos no válidos." };
  }

  const supabase = createServerSupabaseClient();
  const { data, error } = await supabase
    .from("inventory_items")
    .select(
      "id, product_id, location, quantity, unit, expiry_date, reviewed_at, updated_at, product:products(name)",
    )
    .eq("household_id", household.id);
  if (error) return { error: "No se pudo guardar la despensa." };

  const wanted = new Set(parsed.data.answers.map((a) => a.id));
  const rows = data
    .filter((r) => wanted.has(r.id))
    .map((r) => ({
      ...evidenceOf(r, r.product?.name ?? ""),
      id: r.id,
      productId: r.product_id,
      quantity: Number(r.quantity),
      unit: r.unit,
    }));
  if (rows.length === 0) {
    return { error: "Esos productos ya no están en tu inventario." };
  }

  const plan = planCatchUp(rows, parsed.data.answers, nowMs());
  // Ya estaba en casa cuando se marcó, así que lleva por lo menos un día.
  const bought = restocked(true, shiftDays(todayLocalISO(), -1));
  const units = [...new Set(plan.returned.map((r) => r.unit))];
  const writes = [
    { rows: plan.gone, patch: { quantity: 0 } },
    { rows: plan.kept, patch: {} },
    { rows: plan.renewed, patch: bought },
    // Cuánto hay no lo ha dicho nadie: lo que suma un «+».
    ...units.map((unit) => ({
      rows: plan.returned.filter((r) => r.unit === unit),
      patch: { ...bought, quantity: quantityStep(unit) },
    })),
  ].flatMap(({ rows, patch }) =>
    Array.from({ length: Math.ceil(rows.length / CATCH_UP_CHUNK) }, (_, i) => ({
      ids: rows
        .slice(i * CATCH_UP_CHUNK, (i + 1) * CATCH_UP_CHUNK)
        .map((r) => r.id),
      patch,
    })),
  );

  const seen = { reviewed_at: new Date().toISOString(), updated_by: userId };
  // Lo que alguien cambie después de leerlo aquí lleva una fecha posterior a todas.
  const newest = rows.map((r) => r.updatedAt).sort().at(-1)!;
  const results = await Promise.all(
    writes.map(({ ids, patch }) =>
      supabase
        .from("inventory_items")
        .update({ ...seen, ...patch })
        .eq("household_id", household.id)
        .in("id", ids)
        .lte("updated_at", newest)
        .select("id"),
    ),
  );
  const written = new Set(
    results.flatMap((r) => (r.data ?? []).map((row) => row.id)),
  );

  const gone = plan.gone.filter((r) => written.has(r.id));
  await recordStockEvents(
    supabase,
    gone.map((r) => ({
      householdId: household.id,
      productId: r.productId,
      quantity: r.quantity,
      unit: r.unit,
      kind: "consumed" as const,
      userId,
    })),
  );
  // También si no se ha escrito nada porque alguien se ha adelantado: se le dice que
  // mire cómo ha quedado, y tiene que verlo. Lo de la página cambia lo que dicen casi
  // todas las pantallas, y el aviso del shell. Desde el repaso no: lo hace él al cerrarse.
  if (from === "page") revalidatePath("/", "layout");
  if (from === "item") revalidatePath("/inventario");
  if (results.some((r) => r.error)) {
    return { error: "No se pudo guardar todo. Vuelve a intentarlo." };
  }
  if (from !== "item") await sealPantryReview(supabase, household.id);
  if (from === "review") {
    trackUsage(household.id, {
      name: "pantry_review_answered",
      props: {
        answer: "together",
        count: rows.length,
        here: plan.kept.length + plan.renewed.length + plan.returned.length,
      },
    });
  }

  const planned = writes.flatMap((w) => w.ids);
  return {
    ok: true,
    gone: gone.length,
    conflicts:
      plan.conflicts.length + planned.filter((id) => !written.has(id)).length,
  };
}

/**
 * "No volver a preguntar" del repaso de despensa: lo apaga para todo el hogar.
 * Por hogar y no por usuario, igual que el repaso de platos — la despensa es de
 * la casa, y si uno decide que no quiere la pregunta el otro tampoco tiene que
 * contestarla. Se reactiva en Ajustes.
 */
export async function setPantryReviewEnabledAction(
  enabled: boolean,
): Promise<ActionState> {
  const household = await getCurrentHousehold();
  if (!household) return { error: "No perteneces a ningún hogar." };
  const supabase = createServerSupabaseClient();
  const { data, error } = await supabase
    .from("households")
    .update({ pantry_review_enabled: enabled })
    .eq("id", household.id)
    .select("id");
  if (error || !data || data.length === 0) {
    return { error: "No se pudo guardar la preferencia." };
  }
  trackUsage(household.id, {
    name: enabled ? "pantry_review_enabled" : "pantry_review_disabled",
  });
  revalidatePath("/ajustes");
  revalidatePath("/inventario");
  return { ok: true };
}
