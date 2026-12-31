// Prueba supabase/fondo_guardianes.sql contra un Postgres de verdad en memoria, con primadas al azar: la base y la app tienen que dar lo mismo.
// No toca la base real y no está en npm test. Uso: node tests/guardianes-base.mjs <carpeta node_modules con @electric-sql/pglite>
import { readFileSync } from 'fs'; import { pathToFileURL } from 'url'; import { resolve } from 'path'; import { createRequire } from 'module';
process.on('uncaughtException', e => { console.log('ERROR', e.message, e.where || '', e.stack); process.exit(1); });
const { PGlite } = await import(pathToFileURL(resolve(process.argv[2], '@electric-sql/pglite/dist/index.js')));
const sql = f => readFileSync(new URL('../supabase/' + f, import.meta.url), 'utf8'), db = new PGlite();
let si = 0, no = 0; const ok = (t, x, v) => { x ? si++ : (no++, console.log('FALLA', t, v === undefined ? '' : JSON.stringify(v))); };
const uid = n => `00000000-0000-0000-0000-00000000000${n}`;
await db.exec(`create role anon; create role authenticated; create schema auth; grant usage on schema auth to anon, authenticated;
 create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('app.uid', true), '')::uuid $$;
 create function is_admin() returns boolean language sql stable as $$ select auth.uid() = '${uid(1)}' $$;
 create table personas(id text primary key, nombre text); insert into personas select 'p' || g, 'P' || g from generate_series(1, 9) g;
 create table primadas(id text primary key, nombre text, mes_contable text, estado text, data jsonb);
 create table consumos(id text primary key, primada_id text, persona_id text, producto_id text, cantidad int default 1);`);
await db.exec(sql('fondo_prueba.sql')); await db.exec(sql('fondo_guardianes.sql')); await db.exec(sql('fondo_guardianes.sql')); ok('se puede correr dos veces', true);

// ---- La misma cuenta que la app, con 400 primadas al azar ----
const V = await (async () => { const vm = await import('vm'); const store = {}, c = { console, setTimeout, clearTimeout, localStorage: { getItem: k => store[k] || null, setItem: (k, v) => { store[k] = v; }, removeItem: k => { delete store[k]; } } }; c.window = c; vm.createContext(c);
  for (const f of ['config', 'util', 'emojis', 'store']) vm.runInContext(readFileSync(new URL(`../js/${f}.js`, import.meta.url), 'utf8') + `;try{window.${{ config: 'CONFIG', util: 'Util', emojis: 'Emojis', store: 'Store' }[f]}=${{ config: 'CONFIG', util: 'Util', emojis: 'Emojis', store: 'Store' }[f]}}catch(e){}`, c); return c; })();
let s = 7; const az = n => (s = (s * 1103515245 + 12345) % 2147483648, Math.floor(s / 65536) % n);
const S = V.Store.select, filas = [];
for (let k = 0; k < 400; k++) {
  const productos = Array.from({ length: az(5) }, (_, i) => ({ id: 'q' + i, nombre: 'Q' + i, costoNeto: az(9) * 700, precioVenta: az(9) * 900 }));
  const asis = ['p1', 'p2', 'p3', 'p4', 'p5', 'p6'].filter(() => az(3)).map((personaId, i) => ({ personaId, estadoEnEseMomento: az(3) ? 'ahorrador' : 'invitado', rol: i === 0 ? 'principal' : az(6) ? 'asistente' : 'organizador', coverExonerado: !az(5), pagado: true }));
  const cons = Array.from({ length: az(14) }, (_, i) => ({ id: `c${k}-${i}`, personaId: 'p' + (1 + az(8)), productoId: 'q' + az(6), cantidad: az(9) ? 1 : 3 }));
  const p = { id: 'k' + k, nombre: 'P', mesContable: `202${6 + az(2)}-0${1 + az(9)}`, estado: az(5) ? 'cerrada' : 'abierta', cover: { ahorrador: az(3) * 7500, invitado: az(3) * 5000 }, productos, asistencias: asis, consumos: cons }; filas.push(p);
  await db.query('insert into primadas values ($1,$2,$3,$4,$5)', [p.id, p.nombre, p.mesContable, p.estado, JSON.stringify({ cover: p.cover, productos, asistencias: asis, entrega: az(2) ? { fecha: '2027-03-01', monto: S.ganancia(p) } : az(2) ? { fecha: '2027-03-01', monto: 1 } : null })]);
  for (const c of cons) await db.query('insert into consumos values ($1,$2,$3,$4,$5)', [c.id, p.id, c.personaId, c.productoId, c.cantidad]);
}
const R = Object.fromEntries((await db.query('select * from primadas_reparto()')).rows.map(r => [r.id, r])); let mal = 0, neg = 0;
for (const p of filas) { const r = R[p.id]; if (p.estado !== 'cerrada') { if (r) mal++; continue; } const x = S.repartoPorPersona(p), g = S.ganancia(p); if (g < 0) neg++;
  if (!r || +r.monto !== g || +r.parte !== S.parteIgual(p) || r.personas.join() !== Object.keys(x).sort().join() || (r.entrega && !(g > 0))) { mal++; if (mal < 4) console.log(p.id, r, g, x); } }
