/**
 * Comprobaciones de Nivel: cuánto queda de cada cosa (`features/inventory/level.ts`)
 * y qué dibujo le toca (`lib/product-icons/nivel/resolve.ts`). Lo ejecuta
 * `npm run check:nivel`.
 *
 * Son reglas que no cambian ningún tipo y que se ven solo en la pantalla: un vaso
 * lleno al lado de «Agotado», un «4 de 6» de algo de lo que nunca hubo seis, o medio
 * bote dibujado como si estuviera entero.
 *
 * No cubre la consulta que reúne los movimientos (`getInventory` con `peaks`), ni el
 * pintado. Que cada icono tenga su dibujo lo mira `check:iconos`.
 */
import {
  levelChoices,
  levelLabel,
  levelOf,
  peakAfter,
  stockPeak,
  type LevelItem,
  type PeakMemory,
  type StockMove,
} from "@/features/inventory/level";
import { resolveNivelIcon } from "@/lib/product-icons/nivel/resolve";

let fallos = 0;
function igual(nombre: string, real: unknown, esperado: unknown) {
  if (JSON.stringify(real) === JSON.stringify(esperado)) {
    console.log(`  ok    ${nombre}`);
  } else {
    fallos += 1;
    console.log(
      `  FALLO ${nombre}: ${JSON.stringify(real)} en vez de ${JSON.stringify(esperado)}`,
    );
  }
}

const cosa = (datos: Partial<LevelItem>): LevelItem => ({
  quantity: 1,
  unit: "ud",
  packSize: null,
  minQuantity: null,
  ...datos,
});

console.log("\nLo máximo que ha habido");
const DIA = 24 * 60;
/** Un movimiento de hace esos minutos. Van del más reciente al más antiguo. */
const sale = (quantity: number, hace: number): StockMove => ({ quantity, entered: false, at: -hace * 60_000 });
const entra = (quantity: number, hace: number): StockMove => ({ quantity, entered: true, at: -hace * 60_000 });
const maximo = (quantity: number, ...moves: StockMove[]) => stockPeak(quantity, moves, 15 * 60_000);
igual("sin movimientos, lo que hay", maximo(3), 3);
igual("compró 6 y ha gastado 2", maximo(4, sale(2, 60), entra(6, 3 * DIA)), 6);
igual("quedaban 2 y compró 6", maximo(8, entra(6, 60), sale(4, DIA)), 8);
igual("compró 6 y ha empezado ya", maximo(4, sale(2, 0), entra(6, 10)), 6);
igual("se acabaron 6 y compró uno", maximo(1, entra(1, 60), sale(6, DIA)), 1);
igual("un «−» de más corregido no cuenta como una compra", maximo(3, entra(1, 0), sale(1, 1), sale(3, DIA), entra(6, 3 * DIA)), 6);
igual("ni un «+» de más", maximo(6, sale(1, 0), entra(1, 1), entra(6, DIA)), 6);
// El historial suma los dos «−» y les pone la hora del segundo.
igual("«−», «+» y «−» sobre seis no hacen siete", maximo(5, sale(2, 0), entra(1, 1), entra(6, DIA)), 6);
igual("ni media botella más de la que había", maximo(0.5, sale(1, 0), entra(0.5, 1)), 1);
// Entraron 6, pero alguien lo dejó en 2 desde la ficha, que no lo anota.
igual("si no cuadra, se queda en lo que ya sabía", maximo(2, entra(6, 60), sale(50, DIA)), 2);

console.log("\nY lo máximo mientras se toca la tarjeta");
/** Tras pasar por esas cantidades, con un toque cada `cada` segundos. */
const tocando = (cantidades: number[], cada = 1) =>
  cantidades.reduce<{ memoria: PeakMemory; antes: number }>(
    ({ memoria, antes }, a, i) => ({ memoria: peakAfter(memoria, antes, a, i * cada * 1000), antes: a }),
    { memoria: { peak: cantidades[0], plus: null }, antes: cantidades[0] },
  ).memoria.peak;
igual("gastar no lo cambia", tocando([6, 5, 4]), 6);
igual("ni acabarlo, por si era un «−» de más", tocando([1, 0, 1]), 1);
igual("ni corregir un «+» de más", tocando([6, 7, 6]), 6);
igual("ni un «−» de más", tocando([6, 5, 6, 5]), 6);
igual("con uno más de verdad, el que se gasta luego sí", tocando([6, 7, 6], 60), 7);
igual("reponer lo sube", tocando([1, 2, 3, 4, 3, 2]), 3);

console.log("\nLa altura del líquido");
igual("nada es nada", levelOf(cosa({ quantity: 0, peak: 6 })), 0);
igual("sin historia, lleno", levelOf(cosa({ quantity: 3 })), 1);
igual("pero medio bote es medio bote", levelOf(cosa({ quantity: 0.5, peak: 0.5 })), 0.5);
igual("3 de 6, a la mitad", levelOf(cosa({ quantity: 3, peak: 6 })), 0.5);
igual("el pack dice cuánto es lleno", levelOf(cosa({ quantity: 6, packSize: 12 })), 0.5);
igual("y el mínimo también", levelOf(cosa({ quantity: 1, minQuantity: 2 })), 0.5);
igual("un pack no dice nada de lo que se pesa", levelOf(cosa({ quantity: 500, unit: "g", packSize: 6000 })), 1);
igual("lo último que queda se ve", levelOf(cosa({ quantity: 1, peak: 40 })) > 0.1, true);

