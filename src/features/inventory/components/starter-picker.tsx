"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check } from "lucide-react";
import { toast } from "sonner";

import { safeAction } from "@/lib/action-error";

import { ProductIcon } from "@/components/product-icon";
import { useHoldPage } from "@/hooks/use-live-page";
import { cn } from "@/lib/utils";
import { dishesNews, type DishNeeds } from "@/features/recipes/starter-dishes";
import type { StarterGroup } from "../queries";
import { addStarterItemsAction } from "../actions";
import { PantrySaveBar } from "./pantry-save-bar";

/**
 * Selector "¿Qué tienes ya en casa?" del empty state del inventario (E12). Chips
 * toggle multiselección agrupados por categoría; al confirmar crea los
 * `inventory_items` reales. Es un atajo opcional, no un paso de onboarding: el
 * alta manual (FAB) y el escaneo de ticket (nav) siguen accesibles.
 *
 * Si con lo marcado sale algún plato, al terminar se va a verlos.
 */
export function StarterPicker({
  groups,
  dishes,
}: {
  groups: StarterGroup[];
  /** Lo que lleva cada plato que se le puede proponer al hogar. */
  dishes: DishNeeds[];
}) {
  const router = useRouter();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [pending, startTransition] = useTransition();
  const count = selected.size;
  const news = useMemo(() => dishesNews(dishes, selected), [dishes, selected]);
  // En cuanto la otra persona apunta algo, el inventario ya no está vacío y este
  // selector deja de salir: lo que se llevara marcado se iría con él.
  useHoldPage(count > 0);

  function toggle(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function confirm() {
    if (count === 0 || pending) return;
    const ids = [...selected];
    startTransition(async () => {
      const r = await safeAction(
        addStarterItemsAction(ids, news !== null),
        "No se pudieron añadir los productos.",
      );
      // Aquí solo se llega con un fallo o si se queda en el inventario: con platos
      // que enseñar, la acción se ha ido ya a su pantalla.
      if (r?.error) {
        toast.error(r.error);
        return;
      }
      const added = r.added ?? ids.length;
      toast.success(
        `${added} producto${added === 1 ? "" : "s"} añadido${
          added === 1 ? "" : "s"
        } al inventario`,
      );
      router.refresh();
    });
  }

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h2 className="text-base font-semibold">¿Qué tienes ya en casa?</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Marca lo que haya ahora mismo; las cantidades las ajustas luego.
          También puedes escanear un ticket o añadir productos a mano.
        </p>
      </div>

      {groups.map((group) => (
        <section
          key={group.categoryId ?? "sin-categoria"}
          className="flex flex-col gap-2"
        >
          <h3 className="flex items-center gap-1.5 text-sm font-medium text-muted-foreground">
            <ProductIcon categoryIcon={group.categoryIcon} size={16} />
            {group.categoryName}
          </h3>
          <div className="flex flex-wrap gap-2">
            {group.products.map((product) => {
              const isSelected = selected.has(product.id);
              return (
                <button
                  key={product.id}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => toggle(product.id)}
                  className={cn(
                    "inline-flex min-h-11 items-center gap-1.5 rounded-lg border px-3 py-2 text-sm font-medium transition-colors",
                    "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
                    isSelected
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-border bg-background hover:bg-muted",
                  )}
                >
                  {isSelected ? (
                    <Check className="size-4 shrink-0" aria-hidden />
                  ) : null}
                  {product.name}
                </button>
              );
            })}
          </div>
        </section>
      ))}

      <PantrySaveBar
        label={
          pending
            ? "Añadiendo…"
            : count === 0
              ? "Añadir productos"
              : `Añadir ${count} producto${count === 1 ? "" : "s"}`
        }
        news={news}
        disabled={count === 0}
        saving={pending}
        onSave={confirm}
      >
        {/* El sitio del FAB de alta manual, que aquí va dentro de la barra
            (`bottom-fab-in-bar`). En escritorio no hay FAB. */}
        <div className="size-14 shrink-0 md:hidden" aria-hidden />
      </PantrySaveBar>
    </div>
  );
}
