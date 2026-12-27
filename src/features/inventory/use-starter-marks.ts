"use client";

import { useCallback, useMemo } from "react";

import { usePersistedChoice } from "@/hooks/use-persisted-flag";
import { readMarks, STARTER_DRAFT_KEY, writeMarks } from "./catch-up-draft";
import type { StarterGroup } from "./queries";

/**
 * Lo que va marcado en el selector del primer día y aún no está en el inventario. Lo
 * leen el propio selector y quien decide si sigue en pantalla (`StarterOrInventory`).
 */
export function useStarterMarks(
  groups: readonly StarterGroup[],
  /** Cuándo cargó la pantalla (ms, del servidor). */
  loadedAt: number,
) {
  const [draft, setDraft] = usePersistedChoice(STARTER_DRAFT_KEY);

  // De lo guardado solo vale lo que se ofrece: lo demás ya ha entrado por otro lado, o
  // es de otro hogar.
  const selected = useMemo(() => {
    const marks = readMarks<true>(draft, loadedAt);
    return new Set(
      groups
        .flatMap((group) => group.products.map((product) => product.id))
        .filter((id) => marks[id]),
    );
  }, [draft, groups, loadedAt]);

  const toggle = useCallback(
    (id: string) =>
      setDraft((current) => {
        const { [id]: marked, ...rest } = readMarks<true>(current, loadedAt);
        const next = marked ? rest : { ...rest, [id]: true as const };
        return Object.keys(next).length > 0 ? writeMarks(next, loadedAt) : null;
      }),
    [setDraft, loadedAt],
  );

  const forget = useCallback(() => setDraft(null), [setDraft]);

  return { selected, toggle, forget };
}
