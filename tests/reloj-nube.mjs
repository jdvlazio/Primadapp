// Una nube de mentira para probar los relojes de punta a punta: mismas direcciones que Supabase, Postgres en memoria.
// Uso: node tests/reloj-nube.mjs <node_modules con pglite> <puerto>. Las direcciones /_/… manejan la prueba (corte, vencer, sql…).
import http from 'http';
import { base, sembrar, sembrarFondo, ANA } from './reloj-apoyo.mjs';
const [, , mods, puerto] = process.argv; globalThis.Deno = { env: { get: k => k === 'SUPABASE_URL' ? 'http://127.0.0.1:' + puerto : 'publica' } };
const { atender } = await import('../supabase/functions/reloj-fondo/index.ts');
const { db, como, enviar } = await base(mods);
const d = new Date(Date.now() - 6 * 36e5), hoy = [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-');
await sembrar(db, hoy); await sembrarFondo(db, hoy, process.env.PAPEL || 'miembro');
let n = 0, corte = '', vivas = [], renuevan = [];
const cuentas = {};
function sesion() {
  n++; vivas.push('acc' + n); renuevan.push('ref' + n);
  return { access_token: 'acc' + n, refresh_token: 'ref' + n, expires_in: 3600, token_type: 'bearer', user: { id: ANA } };
}
// Lo mínimo de PostgREST que usan los relojes: select, eq, neq, in, or(eq), order, limit y offset.
function consulta(u, tabla) {
  const w = [], p = [], q = u.searchParams;
  for (const [k, v] of q) {
    if (['select', 'order', 'limit', 'offset', 'or'].includes(k)) continue;
    const i = v.indexOf('.'), op = v.slice(0, i), x = v.slice(i + 1);
    if (op === 'in') { p.push(x.slice(1, -1).split(',').map(s => s.replaceAll('"', ''))); w.push(k + '=any($' + p.length + ')'); }
    else { p.push(x); w.push(k + (op === 'eq' ? '=' : '<>') + '$' + p.length); }
  }
  if (q.get('or')) w.push('(' + q.get('or').slice(1, -1).split(',').map(t => { const s = t.split('.'); p.push(s.slice(2).join('.')); return s[0] + '=$' + p.length; }).join(' or ') + ')');
  const orden = q.get('order') ? ' order by ' + q.get('order').replaceAll('.asc', ' asc').replaceAll('.desc', ' desc') : '';
  return ['select ' + q.get('select') + ' from ' + tabla + (w.length ? ' where ' + w.join(' and ') : '') + orden + ' limit ' + Math.min(1000, +(q.get('limit') || 1000)) + ' offset ' + +(q.get('offset') || 0), p];
}
http.createServer((q, s) => {
  let b = '';
  q.on('data', x => { b += x; });
  q.on('end', async () => {
    const u = new URL(q.url, 'http://x'), P = u.pathname;
    const da = (st, x) => { s.writeHead(st, { 'content-type': 'application/json' }); s.end(JSON.stringify(x)); };
    cuentas[P] = (cuentas[P] || 0) + 1;
    try {
      if (P.startsWith('/_/')) {
        const c = P.slice(3), x = u.searchParams.get('x') || '';
        if (c === 'corte') corte = x;
        if (c === 'vencer' || c === 'echar') vivas = [];
        if (c === 'echar') renuevan = [];
        if (c === 'fondo') await sembrarFondo(db, hoy, x || 'admin');
        return da(200, c === 'sql' ? (await db.query(x)).rows : c === 'cuentas' ? cuentas : {});
      }
      if (corte === 'todo') return q.socket.destroy();
      if (corte === '500') return da(503, {});
      if (!q.headers.apikey) return da(401, { message: 'No API key' });
      if (P === '/auth/v1/token') {
        const r = JSON.parse(b).refresh_token;
        if (!renuevan.includes(r)) return da(400, { error_code: 'refresh_token_not_found' });
        renuevan = renuevan.filter(x => x !== r); return da(200, sesion());
      }
      if (P === '/auth/v1/otp') return JSON.parse(b).email.includes('@') ? da(200, {}) : da(400, { msg: 'correo' });
      if (P === '/auth/v1/verify') { const j = JSON.parse(b); return j.type === 'email' && (j.token_hash === 'pase1' || (j.token === '123456' && j.email)) ? da(200, sesion()) : da(403, { error_code: 'otp_expired' }); }
      const t = (q.headers.authorization || '').replace('Bearer ', ''), uid = vivas.includes(t) ? ANA : null;
      if (t && t !== q.headers.apikey && !uid) return da(401, { code: 'PGRST303', message: 'JWT expired' });
      if (P === '/rest/v1/rpc/reloj_enviar') {
        const j = JSON.parse(b), r = await enviar(uid, j.p_tipo, j.p_primada, j.p_altas, j.p_bajas);
        if (corte === 'respuesta') return q.socket.destroy();
        return r.startsWith('ERROR') ? da(r.endsWith('42501') ? 401 : 400, { code: r.slice(6) }) : da(200, r);
      }
      if (P === '/functions/v1/reloj-fondo') {   // la función de verdad, contra esta misma nube
        const r = await atender(new Request('http://x', { method: q.method, headers: { authorization: q.headers.authorization || '' }, body: b }));
        if (corte === 'respuesta') return q.socket.destroy();
        return da(r.status, await r.json());
      }
      if (P === '/rest/v1/rpc/is_admin') return da(200, (await como(uid, 'select is_admin() r'))[0].r);
      if (P === '/rest/v1/rpc/fondo_cruce') return da(200, (await como(uid, 'select fondo_cruce() r'))[0].r);
      if (P === '/rest/v1/rpc/fondo_prueba_guardar') { const j = JSON.parse(b); return da(200, (await como(uid, 'select fondo_prueba_guardar($1,$2) r', [j.p_rev, JSON.stringify(j.p_datos)]))[0].r); }
      const tabla = P.replace('/rest/v1/', '');
      if (q.method === 'GET' && ['personas', 'primadas', 'consumos', 'rifas', 'rifas_juegan', 'fondo_prueba'].includes(tabla)) return da(200, await como(uid, ...consulta(u, tabla)));
      da(404, {});
    } catch (e) { da(400, { message: e.message }); }
  });
}).listen(+puerto, '127.0.0.1', () => console.log('lista'));
