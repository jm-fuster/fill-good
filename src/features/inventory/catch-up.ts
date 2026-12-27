/**
 * Poner al día de una vez una despensa que lleva tiempo parada (puro, sin I/O).
 *
 * El repaso semanal (`pantry-review.ts`) pregunta por ocho filas y da por bueno el
 * resto. Vale para una casa que usa la app; si deja de usarla unos meses, lo que ya
 * no es verdad es casi todo. Medido el 25-dic-2026: en las siete casas con algo
 * apuntado, ni una fila tocada en tres meses, y de los 29 platos que la app daba por
 * hechos salían 3. De ocho en ocho, la despensa más grande tardaba once semanas.
 *
 * Aquí se decide cuándo pasa eso, qué se da ya por gastado al abrir la pantalla y
 * qué se escribe con lo que se contesta. Lo fija `npm run check:repaso`.
 */
import { isoDateInSpain, shiftDays } from "@/lib/dates";
import type { LocationType } from "@/lib/supabase/types";
import {
  daysSince,
  lastKnownMs,
  LOCATION_DRIFT,
  MAX_REVIEW_ITEMS,
  MIN_REVIEW_ITEMS,
  pickPantryReview,
  type PantryReviewItem,
} from "./pantry-review";
import { shelfLifeDays } from "./shelf-life";

/** De cuándo es lo último que se sabe de una fila, y dónde está. */
type Evidence = {
  location: LocationType;
  reviewedAt: string | null;
  updatedAt: string;
};

/** Lo mismo, con qué es y la fecha del envase si alguien la puso. */
type NamedEvidence = Evidence & { name: string; expiryDate: string | null };

/** Lo que hace falta de una fila de la base, con el nombre de su producto. */
export function evidenceOf(
  row: {
    location: LocationType;
    expiry_date: string | null;
    reviewed_at: string | null;
    updated_at: string;
  },
  name: string,
): NamedEvidence {
  return {
    name,
    location: row.location,
    expiryDate: row.expiry_date,
    reviewedAt: row.reviewed_at,
    updatedAt: row.updated_at,
  };
}

/**
 * Días sin tocarse a partir de los que una fila deja de ser de fiar, en la despensa.
 * En la nevera son menos y en el congelador más, con los pesos del repaso.
 */
const DOUBT_DAYS = 30;

/**
 * Qué parte de la casa tiene que estar así. La mitad no basta: en una casa que usa
 * la app, la sal y el laurel también llevan meses sin tocarse.
 */
const DOUBT_SHARE = 2 / 3;

/**
 * Dónde se marca lo que hay en casa cuando no consta nada: el inventario, que vacío lo
 * pregunta con el catálogo, o la puesta al día, si lo que hubo se ha ido acabando.
 */
export function markPantryHref(
  rows: readonly unknown[],
  from: "hoy" | "platos",
): string {
  return rows.length === 0
    ? "/inventario"
    : `/inventario/al-dia?desde=${from}`;
}

/** Una despensa parada: cuántas cosas hay sin tocar y desde cuándo, como mínimo. */
export type PantryStaleness = {
  count: number;
  /** «4 meses», para decir «más de 4 meses». */
  since: string;
};

/** Cuánto hace, redondeado a la baja: siempre va detrás de «más de». */
function longAgo(days: number): string {
  if (days < 7) return `${Math.floor(days)} días`;
  if (days < 14) return "una semana";
  if (days < 30) return `${Math.floor(days / 7)} semanas`;
  const months = Math.floor(days / 30);
  if (months >= 12) return "un año";
  return months === 1 ? "un mes" : `${months} meses`;
}

/**
 * Si la despensa lleva tiempo parada, o null si es de fiar. Recibe solo las filas
 * con existencias: de lo que está a cero no hay nada que dudar.
 */
export function pantryStaleness(
  inStock: readonly Evidence[],
  nowMs: number,
): PantryStaleness | null {
  const doubtful = inStock
    .map((row) => ({ row, days: daysSince(lastKnownMs(row), nowMs) }))
    .filter(({ row, days }) => days * LOCATION_DRIFT[row.location] >= DOUBT_DAYS)
    .map(({ days }) => days);
  if (doubtful.length < MIN_REVIEW_ITEMS) return null;
  if (doubtful.length < inStock.length * DOUBT_SHARE) return null;
  return { count: doubtful.length, since: longAgo(Math.min(...doubtful)) };
}

/**
 * Lo que está en la nevera sin que se sepa cuánto aguanta (un queso, una salsa):
 * pasado este tiempo, lo de entonces ya no está.
 */
const FRIDGE_DAYS = 60;

/** Lo que se estropea fuera del congelador y sin una fecha que diga otra cosa. */
function spoils(row: NamedEvidence, dayISO: string): boolean {
  if (row.location === "freezer") return false;
  return row.expiryDate === null || row.expiryDate < dayISO;
}

/**
 * Si lo que hay apuntado ya no puede seguir en casa. Entonces deja de contar para los
 * platos, el menú y la lista (`InventoryEntry.unseenFor`), y al preguntar por ello sale
 * sin marcar: si alguien lo marca es que lo ha vuelto a comprar.
 *
 * Con el doble de lo que suele aguantar y no con lo justo: al octavo día aún puede
 * quedar un tomate de los que duran siete. Y con la fecha del envase por delante no se
 * duda, que esa la ha puesto alguien.
 */
