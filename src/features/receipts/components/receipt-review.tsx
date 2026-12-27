"use client";

import { useCallback, useEffect, useId, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { format, parseISO } from "date-fns";
import { es } from "date-fns/locale";
import { Check, PackageCheck, ScanLine, TriangleAlert } from "lucide-react";
import { toast } from "sonner";

import { CollapsibleFields } from "@/components/collapsible-fields";
import { ActionBar } from "@/components/layout/action-bar";
import { EmptyState } from "@/components/layout/empty-state";
import { LeaveLink } from "@/components/layout/leave-link";
import type { ComboboxProduct } from "@/components/product-combobox";
import { UnsavedNotice } from "@/components/unsaved-notice";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { usedUpNote } from "@/features/inventory/restock";
import { chainLabel, chainOptions } from "@/features/prices/chains";
import type { ReceiptSavingsSummary } from "@/features/prices/savings";
import type { TripComparison } from "@/features/shopping-list/trip-comparison";
import { useLeave } from "@/hooks/use-leave";
import {
  useLeftUnsaved,
  useUnsaved,
  type LeftUnsaved,
} from "@/hooks/use-unsaved";
import { actionErrorMessage } from "@/lib/action-error";
import type { AliasSighting } from "@/lib/alias-rename";
import { formatEuro } from "@/lib/money";
import { normalizeName } from "@/lib/normalize";
import type { UnitType } from "@/lib/supabase/types";
import { confirmReceiptAction } from "../actions";
import type {
  ReceiptHeader,
  ReceiptItem,
  ReceiptSuggestion,
} from "../queries";
import {
  isPriceOnly,
  questionOf,
  toDecision,
  type ReviewContext,
  type ReviewLine,
} from "../review";
import {
  correctionsIn,
  reviewOf,
  unsavedReviewKey,
  withCorrections,
  type Review,
} from "../unsaved-review";
import { DeleteReceiptButton } from "./delete-receipt-button";
import { ReceiptLine } from "./receipt-line";
import { SavingsCelebration } from "./savings-celebration";

type ReceiptReviewProps = {
  receipt: ReceiptHeader;
  items: ReceiptItem[];
  products: ComboboxProduct[];
  /** Unidades por pack por producto (F4); solo los que tienen pack. */
  packByProduct: Record<string, number>;
  /** Cuánto pesa una pieza de cada producto o línea; solo lo que se sabe. */
  contentOf: ReviewContext["contentOf"];
  /** Candidatos del servidor por línea (E6): catálogo y nombres de ticket. */
  suggestions: ReceiptSuggestion[];
  /**
   * Productos que ya entraron al inventario al «Finalizar compra» en la lista. Sus
   * líneas se revisan igual, pero por defecto no vuelven a sumar existencias.
   */
  alreadyStockedProductIds: string[];
  /** Unidad por defecto de cada producto del catálogo, para lo que va al peso. */
  unitByProduct: Record<string, UnitType>;
  /** Tiendas del hogar (L15): opciones para corregir la cadena del ticket. */
  householdChains: string[];
  /**
   * Nombres de ticket ya aprendidos, con la cadena donde se vieron (L17). De aquí
   * sale el aviso de «en este supermercado salía con otro nombre».
   */
  aliasSightings: AliasSighting[];
};

/**
 * Repaso de lo que se ha leído en un ticket, antes de guardarlo. Casi siempre está
 * bien, así que se lee de arriba abajo y se confirma: se corrige tocando una línea, y
 * lo único que se pregunta es si algo que se parece a un producto de casa es el mismo
 * (ver `review.ts`).
 */
export function ReceiptReview(props: ReceiptReviewProps) {
  const { receipt, items, products } = props;
  const read = useMemo(() => reviewOf(receipt, items), [receipt, items]);
  const left = useLeftUnsaved(unsavedReviewKey(receipt.id), (value) =>
    receipt.status === "confirmed" ? null : withCorrections(read, value, products),
  );
  return (
    <ReviewFields
      key={left ? "left" : "read"}
      {...props}
      read={read}
      left={left}
    />
  );
}

function ReviewFields({
  receipt,
  items,
  products,
  packByProduct,
  contentOf,
  suggestions,
  alreadyStockedProductIds,
  unitByProduct,
  householdChains,
  aliasSightings,
  read,
  left,
}: ReceiptReviewProps & {
  /** El ticket como se leyó. */
  read: Review;
  /** Con lo que se corrigió la otra vez, si no se llegó a confirmar. */
  left: LeftUnsaved<Review> | null;
}) {
  const router = useRouter();
  const id = useId();
  const start = left?.value ?? read;
  const [storeName, setStoreName] = useState(start.storeName);
  // Cadena del ticket (L15 f5). Es corregible porque de ella dependen el historial de
  // precios por tienda y los avisos de ahorro: un ticket de Gadis archivado como
  // "otro" no cuenta para nada.
  const [storeChain, setStoreChain] = useState(start.storeChain);
  const [purchaseDate, setPurchaseDate] = useState(start.purchaseDate);
  const [total, setTotal] = useState(start.total);
  const [saving, setSaving] = useState(false);
  const { leave, leaving } = useLeave();
  const pending = saving || leaving;
  // Celebración de la hucha (G1): retiene la navegación al destino hasta que el
  // usuario cierra el modal. El ticket ya está confirmado en cuanto se abre, así
  // que ninguna vía de cierre puede perder trabajo.
  const [celebration, setCelebration] = useState<{
    summary: ReceiptSavingsSummary;
    trip?: TripComparison;
    href: string;
  } | null>(null);

  const context = useMemo<ReviewContext>(
    () => ({
      products,
      suggestions: new Map(suggestions.map((s) => [s.itemId, s.productId])),
      unitByProduct,
      packByProduct,
      contentOf,
      alreadyStocked: new Set(alreadyStockedProductIds),
      aliasSightings,
      storeChain: storeChain || null,
    }),
    [
      products,
      suggestions,
      unitByProduct,
      packByProduct,
      contentOf,
      alreadyStockedProductIds,
      aliasSightings,
      storeChain,
    ],
  );

  const [lines, setLines] = useState(start.lines);
  // Quién va delante lo dice lo que se leyó: contestar o corregir no cambia nada de sitio,
  // tampoco si se sigue otro día.
  const [asked] = useState(
    () =>
      new Set(
        read.lines
          .filter((line) => questionOf(line, context) !== null)
          .map((line) => line.itemId),
      ),
  );

  // A un ticket ya guardado se llega con un enlace viejo o con el botón de atrás, y no
  // hay nada que repasar. Se mira al entrar y no en la página con `redirect()`: al
  // confirmar, el servidor la vuelve a pintar en la misma respuesta, y eso cerraba la
  // celebración a la décima de segundo de abrirse.
  const [alreadySaved] = useState(receipt.status === "confirmed");
  useEffect(() => {
    if (alreadySaved) router.replace("/inventario");
  }, [alreadySaved, router]);

  // Estable, para que escribir en una línea no repinte las demás.
  const update = useCallback(
    (itemId: string, patch: Partial<ReviewLine>) =>
      setLines((prev) =>
        prev.map((line) =>
          line.itemId === itemId ? { ...line, ...patch } : line,
        ),
      ),
    [],
  );

  const review: Review = { storeName, storeChain, purchaseDate, total, lines };
  const unsaved = useUnsaved(
    unsavedReviewKey(receipt.id),
    alreadySaved ? null : correctionsIn(review, read),
    "",
    {
      title: "Ticket sin confirmar",
      description: "Tus correcciones seguirán ahí cuando vuelvas.",
    },
  );

  function fill(next: Review) {
    setStoreName(next.storeName);
    setStoreChain(next.storeChain);
    setPurchaseDate(next.purchaseDate);
    setTotal(next.total);
    setLines(next.lines);
  }

  async function confirm() {
    setSaving(true);
    try {
      const result = await confirmReceiptAction({
        receiptId: receipt.id,
        storeName: storeName.trim() || null,
        storeChain: storeChain || null,
        purchaseDate: purchaseDate || null,
        total: total ? Number(total.replace(",", ".")) : null,
        items: lines.map((line) => toDecision(line, context)),
      });
      if (result.error) {
        toast.error(result.error);
        return;
      }
      unsaved.forget();
      const stocked = result.added ?? 0;
      const reused = result.alreadyStocked ?? 0;
      const usedUp = usedUpNote(result.usedUp ?? []);
      if (stocked > 0) {
        toast.success(
          `${stocked} producto${stocked === 1 ? "" : "s"} añadido${
            stocked === 1 ? "" : "s"
          } al inventario`,
          usedUp ? { description: usedUp, duration: 8000 } : undefined,
        );
      }
      if (reused > 0) {
        toast(
          reused === 1
            ? "1 producto ya estaba en tu inventario desde la lista: solo hemos guardado su precio."
            : `${reused} productos ya estaban en tu inventario desde la lista: solo hemos guardado sus precios.`,
          { duration: 6000 },
        );
      }
      if (stocked === 0 && reused === 0) {
        toast.success("Ticket confirmado");
      }
      // Conflictos de unidad (E3): nunca en silencio. El Toaster es global y
      // sobrevive a la navegación, así que se ven en la página de destino.
      for (const w of result.warnings ?? []) {
        toast.warning(w, { duration: 8000 });
      }
      // Lo recién añadido, con lo que conviene gastar primero.
      const ids = result.inventoryItemIds ?? [];
      const href =
        ids.length > 0
          ? `/inventario/revision?items=${ids.join(",")}`
          : "/inventario";

      // Celebración (G1 + G2): solo se interrumpe el flujo cuando hay una buena
      // noticia real que contar, sea dinero ahorrado o una compra ceñida a la
      // lista. Sin ninguna de las dos se navega igual que siempre: el saldo neto
      // vive en /precios y aquí no se regaña a nadie. En particular, tener
      // extras NO abre el modal por sí solo.
      const summary = result.savings;
      const trip = result.trip;
      const worthCelebrating =
        (summary?.total ?? 0) > 0 || (trip?.perfect ?? false);
      if (summary && worthCelebrating) {
        setCelebration({ summary, trip, href });
        return;
      }
      leave(href, { saved: true });
    } catch (err) {
      // Si la Server Action lanza, el botón debe recuperarse en vez de quedarse
      // en «Guardando…» para siempre.
      toast.error(actionErrorMessage("No se pudo confirmar el ticket.", err));
    } finally {
      setSaving(false);
    }
  }

  if (alreadySaved) return null;

  // La IA no detectó ninguna línea de producto: sin nada que revisar, un estado vacío
  // con salida clara en vez de un formulario en blanco.
  if (items.length === 0) {
    return (
      <EmptyState
        icon={ScanLine}
        title="No se detectaron productos en el ticket"
        description="Prueba con una foto más nítida y mejor iluminada."
        action={
          <div className="flex flex-col items-center gap-2">
            <Button asChild>
              <LeaveLink href="/escanear">Volver a escanear</LeaveLink>
            </Button>
            <DeleteReceiptButton receiptId={receipt.id} redirectTo="/escanear" />
          </div>
        }
      />
    );
  }

  const included = lines.filter((line) => line.include);
  const priceOnlyCount = included.filter((l) => isPriceOnly(l, context)).length;
  const first = lines.filter((line) => asked.has(line.itemId));
  const rest = lines.filter((line) => !asked.has(line.itemId));
  const mixed = items.some((item) => item.productId !== null);

  const list = (group: ReviewLine[], titleId: string) => (
    <ul
      aria-labelledby={titleId}
      className="divide-y rounded-xl border bg-card"
    >
      {group.map((line) => (
        <ReceiptLine
          key={line.itemId}
          line={line}
          context={context}
          products={products}
          mixed={mixed}
          onChange={update}
        />
      ))}
    </ul>
  );

  return (
    <div className="flex flex-col gap-5 pb-action-bar md:pb-4">
      {left ? (
        <UnsavedNotice
          action="Descartarlas"
          discarded="Correcciones descartadas"
          onDiscard={() => {
            fill(read);
            return () => fill(review);
          }}
        >
          Aquí tienes las correcciones que dejaste sin confirmar.
        </UnsavedNotice>
      ) : null}

      <CollapsibleFields
        title={storeName.trim() || "Sin tienda"}
        hint={receiptSummary({ storeName, storeChain, purchaseDate, total })}
        // Solo se abre si hay algo que rellenar: el gasto del mes sale de aquí.
        defaultOpen={
          !receipt.storeName || !receipt.purchasedAt || receipt.total === null
        }
      >
        {/* Cuatro campos: en una fila desde lg; antes, Tienda y Cadena a lo ancho y
            Fecha y Total juntos debajo. A 320 px, partido por la mitad, al año no le
            quedaba sitio. */}
        <div className="grid grid-cols-[minmax(0,4fr)_minmax(0,3fr)] gap-3 lg:grid-cols-4">
          <div className="col-span-2 flex flex-col gap-1.5 lg:col-span-1">
            <Label htmlFor={`${id}-tienda`}>Tienda</Label>
            <Input
              id={`${id}-tienda`}
              value={storeName}
              onChange={(e) => setStoreName(e.target.value)}
            />
          </div>
          <div className="col-span-2 flex flex-col gap-1.5 lg:col-span-1">
            <Label htmlFor={`${id}-cadena`}>Cadena</Label>
            <Select value={storeChain} onValueChange={setStoreChain}>
              <SelectTrigger id={`${id}-cadena`} className="w-full">
                <SelectValue placeholder="Sin identificar" />
              </SelectTrigger>
              <SelectContent>
                {chainOptions(householdChains).map((c) => (
                  <SelectItem key={c.value} value={c.value}>
                    {c.label}
                  </SelectItem>
                ))}
                <SelectItem value="otro">Otra tienda</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor={`${id}-fecha`}>Fecha</Label>
            <Input
              id={`${id}-fecha`}
              type="date"
              value={purchaseDate}
              onChange={(e) => setPurchaseDate(e.target.value)}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor={`${id}-total`}>Total (€)</Label>
            <Input
              id={`${id}-total`}
              type="number"
              inputMode="decimal"
              step="any"
              value={total}
              onChange={(e) => setTotal(e.target.value)}
            />
          </div>
        </div>
      </CollapsibleFields>

      {/* Lo que la IA vio raro al leerlo («la suma no cuadra con el total»). Hasta
          dic-2026 salía en un aviso que se iba en unos segundos, justo antes de
          empezar a revisar, que es cuando hace falta. */}
      {receipt.warnings.length > 0 ? (
        <div className="flex items-start gap-2 rounded-lg bg-muted p-3 text-sm">
          <TriangleAlert
            className="mt-0.5 size-4 shrink-0 text-warning"
            aria-hidden
          />
          <div className="flex min-w-0 flex-col gap-1">
            <p className="font-medium">Compruébalo antes de confirmar</p>
            {receipt.warnings.map((warning) => (
              <p key={warning} className="break-words text-muted-foreground">
                {warning}
              </p>
            ))}
          </div>
        </div>
      ) : null}

      {/* Por qué parte del ticket no suma: se explica una vez arriba y se recuerda en
          cada línea, porque sin contarlo parece que el ticket «no hace nada». */}
      {priceOnlyCount > 0 ? (
        <p className="flex items-start gap-2 rounded-lg bg-muted p-3 text-sm text-muted-foreground">
          <PackageCheck className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span>
            {priceOnlyCount === 1
              ? "1 producto ya entró en el inventario al finalizar la compra. De ese solo guardamos el precio."
              : `${priceOnlyCount} productos ya entraron en el inventario al finalizar la compra. De esos solo guardamos el precio.`}
          </span>
        </p>
      ) : null}

      {first.length > 0 ? (
        <section className="flex flex-col gap-2">
          <h2 id={`${id}-parecidos`} className="font-semibold">
            {first.length === 1
              ? "Se parece a otro que ya conocemos"
              : `Se parecen a otros que ya conocemos (${first.length})`}
          </h2>
          <p className="text-sm text-muted-foreground">
            Si es el mismo producto, guárdalo con ese nombre y podrás comparar su
            precio. Si no, déjalo como está.
          </p>
          {list(first, `${id}-parecidos`)}
        </section>
      ) : null}

      {rest.length > 0 ? (
        <section className="flex flex-col gap-2">
          <h2 id={`${id}-resto`} className="font-semibold">
            {first.length > 0 ? "El resto" : "Productos"} ({countOf(rest)})
          </h2>
          {list(rest, `${id}-resto`)}
        </section>
      ) : null}

      {/* Salida clara: descartar el ticket sin confirmarlo (con confirmación en
          ResponsiveModal). Va en el flujo, no en la barra fija, para no competir
          con la acción primaria. */}
      <div className="flex justify-center">
        <DeleteReceiptButton
          receiptId={receipt.id}
          variant="ghost"
          redirectTo="/escanear"
          className="text-muted-foreground"
        />
      </div>

      <ActionBar>
        <Button
          size="lg"
          disabled={included.length === 0}
          loading={pending}
          onClick={confirm}
        >
          <Check aria-hidden />
          {pending
            ? "Guardando…"
            : priceOnlyCount < included.length
              ? "Confirmar y añadir al inventario"
              : "Confirmar y guardar precios"}
        </Button>
      </ActionBar>

      {/* Seguir no la cierra: se va con la página. En el móvil, cerrar un modal da un
          paso atrás en el historial, que llega después y cancela la navegación. */}
      {celebration ? (
        <SavingsCelebration
          summary={celebration.summary}
          trip={celebration.trip}
          open
          leaving={leaving}
          onContinue={() => leave(celebration.href, { saved: true })}
        />
      ) : null}
    </div>
  );
}

/** «14» o, si se ha quitado alguna, «12 de 14». */
function countOf(lines: ReviewLine[]): string {
  const included = lines.filter((line) => line.include).length;
  return included === lines.length
    ? String(lines.length)
    : `${included} de ${lines.length}`;
}

/** Lo demás del ticket en un renglón; lo que falte se dice, para que se rellene. */
function receiptSummary({
  storeName,
  storeChain,
  purchaseDate,
  total,
}: {
  storeName: string;
  storeChain: string;
  purchaseDate: string;
  total: string;
}): string {
  const chain = storeChain && storeChain !== "otro" ? chainLabel(storeChain) : "";
  return [
    // «Mercadona Valderribas» ya dice la cadena; «Alipende Lavapiés», no.
    normalizeName(storeName).includes(normalizeName(chain)) ? "" : chain,
    purchaseDate
      ? format(parseISO(purchaseDate), "d MMM yyyy", { locale: es })
      : "sin fecha",
    total ? formatEuro(Number(total)) : "sin total",
  ]
    .filter(Boolean)
    .join(" · ");
}
