"use server";

import { auth } from "@clerk/nextjs/server";
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import { createServerSupabaseClient } from "@/lib/supabase/server";
import { trackUsage } from "@/lib/usage";
import { canonicalizeChains, CHAINS_MAX } from "@/features/prices/chains";
import {
  ACTIVE_HOUSEHOLD_COOKIE,
  type CurrentHousehold,
  getCurrentHousehold,
  getUserHouseholds,
} from "./queries";
import {
  createHouseholdSchema,
  customChainSchema,
  joinHouseholdSchema,
  renameHouseholdSchema,
  storeChainsSchema,
} from "./schemas";

export type ActionState = { error?: string };

const ACTIVE_COOKIE_OPTIONS = {
  httpOnly: true,
  sameSite: "lax",
  secure: process.env.NODE_ENV === "production",
  path: "/",
  maxAge: 60 * 60 * 24 * 365,
} as const;

/**
 * El tope lo pone la base (trigger de household_members, migración
 * 20260923205224) y cuenta tanto los hogares creados como aquellos a los que te
 * uniste; si cambia allí, cambia aquí.
 */
const TOO_MANY_HOUSEHOLDS = "Ya estás en 10 hogares, que es el máximo.";

/** Marca un hogar como activo para los próximos requests. */
async function setActiveHouseholdCookie(householdId: string) {
  (await cookies()).set(
    ACTIVE_HOUSEHOLD_COOKIE,
    householdId,
    ACTIVE_COOKIE_OPTIONS,
  );
}

/**
 * Hogar sobre el que actúa una acción de gestión, comprobando que sigue siendo
 * el que el usuario tenía DELANTE al pulsar.
 *
 * `active_household` es una cookie del navegador, no de la pestaña: cambiar de
 * hogar en una pestaña deja a las demás pintando el anterior, y sus botones
 * seguirían resolviendo el hogar con `getCurrentHousehold()`, que ya devuelve
 * otro. En gestión del hogar eso no es una vista desfasada, es escribir en el
 * hogar equivocado. El caso que obliga a esto: la confirmación de «Eliminar
 * hogar» compara lo que escribes con el nombre PINTADO, así que autorizas un
 * hogar y se borra otro —con su inventario, sus tickets y sus recetas— sin
 * vuelta atrás. Por eso el id viaja desde la pantalla y aquí solo se comprueba
 * que no haya cambiado por debajo.
 *
 * No es una comprobación de permisos y no sustituye a ninguna: el id que llega
 * solo puede confirmarse contra el hogar activo real, nunca elegirlo, así que
 * un cliente manipulado no alcanza con esto un hogar que no fuera ya el suyo.
 */
async function requireVisibleHousehold(
  expectedId: string,
): Promise<{ household: CurrentHousehold } | { error: string }> {
  const household = await getCurrentHousehold();
  if (!household) return { error: "No perteneces a ningún hogar." };
  if (household.id !== expectedId) {
    return {
      error: `El hogar activo ahora es «${household.name}». Recarga la página y vuelve a intentarlo.`,
    };
  }
  return { household };
}

/**
 * Cambia el hogar activo (E-multihogar): el usuario puede pertenecer a varios
 * hogares (segunda residencia, casa de vacaciones…) y alternar entre ellos.
 * La membresía se valida contra la BD; un id ajeno no cambia nada.
 */
export async function switchHouseholdAction(
  householdId: string,
  to: "/inventario" | "/lista" = "/inventario",
): Promise<ActionState> {
  const households = await getUserHouseholds();
  const target = households.find((h) => h.id === householdId);
  if (!target) return { error: "No perteneces a ese hogar." };

  await setActiveHouseholdCookie(target.id);
  revalidatePath("/", "layout");
  // Comparado y no `redirect(to)`: el tipo no existe en la petición, y ahí podría
  // venir la dirección de otra web.
  redirect(to === "/lista" ? "/lista" : "/inventario");
}

