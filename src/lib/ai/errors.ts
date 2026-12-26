import "server-only";

import { APICallError, LoadAPIKeyError, RetryError } from "ai";

import { reportKnownFailure } from "@/lib/failure-log";

export type AiErrorKind = "rate_limit" | "timeout" | "config" | "other";

function isAbortLike(e: unknown): boolean {
  return (
    e instanceof Error &&
    (e.name === "TimeoutError" || e.name === "AbortError")
  );
}

/**
 * Clasifica un error de una llamada al AI SDK para dar un mensaje útil al
 * usuario (free tier de Gemini). Un 429/saturación no debe presentarse igual que
 * "foto borrosa". Tras los reintentos internos del SDK el error puede venir
 * envuelto en `RetryError` (`lastError`), así que se inspecciona en ambos niveles.
 */
export function classifyAiError(err: unknown): AiErrorKind {
  const unwrapped = RetryError.isInstance(err) ? err.lastError : err;

  // Timeout/abort: AbortSignal.timeout produce un DOMException TimeoutError; el
  // SDK puede además envolverlo en RetryError con reason "abort".
  if (RetryError.isInstance(err) && err.reason === "abort") return "timeout";
  if (isAbortLike(err) || isAbortLike(unwrapped)) return "timeout";

  // Saturado: sin cuota (429) o sin capacidad (503).
  if (isSaturated(err) || isSaturated(unwrapped)) return "rate_limit";

  /*
    Configuración rota, que es lo que NO se distinguía y salía como «other»:
    falta o caduca `GOOGLE_GENERATIVE_AI_API_KEY`, o alguien pone un id de
    modelo que no existe en `AI_MODEL_*` (`getModel` no valida nada, así que el
    404 llega aquí). El usuario recibía entonces «prueba con una foto más
    nítida» —o «inténtalo de nuevo»— para SIEMPRE: reencuadraba, recortaba,
    repetía, y cada intento le gastaba cuota. El único rastro quedaba en un
    console.error del servidor que nadie mira si nadie sabe que hay que mirarlo.

    Se reconoce por el nombre del error de credenciales del SDK y por los 4xx
    que no son de cuota y que el propio SDK marca como no reintentables: un 400
    o un 404 no los arregla el usuario con otra foto, y volver a intentarlo
    tampoco.
  */
  if (isConfigLike(err) || isConfigLike(unwrapped)) return "config";

  return "other";
}

/**
 * Lo que se le dice a quien pidió algo a la IA y no ha salido. `what` completa «No
 * se pudo…» («leer el ticket», «generar la cena del jueves») y va siempre: nadie se
 * queda mirando, así que el aviso puede salir en otra pantalla y un minuto después.
 */
export function aiFailureMessage(
  what: string,
  kind: AiErrorKind,
  otherwise = "Vuelve a intentarlo.",
): string {
  switch (kind) {
    case "rate_limit":
      return `No se pudo ${what}: el servicio de IA está saturado. Espera un minuto y vuelve a intentarlo.`;
    case "timeout":
      return `No se pudo ${what}: la IA ha tardado demasiado. Vuelve a intentarlo.`;
    case "config":
      return `No se pudo ${what}: la IA no está bien configurada. Repetirlo no lo va a arreglar: hay que revisar la configuración de la app.`;
    case "other":
      return `No se pudo ${what}. ${otherwise}`;
  }
}

/**
 * ¿Google ha rechazado la petición por saturación, sin llegar a generar?
 *
 * El 429 es la cuota de la app; el 503, que Google no da abasto («This model is
 * currently experiencing high demand»), y en el plan gratuito es el más común de
 * los dos. Faltaba, y salía como «other»: a quien escaneaba un ticket se le pedía
 * una foto más nítida y encima perdía el intento. Los demás 5xx se quedan fuera:
 * un 500 o un 504 pueden llegar con el modelo ya trabajando.
 */
function isSaturated(e: unknown): boolean {
  return (
    APICallError.isInstance(e) && (e.statusCode === 429 || e.statusCode === 503)
  );
}

function isConfigLike(e: unknown): boolean {
  // `isInstance` y no `instanceof` ni el nombre: es la comprobación que expone
  // el SDK y la única que sobrevive a tener dos copias del paquete en el árbol.
  if (LoadAPIKeyError.isInstance(e)) return true;
  if (!APICallError.isInstance(e)) return false;
  const status = e.statusCode ?? 0;
  return status >= 400 && status < 500 && status !== 429 && !e.isRetryable;
}

/**
 * Lo que se registra de un fallo de IA: el tipo y el código, NUNCA el contenido.
 *
 * Registrar el error entero volcaba en los logs de Vercel lo que es del hogar:
 * `NoObjectGeneratedError.text` es la respuesta completa del modelo (las líneas
 * del ticket, la semana, la receta), `TypeValidationError.message` incrusta el
 * valor en JSON y `APICallError.requestBodyValues` lleva el prompt y el archivo.
 * La política de privacidad solo anuncia registros técnicos, y para depurar
 * basta con saber qué falló, no qué decía.
 */
function aiErrorForLog(err: unknown): Record<string, unknown> {
  const unwrapped = RetryError.isInstance(err) ? err.lastError : err;
  const e = unwrapped instanceof Error ? unwrapped : null;
  return {
    kind: classifyAiError(err),
    name: e?.name ?? typeof unwrapped,
    ...(APICallError.isInstance(unwrapped)
      ? { statusCode: unwrapped.statusCode }
      : {}),
    ...(RetryError.isInstance(err) ? { retryReason: err.reason } : {}),
  };
}

/** Cómo sale cada tipo en el registro. «other» va con el nombre del error. */
const LOGGED_AS: Record<Exclude<AiErrorKind, "other">, string> = {
  // Estos dos no tienen arreglo aquí: solo avisan si se repiten en el día.
  rate_limit: "IA saturada",
  timeout: "IA lenta",
  config: "IA mal configurada",
};

/**
 * Deja constancia de una petición a la IA que no ha salido y dice de qué tipo es,
 * que es lo que decide qué se le cuenta al usuario y si recupera el intento.
 */
export function logAiFailure(what: string, err: unknown): AiErrorKind {
  const detail = aiErrorForLog(err);
  console.error(`${what}:`, detail);
  const kind = classifyAiError(err);
  reportKnownFailure(
    what,
    kind === "other" ? String(detail.name) : LOGGED_AS[kind],
    "statusCode" in detail ? `Google contestó ${detail.statusCode}` : null,
  );
  return kind;
}
