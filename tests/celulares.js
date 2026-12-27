/* ============================================================
   VARIOS CELULARES Y SIN SEÑAL — cada celular corre los módulos reales contra una nube en memoria (tests/simulador.js).
   Cada caso nació de una falla encontrada el 23 dic 2026. Correr: node tests/celulares.js
   ============================================================ */
'use strict';
const { Mundo, EST, cp, difs, servidor } = require('./simulador.js');
let pass = 0, fail = 0;
const check = (n, ok, extra) => { ok ? pass++ : fail++; console.log((ok ? '  ✓ ' : '  ✗ ') + n + (ok ? '' : '  → ' + JSON.stringify(extra))); };
const P = 'p1';
async function mundo(o) {
  const m = new Mundo(o), a = m.cel('A', { admin: true }), b = m.cel('B', o && o.b); m.sembrar(cp(EST));
  await a.abrir(P); await b.abrir(P); return { m, a, b, nube: () => servidor(m).primadas.find(p => p.id === P) };
}
const S = m => m.cels[0].S;
const cuadra = (m, p) => S(m).recaudado(p) === S(m).costoNetoTotal(p) + S(m).ganancia(p);
// Lo que se debe por personas = lo que muestra la cuenta, y todos los celulares terminan igual a la nube.
async function cierre(n, x) { await x.m.correr(30000); const p = x.nube(); if (p) check(n + ': la cuenta cuadra', cuadra(x.m, p), S(x.m).recaudado(p)); const d = difs(x.m); check(n + ': todos ven lo mismo', !d.length, d); }

