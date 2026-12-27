"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { CalendarDays, CalendarOff, Check, ChevronRight } from "lucide-react";

import { Button } from "@/components/ui/button";
import { keepFocusIn } from "@/hooks/use-focus-return";
import { aiProvenanceAttrs } from "@/lib/ai/provenance";
import { cn } from "@/lib/utils";
import { HideCatchUpCard } from "@/features/inventory/components/hide-catch-up-card";
import { CookedDeductionsDrawer } from "@/features/menus/components/cooked-deductions-drawer";
import {
  DishAnswerButtons,
  SkipReasonQuestion,
} from "@/features/menus/components/dish-answers";
import { useDishAnswers } from "@/features/menus/components/use-dish-answers";
import { skipReasonLabel } from "@/features/menus/skip-reason";
import { slotLabel } from "@/features/menus/slots";
import { nextDaysHref } from "@/features/menus/week-ahead";
import { ClashNote } from "@/features/recipes/components/clash-note";
import { DishSheet } from "@/features/recipes/components/dish-sheet";
import type { Dish } from "@/features/recipes/cookable";
import {
  dishLine,
  missingLine,
  mostUrgent,
  withList,
} from "@/features/recipes/dish-text";
import type { TodayDish, TodayOverview } from "../queries";
import { TodaySection } from "./section";

/** Lo apuntado en la lista en este momento. */
export type OnList = {
  productIds: ReadonlySet<string>;
  /** Normalizados. */
  names: ReadonlySet<string>;
};

/**
 * Qué se come hoy, y qué ha pasado con ello. Si queda por decidir, propone lo que
 * sale con la despensa: la mitad de las casas no planifica la semana, y para ellas
 * esta es la pregunta de cada tarde. Y si está decidido pero no hay nada para mañana ni
 * para después, lleva a planificarlo.
 */
export function TodayMenu({
  dishes,
  plan,
  ideas,
  slot,
  pantryEmpty,
  markHref,
  staleness,
  onList,
}: Pick<
  TodayOverview,
  | "dishes"
  | "plan"
  | "ideas"
  | "slot"
  | "pantryEmpty"
  | "markHref"
  | "staleness"
> & {
  onList: OnList | null;
}) {
  const answers = useDishAnswers(dishes);
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState<Dish | null>(null);

  const live = (dish: Dish) => (onList ? withList(dish, onList) : dish);
  const planned = dishes.flatMap((e) => (e.dish ? [e.dish] : []));
  // Si ha dejado de salir, la ficha se queda con lo último que se supo de él.
  const shown =
    picked &&
    live(
      [...planned, ...(ideas ?? [])].find((d) => d.key === picked.key) ??
        picked,
    );
  // La ficha lleva a cocinarlo si es de hoy y sigue por hacer.
  const toCook = dishes.find(
    (e) =>
      e.dish?.key === picked?.key &&
      e.skippedAt === null &&
      e.cookedAt === null,
  );
  const [today] = plan.days;
  const aheadHref = plan.dishes.some((d) => d.date > today)
    ? null
    : nextDaysHref(today);

  function openDish(dish: Dish) {
    setPicked(dish);
    setOpen(true);
  }

  return (
    <TodaySection icon={CalendarDays} title="Menú de hoy" href="/menus">
      {dishes.length > 0 ? (
        <ul className="divide-y">
          {answers.entries.map((entry) => (
            <DishRow
              key={entry.id}
              entry={entry}
              // Con la despensa sin apuntar faltaría todo, y no es verdad.
              missing={
                entry.dish && !pantryEmpty ? missingLine(live(entry.dish)) : null
              }
              answers={answers}
              onOpen={openDish}
            />
          ))}
        </ul>
      ) : null}

      {ideas ? (
        <Ideas
          intro={
            dishes.length === 0
              ? "Sin nada planificado para hoy."
              : `Falta decidir la ${slotLabel(slot).toLowerCase()}.`
          }
          ideas={ideas.map(live)}
          pantryEmpty={pantryEmpty}
          markHref={markHref}
          aheadHref={aheadHref}
          staleness={staleness}
          className={cn(dishes.length > 0 && "border-t")}
          onOpen={openDish}
        />
      ) : aheadHref ? (
        <FootLink href={aheadHref}>{PLAN_AHEAD}</FootLink>
      ) : null}

      <DishSheet
        dish={shown}
        from="hoy"
        pantryEmpty={pantryEmpty}
        plan={plan}
        cookHref={toCook?.cookHref}
        open={open}
        onOpenChange={setOpen}
      />
      <CookedDeductionsDrawer {...answers.deductions} />
    </TodaySection>
  );
}

