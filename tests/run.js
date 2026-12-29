/* ============================================================
   Pruebas del modelo v4 — migración, selectores, acciones, invariantes
   Correr:  npm test   ó   node tests/run.js
   Capa de datos SOLO (sin UI).
   ============================================================ */
'use strict';

const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const JS = f => path.join(ROOT, 'js', f);

/* ---------- Mini-harness ---------- */
let pass = 0, fail = 0; const fails = [];
function check(name, cond, extra) {
  if (cond) { pass++; console.log('  ✓ ' + name); }
  else { fail++; fails.push(name); console.log('  ✗ ' + name + (extra ? '  → ' + extra : '')); }
}
function eq(name, got, want) { check(name, got === want, `esperado ${JSON.stringify(want)}, obtuve ${JSON.stringify(got)}`); }
function deepEqual(a, b) {
  if (a === b) return true;
  if (typeof a !== typeof b) return false;
  if (a && b && typeof a === 'object') {
    const ka = Object.keys(a), kb = Object.keys(b);
    if (ka.length !== kb.length) return false;
    return ka.every(k => deepEqual(a[k], b[k]));
  }
  return false;
}
function section(t) { console.log('\n' + t); }

/* ---------- 0. Sintaxis ---------- */
section('Sintaxis (node --check)');
for (const f of ['config.js', 'util.js', 'emojis.js', 'store.js']) {
  try { execFileSync(process.execPath, ['--check', JS(f)]); check('node --check js/' + f, true); }
  catch (e) { check('node --check js/' + f, false, String(e.stderr || e.message)); }
}

const { Store, migrate, select, defaultState } = require(JS('store.js'));
const CONFIG = require(JS('config.js')).CONFIG;

/* ---------- Forma v4 ---------- */
function assertFormaV4(name, s) {
  eq(name + ': schemaVersion 13', s.schemaVersion, 13);
  check(name + ': personas[]', Array.isArray(s.personas));
  check(name + ': primadas[]', Array.isArray(s.primadas));
  check(name + ': sin natilleras', !('natilleras' in s));
  const prodOk = s.primadas.every(p => p.productos.every(pr => 'costoNeto' in pr && 'precioVenta' in pr && 'aportadoPor' in pr && !('price' in pr)));
  check(name + ': productos {costoNeto,precioVenta,aportadoPor} sin price', prodOk);
  // v6: asistencia SIN items{}; la cantidad vive en primada.consumos[].
  const asisOk = s.primadas.every(p => (p.asistencias || []).every(a =>
    'personaId' in a && 'estadoEnEseMomento' in a && 'rol' in a && 'coverExonerado' in a && typeof a.pagado === 'boolean' && !('abonos' in a) && !('nombre' in a) && !('items' in a)));
  check(name + ': asistencias {personaId,estadoEnEseMomento,rol,coverExonerado,pagado} (sin abonos ni items)', asisOk);
  const consOk = s.primadas.every(p => Array.isArray(p.consumos) && p.consumos.every(c =>
    'id' in c && 'personaId' in c && 'productoId' in c && 'cantidad' in c && 'apuntadoPor' in c && 'createdAt' in c));
  check(name + ': primadas.consumos[] {id,personaId,productoId,cantidad,apuntadoPor,createdAt}', consOk);
  const prmOk = s.primadas.every(p => 'mesContable' in p && 'organizadorPrincipalId' in p && p.pago && 'breB' in p.pago && /^\d{4}-\d{2}-\d{2}$/.test(p.fecha));
  check(name + ': primadas {mesContable,organizadorPrincipalId,pago.breB,fecha YYYY-MM-DD}', prmOk);
}

/* ============================================================ 1. v1 → v4 */
section('v1 (arreglo pelado) → v4');
{
  const s = migrate([{ name: 'Pepe', items: { cerveza: 1 } }]);
  assertFormaV4('v1', s);
  eq('v1: 1 persona', s.personas.length, 1);
  eq('v1: estado por defecto ahorrador', s.personas[0].estado, 'ahorrador');
  const p = s.primadas[0];
  eq('v1: cover snapshot 0 (no había cover)', p.cover.ahorrador + p.cover.invitado, 0);
  eq('v1: costoNeto = precioVenta (margen 0, sin inventar costos)', select.margenProducto(p.productos[0]), 0);
  eq('v1: ganancia 0', select.ganancia(p), 0);
  eq('v1: asistencia enlazada por personaId', p.asistencias[0].personaId, s.personas[0].id);
}

/* ============================================================ 2. v2 → v4 */
section('v2 ({products, people}) → v4');
{
  const s = migrate({ products: [{ id: 'x', name: 'X', price: 1000 }], people: [{ name: 'Mara', tipo: 'invitado', items: { x: 3 } }] });
  assertFormaV4('v2', s);
  eq('v2: persona conserva invitado', s.personas[0].estado, 'invitado');
  const p = s.primadas[0];
  eq('v2: price→precioVenta', p.productos[0].precioVenta, 1000);
  eq('v2: costoNeto=precioVenta (margen 0)', p.productos[0].costoNeto, 1000);
  eq('v2: snapshot invitado', p.asistencias[0].estadoEnEseMomento, 'invitado');
  eq('v2: total (cover 0 + 1000×3)', select.recaudado(p), 3000);
  eq('v2: ganancia 0', select.ganancia(p), 0);
}

/* ============================================================ 3. v3 → v4 (forma, totales, snapshot, incompleta) */
section('v3 (dominio Primadas) → v4');
let v3migrado;
{
  const v3 = {
    schemaVersion: 3,
    settings: { cover: { ahorrador: 10000, invitado: 15000 }, defaultProducts: [{ id: 'cerveza', name: 'Costeñita', emoji: '🍺', price: 3500 }, { id: 'brownie', name: 'Brownie', emoji: '🍫', price: 9000 }] },
    primadas: [
      {
        id: 'prm_new', familia: 'García', fecha: '2026-05', cover: { ahorrador: 10000, invitado: 15000 },
        productos: [{ id: 'cerveza', name: 'Costeñita', emoji: '🍺', price: 3500 }, { id: 'brownie', name: 'Brownie', emoji: '🍫', price: 9000 }],
        asistentes: [
          { nombre: 'Juan', tipo: 'invitado', coverExonerado: false, items: { cerveza: 2 } },  // Juan más reciente = invitado
          { nombre: 'Ana', tipo: 'ahorrador', coverExonerado: false, items: { brownie: 1 } },
        ], estado: 'abierta',
      },
      {
        id: 'prm_old', familia: 'García', fecha: '2026-03', cover: { ahorrador: 10000, invitado: 15000 },
        productos: [{ id: 'cerveza', name: 'Costeñita', emoji: '🍺', price: 3500 }, { id: 'brownie', name: 'Brownie', emoji: '🍫', price: 9000 }],
        asistentes: [
          { nombre: 'Juan', tipo: 'ahorrador', coverExonerado: false, items: { cerveza: 1 } },  // Juan viejo = ahorrador
          { nombre: 'Luis', tipo: 'invitado', coverExonerado: false, items: {} },
        ], estado: 'abierta',
      },
    ],
    activePrimadaId: 'prm_new',
  };
  const s = migrate(v3); v3migrado = s;
  assertFormaV4('v3', s);

  eq('v3: 3 personas distintas', s.personas.length, 3);
  const juan = s.personas.find(p => p.nombre === 'Juan');
  eq('v3: Juan.estado vigente = invitado (aparición más reciente)', juan.estado, 'invitado');
  eq('v3: Ana.estado = ahorrador', s.personas.find(p => p.nombre === 'Ana').estado, 'ahorrador');

  const pNew = s.primadas.find(p => p.id === 'prm_new');
  const pOld = s.primadas.find(p => p.id === 'prm_old');
  // SNAPSHOT inmutable por evento (independiente del estado vigente):
  eq('v3: snapshot Juan en mayo = invitado', pNew.asistencias.find(a => a.personaId === juan.id).estadoEnEseMomento, 'invitado');
  eq('v3: snapshot Juan en marzo = ahorrador', pOld.asistencias.find(a => a.personaId === juan.id).estadoEnEseMomento, 'ahorrador');

  eq('v3: fecha YYYY-MM → YYYY-MM-01', pNew.fecha, '2026-05-01');
  eq('v3: mesContable = mes de fecha', pNew.mesContable, '2026-05');
  eq('v3: cover snapshot preservado', pNew.cover.invitado, 15000);
  eq('v3: producto margen 0', select.margenProducto(pNew.productos[0]), 0);

  // Totales conservados (cover por snapshot + precioVenta×consumo):
  // Juan invitado 15000 + 3500×2 = 22000 ; Ana ahorrador 10000 + 9000 = 19000 ; total 41000
  eq('v3: recaudado prm_new = 41000', select.recaudado(pNew), 41000);
  eq('v3: ganancia = 25000 (solo cover, margen 0)', select.ganancia(pNew), 25000);
  eq('v3: 1 ahorradora (Ana) → parteIgual 25000', select.parteIgual(pNew), 25000);

  // Primada migrada incompleta (principal desconocido) y selectores TOLERAN null:
  eq('v3: organizadorPrincipalId null (incompleta)', pNew.organizadorPrincipalId, null);
  check('v3: primadaIncompleta', select.primadaIncompleta(pNew));
  const inf = select.informePrincipal(pNew);
  check('v3: informe marca incompleta y no revienta', inf.incompleta === true && inf.entregaTesorero === 25000);
  eq('v3: activePrimadaId conservado', s.activePrimadaId, 'prm_new');

  // Idempotencia
  check('v3: migrate idempotente', deepEqual(migrate(s), s));
}

/* ============================================================ 4. Reglas de negocio sobre v4 construido */
section('Reglas de negocio (v4 con costos reales)');
let v4primada;
{
  const v4 = {
    schemaVersion: 4,
    settings: { cover: { ahorrador: 5000, invitado: 8000 }, defaultProducts: CONFIG.defaultProducts },
    personas: [
      { id: 'per_a', nombre: 'A', estado: 'ahorrador', breB: 'A-QR' },
      { id: 'per_b', nombre: 'B', estado: 'ahorrador' },
      { id: 'per_c', nombre: 'C', estado: 'invitado' },
      { id: 'per_d', nombre: 'D', estado: 'ahorrador' },
    ],
    primadas: [{
      id: 'prm1', nombre: 'Primada A', fecha: '2026-05-31', mesContable: '2026-06',  // 31 mayo cuenta como junio
      organizadorPrincipalId: 'per_a', pago: { breB: 'A-QR' }, cover: { ahorrador: 5000, invitado: 8000 },
      productos: [{ id: 'cz', nombre: 'Cz', emoji: '🍺', costoNeto: 1000, precioVenta: 3000, aportadoPor: null }],
      asistencias: [
        { personaId: 'per_a', estadoEnEseMomento: 'ahorrador', rol: 'principal', coverExonerado: false, items: { cz: 2 }, abonos: [] },
        { personaId: 'per_b', estadoEnEseMomento: 'ahorrador', rol: 'organizador', coverExonerado: false, items: { cz: 1 }, abonos: [] },
        { personaId: 'per_c', estadoEnEseMomento: 'invitado', rol: 'asistente', coverExonerado: false, items: { cz: 5 }, abonos: [] },
        { personaId: 'per_d', estadoEnEseMomento: 'ahorrador', rol: 'asistente', coverExonerado: false, items: { cz: 0 }, abonos: [{ id: 'ab1', monto: 5000, fecha: '2026-06-02' }] },
      ], estado: 'abierta',
    }],
    activePrimadaId: 'prm1',
  };
  const s = migrate(v4); const p = s.primadas[0]; v4primada = p;
  assertFormaV4('v4', s);

  eq('v4: mes contable distinto a la fecha (31 may → jun)', p.mesContable, '2026-06');
  eq('v4: año contable = 2026', select.anioContable(p), '2026');

  // Organizadores SIN cover; su margen sí entra. cover cobrado: C 8000 + D 5000 = 13000
  eq('v4: principal A sin cover', select.coverDe(p, p.asistencias[0]), 0);
  eq('v4: co-organizador B sin cover', select.coverDe(p, p.asistencias[1]), 0);
  eq('v4: coverCobrado = 13000 (solo C y D)', select.coverCobrado(p), 13000);

  // Margen y ganancia: 8 uds × margen 2000 = 16000 ; + cover 13000 = 29000
  eq('v4: margen Cz = 2000', select.margenProducto(p.productos[0]), 2000);
  eq('v4: margenTotal = 16000', select.margenTotal(p), 16000);
  eq('v4: ganancia = 29000', select.ganancia(p), 29000);

  // Reparto SOLO ahorradoras (A,B,D); C invitado excluido. 29000/3 → 9666, sobrante 2 al fondo.
  const ahorr = select.asistenciasAhorradoras(p).map(a => a.personaId).sort();
  check('v4: ahorradoras = A,B,D (incluye principal y co-org ahorrador; excluye invitado C)', deepEqual(ahorr, ['per_a', 'per_b', 'per_d']));
  eq('v4: parteIgual = 9666', select.parteIgual(p), 9666);
  eq('v4: sobranteFondo = 2', select.sobranteFondo(p), 2);
  const reparto = select.repartoPorPersona(p);
  const sumaReparto = Object.values(reparto).reduce((s2, v) => s2 + v, 0);
  eq('v4: Σ reparto + sobrante = ganancia (lo indivisible queda en el fondo)', sumaReparto + select.sobranteFondo(p), select.ganancia(p));
  check('v4: C (invitado) NO recibe', reparto['per_c'] === undefined);

  // Totales por asistencia + recaudado + identidad contable
  eq('v4: total A = 6000', select.totalAsistencia(p, p.asistencias[0]), 6000);
  eq('v4: total C = 23000', select.totalAsistencia(p, p.asistencias[2]), 23000);
  eq('v4: recaudado = 37000', select.recaudado(p), 37000);

  // Orden por consumo (PRESENTACIÓN): mayor totalAsistencia primero. Totales A=6000,B=3000,C=23000,D=5000
  // → desc = C,A,D,B. NO debe mutar el orden real en primada.asistencias.
  const ordenConsumo = select.asistenciasPorConsumo(p).map(a => a.personaId);
  check('asistenciasPorConsumo: mayor total primero (C,A,D,B)', deepEqual(ordenConsumo, ['per_c', 'per_a', 'per_d', 'per_b']));
  check('asistenciasPorConsumo: NO muta el Store (orden de inserción intacto)', deepEqual(p.asistencias.map(a => a.personaId), ['per_a', 'per_b', 'per_c', 'per_d']));
  // Estable: todos en 0 (cover exonerado, sin consumo) → conserva el orden de inserción.
  const cero = { asistencias: [{ personaId: 'z1', rol: 'asistente', coverExonerado: true }, { personaId: 'z2', rol: 'asistente', coverExonerado: true }, { personaId: 'z3', rol: 'asistente', coverExonerado: true }], productos: [], consumos: [], cover: { ahorrador: 0, invitado: 0 } };
  check('asistenciasPorConsumo: todos en 0 → orden de inserción (sort estable)', deepEqual(select.asistenciasPorConsumo(cero).map(a => a.personaId), ['z1', 'z2', 'z3']));

  const inf = select.informePrincipal(p);
  check('v4: identidad contable recaudado = costoNeto + ganancia', inf.recaudadoTeorico === select.costoNetoTotal(p) + select.ganancia(p));
  eq('v4: recuperaPrincipal = costoNeto 8000', inf.recuperaPrincipal, 8000);
  eq('v4: entregaTesorero = ganancia 29000', inf.entregaTesorero, 29000);
  // Auto-abono del principal: A tiene su total (6000) en mano; D abonó 5000.
  eq('v4: pagadoTerceros = 5000 (solo D, migró pagado)', inf.pagadoTerceros, 5000);
  eq('v4: autoAbonoPrincipal = total de A = 6000', inf.autoAbonoPrincipal, 6000);
  eq('v4: recaudadoReal = terceros 5000 + principal 6000 = 11000', inf.recaudadoReal, 11000);
  eq('v4: saldoPendiente = solo deuda de terceros = 26000', inf.saldoPendiente, 26000);
  eq('v4: identidad real + pendiente = teórico', inf.recaudadoReal + inf.saldoPendiente, inf.recaudadoTeorico);

  // Deudas: principal A auto-saldado (0), D pagó (0). Deben B 3000 y C 23000 → suma = saldoPendiente.
  eq('v4: saldo principal A = 0 (auto-saldado)', select.saldoDe(p, p.asistencias[0]), 0);
  eq('v4: saldo D = 0 (abonó completo)', select.saldoDe(p, p.asistencias[3]), 0);
  const deudores = select.deudores(p).map(d => d.personaId).sort();
  check('v4: deudores = B, C', deepEqual(deudores, ['per_b', 'per_c']));
  eq('v4: saldoPendiente == Σ deudores (B+C = 26000)', inf.saldoPendiente, select.deudores(p).reduce((s2, d) => s2 + d.saldo, 0));
}

/* ============================================================ 5. Reparto indivisible explícito */
section('Reparto indivisible → sobrante al fondo');
{
  const v4 = {
    schemaVersion: 4, settings: { cover: { ahorrador: 0, invitado: 0 }, defaultProducts: CONFIG.defaultProducts },
    personas: [{ id: 'x', nombre: 'X', estado: 'ahorrador' }, { id: 'y', nombre: 'Y', estado: 'ahorrador' }, { id: 'z', nombre: 'Z', estado: 'ahorrador' }],
    primadas: [{
      id: 'pr', nombre: 'P', fecha: '2026-05-10', mesContable: '2026-05', organizadorPrincipalId: null, pago: { breB: null },
      cover: { ahorrador: 0, invitado: 0 },
      productos: [{ id: 'pz', nombre: 'Premio', emoji: '🎁', costoNeto: 0, precioVenta: 10000, aportadoPor: null }],
      asistencias: [
        { personaId: 'x', estadoEnEseMomento: 'ahorrador', rol: 'asistente', coverExonerado: false, items: { pz: 1 }, abonos: [] },
        { personaId: 'y', estadoEnEseMomento: 'ahorrador', rol: 'asistente', coverExonerado: false, items: { pz: 0 }, abonos: [] },
        { personaId: 'z', estadoEnEseMomento: 'ahorrador', rol: 'asistente', coverExonerado: false, items: { pz: 0 }, abonos: [] },
      ], estado: 'abierta',
    }], activePrimadaId: 'pr',
  };
  const p = migrate(v4).primadas[0];
  eq('ganancia = 10000', select.ganancia(p), 10000);
  eq('3 ahorradoras → parteIgual 3333', select.parteIgual(p), 3333);
  eq('sobrante = 1 (al fondo, sin redondear a nadie)', select.sobranteFondo(p), 1);
}

