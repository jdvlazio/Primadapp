-- LA RIFA DE LOS AHORRADORES (dic 2026). La hace la base sola: el 1 de cada mes le da a cada ahorrador un número al azar, y
-- la noche del sorteo lee el resultado en la página oficial de la Lotería de Medellín. La app solo lo MUESTRA: nadie puede
-- sortear, cambiar un número ni escribir un resultado desde un celular (RLS sin políticas de escritura, funciones cerradas).
-- Correr en Supabase › SQL Editor. Es idempotente: volver a correrlo no cambia números ya dados.
--
-- · Gana quien tenga las DOS ÚLTIMAS cifras del premio mayor. Un número por persona, distinto y nunca el del mes pasado.
-- · Juega con el sorteo del último viernes. Si es festivo se corre y no siempre igual: la fecha sale del calendario oficial.
-- · Quien se vuelva ahorrador a mitad de mes juega desde el mes siguiente. Los que ya no participan no entran.
-- · SOLO TRABAJA CUANDO TOCA: el día 1 (tres vueltas: medianoche, 1 y 7 a. m.) y desde la noche del sorteo hasta el mediodía del
--   segundo día. El día 1 deja agendada esa noche (rifa_agendar). El resto del mes no corre nada.
-- · CINCO FUENTES: la página oficial y otras cuatro que publican el mismo sorteo. Se acepta la oficial si otra coincide (o sola, desde
--   las 8 a. m.) o, si la oficial no está, dos que coincidan y ninguna que contradiga. Coincidir = fecha, número y serie.
-- · CANDADO: un número dado y un resultado anotado no se cambian ni se borran, tampoco por error desde este panel.
-- · Si nada calza NO adivina: deja la rifa sin resultado, reintenta, y el keep-alive de GitHub queda en rojo. A mano, desde el panel:
--     select public.rifa_anotar('2027-01', '1234', '2027-01-29');
create extension if not exists http with schema extensions;
create extension if not exists pg_cron;

create table if not exists public.rifas (
  id         text primary key check (id ~ '^\d{4}-(0[1-9]|1[0-2])$'),   -- el mes
  fecha      date not null,
  segura     boolean not null default false,        -- la fecha la confirmó el calendario oficial
  numeros    jsonb not null default '{}'::jsonb,    -- { persona_id: '47' }
  sorteo     jsonb,                                 -- { numero, fecha, sorteo }
  updated_at timestamptz not null default now()     -- última vez que se revisó
);
alter table public.rifas enable row level security;
revoke all on public.rifas from anon, authenticated;
grant select on public.rifas to anon, authenticated;
drop function if exists public.rifa_bajar(text);   -- cambió el nombre de su parámetro
drop policy if exists rifas_select on public.rifas;
create policy rifas_select on public.rifas for select to anon, authenticated using (true);
drop trigger if exists historial_rifas on public.rifas;
create trigger historial_rifas after insert or update or delete on public.rifas
  for each row execute function public.anotar_historial();

-- Último viernes del mes.
create or replace function public.rifa_viernes(p_mes text) returns date
language sql immutable set search_path = '' as $$
  select f - ((extract(dow from f)::int + 2) % 7)
  from (select ((p_mes || '-01')::date + interval '1 month' - interval '1 day')::date as f) x
$$;

-- "18", "diciembre", "2026" → fecha. Null si no es un mes.
create or replace function public.rifa_dia(d text, m text, a text) returns date
language sql immutable set search_path = '' as $$
  select case when k is null then null else make_date(a::int, k, d::int) end
  from (select array_position(array['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'], lower(m)) as k) x
$$;

create or replace function public.rifa_texto(p_html text) returns text
language sql immutable set search_path = '' as $$ select regexp_replace(regexp_replace(p_html, '<[^>]*>', ' ', 'g'), '\s+', ' ', 'g') $$;

-- El sorteo de ESE mes en la página de resultados, o null. La lotería «Extra» (sorteos 0001…) no cuenta.
create or replace function public.rifa_leer(p_html text, p_mes text) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('sorteo', x.m[1], 'numero', x.m[5], 'serie', x.m[6], 'fecha', x.f)
  from (select m, public.rifa_dia(m[2], m[3], m[4]) as f from regexp_matches(public.rifa_texto(p_html),
    'Sorteo (\d{4}) (\d{1,2})/([A-Za-z]+)/(\d{4}) N[uú]mero (\d{4}) Serie (\d{3})(?!\d)', 'g') as m) x
  where x.m[1]::int >= 1000 and x.f between public.rifa_viernes(p_mes) - 2 and public.rifa_viernes(p_mes) + 1
  order by x.f desc limit 1
