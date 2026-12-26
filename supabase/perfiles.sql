-- CADA CORREO ES UNA PERSONA, Y QUIÉN PUEDE EDITAR PERSONAS Y COVER (Juan, 26 dic 2026).
-- Correr en Supabase › SQL Editor, DESPUÉS de schema.sql y primadas_admin.sql. Es idempotente. Ya aplicado (26 dic 2026).
--
-- · La cuenta dice UNA vez quién es (`soy_persona`) y queda fijo: no se puede cambiar solo ni tomar un nombre que ya tiene
--   dueño. Si alguien se equivocó, un admin lo suelta y la app le vuelve a preguntar.
-- · Es para mostrarle lo suyo: no da permisos. Los permisos van en `role`, que nadie puede cambiarse a sí mismo.
-- · role 'editor': personas y cover. Eliminar y recuperar primadas, y ver correos, sigue siendo solo de 'admin'.
alter table public.profiles add column if not exists persona_id text references public.personas(id) on delete set null;
create unique index if not exists profiles_persona_unica on public.profiles (persona_id) where persona_id is not null;
alter table public.profiles drop constraint if exists profiles_role_check;
alter table public.profiles add constraint profiles_role_check check (role in ('admin','editor','miembro'));

create or replace function public.puede_editar()
returns boolean language sql stable security definer set search_path = ''
as $$ select exists (select 1 from public.profiles p where p.user_id = auth.uid() and p.role in ('admin','editor')) $$;

drop policy if exists personas_update_admin  on public.personas;
drop policy if exists personas_update_editor on public.personas;
create policy personas_update_editor on public.personas for update to authenticated using (public.puede_editar()) with check (public.puede_editar());

drop policy if exists settings_insert_editor on public.settings;
drop policy if exists settings_update_editor on public.settings;
create policy settings_insert_editor on public.settings for insert to authenticated with check (public.puede_editar());
create policy settings_update_editor on public.settings for update to authenticated using (public.puede_editar()) with check (public.puede_editar());

-- Los nombres que ya tienen dueño: solo los ids, nunca de quién es el correo.
create or replace function public.personas_con_cuenta()
returns setof text language sql stable security definer set search_path = ''
as $$ select p.persona_id from public.profiles p where p.persona_id is not null and auth.uid() is not null $$;

-- Devuelve la persona con la que quedó la cuenta (la que ya tenía, si tenía).
create or replace function public.soy_persona(p_id text)
returns text language plpgsql security definer set search_path = ''
as $$
declare ya text;
begin
  if auth.uid() is null then raise exception 'sin sesión' using errcode = '42501'; end if;
  select persona_id into ya from public.profiles where user_id = auth.uid() for update;
  if not found then raise exception 'sin perfil' using errcode = 'P0002'; end if;
  if ya is not null then return ya; end if;
  if not exists (select 1 from public.personas where id = p_id) then raise exception 'esa persona no existe' using errcode = 'P0002'; end if;
  update public.profiles set persona_id = p_id where user_id = auth.uid();   -- si ya es de otro, el índice único lo rechaza (23505)
  return p_id;
end $$;

revoke all on function public.puede_editar(), public.personas_con_cuenta(), public.soy_persona(text) from public, anon;
grant execute on function public.puede_editar(), public.personas_con_cuenta(), public.soy_persona(text) to authenticated;