export function probablyGone(row: NamedEvidence, nowMs: number): boolean {
  if (!spoils(row, isoDateInSpain(new Date(nowMs).toISOString()))) return false;
  const days = daysSince(lastKnownMs(row), nowMs);
  const lasts = shelfLifeDays(row.name);
  if (lasts !== null) return days > lasts * 2;
  return row.location === "fridge" && days > FRIDGE_DAYS;
}

/** Cuánto lleva sin tocarse lo que ya no puede seguir en casa («2 semanas»), o null. */
export function unseenFor(
  row: NamedEvidence & { quantity: number },
  nowMs: number,
): string | null {
  return row.quantity > 0 && probablyGone(row, nowMs)
    ? longAgo(daysSince(lastKnownMs(row), nowMs))
    : null;
}

/**
 * Si al comprar más ya no debía de quedar nada de lo que había. Aquí basta con lo justo
 * que suele aguantar: quien vuelve a por tomates a la semana es que se los ha comido.
 *
 * Sin esto, lo fresco que se compra cada semana solo sube, porque lo que se come entre
 * medias no lo apunta nadie. Medido el 26-dic-2026 en los tickets guardados: de las 27
 * veces que se volvió a comprar algo fresco, 20 fueron pasado ese plazo.
 */
export function usedUpBy(row: NamedEvidence, boughtDay: string): boolean {
  if (!spoils(row, boughtDay)) return false;
  const lasts = shelfLifeDays(row.name);
  const seen = isoDateInSpain(new Date(lastKnownMs(row)).toISOString());
  if (lasts !== null) return shiftDays(seen, lasts) <= boughtDay;
  return row.location === "fridge" && shiftDays(seen, FRIDGE_DAYS) < boughtDay;
}

/** Lo que puede que ya no quede, en un repaso: lo que se lee de una pasada. */
const MAX_DOUBTFUL = 12;

/** Con lo de arriba delante, por cuántas cosas se sigue preguntando de una en una. */
const MIN_ONE_BY_ONE = 4;

export type WeeklyReview<T> = {
  /** Lo que puede que ya no quede: se contesta de golpe, marcando lo que siga ahí. */
  doubtful: (T & { unseenFor: string })[];
  /** El resto, de una en una. */
  items: T[];
};

/**
 * Por qué se pregunta en el repaso de la semana, o null si no merece la pena.
 *
 * Lo que puede que ya no quede va aparte porque casi siempre se contesta igual: de
 * una en una serían ocho toques para decir ocho veces «se acabó», y con el hueco del
 * repaso gastado en eso no se preguntaba por nada más. Va primero lo que hace menos
 * que se vio, que es lo que con más probabilidad sigue ahí. Lo otro se acorta, y nunca
 * desaparece: el arroz no se estropea, así que solo sale por ahí.
 */
export function planWeeklyReview<
  T extends PantryReviewItem & { expiryDate: string | null },
>(rows: readonly T[], nowMs: number): WeeklyReview<T> | null {
  const sure: T[] = [];
  const doubtful: WeeklyReview<T>["doubtful"] = [];
  for (const row of rows) {
    const since = unseenFor(row, nowMs);
    if (since === null) sure.push(row);
    else doubtful.push({ ...row, unseenFor: since });
  }
  const asked = doubtful
    .sort(
      (a, b) =>
        lastKnownMs(b) - lastKnownMs(a) || a.name.localeCompare(b.name, "es"),
    )
    .slice(0, MAX_DOUBTFUL);
  const items = pickPantryReview(sure, nowMs, asked.length).slice(
    0,
    Math.max(MIN_ONE_BY_ONE, MAX_REVIEW_ITEMS - asked.length),
  );
  return asked.length + items.length >= MIN_REVIEW_ITEMS
    ? { doubtful: asked, items }
    : null;
}

/** Lo que se contesta de una fila. */
export type CatchUpAnswer = {
  id: string;
  /** El `updated_at` de la fila que se tenía delante. */
  updatedAt: string;
  /** Marcada: hay en casa. */
  here: boolean;
};

export type CatchUpPlan<T> = {
  /** Se acabó: a cero. */
  gone: T[];
  /** Sigue ahí: solo consta que se ha mirado. */
  kept: T[];
  /** Hay, pero no puede ser lo de entonces: cuenta como recién comprado. */
  renewed: T[];
  /** Estaba a cero y hay. */
  returned: T[];
  /** Alguien lo ha cambiado mientras tanto y dice lo contrario. */
  conflicts: T[];
};

/**
 * Qué se escribe de cada fila. Lo que ha cambiado desde que se abrió la pantalla no
 * se toca: quien acaba de guardar la leche sabe más que quien miró hace diez minutos.
 */
export function planCatchUp<
  T extends NamedEvidence & { id: string; quantity: number },
>(
  rows: readonly T[],
  answers: readonly CatchUpAnswer[],
  nowMs: number,
): CatchUpPlan<T> {
  const answerOf = new Map(answers.map((a) => [a.id, a]));
  const plan: CatchUpPlan<T> = {
    gone: [],
    kept: [],
    renewed: [],
    returned: [],
    conflicts: [],
  };
  for (const row of rows) {
    const answer = answerOf.get(row.id);
    if (!answer) continue;
    const inStock = row.quantity > 0;
    if (row.updatedAt !== answer.updatedAt) {
      if (inStock !== answer.here) plan.conflicts.push(row);
    } else if (!answer.here) {
      if (inStock) plan.gone.push(row);
    } else if (!inStock) {
      plan.returned.push(row);
    } else if (probablyGone(row, nowMs)) {
      plan.renewed.push(row);
    } else {
      plan.kept.push(row);
    }
  }
  return plan;
}
