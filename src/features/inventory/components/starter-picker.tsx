"use client";

import { useEffect, useMemo, useRef, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check } from "lucide-react";
import { toast } from "sonner";

import { safeAction } from "@/lib/action-error";

import { ProductIcon } from "@/components/product-icon";
import { nameList } from "@/lib/name-list";
import { cn } from "@/lib/utils";
import { dishesNews, type DishNeeds } from "@/features/recipes/starter-dishes";
import type { StarterGroup } from "../queries";
import { addStarterItemsAction } from "../actions";
import { useStarterMarks } from "../use-starter-marks";
import { PantrySaveBar } from "./pantry-save-bar";

/**
 * Selector "¿Qué tienes ya en casa?" del empty state del inventario (E12). Chips
 * toggle multiselección agrupados por categoría; al confirmar crea los
 * `inventory_items` reales. Es un atajo opcional, no un paso de onboarding: el
 * alta manual (FAB) y el escaneo de ticket (nav) siguen accesibles.
 *
 * Lo marcado se guarda en el dispositivo hasta que se añade: son varios minutos dando
 * vueltas por la cocina, con sitios de sobra a los que ir entre medias.
 *
 * Si con lo marcado sale algún plato, al terminar se va a verlos.
 */
export function StarterPicker({
  groups,
  dishes,
  loadedAt,
  already,
}: {
  groups: StarterGroup[];
  /** Lo que lleva cada plato que se le puede proponer al hogar. */
  dishes: DishNeeds[];
  /** Cuándo cargó la pantalla (ms, del servidor). */
  loadedAt: number;
  /** Lo que ya está en el inventario, si ha entrado algo mientras se marcaba. */
  already: { productId: string; productName: string }[];
}) {
  const router = useRouter();
  const { selected, toggle, forget } = useStarterMarks(groups, loadedAt);
  const [pending, startTransition] = useTransition();
  const count = selected.size;
  const news = useMemo(
    () =>
      dishesNews(
        dishes,
        new Set([...already.map((item) => item.productId), ...selected]),
      ),
    [dishes, already, selected],
  );

  // Lo marcado se olvida al salir de la pantalla, no al añadirlo: hasta que llega la
  // siguiente, el selector se quedaría un momento vacío.
  const added = useRef(false);
  useEffect(
    () => () => {
      if (added.current) forget();
    },
    [forget],
  );

  function confirm() {
    if (count === 0 || pending) return;
    const ids = [...selected];
    startTransition(async () => {
      const r = await safeAction(
        addStarterItemsAction(ids, news !== null),
        "No se pudieron añadir los productos.",
      ).catch((leaving) => {
        // Lo único que lanza `safeAction` es la salida a otra pantalla: ha ido bien.
        added.current = true;
        throw leaving;
      });
      // Aquí solo se llega con un fallo o si se queda en el inventario: con platos
      // que enseñar, la acción se ha ido ya a su pantalla.
      if (r?.error) {
        toast.error(r.error);
        return;
      }
      added.current = true;
      const total = r.added ?? ids.length;
      toast.success(
        `${total} producto${total === 1 ? "" : "s"} añadido${
          total === 1 ? "" : "s"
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
        {already.length > 0 ? (
          <p className="mt-1 text-sm text-muted-foreground">
            Ya en el inventario:{" "}
            {nameList(already.map((item) => item.productName))}.
          </p>
        ) : null}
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