(async () => {
  let x, c;
  console.log('\nSesión que se vence con cambios por enviar');
  x = await mundo(); x.b.corte(); for (let i = 0; i < 20; i++) x.b.A.changeItem(P, 'beto', 'poker', 1);
  { const s = x.b.ses; let n = 0; x.b.falla = q => { if (q.op === 'insert' && ++n === 4) x.b.ses = null; return null; }; x.b.vuelve(); await x.m.correr(15000);
    check('no se bota nada: lo que falta sigue en cola', x.nube().consumos.length - 4 + x.b.api.queueState().pendientes === 20, [x.nube().consumos.length, x.b.api.queueState()]);
    check('no dice que la cuenta estaba cerrada', !x.b.avisos.length, x.b.avisos);
    x.b.falla = null; x.b.ses = s; x.b.api.flush(); await cierre('al entrar de nuevo', x); check('llegan las 20', x.nube().consumos.length === 24, x.nube().consumos.length); }

  console.log('\nLa cuenta cerrada no cambia por algo que llegó tarde');
  for (const [n, f] of [['un −1', b => b.A.changeItem(P, 'beto', 'poker', -1)], ['quitar a una persona', b => b.A.removeAsistencia(P, 'beto')], ['quitar un producto', b => b.A.removeProducto(P, 'poker')], ['un +1', b => b.A.changeItem(P, 'beto', 'poker', 1)]]) {
    x = await mundo(); x.b.corte(); f(x.b); await x.m.correr(8000); x.a.A.cerrarPrimada(P); await x.m.correr(2000);
    const antes = S(x.m).recaudado(x.nube()); x.b.vuelve(); await cierre(n, x);
    check(n + ': misma cuenta que al cerrar', S(x.m).recaudado(x.nube()) === antes && x.nube().consumos.length === 4, [antes, S(x.m).recaudado(x.nube())]);
    check(n + ': se avisa', x.b.avisos.length > 0, x.b.avisos);
  }
  x = await mundo(); x.b.corte(); x.b.A.setPagado(P, 'beto', true); await x.m.correr(8000); x.a.A.cerrarPrimada(P); await x.m.correr(2000); x.b.vuelve(); await cierre('un pago tarde', x);
  check('un pago sí entra en la cerrada', x.nube().asistencias.find(q => q.personaId === 'beto').pagado);

  // La nube recibió el consumo pero la respuesta se perdió: está guardado, no se puede decir que no quedó.
  x = await mundo(); x.b.falla = q => q.op === 'insert' ? 'perdida' : null; x.b.A.changeItem(P, 'beto', 'poker', 1); await x.m.correr(500); x.b.corte();
  check('el consumo sí llegó a la nube', x.nube().consumos.length === 5); x.b.falla = null; await x.m.correr(8000); x.a.A.cerrarPrimada(P); await x.m.correr(2000); x.b.vuelve(); await cierre('respuesta perdida y cuenta cerrada', x);
  check('lo que sí quedó no se anuncia como perdido', x.nube().consumos.length === 5 && !x.b.avisos.length, x.b.avisos);

  // Se perdió la respuesta, otro lo deshizo: el reintento no lo hace volver.
  x = await mundo(); x.b.falla = q => q.op === 'insert' ? 'perdida' : null; x.b.A.changeItem(P, 'beto', 'poker', 1); await x.m.correr(1000);
  { const nuevo = x.nube().consumos.find(k => !/^c\d$/.test(k.id)); x.a.A.quitarConsumo(P, nuevo.id); await x.m.correr(2000); x.b.falla = null; await cierre('deshecho por otro con el reintento pendiente', x);
    check('un consumo deshecho no vuelve solo', x.nube().consumos.length === 4, x.nube().consumos.length); }
  // Apuntado y deshecho sin señal: no hay nada que anunciar.
  x = await mundo(); x.b.corte(); x.b.A.changeItem(P, 'beto', 'poker', 1); { const l = x.b.p(P).consumos; x.b.A.quitarConsumo(P, l[l.length - 1].id); }
  await x.m.correr(8000); x.a.A.cerrarPrimada(P); await x.m.correr(2000); x.b.vuelve(); await cierre('apuntado y deshecho sin señal', x);
  check('no avisa de algo que la misma persona deshizo', !x.b.avisos.length, x.b.avisos);

  console.log('\nConsumos de alguien o algo que otro celular quitó');
  for (const [n, f] of [['persona quitada', a => a.A.removeAsistencia(P, 'beto')], ['producto quitado', a => a.A.removeProducto(P, 'poker')]]) {
    x = await mundo(); x.b.corte(); x.b.A.changeItem(P, 'beto', 'poker', 1); x.b.A.changeItem(P, 'beto', 'poker', 1); await x.m.correr(8000); f(x.a); await x.m.correr(2000); x.b.vuelve(); await cierre(n, x);
    c = x.nube(); check(n + ': no queda ningún consumo sin dueño', c.consumos.every(k => c.asistencias.some(q => q.personaId === k.personaId) && c.productos.some(q => q.id === k.productoId)), c.consumos);
    check(n + ': se avisa cuántos no quedaron', /2 consumos/.test(x.b.avisos.join()), x.b.avisos);
  }

  console.log('\nLa llave Bre-B es siempre la del anfitrión');
  x = await mundo(); x.b.corte(); x.b.A.setLlavePrimada(P, 'OTRA-DE-ANA'); await x.m.correr(6000); x.a.A.setRol(P, 'beto', 'principal'); await x.m.correr(2000); x.b.vuelve(); await cierre('llave vieja y anfitrión nuevo', x);
  check('el nuevo no queda con la llave de la anterior', x.nube().organizadorPrincipalId === 'beto' && !x.nube().pago.breB, x.nube().pago);
  x = await mundo(); x.b.corte(); x.b.A.setRol(P, 'beto', 'principal'); x.b.A.setRol(P, 'dani', 'principal'); await x.m.correr(6000); x.a.A.setRol(P, 'caro', 'principal'); await x.m.correr(2000); x.b.vuelve(); await cierre('dos cambios de anfitrión', x);
  check('queda uno solo y la llave es la suya', x.nube().asistencias.filter(q => q.rol === 'principal').length === 1 && x.nube().pago.breB === (EST.personas.find(q => q.id === x.nube().organizadorPrincipalId).breB), [x.nube().organizadorPrincipalId, x.nube().pago]);
  x = await mundo(); x.a.corte(); x.b.A.setBreBPersona('beto', 'LLAVE-BETO'); await x.m.correr(6000); x.a.A.renombrarPersona('beto', 'Beto P'); await x.m.correr(2000); x.a.vuelve(); await x.m.correr(30000);
  c = x.m.T.personas.get('beto'); check('renombrar a alguien no le borra la llave que puso otro', c.breb === 'LLAVE-BETO' && c.nombre === 'Beto P', c);
  x = await mundo(); x.a.A.renombrarPrimada(P, 'Primada ' + EST.personas.find(q => q.id === 'beto').nombre + ' + Zoe'); await x.m.correr(3000); x.a.A.renombrarPersona('beto', 'Betico'); await cierre('cambiar el nombre de alguien', x);
  check('el otro celular ve el nombre nuevo en la persona y en el título', x.b.S.persona('beto').nombre === 'Betico' && x.b.S.state().primadas.find(q => q.id === P).nombre === 'Primada Betico + Zoe', x.b.S.state().primadas.find(q => q.id === P).nombre);
  x = await mundo(); x.b.A.setEstadoPersona('beto', 'invitado'); await x.m.correr(3000);
  check('sin permiso, el cambio del directorio se rechaza y se avisa', x.m.T.personas.get('beto').estado === 'ahorrador' && x.b.avisos.length === 1, x.b.avisos);

  console.log('\nOtros');
  x = await mundo(); x.b.ses.admin = false; x.b.A.borrarPrimada(P); await x.m.correr(15000);
  check('quien no administra no puede eliminar: la primada vuelve sola y se le dice', !!x.nube() && !!x.b.p(P) && x.b.p(P).consumos.length === 4 && /quien administra/.test(x.b.avisos.join()), x.b.avisos);
  x.m.T.primadas.get(P).data.fecha = '2027-01-23'; Object.assign(x.m.T.primadas.get(P), { fecha: '2027-01-23', mes_contable: '2027-01' }); x.a.alDia(); x.b.alDia(); await x.m.correr(4000);
  x.a.corte(); x.a.A.setHora(P, '19:30'); x.a.A.setDireccion(P, 'Calle Inventada 1'); await x.m.correr(3000); x.a.vuelve(); await x.m.correr(15000);
  check('hora y dirección puestas sin señal llegan al otro celular', x.b.p(P).hora === '19:30' && x.b.S.direccionDe(x.b.p(P)) === 'Calle Inventada 1' && !JSON.stringify([...x.m.T.primadas.values()]).includes('Inventada'), [x.b.p(P).hora, x.b.S.state().lugares]);
  { const ses = x.b.ses; x.b.corte(); x.b.A.setDireccion(P, 'Otra Inventada'); await x.m.correr(2000); x.b.ses = null; x.b.vuelve(); x.b.alDia(); await x.m.correr(4000); check('sin sesión no hay dirección, ni en la copia del celular', !x.b.S.direccionDe(x.b.p(P)) && !String(x.b.disco.get('laPrimada')).includes('Inventada'), x.b.S.state().lugares); x.b.ses = ses; }
  x.b.alDia(); await x.m.correr(15000); x.a.alDia(); await x.m.correr(3000); x.a.A.setDireccion(P, ''); await x.m.correr(6000); check('borrarla la quita de la nube', x.m.T.lugares.size === 0 && !x.m.T.primadas.get(P).data.conLugar);
  x = await mundo(); { const g = [...x.m.T.consumos.values()], f = x.m.T.primadas.get(P); x.a.ses.admin = true; x.a.A.borrarPrimada(P); await x.m.correr(5000); const seFue = !x.b.p(P);
    x.m.T.primadas.set(P, f); g.forEach(c => x.m.T.consumos.set(c.id, c)); x.b.alDia({ sinConsumos: true }); await x.m.correr(5000); check('la recuperada llega a los demás con sus consumos', seFue && x.b.p(P) && x.b.p(P).consumos.length === 4, x.b.p(P) && x.b.p(P).consumos.length); }
  x = await mundo(); x.b.ses.admin = true; x.b.corte(); x.b.A.borrarPrimada(P); await x.m.correr(6000); x.a.A.changeItem(P, 'caro', 'ron', 1); await x.m.correr(2000); x.b.vuelve(); await cierre('borrar sin señal', x);
  check('si otro siguió apuntando, la primada no se borra y se avisa', !!x.nube() && x.nube().consumos.length === 5 && /no se eliminó/.test(x.b.avisos.join()), x.b.avisos);
  x = await mundo(); x.a.ses.admin = true; x.a.A.borrarPrimada(P); await x.m.correr(3000); check('borrar normal sigue borrando', !x.nube());
  x = await mundo(); x.b.corte(); x.b.A.addProducto(P, { nombre: 'Águila', emoji: '🍻', costoNeto: 1000, precioVenta: 2000 }); await x.m.correr(6000); x.a.A.addProducto(P, { nombre: 'Club', emoji: '🍻', costoNeto: 1000, precioVenta: 2000 }); await x.m.correr(2000); x.b.vuelve(); await cierre('mismo emoji a la vez', x);
  c = x.nube().productos.map(q => q.emoji); check('no se repite el emoji', c.length === 4 && new Set(c).size === 4, c);
  x = await mundo(); x.b.corte(); x.b.A.setIdProducto(P, 'poker', { emoji: '🍻' }); x.b.store.flushQuiet && x.b.store.flushQuiet(); await x.m.correr(6000); x.a.A.addProducto(P, { nombre: 'Club', emoji: '🍻', costoNeto: 1000, precioVenta: 2000 }); await x.m.correr(2000); x.b.vuelve(); await cierre('cambiar a un emoji que otro usó', x);
  c = x.nube().productos.map(q => q.emoji); check('tampoco se repite al cambiarlo', new Set(c).size === c.length, c);
  x = await mundo(); x.b.corte(); x.b.A.changeItem(P, 'beto', 'poker', 1); await x.m.correr(6000); x.a.ses.admin = true; x.a.A.borrarPrimada(P); await x.m.correr(2000); x.b.vuelve(); await x.m.correr(15000);
  check('si la primada ya no está, lo dice así', /ya no está/.test(x.b.avisos.join()), x.b.avisos);
  x = await mundo(); x.b.falla = q => q.op === 'select' ? '500' : null; x.b.matar(); await x.b.abrir(P); check('si falla la lectura, la app lo sabe', x.b.api.leyoNube() === false); x.b.falla = null; x.b.alDia(); await cierre('al volver a leer', x); check('y se entera al volver', x.b.api.leyoNube());
  x = await mundo(); x.b.falla = q => q.op === 'insert' ? 'cuelga' : null; x.b.A.changeItem(P, 'beto', 'ron', 1); await x.m.correr(5000); x.b.falla = null; await x.m.correr(60000); check('un pedido que nunca responde no traba la cola', x.nube().consumos.length === 5 && !x.b.api.queueState().pendientes, x.b.api.queueState());

  console.log('\nEl último pago cierra la cuenta, con lo que hay en la nube');
  const dia = async () => { const m = new Mundo({ hoy: '2026-12-20T12:00:00-05:00' }), a = m.cel('A', { admin: true }), b = m.cel('B'); m.sembrar(cp(EST)); await a.abrir(P); await b.abrir(P); return { m, a, b, nube: () => servidor(m).primadas[0] }; };
  x = await dia(); for (const i of ['beto', 'caro', 'dani']) x.b.A.setPagado(P, i, true); await x.m.correr(5000);
  check('se cierra en los dos', x.nube().estado === 'cerrada' && x.a.p(P).estado === 'cerrada' && !difs(x.m).length);
  x = await dia(); x.a.A.setPagado(P, 'beto', true); x.a.A.setPagado(P, 'caro', true); await x.m.correr(3000); x.b.corte(); x.a.A.setPagado(P, 'caro', false); await x.m.correr(3000);
  x.b.A.setPagado(P, 'dani', true); x.b.vuelve(); await x.m.correr(30000);
  check('un celular atrasado no cierra una cuenta con deuda, pero su pago entra', x.nube().estado === 'abierta' && x.nube().asistencias.find(q => q.personaId === 'dani').pagado && /todavía debe/.test(x.b.avisos.join()) && !difs(x.m).length, x.b.avisos);
  x = await dia(); for (const i of ['beto', 'caro', 'dani']) x.b.A.setPagado(P, i, true); await x.m.correr(3000); x.b.corte(); x.b.A.setPagado(P, 'dani', false, { reabrir: true }); x.b.vuelve(); await x.m.correr(20000);
  check('deshacerlo sin señal la deja abierta y debiendo', x.nube().estado === 'abierta' && !x.nube().asistencias.find(q => q.personaId === 'dani').pagado && !difs(x.m).length);
  x = await mundo(); x.b.corte(); x.a.A.setCover({ ahorrador: 30000 }); await x.m.correr(12 * 3600e3); for (const i of ['beto', 'caro', 'dani']) x.b.A.setPagado(P, i, true); x.b.vuelve(); await x.m.correr(40000);
  check('se cierra con el cover de la nube, no con el que recordaba', x.nube().estado === 'cerrada' && x.nube().cover.ahorrador === 30000 && !difs(x.m).length, x.nube().cover);

  console.log('\nAl azar: tres celulares, cortes de señal y todo a la vez');
  let malas = [];
  for (let sem = 1; sem <= 40; sem++) {   // desde la 26 es el día siguiente: ahí el último pago cierra sola la cuenta
    const m = new Mundo(sem > 25 ? { seed: sem, hoy: '2026-12-20T12:00:00-05:00' } : { seed: sem }), cs = ['A', 'B', 'C'].map(n => m.cel(n, { admin: n === 'A' })); m.sembrar(cp(EST)); for (const q of cs) await q.abrir(P);
    const el = v => v[Math.floor(m.r() * v.length)];
    for (let i = 0; i < 60; i++) {
      const q = el(cs), p = q.p(P), k = m.r(); if (!p) break; const a = el(p.asistencias), pr = el(p.productos);
      if (k < .45 && a && pr) q.A.changeItem(P, a.personaId, pr.id, m.r() < .75 ? 1 : -1);
      else if (k < .58 && a) q.A.setPagado(P, a.personaId, m.r() < .7);
      else if (k < .66) q.A.addAsistencia(P, el(EST.personas).id);
      else if (k < .72 && a && a.rol !== 'principal') q.A.removeAsistencia(P, a.personaId);
      else if (k < .77 && a) q.A.setRol(P, a.personaId, 'principal');
      else if (k < .80) q.A.addProducto(P, { nombre: 'Prod ' + i, costoNeto: 1000, precioVenta: 3000 });
      else if (k < .82 && pr && p.productos.length > 1) q.A.removeProducto(P, pr.id);
      else if (k < .84) q.A[p.estado === 'cerrada' ? 'reabrirPrimada' : 'cerrarPrimada'](P);
      else if (k < .92) q.red === 'ok' ? q.corte() : q.vuelve();
      await m.correr(m.r() * 6000);
    }
    cs.forEach(q => { if (q.red !== 'ok') q.vuelve(); }); await m.correr(60000);
    const p = servidor(m).primadas[0], d = difs(m); if (!cuadra(m, p)) d.push('no cuadra'); if (d.length) malas.push([sem, d]);
  }
  check('40 noches distintas terminan cuadradas y con todos viendo lo mismo', !malas.length, malas.slice(0, 4));
  console.log(`\nCELULARES: ${pass} pasaron, ${fail} fallaron`); process.exit(fail ? 1 : 0);
})();
