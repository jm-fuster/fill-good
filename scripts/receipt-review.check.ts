/**
 * Comprobaciones de la revisión de un ticket. Lo ejecuta `npm run check:ticket`
 * (ver `scripts/check-ticket.mjs`).
 *
 * Prueba `receipts/review.ts` y el emparejado de `lib/matching.ts` y
 * `lib/product-words.ts`, donde se decide lo que no se ve en los tipos:
 *
 *   · **Qué se reconoce nada más leerlo.** El mismo nombre, también en singular o en
 *     plural: el ticket dice «PLATANO» y una casa nace con «Plátanos».
 *   · **Qué se pregunta.** Que un producto sea nuevo no es una decisión: solo se
 *     pregunta por lo que se parece a algo que ya está, y dos nombres no se parecen si
 *     no empiezan por lo mismo. Si se rompe hacia un lado, el
 *     primer ticket de una casa vuelve a ser un formulario de veinte decisiones; hacia
 *     el otro, los precios de un producto se parten en dos sin que nadie lo vea.
 *   · **Qué se guarda si no se toca nada**, que es lo que hace casi todo el mundo. En
 *     particular, un parecido sin contestar no junta dos productos.
 *   · **Que lo que se lee sea lo que entra en casa.** «1 pack = 12 ud» y
 *     «0,99 kg ≈ 6 ud» los escribe la pantalla y los suma la acción, cada una por su lado.
 *
 * Lo que NO se prueba: la escritura (`confirmReceiptAction`), las consultas que reúnen
 * el catálogo ni el pintado.
 */
import { typicalContent } from "@/features/inventory/typical-content";
import {
  isPriceOnly,
  quantityLabel,
  questionOf,
  renameOf,
  stockEntry,
  toDecision,
  toReviewLines,
  type ReviewContext,
  type ReviewLine,
} from "@/features/receipts/review";
import type { AliasSighting } from "@/lib/alias-rename";
import { matchReceiptLine, suggestForReceiptLine } from "@/lib/matching";
import { normalizeName } from "@/lib/normalize";
import { sameName, sameStart } from "@/lib/product-words";
import { aliasKeyFor } from "@/lib/receipt-label";
import type { UnitType } from "@/lib/supabase/types";
import { formatQuantity, roundQuantity } from "@/lib/units";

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

/** Una casa con estos productos y lo que se quiera cambiar. */
function casa(
  nombres: readonly string[],
  extra: Partial<ReviewContext> = {},
): ReviewContext {
  return {
    products: nombres.map((name) => ({
      id: name,
      name,
      normalizedName: normalizeName(name),
    })),
    suggestions: new Map(),
    unitByProduct: {},
    packByProduct: {},
    contentOf: {},
    alreadyStocked: new Set(),
    aliasSightings: [],
    storeChain: "mercadona",
    ...extra,
  };
}

/** Una línea recién escaneada; `productId`, si el escaneo la ha reconocido. */
function linea(
  description: string,
  {
    productId = null,
    quantity = 1,
    unit = "ud",
    rawText = description.toUpperCase(),
  }: {
    productId?: string | null;
    quantity?: number;
    unit?: UnitType;
    rawText?: string | null;
  } = {},
): ReviewLine {
  const [line] = toReviewLines([
    {
      id: description,
      rawText,
      description,
      quantity,
      unit,
      isWeighted: unit !== "ud",
      totalPrice: 1.5,
      pricePerKg: null,
      productId,
      matchedProductName: productId,
      suggestedProductId: null,
      matchStatus: productId ? "auto" : "new_product",
    },
  ]);
  return line;
}

const pregunta = (line: ReviewLine, context: ReviewContext) =>
  questionOf(line, context)?.name ?? null;

// ---------------------------------------------------------------------------
seccion("Un producto nuevo no es una decisión pendiente");
// ---------------------------------------------------------------------------

{
  const context = casa(["Leche", "Pan", "Huevos", "Tomates"]);
  const ticket = [
    "Gambón salvaje",
    "Hummus clásico",
    "Cogollos 3 unidades",
    "Rulo de queso de cabra",
    "Bolsa de la compra",
  ].map((nombre) => linea(nombre));
  check(
    "un ticket de cosas nuevas no pregunta nada",
    ticket.every((line) => questionOf(line, context) === null),
  );
  const decisiones = ticket.map((line) => toDecision(line, context));
  check(
    "y sin tocarlo se guardan todas, como nuevas y con el nombre leído",
    decisiones.every(
      (d, i) =>
        d.productId === null &&
        !d.skip &&
        !d.priceOnly &&
        d.description === ticket[i].description,
    ),
    decisiones,
  );
}

