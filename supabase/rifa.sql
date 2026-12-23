-- LA RIFA DE LOS AHORRADORES (dic 2026). La hace la base sola: el 1 de cada mes le da a cada ahorrador un número al azar, y
-- la noche del sorteo lee el resultado en la página oficial de la Lotería de Medellín. La app solo lo MUESTRA: nadie puede
-- sortear, cambiar un número ni escribir un resultado desde un celular (RLS sin políticas de escritura, funciones cerradas).
-- Correr en Supabase › SQL Editor. Es idempotente: volver a correrlo no cambia números ya dados.
--
-- · Gana quien tenga las DOS ÚLTIMAS cifras del premio mayor. Un número por persona, distinto y nunca el del mes pasado.
-- · Juega con el sorteo del último viernes. Si es festivo se corre y no siempre igual: la fecha sale del calendario oficial.
-- · Quien se vuelva ahorrador antes del sorteo recibe el suyo en la siguiente vuelta. Los que ya no participan no entran.
-- · Si la página cambia o no responde, NO adivina: deja la rifa sin resultado y reintenta. A mano, desde el panel:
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
  select jsonb_build_object('sorteo', x.m[1], 'numero', x.m[5], 'fecha', x.f)
  from (select m, public.rifa_dia(m[2], m[3], m[4]) as f from regexp_matches(public.rifa_texto(p_html),
    'Sorteo (\d{4}) (\d{1,2})/([A-Za-z]+)/(\d{4}) N[uú]mero (\d{4}) Serie \d{3}(?!\d)', 'g') as m) x
  where x.m[1]::int >= 1000 and x.f between public.rifa_viernes(p_mes) - 2 and public.rifa_viernes(p_mes) + 1
  order by x.f desc limit 1
$$;

-- La fecha oficial de la rifa de ese mes según el calendario del año, o null si todavía no lo publican.
create or replace function public.rifa_calendario(p_html text, p_mes text) returns date
language sql stable set search_path = '' as $$
  select x.f from (select public.rifa_dia(m[1], m[2], m[3]) as f from regexp_matches(public.rifa_texto(p_html),
    '(\d{1,2})-([A-Za-z]+)-(\d{4}) \d{4} 11:00 p\.m\.? ORDINARIO', 'g') as m) x
  where x.f between public.rifa_viernes(p_mes) - 2 and public.rifa_viernes(p_mes) + 1 order by x.f limit 1
$$;

create or replace function public.rifa_bajar(p_ruta text) returns text
language plpgsql set search_path = '' as $$
declare r record;
begin
  perform extensions.http_set_curlopt('CURLOPT_TIMEOUT_MS', '20000');
  select status, content into r from extensions.http_get('https://loteriademedellin.com.co/' || p_ruta);
  return case when r.status = 200 then r.content end;
exception when others then
  raise warning 'rifa: la página no respondió: %', sqlerrm; return null;
end $$;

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

-- Todo lo que toca hoy. La llama el reloj cada media hora; correrla de más no cambia nada. Empieza en enero de 2027.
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

  -- La fecha oficial: se busca cada 12 horas hasta que el calendario la confirme.
  if exists (select 1 from public.rifas where id in (v_mes, v_sig) and not segura and sorteo is null and updated_at < p_ahora - interval '12 hours') then
    v_html := public.rifa_bajar('institucional/plan-de-premios/');
    for r in select * from public.rifas where id in (v_mes, v_sig) and not segura and sorteo is null loop
      v_f := public.rifa_calendario(v_html, r.id);
      update public.rifas set fecha = coalesce(v_f, fecha), segura = v_f is not null, updated_at = p_ahora where id = r.id;
    end loop;
  end if;

  -- Los números: solo los del mes en curso y mientras no haya jugado (10 p. m.: una hora antes del sorteo no entra nadie).
  if exists (select 1 from public.rifas where id = v_mes and sorteo is null and v_col < fecha + time '22:00') then perform public.rifa_dar_numeros(v_mes); end if;

  -- El resultado: desde las 11 p. m., cada media hora el primer día y medio; después, cada 12 horas durante un mes. Si la fecha
  -- no está confirmada se mira desde dos días antes: un festivo pudo adelantar el sorteo.
  for r in select * from public.rifas where sorteo is null and numeros <> '{}'::jsonb
      and v_col >= (case when segura then fecha else fecha - 2 end) + time '23:00' and v_col < fecha + 31
      and (v_col < fecha + 2 or updated_at < p_ahora - interval '12 hours') loop
    v_s := public.rifa_leer(public.rifa_bajar('resultados/'), r.id);
    update public.rifas set sorteo = v_s, fecha = coalesce((v_s ->> 'fecha')::date, fecha), segura = segura or v_s is not null, updated_at = p_ahora where id = r.id;
  end loop;
end $$;

-- A mano, si la página cambió. Solo desde el panel.
create or replace function public.rifa_anotar(p_mes text, p_numero text, p_fecha date) returns void
language plpgsql set search_path = '' as $$
begin
  if p_numero !~ '^\d{4}$' then raise exception 'El número lleva 4 cifras'; end if;
  if p_fecha not between public.rifa_viernes(p_mes) - 2 and public.rifa_viernes(p_mes) + 1 then raise exception 'Ese día no es el de esta rifa'; end if;
  update public.rifas set sorteo = jsonb_build_object('numero', p_numero, 'fecha', p_fecha), fecha = p_fecha, segura = true where id = p_mes;
  if not found then raise exception 'No hay rifa de ese mes'; end if;
end $$;

-- Nadie las llama desde afuera.
do $$ declare f text; begin
  foreach f in array array['rifa_viernes(text)','rifa_dia(text,text,text)','rifa_texto(text)','rifa_leer(text,text)','rifa_calendario(text,text)',
    'rifa_bajar(text)','rifa_dar_numeros(text)','rifa_al_dia(timestamptz)','rifa_anotar(text,text,date)'] loop
    execute 'revoke all on function public.' || f || ' from public, anon, authenticated';
  end loop;
end $$;

select cron.schedule('rifa', '*/30 * * * *', 'select public.rifa_al_dia()');   -- con el mismo nombre se reemplaza, no se duplica
select public.rifa_al_dia();
