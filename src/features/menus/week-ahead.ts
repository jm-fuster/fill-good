/**
 * Qué se puede planificar según el día que es (puro, sin I/O). Lo comparten Menús y
 * Hoy, y lo fija `npm run check:hoy`.
 *
 * La semana de Menús va de lunes a domingo, y organizarse es cosa del fin de semana: de
 * las ocho casas que había en dic-2026, cuatro se crearon un domingo. Ese día «Generar
 * menú con IA» solo tenía por delante lo que quedaba de domingo, así que a quien venía a
 * preparar la semana le salían dos platos y un «ya tienes el menú de la semana».
 */
import { getWeekDays, shiftDays } from "@/lib/dates";

export type WeekPlanning = {
  /** Se puede generar lo que queda de esta semana. */
  generate: boolean;
  /** Qué se ofrece de la que viene: planificarla, verla si ya tiene platos, o nada. */
  nextWeek: "plan" | "see" | null;
  /**
   * Qué va encima de la semana y no debajo: todo mientras haya algo que llenar, o solo
   * la que viene, que el sábado con esta completa es lo que queda por hacer.
   */
  onTop: "all" | "nextWeek" | null;
};

/**
 * Lo que se ofrece en Menús mirando una semana. La que viene sale el fin de semana, y
 * antes si en esta ya no queda nada por decidir. En domingo ocupa el sitio de «Generar»:
 * de lo que queda de día se encargan «¿Qué hago hoy?» y el «+» de cada hueco.
 */
export function weekPlanning({
  weekStart,
  today,
  freeDates,
  nextHasDishes,
}: {
  weekStart: string;
  today: string;
  /** El día de cada hueco libre, de hoy en adelante. */
  freeDates: readonly string[];
  /** La semana que viene ya tiene algún plato. */
  nextHasDishes: boolean;
}): WeekPlanning {
  const days = getWeekDays(weekStart);
  const daysLeft = days.filter((d) => d > today).length;
  const isCurrent = days.includes(today);
  const isWeekend = isCurrent && daysLeft <= 1;
  const isDecided = isCurrent && !freeDates.some((d) => d > today);

  let nextWeek: WeekPlanning["nextWeek"] = null;
  if (isWeekend || isDecided) {
    if (!nextHasDishes) nextWeek = "plan";
    else if (daysLeft === 0) nextWeek = "see";
  }
  const generate = daysLeft > 0;
  let onTop: WeekPlanning["onTop"] = null;
  if (freeDates.length > 0) onTop = "all";
  else if (isWeekend && nextWeek !== null) onTop = generate ? "nextWeek" : "all";
  return { generate, nextWeek, onTop };
}

/** Menús, por la semana en la que cae mañana: en domingo, la que viene. */
export function nextDaysHref(today: string): string {
  return `/menus?week=${shiftDays(today, 1)}`;
}
