"use client";

import { useCallback, useId, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowUpDown,
  Check,
  Layers,
  List,
  ListOrdered,
  Plus,
  ShoppingCart,
  Store,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  ResponsiveModal,
  ResponsiveModalContent,
  ResponsiveModalDescription,
  ResponsiveModalFooter,
  ResponsiveModalHeader,
  ResponsiveModalTitle,
} from "@/components/ui/responsive-modal";
import { EmptyState } from "@/components/layout/empty-state";
import { ActionBar } from "@/components/layout/action-bar";
import { Fab, fabButtonClass } from "@/components/layout/fab";
import { usePublishListCount } from "@/components/layout/nav-list-count";
import { PageHeader } from "@/components/layout/page-header";
import { ChainChip } from "@/components/chain-chip";
import { useLook } from "@/components/look-provider";
import { cn } from "@/lib/utils";
import { vibrateTick } from "@/lib/haptics";
import { AisleOrderPanel } from "@/features/categories/components/aisle-order-panel";
import type { ChainAisleOrders } from "@/features/categories/aisle-order";
import type { StoreCategory } from "@/features/categories/queries";
import { LocalListOffer } from "@/features/local-list/components/local-list-offer";
import { chainLabel } from "@/features/prices/chains";
import { ScanTicketNudge } from "@/features/receipts/components/scan-ticket-nudge";
import {
  usePersistedChoice,
  usePersistedFlag,
} from "@/hooks/use-persisted-flag";
import { updateListItemAction } from "../actions";
import type { ListStore } from "../list-store";
import type { ListItemRealtimeRow } from "../list-sync";
import { useSyncedList } from "../use-synced-list";
import {
  ACTIVE_CHAIN_KEY,
  resolveChain,
  storeOptionsFor,
} from "../aisle-view";
import type {
  CatalogProduct,
  ListItem,
  PendingTicketTrip,
  Suggestion,
} from "../queries";
import { withAisle } from "../grouping";
import { itemFromRow, type AddInput } from "../quick-add";
import { GROUPED_KEY } from "../storage-keys";
import { AddItemsModal } from "./add-items-picker";
import { addAllToList, addToList, removeFromList } from "./change-list";
import { ItemReorderList } from "./item-reorder-list";
import { ListRows } from "./list-rows";
import { ListSyncNotice } from "./list-sync-notice";
import { NivelListToolbar, NivelListTop } from "./nivel-list-top";
import { QuickAddForm } from "./quick-add-form";
import { SendListButton } from "./send-list-button";
import { SuggestionRow } from "./suggestion-row";
import { useCheckout } from "./use-checkout";
import { useSuggestions } from "./use-suggestions";
import { CheckoutLabel } from "./checkout-label";
import { EditListItemDrawer, type RenamedLine } from "./edit-list-item-drawer";

