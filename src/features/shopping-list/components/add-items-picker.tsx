"use client";

import { useMemo, useRef, useState } from "react";
import { Check, Plus, Search, ShoppingCart, Sparkles, X } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  ResponsiveModal,
  ResponsiveModalContent,
  ResponsiveModalDescription,
  ResponsiveModalFooter,
  ResponsiveModalHeader,
  ResponsiveModalTitle,
} from "@/components/ui/responsive-modal";
import { ProductIcon } from "@/components/product-icon";
import { usePastedLines } from "@/hooks/use-pasted-lines";
import { cn } from "@/lib/utils";
import { nameList } from "@/lib/name-list";
import { normalizeName } from "@/lib/normalize";
import type { ParsedItem } from "@/lib/parse-quantity";
import {
  effectivePackSize,
  formatPurchaseQuantity,
} from "@/lib/units";
import type { StoreCategory } from "@/features/categories/queries";
import { withAisle } from "../grouping";
import type { CatalogProduct, Suggestion } from "../queries";
import {
  findInCatalog,
  readListEntry,
  toAddInput,
  type AddInput,
} from "../quick-add";
import {
  MAX_PASTED,
  MAX_TYPED,
  readPastedList,
  splitEntries,
} from "../read-list-text";
import { suggestionReasonShort } from "../suggestion-reason";

/** Un bloque de fichas: un pasillo del catálogo, o las sugerencias arriba. */
type PickerGroup = {
  key: string;
  title: string;
  /** Emoji o slug de la cabecera; null en el bloque de sugerencias. */
  icon: string | null;
  /** Orden del pasillo en el hogar; las sugerencias van delante de todos. */
  sort: number;
  products: CatalogProduct[];
};

/** Bloques que no son un pasillo: las sugerencias, arriba, y los resultados. */
const SUGGESTIONS_GROUP = "__sugerencias__";
const RESULTS_GROUP = "__resultados__";

/**
 * L17 — Selector de altas de la lista: el inventario entero a mano, se marca
 * todo lo que haga falta y entra de una vez.
 *
 * Es el alta de la compra grande: montar la semana sin teclear quince veces. Para
 * apuntar una cosa suelta está el campo de `/lista` (`QuickAddForm`). También se
 * puede teclear aquí, en el buscador: al pulsar Enter, si el nombre existe en el
 * catálogo lo marca, y si no, lo deja preparado para crearse. Como en aquel campo,
 * se pueden escribir o pegar varias cosas de golpe.
 *
 * Nada se apunta hasta «Añadir»: hasta entonces todo es selección.
 */
export function AddItemsModal({
  open,
  onOpenChange,
  overScreen = false,
  onAdd,
  ...picker
}: PickerProps & {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Se abre desde una pantalla que ya tapa la app (el modo compra, z-[60]). */
  overScreen?: boolean;
}) {
  const above = overScreen ? "z-[70]" : undefined;
  return (
    <ResponsiveModal open={open} onOpenChange={onOpenChange}>
      <ResponsiveModalContent className={above} overlayClassName={above}>
        <ResponsiveModalHeader>
          <ResponsiveModalTitle>Añadir a la lista</ResponsiveModalTitle>
          <ResponsiveModalDescription>
            Marca todo lo que necesites y entra de una vez.
          </ResponsiveModalDescription>
        </ResponsiveModalHeader>
        <AddItemsPicker
          {...picker}
          onAdd={(inputs) => {
            onAdd(inputs);
            onOpenChange(false);
          }}
        />
      </ResponsiveModalContent>
    </ResponsiveModal>
  );
}

type PickerProps = {
  catalog: CatalogProduct[];
  /** Pasillos del hogar, para colocar lo que no tiene ninguno (`withAisle`). */
  aisles: StoreCategory[];
  suggestions: Suggestion[];
  /**
   * Ids de producto que ya están en la lista, para marcarlos. Llega como array y
   * no como Set porque cruza la frontera servidor→cliente.
   */
  onListProductIds: string[];
  /** Apunta todo lo marcado. */
  onAdd: (inputs: AddInput[]) => void;
};

