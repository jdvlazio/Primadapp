// Prueba supabase/rifa_requisito.sql contra un Postgres de verdad en memoria. No toca la base real y no está en npm test.
// Uso: node tests/rifa-base.mjs <carpeta node_modules con @electric-sql/pglite>
import { readFileSync } from 'fs'; import { pathToFileURL } from 'url'; import { resolve } from 'path';
process.on('uncaughtException', e => { console.log('ERROR', e.message, e.where || ''); process.exit(1); });
const { PGlite } = await import(pathToFileURL(resolve(process.argv[2], '@electric-sql/pglite/dist/index.js')));
const sql = f => readFileSync(new URL('../supabase/' + f, import.meta.url), 'utf8'), db = new PGlite();
let si = 0, no = 0; const ok = (t, x) => { x ? si++ : (no++, console.log('FALLA', t)); };
const uid = n => `00000000-0000-0000-0000-00000000000${n}`, uno = async (q, p) => Object.values((await db.query(q, p)).rows[0] || {})[0];
await db.exec(`create role anon; create role authenticated; create schema auth; create schema cron; create schema extensions;
 create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('app.uid', true), '')::uuid $$;
 create table cron.job(jobid int, jobname text); create function cron.schedule(a text, b text, c text) returns int language sql as $$ select 1 $$; create function cron.unschedule(a int) returns boolean language sql as $$ select true $$;
 create table profiles(user_id uuid primary key, email text, role text not null default 'miembro'); alter table profiles enable row level security;
 create function is_admin() returns boolean language sql stable security definer as $$ select exists(select 1 from public.profiles where user_id = auth.uid() and role = 'admin') $$;
 create policy p1 on profiles for select to authenticated using (user_id = auth.uid()); create policy p2 on profiles for all to authenticated using (is_admin()) with check (is_admin());
 grant usage on schema auth to anon, authenticated; grant select, insert, update, delete on profiles to authenticated;
 create table personas(id text primary key, nombre text, estado text default 'ahorrador', oculta boolean default false); alter table personas enable row level security; create function anotar_historial() returns trigger language plpgsql as $$ begin return coalesce(new, old); end $$; create table settings(id text); alter table settings enable row level security;
 insert into personas values ('a','Ana'),('b','Beto'),('c','Ciro'),('n','Nueva'); insert into personas values ('v','Visita','invitado');`);
await db.exec(sql('perfiles.sql')); await db.exec(sql('fondo_prueba.sql'));
await db.exec(sql('rifa.sql').replace(/^create extension.*$/gm, '').replace(/^select (cron\.|public\.rifa_al_dia).*$/gm, ''));
await db.exec(sql('rifa_requisito.sql')); await db.exec(sql('rifa_requisito.sql')); ok('se puede correr dos veces', true);
// Sin red: la página dice lo que diga la prueba.
await db.exec(`create table sale(s jsonb); create or replace function rifa_bajar(p_url text) returns text language sql as $$ select '' $$;
 create or replace function rifa_calendario(p_html text, p_mes text) returns date language sql as $$ select public.rifa_viernes(p_mes) $$; create or replace function rifa_buscar(p_mes text, p_tarde boolean, p_hoy date) returns jsonb language sql as $$ select s from public.sale limit 1 $$;`);
