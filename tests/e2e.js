/* ============================================================
   E2E — Flujo MVC del tab Primadas con clics REALES (jsdom)
   Carga index.html + js/*.js en orden, simula eventos de usuario y
   re-consulta el DOM tras cada render. Verifica el flujo completo:
   evento → acción → commit → render, y los invariantes vía UI.
   Correr:  node tests/e2e.js   (lo invoca `npm test` tras run.js)
   ============================================================ */
'use strict';

const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

const ROOT = path.join(__dirname, '..');

/* ---------- mini-harness ---------- */
let pass = 0, fail = 0; const fails = [];
function check(name, cond, extra) {
  if (cond) { pass++; console.log('  ✓ ' + name); }
  else { fail++; fails.push(name); console.log('  ✗ ' + name + (extra ? '  → ' + extra : '')); }
}
function eq(name, got, want) { check(name, got === want, `esperado ${JSON.stringify(want)}, obtuve ${JSON.stringify(got)}`); }
function section(t) { console.log('\n' + t); }

/* ---------- montar el documento ---------- */
// Quitamos los <script src> reales: inyectamos los módulos a mano (en orden) para
// controlar la ejecución y evitar el loader de recursos / fuentes CDN.
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8')
  .replace(/<script src="js\/[^"]+"><\/script>\s*/g, '');

const dom = new JSDOM(html, { runScripts: 'dangerously', pretendToBeVisual: true, url: 'http://localhost/' });
const { window } = dom;
const { document } = window;

// Esperar a que el documento termine de cargar: así, al inyectar los módulos,
// `document.readyState === 'complete'` y el bootstrap del controlador corre
// `start()` UNA sola vez (no por un DOMContentLoaded que ya pasó).
function ready() {
  return document.readyState === 'complete'
    ? Promise.resolve()
    : new Promise(res => window.addEventListener('load', res));
}

ready().then(async () => {
  window.localStorage.clear();   // arrancar de cero (defaultState)
  // La app pregunta con una hoja propia; `click` la responde con lo que diga este stub.
  // Stub que confirma siempre (simula que el usuario acepta el diálogo).
  window.confirm = () => true;
  // Orden real de carga (incluye el adaptador): config → util → api → store → view → controller.
  ['js/config.js', 'js/util.js', 'js/emojis.js', 'js/api.js', 'js/auth.js', 'js/store.js', 'js/avisos.js', 'js/recap.js', 'js/recap-video.js', 'js/reloj-puente.js', 'js/view.js', 'js/controller.js'].forEach(rel => {
    const s = document.createElement('script');
    s.textContent = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    document.body.appendChild(s);   // ejecuta sincrónicamente (runScripts:'dangerously')
  });
  // El bootstrap (controller start) es ASYNC y ahora DIFIERE la carga pesada ~650ms (para que la entrada del
  // splash respire). Esperamos a __appReady (lo pone iniciarApp al terminar) antes de manejar la app con clics.
  for (let i = 0; i < 400 && !window.__appReady; i++) {
    await new Promise(r => setTimeout(r, 10));
  }
  await runTests();
});

