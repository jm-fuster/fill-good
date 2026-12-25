import Link from "next/link";
import { ChefHat, ChevronRight } from "lucide-react";

import type { CookableSummary } from "../cookable";
import { dishesLabel } from "../starter-dishes";
import { cn } from "@/lib/utils";

/** Los platos se cuentan arriba; aquí se nombran los que quepan. */
const NAMED_DISHES = 3;

/**
 * El aviso del inventario: cuántos platos salen con lo que hay. Es lo que la
 * despensa devuelve a cambio de apuntarla, así que va encima de todo lo demás.
 */
export function CookableCard({
  summary,
  className,
}: {
  summary: CookableSummary;
  className?: string;
}) {
  const { ready, count, names } = summary;
  return (
    <Link
      href="/inventario/platos"
      className={cn(
        "mb-4 flex min-h-14 items-center gap-3 rounded-xl border p-3 transition-colors hover:bg-muted",
        className,
      )}
    >
      <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-accent text-accent-foreground">
        <ChefHat className="size-5" aria-hidden />
      </span>
      <span className="min-w-0 flex-1 text-sm">
        <span className="block font-medium">{dishesLabel(ready, count)}</span>
        <span className="block truncate text-muted-foreground">
          {names.slice(0, NAMED_DISHES).join(", ")}
        </span>
      </span>
      <ChevronRight
        className="size-4 shrink-0 text-muted-foreground"
        aria-hidden
      />
    </Link>
  );
}