// ---------------------------------------------------------------------------
seccion("El mismo nombre se reconoce al leerlo, en singular o en plural");
// ---------------------------------------------------------------------------

/** El catálogo de una casa y los nombres de caja que ya se han aprendido. */
function catalogo(
  nombres: readonly string[],
  aprendidos: Readonly<Record<string, string>> = {},
) {
  return {
    products: nombres.map((id) => ({ id, normalizedName: normalizeName(id) })),
    aliases: Object.entries(aprendidos).map(([alias, productId]) => ({
      productId,
      aliasNormalized: aliasKeyFor(alias),
    })),
  };
}

{
  // Los de serie que un ticket nombra en singular, y otros que se comen el «de».
  const data = catalogo([
    "Plátanos",
    "Patatas",
    "Calabacines",
    "Limones",
    "Tomates cherry",
    "Zumo de naranja",
    "Pechugas de pollo",
    "Yogures",
    "Vinos franceses",
    "Queso francés",
    "Leche",
  ]);
  const reconoce = (nombre: string) =>
    matchReceiptLine(data, null, nombre).productId;
  const pares: Record<string, string> = {
    Plátano: "Plátanos",
    Patata: "Patatas",
    Calabacín: "Calabacines",
    Limón: "Limones",
    "Tomate cherry": "Tomates cherry",
    "Zumo naranja": "Zumo de naranja",
    "Pechuga de pollo": "Pechugas de pollo",
    Yogur: "Yogures",
    "Vino francés": "Vinos franceses",
    "Quesos franceses": "Queso francés",
    Leche: "Leche",
  };
  const mal = Object.entries(pares).filter(([leido, id]) => reconoce(leido) !== id);
  check("cambia el número, o falta el «de», y es el mismo", mal.length === 0, mal);
  const otros = [
    "Plátano canario",
    "Tomate",
    "Pechuga de pavo",
    "Naranja",
    "Lechuga",
    "Leche entera",
  ];
  check(
    "con una palabra distinta, de más o de menos, no se asocia nada",
    otros.every((nombre) => reconoce(nombre) === null),
    otros.filter((nombre) => reconoce(nombre) !== null),
  );
}

{
  const data = catalogo(["Plátano", "Plátanos", "Peras", "Fruta"], {
    "PERA CONFERENCIA": "Fruta",
  });
  check(
    "con los dos en casa gana el que se llama igual",
    matchReceiptLine(data, null, "Plátano").productId === "Plátano" &&
      matchReceiptLine(data, null, "Plátanos").productId === "Plátanos",
  );
  check(
    "y antes que ninguno, el nombre de caja que ya se aprendió",
    matchReceiptLine(data, "PERA CONFERENCIA 0,71 kg x 2,89 €/kg", "Pera")
      .productId === "Fruta",
  );
  const doble = catalogo(["Yogur natural", "Yogures naturales"]);
  check(
    "si hay dos que valen y ninguno es idéntico, no se elige",
    matchReceiptLine(doble, null, "Yogures natural").productId === null,
  );
}

// ---------------------------------------------------------------------------
seccion("Dos nombres no se parecen si no empiezan por lo mismo");
// ---------------------------------------------------------------------------

{
  const empiezan = (a: string, b: string) =>
    sameStart(normalizeName(a), normalizeName(b)) &&
    sameStart(normalizeName(b), normalizeName(a));
  const si: [string, string][] = [
    ["Tomate en rama", "Tomates"],
    ["Pechuga de pollo entera", "Pechugas de pollo"],
    ["Berengena", "Berenjena"],
    ["Yogurt griego", "Yogur natural"],
    ["2 LECHE ENTERA", "LECHE ENTERA HACEND"],
    ["7up", "7up lata"],
  ];
  check(
    "vale en singular, en plural, mal escrito o con la cantidad delante",
    si.every(([a, b]) => empiezan(a, b)),
    si.filter(([a, b]) => !empiezan(a, b)),
  );
  // Las que se parecen por letras y no son lo mismo: con los trigramas solos, los
  // cuatro primeros pares pasaban el umbral.
  const no: [string, string][] = [
    ["Cereza", "Cerveza"],
    ["Melón", "Melocotón"],
    ["Pechuga", "Lechuga"],
    ["Calabacín", "Calabaza"],
    ["Galleta con mantequilla", "Mantequilla"],
    ["Helado de chocolate", "Chocolate"],
    ["Leche", "Lechuga"],
    ["", "Leche"],
  ];
  check(
    "no vale llevar el nombre dentro ni tener casi las mismas letras",
    no.every(([a, b]) => !empiezan(a, b)),
    no.filter(([a, b]) => empiezan(a, b)),
  );
  check(
    "ni un nombre vacío es igual a otro",
    !sameName("", "") && !sameName("de", "de"),
  );
}

