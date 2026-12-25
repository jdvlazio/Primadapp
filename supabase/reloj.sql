-- ── reloj.sql — lo que apunta el reloj entra por una sola puerta ─────────────
-- Aplicado el 24 dic 2026. Se puede correr dos veces.
-- Por qué una función y no tres llamadas: el reloj se queda sin señal a mitad de camino. Con esto cada envío entra entero o no
-- entra, y repetirlo no duplica nada. Corre con los permisos de quien llama (SECURITY INVOKER): valen las mismas reglas de siempre.
-- Responde: ok · ya (la base ya lo tenía) · cerrada · quitado (esa persona o ese producto ya no están en la primada).
create or replace function public.reloj_enviar(p_tipo text, p_primada text, p_altas jsonb default '[]', p_bajas text[] default '{}')
returns text language plpgsql volatile security invoker set search_path = '' as $$
declare v_estado text; v_data jsonb; v_a jsonb; v_viejo public.consumos; v_i int; v_n int := coalesce(jsonb_array_length(p_altas), 0);
begin
  if auth.uid() is null then raise exception 'sin sesion' using errcode = '42501'; end if;
  if not coalesce((p_tipo = 'alta' and v_n = 1) or (p_tipo = 'baja' and cardinality(p_bajas) = 1)
     or (p_tipo = 'mover' and v_n between 1 and 200 and v_n = cardinality(p_bajas)), false) then
    raise exception 'envio invalido' using errcode = '22023';
  end if;

  -- Cerrar la cuenta espera a que esto termine, y al revés: nunca entra algo a una cuenta que se está cerrando.
  select estado, data into v_estado, v_data from public.primadas where id = p_primada for share;

  -- ¿Ya había entrado y se perdió la respuesta?
  if p_tipo in ('alta', 'mover') and exists (select 1 from public.consumos where id in (select x->>'id' from jsonb_array_elements(p_altas) x)) then return 'ya'; end if;
  if p_tipo = 'baja' and not exists (select 1 from public.consumos where id = p_bajas[1] and primada_id = p_primada) then return 'ya'; end if;

  if v_estado is null then return 'quitado'; end if;
  if v_estado = 'cerrada' then return 'cerrada'; end if;

  if p_tipo = 'baja' then delete from public.consumos where id = p_bajas[1] and primada_id = p_primada; return 'ok'; end if;

  for v_a in select x from jsonb_array_elements(p_altas) x loop
    if not exists (select 1 from jsonb_array_elements(coalesce(v_data->'asistencias', '[]')) s where s->>'personaId' = v_a->>'persona')
       or not exists (select 1 from jsonb_array_elements(coalesce(v_data->'productos', '[]')) s where s->>'id' = v_a->>'producto')
       or not exists (select 1 from public.personas where id = v_a->>'persona') then return 'quitado'; end if;
  end loop;

  if p_tipo = 'alta' then
    insert into public.consumos (id, primada_id, persona_id, producto_id, cantidad)
      values (p_altas->0->>'id', p_primada, p_altas->0->>'persona', p_altas->0->>'producto', 1);
    return 'ok';
  end if;

  -- mover: solo cambia de dueño lo que sigue en la cuenta; conserva la hora en que se pidió.
  for v_i in 1 .. v_n loop
    delete from public.consumos where id = p_bajas[v_i] and primada_id = p_primada returning * into v_viejo;
    if found then
      insert into public.consumos (id, primada_id, persona_id, producto_id, cantidad, created_at)
        values (p_altas->(v_i - 1)->>'id', p_primada, p_altas->(v_i - 1)->>'persona', v_viejo.producto_id, v_viejo.cantidad, v_viejo.created_at);
    end if;
  end loop;
  return 'ok';
end $$;

revoke all on function public.reloj_enviar(text, text, jsonb, text[]) from public, anon;
grant execute on function public.reloj_enviar(text, text, jsonb, text[]) to authenticated;
