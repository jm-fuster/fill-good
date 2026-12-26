"use client";

import { memo, useCallback, useEffect, useRef, useTransition } from "react";
import { toast } from "sonner";

import { LocationIcon } from "@/components/location-icon";
import { ProductIcon } from "@/components/product-icon";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { dishesNews, type DishNeeds } from "@/features/recipes/starter-dishes";
import { useLeave } from "@/hooks/use-leave";
import { usePersistedChoice } from "@/hooks/use-persisted-flag";
import { useWakeLock } from "@/hooks/use-wake-lock";
import { safeAction } from "@/lib/action-error";
import { vibrateTick } from "@/lib/haptics";
import { LOCATION_LABELS, LOCATION_ORDER } from "@/lib/units";
import { savePantryCatchUpAction } from "../actions";
import {
  CATCH_UP_DRAFT_KEY,
  isMarked,
  readMarks,
  writeMarks,
} from "../catch-up-draft";
import type { CatchUpItem } from "../queries";
import { PantrySaveBar } from "./pantry-save-bar";

/**
 * «¿Qué tienes en casa?»: el inventario entero por sitios, para ponerlo al día de una
 * vuelta por la cocina. Marcado quiere decir «hay», como el primer día, pero en filas y
 * no en fichas: aquí los nombres son los de los tickets, de los que no caben dos en una
 * línea, y casi todo sale marcado.
 *
 * Nada se guarda hasta el final, que es cuando lo que está sin marcar quiere decir «no
 * hay» y no «aún no he mirado».
 */
export function CatchUp({
  items,
  dishes,
  loadedAt,
  backHref,
}: {
  items: CatchUpItem[];
  /** Lo que lleva cada plato que se le puede proponer al hogar. */
  dishes: DishNeeds[];
  /** Cuándo cargó la pantalla (ms, del servidor). */
  loadedAt: number;
  /** De dónde se ha venido: al guardar se vuelve ahí. */
  backHref: string;
}) {
  // Se va de la nevera a la despensa con el móvil en la mano.
  useWakeLock();
  const [draft, setDraft] = usePersistedChoice(CATCH_UP_DRAFT_KEY);
  const [saving, startSaving] = useTransition();
  const { leave, leaving } = useLeave();
  const busy = saving || leaving;

  const marks = readMarks(draft, loadedAt);
  const here = new Set(
    items.filter((item) => isMarked(item, marks)).map((item) => item.id),
  );
  const atHome = new Set(
    items.filter((item) => here.has(item.id)).map((item) => item.productId),
  );

  // Lo marcado se olvida al salir de la pantalla, no al guardar: hasta que llega la
  // siguiente, las filas volverían a estar como al abrirla.
  const saved = useRef(false);
  useEffect(
    () => () => {
      if (saved.current) setDraft(null);
    },
    [setDraft],
  );

  const mark = useCallback(
    ({ id, updatedAt }: CatchUpItem, isHere: boolean) => {
      if (isHere) vibrateTick();
      const next = { here: isHere, seen: updatedAt };
      setDraft((current) =>
        writeMarks({ ...readMarks(current, loadedAt), [id]: next }, loadedAt),
      );
    },
    [setDraft, loadedAt],
  );

  function save() {
    if (busy) return;
    startSaving(async () => {
      const result = await safeAction(
        savePantryCatchUpAction(
          items.map(({ id, updatedAt }) => ({
            id,
            updatedAt,
            here: here.has(id),
          })),
        ),
        "No se pudo guardar la despensa.",
      );
      if (result.error) {
        toast.error(result.error);
        return;
      }
      saved.current = true;
      toast.success("Despensa al día", {
        description: [
          goneNote(result.gone ?? 0),
          conflictsNote(result.conflicts ?? 0),
        ]
          .filter(Boolean)
          .join(" "),
      });
      leave(backHref, { saved: true });
    });
  }

  return (
    <div className="flex flex-col gap-6 pb-action-bar md:pb-0">
      {LOCATION_ORDER.map((location) => {
        const group = items.filter((item) => item.location === location);
        if (group.length === 0) return null;
        const titleId = `al-dia-${location}`;
        return (
          <section
            key={location}
            aria-labelledby={titleId}
            className="flex flex-col gap-2"
          >
            <h2 id={titleId} className="flex items-center gap-2 font-semibold">
              <LocationIcon location={location} />
              {LOCATION_LABELS[location]}
              <span className="text-sm font-normal text-muted-foreground tabular-nums">
                {`${group.filter((item) => here.has(item.id)).length} de ${group.length}`}
              </span>
            </h2>
            <ul className="grid gap-x-2 rounded-xl border bg-card p-1 sm:grid-cols-2 xl:grid-cols-3">
              {group.map((item) => (
                <Row
                  key={item.id}
                  item={item}
                  here={here.has(item.id)}
                  onMark={mark}
                />
              ))}
            </ul>
          </section>
        );
      })}

      <PantrySaveBar
        label={busy ? "Guardando…" : "Guardar"}
        news={dishesNews(dishes, atHome)}
        saving={busy}
        onSave={save}
      >
        {/* El sitio del «+» de añadir a mano, que aquí va dentro de la barra
            (`bottom-fab-in-bar`). En escritorio está en la cabecera. */}
        <div className="size-14 shrink-0 md:hidden" aria-hidden />
      </PantrySaveBar>
    </div>
  );
}

/**
 * Va con `memo` porque cada toque cambia una fila de cien: repintándolas todas, en un
 * móvil lento tardaba en verse 0,2 s.
 */
const Row = memo(function Row({
  item,
  here,
  onMark,
}: {
  item: CatchUpItem;
  here: boolean;
  onMark: (item: CatchUpItem, here: boolean) => void;
}) {
  return (
    <li>
      <Label
        htmlFor={item.id}
        className="h-full min-h-11 cursor-pointer gap-3 rounded-lg px-2 py-1.5 font-normal hover:bg-muted"
      >
        <Checkbox
          id={item.id}
          checked={here}
          onCheckedChange={(v) => onMark(item, v === true)}
          className="size-5"
        />
        <span aria-hidden className="flex w-5 shrink-0 justify-center">
          <ProductIcon
            slug={item.productIcon}
            name={item.name}
            categoryIcon={item.categoryIcon}
            size={18}
          />
        </span>
        <span className="min-w-0 leading-snug break-words">{item.name}</span>
      </Label>
    </li>
  );
});

function goneNote(count: number): string | null {
  if (count === 0) return null;
  return count === 1
    ? "Un producto ha pasado a agotado."
    : `${count} productos han pasado a agotado.`;
}

/** Lo que no se ha tocado porque otra persona lo cambió entretanto. */
function conflictsNote(count: number): string | null {
  if (count === 0) return null;
  return count === 1
    ? "Un producto lo ha cambiado otra persona mientras tanto: se queda como lo ha dejado."
    : `${count} productos los ha cambiado otra persona mientras tanto: se quedan como los ha dejado.`;
}
