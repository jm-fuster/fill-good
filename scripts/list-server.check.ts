/**
 * Lo que el servidor hace con la lista de la compra: `POST /api/lista`
 * (`sync-server.ts`), que es por donde guarda el móvil, y `addListItemsAction`,
 * por donde apuntan los menús y el repaso de despensa. Lo ejecuta
 * `npm run check:guardas`, que es quien sustituye Supabase y Clerk.
 *
 * Aquí la base sí tiene memoria, al revés que en `action-guards.check.ts`: lo que
 * se comprueba es cómo QUEDA la lista después de varios envíos, y la mitad de los
 * casos son el mismo envío dos veces, que es lo que pasa cuando se pierde una
 * respuesta. No es Postgres: ni permisos ni carreras, y de las tablas solo sabe lo
 * que dicen `UNICAS`, `DE_SERIE` e `HIJAS`.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

import { addListItemsAction } from "@/features/shopping-list/actions";
import { createListStore } from "@/features/shopping-list/list-store";
import type { SyncRequest, WireChange } from "@/features/shopping-list/outbox";
import type { CatalogProduct } from "@/features/shopping-list/queries";
import {
  itemFromRow,
  planAdd,
  readListEntry,
  toAddInput,
} from "@/features/shopping-list/quick-add";
import {
  createListSync,
  type DeviceStorage,
  type PostOutcome,
} from "@/features/shopping-list/sync-engine";
import { syncList } from "@/features/shopping-list/sync-server";
import { normalizeName } from "@/lib/normalize";
import type { Database, UnitType } from "@/lib/supabase/types";

type Check = (nombre: string, condicion: boolean, extra?: unknown) => void;
export type Fila = Record<string, unknown>;
type Tablas = Record<string, Fila[]>;

export const uuid = (n: number) => `${String(n).padStart(8, "0")}-0000-4000-8000-000000000000`;

// ── La base ─────────────────────────────────────────────────────────────────

type Escritura = { tabla: string; op: string; filtros: string[] };

/** Lo que no se puede repetir en cada tabla, además del id. */
const UNICAS: Record<string, string[]> = {
  weekly_menus: ["household_id", "week_start"],
  menu_entries: ["menu_id", "date", "meal_slot", "position"],
};
/** Lo que pone la base cuando no se dice nada. */
const DE_SERIE: Record<string, Fila> = {
  menu_entries: { source: "manual", pinned: false, cooked_at: null, skipped_at: null },
  recipes: { is_saved: false },
};
/** Lo que se va detrás de una fila al borrarla. */
const HIJAS: Record<string, [tabla: string, columna: string]> = {
  receipts: ["receipt_items", "receipt_id"],
  recipes: ["recipe_ingredients", "recipe_id"],
};

/**
 * Lo justo de PostgREST para las consultas de la lista. La usan también los
 * botones de «Qué puedes cocinar» (`cookable-actions.check.ts`), quien escribe el
 * día en que entra cada cosa (`stock-day.check.ts`), quien pone al día la despensa
 * (`catch-up-actions.check.ts`) y las rutas que le piden algo a la IA
 * (`write-steps.check.ts` y `slow-ai.check.ts`).
 *
 * @param rpc Lo que contesta cada función de la base; sin decirlo, nada.
 */
