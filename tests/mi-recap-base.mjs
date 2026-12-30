// Prueba supabase/mi_recap.sql contra un Postgres de verdad en memoria, con cifras inventadas. No toca la base real y no está en npm test.
// Uso: node tests/mi-recap-base.mjs <carpeta node_modules con @electric-sql/pglite> [archivo con el "publico" a mirar]
import { readFileSync } from 'fs'; import { pathToFileURL } from 'url'; import { resolve } from 'path';
process.on('uncaughtException', e => { console.log('ERROR', e.message, e.where || ''); process.exit(1); });
const { PGlite } = await import(pathToFileURL(resolve(process.argv[2], '@electric-sql/pglite/dist/index.js')));
const db = new PGlite(), sql = readFileSync(new URL('../supabase/mi_recap.sql', import.meta.url), 'utf8'), uid = n => `00000000-0000-0000-0000-00000000000${n}`;
let si = 0, no = 0; const ok = (t, x) => { x ? si++ : (no++, console.log('FALLA', t)); };
await db.exec(`create role anon; create role authenticated; create schema auth; grant usage on schema auth to anon, authenticated;
 create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('app.uid', true), '')::uuid $$;
 create table profiles(user_id uuid primary key, persona_id text, persona_ok boolean not null default false); create table fondo_prueba(id int primary key, datos jsonb); revoke all on fondo_prueba, profiles from public, anon, authenticated;`);
await db.exec(sql); await db.exec(sql); ok('se puede correr dos veces', true);
const pon = r => db.query('insert into fondo_prueba values (1,$1) on conflict (id) do update set datos = $1', [JSON.stringify(r)]);
const mi = async n => { await db.exec(`set role ${n ? 'authenticated' : 'anon'}; set app.uid='${n ? uid(n) : ''}'`); try { return (await db.query('select public.mi_recap() r')).rows[0].r; } catch (e) { return e.message; } finally { await db.exec('reset role'); } };
for (const [n, p, k] of [[1, 'a', true], [2, 'b', false], [3, null, false], [4, 'z', true]]) await db.query('insert into profiles values ($1,$2,$3)', [uid(n), p, k]);
await pon({ movs: [{ secreto: 987654 }], publico: { rifa: { monto: 1 }, recap: { 2026: { a: [100, 10, 20, 0, 5], b: [300, 30, 0, 3, 0], c: [0, 7, 0, 0, 0] } } } });
ok('sin entrar, cerrada', /permission denied/.test(await mi(0))); ok('con el correo sin confirmar, nada', await mi(2) === null); ok('sin decir quién es, nada', await mi(3) === null);
let x = await mi(1); ok('el total del grupo', x['2026'].ahorrado === 400 && x['2026'].gano === 75); ok('quiénes ahorraron', x['2026'].personas.join() === 'a,b');
const y = x['2026'].yo; ok('lo propio y nada más', Object.keys(y).sort().join() === 'ahorrado,de,gano,id' && y.id === 'a' && y.gano === 35 && y.ahorrado === 100 && JSON.stringify(y.de) === '[10,20,0,5]');
const t = JSON.stringify(x); ok('ninguna cifra de otro ni de los movimientos', !/300|33|987654|secreto|monto/.test(t) && Object.keys(x['2026']).sort().join() === 'ahorrado,gano,personas,yo');
x = await mi(4); ok('confirmado que no ahorra: el total, sin lo suyo', x['2026'].ahorrado === 400 && x['2026'].yo === null);
for (const malo of [{ a: [1, 2] }, { a: 'x' }, { a: ['x', 0, 0, 0, 0] }, {}, 7, null, { a: [1.5, 0, 0, 0, 0] }]) { await pon({ publico: { recap: { 2026: { a: [5, 1, 0, 0, 0] }, 2027: malo } } }); x = await mi(1); ok('un año dañado no sale: ' + JSON.stringify(malo), x && x['2026'].ahorrado === 5 && !x['2027']); }
for (const d of [{}, { publico: null }, { publico: { recap: [1] } }, { publico: { recap: 'x' } }]) { await pon(d); ok('sin resumen, nada: ' + JSON.stringify(d), await mi(1) === null); }
await db.exec('delete from fondo_prueba'); ok('sin documento, nada', await mi(1) === null);
// Tu ahorro: lo propio y de nadie más
const S = { a: { tiene: 900, meses: [['2026-01', 100]], retiro: { 2026: 7 } }, b: { tiene: 555444, meses: [], retiro: {} } }, R = { 2026: { a: [100, 1, 0, 0, 0] } };
await pon({ publico: { recap: R, suyo: S } }); x = await mi(1); ok('lo suyo', JSON.stringify(x.mio) === JSON.stringify({ id: 'a', tiene: 900, meses: [['2026-01', 100]], retiro: { 2026: 7 } }) || (x.mio && x.mio.id === 'a' && x.mio.tiene === 900 && x.mio.retiro['2026'] === 7)); ok('nada de otro', !JSON.stringify(x).includes('555444'));
ok('sin confirmar, tampoco', await mi(2) === null); ok('sin entrar, tampoco', /permission denied/.test(await mi(0))); x = await mi(4); ok('quien no ahorra no recibe ahorro', x && !('mio' in x) && x['2026'].yo === null);
for (const m of [null, 7, 'x', [], {}, { tiene: 'x', meses: [], retiro: {} }, { tiene: 1, meses: {}, retiro: {} }, { tiene: 1, meses: [] }]) { await pon({ publico: { recap: R, suyo: { a: m } } }); x = await mi(1); ok('dañado no sale: ' + JSON.stringify(m), x && !('mio' in x) && x['2026'].ahorrado === 100); }
if (process.argv[3]) { await pon({ publico: JSON.parse(readFileSync(process.argv[3], 'utf8')) }); await db.query('update profiles set persona_id = $1 where user_id = $2', [process.argv[4], uid(1)]); console.log('SALE ' + JSON.stringify(await mi(1))); }
console.log(`mi-recap-base: ${si} bien, ${no} mal`); process.exit(no ? 1 : 0);
