import Link from "next/link";

import { Button } from "@/components/ui/button";
import { PageContainer } from "@/components/layout/page-container";
import { StartListButton } from "@/features/local-list/components/start-list-button";
import { accountUrl } from "@/lib/account-url";
import { isSignUpOpen } from "@/lib/sign-up";

/**
 * Cabecera fija de la landing. Una sola línea siempre; sin menú hamburguesa
 * (no hay más navegación que entrar / registrarse). En móvil solo se muestra
 * "Iniciar sesión"; el CTA primario vive en el hero, a un pulgar de distancia. Con el
 * registro cerrado, el CTA es la lista.
 *
 * @param back En una página que ya hace algo (la lista sin cuenta): adónde se va
 *   después de entrar. Ahí la acción principal es la suya, y la cuenta va en segundo
 *   plano.
 */
export async function LandingNav({ back }: { back?: string }) {
  const signUpOpen = await isSignUpOpen();
  return (
    <header className="sticky top-0 z-40 w-full border-b border-border bg-background/85 backdrop-blur">
      <PageContainer className="flex h-16 items-center justify-between px-4 sm:px-6">
        {/*
          La marca es la vuelta al inicio. Esta cabecera la comparten las
          legales, y ahí era la única salida sin el botón del navegador: a
          /privacidad se llega también desde Ajustes › Acerca de. `/` ya decide
          el destino (la app con sesión, la landing sin ella).
        */}
        <Link
          href="/"
          className="-ml-1 flex min-h-11 items-center gap-2 rounded-lg px-1 outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          {/* eslint-disable-next-line @next/next/no-img-element -- marca estática SVG local */}
          <img
            src="/brand/fillgood-logo.svg"
            alt=""
            width={32}
            height={32}
            className="size-8 shrink-0 rounded-md"
            aria-hidden
          />
          <span className="font-heading text-lg font-semibold tracking-tight">
            Fill Good
          </span>
        </Link>

        <nav aria-label="Accesos" className="flex items-center gap-2">
          <Button asChild variant="ghost">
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
              className="hidden sm:inline-flex"
            >
              {back ? (
                <a href={accountUrl("/sign-up", back)}>Crear cuenta gratis</a>
              ) : (
                <Link href="/sign-up">Crear cuenta gratis</Link>
              )}
            </Button>
          ) : null}
          {!signUpOpen && !back ? (
            <StartListButton size="default" className="hidden sm:inline-flex" />
          ) : null}
        </nav>
      </PageContainer>
    </header>
  );
}
