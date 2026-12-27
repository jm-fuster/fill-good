/**
 * Comprobaciones del descuento al marcar un plato como cocinado. Lo ejecuta
 * `npm run check:cocinado` (ver `scripts/check-cooked.mjs`, que lo empaqueta con
 * esbuild porque esto es TypeScript y tira del alias `@/`).
 *
 * Prueba `src/features/menus/cooked.ts`: a qué unidad del inventario va cada
 * ingrediente, cuánto se propone restar y qué se contesta cuando no se puede
 * restar nada. Es el sitio del repo donde un error se paga en la despensa del
 * usuario —descontar de la fila equivocada, o más de lo que hay— y ni el
 * compilador ni el lint ven ninguna de las dos cosas: son cuentas.
 *
 * Lo que más se vigila aquí es la ELECCIÓN DE UNIDAD. La cantidad se muestra y se
 * edita en la unidad de la RECETA (160 g) y se resta en la del INVENTARIO (0,32 de
 * un bote de 500 g), así que hay dos números para la misma verdad. El invariante
 * que no se puede romper: lo propuesto, convertido a la unidad de la despensa,
 * nunca puede pasar de lo que hay guardado. Si se rompe, el inventario queda a
 * cero contando un consumo que no ocurrió.
 *
 * Y con qué se convierte: `inventory/typical-content.ts`, que dice cuánto pesa una
 * cebolla o trae un brick por su nombre, y `inventory/restock.ts`, que suma las compras
 * con el mismo factor. Un nombre mal leído no da ningún error: la pasta de dientes
 * serían 500 g de pasta. Por eso pesan tanto los casos en los que hay que callarse.
 *
 * Lo que NO se prueba: el emparejado fuzzy en profundidad (es de `missing.ts`), el
 * reparto FIFO entre lotes ni la escritura (viven en la Server Action, contra la
 * base). Aquí solo la decisión pura.
 */
import {
  addPurchase,
  entering,
  notAddedMessage,
  usedUpNote,
  type Amount,
} from "@/features/inventory/restock";
import {
  boughtContent,
  kitchenContent,
  starterQuantity,
  typicalContent,
  type ContentColumns,
  type KitchenContent,
} from "@/features/inventory/typical-content";
import {
  amountToTake,
  computeCookedDeductions,
  noDeductionsReason,
  resolveStockTarget,
  type CookedDeduction,
} from "@/features/menus/cooked";
import { normalizeName } from "@/lib/normalize";
import { convertQuantity, formatQuantity, roundQuantity } from "@/lib/units";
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

/** Producto del catálogo con lo que hay en casa y su contenido declarado. */
type Producto = {
  id: string;
  name: string;
  /** Unidad por defecto del catálogo (el cálculo no la usa, el tipo sí). */
  unit: UnitType;
  /** Existencias por unidad, tal como están guardadas. */
  stock: [UnitType, number][];
  content?: KitchenContent | null;
};

type Ingrediente = {
  name: string;
  quantity: number | null;
  unit: UnitType | null;
  productId?: string | null;
};

function calcular(
  ingredientes: Ingrediente[],
  productos: Producto[],
): CookedDeduction[] {
  const stockByProductUnit = new Map<string, Map<UnitType, number>>();
  const contentByProduct = new Map<string, KitchenContent | null>();
  for (const p of productos) {
    contentByProduct.set(p.id, p.content ?? null);
    if (p.stock.length === 0) continue;
    const byUnit = new Map<UnitType, number>();
    for (const [unit, qty] of p.stock) {
      byUnit.set(unit, (byUnit.get(unit) ?? 0) + qty);
    }
    stockByProductUnit.set(p.id, byUnit);
  }
  return computeCookedDeductions({
    ingredients: ingredientes.map((i) => ({
      name: i.name,
      productId: i.productId ?? null,
      unit: i.unit,
      quantity: i.quantity,
    })),
    catalog: productos.map((p) => ({
      id: p.id,
      name: p.name,
      normalizedName: normalizeName(p.name),
      defaultUnit: p.unit,
    })),
    stockByProductUnit,
    contentByProduct,
  });
}

