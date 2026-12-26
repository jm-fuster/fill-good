import { ArrowDown } from "lucide-react";

import { NivelIcon } from "@/components/nivel-icon";
import { PageContainer } from "@/components/layout/page-container";
import { expiryLabel } from "@/lib/dates";
import { cn } from "@/lib/utils";
import { FillOnView } from "./fill-on-view";
import { SectionTitle } from "./section-title";
import { StandingIcon } from "./standing-icon";

/** Los mismos cinco niveles entre los que se elige en la ficha de un producto. */
const LEFT = [
  { label: "1 l", level: 1 },
  { label: "0,75 l", level: 0.75 },
  { label: "0,5 l", level: 0.5 },
  { label: "0,25 l", level: 0.25 },
  { label: "0 l", level: 0 },
];

// Productos de ejemplo. Lo que dice cada uno lo escribe la app (`expiryLabel`).
const DUE = [
  { icon: "zanahoria", name: "Zanahorias", text: "1 kg" },
  {
    icon: "carne",
    name: "Filetes de ternera",
    text: expiryLabel(3),
    tone: "soon",
    className: "font-semibold text-warning",
  },
  {
    icon: "salmon",
    name: "Salmón fresco",
    text: expiryLabel(-1),
    tone: "expired",
    className: "font-semibold text-destructive",
  },
] as const;

const SHARED = [
  { icon: "platano", name: "Plátanos", taken: true },
  { icon: "yogur", name: "Yogures", taken: false },
  { icon: "queso", name: "Queso", taken: false },
];

const INGREDIENTS = [
  { icon: "patata", name: "Patatas", atHome: true },
  { icon: "huevo", name: "Huevos", atHome: true },
  { icon: "cebolla", name: "Cebolla", atHome: false },
];

function Title({ children }: { children: React.ReactNode }) {
  return (
    <h3 className="font-heading text-2xl leading-tight font-bold tracking-[-0.015em] text-balance">
      {children}
    </h3>
  );
}

/** El trozo de lista que se ve en un móvil. El segundo se entera un momento después. */
function Phone({ late = false }: { late?: boolean }) {
  return (
    <ul className="flex flex-col gap-1.5 rounded-xl border-2 border-on-jar/35 p-3 lg:gap-3 xl:p-5">
      {SHARED.map(({ icon, name, taken }) => (
        <li key={icon} className="flex items-center gap-2.5 xl:gap-3">
          <NivelIcon
            id={icon}
            level={taken ? 1 : 0}
            size={52}
            className={cn("size-9 lg:size-12 xl:size-13", late && "delay-600")}
          />
          <span
            className={cn(
              "text-sm font-medium lg:text-base xl:text-lg",
              taken && "line-through opacity-75",
            )}
          >
            {name}
          </span>
        </li>
      ))}
    </ul>
  );
}

/**
 * Lo que hace la app, enseñado con sus propios dibujos. Son ejemplos y van fuera del
 * lector de pantalla: lo que cuentan ya está en el texto de al lado.
 */
