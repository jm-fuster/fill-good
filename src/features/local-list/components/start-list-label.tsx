"use client";

import { useLocalRows } from "../use-local-rows";

/**
 * Solo el texto es de cliente, que es lo que depende de si hay una lista empezada. Con
 * el botón entero, `Button` y sus estilos (`cva`, `tailwind-merge`) iban al navegador
 * en la portada y en las legales, que por lo demás los pinta el servidor.
 */
export function StartListLabel() {
  const started = (useLocalRows()?.length ?? 0) > 0;
  return started ? "Seguir con mi lista" : "Empezar mi lista";
}
