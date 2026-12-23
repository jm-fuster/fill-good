import { ICON_VIEWBOXES } from "./slugs";

/**
 * Catálogo de iconos de producto (L16). Presenta los slugs del registro agrupados
 * en secciones legibles para el selector, con etiqueta en español y palabras clave
 * para el buscador. El registro (`ICON_BODIES`) es la fuente de verdad de qué
 * iconos existen; este archivo solo los ordena y nombra para la UI. Lo consulta a
 * través de `slugs.ts`, que se genera del registro, porque este módulo llega al
 * navegador y el registro no debe (ver `scripts/gen-product-icon-sprite.mjs`).
 *
 * Estilo propio: iconos a color plano de Fluent Emoji Flat (MIT) más cincuenta y
 * cinco dibujados para la app en la misma gramática visual. Cada SVG trae sus propios
 * rellenos, así que el color no depende del tema: es lo que permite distinguir de un
 * vistazo un tomate de una manzana.
 */

/** Icono genérico de reserva cuando no hay slug ni categoría reconocibles. */
export const DEFAULT_ICON_SLUG = "paquete";

export type IconSection = { title: string; slugs: string[] };

export const ICON_SECTIONS: IconSection[] = [
  {
    title: "Fruta",
    slugs: [
      "manzana", "manzana-verde", "platano", "naranja", "limon", "lima", "pomelo", "fresa",
      "frambuesa", "uvas", "uvas-verdes", "sandia", "pina", "pera", "melocoton", "ciruela",
      "cerezas", "melon", "kiwi", "mango", "coco", "arandanos", "aguacate", "granada",
      "higo", "caqui",
    ],
  },
  {
    title: "Verdura",
    slugs: [
      "zanahoria", "tomate", "patata", "boniato", "cebolla", "cebolla-morada", "ajo",
      "puerro", "apio", "pimiento", "pimiento-rojo", "guindilla", "brocoli", "coliflor",
      "col", "maiz", "guisantes", "judias-verdes", "pepino", "calabacin", "calabaza",
      "lechuga", "espinacas", "esparragos", "berenjena", "remolacha", "rabano",
      "champinon", "aceituna", "jengibre",
    ],
  },
  {
    title: "Carne",
    slugs: [
      "carne", "carne-picada", "pollo", "costilla", "albondigas", "salchichas", "bacon",
      "jamon", "fiambre", "chorizo", "tofu",
    ],
  },
  {
    title: "Pescado y marisco",
    slugs: [
      "pescado", "salmon", "gamba", "cangrejo", "langosta", "calamar", "pulpo",
      "ostra", "surimi", "sardinas",
    ],
  },
  {
    title: "Lácteos y huevos",
    slugs: [
      "leche", "yogur", "queso", "queso-blanco", "huevo", "mantequilla", "helado",
      "helado-cucurucho",
    ],
  },
  {
    title: "Panadería",
    slugs: ["pan", "pan-plano", "baguette", "croissant", "bagel", "pretzel", "tortitas", "gofre"],
  },
  {
    title: "Despensa",
    slugs: [
      "arroz", "pasta", "cereales", "conserva", "atun", "tarro", "ketchup",
      "mostaza", "mayonesa", "mermelada", "aceite", "miel", "sal", "azucar", "especias",
      "hierbas", "harina", "alubias", "garbanzos", "cacahuetes", "almendras", "nueces",
      "pistachos", "castana", "patatas-bolsa", "sarten",
    ],
  },
  {
    title: "Dulces",
    slugs: [
      "chocolate", "galleta", "caramelo", "piruleta", "donut", "tarta",
      "cupcake", "pastel", "flan", "palomitas", "dango",
    ],
  },
  {
    title: "Bebidas",
    slugs: [
      "agua", "cafe", "tetera", "mate", "refresco", "brik", "zumo", "te-burbujas",
      "vaso", "vino", "vino-blanco", "cerveza", "copas", "coctel", "champan",
    ],
  },
  {
    title: "Platos preparados",
    slugs: [
      "pizza", "hamburguesa", "perrito", "patatas-fritas", "sandwich", "taco",
      "burrito", "sushi", "sopa", "fideos", "ensalada",
      "paella", "tortilla", "empanadilla",
    ],
  },
  {
    title: "Limpieza e higiene",
    slugs: [
      "esponja", "jabon", "cubo", "papelera", "escoba", "desatascador",
      "papel", "bote-spray", "burbujas", "wc", "bolsas", "cesta", "guantes",
      "cepillo-dientes", "diente", "maquinilla", "tijeras", "pintalabios",
    ],
  },
  {
    title: "Salud y farmacia",
    slugs: ["pastilla", "tirita", "jeringa", "termometro"],
  },
  {
    title: "Bebé y mascotas",
    slugs: ["biberon", "peluche", "huellas", "hueso", "perro", "gato"],
  },
  {
    title: "Otros",
    slugs: [
      "hielo", "vela", "cerilla", "llave", "martillo", "carrito", "paquete",
      "bombilla", "pila", "aguja", "regalo",
    ],
  },
];