{
  const data = catalogo(
    [
      "Mantequilla",
      "Cerveza",
      "Taquitos de jamón Navidul 100g",
      "Alitas",
      "Cherrys",
      "Coca-Cola",
    ],
    {
      "ALAS POLLO ALIPENDE BANDEJA": "Alitas",
      "TOMATE CHERRY SAO PAULO": "Cherrys",
      "REFRESCO ZERO ZERO COLA COC": "Coca-Cola",
    },
  );
  const propone = (rawText: string | null, nombre: string) =>
    suggestForReceiptLine(data, rawText, nombre);
  check(
    "el servidor propone el parecido",
    propone("TAQUITOS JAMON ELPOZO 90G 2", "Taquitos de jamón Elpozo 90g") ===
      "Taquitos de jamón Navidul 100g",
  );
  check(
    "también contra un nombre de caja, empiece igual lo impreso o lo leído",
    propone("REFRESCO ZEROZERO COLA COCA 9,96", "Cola Zero") === "Coca-Cola" &&
      propone("TOMÀQUET CHERRY 1,00", "Tomate cherry") === "Cherrys",
    [
      propone("REFRESCO ZEROZERO COLA COCA 9,96", "Cola Zero"),
      propone("TOMÀQUET CHERRY 1,00", "Tomate cherry"),
    ],
  );
  check(
    "y no propone lo que solo comparte la marca o unas letras",
    propone("GALLETA CON MANTEQUILLA MEL", "Galleta con mantequilla") === null &&
      propone("JAMONCITO POLLO ALIPENDE BA", "Jamoncito de pollo Alipende") ===
        null &&
      propone(null, "Cereza") === null,
    [
      propone("GALLETA CON MANTEQUILLA MEL", "Galleta con mantequilla"),
      propone("JAMONCITO POLLO ALIPENDE BA", "Jamoncito de pollo Alipende"),
      propone(null, "Cereza"),
    ],
  );
}

// ---------------------------------------------------------------------------
seccion("Se pregunta por lo que se parece a algo que ya está");
// ---------------------------------------------------------------------------

{
  const context = casa([
    "Leche",
    "Pan",
    "Pan de molde",
    "Servilletas eco My Tissue",
  ]);
  check(
    "una marca de un producto de casa",
    pregunta(linea("Leche entera Hacendado"), context) === "Leche",
  );
  check(
    "y al revés: el de casa es el que lleva el apellido",
    pregunta(linea("Servilletas"), context) === "Servilletas eco My Tissue",
  );
  check(
    "entre dos, el que más palabras comparte",
    pregunta(linea("Pan de molde integral"), context) === "Pan de molde",
  );
  check(
    "una palabra que empieza igual no es la misma, ni basta con llevarla dentro",
    pregunta(linea("Lechuga"), context) === null &&
      pregunta(linea("Café con leche"), context) === null,
    [
      pregunta(linea("Lechuga"), context),
      pregunta(linea("Café con leche"), context),
    ],
  );
  check(
    "ni basta con que empiecen igual, si lo que sigue es otra cosa",
    pregunta(linea("Queso curado"), casa(["Queso rallado"])) === null,
  );
  // Medido: preguntando también por estas, las de un primer ticket se doblan.
  check(
    "una variedad no pregunta por el producto en plural",
    pregunta(linea("Pera conferencia"), casa(["Peras"])) === null,
  );
  check(
    "con el mismo nombre no hay duda: la acción lo guarda en ese producto",
    pregunta(linea("LECHE"), context) === null,
  );
  check(
    "lo que ya se ha reconocido no se pregunta, se parezca a ese o a otro",
    pregunta(linea("Leche entera", { productId: "Leche" }), context) === null &&
      pregunta(linea("Pan de molde integral", { productId: "Pan" }), context) ===
        null,
  );
  check(
    "ni lo que no se va a guardar",
    pregunta({ ...linea("Leche entera Hacendado"), include: false }, context) ===
      null,
  );
}