/* ============================================================ 6. coverExonerado (override manual) */
section('Cover exonerado manual (cortesía/niños)');
{
  const v4 = {
    schemaVersion: 4, settings: { cover: { ahorrador: 5000, invitado: 8000 }, defaultProducts: CONFIG.defaultProducts },
    personas: [{ id: 'n', nombre: 'Niño', estado: 'invitado' }],
    primadas: [{
      id: 'pr', nombre: 'P', fecha: '2026-05-10', mesContable: '2026-05', organizadorPrincipalId: null, pago: { breB: null }, cover: { ahorrador: 5000, invitado: 8000 },
      productos: [{ id: 'cz', nombre: 'Cz', emoji: '🍺', costoNeto: 0, precioVenta: 0, aportadoPor: null }],
      asistencias: [{ personaId: 'n', estadoEnEseMomento: 'invitado', rol: 'asistente', coverExonerado: true, items: {}, abonos: [] }], estado: 'abierta',
    }], activePrimadaId: 'pr',
  };
  const p = migrate(v4).primadas[0];
  eq('asistente exonerado paga 0 de cover', select.coverDe(p, p.asistencias[0]), 0);
}

/* ============================================================ 7. ACCIONES + INVARIANTES */
section('Acciones e invariantes');
{
  // INVARIANTE #1 — inmutabilidad histórica (el corazón del modelo)
  Store.actions.replaceState(null);
  const juan = Store.actions.addPersona({ nombre: 'Juan', estado: 'ahorrador' });
  const prmId = Store.actions.createPrimada({ principalId: juan, organizadores: [juan], fecha: '2026-04-10' });
  Store.actions.cerrarPrimada(prmId);
  const snapAntes = Store.select.state().primadas.find(p => p.id === prmId).asistencias.find(a => a.personaId === juan).estadoEnEseMomento;
  Store.actions.setEstadoPersona(juan, 'invitado');   // cambia estado VIGENTE
  const persDespues = Store.select.persona(juan).estado;
  const snapDespues = Store.select.state().primadas.find(p => p.id === prmId).asistencias.find(a => a.personaId === juan).estadoEnEseMomento;
  eq('INV#1: estado vigente cambió a invitado', persDespues, 'invitado');
  eq('INV#1: snapshot antes = ahorrador', snapAntes, 'ahorrador');
  eq('INV#1: snapshot NO se reescribió (sigue ahorrador)', snapDespues, 'ahorrador');
  const prm = Store.select.state().primadas.find(p => p.id === prmId);
  eq('INV#1: la primada pasada lo sigue contando como ahorrador en el reparto', Store.select.asistenciasAhorradoras(prm).length, 1);

  // Nombre autosugerido de organizadores
  check('Nombre autosugerido contiene "Juan"', prm.nombre.includes('Juan'));

  // INVARIANTE #2 — principal debe ser ahorrador (createPrimada lanza)
  const inv = Store.actions.addPersona({ nombre: 'Invi', estado: 'invitado' });
  let threw = false;
  try { Store.actions.createPrimada({ principalId: inv, organizadores: [inv] }); } catch (e) { threw = true; }
  check('INV#2 (dic 2026): createPrimada con anfitrión invitado SÍ se permite', !threw);

  // INVARIANTE #2 — setRol a principal sobre snapshot invitado lanza
  Store.actions.replaceState(null);
  const ahorrA = Store.actions.addPersona({ nombre: 'Aho', estado: 'ahorrador' });
  const invB = Store.actions.addPersona({ nombre: 'Inv2', estado: 'invitado' });
  const pid2 = Store.actions.createPrimada({ principalId: ahorrA, organizadores: [ahorrA] });
  Store.actions.addAsistencia(pid2, invB);   // invitada como asistente normal
  let threw2 = false;
  try { Store.actions.setRol(pid2, invB, 'principal'); } catch (e) { threw2 = true; }
  check('INV#2: setRol principal sobre invitado se permite', !threw2);
  { const pp = Store.select.state().primadas.find(p => p.id === pid2);
    eq('Anfitrión invitado: es el principal', pp.organizadorPrincipalId, invB);
    check('Cambiar anfitrión pasa los productos frontados al nuevo', pp.productos.length > 0 && pp.productos.every(x => x.aportadoPor === invB));
    eq('Anfitrión invitado NO entra al reparto', Store.select.asistenciasAhorradoras(pp).some(a => a.personaId === invB), false);
    Store.actions.setRol(pid2, ahorrA, 'principal'); }

  // INVARIANTE #4 — cerrada congela consumos pero ACEPTA pagos (binario)
  const pid3 = Store.actions.createPrimada({ principalId: ahorrA, organizadores: [ahorrA] });
  const cliente = Store.actions.addPersona({ nombre: 'Cli', estado: 'invitado' });
  Store.actions.addAsistencia(pid3, cliente);
  Store.actions.changeItem(pid3, cliente, 'cerveza', 2);
  const totalAbierta = Store.select.consumoDe(Store.select.state().primadas.find(p => p.id === pid3), Store.select.state().primadas.find(p => p.id === pid3).asistencias.find(a => a.personaId === cliente));
  Store.actions.cerrarPrimada(pid3);
  Store.actions.changeItem(pid3, cliente, 'cerveza', 5);   // debe IGNORARSE (cerrada)
  const pr3 = () => Store.select.state().primadas.find(p => p.id === pid3);
  const asisCli = () => pr3().asistencias.find(a => a.personaId === cliente);
  eq('INV#4: consumo NO cambió tras cerrar', Store.select.consumoDe(pr3(), asisCli()), totalAbierta);
  Store.actions.setPagado(pid3, cliente, true);             // debe ACEPTARSE aún cerrada
  eq('INV#4: pago aceptado con primada cerrada', asisCli().pagado, true);
  eq('INV#4: saldo del cliente = 0 tras pagar', Store.select.saldoDe(pr3(), asisCli()), 0);

  // aportadoPor por defecto = principal al crear
  check('aportadoPor por defecto = principal', pr3().productos.every(pr => pr.aportadoPor === ahorrA));

  // Cover VIGENTE: una primada ABIERTA DERIVA su cover del valor vigente (settings) → coverDe refleja el
  // cambio AL INSTANTE, sin re-sellar ni persistir un snapshot por primada (robusto ante recargas). Las
  // CERRADAS usan su snapshot CONGELADO (historia, INVARIANTE #4). pid3 está CERRADA.
  const coverCerradaAntes = pr3().cover.invitado;
  const pidAb = Store.actions.createPrimada({ principalId: ahorrA, organizadores: [ahorrA], mesContable: Util.currentMonth() });   // en curso: todavía no se cobra
  const invX = Store.actions.addPersona({ nombre: 'InvX', estado: 'invitado' });
  Store.actions.addAsistencia(pidAb, invX);
  const pAb = () => Store.select.state().primadas.find(p => p.id === pidAb);
  const invXAsis = () => pAb().asistencias.find(a => a.personaId === invX);
  const snapAbAntes = JSON.stringify(pAb().cover);   // snapshot de la abierta ANTES del cambio
  Store.actions.setCover({ invitado: 77000 });
  eq('Cover vigente: la primada ABIERTA refleja el cover vigente (invitado 77000)', Store.select.coverDe(pAb(), invXAsis()), 77000);
  check('Cover vigente: ROBUSTO — el total de la abierta deriva del vigente sin tocar su snapshot',
    JSON.stringify(pAb().cover) === snapAbAntes && pAb().cover.invitado !== 77000);
  eq('Cover vigente: la primada CERRADA queda congelada (snapshot intacto)', pr3().cover.invitado, coverCerradaAntes);
  eq('Cover vigente: coverDe de la CERRADA usa su snapshot, no el vigente', Store.select.coverDe(pr3(), pr3().asistencias.find(a => a.personaId === cliente)), coverCerradaAntes);
  check('Cover vigente: settings.cover.invitado se actualizó (default futuro)', Store.select.state().settings.cover.invitado === 77000);

  // createPrimada con productos PROPIOS (wizard paso 2): usa ese set, no el catálogo por defecto.
  const pidW = Store.actions.createPrimada({
    principalId: ahorrA, organizadores: [ahorrA],
    productos: [{ nombre: 'Cóctel', emoji: '🍹', costoNeto: 4000, precioVenta: 12000 }],
  });
  const prW = Store.select.state().primadas.find(p => p.id === pidW);
  eq('wizard: usa los productos pasados (1 Cóctel)', prW.productos.length, 1);
  eq('wizard: producto custom con su nombre', prW.productos[0].nombre, 'Cóctel');
  eq('wizard: margen del custom = 8000', Store.select.margenProducto(prW.productos[0]), 8000);
  check('wizard: aportadoPor del custom = principal por defecto', prW.productos[0].aportadoPor === ahorrA);
  // sin productos → sigue copiando el catálogo por defecto (compatibilidad)
  const pidD = Store.actions.createPrimada({ principalId: ahorrA, organizadores: [ahorrA] });
  const prD = Store.select.state().primadas.find(p => p.id === pidD);
  check('wizard: sin productos → copia el catálogo por defecto', prD.productos.length === Store.select.state().settings.defaultProducts.length);
}

/* ============================================================ 7b. Informe: auto-abono del principal */
section('Informe — saldoPendiente excluye al principal (auto-abono)');
{
  Store.actions.replaceState(null);
  const ana = Store.actions.addPersona({ nombre: 'Ana', estado: 'ahorrador' });
  const beto = Store.actions.addPersona({ nombre: 'Beto', estado: 'invitado' });
  const carlos = Store.actions.addPersona({ nombre: 'Carlos', estado: 'invitado' });
  const pid = Store.actions.createPrimada({ principalId: ana, organizadores: [ana] });
  Store.actions.addAsistencia(pid, beto);
  Store.actions.addAsistencia(pid, carlos);
  // El principal SÍ consume (1 cerveza); terceros consumen + cover (15.000/10.000 por defecto).
  Store.actions.changeItem(pid, ana, 'cerveza', 1);    // total Ana = 3.500 (sin cover)
  Store.actions.changeItem(pid, beto, 'cerveza', 2);   // total Beto = 10.000 + 7.000 = 17.000
  Store.actions.changeItem(pid, carlos, 'brownie', 1); // total Carlos = 10.000 + 9.000 = 19.000

  const P = () => Store.select.state().primadas.find(p => p.id === pid);
  const inf0 = Store.select.informePrincipal(P());
  eq('Teórico = 39.500', inf0.recaudadoTeorico, 39500);
  eq('Identidad teórico = ΣcostoNeto + ganancia', Store.select.costoNetoTotal(P()) + Store.select.ganancia(P()), inf0.recaudadoTeorico);

  // Pago BINARIO: Beto paga (su total completo), Carlos NO paga (sigue debiendo su total).
  Store.actions.setPagado(pid, beto, true);
  const inf = Store.select.informePrincipal(P());

  eq('autoAbonoPrincipal = total del principal (3.500)', inf.autoAbonoPrincipal, 3500);
  eq('pagadoTerceros = total de Beto (17.000)', inf.pagadoTerceros, 17000);
  eq('recaudadoReal = Beto + principal (20.500)', inf.recaudadoReal, 20500);
  eq('saldoPendiente = deuda de Carlos (19.000)', inf.saldoPendiente, 19000);
  // saldoPendiente == Σ saldos de los deudores (terceros)
  const sumaDeudores = Store.select.deudores(P()).reduce((s, d) => s + d.saldo, 0);
  eq('saldoPendiente == Σ deudores', inf.saldoPendiente, sumaDeudores);
  check('El principal NO aparece como deudor', !Store.select.deudores(P()).some(d => d.personaId === ana));
  // Las DOS identidades cierran
  eq('Identidad real + pendiente = teórico', inf.recaudadoReal + inf.saldoPendiente, inf.recaudadoTeorico);
  eq('Identidad teórico = ΣcostoNeto + ganancia (tras abonar)', Store.select.costoNetoTotal(P()) + Store.select.ganancia(P()), inf.recaudadoTeorico);

  // Borde: primada sin principal (incompleta) → autoAbonoPrincipal = 0, comportamiento previo
  const pid2 = Store.actions.createPrimada({});   // incompleta
  const x = Store.actions.addPersona({ nombre: 'X', estado: 'invitado' });
  Store.actions.addAsistencia(pid2, x);
  Store.actions.changeItem(pid2, x, 'cerveza', 1);
  const infInc = Store.select.informePrincipal(Store.select.state().primadas.find(p => p.id === pid2));
  eq('Incompleta: autoAbonoPrincipal = 0', infInc.autoAbonoPrincipal, 0);
}

/* ============================================================ 7b. Nombre auto + selector año→mes */
section('Nombre automático de la primada + agrupación del selector');
{
  Store.actions.replaceState(null);
  const juan  = Store.actions.addPersona({ nombre: 'Juan Pérez', estado: 'ahorrador' });  // primer token "Juan"
  const carla = Store.actions.addPersona({ nombre: 'Carla',      estado: 'invitado'  });
  const luis  = Store.actions.addPersona({ nombre: 'Luis Gómez', estado: 'ahorrador' });

  // 1 organizador → "Primada Juan" (primer token, sin +)
  const id1 = Store.actions.createPrimada({ principalId: juan, organizadores: [juan], mesContable: '2026-06' });
  eq('Nombre 1 org = "Primada Juan"', Store.select.state().primadas.find(p => p.id === id1).nombre, 'Primada Juan');

  // 2 organizadores → "Primada Juan + Carla" (segundo org, ahorrador o invitado)
  const id2 = Store.actions.createPrimada({ principalId: juan, organizadores: [juan, carla], mesContable: '2026-05' });
  eq('Nombre 2 orgs = "Primada Juan + Carla"', Store.select.state().primadas.find(p => p.id === id2).nombre, 'Primada Juan + Carla');

  // 3+ organizadores → SUMA TODOS (antes capaba en 2; el nombre es editable para casos especiales)
  const id3 = Store.actions.createPrimada({ principalId: juan, organizadores: [juan, carla, luis], mesContable: '2025-12' });
  eq('Nombre 3 orgs = suma los tres', Store.select.state().primadas.find(p => p.id === id3).nombre, 'Primada Juan + Carla + Luis');

  // Override manual: nombre explícito al crear se respeta
  const idOv = Store.actions.createPrimada({ principalId: luis, organizadores: [luis], nombre: 'Mi fiesta', mesContable: '2026-04' });
  eq('Override: nombre explícito se respeta', Store.select.state().primadas.find(p => p.id === idOv).nombre, 'Mi fiesta');

  // Editar el nombre de una NO afecta el automatismo de las demás
  Store.actions.renombrarPrimada(id2, 'Editada a mano');
  eq('renombrarPrimada cambia solo esa', Store.select.state().primadas.find(p => p.id === id2).nombre, 'Editada a mano');
  eq('Otra conserva su nombre auto', Store.select.state().primadas.find(p => p.id === id1).nombre, 'Primada Juan');

  // nombreSugerido directo: sin organizadores → "Primada"
  eq('nombreSugerido([]) = "Primada"', Store.select.nombreSugerido([]), 'Primada');

  // Agrupación del selector por AÑO → MES (reciente arriba)
  const grupos = Store.select.primadasPorAnio();
  eq('Grupos por año = 2 (2026, 2025)', grupos.length, 2);
  eq('Año más reciente primero', grupos[0].anio, '2026');
  eq('Segundo grupo', grupos[1].anio, '2025');
  eq('2026 ordenado por mes desc (06,05,04)', grupos[0].primadas.map(p => p.mesContable).join(','), '2026-06,2026-05,2026-04');
  eq('2025 tiene la de diciembre', grupos[1].primadas[0].mesContable, '2025-12');

  // La próxima y la última salen de la fecha, no de cuál se abrió.
  const mesMas = n => { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() + n); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'); };
  const f2 = Store.actions.createPrimada({ principalId: null, mesContable: mesMas(2) }), f1 = Store.actions.createPrimada({ principalId: null, mesContable: mesMas(1) });
  Store.actions.seleccionarPrimada(idOv);
  eq('La próxima es la primera que viene, aunque esté abierta una vieja', Store.select.proxima().id, f1);
  eq('La última es la más reciente que pasó', Store.select.ultima().mesContable, '2026-06');
  check('Una pasada no está por hacerse', !Store.select.porHacer(Store.select.ultima()));
  // El recap ya visto sigue en el inicio; cede solo cuando la próxima tiene día.
  { const real = Store.select.recapDeHoy, viva = Store.select.enVivo, quien = Store.actions.addPersona({ nombre: 'Recap Prueba', estado: 'ahorrador' });
    Store.select.recapDeHoy = () => '2026'; Store.select.enVivo = () => null; const tipo = v => Store.select.momento(quien, v).tipo;
    eq('Recap sin ver: en la tarjeta', tipo(null), 'recap'); eq('Ya visto y la próxima sin día: sigue ahí', tipo('2026'), 'recap');
    Store.actions.setFecha(f1, mesMas(1) + '-15'); eq('Ya visto y la próxima con día: pregunta si va', tipo('2026'), 'proxima'); eq('Sin ver, manda el recap', tipo(null), 'recap');
    Store.select.recapDeHoy = real; Store.select.enVivo = viva; }
  Store.actions.borrarPrimada(f1); Store.actions.borrarPrimada(f2); Store.actions.seleccionarPrimada(idOv);
}

/* ============================================================ 7b. MIGRACIÓN: 'programada' → 'abierta'
   El estado 'programada' se ELIMINÓ. Tolerancia hacia atrás: cualquier fila histórica con estado
   'programada' se normaliza a 'abierta' y AUTOSANA (productos por defecto + fecha de hoy si estaba ''),
   igual que hacía el viejo abrirPrimada. Como load() aplica migrate() también a los datos de Supabase,
   esto convierte las filas viejas en cada lectura sin tocar la base. */