/** Etiqueta legible de cada slug (para aria-label y tooltip del selector). */
export const ICON_LABELS: Record<string, string> = {
  manzana: "Manzana", "manzana-verde": "Manzana verde", platano: "Plátano",
  naranja: "Naranja", limon: "Limón", fresa: "Fresa", uvas: "Uvas",
  sandia: "Sandía", pina: "Piña", pera: "Pera", melocoton: "Melocotón",
  cerezas: "Cerezas", melon: "Melón", kiwi: "Kiwi", mango: "Mango",
  coco: "Coco", arandanos: "Arándanos", aguacate: "Aguacate",
  zanahoria: "Zanahoria", tomate: "Tomate", patata: "Patata",
  cebolla: "Cebolla", ajo: "Ajo", pimiento: "Pimiento", guindilla: "Guindilla",
  brocoli: "Brócoli", maiz: "Maíz", pepino: "Pepino", lechuga: "Lechuga",
  berenjena: "Berenjena", champinon: "Champiñón", aceituna: "Aceituna",
  jengibre: "Jengibre",
  carne: "Carne", pollo: "Pollo", costilla: "Costilla", bacon: "Bacon",
  perrito: "Perrito caliente",
  pescado: "Pescado", gamba: "Gamba", cangrejo: "Cangrejo", langosta: "Langosta",
  calamar: "Calamar", ostra: "Ostra",
  leche: "Leche", queso: "Queso", huevo: "Huevo", mantequilla: "Mantequilla",
  helado: "Helado", "helado-cucurucho": "Cucurucho",
  pan: "Pan", "pan-plano": "Tortillas de trigo y pita", baguette: "Baguette",
  croissant: "Croissant", bagel: "Bagel", pretzel: "Pretzel",
  tortitas: "Tortitas", gofre: "Gofre",
  arroz: "Arroz", pasta: "Pasta", conserva: "Conserva", tarro: "Salsa",
  miel: "Miel", sal: "Sal", cacahuetes: "Frutos secos", alubias: "Legumbres",
  chocolate: "Chocolate", galleta: "Galleta", caramelo: "Caramelo",
  piruleta: "Piruleta", donut: "Donut", tarta: "Tarta", cupcake: "Cupcake",
  pastel: "Pastel", flan: "Flan", palomitas: "Palomitas", dango: "Brocheta dulce",
  cafe: "Café", tetera: "Té", mate: "Mate", refresco: "Refresco",
  "te-burbujas": "Té con burbujas", vaso: "Licor", vino: "Vino",
  cerveza: "Cerveza", copas: "Brindis", coctel: "Cóctel", champan: "Champán",
  pizza: "Pizza", hamburguesa: "Hamburguesa", "patatas-fritas": "Patatas fritas",
  sandwich: "Sándwich", taco: "Taco", burrito: "Burrito", sushi: "Sushi",
  sopa: "Guiso", fideos: "Fideos", ensalada: "Ensalada",
  esponja: "Esponja", jabon: "Jabón", cubo: "Cubo", escoba: "Escoba",
  papel: "Papel", "bote-spray": "Detergente", burbujas: "Burbujas",
  wc: "Baño", cesta: "Cesta", "cepillo-dientes": "Cepillo de dientes",
  diente: "Dentífrico",
  biberon: "Biberón", huellas: "Mascotas", hueso: "Hueso", perro: "Perro",
  gato: "Gato",
  hielo: "Hielo", paquete: "Genérico", bombilla: "Bombilla", pila: "Pila",
  aguja: "Costura", regalo: "Regalo",
  // Ampliación L16b
  sarten: "Sartén", hierbas: "Hierbas", castana: "Castaña", brik: "Brik",
  papelera: "Basura", desatascador: "Desatascador", bolsas: "Bolsas",
  maquinilla: "Maquinilla", tijeras: "Tijeras", pintalabios: "Cosmética",
  pastilla: "Medicamento", tirita: "Tirita", jeringa: "Jeringa",
  termometro: "Termómetro", peluche: "Juguete", vela: "Vela", llave: "Llave",
  martillo: "Herramientas", carrito: "Carrito", cerilla: "Cerillas",
  // Ampliación L16c (fruta/verdura)
  lima: "Lima", frambuesa: "Frambuesa", ciruela: "Ciruela", guisantes: "Guisantes",
  puerro: "Puerro", col: "Col", calabaza: "Calabaza",
  esparragos: "Espárragos", remolacha: "Remolacha",
  // Ampliación L16d
  yogur: "Yogur", agua: "Agua", aceite: "Aceite", harina: "Harina",
  jamon: "Jamón", tortilla: "Tortilla", calabacin: "Calabacín",
  coliflor: "Coliflor", boniato: "Boniato", paella: "Paella", pulpo: "Pulpo",
  surimi: "Surimi", empanadilla: "Empanadilla", cereales: "Cereales",
  // Ampliación L16f
  guantes: "Guantes",
  // Ampliación L16g
  salmon: "Salmón", chorizo: "Embutido", fiambre: "Fiambre",
  atun: "Atún en lata", "pimiento-rojo": "Pimiento rojo", albondigas: "Albóndigas",
  // Ampliación L16h
  "uvas-verdes": "Uva blanca", pomelo: "Pomelo", granada: "Granada", higo: "Higo",
  caqui: "Caqui", "cebolla-morada": "Cebolla morada", apio: "Apio",
  espinacas: "Espinacas", rabano: "Rábano", "judias-verdes": "Judías verdes",
  "carne-picada": "Carne picada", salchichas: "Salchichas", tofu: "Tofu",
  sardinas: "Sardinas en lata", "queso-blanco": "Queso blanco", ketchup: "Kétchup",
  mostaza: "Mostaza", mayonesa: "Mayonesa", mermelada: "Mermelada",
  especias: "Especias", azucar: "Azúcar", garbanzos: "Garbanzos",
  almendras: "Almendras", nueces: "Nueces", pistachos: "Pistachos",
  "patatas-bolsa": "Patatas de bolsa", zumo: "Zumo de naranja",
  "vino-blanco": "Vino blanco",
};