function AddItemsPicker({
  catalog,
  aisles,
  suggestions,
  onListProductIds,
  onAdd,
}: PickerProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  // Lo marcado, por id de producto, con la cantidad si se escribió: «2 yogures»
  // marca Yogures, y perder el 2 por el camino no lo delata nada en pantalla.
  const [selected, setSelected] = useState<Map<string, ParsedItem>>(new Map());
  // Productos nuevos escritos en el buscador, que se crean al confirmar.
  const [newItems, setNewItems] = useState<AddInput[]>([]);

  const onList = useMemo(() => new Set(onListProductIds), [onListProductIds]);

  // Cantidad y motivo de lo que se sugiere: marcar «Leche» en el bloque de
  // sugerencias añade LA CANTIDAD SUGERIDA (la que cubre el déficit hasta el
  // mínimo), igual que hacía su fila en `/lista`, no una unidad por defecto.
  const suggested = useMemo(() => {
    const map = new Map<string, Suggestion>();
    for (const s of suggestions) map.set(s.productId, s);
    return map;
  }, [suggestions]);

  // De «leche, 2 yogures» se busca lo último, que es lo que se está escribiendo.
  const pieces = useMemo(() => splitEntries(query, catalog), [query, catalog]);
  const last = pieces.at(-1) ?? "";
  // L8: «2 leche» filtra por «leche», y se marca o se crea con cantidad 2.
  const parsed = useMemo(() => readListEntry(last, catalog), [last, catalog]);
  const filter = normalizeName(parsed.name);
  const searching = filter.length > 0;
  // Lo escrito, si ya es un producto. También en el otro número: con «Limón» en
  // el catálogo, «limones» no encontraba nada y ofrecía crear otro.
  const existing = useMemo(
    () => findInCatalog(parsed.name, catalog),
    [parsed, catalog],
  );

  const groups = useMemo<PickerGroup[]>(() => {
    if (searching) {
      // Filtrando no hay pasillos: un único bloque con lo que casa, que es lo que
      // se está mirando. Sin tope: recortar en silencio en un buscador se lee
      // como «no lo tienes» y llevaría a crear un duplicado.
      return [
        {
          key: RESULTS_GROUP,
          title: "Resultados",
          icon: null,
          sort: 0,
          products: catalog.filter(
            (p) => p === existing || p.normalizedName.includes(filter),
          ),
        },
      ];
    }

    const byCategory = new Map<string, PickerGroup>();
    for (const product of catalog) {
      // Lo sugerido va en su bloque de arriba y no se repite en su pasillo.
      if (suggested.has(product.id)) continue;
      const { categoryName, categoryIcon, categorySort } = withAisle(
        product,
        aisles,
      );
      const title = categoryName ?? "Otros";
      const group = byCategory.get(title);
      if (group) {
        group.products.push(product);
        continue;
      }
      byCategory.set(title, {
        key: title,
        title,
        icon: categoryIcon,
        sort: categorySort,
        products: [product],
      });
    }

    const blocks = [...byCategory.values()].sort(
      (a, b) => a.sort - b.sort || a.title.localeCompare(b.title, "es"),
    );

    // Lo que puede faltar, primero: es lo más probable que se marque, y en una
    // casa con catálogo grande estaría a varias pantallas de scroll.
    const suggestedProducts = suggestions
      .map((s) => catalog.find((p) => p.id === s.productId))
      .filter((p): p is CatalogProduct => Boolean(p));

    return suggestedProducts.length > 0
      ? [
          {
            key: SUGGESTIONS_GROUP,
            title: "Te puede faltar",
            icon: null,
            sort: -1,
            products: suggestedProducts,
          },
          ...blocks,
        ]
      : blocks;
  }, [catalog, aisles, searching, filter, existing, suggestions, suggested]);

  // Nombre escrito que no existe en el catálogo: se puede crear desde aquí.
  const alreadyQueued = newItems.some(
    (item) => normalizeName(item.name) === filter,
  );
  const canCreate =
    searching && !existing && !alreadyQueued && pieces.length === 1;

  // Qué cantidad se ha entendido del texto. Se dice porque el número escrito
  // desaparece del nombre al crearlo («2 yogures» → «yogures» × 2), y sin verlo
  // no hay forma de saber si se ha leído como cantidad o como parte del nombre.
  const createPreview =
    canCreate && parsed.quantity !== null
      ? formatPurchaseQuantity(parsed.quantity, parsed.unit, null)
      : null;

  /** Deja el foco en el buscador para poder encadenar sin cerrar el teclado. */
  function refocus() {
    inputRef.current?.focus();
  }

  /**
   * Marca lo que ya existe y deja lo demás preparado para crearse. Nunca desmarca ni
   * borra la cantidad —repetir algo no puede deshacer lo que acabas de pedir— y nunca
   * guarda: eso lo hace «Añadir».
   */
  function take(entries: ParsedItem[]) {
    const marked = new Map(selected);
    const queued = new Map(
      newItems.map((item) => [normalizeName(item.name), item]),
    );
    for (const entry of entries) {
      const product = findInCatalog(entry.name, catalog);
      const kept = product ? marked : queued;
      const key = product?.id ?? normalizeName(entry.name);
      if (entry.quantity !== null || !kept.has(key)) {
        kept.set(key, toAddInput(entry, catalog));
      }
    }
    setSelected(marked);
    setNewItems([...queued.values()]);
    setQuery("");
    refocus();
  }

  /** @param chosen Producto tocado en la rejilla: es lo último que se escribía. */
  function takeTyped(chosen?: CatalogProduct) {
    take([
      ...pieces.slice(0, -1).map((piece) => readListEntry(piece, catalog)),
      readListEntry(last, catalog, chosen),
    ]);
  }

  usePastedLines(inputRef, (text) => {
    const { entries, isCut } = readPastedList(text, catalog);
    if (entries.length === 0) return false;
    take(entries.filter((entry) => !entry.doubtful));
    const left = entries.filter((entry) => entry.doubtful);
    if (left.length > 0) {
      toast.info(`Sin marcar: ${nameList(left.map((entry) => entry.name))}`);
    }
    if (isCut) toast.info(`Solo caben ${MAX_PASTED} cosas: el resto no ha entrado`);
    return true;
  });

  function toggleProduct(product: CatalogProduct) {
    if (pieces.length > 1) {
      takeTyped(product);
      return;
    }
    const typed = readListEntry(last, catalog, product);
    setSelected((prev) => {
      const next = new Map(prev);
      if (!next.delete(product.id)) next.set(product.id, typed);
      return next;
    });
  }

  function handleSearchSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (searching) takeTyped();
  }

  const total = selected.size + newItems.length;

  function submit() {
    onAdd([
      ...newItems,
      ...[...selected].map(([productId, typed]) => ({
        kind: "product" as const,
        productId,
        name: typed.name,
        quantity:
          typed.quantity ?? suggested.get(productId)?.suggestedQuantity ?? null,
        unit: typed.unit,
      })),
    ]);
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col px-4">
      {/* Buscador pegado arriba: al recorrer un catálogo largo sigue a la vista,
          que es lo que permite cambiar de idea y filtrar sin volver al principio. */}
      <form
        onSubmit={handleSearchSubmit}
        className="sticky top-0 z-10 -mx-4 flex flex-col gap-1.5 border-b bg-popover px-4 pb-3"
      >
        <Label htmlFor="picker-search">Buscar o crear producto</Label>
        <div className="relative">
          <Search
            aria-hidden
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            ref={inputRef}
            id="picker-search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Leche, 2 yogures, tomates 1 kg…"
            autoComplete="off"
            maxLength={MAX_TYPED}
            className="pr-11 pl-9"
          />
          {query ? (
            <button
              type="button"
              onClick={() => {
                setQuery("");
                refocus();
              }}
              aria-label="Borrar búsqueda"
              className="absolute top-1/2 right-0 flex size-11 -translate-y-1/2 items-center justify-center rounded-lg text-muted-foreground hover:text-foreground"
            >
              <X aria-hidden className="size-4" />
            </button>
          ) : null}
        </div>
      </form>

      <div className="flex flex-col gap-5 py-4">
        {/* Productos nuevos en cola. Van arriba porque son los que el usuario no
            puede volver a encontrar en la rejilla: no existen todavía. */}
        {newItems.length > 0 ? (
          <section className="flex flex-col gap-2">
            <h3 className="text-sm font-medium text-muted-foreground">
              Nuevos ({newItems.length})
            </h3>
            <div className="flex flex-wrap gap-2">
              {newItems.map((item, index) => (
                <span
                  key={`${item.name}-${index}`}
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-primary bg-primary px-3 py-2 text-sm font-medium text-primary-foreground"
                >
                  <Plus className="size-4 shrink-0" aria-hidden />
                  {item.name}
                  {item.quantity !== null ? (
                    <span className="tabular-nums opacity-80">
                      {formatPurchaseQuantity(item.quantity, item.unit, null)}
                    </span>
                  ) : null}
                  {/* 44px de área táctil (era un blanco de 24px en pleno flujo
                      móvil); los márgenes negativos lo funden con el padding
                      del chip para que el alto visual no cambie. */}
                  <button
                    type="button"
                    aria-label={`Quitar ${item.name}`}
                    onClick={() =>
                      setNewItems((prev) => prev.filter((_, i) => i !== index))
                    }
                    className="-my-2 -mr-3 flex size-11 shrink-0 items-center justify-center rounded-lg hover:bg-primary-foreground/20"
                  >
                    <X className="size-4" aria-hidden />
                  </button>
                </span>
              ))}
            </div>
          </section>
        ) : null}

        {pieces.length > 1 ? (
          <Button
            type="button"
            variant="outline"
            className="justify-start"
            onClick={() => takeTyped()}
          >
            <Check aria-hidden />
            Marcar los {pieces.length} productos
          </Button>
        ) : canCreate ? (
          <div className="flex flex-col gap-1.5">
            <Button
              type="button"
              variant="outline"
              className="justify-start"
              onClick={() => takeTyped()}
            >
              <Plus aria-hidden />
              Crear «{parsed.name}»
            </Button>
            {createPreview ? (
              <p className="px-1 text-xs text-muted-foreground">
                Se añadirá {createPreview}
              </p>
            ) : null}
          </div>
        ) : searching && alreadyQueued ? (
          // Sin esto, volver a escribir un nombre ya en cola dejaba el Enter sin
          // efecto y sin explicación (la ficha está arriba, fuera de la vista).
          <p className="text-sm text-muted-foreground">
            «{parsed.name}» ya está entre los nuevos.
          </p>
        ) : null}

        {groups.map((group) => (
          <section key={group.key} className="flex flex-col gap-2">
            <h3 className="flex items-center gap-1.5 text-sm font-medium text-muted-foreground">
              {group.key === SUGGESTIONS_GROUP ? (
                <Sparkles className="size-4 text-chart-3" aria-hidden />
              ) : group.icon ? (
                <ProductIcon categoryIcon={group.icon} size={16} />
              ) : null}
              {group.title}
            </h3>
            <div className="flex flex-wrap gap-2">
              {group.products.map((product) => (
                <ProductChip
                  key={product.id}
                  product={product}
                  selected={selected.has(product.id)}
                  typed={selected.get(product.id)}
                  onList={onList.has(product.id)}
                  suggestion={suggested.get(product.id)}
                  onToggle={() => toggleProduct(product)}
                />
              ))}
            </div>
          </section>
        ))}

        {groups.every((g) => g.products.length === 0) ? (
          <p className="py-2 text-sm text-muted-foreground">
            {/* Con el nombre ya entre los nuevos no hay botón de crear (lo
                explica el aviso de arriba): remitir a él era mandar a un
                botón que no existe. */}
            {!searching
              ? "Tu catálogo está vacío: escribe arriba lo que necesites y créalo."
              : canCreate
                ? "No tienes nada con ese nombre. Créalo con el botón de arriba."
                : "No tienes nada más con ese nombre."}
          </p>
        ) : null}
      </div>

      {/* `sticky` da fondo y borde de borde a borde asumiendo un contenedor con
          `px-4`, que es justo el de esta vista: el botón queda siempre a la vista
          mientras se recorre el catálogo. */}
      <ResponsiveModalFooter sticky>
        <Button size="lg" disabled={total === 0} onClick={submit}>
          <ShoppingCart aria-hidden />
          {total === 0
            ? "Añadir a la lista"
            : `Añadir ${total} ${total === 1 ? "producto" : "productos"} a la lista`}
        </Button>
      </ResponsiveModalFooter>
    </div>
  );
}