/** El invariante: lo propuesto nunca puede pasar de lo que hay en la despensa. */
function cabeEnLaDespensa(
  d: CookedDeduction,
  content: KitchenContent | null,
): boolean {
  if (!d.deductible || d.unit === null) return false;
  const stockUnit = d.conversion?.stockUnit ?? d.unit;
  const enDespensa = convertQuantity(d.suggestedQty, d.unit, stockUnit, content);
  const hay = d.conversion?.stockQty ?? d.availableQty;
  return enDespensa !== null && enDespensa <= hay + 1e-9;
}

const BOTE_500G: KitchenContent = { size: 500, unit: "g", estimate: false };
const PERA_MEDIA: KitchenContent = { size: 200, unit: "g", estimate: true };

seccion("Misma unidad (lo que ya funcionaba)");
{
  const [d] = calcular(
    [{ name: "Lentejas", quantity: 160, unit: "g", productId: "p1" }],
    [{ id: "p1", name: "Lentejas", unit: "g", stock: [["g", 400]] }],
  );
  check("se descuenta sin conversión", d.deductible && d.conversion === null, d);
  check("propone lo que pide la receta", d.suggestedQty === 160, d);
  check("y dice cuánto hay", d.availableQty === 400, d);
}

seccion("Misma familia: g↔kg y ml↔l (exacto, sin declarar nada)");
{
  const [d] = calcular(
    [{ name: "Lentejas", quantity: 160, unit: "g", productId: "p1" }],
    [{ id: "p1", name: "Lentejas", unit: "kg", stock: [["kg", 2]] }],
  );
  check("un kilo cubre una receta en gramos", d.deductible, d);
  check("lo disponible se ve en gramos", d.availableQty === 2000, d);
  check("pero se restará de los kg", d.conversion?.stockUnit === "kg", d);
  check("sin «≈»: es una conversión exacta", d.conversion?.approx === false, d);
  check("cabe en la despensa", cabeEnLaDespensa(d, null), d);
}
{
  const [d] = calcular(
    [{ name: "Aceite", quantity: 20, unit: "ml", productId: "p1" }],
    [{ id: "p1", name: "Aceite", unit: "l", stock: [["l", 1]] }],
  );
  check("un litro cubre una receta en ml", d.deductible, d);
  check("lo disponible se ve en ml", d.availableQty === 1000, d);
}

seccion("Puente ud↔medida con el contenido declarado");
{
  const productos: Producto[] = [
    {
      id: "p1",
      name: "Lentejas",
      unit: "ud",
      stock: [["ud", 1]],
      content: BOTE_500G,
    },
  ];
  const [d] = calcular(
    [{ name: "Lentejas", quantity: 160, unit: "g", productId: "p1" }],
    productos,
  );
  check("un paquete de 500 g cubre 160 g", d.deductible, d);
  check("lo disponible se ve en gramos", d.availableQty === 500, d);
  check("se restará de las ud", d.conversion?.stockUnit === "ud", d);
  check("y dice que en casa es 1 ud", d.conversion?.stockQty === 1, d);
  check("sin «≈»: el envase es un dato exacto", d.conversion?.approx === false);
  check("cabe en la despensa", cabeEnLaDespensa(d, BOTE_500G), d);
}
{
  const [d] = calcular(
    [{ name: "Peras", quantity: 300, unit: "g", productId: "p1" }],
    [
      {
        id: "p1",
        name: "Peras",
        unit: "ud",
        stock: [["ud", 3]],
        content: PERA_MEDIA,
      },
    ],
  );
  check("un peso MEDIO también sirve de puente", d.deductible, d);
  check("y se marca como aproximado", d.conversion?.approx === true, d);
  check("cabe en la despensa", cabeEnLaDespensa(d, PERA_MEDIA), d);
}
{
  // Al revés: la receta cuenta piezas y la despensa está al peso.
  const content: KitchenContent = { size: 250, unit: "g", estimate: false };
  const [d] = calcular(
    [{ name: "Cebollas", quantity: 1, unit: "ud", productId: "p1" }],
    [{ id: "p1", name: "Cebollas", unit: "g", stock: [["g", 500]] }].map(
      (p) => ({ ...p, content }) as Producto,
    ),
  );
  check("500 g son 2 cebollas de 250 g", d.deductible && d.availableQty === 2, d);
  check("se restará de los gramos", d.conversion?.stockUnit === "g", d);
  check("cabe en la despensa", cabeEnLaDespensa(d, content), d);
}

