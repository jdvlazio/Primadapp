// Una nube de mentira con un Postgres de verdad en memoria, para probar el reloj de punta a punta. No toca la base real.
import { readFileSync } from 'fs'; import { pathToFileURL } from 'url'; import { resolve } from 'path';
export const ANA = '00000000-0000-0000-0000-00000000000a';
export async function base(modulos) {
  const { PGlite } = await import(pathToFileURL(resolve(modulos, '@electric-sql/pglite/dist/index.js'))), db = new PGlite();
  const sql = f => readFileSync(new URL('../supabase/' + f, import.meta.url), 'utf8');
  await db.exec(`create role anon; create role authenticated; create schema auth; grant usage on schema auth to anon, authenticated;
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('app.uid', true), '')::uuid $$;
    create table profiles(user_id uuid primary key, email text, role text);
    create function is_admin() returns boolean language sql stable security definer as $$ select exists(select 1 from profiles where user_id=auth.uid() and role='admin') $$;
    create table settings(id text primary key, data jsonb);
    create table personas(id text primary key, nombre text not null, estado text default 'ahorrador', bre_b text, oculta boolean default false);
    create table primadas(id text primary key, nombre text not null, fecha date not null, mes_contable text not null, organizador_principal_id text, estado text not null default 'abierta', data jsonb not null default '{}', updated_at timestamptz default now());
    create table consumos(id text primary key, primada_id text not null references primadas(id) on delete cascade, persona_id text not null references personas(id), producto_id text not null, cantidad int not null default 1, apuntado_por uuid default auth.uid(), created_at timestamptz not null default clock_timestamp());
    do $$ declare t text; begin foreach t in array array['settings','personas','primadas','consumos'] loop
      execute format('alter table %I enable row level security; grant select on %I to anon; grant select,insert,update,delete on %I to authenticated; create policy lee on %I for select using (true);', t, t, t, t); end loop; end $$;
    create policy escribe on primadas for all to authenticated using (true) with check (true);
    create policy borra on consumos for delete to authenticated using (true);
    create policy mete on consumos for insert to authenticated with check (exists(select 1 from primadas p where p.id=primada_id and p.estado<>'cerrada'));`);
  await db.exec(sql('historial.sql')); await db.exec(sql('ids_sanos.sql')); await db.exec(sql('reloj.sql')); await db.exec(sql('reloj.sql'));
  // Una sola conexión: cada consulta entra de a una, con su rol.
  let fila = Promise.resolve();
  const como = (uid, q, p) => (fila = fila.catch(() => {}).then(async () => {
    await db.exec(`set role ${uid ? 'authenticated' : 'anon'}; set app.uid='${uid || ''}'`);
    try { return (await db.query(q, p)).rows; } finally { await db.exec(`reset role; set app.uid=''`); }
  }));
  const enviar = (uid, tipo, prm, altas = [], bajas = []) => como(uid, 'select reloj_enviar($1,$2,$3,$4) r', [tipo, prm, JSON.stringify(altas), bajas]).then(r => r[0].r, e => 'ERROR ' + e.code);
  return { db, como, enviar };
}
export async function sembrar(db, hoy) {
  const g = ['Ana', 'Beto', 'Carmen', 'Juan Carlos', 'Juan David'], pr = [['cc', 'Club Colombia', '🍻'], ['al', 'Águila Light', '🦅'], ['ag', 'Aguardiente', '🔥']];
  for (const [i, n] of g.entries()) await db.query('insert into personas(id,nombre) values ($1,$2)', ['per' + i, n]);
  const data = { fecha: hoy, asistencias: g.map((_, i) => ({ personaId: 'per' + i })), productos: pr.map(([id, nombre, emoji]) => ({ id, nombre, emoji })) };
  await db.query(`insert into primadas(id,nombre,fecha,mes_contable,data) values ('p1','Prueba',$1::text::date,$2,$3)`, [hoy, hoy.slice(0, 7), JSON.stringify(data)]);
  for (const [i, [a, b]] of [['per0', 'cc'], ['per0', 'ag'], ['per1', 'al']].entries()) await db.query(`insert into consumos(id,primada_id,persona_id,producto_id,created_at) values ($1,'p1',$2,$3,now()-interval '1 hour')`, ['e' + i, a, b]);
}
