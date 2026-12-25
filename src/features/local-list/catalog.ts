import type { StoreCategory } from "@/features/categories/queries";
import type { CatalogProduct } from "@/features/shopping-list/queries";
import { normalizeName } from "@/lib/normalize";
import type { UnitType } from "@/lib/supabase/types";

/**
 * Los pasillos y los productos de la lista sin cuenta: los mismos con los que nace un
 * hogar (`seed_default_categories` y `seed_default_products`). Así se escribe «lec» y
 * sale Leche desde el primer día, y al crear la cuenta cada línea encuentra su
 * producto por el nombre. Que sigan siendo los mismos lo fija
 * `npm run check:sin-cuenta`.
 *
 * Van aquí y no se le piden al servidor para que funcione sin cobertura y no haga
 * falta sesión para leer nada.
 */
const SEEDS: [
  aisle: string,
  icon: string,
  products: Partial<Record<UnitType, string>>,
][] = [
  [
    "Fruta",
    "🍎",
    { ud: "Plátanos, Manzanas, Peras, Limones", kg: "Naranjas" },
  ],
  [
    "Verdura",
    "🥦",
    {
      kg: "Patatas, Cebollas, Tomates, Zanahorias",
      ud: "Ajos, Pimientos, Calabacines, Lechuga, Pepinos, Brócoli",
    },
  ],
  [
    "Carne",
    "🥩",
    {
      kg: "Pechugas de pollo, Carne picada, Lomo de cerdo",
      g: "Jamón cocido, Jamón serrano",
    },
  ],
  ["Pescado", "🐟", { kg: "Salmón, Merluza" }],
  [
    "Lácteos y huevos",
    "🥛",
    {
      l: "Leche",
      ud: "Huevos, Yogures",
      g: "Queso curado, Queso rallado, Mantequilla",
      ml: "Nata para cocinar",
    },
  ],
  ["Panadería", "🍞", { ud: "Pan, Pan de molde" }],
  [
    "Despensa",
    "🥫",
    {
      l: "Aceite de oliva virgen extra, Aceite de girasol, Caldo de pollo",
      kg: "Arroz, Macarrones, Espaguetis, Lentejas, Harina de trigo, Azúcar, Sal",
      ud: "Garbanzos cocidos, Atún en lata, Tomate frito, Cereales, Mayonesa, Miel",
      ml: "Vinagre",
      g: "Café, Cacao soluble, Pan rallado",
    },
  ],
  [
    "Congelados",
    "🧊",
    { g: "Guisantes congelados, Gambas congeladas", ud: "Pizza congelada" },
  ],
  [
    "Bebidas",
    "🥤",
    { l: "Agua embotellada, Zumo de naranja", ud: "Refrescos, Cerveza" },
  ],
  [
    "Snacks y dulces",
    "🍫",
    { ud: "Galletas, Chocolate, Patatas fritas", g: "Frutos secos" },
  ],
  [
    "Limpieza",
    "🧽",
    {
      ud: "Papel higiénico, Papel de cocina, Detergente para la ropa, Suavizante, Lavavajillas, Limpiador multiusos, Bolsas de basura",
      l: "Lejía",
    },
  ],
  [
    "Higiene",
    "🧴",
    {
      ud: "Gel de ducha, Champú, Pasta de dientes, Desodorante, Jabón de manos",
    },
  ],
  ["Mascotas", "🐾", {}],
  ["Otros", "📦", {}],
];

export const LOCAL_AISLES: StoreCategory[] = SEEDS.map(
  ([name, icon], index) => ({ id: name, name, icon, sortOrder: index + 1 }),
);

/** En el orden del catálogo de un hogar que aún no ha comprado nada: el alfabético. */
export const LOCAL_CATALOG: CatalogProduct[] = SEEDS.flatMap(
  ([aisle, categoryIcon, products], index) =>
    Object.entries(products).flatMap(([unit, names]) =>
      names.split(", ").map((name) => {
        const normalizedName = normalizeName(name);
        return {
          id: normalizedName,
          name,
          normalizedName,
          defaultUnit: unit as UnitType,
          // Dónde se guarda en casa da igual: aquí no hay despensa.
          defaultLocation: "pantry" as const,
          purchaseCount: 0,
          packSize: null,
          icon: null,
          categoryName: aisle,
          categoryIcon,
          categorySort: index + 1,
        };
      }),
    ),
).sort((a, b) => a.name.localeCompare(b.name, "es"));
