import { createHash, timingSafeEqual } from "node:crypto";

import { createClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/supabase/types";
import { shiftDays, todayLocalISO } from "@/lib/dates";
import { EXPIRY_DIGEST_DAYS, expiryDigestBody } from "@/lib/push/expiry-digest";
import { isPushConfigured, sendPush, type PushTarget } from "@/lib/push/send";

/**
 * Resumen diario de caducidades (push). Emite un único aviso por hogar con lo
 * que caduca de hoy a dentro de 3 días, a los suscriptores con `pref_expiry = true`.
 *
 * Programación: `vercel.json` lo llama a diario (Vercel Cron añade la cabecera
 * `Authorization: Bearer $CRON_SECRET` automáticamente cuando la env `CRON_SECRET`
 * existe en el proyecto). TAREA DEL USUARIO: definir `CRON_SECRET` en `.env.local`
 * y en el dashboard de Vercel — sin ella este endpoint responde 401 a todo.
 *
 * Alternativa equivalente si el despliegue NO está en Vercel (no implementada
 * aquí; `vercel.json` es la vía primaria): `pg_cron` + `pg_net` haciendo un GET
 * a la URL de producción con la misma cabecera Bearer. El proyecto ya usa
 * `pg_cron` (ver supabase/migrations/20260723160000_data_retention.sql).
 *
 * Corre sin sesión de usuario, así que usa un cliente service-role (sin RLS),
 * replicando scripts/backfill-price-insights.mjs (mismas env vars). NO se puede
 * usar createServerSupabaseClient (exige el JWT de Clerk).
 */

// No cachear: depende de la cabecera de autorización y de datos en vivo.
export const dynamic = "force-dynamic";

/** Comparación en tiempo constante (hash a 32 bytes → sin fuga de longitud ni
 *  early-exit por carácter). Evita el timing attack de comparar con `!==`. */
function safeEqual(a: string, b: string): boolean {
  const ha = createHash("sha256").update(a).digest();
  const hb = createHash("sha256").update(b).digest();
  return timingSafeEqual(ha, hb);
}

export async function GET(request: Request) {
  // 1. Auth de cron: solo con el Bearer correcto. Sin CRON_SECRET definida,
  //    ninguna petición coincide (el endpoint queda cerrado por defecto).
  const cronSecret = process.env.CRON_SECRET;
  const authHeader = request.headers.get("authorization");
  if (!cronSecret || !authHeader || !safeEqual(authHeader, `Bearer ${cronSecret}`)) {
    return Response.json({ error: "No autorizado" }, { status: 401 });
  }

  // 6. Sin claves VAPID el push es inerte: mismo criterio que el resto del push.
  if (!isPushConfigured()) {
    return Response.json({ sent: 0 });
  }

  // 2. Cliente service-role (sin RLS).
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) {
    console.error(
      "Resumen de caducidades: faltan NEXT_PUBLIC_SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY.",
    );
    return Response.json(
      { error: "Configuración de servidor incompleta" },
      { status: 500 },
    );
  }
  const admin = createClient<Database>(url, serviceKey, {
    auth: { persistSession: false },
  });

  // 3a. Suscripciones con el resumen de caducidades activo, agrupadas por hogar.
  const { data: subs, error: subsErr } = await admin
    .from("push_subscriptions")
    .select("household_id, endpoint, p256dh, auth")
    .eq("pref_expiry", true);
  if (subsErr) {
    console.error("Resumen de caducidades: error leyendo suscripciones:", subsErr);
    return Response.json({ error: "Error de base de datos" }, { status: 500 });
  }

  const targetsByHousehold = new Map<string, PushTarget[]>();
  for (const s of subs ?? []) {
    const list = targetsByHousehold.get(s.household_id) ?? [];
    list.push({ endpoint: s.endpoint, p256dh: s.p256dh, auth: s.auth });
    targetsByHousehold.set(s.household_id, list);
  }

  // La ventana, con suelo además de techo: sin el suelo, lo ya caducado volvía
  // a avisar cada mañana (ver `expiryDigestBody`).
  const today = todayLocalISO();
  const limit = shiftDays(today, EXPIRY_DIGEST_DAYS);

  const goneAll: string[] = [];
  let householdsProcessed = 0;
  let pushesSent = 0;

  // 3b + 4. Por hogar con suscriptores: lo que está por caducar → un push.
  for (const [householdId, targets] of targetsByHousehold) {
    const { data: items, error: itemsErr } = await admin
      .from("inventory_items")
      .select("expiry_date, product:products(name)")
      .eq("household_id", householdId)
      .not("expiry_date", "is", null)
      .gt("quantity", 0)
      .gte("expiry_date", today)
      .lte("expiry_date", limit)
      .order("expiry_date", { ascending: true });
    if (itemsErr) {
      console.error(
        `Resumen de caducidades: error leyendo inventario de ${householdId}:`,
        itemsErr,
      );
      continue;
    }
    const body = expiryDigestBody(
      (items ?? []).map((item) => ({
        name: (item.product as { name: string } | null)?.name ?? "Un producto",
        expiryDate: item.expiry_date,
      })),
    );
    if (body === null) continue;
    householdsProcessed += 1;

    const { sent, gone } = await sendPush(targets, {
      title: "Caducidades",
      body,
      url: "/inventario",
      tag: "expiry-digest",
    });
    pushesSent += sent;
    goneAll.push(...gone);
  }

  // Higiene: borrar los endpoints muertos (404/410) devueltos (obligatorio, ver
  // el comentario de sendPush y el patrón de notify.ts).
  if (goneAll.length) {
    await admin.from("push_subscriptions").delete().in("endpoint", goneAll);
  }

  // 5. Contadores para depurar.
  return Response.json({ householdsProcessed, pushesSent });
}
