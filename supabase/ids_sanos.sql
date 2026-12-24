-- IDS SANOS — ya aplicado (23 dic 2026). La entrada es abierta y un id con comillas o "<" podría meter código en la pantalla de otros.
-- La app ya descarta esas filas (js/store.js › soloSanos); acá la base ni las recibe. También pone tope al tamaño de una primada
-- (la más grande hoy: unos 3 KB) para que nadie llene el espacio gratis. Revisado el 23 dic 2026: los 1.178 ids reales pasan.
begin;
do $$ declare t text; begin
  foreach t in array array['personas','primadas','consumos'] loop
    execute format('alter table public.%I drop constraint if exists %I', t, t || '_id_sano');
    execute format('alter table public.%I add constraint %I check (id ~ ''^[A-Za-z0-9_.-]{1,80}$'')', t, t || '_id_sano');
  end loop; end $$;
alter table public.consumos drop constraint if exists consumos_producto_sano;
alter table public.consumos add constraint consumos_producto_sano check (producto_id ~ '^[A-Za-z0-9_.-]{1,80}$');
alter table public.primadas drop constraint if exists primadas_tamano;
alter table public.primadas add constraint primadas_tamano check (length(data::text) < 100000);
commit;