/**
 * Ficha de producto del selector. Sin marcar muestra su icono; marcada, el icono
 * cede el sitio al check en la MISMA caja (los iconos de producto van a color, y
 * sobre el verde de «marcado» perderían su lectura además de mover la fila).
 */
function ProductChip({
  product,
  selected,
  typed,
  onList,
  suggestion,
  onToggle,
}: {
  product: CatalogProduct;
  selected: boolean;
  /** Lo que se escribió al marcarla, por si llevaba cantidad. */
  typed?: ParsedItem;
  /** Ya está en la lista: marcarlo suma cantidad, no duplica (L3). */
  onList: boolean;
  /** Sugerencia asociada, si el producto viene del bloque de arriba. */
  suggestion?: Suggestion;
  onToggle: () => void;
}) {
  const pack = effectivePackSize(product.defaultUnit, product.packSize);
  // Qué se añade al marcarla: lo que se haya escrito, la cantidad sugerida
  // cuando es más de una compra («2 packs»), o el tamaño del envase, que es lo
  // que multiplica lo que llevas.
  const suggestedQuantity = suggestion?.suggestedQuantity ?? null;
  const suffix =
    typed && typed.quantity !== null
      ? formatPurchaseQuantity(
          typed.quantity,
          typed.unit ?? product.defaultUnit,
          product.packSize,
        )
      : suggestedQuantity !== null && suggestedQuantity > 1
        ? formatPurchaseQuantity(
            suggestedQuantity,
            suggestion?.unit ?? product.defaultUnit,
            suggestion?.packSize ?? null,
          )
        : pack
          ? `pack ${pack}`
          : null;

  // Lo que oirá un lector de pantalla: el rótulo visible se queda en el nombre,
  // así que el motivo y el «ya está en la lista» tienen que viajar aquí.
  const label = [
    product.name,
    suffix,
    suggestion ? suggestionReasonShort(suggestion) : null,
    onList ? "ya está en la lista" : null,
  ]
    .filter(Boolean)
    .join(", ");

  return (
    <button
      type="button"
      aria-pressed={selected}
      aria-label={label}
      onClick={onToggle}
      className={cn(
        "inline-flex min-h-11 items-center gap-1.5 rounded-lg border px-3 py-2 text-sm font-medium transition-colors",
        "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
        selected
          ? "border-primary bg-primary text-primary-foreground"
          : onList
            ? "border-dashed border-primary/40 bg-background hover:bg-muted"
            : "border-border bg-background hover:bg-muted",
      )}
    >
      {selected ? (
        <Check className="size-4 shrink-0" aria-hidden />
      ) : (
        <ProductIcon
          slug={product.icon}
          name={product.name}
          categoryIcon={product.categoryIcon}
          size={16}
        />
      )}
      {product.name}
      {suffix ? (
        <span
          className={cn(
            "text-xs font-normal tabular-nums",
            selected ? "opacity-80" : "text-muted-foreground",
          )}
        >
          {suffix}
        </span>
      ) : null}
      {/* Ya en la lista: marcarlo suma a lo que hay, no crea una fila repetida. */}
      {/* También marcado: sin el carrito, al marcar un producto que ya
          estaba en la lista dejaba de verse que se va a SUMAR cantidad. */}
      {onList ? (
        <ShoppingCart
          className={cn(
            "size-3.5 shrink-0",
            selected ? "text-primary-foreground" : "text-primary",
          )}
          aria-hidden
        />
      ) : null}
    </button>
  );
}
