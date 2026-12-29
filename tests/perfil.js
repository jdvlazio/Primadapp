/* ============================================================
   CADA CORREO ES UNA PERSONA — la app entera (jsdom) contra una nube en memoria con las reglas de supabase/perfiles.sql.
   Cada "celular" tiene su propio almacenamiento y su sesión. Correr: node tests/perfil.js
   ============================================================ */
'use strict';
const fs = require('fs'), path = require('path'), { JSDOM } = require('jsdom'), ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0; const check = (n, ok, x) => { ok ? pass++ : fail++; console.log((ok ? '  ✓ ' : '  ✗ ') + n + (ok ? '' : '  → ' + JSON.stringify(x))); };
const espera = ms => new Promise(r => setTimeout(r, ms)), cp = x => JSON.parse(JSON.stringify(x));
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8').replace(/<script src="js\/[^"]+"><\/script>\s*/g, '').replace(/<script src="https[^>]*><\/script>/g, '');

const T = { personas: [], primadas: [], settings: [{ id: 'singleton', data: { cover: { ahorrador: 15000, invitado: 10000 }, defaultProducts: [] } }], consumos: [], rifas: [], lugares: [], profiles: [] };
T.primadas.push({ id: 'q1', nombre: 'Ana', fecha: '2020-01-10', mes_contable: '2020-01', estado: 'cerrada', organizador_principal_id: 'p1', data: { fecha: '2020-01-10', cover: { ahorrador: 0, invitado: 0 }, productos: [], asistencias: [{ personaId: 'p1', estadoEnEseMomento: 'ahorrador', rol: 'principal', pagado: true }], pago: {} } });
const correo = { u1: 'juan@x.co', u2: 'beto@x.co', u3: 'edi@x.co' };
for (const [id, nombre] of [['p1', 'Ana'], ['p2', 'Beto'], ['p3', 'Juan Pablo'], ['p4', 'Eva']]) T.personas.push({ id, nombre, estado: 'ahorrador', breb: null, oculta: false });
for (const [u, role] of [['u1', 'admin'], ['u2', 'miembro'], ['u3', 'editor']]) T.profiles.push({ user_id: u, email: correo[u], role, persona_id: null, persona_ok: false });