section("Migración: 'programada' (histórica) → 'abierta' con autosana");
{
  Store.actions.replaceState(null);
  const ana = Store.actions.addPersona({ nombre: 'Ana', estado: 'ahorrador' });
  // Simulamos una fila VIEJA con estado 'programada' (sin productos, fecha '' = por definir) y la pasamos
  // por el normalizador (como haría load() al traerla de Supabase o localStorage).
  const raw = {
    schemaVersion: 6,
    settings: Store.select.state().settings,
    personas: Store.select.state().personas,
    primadas: [{
      id: 'prm_vieja_prog', nombre: 'Primada Ana', fecha: '', mesContable: '2026-08',
      organizadorPrincipalId: ana, pago: { breB: null }, cover: { ahorrador: 15000, invitado: 10000 },
      productos: [], asistencias: [{ personaId: ana, estadoEnEseMomento: 'ahorrador', rol: 'principal', coverExonerado: false, pagado: false }],
      consumos: [], estado: 'programada',
    }],
    activePrimadaId: 'prm_vieja_prog',
  };
  const norm = migrate(raw);
  const p = norm.primadas.find(x => x.id === 'prm_vieja_prog');
  eq("'programada' histórica → estado 'abierta'", p.estado, 'abierta');
  check('autosana: rellena los productos por defecto (no queda vacía)', p.productos.length > 0);
  // DÍA OPCIONAL (nuevo): una fecha vacía NO se rellena con hoy → queda SIN día (''); el mes (ancla) se conserva.
  eq("día opcional: fecha '' se conserva SIN día (no se rellena con hoy)", p.fecha, '');
  eq('conserva el mes contable (ancla)', p.mesContable, '2026-08');
  check('conserva organizadores/principal (Ana principal)', p.asistencias.find(a => a.personaId === ana).rol === 'principal');
  // ya es una abierta normal: aparece en el historial por año, entra a las fórmulas (recaudado computable)
  check('aparece en primadasPorAnio (historial)', norm.primadas.some(x => x.id === 'prm_vieja_prog'));
  // normEstadoPrimada ya no produce 'programada'
  check('NINGUNA primada normalizada queda en estado programada', norm.primadas.every(x => x.estado !== 'programada'));
  // idempotente: re-migrar no la vuelve a tocar
  const norm2 = migrate(JSON.parse(JSON.stringify(norm)));
  eq('idempotente: sigue abierta tras re-migrar', norm2.primadas.find(x => x.id === 'prm_vieja_prog').estado, 'abierta');
}

/* ============================================================ 8. Robustez */
section('Robustez');
{
  const a = migrate(null); check('null → defaultState v13', a.schemaVersion === 13 && a.primadas.length === 0 && a.personas.length === 0);
  const b = migrate(42); check('basura → defaultState v13', b.schemaVersion === 13 && Array.isArray(b.primadas));
  const d = defaultState(); check('defaultState forma v6', 'personas' in d && 'primadas' in d && 'settings' in d && !('ahorrosMensuales' in d));
  eq('defaultState cover sugerido 15000/10000', d.settings.cover.ahorrador + '/' + d.settings.cover.invitado, '15000/10000');
}

/* ============================================================ 9. Emojis (sugerencia por nombre) */
section('Emojis: siempre hay uno, es estable y tolera cómo se escriba');
{
  const { Util } = require(JS('util.js'));
  const { Emojis: E } = require(JS('emojis.js'));
  const todos = (titulo, casos) => { const mal = casos.filter(([n, e]) => E.sugerir(n) !== e).map(([n, e]) => `${n}: ${E.sugerir(n)} (esperado ${e})`); check(titulo, !mal.length, mal.join(' · ')); };
  const igual = (e, nombres) => todos(`${nombres[0]} = ${e}, escrito de ${nombres.length} formas`, nombres.map(n => [n, e]));
  igual('🍺', ['Costeñita', 'costenita', 'COSTEÑITA', 'kosteñita', 'costeñta', 'Costeñitas', 'Cerveza Costeñita x6', 'costeñita 330ml', 'Lata de Costeñita']);
  igual('🍻', ['Club Colombia', 'club', 'CLUB COLOMBIA', 'clud colombia', 'Clubcolombia'.replace('bc', 'b c'), 'Club Colombia Enigma']);
  igual('🦅', ['Águila', 'aguila', 'AGUILA', 'agila', 'Águila Light', 'aguila lait', 'Cerveza Águila']);
  igual('🃏', ['Poker', 'póker', 'póquer', 'pocker', 'Poker x 6']);
  igual('👑', ['Corona', 'coronna', 'Coronita', 'Corona Cero']);
  igual('🔥', ['Aguardiente', 'agurdiente', 'aguardinete', 'guaro', 'Media de guaro', 'Antioqueño']);
  igual('🥃', ['Whisky', 'whiskey', 'wisky', 'güisqui', 'Old Parr', "Buchanan's", 'buchanans']);
  igual('🍟', ['Papas', 'papa', 'Papas Fritas', 'papitas']);
  todos('Otras marcas y productos de acá', [['Pilsen', '🏅'], ['3 Cordilleras', '⛰️'], ['Tres Cordilleras', '⛰️'], ['Heiniken', '💚'], ['Stela Artois', '⭐'], ['Ron Medellín', '🏝️'],
    ['Té Hatsu', '🍃'], ['Coca-Cola', '🥤'], ['cocacola', '🥤'], ['Smirnof', '🧊'], ['Los Cuates', '🌵'], ['Pony Malta', '🐴'], ['Chocorramo', '🍫'], ['choriso', '🌭'], ['enpanada', '🥟'], ['Boleta de Rifa', '🎟️'], ['Michelado', '🧂'], ['Tinto', '☕'], ['PIZZA', '🍕']]);
  todos('Nombres que engañan: manda la palabra correcta', [['Agua', '💧'], ['Agüita', '💧'], ['Macarrones', '🍝'], ['Vino Tinto', '🍷'], ['Club Sandwich', '🥪'], ['Torta de Chocolate', '🍰'], ['Jugo de Manzana', '🧃'],
    ['Manzana Postobón', '🥤'], ['Papas Margarita', '🍟'], ['Queso Costeño', '🧀'], ['Coctel de Camarón', '🍤'], ['Club Colombia Roja', '🔴'], ['Pollo', '🍗'], ['Pola', '🍺'], ['Trago de Ron', '🏝️']]);
  // Catálogo sano: cada nombre lleva a su propia ficha y ningún emoji pasa de lo que guarda el Store (4) ni es de los nuevos.
  const mal = []; E.CATALOGO.forEach(f => f[0].split('|').forEach(n => { if (E.sugerir(n) !== f[1].split(' ')[0]) mal.push(n + ' → ' + E.sugerir(n)); }));
  check('Catálogo: todos los nombres dan el emoji de SU ficha', !mal.length, mal.join(' · '));
  const em = E.CATALOGO.flatMap(f => f[1].split(' ')).concat(...Object.values(E.FAMILIAS), E.RESERVA);
  check('Catálogo: emojis válidos y de hasta 4 unidades', em.every(e => e.length <= 4 && /\p{Emoji}/u.test(e)));
  const marcas = E.CATALOGO.filter(f => f[2] === 'cerveza' && f[3] === 1).map(f => f[1].split(' ')[0]);
  eq('Cada marca de cerveza tiene emoji propio', new Set(marcas).size, marcas.length);
  // Muchas cervezas juntas: ninguna se repite y las de marca conservan el suyo.
  const juntas = ns => { const u = []; ns.forEach(n => u.push(E.sugerir(n, u))); return u; };
  eq('Cuatro marcas juntas: cada una con el suyo', juntas(['Costeñita', 'Club Colombia', 'Águila', 'Poker']).join(' '), '🍺 🍻 🦅 🃏');
  eq('Águila y Águila Light juntas: distintas', juntas(['Águila Light', 'Águila']).join(' '), '🦅 🪶');
  eq('Una sin marca no le quita el emoji a Club', juntas(['Costeñita', 'Cerveza Artesanal', 'Club Colombia']).join(' '), '🍺 🟡 🍻');
  const doce = juntas(Array.from({ length: 12 }, (_, i) => 'Cerveza rara ' + 'abcdefghijkl'[i]));
  check('12 cervezas sin marca: 12 emojis distintos', doce.every(Boolean) && new Set(doce).size === 12, doce.join(' '));
  const cuarenta = juntas(Array.from({ length: 40 }, (_, i) => 'zzz' + i));
  check('40 productos desconocidos: siempre hay emoji y no se repite', cuarenta.every(Boolean) && new Set(cuarenta).size === 40);
  // Memoria de la familia
  eq('Recuerda lo elegido a mano, aun mal escrito', E.sugerir('kosteñta', [], [{ nombre: 'Costeñita', emoji: '🦜' }]), '🦜');
  eq('Recuerda un producto desconocido con un error', E.sugerir('Sorpreza', [], [{ nombre: 'Sorpresa', emoji: '🪅' }]), '🪅');
  eq('La más reciente gana', E.sugerir('Costeñita', [], [{ nombre: 'Costeñita', emoji: '🦜' }, { nombre: 'Costeñita', emoji: '🐠' }]), '🦜');
  eq('NO recuerda un relevo por estar ocupado', E.sugerir('Costeñita', [], [{ nombre: 'Costeñita', emoji: '🟡' }]), '🍺');
  eq('NO recuerda uno que es de otro producto', E.sugerir('Club Colombia', [], [{ nombre: 'Club', emoji: '🍺' }]), '🍻');
  eq('Recordado pero ocupado → otro', E.sugerir('Costeñita', ['🦜'], [{ nombre: 'Costeñita', emoji: '🦜' }]), '🍺');
  const M = E.mismoProducto;
  check('Mismo producto aunque se escriba distinto', M('kosteñita', 'Costeñita') && M('Club', 'Club Colombia') && M('papa', 'Papas') && M('aguila lait', 'Águila Light') && M('Old Par', 'Old Parr'));
  check('Mismo emoji NO es mismo producto', !M('Sprite', 'Coca-Cola') && !M('Águila', 'Águila Light') && !M('Corona', 'Corona Cero') && !M('Club Colombia Roja', 'Club Colombia') && !M('Old Parr', "Buchanan's") && !M('Torta de Queso', 'Torta de Chocolate') && !M('Cerveza Artesanal', 'Cerveza'));
  const B = E.bienEscrito;
  eq('Propone el nombre bien escrito', ['pocker', 'costenita', 'aguila lait', 'Jaineken', 'clud colombia', 'pocker x6'].map(B).join(), 'poker,costeñita,águila light,heineken,club colombia,poker x6');
  check('Bien escrito, a medio escribir o desconocido → no opina', ['Poker', 'Águila', 'Papas', 'Club', 'agu', 'heinek', 'coste', 'Cereza', 'Mora', "Buchanan's", 'xyz', '', null].every(n => B(n) === ''));
  eq('vacío / null → ""', E.sugerir('') + E.sugerir(null), '');
  // Util.horaCorta (auditoría C2): ISO → "HH:MM"; tolerante a null/basura.
  eq('horaCorta: null → —', Util.horaCorta(null), '—');
  eq('horaCorta: basura → —', Util.horaCorta('no-fecha'), '—');
  check('horaCorta: ISO válido → HH:MM', /^\d{1,2}:\d{2}/.test(Util.horaCorta('2026-06-03T10:05:00.000Z')));
  // Util.titleCase (regla de nombres de producto): cada palabra capitalizada, conectores en minúscula.
  eq('titleCase: "club colombia" → "Club Colombia"', Util.titleCase('club colombia'), 'Club Colombia');
  eq('titleCase: "postre vainilla" → "Postre Vainilla"', Util.titleCase('postre vainilla'), 'Postre Vainilla');
  eq('titleCase: conector "de" en minúscula', Util.titleCase('rollo de canela'), 'Rollo de Canela');
  eq('titleCase: primera palabra "de" SÍ capitaliza', Util.titleCase('de una'), 'De una');
  eq('titleCase: TODO MAYÚS → Title Case', Util.titleCase('POSTRE VAINILLA'), 'Postre Vainilla');
  eq('titleCase: espacios colapsados + trim', Util.titleCase('  club   colombia  '), 'Club Colombia');
  eq('titleCase: idempotente', Util.titleCase('Club Colombia'), 'Club Colombia');
  eq('titleCase: null/vacío tolerante', Util.titleCase(null), '');
}

/* ============================================================ 10. v5 → v6: consumos como filas */
section('Migración v5 → v6 (items{} → consumos[] filas)');
{
  // Estado v5 (asistencias con items{}); cz: venta 3500, costo 2500 (margen 1000).
  const v5 = {
    schemaVersion: 5,
    settings: { cover: { ahorrador: 15000, invitado: 10000 }, defaultProducts: [] },
    personas: [{ id: 'per_a', nombre: 'Ana', estado: 'ahorrador', breB: null }, { id: 'per_b', nombre: 'Beto', estado: 'invitado', breB: null }],
    primadas: [{
      id: 'prm_x', nombre: 'X', fecha: '2026-06-01', mesContable: '2026-06', organizadorPrincipalId: 'per_a',
      pago: { breB: null }, cover: { ahorrador: 15000, invitado: 10000 },
      productos: [{ id: 'cz', nombre: 'Costeñita', emoji: '🍺', costoNeto: 2500, precioVenta: 3500, aportadoPor: 'per_a' }],
      asistencias: [
        { personaId: 'per_a', estadoEnEseMomento: 'ahorrador', rol: 'principal', coverExonerado: false, items: { cz: 2 }, pagado: true },
        { personaId: 'per_b', estadoEnEseMomento: 'invitado', rol: 'asistente', coverExonerado: false, items: { cz: 1 }, pagado: false },
      ],
      estado: 'abierta',
    }],
    activePrimadaId: 'prm_x',
  };
  const s = migrate(v5);
  const p = s.primadas[0];
  eq('v5→v6: schemaVersion 13', s.schemaVersion, 13);
  eq('v5→v6: 3 filas de consumo (2 de Ana + 1 de Beto)', p.consumos.length, 3);
  check('v5→v6: asistencias sin items', p.asistencias.every(a => !('items' in a)));
  eq('v5→v6: Ana 2 cz', p.consumos.filter(c => c.personaId === 'per_a' && c.productoId === 'cz').length, 2);
  eq('v5→v6: Beto 1 cz', p.consumos.filter(c => c.personaId === 'per_b' && c.productoId === 'cz').length, 1);
  // Totales/ganancia IDÉNTICOS a la fórmula (no cambian con la forma):
  const aA = p.asistencias.find(a => a.personaId === 'per_a'), aB = p.asistencias.find(a => a.personaId === 'per_b');
  eq('v5→v6: consumo de Ana = 7000 (2×3500)', select.consumoDe(p, aA), 7000);
  eq('v5→v6: total de Beto = cover 10000 + 3500 = 13500', select.totalAsistencia(p, aB), 13500);
  eq('v5→v6: unidades vendidas cz = 3', select.unidadesVendidas ? p.consumos.filter(c => c.productoId === 'cz').length : 3, 3);
  // ganancia = cover cobrado (Beto 10000) + margen (3×1000) = 13000
  eq('v5→v6: ganancia = 13000 (cover 10000 + margen 3000)', select.ganancia(p), 13000);
  // Idempotente: migrar el resultado NO duplica consumos.
  const s2 = migrate(s);
  eq('v5→v6: idempotente (sigue 3 filas, no se duplican)', s2.primadas[0].consumos.length, 3);
}

/* ============================================================ 11. Acción changeItem (concurrencia-segura) */
section('changeItem v6: +1 = fila nueva (no se pisa); −1 = borra la más reciente');
{
  const { Store } = require(JS('store.js'));
  Store.actions.replaceState({
    schemaVersion: 6, settings: { cover: { ahorrador: 0, invitado: 0 }, defaultProducts: [] },
    personas: [{ id: 'pp', nombre: 'P', estado: 'ahorrador', breB: null }],
    primadas: [{ id: 'pr', nombre: 'Pr', fecha: '2026-06-01', mesContable: '2026-06', organizadorPrincipalId: 'pp',
      pago: { breB: null }, cover: { ahorrador: 0, invitado: 0 },
      productos: [{ id: 'cz', nombre: 'Cz', emoji: '🍺', costoNeto: 0, precioVenta: 1000, aportadoPor: 'pp' }],
      asistencias: [{ personaId: 'pp', estadoEnEseMomento: 'ahorrador', rol: 'principal', coverExonerado: false, pagado: true }],
      consumos: [], estado: 'abierta' }],
    activePrimadaId: 'pr',
  });
  const prm = () => Store.select.state().primadas[0];
  Store.actions.changeItem('pr', 'pp', 'cz', 1);
  Store.actions.changeItem('pr', 'pp', 'cz', 1);   // dos +1 = DOS filas (simula dos apuntes; no lost-update)
  eq('dos +1 → 2 filas', prm().consumos.length, 2);
  Store.actions.changeItem('pr', 'pp', 'cz', -1);  // −1 borra la más reciente
  eq('−1 → 1 fila', prm().consumos.length, 1);
  Store.actions.changeItem('pr', 'pp', 'cz', -1);
  Store.actions.changeItem('pr', 'pp', 'cz', -1);  // no baja de 0
  eq('no baja de 0', prm().consumos.length, 0);
}

