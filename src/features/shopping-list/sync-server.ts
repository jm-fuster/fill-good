import "server-only";

import { auth } from "@clerk/nextjs/server";
import type { SupabaseClient } from "@supabase/supabase-js";

import { logFailure } from "@/lib/failure-log";
import { normalizeName } from "@/lib/normalize";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import type { Database } from "@/lib/supabase/types";
import type { ListTarget } from "./items";
import { findSame, unitsMatch, type MergeRow } from "./merge";
import type {
  ChangeResult,
  ChangeStatus,
  RowFields,
  SyncResponse,
  WireChange,
} from "./outbox";
import { getListItems, getShoppingModeItems } from "./queries";
import {
  changeRefSchema,
  syncRequestSchema,
  wireChangeSchema,
} from "./schemas";

/**
 * Lo que hace `POST /api/lista`: guarda lo que un móvil ha ido apuntando y, si se
 * le pide, devuelve la lista como ha quedado. Es el otro extremo de
 * `sync-engine.ts`.
 *
 * La regla que manda aquí es que REPETIR UN ENVÍO NO CAMBIE NADA. Con la
 * cobertura del súper, la respuesta de algo que sí se guardó se pierde a menudo y
 * el móvil lo manda otra vez. Por eso un cambio dice cómo tiene que quedar la
 * fila («cantidad 3», no «suma 1»), un alta trae ya puesto su id y quitar lo que
 * no está es un éxito.
 *
 * Vive aparte de la ruta para que lo ejecute `npm run check:guardas`.
 */
export async function syncList(
  raw: unknown,
): Promise<{ status: number; body: SyncResponse | { error: string } }> {
  const { userId } = await auth();
  if (!userId) return { status: 401, body: { error: "signed-out" } };

  const request = syncRequestSchema.safeParse(raw);
  if (!request.success) return { status: 400, body: { error: "refused" } };
  const { listId, view } = request.data;

  /*
    El hogar es el de la LISTA y no el activo, al revés que en el resto de la app
    (la regla está en AGENTS.md): lo apuntado sin cobertura puede salir cuando ya
    se está mirando otro hogar, y tiene que ir a la lista en la que se apuntó. Que
    quien llama es de ese hogar lo comprueba la RLS en esta misma lectura.
  */
  const supabase = createServerSupabaseClient();
  const { data: list, error } = await supabase
    .from("shopping_lists")
    .select("household_id")
    .eq("id", listId)
    .maybeSingle();
  // Un fallo de la base no es «esa lista no existe»: con lo segundo, el móvil
  // tira lo que tenía pendiente.
  if (error) throw error;
  if (!list) return { status: 404, body: { error: "missing" } };
  const target: Target = { listId, householdId: list.household_id, userId };

  const { changes, rejected } = readChanges(request.data.changes);
  // En este orden: quitar algo y volver a apuntarlo son dos cambios del mismo
  // envío, y un alta mira si ya hay una fila igual.
  const results = [
    ...rejected,
    ...(await removeRows(supabase, target, changes)),
    ...(await updateRows(
      supabase,
      target,
      changes.filter((c) => !c.removed && !c.create),
    )),
    ...(await createRows(supabase, target, changes)),
  ];

  const at = Date.now();
  if (!view) return { status: 200, body: { results, at } };
  const read = view === "compra" ? getShoppingModeItems : getListItems;
  const items = await read(listId, target.householdId).catch((err: unknown) => {
    // Lo guardado, guardado está: se contesta igual y ya se releerá.
    logFailure("No se pudo releer la lista", err);
    return undefined;
  });
  return { status: 200, body: { results, at, items } };
}

type Supabase = SupabaseClient<Database>;
type Target = ListTarget & { userId: string };
type Creation = WireChange & { create: NonNullable<WireChange["create"]> };

const result = (
  { id, rev }: Pick<WireChange, "id" | "rev">,
  status: ChangeStatus,
): ChangeResult => ({ id, rev, status });

function readChanges(raw: unknown[]): {
  changes: WireChange[];
  rejected: ChangeResult[];
} {
  const changes: WireChange[] = [];
  const rejected: ChangeResult[] = [];
  for (const entry of raw) {
    const change = wireChangeSchema.safeParse(entry);
    if (change.success) {
      changes.push(change.data);
      continue;
    }
    const ref = changeRefSchema.safeParse(entry);
    if (ref.success) rejected.push(result(ref.data, "rejected"));
  }
  return { changes, rejected };
}

