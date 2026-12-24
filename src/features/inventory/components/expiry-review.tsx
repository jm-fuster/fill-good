"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Check, ChevronDown } from "lucide-react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { ProductIcon } from "@/components/product-icon";
import { safeAction } from "@/lib/action-error";
import { formatQuantity, LOCATION_LABELS } from "@/lib/units";
import { cn } from "@/lib/utils";
import type { LocationType } from "@/lib/supabase/types";
import type { ReviewEntry } from "../queries";
import { saveExpiryReviewAction } from "../actions";
import { dueOf } from "../status";
import { ExpiryQuickPicker } from "./expiry-quick-picker";

type Change = {
  expiryDate: string | null;
  useSoon: boolean;
  location: LocationType;
};

/** El último día en que conviene gastarlo; lo marcado sin fecha, lo primero. */
function dueDate(entry: ReviewEntry): string {
  return entry.expiryDate ?? entry.estimate?.until ?? "";
}

/**
 * Qué gastar primero de lo que se acaba de comprar. La app pone lo que suele
 * aguantar cada cosa y aquí solo se corrige lo que se congele o traiga otra fecha.
 *
 * Antes era un formulario vacío por producto. Con veinte cosas eran veinte fechas
 * que poner a mano, y nadie las ponía: medido el 24-dic-2026, de 274 productos en
 * casa 6 tenían caducidad.
 */
export function ExpiryReview({ entries: loaded }: { entries: ReviewEntry[] }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [showRest, setShowRest] = useState(false);
  // El orden y los grupos son los de lo que había al entrar, para que nada cambie
  // de sitio mientras se corrige ni cuando, al guardar, la lista vuelve del
  // servidor ya con lo nuevo. Lo que se toca va aparte.
  const [entries] = useState(loaded);
  const [changes, setChanges] = useState<Record<string, Change>>({});

  const first = entries
    .filter((e) => dueOf(e) !== null)
    .sort((a, b) => dueDate(a).localeCompare(dueDate(b)));
  const rest = entries.filter((e) => dueOf(e) === null);

  async function done() {
    const updates = Object.entries(changes).map(([id, c]) => ({ id, ...c }));
    if (updates.length > 0) {
      setPending(true);
      const result = await safeAction(
        saveExpiryReviewAction(updates),
        "No se pudieron guardar los cambios.",
      );
      setPending(false);
      if (result.error) {
        toast.error(result.error);
        return;
      }
      toast.success("Cambios guardados");
    }
    router.push("/inventario");
  }

  const list = (items: ReviewEntry[]) => (
    <ul className="flex flex-col gap-2">
      {items.map((entry) => (
        <ReviewRow
          key={entry.id}
          entry={entry}
          change={changes[entry.id]}
          onChange={(change) =>
            setChanges((prev) => ({ ...prev, [entry.id]: change }))
          }
        />
      ))}
    </ul>
  );

  return (
    <div className="flex flex-col gap-4 pb-32 md:pb-0">
      {first.length > 0 ? (
        list(first)
      ) : (
        <p className="rounded-xl border bg-card p-4 text-sm text-muted-foreground">
          En esta compra no vemos nada que se estropee pronto.
        </p>
      )}

      {rest.length > 0 ? (
        <section className="flex flex-col gap-2">
          <Button
            type="button"
            variant="ghost"
            aria-expanded={showRest}
            onClick={() => setShowRest((v) => !v)}
            className="self-center"
          >
            {first.length > 0 ? "El resto" : "Lo que has comprado"} (
            {rest.length})
            <ChevronDown
              aria-hidden
              className={cn(
                "transition-transform duration-150 motion-reduce:transition-none",
                showRest && "rotate-180",
              )}
            />
          </Button>
          {showRest ? list(rest) : null}
        </section>
      ) : null}

      <div className="fixed inset-x-0 bottom-16 z-40 mx-auto flex max-w-lg border-t bg-background/95 px-4 pt-3 pb-safe-scan backdrop-blur-sm md:sticky md:inset-x-auto md:bottom-0 md:mx-0 md:max-w-none md:px-0 md:pb-3">
        <Button
          type="button"
          size="lg"
          className="flex-1"
          onClick={done}
          loading={pending}
        >
          <Check aria-hidden />
          {pending ? "Guardando…" : "Listo"}
        </Button>
      </div>
    </div>
  );
}