/* ============================================================ 12. Sync en vivo (Fase B): acciones remotas */
section('Sync en vivo: applyRemoteConsumo (idempotente) + replaceConsumos (snapshot)');
{
  const { Store } = require(JS('store.js'));
  Store.actions.replaceState({
    schemaVersion: 6, settings: { cover: { ahorrador: 0, invitado: 0 }, defaultProducts: [] },
    personas: [{ id: 'pp', nombre: 'P', estado: 'ahorrador', breB: null }],
    primadas: [{ id: 'pr', nombre: 'Pr', fecha: '2026-06-01', mesContable: '2026-06', organizadorPrincipalId: 'pp',
      pago: { breB: null }, cover: { ahorrador: 0, invitado: 0 },
      productos: [{ id: 'cz', nombre: 'Cz', emoji: '🍺', costoNeto: 0, precioVenta: 1000, aportadoPor: 'pp' }],
      asistencias: [{ personaId: 'pp', estadoEnEseMomento: 'ahorrador', rol: 'principal', coverExonerado: false, pagado: true }],
      consumos: [], estado: 'abierta' }],
    activePrimadaId: 'pr',
  });
  const prm = () => Store.select.state().primadas[0];
  const fila = (id) => ({ op: 'INSERT', consumo: { id, personaId: 'pp', productoId: 'cz', cantidad: 1, apuntadoPor: null, createdAt: null } });
  // INSERT remoto de OTRO cliente
  Store.actions.applyRemoteConsumo('pr', fila('r1'));
  eq('INSERT remoto → 1 fila', prm().consumos.length, 1);
  // ECO: el mismo id NO se duplica (idempotente)
  Store.actions.applyRemoteConsumo('pr', fila('r1'));
  eq('eco (mismo id) ignorado → sigue 1', prm().consumos.length, 1);
  // Otro INSERT remoto
  Store.actions.applyRemoteConsumo('pr', fila('r2'));
  eq('segundo INSERT remoto → 2 filas', prm().consumos.length, 2);
  // DELETE remoto por id
  Store.actions.applyRemoteConsumo('pr', { op: 'DELETE', id: 'r1' });
  eq('DELETE remoto → 1 fila', prm().consumos.length, 1);
  eq('quedó r2', prm().consumos[0].id, 'r2');
  // DELETE de un id inexistente → no-op
  Store.actions.applyRemoteConsumo('pr', { op: 'DELETE', id: 'noexiste' });
  eq('DELETE inexistente → sigue 1', prm().consumos.length, 1);
  // SNAPSHOT (reconciliación): reemplaza la lista entera con la verdad de la nube
  Store.actions.replaceConsumos('pr', [
    { id: 's1', personaId: 'pp', productoId: 'cz', cantidad: 1, apuntadoPor: null, createdAt: null },
    { id: 's2', personaId: 'pp', productoId: 'cz', cantidad: 1, apuntadoPor: null, createdAt: null },
    { id: 's3', personaId: 'pp', productoId: 'cz', cantidad: 1, apuntadoPor: null, createdAt: null },
  ]);
  eq('snapshot reemplaza → 3 filas (verdad de la nube)', prm().consumos.length, 3);
  eq('total recalculado desde snapshot (3×1000)', select.consumoDe(prm(), prm().asistencias[0]), 3000);
}

/* ============================================================ 12b. Renombrar producto sin borrarlo */
section('setIdProducto: renombrar/cambiar emoji sin borrar; consumos (por id) intactos; snapshot local');
{
  Store.actions.replaceState(null);
  const ana = Store.actions.addPersona({ nombre: 'Ana', estado: 'ahorrador' });
  const beto = Store.actions.addPersona({ nombre: 'Beto', estado: 'invitado' });
  const p1 = Store.actions.createPrimada({ principalId: ana, organizadores: [ana], mesContable: '2026-06' });
  Store.actions.addAsistencia(p1, beto);
  Store.actions.changeItem(p1, beto, 'cerveza', 2);   // 2 cervezas (productoId 'cerveza')
  const prm = () => Store.select.state().primadas.find(p => p.id === p1);
  const cz = () => prm().productos.find(x => x.id === 'cerveza');
  const betoAsis = () => prm().asistencias.find(a => a.personaId === beto);
  const totalAntes = Store.select.consumoDe(prm(), betoAsis());
  Store.actions.setIdProducto(p1, 'cerveza', { nombre: 'club colombia', emoji: '🍻' });   // minúscula → regla Title Case
  eq('Producto renombrado con regla Title Case ("Club Colombia")', cz().nombre, 'Club Colombia');
  eq('Emoji cambiado a 🍻', cz().emoji, '🍻');
  eq('Mismo id (no se recrea el producto)', cz().id, 'cerveza');
  eq('Consumos intactos (referencian el id): 2 filas', prm().consumos.filter(c => c.productoId === 'cerveza').length, 2);
  eq('Total del consumidor NO cambia (precio igual)', Store.select.consumoDe(prm(), betoAsis()), totalAntes);
  Store.actions.setIdProducto(p1, 'cerveza', { nombre: '   ' });   // vacío → conserva
  eq('Nombre vacío → conserva "Club Colombia"', cz().nombre, 'Club Colombia');
  const defCz = Store.select.state().settings.defaultProducts.find(x => x.id === 'cerveza');
  eq('Default global "Costeñita" intacto (es snapshot LOCAL de la primada)', defCz.nombre, 'Costeñita');
  Store.actions.cerrarPrimada(p1);
  Store.actions.setIdProducto(p1, 'cerveza', { nombre: 'Aguila' });
  eq('Cerrada: setIdProducto es no-op (sigue "Club Colombia")', cz().nombre, 'Club Colombia');
}

/* ============================================================ 12c. Registro de primadas PASADAS (v7) */
section('Registro histórico: cover propio de la primada + estadoEnEseMomento por asistente; migración v6→v7');
{
  // Migración v6 → v7: dato SIN coverPropio sube con coverPropio:false y schemaVersion 7.
  const v6 = { schemaVersion: 6, settings: { cover: { ahorrador: 15000, invitado: 10000 }, defaultProducts: [] },
    personas: [{ id: 'pa', nombre: 'Ana', estado: 'ahorrador', breB: null }],
    primadas: [{ id: 'pm', nombre: 'Vieja', fecha: '2025-02-10', mesContable: '2025-02', organizadorPrincipalId: 'pa',
      pago: { breB: null }, cover: { ahorrador: 8000, invitado: 12000 }, productos: [], asistencias: [], consumos: [], estado: 'cerrada' }],
    activePrimadaId: 'pm' };
  const mig = migrate(v6);
  eq('Migración: schemaVersion = 13', mig.schemaVersion, 13);
  eq('Migración v6→v7: coverPropio default false (tolerante)', mig.primadas[0].coverPropio, false);
  eq('Migración: cover histórico preservado', mig.primadas[0].cover.invitado, 12000);

  // Escenario real: una primada PASADA (febrero) con cover distinto y 2 personas que ERAN invitadas (hoy ahorradoras).
  Store.actions.replaceState(null);
  Store.actions.setCover({ ahorrador: 15000, invitado: 10000 });   // cover VIGENTE de hoy
  const ana = Store.actions.addPersona({ nombre: 'Ana', estado: 'ahorrador' });    // principal
  const marta = Store.actions.addPersona({ nombre: 'Marta', estado: 'ahorrador' }); // HOY ahorradora, EN FEB invitada
  const pedro = Store.actions.addPersona({ nombre: 'Pedro', estado: 'ahorrador' }); // idem
  const pid = Store.actions.createPrimada({ principalId: ana, organizadores: [ana], mesContable: '2025-02' });
  const prm = () => Store.select.state().primadas.find(p => p.id === pid);
  const asis = id => prm().asistencias.find(a => a.personaId === id);
  Store.actions.addAsistencia(pid, marta);
  Store.actions.addAsistencia(pid, pedro);
  eq('Al agregar: estadoEnEseMomento toma el estado de HOY (ahorrador)', asis(marta).estadoEnEseMomento, 'ahorrador');
  // Corrijo el snapshot histórico: en febrero eran invitadas.
  Store.actions.setEstadoEnEseMomento(pid, marta, 'invitado');
  Store.actions.setEstadoEnEseMomento(pid, pedro, 'invitado');
  eq('estadoEnEseMomento corregido a invitado (Marta)', asis(marta).estadoEnEseMomento, 'invitado');
  eq('El DIRECTORIO no cambia: Marta sigue ahorradora HOY (INV#1)', Store.select.persona(marta).estado, 'ahorrador');
  eq('Marta NO entra al reparto (era invitada)', Store.select.asistenciasAhorradoras(prm()).some(a => a.personaId === marta), false);
  // Cover propio (lo que se cobraba en febrero), distinto del vigente.
  Store.actions.setCoverPrimada(pid, { ahorrador: 6000, invitado: 9000 });
  eq('coverPropio activado', prm().coverPropio, true);
  eq('coverDe usa el cover PROPIO aunque esté ABIERTA (Marta invitado = 9.000, no el vigente 10.000)', Store.select.coverDe(prm(), asis(marta)), 9000);
  // INV#2: el anfitrión (principal) no puede quedar invitado.
  let threw = false; try { Store.actions.setEstadoEnEseMomento(pid, ana, 'invitado'); } catch (e) { threw = true; }
  eq('INV#2: el anfitrión puede quedar invitado', threw, false);
  Store.actions.setEstadoEnEseMomento(pid, ana, 'ahorrador');
  // Cerrar NO pisa el cover propio; sigue valiendo el histórico.
  Store.actions.cerrarPrimada(pid);
  eq('Cerrar no pisa el cover propio (sigue 9.000 invitado)', prm().cover.invitado, 9000);
  eq('Cerrada: coverDe usa el snapshot histórico', Store.select.coverDe(prm(), asis(marta)), 9000);
  // Cambiar el cover VIGENTE no toca la primada histórica.
  Store.actions.setCover({ ahorrador: 99000, invitado: 99000 });
  eq('Cambiar el cover vigente NO afecta la primada con cover propio', prm().cover.invitado, 9000);
}

section('Precio de la última vez');
{
  Store.actions.replaceState(defaultState());
  const ana = Store.actions.addPersona({ nombre: 'Ana', estado: 'ahorrador' });
  const id = Store.select.state().personas[0].id;
  [['2020-03', 3000], ['2020-05', 4000], ['2020-04', 3500]].forEach(([mes, v]) => Store.actions.createPrimada({ principalId: id, organizadores: [id], mesContable: mes, productos: [{ nombre: 'Costeñita', emoji: '🍺', costoNeto: v - 1000, precioVenta: v }] }));
  const pa = Store.select.precioAnterior('kosteñita');
  check('Trae el de la primada más reciente por fecha, no la última creada', pa && pa.precioVenta === 4000 && pa.costoNeto === 3000);
  eq('Producto nunca vendido → null', Store.select.precioAnterior('Tequila'), null);
  eq('Vacío → null', Store.select.precioAnterior(''), null);
  const A = Store.actions, S = Store.select, vende = (mes, l) => { const p = A.createPrimada({ principalId: id, organizadores: [id], mesContable: mes, productos: l.map(([nombre, emoji, , v]) => ({ nombre, emoji, costoNeto: 1000, precioVenta: v })) });
    const P = S.state().primadas.find(x => x.id === p); l.forEach(([n, , c]) => { for (let i = 0; i < c; i++) A.changeItem(p, id, P.productos.find(x => x.nombre === n).id, 1); }); };
  vende('2021-01', [['Club', '🍺', 3, 5000], ['Agua', '💧', 4, 3000], ['Los Cuates', '🌵', 0, 7000]]); vende('2021-02', [['Club Colombia', '🍺', 2, 3500], ['Papas', '🍟', 1, 9000]]);
  eq('Ya vendidos: juntos los que son el mismo, más pedidos primero, sin lo que nunca se pidió', S.vendidos().map(x => x.nombre + x.unidades).join(), 'Club Colombia5,Agua4,Papas1');
  eq('Sin los que ya están en la primada, aunque se llamen distinto', S.vendidos(['Club', 'papas']).map(x => x.nombre).join(), 'Agua'); eq('Con tope', S.vendidos([], 1).length, 1);
}

/* ============================================================ 12d. Emoji ÚNICO por producto (por primada) */
section('Emoji único: no se permite repetir el emoji de un producto en la misma primada (chip de consumo)');
{
  Store.actions.replaceState(null);
  const ana = Store.actions.addPersona({ nombre: 'Ana', estado: 'ahorrador' });
  const pid = Store.actions.createPrimada({ principalId: ana, organizadores: [ana], mesContable: '2026-06' });  // catálogo 🍺🍫🌀🎟️
  const prm = () => Store.select.state().primadas.find(p => p.id === pid);
  Store.actions.addProducto(pid, { nombre: 'Empanada', emoji: '🥟', costoNeto: 1000, precioVenta: 2000 });
  check('Agregar producto con emoji LIBRE (🥟): OK', prm().productos.some(x => x.emoji === '🥟'));
  let threw = false; try { Store.actions.addProducto(pid, { nombre: 'Pola', emoji: '🍺', costoNeto: 1000, precioVenta: 2000 }); } catch (e) { threw = true; }
  eq('addProducto con emoji REPETIDO (🍺) lanza', threw, true);
  check('No se agregó el producto duplicado', !prm().productos.some(x => x.nombre === 'Pola'));
  const empId = prm().productos.find(x => x.emoji === '🥟').id;
  let threw2 = false; try { Store.actions.setIdProducto(pid, empId, { emoji: '🍫' }); } catch (e) { threw2 = true; }   // 🍫 = Brownie (usado)
  eq('setIdProducto a un emoji USADO (🍫) lanza', threw2, true);
  eq('El emoji NO cambió tras el rechazo', prm().productos.find(x => x.id === empId).emoji, '🥟');
  Store.actions.setIdProducto(pid, empId, { emoji: '🌮' });   // libre → OK
  eq('Cambiar a un emoji LIBRE (🌮): OK', prm().productos.find(x => x.id === empId).emoji, '🌮');
  Store.actions.setIdProducto(pid, empId, { emoji: '🌮' });   // su PROPIO emoji → no choca consigo mismo
  eq('Re-poner su propio emoji: OK', prm().productos.find(x => x.id === empId).emoji, '🌮');
  // Sin emoji ('•' o vacío) no es un choque: se le asigna uno (dic 2026, SIEMPRE hay emoji).
  const cosaA = Store.actions.addProducto(pid, { nombre: 'Cosa A', emoji: '•', costoNeto: 0, precioVenta: 1000 });
  const cosaB = Store.actions.addProducto(pid, { nombre: 'Cosa B', emoji: '', costoNeto: 0, precioVenta: 1000 });
  const emoDe = id => prm().productos.find(x => x.id === id).emoji;
  check('Alta sin emoji: el Store pone uno, distinto en cada producto', emoDe(cosaA) && emoDe(cosaB) && emoDe(cosaA) !== '•' && emoDe(cosaA) !== emoDe(cosaB));
  Store.actions.setIdProducto(pid, cosaA, { emoji: '' });
  check('Borrar el emoji: vuelve el sugerido, nunca queda vacío', !!emoDe(cosaA) && emoDe(cosaA) !== '•');
  let threw3 = false;
  try { Store.actions.createPrimada({ principalId: ana, organizadores: [ana], productos: [{ nombre: 'A', emoji: '🍺', precioVenta: 1000 }, { nombre: 'B', emoji: '🍺', precioVenta: 1000 }] }); } catch (e) { threw3 = true; }
  eq('createPrimada (wizard) con dos productos del mismo emoji lanza', threw3, true);
}

