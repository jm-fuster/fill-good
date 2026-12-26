/**
 * Pegar el enlace de una receta: a dónde se deja ir al servidor, qué se saca de la página
 * y cómo queda el formulario. Lo ejecuta `npm run check:receta-enlace` (ver
 * `scripts/check-recipe-link.mjs`).
 *
 * Hay dos cosas que no avisan si se rompen. La primera es de seguridad: la dirección la
 * escribe quien usa la app y la pide nuestro servidor, así que sin sus límites valdría para
 * preguntarle lo que solo se ve desde dentro. Quitar uno no rompe ningún tipo ni ninguna
 * receta. La segunda es qué líneas de la página son la receta: leer de más mete anuncios y
 * fechas en la lista de la compra, y leer de menos, una cena sin sal.
 *
 * Las páginas son inventadas, cada una con una forma de escribir que tienen las webs de
 * verdad. Con las de verdad se midió el 26-dic-2026: 171 páginas de 93 webs. Aquí nada
 * sale a internet: la otra web es un servidor de esta máquina.
 */
import { createServer, type RequestListener } from "node:http";
import { Socket, type AddressInfo, type TcpNetConnectOpts } from "node:net";
import { brotliCompressSync, gzipSync } from "node:zlib";

import { MAX_RECIPE_DESCRIPTION } from "@/features/recipes/limits";
import { fillRecipe, type RecipeDraft } from "@/features/recipes/paste-recipe";
import { dishName, readRecipePage } from "@/features/recipes/read-recipe-page";
import { readRecipeParts } from "@/features/recipes/read-recipe-text";
import {
  asSentences,
  linkHost,
  recipeLinkIn,
  splitLinks,
  withLink,
  withoutLinks,
} from "@/features/recipes/recipe-link";
import {
  fetchPage,
  isPublicAddress,
  MAX_PAGE_BYTES,
  pageUrl,
  type Dial,
} from "@/lib/fetch-page";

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

const igual = (nombre: string, sale: unknown, esperado: unknown) =>
  check(nombre, JSON.stringify(sale) === JSON.stringify(esperado), sale);

// ---------------------------------------------------------------------------
seccion("A dónde se deja ir");
// ---------------------------------------------------------------------------
{
  const no = [
    "http://localhost/receta",
    "http://127.0.0.1/",
    // Las mil formas de escribir 127.0.0.1.
    "http://127.1/",
    "http://2130706433/",
    "http://0x7f.0.0.1/",
    "http://[::1]/",
    "http://[::ffff:127.0.0.1]/",
    "http://169.254.169.254/latest/meta-data/",
    // Ni siquiera una pública: ninguna web de cocina se visita por su número.
    "https://93.184.215.14/",
    "http://router/",
    "https://recetas.example:8443/lentejas",
    "https://ana:clave@recetas.example/lentejas",
    "ftp://recetas.example/lentejas",
    "file:///etc/passwd",
    "javascript:alert(1)",
    "lentejas con chorizo",
    "",
  ];
  igual("fuera lo que no es una página de internet", no.filter((url) => pageUrl(url)), []);
  igual(
    "y dentro las que sí",
    ["https://recetas.example/lentejas", "http://www.recetas.example/?p=12#pasos"].map(
      (url) => pageUrl(url)?.hostname,
    ),
    ["recetas.example", "www.recetas.example"],
  );

  const internas =
    "0.0.0.0 10.1.2.3 100.64.0.1 127.0.0.1 169.254.169.254 172.16.0.1 172.31.255.255 192.0.0.1 192.168.1.1 198.18.0.1 203.0.113.7 224.0.0.1 255.255.255.255 :: ::1 ::ffff:10.0.0.1 64:ff9b::a00:1 fc00::1 fd12::1 fe80::1 fe80::1%eth0 ff02::1 2001::1 2001:db8::1 2002:a00:1:: 3fff::1 no-es-una";
  const publicas =
    "1.1.1.1 93.184.215.14 100.63.255.255 100.128.0.1 172.15.0.1 172.32.0.1 192.167.1.1 223.255.255.255 2606:2800:21f:cb07:6820:80da:af6b:8b2c 2a00:1450:4003:80f::200e";
  igual("ninguna dirección interna o reservada", internas.split(" ").filter(isPublicAddress), []);
  igual(
    "y todas las públicas",
    publicas.split(" ").filter((address) => !isPublicAddress(address)),
    [],
  );
}

