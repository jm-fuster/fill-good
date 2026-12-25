import type { ComponentProps } from "react";
import Link from "next/link";

import { Button } from "@/components/ui/button";
import { hasWaitlist } from "@/lib/sign-up";
import { cn } from "@/lib/utils";

/**
 * Dejar el correo para cuando se puedan crear cuentas. Va donde iría crear la cuenta, y
 * no pinta nada si en el panel de Clerk no está puesta la lista de espera.
 *
 * El texto es largo: en un móvil estrecho, o con la letra grande, pasa a dos líneas en
 * vez de salirse del botón.
 */
export async function WaitlistButton({
  className,
  ...props
}: Pick<ComponentProps<typeof Button>, "size" | "variant" | "className">) {
  if (!(await hasWaitlist())) return null;
  return (
    <Button
      asChild
      className={cn("h-auto min-h-12 py-2 text-center text-balance whitespace-normal", className)}
      {...props}
    >
      <Link href="/lista-de-espera">Avísame cuando se abra el registro</Link>
    </Button>
  );
}
