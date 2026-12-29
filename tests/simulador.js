// Simulador: servidor en memoria + N celulares (cada uno en su vm con config/util/emojis/api/store REALES) y reloj virtual.
const vm = require('vm'), fs = require('fs'), path = require('path');
const APP = process.env.APP_JS || path.join(__dirname, '..', 'js');
const SRC = ['config', 'util', 'emojis', 'api', 'store'].map(f => [f, fs.readFileSync(path.join(APP, f + '.js'), 'utf8')]);
const cp = x => x === undefined ? undefined : JSON.parse(JSON.stringify(x));
// Familia INVENTADA. Ana recibe los pagos; Beto y Caro ahorran; Dani es una invitada; Eva no asiste.
const EST = { schemaVersion: 9, settings: { cover: { ahorrador: 20000, invitado: 15000 }, defaultProducts: [] }, activePrimadaId: 'p1',
  personas: [['ana', 'ahorrador', 'LLAVE-ANA'], ['beto', 'ahorrador', null], ['caro', 'ahorrador', 'LLAVE-CARO'], ['dani', 'invitado', null], ['eva', 'ahorrador', null]].map(([id, estado, breB]) => ({ id, nombre: id[0].toUpperCase() + id.slice(1), estado, breB })),
  primadas: [{ id: 'p1', nombre: 'Ana', fecha: '2026-12-19', mesContable: '2026-12', organizadorPrincipalId: 'ana', pago: { breB: 'LLAVE-ANA' }, cover: { ahorrador: 20000, invitado: 15000 }, coverPropio: false, estado: 'abierta', noVan: [], entrega: null,
    productos: [{ id: 'poker', nombre: 'Poker', emoji: '🍺', costoNeto: 2500, precioVenta: 3500, aportadoPor: 'ana' }, { id: 'ron', nombre: 'Ron', emoji: '🥃', costoNeto: 5000, precioVenta: 8000, aportadoPor: 'ana' }],
    asistencias: ['ana', 'beto', 'caro', 'dani'].map(id => ({ personaId: id, estadoEnEseMomento: id === 'dani' ? 'invitado' : 'ahorrador', rol: id === 'ana' ? 'principal' : 'asistente', coverExonerado: false, pagado: id === 'ana', aviso: null })),
    consumos: [['c1', 'beto', 'poker'], ['c2', 'beto', 'poker'], ['c3', 'caro', 'ron'], ['c4', 'dani', 'poker']].map(([id, personaId, productoId]) => ({ id, personaId, productoId, cantidad: 1, apuntadoPor: null, createdAt: '2026-12-20T01:00:00.000Z' })) }] };