$$;

-- Las otras páginas: "18 (de) diciembre (de) 2026 … 2116 (serie) 484". Si una trae dos resultados distintos para esos días, no cuenta.
create or replace function public.rifa_otra(p_html text, p_mes text) returns jsonb
language sql stable set search_path = '' as $$
  select case when count(distinct (x.f, x.m[4], x.m[5])) = 1 then jsonb_build_object('numero', min(x.m[4]), 'serie', min(x.m[5]), 'fecha', min(x.f)) end
  from (select m, public.rifa_dia(m[1], m[2], m[3]) as f from regexp_matches(public.rifa_texto(p_html),
    '(\d{1,2}) (?:de )?([A-Za-z]+) (?:de )?(\d{4})(?: fue el)? (\d{4}) (?:serie )?(\d{3})(?!\d)', 'gi') as m) x
  where x.f between public.rifa_viernes(p_mes) - 2 and public.rifa_viernes(p_mes) + 1
$$;

-- La quinta fuente responde datos y no una página: {"data":[{"slug":"medellin","date":"2026-12-18","result":"2116","series":"484"}]}
create or replace function public.rifa_datos(p_json text, p_mes text) returns jsonb
language plpgsql stable set search_path = '' as $$
begin
  return (select jsonb_build_object('numero', d ->> 'result', 'serie', d ->> 'series', 'fecha', (d ->> 'date')::date)
    from jsonb_array_elements(p_json::jsonb -> 'data') d
    where d ->> 'slug' = 'medellin' and d ->> 'result' ~ '^\d{4}$' and d ->> 'series' ~ '^\d{3}$'
      and (d ->> 'date')::date between public.rifa_viernes(p_mes) - 2 and public.rifa_viernes(p_mes) + 1 limit 1);
exception when others then return null;
end $$;

-- Qué resultado se acepta, o null si todavía no hay certeza.
create or replace function public.rifa_decidir(p_oficial jsonb, p_otras jsonb[], p_tarde boolean) returns jsonb
language plpgsql immutable set search_path = '' as $$
declare v jsonb; v_n int; v_distintas int;
begin
  if p_oficial is not null then
    select count(*) into v_n from unnest(p_otras) o where o = p_oficial - 'sorteo';
    if v_n > 0 or p_tarde then return p_oficial || jsonb_build_object('fuentes', 1 + v_n); end if;
    return null;
  end if;
  select count(*), count(distinct o) into v_n, v_distintas from unnest(p_otras) o where o is not null;
  if v_n < 2 or v_distintas > 1 then return null; end if;
  select o into v from unnest(p_otras) o where o is not null limit 1;
  return v || jsonb_build_object('fuentes', v_n);
end $$;

-- La fecha oficial de la rifa de ese mes según el calendario del año, o null si todavía no lo publican.
create or replace function public.rifa_calendario(p_html text, p_mes text) returns date
language sql stable set search_path = '' as $$
  select x.f from (select public.rifa_dia(m[1], m[2], m[3]) as f from regexp_matches(public.rifa_texto(p_html),
    '(\d{1,2})-([A-Za-z]+)-(\d{4}) \d{4} 11:00 p\.m\.? ORDINARIO', 'g') as m) x
  where x.f between public.rifa_viernes(p_mes) - 2 and public.rifa_viernes(p_mes) + 1 order by x.f limit 1
$$;

create or replace function public.rifa_bajar(p_url text) returns text
language plpgsql set search_path = '' as $$
declare r record;
begin
  perform extensions.http_set_curlopt('CURLOPT_TIMEOUT_MS', '12000');
  select status, content into r from extensions.http_get(p_url);
  return case when r.status = 200 then r.content end;
exception when others then
  raise warning 'rifa: % no respondió: %', p_url, sqlerrm; return null;
end $$;

