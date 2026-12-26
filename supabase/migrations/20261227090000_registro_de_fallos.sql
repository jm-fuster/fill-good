-- ============================================================================
-- Registro de fallos: que alguien se entere cuando la app falla
-- ============================================================================
-- Lo que se rompe hoy en la app solo lo sabe quien lo está usando. Los registros
-- de Vercel duran una hora en el plan gratuito, y nadie los mira en esa hora; así
-- estuvo la IA entera caída un rato de agosto, y así un permiso que faltaba
-- (42501) llegó a producción y falló en silencio.
--
-- Una fila por día, sitio y tipo de fallo, con cuántas veces ha pasado. La revisa
-- cada pocas horas un repositorio privado de GitHub, que la convierte en un aviso
-- por correo (docs/copias-y-avisos.md).
--
-- Aquí no hay nada de nadie, y es a propósito: ni persona, ni hogar, ni el valor
-- que hizo fallar. El texto llega ya tapado desde la app
-- (src/lib/failure-shape.ts), y los topes de tamaño lo hacen valer.
-- ============================================================================

create table public.app_failures (
  day date not null,
  place text not null check (char_length(place) between 1 and 120),
  kind text not null check (char_length(kind) between 1 and 60),
  detail text check (char_length(detail) <= 300),
  -- El número que ve el usuario («ref. 1234») y la versión que estaba publicada.
  digest text check (char_length(digest) <= 40),
  version text check (char_length(version) <= 12),
  times integer not null default 1 check (times > 0),
  first_at timestamptz not null default now(),
  last_at timestamptz not null default now(),
  primary key (day, place, kind)
);

-- Sin políticas: ninguna sesión la lee ni la escribe. Solo la clave de servicio.
alter table public.app_failures enable row level security;
revoke all on table public.app_failures from anon, authenticated;
grant select, insert, update, delete on table public.app_failures to service_role;

-- Suma en vez de insertar: un fallo que pasa mil veces es una fila que dice mil.
-- La limpieza va aquí mismo, y no en cleanup_retention: a los treinta días un fallo
-- que no ha vuelto a pasar ya no le sirve a nadie.
create function public.record_failure(
  p_place text,
  p_kind text,
  p_detail text default null,
  p_digest text default null,
  p_version text default null,
  p_times integer default 1
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  -- El día del calendario español, como en record_usage_day.
  v_day date := (now() at time zone 'Europe/Madrid')::date;
begin
  delete from public.app_failures where day < v_day - 30;

  insert into public.app_failures as f
    (day, place, kind, detail, digest, version, times)
  values (
    v_day,
    left(p_place, 120),
    left(p_kind, 60),
    left(p_detail, 300),
    left(p_digest, 40),
    left(p_version, 12),
    greatest(p_times, 1)
  )
  on conflict (day, place, kind) do update set
    times = f.times + excluded.times,
    last_at = now(),
    -- Lo último es lo que sirve: la versión de ahora y su referencia.
    detail = coalesce(excluded.detail, f.detail),
    digest = coalesce(excluded.digest, f.digest),
    version = coalesce(excluded.version, f.version);
end;
$$;

revoke execute on function
  public.record_failure(text, text, text, text, text, integer)
  from public, anon, authenticated;
grant execute on function
  public.record_failure(text, text, text, text, text, integer)
  to service_role;

-- Cuánto ocupa la base. Al pasar de 500 MB el plan gratuito deja el proyecto en
-- solo lectura: la app abre, pero no guarda nada. El mismo aviso lo vigila.
create function public.database_bytes()
returns bigint
language sql
stable
security definer
set search_path = public
as $$ select pg_database_size(current_database()) $$;

revoke execute on function public.database_bytes() from public, anon, authenticated;
grant execute on function public.database_bytes() to service_role;
