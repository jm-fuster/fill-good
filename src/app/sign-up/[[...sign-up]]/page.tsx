import Link from "next/link";
import { SignUp } from "@clerk/nextjs";

import { AuthLegalNotice } from "@/components/layout/auth-legal-notice";
import { AuthShell } from "@/components/layout/auth-shell";

export default function SignUpPage() {
  return (
    <AuthShell>
      <div className="flex flex-col items-center gap-4">
        {/* Ocultamos el logo propio del widget de Clerk: la marca ya la pone
            AuthShell arriba (logo + wordmark), como en la landing. */}
        <SignUp appearance={{ elements: { logoBox: "hidden!" } }} />
        <AuthLegalNotice action="crear" />
        <p className="max-w-sm text-center text-sm text-pretty text-muted-foreground">
          Para la lista de la compra no hace falta cuenta.{" "}
          <Link
            href="/lista-sin-cuenta"
            className="underline underline-offset-2 hover:text-foreground"
          >
            Empezar sin ella
          </Link>
        </p>
      </div>
    </AuthShell>
  );
}