{
  const line = linea("Refresco cola zero");
  const conSugerencia = (id: string) =>
    casa(["Coca-Cola Zero", "Leche"], {
      suggestions: new Map([[line.itemId, id]]),
    });
  check(
    "la sugerencia del servidor manda, aunque el nombre no se parezca",
    pregunta(line, conSugerencia("Coca-Cola Zero")) === "Coca-Cola Zero",
  );
  check(
    "si ese producto ya no existe, no se pregunta por él",
    pregunta(line, conSugerencia("borrado")) === null,
  );
}

// ---------------------------------------------------------------------------
seccion("Contestar, echarse atrás y no contestar");
// ---------------------------------------------------------------------------

{
  const context = casa(["Leche", "Nata"]);
  const line = linea("Leche entera Hacendado");
  check(
    "sin contestar se guarda como nuevo: un parecido no junta nada por su cuenta",
    toDecision(line, context).productId === null,
  );
  const aceptada = { ...line, productId: "Leche" };
  check(
    "al decir que sí, va a ese producto",
    toDecision(aceptada, context).productId === "Leche",
  );
  check(
    "y la pregunta sigue ahí, para poder deshacerlo",
    pregunta(aceptada, context) === "Leche",
  );
  check(
    "si se elige otro producto a mano, se quita",
    pregunta({ ...line, productId: "Nata" }, context) === null,
  );
  const reconocida = linea("Leche entera Hacendado", { productId: "Nata" });
  check(
    "y si se desata lo que se había reconocido mal, aparece",
    pregunta({ ...reconocida, productId: null }, context) === "Leche",
  );
}

{
  const context = casa([]);
  const line = linea("Gambón salvaje", { quantity: 0.52, unit: "kg" });
  const con = (patch: Partial<ReviewLine>) =>
    toDecision({ ...line, ...patch }, context);
  check("quitada, no se guarda", con({ include: false }).skip);
  check(
    "sin nombre, se guarda con uno",
    con({ description: "  " }).description === "Producto",
  );
  check(
    "la cantidad vale con coma y, vacía, cuenta como uno",
    con({ quantity: "0,75" }).quantity === 0.75 &&
      con({ quantity: "" }).quantity === 1,
  );
}

// ---------------------------------------------------------------------------
seccion("Lo que va al peso puede contarse por piezas en casa");
// ---------------------------------------------------------------------------