export function enMemoria(
  tablas: Tablas,
  rpc: Record<string, (args: Fila) => unknown> = {},
) {
  const escrituras: Escritura[] = [];
  /**
   * Tabla cuyas consultas fallan, para ver qué se contesta entonces; con `op`, solo
   * esas, y con `veces`, solo las primeras.
   */
  const averia: { tabla: string | null; op?: string; veces?: number } = { tabla: null };
  const from = (tabla: string): unknown => {
    const filtros: [string, (valor: unknown) => boolean][] = [];
    let op = "select";
    let datos: Fila[] = [];
    let repetidas = false;
    let orden: { columna: string; sentido: 1 | -1 } | null = null;

    const ejecuta = (): Fila[] => {
      const filas = (tablas[tabla] ??= []);
      if (op === "insert" || op === "upsert") {
        const nuevas = datos.filter((d) => !repetidas || !filas.some((f) => f.id === d.id));
        const enteras = nuevas.map((d) => ({
          id: crypto.randomUUID(),
          created_at: new Date().toISOString(),
          ...DE_SERIE[tabla],
          ...d,
        }));
        filas.push(...enteras);
        return enteras;
      }
      const casan = filas.filter((f) => filtros.every(([c, pasa]) => pasa(f[c])));
      if (op === "update") {
        // El trigger `inventory_touch_updated_at`.
        const hora = tabla === "inventory_items" ? { updated_at: new Date().toISOString() } : {};
        for (const f of casan) Object.assign(f, datos[0], hora);
      }
      if (op === "delete") {
        tablas[tabla] = filas.filter((f) => !casan.includes(f));
        const [hija, columna] = HIJAS[tabla] ?? [];
        if (hija && columna) {
          const idos = casan.map((f) => f.id);
          tablas[hija] = (tablas[hija] ?? []).filter((f) => !idos.includes(f[columna]));
        }
      }
      if (orden) {
        const { columna, sentido } = orden;
        casan.sort((a, b) => sentido * (Number(a[columna]) - Number(b[columna])));
      }
      return casan;
    };
    const resultado = () => {
      const filas = ejecuta();
      if (op !== "select") escrituras.push({ tabla, op, filtros: filtros.map(([c]) => c) });
      // Los embeds: `product:products(…)`, `recipe:recipes(…)` y `menu:weekly_menus(…)`.
      const embebe = (f: Fila, clave: string, nombre: string, otra: string) =>
        f[clave]
          ? { [nombre]: (tablas[otra] ?? []).find((o) => o.id === f[clave]) ?? null }
          : {};
      return filas.map((f) => ({
        ...f,
        ...embebe(f, "product_id", "product", "products"),
        ...embebe(f, "recipe_id", "recipe", "recipes"),
        ...embebe(f, "menu_id", "menu", "weekly_menus"),
      }));
    };
    /** ¿Ya hay una fila con ese id, o con lo que en esta tabla no se repite? */
    const choca = () => {
      if (op !== "insert") return false;
      const claves = [["id"], UNICAS[tabla] ?? []].filter((c) => c.length > 0);
      const vistas = [...(tablas[tabla] ?? [])];
      return datos.some((d) => {
        const choque = vistas.some((f) =>
          claves.some((c) => c.every((k) => d[k] !== undefined && d[k] === f[k])),
        );
        vistas.push(d);
        return choque;
      });
    };
    const falla = () => {
      if (averia.tabla !== tabla || (averia.op ?? op) !== op) return false;
      if (averia.veces === undefined) return true;
      averia.veces -= 1;
      return averia.veces >= 0;
    };

    const escribe =
      (cual: string) =>
      (valor?: Fila | Fila[], opciones?: { ignoreDuplicates?: boolean }) => {
        op = cual;
        repetidas = opciones?.ignoreDuplicates === true;
        // Como el cliente de verdad: lo `undefined` no viaja.
        datos = JSON.parse(JSON.stringify([valor ?? {}].flat())) as Fila[];
        return cadena;
      };
    const contesta = (elige: (filas: Fila[]) => unknown) => {
      if (falla()) return { data: null, error: new Error("la base no contesta") };
      if (choca()) return { data: null, error: { code: "23505", message: "repetida" } };
      return { data: elige(resultado()), error: null };
    };
    const metodos: Record<string, unknown> = {
      then: (listo: (r: unknown) => void) => listo(contesta((filas) => filas)),
      maybeSingle: async () => contesta((filas) => filas[0] ?? null),
      single: async () => contesta((filas) => filas[0] ?? null),
      eq: (c: string, v: unknown) => (filtros.push([c, (x) => x === v]), cadena),
      neq: (c: string, v: unknown) => (filtros.push([c, (x) => x !== v]), cadena),
      is: (c: string, v: unknown) => (filtros.push([c, (x) => (x ?? null) === v]), cadena),
      in: (c: string, vs: unknown[]) => (filtros.push([c, (x) => vs.includes(x)]), cadena),
      filter: (c: string, op: string, v: unknown) => {
        if (op === "is") filtros.push([c, (x) => (x ?? null) === v]);
        // «Esta lista sigue vacía», que en PostgREST se escribe `eq.{}`.
        else if (op === "eq" && v === "{}") filtros.push([c, (x) => Array.isArray(x) && x.length === 0]);
        else if (op === "eq") filtros.push([c, (x) => x === v]);
        else throw new Error(`Filtro sin imitar: ${c} ${op} ${String(v)}`);
        return cadena;
      },
      gt: (c: string, v: number | string) =>
        (filtros.push([c, (x) => (typeof v === "string" ? String(x) > v : Number(x) > v)]), cadena),
      lt: (c: string, v: string) => (filtros.push([c, (x) => String(x) < v]), cadena),
      lte: (c: string, v: string) => (filtros.push([c, (x) => String(x) <= v]), cadena),
      // Solo por `position`, que es la única que decide algo aquí (la siguiente).
      order: (columna: string, opciones?: { ascending?: boolean }) => {
        if (columna === "position") orden = { columna, sentido: opciones?.ascending === false ? -1 : 1 };
        return cadena;
      },
      insert: escribe("insert"),
      upsert: escribe("upsert"),
      update: escribe("update"),
      delete: escribe("delete"),
    };
    const cadena: unknown = new Proxy(
      {},
      { get: (_, metodo) => metodos[String(metodo)] ?? (() => cadena) },
    );
    return cadena;
  };
  (globalThis as { __fakeSupabase?: unknown }).__fakeSupabase = {
    from,
    rpc: async (nombre: string, args: Fila) => ({
      data: rpc[nombre]?.(args) ?? null,
      error: null,
    }),
  } as unknown as SupabaseClient<Database>;
  return { tablas, escrituras, averia };
}

