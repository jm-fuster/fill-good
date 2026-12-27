"use client";

import type { ReactNode } from "react";

import type { StarterGroup } from "../queries";
import { useStarterMarks } from "../use-starter-marks";

/**
 * El inventario del primer día: el selector mientras esté vacío o quede algo marcado sin
 * añadir, y si no, el listado. Con cosas marcadas, el inventario puede dejar de estar
 * vacío por otro lado (algo que se añade a mano porque no está en el selector, un ticket,
 * la otra persona), y el selector se iba con todo lo que llevara marcado.
 */
export function StarterOrInventory({
  groups,
  loadedAt,
  isEmpty,
  starter,
  children,
}: {
  groups: StarterGroup[];
  loadedAt: number;
  isEmpty: boolean;
  starter: ReactNode;
  children: ReactNode;
}) {
  const { selected } = useStarterMarks(groups, loadedAt);
  return isEmpty || selected.size > 0 ? starter : children;
}
