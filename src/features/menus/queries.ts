import "server-only";

import { cache } from "react";

import type { AiLook } from "@/lib/ask-ai";
import { fetchAllRows } from "@/lib/supabase/fetch-all";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getActiveHouseholdId } from "@/features/household/queries";
import {
  avoidsAnything,
  clashIn,
  type Avoided,
} from "@/features/recipes/avoided";
import type { DishRecipe } from "@/features/recipes/cookable";
import { shiftDays, todayLocalISO } from "@/lib/dates";
import type { UnitType } from "@/lib/supabase/types";
import type { MenuState } from "./actions";
import { PLACEHOLDER_DISH_TEXT, type MenuRuleKind } from "./rules";
import { activeSlots, type SlotDef } from "./slots";

export type MenuEntry = {
  id: string;
  date: string;
  slot: string;
  position: number;
  recipeId: string | null;
  recipeName: string | null;
  recipeIsSaved: boolean | null;
  recipeSource: string | null;
  freeText: string | null;
  cookedAt: string | null;
  /**
   * Se planificó pero NO se cocinó (R2). Excluyente con `cookedAt`: la fecha es
   * la de la entrada, no la del momento de contestar. Sin resolver = las dos a
   * null, y de eso es de lo que pregunta el repaso.
   */
  skippedAt: string | null;
  /**
   * Por qué no se hizo, si se dijo (`skip-reason.ts`). Null es lo normal: el
   * motivo es un toque opcional después del descarte, no parte de él.
   */
  skippedReason: string | null;
  /** Origen de la entrada: 'manual' | 'ai' (N2). Protege lo manual al regenerar. */
  source: string;
  /** El usuario la fija: la regeneración nunca la toca (N2). */
  pinned: boolean;
};

export type WeekMenu = {
  id: string;
  generatedBy: string;
};

type EntryRow = {
  id: string;
  date: string;
  meal_slot: string;
  position: number;
  recipe_id: string | null;
  free_text: string | null;
  cooked_at: string | null;
  skipped_at: string | null;
  skipped_reason: string | null;
  source: string;
  pinned: boolean;
  recipe: { name: string; is_saved: boolean; source: string } | null;
};

function mapEntryRow(r: EntryRow): MenuEntry {
  return {
    id: r.id,
    date: r.date,
    slot: r.meal_slot,
    position: r.position,
    recipeId: r.recipe_id,
    recipeName: r.recipe?.name ?? null,
    recipeIsSaved: r.recipe?.is_saved ?? null,
    recipeSource: r.recipe?.source ?? null,
    freeText: r.free_text,
    cookedAt: r.cooked_at,
    skippedAt: r.skipped_at,
    skippedReason: r.skipped_reason,
    source: r.source,
    pinned: r.pinned,
  };
}

export async function getWeekMenu(weekStart: string): Promise<WeekMenu | null> {
  const householdId = await getActiveHouseholdId();
  if (!householdId) return null;
  const supabase = createServerSupabaseClient();
  // El filtro por hogar no es solo cosmético: la unicidad de `week_start` es POR
  // hogar, así que sin él un usuario con dos hogares que tengan menú esa semana
  // recibía dos filas y `.maybeSingle()` fallaba.
  const { data, error } = await supabase
    .from("weekly_menus")
    .select("id, generated_by")
    .eq("household_id", householdId)
    .eq("week_start", weekStart)
    .maybeSingle();
  if (error) throw error;
  return data ? { id: data.id, generatedBy: data.generated_by } : null;
}

export async function getMenuEntries(menuId: string): Promise<MenuEntry[]> {
  const householdId = await getActiveHouseholdId();
  if (!householdId) return [];
  const supabase = createServerSupabaseClient();
  const { data, error } = await supabase
    .from("menu_entries")
    .select(
      "id, date, meal_slot, position, recipe_id, free_text, cooked_at, skipped_at, skipped_reason, source, pinned, recipe:recipes(name, is_saved, source)",
    )
    .eq("household_id", householdId)
    .eq("menu_id", menuId)
    .order("date", { ascending: true })
    .order("meal_slot", { ascending: true })
    .order("position", { ascending: true });
  if (error) throw error;

  const rows = (data ?? []) as unknown as EntryRow[];
  return rows.map(mapEntryRow);
}

