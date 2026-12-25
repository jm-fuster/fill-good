"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { Check, ChevronRight, Package, Plus } from "lucide-react";

import { Button } from "@/components/ui/button";
import { ProductIcon } from "@/components/product-icon";
import { keepFocusIn } from "@/hooks/use-focus-return";
import { nameList } from "@/lib/name-list";
import { cn } from "@/lib/utils";
import type { ListItem } from "@/features/shopping-list/queries";
import type { SpendItem } from "../today";
import { TodaySection } from "./section";
import type { useSpend } from "./use-spend";

/** Las que caben; el resto está en el inventario, a un toque. */
const MAX_ROWS = 3;

/** Apuntar en la lista lo que se acaba de terminar, y desdecirse. */
export type Restock = {
  /** Su línea de la lista, si ya está. */
  lineOf: (item: SpendItem) => ListItem | undefined;
  toggle: (item: SpendItem) => void;
};

/**
 * Qué conviene gastar primero. Lo caducado se cuenta y se nombra, pero no sale
 * con lo demás: la app no propone comérselo.
 */
export function TodaySpend({
  spend,
  restock,
}: {
  spend: ReturnType<typeof useSpend>;
  /** null si la lista no se pudo cargar. */
  restock: Restock | null;
}) {
  const { rows, expired, count } = spend;
  if (rows.length === 0 && expired.length === 0) return null;
  const expiredNames = nameList(expired.map((i) => i.name));

  if (rows.length === 0) {
    return (
      <TodaySection
        icon={Package}
        title="Caducado"
        count={expired.length}
        href="/inventario?estado=expired"
      >
        <p className="p-3 text-sm">{expiredNames}</p>
      </TodaySection>
    );
  }

  return (
    <TodaySection
      icon={Package}
      title="Gastar pronto"
      count={count}
      href="/inventario?estado=soon"
    >
      <ul className="divide-y">
        {rows.slice(0, MAX_ROWS).map((item) => (
          <SpendRow
            key={item.id}
            item={item}
            finished={spend.finished.has(item.id)}
            saving={spend.savingId === item.id}
            onFinish={() => spend.finish(item)}
            restock={restock}
          />
        ))}
      </ul>
      {expired.length > 0 ? (
        <Link
          href="/inventario?estado=expired"
          className="flex min-h-11 items-center gap-2 border-t px-3 text-sm transition-colors hover:bg-muted"
        >
          <span className="min-w-0 flex-1 truncate">
            <span className="text-destructive">Caducado:</span> {expiredNames}
          </span>
          <ChevronRight
            className="size-4 shrink-0 text-muted-foreground"
            aria-hidden
          />
        </Link>
      ) : null}
    </TodaySection>
  );
}

function SpendRow({
  item,
  finished,
  saving,
  onFinish,
  restock,
}: {
  item: SpendItem;
  finished: boolean;
  saving: boolean;
  onFinish: () => void;
  restock: Restock | null;
}) {
  const line = restock?.lineOf(item);
  const row = useRef<HTMLLIElement>(null);
  useEffect(() => keepFocusIn(row.current), [saving]);
  return (
    <li ref={row} className="flex min-h-14 items-center gap-2 px-3 py-1.5">
      <Link
        href={`/inventario?q=${encodeURIComponent(item.name)}`}
        className="flex min-h-11 min-w-0 flex-1 items-center gap-3 rounded-lg"
      >
        <ProductIcon
          slug={item.productIcon}
          name={item.name}
          categoryIcon={item.categoryIcon}
          size={28}
          level={finished ? 0 : 1}
          tone="soon"
          className={cn(finished && "opacity-50")}
        />
        <span className="min-w-0">
          <span
            className={cn(
              "line-clamp-2 text-sm font-medium",
              finished && "text-muted-foreground",
            )}
          >
            {item.name}
          </span>
          <span
            className={cn(
              "block text-xs",
              finished ? "text-muted-foreground" : "text-warning",
            )}
          >
            {finished ? "Se acabó" : item.due.label}
          </span>
        </span>
      </Link>
      {!finished ? (
        <Button
          variant="outline"
          loading={saving}
          onClick={onFinish}
          aria-label={`Se acabó: ${item.name}`}
        >
          Se acabó
        </Button>
      ) : restock ? (
        <Button
          variant="outline"
          aria-pressed={line !== undefined}
          aria-label={`Apuntar en la lista: ${item.name}`}
          // Ya está en el carro: no es momento de quitarlo.
          disabled={line?.isChecked}
          onClick={() => restock.toggle(item)}
        >
          {line ? (
            <Check className="text-success" aria-hidden />
          ) : (
            <Plus aria-hidden />
          )}
          {line ? "En la lista" : "Apuntar"}
        </Button>
      ) : null}
    </li>
  );
}