/** Va con `key={listId}` (ver `useSyncedList`). */
export function ShoppingListView({
  listId,
  initialItems,
  loadedAt,
  suggestions,
  catalog,
  stock,
  pendingTicket,
  categories,
  aisleOrders,
  chains,
}: {
  listId: string;
  initialItems: ListItem[];
  /** Hora del servidor antes de leer `initialItems` (ms). */
  loadedAt: number;
  suggestions: Suggestion[];
  catalog: CatalogProduct[];
  /** Lo que hay en casa de cada producto, para avisar al apuntarlo. */
  stock: Record<string, string>;
  /** Compra cerrada sin ticket: ofrece escanearlo (G2). null = nada que ofrecer. */
  pendingTicket: PendingTicketTrip | null;
  /** Pasillos del hogar en su orden GENERAL, para el editor de orden. */
  categories: StoreCategory[];
  /** Órdenes de pasillo propios de cada tienda del hogar (excepciones). */
  aisleOrders: ChainAisleOrders;
  /** Supermercados del hogar: cada uno puede guardar su propio orden. */
  chains: string[];
}) {
  const nivel = useLook() === "nivel";
  const toItem = useCallback(
    (row: ListItemRealtimeRow): ListItem => itemFromRow(row, catalog, categories),
    [catalog, categories],
  );
  // La lista viva: lo que trae la página y, a partir de ahí, cambios sueltos
  // aplicados en memoria. Nada de lo que se hace en ella espera al servidor ni
  // se deshace si falla la red (ver `list-store.ts`).
  const { items, list } = useSyncedList<ListItem>({
    listId,
    view: "lista",
    initialItems,
    loadedAt,
    toItem,
  });
  const allItems = useMemo(
    () => items.map((item) => withAisle(item, categories)),
    [items, categories],
  );

  const [editItem, setEditItem] = useState<ListItem | null>(null);
  // L17 — Selector de altas (el «+»): el catálogo entero para marcar de golpe.
  const [adding, setAdding] = useState(false);
  // L10 — Agrupar por categoría (persistido en localStorage, por dispositivo).
  const [grouped, setGrouped] = usePersistedFlag(GROUPED_KEY);
  // L14 — Modo reordenar (arrastrar artículos). Efímero, no se persiste.
  const [reordering, setReordering] = useState(false);
  // Orden de los PASILLOS (no de los artículos), en un sheet dentro del modo
  // reordenar: es la misma pregunta —«en qué orden quiero recorrer esto»— pero
  // una respuesta que se guarda y se reutiliza en cada compra, y por tienda.
  const [aisleOrdering, setAisleOrdering] = useState(false);
  // Tienda elegida, compartida con el modo compra (`ACTIVE_CHAIN_KEY`).
  const [storedChain, setStoredChain] = usePersistedChoice(ACTIVE_CHAIN_KEY);
  const storeLabelId = useId();
  const listRef = useRef<HTMLDivElement>(null);

  function toggle(id: string, checked: boolean) {
    if (checked) vibrateTick();
    list.change(id, { checked });
  }

  const removeItem = (id: string) => removeFromList(list, id);

  /**
   * El nombre es el del producto en todo el hogar y puede chocar con otro, así que
   * eso lo decide el servidor. Antes tiene que conocer la fila tal como se ve:
   * puede haberse apuntado aquí hace un momento.
   */
  async function rename({ id, name, quantity, unit }: RenamedLine) {
    if (!(await list.flush())) {
      return "Sin conexión no se puede cambiar el nombre. La cantidad y la unidad, sí.";
    }
    const form = new FormData();
    form.set("itemId", id);
    form.set("name", name);
    form.set("quantity", quantity === null ? "" : String(quantity));
    form.set("unit", unit);
    // Sin `router.refresh()`: la acción ya revalida `/lista` y devuelve la página
    // con el nombre nuevo.
    return (await updateListItemAction({}, form)).error ?? null;
  }

  const pending = allItems.filter((i) => !i.isChecked);
  const done = allItems.filter((i) => i.isChecked);

  usePublishListCount(pending.length);

  // Tienda con la que se miran los pasillos: la MISMA elección que el modo
  // compra, no una propia de esta pantalla (ver `aisle-view.ts`). Aquí solo
  // decide el ORDEN de los grupos —nada se filtra, que estás montando la lista
  // entera—, y por eso el chip de «sin elegir» se llama "General" y no "Todas".
  const storeOptions = storeOptionsFor(chains, allItems);
  const activeChain = resolveChain(storedChain, storeOptions);
  const chainOrder = activeChain ? aisleOrders[activeChain] : undefined;
  // Solo se pregunta si hay algo que responder: agrupada (es lo único que el
  // orden cambia aquí) y con dos tiendas o más, igual que en el modo compra.
  const showStorePicker = grouped && storeOptions.length >= 2;

  const onListProductIds = new Set<string>();
  for (const i of allItems) if (i.productId) onListProductIds.add(i.productId);
  const { suggestions: visibleSuggestions, dismiss: dismissSuggestion } =
    useSuggestions(suggestions, onListProductIds);

  // La cabecera la pinta la lista, que es quien sabe cuánto falta y qué se envía.
  const withTop = (top: React.ReactNode, action?: React.ReactNode) =>
    nivel ? (
      <NivelListTop
        action={action}
        pending={pending.length}
        total={allItems.length}
      >
        {top}
      </NivelListTop>
    ) : (
      <div>
        <PageHeader title="Lista de la compra" action={action} />
        {top}
      </div>
    );

  // L14 — Modo reordenar: vista enfocada solo con los pendientes arrastrables.
  if (reordering && pending.length > 0) {
    return (
      <div className="flex flex-col gap-4">
        {withTop(
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="text-sm font-medium">Reordenar la lista</p>
              <p className="text-xs text-muted-foreground">
                {grouped
                  ? "Arrastra el asa dentro de cada pasillo."
                  : "Arrastra el asa para cambiar el orden."}
              </p>
            </div>
            <Button onClick={() => setReordering(false)}>
              <Check aria-hidden />
              Listo
            </Button>
          </div>,
        )}

        {/* Mover artículos a mano vale para ESTA lista; el orden de los pasillos
            se guarda y manda en todas las compras siguientes. Están juntos porque
            quien entra aquí quiere lo segundo casi siempre —recorrer la tienda
            como es— y hasta ahora solo encontraba lo primero. */}
        <Button
          variant="outline"
          className="self-start"
          onClick={() => setAisleOrdering(true)}
        >
          <ListOrdered aria-hidden />
          {storeOptions.length >= 2
            ? "Orden de los pasillos por tienda"
            : "Orden de los pasillos"}
        </Button>

        <ItemReorderList
          items={pending}
          grouped={grouped}
          chainOrder={chainOrder}
          // L14 — Orden nuevo de los pendientes, de arriba abajo.
          onReorder={list.reorder}
        />

        {/* `noDrag`: las filas del editor se arrastran, y sin esto arrastrarlas
            cerraría el sheet. Con dos tiendas o más el panel saca su conmutador
            «General + una tienda por chip»: ahí es donde se guarda el orden de
            cada súper. */}
        <ResponsiveModal open={aisleOrdering} onOpenChange={setAisleOrdering}>
          <ResponsiveModalContent noDrag>
            <ResponsiveModalHeader>
              <ResponsiveModalTitle>Orden de los pasillos</ResponsiveModalTitle>
              <ResponsiveModalDescription>
                Colócalos como los recorres en la tienda. Se guarda al mover y
                manda en la lista agrupada y en el modo compra.
              </ResponsiveModalDescription>
            </ResponsiveModalHeader>
            <div className="px-4">
              {/* Abre por la tienda que se está mirando (`chain`), con el
                  conmutador para saltar a otra (`stores`). Las tiendas ofrecidas
                  son las MISMAS que las del selector de arriba: cualquier orden
                  que se pueda ver, se tiene que poder editar. */}
              <AisleOrderPanel
                categories={categories}
                orders={aisleOrders}
                stores={storeOptions}
                chain={activeChain}
              />
              {/* Pie sticky, y por eso DENTRO del px-4 (sticky compensa ese relleno
                con -mx-4): con muchos pasillos el botón quedaba al final del
                scroll. */}
              <ResponsiveModalFooter sticky>
                <Button
                  variant="outline"
                  onClick={() => setAisleOrdering(false)}
                >
                  Listo
                </Button>
              </ResponsiveModalFooter>
            </div>
          </ResponsiveModalContent>
        </ResponsiveModal>
      </div>
    );
  }

  // Dos altas, cada una para lo suyo: el campo, para apuntar una cosa sin abrir nada,
  // y el selector (L17), para montar la compra marcando. En móvil el selector es el
  // FAB; en escritorio, donde no hay FAB, este botón.
  const quickAdd = (
    <div className="flex items-end gap-2 print:hidden">
      <QuickAddForm
        className="flex-1"
        list={list}
        catalog={catalog}
        stock={stock}
        onListProductIds={onListProductIds}
      />
      <Button
        variant="outline"
        className="hidden md:inline-flex"
        onClick={() => setAdding(true)}
      >
        <Plus aria-hidden />
        Añadir varios
      </Button>
    </div>
  );

  return (
    // La reserva del final de la lista (se suma a la del shell) sigue al FAB:
    // sin ella, el botón flotante tapa el «+» del stepper de la última fila, y
    // el FAB sube cuando aparece la banda de «Finalizar compra».
    <div
      className={cn(
        "flex flex-col gap-4 md:pb-0",
        done.length > 0 ? "pb-fab-over-bar" : "pb-fab",
      )}
    >
      {withTop(
        nivel ? (
          // El campo va siempre en el mismo sitio del árbol, esté o no la fila de
          // debajo: si cambiara, apuntar lo primero lo remontaría y se cerraría el
          // teclado.
          <div className="flex flex-col gap-3">
            {quickAdd}
            {pending.length > 0 ? (
              <NivelListToolbar
                canReorder={pending.length >= 2}
                grouped={grouped}
                onReorder={() => setReordering(true)}
                onToggleGrouped={() => setGrouped(!grouped)}
              />
            ) : null}
          </div>
        ) : (
          quickAdd
        ),
        // Sin ocupar más alto que el título: al apuntar lo primero aparece, y lo de
        // debajo no se tiene que mover.
        <SendListButton
          pending={pending}
          chainOrder={chainOrder}
          className="-my-1.5"
        />,
      )}

      {pendingTicket ? <ScanTicketNudge trip={pendingTicket} /> : null}

      <LocalListOffer
        catalog={catalog}
        onAdd={(inputs, onUndo) =>
          addAllToList(list, catalog, inputs, { onUndo })
        }
        onAnswered={() => listRef.current?.focus({ preventScroll: true })}
      />

      <div
        ref={listRef}
        tabIndex={-1}
        className="flex flex-col gap-4 outline-none"
      >
        {allItems.length === 0 ? (
          <EmptyState
            icon={ShoppingCart}
            title="La lista está vacía"
            description="Escribe arriba lo que necesites o pega una lista que te hayan mandado. Al terminar la compra, lo que marques pasará a tu inventario."
            action={
              <Button
                size="lg"
                variant="outline"
                onClick={() => setAdding(true)}
              >
                <Plus aria-hidden />
                Añadir varios
              </Button>
            }
          />
        ) : (
          <>
            {/* Reordenar y Agrupar a 44 px: esta barra se toca con el pulgar
                (h-9 / `sm` es solo para contextos densos no táctiles). En Nivel va
                en la cabecera, con el modo compra. */}
            <div className="flex items-center justify-between gap-1 nivel:hidden">
              <p className="text-xs font-medium text-muted-foreground">
                {allItems.length} producto{allItems.length === 1 ? "" : "s"}
              </p>
              <div className="flex items-center gap-1">
                {pending.length >= 2 ? (
                  <Button variant="ghost" onClick={() => setReordering(true)}>
                    <ArrowUpDown aria-hidden />
                    Reordenar
                  </Button>
                ) : null}
                <Button
                  variant="ghost"
                  onClick={() => setGrouped(!grouped)}
                  aria-pressed={grouped}
                >
                  {grouped ? <List aria-hidden /> : <Layers aria-hidden />}
                  {grouped ? "Sin agrupar" : "Agrupar"}
                </Button>
              </div>
            </div>

            {/* Mismo patrón que el panel de Ajustes (rótulo + chips): lo que se
                elige aquí es con qué tienda se miran los pasillos, y viaja al modo
                compra. "General" = el orden del hogar, sin tienda concreta. */}
            {showStorePicker ? (
              <div className="flex flex-col gap-2">
                <p
                  id={storeLabelId}
                  className="text-xs font-medium text-muted-foreground"
                >
                  Orden de los pasillos
                </p>
                <div
                  className="flex gap-2 overflow-x-auto pb-1"
                  role="group"
                  aria-labelledby={storeLabelId}
                >
                  <ChainChip
                    label="General"
                    active={activeChain === null}
                    onClick={() => setStoredChain(null)}
                  />
                  {storeOptions.map((chain) => (
                    <ChainChip
                      key={chain}
                      label={chainLabel(chain)}
                      active={activeChain === chain}
                      onClick={() => setStoredChain(chain)}
                    />
                  ))}
                </div>
              </div>
            ) : null}

            {pending.length > 0 && !nivel ? (
              <Button
                asChild
                variant="outline"
                size="lg"
                className="print:hidden"
              >
                <Link href="/lista/compra">
                  <Store aria-hidden />
                  Modo compra
                </Link>
              </Button>
            ) : null}

            <ListRows
              pending={pending}
              done={done}
              grouped={grouped}
              chainOrder={chainOrder}
              onToggle={toggle}
              onEdit={setEditItem}
              onRemove={removeItem}
              onStep={list.step}
            />
          </>
        )}
      </div>

      {visibleSuggestions.length > 0 ? (
        <Suggestions
          suggestions={visibleSuggestions}
          onAdd={(input) => addToList(list, catalog, input)}
          onDismiss={dismissSuggestion}
        />
      ) : null}

      {done.length > 0 ? <CheckoutBar list={list} count={done.length} /> : null}

      {editItem ? (
        <EditListItemDrawer
          list={list}
          item={editItem}
          open={editItem !== null}
          onOpenChange={(open) => {
            if (!open) setEditItem(null);
          }}
          onRename={rename}
          // El artículo vinculado muestra el nombre del producto. Decirlo evita la
          // sorpresa de ver cambiado el inventario sin haber entrado en él.
          nameHint={
            editItem.productId
              ? "Cambiarlo renombra el producto también en el inventario."
              : undefined
          }
          onRemove={removeItem}
        />
      ) : null}

      {/* En escritorio va arriba, a la altura del título. Abajo taparía «Finalizar
          compra», que ahí no está pegada al borde sino donde acabe la lista. */}
      <ListSyncNotice
        listId={listId}
        className="md:top-16 md:max-w-none md:px-8"
        bottomClass={
          done.length > 0
            ? "bottom-fab-over-bar md:bottom-auto"
            : "bottom-fab md:bottom-auto"
        }
      />

      {/* Alta en móvil, como en inventario y en el modo compra. Sube por encima
          de la banda de «Finalizar compra» en cuanto hay algo en el carro, que
          si no la taparía; y desaparece al imprimir (la lista se imprime). */}
      <Fab
        className="md:hidden print:hidden"
        bottomClass={done.length > 0 ? "bottom-fab-over-bar" : "bottom-fab"}
      >
        <Button
          size="icon"
          aria-label="Añadir varios productos"
          className={fabButtonClass}
          onClick={() => setAdding(true)}
        >
          <Plus className="size-6" aria-hidden />
        </Button>
      </Fab>

      {/* L17 — El catálogo del hogar para marcar de golpe lo que haga falta. Las
          sugerencias que van dentro son las MISMAS que se ven en la página (sin
          lo descartado ni lo que ya está en la lista). */}
      <AddItemsModal
        open={adding}
        onOpenChange={setAdding}
        catalog={catalog}
        aisles={categories}
        suggestions={visibleSuggestions}
        onListProductIds={[...onListProductIds]}
        onAdd={(inputs) => addAllToList(list, catalog, inputs)}
      />
    </div>
  );
}