const H = { a: '2026-12', b: '2026-10', c: '2026-11' }, ap = (p, fecha, mes, monto = 50000) => Object.assign({ tipo: 'aporte', personaId: p, fecha, monto }, mes ? { mes } : {});
const fondo = async (movs, x) => db.query('update fondo_prueba set datos = $1 where id = 1', [JSON.stringify(Object.assign({ movs, hasta: H, inicio: { mes: '2027-01' } }, x))]);
const falta = (p, mes, dia) => uno('select rifa_faltan($1,$2,$3) r', [p, mes, dia]).then(x => x.join(), e => e.message);
await fondo([]);
ok('al día con el mes anterior: juega', await falta('a', '2027-01', '2027-01-29') === ''); ok('el mes de la rifa no se exige', await falta('c', '2026-12', '2026-12-26') === '');
ok('debe dos meses', await falta('b', '2027-01', '2027-01-29') === '2026-11,2026-12'); ok('sin nada anotado no juega', await falta('n', '2027-01', '2027-01-29') === '2026-12');
await fondo([ap('c', '2027-01-29', '2026-12')]); ok('el mismo día alcanza', await falta('c', '2027-01', '2027-01-29') === '');
await fondo([ap('c', '2027-01-30', '2026-12')]); ok('al día siguiente, no', await falta('c', '2027-01', '2027-01-29') === '2026-12');
await fondo([ap('b', '2027-01-10', '2026-12')]); ok('pagó diciembre pero debe noviembre', await falta('b', '2027-01', '2027-01-29') === '2026-11');
await fondo([ap('n', '2027-01-10')]); ok('empieza en enero: esa no', await falta('n', '2027-01', '2027-01-29') === '2026-12'); ok('…la de febrero sí', await falta('n', '2027-02', '2027-02-26') === '');
await fondo([{ tipo: 'inicial', personaId: 'n', fecha: '2027-01-01', monto: 5 }]); ok('con saldo inicial y sin decir hasta cuándo: venía al día', await falta('n', '2027-01', '2027-01-29') === '');
await fondo([ap('c', '2027-01-05', '2026-12', 0), { tipo: 'aporte', personaId: 'c', fecha: '2027-01-05', mes: '2026-12', monto: 'x' }, null, 7]); ok('en cero o dañado no cuenta', await falta('c', '2027-01', '2027-01-29') === '2026-12');
await db.exec('update fondo_prueba set datos = null'); ok('sin ahorro que leer: error, no "no juega"', /no se pudo leer/.test(await falta('a', '2027-01', '2027-01-29')));

// La noche del sorteo
const va = t => db.query('select rifa_al_dia($1)', [t]), rifa = async m => (await db.query('select * from rifas where id = $1', [m])).rows[0], sale = async s => { await db.exec('delete from sale'); if (s) await db.query('insert into sale values ($1)', [JSON.stringify(s)]); };
await fondo([]); await va('2027-01-01T05:00:00Z'); let r = await rifa('2027-01'); ok('el 1 todos reciben número, deban o no', Object.keys(r.numeros).sort().join() === 'a,b,c,n' && r.sorteo === null);
await fondo([ap('c', '2027-01-20', '2026-12')]); await va('2027-01-30T04:00:00Z'); r = await rifa('2027-01'); const foto = async m => (await db.query('select dia::text d, personas p from rifas_juegan where mes = $1 order by dia', [m])).rows;
ok('a las 11 queda quiénes juegan', r.sorteo === null && JSON.stringify(await foto('2027-01')) === '[{"d":"2027-01-29","p":["a","c"]}]');
await fondo([ap('c', '2027-01-20', '2026-12'), ap('b', '2027-01-28', '2026-11'), ap('b', '2027-01-28', '2026-12')]);   // anotado después del sorteo con fecha de antes
await sale({ numero: '46' + r.numeros.b, fecha: '2027-01-29', sorteo: '4872' }); await va('2027-01-30T05:00:00Z'); r = await rifa('2027-01');
ok('lo anotado después no entra: se acumula', r.sorteo && 'ganador' in r.sorteo && r.sorteo.ganador === null);
ok('un resultado no se cambia', /ya jugó/.test(await db.query("update rifas set sorteo = sorteo || '{\"ganador\":\"b\"}' where id = '2027-01'").then(() => '', e => e.message)));
await sale(null); await va('2027-02-01T05:00:00Z'); r = await rifa('2027-02'); await db.exec('update fondo_prueba set datos = null'); await sale({ numero: '10' + r.numeros.a, fecha: '2027-02-26' }); await va('2027-02-27T04:00:00Z');
ok('si el ahorro no se lee, no decide', (await rifa('2027-02')).sorteo === null && !(await foto('2027-02')).length);
await fondo([ap('a', '2027-02-26', '2027-01')]); await va('2027-02-27T13:00:00Z'); r = await rifa('2027-02'); ok('al volver, gana quien ahorró ese día', r.sorteo.ganador === 'a');
await sale(null); await va('2027-03-01T05:00:00Z'); r = await rifa('2027-03'); await db.query('select rifa_anotar($1,$2,$3)', ['2027-03', '55' + r.numeros.a, '2027-03-26']); ok('a mano, la misma regla', (await rifa('2027-03')).sorteo.ganador === null);