/** Sinónimos de búsqueda por slug (además de la etiqueta). Normalizados aparte. */
export const ICON_KEYWORDS: Record<string, string> = {
  "manzana-verde": "manzana verde granny smith golden",
  platano: "banana", naranja: "mandarina clementina", uvas: "uva racimo",
  cacahuetes: "cacahuete anacardos avellanas pipas frutos secos",
  alubias: "judias lentejas legumbre",
  perrito: "salchicha frankfurt hot dog bocadillo",
  chorizo: "chorizo fuet salchichon longaniza sobrasada morcilla salami embutido curado",
  fiambre: "jamon cocido york pavo lonchas mortadela embutido",
  albondigas: "albondiga",
  carne: "filete ternera cerdo picada solomillo",
  pollo: "muslo ave pavo",
  costilla: "chuleta cordero",
  leche: "nata lacteo batido",
  queso: "quesos lonchas rallado",
  pescado: "merluza sardina lubina dorada bacalao",
  salmon: "salmon ahumado lomo",
  atun: "atun lata conserva bonito sardinas",
  "pimiento-rojo": "pimiento rojo morron piquillo",
  gamba: "gambas langostinos marisco",
  pan: "hogaza barra molde",
  arroz: "arroz risotto",
  pasta: "macarrones espaguetis fideos tallarines",
  conserva: "lata bote tomate frito maiz",
  tarro: "tarro bote salsa pesto sofrito pate hummus encurtidos conserva",
  cafe: "te infusion cafe",
  refresco: "cola bebida vaso",
  vino: "tinto blanco copa",
  cerveza: "birra cerveza",
  "patatas-fritas": "congeladas freir gajo",
  "bote-spray": "detergente lavavajillas suavizante lejia limpiador desodorante gel champu spray limpieza",
  jabon: "jabon gel pastilla",
  papel: "papel higienico cocina rollo servilletas",
  cubo: "basura fregona cubo",
  "cepillo-dientes": "cepillo dental",
  diente: "pasta dentifrico dientes",
  huellas: "mascota perro gato pienso",
  aguacate: "guacamole",
  chocolate: "cacao colacao tableta bombones",
  paquete: "otros generico caja producto",
  sarten: "cocina cacerola olla freir",
  hierbas: "hierba oregano laurel perejil albahaca romero tomillo cilantro hierbabuena menta",
  castana: "castanas frutos secos nuez",
  brik: "tetrabrik carton zumo caldo leche",
  papelera: "basura residuos bolsa cubo",
  desatascador: "atasco desatascar",
  bolsas: "bolsa plastico congelacion zip",
  maquinilla: "cuchilla afeitar afeitado rasuradora",
  tijeras: "tijera cortar",
  pintalabios: "cosmetica maquillaje labial rimel",
  pastilla: "medicamento pastillas ibuprofeno paracetamol aspirina medicina farmacia analgesico vitamina",
  tirita: "tiritas aposito venda cura botiquin gasa",
  jeringa: "jeringuilla inyeccion vacuna",
  termometro: "fiebre temperatura",
  peluche: "juguete juguetes muneco osito",
  vela: "velas cera",
  cerilla: "cerillas fosforos mechero encender fuego",
  llave: "llaves candado",
  martillo: "herramienta herramientas clavo tornillo bricolaje destornillador",
  carrito: "carro compra",
  lima: "limon verde",
  frambuesa: "mora arandano frutos rojos",
  ciruela: "ciruelas",
  guisantes: "guisante vaina habas",
  puerro: "puerros",
  col: "repollo lombarda coles bruselas",
  calabaza: "calabazas crema",
  esparragos: "esparrago trigueros",
  remolacha: "remolachas",
  yogur: "yogures yogurt griego desnatado lacteo",
  agua: "agua mineral botella garrafa",
  aceite: "aceite oliva girasol virgen extra",
  harina: "harina reposteria levadura pan rallado",
  jamon: "jamon serrano iberico curado paleta",
  tortilla: "tortilla patatas espanola",
  calabacin: "calabacines",
  coliflor: "coliflores",
  boniato: "batata boniatos",
  paella: "paellera guiso arroz",
  pulpo: "pulpos",
  surimi: "palitos cangrejo surimi",
  empanadilla: "empanadillas empanada gyoza",
  cereales: "cereal muesli avena granola desayuno bol",
  ostra: "ostras mejillones berberechos almejas navajas vieiras percebes concha bivalvo",
  champinon: "champinones setas seta portobello shiitake",
  vaso: "whisky ron ginebra vodka vermut licor copa",
  guantes: "guante fregar latex vinilo",
  "pan-plano": "pan pita naan wrap fajita tortilla trigo maiz",
  pastel: "tarta cumpleanos entera",
  "uvas-verdes": "uva verde moscatel racimo",
  pomelo: "toronja",
  granada: "granadas",
  higo: "higos breva",
  caqui: "kaki persimon",
  "cebolla-morada": "cebolla roja",
  espinacas: "espinaca acelga kale verdura hoja",
  apio: "hinojo caldo",
  rabano: "rabanos nabo",
  "judias-verdes": "judia vaina",
  "carne-picada": "picada mixta ternera cerdo burger",
  salchichas: "salchicha frankfurt butifarra",
  tofu: "tempeh seitan soja vegetal vegano",
  sardinas: "sardinillas anchoas caballa lata conserva",
  "queso-blanco": "fresco burgos mozzarella feta requeson brie camembert cabra ricotta",
  ketchup: "catsup salsa tomate",
  mostaza: "salsa",
  mayonesa: "mahonesa alioli salsa",
  mermelada: "confitura fresa melocoton",
  especias: "especia pimenton pimienta comino curry canela azafran condimento",
  azucar: "edulcorante stevia panela moreno terrones",
  garbanzos: "garbanzo legumbre",
  almendras: "almendra frutos secos",
  nueces: "nuez frutos secos",
  pistachos: "pistacho frutos secos",
  "patatas-bolsa": "patatas fritas chips aperitivo snack nachos",
  zumo: "zumo naranja vaso jugo",
  "vino-blanco": "verdejo albarino copa",
};

/** ¿Existe un icono con este slug en el registro? Fuente de verdad para validar. */
export function isKnownIcon(slug: string | null | undefined): boolean {
  return (
    typeof slug === "string" &&
    Object.prototype.hasOwnProperty.call(ICON_VIEWBOXES, slug)
  );
}
