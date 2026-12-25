"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/** Lo que espera una fila recién tocada antes de irse a su sitio. */
const SETTLE_MS = 700;

type Row = { id: string; isChecked: boolean };

/**
 * Las filas recién tocadas se quedan donde están hasta que se deja de tocar. Así se
 * ve llenarse el dibujo y, marcando varias cosas seguidas, la de debajo no se sube
 * justo cuando el dedo iba a ella.
 */
export function useSettling() {
  // Las que esperan, con el sitio en el que estaban: `true` es en el carro.
  const [waiting, setWaiting] = useState<ReadonlyMap<string, boolean>>(
    () => new Map(),
  );
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  /** Llámalo con la fila como está ANTES del toque. */
  const hold = useCallback((item: Row) => {
    setWaiting((rows) =>
      rows.has(item.id) ? rows : new Map(rows).set(item.id, item.isChecked),
    );
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setWaiting(new Map()), SETTLE_MS);
  }, []);

  /** Si se pinta en el carro, que no siempre es donde ya está. */
  const inCart = useCallback(
    (item: Row) => waiting.get(item.id) ?? item.isChecked,
    [waiting],
  );

  return { hold, inCart };
}
