-- ============================================================================
-- Lo que decía «1 g» o «1 ml» desde el primer día
-- ============================================================================
-- Al marcar «qué tienes en casa» entraba todo con un 1, también lo que se cuenta en
-- gramos o en mililitros: el café salía como «1 g». La app ya no lo hace (pone lo que
-- suele traer el envase, `starterQuantity`), pero quien se dio de alta antes lo sigue
-- teniendo. Medido el 27-dic-2026: 17 filas en 4 casas, y ninguna se ha tocado nunca.
--
-- Son las mismas cantidades que pondría hoy la app. Solo cambia lo que sigue como el
-- primer día: si alguien puso ahí un 1 a propósito, `updated_at` ya no es el del alta.
--
-- No se toca `updated_at`: la app creería que se acaba de contar y dejaría de
-- preguntar si sigue en casa.
-- ============================================================================

do $$
begin
  alter table public.inventory_items disable trigger inventory_touch_updated_at;

  update public.inventory_items i
  set quantity = envase.cantidad
  from public.products p
  join (
    values
      ('cafe', 250),
      ('cacao soluble', 400),
      ('frutos secos', 200),
      ('gambas congeladas', 400),
      ('jamon cocido', 150),
      ('jamon serrano', 100),
      ('mantequilla', 250),
      ('nata para cocinar', 200),
      ('queso curado', 200),
      ('queso rallado', 200)
  ) as envase (nombre, cantidad) on envase.nombre = p.normalized_name
  where i.product_id = p.id
    and i.quantity = 1
    and i.unit in ('g', 'ml')
    and i.updated_at - i.created_at < interval '5 seconds';

  alter table public.inventory_items enable trigger inventory_touch_updated_at;
end $$;
