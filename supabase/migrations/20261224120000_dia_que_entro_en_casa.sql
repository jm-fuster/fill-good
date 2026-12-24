-- ============================================================================
-- El día que entró en casa lo último que se compró de cada producto
-- ============================================================================
-- Hace falta para saber cuánto aguanta lo fresco sin que nadie apunte la fecha:
-- medido el 24-dic-2026, de 274 productos con existencias 6 tenían caducidad. El
-- cálculo es de la app (`src/features/inventory/shelf-life.ts`) y no se guarda;
-- aquí solo va el dato que le falta.
--
-- No sirve `created_at` (la fila es del producto en un sitio, y dura para siempre)
-- ni `updated_at` (se mueve al gastar, al editar y al repasar la despensa).
--
-- Va en dos sentencias a propósito: con el valor por defecto en el propio
-- `add column`, todo lo que ya está en la despensa se daría por comprado hoy.
-- Así las filas de antes se quedan sin día, que es no calcular nada, hasta la
-- próxima compra. Y las nuevas lo llevan las cree quien las cree: la lista, el
-- ticket, el alta a mano o Alexa.
-- ============================================================================

alter table public.inventory_items
  add column if not exists stocked_at date;

alter table public.inventory_items
  alter column stocked_at set default ((now() at time zone 'Europe/Madrid')::date);

comment on column public.inventory_items.stocked_at is
  'Día (en España) en que entró lo último que se compró. Null: no se sabe, y la app no calcula cuánto aguanta.';
