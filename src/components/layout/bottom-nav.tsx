"use client";

import { Suspense } from "react";
import Link from "next/link";

import { cn } from "@/lib/utils";
import {
  BOTTOM_NAV_ITEMS,
  isNavItemActive,
} from "@/components/layout/nav-items";
import { NavCountBadge } from "@/components/layout/nav-count-badge";
import { NavLinkIcon } from "@/components/layout/nav-link-icon";
import { useNavListCount } from "@/components/layout/nav-list-count";
import { useOptimisticNav } from "@/components/layout/use-optimistic-nav";

/**
 * Hoja que suspende hasta que llega el count del servidor. Aislada en su propio
 * `<Suspense>` para que la nav pinte al instante y el badge entre después con
 * su "pop" (NavCountBadge ya anima la aparición).
 */
function ListCountBadge() {
  const count = useNavListCount();
  return <NavCountBadge count={count} variant="floating" />;
}

export function BottomNav() {
  const { pathname, navPath, markPressed } = useOptimisticNav();

  return (
    <nav
      aria-label="Navegación principal"
      className="fixed inset-x-0 bottom-0 z-50 border-t bg-background/95 backdrop-blur-sm pb-safe md:hidden"
    >
      <ul className="mx-auto grid h-16 max-w-lg grid-cols-5">
        {BOTTOM_NAV_ITEMS.map((tab) => {
          // `aria-current` sigue a la ruta real; el resaltado, a la optimista.
          const isCurrent = isNavItemActive(tab, pathname);
          const isHighlighted = isNavItemActive(tab, navPath);

          if (tab.primary) {
            return (
              <li key={tab.href} className="relative flex justify-center">
                <Link
                  href={tab.href}
                  onClick={() => markPressed(tab.href)}
                  aria-current={isCurrent ? "page" : undefined}
                  aria-label={tab.label}
                  className="absolute -top-5 flex size-14 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-lg transition-transform focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring active:scale-95 nivel:rounded-fab nivel:bg-liquid nivel:text-on-liquid"
                >
                  <NavLinkIcon
                    item={tab}
                    active={isHighlighted}
                    className="size-6"
                  />
                </Link>
                {/* En una línea aunque no quepa en su columna (móviles de 320 px):
                    en dos, el botón tapaba la primera. */}
                <span
                  aria-hidden
                  className="self-end pb-1.5 text-[11px] leading-tight font-medium whitespace-nowrap text-muted-foreground"
                >
                  {tab.label}
                </span>
              </li>
            );
          }

          return (
            <li key={tab.href}>
              <Link
                href={tab.href}
                onClick={() => markPressed(tab.href)}
                aria-current={isCurrent ? "page" : undefined}
                className={cn(
                  "group flex h-full min-h-12 flex-col items-center justify-center gap-1 text-[11px] font-medium transition-colors",
                  isHighlighted
                    ? "text-primary nivel:font-bold nivel:text-foreground"
                    : "text-muted-foreground hover:text-foreground active:text-foreground",
                )}
              >
                <span className="relative transition-transform duration-100 group-active:scale-90">
                  <NavLinkIcon
                    item={tab}
                    active={isHighlighted}
                    className="size-5"
                  />
                  {tab.href === "/lista" ? (
                    <Suspense>
                      <ListCountBadge />
                    </Suspense>
                  ) : null}
                </span>
                {tab.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
