/**
 * Qué enseña Hoy (puro, sin I/O): qué conviene gastar primero y cuándo hace falta
 * proponer un plato. La pantalla no guarda nada propio: es una vista del menú, de
 * la despensa y de la lista, y lo que se decide aquí es qué parte de cada una cabe.
 *
 * Lo fija `npm run check:hoy`: ninguna de estas reglas la ve el compilador, y
 * romperlas no da un error sino una pantalla que manda gastar lo que ya se ha
 * pasado, o que pregunta qué cenar con la cena decidida.
 */
import {
  getInventoryStatus,
  dueOf,
  type Due,
  type FreshnessEstimate,
} from "@/features/inventory/status";
import { activeSlots, type MealSlotKey } from "@/features/menus/slots";
import type { Dish } from "@/features/recipes/cookable";
import { normalizeName } from "@/lib/normalize";
import type { UnitType } from "@/lib/supabase/types";

/** Algo de la despensa que corre prisa o ya se ha pasado. */
export type SpendItem = {
  id: string;
  productId: string;
  name: string;
  productIcon: string | null;
  categoryIcon: string | null;
  quantity: number;
  unit: UnitType;
  /** Fecha la cantidad: la página puede venir de antes del último cambio. */
  updatedAt: string;
  due: Due;
  /** Cuenta en el filtro «Gastar pronto» del inventario. */
  soon: boolean;
};

export type SpendRow = Pick<
  SpendItem,
  | "id"
  | "productId"
  | "productIcon"
  | "categoryIcon"
  | "quantity"
  | "unit"
  | "updatedAt"
> & {
  productName: string;
  expiryDate: string | null;
  estimate: FreshnessEstimate | null;
  useSoon: boolean;
  unseenFor: string | null;
  minQuantity: number | null;
};

/**
 * Lo que tiene los días contados, por los días; después lo marcado «consumir
 * pronto», que no dice cuándo; y al final lo que ya ha pasado de lo que suele
 * aguantar, que igual ya no está ni en casa.
 */
function spendRank({ due }: SpendItem): number {
  if (due.days === null) return 1_000;
  return due.days >= 0 ? due.days : 2_000 - due.days;
}

/**
 * En qué orden se gasta, con lo caducado detrás. La pantalla lo usa también para
 * dejar en su sitio lo que se acaba de terminar, que el servidor ya no manda.
 */
export function inSpendOrder(items: readonly SpendItem[]): SpendItem[] {
  const expired = (i: SpendItem) => i.due.state === "expired";
  return [
    ...items
      .filter((i) => !expired(i))
      .sort(
        (a, b) =>
          spendRank(a) - spendRank(b) || a.name.localeCompare(b.name, "es"),
      ),
    ...items.filter(expired),
  ];
}

/**
 * Lo que corre prisa de la despensa y lo que ya ha caducado. Las cuentas son las
 * de los filtros del inventario (`getInventoryStatus`): se entra en él desde aquí,
 * y el número tiene que ser el mismo.
 */
export function whatToSpend(rows: readonly SpendRow[]): SpendItem[] {
  const items = rows.flatMap((row) => {
    const { soon, expired } = getInventoryStatus(row);
    const due = dueOf(row);
    if (!due || !(soon || expired)) return [];
    return [
      {
        id: row.id,
        productId: row.productId,
        name: row.productName,
        productIcon: row.productIcon,
        categoryIcon: row.categoryIcon,
        quantity: row.quantity,
        unit: row.unit,
        updatedAt: row.updatedAt,
        due,
        soon,
      },
    ];
  });
  return inSpendOrder(items);
}

/**
 * ¿Queda por decidir qué se come hoy? No, si hay algo previsto para la comida que
 * toca o para una de después, esté hecho o por hacer. Un plato descartado deja el
 * hueco libre otra vez, y el que ya se comió a mediodía no contesta a la cena.
 */
export function needsIdea(
  entries: readonly { slot: string; skippedAt: string | null }[],
  now: MealSlotKey,
): boolean {
  const order: string[] = activeSlots(true).map((s) => s.key);
  return !entries.some(
    (e) =>
      e.skippedAt === null && order.indexOf(e.slot) >= order.indexOf(now),
  );
}

/** Cuántos platos se proponen: los que se comparan de un vistazo. */
const MAX_IDEAS = 3;

/**
 * Los platos que se proponen, de los que salen con la despensa (`rankDishes`, ya
 * ordenados): los que se pueden hacer o a los que les falta una sola cosa. Sin lo
 * que ya está en el menú de hoy, tampoco lo descartado: volver a ofrecer la cena
 * que acabas de decir que no es no haber escuchado. Lo que ya está puesto para los
 * próximos días o ha tocado en los últimos va detrás: se puede repetir, pero la
 * tortilla de anoche no es ninguna idea.
 */
export function pickIdeas(
  dishes: readonly Dish[],
  todayNames: readonly string[],
  otherDayNames: readonly string[],
): Dish[] {
  const known = new Set(todayNames.map(normalizeName));
  const otherDays = new Set(otherDayNames.map(normalizeName));
  const ideas = dishes.filter((d) => d.away <= 1 && !known.has(d.key));
  return [
    ...ideas.filter((d) => !otherDays.has(d.key)),
    ...ideas.filter((d) => otherDays.has(d.key)),
  ].slice(0, MAX_IDEAS);
}