// ---------------------------------------------------------------------------
seccion("Lo que contesta la otra web");
// ---------------------------------------------------------------------------
const PUBLICA = { address: "93.184.215.14", family: 4 };
const INTERNA = { address: "127.0.0.1", family: 4 };
let pedidas: string[] = [];

/** Lo que haría internet, con un servidor de esta máquina en el lugar de cualquier web. */
async function con<T>(contesta: RequestListener, haz: (dial: Dial) => Promise<T>): Promise<T> {
  pedidas = [];
  const server = createServer((request, response) => {
    pedidas.push(`${request.headers.host}${request.url}`.replace(":80", ""));
    contesta(request, response);
  });
  await new Promise<void>((ya) => server.listen(0, "127.0.0.1", ya));
  const { port } = server.address() as AddressInfo;
  const dial: Dial = {
    resolve: async (host) => [host.startsWith("dentro") ? INTERNA : PUBLICA],
    // Pregunta a dónde ir, como hace Node, y si se puede se conecta aquí.
    createConnection: (options) => {
      const socket = new Socket();
      const { host = "", lookup } = options as TcpNetConnectOpts;
      lookup!(host, { all: true }, (error) => {
        if (error) socket.destroy(error);
        else socket.connect(port, "127.0.0.1");
      });
      return socket;
    },
  };
  try {
    return await haz(dial);
  } finally {
    server.closeAllConnections();
    server.close();
  }
}

const HTML = { "content-type": "text/html; charset=utf-8" };
const URL_BUENA = "http://recetas.example/lentejas";
/** Qué sale al pedir una página a una web que contesta eso. */
const pide = (contesta: RequestListener, url = URL_BUENA, extra: Dial = {}) =>
  con(contesta, async (dial) => {
    const page = await fetchPage(url, { ...dial, ...extra });
    return "html" in page ? page.html : `(${page.error})`;
  });
const sirve =
  (body: string | Buffer, headers: Record<string, string> = HTML, status = 200): RequestListener =>
  (_, response) => {
    response.writeHead(status, headers).end(body);
  };

