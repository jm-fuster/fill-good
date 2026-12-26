"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@clerk/nextjs";
import { Layers, List, Plus, ShoppingCart } from "lucide-react";
import { toast } from "sonner";

import { ActionBar } from "@/components/layout/action-bar";
import { EmptyState } from "@/components/layout/empty-state";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { AddItemsModal } from "@/features/shopping-list/components/add-items-picker";
import {
  addAllToList,
  addToList,
  removeFromList,
} from "@/features/shopping-list/components/change-list";
import {
  EditListItemDrawer,
  type RenamedLine,
} from "@/features/shopping-list/components/edit-list-item-drawer";
import { ListRows } from "@/features/shopping-list/components/list-rows";
import { QuickAddForm } from "@/features/shopping-list/components/quick-add-form";
import { SendListButton } from "@/features/shopping-list/components/send-list-button";
import { withAisle } from "@/features/shopping-list/grouping";
import { copiedRow } from "@/features/shopping-list/list-copy";
import type { SyncedItem } from "@/features/shopping-list/list-sync";
import type { ListItem } from "@/features/shopping-list/queries";
import { itemFromRow } from "@/features/shopping-list/quick-add";
import { GROUPED_KEY } from "@/features/shopping-list/storage-keys";
import { usePersistedFlag } from "@/hooks/use-persisted-flag";
import { vibrateTick } from "@/lib/haptics";
import { normalizeName } from "@/lib/normalize";
import { defaultListQuantity } from "@/lib/units";
import { LOCAL_AISLES, LOCAL_CATALOG } from "../catalog";
import { localList } from "../list";
import { useCanSaveLocally, useLocalRows } from "../use-local-rows";
import { AccountOffer } from "./account-offer";

const toItem = (row: SyncedItem): ListItem =>
  withAisle(
    itemFromRow(copiedRow(row, "sin-cuenta"), LOCAL_CATALOG, LOCAL_AISLES),
    LOCAL_AISLES,
  );

/**
 * La lista de la compra de quien no tiene cuenta. Es la misma que la de un hogar
 * —mismas filas, mismo campo, mismo selector— y se queda en este navegador.
 *
 * Existe porque todo lo demás de la app pide algo antes de dar nada: un hogar, un
 * ticket, una despensa. La lista sirve a una persona sola, el primer día y sin haber
 * contado nada de su casa, así que es por donde se puede empezar.
 */