/**
 * Qué platos del menú llevan algo que no se come en casa, ya dicho y por el id de su
 * entrada. De una receta se miran los ingredientes; de lo escrito a mano solo se sabe cómo
 * se llama. Si no se evita nada, no se pregunta.
 */
export async function getEntryClashes(
  entries: readonly MenuEntry[],
  avoided: Avoided,
): Promise<Record<string, string>> {
  const householdId = await getActiveHouseholdId();
  if (!householdId || entries.length === 0 || !avoidsAnything(avoided)) {
    return {};
  }
  const supabase = createServerSupabaseClient();
  const recipeIds = [...new Set(entries.flatMap((e) => e.recipeId ?? []))];
  const { data, error } = await fetchAllRows((from, to) =>
    supabase
      .from("recipe_ingredients")
      .select("recipe_id, name, optional")
      .eq("household_id", householdId)
      .in("recipe_id", recipeIds)
      .order("position", { ascending: true })
      .order("id", { ascending: true })
      .range(from, to),
  );
  if (error) throw error;

  const ingredientsOf = new Map<string, { name: string; optional: boolean }[]>();
  for (const { recipe_id, ...ingredient } of data ?? []) {
    ingredientsOf.set(recipe_id, [
      ...(ingredientsOf.get(recipe_id) ?? []),
      ingredient,
    ]);
  }
  return Object.fromEntries(
    entries.flatMap((entry) => {
      const { id, recipeId, recipeName, freeText } = entry;
      const clash = clashIn(
        {
          name: recipeName ?? freeText ?? "",
          ingredients: (recipeId && ingredientsOf.get(recipeId)) || [],
        },
        avoided,
      );
      return clash ? [[id, clash]] : [];
    }),
  );
}

/**
 * ¿Está ya lo que se le pidió a la IA? Lo último que escribe cada petición es un plato
 * con el id de la petición, así que verlo quiere decir que lo demás también está.
 */
export async function getMenuRequestAnswer(
  requestId: string,
): Promise<AiLook<MenuState>> {
  const householdId = await getActiveHouseholdId();
  if (!householdId) return {};
  const { data, error } = await createServerSupabaseClient()
    .from("menu_entries")
    .select("menu_id, recipe:recipes(name)")
    .eq("household_id", householdId)
    .eq("id", requestId)
    .maybeSingle();
  if (error) throw error;
  if (!data) return {};
  const { recipe } = data as unknown as { recipe: { name: string } | null };
  return { done: { ok: true, menuId: data.menu_id, dish: recipe?.name } };
}

/** Un plato puesto en el menú. */
export type UpcomingDish = Pick<
  MenuEntry,
  "id" | "date" | "slot" | "recipeId" | "cookedAt"
> & { name: string };

/** Dónde se puede poner un plato, y lo que ya hay en cada sitio. */
export type MenuPlan = {
  /** El primero es hoy. */
  days: string[];
  slots: SlotDef[];
  dishes: UpcomingDish[];
  /** Cómo se llama lo que ha tocado los últimos días, para no volver a proponerlo. */
  recent: string[];
};

/** Los días que se ofrecen para poner un plato en el menú, contando hoy. */
const PLAN_DAYS = 14;
/** Los días hacia atrás en los que un plato aún está muy visto. */
const RECENT_DAYS = 3;

/** El menú de hoy en adelante, para ver qué hay y elegir dónde va un plato. */
export async function getMenuPlan(): Promise<MenuPlan> {
  const today = todayLocalISO();
  const [{ planBreakfast }, dishes] = await Promise.all([
    getMenuPrefs(),
    getPlannedDishes(
      shiftDays(today, -RECENT_DAYS),
      shiftDays(today, PLAN_DAYS),
    ),
  ]);
  return {
    days: Array.from({ length: PLAN_DAYS }, (_, i) => shiftDays(today, i)),
    slots: activeSlots(planBreakfast),
    dishes: dishes.filter((d) => d.date >= today),
    recent: dishes.filter((d) => d.date < today).map((d) => d.name),
  };
}

