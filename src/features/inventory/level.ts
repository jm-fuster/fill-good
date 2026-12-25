/**
 * Cuánto queda de algo, para dibujarlo (puro, sin I/O). Solo lo usa Nivel.
 *
 * La base guarda cantidades y no niveles: «4 ud» no dice si es casi todo o casi
 * nada. El nivel compara lo que hay con lo que llegó a haber desde la última compra,
 * que sale de deshacer los movimientos que ya se anotan (`stockPeak`). Lo que no
 * tiene historia se compara consigo mismo, o sea que recién apuntado sale lleno.
 *
 * De lo que se tiene uno (el bote, la botella) se puede decir además, en su ficha, que
 * va por la mitad o que queda poco. Eso se guarda como media unidad o un cuarto, que es
 * lo que ya hace el descuento al cocinar. El «−» de la tarjeta no baja por trozos: un
 * toque gasta una unidad, igual que en el aspecto de siempre.
 *
 * Lo fija `npm run check:nivel`.
 */
import type { UnitType } from "@/lib/supabase/types";
import {
  effectivePackSize,
  formatQuantity,
  formatQuantityValue,
  roundQuantity,
} from "@/lib/units";

export type LevelItem = {
  quantity: number;
  unit: UnitType;
  /** Lo máximo que ha habido desde que entró, si se sabe (`stockPeak`). */
  peak?: number;
  packSize: number | null;
  minQuantity: number | null;
};

/** Un movimiento, ya en la unidad de la fila y con su hora (ms). */
export type StockMove = { quantity: number; entered: boolean; at: number };

/**
 * Lo máximo que ha habido desde la última vez que se acabó, deshaciendo los
 * movimientos del más reciente al más antiguo.
 *
 * Los que van seguidos (menos de `windowMs` entre uno y otro) se cuentan juntos. El
 * historial suma los toques de un mismo sentido y les pone la hora del último, así que
 * no se sabe en qué orden fueron: deshechos uno a uno, un «−», un «+» y otro «−» sobre
 * seis dirían que hubo siete. De cada grupo valen lo que había antes y, si fue una
 * compra, lo que entró.
 *
 * Lo que se corrige en la ficha no deja movimiento, así que la cuenta puede no
 * cuadrar. Cuando baja de cero ya se sabe que falta alguno, y de ahí para atrás no
 * dice nada fiable.
 */
export function stockPeak(
  quantity: number,
  moves: readonly StockMove[],
  windowMs: number,
): number {
  let peak = quantity;
  let after = quantity;
  for (let i = 0; i < moves.length; ) {
    let entered = 0;
    let left = 0;
    do {
      if (moves[i].entered) entered += moves[i].quantity;
      else left += moves[i].quantity;
      i += 1;
    } while (i < moves.length && moves[i - 1].at - moves[i].at <= windowMs);
    const before = roundQuantity(after - entered + left);
    if (before < 0) break;
    peak = Math.max(peak, before, entered > left ? roundQuantity(entered) : 0);
    // Se había acabado: lo de antes es de otra compra.
    if (before === 0) break;
    after = before;
  }
  return peak;
}

/** Lo máximo que ha habido y, si lo último fue un «+», lo de antes y cuándo. */
export type PeakMemory = {
  peak: number;
  plus: { before: number; at: number } | null;
};

/** Hasta cuándo un «−» detrás de un «+» es corregirlo y no gastar. */
const UNDO_MS = 10_000;

/**
 * Lo máximo tras un toque en la tarjeta, que pasa de `from` a `to`. Un «−» justo
 * detrás de un «+» lo deshace: contándolo, un toque de más en un paquete de seis
 * dejaría escrito «6 de 7 ud» hasta la compra siguiente.
 */
export function peakAfter(
  { peak, plus }: PeakMemory,
  from: number,
  to: number,
  at: number,
): PeakMemory {
  const known = Math.max(peak, from);
  if (to > from) {
    return { peak: Math.max(known, to), plus: { before: known, at } };
  }
  const undone = plus !== null && at - plus.at < UNDO_MS;
  return { peak: Math.max(undone ? plus.before : known, to), plus: null };
}

