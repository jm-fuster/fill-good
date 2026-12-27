/**
 * Comprobaciones de cuánto aguanta lo fresco sin fecha. Lo ejecuta
 * `npm run check:aguanta` (ver `scripts/check-shelf-life.mjs`).
 *
 * Prueba con NOMBRES REALES (el catálogo sembrado, los de tickets y los que
 * escriben los hogares, medidos el 24-dic-2026) los dos módulos que deciden qué se
 * dice de algo que nadie ha fechado:
 *
 *   · `inventory/shelf-life.ts`: cuántos días le tocan a un nombre. Lo que se fija
 *     es sobre todo lo que se CALLA. Un nombre sin cálculo no molesta a nadie; un
 *     «Mejor gastar hoy» en una lata de atún enseña a no mirar los avisos buenos.
 *   · `inventory/status.ts`: cuándo se empieza a avisar, cuándo se deja y con qué
 *     palabras. Que nunca diga «caducado» es lo que separa una orientación de un
 *     dato, y con las dos frases siendo `string` no hay tipo que lo defienda.
 *
 * Lo que NO se prueba: quién escribe el día en que entró cada cosa (eso, en
 * `check:guardas` y `check:alexa`), el texto del aviso diario (`check:fechas`), ni
 * si a una casa en concreto los tomates le duran más.
 */
import {
  estimateFreshness,
  restocked,
  shelfLifeDays,
} from "@/features/inventory/shelf-life";
import {
  dueOf,
  freshnessLabel,
  getInventoryStatus,
  readFreshness,
  urgencyRank,
} from "@/features/inventory/status";
import { shiftDays, todayLocalISO } from "@/lib/dates";

let fallos = 0;
function check(nombre: string, condicion: boolean, extra?: unknown) {
  if (condicion) {
    console.log(`  ok    ${nombre}`);
  } else {
    fallos += 1;
    console.log(
      `  FALLO ${nombre}`,
      extra === undefined ? "" : JSON.stringify(extra),
    );
  }
}

function seccion(titulo: string) {
  console.log(`\n${titulo}`);
}

/** Todos estos nombres aguantan esos días (null = no se calcula nada). */
function aguantan(dias: number | null, nombres: string) {
  for (const nombre of nombres.split(" | ")) {
    const real = shelfLifeDays(nombre);
    check(`«${nombre}» → ${dias ?? "nada"}`, real === dias, { real });
  }
}

seccion("Carne, pescado y pan");
aguantan(2, "Pechugas de pollo | Alitas de pollo | Carne picada | Merluza | Salmón");
aguantan(2, "Pollo troceado para paella | Lubina en filete 180g con piel | Filete de pavo");
aguantan(4, "Entrecot de añojo | Lomo de cerdo | Carrilleras | Pierna de cordero");
aguantan(3, "Pan | Pan de pueblo");
aguantan(2, "Barra de pan | Baguette");
aguantan(10, "Pan de molde | Pan de hamburguesa");

seccion("Fruta, verdura y nevera");
aguantan(3, "Fresas | Fresón 500g");
aguantan(5, "Plátanos | Aguacate | Brócoli | Champiñón bandeja 300g | Canónigos y rúcula");
aguantan(7, "Lechuga | Tomate cherry | Tomates | Calabacines | Pera conferencia");
aguantan(21, "Manzanas | Zanahorias | Huevos | Media docena de huevos | Yogur griego");
aguantan(14, "Pimiento italiano | Mozzarella | Kiwi");

seccion("El mismo nombre, cortado o picado, aguanta menos");
aguantan(4, "Sandía partida | Media sandía | Puerro cortado bolsa");
aguantan(2, "Carne picada de ternera | Ternera picada");

seccion("Lo que se calla: conservas, embutido, congelados, preparados y lo que no es comida");
aguantan(null, "Atún en lata | Atún claro pack 3 | Mejillones | Tomate frito | Tomate Orlando");
aguantan(null, "Garbanzos cocidos | Espárragos blancos | Pimientos del piquillo | Pasas");
aguantan(null, "Chorizo | Jamón | Lomo embuchado | Pechuga de pavo | Salmón ahumado");
aguantan(null, "Gambas congeladas | Guisantes congelados | Leche entera | Pan rallado");
aguantan(null, "Croquetas de pollo | Caldo de pollo | Pizza de atún | Ensaladilla");
aguantan(null, "Yogur helado | Chips de manzana | Zumo de naranja | Crema de cacahuete");
aguantan(null, "Champú de huevo | Detergente limón | Papel de cocina | Bolsas de basura");
aguantan(null, "Pan de ajo | Pan The Rustik Bakery 400g | Cabeza de lomo | Cebollas | Patatas");