ok('la base reparte igual que la app', mal === 0, mal); ok('hubo casos difíciles', neg > 0 && Object.keys(R).length > 250);

// ---- El cruce ----
const app = {}; for (const p of filas) if (p.estado === 'cerrada' && p.mesContable < '2027-01') { const x = S.repartoPorPersona(p); for (const k in x) app[k] = (app[k] || 0) + x[k]; }
const bien = () => ({ inicio: { mes: '2027-01' }, movs: [{ id: 'i1', tipo: 'inicial', fecha: '2026-12-28', monto: 900000, personaId: 'p1' }], historial: { 2026: Object.fromEntries(Object.keys(app).map(k => [k, { inversion: 10, primada: app[k], interes: 1, calendarios: 2, rifa: 3 }])) } });
const con = f => { const d = bien(); f(d); return d; }, prob = async d => (await db.query('select * from fondo_problemas($1)', [JSON.stringify(d)])).rows.map(r => r.que);
ok('todo cuadra: silencio', (await prob(bien())).length === 0, await prob(bien()));
let x = await prob(con(d => { d.historial[2026].p2.primada += 26660; })); ok('dice qué, de quién y cuánto', x.length === 1 && x[0].personaId === 'p2' && x[0].fondo - x[0].app === 26660 && x[0].anio === '2026', x);
x = await prob(con(d => { d.historial[2026].p9 = { primada: 26660 }; })); ok('a alguien que no estuvo (lo de febrero)', x.length === 1 && x[0].personaId === 'p9' && x[0].app === 0, x);
x = await prob(con(d => { delete d.historial[2026].p3; })); ok('a alguien le falta', x.length === 1 && x[0].personaId === 'p3' && x[0].fondo === 0, x);
ok('un año sin primadas en la app no se compara', (await prob(con(d => { d.historial[2025] = { p1: { primada: 5000 } }; }))).length === 0);
x = await prob(con(d => { d.publico = { recap: { 2026: { p1: [1, 10, app.p1 + 1, 1, 5] } } }; })); ok('lo que ve cada uno sale del historial', x.length === 1 && x[0].que === 'resumen');
ok('y si es igual, calla', (await prob(con(d => { d.publico = { recap: { 2026: { p1: [1, 10, app.p1, 1, 5] } } }; }))).length === 0);
for (const [t, m, por] of [['repetido', { id: 'i1', tipo: 'gasto', fecha: '2027-01-02', monto: 5 }, 'repetido'], ['primada a mano', { id: 'z', tipo: 'primada', fecha: '2027-01-02', monto: 5, partes: {} }, 'a-mano'], ['fecha', { id: 'z', tipo: 'gasto', fecha: '2027-13-02', monto: 5 }, 'fecha'], ['monto negativo', { id: 'z', tipo: 'gasto', fecha: '2027-01-02', monto: -5 }, 'monto'], ['monto con centavos', { id: 'z', tipo: 'gasto', fecha: '2027-01-02', monto: 5.5 }, 'monto'], ['monto texto', { id: 'z', tipo: 'gasto', fecha: '2027-01-02', monto: '5' }, 'monto'], ['persona', { id: 'z', tipo: 'aporte', fecha: '2027-01-02', monto: 5, personaId: 'nadie' }, 'persona'], ['sin origen', { id: 'z', tipo: 'pago', fecha: '2027-01-02', monto: 5, ref: 'nada' }, 'origen']]) { x = await prob(con(d => d.movs.push(m))); ok('movimiento: ' + t, x.length === 1 && x[0].por === por, x); }
await db.query("delete from primadas where mes_contable >= '2027'"); x = await prob(con(d => d.movs.push({ id: 'g', tipo: 'prestamo', fecha: '2027-01-02', monto: 900000, impuesto: 3600, deudor: 'X' }))); ok('salió más de lo que había', x.length === 1 && x[0].que === 'caja' && x[0].monto === -3600, x);
await db.query("insert into primadas values ('n1','N','2027-01','cerrada',$1)", [JSON.stringify({ cover: { ahorrador: 5000 }, productos: [], asistencias: [{ personaId: 'p1', rol: 'asistente', estadoEnEseMomento: 'ahorrador' }], entrega: { fecha: '2027-02-01', monto: 5000 } })]);
ok('una primada entregada cuenta en la caja', (await prob(con(d => d.movs.push({ id: 'g', tipo: 'prestamo', fecha: '2027-01-02', monto: 900000, impuesto: 3600, deudor: 'X' })))).length === 0);

