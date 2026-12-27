import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { inviteNote } from "@/features/household/components/invite-note";
import { WelcomeShare } from "@/features/household/components/welcome-share";
import { getMyInvitePath } from "@/features/household/invite-preview";
import {
  getCurrentHousehold,
  getUserHouseholds,
} from "@/features/household/queries";
import { MoveLocalList } from "@/features/local-list/components/move-local-list";
import { getActiveList } from "@/features/shopping-list/queries";

export const metadata: Metadata = { title: "Tu hogar está listo" };
export const dynamic = "force-dynamic";

/**
 * Adonde lleva crear un hogar, en vez de al inventario. De los seis hogares
 * reales de la foto de uso del 28-sep, la mitad se fue el primer día con la
 * despensa recién sembrada y sin tocar la lista, y los dos únicos que siguen son
 * los dos que invitaron a alguien. La pantalla pregunta si hay alguien con
 * quien compartir la compra y, conteste lo que conteste, termina en Hoy, que
 * dice por dónde empezar. Hasta dic-2026 terminaba en la lista, y a quien no
 * traía nada apuntado le salía vacía.
 *
 * A pantalla completa y fuera del shell, como `/onboarding`: es el final del
 * alta, no una página de la app. Unirse a un hogar no pasa por aquí, porque
 * quien se une ya comparte la compra con alguien.
 */
export default async function BienvenidaPage() {
  const household = await getCurrentHousehold();
  if (!household) redirect("/onboarding");
  const [invitePath, households, list, note] = await Promise.all([
    getMyInvitePath(household.inviteCode),
    getUserHouseholds(),
    getActiveList(),
    inviteNote(),
  ]);

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center px-6 py-10 break-words">
      <div className="mb-8 text-center">
        <h1 className="font-heading text-2xl font-semibold tracking-tight text-balance">
          ¿Compartes la compra con alguien?
        </h1>
        <p className="mt-2 text-sm text-muted-foreground text-pretty">
          «{household.name}» ya está creado. Si hacéis la compra entre varios,
          la lista se ve y se actualiza en el móvil de cada uno.
        </p>
      </div>
      {/* Lo apuntado antes de tener cuenta. Con otro hogar de antes ya no está
          claro de cuál es: ahí lo ofrece la lista (`LocalListOffer`). */}
      {list && households.length === 1 ? (
        <MoveLocalList listId={list.id} />
      ) : null}
      <WelcomeShare
        householdName={household.name}
        invitePath={invitePath}
        inviteNote={note}
      />
    </main>
  );
}