export async function createHouseholdAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const { userId } = await auth();
  if (!userId) return { error: "Debes iniciar sesión." };

  const parsed = createHouseholdSchema.safeParse({
    name: formData.get("name"),
    displayName: formData.get("displayName") || undefined,
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Datos no válidos." };
  }

  const supabase = createServerSupabaseClient();
  const { data, error } = await supabase.rpc("create_household", {
    p_name: parsed.data.name,
    p_display_name: parsed.data.displayName ?? null,
  });
  if (error) {
    const message = error.message?.includes("too_many_households")
      ? `${TOO_MANY_HOUSEHOLDS} Sal de alguno para crear otro.`
      : "No se pudo crear el hogar. Inténtalo de nuevo.";
    return { error: message };
  }

  // El hogar recién creado pasa a ser el activo (puede ser el segundo o más).
  if (data) await setActiveHouseholdCookie(data);

  revalidatePath("/", "layout");
  // A la pregunta de si compartes la compra, no al inventario: el inventario
  // recién sembrado era la «despensa llena» de la que se fue la mitad de los
  // hogares el primer día (ver `src/app/bienvenida/page.tsx`).
  redirect("/bienvenida");
}

/**
 * Salida de `/bienvenida` por «No, solo yo» o «Ahora no»: anota la respuesta y
 * lleva a la lista en la MISMA petición. Si la anotara el navegador antes de
 * navegar, o se perdía con el cambio de página o había que esperarla, y medir
 * no puede retrasar nada (`lib/usage.ts`). El «sí» no navega y va por
 * `trackFromClient`.
 */
export async function finishWelcomeAction(
  answer: "solo" | "skip",
): Promise<ActionState> {
  if (answer === "solo" || answer === "skip") {
    const household = await getCurrentHousehold().catch(() => null);
    if (household) {
      trackUsage(household.id, { name: "onboarding_shares", props: { answer } });
    }
  }
  redirect("/lista");
}

export async function joinHouseholdAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const { userId } = await auth();
  if (!userId) {
    return {
      error: "Tu sesión se ha cerrado. Recarga la página para volver a entrar.",
    };
  }

  const parsed = joinHouseholdSchema.safeParse({
    code: formData.get("code"),
    displayName: formData.get("displayName") || undefined,
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Datos no válidos." };
  }

  const supabase = createServerSupabaseClient();
  const { data, error } = await supabase.rpc("join_household_by_code", {
    p_code: parsed.data.code,
    p_display_name: parsed.data.displayName ?? null,
  });
  if (error) {
    // rate_limited: demasiados intentos fallidos (anti fuerza-bruta de códigos).
    const message = error.message?.includes("rate_limited")
      ? "Demasiados intentos. Espera unos minutos e inténtalo de nuevo."
      : error.message?.includes("too_many_households")
        ? `${TOO_MANY_HOUSEHOLDS} Sal de alguno para unirte a este.`
        : "No se pudo unir al hogar. Inténtalo de nuevo.";
    return { error: message };
  }
  if (!data) {
    // El RPC devuelve null cuando el código no corresponde a ningún hogar O
    // cuando ha caducado (7 días), y no dice cuál de las dos: el mensaje tiene
    // que cubrir las dos. Con «no corresponde a ningún hogar» a secas, quien
    // recibía un enlace viejo creía haberlo copiado mal y nadie pedía otro.
    return {
      error:
        "Ese código no es válido o ha caducado. Pide a quien te invitó que te envíe uno nuevo.",
    };
  }

  // El hogar al que se une (o al que ya pertenecía) pasa a ser el activo.
  await setActiveHouseholdCookie(data);

  revalidatePath("/", "layout");
  // A la lista, que es lo que va a compartir y donde ya hay algo puesto. El
  // inventario de otra casa no le dice nada a quien acaba de llegar.
  redirect("/lista");
}

export type BudgetState = { error?: string; ok?: boolean };

/**
 * Objetivo de gasto mensual del hogar (M1). Vacío = sin objetivo (null). El
 * UPDATE va directo: households tiene política RLS de update para miembros.
 */
export async function updateMonthlyBudgetAction(
  _prev: BudgetState,
  formData: FormData,
): Promise<BudgetState> {
  const visible = await requireVisibleHousehold(
    String(formData.get("householdId") ?? ""),
  );
  if ("error" in visible) return { error: visible.error };
  const { household } = visible;

  const raw = String(formData.get("budget") ?? "")
    .trim()
    .replace(",", ".");
  let budget: number | null = null;
  if (raw !== "") {
    const n = Number(raw);
    if (!Number.isFinite(n) || n < 0) {
      return { error: "Introduce un importe válido." };
    }
    budget = Math.round(n * 100) / 100;
  }

  const supabase = createServerSupabaseClient();
  const { error } = await supabase
    .from("households")
    .update({ monthly_budget: budget })
    .eq("id", household.id);
  if (error) return { error: "No se pudo guardar el objetivo." };

  revalidatePath("/ajustes");
  revalidatePath("/precios");
  revalidatePath("/perfil");
  return { ok: true };
}