// ---- Calendarios: los 2027 ganan en 2026, solo lo pagado entero; la base y la app dan lo mismo ----
const FS = await (async () => { const vm = await import('vm'), t = readFileSync(new URL('../fondo.html', import.meta.url), 'utf8'), c = { console, setTimeout, clearTimeout, Intl }; c.window = c; vm.createContext(c); vm.runInContext(readFileSync(new URL('../js/util.js', import.meta.url), 'utf8') + ';window.Util=Util', c);
  for (const s of t.split(/<script[^>]*>/).slice(1).map(x => x.split('</script>')[0])) if (/root\.(Fondo|Rifa|FondoStore) =/.test(s)) try { vm.runInContext(s, c); } catch (e) {} return c.FondoStore; })();
const gentes = ['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p9'].filter(k => app[k] != null); let malC = 0, conAlgo = 0; await db.exec('begin; delete from consumos; delete from primadas');   // sin primadas de por medio: así los 200 casos son rápidos
for (let k = 0; k < 200; k++) { const d = con(q => { Object.values(q.historial[2026]).forEach(v => { v.primada = 0; }); }), pedidos = {}; for (let i = 0; i < az(9); i++) { const pared = az(4), escritorio = az(3) + (pared ? 0 : 1), v = pared * 35000 + escritorio * 30000; pedidos[(az(5) ? '2027' : '2026') + '-f' + i] = { pared, escritorio, pago: az(3) ? { fecha: '2026-12-31', monto: az(4) ? v : v - 5000 } : null }; }
  d.calendarios = { familias: [{ id: 'f', nombre: 'F', gente: [] }], precios: { 2027: { pared: 35000, escritorio: 30000, costo: { pared: 27500, escritorio: 21200 }, reparte: gentes } }, pedidos }; d.personas = gentes.map(id => ({ id, nombre: id })); d.reglas = [{ desde: '2000-01', gasto: 4000, cuotaRifa: 6000, tasa: 2, base: 'saldo' }]; d.hoy = '2027-01-05';
  const st = FS.crear(d), P = st.select.paraTodos(), a = st.select.calendarios().deja, b = (await db.query('select * from fondo_calendarios($1)', [JSON.stringify(d)])).rows[0]; d.publico = { recap: P.recap }; if (a.ya > 0) conAlgo++;
  if ((b ? +b.gana : 0) !== a.ya || (b ? +b.parte : 0) !== a.parteYa || (b && b.anio !== '2026') || (await prob(d)).length || st.select.cuentas().diferencia !== 0) { if (malC++ < 3) console.log(k, a.ya, b, JSON.stringify([P.recap[2026], d.historial[2026].p1, st.select.gananciasDe("p1"), st.select.cuentas().repartos])); }
  if (a.parteYa) { d.publico.recap[2026][gentes[0]][4]++; if ((await prob(d)).length !== 1) malC++; } }