seccion("Y sin nada declarado, con lo que suele pesar o traer");
{
  /** Lo que hay de una cosa, con lo que la app sabe de ella por su nombre. */
  const enCasa = (name: string, ...stock: [UnitType, number][]): Producto => ({
    id: name,
    name,
    unit: stock[0][0],
    stock,
    content: typicalContent(name),
  });
  /** Lo que se propone y lo que sale de la despensa si se dice que sí. */
  const gasta = (quantity: number, unit: UnitType, producto: Producto) => {
    const [d] = calcular(
      [{ name: producto.name, quantity, unit, productId: producto.id }],
      [producto],
    );
    const content = producto.content ?? null;
    const target = resolveStockTarget(unit, new Map(producto.stock), content);
    const sale =
      target && d.deductible
        ? formatQuantity(roundQuantity(amountToTake(d.suggestedQty, target)), target.stockUnit)
        : d.reason;
    return { d, sale };
  };
  const cebollas = gasta(2, "ud", enCasa("Cebollas", ["kg", 1]));
  check(
    "dos cebollas salen de un kilo, y consta que es a ojo",
    cebollas.sale === "0,3 kg" && cebollas.d.conversion?.approx === true,
    cebollas,
  );
  const brick = gasta(150, "g", enCasa("Tomate frito", ["ud", 2]));
  check("de un brick sale lo que se echa, y se queda empezado", brick.sale === "0,38 ud", brick);
  const sueltas = [
    gasta(100, "g", enCasa("Cebolla", ["ud", 3])),
    gasta(30, "g", enCasa("Cebolla", ["ud", 3])),
    gasta(400, "g", enCasa("Tomates", ["ud", 6])),
    gasta(100, "g", enCasa("Atún claro", ["ud", 4])),
    gasta(1000, "g", enCasa("Tomates", ["ud", 2])),
  ].map((r) => r.sale);
  check(
    "lo que se gasta por piezas sale entero, una por lo menos y nunca más de las que hay",
    sueltas.join() === "1 ud,1 ud,3 ud,2 ud,2 ud",
    sueltas,
  );
  const media = gasta(0.5, "ud", enCasa("Cebolla", ["ud", 3]));
  check("media cebolla es media, si es lo que dice la receta", media.sale === "0,5 ud", media);
  const ajos = gasta(2, "ud", enCasa("Ajos", ["ud", 3]));
  check(
    "dos ajos son dos dientes, no dos cabezas",
    ajos.sale === "0,2 ud" && ajos.d.availableQty === 30 && ajos.d.conversion?.pieces === "dientes",
    ajos,
  );
  const enKilos = gasta(2, "ud", enCasa("Ajos", ["kg", 0.5]));
  check("también si están al peso", enKilos.sale === "0,01 kg", enKilos);
  const rebanadas = gasta(4, "ud", enCasa("Pan de molde", ["ud", 1]));
  check(
    "y cuatro rebanadas no se llevan cuatro paquetes",
    rebanadas.sale === "0,22 ud" && rebanadas.d.conversion?.pieces === "rebanadas",
    rebanadas,
  );
  const cucharadas = gasta(30, "ml", enCasa("Harina", ["kg", 1]));
  check(
    "lo que se mide con cuchara cuenta como gramos",
    cucharadas.sale === "0,03 kg" && cucharadas.d.conversion?.approx === true,
    cucharadas,
  );
  const mismo = gasta(3, "ud", enCasa("Zanahorias", ["ud", 5]));
  check(
    "y con las mismas unidades no hay nada que convertir",
    mismo.sale === "3 ud" && mismo.d.conversion === null,
    mismo,
  );
  const sinSaber = gasta(100, "g", enCasa("Seitán", ["ud", 1]));
  check("lo que no se sabe cuánto es no se toca", sinSaber.sale === "Lo tienes en ud", sinSaber);
}