export type ChainsState = { error?: string; ok?: boolean };

/**
 * Guarda la lista de tiendas del hogar ya validada y canonizada. UPDATE directo
 * como el objetivo de gasto: `preferred_chains` es la otra columna de
 * `households` con grant de escritura para los miembros.
 */
async function saveHouseholdChains(
  householdId: string,
  chains: string[],
): Promise<ChainsState> {
  const parsed = storeChainsSchema.safeParse({ chains });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Datos no válidos." };
  }

  const supabase = createServerSupabaseClient();
  const { error } = await supabase
    .from("households")
    .update({ preferred_chains: parsed.data.chains })
    .eq("id", householdId);
  if (error) return { error: "No se pudieron guardar tus tiendas." };

  revalidatePath("/ajustes");
  revalidatePath("/ajustes/tiendas");
  // El selector "Tienda preferida" del inventario se reordena con esto. La
  // revisión de un ticket (/escanear/[id]/revisar) también ofrece estas tiendas,
  // pero se renderiza en cada visita, así que no hace falta invalidarla.
  revalidatePath("/inventario");
  return { ok: true };
}

/**
 * Supermercados habituales del hogar (L15 f4). Lista vacía = borrar la
 * configuración manual, con lo que la app vuelve a deducirlas de los tickets.
 */
export async function updatePreferredChainsAction(
  householdId: string,
  chains: string[],
): Promise<ChainsState> {
  const visible = await requireVisibleHousehold(householdId);
  if ("error" in visible) return { error: visible.error };
  return saveHouseholdChains(visible.household.id, chains);
}

/**
 * Añade una TIENDA PROPIA del hogar (L15 f5): una cadena regional que no está
 * entre las conocidas. `base` es la lista que el usuario tiene delante, que
 * en modo automático son las deducidas de sus tickets: añadir una tienda las
 * promociona a elección manual, que es justo lo que la pantalla promete («si
 * tocas algo, pasas a decidirlo tú»).
 */
export async function addCustomChainAction(
  householdId: string,
  name: string,
  base: string[],
): Promise<ChainsState> {
  const visible = await requireVisibleHousehold(householdId);
  if ("error" in visible) return { error: visible.error };

  const parsed = customChainSchema.safeParse(name);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Nombre no válido." };
  }

  // El duplicado se detecta sobre la lista ya canonizada, así que "gadis" no se
  // cuela al lado de "Gadis" (partiría en dos el historial de precios).
  const before = canonicalizeChains(base);
  const after = canonicalizeChains([...base, parsed.data]);
  if (after.length === before.length) {
    return { error: "Ya tienes esa tienda en la lista." };
  }
  if (after.length > CHAINS_MAX) {
    return { error: `No puedes tener más de ${CHAINS_MAX} tiendas.` };
  }

  return saveHouseholdChains(visible.household.id, after);
}

export async function regenerateInviteCodeAction(
  householdId: string,
): Promise<ActionState> {
  const visible = await requireVisibleHousehold(householdId);
  if ("error" in visible) return { error: visible.error };
  const { household } = visible;

  const supabase = createServerSupabaseClient();
  const { error } = await supabase.rpc("regenerate_invite_code", {
    p_household_id: household.id,
  });
  if (error) {
    return { error: "No se pudo regenerar el código." };
  }

  revalidatePath("/ajustes/hogar");
  return {};
}