/**
 * Sugerencias visibles antes de plegar el resto. Con "agotado" entre las
 * fuentes, una despensa grande puede generar decenas: se muestran las más
 * urgentes y el resto queda a un toque, nunca truncado en silencio.
 */
const SUGGESTIONS_MAX = 8;

/** Lo que te falta: caducado, bajo mínimo, agotado o toca reponer. */
function Suggestions({
  suggestions,
  onAdd,
  onDismiss,
}: {
  suggestions: Suggestion[];
  onAdd: (input: AddInput) => void;
  onDismiss: (s: Suggestion) => void;
}) {
  const [showAll, setShowAll] = useState(false);
  const visible = showAll ? suggestions : suggestions.slice(0, SUGGESTIONS_MAX);
  const hidden = suggestions.length - visible.length;

  return (
    <section className="rounded-xl border border-dashed p-3">
      <h2 className="mb-1 text-sm font-medium">Te puede faltar</h2>
      <ul className="flex flex-col gap-0.5">
        {visible.map((s) => (
          <SuggestionRow
            key={s.productId}
            suggestion={s}
            onAdd={onAdd}
            onDismiss={onDismiss}
          />
        ))}
      </ul>
      {hidden > 0 || showAll ? (
        <Button
          variant="ghost"
          className="mt-1 w-full"
          onClick={() => setShowAll(!showAll)}
          aria-expanded={showAll}
        >
          {showAll ? "Ver menos" : `Ver todas (${suggestions.length})`}
        </Button>
      ) : null}
    </section>
  );
}

function CheckoutBar({
  list,
  count,
}: {
  list: ListStore<ListItem>;
  count: number;
}) {
  const { checkout, pending } = useCheckout(list);

  return (
    <ActionBar>
      <Button size="lg" loading={pending} onClick={checkout}>
        <ShoppingCart aria-hidden />
        {pending ? "Guardando…" : <CheckoutLabel count={count} />}
      </Button>
    </ActionBar>
  );
}
