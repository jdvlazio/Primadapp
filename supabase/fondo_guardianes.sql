-- LOS GUARDIANES DEL AHORRO (Juan, 29 dic 2026: "me parece fundamental que existan vigías y guardianes").
-- Correr en Supabase › SQL Editor DESPUÉS de fondo_prueba.sql. Se puede correr dos veces.
--
-- 1. UN SOLO ORIGEN: lo que le tocó a cada uno en una primada lo dice la primada. primadas_reparto() hace la misma cuenta que la app
--    (Store.select.repartoPorPersona; tests/guardianes-base.mjs las compara con primadas al azar) y Administración la toma de acá.
-- 2. CRUCE: fondo_problemas(datos) dice qué no coincide, de quién y por cuánto. Vacío = todo cuadra.
-- 3. CANDADO: ningún cambio que traiga un problema NUEVO se guarda, venga de la app o de este panel. Uno que ya estaba no traba lo demás
--    (si alguien reabre una primada vieja, se avisa; no se bloquea el ahorro del mes).
-- 4. VIGÍA: fondo_vigia() contesta solo 'bien' o 'revisar', sin nombres ni cifras: la llama GitHub una vez al día y sus registros son públicos.
begin;

create or replace function public.fondo_num(j jsonb) returns numeric language sql immutable set search_path = '' as
$$ select case jsonb_typeof(j) when 'number' then (j #>> '{}')::numeric when 'string' then case when j #>> '{}' ~ '^\s*-?\d{1,12}(\.\d+)?\s*$' then trim(j #>> '{}')::numeric else 0 end else 0 end $$;

-- Cada primada CERRADA con lo que dejó y lo que le toca a cada ahorrador que fue. `entrega` = el día en que se le dio al Tesorero ESA ganancia.
create or replace function public.primadas_reparto() returns table (id text, nombre text, mes text, monto bigint, parte bigint, personas text[], entrega text)
language sql stable set search_path = '' as $$
  with p as (select x.id, x.nombre, x.mes_contable as mes, x.data,
      case when jsonb_typeof(x.data -> 'asistencias') = 'array' then x.data -> 'asistencias' else '[]'::jsonb end as asis,
      case when jsonb_typeof(x.data -> 'productos') = 'array' then x.data -> 'productos' else '[]'::jsonb end as prod
    from public.primadas x where x.estado = 'cerrada'),
  a as (select p.id, a ->> 'personaId' as persona, a ->> 'estadoEnEseMomento' = 'ahorrador' as ahorra,
      case when coalesce(a ->> 'rol', 'asistente') = 'asistente' and a -> 'coverExonerado' is distinct from 'true'::jsonb
        then public.fondo_num(p.data -> 'cover' -> (a ->> 'estadoEnEseMomento')) else 0 end as cover
    from p, jsonb_array_elements(p.asis) a),
  g as (select p.id, p.nombre, p.mes, p.data -> 'entrega' as ent,
      coalesce((select sum(a.cover) from a where a.id = p.id), 0)
        + coalesce((select sum((public.fondo_num(x -> 'precioVenta') - public.fondo_num(x -> 'costoNeto')) * coalesce(nullif(c.cantidad, 0), 1))
            from public.consumos c join lateral jsonb_array_elements(p.prod) x on x ->> 'id' = c.producto_id
            where c.primada_id = p.id and exists (select 1 from a where a.id = p.id and a.persona = c.persona_id)), 0) as monto,
      (select count(*) from a where a.id = p.id and a.ahorra) as n,
      coalesce((select array_agg(distinct a.persona order by a.persona) from a where a.id = p.id and a.ahorra and a.persona is not null), '{}') as quienes
    from p)
  select g.id, g.nombre, g.mes, g.monto::bigint, case when g.n > 0 then floor(g.monto / g.n)::bigint else 0 end, g.quienes,
    case when public.fondo_num(g.ent -> 'monto') = g.monto and g.monto > 0 and g.ent ->> 'fecha' ~ '^\d{4}-\d\d-\d\d$' then g.ent ->> 'fecha' end
  from g
$$;

-- Calendarios: los de un año se venden el año anterior y su ganancia es de ESE año (los 2027 ganan en 2026). La misma cuenta que FondoStore (`deja`):
-- cuenta el pedido pagado entero, en partes iguales entre `reparte`; lo indivisible queda en el fondo.
create or replace function public.fondo_calendarios(d jsonb) returns table (anio text, gana bigint, parte bigint, personas jsonb)
language sql stable set search_path = '' as $$
  with a as (select key as y, value as p from jsonb_each(case when jsonb_typeof(d -> 'calendarios' -> 'precios') = 'object' then d -> 'calendarios' -> 'precios' else '{}'::jsonb end) where key ~ '^\d{4}$' and jsonb_typeof(value -> 'costo') = 'object' and jsonb_typeof(value -> 'reparte') = 'array' and jsonb_array_length(value -> 'reparte') > 0),
  q as (select a.y, a.p, v, public.fondo_num(v -> 'pared') as n, public.fondo_num(v -> 'escritorio') as m from a, jsonb_each(case when jsonb_typeof(d -> 'calendarios' -> 'pedidos') = 'object' then d -> 'calendarios' -> 'pedidos' else '{}'::jsonb end) t(k, v) where k like a.y || '-%'),
  t as (select y, p, sum(n * (public.fondo_num(p -> 'pared') - public.fondo_num(p -> 'costo' -> 'pared')) + m * (public.fondo_num(p -> 'escritorio') - public.fondo_num(p -> 'costo' -> 'escritorio'))) as g
    from q where n + m > 0 and jsonb_typeof(v -> 'pago') = 'object' and public.fondo_num(v -> 'pago' -> 'monto') >= n * public.fondo_num(p -> 'pared') + m * public.fondo_num(p -> 'escritorio') group by y, p)
  select (y::int - 1)::text, g::bigint, floor(g / jsonb_array_length(p -> 'reparte'))::bigint, p -> 'reparte' from t where g > 0
$$;

-- Lo que no cuadra en lo anotado. clave = una sola por problema (con ella el candado sabe si ya estaba).
create or replace function public.fondo_problemas(d jsonb) returns table (clave text, que jsonb)
language plpgsql stable set search_path = '' as $$
declare ini text := d -> 'inicio' ->> 'mes'; hist jsonb := case when jsonb_typeof(d -> 'historial') = 'object' then d -> 'historial' else '{}'::jsonb end;
begin
  if d is null then return; end if;
  if jsonb_typeof(d) <> 'object' or jsonb_typeof(d -> 'movs') is distinct from 'array' then
    return query select 'documento', jsonb_build_object('que', 'documento'); return;
  end if;
  -- Primadas de antes de empezar acá: lo que figura en el historial de cada uno contra lo que dicen las primadas.
  return query
    with app as (select left(r.mes, 4) as y, q as p, sum(r.parte) as v from public.primadas_reparto() r, unnest(r.personas) q where ini is null or r.mes < ini group by 1, 2),
    fon as (select h.key as y, x.key as p, public.fondo_num(x.value -> 'primada') as v from jsonb_each(hist) h, jsonb_each(case when jsonb_typeof(h.value) = 'object' then h.value else '{}'::jsonb end) x)
    select 'primada:' || y || ':' || p || ':' || (coalesce(fon.v, 0) - coalesce(app.v, 0)), jsonb_build_object('que', 'primada', 'anio', y, 'personaId', p, 'fondo', coalesce(fon.v, 0), 'app', coalesce(app.v, 0))
    from app full join fon using (y, p) where hist ? y and y in (select app.y from app) and coalesce(fon.v, 0) <> coalesce(app.v, 0) order by 1;
  -- Lo que cada uno ve de los años anteriores (publico.recap) sale del historial: tiene que ser igual.
  return query
    select 'resumen:' || h.key || ':' || x.key, jsonb_build_object('que', 'resumen', 'anio', h.key, 'personaId', x.key)
    from jsonb_each(hist) h, jsonb_each(case when jsonb_typeof(h.value) = 'object' then h.value else '{}'::jsonb end) x, lateral (select d -> 'publico' -> 'recap' -> h.key -> x.key as v) z
    where h.key < left(ini, 4) and jsonb_typeof(z.v) = 'array' and (public.fondo_num(z.v -> 1), public.fondo_num(z.v -> 2), public.fondo_num(z.v -> 3), public.fondo_num(z.v -> 4))
      is distinct from (public.fondo_num(x.value -> 'inversion'), public.fondo_num(x.value -> 'primada'), public.fondo_num(x.value -> 'interes'), public.fondo_num(x.value -> 'calendarios') + public.fondo_num(x.value -> 'rifa')
        + coalesce((select sum(c.parte) from public.fondo_calendarios(d) c where c.anio = h.key and c.personas ? x.key), 0));
  -- Movimientos imposibles: repetidos, sin fecha o con un valor que no es plata, de alguien que no existe, o que cuelgan de otro que no está.
  return query
    with m as (select v, v ->> 'id' as id, v ->> 'tipo' as tipo, row_number() over (partition by v ->> 'id' order by o) as n from jsonb_array_elements(d -> 'movs') with ordinality t(v, o))
    select 'mov:' || coalesce(m.id, '') || ':' || p.por, jsonb_build_object('que', 'mov', 'id', m.id, 'por', p.por) from m, lateral (select case
      when m.id is null or m.n > 1 then 'repetido'
      when m.tipo in ('primada', 'calendarios') then 'a-mano'
      when coalesce(m.v ->> 'fecha', '') !~ '^\d{4}-(0[1-9]|1[0-2])-([0-2]\d|3[01])$' then 'fecha'
      when jsonb_typeof(m.v -> 'monto') is distinct from 'number' or m.v ->> 'monto' !~ '^\d{1,12}$' then 'monto'
      when m.v ->> 'personaId' is not null and not exists (select 1 from public.personas q where q.id = m.v ->> 'personaId') then 'persona'
      when m.tipo in ('pago', 'abono', 'cierre', 'rendimiento') and not exists (select 1 from m b where b.id = m.v ->> 'ref') then 'origen' end as por) p where p.por is not null;
  -- Un pedido de calendarios imposible: cantidades o pagos que no son números, o un pago sin nada pedido.
  return query
    select 'calendario:' || k, jsonb_build_object('que', 'calendario', 'id', k) from jsonb_each(case when jsonb_typeof(d -> 'calendarios' -> 'pedidos') = 'object' then d -> 'calendarios' -> 'pedidos' else '{}'::jsonb end) t(k, v)
    where coalesce(v ->> 'pared', '0') !~ '^\d{1,2}$' or coalesce(v ->> 'escritorio', '0') !~ '^\d{1,2}$' or (jsonb_typeof(v -> 'pago') = 'object' and (coalesce(v -> 'pago' ->> 'monto', '') !~ '^\d{1,9}$' or public.fondo_num(v -> 'pared') + public.fondo_num(v -> 'escritorio') = 0));
  -- No puede haber salido más plata de la que entró.
  return query
    select 'caja', jsonb_build_object('que', 'caja', 'monto', s.v) from (select
      coalesce((select sum(case when v ->> 'tipo' in ('retiro', 'rifa', 'gasto', 'inversion', 'prestamo') then -public.fondo_num(v -> 'monto') - case when v ->> 'tipo' = 'prestamo' then public.fondo_num(v -> 'impuesto') else 0 end
        else public.fondo_num(v -> 'monto') + public.fondo_num(v -> 'interes') end) from jsonb_array_elements(d -> 'movs') v where v ->> 'tipo' <> 'primada'), 0)
      + coalesce((select sum(r.monto) from public.primadas_reparto() r where r.mes >= ini and r.entrega is not null), 0)
      + coalesce((select sum(c.gana) from public.fondo_calendarios(d) c), 0) as v) s where s.v < 0;
end $$;

-- EL CANDADO. Está en la tabla y no en la función de guardar: así también frena una carga hecha desde el panel.
create or replace function public.fondo_candado() returns trigger language plpgsql set search_path = '' as $$
declare x text;
begin
  if new.datos is null then if tg_op = 'UPDATE' and old.datos is not null then raise exception 'no-cuadra: vacio' using errcode = 'P0001'; end if; return new; end if;
  if tg_op = 'UPDATE' and new.datos is not distinct from old.datos then return new; end if;
  select n.clave into x from public.fondo_problemas(new.datos) n
    where tg_op = 'INSERT' or n.clave not in (select v.clave from public.fondo_problemas(old.datos) v) limit 1;
  if x is not null then raise exception 'no-cuadra: %', x using errcode = 'P0001'; end if;
  return new;
end $$;
drop trigger if exists fondo_prueba_candado on public.fondo_prueba;
create trigger fondo_prueba_candado before insert or update of datos on public.fondo_prueba for each row execute function public.fondo_candado();

-- Lo que Administración pide al abrir: las primadas ya repartidas y lo que no cuadra. Solo admins.
create or replace function public.fondo_cruce() returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not coalesce(public.is_admin(), false) then raise exception 'solo admins' using errcode = '42501'; end if;
  return jsonb_build_object(
    'primadas', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'nombre', r.nombre, 'mes', r.mes, 'monto', r.monto, 'parte', r.parte, 'personas', to_jsonb(r.personas), 'entrega', r.entrega) order by r.mes, r.id) from public.primadas_reparto() r), '[]'::jsonb),
    'problemas', coalesce((select jsonb_agg(p.que order by p.clave) from public.fondo_prueba f, public.fondo_problemas(f.datos) p where f.id = 1), '[]'::jsonb));
end $$;

create or replace function public.fondo_vigia() returns text language plpgsql stable security definer set search_path = '' as $$
begin
  return case when exists (select 1 from public.fondo_prueba f, public.fondo_problemas(f.datos) p where f.id = 1) then 'revisar' else 'bien' end;
exception when others then return 'revisar';
end $$;

revoke all on function public.primadas_reparto(), public.fondo_problemas(jsonb), public.fondo_calendarios(jsonb), public.fondo_candado(), public.fondo_cruce(), public.fondo_vigia(), public.fondo_num(jsonb) from public, anon, authenticated;
grant execute on function public.fondo_cruce() to authenticated;
grant execute on function public.fondo_vigia() to anon, authenticated;
commit;
