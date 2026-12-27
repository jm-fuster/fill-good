"use client";

import { memo, useEffect, useId, useRef, useState } from "react";
import { Check, ChevronDown, Link2 } from "lucide-react";

import {
  ProductCombobox,
  type ComboboxProduct,
} from "@/components/product-combobox";
import { SwitchRow } from "@/components/switch-row";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { chainLabel } from "@/features/prices/chains";
import { keepFocusIn } from "@/hooks/use-focus-return";
import type { AliasSighting } from "@/lib/alias-rename";
import { isoDateInSpain, relativeDaysLabel } from "@/lib/dates";
import { formatEuro } from "@/lib/money";
import { normalizeName } from "@/lib/normalize";
import { APPROX } from "@/lib/units";
import { cn } from "@/lib/utils";
import {
  countsPacks,
  isPriceOnly,
  quantityLabel,
  questionOf,
  renameOf,
  stockEntry,
  stockUnitOf,
  type ReviewContext,
  type ReviewLine,
} from "../review";

type SetLine = (patch: Partial<ReviewLine>) => void;

/**
 * Una línea del ticket en dos renglones: cómo se va a guardar y cuánto. Se corrige
 * tocándola, y solo se le añade algo cuando hay una pregunta que contestar.
 *
 * El nombre es el que tendrá en casa. Si el del ticket es otro, va debajo: es lo que
 * deja ver de un vistazo que «Leche» ha salido de una leche de coco.
 */
export const ReceiptLine = memo(function ReceiptLine({
  line,
  context,
  products,
  mixed,
  onChange,
}: {
  line: ReviewLine;
  context: ReviewContext;
  products: ComboboxProduct[];
  /** El ticket trae productos que ya se conocían, así que se dice cuáles son nuevos. */
  mixed: boolean;
  onChange: (itemId: string, patch: Partial<ReviewLine>) => void;
}) {
  const [open, setOpen] = useState(false);
  const product = products.find((p) => p.id === line.productId);
  const name = product?.name ?? (line.description.trim() || "Producto");
  const question = questionOf(line, context);
  const rename = renameOf(line, context);
  const accepted = question !== null && line.productId === question.id;
  const set: SetLine = (patch) => onChange(line.itemId, patch);

  const summary = (
    <span className="flex min-w-0 flex-1 flex-col gap-0.5">
      <span className="flex items-start justify-between gap-3">
        <span
          className={cn(
            "line-clamp-2 min-w-0 font-medium break-words",
            !line.include && "line-through",
          )}
        >
          {name}
        </span>
        {line.totalPrice !== null ? (
          <span className="shrink-0 tabular-nums">
            {formatEuro(line.totalPrice)}
          </span>
        ) : null}
      </span>
      <span className="text-sm break-words text-muted-foreground">
        {line.include
          ? detailsOf(line, context, product, mixed)
          : "No se guarda"}
      </span>
    </span>
  );

  return (
    <li>
      <div className="flex items-start gap-3 pl-3">
        <Checkbox
          checked={line.include}
          onCheckedChange={(v) => set({ include: v === true })}
          aria-label={`Guardar ${name}`}
          className="mt-3.5 size-5 after:-inset-3"
        />
        {line.include ? (
          <button
            type="button"
            aria-expanded={open}
            onClick={() => setOpen((v) => !v)}
            className="flex min-w-0 flex-1 items-start gap-2 rounded-lg py-3 pr-3 text-left transition-colors hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none focus-visible:ring-inset"
          >
            {summary}
            <ChevronDown
              aria-hidden
              className={cn(
                "mt-1 size-4 shrink-0 text-muted-foreground transition-transform duration-150 motion-reduce:transition-none",
                open && "rotate-180",
              )}
            />
          </button>
        ) : (
          // Sin guardarse no hay nada que corregir. El hueco es el de la flecha,
          // para que el importe no se mueva de su columna.
          <div className="flex min-w-0 flex-1 py-3 pr-9 text-muted-foreground">
            {summary}
          </div>
        )}
      </div>

      {question ? (
        <div className="pr-3 pb-3 pl-11">
          <Button
            type="button"
            variant={accepted ? "secondary" : "outline"}
            aria-pressed={accepted}
            onClick={() => set({ productId: accepted ? null : question.id })}
            className="h-auto min-h-11 max-w-full py-2 text-left whitespace-normal"
          >
            {accepted ? <Check aria-hidden /> : <Link2 aria-hidden />}
            <span className="min-w-0 break-words">
              Guardar como «{question.name}»
            </span>
          </Button>
        </div>
      ) : null}

      {rename ? (
        <RenameQuestion
          line={line}
          rename={rename}
          storeChain={context.storeChain}
          set={set}
        />
      ) : null}

      {open && line.include ? (
        <LineEditor
          line={line}
          context={context}
          products={products}
          product={product}
          set={set}
        />
      ) : null}
    </li>
  );
});

/** El segundo renglón: cuánto, y lo que haga falta saber para confirmar tranquilo. */
function detailsOf(
  line: ReviewLine,
  context: ReviewContext,
  product: ComboboxProduct | undefined,
  mixed: boolean,
): string {
  const details = [quantityLabel(line, context)];
  if (line.productId !== null && context.alreadyStocked.has(line.productId)) {
    details.push(
      isPriceOnly(line, context)
        ? "ya en el inventario"
        : "se suma otra vez al inventario",
    );
  }
  const read = normalizeName(line.description);
  if (product) {
    if (product.normalizedName !== read) details.push(line.description);
  } else if (
    mixed &&
    // Con el mismo nombre que uno que ya hay, la acción lo guarda en ese.
    !context.products.some((p) => p.normalizedName === read)
  ) {
    details.push("producto nuevo");
  }
  return details.join(" · ");
}

