/**
 * Tres cosas que en una casa se saben y que comparar nombres no ve (puro, sin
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
 *   3. **La galleta con mantequilla no es mantequilla** (`couldBe`). Lo que el
 *      catálogo no tiene con ese nombre se busca por parecido, y el parecido es de
 *      letras. Medido el 25-dic-2026 en las casas reales: de 23 parejas distintas,
 *      seis estaban mal —unas alitas hacían de pechugas; el tomate frito, de tomate
 *      en la ensalada—, y a una casa se le proponía un puré hecho con sus galletas.
 *
 * Las tres reglas se equivocan hacia «falta»: decir que falta algo que está se ve
 * y se corrige de un vistazo; dar por hecho un plato que no sale, no.
 */
import { guessProductIcon } from "@/lib/product-icons/guess";
import { productWords, sameStart, sameWord } from "@/lib/product-words";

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
 * Y las que en la receta no son un detalle: quien pide macarrones sin gluten no
 * puede con los otros, y el salmón ahumado no sale del fresco. Lo demás que añade
 * una receta es cosa de quien cocina: su «Zanahoria rallada» es la que hay en casa.
 */
const HAS_TO_SAY_IT =
  /^(gluten|lactosa|alcohol|vegan|vegetal|ahumad|piquillo|choricer|almibar|escabeche)/;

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
  const wanted = productWords(ingredient).filter((w) => !HOW_IT_COMES.test(w));
  const [first] = wanted;
  if (!first) return () => false;
  let family: string | null | undefined;

  return (product) => {
    // Singular y plural solo cambian el final, así que con otra inicial no hay
    // nada más que mirar. Aquí se queda casi todo el catálogo.
    if (product[0] !== first[0]) return false;
    const offered = productWords(product);
    if (offered.length < wanted.length) return false;
    if (!wanted.every((w, i) => sameWord(w, offered[i]))) return false;
    if (offered.slice(wanted.length).some((w) => CHANGES_THE_PRODUCT.test(w))) {
      return false;
    }
    if (family === undefined) family = productFamily(ingredient);
    return family !== null && family === productFamily(product);
  };
}

/** Lo que va detrás de cada «de»: de qué es la harina, de qué el filete. */
function afterDe(normalizedName: string): string[] {
  const words = normalizedName.split(" ");
  return words.filter((_, i) => words[i - 1] === "de" || words[i - 1] === "del");
}

/**
 * ¿Puede ser lo que pide la receta un producto que se llama PARECIDO? Es la criba de
 * los trigramas (`resolveIngredient`), que cuentan letras y no saben qué es cada
 * palabra. Es más laxa que `varietyOf` —acepta erratas, y que el producto diga menos
 * que la receta— y pide:
 *
 *   · que ninguno de los dos lleve algo que lo cambia y que el otro no dice;
 *   · que no sean de otra cosa, ni por lo que va detrás del «de» (la harina de maíz
 *     no es la de trigo) ni para el diccionario de iconos (la bebida de avena no es
 *     leche);
 *   · que empiecen por lo mismo. La receta puede empezar por el corte o el envase
 *     («Filete de merluza», «Lata de atún»): entonces el producto tiene que empezar
 *     por algo que ella diga, y el diccionario, confirmar que es lo mismo.
 */
export function couldBe(ingredient: string, product: string): boolean {
  const wanted = productWords(ingredient);
  const offered = productWords(product);
  const asked = (word: string) => wanted.some((w) => sameWord(w, word));
  const said = (word: string) => offered.some((w) => sameWord(w, word));

  if (offered.some((w) => CHANGES_THE_PRODUCT.test(w) && !asked(w))) return false;
  if (wanted.some((w) => HAS_TO_SAY_IT.test(w) && !said(w))) return false;

  const wantedOf = afterDe(ingredient);
  const offeredOf = afterDe(product);
  if (
    wantedOf.length > 0 &&
    offeredOf.length > 0 &&
    !wantedOf.some(said) &&
    !offeredOf.some(asked)
  ) {
    return false;
  }

  const family = productFamily(ingredient);
  const other = productFamily(product);
  const known = family !== null && other !== null;
  if (known && family !== other) return false;

  return sameStart(ingredient, product) || (known && asked(offered[0]));
}
