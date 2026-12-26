"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Check } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { usePastedLines } from "@/hooks/use-pasted-lines";
import { cn } from "@/lib/utils";
import type { EditableList } from "../list-store";
import type { SyncedItem } from "../list-sync";
import type { CatalogProduct } from "../queries";
import { addedLabel, readListEntry, toAddInput } from "../quick-add";
import { MAX_TYPED, readPastedList, splitEntries } from "../read-list-text";
import { addAllToList, addToList } from "./change-list";
import { PastedListModal } from "./pasted-list-modal";
import { ProductAutocomplete } from "./product-autocomplete";

/** Cuánto se queda a la vista el «Añadido: …». */
const ADDED_VISIBLE_MS = 5_000;

/**
 * Apuntar lo que falta: se escribe, Enter, y el campo queda listo para lo siguiente.
 *
 * Aquí hubo un formulario parecido y se quitó en julio de 2026 (a1176da) porque
 * era la ÚNICA forma de añadir: montar la compra de la semana costaba teclear
 * quince veces. Eso lo hace el selector del «+», y sigue siendo suyo. Pero para
 * «se ha acabado la leche» eran cinco pasos (abrir, tocar el buscador, escribir,
 * Enter, confirmar) y ese es el gesto que se repite todos los días, así que
 * conviven: este para lo suelto y aquel para la compra grande.
 *
 * Reglas del campo (L2, L8): un único campo, sin casillas para la cantidad —se
 * escribe con el nombre, «2 yogures»—; se vacía al instante y no suelta el foco,
 * para encadenar sin que se cierre el teclado.
 *
 * Quien lleva la lista en la cabeza escribe «leche, pan y huevos», y a quien se la
 * mandan por WhatsApp la pega entera (dic-2026): lo primero se apunta de una vez, que
 * se acaba de escribir, y lo segundo se repasa antes (`PastedListModal`).
 */
export function QuickAddForm<T extends SyncedItem>({
  list,
  catalog,
  stock,
  onListProductIds,
  className,
}: {
  list: EditableList<T>;
  catalog: CatalogProduct[];
  /** Lo que hay en casa de cada producto, para avisar al apuntarlo. */
  stock?: Record<string, string>;
  /** Productos que ya están en la lista, para decirlo en el desplegable. */
  onListProductIds: Set<string>;
  className?: string;
}) {
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [text, setText] = useState("");
  // Lo último apuntado. Se dice aquí, junto al campo, porque la fila nueva va al
  // FINAL de la lista: con quince artículos queda fuera de la pantalla y vaciar
  // el campo sin más se lee como que se ha perdido.
  const [added, setAdded] = useState<
    (ReturnType<typeof addedLabel> & { key: number }) | null
  >(null);
  const addCount = useRef(0);
  const [pasted, setPasted] = useState<ReturnType<
    typeof readPastedList
  > | null>(null);

  const pieces = useMemo(() => splitEntries(text, catalog), [text, catalog]);
  const last = pieces.at(-1) ?? "";
  // Tras una coma no se busca nada: lo siguiente aún no se ha empezado a escribir.
  const search = /[,;]\s*$/.test(text) ? "" : readListEntry(last, catalog).name;

  usePastedLines(inputRef, (value) => {
    const read = readPastedList(value, catalog);
    if (read.entries.length === 0) return false;
    setPasted(read);
    return true;
  });

  useEffect(() => {
    if (!added) return;
    const timer = setTimeout(() => setAdded(null), ADDED_VISIBLE_MS);
    return () => clearTimeout(timer);
  }, [added]);

  /** @param chosen Producto elegido en el desplegable: es lo último que se escribía. */
  function add(chosen?: CatalogProduct) {
    inputRef.current?.focus();
    if (pieces.length === 0) return;
    const inputs = pieces.map((piece, i) => {
      const product = i === pieces.length - 1 ? chosen : undefined;
      return toAddInput(readListEntry(piece, catalog, product), catalog);
    });
    setText("");
    if (inputs.length > 1) {
      setAdded(null);
      addAllToList(list, catalog, inputs, { stock });
      return;
    }
    const [input] = inputs;
    const isNew = addToList(list, catalog, input, stock);
    // Si se ha sumado a lo que había ya lo cuenta un aviso, y decir aquí
    // «Añadido» sería contradecirlo.
    const key = (addCount.current += 1);
    setAdded(isNew ? { key, ...addedLabel(input, catalog) } : null);
  }

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        add();
      }}
      className={cn("flex min-w-0 flex-col gap-1.5", className)}
    >
      <div className="flex min-h-4 items-center justify-between gap-3">
        <Label htmlFor={inputId} className="shrink-0">
          Añadir a la lista
        </Label>
        {/* A la altura de la etiqueta y no bajo el campo: ahí lo taparía el
            desplegable, y al aparecer empujaría la lista. La `key` lo vuelve a
            montar en cada alta, o apuntar dos veces lo mismo no se notaría. */}
        <p role="status" className="min-w-0 text-xs text-muted-foreground">
          {added ? (
            <span
              key={added.key}
              className="flex items-center animate-in fade-in duration-200"
            >
              <Check className="mr-1 size-3.5 shrink-0 text-success" aria-hidden />
              <span className="truncate">Añadido: {added.name}</span>
              {added.amount ? (
                <span className="shrink-0 whitespace-pre"> · {added.amount}</span>
              ) : null}
            </span>
          ) : null}
        </p>
      </div>
      <div className="flex gap-2">
        <ProductAutocomplete
          ref={inputRef}
          id={inputId}
          products={catalog}
          value={text}
          filterValue={search}
          onValueChange={setText}
          // Elegir del desplegable es terminar de escribir el nombre: va por el
          // mismo camino que Enter, y así también avisa de lo que ya hay en casa.
          onSelect={add}
          onListProductIds={onListProductIds}
          required={false}
          maxLength={MAX_TYPED}
          placeholder="p. ej. 2 yogures, pan"
        />
        <Button type="submit">
          {pieces.length > 1 ? (
            <span>
              Añadir {pieces.length}
              <span className="sr-only"> productos</span>
            </span>
          ) : (
            "Añadir"
          )}
        </Button>
      </div>
      {pasted ? (
        <PastedListModal
          pasted={pasted}
          items={list.items()}
          catalog={catalog}
          stock={stock}
          onAdd={(inputs) => {
            addAllToList(list, catalog, inputs);
            setPasted(null);
            setText("");
          }}
          onClose={() => setPasted(null)}
        />
      ) : null}
    </form>
  );
}