function DishRow({
  entry,
  missing,
  answers,
  onOpen,
}: {
  entry: TodayDish;
  /** Lo que falta para hacerlo, en una línea. */
  missing: string | null;
  answers: ReturnType<typeof useDishAnswers<TodayDish>>;
  onOpen: (dish: Dish) => void;
}) {
  const { dish } = entry;
  const resolved = entry.cookedAt !== null || entry.skippedAt !== null;
  const skipping = answers.skippingId === entry.id;
  const asking = answers.skipAsking?.id === entry.id;
  const reason = skipReasonLabel(entry.skippedReason);

  const row = useRef<HTMLLIElement>(null);
  useEffect(() => keepFocusIn(row.current), [resolved, asking]);

  // El recuadro entero abre la ficha, no solo el nombre: es donde cae el dedo.
  const Text = dish ? "button" : "div";
  return (
    <li
      ref={row}
      // Marca legible por máquina de lo que propuso la IA; ver `provenance.ts`.
      {...aiProvenanceAttrs(entry.source === "ai")}
      className="flex flex-col gap-2 p-3"
    >
      <div className="flex flex-wrap items-center gap-2">
        <Text
          {...(dish
            ? { type: "button" as const, onClick: () => onOpen(dish) }
            : {})}
          className="min-h-11 min-w-0 grow basis-36 text-left"
        >
          <span className="block text-xs text-muted-foreground">
            {slotLabel(entry.slot)}
            {/* Para saber a qué hora ponerse; hecho, ya da igual. */}
            {dish && dish.prepMinutes !== null && !resolved
              ? ` · ${dish.prepMinutes} min`
              : ""}
          </span>
          <span
            className={cn(
              "line-clamp-3 font-medium",
              dish &&
                "underline decoration-muted-foreground/30 decoration-dotted underline-offset-4",
              resolved && "text-muted-foreground",
            )}
          >
            {entry.recipeName ?? entry.freeText}
          </span>
          {entry.cookedAt ? (
            <span className="mt-0.5 flex items-center gap-1 text-xs text-success">
              <Check className="size-3.5 shrink-0" aria-hidden />
              Cocinado
            </span>
          ) : entry.skippedAt ? (
            <span className="mt-0.5 flex items-center gap-1 text-xs text-muted-foreground">
              <CalendarOff className="size-3.5 shrink-0" aria-hidden />
              No se hizo{reason ? ` · ${reason}` : ""}
            </span>
          ) : (
            <>
              {entry.clash ? (
                <ClashNote text={entry.clash} className="mt-0.5" />
              ) : null}
              {missing ? (
                <span className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">
                  {missing}
                </span>
              ) : null}
            </>
          )}
        </Text>
        {resolved ? null : (
          <DishAnswerButtons
            entry={entry}
            cookHref={entry.cookHref}
            marking={answers.markingId === entry.id}
            skipping={skipping}
            onCooked={() => answers.markCooked(entry)}
            onSkip={() => answers.skip(entry)}
          />
        )}
      </div>
      {asking ? (
        <div className="flex flex-col gap-2 animate-in fade-in slide-in-from-top-1 duration-200">
          <SkipReasonQuestion
            busy={skipping}
            onPick={(picked) => answers.pickSkipReason(entry.id, picked)}
            onClose={answers.closeSkipReason}
          />
        </div>
      ) : null}
    </li>
  );
}

const PLAN_AHEAD = "Planificar los próximos días";

/** La última fila de la tarjeta, que lleva a otra pantalla. */
function FootLink({
  href,
  children,
}: {
  href: string;
  children: React.ReactNode;
}) {
  return (
    <Link
      href={href}
      className="flex min-h-11 items-center justify-center border-t px-3 text-sm font-medium text-primary transition-colors hover:bg-muted"
    >
      {children}
    </Link>
  );
}