/**
 * Lo que hay en el menú desde un día y hasta otro, sin contar este. Sin lo que se
 * descartó ni los huecos que la IA dejó por elegir: ahí no hay plato.
 */
async function getPlannedDishes(
  from: string,
  until: string,
): Promise<UpcomingDish[]> {
  const householdId = await getActiveHouseholdId();
  if (!householdId) return [];
  const { data, error } = await createServerSupabaseClient()
    .from("menu_entries")
    .select(
      "id, date, meal_slot, recipe_id, free_text, cooked_at, recipe:recipes(name)",
    )
    .eq("household_id", householdId)
    .gte("date", from)
    .lt("date", until)
    .is("skipped_at", null)
    .order("date", { ascending: true })
    .order("position", { ascending: true });
  if (error) throw error;

  const rows = (data ?? []) as unknown as (Omit<EntryRow, "recipe"> & {
    recipe: { name: string } | null;
  })[];
  return rows.flatMap((r) => {
    const name = r.recipe?.name ?? r.free_text;
    if (!name || name === PLACEHOLDER_DISH_TEXT) return [];
    return [
      {
        id: r.id,
        date: r.date,
        slot: r.meal_slot,
        recipeId: r.recipe_id,
        cookedAt: r.cooked_at,
        name,
      },
    ];
  });
}

/** Un plato de hoy y, si sale de una receta, lo que lleva. */
export type TodayEntry = MenuEntry & {
  recipe: DishRecipe | null;
};

type TodayEntryRow = Omit<EntryRow, "recipe"> & {
  recipe:
    | (NonNullable<EntryRow["recipe"]> & {
        description: string | null;
        servings: number | null;
        prep_minutes: number | null;
        steps: string[] | null;
        recipe_ingredients: {
          name: string;
          quantity: number | null;
          unit: UnitType | null;
          optional: boolean;
          product_id: string | null;
          position: number;
        }[];
      })
    | null;
};

/**
 * Los platos de hoy con sus ingredientes, para la pantalla Hoy. Aquí sí viajan
 * los pasos de la receta —para saber si hay modo cocinado— porque son una o dos
 * recetas y no las catorce de la semana; al navegador solo le llega si los hay.
 */
export async function getTodayMenu(): Promise<TodayEntry[]> {
  const householdId = await getActiveHouseholdId();
  if (!householdId) return [];
  const { data, error } = await createServerSupabaseClient()
    .from("menu_entries")
    .select(
      "id, date, meal_slot, position, recipe_id, free_text, cooked_at, skipped_at, skipped_reason, source, pinned, recipe:recipes(name, is_saved, source, description, servings, prep_minutes, steps, recipe_ingredients(name, quantity, unit, optional, product_id, position))",
    )
    .eq("household_id", householdId)
    .eq("date", todayLocalISO())
    .order("position", { ascending: true });
  if (error) throw error;

  const rows = (data ?? []) as unknown as TodayEntryRow[];
  return rows.map((r) => ({
    ...mapEntryRow(r),
    recipe:
      r.recipe && r.recipe_id
        ? {
            ref: { kind: r.recipe.is_saved ? "saved" : "menu", id: r.recipe_id },
            name: r.recipe.name,
            description: r.recipe.description,
            servings:
              r.recipe.servings && r.recipe.servings > 0 ? r.recipe.servings : 1,
            prepMinutes: r.recipe.prep_minutes,
            hasSteps: (r.recipe.steps ?? []).length > 0,
            ingredients: r.recipe.recipe_ingredients
              .toSorted((a, b) => a.position - b.position)
              .map((i) => ({
                name: i.name,
                productId: i.product_id,
                quantity: i.quantity === null ? null : Number(i.quantity),
                unit: i.unit,
                optional: i.optional,
              })),
          }
        : null,
  }));
}

