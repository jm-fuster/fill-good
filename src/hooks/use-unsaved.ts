"use client";

import {
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { toast } from "sonner";

import {
  forgetUnsaved,
  purgeUnsaved,
  readUnsaved,
  writeUnsaved,
} from "@/lib/unsaved";

const never = () => () => {};

export type LeftUnsaved<T> = { value: T; base: string };

/**
 * Lo que se dejó sin guardar en una pantalla la otra vez, si hay algo.
 *
 * Al cargar la página se pinta primero lo que mandó el servidor, que no sabe nada de esto, y
 * esto llega un instante después: quien lo usa monta el formulario otra vez, con otra `key`.
 *
 * @param read Se queda con lo que se entienda; `null` si no hay nada que recuperar.
 */
export function useLeftUnsaved<T>(
  key: string,
  read: (value: unknown) => T | null,
): LeftUnsaved<T> | null {
  const [left] = useState((): LeftUnsaved<T> | null => {
    const stored = readUnsaved(key);
    if (stored === null) return null;
    const value = read(stored.value);
    return value === null ? null : { value, base: stored.base };
  });
  const isHydrated = useSyncExternalStore(
    never,
    () => true,
    () => false,
  );
  return isHydrated ? left : null;
}

/**
 * Guarda en el dispositivo lo que hay sin guardar en una pantalla: con cada cambio y no al
 * salir, que el móvil puede cerrar la app sin avisar. Al irse dice que sigue ahí.
 *
 * @param value Lo escrito, o `null` si no hay nada que perder.
 * @param base Lo que había guardado cuando se empezó a escribir.
 */
export function useUnsaved(
  key: string,
  value: object | null,
  base: string,
  note: { title: string; description: string },
) {
  const json = value === null ? null : JSON.stringify(value);
  const isWritten = useRef(false);
  const isDone = useRef(false);

  useEffect(purgeUnsaved, []);
  // Si se vuelve enseguida, el aviso de haberse ido sin guardar ya no viene a cuento.
  useEffect(() => void toast.dismiss(key), [key]);

  useEffect(() => {
    if (isDone.current) return;
    if (json !== null) {
      writeUnsaved(key, json, base);
      isWritten.current = true;
    } else if (isWritten.current) {
      forgetUnsaved(key);
      isWritten.current = false;
    }
  }, [key, json, base]);

  // Solo al cambiar de pantalla: el formulario también se desmonta al recuperar lo que se
  // dejó. Y si ya no está guardado es que se ha tirado, como al descartar el ticket.
  const onUnmount = useEffectEvent((openedAt: string) => {
    if (window.location.pathname === openedAt) return;
    if (json === null || readUnsaved(key) === null) return;
    toast(note.title, { id: key, description: note.description, duration: 5000 });
  });
  useEffect(() => {
    const openedAt = window.location.pathname;
    return () => onUnmount(openedAt);
  }, []);

  return {
    /** Ya se ha guardado, o no se quiere: que no vuelva a salir. */
    forget: () => {
      isDone.current = true;
      forgetUnsaved(key);
    },
  };
}
