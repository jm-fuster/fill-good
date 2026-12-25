import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { AuthLegalNotice } from "@/components/layout/auth-legal-notice";
import { AuthNoAccount } from "@/components/layout/auth-no-account";
import { AuthShell } from "@/components/layout/auth-shell";
import { AuthWaitlistCard } from "@/components/layout/auth-waitlist-card";
import { signUpMode } from "@/lib/sign-up";

export const metadata: Metadata = { title: "Lista de espera" };

/**
 * Dejar el correo para cuando se puedan crear cuentas. Clerk ya tiene una página para
 * esto, pero está solo en inglés y no se puede traducir. A esta llegan la portada y los
 * enlaces de sus tarjetas de entrar y de crear la cuenta (`waitlistUrl`, en el layout
 * raíz).
 *
 * Sin lista de espera manda a crear la cuenta. Si no se sabe se queda aquí: allí, con el
 * registro cerrado, el botón de Clerk vuelve a esta página.
 */
export default async function WaitlistPage() {
  const mode = await signUpMode();
  if (mode && mode !== "waitlist") redirect("/sign-up");
  return (
    <AuthShell>
      <div className="flex flex-col items-center gap-4">
        <AuthWaitlistCard />
        <AuthLegalNotice action="esperar" />
        <AuthNoAccount />
      </div>
    </AuthShell>
  );
}
