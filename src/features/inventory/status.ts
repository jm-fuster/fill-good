import { expiryLabel, getExpiryStatus } from "@/lib/dates";

/**
 * Hasta cuándo conviene gastar algo que no tiene fecha. Es una aproximación por
 * el nombre y el día que entró en casa: la calcula `shelf-life.ts` al leer la
 * fila, y aquí se decide qué se dice con ella.
 */
export type FreshnessEstimate = {
  /** El último día en que debería estar bien (YYYY-MM-DD). */
  until: string;
  /** Cuánto aguanta desde que se compra. */
  days: number;
};

/** En qué punto está: lejos, hora de gastarlo, o cumplido hace poco. */
export type Freshness = {
  state: "ok" | "soon" | "past";
  /** Días que quedan; negativo si ya se han cumplido. */
  left: number;
};

/**
 * Lee una aproximación con el calendario de hoy, o null si no hay nada que decir.
 *
 * El margen de aviso depende de lo que dura cada cosa: con los tres días de las
 * fechas de verdad, el pollo (que aguanta dos) avisaría recién comprado. Cumplido
 * el plazo se sugiere mirarlo unos días más y después se calla, porque lo más
 * probable es que ya no esté en casa y la app no tiene forma de saberlo.
 */
export function readFreshness(
  estimate: FreshnessEstimate | null,
): Freshness | null {
  if (!estimate) return null;
  const left = getExpiryStatus(estimate.until)!.days;
  if (left < -Math.min(estimate.days, 7)) return null;
  if (left < 0) return { state: "past", left };
  const warnDays = Math.min(3, Math.ceil(estimate.days / 3));
  return { state: left <= warnDays ? "soon" : "ok", left };
}

/**
 * Cómo se dice una aproximación. Nunca «caduca»: eso lo dice un envase, y esto es
 * lo que suele aguantar.
 */
export function freshnessLabel({ state, left }: Freshness): string {
  if (state === "past") return "Mira si sigue bien";
  if (left === 0) return "Mejor gastar hoy";
  return left === 1 ? "Aguanta un día más" : `Aguanta unos ${left} días`;
}

/** Cuándo conviene gastar algo, y cómo se dice. */
export type Due = {
  /**
   * Días hasta su fecha, o hasta lo que suele aguantar si no la tiene. Null si lo
   * único que corre prisa es la marca «consumir pronto».
   */
  days: number | null;
  /** `expired` es solo por una fecha de verdad: lo aproximado no caduca. */
  state: "expired" | "soon" | "ok";
  label: string;
};

/** Lo que más prisa corre de algo que está en casa, o null si no se sabe nada. */
export function dueOf(row: {
  expiryDate: string | null;
  estimate: FreshnessEstimate | null;
  useSoon: boolean;
}): Due | null {
  const expiry = getExpiryStatus(row.expiryDate);
  const freshness = readFreshness(row.estimate);
  let due: Due | null = null;
  if (expiry) {
    const { days, status } = expiry;
    due = { days, state: status, label: expiryLabel(days) };
  } else if (freshness) {
    due = {
      days: freshness.left,
      state: freshness.state === "ok" ? "ok" : "soon",
      label: freshnessLabel(freshness),
    };
  }
  // Marcado «consumir pronto» con la fecha lejos: corre prisa por la marca.
  if (row.useSoon && (due === null || due.state === "ok")) {
    return { days: null, state: "soon", label: "Consumir pronto" };
  }
  return due;
}

/**
 * Cómo se dice que algo sigue apuntado pero que, con el tiempo que lleva sin tocarse,
 * ya no puede quedar (`unseenFor`, en `catch-up.ts`). Es una duda: nadie ha dicho que
 * se acabara.
 */
export const DOUBTFUL_LABEL = "Puede que ya no quede";

/** Lo mismo donde se puede contestar: en su tarjeta y en su ficha. */
export const DOUBTFUL_QUESTION = "¿Sigue en casa?";

/**
 * Si se puede contar con ello: hay existencias y aún puede quedar. Es lo que miran los
 * platos, el menú y la lista. El inventario enseña la fila igual, y pregunta por ella.
 */
