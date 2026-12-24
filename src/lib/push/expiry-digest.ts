import { expiryLabel, getExpiryStatus } from "@/lib/dates";

/** Días de antelación con los que avisa el resumen diario. */
const EXPIRY_DIGEST_DAYS = 3;

/**
 * Texto del resumen diario de lo que hay que gastar, o null si hoy no hay nada
 * que avisar.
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
 * **Lo que no tiene fecha avisa una sola vez**, la víspera de lo que suele aguantar
 * (`lastsDays`), y siempre con su nombre. Es una aproximación y puede que ya no
 * quede, así que no insiste, y «2 productos» no le serviría a nadie.
 *
 * Cuenta PRODUCTOS y no lotes, como la voz (`readExpiring`): el mismo yogur en la
 * nevera y en la despensa es una sola cosa de la que preocuparse.
 *
 * Vive fuera de la ruta para poder fijarlo (`npm run check:fechas`): quitar el
 * corte no cambia ningún tipo, solo lo que lee la gente.
 */
export function expiryDigestBody(
  rows: {
    name: string;
    expiryDate: string | null;
    /** Días que le quedan a lo fresco sin fecha, por lo que suele aguantar. */
    lastsDays: number | null;
  }[],
): string | null {
  const parts = [datedPart(rows), freshPart(rows)].filter((p) => p !== null);
  return parts.length > 0 ? parts.join(". ") : null;
}

function datedPart(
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

/** Nombres que caben en el aviso antes de resumir el resto. */
const MAX_FRESH_NAMES = 3;

function freshPart(
  rows: { name: string; lastsDays: number | null }[],
): string | null {
  const names = new Set(
    rows.filter((r) => r.lastsDays === 1).map((r) => r.name),
  );
  if (names.size === 0) return null;
  const shown = [...names].slice(0, MAX_FRESH_NAMES);
  if (names.size > shown.length) shown.push(`${names.size - shown.length} más`);
  const list = new Intl.ListFormat("es").format(shown);
  return `${list}: mejor entre hoy y mañana`;
}
