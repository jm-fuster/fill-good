import "server-only";

import { reportFailure } from "./failure-log";
import { failureLabel } from "./failure-shape";

/**
 * Red de seguridad para una Server Action: registra el fallo con una etiqueta
 * buscable y devuelve un texto que el usuario pueda leer —y repetir— en vez de
 * un 500.
 *
 * Por qué hace falta. Una excepción sin capturar en una acción sale como error
 * de servidor, y en producción Next borra el mensaje a propósito («omitted in
 * production builds to avoid leaking sensitive details»): al cliente solo le
 * llega un `digest`, que es un hash y no se puede revertir. Resultado: el
 * usuario ve una pantalla rota, quien programa ve un número, y para saber qué
 * pasó de verdad hay que ir a buscar ese número al log del servidor. Es la peor
 * combinación posible justo cuando algo se rompe en manos de alguien.
 *
 * Lo que se devuelve incluye el TIPO de fallo (`failureLabel`), y eso es
 * deliberado: `PGRST303`, `ClerkAPIResponseError` o `AI_LoadAPIKeyError` no son
 * datos de nadie —no llevan filas, ni tokens, ni identificadores— y son
 * exactamente lo que convierte «algo ha fallado» en un diagnóstico. El mensaje
 * completo del error se queda en el servidor, que es donde debe estar.
 */

/**
 * Registra el fallo, lo apunta para que llegue el aviso y devuelve el mensaje para
 * el usuario.
 *
 * @param where Nombre de la acción. Va en el log con el prefijo `[Fill Good]`
 *   para poder encontrarlo por texto, sin depender del `digest`.
 */
export function serverFailureMessage(where: string, err: unknown): string {
  console.error(`[Fill Good] ${where} falló:`, err);
  reportFailure(where, err);
  const label = failureLabel(err);
  return label
    ? `Algo ha fallado en el servidor (${label}). Vuelve a intentarlo.`
    : "Algo ha fallado en el servidor. Vuelve a intentarlo.";
}
