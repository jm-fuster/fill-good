import "server-only";

import { createHash } from "node:crypto";
import { cache } from "react";
import { auth } from "@clerk/nextjs/server";

import { nowMs } from "@/lib/dates";
import { createAdminClient } from "@/lib/supabase/admin";

import { invitePath } from "./invite-link";

/**
 * Lo que se cuenta de un hogar a quien abre su invitación SIN haber entrado: dos
 * nombres y nada más. Ni ids, ni cuántos sois, ni los demás miembros. Lo dice
 * también `/privacidad` §4.
 */
export type InvitePreview = {
  householdName: string;
  /** null si el enlace no dice de quién es, o si esa persona no puso su nombre. */
  inviterName: string | null;
};

/**
 * Las señas de quien comparte el enlace. Solo sirven para ELEGIR a uno de los
 * miembros del hogar: lo que venga en la dirección nunca se pinta, o cualquiera
 * podría escribir a mano un enlace que dijera «tu banco te invita». Van mezcladas
 * con el código para que no señalen a la persona fuera de esa invitación.
 */
function inviterRef(code: string, userId: string): string {
  return createHash("sha256")
    .update(`${code}:${userId}`)
    .digest("hex")
    .slice(0, 8);
}

/** El enlace con el que invita el usuario actual, sin el dominio. */
export async function getMyInvitePath(code: string): Promise<string> {
  const { userId } = await auth();
  return invitePath(code, userId ? inviterRef(code, userId) : null);
}

/**
 * La invitación que hay detrás de un enlace, o null si ese código no es de nadie
 * o ya caducó (no se distingue, igual que en `join_household_by_code`).
 *
 * Va con el cliente admin porque quien la abre puede no tener cuenta, y sin sesión
 * la base no enseña nada. Por eso de aquí solo sale `InvitePreview`, y por eso se
 * busca por el código exacto: son 48 bits que duran 7 días, así que nadie llega a
 * un hogar probando.
 *
 * `cache()` porque en la misma petición la piden la página y sus metadatos.
 */
export const getInvitePreview = cache(
  async (code: string, ref: string | null): Promise<InvitePreview | null> => {
    const { data, error } = await createAdminClient()
      .from("households")
      .select("name, household_members(user_id, display_name)")
      .eq("invite_code", code)
      .gt("invite_code_expires_at", new Date(nowMs()).toISOString())
      .maybeSingle();
    // Que la base no conteste no quiere decir que la invitación no valga: lanza,
    // y la pantalla de error deja reintentar.
    if (error) throw error;
    if (!data) return null;

    const inviter = data.household_members.find(
      (m) => inviterRef(code, m.user_id) === ref,
    );
    return {
      householdName: data.name,
      inviterName: inviter?.display_name ?? null,
    };
  },
);
