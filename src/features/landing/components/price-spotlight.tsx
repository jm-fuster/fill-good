import type { CSSProperties } from "react";

import { PageContainer } from "@/components/layout/page-container";
import { cn } from "@/lib/utils";
import { FillOnView } from "./fill-on-view";
import { SectionTitle } from "./section-title";

// datos de ejemplo: precio de un producto a lo largo de varios meses (sube).
const SERIES = [8.1, 8.45, 8.3, 8.95, 9.25, 9.1, 9.7, 9.95];

/**
 * Lo que marca un vaso lleno, en euros. El fondo es el cero: con la escala cortada, que
 * es lo que hacía la línea que había antes, un 20 % de subida parecía el doble.
 */
const FULL = 11;

// datos de ejemplo: mismo producto hoy en tres súpers.
// Tiendas ficticias a propósito: con cadenas reales, unos precios inventados
// se leerían como un dato sobre ellas.
const PRICE_ROWS = [
  { chain: "Súper C", price: 9.49, cheapest: true },
  { chain: "Súper A", price: 9.85, cheapest: false },
  { chain: "Súper B", price: 10.2, cheapest: false },
];

const euros = (value: number) => `${value.toFixed(2).replace(".", ",")} €`;

export function PriceSpotlight() {
  const first = SERIES[0];
  const last = SERIES[SERIES.length - 1];

  return (
    <section className="w-full bg-muted py-16 md:py-24">
      <PageContainer className="px-4 sm:px-6">
        <div className="grid items-center gap-9 lg:grid-cols-[6fr_5fr] lg:gap-14">
          <div className="lg:order-2">
            <SectionTitle>
              Tus tickets se convierten en tu historial de precios
            </SectionTitle>
            <p className="mt-4 max-w-[48ch] text-lg text-pretty text-muted-foreground">
              Cada ticket guarda lo que pagaste y dónde. Fill Good compara tus
              súpers y te avisa cuando algo sube.
            </p>
          </div>

          <FillOnView className="lg:order-1">
            <figure className="rounded-xl bg-card p-5 sm:p-8">
              <figcaption>
                <span className="block text-lg font-semibold">Aceite de oliva 1 L</span>
                <span className="block text-sm text-muted-foreground">
                  Precio, últimos meses
                </span>
              </figcaption>

              <div
                role="img"
                aria-label={`De ${euros(first)} a ${euros(last)} en ${SERIES.length} meses.`}
                className="mt-6"
              >
                <div className="flex justify-between font-bold tabular-nums">
                  <span>{euros(first)}</span>
                  <span>{euros(last)}</span>
                </div>
                <div className="mt-2 flex gap-1.5 sm:gap-3">
                  {SERIES.map((price, i) => (
                    <span
                      key={i}
                      className="h-36 flex-1 rounded-b-[12px] border-3 border-t-0 border-ink bg-[linear-gradient(to_top,var(--n-liquid)_calc(var(--n-level)*100%),var(--n-glass)_0)] transition-[--n-level] duration-800 ease-[cubic-bezier(0.3,1.1,0.5,1)] sm:h-44 sm:rounded-b-[18px]"
                      style={{ "--n-level": price / FULL } as CSSProperties}
                    />
                  ))}
                </div>
              </div>

              <ul className="mt-6 divide-y divide-border">
                {PRICE_ROWS.map(({ chain, price, cheapest }) => (
                  <li
                    key={chain}
                    className="flex min-h-11 items-center gap-2.5 py-2 last:pb-0"
                  >
                    <span className={cn(cheapest && "font-semibold")}>{chain}</span>
                    {cheapest ? (
                      <span className="rounded-tag bg-liquid px-2.5 pt-0.5 pb-1 text-xs font-semibold text-on-liquid">
                        más barato
                      </span>
                    ) : null}
                    <span
                      className={cn(
                        "ml-auto tabular-nums",
                        cheapest ? "font-bold" : "text-muted-foreground",
                      )}
                    >
                      {euros(price)}
                    </span>
                  </li>
                ))}
              </ul>
            </figure>
          </FillOnView>
        </div>
      </PageContainer>
    </section>
  );
}
