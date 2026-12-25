/**
 * Guardar «¿Qué tienes en casa?» (`savePantryCatchUpAction`) y lo que enseña la
 * pantalla (`getCatchUpItems`). Lo ejecuta `npm run check:guardas`, que es quien
 * sustituye Supabase y Clerk; la base con memoria es la de `list-server.check.ts`. Qué
 * le toca a cada fila está en `catch-up.check.ts`.
 *
 * Es la acción que más filas cambia de una vez, y con lo que hace es fácil decir «al
 * día» sin que lo esté: una escritura con filtro que no encuentra nada no da error, y
 * en doscientas nadie echa de menos una.
 */
import { savePantryCatchUpAction } from "@/features/inventory/actions";
import { getCatchUpItems, getPantryStaleness } from "@/features/inventory/queries";
import { shiftDays, todayLocalISO } from "@/lib/dates";
import { enMemoria, uuid, type Fila } from "./list-server.check";

type Check = (nombre: string, condicion: boolean, extra?: unknown) => void;

const AYER = shiftDays(todayLocalISO(), -1);
const hace = (dias: number) => new Date(Date.now() - dias * 86_400_000).toISOString();

const [ARROZ, LECHUGA, HUEVOS, HARINA, POLLO] = [31, 32, 33, 34, 35].map(uuid) as [string, string, string, string, string];
const NOMBRES: Record<string, string> = { [ARROZ]: "Arroz redondo", [LECHUGA]: "Lechuga iceberg", [HUEVOS]: "Huevos", [HARINA]: "Harina de trigo", [POLLO]: "Pechuga de pollo" };
const PASILLO: Record<string, [string, number]> = { [ARROZ]: ["Despensa", 2], [LECHUGA]: ["Verdura", 1], [HUEVOS]: ["Huevos", 3], [HARINA]: ["Despensa", 2], [POLLO]: ["Carne", 0] };

/** Una fila sin tocar desde agosto. El id es el del producto. */
const fila = (id: string, columnas: Fila = {}): Fila => ({
  id,
  household_id: "h1",
  product_id: id,
  location: "pantry",
  quantity: 2,
  unit: "ud",
  expiry_date: "2026-08-20",
  use_soon: true,
  stocked_at: "2026-08-10",
  reviewed_at: null,
  updated_at: hace(140),
  updated_by: "u2",
  ...columnas,
});

function casa(inventory_items: Fila[]) {
  const hogar: Fila = { id: "h1", name: "Casa", invite_code: "A", created_at: "2026-01-01T00:00:00Z" };
  return enMemoria({
    household_members: [{ user_id: "u1", role: "owner", joined_at: "2026-01-01T00:00:00Z", household: hogar }],
    households: [hogar, { id: "h2" }],
    categories: Object.values(PASILLO).map(([name, sort_order]) => ({ id: name, household_id: "h1", name, icon: null, sort_order })),
    products: Object.entries(NOMBRES).map(([id, name]) => ({ id, household_id: "h1", name, icon: null, category: { name: PASILLO[id]![0], icon: null, sort_order: PASILLO[id]![1] } })),
    inventory_items,
  });
}
type Base = ReturnType<typeof casa>;

const busca = (base: Base, id: string) => base.tablas.inventory_items!.find((f) => f.id === id)!;
/** Contesta por esas filas, con lo que se veía de ellas al abrir la pantalla. */
const contesta = (base: Base, dice: Record<string, boolean>) =>
  Object.entries(dice).map(([id, here]) => ({ id, updatedAt: String(busca(base, id).updated_at), here }));
const queda = (base: Base, id: string) => {
  const f = busca(base, id);
  return [f.quantity, f.stocked_at, f.expiry_date, f.use_soon].join(" ");
};
const DE_AGOSTO = "2026-08-10 2026-08-20 true";
const mirada = (base: Base, id: string) => busca(base, id).reviewed_at !== null && busca(base, id).updated_by === "u1";
const movimientos = (base: Base) =>
  (base.tablas.inventory_events ?? []).map((e) => `${e.kind} ${e.quantity} ${NOMBRES[String(e.product_id)]}`).join(", ");
