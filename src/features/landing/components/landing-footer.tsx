import Link from "next/link";

import { NivelLogo } from "@/components/layout/nivel-logo";
import { PageContainer } from "@/components/layout/page-container";
import { isSignUpOpen } from "@/lib/sign-up";

const FOOTER_LINK =
  "inline-flex min-h-11 items-center rounded-sm text-muted-foreground transition-colors outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring";

export async function LandingFooter() {
  const signUpOpen = await isSignUpOpen();
  const year = new Date().getFullYear();

  return (
    <footer className="w-full py-12">
      <PageContainer className="px-4 sm:px-6">
        <div className="flex flex-col gap-6 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <NivelLogo className="h-8 w-auto text-ink" />
            <p className="text-sm text-muted-foreground">Compra lo justo, ahorra más.</p>
          </div>

          {/*
            Cada enlace mide 44 px de alto aunque se vea como texto: sin eso
            eran unos 20 px, y en el móvil cuatro enlaces tan juntos se tocan
            unos por otros. El alto va en el enlace y no en la fila, para que al
            partirse en dos líneas cada una siga siendo un blanco completo; por
            eso el hueco vertical es cero (el propio alto ya separa).
          */}
          <nav
            aria-label="Enlaces del pie"
            className="-my-3 flex flex-wrap items-center gap-x-5 text-sm"
          >
            <Link
              href="/privacidad"
              className={FOOTER_LINK}
            >
              Privacidad
            </Link>
            <Link
              href="/terminos"
              className={FOOTER_LINK}
            >
              Términos
            </Link>
            <Link
              href="/sign-in"
              className={FOOTER_LINK}
            >
              Iniciar sesión
            </Link>
            {signUpOpen ? (
              <Link
                href="/sign-up"
                className={FOOTER_LINK}
              >
                Crear cuenta gratis
              </Link>
            ) : null}
          </nav>
        </div>

        <p className="mt-6 text-xs text-muted-foreground">
          © {year} Jorge Molina Fuster
        </p>
      </PageContainer>
    </footer>
  );
}