-- Busca el resultado en las cinco fuentes. Una caída no detiene a las demás.
create or replace function public.rifa_buscar(p_mes text, p_tarde boolean, p_hoy date) returns jsonb
language plpgsql set search_path = '' as $$
declare v_of jsonb; v_api jsonb; d date; v_v date := public.rifa_viernes(p_mes);
begin
  v_of := public.rifa_leer(public.rifa_bajar('https://loteriademedellin.com.co/resultados/'), p_mes);
  -- Esta se pregunta por día: primero el viernes, después el sábado, el jueves y el miércoles.
  foreach d in array array[v_v, v_v + 1, v_v - 1, v_v - 2] loop
    if v_api is null and d <= p_hoy then v_api := public.rifa_datos(public.rifa_bajar('https://api-resultadosloterias.com/api/results/' || d), p_mes); end if;
  end loop;
  return public.rifa_decidir(v_of, array[v_api,
    public.rifa_otra(public.rifa_bajar('https://www.astroluna.co/medellin'), p_mes),
    public.rifa_otra(public.rifa_bajar('https://loteriasdehoy.co/loteria-de-medellin'), p_mes),
    public.rifa_otra(public.rifa_bajar('https://resultadodelaloteria.com/colombia/loteria-de-medellin'), p_mes)], p_tarde);
end $$;

-- El candado: lo dado no se cambia. Para corregir un error de verdad hay que quitarlo a propósito:
--   alter table public.rifas disable trigger rifas_candado;  (corregir)  alter table public.rifas enable trigger rifas_candado;
create or replace function public.rifa_candado() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    if old.numeros <> '{}'::jsonb then raise exception 'rifa %: ya tiene números, no se borra', old.id; end if;
    return old;
  end if;
  if new.id <> old.id or not new.numeros @> old.numeros then raise exception 'rifa %: un número dado no se cambia', old.id; end if;
  if old.sorteo is not null and (new.sorteo is distinct from old.sorteo or new.numeros <> old.numeros or new.fecha <> old.fecha) then raise exception 'rifa %: ya jugó, no se cambia', old.id; end if;
  return new;
end $$;
drop trigger if exists rifas_candado on public.rifas;
create trigger rifas_candado before update or delete on public.rifas for each row execute function public.rifa_candado();

-- Números para quien no tenga. gen_random_uuid() usa el azar criptográfico del sistema: ordenar por él es barajar parejo.
create or replace function public.rifa_dar_numeros(p_mes text) returns void
language plpgsql set search_path = '' as $$
declare
  v_ya jsonb; v_antes jsonb; v_nuevos jsonb; v_choca boolean; v_faltan int;
begin
  select numeros into v_ya from public.rifas where id = p_mes for update;
  select numeros into v_antes from public.rifas where id = to_char((p_mes || '-01')::date - interval '1 month', 'YYYY-MM');
  select count(*) into v_faltan from public.personas where estado = 'ahorrador' and not coalesce(oculta, false) and not v_ya ? id;
  if v_faltan = 0 then return; end if;
  if v_faltan + (select count(*) from jsonb_object_keys(v_ya)) > 100 then raise exception 'rifa: no alcanzan los números'; end if;
  for i in 1..500 loop
    select jsonb_object_agg(p.id, n.n), bool_or(n.n = coalesce(v_antes ->> p.id, '')) into v_nuevos, v_choca
    from (select id, row_number() over (order by id) as k from public.personas
          where estado = 'ahorrador' and not coalesce(oculta, false) and not v_ya ? id) p
    join (select n, row_number() over (order by gen_random_uuid()) as k
          from (select lpad(g::text, 2, '0') as n from generate_series(0, 99) g) t
          where n not in (select value from jsonb_each_text(v_ya))) n using (k);
    exit when not v_choca;
  end loop;
  update public.rifas set numeros = v_ya || v_nuevos where id = p_mes;
end $$;

-- El reloj del sorteo: 11 y 11:30 p. m., 12 y 12:30, 8 y 8:30 a. m., 12 y 12:30 p. m., esa noche y la siguiente. El reloj va en hora
-- UTC (5 más que Bogotá), por eso son los dos días después de la fecha. Sin fecha confirmada se cubren también las dos noches de antes.
create or replace function public.rifa_agendar(p_mes text) returns void
language plpgsql set search_path = '' as $$
declare v_dias text; v_meses text;
begin
  select string_agg(distinct extract(day from d)::int::text, ','), string_agg(distinct extract(month from d)::int::text, ',') into v_dias, v_meses
  from public.rifas r, generate_series(r.fecha + case when r.segura then 1 else -1 end, r.fecha + 2, interval '1 day') d
  where r.id = p_mes and r.sorteo is null;
  if v_dias is not null then perform cron.schedule('rifa-sorteo', '0,30 4,5,13,17 ' || v_dias || ' ' || v_meses || ' *', 'select public.rifa_al_dia()'); end if;
end $$;