export type WeekMenuWithEntries = {
  menu: WeekMenu | null;
  entries: MenuEntry[];
};

/**
 * Menús y entradas de VARIAS semanas de una vez (aplana el waterfall de /menus:
 * antes eran hasta 5 tandas secuenciales). Dos queries: los menús de todas las
 * semanas pedidas y, en un solo `.in`, todas sus entradas. Devuelve un mapa
 * week_start → { menu, entries } con una entrada por cada semana pedida (menu
 * null y entries vacío si esa semana no tiene menú).
 */
export async function getWeekMenusWithEntries(
  weeks: string[],
): Promise<Map<string, WeekMenuWithEntries>> {
  const result = new Map<string, WeekMenuWithEntries>();
  for (const w of weeks) result.set(w, { menu: null, entries: [] });
  if (weeks.length === 0) return result;

  const householdId = await getActiveHouseholdId();
  if (!householdId) return result;
  const supabase = createServerSupabaseClient();
  const { data: menus, error: menusErr } = await supabase
    .from("weekly_menus")
    .select("id, generated_by, week_start")
    .eq("household_id", householdId)
    .in("week_start", weeks);
  if (menusErr) throw menusErr;
  if (!menus || menus.length === 0) return result;

  const weekByMenuId = new Map<string, string>();
  for (const m of menus) {
    weekByMenuId.set(m.id, m.week_start);
    result.set(m.week_start, {
      menu: { id: m.id, generatedBy: m.generated_by },
      entries: [],
    });
  }

  const { data, error } = await supabase
    .from("menu_entries")
    .select(
      "menu_id, id, date, meal_slot, position, recipe_id, free_text, cooked_at, skipped_at, skipped_reason, source, pinned, recipe:recipes(name, is_saved, source)",
    )
    .eq("household_id", householdId)
    .in("menu_id", [...weekByMenuId.keys()])
    .order("date", { ascending: true })
    .order("meal_slot", { ascending: true })
    .order("position", { ascending: true });
  if (error) throw error;

  const rows = (data ?? []) as unknown as (EntryRow & { menu_id: string })[];
  for (const r of rows) {
    const week = weekByMenuId.get(r.menu_id);
    if (!week) continue;
    result.get(week)!.entries.push(mapEntryRow(r));
  }
  return result;
}

// ---------------------------------------------------------------------------
// Repaso de cocinado (R2)
// ---------------------------------------------------------------------------

/** Lo que el modo cocinado necesita saber de la entrada del menú de la que salió. */
export type MenuEntryForCooking = {
  id: string;
  /** Día para el que estaba planificado (ISO local). */
  date: string;
  cookedAt: string | null;
  /** Receta enlazada; null en un plato de texto libre. */
  recipeId: string | null;
};

/**
 * Una entrada del menú por id, para el modo cocinado. null si no existe o no es
 * del hogar activo.
 *
 * El `entrada` de la URL lo escribe quien quiera, así que esto es además la
 * comprobación de que apunta a algo del hogar: sin ella, la pantalla de cierre
 * ofrecería marcar como cocinada una entrada ajena y el fallo solo aparecería al
 * pulsar (la action sí acota, pero ya en el momento de celebrar).
 */
export async function getMenuEntryForCooking(
  entryId: string,
): Promise<MenuEntryForCooking | null> {
  const householdId = await getActiveHouseholdId();
  if (!householdId) return null;
  const supabase = createServerSupabaseClient();
  const { data, error } = await supabase
    .from("menu_entries")
    .select("id, date, cooked_at, recipe_id")
    .eq("household_id", householdId)
    .eq("id", entryId)
    .maybeSingle();
  if (error || !data) return null;
  return {
    id: data.id,
    date: data.date,
    cookedAt: data.cooked_at,
    recipeId: data.recipe_id,
  };
}