export function LocalListView({ signUpOpen }: { signUpOpen: boolean }) {
  const router = useRouter();
  const { isSignedIn } = useAuth();
  const rows = useLocalRows();
  const canSave = useCanSaveLocally();
  const items = useMemo(() => (rows ?? []).map(toItem), [rows]);

  // Por pasillos de entrada: es lo que esta lista hace y una nota no.
  const [grouped, setGrouped] = usePersistedFlag(GROUPED_KEY, true);
  const [adding, setAdding] = useState(false);
  const [editItem, setEditItem] = useState<ListItem | null>(null);
  const [finished, setFinished] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);

  // Con la sesión abierta la lista es la de casa, y ella ofrece traerse esta.
  useEffect(() => {
    if (isSignedIn) router.replace("/lista");
  }, [isSignedIn, router]);

  const pending = items.filter((item) => !item.isChecked);
  const done = items.filter((item) => item.isChecked);
  const onListProductIds = new Set(items.flatMap((i) => i.productId ?? []));

  function toggle(id: string, checked: boolean) {
    if (checked) vibrateTick();
    localList.change(id, { checked });
  }

  async function rename({ id, name, quantity, unit }: RenamedLine) {
    const normalized = normalizeName(name);
    const product = LOCAL_CATALOG.find((p) => p.normalizedName === normalized);
    const edited = localList.edit(id, {
      name: product?.name ?? name,
      productId: product?.id ?? null,
      quantity: quantity ?? defaultListQuantity(unit),
      unit,
    });
    return edited ? null : "Ese artículo ya no está en la lista.";
  }

  function finish() {
    const bought = localList.finish();
    setFinished(true);
    // El botón se va con lo comprado: sin esto, el foco cae al principio de la página.
    listRef.current?.focus({ preventScroll: true });
    toast.success("Compra terminada", {
      description:
        bought.length === 1
          ? `«${bought[0].name}» ya no está en la lista.`
          : `Has quitado ${bought.length} productos de la lista.`,
      action: { label: "Deshacer", onClick: () => bought.forEach(localList.restore) },
    });
  }

  return (
    <>
      <PageHeader
        title="Lista de la compra"
        description={
          canSave
            ? "Se guarda en este dispositivo."
            : "Este navegador no deja guardarla: se perderá al cerrar la página."
        }
        action={<SendListButton pending={pending} className="-my-1.5" />}
      />
      <div className="flex flex-col gap-4">
        {/* Aquí no hay FAB: quien llega por primera vez no sabe que un «+» suelto
            abre el catálogo, y sin barra de navegación hay sitio para decirlo. */}
        <div className="flex flex-col gap-2 md:flex-row md:items-end print:hidden">
          <QuickAddForm
            className="md:flex-1"
            catalog={LOCAL_CATALOG}
            onListProductIds={onListProductIds}
            onAdd={(input) => addToList(localList, LOCAL_CATALOG, input)}
          />
          <Button variant="outline" onClick={() => setAdding(true)}>
            <Plus aria-hidden />
            Añadir varios
          </Button>
        </div>

        <div
          ref={listRef}
          tabIndex={-1}
          className="flex flex-col gap-4 outline-none"
        >
          {rows === null ? (
            <div className="flex flex-col gap-2" aria-hidden>
              {[0, 1, 2, 3].map((row) => (
                <Skeleton key={row} className="h-12 w-full rounded-lg" />
              ))}
            </div>
          ) : items.length === 0 ? (
            <EmptyState
              icon={ShoppingCart}
              title="La lista está vacía"
              description="Escribe arriba lo que necesites o elige varios productos de una vez. Se colocan solos por pasillos."
            />
          ) : (
            <>
              <div className="flex items-center justify-between gap-1">
                <p className="text-xs font-medium text-muted-foreground">
                  {items.length} producto{items.length === 1 ? "" : "s"}
                </p>
                <Button
                  variant="ghost"
                  onClick={() => setGrouped(!grouped)}
                  aria-pressed={grouped}
                >
                  {grouped ? <List aria-hidden /> : <Layers aria-hidden />}
                  {grouped ? "Sin agrupar" : "Agrupar"}
                </Button>
              </div>
              <ListRows
                pending={pending}
                done={done}
                grouped={grouped}
                onToggle={toggle}
                onEdit={setEditItem}
                onRemove={(id) => removeFromList(localList, id)}
                onStep={localList.step}
              />
            </>
          )}
        </div>

        {done.length > 0 ? (
          <ActionBar flush>
            <Button size="lg" onClick={finish}>
              <ShoppingCart aria-hidden />
              Finalizar compra ({done.length})
            </Button>
          </ActionBar>
        ) : null}

        {items.length > 0 || finished ? (
          <AccountOffer signUpOpen={signUpOpen} hasItems={items.length > 0} />
        ) : null}

        {editItem ? (
          <EditListItemDrawer
            list={localList}
            item={editItem}
            open
            onOpenChange={(open) => {
              if (!open) setEditItem(null);
            }}
            onRename={rename}
            onRemove={(id) => removeFromList(localList, id)}
          />
        ) : null}

        <AddItemsModal
          open={adding}
          onOpenChange={setAdding}
          catalog={LOCAL_CATALOG}
          aisles={LOCAL_AISLES}
          suggestions={[]}
          onListProductIds={[...onListProductIds]}
          onAdd={(inputs) => addAllToList(localList, LOCAL_CATALOG, inputs)}
        />
      </div>
    </>
  );
}
