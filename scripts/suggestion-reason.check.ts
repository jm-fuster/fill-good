/**
 * Comprobaciones del motivo con el que se anuncia una sugerencia de compra. Lo
 * ejecuta `npm run check:motivos` (ver `scripts/check-suggestion-reason.mjs`, que
 * lo empaqueta con esbuild porque esto es TypeScript y tira del alias `@/`).
 *
 * Prueba `suggestionReasonLabel` / `suggestionReasonShort` de
 * `src/features/shopping-list/suggestion-reason.ts`, y existe por un acoplamiento
 * que no se ve leyendo esa función sola: en `getSuggestions` la fuente
 * "low_stock" gana la precedencia (manda la regla que escribió el usuario), así
 * que ABSORBE también los productos que se han quedado a CERO teniendo mínimo. El
 * rótulo lo desmiente mirando el `stock`, porque anunciar «bajo tu mínimo» de algo
 * que no queda es falso.
 *
 * Sin esta comprobación, la rama `stock <= 0` de `case "low_stock"` parece código
 * muerto —el motivo ya dice "low_stock", ¿para qué mirar el stock?— y es justo lo
 * que alguien borra limpiando. El compilador no se enteraría (los tipos siguen
 * cuadrando) y el lint tampoco: el fallo es un texto que miente, y solo se ve en
 * la pantalla del usuario. El mismo rótulo lo comparten `/lista`, el
 * autocompletado, el modo compra y el paso de «¿lo apuntamos?» al cocinar, o sea
 * que la mentira saldría en cuatro sitios a la vez.
 *
 * Prueba también cuánto se propone y cómo se dice (`suggested-quantity.ts`), que
 * sale en los mismos sitios al lado del motivo, y qué da la lista por hecho que hay en
 * casa (`home-stock.ts`): lo que puede que ya no quede no cuenta, y de eso se dice que
 * puede que no quede, no que se haya agotado.
 *
 * Lo que NO se prueba aquí: qué fuente reclama cada producto (vive en `getSuggestions`
 * y `getRestockCandidates`, contra la base: `check:guardas`) ni el pintado.
 */
import { homeStock, stillThere } from "@/features/shopping-list/home-stock";
import type { SuggestionReason } from "@/features/shopping-list/queries";
import {
  suggestedQuantityFor,
  suggestedQuantityLabel,
} from "@/features/shopping-list/suggested-quantity";
import {
  suggestionReasonLabel,
  suggestionReasonShort,
} from "@/features/shopping-list/suggestion-reason";
import type { UnitType } from "@/lib/supabase/types";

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

/** Lo mínimo que el rótulo necesita (el `ReasonSource` del módulo). */
function fuente(
  reason: SuggestionReason,
  stock: number,
  intervalDays?: number,
  doubtful = false,
) {
  return { reason, stock, intervalDays, doubtful };
}
const dudosa = (reason: SuggestionReason) => fuente(reason, 0, undefined, true);

/** Comprueba el texto largo y de paso que ninguna rama devuelve vacío. */
function rotulo(nombre: string, fuente: Parameters<typeof suggestionReasonLabel>[0], esperado: string) {
  const real = suggestionReasonLabel(fuente);
  check(`${nombre} → «${real}»`, real === esperado, { esperado, real });
}

seccion("Se ha quedado a cero");
// El caso que motivó todo esto: con mínimo definido llega como "low_stock".
rotulo("con mínimo definido, manda el hecho", fuente("low_stock", 0), "Se ha agotado");
rotulo("sin mínimo, por su propia fuente", fuente("out_of_stock", 0), "Se ha agotado");
check(
  "las dos fuentes dicen LO MISMO a cero (el usuario no ve la diferencia)",
  suggestionReasonLabel(fuente("low_stock", 0)) ===
    suggestionReasonLabel(fuente("out_of_stock", 0)),
);

seccion("Puede que ya no quede");
rotulo("nadie ha dicho que se acabara", dudosa("out_of_stock"), "Puede que ya no quede");
rotulo("y con mínimo definido, lo mismo", dudosa("low_stock"), "Puede que ya no quede");
rotulo("que ha caducado lo pone el envase", dudosa("expired"), "Se te ha caducado");

seccion("Queda algo");
rotulo("bajo el mínimo, nombra la regla del usuario", fuente("low_stock", 1.5), "Bajo tu mínimo");
// La concordancia no se puede acertar sin saber el género y el número del
// producto (arroz, leche, huevos), así que el rótulo no debe intentarlo.
for (const texto of [
  suggestionReasonLabel(fuente("low_stock", 1.5)),
  suggestionReasonLabel(fuente("low_stock", 3)),
]) {
  check(
    `«${texto}» evita la concordancia con el producto`,
    !/pocas|pocos|poca\b|poco\b/i.test(texto),
    { texto },
  );
}

seccion("Las otras dos fuentes");
rotulo("caducado", fuente("expired", 2), "Se te ha caducado");
rotulo("cadencia con mediana", fuente("restock", 3, 14), "Sueles comprarlo cada ~14 días");
rotulo("cadencia sin mediana", fuente("restock", 3), "Toca reponer");