const checkedColumns = (checked: boolean, userId: string) => ({
  is_checked: checked,
  checked_by: checked ? userId : null,
  checked_at: checked ? new Date().toISOString() : null,
});

async function removeRows(
  supabase: Supabase,
  target: Target,
  all: WireChange[],
): Promise<ChangeResult[]> {
  const changes = all.filter((c) => c.removed);
  if (changes.length === 0) return [];
  const { error } = await supabase
    .from("shopping_list_items")
    .delete()
    .eq("household_id", target.householdId)
    .eq("list_id", target.listId)
    .in(
      "id",
      changes.map((c) => c.id),
    );
  // Aquí «cero filas» es un éxito, al revés que al cambiar una: lo que se quería
  // —que no esté— ya se cumple, lo haya quitado este móvil u otro.
  return changes.map((c) => result(c, error ? "error" : "ok"));
}

/** Los cambios que dicen lo mismo van juntos: marcar diez cosas es UN UPDATE. */
async function updateRows(
  supabase: Supabase,
  target: Target,
  changes: WireChange[],
): Promise<ChangeResult[]> {
  const groups = new Map<
    string,
    { fields: RowFields; changes: WireChange[] }
  >();
  for (const change of changes) {
    const { checked, quantity, unit, position } = change;
    const fields = { checked, quantity, unit, position };
    const key = JSON.stringify(fields);
    const group = groups.get(key);
    if (group) group.changes.push(change);
    else groups.set(key, { fields, changes: [change] });
  }

  const written = await Promise.all(
    [...groups.values()].map(async ({ fields, changes: group }) => {
      const { checked, ...columns } = fields;
      const { data, error } = await supabase
        .from("shopping_list_items")
        .update({
          ...columns,
          ...(checked === undefined
            ? {}
            : checkedColumns(checked, target.userId)),
        })
        .eq("household_id", target.householdId)
        .eq("list_id", target.listId)
        .in(
          "id",
          group.map((c) => c.id),
        )
        .select("id");
      const found = new Set((data ?? []).map((row) => row.id));
      return group.map((c) =>
        result(c, error ? "error" : found.has(c.id) ? "ok" : "gone"),
      );
    }),
  );
  return written.flat();
}

async function createRows(
  supabase: Supabase,
  target: Target,
  all: WireChange[],
): Promise<ChangeResult[]> {
  const changes = all.filter((c): c is Creation => !c.removed && !!c.create);
  if (changes.length === 0) return [];

  const [rows, productOf] = await Promise.all([
    readRows(supabase, target),
    findProducts(supabase, target, changes),
  ]);
  if (!rows || !productOf) return changes.map((c) => result(c, "error"));

  const known = new Set(rows.map((row) => row.id));
  const pending = rows.filter((row) => !row.isChecked);
  // La fila ya está: es un reenvío, o «Deshacer» un borrado que no llegó a salir.
  // Se deja como se pide, pero sin desmarcarla: un alta nace sin marcar, y si
  // ahora está marcada es que mientras tanto la ha cogido la otra persona.
  const existing = changes
    .filter((c) => known.has(c.id))
    .map((c) => ({ ...c, checked: c.checked || undefined }));
  const results = await updateRows(supabase, target, existing);

  const fresh: { change: Creation; productId: string | null }[] = [];
  for (const change of changes) {
    if (known.has(change.id)) continue;
    const productId = productOf(change);
    const twin = findSame(pending, {
      productId,
      normalized: normalizeName(change.create.name),
    });
    if (twin && unitsMatch(twin.unit, change.unit ?? null)) {
      results.push(await joinRow(supabase, target, change, twin));
    } else {
      fresh.push({ change, productId });
    }
  }
  if (fresh.length === 0) return results;

  // `ignoreDuplicates` por si el envío anterior, el que se dio por perdido, sigue
  // en marcha y crea la fila entre la lectura y esto. La que no vuelve se contesta
  // como error: al repetirla ya se encontrará hecha.
  const { data, error } = await supabase
    .from("shopping_list_items")
    .upsert(
      fresh.map(({ change, productId }) => ({
        id: change.id,
        list_id: target.listId,
        household_id: target.householdId,
        product_id: productId,
        name: change.create.name,
        quantity: change.quantity ?? null,
        unit: change.unit ?? null,
        position: change.position ?? 0,
        added_by: target.userId,
        ...checkedColumns(change.checked ?? false, target.userId),
      })),
      { onConflict: "id", ignoreDuplicates: true },
    )
    .select("id");
  const inserted = new Set((data ?? []).map((row) => row.id));
  return [
    ...results,
    ...fresh.map(({ change }) =>
      result(change, !error && inserted.has(change.id) ? "ok" : "error"),
    ),
  ];
}

