import { readFile } from "node:fs/promises";
import { join } from "node:path";

import { ImageResponse } from "next/og";
import { auth } from "@clerk/nextjs/server";
import { format, parseISO } from "date-fns";
import { es } from "date-fns/locale";

import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getMenuEntries, getMenuPrefs } from "@/features/menus/queries";
import { activeSlots } from "@/features/menus/slots";
import { getCurrentHousehold } from "@/features/household/queries";
import { getWeekDays } from "@/lib/dates";

// Necesita Node (Clerk auth + Supabase). ImageResponse funciona en Node.
export const runtime = "nodejs";

// Colores FIJOS: una imagen (Satori) no puede leer las CSS vars del tema. Son los de
// Nivel en claro (`nivel.css`).
const COLORS = {
  bg: "#f7f0fa",
  card: "#ffffff",
  text: "#2b1236",
  muted: "#694d76",
  jar: "#4a1d63",
  onJar: "#ffffff",
  liquid: "#f5b51f",
  slotBg: "#f0e5f6",
};

// La letra de la app, en archivo: Satori no lee las de `next/font`, y sin darle ninguna
// usa la suya, que solo trae la normal.
const FONTS = [
  {
    name: "Parkinsans",
    weight: 400 as const,
    data: await readFile(join(process.cwd(), "assets/fonts/parkinsans-400.ttf")),
  },
  {
    name: "Parkinsans",
    weight: 700 as const,
    data: await readFile(join(process.cwd(), "assets/fonts/parkinsans-700.ttf")),
  },
];

function capitalize(value: string): string {
  return value.length > 0 ? value[0]!.toUpperCase() + value.slice(1) : value;
}