/** Un producto en una línea; al tocarlo se corrige dónde está y su fecha. */
function ReviewRow({
  entry,
  change,
  onChange,
}: {
  entry: ReviewEntry;
  change: Change | undefined;
  onChange: (change: Change) => void;
}) {
  const [open, setOpen] = useState(false);
  const { expiryDate, useSoon, location } = change ?? entry;
  const set = (patch: Partial<Change>) =>
    onChange({ expiryDate, useSoon, location, ...patch });
  const frozen = location === "freezer";
  // En el congelador lo fresco no corre prisa.
  const estimate = frozen ? null : entry.estimate;
  const due = dueOf({ expiryDate, useSoon, estimate });

  return (
    <li className="rounded-xl border bg-card">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center gap-3 rounded-xl p-3 text-left transition-colors hover:bg-muted"
      >
        <ProductIcon
          slug={entry.productIcon}
          name={entry.productName}
          categoryIcon={entry.categoryIcon}
          size={32}
        />
        <span className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="line-clamp-2 font-medium break-words">
            {entry.productName}
          </span>
          <span className="flex flex-wrap items-center gap-1.5 text-sm text-muted-foreground">
            {due ? (
              <Badge
                variant="secondary"
                className={cn(
                  due.state === "expired" &&
                    "bg-destructive/15 text-destructive",
                  due.state === "soon" && "bg-warning/15 text-warning",
                )}
              >
                {due.label}
              </Badge>
            ) : null}
            {formatQuantity(entry.quantity, entry.unit)} ·{" "}
            {LOCATION_LABELS[location]}
          </span>
        </span>
        <ChevronDown
          aria-hidden
          className={cn(
            "size-4 shrink-0 text-muted-foreground transition-transform duration-150 motion-reduce:transition-none",
            open && "rotate-180",
          )}
        />
      </button>
      {open ? (
        <div className="flex flex-col gap-3 border-t p-3">
          <SwitchRow
            id={`freezer-${entry.id}`}
            label="En el congelador"
            hint={
              frozen && entry.location !== "freezer"
                ? "Ahí irá también la próxima compra."
                : undefined
            }
            checked={frozen}
            onChange={(value) => {
              const home =
                entry.location === "freezer" ? "fridge" : entry.location;
              set({ location: value ? "freezer" : home });
            }}
          />
          <ExpiryQuickPicker
            id={`expiry-${entry.id}`}
            value={expiryDate}
            onChange={(value) => set({ expiryDate: value })}
            ariaLabel={`Fecha exacta de caducidad de ${entry.productName}`}
            estimated={estimate !== null}
          />
          <SwitchRow
            id={`use-soon-${entry.id}`}
            label="Consumir pronto"
            checked={useSoon}
            onChange={(value) => set({ useSoon: value })}
          />
        </div>
      ) : null}
    </li>
  );
}

/** Un interruptor con su rótulo; se marca tocando la fila entera. */
function SwitchRow({
  id,
  label,
  hint,
  checked,
  onChange,
}: {
  id: string;
  label: string;
  hint?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <div className="flex items-center gap-3 rounded-lg border px-2.5">
      <Label
        htmlFor={id}
        className="min-h-11 flex-1 flex-col items-start justify-center gap-0.5 py-1.5 font-normal"
      >
        {label}
        {hint ? (
          <span className="text-xs leading-normal text-muted-foreground">
            {hint}
          </span>
        ) : null}
      </Label>
      <Switch id={id} checked={checked} onCheckedChange={onChange} />
    </div>
  );
}
