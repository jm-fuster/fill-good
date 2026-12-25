import { type ReactNode } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";

import { BrandLockup } from "./brand-lockup";

/**
 * Marco de las páginas de Clerk (`/sign-in`, `/sign-up` y `/lista-de-espera`). Da
 * presencia de marca (logo + wordmark) sobre su widget y un enlace "Volver" a la
 * landing pública. El widget en sí ya hereda el tema shadcn del ClerkProvider.
 */
export function AuthShell({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-svh flex-col px-4 py-6">
      <div className="mx-auto w-full max-w-6xl">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 rounded-lg py-1.5 pr-2 text-sm text-muted-foreground transition-colors hover:text-foreground"
        >
          <ArrowLeft aria-hidden className="size-4" />
          Volver
        </Link>
      </div>

      <div className="flex flex-1 flex-col items-center justify-center gap-8 py-8">
        <BrandLockup />
        {children}
      </div>
    </div>
  );
}
