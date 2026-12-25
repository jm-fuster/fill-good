import type { ReactNode } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { auth } from "@clerk/nextjs/server";

import { BrandLockup } from "@/components/layout/brand-lockup";
import { WaitlistButton } from "@/components/layout/waitlist-button";
import { Button } from "@/components/ui/button";
import {
  JoinHouseholdForm,
  OpenHouseholdList,
} from "@/features/household/components/join-household";
import {
  invitePath,
  readInviteCode,
  readInviteRef,
} from "@/features/household/invite-link";
import {
  getInvitePreview,
  type InvitePreview,
} from "@/features/household/invite-preview";
import {
  getCurrentHousehold,
  getUserHouseholds,
} from "@/features/household/queries";
import { accountUrl } from "@/lib/account-url";
import { getSessionUserClaims } from "@/lib/current-user";
import { isSignUpOpen } from "@/lib/sign-up";

export const dynamic = "force-dynamic";

type Props = {
  params: Promise<{ code: string }>;
  searchParams: Promise<{ de?: string | string[] }>;
};

const WHAT_YOU_SHARE =
  "Vais a compartir la lista de la compra y la despensa: lo que apunte cada uno lo veis todos al momento.";
const WHAT_IT_COSTS = "Es gratis y funciona en el navegador, sin instalar nada.";

async function readInvite({ params, searchParams }: Props) {
  const [{ code: segment }, { de }] = await Promise.all([params, searchParams]);
  const code = readInviteCode(segment);
  const ref = readInviteRef(de);
  return { code, ref, invite: code ? await getInvitePreview(code, ref) : null };
}

const inviteTitle = ({ inviterName, householdName }: InvitePreview) =>
  inviterName
    ? `${inviterName} te invita a «${householdName}»`
    : `Te han invitado a «${householdName}»`;

/** De aquí sale la vista previa que pinta WhatsApp debajo del enlace. */
export async function generateMetadata(props: Props): Promise<Metadata> {
  const { invite } = await readInvite(props);
  return {
    title: invite ? inviteTitle(invite) : "Invitación",
    description: invite ? `${WHAT_YOU_SHARE} ${WHAT_IT_COSTS}` : undefined,
    robots: { index: false },
  };
}

/**
 * Lo que abre quien recibe una invitación. Es pública (ver `proxy.ts`): antes
 * mandaba a iniciar sesión, y quien no tenía cuenta se encontraba un formulario
 * sin saber quién le invitaba ni a qué.
 *
 * Abrir el enlace no une a nadie, lo hace el botón: las apps de mensajería lo
 * visitan por su cuenta para pintar la vista previa.
 */
export default async function UnirsePage(props: Props) {
  const [{ code, ref, invite }, { userId }, households, active] =
    await Promise.all([
      readInvite(props),
      auth(),
      getUserHouseholds(),
      getCurrentHousehold(),
    ]);

  // Quien ya está en el hogar vuelve a la app tocando el mensaje de siempre, así
  // que da igual que el código haya caducado.
  const mine = households.find((h) => h.inviteCode === code);
  if (mine && active) {
    if (mine.id === active.id) redirect("/lista");
    return (
      <InviteScreen
        title={`Ya estás en «${mine.name}»`}
        description={`Ahora tienes abierto «${active.name}».`}
      >
        <OpenHouseholdList householdId={mine.id} />
        <Button asChild size="lg" variant="ghost">
          <Link href="/lista">Ahora no</Link>
        </Button>
      </InviteScreen>
    );
  }

  // Adonde se vuelve después de crear la cuenta o de entrar.
  const back = code ? invitePath(code, ref) : "/lista";

  if (!code || !invite) {
    return (
      <InviteScreen
        title="Esta invitación ya no vale"
        description="Cada enlace dura 7 días, y deja de funcionar si alguien del hogar genera otro. Pide a quien te invitó que te mande uno nuevo."
      >
        {userId ? (
          <Button asChild size="lg">
            {active ? (
              <Link href="/lista">Ir a mi lista</Link>
            ) : (
              <Link href="/onboarding">Crear mi hogar</Link>
            )}
          </Button>
        ) : (
          <>
            <Button asChild size="lg" variant="outline">
              <a href={accountUrl("/sign-in", back)}>Ya tengo cuenta</a>
            </Button>
            <Button asChild size="lg" variant="ghost">
              <Link href="/">Conocer Fill Good</Link>
            </Button>
          </>
        )}
      </InviteScreen>
    );
  }

  if (!userId) {
    if (!(await isSignUpOpen())) {
      return (
        <InviteScreen
          title={inviteTitle(invite)}
          description={`${WHAT_YOU_SHARE} Para unirte hace falta una cuenta, y por ahora no se pueden crear cuentas nuevas.`}
        >
          <Button asChild size="lg">
            <a href={accountUrl("/sign-in", back)}>Ya tengo cuenta</a>
          </Button>
          <WaitlistButton size="lg" variant="outline" />
          <Button asChild size="lg" variant="ghost">
            <Link href="/">Conocer Fill Good</Link>
          </Button>
        </InviteScreen>
      );
    }
    return (
      <InviteScreen
        title={inviteTitle(invite)}
        description={WHAT_YOU_SHARE}
        note={WHAT_IT_COSTS}
      >
        <Button asChild size="lg">
          <a href={accountUrl("/sign-up", back)}>Crear cuenta y unirme</a>
        </Button>
        <Button asChild size="lg" variant="outline">
          <a href={accountUrl("/sign-in", back)}>Ya tengo cuenta</a>
        </Button>
      </InviteScreen>
    );
  }

  const claims = await getSessionUserClaims();
  return (
    <InviteScreen
      title={inviteTitle(invite)}
      description={WHAT_YOU_SHARE}
      note={
        active
          ? `Sigues teniendo «${active.name}»: pasas de un hogar a otro en Ajustes.`
          : undefined
      }
    >
      <JoinHouseholdForm code={code} defaultName={claims?.firstName ?? ""} />
      <Button asChild size="lg" variant="ghost">
        <Link href="/">Ahora no</Link>
      </Button>
    </InviteScreen>
  );
}

function InviteScreen({
  title,
  description,
  note,
  children,
}: {
  title: string;
  description: string;
  note?: string;
  children: ReactNode;
}) {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center gap-8 px-6 py-10 break-words">
      <BrandLockup />
      <div className="text-center">
        <h1 className="font-heading text-2xl font-semibold tracking-tight text-balance">
          {title}
        </h1>
        <p className="mt-2 text-sm text-muted-foreground text-pretty">
          {description}
        </p>
      </div>
      <div className="flex flex-col gap-2">
        {children}
        {note ? (
          <p className="mt-2 text-center text-sm text-muted-foreground text-pretty">
            {note}
          </p>
        ) : null}
      </div>
    </main>
  );
}
