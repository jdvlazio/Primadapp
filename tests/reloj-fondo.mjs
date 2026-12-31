// Prueba la función reloj-fondo entera contra una nube de mentira con el Postgres y los guardianes de verdad. No toca la base real.
// Uso: node tests/reloj-fondo.mjs <node_modules con pglite>
import { base, sembrar, sembrarFondo, ANA } from './reloj-apoyo.mjs'; import { execFileSync } from 'child_process'; import { fileURLToPath } from 'url';
globalThis.Deno = { env: { get: k => k === 'SUPABASE_URL' ? 'http://n' : 'publica' } };
const { atender } = await import('../supabase/functions/reloj-fondo/index.ts');
let si = 0, no = 0; const ok = (t, x, v) => { if (x) si++; else { no++; console.log('FALLA', t, v === undefined ? '' : JSON.stringify(v).slice(0, 400)); } };
ok('es la misma cuenta que fondo.html', (() => { try { execFileSync(process.execPath, [fileURLToPath(new URL('../scripts/armar-reloj-fondo.js', import.meta.url)), '--revisar']); return true; } catch { return false; } })());
const { db, como } = await base(process.argv[2]), HOY = '2027-03-10', AHORA = () => Date.parse(HOY + 'T17:00:00Z'); await sembrar(db, HOY);
let antesDeGuardar = null, guardados = 0;
const pedir = async (url, o) => { const P = url.replace('http://n/rest/v1/', ''), uid = o.headers.Authorization === 'Bearer bueno' ? ANA : null, da = (x, s = 200) => new Response(JSON.stringify(x), { status: s });
  if (o.headers.Authorization === 'Bearer vencido') return da({ message: 'JWT expired' }, 401); const j = o.body ? JSON.parse(o.body) : null;
  try { if (P === 'rpc/is_admin') return da((await como(uid, 'select is_admin() r'))[0].r); if (P === 'rpc/fondo_cruce') return da((await como(uid, 'select fondo_cruce() r'))[0].r);
    if (P === 'rpc/fondo_prueba_guardar') { guardados++; if (antesDeGuardar) { const f = antesDeGuardar; antesDeGuardar = null; await f(); } return da((await como(uid, 'select fondo_prueba_guardar($1,$2) r', [j.p_rev, JSON.stringify(j.p_datos)]))[0].r); }
    const [t, q] = P.split('?'); return da(await como(uid, 'select ' + new URLSearchParams(q).get('select') + ' from ' + t)); } catch (e) { return da({ message: e.message }, 400); } };
const va = async (hacer, t = 'bueno') => { const r = await atender(new Request('http://x', { method: 'POST', headers: t ? { Authorization: 'Bearer ' + t } : {}, body: hacer ? JSON.stringify({ hacer }) : undefined }), pedir, AHORA); return Object.assign(await r.json(), { status: r.status }); };
const doc = async () => (await db.query('select rev, datos from fondo_prueba')).rows[0], ahorros = async () => (await doc()).datos.movs.filter(m => m.tipo === 'aporte');
const ahorro = (id, persona, monto, mes = '2027-03', x) => Object.assign({ que: 'ahorro', id, persona, monto, mes, fecha: HOY }, x);

// ---- Quién puede ----
await sembrarFondo(db, HOY, 'miembro'); let r = await va(); ok('quien no administra no ve nada', r.status === 200 && r.admin === false && Object.keys(r).length === 2, r);
r = await va(ahorro('rlj1', 'per0', 100000)); ok('ni puede anotar', r.admin === false && (await ahorros()).length === 0);
await sembrarFondo(db, HOY, 'editor'); ok('un editor tampoco', (await va()).admin === false);
ok('sin sesión', (await va(null, null)).status === 401); ok('sesión vencida', (await va(null, 'vencido')).status === 401);
await sembrarFondo(db, HOY);

// ---- Lo que se ve ----
r = await va(); ok('faltan los tres que ahorran, con el mes', r.admin && r.dice === 'marzo' && r.faltan.map(p => p.nombre).join() === 'Ana,Beto,Carmen' && r.faltan.every(p => p.mes === '2027-03' && p.dice === 'marzo'), r);
ok('lo de siempre', r.faltan[0].suele === 106000 && r.faltan[0].pone === 106000, r.faltan[0]); ok('si varía no se inventa, pero la cifra arranca cerca', r.faltan[1].suele === null && r.faltan[1].pone === 100000, r.faltan[1]); ok('sin historia arranca en cero', r.faltan[2].pone === 0);
ok('deben calendarios', r.deben.map(g => [g.nombre, g.que, g.monto].join()).join('|') === 'Ana,1 de pared,35000|Beto,1 de pared y 2 de escritorio,95000|Tía Rosa,1 de escritorio,30000', r.deben);
ok('no sale nada más', Object.keys(r).sort().join() === 'admin,anio,deben,dice,faltan,mes,status');