seccion("Versión corta (autocompletado)");
check(
  "la cadencia se abrevia",
  suggestionReasonShort(fuente("restock", 3, 14)) === "cada ~14 días",
  { real: suggestionReasonShort(fuente("restock", 3, 14)) },
);
check(
  "el resto reutiliza el texto largo, con el cero incluido",
  suggestionReasonShort(fuente("low_stock", 0)) === "Se ha agotado",
  { real: suggestionReasonShort(fuente("low_stock", 0)) },
);

seccion("Ninguna rama se queda muda");
for (const reason of [
  "low_stock",
  "expired",
  "out_of_stock",
  "restock",
] as const) {
  for (const stock of [0, 2]) {
    const real = suggestionReasonLabel(fuente(reason, stock));
    check(`${reason} con stock ${stock} dice algo`, real.trim().length > 0, {
      real,
    });
  }
}

seccion("Qué da la lista por hecho que hay en casa");
{
  const AHORA = Date.parse("2026-12-25T10:00:00.000Z");
  const hace = (dias: number) => new Date(AHORA - dias * 86_400_000).toISOString();
  /** Tomates de la nevera (aguantan una semana), vistos hace esos días. */
  const lote = (dias: number, quantity = 2, over: { location?: "freezer"; expiry_date?: string } = {}) => ({
    product_id: "tomates",
    product: { name: "Tomates" },
    location: "fridge" as const,
    expiry_date: null,
    reviewed_at: null,
    updated_at: hace(dias),
    quantity,
    ...over,
  });
  const hay = (...lotes: ReturnType<typeof lote>[]) => {
    const h = homeStock(lotes, "2026-12-25", AHORA).get("tomates");
    return h ? [h.stock, h.doubtful && "dudoso", h.expired && "caducado"].filter((x) => x !== false).join(" ") : "nunca";
  };
  const casos: [string, string, string][] = [
    ["lo de ayer cuenta", hay(lote(1)), "2"],
    ["lo de hace tres semanas no, y se sabe que es una duda", hay(lote(21)), "0 dudoso"],
    ["si queda de otro sitio, manda eso", hay(lote(21), lote(60, 3, { location: "freezer" })), "3"],
    ["da igual el orden", hay(lote(60, 3, { location: "freezer" }), lote(21)), "3"],
    ["lo que está a cero se acabó, sin dudas", hay(lote(21, 0)), "0"],
    ["ni con otro lote a cero delante", hay(lote(1, 0), lote(21)), "0 dudoso"],
    ["ni detrás", hay(lote(21), lote(1, 0)), "0 dudoso"],
    ["caducado es un hecho, cuente o no", hay(lote(21, 2, { expiry_date: "2026-12-10" })), "0 dudoso caducado"],
    ["pero de lo que está a cero no caduca nada", hay(lote(21, 0, { expiry_date: "2026-12-10" })), "0"],
    ["el día que caduca aún vale", hay(lote(1, 2, { expiry_date: "2026-12-25" })), "2"],
    ["y lo que nunca ha estado en casa no sale", hay(), "nunca"],
  ];
  for (const [nombre, real, esperado] of casos) {
    check(`${nombre} → ${real}`, real === esperado, { esperado, real });
  }
  check(
    "al apuntarlo se avisa solo de lo que aún puede estar",
    stillThere(lote(1), AHORA) && !stillThere(lote(21), AHORA) && !stillThere(lote(1, 0), AHORA),
  );
}

seccion("Cuánto se propone");
{
  const casos: [string, UnitType, number, number | null, number | null, string | null][] = [
    ["sin mínimo, una compra normal", "ud", 0, null, null, "1 ud"],
    ["con mínimo, lo que falta para llegar", "ud", 1, 4, null, "3 ud"],
    ["en unidades no se compra medio", "ud", 0.5, 2, null, "2 ud"],
    ["si viene en packs, los que hacen falta", "ud", 3, 20, 10, "2 packs = 20 ud"],
    ["y uno si no hay mínimo", "ud", 0, null, 12, "1 pack = 12 ud"],
    ["a granel, un kilo o un litro", "kg", 0, null, null, "1 kg"],
    ["o lo que falte", "l", 0.5, 2, null, "1,5 l"],
    ["por poco que sea, algo", "kg", 1, 1.04, null, "0,1 kg"],
    // Salía «1 g» de jamón cocido y «1 ml» de nata.
    ["en gramos no se inventa", "g", 0, null, null, null],
    ["ni en mililitros", "ml", 300, null, null, null],
    ["salvo que haya un mínimo", "g", 50, 200, null, "150 g"],
    ["y con el mínimo cubierto, tampoco", "g", 250, 200, null, null],
  ];
  for (const [nombre, unit, stock, min, packSize, esperado] of casos) {
    const suggestedQuantity = suggestedQuantityFor(unit, stock, min, packSize);
    const real = suggestedQuantityLabel({ suggestedQuantity, unit, packSize });
    check(`${nombre} → ${real ?? "sin cantidad"}`, real === esperado, {
      esperado,
      real,
    });
  }
}

console.log(
  fallos === 0
    ? "\nMotivos de las sugerencias: todo correcto.\n"
    : `\nMotivos de las sugerencias: ${fallos} fallo(s).\n`,
);
process.exit(fallos === 0 ? 0 : 1);