seccion("Cuánto es cada cosa, por su nombre");
{
  const dice = (name: string, packSize: number | null = null) => {
    const c = typicalContent(name, packSize);
    return c ? `${c.estimate ? "≈ " : ""}${c.size} ${c.unit}` : "no se sabe";
  };
  const espera = (casos: Record<string, string>) =>
    Object.entries(casos).flatMap(([name, esperado]) =>
      dice(name) === esperado ? [] : [[name, dice(name), esperado]],
    );
  const piezas = espera({
    Cebollas: "≈ 150 g",
    "Tomate en rama": "≈ 150 g",
    "Patata lavada": "≈ 170 g",
    Plátanos: "≈ 160 g",
    "Pimientos rojos": "≈ 180 g",
    "Lata de atún": "≈ 60 g",
  });
  check("una pieza, también en plural o con apellido", piezas.length === 0, piezas);
  const envases = espera({
    "Tomate frito Orlando": "≈ 400 g",
    "Tomates cherry": "≈ 250 g",
    "Aceite de oliva virgen extra": "≈ 1000 ml",
    "Leche entera Hacendado": "≈ 1000 ml",
    "Pan rallado": "≈ 500 g",
    "Pan de molde": "≈ 450 g",
    Pan: "≈ 250 g",
    Lentejas: "≈ 1000 g",
    "Lentejas cocidas": "≈ 400 g",
    "Merluza congelada": "≈ 250 g",
  });
  check("un envase, y gana el nombre más largo: el tomate frito no es un tomate", envases.length === 0, envases);
  const escrito = espera({
    "Mayonesa 450ml": "450 ml",
    "Aceite de oliva 750ml": "750 ml",
    "Zumo de naranja 1,5 L": "1500 ml",
    "Vino 75cl": "750 ml",
    "Leche 6 x 1L": "6000 ml",
    "Taquitos de jamón Navidul 100g": "100 g",
    "Hummus 200 g": "200 g",
  });
  check("si el nombre lleva el tamaño manda, y no es a ojo", escrito.length === 0, escrito);
  const packs = [
    dice("Atún claro pack 3"),
    dice("Atún claro pack 3", 3),
    dice("Leche 6 x 1L", 6),
    dice("Cogollos 3 unidades"),
  ];
  check(
    "un pack de tres lleva tres, salvo que en casa ya se cuenten sueltas",
    packs.join() === "≈ 180 g,≈ 60 g,1000 ml,≈ 300 g",
    packs,
  );
  // Los que llevan el nombre de otra cosa dentro. El primero serían 500 g de pasta.
  const callados = [
    "Pasta de dientes",
    "Patatas fritas",
    "Cebolla frita",
    "Pan de hamburguesa",
    "Barra de pan",
    "Caldo en pastillas",
    "Croquetas de pollo",
    "Comida para gatos",
    "Carne para perros",
    "Agua oxigenada",
    "Sal de baño",
    "Leche corporal",
    "Leche condensada",
    "Arroz con leche",
    "Mantequilla de cacahuete",
    "Pimientos del piquillo",
    "Ajo negro",
    "Dientes de ajo",
    "Puerro cortado bolsa",
    "Atún fresco",
    "Café en cápsulas",
    "Nuez moscada",
    "Huevos",
    "Hummus",
    "",
  ].filter((name) => dice(name) !== "no se sabe");
  check("y ante la duda se calla", callados.length === 0, callados.map((n) => [n, dice(n)]));
}

