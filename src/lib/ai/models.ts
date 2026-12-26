import { google } from "@ai-sdk/google";
import type { LanguageModel } from "ai";

/**
 * Registry de modelos IA por tarea.
 *
 * Toda llamada a IA de la app pasa por getModel(tarea) — nunca se instancia
 * un modelo directamente en una feature. Así, migrar de proveedor (p. ej. del
 * free tier de Gemini a Claude) es: instalar el paquete del provider, añadir
 * su rama aquí y cambiar las env vars. Prompts, schemas zod y features no
 * cambian.
 *
 * Env vars: AI_MODEL_RECEIPTS, AI_MODEL_MENUS, AI_MODEL_RECIPES (id del modelo) y
 * GOOGLE_GENERATIVE_AI_API_KEY (la lee el provider de Google automáticamente).
 *
 * Los ids van FIJOS, no por alias `*-latest`: con el alias Google mueve el
 * modelo por debajo y la calidad de la extracción o del menú cambia sin que
 * nadie toque el repo. Aquí subir de versión es un commit.
 *
 * Ojo: un id fijo tampoco es una garantía. En dic-2026 Google retiró
 * `gemini-3.5-flash` y dejó el id vivo redirigido a `gemini-3.6-flash`, cuota
 * incluida (20 peticiones al día en el plan gratuito), sin que aquí cambiara ni
 * fallara nada. Los avisos salen en aistudio.google.com/docs/deprecations.
 */
const DEFAULT_MODELS = {
  /** Extracción de tickets: visión + salida estructurada. Barato y rápido. */
  receipts: "gemini-3.5-flash-lite",
  /**
   * Generación de menús: flash-lite, y no por ahorrar. Hasta dic-2026 iba en
   * flash, porque inventar una semana coherente no es extraer lo ya escrito;
   * pero un menú que no llega no es mejor que uno algo más soso. Medido el
   * 23-dic-2026 con `npm run compare:menu`, menús entregados antes de los 60 s
   * a los que aborta la acción: lite 5 de 5 (8-26 s, sin un parche del
   * validador), helium 1 de 5, 3.6-flash 2 de 8 y 3.8-flash 0 de 8.
   *
   * Lo que se pierde: lite repite uno o dos platos de las dos semanas
   * anteriores aunque el prompt se lo prohíba. Los cambia la app
   * (`recent-repeats.ts`), salvo en las casas con reglas en texto libre o que
   * evitan algo que no está en el nombre de un ingrediente, que solo entiende el
   * modelo. `gemini-helium` no repite y cabe mejor en el presupuesto, pero tarda
   * 57-85 s.
   */
  menus: "gemini-3.5-flash-lite",
  /**
   * Cómo se cocina un plato: cantidades por ingrediente y pasos. Aquí manda la
   * calidad y no la rapidez, al revés que en los menús: esas cantidades acaban
   * en la lista de la compra y en el descuento del inventario, así que un «500 g
   * de azafrán» no es una frase fea, es dinero.
   *
   * Probado el 23-dic-2026 con ocho platos, uno de ellos inventado. Helium
   * respetó todas las cantidades que ya había y dejó vacío el plato que no
   * existe; lite cambió una (los pasos pedían 2 yogures y la lista decía 1) y se
   * inventó la receta.
   *
   * Lo que se pierde: helium no siempre llega. Entregó 8 de 14 antes de los 45 s
   * a los que aborta la acción; las que llegaron tardaron 3-21 s y casi todas
   * las demás se quedaron colgadas hasta el corte, sin depender del plato. Y en
   * el plan gratuito da 20 peticiones al día para todo el proyecto. Por las dos
   * cosas esta tarea tiene relevo (`FALLBACK_MODELS`).
   */
  recipes: "gemini-helium",
} as const;

/**
 * Modelo de RELEVO: a quién se le pide lo mismo cuando el de la tarea no
 * contesta. Solo lo tienen las recetas, que es donde el mejor modelo es también
 * el que falla: lite contesta en 1-5 s, y una receta algo peor es mejor que
 * esperar 45 s para leer un error. Cuándo entra lo decide quien llama
 * (`generateRecipeWithFallback`).
 */
const FALLBACK_MODELS = {
  recipes: "gemini-3.5-flash-lite",
} as const;

export type AiTask = keyof typeof DEFAULT_MODELS;

const ENV_KEYS: Record<AiTask, string> = {
  receipts: "AI_MODEL_RECEIPTS",
  menus: "AI_MODEL_MENUS",
  recipes: "AI_MODEL_RECIPES",
};

export function getModel(task: AiTask): LanguageModel {
  const modelId = process.env[ENV_KEYS[task]] ?? DEFAULT_MODELS[task];
  return google(modelId);
}

/** El de relevo de una tarea; las que no tienen no compilan. */
export function getFallbackModel(
  task: keyof typeof FALLBACK_MODELS,
): LanguageModel {
  return google(FALLBACK_MODELS[task]);
}
