-- ELIMINAR Y RECUPERAR UNA PRIMADA ES SOLO DE QUIEN ADMINISTRA (Juan, 26 dic 2026). Antes cualquiera con sesión podía eliminarla.
-- Crear y editar sigue abierto a todos. Correr en Supabase › SQL Editor. Es idempotente.
--
-- · Esconder el botón no alcanza: la frontera es esta política. Sin permiso, un DELETE no da error: no toca ninguna fila.
-- · Recuperar lee el historial (supabase/historial.sql). Trae la primada con los consumos que se fueron con ella, todo o nada.
-- · Va como función porque la regla de consumos no deja escribir en una cuenta cerrada, y una cerrada también se puede recuperar.
drop policy if exists primadas_write_all    on public.primadas;
drop policy if exists primadas_insert_all   on public.primadas;
drop policy if exists primadas_update_all   on public.primadas;
drop policy if exists primadas_delete_admin on public.primadas;
create policy primadas_insert_all   on public.primadas for insert to authenticated with check (true);
create policy primadas_update_all   on public.primadas for update to authenticated using (true) with check (true);
create policy primadas_delete_admin on public.primadas for delete to authenticated using (public.is_admin());

-- Las eliminadas en los últimos 30 días que no han vuelto. De cada una, solo la última vez.
create or replace function public.primadas_eliminadas()
returns table (id bigint, primada_id text, nombre text, fecha text, mes_contable text, cuando timestamptz)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not coalesce(public.is_admin(), false) then raise exception 'solo quien administra' using errcode = '42501'; end if;
  return query
    select u.id, u.fila_id, u.fila->>'nombre', coalesce(u.fila->'data'->>'fecha', u.fila->>'fecha'), u.fila->>'mes_contable', u.cuando
      from (select distinct on (h.fila_id) h.id, h.fila_id, h.fila, h.cuando from public.historial h
             where h.tabla = 'primadas' and h.accion = 'borrado' and h.cuando > now() - interval '30 days'
             order by h.fila_id, h.id desc) u
     where not exists (select 1 from public.primadas p where p.id = u.fila_id)
     order by u.id desc;
end $$;

-- Devuelve el id de la primada. Repetirlo no cambia nada: si ya está, no se pisa.
create or replace function public.recuperar_primada(p_id bigint)
returns text
language plpgsql security definer set search_path = ''
as $$
declare b public.historial;
begin
  if not coalesce(public.is_admin(), false) then raise exception 'solo quien administra' using errcode = '42501'; end if;
  select * into b from public.historial h where h.id = p_id and h.tabla = 'primadas' and h.accion = 'borrado' and h.cuando > now() - interval '30 days';
  if not found then raise exception 'no está en el historial' using errcode = 'P0002'; end if;
  b.fila := b.fila #- '{data,conLugar}';   -- la dirección no se guarda en el historial: no vuelve
  -- Si el anfitrión ya no está en el directorio vuelve sin anfitrión (la app pide elegirlo), no se queda sin volver.
  if not exists (select 1 from public.personas where id = b.fila->>'organizador_principal_id') then b.fila := b.fila || '{"organizador_principal_id":null}'; end if;
  insert into public.primadas select (jsonb_populate_record(null::public.primadas, b.fila)).* on conflict (id) do nothing;
  if not found then return b.fila_id; end if;
  -- Los consumos se fueron en la misma operación: comparten la hora exacta.
  insert into public.consumos select (jsonb_populate_record(null::public.consumos,
      -- quien lo apuntó pudo haber borrado su cuenta: el consumo vuelve, sin su nombre
      case when exists (select 1 from auth.users u where u.id::text = c.fila->>'apuntado_por') then c.fila else c.fila || '{"apuntado_por":null}' end)).*
    from public.historial c
   where c.tabla = 'consumos' and c.accion = 'borrado' and c.cuando = b.cuando and c.fila->>'primada_id' = b.fila_id
  on conflict (id) do nothing;
  return b.fila_id;
end $$;

revoke all on function public.primadas_eliminadas(), public.recuperar_primada(bigint) from public, anon;
grant execute on function public.primadas_eliminadas(), public.recuperar_primada(bigint) to authenticated;