seccion("Al comprar entra con el mismo factor con el que sale");
{
  const de = (quantity: number, unit: UnitType): Amount => ({ quantity, unit });
  const suma = (hay: Amount, compra: Amount, content: KitchenContent | null) => {
    const r = addPurchase(hay, compra, content);
    return r ? `${formatQuantity(r.quantity, r.unit)} (+${r.entered})` : "no se suma";
  };
  const tomate = typicalContent("Tomates");
  check(
    "1,2 kg de tomates a los tres que había son once",
    suma(de(3, "ud"), de(1.2, "kg"), tomate) === "11 ud (+8)",
    suma(de(3, "ud"), de(1.2, "kg"), tomate),
  );
  check(
    "y dos tomates a un kilo, 1,3",
    suma(de(1, "kg"), de(2, "ud"), tomate) === "1,3 kg (+0.3)",
    suma(de(1, "kg"), de(2, "ud"), tomate),
  );
  check(
    "de lo que pesa menos que una entra una: algo se ha comprado",
    suma(de(3, "ud"), de(0.05, "kg"), tomate) === "4 ud (+1)",
    suma(de(3, "ud"), de(0.05, "kg"), tomate),
  );
  const alReves = ["Tomates", "Cebollas", "Plátanos", "Calabacines", "Patatas"].flatMap((name) =>
    [0.1, 0.35, 0.8, 1.2, 2].flatMap((kilos) => {
      const content = typicalContent(name);
      const entra = entering(de(kilos, "kg"), "ud", content)?.quantity ?? 0;
      const target = resolveStockTarget("kg", new Map([["ud", 99]]), content);
      const sale = target && amountToTake(kilos, target);
      return entra === sale ? [] : [[name, kilos, entra, sale]];
    }),
  );
  check("lo que se compra y se cocina entero deja la despensa como estaba", alReves.length === 0, alReves);
  const envase: KitchenContent = { size: 250, unit: "g", estimate: false };
  check(
    "con el peso escrito en la ficha no se redondea",
    suma(de(1, "ud"), de(0.6, "kg"), envase) === "3,4 ud (+2.4)",
    suma(de(1, "ud"), de(0.6, "kg"), envase),
  );
  check(
    "si no se sabe cuánto es no se junta, y se dice",
    suma(de(6, "ud"), de(1, "kg"), null) === "no se suma" &&
      notAddedMessage("Rape", de(1, "kg"), "ud") ===
        "«Rape»: has comprado 1 kg y en casa lo cuentas en ud, así que no lo hemos sumado. Cámbialo a mano en el inventario.",
    notAddedMessage("Rape", de(1, "kg"), "ud"),
  );
  check(
    "salvo que no quedara nada: entonces es lo comprado, en su unidad",
    suma(de(0, "ud"), de(1, "kg"), null) === "1 kg (+1)" &&
      suma(de(0, "ud"), de(1.2, "kg"), tomate) === "8 ud (+8)",
    [suma(de(0, "ud"), de(1, "kg"), null), suma(de(0, "ud"), de(1.2, "kg"), tomate)],
  );
  check(
    "y si algo de antes se da por gastado, también",
    usedUpNote([]) === undefined &&
      usedUpNote(["Tomates", "Yogures"]) ===
        "Damos por gastado lo que quedaba de antes: Tomates y Yogures.",
    usedUpNote(["Tomates", "Yogures"]),
  );
}
{
  const ficha = (name: string, over: Partial<ContentColumns> = {}): ContentColumns => ({
    name,
    pack_size: null,
    content_size: null,
    content_unit: null,
    content_is_estimate: false,
    ...over,
  });
  const tamano = (c: KitchenContent | null) => c && `${c.size} ${c.unit} ${c.estimate}`;
  const aceite = ficha("Aceite de oliva");
  const suyo = ficha("Aceite de oliva", { content_size: 5, content_unit: "l" });
  const r = [
    kitchenContent(aceite),
    kitchenContent(suyo),
    boughtContent(aceite, "ACEITE OLIVA CARBONELL 3L"),
    boughtContent(aceite, "ACEITE OLIVA"),
    boughtContent(suyo, "ACEITE OLIVA CARBONELL 3L"),
  ].map(tamano);
  check(
    "por orden: lo que diga la ficha, el tamaño del ticket y lo habitual",
    r.join() === "1000 ml true,5 l false,3000 ml false,1000 ml true,5 l false",
    r,
  );
}

