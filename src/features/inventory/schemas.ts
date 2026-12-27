import { z } from "zod";

const unit = z.enum(["ud", "g", "kg", "ml", "l"]);
const location = z.enum(["pantry", "fridge", "freezer", "other"]);

/**
 * Unidad del contenido de un envase: solo medidas. 'ud' queda fuera a propósito
 * (contar unidades dentro de una compra es `packSize`, no contenido).
 */
const contentUnit = z
  .enum(["g", "kg", "ml", "l"], { error: "Unidad de contenido no válida." })
  .optional()
  .transform((v) => v ?? null);

const optionalNumber = z
  .string()
  .trim()
  .optional()
  .transform((v) => (v && v.length > 0 ? Number(v.replace(",", ".")) : null))
  .refine((v) => v === null || (Number.isFinite(v) && v >= 0), {
    message: "Cantidad no válida.",
  });

/** Como optionalNumber pero estrictamente > 0 (p. ej. unidades por pack, F4). */
const positiveOptionalNumber = z
  .string()
  .trim()
  .optional()
  .transform((v) => (v && v.length > 0 ? Number(v.replace(",", ".")) : null))
  .refine((v) => v === null || (Number.isFinite(v) && v > 0), {
    message: "Debe ser mayor que 0.",
  });

export const addInventorySchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Escribe el nombre del producto.")
    .max(120, "Nombre demasiado largo."),
  categoryId: z
    .string()
    .trim()
    .optional()
    .transform((v) => (v && v.length > 0 ? v : null)),
  // Sin elegirla, la del producto.
  location: location.optional(),
  unit,
  quantity: z
    .string()
    .trim()
    .min(1, "Indica una cantidad.")
    .transform((v) => Number(v.replace(",", ".")))
    .refine((v) => Number.isFinite(v) && v > 0, {
      message: "La cantidad debe ser mayor que 0.",
    }),
  expiryDate: z
    .string()
    .trim()
    .optional()
    .transform((v) => (v && v.length > 0 ? v : null)),
  minQuantity: optionalNumber,
  packSize: positiveOptionalNumber,
  // Contenido de cada unidad (500 ml por brick). Van en pareja: la coherencia
  // entre los dos la comprueba la acción, para poder dar un error concreto.
  contentSize: positiveOptionalNumber,
  contentUnit,
  // true = el contenido es un peso medio (fruta, carne al peso), no el dato de
  // un envase. Checkbox: llega como "on" o no llega.
  contentIsEstimate: z
    .string()
    .optional()
    .transform((v) => v === "on" || v === "true"),
});

export const editInventorySchema = z.object({
  inventoryId: z.string().uuid(),
  productId: z.string().uuid(),
  name: z
    .string()
    .trim()
    .min(1, "Escribe el nombre del producto.")
    .max(120, "Nombre demasiado largo."),
  categoryId: z
    .string()
    .trim()
    .optional()
    .transform((v) => (v && v.length > 0 ? v : null)),
  location,
  quantity: z
    .string()
    .trim()
    .transform((v) => Number(v.replace(",", ".")))
    .refine((v) => Number.isFinite(v) && v >= 0, {
      message: "Cantidad no válida.",
    }),
  // La cantidad sale de «¿Cuánto queda?» (Nivel) y no se ha escrito a mano.
  levelPicked: z
    .string()
    .optional()
    .transform((v) => v === "true"),
  expiryDate: z
    .string()
    .trim()
    .optional()
    .transform((v) => (v && v.length > 0 ? v : null)),
  useSoon: z
    .string()
    .optional()
    .transform((v) => v === "true"),
  minQuantity: optionalNumber,
  packSize: positiveOptionalNumber,
  // Contenido de cada unidad (500 ml por brick). Van en pareja: la coherencia
  // entre los dos la comprueba la acción, para poder dar un error concreto.
  contentSize: positiveOptionalNumber,
  contentUnit,
  // true = el contenido es un peso medio (fruta, carne al peso), no el dato de
  // un envase. Checkbox: llega como "on" o no llega.
  contentIsEstimate: z
    .string()
    .optional()
    .transform((v) => v === "on" || v === "true"),
  // Unidad de la fila: decide si el pack aplica (ud) y es editable, para poder
  // recolocar lo que entró de un ticket con la unidad equivocada (la calabaza
  // que llegó como 0,72 kg y en casa es 1 pieza).
  unit: unit.optional(),
  // Tienda preferida (L15): clave de cadena o vacío → null (sin preferencia).
  preferredChain: z
    .string()
    .trim()
    .max(40, "Nombre de tienda demasiado largo.")
    .optional()
    .transform((v) => (v && v.length > 0 ? v : null)),
  // Icono manual (L16): slug del registro o vacío → null (automático). La
  // validación del slug contra el registro se hace en la acción.
  icon: z
    .string()
    .trim()
    .max(40, "Icono no válido.")
    .optional()
    .transform((v) => (v && v.length > 0 ? v : null)),
});

/** Selector inicial "¿Qué tienes ya en casa?": ids de producto a añadir en lote. */
export const starterItemsSchema = z.object({
  productIds: z
    .array(z.string().uuid())
    .min(1, "Marca al menos un producto.")
    .max(100, "Demasiados productos a la vez."),
});

/**
 * Qué hay en casa y qué no: el inventario entero, lo dudoso de un repaso o un solo
 * producto desde su ficha.
 */
export const catchUpSchema = z.object({
  from: z.enum(["page", "review", "item"]),
  answers: z
    .array(
      z.object({
        id: z.string().uuid(),
        updatedAt: z.string().max(40),
        here: z.boolean(),
      }),
    )
    .min(1, "No hay nada que guardar.")
    // Lo que cabe en una lectura del inventario.
    .max(1000, "Demasiados productos a la vez."),
});

const isoDate = /^\d{4}-\d{2}-\d{2}$/;

/** «Qué gastar primero», tras la compra: cambios en lote (id → fecha, marca y sitio). */
export const expiryReviewSchema = z.object({
  updates: z
    .array(
      z.object({
        id: z.string().uuid(),
        expiryDate: z
          .string()
          .trim()
          .nullable()
          .refine((v) => v === null || v === "" || isoDate.test(v), {
            message: "Fecha no válida.",
          })
          .transform((v) => (v && v.length > 0 ? v : null)),
        useSoon: z.boolean(),
        location,
      }),
    )
    .min(1, "No hay nada que guardar.")
    // Cada elemento es un UPDATE: mismo tope (y motivo) que el resto de lotes.
    .max(200, "Demasiados productos a la vez."),
});
