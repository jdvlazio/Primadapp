-- LA RIFA ES PARA QUIEN AHORRÓ (Juan, 28 y 29 dic 2026). Correr en Supabase › SQL Editor DESPUÉS de rifa.sql, fondo_prueba.sql y perfiles.sql.
-- Se puede correr dos veces. ⚠️ Volver a correr rifa.sql deshace una parte: después de rifa.sql, siempre este.
--
-- · Para jugar la de un mes hay que tener ahorrado hasta el mes ANTERIOR, a más tardar el día del sorteo. El mes de la rifa no se exige:
--   hay quien ahorra a fin de mes y la rifa puede jugar antes. Quien debe varios se pone al día con todos.
-- · Los números se siguen dando a todos el día 1. A las 11 p. m. del sorteo se guarda quiénes juegan (rifas_juegan, solo la ven los
--   admins); lo que se anote después no cambia esa lista. Si sale el número de alguien que no juega, no hay ganador y se acumula.
-- · Si el ahorro no se puede leer, NO decide: la rifa queda sin resultado, se reintenta y el keep-alive queda en rojo.
-- · Lo que alguien debe es privado: solo lo sabe esa persona (mi_rifa) y solo si un admin confirmó que ese correo es suyo.
begin;

-- El correo confirmado. Si cambia de persona, se confirma otra vez.
alter table public.profiles add column if not exists persona_ok boolean not null default false;
create or replace function public.persona_sin_confirmar() returns trigger language plpgsql set search_path = '' as $$
begin if new.persona_id is distinct from old.persona_id then new.persona_ok := false; end if; return new; end $$;
drop trigger if exists profiles_persona_ok on public.profiles;
create trigger profiles_persona_ok before update on public.profiles for each row execute function public.persona_sin_confirmar();

create table if not exists public.rifas_juegan (
  mes text not null, dia date not null,
  personas jsonb not null,                       -- ["id", …]
  cuando timestamptz not null default now(), primary key (mes, dia)
);
alter table public.rifas_juegan enable row level security;
revoke all on public.rifas_juegan from public, anon, authenticated;
grant select on public.rifas_juegan to authenticated;
drop policy if exists rifas_juegan_ver on public.rifas_juegan;
create policy rifas_juegan_ver on public.rifas_juegan for select to authenticated using (public.is_admin());

-- Los meses que le faltan a alguien para jugar la rifa de p_mes, contando lo recibido hasta p_dia. Vacío = juega.
create or replace function public.rifa_faltan(p_id text, p_mes text, p_dia date) returns text[]
language plpgsql stable set search_path = '' as $$
declare d jsonb; h text; ini text; v_cub text[]; ult text := to_char((p_mes || '-01')::date - 1, 'YYYY-MM'); mes_ok constant text := '^\d{4}-(0[1-9]|1[0-2])$';
begin
  select datos into d from public.fondo_prueba where id = 1;
  if jsonb_typeof(d -> 'movs') is distinct from 'array' then raise exception 'rifa: no se pudo leer el ahorro'; end if;
  select array_agg(distinct x.mes) into v_cub from (
    select coalesce(m ->> 'mes', left(m ->> 'fecha', 7)) as mes from jsonb_array_elements(d -> 'movs') m
    where m ->> 'tipo' = 'aporte' and m ->> 'personaId' = p_id and m ->> 'fecha' <= p_dia::text
      and case when jsonb_typeof(m -> 'monto') = 'number' then (m ->> 'monto')::numeric > 0 else false end) x where x.mes ~ mes_ok;
  h := d -> 'hasta' ->> p_id;   -- el último mes que ya tenía ahorrado al empezar en la app
  if h is null or h !~ mes_ok then
    h := case when d -> 'inicio' ->> 'mes' ~ mes_ok and exists (select 1 from jsonb_array_elements(d -> 'movs') m where m ->> 'tipo' = 'inicial' and m ->> 'personaId' = p_id)
      then to_char((d -> 'inicio' ->> 'mes' || '-01')::date - 1, 'YYYY-MM') end;
  end if;
  ini := case when h is not null then to_char((h || '-01')::date + interval '1 month', 'YYYY-MM') else (select min(x) from unnest(v_cub) x) end;
  if ini is null or ini > ult then return case when h is not null then '{}'::text[] else array[ult] end; end if;
  return coalesce((select array_agg(x.k order by x.k) from (select to_char(g, 'YYYY-MM') as k from generate_series((ini || '-01')::timestamp, (ult || '-01')::timestamp, interval '1 month') g) x
    where not x.k = any (coalesce(v_cub, '{}'))), '{}');
end $$;

create or replace function public.rifa_quienes(p_mes text, p_dia date) returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(k order by k), '[]'::jsonb) from public.rifas r, jsonb_object_keys(r.numeros) k where r.id = p_mes and cardinality(public.rifa_faltan(k, p_mes, p_dia)) = 0
$$;

