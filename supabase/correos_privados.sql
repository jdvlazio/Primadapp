-- Los correos con que entra la gente son privados.
-- Antes: cualquiera con sesión leía TODA la tabla profiles (y cualquiera puede abrir sesión con su correo).
-- Ahora: cada quien lee solo su fila. El admin sigue viendo todas por profiles_admin_write (ALL, is_admin()).
-- No borra ni cambia datos. is_admin() y delete_own_account() son SECURITY DEFINER: no dependen de esta regla.
begin;
drop policy if exists profiles_select_all on public.profiles;
drop policy if exists profiles_select_own on public.profiles;
create policy profiles_select_own on public.profiles
  for select to authenticated using (user_id = (select auth.uid()));
commit;

-- Para volver atrás:
--   drop policy profiles_select_own on public.profiles;
--   create policy profiles_select_all on public.profiles for select to authenticated using (true);
