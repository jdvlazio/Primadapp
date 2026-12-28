-- LO QUE SE ANOTA EN LA ADMINISTRACIÓN DEL AHORRO mientras se define el fondo (28 dic 2026): un solo documento para Juan y Paulis.
-- Solo lo leen y lo cambian los admins (is_admin()); nadie escribe las tablas directo. Cada versión queda en fondo_prueba_versiones.
-- Provisional: el fondo definitivo lleva segunda llave y resumen por persona. Se puede correr dos veces.
begin;
create table if not exists public.fondo_prueba (
  id int primary key default 1 check (id = 1), rev int not null default 0,
  datos jsonb, cambio timestamptz not null default now(), por uuid
);
create table if not exists public.fondo_prueba_versiones (
  rev int primary key, datos jsonb not null, cambio timestamptz not null default now(), por uuid
);
insert into public.fondo_prueba (id) values (1) on conflict do nothing;
alter table public.fondo_prueba enable row level security;
alter table public.fondo_prueba_versiones enable row level security;
revoke all on public.fondo_prueba, public.fondo_prueba_versiones from public, anon, authenticated;
grant select on public.fondo_prueba to authenticated;
drop policy if exists fondo_prueba_ver on public.fondo_prueba;
create policy fondo_prueba_ver on public.fondo_prueba for select to authenticated using (public.is_admin());

-- Guarda si nadie cambió nada en medio (p_rev = la versión que tenía). Si no, no guarda y devuelve null: el celular relee, junta y repite.
create or replace function public.fondo_prueba_guardar(p_rev int, p_datos jsonb) returns int
language plpgsql security definer set search_path = '' as $$
declare r int;
begin
  if not coalesce(public.is_admin(), false) then raise exception 'solo admins' using errcode = '42501'; end if;
  if p_datos is null or jsonb_typeof(p_datos) <> 'object' or length(p_datos::text) > 2000000 then raise exception 'datos'; end if;
  update public.fondo_prueba set rev = rev + 1, datos = p_datos, cambio = now(), por = auth.uid() where id = 1 and rev = p_rev returning rev into r;
  if r is not null then insert into public.fondo_prueba_versiones (rev, datos, por) values (r, p_datos, auth.uid()); end if;
  return r;
end $$;
revoke all on function public.fondo_prueba_guardar(int, jsonb) from public, anon;
grant execute on function public.fondo_prueba_guardar(int, jsonb) to authenticated;
commit;