// ── El hogar de prueba ──────────────────────────────────────────────────────

const LISTA = uuid(1);
const LECHE = uuid(11);
const TOMATES = uuid(12);
const HUEVOS = uuid(13);
const ARROZ = uuid(14);
const FRESON = uuid(15);
const AJENO = uuid(99);

const producto = (id: string, name: string, unidad: UnitType, pack: number | null = null) => ({
  id,
  household_id: "h1",
  name,
  normalized_name: normalizeName(name),
  default_unit: unidad,
  pack_size: pack,
});
const PRODUCTOS = [
  producto(LECHE, "Leche", "ud"),
  producto(TOMATES, "Tomates", "kg"),
  producto(HUEVOS, "Huevos", "ud", 12),
  producto(ARROZ, "Arroz", "ud"),
  producto(FRESON, "Fresón 500g", "ud"),
];

const fila = (n: number, name: string, columnas: Fila = {}): Fila => ({
  id: uuid(n),
  list_id: LISTA,
  household_id: "h1",
  product_id: null,
  name,
  quantity: 1,
  unit: "ud",
  is_checked: false,
  checked_by: null,
  checked_at: null,
  added_by: "u2",
  position: n,
  created_at: "2026-12-24T09:00:00.000Z",
  ...columnas,
});

/** @param filas Lo que hay en la lista, según la base, al empezar. */
function hogar(filas: Fila[] = []) {
  return enMemoria({
    household_members: [
      {
        user_id: "u1",
        role: "owner",
        joined_at: "2026-01-01T00:00:00Z",
        household: { id: "h1", name: "Casa", invite_code: "A", created_at: "2026-01-01T00:00:00Z" },
      },
    ],
    shopping_lists: [{ id: LISTA, household_id: "h1", name: "Lista", status: "active" }],
    products: [
      ...PRODUCTOS.map((p) => ({ ...p })),
      { ...producto(AJENO, "Queso", "ud"), household_id: "h2" },
    ],
    shopping_list_items: filas,
    receipt_items: [],
  });
}

