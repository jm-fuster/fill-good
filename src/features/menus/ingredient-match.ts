/**
 * Dos cosas que en una casa se saben y que comparar nombres no ve (puro, sin
 * I/O). Las usa la cuenta de «lo que falta» de `missing.ts` y, por ella, todas
 * las pantallas que contestan si un plato se puede hacer.
 *
 *   1. **La sal se da por hecha** (`isAssumedBasic`). Casi todas las recetas
 *      llevan sal y aceite, y no todo el mundo los apunta en la despensa: medido
 *      el 24-dic-2026, de seis casas con existencias cuatro tenían el aceite y
 *      solo una la sal. Contados como lo demás, a cinco de las seis no les salía
 *      ni un plato posible del pack, y «añadir a la lista lo que falte» proponía
 *      comprar sal todas las semanas.
 *
 *   2. **La leche semidesnatada es leche** (`varietyOf`). El catálogo sembrado
 *      trae «Leche» y un ticket trae «Leche semidesnatada Lauki 1L»: son dos
 *      productos, y el nombre exacto ganaba aunque estuviera a cero. La app
 *      decía «te falta leche» con la leche en la nevera.
 *
 * Las dos reglas se equivocan hacia «falta»: decir que falta algo que está se ve
 * y se corrige de un vistazo; dar por hecho un plato que no sale, no.
 */
import { numberVariants } from "@/lib/normalize";
import { guessProductIcon } from "@/lib/product-icons/guess";

/**
 * Lo que se da por hecho que hay, con los nombres con que lo escriben las
 * recetas (ya normalizados). Lista cerrada y no un «empieza por aceite»: el de
 * sésamo o el agua de coco no están en todas las casas. El azúcar y la harina se
 * quedan fuera a propósito, que son de las que se acaban a mitad de receta.
 */
const BASICS: ReadonlySet<string> = new Set([
  "sal",
  "sal fina",
  "sal gorda",
  "sal marina",
  "agua",
  "agua fria",
  "agua caliente",
  "agua templada",
  "agua hirviendo",
  "pimienta",
  "pimienta negra",
  "pimienta negra molida",
  "pimienta molida",
  "pimienta blanca",
  "sal y pimienta",
  "aceite",
  "aceite de oliva",
  "aceite de oliva suave",
  "aceite de oliva virgen",
  "aceite de oliva virgen extra",
  "aceite oliva",
  "aceite virgen extra",
  "aceite de girasol",
  "aceite girasol",
  "aceite vegetal",
  "aceite para freir",
  "aove",
  "vinagre",
  "vinagre de vino",
  "vinagre de vino blanco",
  "vinagre de vino tinto",
  "vinagre de jerez",
  "vinagre de manzana",
]);

/** Cómo se dice en pantalla lo que se da por hecho. */
export const ASSUMED_BASICS_LABEL = "sal, aceite, vinagre, pimienta y agua";

/**
 * ¿Es de lo que se da por hecho? Quien llama tiene que mirar antes la despensa:
 * si la casa lleva la cuenta de su aceite y está a cero, falta de verdad.
 */
export function isAssumedBasic(normalizedName: string): boolean {
  return BASICS.has(normalizedName);
}

/**
 * Palabras que cambian el producto y no la marca ni la variedad: con el salmón
 * ahumado no se hace un salmón a la plancha. Muchas las distingue ya el
 * diccionario de iconos (el tomate frito tiene el suyo, el pan rallado también);
 * aquí van las que comparten dibujo con el producto fresco.
 */
const CHANGES_THE_PRODUCT =
  /^(ahumad|frit|prefrit|rallad|triturad|concentrad|condensad|evaporad|polvo|deshidratad|liofilizad|confitad|caramelizad|escarchad|merengad|chocolate|almibar|escabeche|encurtid|asad|piquillo|choricer|empanad|rebozad|rellen|hilad|precocinad|bravas|ondulad|chips|snack|paja|ajillo|sec[oa]s?$|vegetal|vegan|infantil|corporal|hidratante|limpiador)/;

/**
 * Cómo viene, que no es qué es. El pack pide «Atún en lata» y «Guisantes
 * congelados»; en la despensa hay «Atún claro» y «Guisantes extrafinos», y el
 * plato sale igual. Solo se quita de lo que pide la RECETA.
 */
const HOW_IT_COMES = /^(en|lata|bote|tarro|bri[ck]+|congelad[oa]s?|cocid[oa]s?)$/;

/**
 * Iconos que son el mismo producto en otro color. El diccionario los separa para
 * dibujarlos, no porque un pisto no se haga con pimientos rojos.
 */
const SAME_PRODUCT_ICON: Readonly<Record<string, string>> = {
  "pimiento-rojo": "pimiento",
  "cebolla-morada": "cebolla",
  "manzana-verde": "manzana",
  "uvas-verdes": "uvas",
};

function productFamily(normalizedName: string): string | null {
  const slug = guessProductIcon(normalizedName);
  return slug === null ? null : (SAME_PRODUCT_ICON[slug] ?? slug);
}

/** Palabras de un nombre sin el «de», que los tickets se comen. */
function words(normalizedName: string): string[] {
  return normalizedName
    .split(" ")
    .filter((w) => w.length > 0 && w !== "de" && w !== "del");
}

function sameWord(a: string, b: string): boolean {
  return (
    a === b || numberVariants(a).includes(b) || numberVariants(b).includes(a)
  );
}

/**
 * ¿Qué productos son una variedad de lo que pide la receta? «Leche entera» y
 * «Leche semidesnatada Lauki 1L» lo son de «Leche»; «Leche de avena», «Tomate
 * frito» (de «Tomates») y «Patatas fritas», no.
 *
 * Pide las tres cosas a la vez:
 *   · que el nombre EMPIECE por el del ingrediente, sin mirar singular o plural
 *     ni cómo viene envasado: en español lo que es va delante y el apellido,
 *     detrás;
 *   · que nada de lo que sigue cambie el producto;
 *   · que los dos sean la misma familia para el diccionario de iconos
 *     (`product-icons/guess.ts`), que ya sabe que el arroz con leche es un postre
 *     y la bebida de avena, un brik. Si el diccionario no conoce el ingrediente,
 *     no hay quien lo confirme y la respuesta es no.
 *
 * Solo va en un sentido: a una receta que pide «Queso rallado» no le vale el
 * queso en lonchas.
 *
 * Recibe el ingrediente y devuelve la pregunta, que se le hace a cada producto del
 * catálogo: así lo del ingrediente se prepara una sola vez.
 */
export function varietyOf(ingredient: string): (product: string) => boolean {
  const wanted = words(ingredient).filter((w) => !HOW_IT_COMES.test(w));
  const [first] = wanted;
  if (!first) return () => false;
  let family: string | null | undefined;

  return (product) => {
    // Singular y plural solo cambian el final, así que con otra inicial no hay
    // nada más que mirar. Aquí se queda casi todo el catálogo.
    if (product[0] !== first[0]) return false;
    const offered = words(product);
    if (offered.length < wanted.length) return false;
    if (!wanted.every((w, i) => sameWord(w, offered[i]))) return false;
    if (offered.slice(wanted.length).some((w) => CHANGES_THE_PRODUCT.test(w))) {
      return false;
    }
    if (family === undefined) family = productFamily(ingredient);
    return family !== null && family === productFamily(product);
  };
}