{
  igual("una página", await pide(sirve("<p>Ñoquis</p>")), "<p>Ñoquis</p>");

  igual("un nombre que lleva dentro no se pide", await pide(sirve("secreto"), "http://dentro.example/"), "(invalid)");
  igual("ni llega a conectarse", pedidas, []);
  igual(
    "ni si es a donde manda la página de fuera",
    await pide((request, response) => {
      if (request.headers.host?.startsWith("recetas")) {
        response.writeHead(302, { location: "http://dentro.example/clave" }).end();
      } else response.writeHead(200, HTML).end("secreto");
    }),
    "(invalid)",
  );
  igual("que se queda en la primera", pedidas, ["recetas.example/lentejas"]);
  for (const location of ["http://127.0.0.1/", "http://recetas.example:8080/", "file:///etc/passwd"]) {
    igual(`tampoco a ${location}`, await pide(sirve("", { location }, 301)), "(invalid)");
  }

  igual(
    "sigue las redirecciones, también con eñes",
    await pide((request, response) => {
      if (request.url === "/lentejas") {
        response.writeHead(301, { location: Buffer.from("/recetas/piña").toString("latin1") }).end();
      } else response.writeHead(200, HTML).end(decodeURI(request.url!));
    }),
    "/recetas/piña",
  );
  igual("pero no las que dan vueltas", await pide(sirve("", { location: "/lentejas" }, 302)), "(unreachable)");
  check("y se cansa pronto", pedidas.length <= 6, pedidas.length);

  for (const [status, error] of [
    [404, "missing"],
    [410, "missing"],
    [403, "refused"],
    [429, "refused"],
    [503, "refused"],
    [500, "unreachable"],
  ] as const) {
    igual(`un ${status}`, await pide(sirve("<p>No</p>", HTML, status)), `(${error})`);
  }
  igual("un PDF", await pide(sirve("%PDF-1.7", { "content-type": "application/pdf" })), "(not-a-page)");

  const larga = `<p>${"Lentejas. ".repeat(5000)}</p>`;
  igual("comprimida con gzip", await pide(sirve(gzipSync(larga), { ...HTML, "content-encoding": "gzip" })), larga);
  igual("y con brotli", await pide(sirve(brotliCompressSync(larga), { ...HTML, "content-encoding": "br" })), larga);
  // Cabe en 4 KB y ocupa más de lo que se admite: se cuenta ya descomprimida.
  const bomba = gzipSync(Buffer.alloc(MAX_PAGE_BYTES + 1, " "));
  igual(
    `una de ${Math.round(bomba.length / 1024)} KB que ocupa ${MAX_PAGE_BYTES / 1024 / 1024} MB`,
    await pide(sirve(bomba, { ...HTML, "content-encoding": "gzip" })),
    "(not-a-page)",
  );
  igual(
    "y una que no se acaba nunca",
    await pide((_, response) => {
      const sigue = () => {
        while (response.write("Lentejas. ".repeat(5000)));
      };
      response.writeHead(200, HTML).on("drain", sigue);
      sigue();
    }, URL_BUENA, { timeoutMs: 3000 }),
    "(not-a-page)",
  );

  const latin = Buffer.from("<meta charset='iso-8859-1'><p>Ñoquis</p>", "latin1");
  igual("con las letras de antes, si lo dice la página", (await pide(sirve(latin, { "content-type": "text/html" }))).slice(-13), "<p>Ñoquis</p>");
  igual("si lo dice la respuesta", await pide(sirve(Buffer.from("Ñoquis", "latin1"), { "content-type": "text/html; charset=ISO-8859-1" })), "Ñoquis");
  igual("y si no lo dice nadie", await pide(sirve(Buffer.from("Ñoquis", "latin1"), { "content-type": "text/html" })), "Ñoquis");
  igual("una letra rota no estropea las demás", await pide(sirve(Buffer.concat([Buffer.from("Ñoquis "), Buffer.from([0xc3])]))), "Ñoquis \uFFFD");

  igual("la que no contesta", await pide(() => {}, URL_BUENA, { timeoutMs: 150 }), "(unreachable)");
  igual("ni la que se queda a medias", await pide((_, response) => { response.writeHead(200, HTML).write("<p>Len"); }, URL_BUENA, { timeoutMs: 150 }), "(unreachable)");
  igual("ni la que cuelga", await pide((request) => request.socket.destroy()), "(unreachable)");
}

// ---------------------------------------------------------------------------
seccion("Qué hay de receta en una página");
// ---------------------------------------------------------------------------
type Json = Record<string, unknown>;
const datos = (value: Json | Json[]) =>
  `<script type="application/ld+json">${JSON.stringify(value)}</script>`;
/** Lo que lleva cualquier página alrededor. */
const pagina = (contenido: string, cabeza = "<title>Lentejas de la casa | Recetas de Ana</title>") => `<!doctype html>
<html><head>${cabeza}<style>.a{color:red}</style></head><body>
<header><nav><ul><li><a href="/">Inicio</a></li><li><a href="/i">Ingredientes de temporada</a></li></ul></nav></header>
<main>${contenido}</main>
<aside><h3>Lo más leído</h3><ul><li><a href="/1">10 cenas con 3 ingredientes</a></li><li><a href="/2">2 trucos para el arroz</a></li></ul></aside>
<footer><p>Suscríbete y recibe 1 receta cada semana.</p><ul><li>C/ Mayor, 3</li><li>18 de junio de 2026</li></ul></footer>
<script>var x = "<li>2 huevos</li>";</script></body></html>`;

function lee(html: string): string[] {
  const page = readRecipePage(html);
  if (!page) return ["(nada)"];
  const { title, servings, ingredients, steps } = readRecipeParts(page, []);
  return [
    `${title ?? "–"} · ${servings ?? "?"} · ${page.minutes ?? "?"} min`,
    ingredients
      .map(({ name, quantity, unit }) => [name, [quantity, unit].filter(Boolean).join(" ")].filter(Boolean).join(" "))
      .join(" | "),
    steps.join(" | "),
  ];
}