type Base = ReturnType<typeof hogar>;
const items = (base: Base) => base.tablas.shopping_list_items!;
const item = (base: Base, n: number) => items(base).find((f) => f.id === uuid(n));

/** Lo que se compara de una fila: todo menos lo que pone el reloj o el azar. */
const visto = (f: Fila) => ({
  producto: f.product_id ?? null,
  name: f.name,
  quantity: f.quantity ?? null,
  unit: f.unit ?? null,
  marcado: f.is_checked ?? false,
  position: f.position,
});
const vista = (filas: Fila[]) =>
  JSON.stringify(filas.map(visto).sort((a, b) => Number(a.position) - Number(b.position)));

async function envia(changes: WireChange[], resto: Partial<SyncRequest> = {}) {
  const { status, body } = await syncList({ listId: LISTA, changes, ...resto });
  const results = "results" in body ? body.results : [];
  return {
    status,
    body,
    items: "items" in body ? body.items : undefined,
    estados: results.map((r) => r.status).join(),
    results,
  };
}

const alta = (n: number, name: string, campos: Partial<WireChange> = {}): WireChange => ({
  id: uuid(n),
  rev: 1,
  create: { name, productId: null },
  checked: false,
  quantity: 1,
  unit: "ud",
  position: 50,
  ...campos,
});