function cliente(cel) {
  const yo = () => T.profiles.find(p => cel.uid === p.user_id), rol = () => (yo() || {}).role, err = (code, message) => ({ data: null, error: { code, message } });
  const ver = (t, r) => t !== 'profiles' || rol() === 'admin' || r.user_id === cel.uid;
  const puede = (t, op) => t === 'personas' && op === 'update' || t === 'settings' ? ['admin', 'editor'].includes(rol()) : t === 'profiles' ? rol() === 'admin' : !!cel.uid;
  const mk = (t, op, fila) => { const f = []; const b = { eq(c, v) { f.push(r => r[c] === v); return b; }, is() { return b; }, gt(c, v) { f.push(r => r[c] > v); return b; }, or() { return b; }, order() { return b; }, limit() { return b; }, select() { return b; },
    then(ok, mal) { return Promise.resolve().then(async () => {
      if (t === 'profiles' && cel.demora) await espera(cel.demora);
      if (cel.sinRed) return err('', 'TypeError: Failed to fetch');
      const l = T[t].filter(r => ver(t, r) && f.every(g => g(r)));
      if (op === 'select') return { data: cp(l), error: null };
      if (op === 'insert' || op === 'upsert') { const h = T[t].find(r => r.id === fila.id); if (!puede(t, h ? 'update' : 'insert')) return err('42501', 'new row violates row-level security policy'); if (h) Object.assign(h, fila); else T[t].push(cp(fila)); return { data: null, error: null }; }
      if (!puede(t, op)) return { data: [], error: null };
      l.forEach(r => { if ('persona_id' in fila && fila.persona_id !== r.persona_id) r.persona_ok = false; Object.assign(r, fila); }); return { data: cp(l), error: null };
    }).then(ok, mal); } }; return b; };
  return { from: t => ({ select: () => mk(t, 'select'), insert: r => mk(t, 'insert', r), upsert: r => mk(t, 'upsert', r), update: r => mk(t, 'update', r), delete: () => mk(t, 'delete') }),
    rpc: async (fn, a) => { cel.rpc.push(fn); if (cel.sinRed) return err('', 'TypeError: Failed to fetch'); if (!yo()) return err('42501', 'permission denied');
      if (fn === 'personas_con_cuenta') return { data: T.profiles.filter(p => p.persona_id).map(p => p.persona_id), error: null };
      if (fn === 'soy_persona') { if (yo().persona_id) return { data: yo().persona_id, error: null }; if (T.profiles.some(p => p.persona_id === a.p_id)) return err('23505', 'duplicate key value violates unique constraint "profiles_persona"'); yo().persona_id = a.p_id; return { data: a.p_id, error: null }; }
      if (fn === 'set_llave_persona') { T.personas.find(p => p.id === a.p_id).breb = a.p_breb; }
      if (fn === 'mi_recap') { if (cel.lento) await espera(cel.lento); const y = yo(); return { data: y.persona_id && y.persona_ok ? { 2020: { ahorrado: 400, gano: 75, personas: ['p1', 'p2', 'px'], yo: y.persona_id === 'p4' ? null : { id: y.persona_id, ahorrado: 100, gano: 35, de: [10, 20, 0, 5] } } } : null, error: null }; }
      return { data: null, error: null }; },
    auth: { getSession: async () => ({ data: { session: cel.uid ? { user: { id: cel.uid, email: correo[cel.uid] } } : null } }), onAuthStateChange: cb => { cel.cambia = cb; return { data: { subscription: { unsubscribe() {} } } }; },
      signOut: async () => { if (cel.sinRed) return { error: { message: 'Failed to fetch' } }; cel.uid = null; cel.cambia('SIGNED_OUT', null); return { error: null }; } },
    channel: () => { const c = { on: () => c, subscribe: () => c, track() {}, send() {}, unsubscribe() {}, presenceState: () => ({}) }; return c; }, removeChannel() {} };
}
// Abre la app en un celular: `disco` es lo que ya tenía guardado, `uid` la sesión con que arranca.
async function abrir(uid, disco, o) {
  const cel = Object.assign({ uid: uid || null, rpc: [], preguntas: [], si: true }, o);
  const dom = new JSDOM(html, { runScripts: 'dangerously', pretendToBeVisual: true, url: 'http://localhost/' }), w = dom.window;
  await new Promise(r => w.document.readyState === 'complete' ? r() : w.addEventListener('load', r));
  Object.entries(disco || {}).forEach(([k, v]) => w.localStorage.setItem(k, v)); w.getComputedStyle = () => ({ height: '0px', getPropertyValue: () => '' });
  w.supabase = { createClient: () => cliente(cel) };
  ['config', 'util', 'emojis', 'api', 'auth', 'store', 'avisos', 'recap', 'reloj-puente', 'view', 'controller'].forEach(f => { const s = w.document.createElement('script'); s.textContent = fs.readFileSync(path.join(ROOT, 'js', f + '.js'), 'utf8'); w.document.body.appendChild(s); });
  for (let i = 0; i < 300 && !w.__appReady; i++) await espera(10); await espera(60);
  const q = s => w.document.querySelector(s), ui = w.Controller._ui;
  const txt = s => (q(s) || {}).textContent || '';
  return Object.assign(cel, { w, q, ui, disco: k => w.localStorage.getItem(k), txt, cerrar: () => w.close(),
    toca: async s => { const b = q(s); if (!b) throw new Error('no está ' + s); b.dispatchEvent(new w.MouseEvent('click', { bubbles: true, cancelable: true })); await espera(60);
      const si = q('[data-act="pregunta-si"]'); if (si) { cel.preguntas.push(txt('.sheet-title')); (cel.si ? si : q('[data-act="pregunta-no"]')).click(); await espera(60); } },
    entrar: async u => { cel.uid = u; cel.cambia('SIGNED_IN', { user: { id: u, email: correo[u] } }); await espera(900); } });
}
const d0 = new Date(Date.now() - 6 * 3600e3), hoy = [d0.getFullYear(), String(d0.getMonth() + 1).padStart(2, '0'), String(d0.getDate()).padStart(2, '0')].join('-');
const dueño = u => T.profiles.find(p => p.user_id === u).persona_id, INI = '#authBtn', OV = '#overlay';