const LISTA = "<li>300 g de lentejas</li><li>2 zanahorias</li><li>Sal</li>";
const PASOS = "<li>Pica la verdura y sofríela 10 minutos.</li><li>Añade las lentejas y cuece 40 minutos.</li>";
const INGREDIENTES = "Lentejas 300 g | Zanahorias 2 ud | Sal";
const PREPARACION = "Pica la verdura y sofríela 10 minutos. | Añade las lentejas y cuece 40 minutos.";
const FICHA: Json = {
  "@type": "Recipe",
  name: "Lentejas de la casa",
  recipeYield: ["4", "4 raciones"],
  totalTime: "PT1H5M",
  recipeIngredient: ["300 g de lentejas", "2 zanahorias", "Sal"],
  recipeInstructions: [
    { "@type": "HowToStep", text: "Pica la verdura y sofríela 10 minutos." },
    { "@type": "HowToStep", text: "Añade las lentejas y cuece 40 minutos." },
  ],
};

{
  const casos: [que: string, html: string, ...esperado: string[]][] = [
    [
      "con sus datos para los buscadores",
      pagina("<h1>Lentejas</h1>", datos({ "@context": "https://schema.org", ...FICHA })),
      "Lentejas de la casa · 4 · 65 min",
      INGREDIENTES,
      PREPARACION,
    ],
    [
      "metidos en un grafo, con los pasos por apartados",
      pagina(
        "",
        datos({
          "@graph": [
            { "@type": "WebPage" },
            {
              ...FICHA,
              "@type": ["Recipe", "NewsArticle"],
              recipeInstructions: [
                { "@type": "HowToSection", name: "El sofrito", itemListElement: [{ text: "Pica la verdura." }] },
                { "@type": "HowToSection", name: "El guiso", itemListElement: [{ text: "Cuece 40 minutos." }] },
              ],
            },
          ],
        }),
      ),
      "Lentejas de la casa · 4 · 65 min",
      INGREDIENTES,
      "El sofrito: Pica la verdura. | El guiso: Cuece 40 minutos.",
    ],
    [
      "y con los pasos de un tirón, en HTML",
      pagina("", datos({ ...FICHA, recipeInstructions: "<p>Pica la verdura.</p><p>Cuece 40&nbsp;minutos &amp; sirve.</p>" })),
      "Lentejas de la casa · 4 · 65 min",
      INGREDIENTES,
      "Pica la verdura. | Cuece 40 minutos & sirve.",
    ],
    [
      "sin datos: una lista detrás de «Ingredientes» y otra de «Preparación»",
      pagina(`<h1>Lentejas de la casa</h1><p>Las de mi abuela, que daban para 12 primos.</p>
        <h2>Ingredientes para 4 personas</h2><ul>${LISTA}</ul>
        <h2>Preparación</h2><ol>${PASOS}</ol>
        <h2>Consejos</h2><ul><li>Remueve 2 veces.</li></ul>
        <h2>También te puede gustar</h2><ul><li><a href="/g">Garbanzos con 3 verduras</a></li></ul>`),
      "Lentejas de la casa · 4 · ? min",
      INGREDIENTES,
      PREPARACION,
    ],
    [
      "en párrafos, con saltos de línea y viñetas a mano",
      pagina(`<h1>Lentejas</h1><p><strong>Ingredientes:</strong><br>- 300 g de lentejas<br>- 2 zanahorias<br>- Sal</p>
        <p><strong>Elaboración:</strong></p><p>Pica la verdura y sofríela 10 minutos.</p><div class="ad">Publicidad</div>
        <p>Añade las lentejas y cuece 40 minutos.</p>`),
      "Lentejas · ? · ? min",
      INGREDIENTES,
      PREPARACION,
    ],
    [
      "con anuncios, recuadros, pies de foto y trucos por medio",
      pagina(`<h1>Receta de lentejas: el truco de mi abuela</h1>
        <h2>Ingredientes</h2><ul><li>300 g de lentejas</li><li>Suscríbete y recibe 10 recetas</li><li>2 zanahorias</li><li>Sal</li></ul>
        <h2>Preparación</h2><p>Pica la verdura y sofríela 10 minutos.</p>
        <aside><p>Corta la cebolla bajo el grifo y no llorarás.</p></aside><p>Las lentejas, en la olla | Ana</p>
        <p>Añade las lentejas y cuece 40 minutos.</p><h3>Trucos</h3><p>Añade un chorrito de vinagre al servir.</p>`),
      "Lentejas · ? · ? min",
      INGREDIENTES,
      PREPARACION,
    ],
    [
      "con la lista en una frase",
      pagina(`<h1>Lentejas</h1><p>Para hacerlas necesitas 300 g de lentejas, 2 zanahorias y sal.</p>
        <h2>Cómo hacer lentejas</h2><p>Pica la verdura y sofríela 10 minutos.</p><p>Añade las lentejas y cuece 40 minutos.</p>`),
      "Lentejas · ? · ? min",
      INGREDIENTES,
      PREPARACION,
    ],
    [
      "con los pasos primero y la lista al final",
      pagina(`<h1>Lentejas</h1><h2>Preparación</h2><ol>${PASOS}</ol><h2>Ingredientes</h2><ul>${LISTA}</ul>`),
      "Lentejas · ? · ? min",
      INGREDIENTES,
      PREPARACION,
    ],
    [
      "con cada paso bajo su título",
      pagina(`<h1>Lentejas</h1><h2>Ingredientes</h2><ul>${LISTA}</ul><h2>Cómo se hacen</h2>
        <h3>Paso 1: El sofrito</h3><p>Pica la verdura y sofríela 10 minutos.</p>
        <h3>Paso 2: El guiso</h3><p>Añade las lentejas y cuece 40 minutos.</p>`),
      "Lentejas · ? · ? min",
      INGREDIENTES,
      "El sofrito: Pica la verdura y sofríela 10 minutos. | El guiso: Añade las lentejas y cuece 40 minutos.",
    ],
    [
      "con lo de la masa y lo del relleno en dos listas",
      pagina(`<h1>Empanada</h1><h2>Ingredientes</h2><h3>Para la masa:</h3><ul><li>500 g de harina</li></ul>
        <h3>Para el relleno:</h3><ul><li>3 latas de atún</li></ul><h2>Preparación</h2><ol><li>Amasa la harina.</li><li>Rellena y hornea.</li></ol>`),
      "Empanada · ? · ? min",
      "Harina 500 g | Latas de atún 3 ud",
      "Amasa la harina. | Rellena y hornea.",
    ],
    [
      "también si cada una lleva su «Ingredientes»",
      pagina(`<h1>Empanada</h1><h2>Ingredientes de la masa</h2><ul><li>500 g de harina</li><li>1 huevo</li></ul>
        <h2>Ingredientes para el relleno</h2><ul><li>3 tomates</li></ul><h2>Preparación</h2><ol><li>Amasa la harina.</li><li>Rellena y hornea.</li></ol>`),
      "Empanada · ? · ? min",
      "Harina 500 g | Huevo 1 ud | Tomates 3 ud",
      "Amasa la harina. | Rellena y hornea.",
    ],
    [
      "y si empieza en la misma línea que su rótulo",
      pagina(`<h1>Macarrones</h1><ul><li>Ingredientes: 300 g de macarrones</li><li>1 cebolla</li>
        <li>Ingredientes para la bechamel: 50 g de harina</li><li>600 ml de leche</li></ul><h2>Preparación</h2><ol><li>Cuece la pasta.</li><li>Haz la bechamel y gratina.</li></ol>`),
      "Macarrones · ? · ? min",
      "Macarrones 300 g | Cebolla 1 ud | Harina 50 g | Leche 600 ml",
      "Cuece la pasta. | Haz la bechamel y gratina.",
    ],
    [
      "si los datos no traen las cantidades y la página sí",
      pagina(
        `<h1>Lentejas</h1><h2>Ingredientes</h2><ul>${LISTA}</ul><h2>Preparación</h2><ol>${PASOS}</ol>`,
        datos({ ...FICHA, recipeIngredient: ["Lentejas", "Zanahorias", "Sal"] }),
      ),
      "Lentejas de la casa · 4 · 65 min",
      INGREDIENTES,
      PREPARACION,
    ],
    [
      "o si parten los pasos por las comas",
      pagina(
        `<h1>Lentejas</h1><h2>Ingredientes</h2><ul>${LISTA}</ul><h2>Preparación</h2><ol><li>Pica la cebolla, el ajo y sofríelos.</li><li>Cuece 40 minutos.</li></ol>`,
        datos({ ...FICHA, recipeInstructions: ["Pica la cebolla", "el ajo y sofríelos.", "Cuece 40 minutos."] }),
      ),
      "Lentejas de la casa · 4 · 65 min",
      INGREDIENTES,
      "Pica la cebolla, el ajo y sofríelos. | Cuece 40 minutos.",
    ],
    [
      "con dos recetas, la primera",
      pagina(`<h1>Lentejas</h1><h2>Ingredientes</h2><ul>${LISTA}</ul><h2>Preparación</h2><ol>${PASOS}</ol>
        <h1>Garbanzos</h1><h2>Ingredientes</h2><ul><li>400 g de garbanzos</li><li>1 puerro</li></ul><h2>Preparación</h2><ol><li>Cuece los garbanzos.</li></ol>`),
      "Lentejas · ? · ? min",
      INGREDIENTES,
      PREPARACION,
    ],
    [
      "si no están los pasos, sin ellos",
      pagina(`<h1>Lentejas</h1><h2>Ingredientes</h2><ul>${LISTA}</ul><p>Las lentejas vienen de La Armuña.</p>`),
      "Lentejas · ? · ? min",
      INGREDIENTES,
      "",
    ],
    [
      "con datos rotos, lo que se ve",
      pagina(
        `<h1>Lentejas</h1><h2>Ingredientes</h2><ul>${LISTA}</ul><h2>Preparación</h2><ol>${PASOS}</ol>`,
        '<script type="application/ld+json">{"@type":"Recipe",</script>',
      ),
      "Lentejas · ? · ? min",
      INGREDIENTES,
      PREPARACION,
    ],
    [
      "un artículo con números no es una receta",
      pagina(`<h1>Tipos de harina</h1><h2>Ingredientes de calidad</h2><p>Hay 3 tipos.</p><ul><li>1 Fuerza</li><li>2 Extracción</li><li>3 Trigo</li><li>4 Centeno</li><li>5 Cebada</li><li>6 Trucos</li></ul>`),
      "(nada)",
    ],
    [
      "ni una portada con sus fechas",
      pagina(`<h1>Recetas</h1><p>Encuentra aquí ideas con pocos ingredientes.</p><ul><li>18 junio, 2026</li><li>3 mayo, 2026</li><li>27 enero, 2026</li></ul>`),
      "(nada)",
    ],
  ];
  for (const [que, html, ...esperado] of casos) igual(que, lee(html), esperado);
}

