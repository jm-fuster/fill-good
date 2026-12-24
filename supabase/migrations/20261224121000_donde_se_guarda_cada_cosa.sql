-- ============================================================================
-- El sitio habitual de un producto es donde está guardado
-- ============================================================================
-- `products.default_location` es donde entra cada compra, y solo se escribía al
-- crear el producto: lo que nace de un ticket o de la lista, en la despensa. Mover
-- la leche a la nevera no lo cambiaba, así que la compra siguiente volvía a la
-- despensa. Medido el 24-dic-2026: 64 de 337 filas en un sitio que no era el
-- habitual y 22 productos repartidos en dos.
--
-- Con lo fresco además se equivocaba el aviso: el pollo que se congela al llegar
-- volvía a entrar en la nevera y decía «Mejor gastar hoy».
--
-- Desde esta versión la app lo apunta al mover una fila (`rememberLocation`, en
-- `src/features/inventory/actions.ts`). Esto pone al día lo que ya se había movido.
-- Lo repartido en dos sitios se queda como está: no se sabe cuál es el bueno.
-- ============================================================================

update public.products p
set default_location = i.location
from public.inventory_items i
where i.product_id = p.id
  and i.household_id = p.household_id
  and i.location <> p.default_location
  and not exists (
    select 1
    from public.inventory_items otra
    where otra.product_id = p.id
      and otra.location <> i.location
  );