async function runTests() {

/* ---------- helpers de interacción ---------- */
const Store = window.Store;
const st = () => Store.select.state();
const q  = sel => document.querySelector(sel);
const qa = sel => Array.from(document.querySelectorAll(sel));
function click(elOrSel) {
  const el = typeof elOrSel === 'string' ? q(elOrSel) : elOrSel;
  if (!el) throw new Error('click: no existe ' + elOrSel);
  el.dispatchEvent(new window.Event('click', { bubbles: true }));
  // Las preguntas son una hoja de la app: `window.confirm` del test dice qué responder y recibe el texto.
  const si = q('[data-act="pregunta-si"]');
  if (si && el.isConnected === false) { const o = q('#overlay'); (window.confirm(o.querySelector('.sheet-title').textContent + ' ' + o.querySelector('.preg-txt').textContent) ? si : q('[data-act="pregunta-no"]')).dispatchEvent(new window.Event('click', { bubbles: true })); }
}
function setVal(elOrSel, value) {
  const el = typeof elOrSel === 'string' ? q(elOrSel) : elOrSel;
  if (!el) throw new Error('setVal: no existe ' + elOrSel);
  el.value = value;
  el.dispatchEvent(new window.Event('change', { bubbles: true }));
}
// MODELO 3 — Lista viva: la fila del asistente está SIEMPRE visible; tap = activar (reveal inline con
// chips + pago). activar(pid) es idempotente: activa solo si no está ya activa (sin .asis-reveal en su .asis).
// Asistentes = acordeón simétrico al Balance: puede estar colapsado (default cerrada; auto-colapsa post-pago).
function asisVisible() { return !!q('.asis-list'); }
function abrirAsis() { if (enDetalle() && !asisVisible()) { const t = q('[data-act="toggle-asis-panel"]'); if (t) click(t); } }
function activar(pid) {
  abrirAsis();                                  // si la sección está colapsada, ábrela primero
  const fila = q(`.asis-fila[data-pid="${pid}"]`);
  if (!fila) throw new Error('activar: no existe la fila de ' + pid);
  if (!fila.closest('.asis').querySelector('.asis-reveal')) click(fila);
}
// IA list→detalle: navegación home↔detalle por data-act (no tab bar, no #gearBtn estático).
function enDetalle() { return !!q('[data-act="open-config-primada"]'); }              // el nombre de la primada es el botón de configurar
function irHome() { for (let i = 0; i < 2 && q('[data-act="volver-home"]'); i++) click('[data-act="volver-home"]'); }   // detalle → Primadas → inicio
function irPrimadas() { irHome(); click('[data-act="open-primadas"]'); }
// Entrar al detalle de una primada desde el home (hero/historial). id por defecto = la activa.
function entrarDetalle(id) {
  id = id || st().activePrimadaId;
  irHome();
  if (!q(`[data-act="entrar-primada"][data-id="${id}"]`)) irPrimadas();
  const f = q(`[data-act="entrar-primada"][data-id="${id}"]`);
  if (!f) throw new Error('entrarDetalle: no hay hero/fila para ' + id);
  click(f);
}
// Config del EVENTO activo = nombre en la topbar → hoja config-primada: una lista; cada cosa se edita un toque adentro.
function abrirConfig(sub) {
  if (!enDetalle()) entrarDetalle();
  if (!q('#overlay') || q('#overlay').hidden) click('[data-act="open-config-primada"]');
  for (let a; (a = q('.back-link[data-act="config-sub"]'));) click(a);   // siempre desde la lista
  if (sub) click(`[data-act="config-sub"][data-sub="${sub}"]`);
}
function abrirConfigPersona(pid) { abrirConfig('asistentes'); click(`[data-act="config-persona"][data-pid="${pid}"]`); }
// Panel de Balance del detalle (IA list→detalle): debajo de la Lista viva, mismo scroll. Un chip lo
// despliega/colapsa. balanceVisible() = el panel (con Ganancia/Recaudo) está renderizado.
function balanceVisible() { return /class="(balance-panel|cierre)"/.test(q('#screen').innerHTML); }   // terminada: su cuenta, sin panel que plegar
function abrirBalance() { if (!balanceVisible()) click('[data-act="toggle-balance-panel"]'); }
function cerrarBalance() { if (balanceVisible() && q('[data-act="toggle-balance-panel"]')) click('[data-act="toggle-balance-panel"]'); }   // en cobro o terminada no hay qué plegar
// Al otro día de la fiesta (en cobro): ahí vive la lista por persona con sus círculos. `volver` la deja en la fecha que tenía.
const _fechas = {};
function alCobrar(id, volver) {
  const p = Store.select.state().primadas.find(x => x.id === id), d = new Date(window.Util.diaDeFiesta() + 'T12:00:00'); d.setDate(d.getDate() - 1);
  if (!volver) { _fechas[id] = p.fecha; p.fecha = d.toLocaleDateString('en-CA'); } else p.fecha = _fechas[id];
  Store.actions.seleccionarPrimada(Store.select.state().activePrimadaId);
}
// Ajustes GLOBALES = pantalla PLANA (⚙ del home): Personas · Cover · Legal · Versión · Cuenta, sin tabs.
function abrirGear() {
  irHome();
  if (!q('#overlay') || q('#overlay').hidden) click('[data-act="open-ajustes"]');
}
// Las secciones de Ajustes (per-ahorrador/per-invitado/cover/legal/version) son acordeones colapsados por
// defecto; expandir antes de tocar su contenido.
function abrirAjustesSec(sec) {
  const ir = q(`[data-act="perfil-sec"][data-sec="${/^per-/.test(sec) ? 'personas' : sec}"]`); if (ir) click(ir);
  const head = q(`[data-act="toggle-ajustes-sec"][data-sec="${sec}"]`);
  if (head && head.getAttribute('aria-expanded') !== 'true') click(head);
}

/* ============================================================ */
section('Arranque (IA list→detalle: HOME como pantalla de inicio)');
check('Store, View y Controller existen en window', !!window.Store && !!window.View && !!window.Controller);
check('Render inicial: HOME con estado vacío ("Tu primera primada")', /Tu primera primada/.test(q('#screen').innerHTML));
// Estado vacío: el home orienta al "+" de la topbar (único punto de creación). Sin selrow ni tab bar.
check('Estado vacío: NO hay selector legado (.selrow)', !q('#screen .selrow'));
check('Estado vacío: NO hay tab bar (#tabbar eliminado)', !q('#tabbar'));
check('Estado vacío: la topbar del home ofrece "+" (único punto de creación)', !!q('#topbar [data-act="new-primada"]'));
// ÚNICO punto de creación: "+" en la topbar del home → abre el wizard. Cancelar cierra y vuelve a la invitación.
click('[data-act="new-primada"]');
check('El wizard se abre desde el "+" del home', !!q('.wz'));
click('[data-act="wz-cancelar"]');
check('Cancelar el wizard cierra y vuelve a la invitación', q('#overlay').hidden && /Tu primera primada/.test(q('#screen').innerHTML));
eq('localStorage limpio → 0 personas', st().personas.length, 0);

/* ---------- 1. Directorio de personas (gear global interim → Personas) ---------- */
section('Personas: alta desde el gear global (⚙ → Personas)');
abrirGear(); check('Perfil sin sesión ni nombre: personas y cover, y nada de cuenta', !!q('[data-act="perfil-sec"][data-sec="cover"]') && !q('[data-act="cerrar-sesion"]'));
click('[data-act="perfil-sec"][data-sec="personas"]');
check('Pantalla Personas visible', !q('#overlay').hidden && /Agregar persona/.test(q('#overlay').innerHTML));
click('[data-act="open-nueva-persona"]');            // despliega el form al pie (sin cajas siempre abiertas)
setVal('#np-nombre', 'Ana'); click('[data-act="add-persona"]');
setVal('#np-nombre', 'Beto'); click('[data-act="set-np-estado"][data-estado="invitado"]'); check('Elegir el estado no borra el nombre', q('#np-nombre').value === 'Beto'); click('[data-act="add-persona"]');
eq('2 personas en el directorio', st().personas.length, 2);
const ana  = st().personas.find(p => p.nombre === 'Ana');
const beto = st().personas.find(p => p.nombre === 'Beto');
check('Ana es ahorradora, Beto invitado', ana.estado === 'ahorrador' && beto.estado === 'invitado');
click('[data-act="close-overlay"]');
check('Overlay cerrado', q('#overlay').hidden);

/* ---------- 2. Crear primada (queda incompleta) ----------
   El botón "+ Nueva primada" ahora abre el WIZARD (se prueba por clics en la sección 12).
   Aquí creamos una incompleta vía acción para cubrir el flujo de asignar principal por rol. */
section('Crear y seleccionar primada');
Store.actions.createPrimada({});
eq('1 primada creada', st().primadas.length, 1);
const prm = () => st().primadas[0];
check('Primada activa = la nueva', st().activePrimadaId === prm().id);
entrarDetalle();   // IA list→detalle: entrar al detalle para operar (la topbar muestra "sin anfitrión")
check('Incompleta: sin anfitrión en la topbar del detalle', /sin anfitrión/.test(q('#topbar').innerHTML));

/* ---------- 3. Agregar asistencias desde el directorio ---------- */
section('Asistencias desde el directorio');
click('[data-act="open-add-asis"]');   // abre la HOJA simple del directorio (overlay add-asis)
check('Hoja Agregar asistente abierta', !q('#overlay').hidden && /Agregar asistente/.test(q('#overlay').innerHTML));
// Agregar = UN solo gesto: cada fila tiene SOLO "Agregar" (la cortesía salió de acá; era confuso).
check('Hoja Agregar: NO hay atajo "Sin cover" (solo Agregar)', !q('[data-act="add-asistencia-cortesia"]') && !!q('[data-act="add-asistencia"]'));
// ALTA EN LÍNEA (auditoría de producto, sep 2026): alguien que NO está en el directorio se crea SIN salir
// de la hoja. Antes: 9 toques y 3 pantallas hasta Ajustes, cuyo form trae "Ahorrador" preseleccionado → el
// recién llegado entraba al REPARTO y pagaba el cover que no era, sin que nadie lo notara.
check('Hoja Agregar: ofrece crear a alguien nuevo (ya no manda a Personas)',
  !!q('[data-act="open-nuevo-asis"]') && !q('#overlay [data-act="open-personas"]'));
click('[data-act="open-nuevo-asis"]');
check('Alta en línea: el estado por defecto es INVITADO (no Ahorrador)',
  !!q('[data-act="set-nuevo-asis-estado"][data-estado="invitado"]').classList.contains('on')
  && !q('[data-act="set-nuevo-asis-estado"][data-estado="ahorrador"]').classList.contains('on'));
// Cambiar de chip re-renderiza: lo tecleado NO se puede perder.
q('#na-nombre').value = 'Tía Gloria';
click('[data-act="set-nuevo-asis-estado"][data-estado="ahorrador"]');
eq('Alta en línea: el nombre sobrevive al cambio de chip', q('#na-nombre').value, 'Tía Gloria');
click('[data-act="set-nuevo-asis-estado"][data-estado="invitado"]');
const personasAntesAlta = st().personas.length;
click('[data-act="add-asis-nuevo"]');
eq('Alta en línea: se creó 1 persona', st().personas.length, personasAntesAlta + 1);
const gloria = st().personas.find(x => x.nombre === 'Tía Gloria');
eq('Alta en línea: nace INVITADA (no entra al reparto ni paga cover de ahorrador)', gloria.estado, 'invitado');
check('Alta en línea: queda agregada a ESTA primada de una',
  !!prm().asistencias.find(x => x.personaId === gloria.id));
eq('Alta en línea: el snapshot de la asistencia también es invitado',
  prm().asistencias.find(x => x.personaId === gloria.id).estadoEnEseMomento, 'invitado');
check('Alta en línea: el form queda abierto y limpio para sumar otro', !!q('#na-nombre') && q('#na-nombre').value === '');
// Se saca del flujo: el resto de la suite cuenta asistencias y totales.
Store.actions.removeAsistencia(prm().id, gloria.id);
click(`[data-act="add-asistencia"][data-pid="${ana.id}"]`);   // un toque agrega
click(`[data-act="add-asistencia"][data-pid="${beto.id}"]`);
click('[data-act="close-overlay"]');
eq('2 asistencias', prm().asistencias.length, 2);
check('Snapshot inmutable: Ana=ahorrador, Beto=invitado en la asistencia',
  prm().asistencias.find(a => a.personaId === ana.id).estadoEnEseMomento === 'ahorrador' &&
  prm().asistencias.find(a => a.personaId === beto.id).estadoEnEseMomento === 'invitado');

/* ---------- 4. Asignar principal (INVARIANTE #2) ---------- */
section('Asignar principal — fix mínimo en Configurar › Asistentes (primada incompleta)');
// El ROL se fija al crear; el ÚNICO caso editable es asignar el principal de una primada INCOMPLETA
// (lista compacta agrupada). La config vive en el gear › tab Primada (Asistentes por defecto).
abrirConfig();
check('Configurar: lista de filas (nombre y fecha, anfitrión, productos) + personas agrupadas',
  ['nombre', 'anfitrion', 'productos', 'asistentes'].every(k => q(`[data-act="config-sub"][data-sub="${k}"]`)) && !q('#overlay [data-act="config-persona"]') && /^Asistentes\s*\d+$/.test(q('[data-sub="asistentes"]').textContent.trim()));
check('Configurar: nada destructivo ni "Hacer anfitrión" a la vista en la lista',
  !q('#overlay [data-act="remove-asistencia"]') && !q('#overlay [data-act="hacer-principal"]'));
check('Config-primada = SOLO config del evento (sin Calendario ni "Nueva primada")',
  !/data-act="new-primada"/.test(q('#overlay').innerHTML) && !/data-act="overlay-tab"/.test(q('#overlay').innerHTML));
check('Aviso "falta anfitrión" visible (incompleta)', /falta anfitrión/.test(q('#overlay').innerHTML));
// Beto es INVITADO → la UI NO le ofrece "Hacer principal" (INVARIANTE #2 por construcción).
abrirConfig('anfitrion');
check('Beto (invitado) también puede ser anfitrión', !!q(`[data-act="hacer-principal"][data-pid="${beto.id}"]`));
// Ana es ahorrador → sí se le ofrece. Click la hace principal.
click(`[data-act="hacer-principal"][data-pid="${ana.id}"]`);
eq('Ana es el principal', prm().organizadorPrincipalId, ana.id);
check('Ya no está incompleta', !Store.select.primadaIncompleta(prm()));
check('Snapshot de la llave Bre-B del principal en pago', 'breB' in prm().pago);
check('Elegir anfitrión vuelve a la lista, que ya lo nombra', !q('.back-link[data-act="config-sub"]') && /Ana/.test(q('[data-sub="anfitrion"]').textContent));
abrirConfig('anfitrion');
check('Completa: se puede CAMBIAR de anfitrión (Beto lo ofrece, Ana no)', !!q(`[data-act="hacer-principal"][data-pid="${beto.id}"]`) && !q(`[data-act="hacer-principal"][data-pid="${ana.id}"]`));
// La persona: corregir su estado y quitarla, con su nombre a la vista. El anfitrión no se puede quitar sin reemplazo.
abrirConfigPersona(beto.id);
check('Config › persona: estado en esta primada + quitar', !!q(`[data-act="set-estado-momento"][data-pid="${beto.id}"]`) && !!q(`[data-act="remove-asistencia"][data-pid="${beto.id}"]`));
abrirConfigPersona(ana.id);
check('Config › anfitrión: no se puede quitar, explica qué hacer', !q('[data-act="remove-asistencia"]') && /primero elegí otro anfitrión/.test(q('#overlay').textContent));
click('[data-act="close-overlay"]');

/* ---------- 5. Consumos ± (Lista viva: chips inline) ---------- */
section('Consumos (Lista viva): tap persona → chips; tap chip disponible = +1; chip consumido +/−');
// v6: la cantidad se cuenta desde consumos[] (Σ filas), no desde el viejo items{}.
const cervezas = () => (prm().consumos || []).filter(c => c.personaId === beto.id && c.productoId === 'cerveza').reduce((n, c) => n + (c.cantidad || 1), 0);
activar(beto.id);   // tap persona → reveal con chips inline (idempotente)
check('Lista viva: al activar aparece el reveal con chips', !!q(`.asis-fila[data-pid="${beto.id}"].on`) && !!q('.chips-viva'));
// Modelo 3: el primer consumo entra por el chip DISPONIBLE (tap = +1 = INSERT fila); mismo data-act item-plus.
click(`[data-act="item-plus"][data-pid="${beto.id}"][data-prod="cerveza"]`);   // 0→1
eq('Beto lleva 1 cerveza (chip disponible → +1)', cervezas(), 1);
// ORDEN ESTABLE: TODOS los productos son SIEMPRE la misma fila-stepper, en orden de catálogo; consumir solo
// cambia el ×N. Antes el producto SALTABA al grupo de arriba y todo se reacomodaba bajo el dedo (el punto que
// acababas de tocar pasaba a ser el +1 de OTRO producto). La fila en cero lleva .cero y muestra el precio.
check('El chip pasó a CONSUMIDO (.chip.has sin .cero, con ×N)',
  !!q(`.chip.has [data-act="item-plus"][data-pid="${beto.id}"][data-prod="cerveza"]`)
  && !q(`.chip.has.cero [data-act="item-plus"][data-prod="cerveza"]`)
  && /×1/.test(q('.chips-viva').textContent));
check('Orden estable: hay una fila por CADA producto del catálogo, consumido o no',
  qa('.chips-viva .chip.has').length === prm().productos.length);
check('Los NO consumidos son la MISMA fila, en cero (.chip.has.cero con precio y − inerte)',
  !!q('.chip.has.cero .chip-precio') && q('.chip.has.cero .chip-minus').disabled === true);
check('Ya NO existe la pastilla suelta de "disponible" (.chip sin .has)', !q('.chips-viva .chip:not(.has)'));
// MEJORAS MÍNIMAS (oct 2026): Enter en las hojas de alta. En el producto, Enter AVANZA y solo agrega desde la venta.
{
  click(`[data-act="open-add-prod"][data-pid="${beto.id}"]`);
  const enter = el => el.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  const nProd = prm().productos.length;
  if (q('[data-act="ver-vendidos"]')) click('[data-act="ver-vendidos"]');
  if (!q('#pn-nombre')) click('[data-act="otro-producto"]');
  setVal('#pn-nombre', 'Agua Cristal');
  enter(q('#pn-nombre'));
  check('Enter en el nombre del producto NO lo crea (pasaría con precio $0)', prm().productos.length === nProd && !q('#overlay').hidden);
  click('[data-act="close-overlay"]');
}
// PRODUCTO NUEVO desde la ficha (fricción reportada, oct 2026): agregar asistentes era obvio, agregar productos
// solo existía en ⚙ Configurar. Ahora la ficha de la persona lleva "+ Producto nuevo": crea y le apunta 1.
check('Ficha: lleva "+ Producto nuevo" al pie de la rejilla', !!q(`[data-act="open-add-prod"][data-pid="${beto.id}"]`));
{
  const nProdAntes = prm().productos.length;
  click(`[data-act="open-add-prod"][data-pid="${beto.id}"]`);
  check('Producto nuevo: la hoja pregunta qué pidió', new RegExp('¿Qué pidió ' + beto.nombre).test(q('#overlay').textContent));
  if (q('[data-act="ver-vendidos"]')) click('[data-act="ver-vendidos"]');
  if (!q('#pn-nombre')) click('[data-act="otro-producto"]');
  check('Producto nuevo: abre la hoja con el botón que nombra a quién se le apunta',
    !q('#overlay').hidden && new RegExp('Agregar y apuntar 1 a ' + beto.nombre).test(q('#overlay').innerHTML));
  setVal('#pn-nombre', 'Michelada');
  setVal('#pn-emoji', '🍹');
  setVal('#pn-costo', '3000');
  setVal('#pn-venta', '8000');
  click('#overlay [data-act="add-producto"]');
  const mich = prm().productos.find(x => x.nombre === 'Michelada');
  check('Producto nuevo: se crea en la primada', !!mich && prm().productos.length === nProdAntes + 1);
  eq('Producto nuevo: queda apuntado 1 a la persona de la ficha', Store.select.cantidadDe(prm(), prm().asistencias.find(x => x.personaId === beto.id), mich), 1);
  check('Producto nuevo: la hoja se cierra y el producto entra AL FINAL (no mueve la rejilla)',
    q('#overlay').hidden && prm().productos[prm().productos.length - 1].id === mich.id);
  // limpieza: se saca para no alterar los totales del resto del flujo
  Store.actions.changeItem(prm().id, beto.id, mich.id, -1);
  Store.actions.removeProducto(prm().id, mich.id);
}
// ANCLA DE SCROLL al cambiar de persona: la ficha anterior se colapsa (~716px con 11 productos) y la fila que
// tocaste saltaba hacia ARRIBA bajo el dedo (medido: 202px y 360px). La Vista compensa el scroll.
check('View.anclarFila existe y tolera datos faltantes (no rompe sin scroller)',
  typeof window.View.anclarFila === 'function'
  && (window.View.anclarFila('no-existe', 100), window.View.anclarFila(beto.id, null), true));
// Stepper [− 🍺×N +]: − a la izquierda, + EXPLÍCITO a la derecha (gesto universal), + cuerpo tappable.
check('Chip consumido: + explícito a la derecha (.chip-add) y − a su izquierda (.chip-minus)',
  !!q('.chip.has .chip-add') && !!q('.chip.has .chip-minus'));
check('Chip consumido: columnas fijas [nombre][−][×N +] y el hueco del − en cero no suma',
  [...document.querySelectorAll('.chip.has')].every(r => [...r.children].map(b => b.className).join() === 'chip-plus,chip-minus,chip-add'
    && r.children[1].dataset.act === 'item-minus'));
// El NOMBRE del producto NO desaparece al pasar de disponible a consumido: antes quedaba solo el emoji
// (🍺 ×1) y confundía al apuntar, sobre todo con un producto recién creado cuyo emoji aún no se reconoce.
const nomCz = prm().productos.find(x => x.id === 'cerveza').nombre;
check('Chip consumido MUESTRA el nombre del producto (no solo el emoji)',
  q('.chip.has .chip-plus').textContent.includes(nomCz));
// El nombre va en su PROPIO span (.chip-nom) para poder elidirse con "…" sin empujar el ×N ni el +:
// el stepper es de columnas fijas [−][nombre … ×N][+] y el + queda anclado al borde derecho.
check('Chip consumido: el nombre en su propio .chip-nom (columna elidible)',
  !!q('.chip.has .chip-nom') && q('.chip.has .chip-nom').textContent.includes(nomCz)
  && !!q('.chip.has .chip-q'));
// El chip consumido: + explícito y cuerpo = +1, − = −1 (mismo data-act item-plus/item-minus).
click(`[data-act="item-plus"][data-pid="${beto.id}"][data-prod="cerveza"]`);
eq('Beto lleva 2 cervezas (tap chip = +1)', cervezas(), 2);
click(`[data-act="item-minus"][data-pid="${beto.id}"][data-prod="cerveza"]`);
eq('El − corrige a 1 (borró la fila más reciente)', cervezas(), 1);
click(`[data-act="item-plus"][data-pid="${beto.id}"][data-prod="cerveza"]`);   // de vuelta a 2

// La fila dice qué lleva cada quien; el estado solo cuando es la excepción.
{ const sub = pid => q(`.asis-fila[data-pid="${pid}"] .asis-sub`).textContent.replace(/\s+/g, ' ');
  check('Fila: dice lo que lleva (×2)', /×2/.test(sub(beto.id)), sub(beto.id));
  const pr = Store.select.activePrimada();
  for (const a of pr.asistencias.filter(a => !Store.select.consumoDe(pr, a))) { const t = sub(a.personaId).trim();
    check('Fila sin consumos: dice de dónde sale su monto', a.rol === 'principal' ? /Anfitrión$/.test(t) : t === (a.rol !== 'asistente' ? 'Organiza' : Store.select.totalAsistencia(pr, a) ? 'Solo cover' : 'Sin cover'), t); } }
// Lo último apuntado: reemplaza al ⓘ por persona; quita ESA fila y la deja a la vista para rehacerla.
{ const pr = () => Store.select.state().primadas.find(x => x.id === Store.select.state().activePrimadaId), ui = window.Controller._ui;
  check('Ya no hay ⓘ por persona', !q('[data-act="toggle-auditoria"]'));
  click('[data-act="open-ultimo"]');
  const n = pr().consumos.length, filas = () => [...document.querySelectorAll('.ult-fila')];
  check('Lo último: una fila por consumo, lo más nuevo primero', filas().length === n && q('.ult-fila [data-id]').dataset.id === Store.select.ultimosConsumos(pr())[0].id);
  const id = filas()[1].querySelector('[data-id]').dataset.id, prev = pr().consumos.find(c => c.id === id);
  click(`[data-act="quitar-consumo"][data-id="${id}"]`);
  check('Deshacer: quita exactamente ese y la fila no se mueve', pr().consumos.length === n - 1 && !pr().consumos.some(c => c.id === id) && filas().length === n && filas()[1].classList.contains('no'));
  click(`[data-act="rehacer-consumo"][data-id="${id}"]`);
  check('Rehacer: vuelve para la misma persona y producto', pr().consumos.length === n && pr().consumos.filter(c => c.personaId === prev.personaId && c.productoId === prev.productoId).length === 2 && !q('.ult-fila.no'));
  click(`[data-act="quitar-consumo"][data-id="${id}"]`); check('Y se puede deshacer otra vez', pr().consumos.length === n - 1);
  click(`[data-act="rehacer-consumo"][data-id="${id}"]`);
  Store.actions.applyRemoteConsumo(pr().id, { op: 'INSERT', consumo: { id: 'cnsremoto', personaId: beto.id, productoId: 'cerveza', cantidad: 1, apuntadoPor: 'otro1', createdAt: new Date().toISOString() } });
  if (pr().consumos.some(c => c.id === 'cnsremoto')) {
    check('Lo que llega de otro celular se ofrece arriba sin correr las filas', filas().length === n && /Ver 1 nuevo/.test(q('.ult-sub').textContent));
    click('.ult-sub [data-act="open-ultimo"]'); check('Al tocarlo entra', filas().length === n + 1);
    check('De otra persona no se dice nada, y menos el correo', !/Otra persona|@|·\s*·/.test(q('.ult-fila').textContent) && !q('.ult-fila').querySelector('small'));
    check('Un renglón: nombre, emoji y hora; el emoji dice qué producto es', !!q('.ult-fila .ult-h') && !!q('.ult-fila [role="img"]').getAttribute('aria-label'));
    ui.apuntadores = { otro1: 'b@x.co' }; window.View.render(Store.select.state(), ui); check('El admin sí ve el correo', /b@x\.co/.test(q('.ult-fila').textContent)); ui.apuntadores = { otro1: beto.id }; window.View.render(Store.select.state(), ui); check('…y si ya eligió quién es, el nombre', q('.ult-fila .ult-id small').textContent === 'por ' + beto.nombre); ui.apuntadores = {};
    click('[data-act="quitar-consumo"][data-id="cnsremoto"]');
  } else check('el consumo remoto entró', false);
  click('[data-act="close-overlay"]');
}

/* ---------- 6. Cover automático + exoneración ---------- */
section('Cover automático por tipo + exoneración manual');
const betoAsis = () => prm().asistencias.find(a => a.personaId === beto.id);
eq('Cover de Beto (invitado) = 10.000 por defecto', Store.select.coverDe(prm(), betoAsis()), 10000);
const anaAsis = () => prm().asistencias.find(a => a.personaId === ana.id);
eq('Ana (principal) sin cover', Store.select.coverDe(prm(), anaAsis()), 0);

// Ganancia ANTES de exonerar: cover 10000 + margen 2*(3500-2500)=2000 → 12000
eq('Ganancia = cover + margen (12.000)', Store.select.ganancia(prm()), 12000);
// El Balance (resumen ejecutivo) vive en el PANEL, colapsado por defecto en una abierta → no aparece hasta desplegar.
check('Balance NO está con el panel colapsado', !/Ganancia/.test(q('#screen').innerHTML));
abrirBalance();
check('Balance visible al desplegar el panel (héroe Ganancia)', /Ganancia/.test(q('#screen').innerHTML));
// El resumen se ve COMPLETO al abrir (SIN acordeón interno, sin segundo toque): héroe + KPI + composición.
check('Balance: cifra héroe (.bal-amount) visible', !!q('.bal-amount'));
check('Balance EN LA FIESTA: "La cuenta va en" y cuánta gente, sin la lista ni los círculos',
  /La cuenta va en/.test(q('.bal-hero .bal-label').textContent) && !q('.bal-hero .por-cobrar') && !q('.balance-panel .bal-persona') && !q('.balance-panel [data-act="toggle-pagado"]')
  && q('.bal-amount').textContent === window.Util.peso(Store.select.informePrincipal(prm()).recaudadoTeorico));
check('Balance: "Ganancia y reparto" plegada en una línea, con el monto a la vista',
  q('.bal-gan').getAttribute('aria-expanded') === 'false' && q('.bal-gan-v').textContent === window.Util.peso(Store.select.ganancia(prm()))
  && !/<span>Margen<\/span>/.test(q('#screen').innerHTML));
click('[data-act="toggle-ganancia"]');
check('Ganancia y reparto: se despliega con Margen y sin notas',
  /<span>Margen<\/span>/.test(q('#screen').innerHTML) && !q('.bal-gan-det .bal-note'));
// LOTE B · CERRAR DESDE EL DETALLE CON DEUDA (auditoría de producto, sep 2026). Antes el único cerrar del
// detalle era el banner verde "Todos pagaron", que exige saldoPendiente 0 → con deuda había que volver al
// home. El caso real es el contrario (fiesta terminada, falta plata) e INV#4 lo permite: cerrar congela la
// cuenta pero sigue aceptando pagos. El link vive al pie del Balance, debajo de "Por cobrar $X".
check('Con DEUDA: el banner "Todos pagaron" NO está (exige saldo 0)',
  Store.select.informePrincipal(prm()).saldoPendiente > 0 && !q('.cerrar-cta'));
check('Con DEUDA: "Cerrar la cuenta" SÍ está, al pie del Balance',
  !!q('.balance-panel .cerrar-link[data-act="cerrar-primada"]')
  && /Cerrar la cuenta/.test(q('.balance-panel .cerrar-link').textContent));
// La confirmación NOMBRA la deuda: cerrar con saldo es válido (INV#4) pero el anfitrión debe saber con qué
// cierra. Se intercepta confirm() para leer el texto SIN cerrar (devuelve false).
{
  const pendAhora = Store.select.informePrincipal(prm()).saldoPendiente;
  const origConfirm = window.confirm; let visto = null;
  window.confirm = (m) => { visto = m; return false; };
  click('.balance-panel .cerrar-link[data-act="cerrar-primada"]');
  window.confirm = origConfirm;
  check('Cerrar con deuda: la confirmación dice cuánto queda por cobrar',
    !!visto && visto.includes(window.Util.peso(pendAhora))
    && /Solo quedan los pagos: faltan/.test(visto));
  eq('Cerrar con deuda: al cancelar, la primada sigue abierta', prm().estado, 'abierta');
}
check('Sobrante = 0 → NO se muestra (podado)', !/Sobrante/.test(q('#screen').innerHTML));
cerrarBalance();   // volver a operar

// CORTESÍA: NO hay toggle por fila (eso metía "Sin cover" en todas). Se exonera desde "+ Exonerar cover" al
// pie de Configurar › Asistentes → hoja con los que PAGAN cover; tap = exonerar/cobrar (toggle, check teal).
abrirConfig('asistentes');
check('Configurar › Asistentes: filas SIN toggle "Sin cover" por persona', !q('[data-act="toggle-exonerado"]'));
check('Pie ofrece "+ Exonerar cover" (hay quien paga cover)', !!q('[data-act="open-exonerar"]'));
click('[data-act="open-exonerar"]');   // abre la hoja de cortesía
check('Hoja Exonerar: Beto (paga cover) aparece', !!q(`[data-act="toggle-exonerado"][data-pid="${beto.id}"]`));
check('Anfitrión (Ana) NO aparece en Exonerar (cover-free por rol)', !q(`[data-act="toggle-exonerado"][data-pid="${ana.id}"]`));
check('Beto aún sin exonerar (.on ausente)', !q(`[data-act="toggle-exonerado"][data-pid="${beto.id}"].on`));
click(`[data-act="toggle-exonerado"][data-pid="${beto.id}"]`);   // exonerar por la UI
check('Beto exonerado vía la hoja Exonerar cover', betoAsis().coverExonerado === true);
check('Fila marcada ON (.on) tras exonerar', !!q(`[data-act="toggle-exonerado"][data-pid="${beto.id}"].on`));
eq('Cover de Beto ahora 0', Store.select.coverDe(prm(), betoAsis()), 0);
eq('Ganancia baja al margen puro (2.000)', Store.select.ganancia(prm()), 2000);
click('[data-act="close-overlay"]');   // cierra la hoja → vuelve al detalle
// "Muestra la excepción": en Configurar SOLO el exonerado lleva un tag tenue "sin cover".
abrirConfig('asistentes');
check('Configurar: los exonerados, en una línea "Sin cover"', qa('#overlay .sin-cover').length === 1 && q('#overlay .sin-cover').textContent === 'Sin cover: Beto');
click('[data-act="close-overlay"]');

/* ---------- 7. Balance = RESUMEN EJECUTIVO: héroe Ganancia + KPI parte igual + composición + cobro ---------- */
section('Balance resumen ejecutivo: héroe Ganancia, KPI parte igual, composición y cobro (sin Bre-B)');
const inf = Store.select.informePrincipal(prm());
check('Informe completo (ya hay principal)', inf.incompleta === false);
eq('Entrega al Tesorero = ganancia', inf.entregaTesorero, Store.select.ganancia(prm()));
eq('Parte igual a la única ahorradora (Ana) = ganancia', Store.select.parteIgual(prm()), 2000);
eq('Sobrante indivisible = 0', Store.select.sobranteFondo(prm()), 0);
Store.actions.setBreBPersona(ana.id, 'ana@bre-b');   // el anfitrión tiene llave → los deudores la verán en el cobro
alCobrar(prm().id);   // al otro día: la lista con círculos es del cobro
abrirBalance();
const cuerpo = q('#screen').innerHTML;
// COBRO PRIMERO (dic 2026): titular = Por cobrar $7.000 · cuántos pagaron · llave · una fila por persona.
check('Cobro: titular "Por cobrar" $7.000 en ámbar + "0 de 1 ya pagaron"',
  q('.bal-hero .bal-amount.por-cobrar').textContent === '$7.000' && /0 de 1 ya pagaron/.test(q('.bal-hero').textContent));
check('Cobro: llave Bre-B del anfitrión (hay deuda)', /class="bal-breb">Bre-B <span class="breb-val">ana@bre-b<\/span>/.test(cuerpo) && q('.bal-breb .copiar').dataset.llave === 'ana@bre-b');
check('Balance: el cobro va ANTES que la ganancia', cuerpo.indexOf('bal-lista') < cuerpo.indexOf('bal-gan'));
check('Recibo plegado: no hay desglose hasta tocar el nombre', !q('.bal-desglose'));
click(`[data-act="toggle-recibo"][data-pid="${beto.id}"]`);
check('Tocar el nombre abre SU recibo (con nombre de producto) y no marca pago',
  !!q('.bal-desglose') && /×2/.test(q('.bal-desglose').textContent) && betoAsis().pagado === false);
click(`[data-act="toggle-recibo"][data-pid="${beto.id}"]`);
check('Tocarlo de nuevo lo cierra', !q('.bal-desglose'));
// REPARTO: a QUIÉNES. El Anfitrión (Ana) aparece marcado; el monto se dice una vez, no por fila.
check('Ganancia y reparto: resumen "1 ahorrador · $X c/u" y Ana marcada Anfitrión',
  q('.bal-gan-det .bal-label').textContent === 'Reciben ' + window.Util.peso(Store.select.parteIgual(prm())) + ' cada uno' && (cuerpo.match(/cada uno/g) || []).length === 1
  && q('.bal-rep-list').textContent.split(',')[0] === ana.nombre && q('.bal-rep-list').children.length === 1);
check('Composición: Cover · Margen · Reembolso a Ana $5.000 atenuado (.bal-row.dim)',
  /<span>Cover<\/span>/.test(cuerpo) && /<span>Margen<\/span>/.test(cuerpo)
  && /class="bal-row"><span>Reembolso a Ana<\/span><b>\$5\.000/.test(cuerpo));
// "Ganancia" NO se repite como línea (solo el héroe); sin la plomería del auto-abono ni el reparto repetido.
check('Resumen sin "Ganancia" repetida, sin "Recaudo teórico/de terceros/del principal"',
  !/<span>Ganancia<\/span>/.test(cuerpo) && !/Recaudo teórico/.test(cuerpo)
  && !/de terceros/.test(cuerpo) && !/del principal/.test(cuerpo) && !/Recuperás/.test(cuerpo));
check('Balance: ni "Cuenta en curso" ni "provisional"', !/Cuenta en curso|provisional/i.test(cuerpo));
cerrarBalance();   // volver a operar (no contaminar tests siguientes)
alCobrar(prm().id, true);
cerrarBalance();

/* ---------- 7b. Informe compartible (template PNG) ---------- */
section('Compartir informe: trigger AL PIE del panel de Balance + template HTML (puro)');
// El botón "Compartir informe" se MOVIÓ de la topbar al final del panel de Balance (es lo que el informe muestra).
// Hay datos (Beto consumió) → aparece al desplegar el Balance. NO debe estar en la topbar.
abrirBalance();
// ENVIAR LA CUENTA: botón primario bajo el chip de Balance, FUERA del panel (visible con el panel colapsado),
// Con el panel abierto va bajo el total (dic 2026); plegado, bajo el chip. UNO solo siempre.
check('Enviar cuenta: con el panel abierto, bajo el total y antes de la lista',
  qa('[data-act="compartir-informe"]').length === 1 && !!q('.balance-panel .bal-hero + .cobro-cta[data-act="compartir-informe"]'));
cerrarBalance();
check('Enviar cuenta: con el panel plegado sigue a la vista, bajo el chip', !!q('.balance-dock > .cobro-cta[data-act="compartir-informe"]'));
abrirBalance();
check('Enviar cuenta: con deuda dice "Enviar cuenta de cobro" (sin repetir el monto del chip)',
  /Enviar cuenta de cobro/.test(q('.cobro-cta').textContent) && !/\$/.test(q('.cobro-cta').textContent));
// PEDIR LA LLAVE ANTES DE ENVIAR: con deuda y sin llave Bre-B en ningún lado, "Enviar cuenta de cobro" primero
// pide la llave (hoja 'llave') y la guarda en la PRIMADA (el directorio solo lo edita el admin).
{
  const prevPago = prm().pago.breB, prevPer = Store.select.persona(ana.id).breB;
  prm().pago.breB = null; Store.actions.setBreBPersona(ana.id, '');
  click('.cobro-cta');
  check('Sin llave y con deuda: enviar abre primero la hoja que pide la llave',
    !q('#overlay').hidden && !!q('#llave-breb') && /Llave Bre-B de/.test(q('#overlay').innerHTML));
  click('[data-act="guardar-llave-enviar"]');
  check('Llave vacía: no guarda y avisa', !q('#overlay').hidden && !prm().pago.breB);
  setVal('#llave-breb', '3001234567');
  click('[data-act="guardar-llave-enviar"]');
  check('Guardar y enviar: la llave queda en la primada y la hoja se cierra',
    prm().pago.breB === '3001234567' && q('#overlay').hidden);
  check('…y el informe ya sale con esa llave', /llave">3001234567/.test(window.View.informeTemplateHTML(prm())));
  prm().pago.breB = prevPago || null; Store.actions.setBreBPersona(ana.id, prevPer || '');
  if (window.View.llaveDe(prm())) {
    click('.cobro-cta');
    check('Con llave cargada: enviar NO pide nada', q('#overlay').hidden);
  }
}
check('Cerrar la cuenta: una línea al pie; qué hace lo dice la pregunta',
  q('.balance-panel .cerrar-zona').textContent.trim() === 'Cerrar la cuenta');
check('Informe ABIERTA: la nota dice "Cuenta al …" (ya no "Provisional")',
  /informe-nota">Corte: /.test(window.View.informeTemplateHTML(prm())) && !/Provisional/.test(window.View.informeTemplateHTML(prm())));
check('Trigger ya NO está en la topbar', !q('#topbar [data-act="compartir-informe"]'));
const informe = window.View.informeTemplateHTML(prm());
// El PERÍODO se deriva del mesContable de la primada (NO se hardcodea un mes: el test corría verde solo
// mientras el reloj estuviera en ese mes — era una bomba de tiempo que estalló al cambiar de mes).
check('Informe: UNA marca wordmark "Primad"+"app" (acento) + período', /informe-brand">Primad<span class="informe-brand-ac">app/.test(informe) && informe.includes('</svg><span>' + (prm().fecha ? window.Util.fechaCompleta(prm().fecha) : window.Util.monthYear(prm().mesContable))));
// DESGLOSE por persona (cover + ítems con subtotal, UNA línea atenuada bajo el nombre): cada quien sabe QUÉ se
// le cobra y la suma cuadra a ojo con el total de la derecha. No reemplaza nada; el nombre y el total siguen mandando.
// Cada fila de Cobro lleva su MINI RECIBO: partidas en filas (.informe-desglose > .informe-kv) con el NOMBRE del
// producto, la cantidad (.q) y el subtotal en columna. Reemplazó a la línea corrida sin nombre ni cifras alineadas.
const czInf = prm().productos.find(x => x.id === 'cerveza');
check('Informe v14: cada persona en UNA línea con emoji×N, y la leyenda única dice nombre y precio',
  informe.includes('informe-emo">' + czInf.emoji + '</span>×')
  && informe.includes('informe-ley-i">' + czInf.emoji + ' ' + czInf.nombre + ' ' + window.Util.peso(czInf.precioVenta))
  && !/informe-desglose/.test(informe));
// El título quita la palabra "Primada" (nombreCorto): deja SOLO los organizadores ("Primada Ana + Beto" → "Ana + Beto").
const nombreOrig = prm().nombre;
Store.actions.renombrarPrimada(prm().id, 'Primada Ana + Beto');
const tituloHTML = window.View.informeTemplateHTML(prm());
check('Informe: título sin "Primada", solo los organizadores ("Ana + Beto")',
  /informe-title">Ana \+ Beto</.test(tituloHTML) && !/informe-title">Primada/.test(tituloHTML));
Store.actions.renombrarPrimada(prm().id, nombreOrig);   // restaurar para el resto del flujo
// El informe sigue siendo un RESUMEN FINANCIERO: NO lleva un LISTADO de consumos (informe-prods). Lo que SÍ lleva
// (decisión de producto, sep 2026) es el MINI RECIBO por persona en Cobro: ahí el nombre del producto aparece como
// PARTIDA de lo que se le cobra a cada quien — no como catálogo. (Antes este test prohibía el nombre; cambió la regla.)
check('Informe: SIN listado de consumos (informe-prods); el nombre del producto solo en la leyenda',
  !informe.includes('informe-prods') && /informe-leyenda[^]*Costeñita/.test(informe));
// LA CUENTA al pie: Recaudo − Reembolso = Ganancia al Tesorero (teal), y de qué está hecha.
check('Informe: la cuenta al pie (Total − Reembolso anfitrión → Ganancia al Tesorero)',
  informe.includes('acc xl">' + window.Util.peso(Store.select.ganancia(prm())))
  && informe.includes('<span>' + (Store.select.informePrincipal(prm()).saldoPendiente > 0 ? 'Total de la cuenta' : 'Total recogido') + '</span><b>' + window.Util.peso(Store.select.informePrincipal(prm()).recaudadoTeorico))
  && informe.includes('Ganancia al Tesorero'));
check('Informe v14: "Cada uno recibe" va en la cabecera del grupo Ahorradores',
  new RegExp('informe-grupo-t">Ahorradores[^]*?Cada uno recibe</span><span class="informe-recibe-v">' + window.Util.peso(Store.select.parteIgual(prm())).replace(/[$.]/g, '\\$&')).test(informe)
  && !/informe-grupo-t">Invitados[^]*Cada uno recibe/.test(informe));
// El COBRO agrupa por estado y dice el Cover UNA vez por grupo (antes se repetía en cada persona).
check('Informe: COBRO agrupado por estado (Ahorradores / Invitados)',
  /informe-grupo-t">Ahorradores/.test(informe) && /informe-grupo-t">Invitados/.test(informe)
  && !/informe-stat/.test(informe));
// El Cover se anuncia SOLO si alguien del grupo lo paga: acá Beto (único invitado) está EXONERADO, así que
// el grupo Invitados no puede anunciar un cover que nadie pagó — y su fila lleva el tag "sin cover".
check('Informe: grupo con todos exonerados NO anuncia Cover (y la fila dice "sin cover")',
  Store.select.coverDe(prm(), betoAsis()) === 0
  && new RegExp('informe-grupo-t">Invitados</span><span class="informe-grupo-sub">1 persona<').test(informe)
  && /informe-ley-i"><svg[^]*?<\/svg>sin cover/.test(informe));
// El grupo de Ahorradores es el PADRÓN: incluye al ahorrador aunque su total sea 0 (co-organizador sin
// consumo), que antes desaparecía del documento.
check('Informe: el anfitrión aparece en el grupo de Ahorradores aunque no haya consumido',
  new RegExp('informe-nom">' + ana.nombre + '</span><span class="informe-anf">Anfitrión').test(informe));
check('Informe: la cuenta desglosa Cover · Margen y lleva el Reembolso anfitrión',
  /informe-comp">Cover \$[^<]* · Margen \$/.test(informe) && /<span>Reembolso anfitrión<\/span>/.test(informe));
check('Informe: Beto pendiente $7.000 en ámbar (.pend)',
  new RegExp('informe-asis pend">[^]*?informe-nom">' + beto.nombre + '[^]*?informe-total pend">\\$7\\.000<').test(informe));
check('Informe: "Por cobrar $X" (= saldo pendiente) ARRIBA, antes de las personas',
  informe.includes('pend xl">' + window.Util.peso(Store.select.informePrincipal(prm()).saldoPendiente))
  && informe.indexOf('pend xl') < informe.indexOf('informe-asis'));
// ABIERTA con deuda: el héroe sigue diciendo "Provisional", NO la nota ámbar (esa es de la cerrada).
check('Informe ABIERTA: sin nota "aún por cobrar" en el héroe', !/aún por cobrar/.test(informe));
// SIN footer "Generado con Primadapp" (se quitó: la marca aparecía de más). El wordmark de arriba basta.
check('Informe: SIN footer "Generado con Primadapp"', !/Generado con Primadapp/.test(informe) && !/informe-foot/.test(informe));
// 🔑 LLAVE BRE-B EN EL INFORME (decisión del PM REVERTIDA, sep 2026). Antes se excluía a propósito; en la
// práctica el PNG es lo que circula por el chat y quien debe lo mira JUSTO para pagar. Se muestra SOLO si hay
// saldo pendiente (con todo cobrado sobra) y solo si hay llave.
const prevBreB = prm().pago.breB;
prm().pago.breB = 'ana@bre-b';
const conSnap = window.View.informeTemplateHTML(prm());
check('Informe: con deuda y llave, el informe SÍ muestra la Bre-B del anfitrión',
  Store.select.informePrincipal(prm()).saldoPendiente > 0
  && /key-round|llave">/.test(conSnap)
  && new RegExp('<span>Pagale a ' + ana.nombre).test(conSnap)
  && /llave">ana@bre-b/.test(conSnap));
// Sin llave en NINGÚN lado (ni el snapshot de la primada ni la persona vigente, que es el respaldo) no se
// pinta el bloque: nada de un 🔑 vacío en el documento.
prm().pago.breB = '';
const prevBreBPersona = Store.select.persona(ana.id).breB;
Store.actions.setBreBPersona(ana.id, '');
check('Informe: sin llave en ningún lado, no se pinta el bloque (ni 🔑 vacío)',
  !/llave">/.test(window.View.informeTemplateHTML(prm())));
Store.actions.setBreBPersona(ana.id, prevBreBPersona || '');
prm().pago.breB = prevBreB || null;   // restaurar el snapshot
// View.shareInforme existe y es invocable (la captura/share real se prueba en navegador, no en jsdom).
check('View.shareInforme expuesta', typeof window.View.shareInforme === 'function');

/* ---------- 7b·2. TRANSPARENCIA: el anfitrión aparece en el COBRO cuando consume (✓, auto-saldado) ---------- */
section('Cobro transparente: el anfitrión (Ana) aparece como ✓ saldado, marcado "Anfitrión", cuando consume');
Store.actions.changeItem(prm().id, ana.id, 'cerveza', +1);   // el anfitrión consume → su total > 0
const totAna = Store.select.totalAsistencia(prm(), anaAsis());
check('Ana (anfitrión) consumió → total > 0', totAna > 0);
const infCons = window.View.informeTemplateHTML(prm());
// El anfitrión va en el Cobro como ✓ saldado (consumo en mano), marcado "Anfitrión", con su total visible.
check('Informe: el anfitrión (Ana) en el Cobro = ✓ + "Anfitrión" + su total',
  new RegExp('informe-nom">' + ana.nombre + '</span><span class="informe-anf">Anfitrión[^]*?informe-ck"><svg[^]*?informe-total ok">' + window.Util.peso(totAna).replace(/[$.]/g, '\\$&')).test(infCons));
alCobrar(prm().id); abrirBalance();
const balCons = q('.balance-panel').innerHTML;
check('Balance: el anfitrión (Ana) en el cobro = .bal-row.saldada + "Anfitrión" + su total',
  new RegExp('bal-row saldada[^]*' + ana.nombre + ' <span class="bal-rep-anf">Anfitrión').test(balCons)
  && new RegExp('Anfitrión</span></span><b class="pagado">' + window.Util.peso(totAna).replace(/[$.]/g, '\\$&')).test(balCons));
// El anfitrión no lleva check tocable (auto-saldado) pero SÍ reserva su columna: si no, su monto quedaría
// 48px por fuera de la columna de todos los demás.
check('Balance: el anfitrión reserva la columna del check, vacía (.asis-pay-sp)',
  !q(`.balance-panel .bal-pay[data-pid="${ana.id}"]`) && !!q('.balance-panel .bal-persona .asis-pay-sp'));
cerrarBalance(); alCobrar(prm().id, true);
Store.actions.changeItem(prm().id, ana.id, 'cerveza', -1);   // restaurar: Ana vuelve a total 0 (para el resto del flujo)
check('Restaurado: Ana (anfitrión) vuelve a total 0', Store.select.totalAsistencia(prm(), anaAsis()) === 0);

/* ---------- 7c. Orden por consumo (mayor total arriba) en app e informe ---------- */
section('Orden: cara Consumos ABIERTA = alfabético estable; "el que más debe, primero" = informe/Balance/cerrada');
cerrarBalance();   // volver a la cara Consumos
// ABIERTA: orden ESTABLE alfabético (decisión de producto, auditoría UX sep 2026): la fila NO salta de posición al
// apuntar y cualquiera se encuentra por nombre. Ana va antes que Beto AUNQUE Beto deba $7.000 y Ana $0. El "mayor
// total primero" sigue vivo donde es documento: Balance, informe y primada CERRADA (asistenciasPorConsumo).
const ordenDom = qa('[data-act="activar-asis"]').map(el => el.dataset.pid);
check('Consumos ABIERTA: alfabético estable (Ana antes que Beto aunque Beto deba más)',
  ordenDom.indexOf(ana.id) >= 0 && ordenDom.indexOf(ana.id) < ordenDom.indexOf(beto.id));
// Informe (cobro): pagados con ✓ teal (.ok) y "Todo cobrado" cuando no falta nadie. El orden pendiente→saldado
// es el mismo del Balance (ya cubierto en la sección 17). Marco a Beto pagado, verifico, y restauro.
Store.actions.setPagado(prm().id, beto.id, true);
const infPagado = window.View.informeTemplateHTML(prm());
check('Informe: pagado lleva ✓ + total teal (.informe-total ok)',
  /informe-ck"><svg/.test(infPagado) && infPagado.includes('informe-total ok'));
check('Informe: sin deuda → cobro-tot "✓ Todo cobrado" (.ok), sin "Por cobrar"',
  infPagado.includes('acc xl">Todos pagaron') && !infPagado.includes('pend xl') && !/llave">/.test(infPagado));
Store.actions.setPagado(prm().id, beto.id, false);   // restaurar (Beto debe) para el resto del flujo
check('Orden es presentación: Ana volvió a total 0 tras restaurar', Store.select.totalAsistencia(prm(), anaAsis()) === 0);

/* ---------- 7d. Pagar al ÚLTIMO deudor → colapsa Asistentes + DESPLIEGA el Balance (acordeones simétricos) ---------- */
section('Pagar al último deudor (saldo→0): se colapsa Asistentes y se ABRE el Balance');
// Primada ABIERTA: Asistentes ABIERTO (operar) / Balance COLAPSADO por defecto. Beto único deudor ($7.000).
// Al pagar él, saldo→0: el controller cierra su ficha (ui.activaPid=null), COLAPSA Asistentes (ui.asisOpen=false)
// y despliega el Balance (ui.balanceOpen=true) —el documento de cierre.
cerrarBalance(); abrirAsis();
check('Partida: primada abierta', prm().estado === 'abierta');
eq('Partida: Beto único deudor', Store.select.informePrincipal(prm()).saldoPendiente, 7000);
check('Partida: Asistentes abierto (operar)', asisVisible());
check('Partida: Balance colapsado (default abierta)', !balanceVisible());
activar(beto.id);
check('Ficha de Beto abierta (botón "Pagar" inline)', !!q(`[data-act="open-pagar"][data-pid="${beto.id}"]`));
click(`[data-act="open-pagar"][data-pid="${beto.id}"]`);
click(`[data-act="marcar-pagado"][data-pid="${beto.id}"]`);   // paga el ÚLTIMO → saldo 0
click('[data-act="close-overlay"]');
eq('Saldo pendiente = 0 tras pagar al último', Store.select.informePrincipal(prm()).saldoPendiente, 0);
check('Auto: la ficha se cierra (en la fiesta la lista sigue: es la página)', asisVisible() && !q('.asis.on') && !q(`[data-act="open-pagar"][data-pid="${beto.id}"]`));
check('Auto: el toggle de Asistentes no repite que todos pagaron (lo dice el Balance)', !q('.asis-toggle-ok') && !q('.asis-hint'));
check('Auto: el Balance se DESPLEGÓ solo (panel visible)', balanceVisible());
// restaurar para el resto del flujo: Beto vuelve a deber, ambos acordeones a estado de operación
Store.actions.setPagado(prm().id, beto.id, false);
cerrarBalance(); abrirAsis();
eq('Restaurado: Beto vuelve a deber 7.000', Store.select.informePrincipal(prm()).saldoPendiente, 7000);

/* ---------- 8. Cerrar congela consumos pero la UI sigue viva ---------- */
section('Cerrar cuenta (INVARIANTE #4): "Cerrar" salió de Config; congela consumos');
// P5 lote visual: "Cerrar" YA NO vive en Configuración. Es un CTA contextual que aparece arriba de la
// operación SOLO cuando todos saldaron. Mientras Beto deba (7.000), el CTA NO está y Config no lo ofrece.
check('CTA "Cerrar" ausente mientras Beto debe', !q('[data-act="cerrar-primada"]'));
abrirConfig();
check('Config-primada: 2 sub-tabs (Asistentes | Productos)',
  !q('#overlay').hidden && !!q('[data-sub="anfitrion"]') && !!q('[data-sub="productos"]'));
check('La config NO ofrece "Cerrar" (CTA contextual de la operación) ni "Eliminar"',
  !/data-act="cerrar-primada"/.test(q('#overlay').innerHTML) && !/data-act="borrar-primada"/.test(q('#overlay').innerHTML));
// EDITAR el NOMBRE de un producto SIN borrarlo (data-ch="nombre-producto", commitQuiet; consumos van por id).
abrirConfig('productos');
click('[data-act="toggle-cfg-prod"][data-id="cerveza"]');     // expandir la fila del producto
const czProd = () => prm().productos.find(x => x.id === 'cerveza');
const inpProd = q('[data-ch="nombre-producto"][data-id="cerveza"]');
check('Configurar › Productos: input de NOMBRE editable en la fila (sin borrar)', !!inpProd && inpProd.value === czProd().nombre);
const czCount = cervezas();
setVal(inpProd, 'club colombia');   // tecleado en minúscula → la regla lo pasa a Title Case
eq('Producto renombrado con regla Title Case ("Club Colombia")', czProd().nombre, 'Club Colombia');
check('El input refleja la regla al confirmar ("Club Colombia")',
  q('[data-ch="nombre-producto"][data-id="cerveza"]').value === 'Club Colombia');
eq('Mismo id tras renombrar (no se recrea el producto)', czProd().id, 'cerveza');
eq('Consumos del producto intactos (referencian el id)', cervezas(), czCount);
setVal(q('[data-ch="nombre-producto"][data-id="cerveza"]'), 'Costeñita');   // restaurar para el resto del flujo
eq('Nombre restaurado a "Costeñita"', czProd().nombre, 'Costeñita');
// EMOJI ÚNICO por primada: cambiar el emoji de Costeñita (🍺) al de Brownie (🍫) se BLOQUEA y revierte.
const inpEmoji = q('[data-ch="emoji-producto"][data-id="cerveza"]');
check('Configurar › Productos: input de EMOJI presente', !!inpEmoji);
setVal(inpEmoji, '🍫');   // 🍫 ya lo usa Brownie → bloqueado
eq('Emoji NO cambia (sigue 🍺): rechazado por duplicado', czProd().emoji, '🍺');
check('El input se revirtió al emoji original (🍺)', q('[data-ch="emoji-producto"][data-id="cerveza"]').value === '🍺');
setVal(q('[data-ch="emoji-producto"][data-id="cerveza"]'), '🥟');   // libre → OK
eq('Cambiar a un emoji libre (🥟): OK', czProd().emoji, '🥟');
setVal(q('[data-ch="emoji-producto"][data-id="cerveza"]'), '🍺');   // restaurar para el resto del flujo
eq('Emoji restaurado a 🍺', czProd().emoji, '🍺');
click('[data-act="close-overlay"]');
// El modelo permite cerrar con deuda (la UI lo gatea tras el CTA); aquí cerramos por acción para
// probar el congelado con un deudor pendiente (escenario de pago-tras-cerrar en 8b).
Store.actions.cerrarPrimada(prm().id);
cerrarBalance();   // forzar re-render de la operación
eq('Primada cerrada', prm().estado, 'cerrada');
const before = cervezas();
activar(beto.id);                                                // ver sus chips (solo lectura en cerrada)
check('Cerrada: sin chips +/− para apuntar (consumo congelado en la UI)',
  !q(`[data-act="item-plus"][data-pid="${beto.id}"]`) && !q(`[data-act="item-minus"][data-pid="${beto.id}"]`));
Store.actions.changeItem(prm().id, beto.id, 'cerveza', +1);      // y el modelo ignora el intento directo
eq('Consumo congelado tras cerrar (changeItem no-op en cerrada)', cervezas(), before);

/* ---------- 8b. Pago BINARIO vía UI con la cuenta CERRADA (INVARIANTE #4) ---------- */
section('Pago: "Pagar" → hoja con llave → "Ya pagué", con la primada cerrada');
// Beto exonerado, 2 cervezas → total 7.000, saldo 7.000 (no pagado)
eq('Saldo de Beto antes de pagar = 7.000', Store.select.saldoDe(prm(), betoAsis()), 7000);
// CHECK DE PAGO (un toque, sin abrir nada): el gesto del anfitrión chuleando quién pagó. Vive en el BALANCE
// —no en la lista de consumo— porque pagar es un momento distinto del consumo, casi siempre al día siguiente
// y mirando el Balance. Sigue activo con la primada CERRADA (INVARIANTE #4).
abrirAsis();
check('Consumos: la lista NO tiene check de pago (cobrar no se hace acá)', !q('.asis-list [data-act="toggle-pagado"]'));
abrirBalance();
const chkBeto = () => q(`.balance-panel [data-act="toggle-pagado"][data-pid="${beto.id}"]`);
check('Balance: Beto lleva check de pago, sin marcar', !!chkBeto() && !chkBeto().classList.contains('on'));
check('Balance: el anfitrión NO lleva check (está auto-saldado)', !q(`.balance-panel [data-act="toggle-pagado"][data-pid="${ana.id}"]`));
click(chkBeto());
eq('Un toque en el check marca pagado (sin desplegar la ficha)', betoAsis().pagado, true);
check('El check NO abrió la hoja "Pagar"', q('#overlay').hidden);
// Saldó al ÚLTIMO deudor → Asistentes se colapsa solo (mismo cierre simétrico que "Ya pagué"). La reabro.
abrirAsis();
check('El check queda marcado (.on)', !!chkBeto() && chkBeto().classList.contains('on'));
click(chkBeto());
eq('Otro toque lo deshace: Beto vuelve a deber', betoAsis().pagado, false);
activar(beto.id);                                          // la UI de pago vive en el reveal de la persona activa
click(`[data-act="open-pagar"][data-pid="${beto.id}"]`);   // abre la hoja "Pagar"
check('Hoja Pagar abierta (aún cerrada la primada): la abre otro, dice de quién es', !q('#overlay').hidden && /sheet-title">Cuenta de Beto/.test(q('#overlay').innerHTML));
// La hoja Pagar dice QUÉ está pagando (desglose bajo el monto): es el momento en que más importa saberlo.
// Beto está exonerado → SIN "Cover"; sus 2 cervezas = $7.000 = el total.
// La hoja Pagar trae el MINI RECIBO bajo el monto: filas con nombre de producto, ×N y subtotal. Beto está
// exonerado → SIN fila "Cover"; sus 2 cervezas = $7.000 = el total.
const czPag = prm().productos.find(x => x.id === 'cerveza');
const filasPag = [...document.querySelectorAll('.pagar-desglose .bal-row')].map(r => r.textContent);
check('Hoja Pagar: mini recibo (una fila "🍺 Costeñita ×2 $7.000"), sin Cover por exonerado',
  filasPag.length === 1 && filasPag[0].includes(czPag.nombre) && /×2/.test(filasPag[0]) && /\$7\.000/.test(filasPag[0]) && !filasPag.some(t => /Cover/.test(t)));
click(`[data-act="marcar-pagado"][data-pid="${beto.id}"]`); // cuenta de OTRO: círculo
check('Pagar, cuenta de otro: el círculo queda marcado y la hoja sigue abierta', !q('#overlay').hidden && q('[data-act="marcar-pagado"]').classList.contains('on') && q('[data-act="marcar-pagado"]').textContent.trim() === 'Ya pagó');
click(`[data-act="marcar-pagado"][data-pid="${beto.id}"]`);
eq('Otro toque lo deshace, sin salir de la hoja', betoAsis().pagado, false);
click(`[data-act="marcar-pagado"][data-pid="${beto.id}"]`);
eq('Beto marcado pagado', betoAsis().pagado, true);
eq('Saldo de Beto = 0 tras pagar', Store.select.saldoDe(prm(), betoAsis()), 0);
eq('Informe: recaudado real = 7.000', Store.select.informePrincipal(prm()).recaudadoReal, 7000);
eq('Informe: saldo pendiente = 0', Store.select.informePrincipal(prm()).saldoPendiente, 0);
click('[data-act="close-overlay"]');
check('Pagar al último también colapsa la ficha (incluso cerrada): "Deshacer" deja de estar inline',
  !q(`[data-act="set-no-pagado"][data-pid="${beto.id}"]`));
// El Balance se abrió solo al saldar al último: la fila de Beto trae su MINI RECIBO (.bal-desglose), el mismo
// bloque del informe y de la hoja Pagar — nombre de producto y ×N, sin salir del Balance.
click(`[data-act="toggle-recibo"][data-pid="${beto.id}"]`);
const balDesg = q('.balance-panel .bal-persona .bal-desglose');
check('Balance › Cobro: la persona lleva su mini recibo (.bal-desglose) con nombre de producto y ×N',
  !!balDesg && balDesg.textContent.includes(prm().productos.find(x => x.id === 'cerveza').nombre) && /×2/.test(balDesg.textContent));
// Deshacer (vuelve a deber) y re-marcar (queda pagado para la persistencia) — re-abro la ficha colapsada
activar(beto.id);
click(`[data-act="set-no-pagado"][data-pid="${beto.id}"]`);
eq('Deshacer: Beto vuelve a deber 7.000', Store.select.saldoDe(prm(), betoAsis()), 7000);
click(`[data-act="open-pagar"][data-pid="${beto.id}"]`);
{ const u = window.Controller._ui, y = u.yo; u.yo = beto.id; window.View.render(Store.select.state(), u);
  check('Si es tu cuenta sigue siendo el botón "Ya pagué"', q('[data-act="marcar-pagado"]').textContent.trim() === 'Ya pagué');
  click(`[data-act="marcar-pagado"][data-pid="${beto.id}"]`);
  check('"Ya pagué" marca y cierra la hoja', q('#overlay').hidden); u.yo = y; }
eq('Re-marcado pagado (persistencia)', betoAsis().pagado, true);

/* ---------- 8b·3. Feedback del pago: check en Consumos + el saldado SALE del cobro del Balance ---------- */
section('Pago saldado: check en Consumos; el Balance muestra solo quién DEBE (el saldado sale del cobro)');
// La lista de Consumos INFORMA quién saldó (chulo inline + nombre en teal) pero NO COBRA: el check de pago
// se quitó de la fila (decisión del PM, sep 2026) — pagar pasa mirando el BALANCE, no durante el consumo.
cerrarBalance(); activar(beto.id);
check('Consumos: la fila NO lleva check de pago (cobrar no se hace acá)',
  !!q(`.asis-list .asis-fila[data-pid="${beto.id}"]`) && !q('.asis-list [data-act="toggle-pagado"]'));
check('Consumos: el saldado SÍ se ve, con chulo inline (.asis-check)',
  /asis-check/.test(q('#screen').querySelector(`[data-act="activar-asis"][data-pid="${beto.id}"]`).innerHTML));
check('Consumos: la fila saldada lleva .asis-fila-id.saldado con ✓',
  !!q('#screen').querySelector(`.asis-fila[data-pid="${beto.id}"] .asis-fila-id.saldado`));
// UNA CIFRA MANDA (dic 2026): quien pagó se ATENÚA (.saldada); quien debe va en tinta plena, sin ámbar por fila.
const filaDe = pid => q('#screen').querySelector(`.asis-fila[data-pid="${pid}"]`);
check('Consumos: la fila de quien pagó va atenuada (.saldada)', filaDe(beto.id).classList.contains('saldada'));
Store.actions.setPagado(prm().id, beto.id, false);
check('Consumos: la fila de quien DEBE va en tinta plena (sin .saldada) y sin ámbar',
  !filaDe(beto.id).classList.contains('saldada') && !q('#screen').querySelector('.acc-amt.debe'));
check('Consumos: el anfitrión (auto-saldado) va atenuado', filaDe(ana.id).classList.contains('saldada'));
Store.actions.setPagado(prm().id, beto.id, true);   // restaurar el estado que espera el resto del flujo
// Balance: nadie debe → cobro = "✓ Todo cobrado" (sin "Por cobrar"); PERO el saldado NO desaparece —
// aparece con check teal + el monto que pagó, SIN rótulo (solo el color y el check lo dicen).
abrirBalance();
const tras = q('#screen').innerHTML;
check('Balance: nadie debe → cabecera "✓ Todo cobrado", sin "Por cobrar"',
  /bal-cobro-ok/.test(tras) && /Todo cobrado/.test(tras) && !/Por cobrar/.test(tras));
check('Balance: SIN deudor pendiente (Beto ya pagó, no .pend)',
  !new RegExp(beto.nombre + '</span><b class="pend"').test(tras));
check('Balance: 🔑 Bre-B OCULTA cuando todo está cobrado (nadie debe → no hace falta); si había llave, queda solo su hueco',
  [...document.querySelectorAll('.balance-panel .bal-breb')].every(n => n.classList.contains('hueco') && n.getAttribute('aria-hidden') === 'true'));
// El saldado SE CONSERVA: Beto con .bal-row.saldada (check teal + nombre) y su monto pagado ($7.000, teal).
check('Balance: Beto saldado presente (.bal-row.saldada nombre en teal)',
  !!q(`.bal-row.saldada[data-pid="${beto.id}"]`));
check('Balance: el saldado conserva su monto ($7.000) en teal (.pagado)',
  q(`.bal-row.saldada[data-pid="${beto.id}"] b.pagado`).textContent === '$7.000');
/* ---------- 8b·1c. CHULEAR EL PAGO DESDE EL BALANCE (decisión del PM, sep 2026) ---------- */
// El Balance era de SOLO LECTURA: se veía quién debe y su desglose, pero para marcar que pagó había que SUBIR,
// desplegar Asistentes y buscar a la persona. Al día siguiente (primada cerrada, alguien transfiere) el Balance
// es justo la pantalla donde uno está mirando. Es el MISMO control de la lista, viviendo también acá.
section('Balance › Cobro: el check de pago se puede tocar desde el propio Balance');
const payBal = pid => q(`.balance-panel .bal-pay[data-act="toggle-pagado"][data-pid="${pid}"]`);
check('Balance: la fila de la persona trae su check de pago', !!payBal(beto.id));
check('Balance: el check refleja el estado (Beto pagado → .on)', payBal(beto.id).classList.contains('on'));
check('Balance: el anfitrión NO lleva check (está auto-saldado)', !payBal(ana.id));
// Des-marcar DESDE el Balance: vuelve a deber y la cabecera de Cobro lo dice.
click(payBal(beto.id));
check('El aviso de pago trae la cifra ("vuelve a deber $X")', /vuelve a deber \$/.test(q('#toast').textContent));
check('Un toque en el Balance DES-marca el pago (vuelve a deber)',
  prm().asistencias.find(x => x.personaId === beto.id).pagado === false
  && Store.select.informePrincipal(prm()).saldoPendiente > 0);
check('La cabecera de Cobro pasa a "Por cobrar $X" sin salir del Balance',
  /Por cobrar/.test(q('.bal-hero').textContent) && !!q('.bal-hero .por-cobrar'));
check('Y el check queda vacío (pendiente)', !!payBal(beto.id) && !payBal(beto.id).classList.contains('on'));
// Volver a marcar DESDE el Balance: saldado otra vez.
click(payBal(beto.id));
check('Otro toque lo marca saldado de nuevo (sin abrir la hoja Pagar)',
  prm().asistencias.find(x => x.personaId === beto.id).pagado === true
  && Store.select.informePrincipal(prm()).saldoPendiente === 0 && q('#overlay').hidden);
check('El recibo por persona sigue ahí (el check no lo desplazó)', !!q('.balance-panel .bal-persona .bal-desglose'));
cerrarBalance();   // colapsar de nuevo (no contaminar tests posteriores)

/* ---------- 8b·2. CTA contextual "Todos pagaron · Cerrar primada" (P5 lote visual) ---------- */
section('CTA "Todos pagaron · Cerrar primada" aparece y cierra (P5)');
// Beto ya pagó → nadie debe (saldoPendiente 0) y hubo plata → el CTA debe ofrecerse en la operación.
Store.actions.reabrirPrimada(prm().id);
cerrarBalance();   // re-render de la operación
eq('Reabierta para probar el CTA', prm().estado, 'abierta');
check('Todos saldados (saldo pendiente 0)', Store.select.informePrincipal(prm()).saldoPendiente === 0);
const cta = q('[data-act="cerrar-primada"]');
check('CTA "Cerrar" presente cuando todos pagaron', !!cta && cta.classList.contains('cerrar-cta') && /Cerrar la cuenta/.test(cta.textContent) && qa('[data-act="cerrar-primada"]').length === 1);
click(cta);                                                      // cerrar por el CTA real
eq('Primada cerrada vía CTA', prm().estado, 'cerrada');
// PANEL por estado (IA list→detalle): al cerrar, el panel de Balance se DESPLIEGA solo (documento final);
// la Lista viva (Consumos) sigue presente arriba (congelada). El cálculo no cambia.
// Terminada (28 dic 2026): sin "Balance" que desplegar, la página ES la cuenta de quien organizó.
check('Terminada → la cuenta de quien organizó, a la vista', !!q('.cierre') && /le entrega al Tesorero/.test(q('.cierre .bal-label').textContent) && !q('[data-act="toggle-balance-panel"]'));
{ const c = Store.select.cuentaAnfitrion(prm()), $ = window.Util.peso, f = qa('.cierre-fila b').map(x => x.textContent);
  check('Le pagaron − entrega = le queda, con las cifras de la primada', f[0] === $(c.recibe) && f[1] === '− ' + $(c.entrega) && f[2] === $(Math.abs(c.queda)) && c.recibe - c.entrega === c.queda); }
check('Terminada: los asistentes, una sola vez, con su pago', new RegExp('Asistentes ' + prm().asistencias.length + 'Todos pagaron').test(q('.cierre-mas').textContent) && !q('[data-act="toggle-asis-panel"]') && !/Pagos/.test(q('.cierre-mas').textContent));
check('Si no sos quien organizó, no se te ofrece "Ya entregué"', !q('[data-act="toggle-entrega"]'));
// STATE-AWARE en CERRADA (documento final): SIN nota provisional; UN solo héroe = Ganancia, tono NEUTRO
// (ya no hay 2º héroe "Por cobrar"/"Entregado al Tesorero"). Nadie debe → sin bloque de cobro.
check('Cerrada: SIN nota "Provisional"', !/[Pp]rovisional/.test(q('#screen').innerHTML));
check('Cerrada: el pie del Balance ofrece "Reabrir la cuenta"',
  !!q('.cerrar-link[data-act="reabrir-primada"]')
  && /Reabrir la cuenta/.test(q('.cerrar-link').textContent));
// POR COBRAR en el HOME: una CERRADA con saldo pendiente ya no desaparece del radar. Con el dot gris se veía
// idéntica a una cobrada al 100% y la deuda se olvidaba al mes siguiente (auditoría de producto, sep 2026).
{
  const pid0 = prm().id;
  Store.actions.setPagado(pid0, beto.id, false);          // la cerrada queda debiendo
  irHome();
  const ficha = () => q('.ficha[data-act="open-cobrar"]').textContent;
  check('Inicio: la ficha "Por cobrar" lleva el total y cuántas personas', ficha().includes(window.Util.peso(Store.select.deudaTotal())) && /1 persona$/.test(ficha()));
  click('.ficha[data-act="open-cobrar"]');
  check('Hoja: el total y UNA lista de deudas, por persona',
    q('#overlay .cobrar-tot').textContent === window.Util.peso(Store.select.deudaTotal()) && qa('.cobrar-list').length === 1 && !!q(`.cobrar-fila[data-act="open-cuenta"][data-pid="${beto.id}"]`));
  check('Hoja: una sola primada debe → la fecha se dice una vez, al lado del total', /^1 persona, ./.test(q('.cobrar-nota').textContent) && !q(`.cobrar-fila[data-pid="${beto.id}"] .cobrar-quien`));
  click(`.cobrar-fila[data-pid="${beto.id}"]`);
  check('Tocar el nombre abre su cuenta', /Beto/.test(q('#overlay .sheet-title').textContent) && !q('.cobrar-list'));
  click('[data-act="close-overlay"]');
  check('…y al cerrarla se vuelve a la lista', !!q('#overlay .cobrar-list'));
  Store.actions.setPagado(pid0, beto.id, true);           // restaurar: sin deuda
  check('Hoja: al saldar la última, la fila sigue con ✓ y dice "Todo cobrado"', /Todo cobrado/.test(q('.cobrar-tot').textContent) && !!q('.cobrar-pay.on'));
  click('[data-act="close-overlay"]');
  check('Inicio: sin deuda, la ficha no sale', !q('.ficha[data-act="open-cobrar"]') && qa('.ficha').length > 0);
  irPrimadas();
  Store.actions.setPagado(pid0, beto.id, false);
  check('Primadas: la fila dice cuánto falta', /^faltan \$[\d.]+$/.test(q(`.hist-fila[data-id="${pid0}"] .hist-gan`).textContent.replace(/\s/g, ' ').replace('$ ', '$')));
  Store.actions.setPagado(pid0, beto.id, true);
  check('Primadas: saldada, ya no', !/faltan/.test(q(`.hist-fila[data-id="${pid0}"]`).textContent));
  click(`[data-act="entrar-primada"][data-id="${pid0}"]`);
  check('Desde Primadas, "‹" dice a dónde vuelve', /Primadas/.test(q('.topbar-back').textContent));
  click('[data-act="volver-home"]'); check('…y vuelve a la lista', !!q('.prims') && !enDetalle());
  irHome(); entrarDetalle(pid0);
  abrirBalance();
}
check('Terminada: la ganancia manda; pagos, reparto y asistentes en líneas plegadas',
  q('.bal-amount').textContent === window.Util.peso(Store.select.ganancia(prm())) && !q('.bal-lista') && !q('.bal-gan-det') && qa('.bal-gan').length === 2);
click('[data-act="toggle-ganancia"]'); check('El reparto se abre con un toque', /Reciben/.test(q('.bal-gan-det').textContent)); click('[data-act="toggle-ganancia"]');
click('[data-act="toggle-pagos"]'); check('Los asistentes también: todos, con sus círculos', !!q(`.bal-lista .bal-pay.on[data-pid="${beto.id}"]`) && qa('.bal-lista .bal-persona').length === prm().asistencias.length);
Store.actions.setPagado(prm().id, beto.id, false); check('Si alguien vuelve a deber, manda Por cobrar', !!q('.bal-amount.por-cobrar') && !q('[data-act="toggle-pagos"]'));
Store.actions.setPagado(prm().id, beto.id, true); check('…y mientras siga abierto la lista no se esconde bajo el dedo', !!q('.bal-lista') && /Todo cobrado/.test(q('#screen').textContent));
irHome(); entrarDetalle(prm().id); abrirBalance(); check('Al volver a entrar, otra vez el resultado', !!q('[data-act="toggle-pagos"]') && !q('.bal-lista'));
check('Terminada: sin "Por cobrar"/"Falta cobrar"',
  /Todos pagaron/.test(q('#screen').innerHTML) && !/Por cobrar/.test(q('#screen').innerHTML) && !/Falta cobrar/.test(q('#screen').innerHTML));
// ACTA DE CIERRE con deuda (INV#4: cerrada sigue aceptando pagos → también puede "des-pagarse"): el héroe deja
// de mentir por omisión — bajo "Ganancia · al Tesorero" va la nota ámbar "$X aún por cobrar" (Balance e informe),
// y el informe lleva la fecha exacta en la cabecera.
Store.actions.setPagado(prm().id, beto.id, false);
{
  const html = q('#screen').innerHTML;
  const pend = window.Util.peso(Store.select.informePrincipal(prm()).saldoPendiente);
  check('Cerrada con deuda: el Balance abre con "Por cobrar $X" en ámbar',
    html.includes('bal-amount por-cobrar">' + pend) && !/[Pp]rovisional/.test(html));
  const infC = window.View.informeTemplateHTML(prm());
  check('Cerrada con deuda: el informe abre con "Por cobrar $X" en ámbar y la Ganancia va "al Tesorero"',
    infC.includes('pend xl">' + pend) && infC.includes('Ganancia al Tesorero'));
  // Cabecera = fecha EXACTA si hay día ("Sáb, 12 sept 2026"); si no, el mes. Se prueba con ambas ramas.
  check('Informe: sin día → el mes en la cabecera',
    !prm().fecha && infC.includes('</svg><span>' + window.Util.monthYear(prm().mesContable)));
  const conDia = Object.assign({}, prm(), { fecha: prm().mesContable + '-12' });
  check('Informe: con día → fecha EXACTA en la cabecera (Util.fechaCompleta)',
    window.View.informeTemplateHTML(conDia).includes('</svg><span>' + window.Util.fechaCompleta(conDia.fecha)));
  check('Cerrada con deuda: "Por cobrar" va antes de los grupos', infC.indexOf('Falta por pagar') < infC.indexOf('informe-grupo'));
}
Store.actions.setPagado(prm().id, beto.id, true);   // restaurar
check('Cerrada sin deuda: la nota ámbar desaparece del héroe', !/aún por cobrar/.test(q('#screen').innerHTML));
cerrarBalance();           // la cara Consumos sigue accesible…
check('Cara Consumos accesible con la cuenta cerrada', /Asistentes/.test(q('#screen').innerHTML));
activar(beto.id);                                                // activar para ver sus chips (solo lectura)
check('…pero congelada: sin chips +/− (consumo solo-lectura)',
  !q(`[data-act="item-plus"][data-pid="${beto.id}"]`) && !q(`[data-act="item-minus"][data-pid="${beto.id}"]`));
check('Cerrada: el consumo se ve como chip de solo lectura (.chip.has.ro)', !!q('.chip.has.ro'));

/* ---------- 8c. Directorio: cambiar estado NO reescribe snapshots (INVARIANTE #1) vía UI ---------- */
section('Directorio: cambiar estado vigente conserva la historia (INV#1)');
eq('Snapshot de Beto en la asistencia = invitado', betoAsis().estadoEnEseMomento, 'invitado');
abrirGear(); click('[data-act="perfil-sec"][data-sec="personas"]');
check('Beto aparece en 1 primada (historia)', Store.select.aparicionesDe(beto.id) === 1);
// Acordeones colapsados por defecto: expandir "Invitados" (Beto es invitado) para llegar a su fila.
check('Personas: grupos colapsados por defecto (sin persona-fila visible)', !q('#overlay .persona-fila'));
abrirAjustesSec('per-invitado');
click(`[data-act="editar-persona"][data-pid="${beto.id}"]`);   // drill-in al detalle ENFOCADO de Beto
check('Detalle enfocado de Beto abierto (back + campos)', !!q('[data-act="cerrar-persona-edit"]') && !!q(`[data-ch="rename-persona"][data-pid="${beto.id}"]`));
click(`[data-act="set-estado-persona"][data-pid="${beto.id}"][data-estado="ahorrador"]`);
eq('Estado VIGENTE de Beto ahora = ahorrador', Store.select.persona(beto.id).estado, 'ahorrador');
{ const i = q(`[data-ch="rename-persona"][data-pid="${beto.id}"]`), t = () => q('#overlay .sheet-title').textContent, n0 = i.value, pon = v => { i.value = v; i.dispatchEvent(new window.Event('change', { bubbles: true })); };
  eq('La hoja se titula con su nombre', t(), n0); pon('Betico'); eq('Y cambia al renombrar', t(), 'Betico'); pon(n0); }
eq('Snapshot histórico INTACTO (sigue invitado)', betoAsis().estadoEnEseMomento, 'invitado');
check('Reparto no cambió: Beto sigue sin contar como ahorradora (snapshot)',
  Store.select.asistenciasAhorradoras(prm()).every(a => a.personaId !== beto.id));
// PERFIL: al salir de una persona se vuelve a Personas, y de ahí al Perfil.
click('[data-act="cerrar-persona-edit"]');
abrirAjustesSec('per-ahorrador');
check('Expandir Ahorradores muestra las filas (persona-fila)', !!q('#overlay .persona-fila'));
click('[data-act="perfil-sec"][data-sec=""]');
check('"‹ Perfil" vuelve, con la Política de Privacidad a la vista', !!q('#overlay [data-sec="cover"]') && !!q('#overlay a[href="privacy.html"]'));
// "Borrar mi cuenta" (Apple 5.1.1(v)) SOLO con sesión.
check('Sin sesión: no ofrece "Borrar mi cuenta"', !q('[data-act="borrar-mi-cuenta"]'));
const verPerfil = x => { window.View.render(st(), Object.assign({}, window.Controller._ui, { overlay: 'ajustes', perfilSec: null }, x)); return q('#overlay'); };
{ const o = verPerfil({ sesion: true, authEstado: 'in', admin: false, editor: false, yo: beto.id, miEmail: 'beto@x.co' });
  check('Con sesión: su nombre, su correo, cerrar sesión y borrar su cuenta', /Beto/.test(o.textContent) && /beto@x\.co/.test(o.textContent) && !!q('[data-act="cerrar-sesion"]') && !!q('[data-act="borrar-mi-cuenta"]'));
  check('Quien no edita no ve Personas ni Cover', !q('#overlay [data-sec="personas"]') && !q('#overlay [data-sec="cover"]'));
  verPerfil({ editor: false, perfilSec: 'personas', yo: beto.id }); check('…ni forzando la pantalla', !/Agregar persona/.test(q('#overlay').innerHTML));
  verPerfil({ editor: false, editPersonaId: ana.id, yo: beto.id }); check('…ni el detalle de otra persona', !q('#overlay [data-ch="rename-persona"]'));
  verPerfil({ sesion: true, editor: true, admin: false, editPersonaId: beto.id, correos: null }); check('Un editor no ve correos', !q('[data-act="soltar-persona"]'));
  verPerfil({ sesion: true, editor: true, admin: true, editPersonaId: beto.id, correos: { [beto.id]: 'beto@x.co' } }); check('Quien administra ve con qué correo entra', /beto@x\.co/.test(q('#overlay').textContent) && !!q('[data-act="soltar-persona"]')); }
click('[data-act="close-overlay"]');
check('Pantalla cerrada', q('#overlay').hidden);

/* ---------- 9. Navegación list→detalle + back stack ---------- */
section('Navegación list→detalle + back stack (pushState/popstate)');
irHome();
check('Home: hero de la activa + sin tab bar (#tabbar eliminado)', !!q('.hero-card') && !q('#tabbar'));
check('Home: la topbar ofrece solo "+" y el Perfil', qa('#topbar button').length === 2 && !!q('#topbar [data-act="new-primada"]') && !!q('#topbar [data-act="open-ajustes"]'));
entrarDetalle();
check('Entrar: vista detalle (← Inicio + Lista viva + chip de Balance)', enDetalle() && !!q('[data-act="toggle-balance-panel"], .cierre'));
check('Back stack: pushState dejó una entrada de detalle (history.state.lp)', !!(window.history.state && window.history.state.lp === 1));
// popstate (back del sistema): vuelve al home, NO sale de la PWA.
window.dispatchEvent(new window.PopStateEvent('popstate', { state: null }));
check('popstate (back del sistema) → vuelve al home', !enDetalle() && !!q('.hero-card'));
// ← Inicio en la topbar también vuelve.
entrarDetalle();
click('[data-act="volver-home"]');
check('← Inicio → vuelve al home', !enDetalle() && !!q('.hero-card'));
entrarDetalle();   // re-entrar: los tests siguientes operan sobre el detalle/modelo

/* ---------- 10. Persistencia (lo escrito quedó en localStorage v4) ---------- */
section('Persistencia');
const saved = JSON.parse(window.localStorage.getItem('laPrimada'));
check('localStorage tiene schemaVersion 13', saved && saved.schemaVersion === 13);
check('Persistió la primada con sus 2 asistencias', saved.primadas[0].asistencias.length === 2);
check('v6: el espejo local guarda consumos[] en la primada', Array.isArray(saved.primadas[0].consumos));

/* ---------- 11. Historial: abrir una primada vieja muestra valores CONGELADOS ---------- */
section('Historial: abrir una primada pasada muestra sus snapshots (no recalcula con hoy)');
const viejaId = Store.select.activePrimada().id;
const coverViejo = JSON.stringify(Store.select.activePrimada().cover);   // snapshot original (15.000/10.000)
// Cambiar el cover GLOBAL en Ajustes (no debe reescribir la vieja)
abrirGear('ajustes');
abrirAjustesSec('cover');   // acordeón Cover colapsado por defecto → expandir para editar
// BLINDAJE Android: el cover GLOBAL también se commitea EN VIVO (evento 'input', no espera al change/blur que
// en el dispositivo se perdía) y SIN re-render (mismo nodo input sobrevive → conserva foco).
const inpCovGlobalVivo = q('[data-ch="cover-ahorrador"]');
inpCovGlobalVivo.value = '17500';
inpCovGlobalVivo.dispatchEvent(new window.Event('input', { bubbles: true }));
eq('Cover global EN VIVO: el modelo se guarda SIN esperar al change (ahorrador = 17.500)', Store.select.state().settings.cover.ahorrador, 17500);
check('Cover global EN VIVO: NO se reconstruyó el overlay (mismo nodo input sobrevive → conserva foco)', q('[data-ch="cover-ahorrador"]') === inpCovGlobalVivo);
setVal('[data-ch="cover-ahorrador"]', '20000');
setVal('[data-ch="cover-invitado"]', '12000');
click('[data-act="close-overlay"]');
eq('Cover global cambiado a invitado 12.000', Store.select.state().settings.cover.invitado, 12000);
// Crear una primada nueva → toma el cover NUEVO (vía acción; el wizard se prueba en la sección 12)
Store.actions.createPrimada({});
const nuevaId = Store.select.activePrimada().id;
eq('La primada NUEVA toma el cover global nuevo (12.000)', Store.select.activePrimada().cover.invitado, 12000);
// El historial vive ahora en el HOME (hero la activa, lista las demás): tocar la vieja la abre.
irPrimadas();
check('Primadas: la vieja aparece en la lista (entrar-primada)', !!q(`[data-act="entrar-primada"][data-id="${viejaId}"]`));
click(`[data-act="entrar-primada"][data-id="${viejaId}"]`);
check('Al tocar la vieja se entra a su detalle', enDetalle());
eq('Se abrió la primada vieja', Store.select.activePrimada().id, viejaId);
eq('Su cover sigue CONGELADO (10.000, no 12.000)', Store.select.activePrimada().cover.invitado, 10000);
eq('Snapshot del cover idéntico al original', JSON.stringify(Store.select.activePrimada().cover), coverViejo);

/* ---------- 12. Wizard "Nueva primada" (3 pasos) por clics REALES ---------- */
section('Wizard Nueva primada: organizadores → productos → fecha → crear');
const primadasAntes = st().primadas.length;
// ÚNICO punto de creación: el "+" de la topbar del HOME (ya no hay gear › Calendario para crear).
irHome();
check('Home: "+" Nueva primada en la topbar', !!q('#topbar [data-act="new-primada"]'));
click('[data-act="new-primada"]');                          // abre el wizard
check('Wizard abierto (paso 1, overlay visible)', !q('#overlay').hidden && /¿Quién organiza\?/.test(q('#overlay').innerHTML));
check('Aún no se creó la primada (solo abrió el wizard)', st().primadas.length === primadasAntes);
// intentar avanzar sin principal → bloquea
click('[data-act="wz-siguiente"]');
check('Paso 1 sin principal NO avanza', /¿Quién organiza\?/.test(q('#overlay').innerHTML));
// elegir principal (Ana, ahorradora) + un co-organizador (Beto)
const toca = id => click(`[data-act="wz-org"][data-pid="${id}"]`), wz = () => window.Controller._ui.wizard;
check('Paso 1: todos los nombres a la vista, sin listas desplegables', q('#overlay').querySelectorAll('[data-act="wz-org"]').length === Store.select.personasVigentes().length && !q('#overlay select'));
check('Dice que el primero recibe los pagos', /Tocá primero a quien recibe los pagos/.test(q('#overlay').textContent));
toca(beto.id); check('El primero que se toca es el anfitrión', wz().principalId === beto.id && new RegExp(beto.nombre + ' recibe los pagos').test(q('#overlay').textContent));
toca(ana.id); check('El segundo organiza con él', wz().principalId === beto.id && wz().coorg.join() === ana.id);
toca(beto.id); check('Quitar al anfitrión: pasa a serlo el siguiente', wz().principalId === ana.id && !wz().coorg.length);
toca(ana.id); check('Sin nadie: vuelve a pedirlo', !wz().principalId && !q('[data-act="wz-org"].on')); toca(ana.id);
toca(beto.id);
click('[data-act="wz-siguiente"]');                         // → paso 2
check('Avanzó al paso 2 (productos)', /¿Qué se vende\?/.test(q('#overlay').innerHTML));
// quitar todos los productos y agregar uno desde cero
check('Cada producto es una línea, sin campos a la vista', qa('.wz-prod').length > 0 && !q('[data-wz]'));
let nProd = qa('.wz-prodrow').length;
click('[data-act="wz-prod-abrir"][data-i="0"]'); check('Tocar la línea abre los campos de ese solo', qa('[data-wz="nombre"]').length === 1);
click('[data-act="wz-prod-abrir"][data-i="1"]'); check('Abrir otro cierra el anterior', qa('[data-wz="nombre"]').length === 1 && !!q('[data-wz="nombre"][data-i="1"]'));
for (let i = 0; i < nProd; i++) { if (!q('[data-wz="nombre"][data-i="0"]')) click('[data-act="wz-prod-abrir"][data-i="0"]'); click('[data-act="wz-prod-remove"]'); }
click('[data-act="wz-prod-add"]');
const irMes = m => { for (let i = 0; i < 400 && window.Controller._ui.wizard.mesContable !== m; i++) click(`[data-act="wz-mes"][data-id="${window.Controller._ui.wizard.mesContable < m ? 1 : -1}"]`); };
const teclear = (sel, v) => { const n = q(sel); n.value = v; n.dispatchEvent(new window.Event('input', { bubbles: true })); };
const emo0 = () => q('[data-wz="emoji"][data-i="0"]').value;
teclear('[data-wz="nombre"][data-i="0"]', 'kosteñita');
eq('Wizard: el emoji aparece al escribir, aun con errores', emo0(), '🍺');
click('[data-act="wz-prod-add"]');
teclear('[data-wz="nombre"][data-i="1"]', 'Cerveza artesanal');
check('Wizard: la segunda cerveza recibe otro emoji', (e => e && e !== '🍺')(q('[data-wz="emoji"][data-i="1"]').value));
{
  const c1 = '[data-wz="costoNeto"][data-i="1"]', v1 = '[data-wz="precioVenta"][data-i="1"]', M = window.CONFIG.margenSugerido;
  teclear(c1, '5'); check('Wizard: con una cifra no propone venta', window.Util.precio(q(v1).value) === 0);
  teclear(c1, '5000'); eq('Wizard: el costo propone la venta', window.Util.precio(q(v1).value), 5000 + M);
  teclear(c1, '6000'); eq('Wizard: la propuesta sigue al costo', window.Util.precio(q(v1).value), 6000 + M);
  teclear(v1, '9000'); teclear(c1, '7000'); eq('Wizard: una venta puesta a mano no se toca', q(v1).value, '$9.000');
  teclear(v1, '0'); teclear(c1, '8000'); eq('Wizard: un 0 a mano es cortesía y se respeta', q(v1).value, '$0');
  const n1 = '[data-wz="nombre"][data-i="1"]', ant = window.Store.select.precioAnterior('Costeñita').precioVenta;
  teclear(v1, ''); teclear(c1, '8000'); teclear(n1, 'costenita'); eq('Wizard: costo antes que nombre → la venta de la última vez', window.Util.precio(q(v1).value), ant);
  teclear(n1, 'Cerveza artesanal'); eq('Wizard: y si deja de ser ese, costo más lo de siempre', window.Util.precio(q(v1).value), 8000 + M);
  teclear(v1, ''); teclear(c1, '0'); check('Wizard: sin costo no inventa venta', window.Util.precio(q(v1).value) === 0);
}
click('[data-act="wz-prod-remove"][data-i="1"]');
click('[data-act="wz-prod-abrir"][data-i="0"]');
const pv0 = () => q('[data-wz="precioVenta"][data-i="0"]').value, nota0 = () => q('.wz-step .prod-prev');
teclear('[data-wz="nombre"][data-i="0"]', 'costenita');
check('Wizard: propone el precio de la última vez y dice de cuándo es', window.Util.precio(pv0()) === window.Store.select.precioAnterior('Costeñita').precioVenta && !nota0().hidden && /última vez/.test(nota0().textContent));
teclear('[data-wz="nombre"][data-i="0"]', 'costenita limon');
check('Wizard: si deja de ser ese producto, el precio propuesto se va', window.Util.precio(pv0()) === 0 && nota0().hidden);
teclear('[data-wz="nombre"][data-i="0"]', 'pocker');
check('Wizard: mal escrito → propone el nombre bien', !q('.nom-prop').hidden && /Poker/.test(q('.nom-prop').textContent));
click('[data-act="usar-nombre"]');
check('Wizard: tocarlo lo corrige y la propuesta se va', q('[data-wz="nombre"][data-i="0"]').value === 'Poker' && q('.nom-prop').hidden);
{
  const c0 = q('[data-wz="costoNeto"][data-i="0"]').value, mar0 = () => q('.wz-mar');
  teclear('[data-wz="costoNeto"][data-i="0"]', '2000'); teclear('[data-wz="precioVenta"][data-i="0"]', '2000');
  check('Asistente: vender a lo que costó avisa mientras se escribe', mar0().classList.contains('cero') && /no deja ganancia/.test(mar0().textContent));
  teclear('[data-wz="precioVenta"][data-i="0"]', '3500');
  check('Asistente: dice cuánto deja', !mar0().classList.contains('cero') && /deja \$\s?1\.500/.test(mar0().textContent));
  teclear('[data-wz="costoNeto"][data-i="0"]', c0);
}
teclear('[data-wz="precioVenta"][data-i="0"]', '7777');
teclear('[data-wz="nombre"][data-i="0"]', 'costenita');
check('Wizard: un precio puesto a mano no se pisa', pv0() === '$7.777' && nota0().hidden);
setVal('[data-wz="nombre"][data-i="0"]', 'Cóctel');
setVal('[data-wz="emoji"][data-i="0"]', '🍹');
setVal('[data-wz="costoNeto"][data-i="0"]', '4000');
setVal('[data-wz="precioVenta"][data-i="0"]', '12000');
click('[data-act="wz-siguiente"]');                         // → paso 3
check('Avanzó al paso 3 (Fecha: mes + día opcional)', /¿Cuándo es\?/.test(q('#overlay').innerHTML) && !!q('.cal') && /sin día/.test(q('.cal-mes').textContent));
irMes('2026-06');
eq('Junio de 2026 empieza en lunes: el 1 va en la primera columna', q('.cal-d').style.gridColumnStart, '1');
click('[data-act="wz-dia"][data-id="2026-06-15"]'); check('El calendario dice el día elegido', /Junio 2026 lunes 15/.test(q('.cal-mes').textContent));
click('[data-act="wz-dia"][data-id="2026-06-15"]'); check('Tocarlo otra vez lo quita', /sin día/.test(q('.cal-mes').textContent));
click('[data-act="wz-dia"][data-id="2026-06-15"]'); click('[data-act="wz-mes"][data-id="1"]'); check('Pasar de mes suelta el día', !wz().fecha && wz().mesContable === '2026-07');
click('[data-act="wz-mes"][data-id="-1"]'); click('[data-act="wz-dia"][data-id="2026-06-15"]');
click('[data-act="wz-crear"]');                             // crear
check('Wizard cerrado tras crear', q('#overlay').hidden);
eq('Se creó 1 primada nueva', st().primadas.length, primadasAntes + 1);
const nueva = Store.select.activePrimada();
eq('Primada activa = la del wizard', nueva.id, st().primadas[0].id);
eq('Wizard: principal = Ana', nueva.organizadorPrincipalId, ana.id);
check('Wizard: NO incompleta (tiene principal)', !Store.select.primadaIncompleta(nueva));
eq('Wizard: 2 organizadores (Ana principal + Beto co-org)', nueva.asistencias.length, 2);
check('Wizard: Beto co-organizador (rol organizador)', nueva.asistencias.find(a => a.personaId === beto.id).rol === 'organizador');
eq('Wizard: 1 producto (Cóctel)', nueva.productos.length, 1);
eq('Wizard: producto Cóctel nombre', nueva.productos[0].nombre, 'Cóctel');
eq('Wizard: margen Cóctel = 8000', Store.select.margenProducto(nueva.productos[0]), 8000);

/* ---------- 12b. El link "Agregar en Personas" del wizard NO deja encerrado al usuario ---------- */
// Arranque en frío: sin ahorradores el wizard no deja avanzar y su único enlace ("Agregar en Personas")
// seteaba el overlay PERO render() evalúa `if (ui.wizard)` primero → el wizard seguía pintado encima y
// Ajustes nunca aparecía. Callejón sin salida en el primer minuto de la app (auditoría de producto, sep 2026).
section('Wizard: "Agregar en Personas" cierra el wizard y abre Ajustes (no deja encerrado)');
click('[data-act="volver-home"]');
click('[data-act="new-primada"]');
check('Wizard abierto', !q('#overlay').hidden && /wz-barra/.test(q('#overlay').innerHTML));
// El enlace se pinta en el paso 1 SOLO cuando no hay ahorradores (el arranque en frío). Aquí sí los hay,
// así que se verifica la RUTA del controller con el mismo data-act, con el wizard abierto: es el caso real.
const linkPers = q('#overlay').ownerDocument.createElement('button');
linkPers.setAttribute('data-act', 'open-personas');
q('#screen').appendChild(linkPers);
click(linkPers);
check('El wizard se CERRÓ (ya no se pinta encima)', !/wz-barra/.test(q('#overlay').innerHTML));
check('Ajustes quedó abierto y usable (+ Agregar persona a la vista)',
  !q('#overlay').hidden && !!q('[data-act="nueva-persona"], [data-act="open-nueva-persona"]'));
click('[data-act="close-overlay"]');
eq('Wizard: fecha = mes + día (2026-06-15)', nueva.fecha, '2026-06-15');
eq('Wizard: mes contable 2026-06', nueva.mesContable, '2026-06');
// cancelar un wizard nuevo no crea nada
const antesCancelar = st().primadas.length;
irHome(); click('[data-act="new-primada"]');
click('[data-act="wz-cancelar"]');
check('Cancelar el wizard cierra sin crear', q('#overlay').hidden && st().primadas.length === antesCancelar);

/* ---------- 13. Ciclo de vida simplificado: dot DERIVADO de actividad (sin estado 'programada') ---------- */
section('Lo que está por hacerse, en el inicio y en Primadas');
// PRÓXIMAS vs PASADAS en el HOME son RELATIVAS a la activa (por fecha, no por estado): una primada de mes
// POSTERIOR a la activa va en "Próximas", NO en "Pasadas" (bug reportado: Julio caía en Pasadas con Mayo activa).
function mesDesdeHoy(n) { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() + n); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'); }
const idMay13 = Store.actions.createPrimada({ principalId: ana.id, organizadores: [ana.id], mesContable: mesDesdeHoy(0) });
const idJul13 = Store.actions.createPrimada({ principalId: ana.id, organizadores: [ana.id], mesContable: mesDesdeHoy(1), fecha: mesDesdeHoy(1) + '-10' });
Store.actions.seleccionarPrimada(idMay13);   // la de este mes, activa
check('Modelo: la de este mes sin día y la que viene están por hacerse; la próxima es la primera',
  Store.select.porHacer(st().primadas.find(p => p.id === idJul13)) && Store.select.proxima().mesContable <= mesDesdeHoy(1));
irPrimadas();
check('Primadas: la que no llegó dice "Por venir" o su mes, no una ganancia', (t => t.includes(window.Util.monthName(st().primadas.find(p => p.id === idMay13).mesContable)) && !/\$/.test(t))(q(`.hist-fila[data-id="${idMay13}"]`).textContent) && /Por venir/.test(q(`.hist-fila[data-id="${idJul13}"]`).textContent));
irHome();
Store.actions.borrarPrimada(idJul13); Store.actions.borrarPrimada(idMay13);   // limpiar (no afectar el resto)
// ÚNICO punto de creación: "+" en la topbar del home (no hay "+" inline ni selector).
check('Home: "+" Nueva primada en la topbar (único punto de creación)', !!q('#topbar [data-act="new-primada"]'));
// Migración (tolerancia): inyectar un estado con una 'programada' histórica → carga como abierta autosanada.
const conProg = JSON.parse(JSON.stringify(Store.select.state()));
conProg.primadas.unshift({ id: 'prm_legacy_prog', nombre: 'Legacy', fecha: '', mesContable: '2026-11',
  organizadorPrincipalId: ana.id, pago: { breB: null }, cover: { ahorrador: 15000, invitado: 10000 },
  productos: [], asistencias: [{ personaId: ana.id, estadoEnEseMomento: 'ahorrador', rol: 'principal', coverExonerado: false, pagado: false }],
  consumos: [], estado: 'programada' });
Store.actions.replaceState(conProg);
const legacy = Store.select.state().primadas.find(p => p.id === 'prm_legacy_prog');
eq("Migración UI: 'programada' histórica → 'abierta'", legacy.estado, 'abierta');
check('Migración UI: autosana productos (no queda vacía)', legacy.productos.length > 0);

/* ---------- 14. "···" del home: Reabrir / Eliminar una primada (Fase 4) ---------- */
section('Home "···": Reabrir (si cerrada) / Eliminar (con confirmación), sin swipe');
// Creamos una primada nueva, la cerramos, y la operamos desde el "···" del home.
const idMenu = Store.actions.createPrimada({ principalId: ana.id, organizadores: [ana.id], mesContable: '2026-08', fecha: '2026-08-03' });
Store.actions.cerrarPrimada(idMenu);
irPrimadas();
check('Primadas: la fila ya no lleva "···"', !q('.row-menu') && !q('[data-act="primada-menu"]'));
const aConfig = () => { entrarDetalle(idMenu); click('[data-act="open-config-primada"]'); check('Nada que borre en la primera pantalla de Configurar', !q('#overlay [data-act="borrar-primada"]')); click('[data-act="config-sub"][data-sub="nombre"]'); };
entrarDetalle(idMenu);
check('Cerrada → se reabre desde adentro', !!q(`[data-act="reabrir-primada"][data-id="${idMenu}"]`));
click(`[data-act="reabrir-primada"][data-id="${idMenu}"]`);
eq('Reabrir → abierta', st().primadas.find(p => p.id === idMenu).estado, 'abierta');
irHome(); aConfig();
check('Eliminar vive en Nombre y fecha', !!q(`#overlay [data-act="borrar-primada"][data-id="${idMenu}"]`));
{
  const ui = window.Controller._ui, pinta = () => window.View.render(st(), ui); ui.admin = false; pinta();
  check('Quien no administra no ve Eliminar', !q('[data-act="borrar-primada"]') && !!q('#overlay [data-ch="mes-primada"]'));
  const ov = ui.overlay, vi = ui.view; ui.view = 'primadas'; ui.overlay = null; ui.eliminadas = [{ id: 7, nombre: 'Ana', fecha: '2026-08-03', mesContable: '2026-08', cuando: new Date().toISOString(), asistencias: [] }]; pinta();
  check('…ni lo eliminado', !q('.prims-elim')); ui.admin = true; pinta();
  check('Quien administra sí, con Recuperar', /3 ago · eliminada hoy/.test(q('.prims-elim').textContent) && !!q('[data-act="recuperar-primada"][data-id="7"]'));
  ui.eliminadas = null; ui.overlay = ov; ui.view = vi; pinta();
}
const antesBorrar = st().primadas.length;
click(`[data-act="borrar-primada"][data-id="${idMenu}"]`);   // confirm() stubbeado a true
eq('Eliminar desde el "···" borra la primada', st().primadas.length, antesBorrar - 1);
check('Menú se cerró tras eliminar', q('#overlay').hidden);

/* ---------- 15. Nombre de la primada: suma TODOS los organizadores + editable en Configurar ---------- */
section('Nombre: suma de TODOS los organizadores (no capa en 2) + edición manual');
const caroId = Store.actions.addPersona({ nombre: 'Caro', estado: 'ahorrador' });
eq('nombreSugerido con 3 organizadores los suma a todos',
  Store.select.nombreSugerido([ana.id, beto.id, caroId]), 'Primada Ana + Beto + Caro');
const id3 = Store.actions.createPrimada({ principalId: ana.id, organizadores: [ana.id, beto.id, caroId], mesContable: '2027-02', fecha: '2027-02-07' });
eq('Primada con 3 organizadores muestra los 3 en el nombre',
  st().primadas.find(p => p.id === id3).nombre, 'Primada Ana + Beto + Caro');
// Editar el nombre desde Configurar (campo data-ch="rename-primada" → renombrarPrimada, commitQuiet).
entrarDetalle(id3);
abrirConfig('nombre');
const inpNombre = q('[data-ch="rename-primada"]');
check('Configurar tiene el campo Nombre editable', !!inpNombre && inpNombre.value === 'Primada Ana + Beto + Caro');
setVal(inpNombre, 'Cumple de Caro');
eq('Renombrar desde Configurar aplica al modelo', st().primadas.find(p => p.id === id3).nombre, 'Cumple de Caro');
click('[data-act="close-overlay"]');
irPrimadas();
check('El nombre editado se refleja en Primadas', /Cumple de Caro/.test(q('#screen').innerHTML));

/* ---------- 16. Fecha con DÍA OPCIONAL (programar mes sin día; agregar/mover/quitar el día) ---------- */
section('Fecha: día opcional — programar el mes sin día; editar mes/día en Configurar');
const reEsc = s => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const idF = Store.actions.createPrimada({ principalId: ana.id, organizadores: [ana.id], mesContable: '2026-09' });  // SIN día
eq('Crear con solo el mes → fecha SIN día (vacía)', st().primadas.find(p => p.id === idF).fecha, '');
eq('mesContable queda en el mes elegido', st().primadas.find(p => p.id === idF).mesContable, '2026-09');
Store.actions.seleccionarPrimada(idF); irPrimadas();
check('Sin día: la fila muestra el MES (no un día)', q(`.hist-fila[data-id="${idF}"] .hist-mes`).textContent.toLowerCase() === window.Util.monthName('2026-09').toLowerCase());
// Configurar: el editor de fecha (Mes + Día opcional).
entrarDetalle(idF);
abrirConfig('nombre');
check('Configurar: campos Mes + Día presentes', !!q(`[data-ch="mes-primada"][data-id="${idF}"]`) && !!q(`[data-ch="dia-primada"][data-id="${idF}"]`));
setVal(`[data-ch="dia-primada"][data-id="${idF}"]`, '12');
eq('Agregar el día 12 → fecha = mes + día', st().primadas.find(p => p.id === idF).fecha, '2026-09-12');
setVal(`[data-ch="mes-primada"][data-id="${idF}"]`, '2026-11');
eq('Mover el mes → mesContable nuevo', st().primadas.find(p => p.id === idF).mesContable, '2026-11');
eq('Mover el mes → el día se MUEVE al nuevo mes (2026-11-12)', st().primadas.find(p => p.id === idF).fecha, '2026-11-12');
setVal(`[data-ch="dia-primada"][data-id="${idF}"]`, '');
eq('Quitar el día (vacío) → fecha SIN día', st().primadas.find(p => p.id === idF).fecha, '');
eq('Al quitar el día, el mes (ancla) se conserva', st().primadas.find(p => p.id === idF).mesContable, '2026-11');
click('[data-act="close-overlay"]');

/* ---------- 17. Balance › Cobro: UNA lista estable por TOTAL (pagar no mueve a nadie de sitio) ---------- */
section('Balance › Cobro: orden ESTABLE por total; chulear un pago NO reordena la lista');
const ordZoe = Store.actions.addPersona({ nombre: 'Zoe', estado: 'invitado' });   // addPersona devuelve el ID
const ordYago = Store.actions.addPersona({ nombre: 'Yago', estado: 'invitado' });
const ordVera = Store.actions.addPersona({ nombre: 'Vera', estado: 'invitado' });
const ordUri = Store.actions.addPersona({ nombre: 'Uri', estado: 'invitado' });
const idO = Store.actions.createPrimada({ principalId: ana.id, organizadores: [ana.id], mesContable: '2026-12' });
[ordZoe, ordYago, ordVera, ordUri].forEach(pid => Store.actions.addAsistencia(idO, pid));
Store.actions.changeItem(idO, ordZoe, 'cerveza', +1); Store.actions.changeItem(idO, ordZoe, 'cerveza', +1); Store.actions.changeItem(idO, ordZoe, 'cerveza', +1);  // debe MÁS
Store.actions.changeItem(idO, ordYago, 'cerveza', +1);   // debe MENOS que Zoe
Store.actions.changeItem(idO, ordVera, 'brownie', +1);   // paga MÁS (saldado mayor)
Store.actions.changeItem(idO, ordUri, 'cerveza', +1); Store.actions.changeItem(idO, ordUri, 'cerveza', +1);  // paga MENOS (saldado menor)
Store.actions.setPagado(idO, ordVera, true);   // Vera y Uri saldan; Zoe y Yago quedan debiendo
Store.actions.setPagado(idO, ordUri, true);
Store.actions.seleccionarPrimada(idO); alCobrar(idO); entrarDetalle(idO); abrirBalance();
const bal = q('.balance-panel').innerHTML;   // SOLO el Balance (los nombres también salen en Consumos, arriba)
const iZoe = bal.indexOf('Zoe'), iYago = bal.indexOf('Yago'), iVera = bal.indexOf('Vera'), iUri = bal.indexOf('Uri');
check('Cobro: los cuatro presentes (deudores y saldados en UNA sola lista)',
  iZoe > -1 && iYago > -1 && iVera > -1 && iUri > -1 && /bal-row saldada/.test(bal));
// El orden es por TOTAL desc y NO depende de si pagó: Zoe 10.500 · Vera 9.000 · Uri 7.000 · Yago 3.500.
const totalDe = pid => Store.select.totalAsistencia(prm(), prm().asistencias.find(x => x.personaId === pid));
check('Orden por TOTAL desc, mezclando deudores y saldados (Zoe · Vera · Uri · Yago)',
  totalDe(ordZoe) > totalDe(ordVera) && totalDe(ordVera) > totalDe(ordUri) && totalDe(ordUri) > totalDe(ordYago)
  && iZoe < iVera && iVera < iUri && iUri < iYago);
// LO CRÍTICO: chulear un pago NO puede mover a nadie. Antes la persona MIGRABA del grupo "debe" al de
// "saldados" y la lista se reacomodaba BAJO EL DEDO: con el scroll quieto, tres toques en el mismo punto
// marcaron como pagadas a TRES PERSONAS DISTINTAS (medido con datos reales). Acá cuesta plata.
// Solo la CABECERA de cada persona (no las filas del recibo): .bal-persona > .bal-linea > .bal-row > span
const ordenCobro = () => [...q('.balance-panel').querySelectorAll('.bal-persona > .bal-linea > .bal-row > span')]
  .map(x => x.textContent.replace(/\s+/g, ' ').trim());
const antesDePagar = ordenCobro();
Store.actions.setPagado(idO, ordZoe, true);          // el que MÁS debe pasa a saldado
const despuesDePagar = ordenCobro();
check('Chulear un pago NO reordena la lista (mismas personas, mismo orden)',
  antesDePagar.length === despuesDePagar.length
  && antesDePagar.every((n, i) => n.replace(/^✓?\s*/, '') === despuesDePagar[i].replace(/^✓?\s*/, '')));
check('…y Zoe sigue en la MISMA posición, ahora como saldada', despuesDePagar[0].includes('Zoe'));
Store.actions.setPagado(idO, ordZoe, false);         // restaurar
cerrarBalance(); alCobrar(idO, true);

/* ---------- 18. Estadísticas en el HOME (tarjeta colapsable, solo cerradas) ---------- */
section('Estadísticas de cada año, desde Primadas');
irHome();                                   // salir del detalle de la sección anterior
Store.actions.replaceState(null);           // estado limpio
const eAna = Store.actions.addPersona({ nombre: 'Ana', estado: 'ahorrador' });
const eCris = Store.actions.addPersona({ nombre: 'Cris', estado: 'ahorrador' });
const eBeto = Store.actions.addPersona({ nombre: 'Beto', estado: 'invitado' });
const ep1 = Store.actions.createPrimada({ principalId: eAna, organizadores: [eAna], mesContable: '2026-03' });
Store.actions.addAsistencia(ep1, eBeto);
Store.actions.changeItem(ep1, eBeto, 'cerveza', 2);
Store.actions.cerrarPrimada(ep1);
const ep2 = Store.actions.createPrimada({ principalId: eAna, organizadores: [eAna], mesContable: '2026-04' });
Store.actions.addAsistencia(ep2, eCris);
Store.actions.changeItem(ep2, eCris, 'brownie', 3);   // Cris consume (alimenta los promedios 2026)
Store.actions.cerrarPrimada(ep2);
// + una primada CERRADA de OTRO AÑO (2025): activa el SELECTOR de año.
const ep0 = Store.actions.createPrimada({ principalId: eAna, organizadores: [eAna], mesContable: '2025-12' });
Store.actions.addAsistencia(ep0, eBeto);
Store.actions.changeItem(ep0, eBeto, 'cerveza', 5);   // Beto consume (alimenta los promedios 2025)
Store.actions.cerrarPrimada(ep0);
irPrimadas();
check('Cada año con cerradas tiene su "Estadísticas"', qa('[data-act="open-stats"]').map(b => b.dataset.anio).join() === '2026,2025');
click('[data-act="open-stats"][data-anio="2026"]');
check('La hoja dice de qué año es', /Estadísticas 2026/.test(q('#overlay .sheet-title').textContent));
let stHTML = q('.stats-panel').innerHTML;
check('Héroe "Ganancia"; SIN "Recaudado"/"Repartido"/"familia"/"Fondo acumulado" (la cifra que cuenta es Ganancia)',
  /bal-label">Ganancia/.test(stHTML) && !/Recaudado/.test(stHTML)
  && !/Repartido/.test(stHTML) && !/familia/.test(stHTML) && !/Fondo acumulado/.test(stHTML));
// Lista PLANA: PROMEDIOS (no nombran) + "Fueron a todas". Sin ranking de personas (PM, dic 2026).
check('2026: promedios — Más vendido (el más rentable es el mismo: no se repite) + "Cada ahorrador recibe" + "Consumo por persona" + subtítulo único',
  /2 primadas/.test(stHTML) && /Más vendido/.test(stHTML) && !/Más rentable/.test(stHTML)
  && /Cada ahorrador recibe/.test(stHTML) && /Consumo por persona/.test(stHTML) && /Promedio por primada/.test(stHTML) && !/en prom\./.test(stHTML));
check('2026: lo más vendido va con el total del año, no con un promedio', (() => { const m = Store.select.estadisticas('2026').masVendido; return q('.stats-panel').textContent.includes('Todo el añoMás vendido' + m.emoji + ' ' + m.nombre + ' ×' + m.unidades); })(), q('.stats-panel').textContent);
check('2026: "Fueron a todas" (Ana); nadie señalado por consumir más',
  !/Quien más consumió/.test(stHTML) && !/Cris/.test(stHTML)
  && /Fueron a todas/.test(stHTML) && /Ana/.test(stHTML)
  && !/Quien más asistió/.test(stHTML) && !/Mayor consumo/.test(stHTML) && !/estrella/i.test(stHTML));
{ const real = Store.select.estadisticas;
  Store.select.estadisticas = a => ({ ...real(a), masRentable: { nombre: 'Rifa', emoji: '🎟️', margen: 90000 } });
  click('[data-act="close-overlay"]'); click('[data-act="open-stats"][data-anio="2026"]');
  check('Si el más rentable es OTRO producto, sí se dice', /Más rentable/.test(q('.stats-panel').innerHTML) && /Rifa · \$90\.000/.test(q('.stats-panel').textContent));
  Store.select.estadisticas = real; }
click('[data-act="close-overlay"]'); click('[data-act="open-stats"][data-anio="2025"]');
stHTML = q('.stats-panel').innerHTML;
check('2025: 1 primada; un solo producto → "Más rentable" no repite al más vendido; sin "Fueron a todas" ni grupo vacío',
  /1 primada/.test(stHTML) && /Cada ahorrador recibe/.test(stHTML) && /Consumo por persona/.test(stHTML)
  && /Más vendido/.test(stHTML) && !/Más rentable/.test(stHTML) && !/Fueron a todas|Fueron todo el año/.test(stHTML));
click('[data-act="close-overlay"]');
{ // La ganancia del año es UNA: la de Primadas y la de Estadísticas dicen lo mismo aunque haya una sin cerrar.
  const A = Store.actions, antes = st().activePrimadaId;
  const id = A.createPrimada({ principalId: eAna, organizadores: [eAna], mesContable: '2020-03', fecha: '2020-03-07' });
  A.addAsistencia(id, eBeto); A.changeItem(id, eBeto, 'cerveza', 2);
  const bloque = () => qa('.prims-anio').find(x => x.querySelector('h2').textContent === '2020').querySelector('.hist-sub').textContent;
  irHome(); irPrimadas();
  const bl = () => qa('.prims-anio').find(x => x.querySelector('h2').textContent === '2020'), pagan = v => { st().primadas.find(x => x.id === id).asistencias.forEach(a => { if (a.rol !== 'principal') a.pagado = v; }); irHome(); irPrimadas(); };
  check('Con plata por entrar no se repite: eso ya lo dice su renglón', !/[Ff]alta cerrar/.test(bl().textContent) && /faltan \$/.test(bl().textContent));
  pagan(true); check('Ya pagaron todos y sigue abierta: dice cuál falta cerrar', bloque() === 'Falta cerrar la del 7 mar');
  const id2 = A.createPrimada({ principalId: eAna, organizadores: [eAna], mesContable: '2020-05', fecha: '2020-05-09' });
  A.addAsistencia(id2, eBeto); A.changeItem(id2, eBeto, 'cerveza', 3); A.cerrarPrimada(id2);
  irHome(); irPrimadas();
  check('Primadas dice la ganancia de Estadísticas y la que falta', bloque() === window.Util.peso(Store.select.estadisticas('2020').ganancia) + ' de ganancia · falta cerrar la del 7 mar');
  A.borrarPrimada(id); A.borrarPrimada(id2); if (antes) A.seleccionarPrimada(antes); irPrimadas();
}
{ // Sin día y solo con quienes organizan, nadie ha dicho que va.
  const A = Store.actions, d = new Date(), mes = (d.getFullYear() + 1) + '-02', antes = st().activePrimadaId;
  const id = A.createPrimada({ principalId: eAna, organizadores: [eAna, eBeto], mesContable: mes });
  const titulo = () => q('.por-venir .grp-titulo').textContent.trim();
  irHome(); A.seleccionarPrimada(id); irPrimadas(); click(`.prims [data-act="entrar-primada"][data-id="${id}"]`);
  check('Sin día: dice "Organizan"', titulo() === 'Organizan 2');
  A.addAsistencia(id, eCris); check('Con alguien más: "Van"', titulo() === 'Van 3');
  A.removeAsistencia(id, eCris); A.setFecha(id, mes + '-10'); irHome(); irPrimadas(); click(`.prims [data-act="entrar-primada"][data-id="${id}"]`);
  check('Con día: "Van"', /^Van/.test(titulo()));
  A.borrarPrimada(id); if (antes) A.seleccionarPrimada(antes); irPrimadas();
}
check('Al cerrar se sigue en Primadas', !q('.stats-panel') && !!q('.prims'));
irHome();

/* ---------- 19. Registro de primadas PASADAS (v7): "Cómo fue en su momento" ---------- */
section('Configurar › primada pasada: cover de ese mes + estado de entonces');
irHome();
Store.actions.replaceState(null);
Store.actions.setCover({ ahorrador: 15000, invitado: 10000 });   // cover VIGENTE
const hAna = Store.actions.addPersona({ nombre: 'Ana', estado: 'ahorrador' });
const hMarta = Store.actions.addPersona({ nombre: 'Marta', estado: 'ahorrador' });   // HOY ahorradora
const past = Store.actions.createPrimada({ principalId: hAna, organizadores: [hAna], mesContable: '2020-01' });  // mes claramente pasado
Store.actions.addAsistencia(past, hMarta);
Store.actions.seleccionarPrimada(past);
entrarDetalle(past);
const martaAsis = () => st().primadas.find(p => p.id === past).asistencias.find(a => a.personaId === hMarta);
const prmPast = () => st().primadas.find(p => p.id === past);
abrirConfigPersona(hAna);
check('Anfitrión: también puede marcarse invitado (INV#2 dic 2026)', !q(`[data-act="set-estado-momento"][data-pid="${hAna}"][data-estado="invitado"]`).disabled);
abrirConfigPersona(hMarta);
eq('Marta entra con el estado de HOY (ahorrador)', martaAsis().estadoEnEseMomento, 'ahorrador');
click(`[data-act="set-estado-momento"][data-pid="${hMarta}"][data-estado="invitado"]`);   // corrige el snapshot histórico
eq('Estado histórico de Marta → invitado', martaAsis().estadoEnEseMomento, 'invitado');
check('El botón "invitado" queda activo', q(`[data-act="set-estado-momento"][data-pid="${hMarta}"][data-estado="invitado"]`).classList.contains('on'));
eq('El DIRECTORIO no cambia: Marta sigue ahorradora hoy (INV#1)', Store.select.persona(hMarta).estado, 'ahorrador');
check('Marta sale del reparto (era invitada)', !Store.select.asistenciasAhorradoras(prmPast()).some(a => a.personaId === hMarta));
abrirConfig('cover');
// EN VIVO (evento `input`, el fix de Android): el modelo se commitea POR TECLA, sin esperar al change/blur que en el
// dispositivo se PERDÍA, y sin reconstruir el input (conserva foco).
const selInv = `[data-ch="cover-primada-invitado"][data-id="${past}"]`;
const inpInvVivo = q(selInv);
inpInvVivo.value = '6000';
inpInvVivo.dispatchEvent(new window.Event('input', { bubbles: true }));
eq('input (vivo): el modelo se actualiza SIN esperar al change (6.000)', prmPast().cover.invitado, 6000);
eq('input (vivo): coverPropio queda fijado aunque el change nunca dispare', prmPast().coverPropio, true);
check('input (vivo): el mismo nodo input sobrevive', q(selInv) === inpInvVivo);
setVal(selInv, '7000');
eq('coverDe de Marta usa el cover PROPIO (7.000), no el vigente (10.000)', Store.select.coverDe(prmPast(), martaAsis()), 7000);
abrirConfig('asistentes');
check('Al volver, el grupo Invitados dice "Cover $7.000"', /Invitados[^]*Cover \$7\.000/.test(q('#overlay').innerHTML));
click('[data-act="close-overlay"]');
const fut = Store.actions.createPrimada({ principalId: hAna, organizadores: [hAna], mesContable: '2099-01' });
Store.actions.seleccionarPrimada(fut); entrarDetalle(fut); abrirConfig();
check('Primada futura: NO ofrece "Cover de ese mes"', !q('[data-sub="cover"]'));
click('[data-act="close-overlay"]');

/* ---------- "Como la anterior" + la cuenta de cada persona ---------- */
section('Wizard › Como {la anterior} · Home › Por persona › cuenta');
{
  Store.actions.replaceState(null);
  const an = Store.actions.addPersona({ nombre: 'Ana', estado: 'ahorrador' });
  const ca = Store.actions.addPersona({ nombre: 'Caro', estado: 'ahorrador' });
  const be = Store.actions.addPersona({ nombre: 'Beto', estado: 'invitado' });
  Store.actions.setBreBPersona && Store.actions.setBreBPersona(an, 'ana@bre-b');
  const p1 = Store.actions.createPrimada({ principalId: an, organizadores: [an], mesContable: '2026-08', asistentes: [be, ca] });
  const P = id => Store.select.state().primadas.find(x => x.id === id);
  Store.actions.changeItem(p1, be, P(p1).productos[0].id, 2);
  Store.actions.cerrarPrimada(p1);
  irHome();
  click('[data-act="new-primada"]');
  check('Paso 1 ofrece "Igual que Ana"', /Igual que Ana/.test(q('#overlay').textContent) && !!q('[data-act="wz-como"]'));
  click('[data-act="wz-como"]');
  check('Igual que: una sola pantalla, titulada con la anterior', q('.sheet-title').textContent === 'Igual que Ana');
  check('Asistentes de la anterior ya marcados', q('#overlay').querySelectorAll('[data-act="wz-toggle-inv"].on').length === 3);
  click('[data-act="wz-elegir"]'); check('El anfitrión se elige con los nombres', q('.sheet-title').textContent === 'Anfitrión' && !q('#overlay select')); click('[data-act="wz-atras"]');
  check('Atrás vuelve sin elegir', /Elegir/.test(q('.wz-anf').textContent));
  click('[data-act="wz-elegir"]'); click(`[data-act="wz-anfitrion"][data-pid="${ca}"]`);
  check('Elegido: vuelve y dice Caro', /Caro/.test(q('.wz-anf').textContent) && !q(`[data-act="wz-toggle-inv"][data-pid="${ca}"]`));
  click(`[data-act="wz-toggle-inv"][data-pid="${an}"]`);   // Ana no viene
  click('[data-act="wz-crear"]');
  check('De este mes sin día: lo pide en vez de dar a todos por confirmados', !!q('.cal') && !q('#overlay').hidden);
  irMes(window.Util.diaDeFiesta().slice(0, 7)); click(`[data-act="wz-dia"][data-id="${window.Util.diaDeFiesta()}"]`);
  click('[data-act="wz-crear"]');
  const nueva = Store.select.activePrimada();
  check('Creada con Caro de anfitrión', nueva.organizadorPrincipalId === ca);
  check('Entra Beto, no Ana', nueva.asistencias.some(a => a.personaId === be) && !nueva.asistencias.some(a => a.personaId === an));
  check('Mismos productos que la anterior', nueva.productos.length === P(p1).productos.length);
  irHome(); click('[data-act="open-cobrar"]');
  check('Por cobrar › Por persona lista a Beto', !!q(`#overlay [data-act="open-cuenta"][data-pid="${be}"]`));
  {
    const c = () => q(`.cobrar-pay[data-pid="${be}"][data-id="${p1}"]`), pag = () => P(p1).asistencias.find(a => a.personaId === be).pagado;
    const orden = () => qa('.cobrar-pay').map(b => b.dataset.pid + b.dataset.id).join(), o0 = orden();
    check('Por cobrar: círculo vacío para marcar el pago', !!c() && c().getAttribute('aria-pressed') === 'false');
    click(`.cobrar-pay[data-pid="${be}"][data-id="${p1}"]`);
    check('Marca el pago en ESA primada, aunque no sea la activa', pag() === true && Store.select.activePrimada().id !== p1);
    check('Quien pagó sigue en su sitio, con ✓', !!c() && c().classList.contains('on') && orden() === o0);
    click(`.cobrar-pay[data-pid="${be}"][data-id="${p1}"]`);
    check('Otro toque lo deshace', pag() === false && !c().classList.contains('on') && orden() === o0);
    click(`.cobrar-pay[data-pid="${be}"][data-id="${p1}"]`);
    click('[data-act="close-overlay"]'); check('Al cerrar y abrir la hoja, quien ya pagó sale de la lista', !(q('[data-act="open-cobrar"]') && (click('[data-act="open-cobrar"]'), c())));
    Store.actions.setPagado(p1, be, false);
    if (!q('.cobrar-list')) { if (!q('#overlay').hidden) click('[data-act="close-overlay"]'); click('[data-act="open-cobrar"]'); }
  }
  click(`[data-act="open-cuenta"][data-pid="${be}"]`);
  check('La cuenta muestra la llave del anfitrión de esa primada', /ana@bre-b/.test(q('#overlay').textContent));
  check('Y el botón Enviar cuenta de cobro', !!q('[data-act="enviar-cuenta"]'));
  {
    const h = window.document.createElement('div'); h.innerHTML = window.View.cuentaTemplateHTML(be);
    const filas = Store.select.cuentaDe(be), total = filas.reduce((t, x) => t + x.saldo, 0), n = t => Number(t.replace(/\D/g, ''));
    check('La imagen de su cuenta: su nombre, lo que debe, la llave del anfitrión y ningún link', h.querySelector('.informe-title').textContent === 'Cuenta de ' + Store.select.persona(be).nombre && n(h.querySelector('.pend').textContent) === total && /ana@bre-b/.test(h.textContent) && !/http|github/i.test(h.innerHTML));
    check('…y las partidas suman lo que debe', [...h.querySelectorAll('.informe-partidas b')].reduce((t, b) => t + n(b.textContent), 0) === total);
    const real = window.View.shareCuenta; let pedida = null; window.View.shareCuenta = x => { pedida = x; };
    click('[data-act="enviar-cuenta"]'); window.View.shareCuenta = real;
    check('Enviar cuenta de cobro manda esa imagen', pedida === be);
  }
  check('En la cuenta de otra persona dice "Ya pagó"', q(`[data-act="cuenta-pagado"][data-id="${p1}"]`).textContent.trim() === 'Ya pagó');
  {
    const c = () => q(`.cuenta-pay[data-id="${p1}"]`), pag = () => Store.select.state().primadas.find(x => x.id === p1).asistencias.find(x => x.personaId === be).pagado;
    click(`.cuenta-pay[data-id="${p1}"]`);
    check('El círculo "Ya pagó" marca y la primada se queda en su sitio, sin nada que enviar', pag() === true && c().classList.contains('on') && q('[data-act="enviar-cuenta"]').disabled && q('.pagar-amount').classList.contains('cero') && q('#overlay .sheet-title').textContent.startsWith('Cuenta de '));
    click(`.cuenta-pay[data-id="${p1}"]`);
    check('Otro toque lo deshace', pag() === false && !c().classList.contains('on') && !q('[data-act="enviar-cuenta"]').disabled);
    click(`.cuenta-pay[data-id="${p1}"]`);
  }
  click('[data-act="close-overlay"]'); click('[data-act="close-overlay"]');
}

section('Detalle: el nombre de la primada configura; el engranaje es solo de Ajustes');
{
  const pa = Store.select.activePrimada(); entrarDetalle(pa.id);
  const nb = q('#topbar .topbar-name-btn[data-act="open-config-primada"]');
  check('El nombre es el botón de configurar', !!nb && nb.textContent.includes(window.View.primadaDe(pa, true)));
  check('Sin engranaje en la topbar del detalle', !q('#topbar .gear'));
  click(nb); check('Abre la hoja de la primada', !!q('#overlay .sheet'));
  click('[data-act="close-overlay"]'); irHome();
  check('En el home el engranaje abre Ajustes', !!q('#topbar [data-act="open-ajustes"]'));
}

section('Al otro día de la primada (abierta) se abre en Balance, no en Asistentes');
{
  const hoy = window.Util.diaDeFiesta();
  const ayer = (() => { const d = new Date(hoy + 'T12:00:00'); d.setDate(d.getDate() - 1); return d.toISOString().slice(0, 10); })();
  const pa = Store.select.activePrimada();
  Store.actions.setFecha(pa.id, ayer);
  irHome(); entrarDetalle(pa.id);
  check('Día pasado y abierta: Balance desplegado', balanceVisible());
  check('…y Asistentes plegado', !asisVisible());
  irHome();
  { const falta = Store.select.informePrincipal(Store.select.activePrimada()).saldoPendiente;
    if (falta > 0) check('…y el inicio ya la cuenta como deuda', Store.select.deudasPendientes().some(x => x.primada.id === pa.id)); }
  entrarDetalle(pa.id);
  Store.actions.setFecha(pa.id, hoy);
  irHome(); entrarDetalle(pa.id);
  check('El mismo día: Asistentes desplegado, Balance plegado', asisVisible() && !balanceVisible());
  irHome();
}

section('Cuánto deja cada producto');
{
  const m = window.View.margenNota;
  check('Margen: dice cuánto deja cada uno', /Cada uno deja <b>\$\s?1\.500/.test(m('2000', '3500')));
  check('Margen: a lo que costó, avisa', /cero/.test(m('16000', '16000')) && /no deja ganancia/.test(m('16000', '16000')));
  check('Margen: por debajo del costo, dice cuánto se pierde', /Se pierden <b>\$\s?500/.test(m('4000', '3500')));
  check('Margen: sin precio de venta no opina', / hidden/.test(m('2000', '')));
}
/* ---------- Apuntar una ronda ---------- */
section('Apuntar una ronda: un producto para varios');
{
  Store.actions.replaceState(null);
  const A = Store.actions, mk = (nombre, estado) => A.addPersona({ nombre, estado });
  const an = mk('Ana', 'ahorrador'), be = mk('Beto', 'invitado'), ca = mk('Caro', 'ahorrador');
  const id = A.createPrimada({ principalId: an, organizadores: [an], mesContable: window.Util.currentMonth(),
    productos: [{ nombre: 'Cerveza', emoji: '🍺', costoNeto: 2000, precioVenta: 3000 }, { nombre: 'Ron', emoji: '🥃', costoNeto: 4000, precioVenta: 7000 }] });
  A.addAsistencia(id, be); A.addAsistencia(id, ca);
  irHome(); entrarDetalle(id); abrirAsis();
  const p = () => st().primadas.find(x => x.id === id), pr = p().productos[0].id;
  click('[data-act="open-ronda"]');
  check('Ronda: nada viene marcado y el botón está apagado', !q('.ronda .chip.on') && q('[data-act="apuntar-ronda"]').disabled);
  click(`[data-act="ronda-prod"][data-prod="${pr}"]`);
  check('Ronda: con el producto solo, pide para quiénes', q('[data-act="apuntar-ronda"]').disabled && /para quiénes/.test(q('[data-act="apuntar-ronda"]').textContent));
  [an, be, ca].forEach(x => click(`[data-act="ronda-quien"][data-pid="${x}"]`));
  click(`[data-act="ronda-quien"][data-pid="${ca}"]`);   // se arrepiente
  check('Ronda: el botón dice exactamente qué se apunta', q('[data-act="apuntar-ronda"]').textContent === 'Apuntar 2 Cerveza');
  click('[data-act="apuntar-ronda"]');
  check('Ronda: quedó 1 a Ana y 1 a Beto, nada a Caro', p().consumos.length === 2 && p().consumos.every(k => k.productoId === pr && k.personaId !== ca));
  check('Ronda: cierra la hoja y avisa', q('#overlay').hidden && /Cerveza ×2/.test(q('#toast').textContent));
  click('[data-act="open-ronda"]');
  check('Ronda: ofrece otra igual con los nombres, sin marcar nada sola', /Otra igual/.test(q('.ronda-otra').textContent) && !q('.ronda .chip.on'));
  click('[data-act="ronda-otra"]');
  check('Otra igual: deja listo lo mismo, para revisar antes de apuntar', q('[data-act="apuntar-ronda"]').textContent === 'Apuntar 2 Cerveza' && !q('[data-act="apuntar-ronda"]').disabled);
  click('[data-act="ronda-todos"]');
  check('Ronda: Todos marca a todos y pasa a Ninguno', !q('.ronda [data-act="ronda-quien"]:not(.on)') && q('[data-act="ronda-todos"]').textContent === 'Ninguno');
  click('[data-act="ronda-todos"]');
  check('Ronda: Ninguno los quita', !q('.ronda [data-act="ronda-quien"].on'));
  click('[data-act="close-overlay"]');
  { // MEZCLADA: varios productos, cada uno para los suyos
    const ro = p().productos[1].id, n0 = p().consumos.length, cu = (x, y) => p().consumos.filter(k => k.personaId === x && k.productoId === y).length;
    const b0 = [cu(an, pr), cu(ca, ro), cu(be, pr), cu(be, ro)];
    click('[data-act="open-ronda"]'); click(`[data-act="ronda-prod"][data-prod="${pr}"]`); [an, be].forEach(x => click(`[data-act="ronda-quien"][data-pid="${x}"]`));
    click(`[data-act="ronda-prod"][data-prod="${ro}"]`); [be, ca].forEach(x => click(`[data-act="ronda-quien"][data-pid="${x}"]`));
    const bt = () => q('[data-act="apuntar-ronda"]').textContent;
    check('Mezclada: el botón resume todo', /Apuntar 4/.test(bt()) && /🍺 ×2/.test(bt()) && /🥃 ×2/.test(bt()));
    check('Mezclada: cada persona muestra lo suyo, primero lo activo', q(`[data-act="ronda-quien"][data-pid="${be}"] .ronda-m`).textContent === '🥃🍺');
    click('[data-act="apuntar-ronda"]');
    check('Mezclada: a cada quien lo suyo y nada más', p().consumos.length === n0 + 4 && cu(an, pr) === b0[0] + 1 && cu(ca, ro) === b0[1] + 1 && cu(be, pr) === b0[2] + 1 && cu(be, ro) === b0[3] + 1);
    click('[data-act="open-ronda"]'); click('[data-act="ronda-otra"]'); check('Otra igual repite la mezcla', /Apuntar 4/.test(bt()));
    click('[data-act="close-overlay"]'); click('[data-act="open-ronda"]');
    click(`[data-act="ronda-quien"][data-pid="${an}"]`); check('Primero la gente: pide qué', /Elegí qué/.test(bt()) && q('[data-act="apuntar-ronda"]').disabled);
    click(`[data-act="ronda-prod"][data-prod="${ro}"]`); check('…y al elegir el producto queda lista', bt() === 'Apuntar 1 Ron');
    click(`[data-act="ronda-prod"][data-prod="${ro}"]`); click(`[data-act="ronda-prod"][data-prod="${pr}"]`); check('Producto equivocado: se suelta y se cambia sin volver a marcar gente', bt() === 'Apuntar 1 Cerveza');
    click('[data-act="close-overlay"]');
  }
  { // Otro celular cambia algo con la ronda abierta: nada se corre y nada se traba
    const chips = () => [...document.querySelectorAll('.ronda [data-act="ronda-quien"]')].map(x => x.textContent.replace(/[^A-Za-zó]/g, '')).join();
    const x3 = A.addProducto(id, { nombre: 'Agua', emoji: '💧', costoNeto: 1000, precioVenta: 2000 }), di = mk('Dora', 'invitado'); A.addAsistencia(id, di);
    click('[data-act="open-ronda"]'); click(`[data-act="ronda-prod"][data-prod="${x3}"]`); click(`[data-act="ronda-quien"][data-pid="${an}"]`);
    const c0 = chips(); A.setPagado(id, ca, true); A.removeAsistencia(id, di); check('Ronda abierta: un pago o una baja de otro celular no cambia la fila de nombres', chips() === c0 && q(`[data-act="ronda-quien"][data-pid="${di}"]`).disabled);
    A.removeProducto(id, x3); click(`[data-act="ronda-quien"][data-pid="${ca}"]`); click(`[data-act="ronda-prod"][data-prod="${pr}"]`);
    check('Ronda: si quitan el producto activo, la gente queda marcada para otro', q('[data-act="apuntar-ronda"]').textContent === 'Apuntar 2 Cerveza', q('[data-act="apuntar-ronda"]').textContent);
    const ro = p().productos[1].id; click(`[data-act="ronda-prod"][data-prod="${ro}"]`); check('El producto activo manda: nadie lo tiene todavía', !q('.ronda [data-act="ronda-quien"].on') && /Ron/.test(q('.ronda-de').textContent));
    click(`[data-act="ronda-quien"][data-pid="${be}"]`); click(`[data-act="ronda-prod"][data-prod="${ro}"]`); check('Con varios productos, volver a tocar uno no suelta a su gente', /Apuntar 3/.test(q('[data-act="apuntar-ronda"]').textContent));
    A.setPagado(id, ca, false); click('[data-act="close-overlay"]');
  }
  { const V = window.View, el = () => document.getElementById('syncIndicator');
    V.renderSync({ pendientes: 2, error: 'x', tipo: 'red' }, true); check('Sin señal: línea propia, no flota', el() && el().parentElement.classList.contains('app') && /2 guardados/.test(el().textContent));
    V.renderSync({ pendientes: 1, error: null, tipo: null }, true); check('Al volver la señal pasa a "Guardando…" sin irse', el() && el().textContent === 'Guardando…');
    V.renderSync({ pendientes: 0 }, true); check('Sin pendientes, se va', !el()); V.renderSync({ pendientes: 1 }, true); check('Guardar normal no se anuncia', !el()); V.renderSync({ pendientes: 0 }, true); }
  A.setPagado(id, be, true); click('[data-act="open-ronda"]');
  click(`[data-act="ronda-prod"][data-prod="${pr}"]`); click(`[data-act="ronda-quien"][data-pid="${be}"]`); click('[data-act="apuntar-ronda"]');
  check('Ronda a quien ya pagó: el aviso lo nombra', /Ya había pagado: Beto/.test(q('#toast').textContent));
  check('Ninguna pregunta usa la ventana del teléfono', !/\bconfirm\(/.test(['controller', 'view', 'store', 'avisos', 'recap'].map(f => fs.readFileSync(path.join(__dirname, '..', 'js', f + '.js'), 'utf8')).join('').replace(/`confirm\(\)`/g, '')));
  // Cambiar de anfitrión confirma con los dos nombres; cancelar no toca nada.
  { const orig = window.confirm; let txt = ''; window.confirm = m => { txt = m; return false; };
    abrirConfig('anfitrion'); click(`[data-act="hacer-principal"][data-pid="${ca}"]`); window.confirm = orig;
    check('Cambiar anfitrión: confirma nombrando a los dos, y cancelar lo deja igual', /de Ana a Caro/.test(txt) && p().organizadorPrincipalId === an);
    click('[data-act="close-overlay"]'); }
  A.cerrarPrimada(id); irHome(); entrarDetalle(id); abrirAsis();
  check('Ronda: en la cerrada no se ofrece', !q('[data-act="open-ronda"]'));
}

/* ---------- Cada quien ve lo suyo + nombre de la primada ---------- */
section('"Atrás" del teléfono: un paso a la vez');
{
  const ui = window.Controller._ui, A = window.Store.actions, S = window.Store.select, atras = lp => window.dispatchEvent(new window.PopStateEvent('popstate', { state: lp ? { lp } : null }));
  const donde = () => [ui.view, ui.overlay, ui.overlay && ui.configSub].filter(Boolean).join('>');
  Object.assign(ui, { view: 'detalle', overlay: 'config-primada', configSub: 'productos' }); A.seleccionarPrimada(S.state().primadas[0].id);
  const pasos = [donde()]; [2, 1, 0].forEach(lp => { atras(lp); pasos.push(donde()); });
  eq('Productos → Configurar → la primada → inicio', pasos.join(' | '), 'detalle>config-primada>productos | detalle>config-primada | detalle | home');
}

section('Durante la primada, la tarjeta del inicio abre tu ficha');
{
  const S = window.Store.select, A = window.Store.actions, ui = window.Controller._ui, previo = JSON.parse(JSON.stringify(S.state())), yoAntes = ui.yo;
  A.addPersona({ nombre: 'Yo Mismo', estado: 'invitado' });
  const yo = S.state().personas.find(x => x.nombre === 'Yo Mismo').id, anf = S.state().personas.find(x => x.estado === 'ahorrador').id;
  const hoy = window.Util.diaDeFiesta();
  const pr = A.createPrimada({ principalId: anf, organizadores: [anf], asistentes: [yo], fecha: hoy, mesContable: hoy.slice(0, 7), productos: [{ nombre: 'Ron', emoji: '🥃', costoNeto: 1000, precioVenta: 5000 }] });
  const abrir = quien => { Object.assign(ui, { view: 'home', overlay: null, activaPid: null, yo: quien }); A.seleccionarPrimada(pr); click('.hero-card'); return ui.activaPid; };
  eq('Asistente: abre directo su ficha', abrir(yo), yo);
  check('…con sus productos listos para apuntar', !!q('.asis.on [data-act="item-plus"]'));
  eq('Anfitrión: ve la lista, sin ficha abierta', abrir(anf), null);
  eq('Sin identidad: igual que siempre', abrir(null), null);
  Object.assign(ui, { view: 'home', activaPid: null, yo: yoAntes }); A.replaceState(previo);
}

section('Balance abierto: el orden no cambia aunque otro celular apunte');
{
  const S = window.Store.select, A = window.Store.actions, ui = window.Controller._ui, previo = JSON.parse(JSON.stringify(S.state()));
  const ids = ['Uno', 'Dos', 'Tres', 'Cuatro'].map(n => { A.addPersona({ nombre: 'Orden ' + n, estado: 'invitado' }); return S.state().personas.find(x => x.nombre === 'Orden ' + n).id; });
  const anf = S.state().personas.find(x => x.estado === 'ahorrador').id;
  const pr = A.createPrimada({ principalId: anf, organizadores: [anf], asistentes: ids, productos: [{ nombre: 'Ron', emoji: '🥃', costoNeto: 1000, precioVenta: 5000 }] });
  A.seleccionarPrimada(pr); const prod = S.activePrimada().productos[0].id;
  ids.forEach((id, i) => { for (let k = 0; k < 4 - i; k++) A.changeItem(pr, id, prod, +1); });
  alCobrar(pr); Object.assign(ui, { view: 'detalle', overlay: null, balanceOpen: true, balOrden: null }); A.seleccionarPrimada(pr);
  const orden = () => qa('.bal-linea [data-act="toggle-recibo"]').map(n => n.dataset.pid).join();
  const antes = orden(), ultimo = ids[3];
  const remoto = (op, i) => A.applyRemoteConsumo(pr, op === 'INSERT' ? { op, consumo: { id: 'rem' + i, personaId: ultimo, productoId: prod, cantidad: 1 } } : { op, id: 'rem' + i });
  for (let i = 0; i < 9; i++) remoto('INSERT', i);
  check('Un consumo de otro celular cambia la cifra pero no el orden', antes.split(',').length >= 4 && orden() === antes);
  irHome(); entrarDetalle(pr);
  eq('Al salir y volver a entrar, el Balance se ordena por monto', orden().split(',')[0], ultimo);
  Object.assign(ui, { view: 'home', balanceOpen: null, balOrden: null }); A.replaceState(previo);
}

section('Inicio: "¿Quién sos?" una vez, mi cuenta arriba; "Primada de …"');
{
  Store.actions.replaceState(null);
  window.localStorage.removeItem('laPrimada_yo');
  const A = Store.actions, mk = (nombre, estado) => A.addPersona({ nombre, estado });
  const an = mk('Ana', 'ahorrador'), be = mk('Beto', 'invitado'), ca = mk('Caro Ruiz', 'ahorrador');
  const base = { productos: [{ nombre: 'Cerveza', emoji: '🍺', costoNeto: 2000, precioVenta: 3000 }] };
  const crear = (h, mes) => { const id = A.createPrimada({ ...base, principalId: h, organizadores: [h], mesContable: mes });
    A.addAsistencia(id, be); A.changeItem(id, be, st().primadas.find(x => x.id === id).productos[0].id, 1); return id; };
  const p1 = crear(an, '2020-01'), p2 = crear(ca, '2020-02'); A.cerrarPrimada(p1); A.cerrarPrimada(p2);
  const p3 = crear(an, window.Util.currentMonth());
  A.renombrarPrimada(p1, 'Año nuevo'); A.seleccionarPrimada(p3);
  irHome(); if (q('[data-act="yo-saltar"]')) click('[data-act="yo-saltar"]'); else { click('#topbar [data-act="open-ajustes"]'); click('[data-act="open-yo"]'); click(`[data-act="set-yo"][data-pid="${an}"]`); click('[data-act="open-yo"]'); click('#overlay [data-act="yo-saltar"]'); }
  check('"Ahora no": no se vuelve a preguntar y queda guardado', !q('.yo-card') && window.localStorage.getItem('laPrimada_yo') === '-');
  irPrimadas();
  check('Lista de primadas: solo el nombre, sin repetir "Primada de"', q(`.hist-fila[data-id="${p2}"] .hist-name`).textContent === 'Caro' && !/Primada de/.test(q('.prims').textContent));
  check('Nombre propio se respeta', q(`.hist-fila[data-id="${p1}"] .hist-name`).textContent === 'Año nuevo');
  irHome(); check('La de la tarjeta grande, que va sola, sí: "Primada de Ana"', q('.hero-name').textContent === 'Primada de Ana');
  const debe = Store.select.cuentaDe(be).reduce((t, x) => t + x.saldo, 0);
  click('#topbar [data-act="open-ajustes"]'); click('[data-act="open-yo"]'); click(`[data-act="set-yo"][data-pid="${be}"]`);
  check('En plena primada, lo que debo de antes va al frente del saludo', /Hola, Beto/.test(q('.yo-linea').textContent) && q('.yo-debe').textContent.includes(window.Util.peso(debe)) && !q('.yo-aldia'));
  check('Sin día y con consumos: la tarjeta muestra mi consumo y mi total, sin hablar de deuda',
    /🍺 ×1/.test(q('.hero-cons').textContent) && q('.hero-tot').textContent === window.Util.peso(Store.select.totalAsistencia(prm(), prm().asistencias.find(a => a.personaId === be))) && !/sin pagar|llevás/.test(q('.mom').textContent));
  { const hoy = window.Util.diaDeFiesta(), mas = n => { const d = new Date(hoy + 'T12:00:00'); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };
    const f0 = prm().fecha;
    A.setFecha(p3, mas(-1)); A.seleccionarPrimada(p3); check('Al otro día: manda lo que se debe', !q('.hero-cons') && /Tu cuenta/.test(q('.mom').textContent) && q('.yo-monto').textContent === window.Util.peso(Store.select.cuentaDe(be).reduce((t, x) => t + x.saldo, 0)));
    A.setFecha(p3, hoy); A.seleccionarPrimada(p3); check('El mismo día: el consumo está', !!q('.hero-cons'));
    const c0 = prm().consumos.slice(); A.replaceConsumos(p3, []); check('El mismo día sin consumos: el renglón ya está (nada se mueve después)', !!q('.hero-cons'));
    A.setFecha(p3, mas(7)); A.seleccionarPrimada(p3); check('Una semana antes, sin consumos: no aparece', !q('.hero-cons'));
    A.replaceConsumos(p3, c0); A.setFecha(p3, f0); A.seleccionarPrimada(p3); }
  check('Fichas: solo un dato cada una, y un invitado sin "Tus ganancias"', qa('.ficha').length >= 2 && !q('[data-act="open-ganancias"]') && !q('.cobrar-list') && !q('.hist-fila'));
  click('.yo-debe');
  check('"Ver y pagar" abre mi cuenta, sin botón de cobrarme a mí', /Tu cuenta/.test(q('#overlay').textContent) && !!q('[data-act="cuenta-pagado"]') && !q('[data-act="enviar-cuenta"]'));
  qa('[data-act="cuenta-pagado"]').forEach(() => click('[data-act="cuenta-pagado"]'));
  if (!q('#overlay').hidden) click('[data-act="close-overlay"]');
  check('Debe la de hoy: solo el saludo, sin "Al día" (se contradecía con "sin pagar")',
    !q('.yo-debe') && /Hola, Beto/.test(q('.yo-linea').textContent) && !q('.yo-aldia') && !!q('.hero-cons'));
  A.setPagado(p3, be, true);
  check('Todo pagado → una línea: saludo + "Al día"', !q('.yo-card') && /Hola, Beto.*Al día/.test(q('.yo-linea').textContent));
  check('Cambiar de persona NO está en el inicio', !q('[data-act="open-yo"]'));
  click('#topbar [data-act="open-ajustes"]');
  check('…ni en el Perfil: ya sabe quién es, con sus iniciales arriba', /Beto/.test(q('#overlay .sheet-title').textContent) && !q('#overlay [data-act="open-yo"]') && q('#authBtn').textContent.trim() === 'B');
  click('[data-act="perfil-sec"][data-sec="llave"]'); setVal('#overlay [data-ch="breb-persona"]', '@beto1'); click('[data-act="perfil-sec"][data-sec=""]');
  check('Pone su llave desde el Perfil', Store.select.persona(be).breB === '@beto1' && /@beto1/.test(q('#overlay').textContent));
  click('[data-act="close-overlay"]'); window.Controller._ui.yo = '-'; irHome(); irPrimadas(); irHome();
  check('Sin persona no hay saludo', !q('.yo-card') && !q('.yo-linea'));
  window.Controller._ui.overlay = 'yo'; window.View.render(st(), Object.assign({}, window.Controller._ui, { tomadas: [an] }));
  check('Un nombre que ya tiene dueño no se ofrece', !q(`[data-act="set-yo"][data-pid="${an}"]`) && !!q(`[data-act="set-yo"][data-pid="${ca}"]`)); click('[data-act="close-overlay"]');
}

/* ---------- La cuenta para quien paga ---------- */
section('Link de cobro: pensado para quien paga');
{
  const A = Store.actions, host = A.addPersona({ nombre: 'Anfitri Prueba', estado: 'ahorrador' }), debe = A.addPersona({ nombre: 'Debe Prueba', estado: 'invitado' });
  const pr = A.createPrimada({ principalId: host, mesContable: '2020-05', fecha: '2020-05-09' }); A.addAsistencia(pr, debe);
  const ui = window.Controller._ui, d = Store.select.deudoresPorPersona().find(x => (x.personaId || x.id) === debe);
  check('Hay a quién cobrarle en la prueba', !!d);
  if (d) {
    const pid = d.personaId || d.id, ver = link => { Object.assign(ui, { yo: '-', overlay: 'cuenta', cuentaPid: pid, cuentaLink: link ? pid : null }); Store.actions.seleccionarPrimada(st().activePrimadaId); };
    ver(true);
    check('Por el link: "Hola, …", "Ya pagué" grande y sin "Enviar cuenta"', /^Hola, /.test(q('#overlay .sheet-title').textContent.trim()) && q('[data-act="cuenta-pagado"]').classList.contains('btn') && !q('[data-act="enviar-cuenta"]'));
    check('El lector de pantalla anuncia la hoja', q('#overlay').getAttribute('role') === 'dialog' && /Hola/.test(q('#overlay').getAttribute('aria-label')));
    A.setPagado(pr, debe, true); ver(true);
    check('Después de pagar le habla a quien pagó, no a quien cobra', !/Todo cobrado/.test(q('#overlay').textContent));
    A.setPagado(pr, debe, false);
    ver(false);
    check('Desde la lista de cobro: sigue "Enviar cuenta de cobro"', !!q('[data-act="enviar-cuenta"]') && !/Hola/.test(q('#overlay .sheet-title').textContent));
    click('[data-act="close-overlay"]');
  }
}

/* ---------- Te deben, llave que falta, aviso y entrega ---------- */
section('Te deben: lo ve de una quien organizó');
{
  const A = Store.actions, ui = window.Controller._ui, act0 = st().activePrimadaId, P = x => st().primadas.find(p => p.id === x);
  const host = A.addPersona({ nombre: 'Hostia Prueba', estado: 'ahorrador' }), d1 = A.addPersona({ nombre: 'Uno Prueba', estado: 'invitado' }), d2 = A.addPersona({ nombre: 'Dos Prueba', estado: 'invitado' });
  st().primadas.filter(p => p.estado === 'abierta' && Store.select.enVivo() && !Store.select.porVenir(p)).forEach(p => A.cerrarPrimada(p.id));   // sin fiesta en curso: mandaría en la tarjeta
  const pr = A.createPrimada({ principalId: host, mesContable: '2020-06', fecha: '2020-06-06' }); A.addAsistencia(pr, d1); A.addAsistencia(pr, d2);
  const home = yo => { Object.assign(ui, { yo, view: 'home', overlay: null, cobrarFijo: null }); A.seleccionarPrimada(pr); }, asis = x => P(pr).asistencias.find(a => a.personaId === x), card = () => q('#overlay .cobrar-card');
  home(host);
  check('La tarjeta grande dice cuánto le deben', /Te deben/.test(q('.mom').textContent) && q('.yo-monto').textContent === window.Util.peso(Store.select.informePrincipal(P(pr)).saldoPendiente));
  click('.mom-bot[data-act="open-cobrar"]');
  check('…y al tocarla, quiénes, con sus círculos', card().querySelectorAll('.cobrar-pay[data-id="' + pr + '"]').length === 2);
  click('[data-act="close-overlay"]');
  check('Avisa que falta su llave', !!q('.falta-llave'));
  click('.falta-llave'); q('#llave-breb').value = ''; click('[data-act="guardar-mi-llave"]');
  check('Vacía: no guarda ni cierra', !!q('#llave-breb') && !P(pr).pago.breB);
  q('#llave-breb').value = '@hostia'; click('[data-act="guardar-mi-llave"]');
  check('Queda en la primada y en su ficha, y el aviso se va', P(pr).pago.breB === '@hostia' && Store.select.persona(host).breB === '@hostia' && !q('.falta-llave') && q('#overlay').hidden);
  click('.mom-bot[data-act="open-cobrar"]'); click(`.cobrar-card .cobrar-pay[data-pid="${d1}"]`); click(`.cobrar-card .cobrar-pay[data-pid="${d2}"]`);
  check('Marcado por quien cobra: sin aviso', asis(d1).pagado && asis(d1).aviso === null);
  { const t = q('#overlay').textContent.replace(/\s/g, ' '), c = Store.select.cuentaAnfitrion(P(pr)), z = v => window.Util.peso(v).replace(/\s/g, ' ');
    check('Al cobrar al último sube su cuenta: entrega, le queda y puede marcarla', !!q('#overlay .cierre') && t.includes(z(c.entrega)) && t.includes(z(Math.abs(c.queda))) && c.recibe - c.entrega === c.queda && !!q('#overlay .cobro-cta[data-act="toggle-entrega"]')); }
  click('[data-act="close-overlay"]');
  check('Con todo cobrado la lista sigue ahí y recuerda la entrega', card().querySelectorAll('.cobrar-pay.on').length === 2 && /Falta entregar/.test(card().textContent));
  const recordar = v => { const u = Store.select.ultima, rr = Store.select.recapDeHoy; Store.select.ultima = () => P(pr); Store.select.recapDeHoy = () => null; home(host); const t = q('.mom').textContent; Store.select.ultima = u; Store.select.recapDeHoy = rr; return /Falta entregar/.test(t) === v; };
  check('Al volver, el recordatorio está en la tarjeta grande', recordar(true)); home(host);
  entrarDetalle(pr); click('[data-act="toggle-entrega"]');
  check('Se marca entregada en el Balance', !!P(pr).entrega && q('[data-act="toggle-entrega"]').getAttribute('aria-pressed') === 'true');
  check('El círculo lleva su estado: tras el login no se repite sobre algo que ya cambió', q('[data-act="toggle-entrega"]').dataset.estado === 'ya' && qa('.bal-pay').every(b => b.dataset.estado === 'ya'));
  { const v = A.createPrimada({ principalId: host, mesContable: '2020-02' }); A.addAsistencia(v, d1); A.setEntrega(pr, false); home(host);
    check('Le deben en otra: primero eso', /Te deben/.test(q('.mom').textContent));
    A.setPagado(v, d1, true); check('Sin día y de un mes pasado: también toca entregar', !!Store.select.entregaDe(P(v)));
    A.borrarPrimada(v); A.seleccionarPrimada(pr); A.setEntrega(pr, true); }
  { A.setLlavePrimada(pr, null); A.setBreBPersona(host, ''); Object.assign(ui, { overlay: 'llave', llaveId: pr }); A.seleccionarPrimada(pr); q('#llave-breb').value = '@tarde';
    P(pr).pago.breB = '@otro'; click('[data-act="guardar-mi-llave"]'); check('No pisa una llave que ya pusieron desde otro celular', P(pr).pago.breB === '@otro' && q('#overlay').hidden); }
  irHome(); check('Entregada: nada que recordar', recordar(false));
  A.setPagado(pr, d1, false); A.setLlavePrimada(pr, null); A.setBreBPersona(host, ''); home(d1);
  check('Quien debe no ve "Te deben", ve su cuenta', /Tu cuenta/.test(q('.mom').textContent));
  click('.yo-pagar');
  check('Sin llave: lo principal es pedirla', q('[data-act="pedir-llave"]').className === 'btn' && q('[data-act="cuenta-pagado"]').classList.contains('ghost'));
  click('[data-act="cuenta-pagado"]'); check('"Ya pagué" propio deja el día', asis(d1).pagado && asis(d1).aviso === window.Util.diaDeFiesta());
  if (!q('#overlay').hidden) click('[data-act="close-overlay"]');
  entrarDetalle(pr); if (q('[data-act="toggle-pagos"]')) click('[data-act="toggle-pagos"]'); check('El Balance dice que avisó', /Avisó que pagó/.test(q('.bal-aviso, .bal-lista .bal-aviso') ? q('#screen').textContent : ''));
  irHome(); ui.yo = '-'; A.borrarPrimada(pr); if (act0) A.seleccionarPrimada(act0);
}

/* ---------- Tus ganancias ---------- */
section('Tus ganancias: una ficha del inicio');
{
  const A = Store.actions, ui = window.Controller._ui;
  const g = A.addPersona({ nombre: 'Gana Prueba', estado: 'ahorrador' }), i = A.addPersona({ nombre: 'Invi Prueba', estado: 'invitado' });
  const pr = A.createPrimada({ principalId: g, mesContable: '2020-07', fecha: '2020-07-09' }); A.addAsistencia(pr, i); A.cerrarPrimada(pr);
  const como = pid => { Object.assign(ui, { yo: pid, overlay: null, view: 'home' }); A.seleccionarPrimada(st().activePrimadaId); };
  como(i); check('Un invitado no la ve', !q('[data-act="open-ganancias"]'));
  como(g); check('Un ahorrador ve su cifra', q('[data-act="open-ganancias"]').textContent.includes(window.Util.peso(Store.select.gananciasDe(g).total)));
  click('[data-act="open-ganancias"]');
  check('Al tocarla: de dónde sale y el fondo', /Tus ganancias 2020/.test(q('#overlay').textContent) && /Ganancia de todos/.test(q('#overlay').textContent) && !/undefined|NaN/.test(q('#overlay').textContent));
  click('[data-act="close-overlay"]');
  // Con el correo confirmado entra lo del ahorro; lo de las primadas sigue saliendo de la app, no de lo que diga la base.
  const P = window.Util.peso, tot = Store.select.gananciasDe(g).total, ah = (id, de) => ({ 2020: { ahorrado: 9, gano: 900000, personas: [g], yo: { id, ahorrado: 9, gano: 1, de } } }), fic = () => q('[data-act="open-ganancias"]').textContent;
  ui.ahorroEspera = true; como(g); check('Mientras llega lo del ahorro no muestra una cifra que después cambia', fic().includes('…') && !fic().includes('$'), fic());
  ui.ahorroEspera = false; ui.ahorro = ah(g, [100, 777, 30, 5]); como(g); check('La ficha suma todo', fic().includes(P(tot + 135)), fic());
  click('[data-act="open-ganancias"]'); let t = q('#overlay').textContent;
  check('La hoja: cada fuente, y la ganancia de todos del ahorro', t.includes('Inversiones' + P(100)) && t.includes('Primadas' + P(tot)) && t.includes('Rifa y calendarios' + P(5)) && t.includes('Préstamos' + P(30)) && t.includes('Ganancia de todos' + P(900000)) && !t.includes('777'), t);
  check('Las primadas, plegadas', !q('.gan-det')); click('[data-act="toggle-gan-primadas"]'); check('…y un toque las abre', !!q('.gan-det') && q('[data-act="toggle-gan-primadas"]').getAttribute('aria-expanded') === 'true'); click('[data-act="close-overlay"]');
  ui.ahorro = ah('otra', [100, 0, 30, 5]); como(g); check('Lo del ahorro de otra persona nunca se muestra', fic().includes(P(tot)) && !fic().includes(P(tot + 135)), fic());
  ui.ahorro = ah(g, [0, 5, 0, 0]); como(g); check('Si solo hay primadas, todo como antes', fic().includes(P(tot)));
  // Tu ahorro: la suma siempre cierra, y solo sale lo de uno.
  const mio = (o, pid) => ({ 2020: { ahorrado: 9, gano: 900000, personas: [g], yo: { id: pid || g, ahorrado: 9, gano: tot + 135, de: [100, tot, 30, 5] } }, mio: Object.assign({ id: pid || g, tiene: 500000, meses: [['2019-12', 9], ['2020-01', 70000], ['2020-03', 30000]], retiro: { 2020: 20000 } }, o) });
  ui.ahorro = mio(); como(g); check('La ficha dice cuánto tiene y cuánto ganó', fic().includes('Tu ahorro' + P(500000)) && fic().includes(P(tot + 135)), fic());
  click('[data-act="open-ganancias"]'); t = q('#overlay').textContent;
  check('Traía + ahorró + ganó − retiró = tiene', t.includes('Traías de 2019' + P(500000 - 100000 - tot - 135 + 20000)) && t.includes('Ahorraste en 2020' + P(100000)) && t.includes('Ganaste en 2020' + P(tot + 135)) && t.includes('Retiraste−' + P(20000)) && t.includes('Ganancia de todos' + P(900000)), t);
  check('El detalle, plegado', !q('.gan-det')); click('[data-act="toggle-ahorro"][data-k="meses"]'); t = q('.gan-det').textContent;
  check('Mes por mes, con los vacíos dichos', t.startsWith('Diciembre') && t.includes('Marzo' + P(30000)) && t.includes('FebreroSin ahorro') && q('.gan-det').children.length === 12, t);
  click('[data-act="toggle-ahorro"][data-k="gano"]'); t = q('.gan-det').textContent; check('De dónde salió la ganancia; uno abierto a la vez', qa('.gan-det').length === 1 && t.includes('Inversiones' + P(100)) && t.includes('Primadas' + P(tot)), t);
  click('[data-act="toggle-gan-primadas"]'); check('Y cada primada adentro', qa('.gan-det').length === 2); click('[data-act="close-overlay"]');
  click('[data-act="open-ganancias"]'); check('Al volver a entrar, plegado', !q('.gan-det')); click('[data-act="close-overlay"]');
  for (const [n, o, pid] of [['de otra persona', {}, 'otra'], ['que no cierra', { tiene: 5 }], ['sin cifra', { tiene: null }], ['sin meses', { meses: 'x' }]]) { ui.ahorro = mio(o, pid); como(g); check('Un ahorro ' + n + ' no se muestra', /Tus ganancias/.test(fic()) && !fic().includes(P(500000)), fic()); }
  ui.ahorro = null; ui.yo = '-';
}

/* ---------- La primada terminada, para quien fue ---------- */
section('Primada terminada: a cada quien lo suyo');
{
  const A = Store.actions, ui = window.Controller._ui, P = window.Util.peso, S = Store.select, adm = ui.admin;
  const [o, h, n] = [['Orga Fin', 'ahorrador'], ['Ahorra Fin', 'ahorrador'], ['Invi Fin', 'invitado']].map(([nombre, estado]) => A.addPersona({ nombre, estado }));
  const id = A.createPrimada({ principalId: o, mesContable: '2020-08', fecha: '2020-08-09' }); A.addAsistencia(id, h); A.addAsistencia(id, n); const p = () => st().primadas.find(x => x.id === id);
  p().asistencias.forEach(a => A.setPagado(id, a.personaId, true)); A.cerrarPrimada(id);
  const ver = (yo, admin) => { Object.assign(ui, { yo, overlay: null, view: 'detalle', balanceOpen: true, asisOpen: null, pagosOpen: false, gananciaOpen: null, cuentaAnfOpen: false }); A.seleccionarPrimada(id); ui.view = 'detalle'; ui.balanceOpen = true; ui.cuentaAnfOpen = false; window.View.render(st(), Object.assign({}, ui, { admin })); return q('.cierre') ? q('.cierre').textContent : ''; };
  const parte = S.parteIgual(p()); let t = ver(h, false); check('Quien ahorra ve lo que le toca', parte > 0 && t.startsWith('Te tocan' + P(parte)) && t.includes('Ganancia' + P(S.ganancia(p()))) && t.includes('Entre ahorradores2') && t.includes('Tu consumo' + P(S.totalAsistencia(p(), S.asistencia ? p().asistencias[1] : p().asistencias[1]))), t);
  check('…sin la cuenta de quien organizó ni el reparto otra vez', !/Entreg|Te queda|Le queda/.test(t) && !q('[data-act="toggle-cuenta-anf"]') && !/cada uno/.test(q('#screen').textContent));
  t = ver(n, false); check('Quien fue invitado ve la ganancia, no un reparto', t.startsWith('Ganancia' + P(S.ganancia(p()))) && !/Te tocan/.test(t), t);
  t = ver(o, false); check('Quien organizó sigue viendo su cuenta', /Te pagaron/.test(t) && !/Te tocan/.test(t), t);
  ver(h, true); check('Un admin tiene la cuenta de quien organizó a un toque', !!q('[data-act="toggle-cuenta-anf"]') && q('[data-act="toggle-cuenta-anf"]').textContent.includes('Cuenta de Orga Fin'));
  ui.admin = adm; Object.assign(ui, { yo: '-', view: 'home', cuentaAnfOpen: false }); A.borrarPrimada(id);
}

/* ---------- Quién va a la próxima ---------- */
section('La ficha Primadas dice de quién es la próxima, no solo el mes');
{
  const A = Store.actions, ui = window.Controller._ui, U = window.Util, fic = () => qa('.ficha').find(f => f.querySelector('.ficha-t').textContent === 'Primadas');
  const antes = { yo: ui.yo, recapVisto: ui.recapVisto }, act = st().activePrimadaId, sig = (+U.currentMonth().slice(0, 4) + 1) + '-02';
  const quien = A.addPersona({ nombre: 'Rosalba Prueba', estado: 'ahorrador' });
  const propias = [A.createPrimada({ principalId: quien, mesContable: '2020-06', fecha: '2020-06-06' }), A.createPrimada({ principalId: quien, mesContable: sig }), A.createPrimada({ principalId: quien, fecha: U.diaDeFiesta(), mesContable: U.mesDeFiesta() })];
  const enCurso = Store.select.state().primadas.find(x => x.id === propias[2]); A.changeItem(enCurso.id, quien, enCurso.productos[0].id, 1);   // ocupa la tarjeta grande
  Object.assign(ui, { yo: '-', recapVisto: '9999' }); irHome(); A.seleccionarPrimada(propias[0]);
  const f = fic(), p = Store.select.proxima();
  check('En grande va el nombre', !!p && !/^(ene|feb|mar|abr|may|jun|jul|ago|sep|oct|nov|dic)[a-z]*$|\d/i.test(f.querySelector('.ficha-v').textContent.trim()));
  check('La fecha va abajo', !!p && f.querySelector('.ficha-s').textContent.toLowerCase().startsWith((p.fecha ? U.diaMes(p.fecha) : U.monthName(p.mesContable)).toLowerCase()));
  check('Y abre todas las primadas', !!f && f.dataset.act === 'open-primadas' && !qa('.ficha-t').some(x => /^(La próxima|La última|Todas las primadas)$/.test(x.textContent)));
  propias.forEach(A.borrarPrimada); Object.assign(ui, antes); if (act) A.seleccionarPrimada(act);
}

section('La rifa: ficha, tarjeta grande y hoja');
{
  const A = Store.actions, ui = window.Controller._ui, U = window.Util, antes = JSON.parse(JSON.stringify(st())), uiAntes = { yo: ui.yo, recapVisto: ui.recapVisto };
  const hoy = U.diaDeFiesta(), mas = n => new Date(Date.parse(hoy) + n * 864e5).toISOString().slice(0, 10);
  const pon = (yo, r) => { A.replaceState({ schemaVersion: 11, primadas: [{ id: 'rq', nombre: 'Vieja', fecha: '2019-01-05', mesContable: '2019-01', estado: 'cerrada', productos: [], asistencias: [] }], personas: ['Ana', 'Beto <b>', 'Caro'].map((n, i) => ({ id: 'r' + i, nombre: n, estado: i < 2 ? 'ahorrador' : 'invitado' })), rifas: r ? [Object.assign({ id: '2019-01', numeros: { r0: '47', r1: '05' } }, r)] : [] }); Object.assign(ui, { yo, recapVisto: '9999', overlay: null, view: 'home' }); A.replaceState(st()); };
  const f = () => qa('.ficha').find(x => x.querySelector('.ficha-t').textContent === 'La rifa'), mom = () => q('.mom') ? q('.mom').textContent.replace(/\s+/g, ' ') : '';
  pon('r0', null); check('Sin rifa todavía: no hay ficha', !f());
  pon('r0', { fecha: mas(9) }); check('Antes: mi número en la ficha', !!f() && f().querySelector('.ficha-v').textContent === '47' && !/rifa/i.test(mom()));
  click(f()); check('Hoja: el mío solo en grande y nombres escapados', q('.rifa-mi').textContent === '47' && qa('.rifa-n').length === 1 && /^05Beto/.test(qa('.rifa-n')[0].textContent) && !q('.rifa-n span b')); click('[data-act="close-overlay"]');
  pon('r2', { fecha: mas(9) }); check('Invitado: la fecha y ver los números', !!f() && /Ver los números/.test(f().textContent));
  pon('r0', { fecha: mas(9), numeros: {} }); check('Anunciada: dice cuándo salen', !!f() && /Números el 1 de enero/.test(f().textContent)); click(f()); check('Hoja sin números', !q('.rifa-g') && /Tu número sale el 1 de enero/.test(q('.sheet').textContent) && !!q('.rifa-dia') && /Fecha por confirmar/.test(q('.rifa-top').textContent)); check('Las reglas, plegadas', !/se acumula/.test(q('.sheet').textContent)); click('[data-act="toggle-rifa-reglas"]'); check('…y con un toque', /se acumula/.test(q('.sheet').textContent)); click('[data-act="close-overlay"]');
  pon('r0', { fecha: hoy }); check('Ese día: tarjeta grande y sin ficha repetida', /Hoy juega la rifa ?47/.test(mom()) && !f());
  pon('r2', { fecha: hoy }); check('Ese día, invitado: no ocupa la tarjeta', !/juega la rifa/.test(mom()) && !!f());
  pon('r0', { fecha: mas(-1) }); check('Sin resultado: esperando', /Esperando el resultado/.test(mom()));
  pon('r0', { fecha: mas(-1), sorteo: { numero: '8305', fecha: mas(-1) } }); check('Ganó otro', /8305/.test(mom()) && /Ganó Beto <b> · tenías el 47/.test(mom()));
  pon('r0', { fecha: mas(-1), sorteo: { numero: '8347', fecha: mas(-1) } }); check('Gané', /¡Ganaste la rifa!/.test(mom()));
  pon('r0', { fecha: mas(-1), sorteo: { numero: '8399', fecha: mas(-1) } }); check('Nadie: se acumula y en diciembre se reparte', (/-12$/.test(st().rifas[0].id) ? /Sin ganador: se reparte/ : /Sin ganador: se acumula/).test(mom()) && !/tenías/.test(mom()));
  pon('r0', { fecha: mas(-5), sorteo: { numero: '8305', fecha: mas(-5) } }); check('Días después vuelve a la ficha', !!f() && /Ganó Beto/.test(f().textContent) && !/8305/.test(mom()));
  A.replaceState(antes); Object.assign(ui, uiAntes); irHome();
}

section('La próxima: Voy / No voy, sin Balance hasta el día');
{
  const A = Store.actions, ui = window.Controller._ui, antes = st().activePrimadaId, y = +window.Util.currentMonth().slice(0, 4) + 1;
  const h = A.addPersona({ nombre: 'Casa Prueba', estado: 'ahorrador' }), yo = A.addPersona({ nombre: 'Voy Prueba', estado: 'ahorrador' });
  const pr = A.createPrimada({ principalId: h, mesContable: y + '-05', fecha: y + '-05-09' }), P2 = x => st().primadas.find(p => p.id === x);
  Object.assign(ui, { yo, overlay: null, view: 'detalle' }); A.seleccionarPrimada(pr);
  check('Pregunta por el nombre y no hay Balance', /Voy Prueba, ¿vas/.test(q('#screen').textContent) && !q('[data-act="toggle-balance-panel"]') && !q('[data-act="compartir-informe"]'));
  click('[data-act="responder"][data-estado="va"]');
  check('"Voy" lo deja en la lista', Store.select.respuestaDe(Store.select.activePrimada(), yo) === 'va' && /Vas/.test(q('.vas-linea').textContent));
  {
    const p = Store.select.activePrimada(), t = () => q('#screen').textContent;
    check('Dice el día; al asistente no le pide la hora', /9 de mayo/.test(q('.cita-dia').textContent) && !q('[data-act="poner-cita"]') && !q('.cita a'));
    ui.yo = h; window.View.render(st(), ui); click('[data-act="poner-cita"]'); check('A quien organiza sí: abre los campos', !!q('[data-ch="hora-primada"]') && !!q('[data-ch="dir-primada"]'));
    const poner = (c, v) => { const i = q(`[data-ch="${c}"]`); i.value = v; i.dispatchEvent(new window.Event('change', { bubbles: true })); };
    poner('hora-primada', '19:30'); poner('dir-primada', 'Calle "Rara" 1 & 2'); click('[data-act="close-overlay"]');
    check('Hora, dirección y mapa', /7:30.p\..m\./.test(q('.cita-dia').textContent) && q('.cita-dir').textContent === 'Calle "Rara" 1 & 2' && /query=Calle%20%22Rara%22%201%20%26%202$/.test(q('.cita a').getAttribute('href')) && !q('[data-act="poner-cita"]'));
    p.fecha = window.Util.diaDeFiesta(); p.mesContable = p.fecha.slice(0, 7); window.View.render(st(), ui); check('El mismo día: la hora en el título y una línea con el mapa', /^Hoy, 7:30.p\..m\.$/.test(q('.topbar-dia').textContent) && /^Calle/.test(q('.cita-hoy').textContent) && !q('.cita'));
    p.fecha = y + '-05-09'; p.mesContable = y + '-05'; ui.yo = yo; window.View.render(st(), ui);
  }
  click('[data-act="responder"][data-estado="no"]');
  check('Se puede cambiar', Store.select.respuestaDe(Store.select.activePrimada(), yo) === 'no' && /No van/.test(q('#screen').textContent));
  A.setDiaPrimada(pr, ''); A.seleccionarPrimada(pr);
  check('Sin día es una tentativa: no pregunta, ofrece poner el día', !/¿vas|¿Vas|Sin responder/.test(q('#screen').textContent) && !q('[data-act="responder"]') && !q('[data-act="preguntar-grupo"]') && !q('[data-act="toggle-balance-panel"]') && /Poné el día/.test(q('#screen').textContent));
  {
    const pp = Store.select.activePrimada(), h = pp.organizadorPrincipalId, antes = [ui.yo, pp.pago.breB, Store.select.persona(h).breB];
    pp.pago.breB = null; Store.select.persona(h).breB = null; ui.yo = null; window.View.render(st(), ui);
    check('La llave que falta: a los demás no se les pide', !q('[data-act="open-mi-llave"]'));
    ui.yo = h; window.View.render(st(), ui); click('[data-act="open-mi-llave"]'); q('#llave-breb').value = '@antes'; click('[data-act="guardar-mi-llave"]');
    check('Quien recibe los pagos la pone antes de la primada', pp.pago.breB === '@antes' || Store.select.activePrimada().pago.breB === '@antes');
    check('Puesta, no se vuelve a pedir', !q('[data-act="open-mi-llave"]') && Store.select.persona(h).breB === '@antes');
    const pf = Store.select.activePrimada(); ui.yo = antes[0]; pf.pago.breB = antes[1]; Store.select.persona(h).breB = antes[2]; window.View.render(st(), ui);
  }
  irPrimadas(); check('En Primadas dice su mes y no "¿Vas?"', (t => t.includes(window.Util.monthName(st().primadas.find(x => x.id === pr).mesContable)) && !/¿Vas\?|No vas/.test(t))(q(`.hist-fila[data-id="${pr}"]`).textContent)); irHome();
  A.setDiaPrimada(pr, 9); ui.view = 'detalle'; A.seleccionarPrimada(pr);
  let mandado = null; window.navigator.share = o => { mandado = o; return Promise.resolve(); };
  click('[data-act="preguntar-grupo"]');
  check('"Preguntar en el grupo" manda la pregunta con el link', !!mandado && /¿Vas\?/.test(mandado.text) && mandado.url === 'https://primada.app/' && /en Primadapp:$/.test(mandado.text));
  check('Antes del día no se puede apuntar ni pagar', !q('.por-venir [data-act="activar-asis"]'));
  const px = Store.select.proxima; Store.select.proxima = () => P2(pr); ui.view = 'home'; A.seleccionarPrimada(antes);
  const mm = Store.select.momento; Store.select.momento = () => ({ tipo: 'proxima', primada: P2(pr) }); A.seleccionarPrimada(antes);
  click('.mom [data-act="responder"][data-estado="va"]');
  check('En la tarjeta del inicio se responde ahí mismo, aunque la abierta sea otra', Store.select.respuestaDe(P2(pr), yo) === 'va' && !enDetalle() && /Vas/.test(q('.mom [aria-pressed="true"]').textContent));
  click('.mom [data-act="responder"][data-estado="no"]'); Store.select.momento = mm; Store.select.proxima = px; irPrimadas();
  check('En Primadas la fila lo dice', [...document.querySelectorAll('.hist-row')].some(n => /va 1$|va 1\D/.test(n.textContent) && /No vas/.test(n.textContent)));
  ui.yo = '-'; A.borrarPrimada(pr);
}

/* ---------- "Igual que" para una que todavía no llega ---------- */
section('Igual que {la anterior}, con fecha futura: se pregunta, no se da por hecho');
{
  const A = Store.actions; A.replaceState(null);
  const an = A.addPersona({ nombre: 'Ana', estado: 'ahorrador' }), be = A.addPersona({ nombre: 'Beto', estado: 'invitado' });
  A.createPrimada({ principalId: an, mesContable: '2020-08', fecha: '2020-08-08', asistentes: [be] });
  irHome(); click('[data-act="new-primada"]'); click('[data-act="wz-como"]');
  click('[data-act="wz-elegir"]'); click(`[data-act="wz-anfitrion"][data-pid="${an}"]`);
  const y = +window.Util.currentMonth().slice(0, 4) + 1;
  check('Con el mes actual se eligen asistentes', !!q('.wz-van') && !/se les pregunta/.test(q('#overlay').textContent));
  irMes(y + '-03');
  check('Con un mes futuro avisa que les va a preguntar', !q('.wz-van') && /se les pregunta si van/.test(q('#overlay').textContent));
  click('[data-act="wz-crear"]');
  const p = Store.select.activePrimada();
  check('Solo entra el anfitrión; Beto queda sin responder', p.asistencias.length === 1 && Store.select.sinResponder(p).join() === be);
}

/* ---------- Avisos del celular ---------- */
section('Avisos: los programa el teléfono, pocos y solo con permiso');
{
  const A = Store.actions; A.replaceState(null);
  const an = A.addPersona({ nombre: 'Ana', estado: 'ahorrador' }), be = A.addPersona({ nombre: 'Beto', estado: 'ahorrador' });
  const y = +window.Util.currentMonth().slice(0, 4) + 1, f = y + '-03-20';
  const id = A.createPrimada({ principalId: an, mesContable: y + '-03', fecha: f });
  const esperar = ms => new Promise(r => setTimeout(r, ms));
  irHome(); click('[data-act="open-ajustes"]');
  check('En la web no se ofrecen', !q('[data-act="toggle-avisos"]')); click('[data-act="close-overlay"]');
  let pend = [], permiso = 'granted', pedidos = 0, tocar = null;
  window.Capacitor = { isNativePlatform: () => true, Plugins: { LocalNotifications: {
    getPending: async () => ({ notifications: pend.slice() }), cancel: async o => { pend = pend.filter(x => !o.notifications.some(n => n.id === x.id)); },
    schedule: async o => { pend = pend.filter(x => !o.notifications.some(n => n.id === x.id)).concat(o.notifications); }, requestPermissions: async () => { pedidos++; return { display: permiso }; },
    addListener: (_e, fn) => { tocar = fn; } } } };
  window.Controller._ui.yo = be; irHome(); await esperar(1700);
  check('Sin permiso no programa nada', pend.length === 0 && pedidos === 0);
  entrarDetalle(id); click('[data-act="responder"][data-estado="va"]');
  check('Al responder, primero explica; el teléfono todavía no pregunta', window.Controller._ui.overlay === 'avisos' && pedidos === 0);
  click('[data-act="avisos-si"]'); await esperar(1700);
  check('Con "Sí, avisame" se cierra', !window.Controller._ui.overlay);
  check('Al responder pide permiso una vez y programa hoy y los dos de pago', pedidos === 1 && pend.map(x => x.extra.tipo).join() === 'hoy,pago,pago2');
  check('Textos con el nombre de la primada y sin cifras', pend.every(x => x.title === 'Primada de Ana' && !/\$/.test(x.body)));
  check('A las 11 a. m. del día', pend[0].schedule.at.getHours() === 11 && pend[0].schedule.at.getDate() === 20);
  A.setPagado(id, be, true); await esperar(1700);
  check('Si ya pagó, el recordatorio de pago se cancela', pend.map(x => x.extra.tipo).join() === 'hoy');
  irHome(); click('[data-act="open-ajustes"]'); click('[data-act="toggle-avisos"]'); await esperar(1700);
  check('Apagarlos en Ajustes borra lo programado', pend.length === 0 && q('[data-act="toggle-avisos"]').getAttribute('aria-checked') === 'false');
  permiso = 'denied'; click('[data-act="toggle-avisos"]'); await esperar(1700);
  check('Con el permiso negado siguen apagados', pend.length === 0 && q('[data-act="toggle-avisos"]').getAttribute('aria-checked') === 'false');
  click('[data-act="close-overlay"]'); window.Avisos.alTocar(window.Controller._abrirAviso);
  tocar({ notification: { extra: { tipo: 'hoy', primada: id } } });
  check('Tocar el aviso abre esa primada', window.Controller._ui.view === 'detalle' && Store.select.activePrimada().id === id);
  irHome(); tocar({ notification: { extra: { tipo: 'cobro', primada: id } } });
  check('Tocar el de la cuenta de cobro abre la primada', window.Controller._ui.view === 'detalle' && !window.Controller._ui.overlay);
  tocar({ notification: { extra: { tipo: 'rifa', primada: '2027-01' } } });
  check('Tocar el de la rifa abre la rifa', window.Controller._ui.overlay === 'rifa');
  tocar({ notification: { extra: { tipo: 'pago2', primada: id } } });
  check('Tocar el de pago abre su cuenta', window.Controller._ui.overlay === 'cuenta' && window.Controller._ui.cuentaPid === be);
  click('[data-act="close-overlay"]');
  // Al elegir el nombre se ofrece una sola vez; "Ahora no" no insiste.
  window.localStorage.removeItem('laPrimada_avisos'); const antesPed = pedidos, elegir = () => { irHome(); window.Controller._ui.overlay = 'yo'; window.View.render(Store.select.state(), window.Controller._ui); click(`[data-act="set-yo"][data-pid="${be}"]`); };
  elegir(); check('Al elegir quién sos, ofrece los avisos', !!q('[data-act="avisos-no"]')); click('[data-act="avisos-no"]');
  check('"Ahora no": se cierra sin pedir permiso', !window.Controller._ui.overlay && pedidos === antesPed && window.localStorage.getItem('laPrimada_avisos') === 'no');
  elegir(); check('…y no vuelve a preguntar', !window.Controller._ui.overlay);
  delete window.Capacitor; window.localStorage.removeItem('laPrimada_avisos'); elegir(); check('En la web no pregunta', !window.Controller._ui.overlay);
  window.localStorage.removeItem('laPrimada_yo'); window.Controller._ui.yo = null; irHome();
}

/* ---------- Pidió después de pagar · El recap ---------- */
{
  const A = Store.actions, an = q => A.addPersona({ nombre: q, estado: 'ahorrador' });
  const [x, y] = [an('Rosa'), an('Tulio')], hoy = window.Util.diaDeFiesta();
  const id = A.createPrimada({ principalId: x, mesContable: hoy.slice(0, 7), fecha: hoy, asistentes: [y] });
  const pr = () => Store.select.state().primadas.find(p => p.id === id), prod = pr().productos[0].id, pago = () => q('.pay').textContent.replace(/\s+/g, ' ').trim();
  A.changeItem(id, y, prod, 1); A.setPagado(id, y, true); irHome(); entrarDetalle(id); activar(y);
  check('Pagado: "Pagado · Deshacer"', /Pagado Deshacer/.test(pago()));
  click(`[data-act="item-plus"][data-pid="${y}"][data-prod="${prod}"]`);
  check('Pide algo después de pagar: la línea lo dice y NO cambia el pago sola', pago() === 'Ya había pagado Vuelve a deber' && pr().asistencias.find(a => a.personaId === y).pagado === true);
  click(`[data-act="item-minus"][data-pid="${y}"][data-prod="${prod}"]`);
  check('Si se quita, vuelve a "Pagado"', /Pagado Deshacer/.test(pago()));
  click(`[data-act="item-plus"][data-pid="${y}"][data-prod="${prod}"]`); click('.pay-debe');
  check('"Vuelve a deber" devuelve la cuenta y avisa con la cifra', pr().asistencias.find(a => a.personaId === y).pagado === false && /Tulio vuelve a deber \$/.test(q('#toast').textContent));
  A.setPagado(id, y, true);
  check('Pagada de nuevo, no queda la marca vieja', !q('.pay-debe'));
  activar(y); click(`[data-act="item-minus"][data-pid="${y}"][data-prod="${prod}"]`); click(`[data-act="item-plus"][data-pid="${y}"][data-prod="${prod}"]`);
  check('Corregir (−1 y +1) no inventa deuda', /Pagado Deshacer/.test(pago()));
  A.applyRemoteConsumo(id, { op: 'INSERT', consumo: { id: 'cnsRemoto1', personaId: y, productoId: prod, cantidad: 1 } });
  check('Lo apuntado desde otro celular también cuenta', !!q('.pay-debe'));

  const m = n => '2019-0' + n, p1 = A.createPrimada({ principalId: x, mesContable: m(3), fecha: m(3) + '-02', asistentes: [y] });
  const p2 = A.createPrimada({ principalId: y, mesContable: m(5), fecha: m(5) + '-02', asistentes: [x] });
  let realMom; const real = Store.select.recapDeHoy; Store.select.recapDeHoy = () => '2019';
  window.Controller._ui.yo = y; irHome(); window.Controller._ui.view = 'home'; A.seleccionarPrimada(p2); irHome();
  Store.select.momento = (f => (a, b) => { const m = f(a, b); return m && m.tipo === 'recap' ? m : { tipo: 'recap', anio: '2019' }; })(realMom = Store.select.momento); A.seleccionarPrimada(p2);
  click('.mom [data-act="open-recap"]');
  check('El recap abre desde el inicio con lo de esa persona', !!q('.rc') && /Tulio, este año/.test(q('.rc').textContent) && /dos veces/.test(q('.rc h1').textContent));
  { const V = window.View, real = V.compartirVideo; let v = null; V.compartirVideo = (d, n, t) => { v = { d, t }; };
    let b = null; for (let i = 0; i < 20 && !(b = q('.rc .s.on [data-rc="compartir"]')); i++) q('.rc').dispatchEvent(new window.KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    check('Al final ofrece compartir el suyo y el de todos', !!b && !!q('.rc [data-rc="compartir-todos"]'));
    if (b) { b.dispatchEvent(new window.MouseEvent('click', { bubbles: true })); check('El suyo sale en video con su nombre, sin enlace', !!v && !!v.d.yo && v.t === 'El 2019 de Tulio');
      q('.rc [data-rc="compartir-todos"]').dispatchEvent(new window.MouseEvent('click', { bubbles: true })); check('El de todos no lleva lo de nadie', !!v && !v.d.yo && v.t === 'Nuestro 2019 en primadas'); }
    V.compartirVideo = real; }
  q('.rc .cerrar').dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  check('La X lo cierra', !q('.rc') && !window.Controller._ui.recap);
  check('Queda anotado que ya lo vio', window.Controller._ui.recapVisto === '2019' && window.localStorage.getItem('laPrimada_recapVisto') === '2019');
  irPrimadas(); check('…y sigue en Primadas, dentro de su año', !!q('.prims-recap[data-id="2019"]'));
  click('.prims-recap[data-id="2019"]'); q('.rc .cerrar').dispatchEvent(new window.MouseEvent('click', { bubbles: true })); check('Al cerrarlo desde ahí, se queda ahí', !!q('.prims'));
  window.Controller._ui.yo = null; irHome(); A.seleccionarPrimada(p2); click('.mom [data-act="open-recap"]');
  check('Sin nombre, primero pregunta quién sos', !q('.rc') && /mirá tu 2019/.test(q('#overlay').textContent));
  click('[data-act="recap-general"]');
  check('"No estoy en la lista" muestra el general', !!q('.rc') && !/te viste con/.test(q('.rc').textContent));
  q('.rc .cerrar').dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  Store.select.recapDeHoy = real; Store.select.momento = realMom; [id, p1, p2].forEach(i => A.borrarPrimada(i)); irHome();
}

/* ---------- Resumen ---------- */
console.log(`\n${'='.repeat(50)}`);
console.log(`E2E: ${pass} pasaron, ${fail} fallaron`);
if (fail) { console.log('Fallaron:\n  - ' + fails.join('\n  - ')); process.exit(1); }
console.log('E2E verde ✓');
process.exit(0);   // el reintento de la cola (cada 10 s) sigue vivo en jsdom y no dejaba terminar

}   // fin runTests
