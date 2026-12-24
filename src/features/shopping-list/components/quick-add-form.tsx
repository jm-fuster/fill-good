"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Check } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import type { ParsedItem } from "@/lib/parse-quantity";
import type { CatalogProduct } from "../queries";
import { addedLabel, findInCatalog, readListEntry } from "../quick-add";
import type { AddInput, AddOutcome } from "./add-item";
import { ProductAutocomplete } from "./product-autocomplete";

/** Cuánto se queda a la vista el «Añadido: …». */
const ADDED_VISIBLE_MS = 5_000;

/**
 * Apuntar UNA cosa: se escribe, Enter, y el campo queda listo para la siguiente.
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
 * para encadenar sin que se cierre el teclado; y si algo falla, lo escrito
 * vuelve.
 */
export function QuickAddForm({
  catalog,
  onListProductIds,
  onAdd,
  className,
}: {
  catalog: CatalogProduct[];
  /** Productos que ya están en la lista, para decirlo en el desplegable. */
  onListProductIds: Set<string>;
  onAdd: (input: AddInput) => Promise<AddOutcome>;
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

  const entry = useMemo(() => readListEntry(text, catalog), [text, catalog]);

  useEffect(() => {
    if (!added) return;
    const timer = setTimeout(() => setAdded(null), ADDED_VISIBLE_MS);
    return () => clearTimeout(timer);
  }, [added]);

  async function add({ name, quantity, unit }: ParsedItem) {
    inputRef.current?.focus();
    if (name.length === 0) return;

    const typed = text;
    const input: AddInput = {
      kind: "free",
      name: findInCatalog(name, catalog)?.name ?? name,
      quantity,
      unit,
    };
    const key = (addCount.current += 1);
    setText("");
    setAdded({ key, ...addedLabel(input, catalog) });

    const outcome = await onAdd(input);
    if (outcome === "added") return;
    // Falló o se sumó a lo que había: lo cuenta el aviso, y dejar aquí
    // «Añadido» sería contradecirlo. Solo si sigue siendo el último.
    setAdded((current) => (current?.key === key ? null : current));
    // El texto vuelve para reintentar, salvo que ya se esté escribiendo otra
    // cosa: pisarla sería peor que volver a teclear esta (el aviso dice cuál).
    if (outcome === "failed") {
      setText((current) => (current === "" ? typed : current));
    }
  }

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        void add(entry);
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
          filterValue={entry.name}
          onValueChange={setText}
          // Elegir del desplegable es terminar de escribir el nombre: va por el
          // mismo camino que Enter, y así también avisa de lo que ya hay en casa.
          onSelect={(product) => void add(readListEntry(text, catalog, product))}
          onListProductIds={onListProductIds}
          required={false}
          placeholder="p. ej. 2 yogures"
        />
        <Button type="submit">Añadir</Button>
      </div>
    </form>
  );
}