export function LandingFeatures() {
  return (
    <section className="w-full pb-16 md:pb-24">
      <PageContainer className="px-4 sm:px-6">
        <SectionTitle>Todo lo de casa, en una sola app</SectionTitle>

        {/* `grid-cols-1` no sobra: sin él la columna mide lo que su fila más larga, y
            en un móvil de 360 px la página se movía de lado. */}
        <div className="mt-10 grid grid-cols-1 gap-4 md:mt-14 md:grid-cols-2 md:gap-6">
          <FillOnView className="grid gap-7 rounded-xl bg-card p-6 md:col-span-2 lg:grid-cols-[5fr_7fr] lg:items-center lg:gap-12 lg:p-10">
            <div>
              <Title>Cuánto queda, de un vistazo</Title>
              <p className="mt-2 max-w-[44ch] text-pretty text-muted-foreground lg:text-lg">
                El dibujo de cada producto baja cuando lo gastas y sube cuando lo
                vuelves a comprar.
              </p>
            </div>
            <ul aria-hidden className="grid grid-cols-5">
              {LEFT.map(({ label, level }) => (
                <li key={label} className="text-center">
                  <div className="flex justify-center border-b-4 border-ink">
                    <StandingIcon
                      id="aceite"
                      level={level}
                      size={112}
                      className="size-15 sm:size-24 lg:size-28"
                    />
                  </div>
                  <span className="mt-2.5 block text-sm font-medium tabular-nums sm:text-base">
                    {label}
                  </span>
                </li>
              ))}
            </ul>
          </FillOnView>

          <FillOnView className="flex flex-col rounded-xl bg-card p-6 lg:p-10">
            <Title>Caducidades a la vista</Title>
            <p className="mt-2 text-pretty text-muted-foreground lg:text-lg">
              El dibujo cambia de color cuando algo va justo de fecha, antes de que se
              tire.
            </p>
            <ul
              aria-hidden
              className="mt-6 flex grow flex-col justify-end gap-4 lg:mt-8 lg:gap-3"
            >
              {DUE.map(({ icon, name, text, ...look }) => (
                <li key={icon} className="flex items-center gap-4 lg:gap-5">
                  <NivelIcon
                    id={icon}
                    size={72}
                    tone={"tone" in look ? look.tone : undefined}
                    className="size-14 lg:size-18"
                  />
                  <span className="flex min-w-0 grow flex-col leading-snug xl:flex-row xl:items-baseline xl:justify-between xl:gap-4">
                    <span className="font-semibold lg:text-lg">{name}</span>
                    <span
                      className={cn(
                        "text-sm lg:text-base",
                        "className" in look ? look.className : "text-muted-foreground",
                      )}
                    >
                      {text}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          </FillOnView>

          <FillOnView className="drawings-on-jar flex flex-col rounded-xl bg-jar p-6 text-on-jar lg:p-10">
            <Title>Lista compartida en tiempo real</Title>
            <p className="mt-2 text-pretty lg:text-lg">
              Lo que apunta uno lo ve toda la casa, al momento.
            </p>
            <div
              aria-hidden
              className="mt-6 grid grow grid-cols-2 content-end gap-3 lg:gap-5"
            >
              <Phone />
              <Phone late />
            </div>
          </FillOnView>

          <FillOnView className="grid gap-7 rounded-xl bg-secondary p-6 md:col-span-2 lg:grid-cols-[5fr_7fr] lg:items-center lg:gap-12 lg:p-10">
            <div>
              <Title>Del menú semanal a la lista</Title>
              <p className="mt-2 max-w-[44ch] text-pretty text-muted-foreground lg:text-lg">
                Planifica la semana y añade sus ingredientes a la lista en un toque.
              </p>
            </div>
            <div aria-hidden className="flex flex-col gap-5 sm:flex-row sm:items-center">
              <div className="flex items-center gap-4 sm:w-40 sm:flex-col sm:gap-2 sm:text-center">
                <NivelIcon id="tortilla" size={104} className="size-20 sm:size-26" />
                <span className="font-semibold">Tortilla de patatas</span>
              </div>
              <ArrowDown className="ml-7 size-6 shrink-0 sm:ml-0 sm:-rotate-90" />
              <ul className="grid grow grid-cols-3 text-center">
                {INGREDIENTS.map(({ icon, name, atHome }) => (
                  <li key={icon} className="flex flex-col items-center">
                    <NivelIcon
                      id={icon}
                      level={atHome ? 1 : 0}
                      size={72}
                      className="size-16 sm:size-18"
                    />
                    <span className="mt-1.5 font-semibold">{name}</span>
                    <span className="text-sm text-muted-foreground">
                      {atHome ? "En casa" : "A la lista"}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          </FillOnView>

          <div className="pt-4 md:pt-6">
            <h3 className="font-heading text-lg font-semibold">Tickets leídos por IA</h3>
            <p className="mt-1 max-w-[44ch] text-pretty text-muted-foreground">
              Foto o PDF: los productos, cantidades y precios se apuntan solos.
            </p>
          </div>
          <div className="pt-2 md:pt-6">
            <h3 className="font-heading text-lg font-semibold">Instálala como app</h3>
            <p className="mt-1 max-w-[44ch] text-pretty text-muted-foreground">
              En tu móvil, con avisos de caducidad. Sin pasar por ninguna tienda de
              apps.
            </p>
          </div>
        </div>
      </PageContainer>
    </section>
  );
}