export async function checkListServer(check: Check): Promise<void> {
  console.log("\nLo que guarda POST /api/lista");
  {
    const base = hogar([fila(21, "Leche", { product_id: LECHE }), fila(22, "Pan")]);
    const r = await envia([
      { id: uuid(21), rev: 1, checked: true },
      { id: uuid(22), rev: 1, quantity: 3 },
    ]);
    const leche = item(base, 21)!;
    check(
      "marca, y apunta quién y cuándo",
      r.estados === "ok,ok" && leche.is_checked === true && leche.checked_by === "u1" && !!leche.checked_at,
      { r, leche },
    );
    check("cambia la cantidad sin tocar lo demás", item(base, 22)?.quantity === 3 && item(base, 22)?.is_checked === false, item(base, 22));

    await envia([{ id: uuid(21), rev: 2, checked: false }]);
    check("al desmarcar, borra quién y cuándo", leche.is_checked === false && leche.checked_by === null && leche.checked_at === null, leche);
  }
  {
    const base = hogar(Array.from({ length: 10 }, (_, i) => fila(30 + i, `Cosa ${i}`)));
    await envia(items(base).map((f) => ({ id: String(f.id), rev: 1, checked: true })));
    check("marcar diez cosas es una sola escritura", base.escrituras.length === 1 && items(base).every((f) => f.is_checked), base.escrituras);
  }
  {
    const base = hogar([fila(21, "Leche")]);
    const r = await envia([{ id: uuid(77), rev: 5, checked: true }]);
    check("lo que ya no está se contesta como «gone», no como guardado", r.estados === "gone" && r.results[0]?.rev === 5, r);
    const quitar: WireChange[] = [{ id: uuid(21), rev: 1, removed: true }];
    const primera = await envia(quitar);
    const segunda = await envia(quitar);
    check("quitar algo dos veces sale bien las dos", primera.estados === "ok" && segunda.estados === "ok" && items(base).length === 0, { primera, segunda });
  }
  {
    const base = hogar();
    const yogur = alta(41, "Yogur griego", { quantity: 2, position: 7 });
    const primera = await envia([yogur]);
    const antes = vista(items(base));
    const segunda = await envia([yogur]);
    check(
      "un alta entra con el id y el sitio que le puso el móvil",
      primera.estados === "ok" && item(base, 41)?.position === 7 && item(base, 41)?.added_by === "u1",
      { primera, filas: items(base) },
    );
    check("y repetirla, porque se perdió la respuesta, no la duplica", segunda.estados === "ok" && vista(items(base)) === antes, { segunda, filas: items(base) });

    item(base, 41)!.is_checked = true; // la otra persona la coge entre medias
    await envia([{ ...yogur, quantity: 5 }]);
    check("ni la desmarca si mientras tanto la ha cogido otra persona", item(base, 41)?.is_checked === true && item(base, 41)?.quantity === 5, item(base, 41));
  }
  {
    // La leche la ha apuntado también tu pareja, desde casa y con otro rótulo.
    const base = hogar([fila(21, "Leche entera", { product_id: LECHE, quantity: 1 })]);
    const mia = alta(42, "Leche", { create: { name: "Leche", productId: LECHE }, quantity: 3 });
    const primera = await envia([mia]);
    const segunda = await envia([mia]);
    check(
      "lo que ya había apuntado otra persona no se repite: queda la cantidad mayor",
      primera.estados === "merged" && primera.results[0]?.rowId === uuid(21) && items(base).length === 1 && item(base, 21)?.quantity === 3,
      { primera, filas: items(base) },
    );
    check("y mandarlo otra vez no suma", segunda.estados === "merged" && item(base, 21)?.quantity === 3, item(base, 21));

    await envia([{ ...mia, id: uuid(43), checked: true }]);
    check("si además ya lo has cogido, queda en el carro", item(base, 21)?.is_checked === true, item(base, 21));
    const otra = await envia([alta(44, "Leche", { create: { name: "Leche", productId: LECHE } })]);
    check("y apuntarlo cuando ya está en el carro es querer otro", otra.estados === "ok" && items(base).length === 2, items(base));
  }
  {
    const base = hogar([fila(21, "Arroz", { product_id: ARROZ, quantity: 300, unit: "g" })]);
    await envia([alta(45, "Arroz", { create: { name: "Arroz", productId: ARROZ } })]);
    check("1 unidad no se junta con 300 g", items(base).length === 2, items(base));
  }
  {
    // Quitar la leche y volver a apuntarla, y coger el pan y querer otro.
    const base = hogar([fila(21, "Leche"), fila(22, "Pan")]);
    const r = await envia([alta(46, "Leche"), alta(47, "Pan"), { id: uuid(22), rev: 1, checked: true }, { id: uuid(21), rev: 1, removed: true }]);
    check(
      "primero se quita y se marca, y luego se apunta",
      r.results.every((x) => x.status === "ok") && !item(base, 21) && !!item(base, 46) && !!item(base, 47) && item(base, 22)?.is_checked === true,
      { r, filas: items(base) },
    );
  }
  {
    const base = hogar();
    await envia([
      alta(48, "Queso", { create: { name: "Queso", productId: AJENO } }),
      alta(49, "leche", { create: { name: "leche", productId: uuid(98) } }),
      alta(50, "Kéfir"),
    ]);
    check("un producto de otro hogar no se enlaza", item(base, 48)?.product_id === null, item(base, 48));
    check("uno que ya no existe se busca por el nombre", item(base, 49)?.product_id === LECHE, item(base, 49));
    check("y lo que no está en el catálogo queda como texto", item(base, 50)?.product_id === null && item(base, 50)?.name === "Kéfir", item(base, 50));
  }

  console.log("\nLo que POST /api/lista no se cree");
  {
    const base = hogar([fila(21, "Leche")]);
    const mala = (cambio: Fila) => ({ id: uuid(21), rev: 3, ...cambio }) as unknown as WireChange;
    const r = await envia([
      mala({ quantity: -1 }),
      mala({ position: 1.5 }),
      mala({}),
      mala({ create: { name: "x".repeat(121), productId: null } }),
      { nada: true } as unknown as WireChange,
      { id: uuid(21), rev: 4, checked: true },
    ]);
    check(
      "un cambio que no vale se rechaza solo él; los demás entran",
      r.estados === "rejected,rejected,rejected,rejected,ok" && item(base, 21)?.is_checked === true && item(base, 21)?.quantity === 1,
      { r, fila: item(base, 21) },
    );
    const muchos = await envia(Array.from({ length: 51 }, () => mala({ checked: true })));
    const nada = await syncList(null);
    check("y un sobre que no se entiende se rechaza entero", muchos.status === 400 && nada.status === 400, { muchos, nada });
  }
  {
    // La RLS no deja ver la lista de un hogar del que no eres.
    const base = hogar([fila(21, "Leche")]);
    const r = await envia([{ id: uuid(21), rev: 1, removed: true }], { listId: uuid(2) });
    check("una lista que no puedes ver «no existe», y no se toca nada", r.status === 404 && "error" in r.body && r.body.error === "missing" && items(base).length === 1, r);
  }
  {
    // La fila es de otra lista y de otro hogar tuyo: la RLS sí la deja escribir.
    const base = hogar([fila(21, "Leche"), fila(22, "Pan", { list_id: uuid(3), household_id: "h2" })]);
    const r = await envia([
      { id: uuid(22), rev: 1, checked: true },
      { id: uuid(22), rev: 1, removed: true },
      alta(51, "Pan"),
      { id: uuid(21), rev: 1, quantity: 9 },
    ]);
    check(
      "no toca filas de otra lista, aunque te dejara la base",
      item(base, 22)?.is_checked === false && item(base, 22)?.household_id === "h2" && !!item(base, 51),
      { r, filas: items(base) },
    );
    const sueltas = base.escrituras.filter(
      (e) => e.op !== "upsert" && !(e.filtros.includes("household_id") && e.filtros.includes("list_id")),
    );
    check("toda escritura va acotada al hogar y a la lista", base.escrituras.length > 0 && sueltas.length === 0, base.escrituras);
  }
  {
    // Apuntado mirando un hogar y enviado cuando ya se mira otro.
    const base = hogar();
    base.tablas.shopping_lists!.push({ id: uuid(3), household_id: "h2", name: "Playa", status: "active" });
    const r = await envia([alta(52, "Queso", { create: { name: "Queso", productId: null } })], { listId: uuid(3) });
    const queso = item(base, 52);
    check(
      "lo apuntado en otro de tus hogares va a la lista de ese hogar y a su catálogo",
      r.estados === "ok" && queso?.household_id === "h2" && queso.list_id === uuid(3) && queso.product_id === AJENO,
      { r, queso },
    );
  }
  {
    // Un fallo de la base no puede parecer un «guardado» ni un «esa lista no
    // existe»: con cualquiera de los dos, el móvil borraría lo que tiene pendiente.
    const base = hogar([fila(21, "Leche")]);
    const envio = [{ id: uuid(21), rev: 1, checked: true }, { id: uuid(22), rev: 1, removed: true as const }, alta(53, "Pan")];
    base.averia.tabla = "shopping_list_items";
    const escribiendo = await envia(envio);
    base.averia.tabla = "products";
    const buscando = await envia([alta(53, "Pan")]);
    base.averia.tabla = "shopping_lists";
    const leyendo = await envia(envio).then(() => "contesta", () => "falla");
    check(
      "si falla la base, se dice que ha fallado, y el móvil lo repetirá",
      escribiendo.estados === "error,error,error" && buscando.estados === "error" && leyendo === "falla",
      { escribiendo, buscando, leyendo },
    );
    base.averia.tabla = null;
    const despues = await envia(envio);
    check("y al repetirlo entra entero", despues.estados === "ok,ok,ok" && items(base).length === 2, { despues, filas: items(base) });
  }
  {
    const base = hogar([fila(21, "Leche", { product_id: LECHE })]);
    const lista = await envia([{ id: uuid(21), rev: 1, checked: true }], { view: "lista" });
    const compra = await envia([], { view: "compra" });
    const sinPedir = await envia([]);
    check(
      "si se pide, devuelve la lista como ha quedado, con la forma de cada pantalla",
      lista.items?.[0]?.isChecked === true && "savings" in lista.items[0] && !!compra.items?.[0] && "unitPrice" in compra.items[0] && sinPedir.items === undefined,
      { lista, compra, base: items(base) },
    );
  }

  // ── Las dos puertas ───────────────────────────────────────────────────────

  /*
    Lo que se escribe en el campo lo decide el móvil (`planAdd`); lo que añaden los
    menús y el repaso de despensa, el servidor (`addListItemsAction`). Es la misma
    decisión dos veces: qué producto es, qué unidad y cantidad le tocan, si se suma
    a una fila que ya está. Si divergen no falla nada, solo depende de dónde
    apuntes que salga repetido. Se compara cómo queda la lista por cada puerta, no
    cada una con un número esperado.
  */
  console.log("\nApuntar desde el campo y desde un menú deja la misma lista");
  const catalogo: CatalogProduct[] = PRODUCTOS.map((p) => ({
    id: p.id,
    name: p.name,
    normalizedName: p.normalized_name,
    defaultUnit: p.default_unit,
    defaultLocation: "pantry",
    purchaseCount: 0,
    packSize: p.pack_size,
    icon: null,
    categoryName: null,
    categoryIcon: null,
    categorySort: 0,
  }));
  const yaApuntado = () => [
    fila(21, "Leche", { product_id: LECHE, quantity: 2 }),
    fila(22, "Arroz", { product_id: ARROZ, quantity: 300, unit: "g" }),
    fila(23, "pan", { unit: null }),
    fila(24, "Huevos", { product_id: HUEVOS, is_checked: true }),
  ];
  const casos: [escrito: string, esperado: "nueva" | "suma"][] = [
    ["2 yogures griegos", "nueva"], // no está en el catálogo
    ["tomate", "nueva"], // en singular, y al peso: sin cantidad
    ["1 kg de tomates", "nueva"],
    ["Fresón 500g", "nueva"], // la cifra es del nombre
    ["huevos", "nueva"], // está, pero ya en el carro
    ["leche", "suma"],
    ["3 leches", "suma"],
    ["arroz", "nueva"], // 1 ud no se suma a 300 g
    ["200 g de arroz", "suma"],
    ["2 pan", "suma"], // sin unidad ninguno de los dos
    ["1 kg pan", "suma"], // uno de los dos no tiene unidad
  ];
  for (const [escrito, esperado] of casos) {
    const input = toAddInput(readListEntry(escrito, catalogo), catalogo);

    const campo = hogar(yaApuntado());
    const movil = abre(campo, catalogo);
    const plan = planAdd(input, catalogo, movil.lista.items());
    if (plan.kind === "new") movil.lista.create(plan.line);
    else if (plan.kind === "sum") movil.lista.change(plan.row.id, { quantity: plan.quantity, unit: plan.unit });
    const enviado = await movil.lista.flush();
    movil.cierra();

    const menu = hogar(yaApuntado());
    const r = await addListItemsAction([input]);

    const filas = esperado === "nueva" ? 5 : 4;
    check(
      `«${escrito}»: ${esperado === "suma" ? "se suma a lo que hay" : "fila nueva"}, por las dos puertas`,
      enviado && r.ok === true && items(campo).length === filas && vista(items(campo)) === vista(items(menu)),
      { r, campo: items(campo).map(visto), menu: items(menu).map(visto) },
    );
  }
  {
    // Si lo escrito llevaba unidad tiene que llegar con ella: solo con la cantidad,
    // «300 g de arroz» serían 300 unidades.
    const base = hogar();
    const r = await addListItemsAction([
      { kind: "product", productId: ARROZ, quantity: 300, unit: "g" },
      { kind: "product", productId: HUEVOS, quantity: null, unit: null },
    ]);
    const [arroz, huevos] = items(base);
    check(
      "un producto elegido entra con la unidad que se diga, y si no con la suya",
      r.ok === true && arroz?.quantity === 300 && arroz.unit === "g" && huevos?.quantity === 1 && huevos.unit === "ud",
      { r, filas: items(base) },
    );
  }

  // ── El móvil de verdad contra el servidor de verdad ───────────────────────

  /*
    `check:lista` prueba el lado del móvil con un servidor de mentira. Aquí hablan
    los dos de verdad: que el móvil mande lo que el servidor entiende, y que tras
    un rato sin cobertura la base quede igual que la pantalla.
  */
  console.log("\nUn móvil sin cobertura contra el servidor de verdad");
  for (const [nombre, pierde] of [
    ["las peticiones no salen", "ida"],
    ["llegan, pero se pierde la respuesta", "vuelta"],
  ] as const) {
    const base = hogar([fila(21, "Leche", { product_id: LECHE }), fila(22, "Pan"), fila(23, "Sal"), fila(24, "Ajo")]);
    const movil = abre(base, catalogo);
    movil.red.pierde = pierde;
    movil.lista.change(uuid(21), { checked: true });
    movil.lista.step(uuid(22), () => 4);
    movil.lista.remove(uuid(23));
    movil.lista.create({ name: "Kéfir", productId: null, quantity: 2, unit: "ud" });
    await movil.lista.flush();
    // Y se sigue usando, sin saber si lo de antes llegó.
    const kefir = movil.lista.items().find((i) => i.name === "Kéfir")!;
    movil.lista.change(kefir.id, { checked: true });
    movil.lista.change(uuid(21), { checked: false });
    movil.lista.reorder([uuid(24), uuid(22), uuid(21)]);
    const sinRed = await movil.lista.flush();
    movil.red.pierde = null;
    const conRed = await movil.lista.flush();

    const pantalla = movil.lista.items().map((i) => ({
      product_id: i.productId,
      name: i.name,
      quantity: i.quantity,
      unit: i.unit,
      is_checked: i.isChecked,
      position: i.position,
    }));
    check(
      `si ${nombre}, al volver la base queda como la pantalla`,
      !sinRed && conRed && items(base).length === 4 && !item(base, 23) && vista(items(base)) === vista(pantalla),
      { sinRed, conRed, base: items(base).map(visto), pantalla },
    );
    movil.cierra();
  }
}

