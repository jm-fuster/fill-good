import { useId } from "react";
import Link from "next/link";
import { ChevronRight, type LucideIcon } from "lucide-react";

/**
 * Un bloque de Hoy. Aquí se ve lo que toca y se contesta a un toque; el resto se
 * hace en su pantalla, y el título es la puerta: por eso lleva el icono de su
 * pestaña.
 */
export function TodaySection({
  icon: Icon,
  title,
  count = 0,
  href,
  children,
}: {
  icon: LucideIcon;
  title: string;
  /** Cuántas cosas hay detrás del título; con 0 no se dice. */
  count?: number;
  href: string;
  children: React.ReactNode;
}) {
  const titleId = useId();
  return (
    <section aria-labelledby={titleId}>
      <h2 id={titleId}>
        <Link
          href={href}
          className="flex min-h-11 items-center gap-2 rounded-lg font-semibold transition-colors hover:text-primary"
        >
          <Icon className="size-5 shrink-0 text-muted-foreground" aria-hidden />
          <span className="min-w-0">
            {title}
            {count > 0 ? (
              <span className="text-sm font-normal text-muted-foreground tabular-nums">
                {" "}
                ({count})
              </span>
            ) : null}
          </span>
          <ChevronRight
            className="size-4 shrink-0 text-muted-foreground"
            aria-hidden
          />
        </Link>
      </h2>
      <div className="overflow-hidden rounded-xl border bg-card">{children}</div>
    </section>
  );
}
