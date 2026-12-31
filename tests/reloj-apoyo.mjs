// Una nube de mentira con un Postgres de verdad en memoria, para probar el reloj de punta a punta. No toca la base real.
import { readFileSync } from 'fs'; import { pathToFileURL } from 'url'; import { resolve } from 'path';
export const ANA = '00000000-0000-0000-0000-00000000000a';
export async function base(modulos) {
  const { PGlite } = await import(pathToFileURL(resolve(modulos, '@electric-sql/pglite/dist/index.js'))), db = new PGlite();
  const sql = f => readFileSync(new URL('../supabase/' + f, import.meta.url), 'utf8');
  await db.exec(`create role anon; create role authenticated; create schema auth; grant usage on schema auth to anon, authenticated;
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('app.uid', true), '')::uuid $$;
    create table profiles(user_id uuid primary key, email text, role text);
    create function is_admin() returns boolean language sql stable security definer as $$ select exists(select 1 from public.profiles where user_id=auth.uid() and role='admin') $$;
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
  // El ahorro: los mismos archivos de la nube real; de la rifa, solo lo que se lee.
  await db.exec(`create table rifas(id text primary key, fecha date, segura boolean, numeros jsonb, sorteo jsonb); create table rifas_juegan(mes text, dia date, personas jsonb); grant select on rifas, rifas_juegan to authenticated;`);
  await db.exec(sql('fondo_prueba.sql')); await db.exec(sql('fondo_guardianes.sql'));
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

// Un ahorro inventado: tres de los cinco ahorran; Ana entrega siempre lo mismo. Dos familias con calendarios del año que viene.
export async function sembrarFondo(db, hoy, papel = 'admin') {
  const mes = hoy.slice(0, 7), antes = k => { const d = new Date(Date.UTC(+mes.slice(0, 4), +mes.slice(5) - 1 - k, 10)); return d.toISOString().slice(0, 10); }, anio = +mes.slice(0, 4) + 1;
  const costumbre = {}; [['per0', [96000, 96000, 96000]], ['per1', [40000, 190000, 90000]]].forEach(([p, l]) => { costumbre[p] = l.map((v, i) => [antes(3 - i).slice(0, 7), antes(3 - i), v]); });
  const datos = { v: 1, cuando: hoy, personas: [], movs: ['per0', 'per1', 'per2'].map((p, i) => ({ id: 'i' + i, tipo: 'inicial', fecha: mes + '-01', monto: 500000 + i, personaId: p })), inicio: { mes, fecha: mes + '-01' }, arranque: null,
    reglas: [{ desde: '2000-01', gasto: 4000, cuotaRifa: 6000, tasa: 2, base: 'saldo' }], alias: {}, numeros: {}, sorteos: {}, cuadre: null, bases: {}, hasta: {}, historial: {}, costumbre,
    calendarios: { familias: [{ id: 'f1', nombre: 'Los Robles', gente: [{ id: 'ana', nombre: 'Ana', personaId: 'per0' }, { id: 'tia', nombre: 'Tía Rosa' }] }, { id: 'f2', nombre: 'Los Pinos', gente: [{ id: 'beto', nombre: 'Beto', personaId: 'per1' }, { id: 'nada', nombre: 'Nadie' }] }],
      precios: { [anio]: { pared: 35000, escritorio: 30000, costo: { pared: 27500, escritorio: 21200 }, reparte: ['per0', 'per1', 'per2'] } }, pedidos: { [anio + '-ana']: { pared: 1, escritorio: 0, pago: null }, [anio + '-tia']: { pared: 0, escritorio: 1, pago: null }, [anio + '-beto']: { pared: 1, escritorio: 2, pago: null } } } };
  await db.query("update personas set estado='invitado' where id in ('per3','per4')");
  await db.query('insert into profiles(user_id,email,role) values ($1,$2,$3) on conflict (user_id) do update set role=$3', [ANA, 'ana@x.co', papel]);
  await db.exec('delete from fondo_prueba; delete from fondo_prueba_versiones'); await db.query('insert into fondo_prueba(id,rev,datos) values (1,1,$1)', [JSON.stringify(datos)]); return datos;
}