export async function renameHouseholdAction(
  formData: FormData,
): Promise<ActionState> {
  const visible = await requireVisibleHousehold(
    String(formData.get("householdId") ?? ""),
  );
  if ("error" in visible) return { error: visible.error };
  const { household } = visible;
  if (household.role !== "owner") {
    return { error: "Solo el propietario puede cambiar el nombre del hogar." };
  }

  const parsed = renameHouseholdSchema.safeParse({
    name: formData.get("name"),
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Datos no válidos." };
  }

  // RPC en vez de UPDATE directo: el hardening dejó a los miembros solo la
  // columna monthly_budget; rename_household reimpone "solo owner" en la BD.
  const supabase = createServerSupabaseClient();
  const { error } = await supabase.rpc("rename_household", {
    p_household_id: household.id,
    p_name: parsed.data.name,
  });
  if (error) {
    return { error: "No se pudo cambiar el nombre. Inténtalo de nuevo." };
  }

  // El nombre aparece en el shell (switcher de hogares), no solo en /ajustes.
  revalidatePath("/", "layout");
  return {};
}

export async function removeMemberAction(
  householdId: string,
  userId: string,
): Promise<ActionState> {
  const visible = await requireVisibleHousehold(householdId);
  if ("error" in visible) return { error: visible.error };
  const { household } = visible;
  if (household.role !== "owner") {
    return { error: "Solo el propietario puede quitar miembros." };
  }
  if (!userId) return { error: "Miembro no válido." };

  // La garantía vive en la BD: remove_household_member reimpone "solo owner",
  // borra la membresía + push + pines del expulsado en este hogar y rota el
  // código de invitación para que no pueda reentrar con el que conocía.
  const supabase = createServerSupabaseClient();
  const { error } = await supabase.rpc("remove_household_member", {
    p_household_id: household.id,
    p_user_id: userId,
  });
  if (error) {
    const message = error.message?.includes("cannot_remove_self")
      ? "No puedes quitarte a ti mismo; usa «Abandonar hogar»."
      : error.message?.includes("not_owner")
        ? "Solo el propietario puede quitar miembros."
        : "No se pudo quitar al miembro. Inténtalo de nuevo.";
    return { error: message };
  }

  revalidatePath("/ajustes/hogar");
  return {};
}

export async function transferOwnershipAction(
  householdId: string,
  newOwnerUserId: string,
): Promise<ActionState> {
  const visible = await requireVisibleHousehold(householdId);
  if ("error" in visible) return { error: visible.error };
  const { household } = visible;
  if (household.role !== "owner") {
    return { error: "Solo el propietario puede transferir el hogar." };
  }
  if (!newOwnerUserId) return { error: "Elige un miembro." };

  const supabase = createServerSupabaseClient();
  const { error } = await supabase.rpc("transfer_household_ownership", {
    p_household_id: household.id,
    p_new_owner_user_id: newOwnerUserId,
  });
  if (error) {
    return { error: "No se pudo transferir la propiedad. Inténtalo de nuevo." };
  }

  revalidatePath("/", "layout");
  return {};
}

export async function deleteHouseholdAction(
  householdId: string,
): Promise<ActionState> {
  const visible = await requireVisibleHousehold(householdId);
  if ("error" in visible) return { error: visible.error };
  const { household } = visible;
  if (household.role !== "owner") {
    return { error: "Solo el propietario puede eliminar el hogar." };
  }

  const supabase = createServerSupabaseClient();
  const { error } = await supabase.rpc("delete_household", {
    p_household_id: household.id,
  });
  if (error) {
    return { error: "No se pudo eliminar el hogar. Inténtalo de nuevo." };
  }

  // Sin cookie, el hogar activo vuelve al más antiguo que quede; si no queda
  // ninguno, /onboarding se encarga (y si queda alguno, redirige a la app).
  (await cookies()).delete(ACTIVE_HOUSEHOLD_COOKIE);

  revalidatePath("/", "layout");
  redirect("/onboarding");
}

export async function leaveHouseholdAction(
  householdId: string,
): Promise<ActionState> {
  const visible = await requireVisibleHousehold(householdId);
  if ("error" in visible) return { error: visible.error };
  const { household } = visible;

  // La garantía fuerte vive en la BD: leave_household aplica las reglas de
  // propiedad y filtra por hogar (corrige el borrado por solo user_id).
  const supabase = createServerSupabaseClient();
  const { error } = await supabase.rpc("leave_household", {
    p_household_id: household.id,
  });
  if (error) {
    const message = error.message?.includes("owner_must_transfer")
      ? "Eres el propietario: transfiere la propiedad a otro miembro antes de abandonar el hogar."
      : "No se pudo abandonar el hogar.";
    return { error: message };
  }

  // Igual que al eliminar: el fallback decide el siguiente hogar activo.
  (await cookies()).delete(ACTIVE_HOUSEHOLD_COOKIE);

  revalidatePath("/", "layout");
  redirect("/onboarding");
}