function rng(s) { return () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
class Mundo {
  constructor(o = {}) {
    this.t = Date.parse(o.hoy || '2026-12-19T22:00:00-05:00'); this.q = []; this.n = 0; this.r = rng(o.seed || 1); this.cels = []; this.lat = o.lat || (() => 20 + this.r() * 80);
    this.T = { personas: new Map(), primadas: new Map(), settings: new Map(), consumos: new Map(), rifas: new Map(), lugares: new Map() }; this.log = []; this.rtDesorden = !!o.rtDesorden;
    this.borraEnCerrada = o.borraEnCerrada !== false;   // docs/SCHEMA.md §6: DELETE de consumos = autenticados, sin mirar cerrada
  }
  at(ms, fn) { const e = { t: this.t + ms, n: this.n++, fn }; this.q.push(e); return e; }
  async drenar() { for (let i = 0; i < 3; i++) await new Promise(r => setImmediate(r)); }
  async correr(ms) { const fin = this.t + ms; await this.drenar();
    for (;;) { let k = -1; for (let i = 0; i < this.q.length; i++) { const e = this.q[i]; if (e.t <= fin && (k < 0 || e.t < this.q[k].t || (e.t === this.q[k].t && e.n < this.q[k].n))) k = i; }
      if (k < 0) break; const [e] = this.q.splice(k, 1); this.t = Math.max(this.t, e.t); e.fn(); await this.drenar(); }
    this.t = fin; }
  sembrar(est) { const ser = this.ser; est.personas.forEach(p => this.T.personas.set(p.id, cp(ser.personaToRow(p)))); this.T.settings.set('singleton', cp(ser.settingsToRow(est.settings)));
    est.primadas.forEach(p => { this.T.primadas.set(p.id, cp(ser.primadaToRow(p))); p.consumos.forEach(c => this.T.consumos.set(c.id, Object.assign({ apuntado_por: null, created_at: null }, cp(ser.consumoToRow(p.id, c))))); }); }
  // Ejecuta UNA consulta de forma atómica, como PostgREST + RLS.
  exec(q, ses) {
    const S = this.T[q.t], err = (code, message) => ({ data: null, error: { code, message } });
    const val = (r, c) => { const m = /^data->>(.+)$/.exec(c); const v = m ? (r.data || {})[m[1]] : r[c]; return v === undefined ? null : v; };
    const pasa = r => q.f.every(([op, c, v]) => op === 'gt' ? val(r, c) > v : val(r, c) === v);
    const fk = row => q.t === 'lugares' ? !this.T.primadas.has(row.id) : q.t === 'consumos' ? (!this.T.primadas.has(row.primada_id) || !this.T.personas.has(row.persona_id)) : q.t === 'primadas' ? row.organizador_principal_id && !this.T.personas.has(row.organizador_principal_id) : false;
    const RLS = err('42501', 'new row violates row-level security policy for table "' + q.t + '"');
    if (q.t === 'lugares' && !ses) return err('42501', 'permission denied for table lugares');
    if (q.op === 'select') { let v = [...S.values()].filter(pasa); if (q.ord) v.sort((a, b) => a.id < b.id ? -1 : 1); return { data: cp(v.slice(0, Math.min(q.lim || 1000, 1000))), error: null }; }
    if (q.op === 'rpc') { if (!ses) return err('42501', 'permission denied for function'); if (q.fn === 'mi_rifa') return { data: null, error: null }; const p = this.T.personas.get(q.a.p_id); if (p) p.breb = (q.a.p_breb || '').trim() || null; return { data: null, error: null }; }
    if (q.op === 'insert' || q.op === 'upsert') { const r = cp(q.row), hay = S.has(r.id);
      if (!ses || (q.t === 'settings' && !ses.admin)) return RLS;
      if (q.t === 'consumos' && (this.T.primadas.get(r.primada_id) || {}).estado === 'cerrada') return RLS;
      if (hay && q.op === 'insert') return err('23505', 'duplicate key value violates unique constraint "' + q.t + '_pkey"');
      if (hay && q.t === 'personas' && !ses.admin) return RLS;
      if (fk(r)) return err('23503', 'insert or update on table "' + q.t + '" violates foreign key constraint');
      if (q.t === 'consumos') { r.apuntado_por = r.apuntado_por || ses.user.id; r.created_at = r.created_at || new Date(this.t).toISOString(); }
      S.set(r.id, Object.assign({}, S.get(r.id), r)); if (q.t === 'consumos') this.rt({ eventType: 'INSERT', new: cp(r) }); return { data: null, error: null }; }
    if (q.op === 'update') { if (!ses || (q.t === 'personas' && !ses.admin)) return { data: [], error: null }; const v = [...S.values()].filter(pasa); for (const r of v) { const x = Object.assign({}, r, cp(q.row)); if (fk(x)) return err('23503', 'violates foreign key constraint'); S.set(r.id, x); } return { data: v.map(r => ({ id: r.id })), error: null }; }
    if (q.op === 'delete') { if (!ses || (q.t === 'primadas' && !ses.admin)) return { data: [], error: null }; const van = [];
      [...S.values()].filter(pasa).forEach(r => { van.push({ id: r.id }); if (q.t === 'primadas') this.T.lugares.delete(r.id); if (q.t === 'consumos' && !this.borraEnCerrada && this.T.primadas.get(r.primada_id).estado === 'cerrada') return;
        S.delete(r.id); if (q.t === 'consumos') this.rt({ eventType: 'DELETE', old: { id: r.id } });
        if (q.t === 'primadas') [...this.T.consumos.values()].forEach(c => { if (c.primada_id === r.id) { this.T.consumos.delete(c.id); this.rt({ eventType: 'DELETE', old: { id: c.id } }); } }); });
      return { data: van, error: null }; }
  }
  rt(ev) { this.cels.forEach(c => c.canales.forEach(ch => { if (!ch.pg || !ch.on_) return; const d = this.rtDesorden ? this.r() * 800 : 60; const dar = () => { if (c.vivo && c.red === 'ok' && c.canales.includes(ch)) ch.pg.forEach(f => f(cp(ev))); }; this.at(d, dar); if (this.rtDesorden && this.r() < .4) this.at(this.r() * 1500, dar); })); }
  cel(nombre, o = {}) { const c = new Cel(this, nombre, o); this.cels.push(c); this.ser = this.ser || c.api._ser; return c; }
}
class Cel {
  constructor(m, nombre, o) { this.m = m; this.nombre = nombre; this.disco = o.disco || new Map(); this.red = 'ok'; this.ses = { admin: !!o.admin, user: { id: 'u-' + nombre } }; this.skew = o.skew || 0; this.avisos = []; this.cuota = Infinity; this.falla = null; this.nace(); }
  nace() {
    const yo = this, m = this.m; this.vivo = true; this.rl = this.tm = null; this.canales = []; this.oy = {}; const gen = this.gen = {};
    const RD = Date; class VDate extends RD { constructor(...a) { a.length ? super(...a) : super(m.t + yo.skew); } static now() { return m.t + yo.skew; } }
    const st = (f, ms) => m.at(ms || 0, () => { if (yo.gen === gen) f(); });
    const g = { console, Date: VDate, setTimeout: st, clearTimeout: e => { const i = m.q.indexOf(e); if (i >= 0) m.q.splice(i, 1); }, Math: Object.assign(Object.create(Math), { random: () => m.r() }), Intl,
      localStorage: { getItem: k => yo.disco.has(k) ? yo.disco.get(k) : null, setItem: (k, v) => { let n = v.length; yo.disco.forEach((x, y) => { if (y !== k) n += x.length; }); if (n > yo.cuota) { const e = new Error('QuotaExceededError'); throw e; } yo.disco.set(k, String(v)); } },
      navigator: { get onLine() { return yo.red !== 'off'; } }, addEventListener: (e, f) => { (yo.oy[e] = yo.oy[e] || []).push(f); } };
    g.window = g; const ctx = vm.createContext(g); SRC.forEach(([f, s]) => vm.runInContext(s, ctx, { filename: f + '.js' }));
    this.g = g; this.api = g.Api; this.store = g.Store; this.A = g.Store.actions; this.S = g.Store.select;
    this.client = this.cliente(gen);
  }
  pedir(q, gen) { const yo = this, m = this.m; return { then(ok, mal) { return new Promise(res => {
      const viva = f => { if (yo.gen === gen) f(); }; const FF = { data: null, error: { message: 'TypeError: Failed to fetch' } };
      const f = yo.falla ? yo.falla(q) : null; yo.nreq = (yo.nreq || 0) + 1;
      if (yo.red === 'off') return m.at(5, () => viva(() => res(FF)));
      if (f === '500') return m.at(m.lat(), () => viva(() => res({ data: null, error: { message: 'Internal Server Error' } })));
      if (f === 'cuelga') return;
      m.at(m.lat(), () => { const s = yo.ses, r = m.exec(q, s); m.log.push([yo.nombre, q.op, q.t, r.error && r.error.code]); m.at(m.lat(), () => viva(() => res(f === 'perdida' || yo.red === 'off' ? FF : r))); });
    }).then(ok, mal); } }; }
  cliente(gen) { const yo = this; const mk = q => { const b = { eq(c, v) { q.f.push(['eq', c, v]); return b; }, is(c, v) { q.f.push(['is', c, v]); return b; }, gt(c, v) { q.f.push(['gt', c, v]); return b; }, order() { q.ord = 1; return b; }, limit(n) { q.lim = n; return b; }, select() { return b; }, then(a, z) { return yo.pedir(q, gen).then(a, z); } }; return b; };
    return { auth: { getSession: async () => ({ data: { session: yo.ses } }) }, rpc: (fn, a) => yo.pedir({ op: 'rpc', t: 'personas', fn, a }, gen),
      from: t => ({ select: () => mk({ op: 'select', t, f: [] }), insert: row => mk({ op: 'insert', t, f: [], row: cp(row) }), upsert: row => mk({ op: 'upsert', t, f: [], row: cp(row) }), update: row => mk({ op: 'update', t, f: [], row: cp(row) }), delete: () => mk({ op: 'delete', t, f: [] }) }),
      channel(n) { const ch = { n, pg: null, bc: null, on(t, c, f) { (t === 'postgres_changes' ? (ch.pg = ch.pg || []) : (ch.bc = ch.bc || [])).push(f); return ch; }, subscribe(f) { ch.st = f; if (yo.red === 'ok') yo.m.at(80, () => { if (yo.gen === gen) { ch.on_ = 1; f('SUBSCRIBED'); } }); return ch; },
          send() { if (yo.red !== 'ok') return; yo.m.cels.forEach(c => { if (c !== yo) c.canales.forEach(h => { if (h.n === n && h.bc && h.on_) yo.m.at(60, () => { if (c.vivo && c.red === 'ok') h.bc.forEach(f => f({})); }); }); }); } }; yo.canales.push(ch); return ch; },
      removeChannel(ch) { yo.canales = yo.canales.filter(x => x !== ch); } }; }
  // Lo mismo que hace controller.js (start/gate/ponerAlDia/sincronizarVivo).
  async abrir(prm) { const yo = this; if (!this.vivo) this.nace(); this.api.onRechazo(x => { yo.avisos.push(x); yo.alDia(); }); this.api.init({ client: this.client });
    this.g.addEventListener('online', () => yo.alDia()); this.listo = false; const p = this.store.load().then(() => { yo.listo = true; }); this.api.subscribeCambios(() => yo.alDia({ sinConsumos: true }));
    for (let i = 0; i < 40 && !this.listo; i++) await this.m.correr(100); await p; if (prm) { this.ver(prm); } await this.m.correr(400); }
  alDia(o) { if (!(o && o.sinConsumos)) this.todo = true; if (this.tm) this.g.clearTimeout(this.tm); this.tm = this.g.setTimeout(async () => { const t = this.todo; this.todo = false; if (!this.listo) return; await this.api.flush(); const ok = await this.store.refrescar(t ? undefined : { sinConsumos: true }); this.falloLeer(ok || this.api.leyoNube()); }, 300); }
  falloLeer(ok) { if (!ok && !this.rl) this.rl = this.g.setTimeout(() => { this.rl = null; this.alDia(); }, 10000); }   // = siFalloLeer
  ver(id) { this.viendo = id; this.api.subscribeConsumos(id, { onChange: e => this.A.applyRemoteConsumo(id, e), onSubscribed: () => Promise.resolve(this.api.fetchConsumos(id)).then(r => { if (r) this.A.replaceConsumos(id, r); }).catch(() => this.falloLeer(false)) }); }
  corte() { this.red = 'off'; this.canales.forEach(c => { c.on_ = 0; }); }
  vuelve() { this.red = 'ok'; const gen = this.gen; this.canales.forEach(ch => this.m.at(80, () => { if (this.gen === gen) { ch.on_ = 1; ch.st('SUBSCRIBED'); } })); (this.oy.online || []).forEach(f => f()); }
  matar() { this.vivo = false; this.gen = null; this.canales = []; }
  p(id) { return this.S.state().primadas.find(x => x.id === id); }
}
// Compara contenido (sin orden de consumos) de cada celular contra el servidor.
function canon(prs) { const o = {}; prs.forEach(p => { const q = cp(p); q.consumos = q.consumos.map(c => [c.id, c.personaId, c.productoId].join()).sort(); const ks = x => Array.isArray(x) ? x.map(ks) : x && typeof x === 'object' ? Object.fromEntries(Object.keys(x).sort().map(k => [k, ks(x[k])])) : x; q.noVan.sort((a, b) => a.personaId < b.personaId ? -1 : 1); o[p.id] = ks(q); }); return o; }
function servidor(m) { const c = m.cels[0], f = c.api._ser.fromRows(cp({ personas: [...m.T.personas.values()], primadas: [...m.T.primadas.values()], settings: [...m.T.settings.values()], consumos: [...m.T.consumos.values()] })); return c.store.migrate(f); }
function difs(m) { const s = canon(servidor(m).primadas), out = []; m.cels.filter(c => c.vivo).forEach(c => { const x = canon(c.S.state().primadas); new Set([...Object.keys(s), ...Object.keys(x)]).forEach(id => { if (!s[id] || !x[id]) return out.push(c.nombre + ': primada ' + id + (s[id] ? ' falta en el celular' : ' sobra en el celular')); Object.keys(s[id]).forEach(k => { if (JSON.stringify(s[id][k]) !== JSON.stringify(x[id][k])) out.push(c.nombre + ': ' + k + ' distinto (' + id.slice(-4) + ')'); }); }); if (c.api.queueState().pendientes) out.push(c.nombre + ': cola ' + c.api.queueState().pendientes); }); return out; }
// Invariantes del servidor
function invar(m) { const o = []; servidor(m).primadas.forEach(p => { const ids = p.asistencias.map(a => a.personaId), pr = p.productos.map(x => x.id); const h = p.consumos.filter(c => !ids.includes(c.personaId)).length, k = p.consumos.filter(c => !pr.includes(c.productoId)).length; if (h) o.push('huérfanos-persona ' + h); if (k) o.push('huérfanos-producto ' + k);
  if (p.organizadorPrincipalId && !ids.includes(p.organizadorPrincipalId)) o.push('anfitrión no asiste'); if (p.asistencias.filter(a => a.rol === 'principal').length > 1) o.push('dos anfitriones'); if (new Set(ids).size < ids.length) o.push('persona repetida'); if (p.noVan.some(n => ids.includes(n.personaId))) o.push('en las dos listas');
  const em = p.productos.map(x => x.emoji).filter(e => e && e !== '•'); if (new Set(em).size < em.length) o.push('emoji repetido');
  const S = m.cels[0].S; const rec = S.recaudado(p), lado = S.costoNetoTotal(p) + S.ganancia(p); if (rec !== lado && (h || k)) o.push('la cuenta no cuadra: se cobra ' + rec + ', costo+ganancia ' + lado); }); return o; }
module.exports = { Mundo, EST, cp, difs, invar, servidor, rng };