// ---------------------------------------------------------------------------
seccion("El nombre del plato, sin lo que se le pone para el buscador");
// ---------------------------------------------------------------------------
for (const [titulo, nombre] of [
  ["Lentejas con chorizo", "Lentejas con chorizo"],
  ["Receta de lentejas con chorizo", "lentejas con chorizo"],
  ["La receta más fácil de tarta de queso: muy cremosa y sin horno", "tarta de queso"],
  ["Cómo hacer croquetas de jamón paso a paso", "croquetas de jamón"],
  ["Croquetas de jamón: la receta de la abuela", "Croquetas de jamón"],
  ["Receta original: cómo preparar un hummus casero", "hummus casero"],
  ["Pollo al ajillo, un clásico que nunca falla", "Pollo al ajillo"],
  ["Las mejores albóndigas en salsa", "albóndigas en salsa"],
  ["Brownie fácil y rápido en 20 minutos", "Brownie"],
  ["Arroz con leche que sabe a gloria", "Arroz con leche"],
  ["Huevos rotos con jamón y patatas", "Huevos rotos con jamón y patatas"],
  ["Pizza 4 quesos", "Pizza 4 quesos"],
]) {
  igual(titulo, dishName(titulo), nombre);
}

// ---------------------------------------------------------------------------
seccion("El enlace en lo que se pega");
// ---------------------------------------------------------------------------
{
  const LENTEJAS = "https://www.recetas.example/lentejas-2517246.html";
  const casos: [que: string, texto: string, esperado: string | null][] = [
    ["solo", LENTEJAS, LENTEJAS],
    ["con espacios", `  ${LENTEJAS}\n`, LENTEJAS],
    ["en un mensaje, con el punto de la frase", `Mira qué pinta tienen (${LENTEJAS}).`, LENTEJAS],
    ["con el nombre encima", `Lentejas de la casa\n${LENTEJAS}`, LENTEJAS],
    ["dos veces el mismo", `${LENTEJAS} ${LENTEJAS}`, LENTEJAS],
    ["sin https", "www.recetas.example/lentejas", "https://www.recetas.example/lentejas"],
    ["con sus paréntesis", "https://recetas.example/Pisto_(plato)", "https://recetas.example/Pisto_(plato)"],
    ["dos distintos: no se sabe cuál", `${LENTEJAS} https://recetas.example/pisto`, null],
    ["una receta que acaba con el suyo es texto", `Ingredientes:\n300 g de lentejas\nSal\n${LENTEJAS}`, null],
    ["también sin rótulo", `Lentejas\n300 g de lentejas\nSal\n${LENTEJAS}`, null],
    ["y si es larga", `${"Pica la verdura. ".repeat(20)}${LENTEJAS}`, null],
    ["ninguno", "Lentejas con chorizo", null],
  ];
  for (const [que, texto, esperado] of casos) igual(que, recipeLinkIn(texto), esperado);

  igual("la web, por su nombre", ["https://www.recetas.example/a", "https://m.recetas.example"].map(linkHost), ["recetas.example", "recetas.example"]);
  igual(
    "se guarda sin lo que dice de dónde vienes",
    withLink("", "https://recetas.example/ver?id=7&utm_source=correo&fbclid=x#pasos", 1000),
    "Receta de https://recetas.example/ver?id=7",
  );
  const nota = "La de mamá";
  const conNota = withLink(nota, LENTEJAS, 1000);
  igual("detrás de lo que hubiera", conNota, `${nota}\nReceta de ${LENTEJAS}`);
  igual("una sola vez", withLink(conNota, LENTEJAS, 1000), conNota);
  igual("y si no cabe, no lo corta", withLink(nota, LENTEJAS, 40), nota);
  igual("a la IA no le llega", withoutLinks(conNota), nota);
  igual("ni si es lo único", withoutLinks(withLink("", LENTEJAS, 1000)), "");
  igual("en la ficha se ve el nombre de la web", splitLinks(asSentences(conNota)), [
    { text: "La de mamá. Receta de " },
    { text: "recetas.example", href: LENTEJAS },
    { text: "." },
  ]);
  igual("y lo que no es un enlace se queda como está", splitLinks("javascript:alert(1) <b>"), [
    { text: "javascript:alert(1) <b>" },
  ]);
}

