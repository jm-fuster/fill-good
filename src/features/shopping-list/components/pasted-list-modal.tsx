"use client";

import { useId, useState } from "react";
import { ShoppingCart } from "lucide-react";

import { ProductIcon } from "@/components/product-icon";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import {
  ResponsiveModal,
  ResponsiveModalContent,
  ResponsiveModalDescription,
  ResponsiveModalFooter,
  ResponsiveModalHeader,
  ResponsiveModalTitle,
} from "@/components/ui/responsive-modal";
import { normalizeName } from "@/lib/normalize";
import type { SyncedItem } from "../list-sync";
import { findSame } from "../merge";
import type { CatalogProduct } from "../queries";
import {
  addedLabel,
  findInCatalog,
  toAddInput,
  type AddInput,
} from "../quick-add";
import { MAX_PASTED, type readPastedList } from "../read-list-text";

/**
 * Lo pegado en el campo, para repasarlo antes de apuntarlo. Lo ha escrito otra persona,
 * así que puede traer un saludo, algo que ya está en la lista o algo que hay en casa:
 * eso se ve aquí, y no después, quitándolo de la lista fila a fila.
 *
 * Lo que ya está en la lista sale sin marcar. Apuntarlo sumaría las cantidades, y pegar
 * dos veces el mismo mensaje dejaría el doble de todo.
 */
export function PastedListModal({
  pasted,
  items,
  catalog,
  stock,
  onAdd,
  onClose,
}: {
  pasted: ReturnType<typeof readPastedList>;
  /** Lo que hay ya en la lista. */
  items: SyncedItem[];
  catalog: CatalogProduct[];
  /** Lo que hay en casa de cada producto. */
  stock?: Record<string, string>;
  onAdd: (inputs: AddInput[]) => void;
  onClose: () => void;
}) {
  const id = useId();
  const [rows, setRows] = useState(() => {
    const pending = items.filter((item) => !item.isChecked);
    return pasted.entries.map((entry) => {
      const input = toAddInput(entry, catalog);
      const product = findInCatalog(input.name, catalog);
      const isListed = findSame(pending, {
        productId: product?.id ?? null,
        normalized: normalizeName(input.name),
      });
      const atHome = product && stock?.[product.id];
      return {
        input,
        product,
        ...addedLabel(input, catalog),
        note: [
          isListed ? "Ya está en la lista" : null,
          atHome ? `En casa: ${atHome}` : null,
        ]
          .filter(Boolean)
          .join(" · "),
        isOn: !entry.doubtful && !isListed,
      };
    });
  });
  const chosen = rows.filter((row) => row.isOn);

  const toggle = (index: number, isOn: boolean) =>
    setRows((prev) =>
      prev.map((row, i) => (i === index ? { ...row, isOn } : row)),
    );

  return (
    <ResponsiveModal open onOpenChange={(open) => !open && onClose()}>
      <ResponsiveModalContent>
        <ResponsiveModalHeader>
          <ResponsiveModalTitle>Lo que has pegado</ResponsiveModalTitle>
          <ResponsiveModalDescription>
            Desmarca lo que no quieras apuntar.
            {pasted.isCut ? ` Solo caben ${MAX_PASTED} cosas: el resto no sale.` : null}
          </ResponsiveModalDescription>
        </ResponsiveModalHeader>
        <div className="flex min-h-0 flex-1 flex-col px-4">
          <ul className="divide-y pb-2">
            {rows.map(({ product, name, amount, note, isOn }, index) => (
              <li key={index}>
                <Label
                  htmlFor={`${id}-${index}`}
                  className="min-h-11 cursor-pointer gap-3 py-2 font-normal"
                >
                  <Checkbox
                    id={`${id}-${index}`}
                    checked={isOn}
                    onCheckedChange={(checked) => toggle(index, checked === true)}
                    className="size-5"
                  />
                  <ProductIcon
                    slug={product?.icon}
                    name={name}
                    categoryIcon={product?.categoryIcon}
                    size={20}
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm break-words">{name}</span>
                    {note ? (
                      <span className="block text-xs text-muted-foreground">
                        {note}
                      </span>
                    ) : null}
                  </span>
                  {amount ? (
                    <span className="shrink-0 text-muted-foreground tabular-nums">
                      {amount}
                    </span>
                  ) : null}
                </Label>
              </li>
            ))}
          </ul>
          <ResponsiveModalFooter sticky>
            <Button
              size="lg"
              disabled={chosen.length === 0}
              onClick={() => onAdd(chosen.map((row) => row.input))}
            >
              <ShoppingCart aria-hidden />
              {chosen.length === 0
                ? "Añadir a la lista"
                : `Añadir ${chosen.length} ${chosen.length === 1 ? "producto" : "productos"} a la lista`}
            </Button>
          </ResponsiveModalFooter>
        </div>
      </ResponsiveModalContent>
    </ResponsiveModal>
  );
}