/**
 * En esta cadena el producto ya tenía otro nombre (L17). Lo que se contesta se aplica al
 * confirmar y no ahora, porque hasta entonces el nombre nuevo no existe.
 */
function RenameQuestion({
  line,
  rename,
  storeChain,
  set,
}: {
  line: ReviewLine;
  rename: AliasSighting;
  storeChain: string | null;
  set: SetLine;
}) {
  const block = useRef<HTMLDivElement>(null);
  const replaced = line.replaceAliasId === rename.id;
  const kept = line.keepAliasId === rename.id;
  // Los botones se van con la respuesta: el foco se queda en «Deshacer».
  useEffect(() => keepFocusIn(block.current), [replaced, kept]);

  return (
    <div
      ref={block}
      className="flex flex-col items-start gap-2 pr-3 pb-3 pl-11 text-sm"
    >
      {replaced || kept ? (
        <>
          <p className="text-muted-foreground">
            {replaced
              ? `Olvidaremos el nombre antiguo, «${rename.alias}».`
              : `Guardaremos los dos nombres, también «${rename.alias}».`}
          </p>
          <Button
            type="button"
            variant="outline"
            onClick={() => set({ replaceAliasId: null, keepAliasId: null })}
          >
            Deshacer
          </Button>
        </>
      ) : (
        <>
          <p className="text-muted-foreground">
            ¿Le han cambiado el nombre? En {chainLabel(storeChain ?? "")} salía
            como «{rename.alias}»
            {rename.lastSeenAt
              ? ` (${relativeDaysLabel(isoDateInSpain(rename.lastSeenAt))})`
              : ""}
            .
          </p>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => set({ replaceAliasId: rename.id })}
            >
              Sí, olvidar ese
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => set({ keepAliasId: rename.id })}
            >
              No, guardar los dos
            </Button>
          </div>
        </>
      )}
    </div>
  );
}

/** Lo que se puede corregir de una línea. */
function LineEditor({
  line,
  context,
  products,
  product,
  set,
}: {
  line: ReviewLine;
  context: ReviewContext;
  products: ComboboxProduct[];
  product: ComboboxProduct | undefined;
  set: SetLine;
}) {
  const id = useId();
  const priceOnly = isPriceOnly(line, context);
  const stockUnit = stockUnitOf(line, context);

  return (
    <div className="flex flex-col gap-3 px-3 pb-3 md:pl-11">
      {/* Alineado con el nombre; los campos, a todo lo ancho en el móvil. */}
      {line.rawText ? (
        <p className="pl-8 text-sm break-words text-muted-foreground md:pl-0">
          En el ticket: {line.rawText}
        </p>
      ) : null}

      <div className="grid grid-cols-[minmax(0,1fr)_6.5rem] gap-3 lg:grid-cols-[minmax(0,1fr)_6.5rem_minmax(0,1fr)]">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`${id}-producto`}>Producto</Label>
          <ProductCombobox
            id={`${id}-producto`}
            products={products}
            value={line.productId}
            onChange={(productId) => set({ productId })}
            allowCreateNew
            createNewLabel="Producto nuevo"
            ariaLabel={`Producto: ${product?.name ?? "Producto nuevo"}`}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`${id}-cantidad`}>
            {countsPacks(line, context)
              ? "Packs"
              : line.unit === "ud"
                ? "Cantidad"
                : `Cantidad (${line.unit})`}
          </Label>
          <Input
            id={`${id}-cantidad`}
            type="number"
            inputMode="decimal"
            min={0}
            step="any"
            value={line.quantity}
            onChange={(e) => set({ quantity: e.target.value })}
          />
        </div>
        {line.productId === null ? (
          <div className="col-span-2 flex flex-col gap-1.5 lg:col-span-1">
            <Label htmlFor={`${id}-nombre`}>Nombre</Label>
            <Input
              id={`${id}-nombre`}
              value={line.description}
              maxLength={200}
              onChange={(e) => set({ description: e.target.value })}
            />
          </div>
        ) : null}
      </div>

      {/* Peso → piezas. Solo en lo que se vende al peso o por volumen y suma stock:
          lo contable ya se cuenta de uno en uno. */}
      {!priceOnly && line.unit !== "ud" ? (
        <fieldset>
          <legend className="mb-1.5 text-sm font-medium">
            En el inventario cuenta como
          </legend>
          <div className="flex flex-wrap gap-2">
            {([line.unit, "ud"] as const).map((unit) => {
              const { label, approx } = stockEntry(line, unit, context);
              return (
                <Button
                  key={unit}
                  type="button"
                  variant={stockUnit === unit ? "default" : "outline"}
                  aria-pressed={stockUnit === unit}
                  onClick={() => set({ stockUnitOverride: unit })}
                >
                  {approx ? `${APPROX} ${label}` : label}
                </Button>
              );
            })}
          </div>
        </fieldset>
      ) : null}

      {line.productId !== null && context.alreadyStocked.has(line.productId) ? (
        <SwitchRow
          id={`${id}-sumar`}
          label="Sumar también al inventario"
          hint="Ya entró al finalizar la compra."
          checked={!priceOnly}
          onChange={(checked) => set({ priceOnlyOverride: !checked })}
        />
      ) : null}
    </div>
  );
}