-- Todo lo que toca hoy. Correrla de más no cambia nada. Empieza en enero de 2027.
create or replace function public.rifa_al_dia(p_ahora timestamptz default now()) returns void
language plpgsql set search_path = '' as $$
declare
  v_col timestamp := p_ahora at time zone 'America/Bogota';
  v_mes text := to_char(v_col, 'YYYY-MM');
  v_sig text := to_char(v_col + interval '1 month' - make_interval(days => extract(day from v_col)::int - 1), 'YYYY-MM');
  m text; r public.rifas; v_html text; v_f date; v_s jsonb;
begin
  perform pg_advisory_xact_lock(hashtext('rifa'));
  foreach m in array array[v_mes, v_sig] loop
    if m >= '2027-01' then insert into public.rifas (id, fecha, updated_at) values (m, public.rifa_viernes(m), 'epoch') on conflict (id) do nothing; end if;
  end loop;

  -- La fecha oficial: se busca en cada vuelta hasta que el calendario la confirme.
  if exists (select 1 from public.rifas where id in (v_mes, v_sig) and not segura and sorteo is null) then
    v_html := public.rifa_bajar('https://loteriademedellin.com.co/institucional/plan-de-premios/');
    for r in select * from public.rifas where id in (v_mes, v_sig) and not segura and sorteo is null loop
      v_f := public.rifa_calendario(v_html, r.id);
      update public.rifas set fecha = coalesce(v_f, fecha), segura = v_f is not null, updated_at = p_ahora where id = r.id;
    end loop;
  end if;

  -- Los números: solo los del mes en curso y mientras no haya jugado (10 p. m.: una hora antes del sorteo no entra nadie). Con la fecha
  -- sin confirmar se corta dos días antes: un festivo pudo adelantarlo, y nadie puede entrar conociendo el resultado.
  if exists (select 1 from public.rifas where id = v_mes and sorteo is null and v_col < (case when segura then fecha else fecha - 2 end) + time '22:00') then perform public.rifa_dar_numeros(v_mes); end if;

  -- El resultado: desde las 11 p. m. Si esos dos días no hubo certeza, se vuelve a buscar el día 1. Si la fecha
  -- no está confirmada se mira desde dos días antes: un festivo pudo adelantar el sorteo.
  for r in select * from public.rifas where sorteo is null and numeros <> '{}'::jsonb
      and v_col >= (case when segura then fecha else fecha - 2 end) + time '23:00' and v_col < fecha + 40 loop
    v_s := public.rifa_buscar(r.id, v_col >= r.fecha + 1 + time '08:00', v_col::date);
    update public.rifas set sorteo = v_s, fecha = coalesce((v_s ->> 'fecha')::date, fecha), segura = segura or v_s is not null, updated_at = p_ahora where id = r.id;
  end loop;

  perform public.rifa_agendar(v_mes);
end $$;

-- A mano, si la página cambió. Solo desde el panel.
create or replace function public.rifa_anotar(p_mes text, p_numero text, p_fecha date) returns void
language plpgsql set search_path = '' as $$
begin
  if p_numero !~ '^\d{4}$' then raise exception 'El número lleva 4 cifras'; end if;
  if p_fecha not between public.rifa_viernes(p_mes) - 2 and public.rifa_viernes(p_mes) + 1 then raise exception 'Ese día no es el de esta rifa'; end if;
  update public.rifas set sorteo = jsonb_build_object('numero', p_numero, 'fecha', p_fecha, 'a_mano', true), fecha = p_fecha, segura = true where id = p_mes;
  if not found then raise exception 'No hay rifa de ese mes'; end if;
end $$;

-- Nadie las llama desde afuera.
do $$ declare f text; begin
  foreach f in array array['rifa_viernes(text)','rifa_dia(text,text,text)','rifa_texto(text)','rifa_leer(text,text)','rifa_otra(text,text)','rifa_datos(text,text)','rifa_decidir(jsonb,jsonb[],boolean)','rifa_buscar(text,boolean,date)','rifa_candado()','rifa_calendario(text,text)',
    'rifa_bajar(text)','rifa_dar_numeros(text)','rifa_agendar(text)','rifa_al_dia(timestamptz)','rifa_anotar(text,text,date)'] loop
    execute 'revoke all on function public.' || f || ' from public, anon, authenticated';
  end loop;
end $$;

select cron.unschedule(jobid) from cron.job where jobname = 'rifa';   -- el reloj viejo, que corría cada media hora
select cron.schedule('rifa-numeros', '0 5,6,12 1 * *', 'select public.rifa_al_dia()');   -- con el mismo nombre se reemplaza, no se duplica
select public.rifa_al_dia();
