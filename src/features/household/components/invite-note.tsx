import type { ReactNode } from "react";
import { Info } from "lucide-react";

import { hasWaitlist, isSignUpOpen } from "@/lib/sign-up";

/**
 * Lo que tiene que saber quien invita con el registro cerrado, antes de mandar el enlace:
 * que a quien no tenga cuenta no le sirve para unirse. Si no, se entera por esa persona.
 *
 * Es una función y no un componente para que la página la espere con el resto de sus
 * datos. Las dos pantallas que invitan son de cliente, y el modo de registro solo lo sabe
 * el servidor.
 */
export async function inviteNote(): Promise<ReactNode> {
  if (await isSignUpOpen()) return null;
  return (
    <p className="flex items-start gap-2 rounded-lg bg-muted p-3 text-sm text-pretty text-muted-foreground">
      <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
      <span>
        Por ahora no se pueden crear cuentas nuevas, así que solo podrá unirse quien ya
        tenga una.
        {(await hasWaitlist())
          ? " Quien no la tenga podrá dejar su correo para que le avisemos."
          : null}
      </span>
    </p>
  );
}
