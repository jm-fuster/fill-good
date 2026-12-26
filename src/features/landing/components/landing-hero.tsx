import Link from "next/link";

import { NivelIcon } from "@/components/nivel-icon";
import { PageContainer } from "@/components/layout/page-container";
import { WaitlistButton } from "@/components/layout/waitlist-button";
import { Button } from "@/components/ui/button";
import { StartListButton } from "@/features/local-list/components/start-list-button";
import { isSignUpOpen } from "@/lib/sign-up";
import { cn } from "@/lib/utils";
import { HeroJar } from "./hero-jar";

// Seis de los que mejor se reconocen y más hueco tienen que llenar, con los dos que ya
// están cogidos en diagonal.
const PRODUCTS = [
  { id: "leche", name: "Leche", taken: true },
  { id: "tomate", name: "Tomates" },
  { id: "huevo", name: "Huevos" },
  { id: "aceite", name: "Aceite" },
  { id: "pan", name: "Pan", taken: true },
  { id: "cafe", name: "Café" },
];

/** La acción que va junto a la de la lista. */
const SECOND = { size: "lg", variant: "outline" } as const;

/**
 * El foco se ve sobre la jarra y sobre el líquido: blanco por dentro y berenjena por
 * fuera, que con un solo color se perdía en uno de los dos.
 */
const FOCUS =
  "focus-visible:border-transparent focus-visible:ring-3 focus-visible:ring-on-jar focus-visible:outline-3 focus-visible:outline-offset-3 focus-visible:outline-jar focus-visible:outline-solid";

/**
 * El texto de la primera pantalla. Se pinta dos veces, fuera del líquido y dentro
 * (`HeroJar`), así que lo único que puede cambiar de una a otra es el color.
 */
async function HeroCopy({ wet = false }: { wet?: boolean }) {
  const signUpOpen = await isSignUpOpen();
  const Title = wet ? "p" : "h1";
  // Dentro del líquido el ratón pasa a través, y los botones que se tocan son los de
  // debajo. Se enteran de que está encima preguntando por ellos.
  const first = wet
    ? "bg-jar text-on-jar group-has-[[href='/lista-sin-cuenta']:hover]/jar:bg-on-liquid"
    : cn("bg-liquid text-on-liquid hover:bg-liquid/85", FOCUS);
  const second = cn(
    "bg-transparent dark:bg-transparent",
    wet
      ? "border-on-liquid/45 text-on-liquid dark:border-on-liquid/45"
      : cn(
          "border-on-jar/45 text-on-jar hover:bg-on-jar/12 hover:text-on-jar dark:border-on-jar/45 dark:hover:bg-on-jar/12",
          FOCUS,
        ),
  );

  return (
    <PageContainer className="px-4 pt-7 pb-6 sm:px-6 md:pt-12 lg:pt-14 lg:pb-22 xl:pb-28">
      <Title className="font-heading text-[clamp(2.75rem,14.4vw,6rem)] leading-[0.98] font-extrabold tracking-[-0.035em] lg:max-w-[6.2em] lg:text-[clamp(4.75rem,7.5vw,6rem)]">
        <span className="block">Compra lo&nbsp;justo,</span>{" "}
        <span className="block">ahorra más</span>
      </Title>
      <div className="lg:w-[34rem]">
        <p className="mt-5 max-w-[40ch] text-lg text-pretty md:text-xl">
          La despensa, la lista de la compra y los precios de tu súper,
          compartidos con toda tu casa.
        </p>
        <div className="mt-6 flex flex-col gap-3 md:mt-8 md:flex-row md:flex-wrap">
          <StartListButton className={cn("md:px-7", first)} />
          {signUpOpen ? (
            <Button asChild {...SECOND} className={second}>
              <Link href="/sign-up">Crear cuenta gratis</Link>
            </Button>
          ) : (
            <WaitlistButton {...SECOND} className={second} />
          )}
        </div>
        <p className="mt-3 text-sm text-pretty">
          Para la lista no hace falta cuenta: se guarda en este dispositivo.
        </p>
      </div>
    </PageContainer>
  );
}

export function LandingHero() {
  return (
    <HeroJar
      dry={<HeroCopy />}
      wet={<HeroCopy wet />}
      products={PRODUCTS.map(({ id, ...product }) => ({
        ...product,
        icon: (
          <NivelIcon
            id={id}
            level={0}
            size={104}
            className="size-16 sm:size-20 lg:size-26"
          />
        ),
      }))}
    />
  );
}