// ---- Anotar un ahorro ----
r = await va(ahorro('rlja', 'per0', 106000)); let l = await ahorros(); ok('queda anotado', r.quedo.ok === 'si' && l.length === 1 && l[0].id === 'rlja' && l[0].monto === 106000 && l[0].personaId === 'per0' && l[0].fecha === HOY, [r.quedo, l]); ok('y ya no falta', r.faltan.length === 2);
let g = guardados; r = await va(ahorro('rlja', 'per0', 106000)); ok('repetirlo no lo anota dos veces', r.quedo.ok === 'ya' && (await ahorros()).length === 1 && guardados === g);
r = await va(ahorro('rljb', 'per0', 106000)); ok('si ya entregó ese mes, avisa', r.quedo.no === 'ya-entrego' && (await ahorros()).length === 1);
ok('lo que ve cada quien queda al día', (await doc()).datos.publico.recap['2027'].per0[0] === 288000, (await doc()).datos.publico.recap);
ok('nadie es dueño de dos cuentas: la base no ve problemas', (await db.query('select fondo_vigia() v')).rows[0].v === 'bien', (await db.query('select fondo_vigia() v')).rows[0].v);
for (const [t, q] of [['sin id', { ...ahorro('rljz', 'per1', 5000), id: '' }], ['id raro', ahorro('rlj<b>', 'per1', 5000)], ['id que no es del reloj', ahorro('fm1', 'per1', 5000)], ['negativo', ahorro('rljz', 'per1', -5)], ['con decimales', ahorro('rljz', 'per1', 10.5)], ['texto', ahorro('rljz', 'per1', '5000')], ['desmedido', ahorro('rljz', 'per1', 9e9)], ['otra persona', ahorro('rljz', 'per9', 5000)], ['un invitado', ahorro('rljz', 'per3', 5000)], ['otra cosa', { que: 'borrar', id: 'rljz' }]]) { r = await va(q); ok('no acepta: ' + t, r.quedo && r.quedo.no, r); } ok('y nada de eso quedó', (await ahorros()).length === 1);
r = await va(ahorro('rljf', 'per1', 80000, '2027-03', { fecha: '2027-03-08' })); ok('sin señal: queda con el día en que se anotó', (await ahorros())[1].fecha === '2027-03-08');
r = await va({ que: 'deshacer', id: 'rlju1', de: 'rljf' }); ok('deshacer', r.quedo.ok === 'si' && (await ahorros()).length === 1 && r.faltan.length === 2); ok('deshacer dos veces no hace nada', (await va({ que: 'deshacer', id: 'rlju1', de: 'rljf' })).quedo.ok === 'ya');
r = await va(ahorro('rljg', 'per1', 80000, '2027-03', { fecha: '2030-01-01' })); ok('una fecha imposible se vuelve hoy', (await ahorros())[1].fecha === HOY); await va({ que: 'deshacer', id: 'rlju2', de: 'rljg' });

// ---- Otro teléfono guarda en medio ----
antesDeGuardar = () => db.query(`update fondo_prueba set rev = rev + 1, datos = jsonb_set(jsonb_set(datos, '{alias}', '{"x":"per0"}'), '{movs}', datos->'movs' || '[{"id":"tel1","tipo":"aporte","personaId":"per2","fecha":"2027-03-09","monto":50000}]')`);
r = await va(ahorro('rljm', 'per1', 90000)); l = await ahorros(); ok('se conserva lo del teléfono y entra lo del reloj', r.quedo.ok === 'si' && l.map(m => m.id).sort().join() === 'rlja,rljm,tel1' && (await doc()).datos.alias.x === 'per0', l.map(m => m.id));
await va({ que: 'deshacer', id: 'rlju3', de: 'rljm' });
antesDeGuardar = () => db.query(`update fondo_prueba set rev = rev + 1, datos = jsonb_set(datos, '{movs}', datos->'movs' || '[{"id":"tel2","tipo":"aporte","personaId":"per1","fecha":"2027-03-10","monto":90000}]')`);
r = await va(ahorro('rljn', 'per1', 90000)); ok('los dos anotan lo mismo a la vez: entra una sola vez', r.quedo.no === 'ya-entrego' && (await ahorros()).filter(m => m.personaId === 'per1').length === 1);

