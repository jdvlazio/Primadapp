// Prueba supabase/reloj.sql contra un Postgres de verdad en memoria. No está en npm test.
// Uso: node tests/reloj-base.mjs <carpeta node_modules con @electric-sql/pglite>
import { base, sembrar, ANA } from './reloj-apoyo.mjs';
const { db, como, enviar } = await base(process.argv[2]); await sembrar(db, '2027-01-23');
let si = 0, no = 0; const ok = (t, x, v) => { x ? si++ : (no++, console.log('FALLA', t, v ?? '')); };
const es = async (t, p, q) => { const r = await p; ok(t, r === q, r); }, hay = async w => +(await db.query('select count(*) c from consumos where ' + w)).rows[0].c;
const A = (id, persona = 'per0', producto = 'cc') => [{ id, persona, producto }];
await es('apuntar', enviar(ANA, 'alta', 'p1', A('n1')), 'ok'); await es('repetir no duplica', enviar(ANA, 'alta', 'p1', A('n1')), 'ya'); ok('quedó uno, con quién lo apuntó', await hay(`id='n1' and apuntado_por='${ANA}'`) === 1);
await es('persona que no está', enviar(ANA, 'alta', 'p1', A('n2', 'per9')), 'quitado'); await es('producto que no está', enviar(ANA, 'alta', 'p1', A('n2', 'per0', 'zz')), 'quitado'); await es('primada que no existe', enviar(ANA, 'alta', 'p9', A('n2')), 'quitado');
await es('quitar', enviar(ANA, 'baja', 'p1', [], ['n1']), 'ok'); await es('quitar dos veces', enviar(ANA, 'baja', 'p1', [], ['n1']), 'ya'); await es('quitar con otra primada no toca nada', enviar(ANA, 'baja', 'p9', [], ['e0']), 'ya'); ok('sigue', await hay(`id='e0'`) === 1);
const hora = (await db.query(`select created_at t from consumos where id='e0'`)).rows[0].t;
const mv = [...A('m0', 'per2', 'cc'), ...A('m1', 'per2', 'ag')];
await es('era de otro', enviar(ANA, 'mover', 'p1', mv, ['e0', 'e1']), 'ok'); ok('pasó entero', await hay(`persona_id='per2'`) === 2 && await hay(`persona_id='per0'`) === 0); ok('conserva la hora', +(await db.query(`select created_at t from consumos where id='m0'`)).rows[0].t === +hora);
await es('repetido', enviar(ANA, 'mover', 'p1', mv, ['e0', 'e1']), 'ya'); await es('a quien no está: nada cambia', enviar(ANA, 'mover', 'p1', A('m2', 'per9'), ['e2']), 'quitado'); ok('sigue donde estaba', await hay(`id='e2' and persona_id='per1'`) === 1);
await es('lo que otro ya quitó no reaparece', enviar(ANA, 'mover', 'p1', [...A('m3', 'per0', 'al'), ...A('m4', 'per0', 'cc')], ['e2', 'nada']), 'ok'); ok('solo pasó lo que había', await hay(`id='m3'`) === 1 && await hay(`id='m4'`) === 0);
await es('id con código: no entra', enviar(ANA, 'alta', 'p1', A('<b>')), 'ERROR 23514'); await es('mover con un id malo no deja nada a medias', enviar(ANA, 'mover', 'p1', [...A('m5', 'per1', 'cc'), ...A('<b>', 'per1', 'ag')], ['m0', 'm1']), 'ERROR 23514'); ok('todo o nada', await hay(`id in ('m0','m1')`) === 2 && await hay(`id='m5'`) === 0);
for (const [t, a] of [['tipo raro', ['x', 'p1']], ['alta vacía', ['alta', 'p1']], ['dos altas', ['alta', 'p1', [...A('a'), ...A('b')]]], ['mover desparejo', ['mover', 'p1', A('a'), ['m0', 'm1']]], ['tipo nulo', [null, 'p1']]]) await es(t, enviar(ANA, ...a), 'ERROR 22023');
ok('sin cuenta no entra', /42501/.test(await enviar(null, 'alta', 'p1', A('n3')))); ok('sin cuenta sí lee', (await como(null, 'select id from consumos')).length > 0);
await db.query(`update primadas set estado='cerrada' where id='p1'`);
await es('cerrada: apuntar', enviar(ANA, 'alta', 'p1', A('n4')), 'cerrada'); await es('cerrada: quitar', enviar(ANA, 'baja', 'p1', [], ['m0']), 'cerrada'); await es('cerrada: mover', enviar(ANA, 'mover', 'p1', A('m6', 'per1'), ['m0']), 'cerrada');
await es('cerrada, pero ya había entrado', enviar(ANA, 'mover', 'p1', mv, ['e0', 'e1']), 'ya'); await es('cerrada, pero ya se había quitado', enviar(ANA, 'baja', 'p1', [], ['n1']), 'ya'); ok('la cuenta cerrada no cambió', await hay(`persona_id='per2'`) === 2);
ok('el historial lo registra', +(await db.query(`select count(*) c from historial where tabla='consumos' and accion='borrado'`)).rows[0].c >= 4);
console.log(`Base del reloj: ${si} bien, ${no} fallas`); process.exit(no ? 1 : 0);
