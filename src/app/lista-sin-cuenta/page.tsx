import type { Metadata, Viewport } from "next";
import Link from "next/link";

import { PageContainer } from "@/components/layout/page-container";
import { ProductIconSpriteWarmup } from "@/components/product-icon-sprite-warmup";
import { LandingNav } from "@/features/landing/components/landing-nav";
import { LocalListView } from "@/features/local-list/components/local-list-view";
import { JAR } from "@/lib/look";
import { isSignUpOpen } from "@/lib/sign-up";

export const metadata: Metadata = {
  title: "Lista de la compra sin cuenta",
  description:
    "Apunta lo que necesitas, la lista se ordena sola por pasillos y la mandas por WhatsApp a quien vaya al súper. Gratis, sin registrarte y también sin conexión.",
};

export const viewport: Viewport = { themeColor: JAR };

const LEGAL_LINK =
  "inline-flex min-h-11 items-center rounded-sm hover:text-foreground";

/**
 * Es pública (`proxy.ts`) y no depende de nada de quien la abre: el servidor manda la
 * misma a todo el mundo y la lista la pone el navegador. Por eso el service worker la
 * guarda al instalarse (`serwist.config.js`) y se abre sin cobertura.
 */
export default async function ListaSinCuentaPage() {
  const signUpOpen = await isSignUpOpen();
  return (
    <>
      <LandingNav back="/lista" />
      {/* El hueco del final es para «Finalizar compra», que en móvil va fija abajo:
          sin él tapaba los enlaces legales. */}
      <main className="flex-1 pt-4 pb-28 md:pt-8 md:pb-6">
        <PageContainer className="px-4 md:px-6">
          <LocalListView signUpOpen={signUpOpen} />
          <nav
            aria-label="Textos legales"
            className="mt-4 flex gap-5 text-sm text-muted-foreground print:hidden"
          >
            <Link href="/privacidad" className={LEGAL_LINK}>
              Privacidad
            </Link>
            <Link href="/terminos" className={LEGAL_LINK}>
              Términos
            </Link>
          </nav>
        </PageContainer>
      </main>
      <ProductIconSpriteWarmup />
    </>
  );
}
