"use client";

import type { SupabaseClient } from "@supabase/supabase-js";

import {
  noteHomeChange,
  noteHomeGap,
  type SharedData,
} from "@/lib/home-changes";
import type { Database } from "@/lib/supabase/types";
import { useRealtimeChannel } from "@/lib/supabase/use-realtime-channel";

/** De qué tabla sale cada cosa. Las dos están en la publicación de Realtime. */
const TABLES: Record<string, SharedData> = {
  inventory_items: "pantry",
  menu_entries: "menu",
};

/** Se entera de lo que cambia en la despensa y en el menú, y lo apunta. */
export function useRealtimeHome(
  householdId: string,
  client: SupabaseClient<Database> | null,
) {
  useRealtimeChannel({
    client,
    topic: `home-${householdId}`,
    changes: Object.keys(TABLES).map((table) => ({
      table,
      filter: `household_id=eq.${householdId}`,
    })),
    onChange: ({ table, eventType, commit_timestamp, new: row, old }) => {
      const id = (eventType === "DELETE" ? old : row)?.id;
      const what = TABLES[table];
      if (!what || typeof id !== "string") return;
      const updatedAt = eventType === "DELETE" ? null : row?.updated_at;
      noteHomeChange({
        what,
        id,
        at: Date.parse(commit_timestamp),
        updatedAt: typeof updatedAt === "string" ? updatedAt : null,
      });
    },
    onDesync: (reason) => {
      if (reason === "subscribed") noteHomeGap();
    },
  });
}