/**
 * De unas recetas dadas, cuáles tienen pasos escritos —o sea, cuáles se pueden
 * cocinar paso a paso—.
 *
 * Consulta aparte y no una columna más en la de la semana: los pasos NO viajan
 * en `getMenuEntries` a propósito (serían catorce recetas completas para que se
 * lea una). Aquí se le pasan solo las recetas de HOY, que son una o tres, y lo
 * que cruza al cliente es una lista de ids, no el texto.
 */
export async function getCookableRecipeIds(
  recipeIds: string[],
): Promise<string[]> {
  const unique = [...new Set(recipeIds)];
  if (unique.length === 0) return [];
  const householdId = await getActiveHouseholdId();
  if (!householdId) return [];
  const supabase = createServerSupabaseClient();
  const { data, error } = await supabase
    .from("recipes")
    .select("id, steps")
    .eq("household_id", householdId)
    .in("id", unique);
  if (error) return [];
  return (data ?? [])
    .filter((r) => (r.steps ?? []).length > 0)
    .map((r) => r.id);
}

/** Plato pasado del que aún no se sabe si se cocinó, tal como lo lista el repaso. */
export type PendingCheckinEntry = {
  id: string;
  date: string;
  slot: string;
  /** Nombre de la receta o el texto libre: lo que hay que enseñar en la fila. */
  name: string;
  /** Con receta hay descuento de inventario que proponer; con texto libre no. */
  recipeId: string | null;
};

/** Días hacia atrás que abarca el repaso. */
const CHECKIN_WINDOW_DAYS = 7;

/**
 * Platos del hogar activo pendientes de repaso: días ya pasados (nunca hoy: la
 * cena aún no ha ocurrido) sin `cooked_at` ni `skipped_at`, dentro de una ventana
 * de una semana. El rango CRUZA semanas a propósito —un lunes, el domingo
 * pendiente pertenece al menú de la semana anterior—, así que no se filtra por
 * `menu_id`. Lo resuelve el índice parcial `menu_entries_pending_checkin_idx`.
 *
 * Degrada en suave: si la consulta falla (p. ej. la migración aún no está
 * aplicada) devuelve lista vacía en vez de tumbar la página que la pide.
 *
 * `cache()` porque la piden los DOS avisos del shell (el repaso de platos y el
 * de despensa, que cede ante él) en cada página, y /menus una tercera vez: así
 * es una sola consulta por request. Solo memoiza dentro de un render; en una
 * Server Action se ejecuta siempre.
 */
export const getPendingCheckinEntries = cache(async (): Promise<
  PendingCheckinEntry[]
> => {
  const householdId = await getActiveHouseholdId();
  if (!householdId) return [];
  const today = todayLocalISO();
  const supabase = createServerSupabaseClient();
  const { data, error } = await supabase
    .from("menu_entries")
    .select("id, date, meal_slot, position, recipe_id, free_text, recipe:recipes(name)")
    .eq("household_id", householdId)
    .gte("date", shiftDays(today, -CHECKIN_WINDOW_DAYS))
    .lt("date", today)
    .is("cooked_at", null)
    .is("skipped_at", null)
    .order("date", { ascending: true })
    .order("meal_slot", { ascending: true })
    .order("position", { ascending: true });
  if (error) return [];

  const rows = (data ?? []) as unknown as {
    id: string;
    date: string;
    meal_slot: string;
    recipe_id: string | null;
    free_text: string | null;
    recipe: { name: string } | null;
  }[];
  return rows
    .map((r) => ({
      id: r.id,
      date: r.date,
      slot: r.meal_slot,
      name: r.recipe?.name ?? r.free_text ?? "",
      recipeId: r.recipe_id,
    }))
    // Una entrada sin nombre no se puede preguntar ("¿cocinaste …?").
    .filter((e) => e.name !== "");
});

/** Regla del menú tal como la consume la UI (con el nombre de la receta). */
export type MenuRule = {
  id: string;
  kind: MenuRuleKind;
  recipeId: string | null;
  recipeName: string | null;
  value: number | null;
  textRule: string | null;
  /** Solo en 'skip_slot': 0 = lunes … 6 = domingo. */
  weekday: number | null;
  /** Solo en 'skip_slot': el hueco que no se planifica. */
  mealSlot: string | null;
  active: boolean;
  createdAt: string;
};