{
  const pesa = { quantity: 0.99, unit: "kg" } as const;
  const calabaza = linea("Calabaza", pesa);
  const gambon = linea("Gambón salvaje", pesa);
  const context = casa(["Plátanos", "Patatas", "Rape", "Quesitos"], {
    unitByProduct: { Plátanos: "ud", Patatas: "kg", Rape: "ud", Quesitos: "ud" },
    packByProduct: { Quesitos: 16 },
    contentOf: {
      Plátanos: typicalContent("Plátanos")!,
      Patatas: typicalContent("Patatas")!,
      Quesitos: { size: 17, unit: "g", estimate: false },
      [calabaza.itemId]: typicalContent("Calabaza")!,
    },
  });
  const destino = (line: ReviewLine) => {
    const { quantity, unit, stockQuantity, stockUnit } = toDecision(
      line,
      context,
    );
    return `${quantity} ${unit} → ${stockQuantity} ${stockUnit}`;
  };
  const platanos = linea("Plátano canario", { ...pesa, productId: "Plátanos" });
  check(
    "si el producto se cuenta por unidades entran las que pesan eso, y el precio sigue siendo por kilo",
    destino(platanos) === "0.99 kg → 6 ud",
    destino(platanos),
  );
  const patatas = linea("Patata lavada", { ...pesa, productId: "Patatas" });
  check(
    "si se cuenta por kilos, o es nuevo, entra lo que dice el ticket",
    destino(patatas) === "0.99 kg → null null" &&
      destino(calabaza) === "0.99 kg → null null",
    [destino(patatas), destino(calabaza)],
  );
  const porPiezas = (line: ReviewLine) =>
    destino({ ...line, stockUnitOverride: "ud" });
  check(
    "lo elegido a mano gana en los dos sentidos, también en lo que aún no es un producto",
    destino({ ...platanos, stockUnitOverride: "kg" }) ===
      "0.99 kg → null null" &&
      porPiezas(patatas) === "0.99 kg → 6 ud" &&
      porPiezas(calabaza) === "0.99 kg → 1 ud",
    [porPiezas(patatas), porPiezas(calabaza)],
  );
  const pesan = (kilos: string) => destino({ ...platanos, quantity: kilos });
  check(
    "enteras, y una por lo menos: nadie ha comprado 6,19 plátanos",
    pesan("0,05") === "0.05 kg → 1 ud" && pesan("1,2") === "1.2 kg → 8 ud",
    [pesan("0,05"), pesan("1,2")],
  );
  const rape = linea("Rape", { ...pesa, productId: "Rape" });
  const quesitos = linea("Quesitos", { ...pesa, productId: "Quesitos" });
  check(
    "sin saber cuánto pesa una entra una, y de lo que viene en pack, un pack",
    destino(rape) === "0.99 kg → 1 ud" &&
      porPiezas(gambon) === "0.99 kg → 1 ud" &&
      destino(quesitos) === "0.99 kg → 1 ud",
    [destino(rape), porPiezas(gambon), destino(quesitos)],
  );
  const boton = (line: ReviewLine, unit: UnitType) => {
    const { label, approx } = stockEntry(line, unit, context);
    return `${approx ? "≈ " : ""}${label}`;
  };
  check(
    "y los dos botones dicen lo que entraría con cada uno",
    boton(platanos, "kg") === "0,99 kg" &&
      boton(platanos, "ud") === "≈ 6 ud" &&
      boton(rape, "ud") === "1 ud" &&
      boton(quesitos, "ud") === "16 ud" &&
      // Aún no es un producto: se sabe por el nombre leído, y por eso va con «≈».
      boton(calabaza, "ud") === "≈ 1 ud",
    [platanos, rape, quesitos, calabaza].map((line) => boton(line, "ud")),
  );
}

// ---------------------------------------------------------------------------
seccion("Lo que ya entró al finalizar la compra no entra dos veces");
// ---------------------------------------------------------------------------

{
  const context = casa(["Café", "Leche"], { alreadyStocked: new Set(["Café"]) });
  const cafe = linea("Café molido", { productId: "Café" });
  check("de ese solo se guarda el precio", toDecision(cafe, context).priceOnly);
  check(
    "de los demás, no",
    !isPriceOnly(linea("Leche", { productId: "Leche" }), context) &&
      !isPriceOnly(linea("Gambón salvaje"), context),
  );
  check(
    "se recalcula al cambiar de producto",
    !isPriceOnly({ ...cafe, productId: "Leche" }, context) &&
      isPriceOnly({ ...linea("Leche"), productId: "Café" }, context),
  );
  check(
    "y lo que se elija a mano gana",
    !toDecision({ ...cafe, priceOnlyOverride: false }, context).priceOnly,
  );
}

// ---------------------------------------------------------------------------
seccion("Lo que se lee es lo que entra");
// ---------------------------------------------------------------------------

{
  const context = casa(["Papel higiénico", "Plátanos", "Rape", "Queso", "Café"], {
    unitByProduct: { Plátanos: "ud", Rape: "ud", Queso: "ud" },
    packByProduct: { "Papel higiénico": 12, Café: 2 },
    contentOf: {
      Plátanos: typicalContent("Plátanos")!,
      Queso: { size: 250, unit: "g", estimate: false },
    },
    alreadyStocked: new Set(["Café"]),
  });
  const rotulo = (line: ReviewLine) => quantityLabel(line, context);
  const papel = linea("Papel", { productId: "Papel higiénico" });
  check(
    "un pack dice cuántas unidades trae",
    rotulo(papel) === "1 pack = 12 ud" &&
      rotulo({ ...papel, quantity: "2" }) === "2 packs = 24 ud",
    [rotulo(papel), rotulo({ ...papel, quantity: "2" })],
  );
  const alPeso = (productId: string, quantity: number) =>
    rotulo(linea("Al peso", { quantity, unit: "kg", productId }));
  check(
    "lo que va al peso, cuántas son en casa, y si es a ojo se nota",
    alPeso("Plátanos", 0.99) === "0,99 kg ≈ 6 ud" &&
      alPeso("Queso", 0.5) === "0,5 kg = 2 ud" &&
      alPeso("Rape", 0.99) === "0,99 kg = 1 ud",
    [alPeso("Plátanos", 0.99), alPeso("Queso", 0.5), alPeso("Rape", 0.99)],
  );
  check(
    "si es lo mismo, no se dice dos veces",
    rotulo(linea("Hummus", { quantity: 3 })) === "3 ud" &&
      rotulo(linea("Gambón", { quantity: 0.52, unit: "kg" })) === "0,52 kg",
  );
  check(
    "y si no entra nada, solo lo comprado",
    rotulo(linea("Café", { productId: "Café" })) === "1 pack",
    rotulo(linea("Café", { productId: "Café" })),
  );
}