seccion("Con cuánto entra lo que ya está en casa y nadie ha contado");
{
  const nace = (name: string, unit: UnitType) => starterQuantity(name, unit);
  const r = [
    nace("Huevos", "ud"),
    nace("Yogures", "ud"),
    nace("Lechuga", "ud"),
    nace("Leche", "l"),
    nace("Cebollas", "kg"),
    nace("Mantequilla", "g"),
    nace("Nata para cocinar", "ml"),
    nace("Orégano", "g"),
  ];
  check(
    "un envase y no «1 g», y de los huevos media docena",
    r.join() === "6,4,1,1,1,250,200,250",
    r,
  );
}

seccion("Sin conversión honesta: no se toca nada");
{
  const [d] = calcular(
    [{ name: "Lentejas", quantity: 160, unit: "g", productId: "p1" }],
    [{ id: "p1", name: "Lentejas", unit: "ud", stock: [["ud", 1]] }],
  );
  check("un paquete que no dice cuánto lleva no se abre", !d.deductible, d);
  check("y el motivo es la unidad", d.reasonKind === "unit_mismatch", d);
  check("con texto para la fila", d.reason === "Lo tienes en ud", d);
}

seccion("Elección de unidad cuando hay varias");
{
  const [d] = calcular(
    [{ name: "Lentejas", quantity: 160, unit: "g", productId: "p1" }],
    [
      {
        id: "p1",
        name: "Lentejas",
        unit: "g",
        stock: [
          ["ud", 1],
          ["g", 300],
        ],
        content: BOTE_500G,
      },
    ],
  );
  check(
    "lo exacto (g) manda sobre el puente (ud), aunque el puente tenga más",
    d.conversion === null,
    d,
  );
  check("y lo disponible es el de esa unidad", d.availableQty === 300, d);
}
{
  const [d] = calcular(
    [{ name: "Lentejas", quantity: 160, unit: "g", productId: "p1" }],
    [
      {
        id: "p1",
        name: "Lentejas",
        unit: "g",
        stock: [
          ["g", 100],
          ["kg", 5],
        ],
      },
    ],
  );
  check(
    "entre dos exactas gana la que cubre la receta (5 kg, no 100 g)",
    d.conversion?.stockUnit === "kg" && d.availableQty === 5000,
    d,
  );
  check("así no se queda corta sin necesidad", d.suggestedQty === 160, d);
}

seccion("Nunca más de lo que hay");
{
  const [d] = calcular(
    [{ name: "Lentejas", quantity: 300, unit: "g", productId: "p1" }],
    [{ id: "p1", name: "Lentejas", unit: "g", stock: [["g", 200]] }],
  );
  check("la propuesta se acota al stock", d.suggestedQty === 200, d);
}
{
  const [d] = calcular(
    [{ name: "Tomate frito", quantity: 900, unit: "g", productId: "p1" }],
    [
      {
        id: "p1",
        name: "Tomate frito",
        unit: "ud",
        stock: [["ud", 1]],
        content: BOTE_500G,
      },
    ],
  );
  check("con puente también se acota", d.suggestedQty === 500, d);
  check(
    "y sigue cabiendo en el bote (no pide 1,8 ud)",
    cabeEnLaDespensa(d, BOTE_500G),
    d,
  );
}