-- El resultado con su ganador: { …, ganador: 'id' o null }. Vale la lista guardada esa noche.
create or replace function public.rifa_con_ganador(p_mes text, p_sorteo jsonb) returns jsonb
language plpgsql set search_path = '' as $$
declare f date := (p_sorteo ->> 'fecha')::date; van jsonb; g text;
begin
  if p_sorteo is null then return null; end if;
  select personas into van from public.rifas_juegan where mes = p_mes and dia <= f order by dia desc limit 1;
  if van is null then
    van := public.rifa_quienes(p_mes, f);
    insert into public.rifas_juegan (mes, dia, personas) values (p_mes, f, van) on conflict do nothing;
  end if;
  select n.key into g from public.rifas r, jsonb_each_text(r.numeros) n where r.id = p_mes and n.value = right(p_sorteo ->> 'numero', 2) and van ? n.key;
  return p_sorteo || jsonb_build_object('ganador', g);
end $$;

-- Igual que en rifa.sql, más: a las 11 p. m. guarda quiénes juegan y el resultado sale con su ganador.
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
    begin
      insert into public.rifas_juegan (mes, dia, personas) values (r.id, (v_col - interval '6 hours')::date, public.rifa_quienes(r.id, (v_col - interval '6 hours')::date)) on conflict do nothing;
      v_s := public.rifa_con_ganador(r.id, public.rifa_buscar(r.id, v_col >= r.fecha + 1 + time '08:00', v_col::date));
    exception when others then v_s := null; raise warning 'rifa %: %', r.id, sqlerrm;   -- sin saber quién juega no se anota ganador
    end;
    update public.rifas set sorteo = v_s, fecha = coalesce((v_s ->> 'fecha')::date, fecha), segura = segura or v_s is not null, updated_at = p_ahora where id = r.id;
  end loop;

  perform public.rifa_agendar(v_mes);
end $$;

create or replace function public.rifa_anotar(p_mes text, p_numero text, p_fecha date) returns void
language plpgsql set search_path = '' as $$
begin
  if p_numero !~ '^\d{4}$' then raise exception 'El número lleva 4 cifras'; end if;
  if p_fecha not between public.rifa_viernes(p_mes) - 2 and public.rifa_viernes(p_mes) + 1 then raise exception 'Ese día no es el de esta rifa'; end if;
  update public.rifas set sorteo = public.rifa_con_ganador(p_mes, jsonb_build_object('numero', p_numero, 'fecha', p_fecha, 'a_mano', true)), fecha = p_fecha, segura = true where id = p_mes;
  if not found then raise exception 'No hay rifa de ese mes'; end if;
end $$;

-- Lo que ve cada quien al entrar: cuánto hay acumulado y, si su correo está confirmado y ahorra, los meses que le faltan para jugar.
-- El acumulado lo deja la administración al guardar; de un mes a otro pasa solo si nadie ganó. Si algo no se sabe, va vacío.
create or replace function public.mi_rifa() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare p record; r public.rifas; b jsonb; v_bote numeric; v_faltan text[];
begin
  select persona_id, persona_ok into p from public.profiles where user_id = auth.uid() and persona_id is not null;
  if not found then return null; end if;
  select * into r from public.rifas where sorteo is null and id >= to_char(now() at time zone 'America/Bogota' - interval '6 hours', 'YYYY-MM') order by id limit 1;
  if not found then return null; end if;
  begin
    select datos -> 'publico' -> 'rifa' into b from public.fondo_prueba where id = 1;
    if jsonb_typeof(b -> 'monto') = 'number' and b ->> 'mes' <= r.id
      and not exists (select 1 from public.rifas x where x.id >= b ->> 'mes' and x.id < r.id and (x.sorteo is null or x.sorteo ->> 'ganador' is not null)) then v_bote := (b ->> 'monto')::numeric; end if;
  exception when others then v_bote := null; end;
  if p.persona_ok and exists (select 1 from public.personas where id = p.persona_id and estado = 'ahorrador' and not coalesce(oculta, false)) then
    begin v_faltan := public.rifa_faltan(p.persona_id, r.id, r.fecha); exception when others then v_faltan := null; end;
  end if;
  return jsonb_build_object('mes', r.id, 'bote', v_bote, 'faltan', to_jsonb(v_faltan));
end $$;

revoke all on function public.persona_sin_confirmar(), public.rifa_faltan(text, text, date), public.rifa_quienes(text, date), public.rifa_con_ganador(text, jsonb),
  public.rifa_al_dia(timestamptz), public.rifa_anotar(text, text, date), public.mi_rifa() from public, anon, authenticated;
grant execute on function public.mi_rifa() to authenticated;
commit;
