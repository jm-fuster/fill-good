-- ============================================================================
-- Migración — La despensa y el menú, en tiempo real en los dos móviles
-- ============================================================================
-- Hasta aquí solo la lista avisaba de lo que cambiaba la otra persona. Lo que
-- se gastaba en la despensa o se cambiaba en el menú se veía al volver a la app
-- o al cambiar de pantalla.
--
-- Con las dos tablas en la publicación, Realtime manda cada cambio a los móviles
-- de la casa (la RLS de siempre decide a cuáles) y la pantalla que lo enseña se
-- vuelve a pedir: `lib/home-changes.ts` y `lib/fresh-page.ts`.
--
-- `replica identity full`, por lo mismo que en la lista (20260730100000): con la
-- de por defecto, el registro de un borrado solo lleva el `id`, el filtro por
-- hogar no puede casar y el borrado no le llega a nadie. En estas dos se borra:
-- quitar un producto del inventario, vaciar un hueco, rehacer la semana.
-- ============================================================================

alter publication supabase_realtime
  add table public.inventory_items, public.menu_entries;

alter table public.inventory_items replica identity full;
alter table public.menu_entries replica identity full;