seccion("La escritura resuelve la MISMA unidad que se prometió");
{
  // Si estas dos se separan, se resta de una fila distinta de la mostrada.
  const stockByUnit = new Map<UnitType, number>([
    ["ud", 2],
    ["g", 50],
  ]);
  const target = resolveStockTarget("g", stockByUnit, BOTE_500G);
  const [d] = calcular(
    [{ name: "Lentejas", quantity: 160, unit: "g", productId: "p1" }],
    [
      {
        id: "p1",
        name: "Lentejas",
        unit: "g",
        stock: [
          ["ud", 2],
          ["g", 50],
        ],
        content: BOTE_500G,
      },
    ],
  );
  const mostrada = d.conversion?.stockUnit ?? d.unit;
  check("coinciden", target?.stockUnit === mostrada, {
    resolver: target?.stockUnit,
    mostrada,
  });
}

seccion("Las otras salidas informativas");
{
  const [d] = calcular(
    [{ name: "Cúrcuma", quantity: 5, unit: "g" }],
    [{ id: "p1", name: "Lentejas", unit: "g", stock: [["g", 400]] }],
  );
  check("lo que no está en el catálogo", d.reasonKind === "no_match", d);
}
{
  const [d] = calcular(
    [{ name: "Lentejas", quantity: 160, unit: "g", productId: "p1" }],
    [{ id: "p1", name: "Lentejas", unit: "g", stock: [] }],
  );
  check("lo que no queda", d.reasonKind === "no_stock", d);
}
{
  const [d] = calcular(
    [{ name: "Sal", quantity: null, unit: null, productId: "p1" }],
    [{ id: "p1", name: "Sal", unit: "g", stock: [["g", 500]] }],
  );
  check("lo que la receta no cuantifica", d.reasonKind === "no_quantity", d);
}
{
  // Dos dientes no son dos ajos.
  const [d] = calcular(
    [{ name: "Dientes de ajo", quantity: 2, unit: null, productId: "p1" }],
    [{ id: "p1", name: "Ajos", unit: "ud", stock: [["ud", 3]] }],
  );
  check(
    "ni lo que cuenta sin decir de qué, y no dice que falte la cantidad",
    d.reasonKind === "no_quantity" && d.reason === "En la receta no tiene unidad",
    d,
  );
}
{
  const [d] = calcular(
    [{ name: "Tomate frito", quantity: 60, unit: "g" }],
    [
      {
        id: "p1",
        name: "Tomate frito Orlando",
        unit: "g",
        stock: [["g", 400]],
      },
    ],
  );
  check("el nombre parecido sigue casando (fuzzy)", d.deductible, d);
}