/** Un móvil con la lista abierta: el almacén y el motor reales, sin navegador. */
function abre(base: Base, catalogo: CatalogProduct[]) {
  const guardado = (): DeviceStorage => {
    const textos = new Map<string, string>();
    return {
      read: (id) => textos.get(id) ?? null,
      write: (id, texto) => (texto === null ? void textos.delete(id) : void textos.set(id, texto)),
      listIds: () => [...textos.keys()],
    };
  };
  const red: { pierde: "ida" | "vuelta" | null } = { pierde: null };
  const sync = createListSync({
    storage: guardado(),
    // Que no se cuele un reintento por su cuenta entre dos pasos del caso.
    retryMs: [60_000],
    post: async (request): Promise<PostOutcome> => {
      if (red.pierde === "ida") return { kind: "unreachable" };
      // Por JSON, como por la red: es lo que quita lo `undefined`.
      const { status, body } = await syncList(JSON.parse(JSON.stringify(request)));
      if (red.pierde === "vuelta") return { kind: "unreachable" };
      return status === 200 && "results" in body ? { kind: "ok", data: body } : { kind: "refused" };
    },
  });
  const toItem = (row: Parameters<typeof itemFromRow>[0]) => itemFromRow(row, catalogo, []);
  const lista = createListStore({
    listId: LISTA,
    view: "lista",
    sync,
    copies: guardado(),
    payload: items(base).map((f) => toItem({ ...f } as unknown as Parameters<typeof itemFromRow>[0])),
    loadedAt: Date.now(),
    toItem,
  });
  const cierra = lista.open();
  return { lista, red, cierra };
}
