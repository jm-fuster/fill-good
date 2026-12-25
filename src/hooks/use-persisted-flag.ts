import * as React from "react";

/**
 * Preferencia booleana persistida en `localStorage`, por dispositivo.
 *
 * Implementado con `useSyncExternalStore` (server snapshot `false`) para no
 * llamar a setState dentro de un efecto (regla `react-hooks/set-state-in-effect`)
 * ni provocar mismatch de hidratación. Como el evento `storage` no se dispara
 * en la propia pestaña, se mantiene un conjunto de listeners local para que la
 * escritura re-renderice a quien use el hook.
 */
const listeners = new Set<() => void>();

function notify() {
  for (const l of listeners) l();
}

/** No depende de la clave, así que vive fuera y la comparten los dos hooks. */
function subscribe(callback: () => void) {
  listeners.add(callback);
  window.addEventListener("storage", callback);
  return () => {
    listeners.delete(callback);
    window.removeEventListener("storage", callback);
  };
}

/**
 * Lo que el navegador no ha dejado guardar, que vale mientras la página siga abierta.
 * Con las cookies bloqueadas falla hasta nombrar `localStorage`, y una preferencia
 * no puede tirar la pantalla que la lee.
 */
const unsaved = new Map<string, string | null>();

function read(key: string): string | null {
  const value = unsaved.get(key);
  if (value !== undefined) return value;
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string | null) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
    unsaved.delete(key);
  } catch {
    unsaved.set(key, value);
  }
  notify();
}

export function usePersistedFlag(
  key: string,
  defaultValue = false,
): [boolean, (next: boolean) => void] {
  const value = React.useSyncExternalStore(
    subscribe,
    () => {
      const raw = read(key);
      return raw === null ? defaultValue : raw === "1";
    },
    () => defaultValue,
  );

  const setValue = React.useCallback(
    (next: boolean) => write(key, next ? "1" : "0"),
    [key],
  );

  return [value, setValue];
}

/**
 * Igual que {@link usePersistedFlag} pero para una elección entre varias (la
 * tienda de la compra, p. ej.), con `null` = «sin elegir». Snapshot de servidor
 * `null`, así que el primer render es siempre el de «sin elegir» y el valor
 * guardado entra al hidratar. Como con `useState`, vale también una función del valor
 * que haya, y entonces quien la llama no tiene que leerlo.
 */
export function usePersistedChoice(
  key: string,
): [string | null, React.Dispatch<React.SetStateAction<string | null>>] {
  const value = React.useSyncExternalStore(
    subscribe,
    () => read(key),
    () => null,
  );

  const setValue = React.useCallback(
    // Se BORRA la clave en vez de guardar "null": así «sin elegir» es un solo
    // estado (ausencia) y no dos que haya que tratar igual en cada lectura.
    (next: React.SetStateAction<string | null>) =>
      write(key, typeof next === "function" ? next(read(key)) : next),
    [key],
  );

  return [value, setValue];
}