(async () => {
  let c;
  console.log('\nSolo mirando, sin entrar');
  c = await abrir(null, { laPrimada_yo: 'p1' });
  check('no saluda a nadie, aunque en ese celular hubieran elegido un nombre', !/Hola/.test(c.txt('#screen')) && !c.ui.yo, c.ui.yo);
  check('arriba hay dos botones: crear y entrar', c.w.document.querySelectorAll('#topbar button').length === 2 && c.q(INI).title === 'Entrar');
  await c.toca(INI); check('el botón lleva a entrar', c.ui.overlay === 'login'); c.cerrar();

  console.log('\nLa primera vez');
  c = await abrir(null); await c.entrar('u2');
  check('pregunta quién sos', c.ui.overlay === 'yo', c.ui.overlay);
  c.si = false; await c.toca('[data-act="set-yo"][data-pid="p2"]'); check('se confirma con el nombre; si dice que no, no pasa nada', /¿Sos Beto\?/.test(c.preguntas[0]) && !dueño('u2'), c.preguntas);
  c.si = true; await c.toca('[data-act="set-yo"][data-pid="p2"]'); check('queda unido a su correo', dueño('u2') === 'p2' && c.ui.yo === 'p2', dueño('u2'));
  check('saluda y muestra su inicial', /Hola, Beto/.test(c.txt('#screen')) && c.txt(INI).trim() === 'B', c.txt(INI));
  await c.toca(INI); check('Perfil: nombre, correo y nada de "Cambiar"', /Beto/.test(c.txt(OV)) && /beto@x\.co/.test(c.txt(OV)) && !c.q(OV + ' [data-act="open-yo"]') && !/Cambiar/.test(c.txt(OV)), c.txt(OV));
  check('no ve Personas ni Cover', !c.q('[data-sec="personas"]') && !c.q('[data-sec="cover"]'));
  await c.toca('[data-act="perfil-sec"][data-sec="llave"]'); check('su llave, un toque adentro', !!c.q('[data-ch="breb-persona"][data-pid="p2"]'));
  await c.toca('[data-act="perfil-sec"][data-sec=""]'); c.sinRed = true; await c.toca('[data-act="cerrar-sesion"]'); check('sin señal no dice que cerró', c.ui.yo === 'p2' && /No se pudo cerrar/.test(c.txt('.toast')), c.txt('.toast')); c.sinRed = false;
  await c.toca('[data-act="cerrar-sesion"]'); await espera(900);
  check('cerrar sesión: el celular la olvida, la cuenta no', !c.ui.yo && !c.disco('laPrimada_yo') && dueño('u2') === 'p2' && !/Hola/.test(c.txt('#screen')));
  await c.entrar('u2'); check('al volver a entrar no pregunta', c.ui.yo === 'p2' && c.ui.overlay !== 'yo', c.ui.overlay); c.cerrar();

  console.log('\nOtro celular');
  c = await abrir('u2'); check('lo reconoce sin preguntar', c.ui.yo === 'p2' && !c.ui.overlay && c.txt(INI).trim() === 'B', [c.ui.yo, c.ui.overlay]); c.cerrar();
  c = await abrir('u2', { laPrimada_yo: 'p4' }); check('manda la cuenta, no lo que tenía el celular', c.ui.yo === 'p2' && c.rpc.indexOf('soy_persona') < 0, c.ui.yo); c.cerrar();
  c = await abrir('u2', { laPrimada_yo: 'p2', laPrimada_yoDe: 'u2' }, { sinRed: true }); check('sin señal, sigue saludando', c.ui.yo === 'p2', c.ui.yo); c.cerrar();

  console.log('\nQuien ya había elegido nombre antes de este cambio');
  c = await abrir('u1', { laPrimada_yo: 'p3' }); check('se le propone ese nombre, sin unirlo solo', !dueño('u1') && /¿Sos Juan Pablo\?/.test(c.txt('.yo-card')) && !c.ui.overlay, [dueño('u1'), c.txt('.yo-card')]);
  await c.toca('.yo-card [data-act="set-yo"]'); check('con un toque queda unido, sin otra confirmación', dueño('u1') === 'p3' && c.ui.yo === 'p3' && !c.preguntas.length, [dueño('u1'), c.preguntas]);
  check('dos nombres, dos iniciales', c.txt(INI).trim() === 'JP', c.txt(INI)); c.cerrar();
  c = await abrir('u3', { laPrimada_yo: 'p2' }); check('si ese nombre ya es de otro, no lo toma', !dueño('u3') && !c.ui.yo, [dueño('u3'), c.ui.yo]);
  await c.toca('#screen [data-act="open-yo"]'); check('y los nombres con dueño no se ofrecen', !c.q('[data-act="set-yo"][data-pid="p2"]') && !c.q('[data-act="set-yo"][data-pid="p3"]') && !!c.q('[data-act="set-yo"][data-pid="p4"]'));
  T.profiles[1].persona_id = 'p4'; await c.toca('[data-act="set-yo"][data-pid="p4"]'); check('si alguien se adelantó, lo dice y deja elegir otro', /otro correo/.test(c.txt('.toast')) && c.ui.overlay === 'yo' && !c.q('[data-act="set-yo"][data-pid="p4"]'), c.txt('.toast')); T.profiles[1].persona_id = 'p2';
  c.sinRed = true; await c.toca('[data-act="set-yo"][data-pid="p1"]'); check('sin señal no queda a medias', !c.ui.yo && c.ui.overlay === 'yo' && /No se pudo/.test(c.txt('.toast')), c.txt('.toast')); c.sinRed = false;
  await c.toca('[data-act="yo-saltar"]'); check('"No estoy en la lista" se recuerda', c.disco('laPrimada_yo') === '-' && c.disco('laPrimada_yoDe') === 'u3');
  const dis = { laPrimada_yo: '-', laPrimada_yoDe: 'u3' }; c.cerrar(); c = await abrir('u3', dis); check('…y no insiste al abrir', !c.ui.overlay && c.ui.yo === '-');

  console.log('\nQuien puede editar, y quien administra');
  await c.toca(INI); check('editor: ve Personas y Cover, y puede elegir su nombre', !!c.q('[data-sec="personas"]') && !!c.q('[data-sec="cover"]') && !!c.q('[data-act="open-yo"]') && c.ui.admin === false);
  await c.toca('[data-sec="cover"]'); const i = c.q('[data-ch="cover-ahorrador"]'); i.value = '20000'; i.dispatchEvent(new c.w.Event('change', { bubbles: true })); await espera(700); check('su cambio de cover llega a la nube', T.settings[0].data.cover.ahorrador === 20000, T.settings[0]);
  const pone = async (v, ev) => { const n = c.q('[data-ch="cover-ahorrador"]'); n.value = v; n.dispatchEvent(new c.w.Event(ev, { bubbles: true })); await espera(700); return T.settings[0].data.cover.ahorrador; };
  await pone('2', 'input'); check('borrar el campo no deja el cover en $0', await pone('', 'input') === 20000 && await pone('', 'change') === 20000 && c.q('[data-ch="cover-ahorrador"]').value === '20000', T.settings[0].data.cover);
  check('ni negativo', await pone('-5000', 'change') === 20000); check('un 0 escrito sí vale', await pone('0', 'change') === 0); await pone('20000', 'change');
  await c.toca('[data-act="perfil-sec"][data-sec=""]'); await c.toca('[data-sec="personas"]'); await c.toca('[data-act="toggle-ajustes-sec"][data-sec="per-ahorrador"]'); await c.toca('[data-act="editar-persona"][data-pid="p4"]');
  const n = c.q('[data-ch="rename-persona"]'); n.value = 'Eva María'; n.dispatchEvent(new c.w.Event('change', { bubbles: true })); await espera(700); check('y el de un nombre', T.personas[3].nombre === 'Eva María', T.personas[3]);
  check('no ve correos', !/@x\.co/.test(c.txt(OV))); c.cerrar();
  c = await abrir('u1'); await c.toca(INI); await c.toca('[data-sec="personas"]'); await c.toca('[data-act="toggle-ajustes-sec"][data-sec="per-ahorrador"]'); await c.toca('[data-act="editar-persona"][data-pid="p2"]');
  check('quien administra ve con qué correo entra cada uno', /beto@x\.co/.test(c.txt(OV)), c.txt(OV)); check('pide confirmar el correo', !!c.q('[data-act="confirmar-persona"]')); await c.toca('[data-act="confirmar-persona"]'); check('confirmado una vez, ya no lo pide', T.profiles.find(p => p.user_id === 'u2').persona_ok === true && !c.q('[data-act="confirmar-persona"]'), T.profiles); await c.toca('[data-act="soltar-persona"]'); check('"No es suyo" lo suelta', !dueño('u2') && !/beto@x\.co/.test(c.txt(OV)), dueño('u2'));
  c.w.history.back(); await espera(150); check('"atrás" vuelve a la lista de personas', c.ui.overlay === 'ajustes' && c.ui.perfilSec === 'personas' && !c.ui.editPersonaId, [c.ui.overlay, c.ui.perfilSec, c.ui.editPersonaId]);
  c.w.history.back(); await espera(150); check('…después al Perfil', c.ui.overlay === 'ajustes' && !c.ui.perfilSec); c.w.history.back(); await espera(150); check('…y al inicio', !c.ui.overlay && c.ui.view === 'home'); c.cerrar();
  c = await abrir('u2', { laPrimada_yo: 'p2', laPrimada_yoDe: 'u2' }); check('a esa cuenta la app le vuelve a preguntar', !c.ui.yo && !!c.q('#screen [data-act="open-yo"]'), c.ui.yo); c.cerrar();

  console.log('\nUn celular que cambia de manos');
  T.profiles[1].persona_id = 'p2'; c = await abrir('u2'); c.uid = null; c.cambia('SIGNED_OUT', null); await espera(900); check('sesión vencida: sigue saludando a quien era', c.ui.yo === 'p2');
  await c.entrar('u1'); check('entra otro: ya es el otro', c.ui.yo === 'p3' && c.disco('laPrimada_yoDe') === 'u1', c.ui.yo); c.cerrar();

  c = await abrir('u2'); await c.toca(INI); c.uid = null; c.cambia('SIGNED_OUT', null); await espera(300); check('si la sesión se cae con el Perfil abierto, se cierra', !c.ui.overlay, c.ui.overlay); c.cerrar();

  console.log('\nEl árbol del recap: la plata, solo a quien confirmó su correo');
  const YO = T.profiles.map(p => [p, p.persona_id, p.persona_ok]), une = (u, id, k) => { const p = T.profiles.find(x => x.user_id === u); p.persona_id = id; p.persona_ok = k; };
  T.profiles.forEach(p => { p.persona_id = null; p.persona_ok = false; });
  const recap = async (u, antes, o) => { const x = await abrir(u, {}, o); let R; x.w.Recap.abrir = r => { R = r; }; x.w.Store.select.recap = (an, pid) => ({ anio: an, veces: [], gente: [], yo: pid ? { id: pid } : null }); await antes(x); const v = { R, F: R && R.fondo, x }; return v; };
  const clic = async (x, id) => { const b = x.w.document.createElement('button'); b.dataset.act = 'open-recap'; b.dataset.id = id || '2020'; x.q('.app-scroll').appendChild(b); b.click(); await espera(80); };
  une('u2', 'p2', false); let r = await recap('u2', x => clic(x)); check('correo sin confirmar: sin árbol', r.R && !r.F, r.F); check('…ni nada del ahorro en Tus ganancias', !r.x.ui.ahorro && !r.x.ui.ahorroEspera); r.x.cerrar();
  une('u2', 'p2', true); r = await recap('u2', x => clic(x)); check('confirmado: el total y lo suyo', r.F && r.F.ahorrado === 400 && r.F.de[0][1] === 75 && r.F.yo.id === 'p2' && r.F.yo.ahorrado === 100, r.F); check('lo suyo queda también para Tus ganancias', r.x.ui.ahorro && r.x.ui.ahorro[2020].yo.id === 'p2' && !r.x.ui.ahorroEspera); check('solo personas que existen', r.F && r.F.personas.join() === 'p1,p2', r.F);
  check('no queda guardado en el celular', !Object.keys(r.x.w.localStorage).some(k => /"ahorrado"|"sembrado"/.test(r.x.w.localStorage.getItem(k)))); r.x.uid = null; r.x.cambia('SIGNED_OUT', null); await espera(200); check('…y Tus ganancias también lo olvida', !r.x.ui.ahorro && !r.x.ui.ahorroEspera); let R2; r.x.w.Recap.abrir = q => { R2 = q; }; r.x.ui.recap = null; r.x.ui.yo = 'p2'; r.x.ui.overlay = null; await clic(r.x); check('al cerrar sesión se va', R2 && !R2.fondo, R2); r.x.cerrar();
  r = await recap('u2', x => clic(x), { lento: 1800 }); check('si viene en camino, espera', !r.R); await espera(1900); r.x.cerrar();
  r = await recap('u2', async x => { await clic(x); await espera(900); }, { lento: 600 }); check('…y abre con el árbol', r.F && r.F.ahorrado === 400, r.F); r.x.cerrar();
  r = await recap('u2', async x => { await clic(x); await espera(2300); }, { lento: 6000 }); check('si tarda de más, abre sin él', r.R && !r.F, r.F); r.x.cerrar();
  r = await recap(null, async x => { x.ui.yo = 'p2'; await clic(x); }); check('sin entrar, aunque diga quién es: sin plata', r.R && !r.F && !r.x.rpc.includes('mi_recap'), r.x.rpc); r.x.cerrar();
  une('u2', 'p4', true); r = await recap('u2', x => clic(x)); check('quien no ahorra ve el del grupo y nada propio', r.F && r.F.ahorrado === 400 && r.F.yo === null, r.F); r.x.cerrar();
  YO.forEach(([p, a, b]) => { p.persona_id = a; p.persona_ok = b; });

  console.log('\nEntrar para apuntar, con mala señal');
  T.primadas.push({ id: 'q2', nombre: 'Ana', fecha: hoy, mes_contable: hoy.slice(0, 7), estado: 'abierta', organizador_principal_id: 'p1', data: { fecha: hoy, cover: { ahorrador: 0, invitado: 0 }, productos: [{ id: 'b1', nombre: 'Poker', emoji: '🍺', costoNeto: 1, precioVenta: 2 }], asistencias: [{ personaId: 'p1', estadoEnEseMomento: 'ahorrador', rol: 'principal', pagado: true }, { personaId: 'p2', estadoEnEseMomento: 'ahorrador', rol: 'asistente' }], pago: {} } });
  c = await abrir(null); await c.toca('[data-act="entrar-primada"][data-id="q2"]'); await c.toca('[data-act="asis-activar"][data-pid="p2"], .asis-fila[data-pid="p2"]');
  const MAS = '[data-act="item-plus"][data-pid="p2"][data-prod="b1"]'; await c.toca(MAS); check('pide entrar', c.ui.overlay === 'login');
  c.demora = 1500; await c.entrar('u2'); check('el toque se cumple sin esperar al perfil', T.consumos.length === 1, T.consumos.length);
  await espera(400); await c.toca(MAS); await espera(3500); check('y no se repite cuando el perfil llega', T.consumos.length === 2, T.consumos.length); c.cerrar();

  console.log(`\nPERFIL: ${pass} pasaron, ${fail} fallaron`); process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
