/**
 * Lo que hacen los botones de la ficha de un plato en Hoy, «Qué puedes cocinar» y «Mis
 * recetas» (`recipes/cookable-actions.ts`). Lo ejecuta `npm run check:guardas`, que es quien
 * sustituye Supabase y Clerk; la base con memoria es la de `list-server.check.ts`.
 *
 * Lo que más se vigila es lo que pasa cuando la pantalla tiene un rato y la otra
 * persona ha estado haciendo cosas: que un plato no acabe dos veces en el menú ni
 * dos veces en el recetario, y que no se apunte en la lista algo que ya está.
 */
import { getSeedRecipeById } from "@/features/recipes/seed";
import {
  addDishMissingToListAction,
  getDishStepsAction,
  planDishTodayAction,
  planRecipeAction,
  savePackRecipeAction,
} from "@/features/recipes/cookable-actions";
import type { DishRef } from "@/features/recipes/cookable";
import { getWeekStart, shiftDays, todayLocalISO } from "@/lib/dates";
import { normalizeName } from "@/lib/normalize";
import { enMemoria, uuid, type Fila } from "./list-server.check";

type Check = (nombre: string, condicion: boolean, extra?: unknown) => void;

const LISTA = uuid(1);
const PATATAS = uuid(21);
const HUEVOS = uuid(22);
const CEBOLLAS = uuid(23);
const MIA = uuid(31);

const TORTILLA: DishRef = { kind: "seed", id: "tortilla-de-patatas" };
const mia = (id: string): DishRef => ({ kind: "saved", id });
const clave = (id: string) => `p:${id}`;

const producto = (id: string, name: string, household_id = "h1"): Fila => ({
  id,
  household_id,
  name,
  normalized_name: normalizeName(name),
  default_unit: "ud",
  pack_size: null,
});

const receta = (id: string, name: string, columnas: Fila = {}): Fila => ({
  id,
  household_id: "h1",
  name,
  normalized_name: normalizeName(name),
  is_saved: true,
  meal_types: ["lunch", "dinner"],
  ...columnas,
});

/** Una casa con huevos y sin patatas ni cebollas. */
function casa(tablas: Record<string, Fila[]> = {}) {
  return enMemoria({
    household_members: [
      {
        user_id: "u1",
        role: "owner",
        joined_at: "2026-01-01T00:00:00Z",
        household: { id: "h1", name: "Casa", invite_code: "A", created_at: "2026-01-01T00:00:00Z" },
      },
    ],
    shopping_lists: [{ id: LISTA, household_id: "h1", name: "Lista", status: "active" }],
    products: [
      producto(PATATAS, "Patatas"),
      producto(HUEVOS, "Huevos"),
      producto(CEBOLLAS, "Cebollas"),
    ],
    inventory_items: [
      { id: uuid(41), household_id: "h1", product_id: HUEVOS, quantity: 6, unit: "ud" },
    ],
    ...tablas,
  }).tablas;
}