// ---------------------------------------------------------------------------
seccion("Cómo queda el formulario");
// ---------------------------------------------------------------------------
{
  const VACIO: RecipeDraft = {
    name: "",
    description: "",
    servings: "2",
    minutes: "",
    asksServings: false,
    rows: [{ key: 0, name: "", quantity: "", unit: "none", optional: false, productId: null }],
    steps: [{ key: 0, text: "" }],
  };
  const url = "https://recetas.example/lentejas";
  const PAGINA = {
    title: "lentejas",
    servings: 4 as number | null,
    minutes: 65 as number | null,
    ingredients: ["300 g de lentejas", "Sal"],
    steps: ["Cuece 40 minutos."],
  };
  const rellena = (borrador: Partial<RecipeDraft>, cambios: Partial<typeof PAGINA> = {}) => {
    const draft = { ...VACIO, ...borrador };
    const page = { ...PAGINA, ...cambios };
    let clave = 100;
    const sale = fillRecipe(
      draft,
      { field: "name", rest: draft.name },
      { ...readRecipeParts(page, []), minutes: page.minutes, url },
      () => clave++,
    );
    if (!sale) return "(nada que rellenar)";
    return [
      `${sale.name || "–"} · ${sale.servings}${sale.asksServings ? "?" : ""} · ${sale.minutes || "–"}`,
      sale.description,
      sale.rows.map(({ name, quantity }) => `${name} ${quantity}`.trim()).join(" | "),
      sale.steps.map(({ text }) => text).join(" | "),
      [sale.message?.title, ...(sale.message?.notes ?? [])].join(" · "),
    ];
  };
  const AVISO = "Receta leída: 2 ingredientes y 1 paso · Revísala antes de guardar.";
  const PUESTO = [`Receta de ${url}`, "Lentejas 300 | Sal", "Cuece 40 minutos."];
  igual("en blanco, se rellena todo", rellena({}), ["Lentejas · 4 · 65", ...PUESTO, AVISO]);
  igual(
    "lo que ya estaba escrito se queda",
    rellena({ name: "Las de Ana", minutes: "50", servings: "3", description: "Con laurel" }),
    ["Las de Ana · 4 · 50", `Con laurel\nReceta de ${url}`, ...PUESTO.slice(1), AVISO],
  );
  const conLoSuyo = { ...VACIO.rows[0], name: "Garbanzos", quantity: "400" };
  igual("y con ingredientes puestos, solo entran los pasos", rellena({ rows: [conLoSuyo] }), [
    "Lentejas · 2 · 65",
    `Receta de ${url}`,
    "Garbanzos 400",
    "Cuece 40 minutos.",
    "Receta leída: 1 paso · Revísala antes de guardar. · Tus ingredientes se quedan como estaban.",
  ]);
  igual("si a la página le faltan los pasos o las raciones, lo dice", rellena({}, { steps: [], servings: null }), [
    "Lentejas · 2? · 65",
    `Receta de ${url}`,
    "Lentejas 300 | Sal",
    "",
    "Receta leída: 2 ingredientes · Revísala antes de guardar. · No dice para cuántas raciones es. · Los pasos no se han encontrado.",
  ]);
  igual("con todo puesto, nada", rellena({ rows: [conLoSuyo], steps: [{ key: 0, text: "Guisa." }] }), "(nada que rellenar)");
  igual("un ayuno de tres días no son minutos", (rellena({}, { minutes: 4320 }) as string[])[0], "Lentejas · 4 · –");
  check("el tope de la descripción es el de la base", MAX_RECIPE_DESCRIPTION === 1000);
}