seccion("Cuándo se calcula");
const hoy = todayLocalISO();
const fila = {
  location: "fridge" as const,
  quantity: 1,
  expiry_date: null,
  stocked_at: hoy,
};
{
  const pollo = estimateFreshness("Pollo", fila);
  check("cuenta desde el día en que entró", pollo?.until === shiftDays(hoy, 2), pollo);
  check(
    "con fecha del envase no se calcula nada: manda ella",
    estimateFreshness("Pollo", { ...fila, expiry_date: shiftDays(hoy, 9) }) === null,
  );
  check(
    "ni en el congelador, ni sin existencias, ni sin saber cuándo entró",
    estimateFreshness("Pollo", { ...fila, location: "freezer" }) === null &&
      estimateFreshness("Pollo", { ...fila, quantity: 0 }) === null &&
      estimateFreshness("Pollo", { ...fila, stocked_at: null }) === null,
  );
}
check(
  "al reponer algo que estaba a cero se van la fecha y la marca de lo que se acabó",
  JSON.stringify(restocked(true)) ===
    JSON.stringify({ stocked_at: hoy, expiry_date: null, use_soon: false }),
);
check(
  "y si quedaba algo no se tocan, porque de eso también hablan",
  JSON.stringify(restocked(false)) === JSON.stringify({ stocked_at: hoy }),
);

seccion("Qué se dice, día a día");
/** Lo que se lee de algo que aguanta `dias` y entró hace `hace`. */
function leido(dias: number, hace: number): string {
  const fresco = readFreshness({ until: shiftDays(hoy, dias - hace), days: dias });
  return fresco ? `${fresco.state}: ${freshnessLabel(fresco)}` : "nada";
}
{
  const pollo = [0, 1, 2, 3, 4, 5].map((hace) => leido(2, hace));
  check(
    "el pollo no avisa recién comprado, sí al día siguiente, y al quinto se calla",
    pollo.join(" / ") ===
      "ok: Aguanta unos 2 días / soon: Aguanta un día más / soon: Mejor gastar hoy / " +
        "past: Mira si sigue bien / past: Mira si sigue bien / nada",
    pollo,
  );
  const manzana = [17, 18, 21, 28, 29].map((hace) => leido(21, hace).split(":")[0]);
  check(
    "lo que dura tres semanas avisa con tres días, y no insiste más de una semana",
    manzana.join(" ") === "ok soon soon past nada",
    manzana,
  );
}

seccion("Una fecha, una aproximación y la marca «consumir pronto»");
{
  const pasado = { until: shiftDays(hoy, -1), days: 7 };
  const conFecha = (dias: number, useSoon = false) =>
    dueOf({ expiryDate: shiftDays(hoy, dias), estimate: null, useSoon });
  check(
    "solo caduca lo que tiene fecha",
    conFecha(-1)?.state === "expired" &&
      dueOf({ expiryDate: null, estimate: pasado, useSoon: false })?.state === "soon",
  );
  check(
    "una aproximación no entra en «Caducados», sí en «Gastar pronto»",
    (() => {
      const s = getInventoryStatus({
        quantity: 1,
        expiryDate: null,
        estimate: pasado,
        unseenFor: null,
        useSoon: false,
        minQuantity: null,
      });
      return s.soon && !s.expired;
    })(),
  );
  check(
    "la marca gana a una fecha lejana, y no a una que ya urge",
    conFecha(40, true)?.label === "Consumir pronto" &&
      conFecha(1, true)?.label === "Caduca mañana",
  );
  check(
    "sin fecha, sin cálculo y sin marca no se dice nada",
    dueOf({ expiryDate: null, estimate: null, useSoon: false }) === null,
  );
}

seccion("Lo que puede que ya no quede");
{
  const estado = (extra: Partial<Parameters<typeof getInventoryStatus>[0]>) =>
    getInventoryStatus({
      quantity: 1,
      expiryDate: null,
      estimate: null,
      unseenFor: "3 semanas",
      useSoon: false,
      minQuantity: null,
      ...extra,
    });
  const marcado = estado({ useSoon: true, minQuantity: 2 });
  check(
    "ni se manda gastar ni se dice que quedan pocas",
    marcado.doubtful && !marcado.soon && !marcado.low && !marcado.out,
    marcado,
  );
  const caducado = estado({ expiryDate: shiftDays(hoy, -9) });
  check("que ha caducado sí, que eso lo pone el envase", caducado.expired && caducado.doubtful, caducado);
  const agotado = estado({ quantity: 0 });
  check("y de lo agotado no se duda", agotado.out && !agotado.doubtful, agotado);

  const orden = [
    caducado,
    estado({ unseenFor: null, useSoon: true }),
    estado({ unseenFor: null }),
    estado({}),
    agotado,
  ].map(urgencyRank);
  check(
    "en el inventario va detrás de lo que se sabe que hay, y delante de lo agotado",
    orden.join(" ") === "0 1 2 3 4",
    orden,
  );
}

console.log(
  fallos === 0
    ? "\nLo que aguanta lo fresco: todo en orden.\n"
    : `\nLo que aguanta lo fresco: ${fallos} fallo(s).\n`,
);
process.exit(fallos === 0 ? 0 : 1);
