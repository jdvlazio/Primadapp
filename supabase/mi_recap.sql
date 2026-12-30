-- EL ÁRBOL DEL RECAP: lo que ahorró y ganó el grupo cada año, y lo propio (Juan, 29 dic 2026).
-- Correr en Supabase › SQL Editor DESPUÉS de fondo_prueba.sql, perfiles.sql y rifa_requisito.sql. Se puede correr dos veces.
-- yo.de = lo que ganó quien pregunta: [inversiones, primadas, préstamos, rifa y calendarios], para "Tus ganancias".
--
-- mio = cuánto tiene quien pregunta, lo que ahorró cada mes y lo que retiró cada año, para "Tu ahorro" (30 dic 2026): datos.publico.suyo.
--
-- · Solo contesta a quien entró con su correo y un admin ya confirmó que es suyo (persona_ok). A los demás, null.
-- · Entrega el total de todos, quiénes ahorraron (sin cuánto cada uno) y las cifras de quien pregunta. Nunca las de otra persona.
-- · Las cifras las deja la administración al guardar, en datos.publico.recap: { año: { persona: [ahorró, inversiones, primadas, préstamos, calendarios] } }.
--   Un año dañado no sale: mejor sin árbol que con una cifra mala.
begin;
create or replace function public.mi_recap() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare yo text; r jsonb; a text; g jsonb; s jsonb; sal jsonb := '{}'::jsonb;
begin
  select persona_id into yo from public.profiles where user_id = auth.uid() and persona_id is not null and persona_ok;
  if not found then return null; end if;
  select datos -> 'publico' -> 'recap' into r from public.fondo_prueba where id = 1;
  if jsonb_typeof(r) is distinct from 'object' then return null; end if;
  for a, g in select * from jsonb_each(r) loop
    begin
      sal := sal || jsonb_build_object(a, (select jsonb_build_object(
        'ahorrado', sum((v ->> 0)::bigint), 'gano', sum((v ->> 1)::bigint + (v ->> 2)::bigint + (v ->> 3)::bigint + (v ->> 4)::bigint),
        'personas', coalesce(jsonb_agg(k order by k) filter (where (v ->> 0)::bigint > 0), '[]'::jsonb),
        'yo', (select jsonb_build_object('id', yo, 'ahorrado', (m ->> 0)::bigint, 'gano', (m ->> 1)::bigint + (m ->> 2)::bigint + (m ->> 3)::bigint + (m ->> 4)::bigint,
          'de', jsonb_build_array((m ->> 1)::bigint, (m ->> 2)::bigint, (m ->> 3)::bigint, (m ->> 4)::bigint)) from (select g -> yo as m) z where jsonb_typeof(m) = 'array'))
        from jsonb_each(g) as t(k, v) having count(*) > 0 and bool_and(jsonb_typeof(v) = 'array' and jsonb_array_length(v) = 5)));
    exception when others then null; end;
  end loop;
  -- Lo propio, para "Tu ahorro". Si está dañado no sale, y la app muestra solo las ganancias.
  select datos -> 'publico' -> 'suyo' -> yo into s from public.fondo_prueba where id = 1;
  if jsonb_typeof(s) = 'object' and jsonb_typeof(s -> 'tiene') = 'number' and jsonb_typeof(s -> 'meses') = 'array' and jsonb_typeof(s -> 'retiro') = 'object' then
    sal := sal || jsonb_build_object('mio', jsonb_build_object('id', yo, 'tiene', s -> 'tiene', 'meses', s -> 'meses', 'retiro', s -> 'retiro'));
  end if;
  return sal;
end $$;
revoke all on function public.mi_recap() from public, anon, authenticated;
grant execute on function public.mi_recap() to authenticated;
commit;
