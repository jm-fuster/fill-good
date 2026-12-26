import { readStored, writeStored } from "./device-storage";

/**
 * Lo que se está escribiendo en una pantalla y aún no se ha guardado, en el dispositivo.
 * Tocar una pestaña sin querer, una llamada o que el móvil cierre la app se llevaban los
 * diez pasos de una receta. Sin React: lo usa `useUnsaved`. Lo fija `check:borradores`.
 */

/**
 * Con qué empieza el nombre de cada uno, que es como los borra el cierre de sesión. Cuando
 * se acaba sola se quedan (`clear-local-data.ts`): tener que entrar otra vez no puede costar
 * lo que se dejó a medias.
 */
export const UNSAVED_PREFIXES = ["receta:", "ticket:"];

/** Con un mes, ya no se sabe ni de qué era. */
const TTL_MS = 30 * 24 * 60 * 60 * 1000;

export type Unsaved = {
  value: unknown;
  /** Lo que había guardado cuando se empezó a escribir encima. */
  base: string;
};

function parse(raw: string | null): Unsaved | null {
  if (raw === null) return null;
  try {
    const { at, base, value } = JSON.parse(raw) as Record<string, unknown>;
    const isFresh = typeof at === "number" && Math.abs(Date.now() - at) <= TTL_MS;
    return isFresh ? { value, base: typeof base === "string" ? base : "" } : null;
  } catch {
    return null;
  }
}

export function readUnsaved(key: string): Unsaved | null {
  return parse(readStored(key));
}

/** @param json Lo escrito, ya en JSON: quien lo guarda lo necesita así para comparar. */
export function writeUnsaved(key: string, json: string, base: string) {
  writeStored(
    key,
    `{"at":${Date.now()},"base":${JSON.stringify(base)},"value":${json}}`,
  );
}

export function forgetUnsaved(key: string) {
  writeStored(key, null);
}

/** Quita los que ya no se van a recuperar: los de hace más de un mes y los que no se leen. */
export function purgeUnsaved() {
  try {
    for (const key of Object.keys(localStorage)) {
      if (!UNSAVED_PREFIXES.some((prefix) => key.startsWith(prefix))) continue;
      if (parse(localStorage.getItem(key)) === null) localStorage.removeItem(key);
    }
  } catch {
    // Sin `localStorage` no hay nada que quitar.
  }
}
