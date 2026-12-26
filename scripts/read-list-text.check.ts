/**
 * Varias cosas de una vez: lo que se escribe seguido en el campo y lo que se pega de un
 * mensaje (`read-list-text.ts`), y lo que vale un número escrito (`readListEntry`). Lo
 * ejecuta `npm run check:lista`, dentro de `list-sync.check.ts`.
 *
 * Quien escribió el mensaje no pensaba en una app, y leerlo mal no da error: apunta un
 * producto que se llama «leche, pan y huevos», o compra tres kilos de tomates a quien
 * quería tres. Cada caso es una forma en la que escribe la gente; si una regla cambia,
 * aquí se ve a qué otras se lleva por delante.
 */
import { LOCAL_CATALOG } from "@/features/local-list/catalog";
import { addAllToList } from "@/features/shopping-list/components/change-list";
import type { EditableList } from "@/features/shopping-list/list-store";
import type { SyncedItem } from "@/features/shopping-list/list-sync";
import { listAsText } from "@/features/shopping-list/list-text";
import type { CatalogProduct, ListItem } from "@/features/shopping-list/queries";
import { readListEntry, toAddInput } from "@/features/shopping-list/quick-add";
import {
  MAX_PASTED,
  readPastedList,
  splitEntries,
} from "@/features/shopping-list/read-list-text";
import { normalizeName } from "@/lib/normalize";
import type { ParsedItem } from "@/lib/parse-quantity";
import { toasts } from "./sonner.stub";

type Check = (nombre: string, condicion: boolean, extra?: unknown) => void;

const producto = (name: string, packSize: number | null = null): CatalogProduct => ({
  ...LOCAL_CATALOG[0],
  id: `p-${name}`,
  name,
  normalizedName: normalizeName(name),
  defaultUnit: "ud",
  packSize,
});

/** Un hogar recién creado, y uno con lo suyo. */
const NUEVO = LOCAL_CATALOG;
const CASA = [
  ...LOCAL_CATALOG.filter((p) => p.name !== "Huevos"),
  producto("Huevos", 10),
  producto("Canónigos y rúcula Florette"),
  producto("Canónigos"),
  producto("12 huevos camperos"),
  producto("Leche, brick 1 l"),
];

/** «leche» o «patatas · 2 kg». */
const dicho = ({ name, quantity, unit }: ParsedItem) =>
  quantity === null ? name : `${name} · ${[quantity, unit].filter(Boolean).join(" ")}`;

const escrito = (texto: string, catalogo: CatalogProduct[]) =>
  splitEntries(texto, catalogo).map((cosa) => dicho(readListEntry(cosa, catalogo)));

/** Lo que sale en la hoja; entre paréntesis, sin marcar. */
const pegado = (texto: string, catalogo: CatalogProduct[]) =>
  readPastedList(texto, catalogo).entries.map((cosa) =>
    cosa.doubtful ? `(${dicho(cosa)})` : dicho(cosa),
  );