export function isOnHand(row: {
  quantity: number;
  unseenFor: string | null;
}): boolean {
  return row.quantity > 0 && row.unseenFor === null;
}

/**
 * Estado accionable de un ítem de inventario. Fuente ÚNICA de verdad compartida
 * por la tarjeta (badges, con la cantidad en vivo del stepper), la página
 * (orden por urgencia) y los chips de filtro (E4) — para no duplicar la lógica.
 */
export type InventoryStatusFlags = {
  /** Caducado (fecha pasada) Y con existencias: sin nada, no caduca nada. */
  expired: boolean;
  /**
   * Conviene gastarlo ya, también solo con existencias: caduca pronto, está
   * marcado "consumir pronto" o es lo que suele aguantar algo así sin fecha.
   */
  soon: boolean;
  /** Agotado (sin existencias). */
  out: boolean;
  /** Quedan pocas (≤ mínimo, pero aún hay stock). */
  low: boolean;
  /** Puede que ya no quede: lleva demasiado sin tocarse. No cuenta para nada. */
  doubtful: boolean;
};

/** Clave de los chips de filtro por estado. */
export type StatusFilter = "soon" | "expired" | "out" | "low";

export const STATUS_FILTERS: { key: StatusFilter; label: string }[] = [
  { key: "soon", label: "Gastar pronto" },
  { key: "expired", label: "Caducados" },
  { key: "out", label: "Agotados" },
  { key: "low", label: "Quedan pocas" },
];

/**
 * Type-guard para validar el parámetro `?estado=` de la URL. Vive aquí (módulo
 * neutro, no cliente) para poder invocarse tanto desde el Server Component de la
 * página como desde el listado en cliente sin cruzar la frontera "use client".
 */
export function isStatusFilter(v: string | null): v is StatusFilter {
  return v !== null && STATUS_FILTERS.some((f) => f.key === v);
}

export function getInventoryStatus(fields: {
  quantity: number;
  expiryDate: string | null;
  useSoon: boolean;
  minQuantity: number | null;
  estimate: FreshnessEstimate | null;
  unseenFor: string | null;
}): InventoryStatusFlags {
  // Sin existencias no hay caducidad que valga. La fecha y el "consumir pronto"
  // hablan de comida que está en casa —lo que se va a echar a perder, lo que
  // conviene gastar antes—, y de lo que se ha agotado no queda nada ni que tirar
  // ni que cocinar: el único estado accionable es "agotado", y se arregla
  // comprando, no corriendo a consumirlo. Decir las dos cosas a la vez sale caro
  // en los dos sentidos: la tarjeta manda a tirar algo que ya no existe, y la
  // fila engorda los recuentos de "Caducados" y "Gastar pronto" de los chips,
  // que es justo donde se mira para saber cuánto trabajo urgente hay.
  //
  // La regla ya vivía en el resto de superficies —el push diario de caducidades,
  // los informes de Alexa y las sugerencias de la lista filtran todos por
  // cantidad > 0—; faltaba aquí, que es donde se ve. No quites la comprobación
  // por redundante con `out`: son cuatro flags independientes y quien lee
  // `expired` (los chips, el orden, la cabecera de la ubicación) no mira `out`.
  const hasStock = fields.quantity > 0;
  const due = hasStock ? dueOf(fields) : null;
  // De lo que puede que ya no quede no se mete prisa ni se dice que hay poco. Que ha
  // caducado sí, que eso lo pone el envase.
  const onHand = isOnHand(fields);
  return {
    expired: due?.state === "expired",
    soon: onHand && (due?.state === "soon" || fields.useSoon),
    out: !hasStock,
    low:
      onHand &&
      fields.minQuantity !== null &&
      fields.quantity <= fields.minQuantity,
    doubtful: hasStock && !onHand,
  };
}

/**
 * Rango de urgencia dentro de una ubicación (0 = más urgente): caducado →
 * gastar pronto → resto → lo que puede que ya no quede → agotado (accionable pero
 * no urge).
 */
export function urgencyRank(flags: InventoryStatusFlags): number {
  if (flags.out) return 4;
  if (flags.expired) return 0;
  if (flags.soon) return 1;
  return flags.doubtful ? 3 : 2;
}
