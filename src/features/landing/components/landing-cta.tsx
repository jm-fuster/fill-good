import Link from "next/link";

import { Button } from "@/components/ui/button";
import { PageContainer } from "@/components/layout/page-container";
import { WaitlistButton } from "@/components/layout/waitlist-button";
import { StartListButton } from "@/features/local-list/components/start-list-button";
import { isSignUpOpen } from "@/lib/sign-up";
import { JarMarks } from "./jar-marks";

/** Sobre el líquido manda la berenjena, en los dos temas. */
const CTA = {
  size: "lg",
  className:
    "w-full bg-jar text-on-jar hover:bg-on-liquid focus-visible:border-transparent focus-visible:ring-jar/60 sm:w-auto sm:px-7",
} as const;

/** La acción de debajo, sobre el mismo color. */
const SECOND = {
  variant: "link",
  className:
    "px-0 text-on-liquid underline focus-visible:border-transparent focus-visible:ring-jar/60",
} as const;

/**
 * Cierre de la página: la jarra de la primera pantalla, ya llena. El CTA repite el
 * label exacto de la nav y el hero (una intención, un label), que es crear la cuenta o,
 * con el registro cerrado, empezar la lista.
 */
export async function LandingCta() {
  const signUpOpen = await isSignUpOpen();
  return (
    <section className="relative w-full overflow-hidden rounded-b-[40px] bg-liquid text-on-liquid lg:rounded-b-[72px]">
      <JarMarks total={6} />
      <PageContainer className="px-4 py-14 sm:px-6 md:py-24">
        <h2 className="font-heading text-[clamp(2.75rem,13vw,6rem)] leading-[0.98] font-extrabold tracking-[-0.035em]">
          <span className="block">Empieza hoy</span>{" "}
          <span className="block">{signUpOpen ? "con tu casa" : "por la lista"}</span>
        </h2>
        <p className="mt-5 max-w-[44ch] text-lg text-pretty md:text-xl">
          {signUpOpen
            ? "Crea tu hogar, invita a los tuyos y comprad con cabeza."
            : "Apunta lo que falta en casa y llévatelo al súper en el móvil, sin registrarte."}
        </p>
        <div className="mt-7 flex flex-col items-start gap-2 md:mt-9">
          {signUpOpen ? (
            <>
              <Button asChild {...CTA}>
                <Link href="/sign-up">Crear cuenta gratis</Link>
              </Button>
              <Button asChild {...SECOND}>
                <Link href="/lista-sin-cuenta">Empezar por la lista, sin cuenta</Link>
              </Button>
            </>
          ) : (
            <>
              <StartListButton {...CTA} />
              <p className="mt-3 max-w-[52ch] text-sm text-pretty">
                Para compartirla con tu casa y usar el resto de la app hace falta una
                cuenta, y por ahora no se pueden crear cuentas nuevas.
              </p>
              <WaitlistButton {...SECOND} />
            </>
          )}
        </div>
      </PageContainer>
    </section>
  );
}
