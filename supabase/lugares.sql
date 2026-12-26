-- LA DIRECCIÓN DE LA PRIMADA (dic 2026). Es la casa de alguien: va aparte de la primada, que cualquiera con el link puede leer.
-- Correr en Supabase › SQL Editor. Es idempotente.
--
-- · La ve y la escribe solo quien entró con su correo. No queda en el historial ni en las copias semanales.
-- · Desde las 6 a. m. del día siguiente a la primada nadie la puede leer (lo dice la política, no depende del reloj) y a esa hora SE
--   BORRA. El reloj solo existe mientras haya alguna dirección guardada: si no hay ninguna, no corre nada.
-- · Cambiar el día no borra en el acto: al corregir la fecha se pasa por días que ya fueron, y se perdía.
-- · Sin día puesto, vence al terminar su mes.
create extension if not exists pg_cron;
create table if not exists public.lugares (
  id        text primary key references public.primadas(id) on delete cascade,
  direccion text not null check (length(btrim(direccion)) between 1 and 200)
);
alter table public.lugares enable row level security;
revoke all on public.lugares from anon, authenticated;
grant select, insert, update, delete on public.lugares to authenticated;
-- A qué hora se borra la de esta primada. Sin día, la columna `fecha` trae el 1 del mes y la verdad está en data.
create or replace function public.lugar_vence(p public.primadas) returns timestamptz
language sql stable set search_path = '' as $$
  select ((case when coalesce(p.data->>'fecha', p.fecha::text) = '' then (p.fecha + interval '1 month')::date else p.fecha + 1 end) + time '06:00') at time zone 'America/Bogota'
$$;

drop policy if exists lugares_todo on public.lugares;
create policy lugares_todo on public.lugares for all to authenticated
  using      (exists (select 1 from public.primadas p where p.id = lugares.id and public.lugar_vence(p) > now()))
  with check (exists (select 1 from public.primadas p where p.id = lugares.id and public.lugar_vence(p) > now()));

-- Pone el reloj (6 a. m. de Colombia) si hay direcciones; lo quita si no.
create or replace function public.lugares_reloj() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.lugares) then perform cron.schedule('lugares', '0 11 * * *', 'select public.lugares_al_dia()');
  else perform cron.unschedule(jobid) from cron.job where jobname = 'lugares'; end if;
  return null;
end $$;
revoke all on function public.lugares_reloj() from public, anon, authenticated;
drop trigger if exists lugares_reloj on public.primadas;
drop trigger if exists lugares_reloj on public.lugares;
create trigger lugares_reloj after insert or delete on public.lugares for each statement execute function public.lugares_reloj();

-- Lo que corre el reloj: borra las vencidas (y el trigger de arriba lo quita si era la última).
create or replace function public.lugares_al_dia() returns void
language sql security definer set search_path = '' as $$
  delete from public.lugares l using public.primadas p where p.id = l.id and public.lugar_vence(p) <= now()
$$;
revoke all on function public.lugares_al_dia() from public, anon, authenticated;