const sellada = (base: Base) => base.tablas.households![0]!.pantry_reviewed_at !== undefined;

/** Antes de la segunda consulta a esa tabla, que es la que escribe, pasa algo. */
function justoAntesDeEscribir(pasa: () => void) {
  const falso = (globalThis as unknown as { __fakeSupabase: { from: (t: string) => unknown } }).__fakeSupabase;
  const { from } = falso;
  let consultas = 0;
  falso.from = (tabla) => {
    if (tabla === "inventory_items" && ++consultas === 2) pasa();
    return from(tabla);
  };
}

export async function checkCatchUpActions(check: Check): Promise<void> {
  console.log("\nPoner la despensa al día");
  {
    const base = casa([
      fila(ARROZ),
      fila(HARINA, { quantity: 1, unit: "kg" }),
      fila(LECHUGA, { location: "fridge" }),
      fila(HUEVOS, { location: "fridge", quantity: 0 }),
      fila(POLLO, { location: "freezer", quantity: 0, unit: "kg" }),
    ]);
    const r = await savePantryCatchUpAction(contesta(base, { [ARROZ]: true, [HARINA]: false, [LECHUGA]: true, [HUEVOS]: true, [POLLO]: false }));
    check("lo que sigue ahí se queda igual, y consta que se ha mirado", queda(base, ARROZ) === `2 ${DE_AGOSTO}` && mirada(base, ARROZ), { r, f: busca(base, ARROZ) });
    check("lo que no está pasa a cero, y se anota lo que se ha gastado", busca(base, HARINA).quantity === 0 && mirada(base, HARINA) && movimientos(base) === "consumed 1 Harina de trigo", movimientos(base));
    check("la lechuga marcada es otra: cuenta desde ayer y sin la fecha de la de agosto", queda(base, LECHUGA) === `2 ${AYER}  false` && mirada(base, LECHUGA), queda(base, LECHUGA));
    check("lo que estaba a cero vuelve, también desde ayer", queda(base, HUEVOS) === `1 ${AYER}  false` && mirada(base, HUEVOS), queda(base, HUEVOS));
    check("y lo que estaba a cero y sigue sin haber no se toca", queda(base, POLLO) === `0 ${DE_AGOSTO}` && !mirada(base, POLLO), busca(base, POLLO));
    check("se dice cuántas se han acabado y la casa queda repasada", r.ok === true && r.gone === 1 && r.conflicts === 0 && sellada(base), r);
  }
  {
    const base = casa([fila(ARROZ, { quantity: 0 }), fila(HARINA, { quantity: 0, unit: "kg" }), fila(LECHUGA, { quantity: 0, unit: "g" })]);
    await savePantryCatchUpAction(contesta(base, { [ARROZ]: true, [HARINA]: true, [LECHUGA]: true }));
    const r = [ARROZ, HARINA, LECHUGA].map((id) => busca(base, id).quantity).join(" ");
    check("vuelve con lo que suma un «+» en su unidad", r === "1 0.25 100", r);
  }

  {
    const base = casa([fila(ARROZ), fila(HARINA)]);
    const vistas = contesta(base, { [ARROZ]: false, [HARINA]: false });
    // Entre abrir la pantalla y guardar, la otra persona ha comprado arroz.
    Object.assign(busca(base, ARROZ), { quantity: 5, updated_at: hace(0), updated_by: "u2" });
    const r = await savePantryCatchUpAction(vistas);
    check("lo que otra persona ha cambiado con la pantalla abierta se queda, y se dice", busca(base, ARROZ).quantity === 5 && busca(base, HARINA).quantity === 0 && r.ok === true && r.gone === 1 && r.conflicts === 1, { r, f: busca(base, ARROZ) });
  }
  {
    const base = casa([fila(ARROZ), fila(HARINA)]);
    const vistas = contesta(base, { [ARROZ]: false, [HARINA]: false });
    justoAntesDeEscribir(() => Object.assign(busca(base, ARROZ), { quantity: 5, updated_at: hace(-1) }));
    const r = await savePantryCatchUpAction(vistas);
    check("y lo que cambia justo al guardar, también, sin anotarlo como gastado", busca(base, ARROZ).quantity === 5 && r.gone === 1 && r.conflicts === 1 && movimientos(base) === "consumed 2 Harina de trigo", { r, e: movimientos(base) });
  }
  {
    const ajena = uuid(90);
    const base = casa([fila(ARROZ), { ...fila(HARINA), id: ajena, household_id: "h2" }]);
    const r = await savePantryCatchUpAction(contesta(base, { [ARROZ]: true, [ajena]: false }));
    const acotadas = base.escrituras.filter((e) => e.tabla === "inventory_items").every((e) => e.filtros.includes("household_id"));
    check("de otra casa no se toca nada", r.ok === true && r.gone === 0 && busca(base, ajena).quantity === 2 && acotadas && base.tablas.households![1]!.pantry_reviewed_at === undefined, r);
    const suyas = casa([{ ...fila(HARINA), id: ajena, household_id: "h2" }]);
    const nada = await savePantryCatchUpAction(contesta(suyas, { [ajena]: false }));
    check("y si no hay ninguna de esta, no se dice que se ha guardado", nada.ok === undefined && nada.error === "Esos productos ya no están en tu inventario." && !sellada(suyas), nada);
  }

  {
    const muchas = Array.from({ length: 250 }, (_, i) => fila(uuid(1000 + i), { product_id: ARROZ }));
    const base = casa(muchas);
    const r = await savePantryCatchUpAction(contesta(base, Object.fromEntries(muchas.map((f) => [String(f.id), false]))));
    const tandas = base.escrituras.filter((e) => e.tabla === "inventory_items").length;
    check("una despensa de 250 cosas se guarda entera, en tandas", r.gone === 250 && base.tablas.inventory_items!.every((f) => f.quantity === 0) && tandas === 3 && base.tablas.inventory_events!.length === 250, { r, tandas });
  }
  {
    const base = casa([fila(ARROZ), fila(HARINA)]);
    const vistas = contesta(base, { [ARROZ]: true, [HARINA]: false });
    base.averia.tabla = "inventory_items";
    base.averia.op = "update";
    const r = await savePantryCatchUpAction(vistas);
    check("si no se guarda, se dice y se puede volver a preguntar", r.ok === undefined && /Vuelve a intentarlo/.test(r.error ?? "") && !sellada(base) && movimientos(base) === "", { r, e: movimientos(base) });
    base.averia.tabla = null;
    const otra = await savePantryCatchUpAction(vistas);
    check("y al volver a guardar entra todo", otra.ok === true && busca(base, HARINA).quantity === 0 && mirada(base, ARROZ) && sellada(base), otra);
  }
  {
    const base = casa([fila(ARROZ)]);
    const r = await savePantryCatchUpAction([]);
    const mal = await savePantryCatchUpAction([{ id: "no-es-un-id", updatedAt: "", here: false }]);
    check("sin nada que guardar, o sin entenderlo, no se escribe", !!r.error && !!mal.error && base.escrituras.length === 0, { r, mal });
  }

  console.log("\nLo que se ve al abrirla");
  {
    casa([
      fila(ARROZ),
      fila(HUEVOS, { location: "fridge", quantity: 0 }),
      fila(LECHUGA, { location: "fridge" }),
      fila(POLLO, { location: "freezer" }),
      { ...fila(HARINA), household_id: "h2" },
    ]);
    const items = await getCatchUpItems();
    const ve = items.map((i) => `${i.name}${i.here ? " ✓" : ""}${i.gone ? " (ya no)" : ""}`).join(" | ");
    check("por pasillos, sin marcar lo que está a cero ni lo que no puede seguir", ve === "Pechuga de pollo ✓ | Lechuga iceberg (ya no) | Arroz redondo ✓ | Huevos", ve);
  }
  {
    casa([fila(ARROZ), fila(HARINA), fila(LECHUGA), fila(HUEVOS, { quantity: 0 }), fila(POLLO, { household_id: "h2" })]);
    const r = await getPantryStaleness();
    check("parada o no, lo dicen las existencias de esta casa", r?.count === 3 && r.since === "4 meses", r);
  }
}