await db.exec('rollback'); ok('calendarios: la base y la app reparten igual, el fondo cuadra y un peso de más se nota', malC === 0 && conAlgo > 100, [malC, conAlgo]);
x = await prob(con(d => { d.calendarios = { pedidos: { '2027-a': { pared: 0, escritorio: 0, pago: { fecha: '2026-12-31', monto: 5 } }, '2027-b': { pared: -1, escritorio: 0, pago: null } } }; })); ok('un pedido imposible no entra', x.length === 2 && x.every(p => p.que === 'calendario'), x);

// ---- El candado ----
const pon = d => db.query('update fondo_prueba set datos = $1, rev = rev + 1 where id = 1', [JSON.stringify(d)]).then(() => 'si', e => e.message);
ok('entra lo que cuadra', await pon(bien()) === 'si'); const malo = con(d => { d.historial[2026].p2.primada += 26660; });
ok('desde el panel no entra lo que no cuadra', /no-cuadra: primada:2026:p2/.test(await pon(malo))); ok('y quedó lo de antes', (await db.query("select datos->'historial'->'2026'->'p2'->>'primada' v from fondo_prueba")).rows[0].v == app.p2);
ok('no se puede vaciar', /no-cuadra/.test(await db.query('update fondo_prueba set datos = null where id = 1').then(() => 'si', e => e.message)));
const como = async (n, q, p) => { await db.exec(`set role ${n ? 'authenticated' : 'anon'}; set app.uid='${n ? uid(n) : ''}'`); try { return Object.values((await db.query(q, p)).rows[0])[0]; } catch (e) { return e.message; } finally { await db.exec('reset role'); } };
const rev = async () => (await db.query('select rev from fondo_prueba')).rows[0].rev;
ok('desde la app tampoco', /no-cuadra/.test(await como(1, 'select fondo_prueba_guardar($1,$2)', [await rev(), JSON.stringify(malo)]))); ok('ni queda versión', (await db.query('select count(*)::int n from fondo_prueba_versiones')).rows[0].n === 0);
const antes = await rev(); ok('lo bueno sí, desde la app', await como(1, 'select fondo_prueba_guardar($1,$2)', [antes, JSON.stringify(con(d => d.movs.push({ id: 'a1', tipo: 'aporte', fecha: '2027-01-05', monto: 50000, personaId: 'p2' })))]) === antes + 1);
// Cambia una primada vieja: se avisa, pero el ahorro del mes se sigue guardando.
ok('el vigía dice bien', await como(0, 'select fondo_vigia()') === 'bien'); await db.query("update primadas set data = jsonb_set(data, '{cover}', '{\"ahorrador\": 99000, \"invitado\": 99000}') where id = (select r.id from primadas_reparto() r join primadas p on p.id = r.id where r.mes < '2027' and p.data->'asistencias' @> '[{\"rol\":\"asistente\",\"coverExonerado\":false}]' and cardinality(r.personas) > 0 limit 1)");
ok('el vigía lo nota, sin nombres ni cifras', await como(0, 'select fondo_vigia()') === 'revisar'); ok('un problema de antes no traba lo demás', await pon(con(d => d.movs.push({ id: 'a2', tipo: 'aporte', fecha: '2027-01-06', monto: 50000, personaId: 'p2' }))) === 'si');
ok('pero uno nuevo sí', /no-cuadra: mov/.test(await pon(con(d => d.movs.push({ id: 'a3', tipo: 'gasto', fecha: '2027-01-06', monto: -1 })))));
let c = await como(1, 'select fondo_cruce()'); ok('a quien administra le dice todo', Array.isArray(c.primadas) && c.primadas.length > 50 && c.problemas.length > 0 && c.problemas.every(p => p.que === 'primada'));
ok('a los demás nada', /solo admins/.test(await como(2, 'select fondo_cruce()')) && /permission denied/.test(await como(0, 'select fondo_cruce()'))); for (const f of ['primadas_reparto()', "fondo_problemas('{}')"]) ok('cerrada: ' + f, /permission denied/.test(await como(2, 'select ' + f)));
console.log(`guardianes-base: ${si} bien, ${no} mal`); process.exit(no ? 1 : 0);