/** Las líneas que ocupa un plato, partido por palabras como lo parte Satori. */
function lineCount(text: string, charsPerLine: number): number {
  let lines = 1;
  let used = 0;
  for (const { length } of text.split(" ")) {
    if (used > 0 && used + 1 + length > charsPerLine) {
      lines += 1;
      used = length;
    } else {
      used += used > 0 ? 1 + length : length;
    }
  }
  return lines;
}

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ menuId: string }> },
) {
  const { userId } = await auth();
  if (!userId) {
    return new Response("No autorizado", { status: 401 });
  }

  const { menuId } = await params;
  const supabase = createServerSupabaseClient();

  // Acotamos al hogar ACTIVO, no solo a la membresía: un usuario multi-hogar no
  // debe poder renderizar el menú de su hogar B con el rótulo del hogar A. La RLS
  // aísla entre usuarios; el .eq("household_id") aísla entre hogares propios.
  const household = await getCurrentHousehold();
  if (!household) return new Response("No autorizado", { status: 401 });

  const { data: menu } = await supabase
    .from("weekly_menus")
    .select("week_start")
    .eq("id", menuId)
    .eq("household_id", household.id)
    .maybeSingle();
  if (!menu) {
    return new Response("Menú no encontrado", { status: 404 });
  }

  const [entries, prefs] = await Promise.all([
    getMenuEntries(menuId),
    getMenuPrefs(),
  ]);

  const days = getWeekDays(menu.week_start);
  const slots = activeSlots(prefs.planBreakfast);

  // Platos por hueco (ya vienen ordenados por fecha, slot y posición).
  const bySlot = new Map<string, string[]>();
  for (const e of entries) {
    const text = e.recipeName ?? e.freeText ?? "";
    if (!text) continue;
    const key = `${e.date}|${e.slot}`;
    const arr = bySlot.get(key) ?? [];
    arr.push(text);
    bySlot.set(key, arr);
  }

  // La imagen mide lo que lleve la semana: con una altura fija, las que tienen desayuno
  // y dos platos por comida se quedaban sin domingo. Satori no dice cuánto ocupa un
  // texto, así que las letras por línea van por lo bajo; lo que sobre queda sobre el pie.
  const charsPerLine = slots.length > 2 ? 17 : 28;
  const daysHeight = days.reduce((total, date) => {
    const cells = slots.map(({ key }) =>
      (bySlot.get(`${date}|${key}`) ?? [""]).reduce(
        (sum, dish) => sum + 4 + 27 * lineCount(dish, charsPerLine),
        0,
      ),
    );
    return total + 90 + Math.max(...cells);
  }, 0);

  const weekRange = `${format(parseISO(days[0]!), "d 'de' MMMM", {
    locale: es,
  })} – ${format(parseISO(days[6]!), "d 'de' MMMM", { locale: es })}`;

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          backgroundColor: COLORS.bg,
          color: COLORS.text,
          padding: "0 56px 44px",
        }}
      >
        {/* Cabecera: la jarra de las pantallas de la app */}
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            margin: "0 -56px",
            backgroundColor: COLORS.jar,
            color: COLORS.onJar,
            borderRadius: "0 0 72px 72px",
            overflow: "hidden",
          }}
        >
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              padding: "44px 56px 32px",
            }}
          >
            <div style={{ display: "flex", fontSize: 26 }}>
              {household?.name ?? "Mi hogar"}
            </div>
            <div
              style={{
                display: "flex",
                fontSize: 64,
                fontWeight: 700,
                letterSpacing: "-0.03em",
              }}
            >
              Menú de la semana
            </div>
            <div style={{ display: "flex", fontSize: 26 }}>
              {capitalize(weekRange)}
            </div>
          </div>
          <div style={{ display: "flex", height: 40, backgroundColor: COLORS.liquid }} />
        </div>

        {/* Días */}
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            marginTop: 28,
            gap: 12,
          }}
        >
          {days.map((date) => (
            <div
              key={date}
              style={{
                display: "flex",
                flexDirection: "row",
                backgroundColor: COLORS.card,
                borderRadius: "6px 6px 26px 26px",
                padding: 16,
                gap: 16,
              }}
            >
              <div
                style={{
                  display: "flex",
                  flexDirection: "column",
                  width: 150,
                }}
              >
                <div style={{ display: "flex", fontSize: 26, fontWeight: 700 }}>
                  {capitalize(format(parseISO(date), "EEEE", { locale: es }))}
                </div>
                <div style={{ display: "flex", fontSize: 20, color: COLORS.muted }}>
                  {format(parseISO(date), "d 'de' MMM", { locale: es })}
                </div>
              </div>

              <div
                style={{ display: "flex", flexDirection: "row", flex: 1, gap: 12 }}
              >
                {slots.map((slot) => {
                  const dishes = bySlot.get(`${date}|${slot.key}`) ?? [];
                  return (
                    <div
                      key={slot.key}
                      style={{
                        display: "flex",
                        flexDirection: "column",
                        flex: 1,
                        backgroundColor: COLORS.slotBg,
                        borderRadius: "4px 4px 18px 18px",
                        padding: 12,
                        gap: 4,
                      }}
                    >
                      <div
                        style={{
                          display: "flex",
                          fontSize: 18,
                          color: COLORS.muted,
                        }}
                      >
                        {slot.label}
                      </div>
                      {dishes.length > 0 ? (
                        dishes.map((dish, i) => (
                          <div
                            key={i}
                            style={{ display: "flex", fontSize: 22, lineHeight: 1.2 }}
                          >
                            {dish}
                          </div>
                        ))
                      ) : (
                        <div
                          style={{
                            display: "flex",
                            fontSize: 20,
                            color: COLORS.muted,
                          }}
                        >
                          —
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>

        {/* Pie */}
        <div
          style={{
            display: "flex",
            marginTop: "auto",
            paddingTop: 24,
            fontSize: 22,
            color: COLORS.muted,
          }}
        >
          Fill Good · Compra lo justo, ahorra más
        </div>
      </div>
    ),
    {
      width: 1080,
      // Lo que no son los días: la cabecera, el pie y sus márgenes.
      height: 380 + daysHeight,
      fonts: FONTS,
      // `next/og` sirve por defecto `public, max-age=0, must-revalidate`: no
      // caduca tarde, pero `public` autoriza a cualquier caché intermedia a
      // guardar el menú de un hogar, y el navegador lo deja en disco después
      // de cerrar sesión (`clearLocalAppData` limpia Cache Storage, no la caché
      // HTTP). Es una imagen privada que se pinta al pulsar: nada que guardar.
      headers: { "Cache-Control": "private, no-store" },
    },
  );
}
