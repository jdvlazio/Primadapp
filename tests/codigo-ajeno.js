// CÓDIGO AJENO: la entrada es abierta. Con textos e ids que intentan meter código, ninguna pantalla puede crear una etiqueta ni un atributo.
const fs = require('fs'), R = __dirname + '/../', { JSDOM } = require('jsdom');
const w = new JSDOM(fs.readFileSync(R + 'index.html', 'utf8').replace(/<script src="[^"]+"><\/script>\s*/g, ''), { runScripts: 'dangerously', pretendToBeVisual: true, url: 'http://localhost/' }).window;
let si = 0, no = 0; const ok = (t, x) => { x ? si++ : (no++, console.log('FALLA', t)); };
w.addEventListener('load', async () => {
  for (const f of 'config util emojis api auth store avisos recap view controller'.split(' ')) { const s = w.document.createElement('script'); s.textContent = fs.readFileSync((process.env.APP_JS || R + 'js') + '/' + f + '.js', 'utf8'); w.document.body.appendChild(s); }
  for (let i = 0; i < 400 && !w.__appReady; i++) await new Promise(r => setTimeout(r, 10));
  const S = w.Store, B = k => `${k}"><b class=pwn>'`, U = w.Util, mes = U.currentMonth(), d = U.currentDate(), viejo = (+mes.slice(0, 4) - 1) + '-11';
  const pr = (id, fecha, estado) => ({ id, nombre: B('n'), fecha, mesContable: fecha.slice(0, 7), estado, organizadorPrincipalId: 'p1', pago: { breB: B('b') }, cover: { ahorrador: 5, invitado: 4 }, noVan: [{ personaId: 'p3' }],
    productos: [{ id: 'c1', nombre: B('c'), emoji: B('e'), costoNeto: 1, precioVenta: 9 }, { id: 'c2', nombre: 'Agua', emoji: '💧', costoNeto: 1, precioVenta: 9 }],
    asistencias: [{ personaId: 'p1', rol: 'principal', estadoEnEseMomento: 'ahorrador', pagado: true }, { personaId: 'p2', rol: 'asistente', estadoEnEseMomento: 'ahorrador', pagado: false }],
    consumos: [{ id: 'j' + id, personaId: 'p2', productoId: 'c1', cantidad: 1, apuntadoPor: 'ajeno', createdAt: B('t') }, { id: 'k' + id, personaId: 'p2', productoId: 'c1', cantidad: 1, apuntadoPor: B('u'), createdAt: B('t') }] });
  const base = () => ({ schemaVersion: 12, settings: { cover: { ahorrador: 5, invitado: 4 }, defaultProducts: [{ id: 'c1', nombre: B('c'), emoji: B('e'), costoNeto: 1, precioVenta: 9 }] },
    personas: ['p1', 'p2', 'p3'].map(id => ({ id, nombre: B(id), estado: 'ahorrador', breB: B('b') })), activePrimadaId: 'q1', primadas: [pr('q1', d, 'abierta'), pr('q2', viejo + '-10', 'cerrada'), pr('q3', viejo + '-02', 'abierta'), Object.assign(pr('q4', '2099-05-09', 'abierta'), { mesContable: '2099-05', consumos: [], hora: '19:30', conLugar: true })], lugares: { q1: B('d'), q4: B('d') }, rifas: [{ id: mes, fecha: mes + '-28', numeros: { p1: '47' } }] });
  const uiBase = { recibos: new Set(['p2']), ajustesSec: new Set(['ahorradores', 'invitados', 'cover', 'legal', 'version', 'ocultas']), balanceOpen: true, asisOpen: true, asisOpenId: 'p2', personaActiva: 'p2', yo: 'p2', primadaId: 'q1', personaId: 'p2', cuentaId: 'p2', cuentaPersonaId: 'p2', llaveTxt: B('l'), loginEmail: B('m'), loginCodigo: B('m'), statsAnio: null, apuntadores: { ajeno: B('m') }, configSub: 'nombre', admin: true, eliminadas: [{ id: B('z'), nombre: B('z'), fecha: '2026-08-03', mesContable: '2026-08', cuando: '2026-08-04T00:00:00Z', asistencias: [] }] };
  const conRonda = (x) => Object.assign(uiBase, { ronda: { prod: 'c1' + x, sel: new Set(['p2' + x + '|c1' + x]), espera: new Set() }, rondaUlt: { prm: 'q1' + x, sel: new Set(['p2' + x + '|c1' + x]) } }); conRonda('');
  const hojas = [null, 'login', 'pagar', 'ronda', 'ultimo', 'yo', 'avisos', 'rifa', 'ganancias', 'cobrar', 'stats', 'cuenta', 'config-primada', 'config-primada:asistentes', 'config-primada:persona', 'add-asis', 'add-prod', 'llave', 'exonerar', 'ajustes', 'perfil:personas', 'perfil:cover', 'perfil:llave'];
  let vistas = 0; const errores = [];
  const mira = t => { vistas++; ok('entró código en ' + t, !w.document.querySelector('.pwn')); };
  for (const malos of [false, true]) {
    S.actions.replaceState(base());
    if (malos) { const st = S.select.state(), M = o => JSON.parse(JSON.stringify(o, (k, v) => typeof v === 'string' && /^(p[123]|q[123]|c[12]|kq[123])$/.test(v) ? v + '"><b class=pwn>' : v)); Object.assign(st, M(st)); for (const k of ['primadaId', 'personaId', 'cuentaId', 'cuentaPersonaId', 'yo', 'personaActiva', 'asisOpenId']) uiBase[k] += '"><b class=pwn>'; uiBase.recibos = new Set([uiBase.personaId]); conRonda('"><b class=pwn>'); }
    for (const view of ['home', 'primadas', 'detalle']) for (const overlay of hojas) { try { w.View.render(S.select.state(), { ...uiBase, view, overlay: /^perfil:/.test(overlay || '') ? 'ajustes' : (overlay || '').split(':')[0] || null, ...(/^config-primada:/.test(overlay || '') ? { configSub: overlay.split(':')[1], configPid: uiBase.personaId } : {}), perfilSec: (overlay || '').split(':')[1], editor: true, admin: true, sesion: true }); mira(view + ' · ' + overlay + (malos ? ' (ids)' : '')); } catch (e) { errores.push(overlay + ': ' + e.message); } }
    w.View.render(S.select.state(), { ...uiBase, view: 'home', wizard: { paso: 2, principalId: '', coorg: [], productos: [{ nombre: B('w'), emoji: B('w'), costoNeto: 1, precioVenta: 2 }], fecha: '', mesContable: mes, invitar: [], candidatos: [] } }); ok('faltan los ya vendidos en el asistente', !!w.document.querySelector('.ya-chip')); mira('asistente · productos' + (malos ? ' (ids)' : ''));
    for (const paso of [1, 2, 3, 'rev', 'anf']) { w.View.render(S.select.state(), { ...uiBase, view: 'home', wizard: { paso: paso === 'anf' ? 'rev' : paso, eligiendo: paso === 'anf', principalId: 'p1', coorg: [], productos: [{ nombre: B('w'), emoji: B('w'), costoNeto: 1, precioVenta: 2, abierto: true, precioDe: B('w') }], fecha: '', mesContable: mes, invitar: [], candidatos: ['p1', 'p2'] } }); mira('asistente · paso ' + paso); }
    w.View.render(S.select.state(), { ...uiBase, view: 'detalle', overlay: 'config-primada', pregunta: { t: B('x'), txt: B('x'), si: B('x') } }); mira('una pregunta');
    w.View.render(S.select.state(), { ...uiBase, view: 'detalle', overlay: 'add-prod', addProdPid: uiBase.personaId, prodNuevo: true }); mira('producto nuevo, con campos');
    for (const p of S.select.state().personas) { const h = w.document.createElement('div'); h.innerHTML = w.View.cuentaTemplateHTML(p.id); ok('la cuenta en imagen', !h.querySelector('.pwn')); }
    for (const p of S.select.state().primadas) { const h = w.document.createElement('div'); h.innerHTML = w.View.informeTemplateHTML(p); ok('el informe', !h.querySelector('.pwn')); }
  }
  // Con clics de verdad: se toca cada control de cada pantalla
  S.actions.replaceState(base()); const vistos = new Set();
  for (let v = 0; v < 260; v++) { const b = [...w.document.querySelectorAll('[data-act]')].find(x => !vistos.has(x.dataset.act)) || [...w.document.querySelectorAll('[data-act^="open"],[data-act="entrar-primada"],[data-act^="close"],[data-act="volver-home"]')][v % 7]; if (!b) break; vistos.add(b.dataset.act); b.dispatchEvent(new w.MouseEvent('click', { bubbles: true })); await new Promise(r => setTimeout(r, 2)); if (w.document.querySelector('.pwn')) { ok('tocando ' + b.dataset.act, false); break; } }
  ok('se tocaron muchos controles: ' + vistos.size, vistos.size > 15); ok('pantallas dibujadas: ' + vistas, vistas > 90);
  if (errores.length) console.log('No se dibujaron:', [...new Set(errores)].join(' | '));
  console.log(`CÓDIGO AJENO: ${si} pasaron, ${no} fallaron · ${vistas} pantallas · ${vistos.size} controles`); process.exit(no ? 1 : 0);
});
