"use client";

import { useState } from "react";
import { ShoppingCart } from "lucide-react";

import { RetryButton } from "@/components/layout/retry-button";
import {
  addToList,
  removeFromList,
} from "@/features/shopping-list/components/change-list";
import { QuickAddForm } from "@/features/shopping-list/components/quick-add-form";
import { SuggestionRow } from "@/features/shopping-list/components/suggestion-row";
import { useSuggestions } from "@/features/shopping-list/components/use-suggestions";
import type { ListStore } from "@/features/shopping-list/list-store";
import type { ListItem } from "@/features/shopping-list/queries";
import { nameList } from "@/lib/name-list";
import type { TodayOverview } from "../queries";
import { TodaySection } from "./section";

/** Las que caben; el resto está en la lista, a un toque. */
const MAX_SUGGESTIONS = 3;
/** Cuántos artículos se nombran antes de contar el resto. */
const NAMED_ITEMS = 5;

const TITLE = "Lista de la compra";

/** Qué hay que comprar, y apuntar lo que falte sin salir de aquí. */
export function TodayList({
  items,
  list,
  finishedProductIds,
  suggestions,
  stock,
  catalog,
}: Pick<TodayOverview, "suggestions" | "stock" | "catalog"> & {
  items: ListItem[];
  list: ListStore<ListItem>;
  /** Lo recién terminado arriba, que ya se ofrece apuntar allí. */
  finishedProductIds: ReadonlySet<string>;
}) {
  // Lo apuntado desde aquí se queda en su sitio, marcado: si la fila se fuera,
  // las demás subirían y el segundo toque caería en otra cosa.
  const [added, setAdded] = useState<ReadonlySet<string>>(new Set());

  const pending = items.filter((i) => !i.isChecked);
  const onList = new Set<string>();
  const hidden = new Set(finishedProductIds);
  for (const { productId, isChecked } of items) {
    if (!productId) continue;
    onList.add(productId);
    // Lo que ya está en el carro sí se va: no es momento de quitarlo.
    if (isChecked || !added.has(productId)) hidden.add(productId);
  }
  const { suggestions: visible, dismiss } = useSuggestions(suggestions, hidden);
  const shown = visible.slice(0, MAX_SUGGESTIONS);

  return (
    <TodaySection
      icon={ShoppingCart}
      title={TITLE}
      count={pending.length}
      href="/lista"
    >
      <div className="flex flex-col gap-3 p-3">
        <p className="text-sm text-pretty">
          {pending.length > 0
            ? nameList(
                pending.map((i) => i.name),
                NAMED_ITEMS,
              )
            : items.length > 0
              ? "Todo lo apuntado está ya en el carro."
              : "No hay nada apuntado."}
        </p>
        <QuickAddForm
          catalog={catalog}
          onListProductIds={onList}
          onAdd={(input) => addToList(list, catalog, input, stock)}
        />
      </div>
      {shown.length > 0 ? (
        <div className="border-t p-3">
          <h3 className="mb-1 text-sm font-medium">Te puede faltar</h3>
          <ul className="flex flex-col gap-0.5">
            {shown.map((s) => (
              <SuggestionRow
                key={s.productId}
                suggestion={s}
                added={onList.has(s.productId)}
                onAdd={(input) => {
                  setAdded((prev) => new Set(prev).add(s.productId));
                  addToList(list, catalog, input);
                }}
                onRemove={() => {
                  const item = items.find((i) => i.productId === s.productId);
                  if (item) removeFromList(list, item.id);
                }}
                onDismiss={dismiss}
              />
            ))}
          </ul>
        </div>
      ) : null}
    </TodaySection>
  );
}

/** Lo mismo que dice `/lista` cuando no la puede cargar. */
export function TodayListError() {
  return (
    <TodaySection icon={ShoppingCart} title={TITLE} href="/lista">
      <div className="flex flex-col items-start gap-3 p-3">
        <p className="text-sm text-muted-foreground">
          No se pudo cargar la lista.
        </p>
        <RetryButton variant="outline" />
      </div>
    </TodaySection>
  );
}
