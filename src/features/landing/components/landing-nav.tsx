import Link from "next/link";

import { Button } from "@/components/ui/button";
import { NivelLogo } from "@/components/layout/nivel-logo";
import { PageContainer } from "@/components/layout/page-container";
import { StartListButton } from "@/features/local-list/components/start-list-button";
import { accountUrl } from "@/lib/account-url";
import { isSignUpOpen } from "@/lib/sign-up";

/** El botón lleno, que sobre la jarra es el del líquido. */
const FULL = "hidden bg-liquid text-on-liquid hover:bg-liquid/85 sm:inline-flex";

/**
 * Cabecera fija de la landing. Una sola línea siempre; sin menú hamburguesa
 * (no hay más navegación que entrar / registrarse). En móvil solo se muestra
 * "Iniciar sesión"; el CTA primario vive en el hero, a un pulgar de distancia. Con el
 * registro cerrado, el CTA es la lista.
 *
 * Es del color de la jarra y no lleva borde: en la portada, que empieza por ella, son
 * una sola pieza. Las páginas que la montan ponen el mismo en la barra del navegador
 * (`themeColor`).
 *
 * @param back En una página que ya hace algo (la lista sin cuenta): adónde se va
 *   después de entrar. Ahí la acción principal es la suya, y la cuenta va en segundo
 *   plano.
 */
export async function LandingNav({ back }: { back?: string }) {
  const signUpOpen = await isSignUpOpen();
  return (
    <header className="sticky top-0 z-40 w-full bg-jar text-on-jar print:static">
      <PageContainer className="flex h-16 items-center justify-between px-4 sm:px-6">
        {/*
          La marca es la vuelta al inicio. Esta cabecera la comparten las
          legales, y ahí era la única salida sin el botón del navegador: a
          /privacidad se llega también desde Ajustes › Acerca de. `/` ya decide
          el destino (la app con sesión, la landing sin ella).
        */}
        <Link
          href="/"
          className="-ml-1.5 flex min-h-11 items-center rounded-lg px-1.5 outline-none focus-visible:ring-3 focus-visible:ring-liquid"
        >
          <NivelLogo className="h-8 w-auto" />
        </Link>

        <nav aria-label="Accesos" className="flex items-center gap-2">
          <Button
            asChild
            variant="ghost"
            className="hover:bg-on-jar/12 hover:text-on-jar focus-visible:ring-liquid"
          >
            {back ? (
              <a href={accountUrl("/sign-in", back)}>Iniciar sesión</a>
            ) : (
              <Link href="/sign-in">Iniciar sesión</Link>
            )}
          </Button>
          {signUpOpen ? (
            <Button
              asChild
              variant={back ? "outline" : "default"}
              className={
                back
                  ? "hidden border-on-jar/45 bg-transparent text-on-jar hover:bg-on-jar/12 hover:text-on-jar sm:inline-flex"
                  : FULL
              }
            >
              {back ? (
                <a href={accountUrl("/sign-up", back)}>Crear cuenta gratis</a>
              ) : (
                <Link href="/sign-up">Crear cuenta gratis</Link>
              )}
            </Button>
          ) : null}
          {!signUpOpen && !back ? (
            <StartListButton size="default" className={FULL} />
          ) : null}
        </nav>
      </PageContainer>
    </header>
  );
}
