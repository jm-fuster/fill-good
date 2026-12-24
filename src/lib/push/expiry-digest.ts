import { expiryLabel, getExpiryStatus } from "@/lib/dates";

/** Días de antelación con los que avisa el resumen diario. */
export const EXPIRY_DIGEST_DAYS = 3;

/**
 * Texto del resumen diario de caducidades, o null si hoy no hay nada que avisar.
 *
 * **Lo ya caducado no entra.** La consulta solo ponía techo a la fecha, así que
 * un yogur olvidado en agosto volvía a la notificación cada mañana, para
 * siempre; y en cuanto eran dos cosas, el texto decía «caducan en los próximos 3
 * días» de algo caducado hacía meses. Peor aún, tapaba lo que sí urgía: con algo
 * viejo en la despensa, el pollo que caducaba mañana salía como «2 productos» y
 * sin nombre. Un aviso que se repite y no es verdad se apaga, y con él el útil.
 * Cada producto ya ha salido hasta cuatro mañanas antes de su fecha; a partir de
 * ahí lo dicen el inventario y la lista, que es donde se arregla.
 *
 * Cuenta PRODUCTOS y no lotes, como la voz (`readExpiring`): el mismo yogur en la
 * nevera y en la despensa es una sola cosa de la que preocuparse.
 *
 * Vive fuera de la ruta para poder fijarlo (`npm run check:fechas`): quitar el
 * corte no cambia ningún tipo, solo lo que lee la gente.
 */
export function expiryDigestBody(
  rows: { name: string; expiryDate: string | null }[],
): string | null {
  const daysByName = new Map<string, number>();
  for (const { name, expiryDate } of rows) {
    const status = getExpiryStatus(expiryDate, EXPIRY_DIGEST_DAYS);
    // «soon» es justo la ventana: de hoy a dentro de tres días.
    if (status?.status !== "soon") continue;
    daysByName.set(
      name,
      Math.min(status.days, daysByName.get(name) ?? status.days),
    );
  }

  if (daysByName.size === 0) return null;
  if (daysByName.size > 1) {
    return `${daysByName.size} productos caducan en los próximos ${EXPIRY_DIGEST_DAYS} días`;
  }
  const [[name, days]] = daysByName;
  return `${name} ${expiryLabel(days).toLowerCase()}`;
}