/**
 * Lo que hubo o lo que trae el pack: una cantidad que se puede decir. De lo que va por
 * unidades se quita el pico, que es del que estaba abierto: con un bote casi vacío y
 * otro recién comprado (1,25), lleno es uno.
 */
const knownFull = ({ unit, peak = 0, packSize }: LevelItem): number =>
  Math.max(
    unit === "ud" ? Math.floor(peak) : peak,
    effectivePackSize(unit, packSize) ?? 0,
  );

/**
 * Con qué se compara. El mínimo cuenta para el dibujo y no para el texto: de algo de
 * lo que se quieren tener tres, uno es poco, pero nunca hubo tres. Y de lo que va por
 * unidades lleno es una por lo menos, o medio bote sin historia saldría lleno.
 */
const fullOf = (item: LevelItem): number =>
  Math.max(
    item.quantity,
    knownFull(item),
    item.minQuantity ?? 0,
    item.unit === "ud" ? 1 : 0,
  );

/** Por debajo de esto el líquido no se vería, y queda algo. */
const MIN_VISIBLE = 0.14;

/** La altura del líquido, de 0 a 1. */
export function levelOf(item: LevelItem): number {
  if (item.quantity <= 0) return 0;
  return Math.max(MIN_VISIBLE, item.quantity / fullOf(item));
}

/** «4 de 6 ud», «Queda la mitad», «1 ud y un poco», «400 de 1000 g» o «Agotado». */
export function levelLabel(item: LevelItem): string {
  const { quantity, unit } = item;
  if (quantity <= 0) return "Agotado";
  const full = knownFull(item);
  if (full > quantity && !(unit === "ud" && full <= 1)) {
    return `${formatQuantityValue(quantity)} de ${formatQuantity(full, unit)}`;
  }
  // El que está abierto se dice con palabras: «1,25 ud» no lo diría nadie.
  const open = unit === "ud" ? quantity % 1 : 0;
  if (open === 0) return formatQuantity(quantity, unit);
  const whole = Math.floor(quantity);
  if (whole === 0) {
    if (open > 0.6) return "Más de la mitad";
    return open >= 0.4 ? "Queda la mitad" : "Queda poco";
  }
  if (open > 0.6) return `Casi ${formatQuantity(whole + 1, unit)}`;
  return `${formatQuantity(whole, unit)} y ${open >= 0.4 ? "media" : "un poco"}`;
}

/** Un nivel que se puede elegir en la ficha. */
export type LevelChoice = { quantity: number; level: number; label: string };

const SINGLE_WORDS = ["Nada", "Poco", "Mitad", "Casi todo", "Lleno"];

/** Hasta qué detalle se propone una cantidad: 187 g no los mide nadie. */
const GRAIN: Record<UnitType, number> = {
  ud: 1,
  g: 10,
  ml: 10,
  kg: 0.05,
  l: 0.05,
};

/**
 * Los niveles que ofrece la ficha, de vacío a lleno: hasta cuatro unidades, una por
 * una, y lo demás por cuartos, o los que salgan: de un bote de 20 g de orégano, tres.
 * Vacío si es algo al peso de lo que no se sabe cuánto es lleno.
 */
export function levelChoices(item: LevelItem): LevelChoice[] {
  const { unit } = item;
  // Por unidades se eligen enteras: la que está abierta no cuenta como otra.
  const full = unit === "ud" ? Math.floor(fullOf(item)) : fullOf(item);
  if (full === 0) return [];
  const single = unit === "ud" && full === 1;
  if (unit === "ud" && !single && full <= 4) {
    return Array.from({ length: full + 1 }, (_, i) => ({
      quantity: i,
      level: i / full,
      label: String(i),
    }));
  }
  const grain = single ? 0.25 : GRAIN[unit];
  const quarters = [0, 0.25, 0.5, 0.75, 1].map((part, i) => {
    const quantity =
      part === 1
        ? full
        : roundQuantity(Math.round((full * part) / grain) * grain);
    return {
      quantity,
      level: quantity / full,
      label: single
        ? SINGLE_WORDS[i]
        : unit === "ud"
          ? String(quantity)
          : formatQuantity(quantity, unit),
    };
  });
  return quarters.filter(
    ({ quantity }, i) => i === 4 || quantity < quarters[i + 1].quantity,
  );
}
