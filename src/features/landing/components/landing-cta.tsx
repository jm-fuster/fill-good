import Link from "next/link";

import { Button } from "@/components/ui/button";
import { PageContainer } from "@/components/layout/page-container";
import { StartListButton } from "@/features/local-list/components/start-list-button";
import { hasWaitlist, isSignUpOpen } from "@/lib/sign-up";
import { Reveal } from "./reveal";

/** `secondary` es la variante que contrasta sobre el primario en claro y oscuro. */
const CTA = {
  size: "lg",
  variant: "secondary",
  className: "w-full active:scale-[0.98] sm:w-auto",
} as const;

/** La acción de debajo, sobre el mismo color. */
const SECOND = {
  variant: "link",
  className: "text-primary-foreground underline",
} as const;

/**
 * Cierre de la página: la única banda de color saturado (`bg-primary`). El CTA repite
 * el label exacto de la nav y el hero (una intención, un label), que es crear la
 * cuenta o, con el registro cerrado, empezar la lista.
 */
export async function LandingCta() {
  const signUpOpen = await isSignUpOpen();
  const waitlist = await hasWaitlist();
  return (
    <section className="w-full bg-primary py-16 text-primary-foreground md:py-24">
      <PageContainer className="px-4 sm:px-6">
        <Reveal className="mx-auto max-w-2xl text-center">
          <h2 className="font-heading text-3xl font-semibold tracking-tight text-balance md:text-4xl">
            {signUpOpen ? "Empieza hoy con tu casa" : "Empieza hoy por la lista"}
          </h2>
          <p className="mt-4 text-lg text-pretty text-primary-foreground/90">
            {signUpOpen
              ? "Crea tu hogar, invita a los tuyos y comprad con cabeza."
              : "Apunta lo que falta en casa y llévatelo al súper en el móvil, sin registrarte."}
          </p>
          <div className="mt-8 flex flex-col items-center gap-2">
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
                <p className="mt-2 text-sm text-balance">
                  Para compartirla y usar el resto de la app hace falta una cuenta, y
                  por ahora no se pueden crear cuentas nuevas.
                </p>
                {waitlist ? (
                  <Button asChild {...SECOND}>
                    <Link href="/lista-de-espera">
                      Avísame cuando se abra el registro
                    </Link>
                  </Button>
                ) : null}
              </>
            )}
          </div>
        </Reveal>
      </PageContainer>
    </section>
  );
}