type ListRow = MergeRow & { isChecked: boolean };

/** null si no se han podido leer. */
async function readRows(
  supabase: Supabase,
  target: Target,
): Promise<ListRow[] | null> {
  const { data, error } = await supabase
    .from("shopping_list_items")
    .select(
      "id, name, quantity, unit, is_checked, product_id, product:products(name)",
    )
    .eq("household_id", target.householdId)
    .eq("list_id", target.listId);
  if (error) return null;
  const rows = (data ?? []) as unknown as (Pick<
    Database["public"]["Tables"]["shopping_list_items"]["Row"],
    "id" | "name" | "quantity" | "unit" | "is_checked" | "product_id"
  > & { product: { name: string } | null })[];
  return rows.map((row) => ({
    id: row.id,
    name: row.product?.name ?? row.name,
    productId: row.product_id,
    quantity: row.quantity === null ? null : Number(row.quantity),
    unit: row.unit,
    isChecked: row.is_checked,
  }));
}

/**
 * De qué producto es cada alta. El móvil manda el que tenía en su catálogo, que
 * puede ser de hace días: si ya no está (se borró o se fusionó con otro) se busca
 * por el nombre, y si tampoco, la fila queda como texto libre. null si no se ha
 * podido consultar.
 */
async function findProducts(
  supabase: Supabase,
  target: Target,
  changes: Creation[],
): Promise<((change: Creation) => string | null) | null> {
  const ids = changes.flatMap((c) => c.create.productId ?? []);
  const names = changes
    .map((c) => normalizeName(c.create.name))
    .filter((name) => name.length > 0);
  const [byId, byName] = await Promise.all([
    supabase
      .from("products")
      .select("id")
      .eq("household_id", target.householdId)
      .in("id", ids),
    supabase
      .from("products")
      .select("id, normalized_name")
      .eq("household_id", target.householdId)
      .in("normalized_name", names),
  ]);
  if (byId.error || byName.error) return null;
  const known = new Set((byId.data ?? []).map((p) => p.id));
  const named = new Map(
    (byName.data ?? []).map((p) => [p.normalized_name, p.id]),
  );
  return ({ create: { productId, name } }) =>
    productId && known.has(productId)
      ? productId
      : (named.get(normalizeName(name)) ?? null);
}

/**
 * Un alta que ya estaba apuntada: los dos la echaron en falta mientras uno de los
 * móviles no tenía cobertura. Se queda la fila que había, con la cantidad MAYOR y
 * no con la suma: es la misma leche vista dos veces, y sumar además daría una
 * cantidad distinta en cada reintento.
 *
 * Queda un caso raro: si la respuesta se pierde y, antes de que el móvil lo
 * repita, la fila que había se marca (también si la marca este mismo envío, porque
 * lo apuntado ya iba cogido), deja de contar como repetida y sale otra. Desde aquí
 * no se distingue de querer una más.
 */
async function joinRow(
  supabase: Supabase,
  target: Target,
  change: Creation,
  twin: ListRow,
): Promise<ChangeResult> {
  const quantity =
    Math.max(twin.quantity ?? 0, change.quantity ?? 0) || null;
  const { data, error } = await supabase
    .from("shopping_list_items")
    .update({
      quantity,
      unit: twin.unit ?? change.unit ?? null,
      // Apuntada y cogida sin cobertura: la que había ya está en el carro.
      ...(change.checked ? checkedColumns(true, target.userId) : {}),
    })
    .eq("household_id", target.householdId)
    .eq("list_id", target.listId)
    .eq("id", twin.id)
    .select("id");
  if (error || !data || data.length === 0) return result(change, "error");
  return { ...result(change, "merged"), rowId: twin.id };
}