export async function checkCookableActions(check: Check): Promise<void> {
  console.log("\nPoner un plato en el menú de hoy");
  {
    const t = casa();
    const r = await planDishTodayAction(TORTILLA);
    const [entrada] = t.menu_entries ?? [];
    check("un plato del pack queda en el menú de hoy", !r.error && entrada?.date === todayLocalISO() && entrada.household_id === "h1", { r, entrada });
    check(
      "y guardado como receta del hogar, que es a lo que apunta el menú",
      r.saved === true && t.recipes?.length === 1 && entrada?.recipe_id === t.recipes[0]!.id,
      { r, recetas: t.recipes },
    );
    const pack = getSeedRecipeById(TORTILLA.id)!;
    check("con sus ingredientes", t.recipe_ingredients?.length === pack.ingredients.length, t.recipe_ingredients);
    check(
      "y con sus pasos y sus minutos, que es lo que se abre al ir a cocinarlo",
      JSON.stringify(t.recipes?.[0]?.steps) === JSON.stringify(pack.steps) && t.recipes?.[0]?.prep_minutes === pack.prepMinutes,
      t.recipes,
    );
    check("y dice en qué comida", r.slot === entrada?.meal_slot, { r, entrada });

    const otra = await planDishTodayAction(TORTILLA);
    check("pedirlo otra vez no lo pone dos veces, y lo dice", otra.already === true && t.menu_entries!.length === 1, otra);
    check("ni guarda la receta dos veces", !otra.saved && t.recipes!.length === 1, t.recipes);

    entrada!.skipped_at = todayLocalISO();
    const vuelta = await planDishTodayAction(TORTILLA);
    check("si se descartó hoy, se puede volver a poner", !vuelta.already && t.menu_entries!.length === 2, vuelta);
  }
  {
    const t = casa({ recipes: [receta(MIA, "Tortilla de patatas")] });
    const r = await planDishTodayAction(TORTILLA);
    check(
      "si la casa ya tiene esa receta, va la suya",
      r.ok === true && !r.saved && t.recipes!.length === 1 && t.menu_entries![0]!.recipe_id === MIA,
      { r, entradas: t.menu_entries },
    );
  }
  {
    const t = casa({ recipes: [receta(MIA, "Ajena", { household_id: "h2" })] });
    const r = await planDishTodayAction({ kind: "saved", id: MIA });
    check("una receta de otro hogar no se pone", Boolean(r.error) && !t.menu_entries?.length, r);
    const nada = await planDishTodayAction({ kind: "seed", id: "no-existe" });
    check("ni un plato que no existe", Boolean(nada.error) && !t.menu_entries?.length, nada);
  }
  for (const plan_breakfast of [true, false]) {
    const t = casa({
      recipes: [receta(MIA, "Gachas", { meal_types: ["breakfast"] })],
      household_menu_prefs: [{ household_id: "h1", diet_style: "omnivore", plan_breakfast }],
    });
    const r = await planDishTodayAction({ kind: "saved", id: MIA });
    const slot = t.menu_entries?.[0]?.meal_slot;
    check(
      plan_breakfast
        ? "lo que es de desayuno va al desayuno"
        : "salvo que la casa no lo planifique: ahí no se vería",
      !r.error && (slot === "breakfast") === plan_breakfast,
      { r, slot },
    );
  }

  console.log("\nPoner una receta en el día que se elija");
  {
    const t = casa({ recipes: [receta(MIA, "Lentejas"), receta(uuid(32), "Pisto")] });
    const entradas = () => t.menu_entries ?? [];
    const semana = (date: string) => getWeekStart(new Date(`${date}T00:00:00`));
    /** ¿Cada plato está en el menú de la semana de su día? */
    const enSuSemana = () =>
      entradas().every(
        (e) => t.weekly_menus!.find((m) => m.id === e.menu_id)?.week_start === semana(e.date as string),
      );
    const manana = shiftDays(todayLocalISO(), 1);
    const lejos = shiftDays(manana, 7);

    const r = await planRecipeAction(mia(MIA), manana, "dinner");
    const [entrada] = entradas();
    check(
      "queda en ese día y en esa comida",
      !r.error && !r.already && entrada?.recipe_id === MIA && entrada.date === manana && entrada.meal_slot === "dinner",
      { r, entrada },
    );
    await planRecipeAction(mia(MIA), lejos, "lunch");
    check(
      "si cae en otra semana, en el menú de esa semana",
      entradas().length === 2 && t.weekly_menus!.length === 2 && enSuSemana(),
      { menus: t.weekly_menus, entradas: entradas() },
    );

    const otra = await planRecipeAction(mia(MIA), manana, "dinner");
    check("pedirlo otra vez no la pone dos veces, y lo dice", otra.already === true && entradas().length === 2, otra);
    const comida = await planRecipeAction(mia(MIA), manana, "lunch");
    const junto = await planRecipeAction(mia(uuid(32)), manana, "dinner");
    check(
      "en otra comida del mismo día sí, y otra receta en esa misma cena también",
      !comida.already && !junto.already && entradas().length === 4,
      { comida, junto },
    );

    entrada!.skipped_at = manana;
    const vuelta = await planRecipeAction(mia(MIA), manana, "dinner");
    check("si la de esa cena se descartó, se puede volver a poner", !vuelta.already && entradas().length === 5, vuelta);
  }
  {
    const t = casa({
      recipes: [
        receta(MIA, "Lentejas"),
        receta(uuid(32), "La del menú", { is_saved: false }),
        receta(uuid(33), "Ajena", { household_id: "h2" }),
      ],
    });
    const hoy = todayLocalISO();
    const manana = shiftDays(hoy, 1);
    const ayer = await planRecipeAction(mia(MIA), shiftDays(hoy, -1), "dinner");
    check("un día que ya pasó, no", Boolean(ayer.error) && !t.menu_entries?.length && !t.weekly_menus?.length, ayer);
    const malas = [
      await planRecipeAction(mia(uuid(33)), manana, "dinner"),
      await planRecipeAction(mia(uuid(32)), manana, "dinner"),
      await planRecipeAction(mia(uuid(98)), manana, "dinner"),
      await planRecipeAction(mia("lentejas"), manana, "dinner"),
      await planRecipeAction(mia(MIA), "2027-02-30", "dinner"),
      await planRecipeAction(mia(MIA), manana, "merienda"),
    ];
    check(
      "ni una receta de otro hogar o que no esté guardada, ni un día o una comida que no existen",
      malas.every((r) => Boolean(r.error) && !r.ok) && !t.menu_entries?.length,
      { malas, entradas: t.menu_entries },
    );
    const hoyMismo = await planRecipeAction(mia(MIA), hoy, "dinner");
    check("hoy sí", !hoyMismo.error && t.menu_entries?.length === 1, hoyMismo);
  }
  {
    const t = casa();
    const manana = shiftDays(todayLocalISO(), 1);
    const ayer = await planRecipeAction(TORTILLA, shiftDays(todayLocalISO(), -1), "dinner");
    const nada = await planRecipeAction({ kind: "seed", id: "no-existe" }, manana, "dinner");
    check(
      "una de la app en un día que ya pasó ni se pone ni se guarda, y una que no existe tampoco",
      Boolean(ayer.error && nada.error) && !t.recipes?.length && !t.menu_entries?.length,
      { ayer, nada, recetas: t.recipes },
    );
    const r = await planRecipeAction(TORTILLA, manana, "dinner");
    check(
      "en uno que vale se guarda y se pone, y lo dice",
      r.saved === true && t.recipes!.length === 1 && t.menu_entries?.[0]?.recipe_id === t.recipes![0]!.id && t.menu_entries[0].date === manana,
      { r, recetas: t.recipes, entradas: t.menu_entries },
    );
    const otroDia = await planRecipeAction(TORTILLA, shiftDays(manana, 1), "lunch");
    check(
      "en otro día va la misma, sin guardarla otra vez",
      otroDia.ok === true && !otroDia.saved && t.recipes!.length === 1 && t.menu_entries!.every((e) => e.recipe_id === t.recipes![0]!.id) && t.menu_entries!.length === 2,
      { otroDia, recetas: t.recipes },
    );
    const repetida = await planRecipeAction(TORTILLA, manana, "dinner");
    check("ni ponerla dos veces donde ya está", repetida.already === true && t.menu_entries!.length === 2, repetida);
  }

  console.log("\nGuardar una receta de la app");
  {
    const t = casa({ recipes: [receta(MIA, "Tortilla de patatas", { household_id: "h2" })] });
    const pack = getSeedRecipeById(TORTILLA.id)!;
    const suyas = () => t.recipes!.filter((r) => r.household_id === "h1");
    const r = await savePackRecipeAction(TORTILLA.id);
    check(
      "queda en las de la casa con sus ingredientes y sus pasos, aunque otra casa tenga una igual",
      r.ok === true && !r.already && suyas().length === 1 && suyas()[0]!.is_saved === true && JSON.stringify(suyas()[0]!.steps) === JSON.stringify(pack.steps) && t.recipe_ingredients?.length === pack.ingredients.length,
      { r, recetas: t.recipes },
    );
    check("y no la pone en ningún menú", !t.menu_entries?.length, t.menu_entries);
    const otra = await savePackRecipeAction(TORTILLA.id);
    check("si ya la ha guardado la otra persona, vale la suya, y lo dice", otra.ok === true && otra.already === true && suyas().length === 1, otra);
    const nada = await savePackRecipeAction("no-existe");
    check("una que no existe, no", Boolean(nada.error) && suyas().length === 1, nada);
  }

  console.log("\nVer cómo se cocina un plato");
  {
    const t = casa({
      recipes: [
        receta(MIA, "La mía", { steps: ["Fríe el huevo."], steps_source: "manual" }),
        receta(uuid(32), "La del menú", { is_saved: false, steps: ["Cuece el arroz."], steps_source: "ai" }),
        receta(uuid(33), "Ajena", { household_id: "h2", steps: ["Secreto."] }),
      ],
    });
    const pack = await getDishStepsAction(TORTILLA);
    check(
      "uno del pack enseña los suyos, y no guarda nada",
      JSON.stringify(pack.steps) === JSON.stringify(getSeedRecipeById(TORTILLA.id)!.steps) && pack.fromAi === false && t.recipes!.length === 3,
      pack,
    );
    const mia = await getDishStepsAction({ kind: "saved", id: MIA });
    check("uno de la casa, los que escribió la casa", mia.steps?.join() === "Fríe el huevo." && mia.fromAi === false, mia);
    const menu = await getDishStepsAction({ kind: "menu", id: uuid(32) });
    check("y si los escribió la IA, lo dice", menu.steps?.join() === "Cuece el arroz." && menu.fromAi === true, menu);
    const ajena = await getDishStepsAction({ kind: "saved", id: uuid(33) });
    const nada = await getDishStepsAction({ kind: "seed", id: "no-existe" });
    check("los de otro hogar no, ni los de un plato que no existe", Boolean(ajena.error && nada.error) && !ajena.steps && !nada.steps, { ajena, nada });
  }

  console.log("\nApuntar en la lista lo que le falta a un plato");
  {
    const t = casa();
    const r = await addDishMissingToListAction(TORTILLA, [clave(PATATAS), clave(CEBOLLAS)]);
    const apuntado = () => (t.shopping_list_items ?? []).map((i) => i.product_id);
    check(
      "se apunta lo que falta, enlazado a su producto",
      r.added === 2 && apuntado().join() === [PATATAS, CEBOLLAS].join(),
      { r, lista: t.shopping_list_items },
    );
    const otra = await addDishMissingToListAction(TORTILLA, [clave(PATATAS), clave(CEBOLLAS)]);
    check("repetirlo no apunta nada más", otra.added === 0 && apuntado().length === 2, otra);
  }
  {
    // Las claves las manda el móvil: solo eligen entre lo que falta de verdad.
    const t = casa();
    const r = await addDishMissingToListAction(TORTILLA, [
      clave(PATATAS),
      clave(HUEVOS),
      clave(uuid(99)),
      "n:sal",
    ]);
    check(
      "lo que hay en casa, la sal o algo de otro plato no se apuntan",
      r.added === 1 && t.shopping_list_items!.length === 1,
      t.shopping_list_items,
    );
  }
  {
    const t = casa({
      recipes: [receta(MIA, "Revuelto")],
      recipe_ingredients: [
        { recipe_id: MIA, household_id: "h1", name: "Huevos", product_id: HUEVOS, unit: "ud" },
        { recipe_id: MIA, household_id: "h1", name: "Setas de cardo", product_id: null, unit: "g" },
      ],
    });
    const r = await addDishMissingToListAction({ kind: "saved", id: MIA }, ["n:setas de cardo"]);
    check(
      "con una receta de la casa, igual, aunque no sea un producto suyo",
      r.added === 1 && t.shopping_list_items![0]!.name === "Setas de cardo",
      { r, lista: t.shopping_list_items },
    );
  }
}