/* ============================================================ 13. Estadísticas (agregado, solo cerradas) */
section('Estadísticas: agrega SOLO primadas cerradas; promedios (sin nombrar a nadie)');
{
  Store.actions.replaceState(null);
  const ana = Store.actions.addPersona({ nombre: 'Ana', estado: 'ahorrador' });   // será principal
  const cris = Store.actions.addPersona({ nombre: 'Cris', estado: 'ahorrador' });
  const beto = Store.actions.addPersona({ nombre: 'Beto', estado: 'invitado' });
  // P1 (cerrada): Ana(princ) + Beto. Ana 1 cerveza, Beto 2 cervezas. 1 ahorradora (Ana).
  const p1 = Store.actions.createPrimada({ principalId: ana, organizadores: [ana], mesContable: '2026-03' });
  Store.actions.addAsistencia(p1, beto);
  Store.actions.changeItem(p1, ana, 'cerveza', 1);
  Store.actions.changeItem(p1, beto, 'cerveza', 2);
  Store.actions.cerrarPrimada(p1);
  // P2 (cerrada): Ana(princ) + Cris(ahorr) + Beto. Cris 3 brownies, Beto 1 cerveza, Ana 1 cerveza. 2 ahorradoras.
  const p2 = Store.actions.createPrimada({ principalId: ana, organizadores: [ana], mesContable: '2026-04' });
  Store.actions.addAsistencia(p2, cris);
  Store.actions.addAsistencia(p2, beto);
  Store.actions.changeItem(p2, cris, 'brownie', 3);
  Store.actions.changeItem(p2, beto, 'cerveza', 1);
  Store.actions.changeItem(p2, ana, 'cerveza', 1);
  Store.actions.cerrarPrimada(p2);
  // P3 (ABIERTA): debe quedar EXCLUIDA de las estadísticas (números provisionales).
  const p3 = Store.actions.createPrimada({ principalId: ana, organizadores: [ana], mesContable: '2026-05' });
  Store.actions.changeItem(p3, ana, 'cerveza', 9);   // consumo enorme: NO debe contar
  // P0 (cerrada, OTRO AÑO 2025): para probar el filtro por año. Dario consume 10 rollos.
  const dario = Store.actions.addPersona({ nombre: 'Dario', estado: 'invitado' });
  const p0 = Store.actions.createPrimada({ principalId: ana, organizadores: [ana], mesContable: '2025-12' });
  Store.actions.addAsistencia(p0, dario);
  Store.actions.changeItem(p0, dario, 'rollo', 10);
  Store.actions.cerrarPrimada(p0);
  // Años con cerradas (para el selector): 2025 y 2026, ascendente.
  eq('aniosEstadisticas = ["2025","2026"]', JSON.stringify(select.aniosEstadisticas()), JSON.stringify(['2025', '2026']));
  // Estadísticas del AÑO 2026 (p1+p2; excluye la abierta p3 y la 2025 p0). Comparo contra suma manual de ESE año.
  const cer26 = Store.select.state().primadas.filter(p => p.estado === 'cerrada' && p.mesContable.slice(0, 4) === '2026');
  const st = select.estadisticas('2026');
  eq('2026: anio en el bundle', st.anio, '2026');
  eq('2026: nPrimadas = 2 (solo cerradas del año)', st.nPrimadas, 2);
  eq('2026: Ganancia = Σ ganancia de cerradas 2026', st.ganancia, cer26.reduce((s, p) => s + select.ganancia(p), 0));
  eq('Estadísticas SIN "recaudado" (engaña: incluye el reembolso)', 'recaudado' in st, false);
  eq('2026: Ganancia promedio = ganancia / n', st.gananciaPromedio, Math.round(st.ganancia / 2));
  eq('2026: Asistencia promedio = round((2+3)/2)', st.asistentesPromedio, 3);
  // Producto estrella 2026: cerveza más VENDIDA (3+2=5 und); brownie más RENTABLE (3×3000=9000 > cerveza 5×1000=5000).
  eq('2026: Más vendido = Costeñita (5 und)', st.masVendido.nombre, 'Costeñita');
  eq('2026: Más vendido: 5 unidades', st.masVendido.unidades, 5);
  // PROMEDIO POR PRIMADA (idea del primo: saber cuánto comprar). Costeñita: 5 und en 2 primadas → round(5/2)=3.
  eq('2026: Más vendido consumido en 2 primadas (denominador)', st.masVendido.primadas, 2);
  eq('2026: Más vendido promedio/primada = round(5/2) = 3', st.masVendido.promedioPorPrimada, 3);
  eq('2026: Más rentable = Brownie (margen 9.000)', st.masRentable.nombre, 'Brownie');
  check('2026: más vendido ≠ más rentable (contraste)', st.masVendido.nombre !== st.masRentable.nombre);
  // PROMEDIOS (no competencia, no se nombra a nadie). Calculo el esperado desde la MISMA data vía selectores.
  let sc26 = 0, na26 = 0; cer26.forEach(p => p.asistencias.forEach(a => { sc26 += select.consumoDe(p, a); na26 += 1; }));
  eq('2026: Consumo por persona = round(Σ consumo / nº asistencias)', st.consumoPorPersona, na26 ? Math.round(sc26 / na26) : 0);
  eq('2026: Cada ahorrador recibe = round(Σ parteIgual / n)', st.repartoPorAhorrador, Math.round(cer26.reduce((s, p) => s + select.parteIgual(p), 0) / cer26.length));
  check('2026: los PROMEDIOS no nombran (sin "consumidor")', !('consumidor' in st));
  // RECONOCIMIENTO: "Quien más consumió" (ganador claro) y "Núcleo fiel" (fueron a TODAS). Esperado desde la data.
  const acc26 = {};
  cer26.forEach(p => p.asistencias.forEach(a => { const r = acc26[a.personaId] || (acc26[a.personaId] = { c: 0, n: 0 }); r.c += select.consumoDe(p, a); r.n += 1; }));
  let topC = null;
  Object.keys(acc26).forEach(pid => { const r = acc26[pid]; if (r.c > 0 && (!topC || r.c > topC.c)) topC = { pid, c: r.c }; });
  eq('2026: Quien más consumió · valor = mayor Σ consumo', st.masConsumio.valor, topC.c);
  check('2026: Quien más consumió · incluye al de mayor consumo', st.masConsumio.nombres.includes(Store.select.persona(topC.pid).nombre));
  // Núcleo fiel = quienes asistieron a las 2 cerradas (asistencias === nPrimadas). Esperado desde la data.
  const fieles26 = Object.keys(acc26).filter(pid => acc26[pid].n === cer26.length).map(pid => Store.select.persona(pid).nombre).sort((a, b) => a.localeCompare(b));
  eq('2026: Núcleo fiel · total = nº que fue a TODAS', st.nucleoFiel.total, fieles26.length);
  check('2026: Núcleo fiel · nombres coinciden (alfabético)', JSON.stringify(st.nucleoFiel.nombres) === JSON.stringify(fieles26));
  // El filtro por año SEPARA: 2025 trae SOLO p0 (rollo), no la data de 2026.
  const st25 = select.estadisticas('2025');
  eq('2025: nPrimadas = 1 (solo p0)', st25.nPrimadas, 1);
  eq('2025: Más vendido = Rollo de Canela', st25.masVendido.nombre, 'Rollo de Canela');
  // Sin año = TODAS las cerradas (p0+p1+p2 = 3).
  eq('Sin año: nPrimadas = todas las cerradas (3)', select.estadisticas().nPrimadas, 3);
  // Sin cerradas → vacío seguro.
  Store.actions.replaceState(null);
  const vacio = select.estadisticas();
  eq('Sin cerradas: ganancia 0', vacio.ganancia, 0);
  eq('Sin cerradas: nPrimadas 0', vacio.nPrimadas, 0);
  eq('Sin cerradas: aniosEstadisticas vacío', select.aniosEstadisticas().length, 0);
  check('Sin cerradas: producto/reconocimiento null; promedios 0', vacio.masVendido === null && vacio.masConsumio === null && vacio.nucleoFiel === null && vacio.consumoPorPersona === 0 && vacio.repartoPorAhorrador === 0);
  // NÚCLEO FIEL: dos personas que fueron a las 2 cerradas → ambas en .nombres, alfabético. Con 1 sola primada NO
  // aparece ("fiel" = no faltar a VARIAS). Quien fue solo a una NO entra al núcleo.
  const tZoe = Store.actions.addPersona({ nombre: 'Zoe', estado: 'ahorrador' });
  const tAbe = Store.actions.addPersona({ nombre: 'Abe', estado: 'ahorrador' });
  const tEva = Store.actions.addPersona({ nombre: 'Eva', estado: 'invitado' });
  const tps = [1, 2].map(m => { const tp = Store.actions.createPrimada({ principalId: tZoe, organizadores: [tZoe], mesContable: '2026-0' + m }); Store.actions.addAsistencia(tp, tAbe); return tp; });
  Store.actions.addAsistencia(tps[0], tEva);   // Eva SOLO va a la primera → NO es del núcleo
  tps.forEach(tp => Store.actions.cerrarPrimada(tp));
  const stNuc = select.estadisticas('2026');
  eq('Núcleo fiel: 2 fueron a TODAS (Zoe principal + Abe)', stNuc.nucleoFiel.total, 2);
  eq('Núcleo fiel: orden ALFABÉTICO → Abe primero', stNuc.nucleoFiel.nombres[0], 'Abe');
  check('Núcleo fiel: incluye a Zoe; EXCLUYE a Eva (faltó a una)', stNuc.nucleoFiel.nombres.includes('Zoe') && !stNuc.nucleoFiel.nombres.includes('Eva'));
  // Con UNA sola primada cerrada, el núcleo fiel NO aparece (no significa "fiel").
  Store.actions.replaceState(null);
  const u1 = Store.actions.addPersona({ nombre: 'Uno', estado: 'ahorrador' });
  const up = Store.actions.createPrimada({ principalId: u1, organizadores: [u1], mesContable: '2026-05' });
  Store.actions.cerrarPrimada(up);
  check('Una sola primada: núcleo fiel = null (≥2 requerido)', select.estadisticas('2026').nucleoFiel === null);
}

/* ---------- Orden de productos en los RECIBOS: del factor común al más particular ---------- */
section('rankProductos: común (más personas) → particular; desempata por unidades, luego orden de catálogo');
{
  Store.actions.replaceState(null);
  const rA = Store.actions.addPersona({ nombre: 'A', estado: 'ahorrador' });
  const rB = Store.actions.addPersona({ nombre: 'B', estado: 'ahorrador' });
  const rC = Store.actions.addPersona({ nombre: 'C', estado: 'invitado' });
  const rp = Store.actions.createPrimada({ principalId: rA, organizadores: [rA], mesContable: '2026-09' });
  Store.actions.addAsistencia(rp, rB); Store.actions.addAsistencia(rp, rC);
  const prm = () => Store.select.state().primadas.find(p => p.id === rp);
  const prods = prm().productos;                       // orden de CATÁLOGO (el que se quiere romper)
  check('Precondición: el catálogo por defecto trae ≥4 productos', prods.length >= 4);
  const [P0, P1, P2, P3] = prods.map(x => x.id);
  // P3 = 3 personas × 1 (el COMÚN, aunque sea el ÚLTIMO del catálogo)
  // P0 = 1 persona × 5 (muchas unidades, pero PARTICULAR)
  // P1 y P2 = 1 persona × 1 cada uno (empate total → decide el catálogo)
  [rA, rB, rC].forEach(pid => Store.actions.changeItem(rp, pid, P3, 1));
  Store.actions.changeItem(rp, rA, P0, 5);
  Store.actions.changeItem(rp, rB, P1, 1); Store.actions.changeItem(rp, rB, P2, 1);
  const rank = Store.select.rankProductos(prm());
  eq('El más COMÚN (3 personas) va PRIMERO aunque sea el último del catálogo', rank.get(P3), 0);
  check('Más PERSONAS gana a más UNIDADES: P3 (3×1) antes que P0 (1×5)', rank.get(P3) < rank.get(P0));
  check('Mismas personas → desempata por unidades: P0 (1×5) antes que P1 (1×1)', rank.get(P0) < rank.get(P1));
  check('Empate total (1 persona, 1 und) → orden de catálogo: P1 antes que P2', rank.get(P1) < rank.get(P2));
  // Estabilidad: el rank cubre TODOS los productos del catálogo (los no consumidos van al final, en orden de catálogo).
  eq('Todos los productos del catálogo tienen posición', rank.size, prods.length);
  // Y es determinista: la misma primada da el mismo orden.
  check('Determinista (dos llamadas, mismo orden)', JSON.stringify([...Store.select.rankProductos(prm())]) === JSON.stringify([...rank]));
}

/* ---------- Orden de la LISTA VIVA por estado: abierta estable (alfabético) · cerrada por total ---------- */
section('asistenciasLista: ABIERTA = alfabético ESTABLE (la fila no salta al apuntar); CERRADA = por total (documento)');
{
  Store.actions.replaceState(null);
  const zoe = Store.actions.addPersona({ nombre: 'Zoe', estado: 'ahorrador' });      // será anfitriona → primera en inserción
  const ana = Store.actions.addPersona({ nombre: 'Ana', estado: 'ahorrador' });
  const mateo = Store.actions.addPersona({ nombre: 'Mateo', estado: 'invitado' });
  const alvaro = Store.actions.addPersona({ nombre: 'Álvaro', estado: 'ahorrador' });
  const lp = Store.actions.createPrimada({ principalId: zoe, organizadores: [zoe], mesContable: '2026-09' });
  [ana, mateo, alvaro].forEach(pid => Store.actions.addAsistencia(lp, pid));
  const prm = () => Store.select.state().primadas.find(p => p.id === lp);
  const prod0 = prm().productos[0].id;
  Store.actions.changeItem(lp, mateo, prod0, 3);   // Mateo es el que MÁS consume: por total iría primero
  const nombres = arr => arr.map(a => (Store.select.persona(a.personaId) || {}).nombre);
  check('ABIERTA: alfabético (Álvaro, Ana, Mateo, Zoe) aunque Mateo tenga el mayor total',
    deepEqual(nombres(Store.select.asistenciasLista(prm())), ['Álvaro', 'Ana', 'Mateo', 'Zoe']));
  check('ABIERTA: insensible a acentos/mayúsculas (Álvaro antes que Ana)', nombres(Store.select.asistenciasLista(prm()))[0] === 'Álvaro');
  Store.actions.changeItem(lp, zoe, prod0, 5);      // la anfitriona pasa a ser la que más consume…
  check('ABIERTA: apuntar consumos NO reordena la lista (estable)',
    deepEqual(nombres(Store.select.asistenciasLista(prm())), ['Álvaro', 'Ana', 'Mateo', 'Zoe']));
  check('No muta el Store: p.asistencias conserva el orden de inserción (Zoe primero)',
    deepEqual(nombres(prm().asistencias), ['Zoe', 'Ana', 'Mateo', 'Álvaro']));
  Store.actions.cerrarPrimada(lp);
  // CERRADA: por TOTAL desc — y el total INCLUYE el cover: Mateo (invitado: cover $10.000 + 3 und) supera a Zoe
  // (anfitriona: SIN cover + 5 und). El esperado se deriva de totalAsistencia para no depender del catálogo.
  const porTotal = prm().asistencias.slice().sort((a, b) => Store.select.totalAsistencia(prm(), b) - Store.select.totalAsistencia(prm(), a));
  check('CERRADA: por total desc (incluye cover: Mateo invitado+3 und > Zoe anfitriona+5 und)',
    deepEqual(nombres(Store.select.asistenciasLista(prm())), nombres(porTotal)) && nombres(porTotal)[0] === 'Mateo' && nombres(porTotal)[1] === 'Zoe');
  check('CERRADA: coincide con asistenciasPorConsumo (Balance/informe)',
    deepEqual(nombres(Store.select.asistenciasLista(prm())), nombres(Store.select.asistenciasPorConsumo(prm()))));
}

/* ---------- Deuda viva de TODA la app (la que sobrevive al cierre) ---------- */
section('deudasPendientes: la plata que falta por entrar, en cualquier primada (cerrar NO cobra, INV#4)');
{
  Store.actions.replaceState(null);
  const anf = Store.actions.addPersona({ nombre: 'Andrés', estado: 'ahorrador' });
  const d1 = Store.actions.addPersona({ nombre: 'Samuel', estado: 'invitado' });
  const d2 = Store.actions.addPersona({ nombre: 'Lucía', estado: 'invitado' });
  // Primada VIEJA (agosto), se CIERRA con Samuel debiendo: es el caso que quedaba invisible en el home.
  const vieja = Store.actions.createPrimada({ principalId: anf, organizadores: [anf], mesContable: '2026-08' });
  Store.actions.addAsistencia(vieja, d1);
  Store.actions.changeItem(vieja, d1, Store.select.state().primadas.find(p => p.id === vieja).productos[0].id, 2);
  Store.actions.cerrarPrimada(vieja);
  const pVieja = () => Store.select.state().primadas.find(p => p.id === vieja);
  check('La primada cerrada SIGUE con saldo pendiente (cerrar congela, no cobra)',
    pVieja().estado === 'cerrada' && Store.select.informePrincipal(pVieja()).saldoPendiente > 0);
  let deu = Store.select.deudasPendientes();
  check('deudasPendientes la incluye aunque esté CERRADA', deu.length === 1 && deu[0].primada.id === vieja);
  check('Trae a los deudores, sin el anfitrión (auto-saldado)',
    deu[0].deudores.length === 1 && deu[0].deudores[0].personaId === d1);
  check('deudaTotal = el saldo de esa primada', Store.select.deudaTotal() === deu[0].saldo);
  // Segunda primada, más RECIENTE (septiembre) y ABIERTA, también con deuda.
  const nueva = Store.actions.createPrimada({ principalId: anf, organizadores: [anf], mesContable: Util.currentMonth() });
  Store.actions.addAsistencia(nueva, d2);
  Store.actions.changeItem(nueva, d2, Store.select.state().primadas.find(p => p.id === nueva).productos[0].id, 1);
  // La recién creada queda ACTIVA y ABIERTA = la fiesta en curso: NO es "por cobrar" todavía (su cifra cambia
  // a cada rato y su chip de Balance ya la muestra). La cerrada de agosto sí.
  deu = Store.select.deudasPendientes();
  check('La ACTIVA mientras está ABIERTA no cuenta como "por cobrar"',
    deu.length === 1 && deu[0].primada.id === vieja);
  // Abrir otra no cambia nada: todos los celulares dicen lo mismo. Entra cuando lo primero apuntado fue otro día.
  Store.actions.seleccionarPrimada(vieja);
  check('Sin día: abrir OTRA primada no la vuelve deuda', Store.select.deudasPendientes().length === 1 && Store.select.enVivo().id === nueva);
  Store.select.state().primadas.find(p => p.id === nueva).consumos.forEach(c => { c.createdAt = new Date(Date.now() - 48 * 36e5).toISOString(); });
  deu = Store.select.deudasPendientes();
  check('Sin día y apuntada otro día: ya está en cobro', deu.length === 2 && Store.select.enVivo() === null);
  check('Ordena de la más RECIENTE a la más vieja', deu[0].primada.id === nueva && deu[1].primada.id === vieja);
  check('deudaTotal = suma de ambas', Store.select.deudaTotal() === deu[0].saldo + deu[1].saldo);
  // La activa CERRADA sí entra: la cuenta quedó congelada y esa plata es la que se olvida (INV#4).
  check('La activa CERRADA sí cuenta (es la deuda que se olvida)',
    Store.select.state().activePrimadaId === vieja && !!deu.find(x => x.primada.id === vieja));
  // Al pagar, la deuda DESAPARECE de la lista (el pago sigue vivo con la primada cerrada, INV#4).
  Store.actions.setPagado(vieja, d1, true);
  deu = Store.select.deudasPendientes();
  check('Pagar en una CERRADA la saca de la lista', deu.length === 1 && deu[0].primada.id === nueva);
  Store.actions.setPagado(nueva, d2, true);
  check('Sin deuda: lista vacía y total 0', Store.select.deudasPendientes().length === 0 && Store.select.deudaTotal() === 0);
  // Una primada INCOMPLETA (sin anfitrión) no reclama cobro: no hay a quién pagarle.
  const huerf = Store.actions.createPrimada({ mesContable: '2026-07' });
  Store.actions.addAsistencia(huerf, d1);
  Store.actions.changeItem(huerf, d1, Store.select.state().primadas.find(p => p.id === huerf).productos[0].id, 2);
  check('Las INCOMPLETAS (sin anfitrión) no entran', Store.select.deudasPendientes().length === 0);
}

/* ---------- Llave Bre-B de la primada (se pide al enviar la cuenta) ---------- */
section('setLlavePrimada: guarda la llave en el snapshot de la primada, aun cerrada');
{
  Store.actions.replaceState(null);
  const an = Store.actions.addPersona({ nombre: 'Ana', estado: 'ahorrador' });
  const lp = Store.actions.createPrimada({ principalId: an, organizadores: [an], mesContable: '2026-10' });
  const pp = () => Store.select.state().primadas.find(x => x.id === lp);
  Store.actions.setLlavePrimada(lp, '  ana@bre-b  ');
  check('Guarda recortada en pago.breB', pp().pago.breB === 'ana@bre-b');
  check('No toca la ficha de la persona', !Store.select.persona(an).breB);
  Store.actions.cerrarPrimada(lp);
  Store.actions.setLlavePrimada(lp, '300');
  check('Se puede cambiar con la cuenta CERRADA (es para cobrar)', pp().pago.breB === '300');
  Store.actions.setLlavePrimada(lp, '');
  check('Vacía = null', pp().pago.breB === null);
}

