import type { Metadata } from "next";
import Link from "next/link";
import { format, parseISO } from "date-fns";
import { es } from "date-fns/locale";
import { CircleUser } from "lucide-react";

import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { PageContainer } from "@/components/layout/page-container";
import { PageHeader } from "@/components/layout/page-header";
import { TodayView } from "@/features/today/components/today-view";
import { getToday } from "@/features/today/queries";
import { getSessionUserClaims } from "@/lib/current-user";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Hoy" };

/**
 * La pantalla con la que se abre la app. Hasta dic-2026 era el inventario, que es
 * la que pide trabajo: esta contesta a lo que se viene a mirar (qué se come, qué
 * hay que gastar, qué falta) y lleva a cada una de las otras.
 */
export default async function HoyPage() {
  const [page, claims] = await Promise.all([getToday(), getSessionUserClaims()]);
  const date = format(parseISO(page.today), "EEEE, d 'de' MMMM", { locale: es });

  return (
    <PageContainer>
      <PageHeader
        title="Hoy"
        description={date.charAt(0).toUpperCase() + date.slice(1)}
        action={
          <ProfileLink imageUrl={claims?.hasImage ? claims.imageUrl : null} />
        }
      />
      <TodayView {...page} />
    </PageContainer>
  );
}

/**
 * La puerta a Perfil en el móvil, donde no tiene pestaña (en escritorio está en la
 * barra lateral). Con tu foto, si la hay y el token la trae: preguntarla a Clerk
 * costaría más que toda la pantalla.
 */
function ProfileLink({ imageUrl }: { imageUrl: string | null }) {
  return (
    <Button
      asChild
      variant="outline"
      size="icon"
      aria-label="Perfil"
      className={cn(
        "rounded-full md:hidden",
        !imageUrl && "nivel:rounded-control",
      )}
    >
      <Link href="/perfil">
        {imageUrl ? (
          <Avatar className="size-full">
            <AvatarImage src={imageUrl} alt="" />
            <AvatarFallback className="bg-transparent">
              <CircleUser className="size-5" aria-hidden />
            </AvatarFallback>
          </Avatar>
        ) : (
          <CircleUser className="size-5" aria-hidden />
        )}
      </Link>
    </Button>
  );
}