// ---------------------------------------------------------------------------
seccion("Y con páginas hechas para atascarla");
// ---------------------------------------------------------------------------
{
  const mega = (trozo: string) => trozo.repeat(Math.ceil((2 * 1024 * 1024) / trozo.length));
  const casos: [string, string][] = [
    ["etiquetas que no se cierran", mega("<div>")],
    ["guiones sin cerrar", mega("<script")],
    ["comentarios sin cerrar", mega("<!--")],
    ["comillas sin cerrar", mega('<a href="')],
    ["letras escapadas", mega("&amp;")],
    ["rótulos de ingredientes", mega("<h2>Ingredientes</h2>")],
    ["rótulos con su lista", mega("<h2>Ingredientes</h2><ul><li>2 huevos</li></ul>")],
    ["rótulos en párrafos", mega("<p>Ingredientes</p><p>2 huevos</p><p>Sal</p>")],
    ["frases que hablan de ellos", mega("<p>Necesitas ingredientes</p><p>2 huevos</p>")],
    ["una lista sin fin", `<h2>Ingredientes</h2><ul>${mega("<li>2 huevos</li>")}</ul>`],
    ["una línea sin fin", `<h2>Ingredientes</h2><p>${mega("2 huevos, ")}</p>`],
    ["paréntesis", `<h2>Ingredientes</h2><li>${mega("(")}</li>`],
    ["espacios", `<h2>Ingredientes</h2><li>2${mega(" ")}huevos</li>`],
    ["datos muy hondos", `<script type="application/ld+json">${"[".repeat(1e6)}</script>`],
    ["muchas recetas", datos(Array.from({ length: 3000 }, () => FICHA))],
    ["un título sin fin", `<title>${mega("receta de ")}</title><h2>Ingredientes</h2><ul>${LISTA}</ul>`],
    ["pasos sin fin", `<h2>Ingredientes</h2><ul>${LISTA}</ul><h2>Pasos</h2>${mega("<p>Pela, corta y pica la cebolla en la olla</p>")}`],
  ];
  for (const [que, html] of casos) {
    // El tiempo de procesador, y no el de reloj, que depende de qué más esté corriendo.
    const antes = process.cpuUsage();
    const page = readRecipePage(html);
    if (page) readRecipeParts(page, []);
    const { user, system } = process.cpuUsage(antes);
    const ms = Math.round((user + system) / 1000);
    check(`2 MB de ${que}${ms < 3000 ? "" : `: ${ms} ms`}`, ms < 3000);
  }
}

console.log(fallos === 0 ? "\nTodo correcto." : `\n${fallos} comprobaciones han fallado.`);
if (fallos > 0) process.exit(1);
