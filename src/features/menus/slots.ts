/**
 * Huecos de comida del menú. Puro (sin I/O): lo comparten la vista, la ruta de
 * imagen y las Server Actions. Comida y cena son fijos; el desayuno depende de
 * la preferencia del hogar (N3). Merienda/snack quedan fuera de alcance.
 */
import { hourInSpain } from "@/lib/dates";

export type MealSlotKey = "breakfast" | "lunch" | "dinner";

export type SlotDef = { key: MealSlotKey; label: string };

const BREAKFAST: SlotDef = { key: "breakfast", label: "Desayuno" };
const LUNCH: SlotDef = { key: "lunch", label: "Comida" };
const DINNER: SlotDef = { key: "dinner", label: "Cena" };

/** Huecos activos según si el hogar planifica desayuno. */
export function activeSlots(planBreakfast: boolean): SlotDef[] {
  return planBreakfast ? [BREAKFAST, LUNCH, DINNER] : [LUNCH, DINNER];
}

/**
 * La comida que toca ahora: hasta las 16 h, la del mediodía; después, la cena. Va
 * con la hora ESPAÑOLA y no con la del proceso: en Vercel (UTC) el corte caía a
 * las 18:00 en España, y poner un plato en el menú de hoy metía la cena en la
 * comida.
 */
export function currentMealSlot(): "lunch" | "dinner" {
  return hourInSpain() < 16 ? "lunch" : "dinner";
}

/**
 * Etiqueta de un hueco a partir de su clave, sin depender de las preferencias
 * del hogar: una entrada guardada puede ser de un hueco que el hogar ya no
 * planifica (desayuno desactivado después) y sigue habiendo que nombrarla.
 */
export function slotLabel(key: string): string {
  return (
    [BREAKFAST, LUNCH, DINNER].find((s) => s.key === key)?.label ?? key
  );
}

/**
 * «la cena del jueves», para nombrar un hueco dentro de una frase. Sin date-fns: este
 * módulo lo carga el layout de la app, y con ella pesaban más todas las pantallas.
 */
export function slotOfDay(date: string, slot: string): string {
  const article = slot === BREAKFAST.key ? "el" : "la";
  const weekday = new Date(date).toLocaleDateString("es-ES", {
    weekday: "long",
    timeZone: "UTC",
  });
  return `${article} ${slotLabel(slot).toLowerCase()} del ${weekday}`;
}