// Lo que ve cada quien
for (const [n, rol] of [[1, 'admin'], [2, 'miembro'], [3, 'miembro']]) await db.query('insert into profiles(user_id,email,role) values ($1,$2,$3)', [uid(n), n + '@x', rol]);
const como = async (n, q, p) => { await db.exec(`set role ${n ? 'authenticated' : 'anon'}; set app.uid='${n ? uid(n) : ''}'`); try { return (await db.query(q, p)).rows; } catch (e) { return e.message; } finally { await db.exec('reset role'); } }, mi = async n => { const x = await como(n, 'select mi_rifa() r'); return typeof x === 'string' ? x : x[0].r; };
const M = new Date(Date.now() - 11 * 36e5).toISOString().slice(0, 7), ante = new Date(Date.parse(M + '-01') - 864e5).toISOString().slice(0, 7), mas = (m, k) => new Date(Date.UTC(+m.slice(0, 4), +m.slice(5) - 1 + k, 1)).toISOString().slice(0, 7);
await db.exec('alter table rifas disable trigger all; delete from rifas'); await db.query(`insert into rifas(id,fecha,numeros) values ($1,$2,'{"b":"10"}')`, [M, M + '-28']);
await fondo([], { hasta: { b: mas(M, -2) }, publico: { rifa: { mes: M, monto: 774000 } } });
ok('sin entrar, nada', /permission denied/.test(await mi(0))); ok('sin decir quién es, nada', await mi(2) === null);
await como(2, "select soy_persona('b')"); let x = await mi(2); ok('sin confirmar: el acumulado, no lo que debe', x.bote === 774000 && x.faltan === null && x.mes === M);
ok('nadie se confirma solo', JSON.stringify(await como(2, 'update profiles set persona_ok = true where user_id = auth.uid() returning 1')) === '[]' && (await mi(2)).faltan === null);
ok('nadie lee quiénes juegan', (await como(2, 'select * from rifas_juegan')).length === 0 && (await como(1, 'select * from rifas_juegan')).length > 0 && /denied/.test(await como(0, 'select * from rifas_juegan')));
for (const f of ["rifa_faltan('b','2027-01','2027-01-29')", "rifa_quienes('2027-01','2027-01-29')", "rifa_anotar('2027-01','1234','2027-01-29')", 'rifa_al_dia()', "rifa_con_ganador('2027-01','{}')"]) ok('cerrada: ' + f, /permission denied/.test(await como(2, 'select ' + f)));
await como(1, "update profiles set persona_ok = true where persona_id = 'b'"); x = await mi(2); ok('confirmado: lo suyo', x.faltan.join() === ante);
await como(1, "update profiles set persona_id = null where persona_id = 'b'"); await como(3, "select soy_persona('b')"); ok('si lo toma otro correo, hay que confirmar otra vez', (await mi(3)).faltan === null && await mi(2) === null);
await db.query(`insert into rifas(id,fecha,sorteo) values ($1,$2,'{"numero":"0011","ganador":null}')`, [ante, ante + '-20']); await fondo([], { publico: { rifa: { mes: ante, monto: 500 } } }); ok('sin ganador, pasa al mes que sigue', (await mi(3)).bote === 500);
await db.query(`update rifas set sorteo = '{"numero":"0011","ganador":"a"}' where id = $1`, [ante]); ok('con ganador, no', (await mi(3)).bote === null);
await db.query(`update rifas set sorteo = null where id = $1`, [ante]); ok('sin resultado todavía, no', (await mi(3)).bote === null);
await db.exec('update fondo_prueba set datos = null'); x = await mi(3); ok('sin ahorro que leer, vacío', x.bote === null && x.faltan === null);
await db.exec('drop table fondo_prueba cascade'); x = await mi(3); ok('sin la tabla, igual responde', x && x.bote === null);
console.log(`rifa-base: ${si} bien, ${no} mal`); process.exit(no ? 1 : 0);
