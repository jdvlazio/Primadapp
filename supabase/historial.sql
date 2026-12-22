-- Historial de cambios (dic 2026): cada alta, edición y borrado de los datos de la app deja copia de lo que había,
-- para poder recuperar algo borrado o pisado por error. Es para rescates: la app no lo lee ni lo muestra.
-- Correr en Supabase › SQL Editor. Es idempotente (la foto inicial se toma una sola vez).
--
-- · Lo llena la base (triggers), venga el cambio de donde venga. Nadie lo edita desde la app: RLS sin políticas de
--   escritura; leerlo, solo el admin.
-- · Guarda el id de quien hizo el cambio, NO su correo: si esa persona borra su cuenta, el id ya no lleva a nadie.
-- · Si el historial fallara, el cambio de la familia se guarda igual (aviso en el log de Postgres).
-- · Vive en la MISMA base: protege de errores de la gente, no de perder el proyecto entero.
create table if not exists public.historial (
  id      bigint generated always as identity primary key,
  cuando  timestamptz not null default now(),
  quien   uuid,                        -- auth.uid(); null = panel de Supabase o la foto inicial
  tabla   text not null,
  fila_id text not null,
  accion  text not null check (accion in ('foto','alta','cambio','borrado')),
  fila    jsonb not null               -- cambio/borrado: la fila ANTES; alta/foto: la fila tal como quedó
);
create index if not exists historial_fila_idx on public.historial (tabla, fila_id, id desc);

alter table public.historial enable row level security;
revoke all on public.historial from anon, authenticated;
grant select on public.historial to authenticated;
drop policy if exists historial_select_admin on public.historial;
create policy historial_select_admin on public.historial
  for select to authenticated using (public.is_admin());

create or replace function public.anotar_historial()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_fila jsonb := case when tg_op = 'INSERT' then to_jsonb(new) else to_jsonb(old) end;
begin
  -- Guardar lo mismo otra vez no es un cambio.
  if tg_op = 'UPDATE' and to_jsonb(new) - 'updated_at' = to_jsonb(old) - 'updated_at' then
    return null;
  end if;
  begin
    insert into public.historial (quien, tabla, fila_id, accion, fila)
    values (auth.uid(), tg_table_name, v_fila->>'id',
            case tg_op when 'INSERT' then 'alta' when 'UPDATE' then 'cambio' else 'borrado' end, v_fila);
  exception when others then
    raise warning 'historial: no se pudo anotar % en %: %', tg_op, tg_table_name, sqlerrm;
  end;
  return null;
end;
$$;
revoke all on function public.anotar_historial() from public, anon, authenticated;

do $$
declare t text;
begin
  foreach t in array array['primadas','personas','consumos','settings'] loop
    execute format('drop trigger if exists historial_%1$s on public.%1$I', t);
    execute format('create trigger historial_%1$s after insert or update or delete on public.%1$I
                    for each row execute function public.anotar_historial()', t);
    -- Foto inicial: lo que ya existía antes del historial.
    execute format('insert into public.historial (tabla, fila_id, accion, fila)
                    select %1$L, x.id, ''foto'', to_jsonb(x) from public.%1$I x
                    where not exists (select 1 from public.historial h where h.tabla = %1$L and h.accion = ''foto'')', t);
  end loop;
end $$;

-- ------------------------------------------------------------
-- RECUPERAR (a mano, mirando antes qué se va a traer):
--   1) Ver lo borrado:
--      select id, cuando, tabla, fila_id, fila->>'nombre' as nombre from public.historial
--       where accion = 'borrado' order by id desc limit 50;
--   2) Traer una primada borrada con sus consumos (poner el id del renglón "borrado" de la primada en los dos):
--      insert into public.primadas select (jsonb_populate_record(null::public.primadas, fila)).*
--        from public.historial where id = <id>;
--      insert into public.consumos select (jsonb_populate_record(null::public.consumos, c.fila)).*
--        from public.historial b join public.historial c
--          on c.tabla = 'consumos' and c.accion = 'borrado' and c.cuando = b.cuando
--         and c.fila->>'primada_id' = b.fila_id
--       where b.id = <id> on conflict (id) do nothing;
--      Si la primada estaba CERRADA, correrlo en el panel (la regla de consumos solo frena a la app).
-- ------------------------------------------------------------