/** Lo que se propone cuando queda por decidir qué se come. */
function Ideas({
  intro,
  ideas,
  pantryEmpty,
  markHref,
  aheadHref,
  staleness,
  className,
  onOpen,
}: Pick<TodayOverview, "pantryEmpty" | "markHref" | "staleness"> & {
  intro: string;
  ideas: Dish[];
  /** Dónde se planifican los próximos días, si aún no hay nada puesto. */
  aheadHref: string | null;
  className?: string;
  onOpen: (dish: Dish) => void;
}) {
  if (staleness) {
    return (
      <div className={cn("flex flex-col items-start gap-3 p-3", className)}>
        <HideCatchUpCard />
        <p className="text-sm text-pretty text-muted-foreground">
          {intro} Para darte ideas hace falta saber qué queda en casa: lo que hay
          apuntado lleva más de {staleness.since} sin tocarse.
        </p>
        <div className="flex flex-wrap gap-2">
          <Button asChild>
            <Link href="/inventario/al-dia?desde=hoy">
              Poner la despensa al día
            </Link>
          </Button>
          <Button asChild variant="outline">
            <Link href="/inventario/platos?desde=hoy">Ver platos igualmente</Link>
          </Button>
        </div>
      </div>
    );
  }

  if (ideas.length === 0 && pantryEmpty) {
    return (
      <div className={cn("flex flex-col items-start gap-3 p-3", className)}>
        <p className="text-sm text-pretty text-muted-foreground">
          {intro} Marca lo que hay en tu cocina y aquí verás qué platos salen con
          ello.
        </p>
        <div className="flex flex-wrap gap-2">
          <Button asChild>
            <Link href={markHref}>Marcar lo que tengo</Link>
          </Button>
          {/* No hace falta tener la despensa apuntada para organizar la semana. */}
          {aheadHref ? (
            <Button asChild variant="outline">
              <Link href={aheadHref}>{PLAN_AHEAD}</Link>
            </Button>
          ) : null}
        </div>
      </div>
    );
  }

  if (ideas.length === 0) {
    return (
      <div className={cn("flex flex-col items-start gap-3 p-3", className)}>
        <p className="text-sm text-pretty text-muted-foreground">{intro}</p>
        <Button asChild variant="outline">
          <Link href="/menus">Elegir en Menús</Link>
        </Button>
      </div>
    );
  }

  return (
    <div className={className}>
      <p className="px-3 pt-3 pb-1 text-sm text-pretty text-muted-foreground">
        {intro} {ideas.length === 1 ? "Una idea" : "Ideas"} con lo que hay en
        casa:
      </p>
      <ul className="divide-y">
        {ideas.map((dish) => (
          <li key={dish.key}>
            <IdeaRow dish={dish} onOpen={() => onOpen(dish)} />
          </li>
        ))}
      </ul>
      <FootLink href="/inventario/platos?desde=hoy">
        Ver todos los platos
      </FootLink>
    </div>
  );
}

function IdeaRow({ dish, onOpen }: { dish: Dish; onOpen: () => void }) {
  // Que gasta algo que corre prisa es la mejor razón para elegirlo.
  const urgent = mostUrgent(dish);
  return (
    <button
      type="button"
      onClick={onOpen}
      className="flex min-h-14 w-full items-center gap-3 px-3 py-2 text-left transition-colors hover:bg-muted"
    >
      <span className="min-w-0 flex-1">
        <span className="line-clamp-2 text-sm font-medium">{dish.name}</span>
        {urgent?.urgency ? (
          <span
            className={cn(
              "block truncate text-xs",
              urgent.urgency.state === "expired"
                ? "text-destructive"
                : "text-warning",
            )}
          >
            {urgent.name}: {urgent.urgency.label.toLowerCase()}
          </span>
        ) : (
          <span className="block truncate text-xs text-muted-foreground">
            {dishLine(dish)}
          </span>
        )}
      </span>
      {dish.prepMinutes !== null ? (
        <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
          {dish.prepMinutes} min
        </span>
      ) : null}
      <ChevronRight
        className="size-4 shrink-0 text-muted-foreground"
        aria-hidden
      />
    </button>
  );
}