seccion("El mismo producto en dos partes de la receta");
{
  // La harina de la masa y la de la crema. Saliendo solo la primera, la despensa se
  // quedaba con una harina que ya no estaba.
  const HARINA: Producto = { id: "p1", name: "Harina", unit: "kg", stock: [["kg", 1]] };
  const harina = (quantity: number | null, unit: UnitType | null = "g") => ({
    name: "Harina",
    quantity,
    unit,
    productId: "p1",
  });
  const dos = calcular([harina(250), harina(50)], [HARINA]);
  check("sale una vez, con lo de las dos", dos.length === 1 && dos[0].suggestedQty === 300, dos);
  const mezcla = calcular([harina(0.25, "kg"), harina(50)], [HARINA]);
  check(
    "aunque cada una vaya en su medida",
    mezcla.length === 1 && mezcla[0].unit === "kg" && mezcla[0].suggestedQty === 0.3,
    mezcla,
  );
  const suelta = calcular([harina(null, null), harina(50)], [HARINA]);
  check(
    "y si la primera no dice cuánta, con lo que diga la otra",
    suelta.length === 1 && suelta[0].suggestedQty === 50,
    suelta,
  );
  const [bote] = calcular(
    [harina(1, "ud"), harina(100)],
    [{ ...HARINA, unit: "ud", stock: [["ud", 3]], content: BOTE_500G }],
  );
  check("los gramos cuentan como parte del envase", bote.suggestedQty === 1.2, bote);
  // Dos dientes y 10 g: los gramos son de cabeza, y sumados saldrían 2,2 dientes.
  const [ajo] = calcular(
    [
      { name: "Ajos", quantity: 2, unit: "ud", productId: "p1" },
      { name: "Ajos", quantity: 10, unit: "g", productId: "p1" },
    ],
    [{ id: "p1", name: "Ajos", unit: "ud", stock: [["ud", 3]], content: typicalContent("Ajos") }],
  );
  check("salvo los de una cabeza de ajo, que la receta cuenta en dientes", ajo.suggestedQty === 2, ajo);
}

seccion("La misma leche que dio el plato por posible");
{
  // «Qué puedes cocinar» dio el puré por hecho con la semidesnatada: si aquí se
  // buscara solo «Leche», contestaría que no queda y no restaría de ningún sitio.
  // La semidesnatada va primero, como en un catálogo ordenado por lo más comprado.
  const despensa = (leche: number): Producto[] => [
    { id: "p2", name: "Leche semidesnatada", unit: "l", stock: [["l", 1]] },
    { id: "p1", name: "Leche", unit: "l", stock: [["l", leche]] },
  ];
  const receta: Ingrediente[] = [
    { name: "Leche", quantity: 200, unit: "ml", productId: "p1" },
  ];
  const [sinLeche] = calcular(receta, despensa(0));
  check(
    "sin leche, se resta de la semidesnatada",
    sinLeche.deductible && sinLeche.productId === "p2",
    sinLeche,
  );
  check("y se dice de cuál", sinLeche.productName === "Leche semidesnatada", sinLeche);
  const [conLeche] = calcular(receta, despensa(1));
  check("con leche, de la leche", conLeche.productId === "p1", conLeche);
}

seccion("Por qué no se ha descontado nada");
{
  const items = calcular(
    [{ name: "Lentejas", quantity: 160, unit: "g", productId: "p1" }],
    [{ id: "p1", name: "Lentejas", unit: "ud", stock: [["ud", 1]] }],
  );
  const msg = noDeductionsReason(items) ?? "";
  check("la unidad manda y el mensaje enseña el arreglo", /contiene/.test(msg), {
    msg,
  });
}
{
  const items = calcular(
    [{ name: "Cúrcuma", quantity: 5, unit: "g" }],
    [{ id: "p1", name: "Lentejas", unit: "g", stock: [["g", 400]] }],
  );
  check(
    "sin catálogo lo dice",
    /no están en tu inventario/.test(noDeductionsReason(items) ?? ""),
    { msg: noDeductionsReason(items) },
  );
}
{
  const items = calcular(
    [
      { name: "Lentejas", quantity: 160, unit: "g", productId: "p1" },
      { name: "Cúrcuma", quantity: 5, unit: "g" },
    ],
    [{ id: "p1", name: "Lentejas", unit: "g", stock: [["g", 400]] }],
  );
  check(
    "si algo SÍ se descuenta, no se explica nada (habla el modal)",
    noDeductionsReason(items) === null,
  );
}
check("sin ingredientes no se inventa un motivo", noDeductionsReason([]) === null);

console.log(
  fallos === 0
    ? "\nDescuento al cocinar: todo correcto.\n"
    : `\nDescuento al cocinar: ${fallos} fallo(s).\n`,
);
process.exit(fallos === 0 ? 0 : 1);