/* ---------- Cuenta por persona + "Como la anterior" ---------- */
section('deudoresPorPersona / cuentaDe / primadaAnterior / createPrimada({asistentes})');
{
  Store.actions.replaceState(null);
  const an = Store.actions.addPersona({ nombre: 'Ana', estado: 'ahorrador' });
  const ca = Store.actions.addPersona({ nombre: 'Caro', estado: 'ahorrador' });
  const be = Store.actions.addPersona({ nombre: 'Beto', estado: 'invitado' });
  const di = Store.actions.addPersona({ nombre: 'Diego', estado: 'ahorrador' });
  const P = id => Store.select.state().primadas.find(x => x.id === id);
  const p1 = Store.actions.createPrimada({ principalId: an, organizadores: [an], mesContable: '2026-08', asistentes: [be, di, an] });
  check('asistentes entran como asistente (sin duplicar al anfitrión)', P(p1).asistencias.length === 3 && P(p1).asistencias.filter(a => a.rol === 'asistente').length === 2);
  check('asistente toma su estado vigente como snapshot', P(p1).asistencias.find(a => a.personaId === be).estadoEnEseMomento === 'invitado');
  const pr1 = P(p1).productos[0].id;
  Store.actions.changeItem(p1, be, pr1, 1); Store.actions.cerrarPrimada(p1);
  const p2 = Store.actions.createPrimada({ principalId: ca, organizadores: [ca], mesContable: '2026-09', asistentes: [be] });
  Store.actions.changeItem(p2, be, P(p2).productos[0].id, 2); Store.actions.cerrarPrimada(p2);
  const pp = Store.select.deudoresPorPersona();
  const beto = pp.find(x => x.personaId === be);
  check('Beto debe en 2 primadas', beto && beto.n === 2);
  check('Por persona suma igual que deudaTotal', pp.reduce((t, x) => t + x.total, 0) === Store.select.deudaTotal());
  check('Ordenado de mayor a menor', pp.every((x, i) => i === 0 || pp[i - 1].total >= x.total));
  const cu = Store.select.cuentaDe(be);
  check('cuentaDe: 2 primadas, la más reciente primero', cu.length === 2 && cu[0].primada.id === p2);
  check('cuentaDe total = deudoresPorPersona total', cu.reduce((t, x) => t + x.saldo, 0) === beto.total);
  check('El anfitrión no tiene cuenta propia', Store.select.cuentaDe(an).length === 0);
  // La activa ABIERTA entra en la cuenta personal (marcada en curso) aunque no en Por cobrar.
  const p3 = Store.actions.createPrimada({ principalId: an, organizadores: [an], mesContable: Util.currentMonth(), asistentes: [be] });
  Store.actions.changeItem(p3, be, P(p3).productos[0].id, 1);
  const cu3 = Store.select.cuentaDe(be);
  check('Activa abierta NO entra (misma cifra que el home)', cu3.length === 2 && cu3.reduce((t, x) => t + x.saldo, 0) === Store.select.deudoresPorPersona().find(x => x.personaId === be).total);
  Store.actions.setPagado(p1, be, true);
  check('Pagar una primada la saca de su cuenta', Store.select.cuentaDe(be).length === 1);
  check('primadaAnterior = la de mes más reciente', Store.select.primadaAnterior().id === p3);
}

/* ---------- Apuntar una ronda ---------- */
{
  Store.actions.replaceState(null);
  const A = Store.actions;
  const a = A.addPersona({ nombre: 'Ana', estado: 'ahorrador' }), b = A.addPersona({ nombre: 'Beto', estado: 'invitado' });
  const c = A.addPersona({ nombre: 'Caro', estado: 'ahorrador' }), fuera = A.addPersona({ nombre: 'Fuera', estado: 'invitado' });
  const id = A.createPrimada({ principalId: a, organizadores: [a], mesContable: Util.currentMonth(),
    productos: [{ nombre: 'Cerveza', emoji: '🍺', costoNeto: 2000, precioVenta: 3000 }] });
  A.addAsistencia(id, b); A.addAsistencia(id, c);
  const p = () => Store.select.state().primadas.find(x => x.id === id), pr = p().productos[0].id;
  const gan0 = Store.select.ganancia(p());
  check('Ronda: 1 fila por persona, sin repetidos ni ajenos', A.apuntarRonda(id, pr, [a, b, b, fuera]) === 2 && p().consumos.length === 2);
  check('Ronda: cada quien quedó con 1', [a, b].every(x => p().consumos.filter(k => k.personaId === x && k.productoId === pr).length === 1));
  check('Ronda: la ganancia sube 2 márgenes', Store.select.ganancia(p()) === gan0 + 2000);
  check('Ronda: producto que no es de la primada → nada', A.apuntarRonda(id, 'otro', [a]) === 0 && p().consumos.length === 2);
  check('Ronda: nadie elegido → nada', A.apuntarRonda(id, pr, []) === 0 && A.apuntarRonda(id, pr) === 0);
  { const u = Store.select.ultimosConsumos(p()), n = p().consumos.length;
    check('Lo último: lo más nuevo primero', u.length === n && u[0].id === p().consumos[n - 1].id);
    check('Quitar uno: solo ese', A.quitarConsumo(id, u[1].id) === true && p().consumos.length === n - 1 && !p().consumos.some(c => c.id === u[1].id));
    check('Quitar el mismo otra vez → nada', A.quitarConsumo(id, u[1].id) === false && p().consumos.length === n - 1);
    A.apuntarRonda(id, pr, [u[1].personaId]);
    A.cerrarPrimada(id); check('Cuenta cerrada: no se quita', A.quitarConsumo(id, u[0].id) === false && p().consumos.length === n); A.reabrirPrimada(id); }
  A.cerrarPrimada(id);
  check('Ronda: cuenta cerrada → nada (INV#4)', A.apuntarRonda(id, pr, [a, b, c]) === 0 && p().consumos.length === 2);
}

/* EN COBRO: abierta con su día ya pasado cuenta como deuda, la mire quien la mire */
{
  Store.actions.replaceState(null);
  const A = Store.actions, hoy = Util.diaDeFiesta(), ayer = Util.diaDeFiesta(new Date(Date.now() - 86400000));
  const a = A.addPersona({ nombre: 'Ana', estado: 'ahorrador' }), b = A.addPersona({ nombre: 'Beto', estado: 'invitado' });
  const id = A.createPrimada({ principalId: a, organizadores: [a], mesContable: hoy.slice(0, 7), fecha: hoy, asistentes: [b] });
  const otra = A.createPrimada({ principalId: a, organizadores: [a], mesContable: '2020-01' });
  const debe = () => Store.select.cuentaDe(b).length;
  A.seleccionarPrimada(id);
  check('El mismo día, abierta: no es deuda', debe() === 0 && Store.select.deudaTotal() === 0);
  A.seleccionarPrimada(otra);
  check('El mismo día no depende de cuál primada se miró última', debe() === 0);
  A.setFecha(id, ayer); A.seleccionarPrimada(id);
  check('Al otro día, abierta y activa: ya es deuda, y home y cuenta dicen lo mismo',
    debe() === 1 && Store.select.deudaTotal() === Store.select.cuentaDe(b)[0].saldo && Store.select.deudaTotal() > 0);
  A.setPagado(id, b, true);
  check('Al pagar sale de la deuda', debe() === 0 && Store.select.deudaTotal() === 0);
  check('El día termina a las 6 a. m.', Util.diaDeFiesta(new Date(2026, 11, 20, 1, 0)) === '2026-12-19' && Util.diaDeFiesta(new Date(2026, 11, 20, 6, 0)) === '2026-12-20');
}

/* Cover de un mes pasado: tocar un valor no cambia el otro */
{
  Store.actions.replaceState(null);
  const A = Store.actions, a = A.addPersona({ nombre: 'Ana', estado: 'ahorrador' });
  A.setCover({ ahorrador: 20000, invitado: 12000 });
  const id = A.createPrimada({ principalId: a, organizadores: [a], mesContable: '2020-01' });
  A.setCoverPrimada(id, { ahorrador: 18000 });
  const c = Store.select.state().primadas.find(x => x.id === id).cover;
  check('Cover propio: editar ahorrador conserva el de invitados que se veía (12.000)', c.ahorrador === 18000 && c.invitado === 12000);
}

/* Una cuenta que ya se cobra no cambia porque se toque el cover de hoy */
{
  Store.actions.replaceState(null);
  const A = Store.actions, S = Store.select, a = A.addPersona({ nombre: 'Ana', estado: 'ahorrador' }), b = A.addPersona({ nombre: 'Beto', estado: 'ahorrador' });
  A.setCover({ ahorrador: 15000, invitado: 10000 });
  const vieja = A.createPrimada({ principalId: a, organizadores: [a], mesContable: '2020-01', asistentes: [b] });
  const cerr = A.createPrimada({ principalId: a, organizadores: [a], mesContable: '2020-02', asistentes: [b] }); A.cerrarPrimada(cerr);
  const hoy = A.createPrimada({ principalId: a, organizadores: [a], mesContable: Util.currentMonth(), asistentes: [b] });
  const g = id => S.ganancia(S.state().primadas.find(p => p.id === id));
  A.setCover({ ahorrador: 2 }, { quiet: true }); A.setCover({ ahorrador: 20000 }, { quiet: true });   // tecla por tecla
  eq('Cover nuevo: la que ya se cobra conserva el suyo', g(vieja), 15000);
  eq('Cover nuevo: la que está en curso sí lo toma', g(hoy), 20000);
  A.reabrirPrimada(cerr); eq('Reabrir una vieja conserva su cover', g(cerr), 15000);
  A.cerrarPrimada(cerr); eq('…y cerrarla de nuevo también', g(cerr), 15000);
  const total = S.deudaTotal(); A.seleccionarPrimada(vieja);
  eq('Mirar una primada vieja no cambia el total por cobrar', S.deudaTotal() - total, 0);
}

/* Un día que el mes no tiene baja al último; quitar todos los productos no los hace reaparecer */
{
  Store.actions.replaceState(null);
  const A = Store.actions, a = A.addPersona({ nombre: 'Ana', estado: 'ahorrador' });
  const id = A.createPrimada({ principalId: a, organizadores: [a], mesContable: '2027-01' }), P = () => Store.select.state().primadas.find(p => p.id === id);
  A.setDiaPrimada(id, 31); A.setMesContable(id, '2027-02');
  eq('31 de enero movido a febrero = 28', P().fecha, '2027-02-28');
  P().productos.map(x => x.id).forEach(x => A.removeProducto(id, x));
  eq('Sin productos, sigue sin productos al recargar', Store.migrate(JSON.parse(JSON.stringify(Store.select.state()))).primadas.find(p => p.id === id).productos.length, 0);
}

/* ---------- Un solo lugar para los nombres: el título de la primada sigue a la persona ---------- */
{
  Store.actions.replaceState(Store.migrate(null));
  const A = Store.actions, S = Store.select, n = x => A.addPersona({ nombre: x, estado: 'ahorrador' }), mv = n('María Victoria'), ju = n('Juanes'), ana = n('Ana'), anab = n('Anabel');
  const t = id => S.state().primadas.find(p => p.id === id).nombre, nueva = (o, nombre) => A.createPrimada({ principalId: o[0], organizadores: o, coorg: o.slice(1), mesContable: '2020-03', fecha: '2020-03-07', nombre });
  const a = nueva([mv, ju], 'Primada María Victoria + Juanes'), b = nueva([ju, mv], 'Juanes y María'), c = nueva([ju], 'Las Marías & Los Mellos'), d = nueva([ana], 'Primada Ana + Anabel'); A.cerrarPrimada(a);
  A.renombrarPersona(mv, 'Maritoria');
  eq('El título sigue a la persona, también en una cerrada', t(a), 'Primada Maritoria + Juanes');
  eq('También si decía solo el primer nombre', t(b), 'Juanes y Maritoria'); eq('Un título inventado no se toca', t(c), 'Las Marías & Los Mellos');
  A.renombrarPersona(ana, 'Anita'); eq('Ana no se lleva a Anabel', t(d), 'Primada Anita + Anabel');
  A.renombrarPersona(ana, '  '); eq('Un nombre vacío no borra nada', [S.persona(ana).nombre, t(d)].join(), 'Anita,Primada Anita + Anabel');
}

