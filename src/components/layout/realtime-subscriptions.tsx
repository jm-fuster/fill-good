"use client";

import type { SupabaseClient } from "@supabase/supabase-js";

import { useNavListSource } from "@/components/layout/nav-list-count";
import { fetchListBadgeAction } from "@/features/shopping-list/actions";
import { useCoalescedHeal } from "@/features/shopping-list/use-coalesced-heal";
import { useRealtimeList } from "@/features/shopping-list/use-realtime-list";
import { useRealtimeHome } from "@/hooks/use-realtime-home";
import { useSupabaseBrowser } from "@/lib/supabase/client";
import type { Database } from "@/lib/supabase/types";

/** Agrupa una ráfaga de cambios en una sola relectura de la cuenta. */
const BADGE_HEAL_MS = 400;

/**
 * Mantiene la cuenta de la barra con lo que cambia en la lista. La suscripción
 * necesita el `listId` ya resuelto, así que SUSPENDE hasta que llega.
 */
function useNavListSync(client: SupabaseClient<Database> | null): void {
  const { listId, controls } = useNavListSource();

  const heal = useCoalescedHeal(async () => {
    // Con una vista de la lista montada, la cuenta ya la publica ella.
    if (!controls || controls.isClaimed()) return;
    const badge = await fetchListBadgeAction();
    controls.publish(badge.pendingCount);
  });

  // Suscripción app-wide con su propia clave de canal ("badge") para no chocar
  // con la de la vista de /lista. Con listId vacío no se suscribe.
  useRealtimeList(listId ?? "", client, {
    channelKey: "badge",
    onDelta: () => heal(BADGE_HEAL_MS),
    onDesync: () => heal(BADGE_HEAL_MS),
  });
}

/**
 * Las suscripciones que duran lo que la app abierta, estés en la pantalla que
 * estés: la cuenta de la lista y lo que cambia en la despensa y en el menú. Van en
 * dos canales, para que si uno falla no se lleve al otro, y con el mismo cliente:
 * cada cliente abre su propia conexión.
 */
export function RealtimeSubscriptions({ householdId }: { householdId: string }) {
  const supabase = useSupabaseBrowser();
  useNavListSync(supabase);
  useRealtimeHome(householdId, supabase);
  return null;
}
