import { type ReactNode } from "react";

import { BrandLockup } from "./brand-lockup";
import { BackLink } from "./page-header";

/**
 * Marco de las páginas de Clerk (`/sign-in`, `/sign-up` y `/lista-de-espera`). Da
 * presencia de marca (el nombre) sobre su widget y un enlace "Volver" a la
 * landing pública. El widget en sí ya hereda el tema shadcn del ClerkProvider.
 */
export function AuthShell({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-svh flex-col px-4 py-6">
      <div className="mx-auto w-full max-w-6xl">
        <BackLink href="/" />
      </div>

      <div className="flex flex-1 flex-col items-center justify-center gap-8 py-8">
        <BrandLockup />
        {children}
      </div>
    </div>
  );
}