console.log("\nCómo se dice");
igual("agotado", levelLabel(cosa({ quantity: 0, peak: 6 })), "Agotado");
igual("uno entero", levelLabel(cosa({ quantity: 1 })), "1 ud");
igual("medio", levelLabel(cosa({ quantity: 0.5 })), "Queda la mitad");
igual("un cuarto", levelLabel(cosa({ quantity: 0.25 })), "Queda poco");
igual("lo que dejó una receta", levelLabel(cosa({ quantity: 0.84 })), "Más de la mitad");
igual("de lo que hubo", levelLabel(cosa({ quantity: 4, peak: 6 })), "4 de 6 ud");
igual("de lo que trae el pack", levelLabel(cosa({ quantity: 6, packSize: 12 })), "6 de 12 ud");
igual("al peso", levelLabel(cosa({ quantity: 400, unit: "g", peak: 1000 })), "400 de 1000 g");
igual("uno abierto y otro nuevo", levelLabel(cosa({ quantity: 1.25, peak: 1.25 })), "1 ud y un poco");
igual("uno y medio", levelLabel(cosa({ quantity: 1.5 })), "1 ud y media");
igual("casi dos", levelLabel(cosa({ quantity: 1.84 })), "Casi 2 ud");
igual("acabado el abierto, queda uno entero", levelLabel(cosa({ quantity: 1, peak: 1.25 })), "1 ud");
igual("y gastado el entero, el abierto", levelLabel(cosa({ quantity: 0.25, peak: 1.25 })), "Queda poco");
igual("y de seis y pico, seis", levelLabel(cosa({ quantity: 5, peak: 6.25 })), "5 de 6 ud");
igual("medio de algo de lo que se quieren dos", levelLabel(cosa({ quantity: 0.5, minQuantity: 2 })), "Queda la mitad");
// Del mínimo no se dice «1 de 3»: nunca hubo tres.
igual("del mínimo no se dice nada", levelLabel(cosa({ quantity: 1, minQuantity: 3 })), "1 ud");

console.log("\nLos niveles de la ficha");
const cantidades = (item: LevelItem) => levelChoices(item).map((c) => c.quantity);
igual("de uno solo, por cuartos", cantidades(cosa({ quantity: 1 })), [0, 0.25, 0.5, 0.75, 1]);
igual("también si se ha acabado", cantidades(cosa({ quantity: 0 })), [0, 0.25, 0.5, 0.75, 1]);
igual("de pocos, uno a uno", cantidades(cosa({ quantity: 2, peak: 3 })), [0, 1, 2, 3]);
igual("de muchos, piezas enteras", cantidades(cosa({ quantity: 6, peak: 6 })), [0, 2, 3, 5, 6]);
igual("aunque haya una abierta", cantidades(cosa({ quantity: 6.25, peak: 6.25 })), [0, 2, 3, 5, 6]);
igual("también con dos y pico", cantidades(cosa({ quantity: 2.25, peak: 2.25 })), [0, 1, 2]);
igual("al peso, sin restos", cantidades(cosa({ quantity: 750, unit: "g" })), [0, 190, 380, 560, 750]);
// Repetidos, dos botones saldrían con la misma clave y React dejaría uno de más.
igual("de lo que viene en muy poco, sin repetidos", cantidades(cosa({ quantity: 20, unit: "g" })), [0, 10, 20]);
igual("y nunca por encima de lleno", cantidades(cosa({ quantity: 7, unit: "g" })), [0, 7]);
igual("con el dibujo a la altura de lo que dice", levelChoices(cosa({ quantity: 10, unit: "g" })).map((c) => c.level), [0, 1]);
igual("al peso y sin saber cuánto es lleno, ninguno", cantidades(cosa({ quantity: 0, unit: "kg" })), []);

console.log("\nQué dibujo le toca");
const dibujo = (name: string, categoryIcon?: string) => resolveNivelIcon({ name, categoryIcon });
igual("el de su nombre", dibujo("Leche semidesnatada"), { id: "leche" });
igual("o el que se eligió a mano", resolveNivelIcon({ slug: "fresa", name: "Leche" }), { id: "fresa" });
igual("en el selector, el que se pide", resolveNivelIcon({ slug: "fresa" }), { id: "fresa" });
igual("lo que no se reconoce, un envase con dos letras", dibujo("ÑORAS secas"), { id: "envase-caja", letters: "Ño" });
igual("la cifra de delante no es el nombre", dibujo("2 Skyr", "🥛"), { id: "envase-tarro", letters: "Sk" });
igual("y el envase es el de su sección", dibujo("Skyr", "🍎"), { id: "envase-cuenco", letters: "Sk" });
// Con el icono de su categoría, un skyr saldría con el cartón de leche.
igual("el de la categoría no pasa al producto", dibujo("Skyr", "🥛").id, "envase-tarro");
igual("pero sí es el suyo", resolveNivelIcon({ categoryIcon: "🥛" }), { id: "leche" });
igual("el de los congelados es el congelador", resolveNivelIcon({ categoryIcon: "🧊" }), { id: "congelador" });
igual("y el de unos hielos, los cubitos", dibujo("Cubitos de hielo", "🧊"), { id: "hielo" });
igual("sin nada que saber, una caja", resolveNivelIcon({ name: "X9" }), { id: "envase-caja" });

if (fallos > 0) {
  console.error(`\n${fallos} comprobaciones de Nivel fallan.`);
  process.exit(1);
}
console.log("\nNivel, bien.");
