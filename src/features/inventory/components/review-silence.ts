import { toast } from "sonner";

import { trackFromClient } from "@/features/usage/track";
import { getWeekStart } from "@/lib/dates";

/**
 * Snooze diario y silencio semanal viven en COOKIES por dispositivo, no en la
 * base: son "molestia personal", no dato del hogar. Que un miembro aparte la
 * pregunta hoy no debe callarla para el otro, que puede estar en la cocina y
 * contestarla en veinte segundos. El estado durable del hogar son las dos
 * columnas de `households` (activado, y cuándo se repasó por última vez).
 */
export function setReviewCookie(name: string, value: string, days: number) {
  document.cookie = `${name}=${value}; path=/; max-age=${days * 86_400}; samesite=lax`;
}

/** No volver a sacar la tarjeta de la despensa en lo que queda de semana. */
export function silencePantryWeek() {
  setReviewCookie("pantry_review_silenced_week", getWeekStart(), 14);
  toast.success("No preguntaremos más esta semana");
  trackFromClient({
    name: "pantry_review_postponed",
    props: { until: "week" },
  });
}
