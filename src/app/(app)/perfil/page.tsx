import type { Metadata } from "next";
import Link from "next/link";
import { Settings } from "lucide-react";

import { Button } from "@/components/ui/button";
import { PageContainer } from "@/components/layout/page-container";
import { PageHeader } from "@/components/layout/page-header";
import { InstallCard } from "@/features/push/components/install-card";
import { ProfileDashboard } from "@/features/profile/components/profile-dashboard";
import { ProfileEditor } from "@/features/profile/components/profile-editor";
import { getProfileOverview } from "@/features/profile/queries";
import { HouseholdSwitcherInline } from "@/features/household/components/household-switcher";
import { getCurrentUser, getSessionUserClaims } from "@/lib/current-user";
import {
  getCurrentHousehold,
  getHouseholdMembers,
  getUserHouseholds,
} from "@/features/household/queries";

export const metadata: Metadata = { title: "Perfil" };

/**
 * Perfil: la entrada por tu identidad al marcador del hogar. Se llega desde la
 * barra lateral en escritorio y, en el móvil, desde la cabecera de Hoy: abajo caben
 * cinco y esto no se mira a diario. Ajustes cuelga del engranaje, que se visita dos
 * veces al mes.
 *
 * La cabecera enmarca "tú + tu hogar" a propósito: las mecánicas son
 * cooperativas, nunca individuales, así que el título es tu nombre pero lo que
 * se mide debajo es del hogar entero.
 *
 * Sus dos piezas son accionables, y las dos son atajos a algo que antes solo
 * estaba en Ajustes: el avatar abre la edición de foto y nombre, y la línea del
 * hogar abre el cambio de hogar (en móvil no había ninguna otra vía, porque el
 * desplegable de hogares vive en el header de escritorio).
 */
export default async function PerfilPage() {
  // El hogar ya lo resolvió el layout (va en `cache()`): esperarlo aquí es
  // gratis, y así los miembros salen en la misma tanda que el resto en vez de
  // esperar detrás de la llamada a Clerk y del marcador del mes.
  const household = await getCurrentHousehold();
  // Nombre y foto salen del token de sesión, sin llamar a Clerk (~150 ms en cada
  // carga, ver `getSessionUserClaims`). Solo se le pregunta si el token no los
  // trae: sin los claims configurados, o sin saber si hay foto.
  const claims = await getSessionUserClaims();
  const [user, households, overview, members] = await Promise.all([
    claims?.hasImage != null ? null : getCurrentUser(),
    getUserHouseholds(),
    getProfileOverview(),
    household ? getHouseholdMembers(household.id) : [],
  ]);

  // El nombre del hogar manda sobre el de Clerk: es el que ven tus convivientes
  // (firma los movimientos del inventario) y el único que se puede editar aquí,
  // así que enseñar otro en el título haría que "cambiar el nombre" pareciera no
  // haber funcionado.
  const memberName =
    members.find((m) => m.isCurrentUser)?.displayName ?? null;
  const accountName = user
    ? (user.firstName ?? user.fullName)
    : (claims?.firstName ?? claims?.fullName ?? null);
  // El correo no va en el token: solo hace falta, y solo entonces se pide a
  // Clerk, si no hay nombre ni en el hogar ni en la cuenta.
  const email =
    memberName || accountName
      ? null
      : ((user ?? (await getCurrentUser()))?.primaryEmailAddress
          ?.emailAddress ?? null);
  const displayName = memberName ?? accountName ?? email ?? "Tu cuenta";
  const imageUrl = user
    ? user.hasImage
      ? user.imageUrl
      : null
    : claims?.hasImage
      ? claims.imageUrl
      : null;

  const householdLabel = household?.name ?? null;

  return (
    <PageContainer>
      <PageHeader
        backHref="/hoy"
        backLabel="Hoy"
        backClassName="md:hidden"
        title={displayName}
        avatar={
          <ProfileEditor
            displayName={displayName}
            currentName={memberName}
            initialImageUrl={imageUrl}
            householdName={household?.name ?? null}
          />
        }
        description={
          household && householdLabel ? (
            <HouseholdSwitcherInline
              households={households.map((h) => ({
                id: h.id,
                name: h.name,
                role: h.role,
              }))}
              activeId={household.id}
              label={householdLabel}
            />
          ) : undefined
        }
        action={
          <Button asChild variant="outline" size="icon" aria-label="Ajustes">
            <Link href="/ajustes">
              <Settings aria-hidden />
            </Link>
          </Button>
        }
      />

      <div className="flex flex-col gap-4">
        {/* Solo se renderiza si la app se puede instalar aquí. Vive en Perfil y
            ya no en Ajustes: es la acción de mayor valor para quien todavía usa
            la web, y esta pantalla se visita mucho más. */}
        <InstallCard />
        {overview ? <ProfileDashboard data={overview} /> : null}
      </div>
    </PageContainer>
  );
}