{
  // La cuenta de `confirmReceiptAction`: lo que se le manda, por el pack si se
  // cuenta en unidades. Se recorren todas las combinaciones contra el rótulo.
  const unidades: UnitType[] = ["ud", "g", "kg", "ml", "l"];
  const pesos = [undefined, "Plátanos", "Aceite de oliva 750ml"];
  const mal: unknown[] = [];
  let vistas = 0;
  for (const unit of unidades) {
    for (const delProducto of unidades) {
      for (const pack of [undefined, 1, 6]) {
        for (const pesa of pesos) {
          for (const elegida of [null, unit, "ud"] as const) {
            for (const quantity of ["1", "2", "0,72"]) {
              const context = casa(["Uno"], {
                unitByProduct: { Uno: delProducto },
                packByProduct: pack ? { Uno: pack } : {},
                contentOf: pesa ? { Uno: typicalContent(pesa)! } : {},
              });
              const line = {
                ...linea("Una", { unit, productId: "Uno" }),
                quantity,
                stockUnitOverride: elegida,
              };
              const d = toDecision(line, context);
              const destino = d.stockUnit ?? d.unit;
              const compra = d.stockQuantity ?? d.quantity;
              const entra = destino === "ud" && pack ? compra * pack : compra;
              const esperado = formatQuantity(roundQuantity(entra), destino);
              const leido = quantityLabel(line, context).split(/ [=≈] /).at(-1);
              vistas += 1;
              if (leido !== esperado) {
                mal.push({ unit, delProducto, pack, pesa, elegida, leido, esperado });
              }
            }
          }
        }
      }
    }
  }
  check(
    `el rótulo y lo que suma la acción coinciden en ${vistas} combinaciones`,
    mal.length === 0,
    mal.slice(0, 3),
  );
}

// ---------------------------------------------------------------------------
seccion("Un nombre viejo solo se olvida si sigue siendo el de esa línea");
// ---------------------------------------------------------------------------

{
  const nombre = (id: string, productId: string, alias: string): AliasSighting => ({
    id,
    productId,
    alias,
    aliasNormalized: aliasKeyFor(alias),
    storeChain: "mercadona",
    lastSeenAt: null,
  });
  const context = casa(["Pan de molde", "Leche"], {
    aliasSightings: [
      nombre("viejo", "Pan de molde", "PAN MOLDE INTEGR"),
      nombre("otro", "Leche", "PAN MOLDE INTEGRA"),
    ],
  });
  const line = linea("Pan de molde", {
    productId: "Pan de molde",
    rawText: "PAN MOLDE INTEGRAL",
  });
  const manda = (patch: Partial<ReviewLine>, donde = context) => {
    const { replaceAliasId, keepAliasId } = toDecision(
      { ...line, ...patch },
      donde,
    );
    return `${replaceAliasId} ${keepAliasId}`;
  };
  check(
    "se pregunta por el del mismo producto en la misma tienda",
    renameOf(line, context)?.id === "viejo",
  );
  check("sin contestar no se borra nada", manda({}) === "null null");
  check(
    "contestado, se manda lo elegido",
    manda({ replaceAliasId: "viejo" }) === "viejo null" &&
      manda({ keepAliasId: "viejo" }) === "null viejo",
  );
  check(
    "si después se cambia de producto o de tienda, deja de valer",
    manda({ replaceAliasId: "viejo", productId: "Leche" }) === "null null" &&
      manda({ replaceAliasId: "viejo" }, { ...context, storeChain: "dia" }) ===
        "null null" &&
      manda({ replaceAliasId: "viejo", include: false }) === "null null",
  );
}

console.log(
  fallos === 0
    ? "\nTicket: todo en orden."
    : `\nTicket: ${fallos} comprobaciones fallidas.`,
);
process.exitCode = fallos === 0 ? 0 : 1;