export function checkReadListText(check: Check, seccion: (titulo: string) => void) {
  const casos = (
    lee: typeof escrito,
    catalogo: CatalogProduct[],
    lista: [texto: string, ...esperado: string[]][],
  ) => {
    for (const [texto, ...esperado] of lista) {
      const sale = lee(texto, catalogo);
      check(
        `«${texto.replaceAll("\n", " ⏎ ")}» → ${esperado.join(" | ") || "nada"}`,
        sale.join(" | ") === esperado.join(" | "),
        sale,
      );
    }
  };

  seccion("Varias cosas escritas seguidas");
  casos(escrito, NUEVO, [
    ["leche, pan y huevos", "leche", "pan", "huevos"],
    ["leche y pan", "leche", "pan"],
    ["pan,2 leches", "pan", "leches · 2"],
    ["1,5 kg de patatas, tomates y papel higiénico", "patatas · 1.5 kg", "tomates", "papel higiénico"],
    ["arroz, 2 kg, pan", "arroz · 2 kg", "pan"],
    // Nada de esto está en el catálogo: lo sabe el diccionario de los dibujos.
    ["fresas y kiwis", "fresas", "kiwis"],
    ["leche desnatada y pan integral", "leche desnatada", "pan integral"],
    // Lo que trae su cantidad delante es otra cosa.
    ["tortilla de patatas y 2 aguas", "tortilla de patatas", "aguas · 2"],
    // Como se le dice a una persona.
    ["hola! puedes comprar leche y pan?", "leche", "pan"],
    ["Acuérdate de la leche y el pan", "leche", "pan"],
    ["Para la cena: tortilla, pan, jamón", "tortilla", "pan", "jamón"],
    ["[10:14, 26/12/2026] Ana: Leche, pan", "Leche", "pan"],
    // A medio escribir.
    ["leche,", "leche"],
    ["leche y ", "leche"],
    ["leche, p", "leche", "p"],
    [" , "],
    [""],
    ["hola", "hola"],
  ]);

  seccion("Y lo que es una sola aunque lleve «y» o una coma");
  casos(escrito, NUEVO, [
    ["croquetas de jamón y queso", "croquetas de jamón y queso"],
    ["pizza jamón y queso", "pizza jamón y queso"],
    ["patatas fritas sabor sal y vinagre", "patatas fritas sabor sal y vinagre"],
    ["pan, leche entera y desnatada", "pan", "leche entera y desnatada"],
    ["toallitas cara y manos", "toallitas cara y manos"],
    ["agua con gas y sin gas", "agua con gas y sin gas"],
    ["bolsas de basura 30 y 50 litros", "bolsas de basura 30 y 50 litros"],
    ["leche, sin lactosa", "leche sin lactosa"],
    ["leche (la azul, no la verde)", "leche (la azul, no la verde)"],
    ["La Casera y pan", "La Casera y pan"],
  ]);
  casos(escrito, CASA, [
    ["Canónigos y rúcula Florette, pan", "Canónigos y rúcula Florette", "pan"],
    // Sin acabar de escribirlo: si se partiera, el desplegable ya no lo encontraría.
    ["canónigos y rúc", "canónigos y rúc"],
    ["canónigos y pan", "canónigos", "pan"],
    ["Leche, brick 1 l", "Leche, brick 1 l"],
  ]);

  seccion("Lo que vale un número");
  casos(escrito, NUEVO, [
    // Los tomates van al peso, y tres tomates no son tres kilos.
    ["3 tomates", "tomates · 3 ud"],
    ["1 tomate", "tomate · 1 ud"],
    ["tomates 1,5", "tomates · 1.5"],
    ["2 arroz", "arroz · 2"],
    ["6 leches", "leches · 6"],
    // Ni una mantequilla, un gramo.
    ["una mantequilla", "mantequilla · 1 ud"],
    ["café 50", "café · 50"],
    ["una docena de huevos", "huevos · 12 ud"],
    ["huevos (media docena), pan", "huevos · 6 ud", "pan"],
    ["un par de cebollas", "cebollas · 2 ud"],
    ["kilo y medio de carne picada", "carne picada · 1.5 kg"],
    ["200 de jamón serrano", "jamón serrano · 200 g"],
    ["un cuarto de jamón york", "un cuarto de jamón york"],
    // El envase no es parte del nombre, si ya se tiene lo de dentro.
    ["una barra de pan y leche", "Pan · 1 ud", "leche"],
    ["2 botes de tomate frito", "Tomate frito · 2 ud"],
    ["3 bricks de leche", "Leche · 3 ud"],
    ["un paquete de macarrones", "Macarrones · 1 ud"],
    ["paquete de arroz, 1 kg", "Arroz · 1 kg"],
    // También detrás, que es como se escribe en una lista.
    ["leche, 2 botellas, pan", "Leche · 2 ud", "pan"],
    ["Tomate frito: 2 botes", "Tomate frito · 2 ud"],
    ["Atún 3 latas", "latas de atún · 3"],
    // Pero lo que se vende suelto, envasado es otra cosa.
    ["2 botes de tomate", "botes de tomate · 2"],
    ["un bote de lentejas", "bote de lentejas · 1"],
    ["un paquete de patatas", "paquete de patatas · 1"],
    ["una bolsa de naranjas", "bolsa de naranjas · 1"],
  ]);
  casos(escrito, CASA, [
    // En packs de diez, una docena es uno, y no doce. Dos, sí, son dos packs.
    ["una docena de huevos", "huevos · 1 ud"],
    ["10 huevos", "huevos · 1"],
    ["6 huevos", "huevos · 1"],
    ["2 huevos", "huevos · 2"],
    ["12 huevos camperos, 2 ud", "12 huevos camperos · 2 ud"],
  ]);

  seccion("Una lista pegada");
  casos(pegado, NUEVO, [
    ["Leche\n2 kg de patatas\nHuevos", "Leche", "patatas · 2 kg", "Huevos"],
    ["-Leche\n• Pan\n* Huevos\n1. Sal\n2) Arroz", "Leche", "Pan", "Huevos", "Sal", "Arroz"],
    ["Leche 2\nPan: 1\nHuevos - 12", "Leche · 2", "Pan · 1", "Huevos · 12"],
    ["Leche\n6 l\nPan", "Leche · 6 l", "Pan"],
    ["Patatas\n1.500 g", "Patatas · 1500 g"],
    ["🥛 leche\n🍞 pan 🙏🏻", "leche", "pan"],
    // Varios mensajes de WhatsApp, en el ordenador, en iPhone y en Android.
    ["[10:32, 26/12/2026] Ana: Leche\n[10:33, 26/12/2026] Ana: ah, y huevos", "Leche", "huevos"],
    ["[26/12/26, 10:32:05] Ana: Leche\n[26/12/26, 10:32:15] +34 600 00 00 00: pan y huevos", "Leche", "pan", "huevos"],
    ["26/12/26, 10:32 - Ana: Lista de la compra\n26/12/26, 10:33 - Ana: Leche", "Leche"],
    ["Ana, [26/12/2026 10:32]\nLeche\n\nAna, [26/12/2026 10:33]\nPan", "Leche", "Pan"],
    // Los títulos no se compran.
    ["Lista de la compra\nLeche\n\nFrutería:\nPlátanos", "Leche", "Plátanos"],
    ["Limpieza\n- lejía\n\nFruta\n- plátanos", "lejía", "plátanos"],
    ["Leche\nFruta", "Leche", "Fruta"],
    // Lo que puede sobrar sale, pero sin marcar.
    ["Hola cariño!! Puedes pasar por el súper?\n- leche\n- pan\nGracias ❤️", "(Hola cariño!! Puedes pasar por el súper?)", "leche", "pan", "(Gracias ❤️)"],
    ["- Leche\n\nLlamar a mamá", "Leche", "(Llamar a mamá)"],
    ["Leche\nNos vemos en casa a las ocho", "Leche", "(Nos vemos en casa a las ocho)"],
    ["[ ] Leche\n[x] Pan\n~Huevos~\n☑ Sal", "Leche", "(Pan)", "(Huevos)", "(Sal)"],
    ["*Leche*\n_Pan_", "Leche", "Pan"],
  ]);
  const larga = Array.from({ length: MAX_PASTED + 30 }, (_, i) => `Cosa ${i}ª`).join("\n");
  const { entries, isCut } = readPastedList(larga, NUEVO);
  check(
    "lo que no cabe se dice, no se pierde en silencio",
    entries.length === MAX_PASTED && isCut && !readPastedList("Leche", NUEVO).isCut,
    { entries: entries.length, isCut },
  );

  seccion("La lista que manda «Enviar», pegada en otra casa");
  {
    const linea = (
      name: string,
      quantity: number | null,
      unit: ListItem["unit"],
      extra: Partial<ListItem> = {},
    ): ListItem => ({
      id: name,
      productId: null,
      name,
      quantity,
      unit,
      isChecked: false,
      position: 0,
      createdAt: "2026-12-26T10:00:00.000Z",
      categoryName: "Verdura",
      categoryIcon: "🥦",
      categorySort: 1,
      categoryId: null,
      productIcon: null,
      packSize: null,
      ...extra,
    });
    const lista = [
      linea("Patatas", 2, "kg"),
      linea("Tomates", null, "kg"),
      linea("Canónigos y rúcula Florette", 1, "ud"),
      linea("12 huevos camperos", 3, "ud"),
      linea("Jamón serrano", 200, "g", { categoryName: "Carne", categorySort: 2 }),
      linea("Cable USB", 1, null, { categoryName: "Otros", categoryIcon: null }),
      linea("Peras", 3, "ud", { content: { size: 200, unit: "g", estimate: true } }),
      linea("Huevos", 2, "ud", { packSize: 10 }),
    ];
    for (const grouped of [true, false]) {
      const texto = listAsText(lista, { grouped });
      const enCasa = pegado(texto, CASA).sort();
      check(
        `${grouped ? "por pasillos" : "sin pasillos"} llega lo mismo que salió`,
        enCasa.join(" | ") ===
          [
            "12 huevos camperos · 3 ud",
            "Cable USB",
            "Canónigos y rúcula Florette",
            "Huevos · 2 ud",
            "Jamón serrano · 200 g",
            "Patatas · 2 kg",
            "Peras · 3 ud",
            "Tomates",
          ].join(" | "),
        enCasa,
      );
    }
    const sinPack = pegado(listAsText(lista, { grouped: true }), NUEVO);
    check(
      "y dos packs de diez son veinte donde no vienen en pack",
      sinPack.includes("Huevos · 20 ud"),
      sinPack,
    );
  }

  seccion("Apuntarlo, y deshacerlo");
  {
    const fila = (id: string, name: string, quantity: number, unit: SyncedItem["unit"]) => ({
      id,
      productId: LOCAL_CATALOG.find((p) => p.name === name)?.id ?? null,
      name,
      quantity,
      unit,
      isChecked: false,
      position: 0,
      createdAt: "2026-12-26T10:00:00.000Z",
    });
    let filas: SyncedItem[] = [fila("a", "Leche", 6, "l"), fila("b", "Pan", 1, "ud")];
    const antes = JSON.stringify(filas);
    // Lo justo de una lista: `create`, `change` y `remove`, sin red ni pantalla.
    const lista = {
      items: () => filas,
      create: (nueva: Omit<SyncedItem, "id">) => {
        filas = [...filas, { ...fila(`n${filas.length}`, "", 1, null), ...nueva }];
      },
      change: (id: string, campos: Partial<SyncedItem>) => {
        filas = filas.map((f) => (f.id === id ? { ...f, ...campos } : f));
      },
      remove: (id: string) => {
        filas = filas.filter((f) => f.id !== id);
      },
    } as unknown as EditableList<SyncedItem>;
    const apunta = (texto: string, stock?: Record<string, string>) =>
      addAllToList(
        lista,
        NUEVO,
        splitEntries(texto, NUEVO).map((cosa) =>
          toAddInput(readListEntry(cosa, NUEVO), NUEVO),
        ),
        { stock },
      );

    const pan = LOCAL_CATALOG.find((p) => p.name === "Pan")!.id;
    apunta("2 leches, kiwis, pan y 3 tomates", { [pan]: "2 ud" });
    const quedan = filas.map(dicho);
    check(
      "lo que ya estaba se suma, y lo nuevo va con mayúscula",
      quedan.join(" | ") === "Leche · 8 l | Pan · 2 ud | Kiwis · 1 | Tomates · 3 ud",
      quedan,
    );
    const aviso = toasts.at(-1);
    check(
      "se cuenta en un solo aviso, con lo que hay en casa",
      toasts.length === 1 &&
        aviso?.title ===
          "2 productos añadidos a la lista · 2 ya estaban (cantidades sumadas)" &&
        aviso.description === "En casa ya tienes Pan (2 ud).",
      toasts,
    );
    aviso?.action?.onClick();
    check(
      "y «Deshacer» deja la lista como estaba, también lo sumado",
      JSON.stringify(filas) === antes,
      filas,
    );
  }
}
