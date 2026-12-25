-- ============================================================================
-- Lo que estaba en la despensa sin que nadie lo pusiera
-- ============================================================================
-- Hasta dic-2026 todo lo que se daba de alta con un ticket, al finalizar la compra
-- o a mano nacía en la despensa (`products.default_location`), también el pescado.
-- La app ya no lo hace (`src/features/inventory/guess-location.ts`), pero eso solo
-- vale para lo que se compre por primera vez: lo que ya existe seguía entrando allí.
--
-- La migración de ayer (`20261224121000`) puso al día lo que se había movido y dejó
-- lo repartido en dos sitios, porque no se sabía cuál era el bueno. Sí se sabe: con
-- «despensa» de habitual, la fila de la despensa la puso la app y la otra solo ha
-- podido ponerla una persona. Medido el 25-dic-2026: 22 productos.
--
-- Va también lo que nadie movió y es de la nevera por su nombre: 27 productos. No se
-- mueve nada a «Otros» ni lo que el nombre no deja claro.
--
-- El total de cada producto no cambia. Y no se toca `updated_at`: el repaso de
-- despensa creería que se acaba de contar y dejaría de preguntar justo por esto.
-- ============================================================================

do $$
declare
  movidos uuid[];
begin
  alter table public.inventory_items disable trigger inventory_touch_updated_at;

  with repartidos as (
    update public.products p
    set default_location = i.location
    from public.inventory_items i
    where p.default_location = 'pantry'
      and i.product_id = p.id
      and i.location <> 'pantry'
      and not exists (
        select 1
        from public.inventory_items otra
        where otra.product_id = p.id
          and otra.location not in ('pantry', i.location)
      )
    returning p.id
  ), de_la_nevera as (
    update public.products p
    set default_location = 'fridge'
    where p.default_location = 'pantry'
      and p.normalized_name ~ '^(huevos|caja de huevos|yogur|danacol|queso|mozzarella|gazpacho|freson|primeros brotes|esparrago verde|champinon|hamburguesa|pollo|alitas|chuleta|lomo|entrecot|carrilleras|revuelto|salmon|lubina|masa|pizza)'
      and not exists (
        select 1
        from public.inventory_items i
        where i.product_id = p.id
          and i.location <> 'pantry'
      )
    returning p.id
  )
  select array_agg(id) into movidos
  from (select id from repartidos union all select id from de_la_nevera) t;

  -- De dos filas, la que está a cero ya no dice nada.
  delete from public.inventory_items i
  using public.inventory_items otra
  where i.product_id = any (movidos)
    and otra.product_id = i.product_id
    and otra.id <> i.id
    and i.quantity = 0
    and (otra.quantity > 0 or i.location = 'pantry');

  -- Con existencias en las dos se suman, como «Juntarlo todo» en la ficha: la fecha
  -- más próxima y el aviso que tuviera cualquiera.
  with sumadas as (
    update public.inventory_items buena
    set quantity = buena.quantity + i.quantity,
        expiry_date = least(buena.expiry_date, i.expiry_date),
        use_soon = buena.use_soon or i.use_soon,
        stocked_at = least(buena.stocked_at, i.stocked_at)
    from public.inventory_items i
    where i.product_id = any (movidos)
      and i.location = 'pantry'
      and buena.product_id = i.product_id
      and buena.location <> 'pantry'
      and buena.unit = i.unit
    returning i.id
  )
  delete from public.inventory_items where id in (select id from sumadas);

  -- Y la que queda sola se va a su sitio.
  update public.inventory_items i
  set location = p.default_location
  from public.products p
  where i.product_id = any (movidos)
    and p.id = i.product_id
    and i.location = 'pantry'
    and not exists (
      select 1
      from public.inventory_items otra
      where otra.product_id = i.product_id
        and otra.id <> i.id
    );

  alter table public.inventory_items enable trigger inventory_touch_updated_at;
end $$;
