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
import type { LocationType } from "@/lib/supabase/types";
import {
  daysSince,
  lastKnownMs,
  LOCATION_DRIFT,
  MIN_REVIEW_ITEMS,
} from "./pantry-review";
import { shelfLifeDays } from "./shelf-life";

/** De cuándo es lo último que se sabe de una fila, y dónde está. */
type Evidence = {
  location: LocationType;
  reviewedAt: string | null;
  updatedAt: string;
};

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

/** Una despensa parada: cuántas cosas hay sin tocar y desde cuándo, como mínimo. */
export type PantryStaleness = {
  count: number;
  /** «4 meses», para decir «más de 4 meses». */
  since: string;
};

/** Cuánto hace, redondeado a la baja: siempre va detrás de «más de». */
function longAgo(days: number): string {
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

/**
 * Si lo que hay apuntado ya no puede seguir en casa. Sale sin marcar, y si alguien lo
 * marca es que lo ha vuelto a comprar.
 *
 * Con el doble de lo que suele aguantar y no con lo justo: al octavo día aún puede
 * quedar un tomate de los que duran siete.
 */
export function probablyGone(
  row: Evidence & { name: string },
  nowMs: number,
): boolean {
  if (row.location === "freezer") return false;
  const days = daysSince(lastKnownMs(row), nowMs);
  const lasts = shelfLifeDays(row.name);
  if (lasts !== null) return days > lasts * 2;
  return row.location === "fridge" && days > FRIDGE_DAYS;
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
  T extends Evidence & { id: string; name: string; quantity: number },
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