type MenuRuleRow = {
  id: string;
  kind: string;
  recipe_id: string | null;
  value: number | null;
  text_rule: string | null;
  weekday: number | null;
  meal_slot: string | null;
  active: boolean;
  created_at: string;
  recipe: { name: string } | null;
};

/**
 * Reglas del hogar ACTIVO (activas e inactivas) para la sección "Reglas del
 * menú". Devolver también las inactivas permite reactivarlas desde la UI.
 */
export async function getMenuRules(): Promise<MenuRule[]> {
  const householdId = await getActiveHouseholdId();
  if (!householdId) return [];
  const supabase = createServerSupabaseClient();
  const { data, error } = await supabase
    .from("menu_rules")
    .select(
      "id, kind, recipe_id, value, text_rule, weekday, meal_slot, active, created_at, recipe:recipes(name)",
    )
    .eq("household_id", householdId)
    .order("active", { ascending: false })
    .order("created_at", { ascending: true });
  if (error) throw error;

  const rows = (data ?? []) as unknown as MenuRuleRow[];
  return rows.map((r) => ({
    id: r.id,
    kind: r.kind as MenuRuleKind,
    recipeId: r.recipe_id,
    recipeName: r.recipe?.name ?? null,
    value: r.value,
    textRule: r.text_rule,
    weekday: r.weekday,
    mealSlot: r.meal_slot,
    active: r.active,
    createdAt: r.created_at,
  }));
}

// ---------------------------------------------------------------------------
// Preferencias del menú del hogar (N3)
// ---------------------------------------------------------------------------

export type MenuGoal = "balanced" | "light" | "muscle" | "gain";
export type DietStyle = "omnivore" | "vegetarian" | "vegan" | "gluten_free";

export type MenuPrefs = {
  goal: MenuGoal;
  dietStyle: DietStyle;
  avoidText: string | null;
  servings: number;
  planBreakfast: boolean;
  /**
   * El repaso proactivo de platos pasados está activo para el hogar (R3). Sin
   * fila de preferencias vale `true`: el repaso es la razón de ser de la feature
   * y quien no lo quiera lo apaga.
   */
  checkinEnabled: boolean;
  /** Alguien de la casa ha dicho ya cómo se come: hay fila. */
  configured: boolean;
};

/** Defaults del perfil de menús cuando el hogar aún no lo ha configurado. */
export const DEFAULT_MENU_PREFS: MenuPrefs = {
  goal: "balanced",
  dietStyle: "omnivore",
  avoidText: null,
  servings: 2,
  planBreakfast: false,
  checkinEnabled: true,
  configured: false,
};

/**
 * Preferencias del menú del hogar ACTIVO. Sin fila → defaults con
 * `configured: false`, y entonces la app lo pregunta antes de pedirle platos a la IA
 * (`HowYouEat`). Sin el filtro por hogar, un usuario con preferencias en dos
 * hogares recibía dos filas y `.maybeSingle()` fallaba.
 *
 * `cache()`: en /menus la piden la página y el aviso del repaso del shell.
 */
export const getMenuPrefs = cache(async (): Promise<MenuPrefs> => {
  const householdId = await getActiveHouseholdId();
  if (!householdId) return DEFAULT_MENU_PREFS;
  const supabase = createServerSupabaseClient();
  const { data, error } = await supabase
    .from("household_menu_prefs")
    .select(
      "goal, diet_style, avoid_text, servings, plan_breakfast, checkin_enabled",
    )
    .eq("household_id", householdId)
    .maybeSingle();
  if (error) throw error;
  if (!data) return DEFAULT_MENU_PREFS;
  return {
    goal: data.goal as MenuGoal,
    dietStyle: data.diet_style as DietStyle,
    avoidText: data.avoid_text,
    servings: data.servings,
    planBreakfast: data.plan_breakfast,
    checkinEnabled: data.checkin_enabled,
    configured: true,
  };
});