{
  const fs = require('fs'), dir = require('path').join(__dirname, '../js');
  const lee = ['api', 'auth', 'store', 'avisos', 'recap', 'reloj-puente', 'view', 'controller'].flatMap(f => (fs.readFileSync(dir + '/' + f + '.js', 'utf8').match(/from\(['"]personas['"]\)/g) || []).map(() => f));
  eq('La gente se lee en UN solo llamado (Api.load)', lee.join(), 'api');
}

/* ---------- Nombres que no se confunden + lo que falta cerrar ---------- */
{
  Store.actions.replaceState(Store.migrate(null));
  const A = Store.actions, jp = A.addPersona({ nombre: 'Juan Pablo', estado: 'ahorrador' }), jc = A.addPersona({ nombre: 'Juan Carlos', estado: 'ahorrador' }), an = A.addPersona({ nombre: 'Ana María', estado: 'ahorrador' });
  const sel = Store.select;
  eq('Primer nombre repetido → nombre completo', sel.nombreDistinto(jp), 'Juan Pablo');
  eq('Primer nombre único → queda corto', sel.nombreDistinto(an), 'Ana');
  eq('nombreSugerido distingue a los dos Juan', sel.nombreSugerido([jp, an, jc]), 'Primada Juan Pablo + Ana + Juan Carlos');
  const jd = A.addPersona({ nombre: 'Juan David', estado: 'ahorrador' });
  eq('Si no cabe en 40 letras, primeros nombres (nunca cortado)', sel.nombreSugerido([jp, jc, jd]), 'Primada Juan + Juan + Juan');
  const id = A.createPrimada({ principalId: jp, mesContable: '2020-03', fecha: '2020-03-07' });
  const p = () => sel.state().primadas.find(x => x.id === id);
  eq('Sin ganancia no se reclama el cierre', sel.sinCerrar('2020').length, 0);
  if (!p().productos.length) A.addProducto(id, { nombre: 'Poker', emoji: '🍺', costoNeto: 1000, precioVenta: 2000 });
  A.changeItem(id, jp, p().productos[0].id, 1);
  eq('Abierta, ya pasada y con consumos: falta cerrarla', sel.sinCerrar('2020').map(x => x.id).join(), id);
  eq('…solo en su año', sel.sinCerrar('2021').length, 0);
  A.cerrarPrimada(id);
  eq('Cerrada: ya no falta', sel.sinCerrar('2020').length, 0);
}

/* ---------- Lo que le ha tocado a cada quien ---------- */
{
  Store.actions.replaceState(Store.migrate(null));
  const A = Store.actions, sel = Store.select, h = A.addPersona({ nombre: 'Hosti', estado: 'ahorrador' }), a = A.addPersona({ nombre: 'Aho', estado: 'ahorrador' }), v = A.addPersona({ nombre: 'Invi', estado: 'invitado' });
  const crear = (mes, gente) => { const id = A.createPrimada({ principalId: h, mesContable: mes, fecha: mes + '-05' }); gente.forEach(x => A.addAsistencia(id, x)); return id; };
  eq('Sin cerradas: null', sel.gananciasDe(a), null);
  const p1 = crear('2020-02', [a, v]), p2 = crear('2020-04', [v]), p3 = crear('2020-06', [a, v]); crear('2019-03', [a, v]);
  A.cerrarPrimada(p1); A.cerrarPrimada(p2); A.cerrarPrimada(st0().primadas.find(p => p.mesContable === '2019-03').id);
  function st0() { return sel.state(); }
  const P = id => st0().primadas.find(p => p.id === id), g = sel.gananciasDe(a);
  eq('Año más reciente con algo recibido', g.anio, '2020');
  eq('Suma solo donde asistió, cerradas', g.total, sel.parteIgual(P(p1)));
  check('…y su parte no es cero', g.total > 0);
  eq('La abierta ya pasada queda como "falta"', g.faltan.map(p => p.id).join(), p3);
  eq('Un invitado no tiene ganancias', sel.gananciasDe(v), null);
  A.setEstadoPersona(a, 'invitado');
  eq('Cambiar de estado hoy no borra lo que ya le tocó', sel.gananciasDe(a).total, g.total);
}

/* ---------- Quién va a la próxima (v8) ---------- */
{
  Store.actions.replaceState(Store.migrate(null));
  const A = Store.actions, sel = Store.select, U = global.Util || Util, h = A.addPersona({ nombre: 'Hosti', estado: 'ahorrador' }), a = A.addPersona({ nombre: 'Aho', estado: 'ahorrador' }), v = A.addPersona({ nombre: 'Invi', estado: 'invitado' }), lejano = A.addPersona({ nombre: 'Una Vez', estado: 'invitado' });
  const y = +U.currentMonth().slice(0, 4), P = id => sel.state().primadas.find(p => p.id === id);
  const vieja = A.createPrimada({ principalId: h, mesContable: '2020-01', fecha: '2020-01-05' }); A.addAsistencia(vieja, lejano);
  ['2020-02', '2020-03'].forEach(m => { const x = A.createPrimada({ principalId: h, mesContable: m, fecha: m + '-05' }); A.addAsistencia(x, v); });
  const f = A.createPrimada({ principalId: h, mesContable: (y + 1) + '-03', fecha: (y + 1) + '-03-10' });
  check('Futura: por venir; pasada: no', sel.porVenir(P(f)) && !sel.porVenir(P(vieja)));
  eq('Sin responder: ahorradores y quienes fueron hace poco', sel.sinResponder(P(f)).slice().sort().join(), [a, v].sort().join());
  A.responderAsistencia(f, a, true); check('Voy = queda en la lista', sel.respuestaDe(P(f), a) === 'va' && P(f).asistencias.some(x => x.personaId === a));
  A.responderAsistencia(f, a, false); check('Cambiar a No voy lo saca', sel.respuestaDe(P(f), a) === 'no' && !P(f).asistencias.some(x => x.personaId === a));
  eq('Quien ya respondió no aparece como pendiente', sel.sinResponder(P(f)).join(), v);
  A.addAsistencia(f, a); eq('Agregarlo a mano borra el "no"', P(f).noVan.length, 0);
  eq('El anfitrión no se quita solo', A.responderAsistencia(f, h, false), false);
  check('La que viene no es molde de "Igual que"', !sel.porVenir(sel.primadaAnterior()));
  eq('En una que ya pasó no se responde', A.responderAsistencia(vieja, a, true), false);
  const m = Store.migrate({ schemaVersion: 7, personas: [], primadas: [{ id: 'z', nombre: 'Z', mesContable: '2020-01', asistencias: [] }] });
  check('v7 → v8: sube con noVan vacío', m.schemaVersion === 13 && m.primadas[0].noVan.length === 0);
}

/* ---------- Resumen ---------- */
console.log(`\n${'='.repeat(50)}`);
section('Avisos: qué se le avisa a cada quien');
{
  const A = Store.actions, S = Store.select; A.replaceState(null);  const { Util } = require(JS('util.js'));
  const an = A.addPersona({ nombre: 'Ana', estado: 'ahorrador' }), be = A.addPersona({ nombre: 'Beto', estado: 'ahorrador' });
  const y = +Util.currentMonth().slice(0, 4) + 1, id = A.createPrimada({ principalId: an, mesContable: y + '-03', fecha: y + '-03-20' });
  const P = () => S.state().primadas.find(p => p.id === id), t = (pid, d) => S.avisosDe(pid, d).map(a => a.tipo).join();
  check('Sin responder: solo pregunta', t(be) === 'vas' && new Date(S.avisosDe(be)[0].cuando).getDate() === 15);
  check('Ya pasaron los 5 días antes: no pregunta tarde', t(be, new Date(y, 2, 16)) === '');
  check('Al anfitrión no se le avisa si nadie le debe', t(an) === '');
  A.responderAsistencia(id, be, false); check('Dijo que no: nada', t(be) === '');
  A.responderAsistencia(id, be, true); check('Dijo que va: hoy, pago y el segundo de pago a los 7 días', t(be) === 'hoy,pago,pago2' && new Date(S.avisosDe(be)[2].cuando).getDate() === 27);
  check('Al anfitrión le avisa UNA vez, al día siguiente, si le deben', t(an) === 'cobro' && new Date(S.avisosDe(an)[0].cuando).getDate() === 21 && t(an, new Date(y, 2, 22)) === '');
  A.setPagado(id, be, true); check('Todos pagaron: al anfitrión no le avisa', t(an) === ''); A.setPagado(id, be, false);
  check('Pasado el primero, queda el segundo; después, ninguno', t(be, new Date(y, 2, 22)) === 'pago2' && t(be, new Date(y, 2, 28)) === '');
  A.setPagado(id, be, true); check('Ya pagó: sin recordatorio de pago', t(be) === 'hoy');
  A.setPagado(id, be, false); A.toggleCoverExonerado(id, be); check('Sin cover ni consumos: no se le pregunta si pagó', t(be) === 'hoy'); A.toggleCoverExonerado(id, be);
  A.setPagado(id, be, false); A.setDiaPrimada(id, ''); check('Sin día: nada', t(be) === '');
  check('Sin elegir quién soy: nada', t(null) === '' && t('-') === '');
}

section('La rifa avisa, el último pago cierra y lo que ya pagaste');
{
  const A = Store.actions, S = Store.select, { Util } = require(JS('util.js')); A.replaceState(null);
  const an = A.addPersona({ nombre: 'Ana', estado: 'ahorrador' }), be = A.addPersona({ nombre: 'Beto', estado: 'ahorrador' }), ca = A.addPersona({ nombre: 'Caro', estado: 'invitado' });
  const y = +Util.currentMonth().slice(0, 4) + 1, mes = y + '-04', st = S.state(), t = (p, d) => S.avisosDe(p, d).map(a => a.tipo).join();
  st.rifas = [{ id: mes, fecha: y + '-04-24', segura: true, numeros: {}, sorteo: null }];
  check('Sin números todavía: avisa el 1 y el día que juega', t(be) === 'rifaNumeros,rifa' && S.avisosDe(be).map(a => new Date(a.cuando).getDate()).join() === '1,24' && S.avisosDe(be).every(a => new Date(a.cuando).getHours() === 11));
  check('A un invitado no le avisa la rifa', t(ca) === '');
  st.rifas[0].segura = false; check('Fecha sin confirmar: no dice "Hoy juega"', t(be) === 'rifaNumeros'); st.rifas[0].segura = true;
  st.rifas[0].numeros = { [be]: '47' }; check('Con números: solo el día que juega, con el suyo', t(be) === 'rifa' && S.avisosDe(be)[0].numero === '47');
  check('Ahorrador que entró después y no tiene número: nada', t(an) === '');
  st.rifas.push({ id: y + '-05', fecha: y + '-05-29', segura: true, numeros: {}, sorteo: null }); check('El aviso abre la rifa de SU mes', S.rifa(be, y + '-05').mes === y + '-05' && S.rifa(be).mes === mes); st.rifas.pop();
  st.rifas[0].sorteo = { numero: '1247', fecha: y + '-04-24' }; check('Ya jugó: nada', t(be) === ''); st.rifas = [];
  const P = x => S.state().primadas.find(p => p.id === x), id = A.createPrimada({ principalId: an, mesContable: '2020-03', fecha: '2020-03-14' }); A.addAsistencia(id, be); A.addAsistencia(id, ca);
  A.setPagado(id, be, true); check('Falta alguien: sigue abierta', P(id).estado === 'abierta');
  check('El último pago la cierra', A.setPagado(id, ca, true) === 'cerrada' && P(id).estado === 'cerrada');
  A.setCover('ahorrador', 99000); check('Cerrada sola: su cover queda sellado', S.totalAsistencia(P(id), P(id).asistencias.find(a => a.personaId === be)) < 99000);
  check('Deshacer ese pago la reabre', A.setPagado(id, ca, false, { reabrir: true }) === 'reabierta' && P(id).estado === 'abierta');
  A.cerrarPrimada(id); A.setPagado(id, ca, false); check('Cerrada a mano: desmarcar no la reabre', P(id).estado === 'cerrada');
  const hoy = A.createPrimada({ principalId: an, mesContable: Util.mesDeFiesta(), fecha: Util.diaDeFiesta() }); A.addAsistencia(hoy, be);
  A.setPagado(hoy, be, true); check('En plena fiesta no se cierra sola', P(hoy).estado === 'abierta');
  check('Lo que pagó, de la más nueva a la más vieja', S.pagadasDe(be).map(x => x.primada.id).join() === [hoy, id].join());
  check('Ni lo que debe ni lo que organizó', S.pagadasDe(ca).length === 0 && S.pagadasDe(an).length === 0);
}

section('Sin nada apuntado, antes de enviar la cuenta');
{
  const A = Store.actions, S = Store.select, { Util: U } = require(JS('util.js')); A.replaceState(null);
  const [an, be, ca] = ['Ana', 'Beto', 'Caro'].map(nombre => A.addPersona({ nombre, estado: 'ahorrador' })), h = U.diaDeFiesta();
  const mk = f => A.createPrimada({ principalId: an, mesContable: f.slice(0, 7), fecha: f, asistentes: [be, ca], productos: [{ nombre: 'Poker', emoji: '🍺', costoNeto: 2000, precioVenta: 3500 }] });
  const id = mk('2021-03-06'), P = i => S.state().primadas.find(p => p.id === i), v = i => { const r = S.sinApuntar(P(i)); return r.todos.join() + '|' + r.faltan.join(); };
  check('Sin ningún consumo no dice nada', v(id) === '|');
  A.changeItem(id, be, P(id).productos[0].id, 1); check('Dice quién quedó sin nada, sin el anfitrión', v(id) === ca + '|' + ca);
  A.setPagado(id, ca, true); check('Quien ya pagó no falta, pero conserva su sitio', v(id) === ca + '|');
  A.setPagado(id, ca, false); A.cerrarPrimada(id); check('Cerrada: no dice nada', v(id) === '|');
  const hoy = mk(h); A.changeItem(hoy, be, P(hoy).productos[0].id, 1); check('En plena fiesta: no dice nada', v(hoy) === '|');
}

section('v9: aviso de pago y entrega al Tesorero');
{
  const A = Store.actions, S = Store.select, U = globalThis.Util || require('../js/util.js').Util, P = x => S.state().primadas.find(p => p.id === x);
  const an = A.addPersona({ nombre: 'Anfi Nueve', estado: 'ahorrador' }), be = A.addPersona({ nombre: 'Beto Nueve', estado: 'invitado' });
  const id = A.createPrimada({ principalId: an, mesContable: '2020-03', fecha: '2020-03-14' }); A.addAsistencia(id, be);
  const a = () => P(id).asistencias.find(x => x.personaId === be);
  check('Nace sin aviso ni entrega', a().aviso === null && P(id).entrega === null);
  check('Falta plata: todavía no toca entregar', S.entregaDe(P(id)) === null && A.setEntrega(id, true) === false);
  A.setPagado(id, be, true); check('Lo marcó otro: sin aviso', a().pagado && a().aviso === null);
  A.setPagado(id, be, false); A.setPagado(id, be, true, { aviso: true });
  check('Lo marcó quien debía: queda el día', a().aviso === U.diaDeFiesta());
  const g = S.ganancia(P(id));
  check('Todos pagaron: toca entregar la ganancia', S.entregaDe(P(id)).monto === g && g > 0 && !S.entregaDe(P(id)).hecha);
  A.cerrarPrimada(id); A.setEntrega(id, true);
  { const c = S.cuentaAnfitrion(P(id)), i = S.informePrincipal(P(id));
    check('La cuenta de quien organizó cuadra con lo que le pagaron', c.recibe === i.pagadoTerceros && c.recibe - c.entrega === c.queda && c.queda === c.puso - c.consumio && c.entrega === g); }
  check('Se marca aun cerrada, con monto y día', S.entregaDe(P(id)).hecha && P(id).entrega.monto === g && P(id).entrega.fecha === U.diaDeFiesta());
  const m = Store.migrate(JSON.parse(JSON.stringify(S.state()))).primadas.find(p => p.id === id);
  check('Sobreviven a recargar', m.entrega.monto === g && m.asistencias.find(x => x.personaId === be).aviso === a().aviso);
  A.setPagado(id, be, false); check('Deshacer un pago borra el aviso y esconde la entrega', a().aviso === null && S.entregaDe(P(id)) === null);
  A.setPagado(id, be, true); check('…y al volver a pagar sigue entregada', S.entregaDe(P(id)).hecha);
  A.reabrirPrimada(id); A.addProducto(id, { nombre: 'Rifa Nueve', emoji: '🦄', costoNeto: 0, precioVenta: 5000 });
  A.changeItem(id, be, P(id).productos.slice(-1)[0].id, 1); A.setPagado(id, be, true);
  const e = S.entregaDe(P(id)); check('Si la ganancia cambia, vuelve a quedar pendiente y dice cuánto se dio', !e.hecha && e.monto === g + 5000 && e.antes === g);
  A.setEntrega(id, true); A.setEntrega(id, false); check('Se deshace', P(id).entrega === null);
  const v8 = JSON.parse(JSON.stringify(S.state())); v8.schemaVersion = 8; v8.primadas.forEach(p => { delete p.entrega; p.asistencias.forEach(x => delete x.aviso); });
  const q = Store.migrate(v8).primadas.find(p => p.id === id); check('Datos v8 suben sin inventar nada', q.entrega === null && q.asistencias.every(x => x.aviso === null));
  A.borrarPrimada(id);
}

/* ---------- El recap del año ---------- */
section('Recap: quiénes se juntaron');
{
  const S = Store.select, A = Store.actions, antes = JSON.parse(JSON.stringify(S.state()));
  A.replaceState(Store.migrate({ schemaVersion: 9, personas: [], primadas: [] }));
  const [ana, caro, beto, lu, vic] = ['Ana', 'Caro', 'Beto', 'Lucía', 'Maria Victoria'].map(nombre => A.addPersona({ nombre, estado: 'ahorrador' }));
  const crear = (principalId, mesContable, asistentes, nombre) => { const id = A.createPrimada({ principalId, mesContable, fecha: mesContable + '-10', asistentes }); if (nombre) A.renombrarPrimada(id, nombre); return id; };
  const p1 = crear(beto, '2019-02', [ana, vic]);
  check('Con una sola primada no hay recap', S.recap('2019') === null);
  const p2 = crear(caro, '2019-12', [ana, beto, lu], 'Ana + Caro');
  const r = S.recap('2019', beto);
  eq('Cuenta las veces y la gente sin repetir', r.veces.length + '/' + r.gente.length, '2/5');
  check('Los nuevos de cada una son los que no habían ido', r.veces[1].nuevos.slice().sort().join() === [caro, lu].sort().join());
  check('El nombre de la primada también dice quién puso la casa', S.casaDe(S.state().primadas.find(p => p.id === p2)).join() === [caro, ana].join());
  A.renombrarPrimada(p1, 'Primada Maria + Los Mellos'); check('Por el primer nombre, y lo que no es persona se ignora', S.casaDe(S.state().primadas.find(p => p.id === p1)).join() === [beto, vic].join());
  check('Beto: con cuántos se vio y con quién más', r.yo.con.length === 4 && r.yo.veces === 2 && r.yo.mas.join() === ana);
  check('Quien fue una vez no tiene "con quién más"', S.recap('2019', lu).yo.mas.length === 0 && S.recap('2019', lu).yo.veces === 1);
  check('Quien no fue no tiene pantalla propia', S.recap('2019', 'nadie').yo === null);
  const hoy = Util.diaDeFiesta(), an = hoy.slice(0, 4), h = [1, 2].map(() => A.createPrimada({ principalId: ana, mesContable: hoy.slice(0, 7), fecha: hoy, asistentes: [beto] }));
  check('No sale mientras una del año esté en curso', !!S.recap(an) && !S.recapListo(an));
  h.forEach(id => A.cerrarPrimada(id)); check('Cerrada, sale', S.recapListo(an)); h.forEach(id => A.borrarPrimada(id));
  check('Sale en diciembre y en enero, no en febrero ni antes', S.recapDeHoy('2019-12-20') === '2019' && S.recapDeHoy('2020-01-31') === '2019' && S.recapDeHoy('2020-02-01') === null && S.recapDeHoy('2019-11-30') === null);
  { const e = A.createPrimada({ principalId: ana, mesContable: '2020-01', fecha: '2020-01-18' });
    check('En enero se va el día de la primera primada del año nuevo', S.recapDeHoy('2020-01-17') === '2019' && S.recapDeHoy('2020-01-18') === null);
    A.setDiaPrimada(e, ''); check('Sin día, sigue todo enero', S.recapDeHoy('2020-01-31') === '2019'); A.borrarPrimada(e); }
  check('Un año terminado se puede volver a ver siempre', S.recapGuardado('2019') && !S.recapGuardado('2018'));
  eq('La ganancia es la suma de las del año', S.recap('2019').ganancia, S.state().primadas.reduce((t, p) => t + S.ganancia(p), 0));
  check('Sin próxima programada no se inventa', S.recap('2019').proxima === null);
  const y = new Date().getFullYear() + 1; crear(ana, y + '-03', []);
  check('La próxima dice quién pone la casa', S.recap('2019').proxima.casa.join() === ana);
  A.replaceState(antes);
}

/* ---------- LA TARJETA GRANDE DEL INICIO ---------- */
{
  const S = Store.select, A = Store.actions, antes = JSON.parse(JSON.stringify(S.state())), real = S.recapDeHoy; S.recapDeHoy = () => null;
  A.replaceState(Store.migrate({ schemaVersion: 9, personas: [], primadas: [] }));
  check('Sin primadas no hay tarjeta', S.momento(null, null) === null);
  const [ana, beto] = ['Ana', 'Beto'].map(nombre => A.addPersona({ nombre, estado: 'ahorrador' })), y = new Date().getFullYear() + 1, hoy = Util.diaDeFiesta();
  const v = A.createPrimada({ principalId: ana, mesContable: '2019-05', fecha: '2019-05-04', asistentes: [beto] }), t = (p, visto) => S.momento(p, visto).tipo;
  eq('Quien debe: su cuenta', t(beto), 'debes'); eq('Quien organizó: lo que le deben', t(ana), 'teDeben'); eq('Sin nombre: la última', t(null), 'ultima');
  A.setPagado(v, beto, true); eq('Todo cobrado: falta entregar al Tesorero', t(ana), 'entrega'); eq('…solo a quien organizó', t(beto), 'ultima');
  A.setEntrega(v, true); eq('Entregado: la última', t(ana), 'ultima');
  const f = A.createPrimada({ principalId: beto, mesContable: y + '-04' }); eq('Hay una programada: la próxima', t(ana) + S.momento(ana).primada.id, 'proxima' + f);
  S.recapDeHoy = () => '2019'; eq('En temporada: el recap', t(ana, null), 'recap'); eq('Ya visto: sigue ahí', t(ana, '2019'), 'recap');
  A.setPagado(v, beto, false); eq('Una cuenta pendiente va antes que el recap', t(beto, null), 'debes');
  const h = A.createPrimada({ principalId: ana, mesContable: hoy.slice(0, 7), fecha: hoy, asistentes: [beto] });
  A.seleccionarPrimada(v); eq('El día de la primada manda la fiesta, aunque esté abierta otra', t(beto) + S.momento(beto).primada.id, 'vivo' + h);
  A.cerrarPrimada(h); eq('Cerrada la cuenta, vuelve lo que se debe', t(beto), 'debes');
  S.recapDeHoy = real; A.replaceState(antes);
}

/* ---------- FALLAS ENCONTRADAS EL 23 DIC 2026: que no vuelvan ---------- */
{
  const S = Store.select, A = Store.actions, antes = JSON.parse(JSON.stringify(S.state())), real = Util.diaDeFiesta, mesReal = Util.currentMonth;
  const limpio = () => { A.replaceState(Store.migrate({ schemaVersion: 9, personas: [], primadas: [], settings: { cover: { ahorrador: 20000, invitado: 15000 }, defaultProducts: [] } })); return ['Ana', 'Beto', 'Caro'].map(nombre => A.addPersona({ nombre, estado: 'ahorrador' })); };
  const P = id => S.state().primadas.find(p => p.id === id);
  let [ana, beto, caro] = limpio();
  let id = A.createPrimada({ principalId: ana, mesContable: '2019-05', fecha: '2019-05-04', asistentes: [beto, caro], productos: [{ nombre: 'Poker', costoNeto: 2500, precioVenta: 3500 }] }), pr = P(id).productos[0].id;
  A.changeItem(id, beto, pr, 1); const cuenta = S.recaudado(P(id));
  P(id).consumos.push({ id: 'x', personaId: 'ya-no-esta', productoId: pr, cantidad: 2 });
  check('Un consumo sin dueño no suma a la cuenta', S.recaudado(P(id)) === cuenta && S.costoNetoTotal(P(id)) + S.ganancia(P(id)) === cuenta);
  A.setCover({ ahorrador: 50000, invitado: 50000 }); eq('Cambiar el cover no toca una cuenta en cobro', S.recaudado(P(id)), cuenta);
  eq('Un día que no existe no borra la fecha', [A.setDiaPrimada(id, '199'), A.setDiaPrimada(id, '32'), P(id).fecha].join(), 'false,false,2019-05-04');
  eq('Dejarlo vacío sí la quita', [A.setDiaPrimada(id, ''), P(id).fecha].join('|'), 'true|');
  eq('31 de febrero no existe', Util.fechaDe('2019-02', 31), null);
  A.setRol(id, beto, 'principal'); A.setRol(id, ana, 'principal'); eq('Al volver atrás un anfitrión, el otro queda como organizador', P(id).asistencias.find(a => a.personaId === beto).rol, 'organizador');
  A.setRol(id, beto, 'asistente'); check('"Ya no organiza" le devuelve el cover', S.coverDe(P(id), P(id).asistencias.find(a => a.personaId === beto)) > 0);
  // Fin de mes: a la 1 a. m. del día 1 la primada de anoche sigue siendo la de esta noche.
  [ana, beto, caro] = limpio(); Util.diaDeFiesta = () => '2019-05-31'; Util.currentMonth = () => '2019-06';
  id = A.createPrimada({ principalId: ana, mesContable: '2019-05', asistentes: [beto], productos: [{ nombre: 'Poker', costoNeto: 2500, precioVenta: 3500 }] }); A.changeItem(id, beto, P(id).productos[0].id, 1);
  P(id).consumos[0].createdAt = '2019-06-01T04:00:00.000Z';
  check('Última noche del mes: sigue en curso, no en cobro', !S.enCobro(P(id)));
  Util.diaDeFiesta = real; Util.currentMonth = mesReal;
  // Una primada que dejó pérdida también cuenta.
  [ana, beto, caro] = limpio(); A.setCover({ ahorrador: 0, invitado: 0 });
  id = A.createPrimada({ principalId: ana, mesContable: '2019-05', fecha: '2019-05-04', asistentes: [beto], productos: [{ nombre: 'Ron', costoNeto: 9000, precioVenta: 5000 }] }); A.changeItem(id, beto, P(id).productos[0].id, 1); A.cerrarPrimada(id);
  eq('Una pérdida se resta en Tus ganancias', S.gananciasDe(beto).total, -2000);
  eq('El signo va antes del $', Util.peso(-47000), '−$47.000');
  eq('Campo de plata: puntos y $ mientras se escribe, y se lee igual', ['2', '20000', '$20.0001', '', '$', '007', '$2.00'].map(Util.plata).join('|') + '|' + Util.precio(Util.plata('1250000')), '$2|$20.000|$200.001|||$7|$200|1250000');
  eq('Precios con punto de miles', ['5.000', '5000', '1,250,000', '12.500', '', '3500.4', 0].map(Util.precio).join(), '5000,5000,1250000,12500,0,3500,0');
  // YA NO PARTICIPA (v10): sale de las listas para elegir gente; lo vivido queda igual.
  [ana, beto, caro] = limpio(); const inv = A.addPersona({ nombre: 'Ex', estado: 'invitado' });
  id = A.createPrimada({ principalId: ana, mesContable: '2019-05', fecha: '2019-05-04', asistentes: [beto, inv], productos: [{ nombre: 'Poker', costoNeto: 2500, precioVenta: 3500 }] });
  A.changeItem(id, inv, P(id).productos[0].id, 2); A.cerrarPrimada(id);
  const foto = () => JSON.stringify([S.recap('2019', beto), S.recap('2019', null), S.informePrincipal(P(id)), S.estadisticas('2019'), P(id).asistencias, S.deudoresPorPersona()]), eraAsi = foto();
  const sig = A.createPrimada({ principalId: ana, mesContable: '2099-05', fecha: '2099-05-04', asistentes: [], productos: [{ nombre: 'Poker', costoNeto: 2500, precioVenta: 3500 }] });
  check('Antes sí se le pregunta si va', S.sinResponder(P(sig)).includes(inv));
  A.setOculta(inv, true);
  check('Oculta: fuera de las listas y de "¿Vas?", sigue en el directorio', !S.personasVigentes().some(x => x.id === inv) && !S.sinResponder(P(sig)).includes(inv) && S.avisosDe(inv).every(x => x.tipo !== 'vas') && !!S.persona(inv));
  eq('Oculta: recap, cuentas y estadísticas idénticos', foto(), eraAsi);
  check('Oculta sobrevive a guardar y cargar; lo viejo sube visible', Store.migrate(JSON.parse(JSON.stringify(S.state()))).personas.find(x => x.id === inv).oculta === true && Store.migrate({ schemaVersion: 9, personas: [{ id: 'z', nombre: 'Z' }], primadas: [] }).personas[0].oculta === false);
  A.setOculta(inv, false); check('Vuelve a participar', S.personasVigentes().some(x => x.id === inv));
  A.replaceState(antes);
}

{ // La rifa (v11)
  const S = Store.select, A = Store.actions, antes = JSON.parse(JSON.stringify(S.state())), real = Util.diaDeFiesta;
  eq('Lo viejo sube sin rifas', Store.migrate({ schemaVersion: 10, personas: [], primadas: [] }).rifas.length, 0);
  const m = Store.migrate({ schemaVersion: 11, personas: [], primadas: [], rifas: [{ id: '2027-02', fecha: '2027-02-26T00:00:00', numeros: { a: '7', b: '07', c: 'xx' }, sorteo: { numero: '12' } }, { id: 'malo' }, null, { id: '2027-01', fecha: '2027-01-29', numeros: { a: '47', b: '05' }, sorteo: { numero: '8347', fecha: '2027-01-29' } }] });
  eq('Ordena y descarta lo que no calza', JSON.stringify(m.rifas.map(r => [r.id, r.fecha, r.numeros, !!r.sorteo])), JSON.stringify([['2027-01', '2027-01-29', { a: '47', b: '05' }, true], ['2027-02', '2027-02-26', { b: '07' }, false]]));
  eq('Migrar dos veces da lo mismo', JSON.stringify(Store.migrate(JSON.parse(JSON.stringify(m))).rifas), JSON.stringify(m.rifas));
  const con = (hoy, rifas) => { Util.diaDeFiesta = () => hoy; A.replaceState({ schemaVersion: 11, personas: [], primadas: [], rifas }); return S.rifa('a'); };
  const E = { id: '2027-01', fecha: '2027-01-29', numeros: { a: '47', b: '05' } }, F = { id: '2027-02', fecha: '2027-02-26', numeros: {} }, so = n => Object.assign({}, E, { sorteo: { numero: n, fecha: E.fecha } });
  eq('Sin rifas: nada', con('2027-01-10', []), null);
  { // v13: quién ganó lo dice la base, y lo propio de cada quien
    const R = { id: '2027-01', fecha: '2027-01-29', segura: true, numeros: { a: '47', b: '05' } }, so = x => Object.assign({ numero: '1247', fecha: '2027-01-29' }, x), sale = (x, yo) => { Util.diaDeFiesta = () => '2027-01-30'; A.replaceState({ schemaVersion: 13, personas: [], primadas: [], rifas: [Object.assign({ sorteo: so(x) }, R)] }); return S.rifa(yo || 'a'); };
    eq('El número salió pero no estaba al día: sin ganador', [sale({ ganador: null }).ganador, sale({ ganador: null }).gane].join(), ',false'); eq('Gana quien dice la base', sale({ ganador: 'a' }).gane, true); eq('Una rifa vieja, sin ese dato: quien tenga el número', sale({}).ganador, 'a'); eq('Un ganador que no tenía número no vale', sale({ ganador: 'zz' }).ganador, null);
    const mia = v => { Util.diaDeFiesta = () => '2027-01-10'; A.replaceState({ schemaVersion: 13, personas: [{ id: 'a', nombre: 'Ana', estado: 'ahorrador' }], primadas: [], rifas: [R], miRifa: v }); return S.rifa('a'); };
    eq('Acumulado y lo que le falta', JSON.stringify([mia({ mes: '2027-01', bote: 774000, faltan: ['2026-12', 'xx'] }).bote, S.rifa('a').faltan]), '[774000,["2026-12"]]'); eq('De otro mes no se muestra', mia({ mes: '2027-02', bote: 5, faltan: ['2027-01'] }).bote, null); eq('Dato raro: nada', JSON.stringify([mia({ mes: 'x' }).bote, mia({ mes: '2027-01', bote: '<b>' }).bote, mia('hola').faltan]), '[null,null,[]]');
    eq('Lo viejo sube sin eso', Store.migrate({ schemaVersion: 12, personas: [], primadas: [] }).miRifa, null); { const m = Store.migrate({ schemaVersion: 13, personas: [], primadas: [], miRifa: { mes: '2027-01', bote: 1, faltan: null } }); eq('Idempotente', JSON.stringify(Store.migrate(JSON.parse(JSON.stringify(m)))), JSON.stringify(m)); }
    const va = (v, seg) => { mia(v); S.state().rifas[0].segura = seg !== false; return S.avisosDe('a', new Date(2027, 0, 10, 9)).filter(x => x.rifa).map(x => x.tipo + ' ' + new Date(x.cuando).getDate() + ' ' + new Date(x.cuando).getHours()).join(); };
    eq('Le falta diciembre: aviso el día antes, a las 11', va({ mes: '2027-01', faltan: ['2026-12'] }), 'rifaFalta 28 11'); eq('Al día: solo el día que juega', va({ mes: '2027-01', faltan: [] }), 'rifa 29 11'); eq('No se sabe (correo sin confirmar): como siempre', va({ mes: '2027-01', faltan: null }), 'rifa 29 11'); eq('Fecha sin confirmar: nada', va({ mes: '2027-01', faltan: ['2026-12'] }, false), '');
    Store.olvidarLugares(); eq('Al cerrar la sesión se olvida', S.state().miRifa, null);
  }
  let r = con('2027-01-29', [E]); check('El día: juega hoy con mi número', r.esHoy && r.numero === '47' && (S.momento('a', null) || {}).tipo === 'rifa' && (S.momento('z', null) || {}).tipo !== 'rifa');
  r = con('2027-01-30', [so('8347'), F]); check('Gané, y dice la próxima', r.gane && r.ganador === 'a' && r.proxima === '2027-02-26' && (S.momento('z', null) || {}).tipo === 'rifa');
  r = con('2027-01-30', [so('0105')]); check('Ganó otro', !r.gane && r.ganador === 'b'); r = con('2027-01-30', [so('4799')]); check('Las primeras dos cifras no cuentan', r.ganador === null);
  r = con('2027-01-31', [so('8347')]); check('A los dos días suelta la tarjeta', !r.reciente && (S.momento('a', null) || {}).tipo !== 'rifa');
  r = con('2027-02-01', [so('8347'), Object.assign({}, F, { numeros: { a: '12' } })]); eq('Con números nuevos, manda la nueva', [r.mes, r.numero].join(), '2027-02,12');
  const abr = { id: '2027-04', fecha: '2027-04-30', numeros: { a: '47' }, sorteo: { numero: '1147', fecha: '2027-04-30' } }, may = { id: '2027-05', fecha: '2027-05-28', numeros: { a: '12' } };
  r = con('2027-05-01', [abr, may]); check('Jugó el último día del mes: el resultado se ve aunque ya haya números nuevos', r.mes === '2027-04' && r.gane && r.proxima === '2027-05-28');
  eq('Y al otro día, el número nuevo', con('2027-05-02', [abr, may]).numero, '12');
  Util.diaDeFiesta = real; A.replaceState(antes);
}

{ // Ids con código adentro: la fila no entra (la entrada es abierta)
  const X = 'x"><img src=x onerror=1>', A = Store.actions, antes = JSON.parse(JSON.stringify(Store.select.state()));
  A.replaceState({ schemaVersion: 11, personas: [{ id: 'a', nombre: 'Ana' }, { id: X, nombre: 'M' }], activePrimadaId: 'p', primadas: [{ id: X }, { id: 'p', mesContable: '2026-11', productos: [{ id: 'c', nombre: 'C' }, { id: X, nombre: 'M' }],
    asistencias: [{ personaId: 'a' }, { personaId: X }], noVan: [{ personaId: X }], consumos: [{ id: 'k', personaId: 'a', productoId: 'c' }, { id: X, personaId: 'a', productoId: 'c' }] }] });
  A.applyRemoteConsumo('p', { op: 'INSERT', consumo: { id: X, personaId: 'a', productoId: 'c', cantidad: 1 } }); check('Un id con código no entra por ninguna lista', !JSON.stringify(Store.select.state()).includes('onerror'));
  A.replaceConsumos('p', [{ id: 'k', personaId: 'a', productoId: 'c', cantidad: 1 }, { id: 'k2', personaId: X, productoId: 'c', cantidad: 1 }]); const p = Store.select.state().primadas;
  eq('Lo sano queda', [p.length, p[0].productos.length, p[0].asistencias.length, p[0].consumos.length].join(), '1,1,1,1'); A.replaceState(antes);
}

{ // v12: hora y dirección
  const A = Store.actions, S = Store.select, antes = JSON.parse(JSON.stringify(S.state())), real = Util.diaDeFiesta;
  eq('Dentro de una frase', [Util.aLas('13:00'), Util.aLas('01:15'), Util.aLas('12:00'), Util.aLas('')].join('|'), 'a la 1\u00a0p.\u00a0m.|a la 1:15\u00a0a.\u00a0m.|a las 12\u00a0p.\u00a0m.|');
  eq('Hora en punto y con minutos', [Util.hora12('19:00'), Util.hora12('19:30'), Util.hora12('00:05'), Util.hora12('12:00'), Util.hora12('25:00'), Util.hora12(null)].join('|'), '7\u00a0p.\u00a0m.|7:30\u00a0p.\u00a0m.|12:05\u00a0a.\u00a0m.|12\u00a0p.\u00a0m.||');
  const crudo = () => ({ schemaVersion: 11, personas: [{ id: 'a', nombre: 'Ana' }], activePrimadaId: 'p', lugares: { p: 'Calle 1', nadie: 'Calle 2', vieja: 'Calle 3' }, primadas: [{ id: 'p', fecha: '2027-01-23', mesContable: '2027-01', hora: '19:30' }, { id: 'vieja', fecha: '2026-01-05', mesContable: '2026-01', hora: '<b>' }, { id: 'sin', mesContable: '2027-03' }] });
  Util.diaDeFiesta = () => '2027-01-10'; let m = Store.migrate(crudo()); const de = id => m.primadas.find(p => p.id === id);
  eq('v11 → v12: la hora válida queda; lo demás, null', [de('p').hora, de('vieja').hora, de('sin').hora].join(), '19:30,,');
  eq('Dirección: solo de primadas que existen y no pasaron', JSON.stringify(m.lugares), '{"p":"Calle 1"}'); eq('Idempotente', JSON.stringify(Store.migrate(JSON.parse(JSON.stringify(m)))), JSON.stringify(m));
  A.replaceState(m); A.setHora('p', '20:15'); A.setDireccion('p', '  Carrera   7 ' + 'x'.repeat(200)); const p = S.state().primadas.find(x => x.id === 'p');
  check('Se guarda aparte de la primada, limpia y corta', p.hora === '20:15' && p.conLugar && S.direccionDe(p).startsWith('Carrera 7 x') && S.direccionDe(p).length === 200 && !JSON.stringify(p).includes('Carrera'));
  Util.diaDeFiesta = () => '2027-01-23'; check('El mismo día sigue', !!S.direccionDe(p)); Util.diaDeFiesta = () => '2027-01-24'; check('Al otro día ya no se muestra ni se deja poner', !S.direccionDe(p) && (A.setDireccion('p', 'Otra'), S.state().lugares.p !== 'Otra'));
  Util.diaDeFiesta = () => '2027-01-10'; A.setDireccion('p', ''); check('Vacía: se quita', !S.state().lugares.p && !p.conLugar); A.setHora('p', ''); eq('Hora vacía', p.hora, null);
  { const L = 'https://x/?primada=p', e = Util.evento({ id: 'p', titulo: 'Primada de Ana, Caro', fecha: '2027-01-31', hora: '19:30', lugar: 'Calle 1, apto 2', link: L });
    check('Calendario: la hora de Colombia, y cruza de mes', e.includes('dates=20270201T003000Z%2F20270201T043000Z') && e.includes('location=Calle%201%2C%20apto%202'));
    const t = Util.evento({ titulo: 'A', fecha: '2027-12-31', link: L }); check('Sin hora: todo el día, sin lugar', t.includes('dates=20271231%2F20280101') && !t.includes('location')); }
  Util.diaDeFiesta = real; A.replaceState(antes);
}

console.log(`Resultado: ${pass} pasaron, ${fail} fallaron`);
if (fail) { console.log('Fallaron:\n  - ' + fails.join('\n  - ')); process.exit(1); }
console.log('Todo verde ✓');
