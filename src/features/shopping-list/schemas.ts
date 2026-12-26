import { z } from "zod";

import { MAX_CHANGES, MAX_NAME, MAX_QUANTITY } from "./outbox";

const unit = z.enum(["ud", "g", "kg", "ml", "l"]);

/** Sitio de una fila en la lista. */
const position = z.number().int().min(0).max(1_000_000);

/** Cantidad opcional para la lista: vacío → null, si hay valor debe ser > 0. */
const optionalQuantity = z
  .string()
  .trim()
  .optional()
  .transform((v) => (v && v.length > 0 ? Number(v.replace(",", ".")) : null))
  .refine((v) => v === null || (Number.isFinite(v) && v > 0), {
    message: "Cantidad no válida.",
  });

/**
 * Alta múltiple desde los menús, las recetas y el repaso de despensa. Un alta es
 * un producto del catálogo (id) o un nombre nuevo; la cantidad es opcional (la
 * pone el servidor con el defecto de la unidad) y aquí llega ya como número, no
 * como texto de formulario.
 *
 * El tope de 100 no es decorativo: la petición de una Server Action va limitada a
 * 1 MB y el catálogo entero de una casa cabe de sobra por debajo de esa cifra.
 */
export const addListItemsSchema = z
  .array(
    z.union([
      z.object({
        kind: z.literal("product"),
        productId: z.string().uuid(),
        quantity: z.number().positive().finite().nullish(),
        /** Solo si se escribió («300 g arroz»); sin ella, la del producto. */
        unit: unit.nullish(),
        ifMissing: z.boolean().optional(),
      }),
      z.object({
        kind: z.literal("free"),
        name: z.string().trim().min(1).max(120),
        quantity: z.number().positive().finite().nullish(),
        unit: unit.nullish(),
      }),
    ]),
  )
  .min(1, "No has marcado nada.")
  .max(100, "Demasiados productos de una vez.");

export type AddListItemsInput = z.infer<typeof addListItemsSchema>;

export const updateListItemSchema = z.object({
  itemId: z.string().uuid(),
  name: z
    .string()
    .trim()
    .min(1, "Escribe qué necesitas.")
    .max(120, "Demasiado largo."),
  quantity: optionalQuantity,
  unit: unit.optional(),
});

/**
 * Instantánea que el cliente devuelve al deshacer un borrado. Da forma al
 * payload (el resto — que la lista y el producto sean del hogar activo, que la
 * atribución apunte a miembros reales — se re-valida en la acción contra la
 * base: la instantánea viajó por el cliente y pudo manipularse).
 */
export const restoreListItemSchema = z.object({
  id: z.string().uuid(),
  list_id: z.string().uuid(),
  household_id: z.string().uuid(),
  product_id: z.string().uuid().nullable(),
  name: z.string().trim().min(1).max(120),
  quantity: z.number().positive().finite().max(MAX_QUANTITY).nullable(),
  unit: unit.nullable(),
  is_checked: z.boolean(),
  checked_by: z.string().max(64).nullable(),
  checked_at: z.string().datetime({ offset: true }).nullable(),
  added_by: z.string().max(64).nullable(),
  position,
  created_at: z.string().datetime({ offset: true }),
});

/**
 * Lo que manda un móvil a `POST /api/lista` (`SyncRequest`). Los cambios se leen
 * aparte, uno a uno, para que uno malo no tire a los demás.
 */
export const syncRequestSchema = z.object({
  listId: z.string().uuid(),
  // Cada cambio puede ser un UPDATE: sin tope, un payload fabricado son miles.
  changes: z.array(z.unknown()).max(MAX_CHANGES),
  view: z.enum(["lista", "compra"]).optional(),
});

/** Lo justo de un cambio para poder contestar por él. */
export const changeRefSchema = z.object({ id: z.string(), rev: z.number() });

/** Un cambio (`WireChange`): cómo tiene que quedar una fila. */
export const wireChangeSchema = z
  .object({
    id: z.string().uuid(),
    rev: z.number(),
    create: z
      .object({
        name: z.string().trim().min(1).max(MAX_NAME),
        productId: z.string().uuid().nullable(),
      })
      .optional(),
    removed: z.literal(true).optional(),
    checked: z.boolean().optional(),
    quantity: z.number().min(0).max(MAX_QUANTITY).nullable().optional(),
    unit: unit.nullable().optional(),
    position: position.optional(),
  })
  // Más que el `id` y el `rev`: un cambio que no cambia nada no es un cambio.
  .refine((change) => Object.keys(change).length > 2);