// ---- Meses atrasados ----
await sembrarFondo(db, HOY); await db.query(`update fondo_prueba set datos = jsonb_set(datos, '{inicio}', '{"mes":"2027-01","fecha":"2027-01-01"}')`); await db.query(`update fondo_prueba set datos = replace(datos::text, '"fecha": "2027-03-01"', '"fecha": "2027-01-01"')::jsonb`);
r = await va(); ok('primero el mes más viejo', r.faltan[0].mes === '2027-01' && r.faltan[0].dice === 'enero' && r.faltan[0].meses === 3, r.faltan[0]);
r = await va(ahorro('rljq', 'per0', 212000, '2027-01')); l = await ahorros(); ok('dos veces lo de siempre cubre dos meses, como en el teléfono', l.length === 2 && l.reduce((t, m) => t + m.monto, 0) === 212000 && l.map(m => m.mes).join() === '2027-01,2027-02' && r.faltan.find(p => p.id === 'per0').mes === '2027-03', l);
r = await va({ que: 'deshacer', id: 'rlju4', de: 'rljq' }); ok('deshacer quita la entrega entera', (await ahorros()).length === 0);

// ---- Calendarios ----
const cal = (id, quien, monto) => ({ que: 'calendario', id, pedido: '2028-' + quien, monto, fecha: HOY }), pago = async q => (await doc()).datos.calendarios.pedidos['2028-' + q].pago;
r = await va(cal('rljc1', 'tia', 30000)); ok('pagó', r.quedo.ok === 'si' && r.deben.length === 2 && (await pago('tia')).monto === 30000 && (await pago('tia')).fecha === HOY, r.quedo);
ok('repetirlo no cambia nada', (await va(cal('rljc1', 'tia', 30000))).quedo.ok === 'ya'); ok('otro toque sobre lo pago avisa', (await va(cal('rljc2', 'tia', 30000))).quedo.no === 'ya-pago');
r = await va(cal('rljc3', 'beto', 65000)); ok('si el pedido cambió, no lo da por pago', r.quedo.no === 'otro-valor' && (await pago('beto')) === null); ok('un pedido que no existe', (await va(cal('rljc4', 'nada', 1))).quedo.no === 'sin-pedido');
r = await va(cal('rljc5', 'beto', 95000)); const P = (await doc()).datos.publico.recap; ok('la ganancia de los calendarios le llega a cada uno', r.quedo.ok === 'si' && Object.values(P).some(y => y.per2 && y.per2[4] > 0), P); ok('la base sigue sin problemas', (await db.query('select fondo_vigia() v')).rows[0].v === 'bien');
ok('no se deshace el pago de otro toque', (await va({ que: 'deshacer', id: 'rlju5', de: 'rljc9', pedido: '2028-tia' })).quedo.ok === 'ya' && !!(await pago('tia')));
r = await va({ que: 'deshacer', id: 'rlju6', de: 'rljc1', pedido: '2028-tia' }); ok('deshacer un pago', r.quedo.ok === 'si' && (await pago('tia')) === null && r.deben.length === 2);

// ---- Cuando algo no está bien ----
const era = await doc(); await db.query(`update fondo_prueba set datos = datos - 'movs' where id = 1`).catch(() => {}); if (!(await doc()).datos.movs) { ok('datos dañados: no guarda', (await va(ahorro('rljx', 'per2', 50000))).status === 503); await db.query('update fondo_prueba set datos = $1', [JSON.stringify(era.datos)]).catch(() => {}); }
ok('un pedido que no se entiende', (await atender(new Request('http://x', { method: 'POST', headers: { Authorization: 'Bearer bueno' }, body: '{' }), pedir, AHORA)).status === 400); ok('GET', (await atender(new Request('http://x'), pedir)).status === 405);
await sembrarFondo(db, HOY); await db.query(`update fondo_prueba set datos = jsonb_set(datos, '{inicio}', '{"mes":"2027-04","fecha":"2027-04-01"}')`); r = await va(); ok('antes de empezar no se reciben ahorros; calendarios sí', r.faltan.length === 0 && r.deben.length === 3, r.faltan);
console.log(`Administración en el reloj: ${si} bien, ${no} fallas`); process.exit(no ? 1 : 0);
