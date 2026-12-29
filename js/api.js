/* ============================================================
   API — adaptador de persistencia (aísla TODO Supabase del Store)
   El Store NUNCA habla con el SDK directo: lo hace a través de aquí,
   igual que antes `persist()` escondía localStorage.
   ------------------------------------------------------------
   Dos backends, elegidos en init():
     · 'supabase' — hay client (SDK por CDN o inyectado en tests).
     · 'local'    — sin client (Node/jsdom, u offline): espejo en localStorage.
   ------------------------------------------------------------
   Esquema híbrido (Opción C):
     personas  → fila relacional        { id, nombre, estado, breb, oculta }
     primadas  → columnas indexables + data jsonb
                 { id, nombre, fecha, mes_contable, organizador_principal_id, estado,
                   data:{ pago, cover, productos[], asistencias[] } }
     settings  → singleton              { id:'singleton', data:{ cover, defaultProducts } }
   activePrimadaId NO se sincroniza (local por dispositivo); load() lo deja null
   y el Store lo superpone desde el espejo local.
   ============================================================ */
(function (root) {
  'use strict';

  const CONFIG = root.CONFIG || (typeof require !== 'undefined' ? require('./config.js').CONFIG : {});
  const Util   = root.Util   || (typeof require !== 'undefined' ? require('./util.js').Util     : null);
  const KEY = (CONFIG && CONFIG.storageKey) || 'laPrimada';

  /* ---------- Serializadores: modelo v4 (camelCase) <-> filas Supabase (snake_case) ---------- */
  function personaToRow(p) {
    return { id: p.id, nombre: p.nombre, estado: p.estado, breb: (p.breB != null ? p.breB : null), oculta: !!p.oculta };
  }
  function rowToPersona(r) {
    return { id: r.id, nombre: r.nombre, estado: r.estado, breB: (r.breb != null ? r.breb : null), oculta: !!r.oculta };
  }
  function primadaToRow(p) {
    // La columna DATE `fecha` es NOT NULL en el backend. Una PROGRAMADA sin fecha tiene `fecha:''` en
    // memoria ('' = por definir). NO podemos mandar NULL (viola not-null) ni '' (sintaxis DATE inválida),
    // así que la COLUMNA recibe un PLACEHOLDER = 1° del mes contable (solo para indexar/ordenar), mientras
    // la fecha REAL ('' incluida) se guarda en el jsonb `data.fecha` (fuente de verdad que lee rowToPrimada).
    const fechaCol = p.fecha || (p.mesContable ? p.mesContable + '-01' : null);
    return {
      id: p.id,
      nombre: p.nombre,
      fecha: fechaCol,
      mes_contable: p.mesContable,
      organizador_principal_id: (p.organizadorPrincipalId != null ? p.organizadorPrincipalId : null),
      estado: p.estado,
      // snapshots congelados van al jsonb tal cual (forma del modelo, sin tocar). `fecha` va aquí también
      // como FUENTE DE VERDAD (preserva '' de las programadas; la columna lleva el placeholder):
      // `coverPropio` (v7) DEBE ir al jsonb: marca el cover como HISTÓRICO propio (registro de primadas pasadas).
      // Si no se persiste, al recargar vuelve a false → coverDe usa el cover VIGENTE y el ajuste "Cómo fue en su
      // momento" se PIERDE (se veía en memoria pero no sobrevivía al reload).
      data: { pago: p.pago, cover: p.cover, coverPropio: p.coverPropio, productos: p.productos, asistencias: p.asistencias, noVan: p.noVan || [], entrega: p.entrega || null, hora: p.hora || null, conLugar: !!p.conLugar, fecha: p.fecha },
    };
  }
  function rowToPrimada(r) {
    const d = r.data || {};
    return {
      id: r.id,
      nombre: r.nombre,
      // Prefiere la fecha del jsonb (verdad, incluye '' = por definir); fallback a la columna para filas
      // viejas anteriores a este campo (no traen data.fecha → usan la columna, que ahí sí es la real).
      fecha: (d.fecha !== undefined ? d.fecha : r.fecha),
      mesContable: r.mes_contable,
      organizadorPrincipalId: (r.organizador_principal_id != null ? r.organizador_principal_id : null),
      estado: r.estado,
      pago: d.pago,
      cover: d.cover,
      coverPropio: d.coverPropio,   // v7: lo lee de vuelta para que el normalizador conserve el cover histórico
      productos: d.productos,
      asistencias: d.asistencias,
      noVan: d.noVan,
      entrega: d.entrega,
      hora: d.hora, conLugar: d.conLugar,
    };
  }
  function settingsToRow(s) {
    return { id: 'singleton', data: { cover: (s || {}).cover, defaultProducts: (s || {}).defaultProducts } };
  }
  // Consumos (v6): tabla RELACIONAL aparte (1 fila = 1 pedido). apuntado_por lo pone el server por
  // defecto (auth.uid()); created_at se manda desde el cliente para que local y nube coincidan.
  function consumoToRow(primadaId, c) {
    const row = { id: c.id, primada_id: primadaId, persona_id: c.personaId, producto_id: c.productoId, cantidad: c.cantidad != null ? c.cantidad : 1 };
    if (c.createdAt) row.created_at = c.createdAt;
    if (c.apuntadoPor) row.apuntado_por = c.apuntadoPor;   // normalmente null → el server pone auth.uid()
    return row;
  }
  function rowToConsumo(r) {
    return { id: r.id, personaId: r.persona_id, productoId: r.producto_id, cantidad: r.cantidad != null ? r.cantidad : 1, apuntadoPor: (r.apuntado_por != null ? r.apuntado_por : null), createdAt: (r.created_at != null ? r.created_at : null) };
  }

  // Ensambla un AppState CRUDO desde filas. NO migra: el Store aplica migrate() (reusa el normalizador).
  function fromRows(rows) {
    rows = rows || {};
    const sd = (rows.settings && rows.settings[0] && rows.settings[0].data) || {};
    const primadas = (rows.primadas || []).map(rowToPrimada);
    // Agrupa consumos por primada_id y los cuelga de cada primada (forma v6 que espera el normalizador).
    const porPrimada = {};
    (rows.consumos || []).forEach(r => { (porPrimada[r.primada_id] = porPrimada[r.primada_id] || []).push(rowToConsumo(r)); });
    primadas.forEach(p => { p.consumos = porPrimada[p.id] || []; });
    return {
      schemaVersion: (CONFIG && CONFIG.schemaVersion) || 6,
      settings: { cover: sd.cover, defaultProducts: sd.defaultProducts },
      personas: (rows.personas || []).map(rowToPersona),
      primadas,
      activePrimadaId: null,   // local por dispositivo → el Store lo superpone desde el espejo
    };
  }

  /* ---------- Espejo de lectura en localStorage (caché offline / arranque en frío) ----------
     SOLO lectura: la fuente de verdad es Supabase. Nunca se escribe lógica de dominio aquí
     como autoridad; es un reflejo del último estado para ver sin conexión. */
  function cacheWrite(state) {
    // La dirección de una primada que ya pasó tampoco se queda en la copia del celular.
    const S = (typeof window !== 'undefined' ? window : globalThis).Store;
    if (state && state.lugares && S) { const v = {}; state.primadas.forEach(function (p) { if (state.lugares[p.id] && S.select.sirveLugar(p)) v[p.id] = state.lugares[p.id]; }); state = Object.assign({}, state, { lugares: v }); }
    try { if (typeof localStorage !== 'undefined') localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) {}
  }
  function cacheRead() {
    try { return (typeof localStorage !== 'undefined') ? JSON.parse(localStorage.getItem(KEY)) : null; }
    catch (e) { return null; }
  }

  /* ---------- Estado del adaptador ---------- */
  let client = null;
  let mode = 'local';
  let sinSdk = false;

  // init({ url, anonKey }) en producción · init({ client }) en tests (fake en memoria).
  // Sin client utilizable → backend 'local'. Devuelve el modo elegido.
  function init(opts) {
    opts = opts || {};
    if (opts.client) { client = opts.client; mode = 'supabase'; }
    else if (root.supabase && typeof root.supabase.createClient === 'function' && opts.url && opts.anonKey) {
      client = root.supabase.createClient(opts.url, opts.anonKey);
      mode = 'supabase';
    } else { client = null; mode = 'local'; }
    // Hay nube configurada pero el SDK (CDN) no bajó: NO es "modo local". Lo que se apunte se ENCOLA y sale después.
    sinSdk = !client && !!(opts.url && opts.anonKey);
    if (mode === 'supabase' || sinSdk) {
      if (!init._online && typeof root.addEventListener === 'function') { init._online = true; root.addEventListener('online', function () { flush(); }); }
      flush();   // vacía lo que haya quedado encolado de una sesión anterior (offline → reconectó)
    }
    return mode;
  }

  // await a una llamada del SDK; propaga el error para que el Store lo muestre (toast).
  // Un pedido que no responde (señal a medias) cuenta como falta de red: sin tope, dejaba la cola quieta hasta reabrir.
  const TOPE_MS = 30000;
  function conTope(thenable, etiqueta) {
    let t;
    const tope = new Promise(function (_, no) { t = setTimeout(function () { no(new Error('Api.' + etiqueta + ': sin respuesta')); }, TOPE_MS); if (t && t.unref) t.unref(); });
    return Promise.race([Promise.resolve(thenable), tope]).finally(function () { clearTimeout(t); });
  }
  async function run(thenable, etiqueta) {
    const res = await conTope(thenable, etiqueta);
    if (res && res.error) throw new Error('Api.' + etiqueta + ': ' + (res.error.message || String(res.error)));
    return res;
  }

  /* ---------- load(): hidrata el AppState (async) ----------
     supabase → trae las 3 tablas y ensambla. local → lee el espejo.
     Devuelve un AppState CRUDO (o null); el Store le aplica migrate(). */
  // opts.antes: se llama JUSTO antes de armar el resultado (el Store manda ahí lo que se esté tecleando).
  // opts.sinConsumos: lectura liviana (consumos = null) · opts.sinCache: si la red falla, lanza en vez de dar el espejo.
  // Lo leído puede ser anterior a lo recién hecho acá: se le reaplica la cola y lo enviado durante la lectura.
  let leidoDeNube = true;   // false = la última lectura falló y se está viendo la copia del celular
  async function load(opts) {
    opts = opts || {};
    if (mode === 'supabase' && client) {
      const desde = abrirLectura();
      try {
        // Al abrir, con algo guardado en el celular, no se espera a la nube más de ABRIR_MS (nada, si no hay señal): se muestra lo
        // guardado y quien llamó vuelve a leer.
        const hayCopia = !opts.sinCache && !!cacheRead();
        if (hayCopia && sinRed()) throw new Error('Api.load: sin señal');
        const leer = Promise.all([
          run(client.from('personas').select('*'), 'load.personas'),
          run(client.from('primadas').select('*'), 'load.primadas'),
          run(client.from('settings').select('*'), 'load.settings'),
          opts.sinConsumos ? null : leerConsumos(function (q) { return q; }),
          leerRifas(),
          leerLugares(),
          leerMiRifa(),
        ]);
        const [pe, pr, se, co, ri, lu, mr] = await (hayCopia ? aTiempo(leer, ABRIR_MS) : leer);
        leidoDeNube = true;
        if (opts.antes) opts.antes();
        const filas = reaplicar({ personas: pe.data || [], primadas: pr.data || [], settings: se.data || [], consumos: co, lugares: lu }, desde);
        if (lu && lu.sinSesion) filas.lugares = [];   // ni la que espera en la cola
        const app = fromRows(filas);
        app.rifas = ri; app.miRifa = mr;
        app.lugares = filas.lugares && filas.lugares.reduce(function (o, r) { o[r.id] = r.direccion; return o; }, {});
        if (opts.sinConsumos) app.primadas.forEach(function (p) { p.consumos = null; });
        return app;
      } catch (e) {
        leidoDeNube = false;
        // Resiliencia de LECTURA: si la red/Supabase falla, cae al espejo local (caché solo-lectura,
        // CLAUDE.md). No deja la app en blanco por un parpadeo de red. La escritura sigue siendo nube.
        const cache = opts.sinCache ? null : cacheRead();
        if (cache && (cache.lugares || cache.miRifa) && client.auth && client.auth.getSession && !(sesionGuardada() || (!client.auth.storageKey && await sesionViva()))) { cache.lugares = {}; cache.miRifa = null; }
        if (cache) return cache;
        throw e;
      } finally { cerrarLectura(); }
    }
    return cacheRead();
  }
  // La rifa la escribe la base sola (supabase/rifa.sql): acá solo se lee. Si falla, null = "no se sabe" y el Store conserva
  // lo que había: la rifa nunca impide abrir la app.
  async function leerRifas() {
    try {
      const r = await run(client.from('rifas').select('*').order('id', { ascending: false }).limit(3), 'load.rifas');
      return Array.isArray(r && r.data) ? r.data : null;
    } catch (e) { return null; }
  }
  // Lo suyo de la rifa: solo se le entrega a quien entró. Sin sesión, nada (false); si falla, null = "no se sabe".
  async function leerMiRifa() {
    try {
      if (!client.auth || !client.auth.getSession || !(await conTope(client.auth.getSession(), 'sesion')).data.session) return false;
      return (await run(client.rpc('mi_rifa'), 'load.miRifa')).data || false;
    } catch (e) { return null; }
  }
  const ABRIR_MS = 7000;
  function sinRed() { return typeof navigator !== 'undefined' && navigator.onLine === false; }
  function aTiempo(p, ms) {
    let t; p.catch(function () {});
    return Promise.race([p, new Promise(function (_, no) { t = setTimeout(function () { no(new Error('Api: sin respuesta')); }, ms); if (t && t.unref) t.unref(); })]).finally(function () { clearTimeout(t); });
  }
  // Quién había entrado en este celular, sin preguntarle a la nube: renovar el permiso con mala señal demora hasta 30 s.
  function sesionGuardada() { try { return JSON.parse(localStorage.getItem(client.auth.storageKey)).user.id || null; } catch (e) { return null; } }
  async function quienEntro(pedido, ms) {
    try { const s = await aTiempo(sinRed() && sesionGuardada() ? Promise.reject(new Error('sin señal')) : Promise.resolve(pedido), ms); return (s && s.user && s.user.id) || null; }
    catch (e) { return sesionGuardada(); }
  }
  async function sesionViva() { try { return !!(await conTope(client.auth.getSession(), 'sesion')).data.session; } catch (e) { return true; } }
  // La dirección de cada primada (supabase/lugares.sql): solo la entrega a quien entró. Sin sesión, ninguna (y sale la que hubiera en
  // el celular); si falla, null = "no se sabe".
  async function leerLugares() {
    try {
      if (client.auth && client.auth.getSession && !(await conTope(client.auth.getSession(), 'sesion')).data.session) { const v = []; v.sinSesion = true; return v; }
      const r = await run(client.from('lugares').select('*'), 'load.lugares');
      return Array.isArray(r && r.data) ? r.data : null;
    } catch (e) { return null; }
  }
  // Supabase corta CALLADO en un máximo de filas por consulta (1.000 por defecto): se pide por páginas hasta una vacía.
  // No se corta por "página incompleta": el tope del proyecto puede ser menor que la página. Se avanza por id y no por
  // posición: si entra una fila mientras se lee, ninguna se repite ni se salta.
  async function leerConsumos(filtro) {
    const todas = [];
    for (;;) {
      let q = filtro(client.from('consumos').select('*'));
      if (todas.length) q = q.gt('id', todas[todas.length - 1].id);
      const r = await run(q.order('id').limit(1000), 'load.consumos');
      if (!r.data || !r.data.length) return todas;
      todas.push.apply(todas, r.data);
    }
  }

  /* ---------- PRIMADAS: se envía SOLO LO QUE CAMBIÓ (dic 2026) ----------
     Antes cada cambio subía la fila ENTERA: un celular con la app abierta desde antes borraba los pagos y productos
     del otro, reabría una cuenta cerrada y revivía una primada eliminada. Ahora: parche contra la última versión que
     este celular conoce (`sombras`) → al enviar se lee la fila, se aplica el parche y se escribe SOLO si nadie la
     tocó en medio (`data.rev`); si la tocaron, se relee y se repite. */
  const LISTAS = { productos: 'id', asistencias: 'personaId', noVan: 'personaId' };
  const sombras = {}, sombrasPer = {};
  let normalizar = function (p) { return p; };   // el Store pasa su normalizador (Api no conoce el modelo)
  const copia = function (x) { return x === undefined ? undefined : JSON.parse(JSON.stringify(x)); };
  function mismo(a, b) {   // jsonb no conserva el orden de las claves: se compara por contenido
    if (a === b) return true;
    if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return (a == null && b == null);
    const ks = Object.keys(a).concat(Object.keys(b));
    return ks.every(function (k) { return mismo(a[k], b[k]); });
  }
  function difCampos(a, b, saltar) {
    const o = {}; Object.keys(b).forEach(function (k) { if (!(saltar && saltar[k]) && !mismo(a[k], b[k])) o[k] = b[k] === undefined ? null : b[k]; });
    return Object.keys(o).length ? o : null;
  }
  function difPrimada(a, b) {
    const p = {};
    const cols = difCampos(a, b, { data: 1, id: 1 }); if (cols) p.cols = cols;
    const data = difCampos(a.data, b.data, LISTAS); if (data) p.data = data;
    // La llave viaja siempre con su anfitrión: si solo se mandaba "lo que cambió", el nuevo quedaba con la del anterior.
    if (cols && 'organizador_principal_id' in cols) p.data = Object.assign({}, p.data, { pago: b.data.pago || { breB: null } });
    else if (data && 'pago' in data) p.de = b.organizador_principal_id || null;   // de quién es esta llave
    Object.keys(LISTAS).forEach(function (l) {
      const k = LISTAS[l], va = a.data[l] || [], vb = b.data[l] || [], d = { set: {}, add: [], del: [] };
      vb.forEach(function (x) {
        const y = va.find(function (z) { return z[k] === x[k]; });
        if (!y) d.add.push(x); else { const c = difCampos(y, x); if (c) d.set[x[k]] = c; }
      });
      va.forEach(function (y) { if (!vb.some(function (x) { return x[k] === y[k]; })) d.del.push(y[k]); });
      if (d.add.length || d.del.length || Object.keys(d.set).length) p[l] = d;
    });
    return Object.keys(p).length ? copia(p) : null;
  }
  // INVARIANTE #4 también al llegar tarde: si otro ya cerró la cuenta, de un parche solo entran pagos, entrega al Tesorero, llave, nombre y fecha.
  function soloLoPermitido(p) {
    const q = copia(p); let quito = false;
    if (q.cols && 'organizador_principal_id' in q.cols) { delete q.cols.organizador_principal_id; if (q.data) delete q.data.pago; quito = true; }
    ['cover', 'coverPropio'].forEach(function (k) { if (q.data && k in q.data) { delete q.data[k]; quito = true; } });
    if (q.productos) { delete q.productos; quito = true; }
    if (q.noVan) { delete q.noVan; quito = true; }
    if (q.asistencias) {
      const a = q.asistencias; if (a.add.length || a.del.length) quito = true; a.add = []; a.del = [];
      Object.keys(a.set).forEach(function (id) {
        const v = a.set[id]; if (Object.keys(v).some(function (k) { return k !== 'pagado' && k !== 'aviso'; })) quito = true;
        const w = {}; ['pagado', 'aviso'].forEach(function (k) { if (k in v) w[k] = v[k]; });
        if (Object.keys(w).length) a.set[id] = w; else delete a.set[id];
      });
    }
    return { patch: q, quito: quito };
  }
  // VOY / NO VOY: vale la última respuesta (una persona no queda en las dos listas). Pero un "No voy" que llega tarde no
  // puede llevarse a quien ya pagó u organiza, ni a nadie si la primada ya empezó (su día llegó o alguien ya consumió):
  // borraba pagos, dejaba consumos sin dueño y sacaba de la cuenta a quien sí estaba en la fiesta.
  function resolverNoVan(r, patch, hayConsumos) {
    if (!patch.noVan && !(patch.asistencias && patch.asistencias.add.length)) return { patch: patch, quito: false };
    const q = copia(patch), van = r.data.asistencias || []; let quito = false;
    const empezo = !!hayConsumos || (/^\d{4}-\d{2}-\d{2}$/.test(r.data.fecha || '') && r.data.fecha <= Util.diaDeFiesta());
    if (q.asistencias) { const s = q.asistencias.add.map(function (x) { return x.personaId; }); r.data.noVan = (r.data.noVan || []).filter(function (x) { return s.indexOf(x.personaId) < 0; }); }
    if (q.noVan) q.noVan.add = q.noVan.add.filter(function (n) {
      const id = n.personaId, a = van.find(function (x) { return x.personaId === id; });
      if (!a) return true;
      const d = q.asistencias || (q.asistencias = { set: {}, add: [], del: [] });
      if (a.pagado || a.rol !== 'asistente' || empezo) { d.del = d.del.filter(function (x) { return x !== id; }); quito = true; return false; }
      if (d.del.indexOf(id) < 0) d.del.push(id);
      return true;
    });
    return { patch: q, quito: quito };
  }
  // Emoji único por primada, también si dos celulares agregaron productos a la vez: el que llega después toma otro.
  function emojiLibre(prod, otros) {
    const usados = otros.map(function (x) { return x.emoji; }), real = prod.emoji && prod.emoji !== '•';
    if (real && usados.indexOf(prod.emoji) >= 0 && root.Emojis) prod.emoji = root.Emojis.sugerir(prod.nombre, usados) || prod.emoji;
    return prod;
  }
  function aplicarParche(fila, patch, hayConsumos) {
    const r = copia(fila); r.data = r.data || {};
    let quito = false;
    if ('de' in patch && patch.de !== (r.organizador_principal_id || null)) { patch = copia(patch); delete patch.data.pago; }   // otro cambió el anfitrión: esa llave ya no va
    if (r.estado === 'cerrada' && !(patch.cols && patch.cols.estado)) { const s = soloLoPermitido(patch); patch = s.patch; quito = s.quito; }
    let tarde = false; { const s = resolverNoVan(r, patch, hayConsumos); patch = s.patch; tarde = s.quito; }
    Object.assign(r, copia(patch.cols || {})); Object.assign(r.data, copia(patch.data || {}));
    Object.keys(LISTAS).forEach(function (l) {
      const d = patch[l]; if (!d) return;
      const k = LISTAS[l]; let v = r.data[l] || [];
      v = v.filter(function (x) { return d.del.indexOf(x[k]) < 0; });
      v.forEach(function (x) { if (!d.set[x[k]]) return; Object.assign(x, copia(d.set[x[k]])); if (d.set[x[k]].emoji) emojiLibre(x, v.filter(function (y) { return y !== x; })); });   // si otro lo quitó, no se resucita
      d.add.forEach(function (n) { const y = v.find(function (x) { return x[k] === n[k]; }); if (!y) v.push(l === 'productos' ? emojiLibre(copia(n), v) : copia(n)); });   // si otro ya lo agregó, vale lo que haya allá (puede haber pagado)
      r.data[l] = v;
    });
    // INVARIANTE #3: dos celulares pueden elegir anfitrión a la vez; queda uno, el último.
    const pr = r.organizador_principal_id;
    if (pr) (r.data.asistencias || []).forEach(function (a) { if (a.rol === 'principal' && a.personaId !== pr) a.rol = 'organizador'; });
    return { fila: r, quito: quito, tarde: tarde };
  }
  function filaNormal(f) { return primadaToRow(normalizar(rowToPrimada(f))); }
  function sombrear(primadas, personas) {
    if (personas) {
      Object.keys(sombrasPer).forEach(function (k) { delete sombrasPer[k]; });
      personas.forEach(function (p) { sombrasPer[p.id] = personaToRow(p); });
    }
    Object.keys(sombras).forEach(function (k) { delete sombras[k]; });
    (primadas || []).forEach(function (p) { sombras[p.id] = copia(primadaToRow(p)); });
  }
  let sello = function () { return null; };   // lo pasa el Store: con lo que hay en la nube, ¿todos pagaron? → el cover con que se cierra, o null
  // CIERRE AUTOMÁTICO del último pago: lo decidió un celular que puede estar atrasado. Se vuelve a mirar con lo que hay en la nube
  // (gente, consumos y cover): si alguien debe, entra solo el pago y la cuenta sigue abierta.
  async function cierreReal(fila, patch) {
    const q = copia(patch); delete q.cols.estado; if (q.data) delete q.data.cover;
    if (fila.estado === 'cerrada') return { patch: q };
    const cons = await leerConsumos(function (x) { return x.eq('primada_id', fila.id); });
    const aj = ((await run(client.from('settings').select('*'), 'q.leer.settings')).data[0] || {}).data || {};
    const p = rowToPrimada(aplicarParche(fila, q, cons.length > 0).fila); p.consumos = cons.map(rowToConsumo);
    const cover = sello(p, aj.cover); if (!cover) return { patch: q, debe: true };
    q.cols.estado = 'cerrada'; q.data = Object.assign({}, q.data, { cover: cover }); return { patch: q };
  }
  async function guardarParche(o) {
    const pedido = o.patch;
    let previa;
    for (let i = 0; i < 6; i++) {
      const leida = (await run(client.from('primadas').select('*').eq('id', o.id), 'q.leer.primadas')).data[0];
      if (!leida && o.alta) return run(client.from('primadas').insert(copia(o.alta)), 'q.insert.primadas');
      if (!leida) throw new Error('primada inexistente (violates)');
      const rev = (leida.data && leida.data.rev) || null;
      if (i && rev === previa) throw new Error('row-level: no se pudo escribir primadas');   // nadie la tocó y aun así no entró: es permiso
      previa = rev;
      let cons = [];
      if (o.patch.noVan && o.patch.noVan.add.length) cons = (await run(client.from('consumos').select('id').eq('primada_id', o.id).limit(1), 'q.leer.consumos')).data || [];
      const c = o.auto ? await cierreReal(filaNormal(leida), pedido) : null; if (c) o.patch = c.patch;
      const r = aplicarParche(filaNormal(leida), o.patch, cons.length > 0), fila = r.fila;
      fila.data = Object.assign({}, leida.data, fila.data);   // lo que una versión más nueva guarde en el PRIMER nivel se conserva (dentro de una asistencia o producto, no)
      fila.data.rev = Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
      delete fila.id;
      let q = client.from('primadas').update(fila).eq('id', o.id);
      q = rev ? q.eq('data->>rev', rev) : q.is('data->>rev', null);
      const w = await run(q.select('id'), 'q.update.primadas');
      if (w.data && w.data.length) { if (r.quito) rechazar({ t: 'congelado' }); if (r.tarde) rechazar({ t: 'tarde' }); if (c && c.debe) rechazar({ t: 'debe' }); return; }
    }
    throw new Error('muchos cambios a la vez');   // no es definitivo: se reintenta
  }

  /* ---------- REAPLICAR: lo local que la lectura todavía no trae ---------- */
  let lecturas = 0, hechas = [];
  function abrirLectura() { lecturas++; return hechas.length; }
  function cerrarLectura() { if (!--lecturas) hechas = []; }
  function reaplicar(filas, desde) {
    hechas.slice(desde).concat(cola).forEach(function (o) {
      const v = filas[o.t]; if (!v) return;
      const i = v.findIndex(function (x) { return x.id === o.id || (o.row && x.id === o.row.id); });
      if (o.op === 'upsert') { if (i >= 0) v[i] = Object.assign({}, v[i], copia(o.row)); else v.push(copia(o.row)); }
      else if (o.op === 'update') { if (i >= 0) Object.assign(v[i], copia(o.set)); }
      else if (o.op === 'insert') { if (i < 0) v.push(copia(o.row)); }
      else if (o.op === 'patch') { if (i >= 0) v[i] = aplicarParche(filaNormal(v[i]), o.patch, (filas.consumos || []).some(function (c) { return c.primada_id === o.id; })).fila; else if (o.alta) v.push(copia(o.alta)); }
      else if (o.op === 'delete') { if (i >= 0) v.splice(i, 1); }
      else if (o.op === 'delete-where') filas[o.t] = v.filter(function (x) { return !o.where.every(function (w) { return x[w[0]] === w[1]; }); });
      else if (o.op === 'rpc') { const p = v.find(function (x) { return x.id === o.args.p_id; }); if (p) p.breb = o.args.p_breb || null; }
    });
    return filas;
  }

  /* ---------- COLA DE TRÁNSITO OFFLINE (Fase C) ----------
     Las escrituras NO van directo a la red: se traducen a una OPERACIÓN autocontenida y se ENCOLAN
     (persistida en localStorage, clave aparte). Se vacía al instante si hay red; si falla por red, se
     reintenta al reconectar (evento 'online'). Errores DEFINITIVOS (RLS/validación/duplicado) se DESCARTAN
     para no atascar la cola, y se reportan. La cola es TRÁNSITO, NO estado de dominio (excepción CLAUDE.md). */
  const COLA_KEY = KEY + '_cola';
  let cola = colaRead();
  let colaError = null;
  let colaTipo = null;      // 'red' | 'sesion' | 'rechazo' | null
  let vaciando = null;      // la pasada en curso (una sola a la vez)
  let reintento = null;
  let parado = false;       // la pasada se detuvo a propósito (sin red / sin sesión)
  let rechazos = [];
  const rechazoListeners = [];
  const colaListeners = [];
  function colaRead() { try { return (typeof localStorage !== 'undefined') ? (JSON.parse(localStorage.getItem(COLA_KEY)) || []).map(deVersionVieja) : []; } catch (e) { return []; } }
  // La versión anterior encolaba la primada ENTERA. No se sabe qué cambió: se SUMA (pagos hechos, gente y productos que falten), sin pisar.
  function deVersionVieja(o) {
    if (o.t !== 'primadas' || o.op !== 'upsert') return o;
    const d = o.row.data || {}, asis = d.asistencias || [], set = {};
    asis.forEach(function (a) { if (a.pagado) set[a.personaId] = { pagado: true }; });
    return { t: 'primadas', op: 'patch', id: o.row.id, alta: o.row, patch: { asistencias: { set: set, add: asis, del: [] }, productos: { set: {}, add: d.productos || [], del: [] } } };
  }
  function colaWrite() {
    if (typeof localStorage === 'undefined') return;
    const s = JSON.stringify(cola);
    try { localStorage.setItem(COLA_KEY, s); }
    catch (e) { try { localStorage.removeItem(KEY); localStorage.setItem(COLA_KEY, s); } catch (_) {} }   // sin espacio: importa más lo pendiente que la copia para leer
  }
  function emitCola() { const snap = { pendientes: cola.length, error: colaError, tipo: colaTipo }; colaListeners.forEach(fn => fn(snap)); }
  function onQueueChange(fn) { colaListeners.push(fn); }
  // Lo que la nube no aceptó: se avisa UNA vez, en castellano, y quien escuche recarga para sacarlo de la pantalla.
  function onRechazo(fn) { rechazoListeners.push(fn); }
  function rechazar(o) { rechazos.push(o); }
  function avisarRechazos() {
    if (!rechazos.length) return;
    const r = rechazos; rechazos = [];
    const cons = r.filter(function (o) { return o.t === 'consumos'; }), n = cons.length;
    const ido = n && cons.every(function (o) { return o.motivo; }) ? cons[0].motivo : null;
    const msg = ido ? (ido === 'persona' ? 'A esa persona la quitaron de la primada: no ' : 'Ese producto lo quitaron de la primada: no ') + (n === 1 ? 'quedó 1 consumo' : 'quedaron ' + n + ' consumos')
      : r.some(function (o) { return o.t === 'con-consumos'; }) ? 'Alguien apuntó en esa primada mientras tanto: no se eliminó'
      : n ? 'La cuenta ya estaba cerrada: no ' + (n === 1 ? 'quedó 1 consumo' : 'quedaron ' + n + ' consumos')
      : r.some(function (o) { return o.t === 'congelado'; }) ? 'La cuenta ya estaba cerrada: ese cambio no quedó'
      : r.some(function (o) { return o.t === 'debe'; }) ? 'Alguien todavía debe: la cuenta sigue abierta'
      : r.some(function (o) { return o.t === 'tarde'; }) ? 'La primada ya empezó, o esa persona ya organiza o pagó: sigue en la lista'
      : r.some(function (o) { return (o.t === 'primadas' && o.op !== 'delete') || o.t === 'lugares'; }) ? 'Esa primada ya no está: el cambio no quedó'
      : 'Ese cambio solo lo puede hacer quien administra la app';
    rechazoListeners.forEach(function (fn) { fn(msg); });
  }

  // buildOp: traduce (state, target) a una operación Supabase AUTOCONTENIDA (no depende del state futuro).
  function buildOp(state, target) {
    const kind = target.kind, id = target.id, del = target.op === 'delete';
    if (kind === 'persona') { if (del) return { t: 'personas', op: 'delete', id }; const p = (state.personas || []).find(x => x.id === id); if (!p) return null;
      // Solo lo que cambió: mandar la ficha entera borraba la llave que otro acababa de poner.
      const row = personaToRow(p), antes = sombrasPer[id]; sombrasPer[id] = row;
      if (!antes) return { t: 'personas', op: 'upsert', row };
      const set = difCampos(antes, row, { id: 1 }); return set ? { t: 'personas', op: 'update', id, set } : null; }
    if (kind === 'primada') { if (del) delete sombras[id]; if (del) return { t: 'primadas', op: 'delete', id, vistos: target.vistos }; const p = (state.primadas || []).find(x => x.id === id); if (!p) return null;
      const fila = copia(primadaToRow(p)), antes = sombras[id]; sombras[id] = fila;
      if (!antes) return { t: 'primadas', op: 'insert', id, row: copia(fila) };   // nueva
      const patch = difPrimada(antes, fila); return patch ? Object.assign({ t: 'primadas', op: 'patch', id, patch }, target.auto && patch.cols && patch.cols.estado === 'cerrada' ? { auto: true } : null) : null; }
    if (kind === 'lugar') { const d = (state.lugares || {})[id]; return d ? { t: 'lugares', op: 'upsert', row: { id, direccion: d } } : { t: 'lugares', op: 'delete', id }; }
    if (kind === 'settings') return { t: 'settings', op: 'upsert', row: settingsToRow(state.settings) };
    // Llave Bre-B: RPC que solo toca esa columna (cualquier autenticado). Autocontenida: lleva el valor.
    if (kind === 'llave') { const p = (state.personas || []).find(x => x.id === id); if (p && sombrasPer[id]) sombrasPer[id].breb = p.breB || null; return p ? { t: 'personas', op: 'rpc', fn: 'set_llave_persona', args: { p_id: id, p_breb: p.breB || '' } } : null; }
    if (kind === 'consumo') {
      if (target.op === 'delete') return { t: 'consumos', op: 'delete', id, prm: target.primadaId };
      if (target.op === 'delete-prod') return { t: 'consumos', op: 'delete-where', prm: target.primadaId, where: [['primada_id', target.primadaId], ['producto_id', target.prodId]] };
      if (target.op === 'delete-persona') return { t: 'consumos', op: 'delete-where', prm: target.primadaId, where: [['primada_id', target.primadaId], ['persona_id', target.personaId]] };
      const prm = (state.primadas || []).find(p => (p.consumos || []).some(c => c.id === id));
      const c = prm && prm.consumos.find(x => x.id === id); return c ? { t: 'consumos', op: 'insert', prm: prm.id, row: consumoToRow(prm.id, c) } : null;
    }
    return null;
  }
  function execOp(o) {
    const tbl = client.from(o.t);
    if (o.op === 'upsert') return run(tbl.upsert(o.row), 'q.upsert.' + o.t);
    if (o.op === 'patch') return guardarParche(o);
    // Sin permiso, un UPDATE no da error: simplemente no toca ninguna fila.
    if (o.op === 'update') return run(tbl.update(o.set).eq('id', o.id).select('id'), 'q.update.' + o.t).then(function (r) { if (!r.data || !r.data.length) throw new Error('row-level: ' + o.t); });
    // "duplicate" = ya había entrado y se perdió la respuesta: está guardado, no es un rechazo.
    if (o.op === 'insert') return run(tbl.insert(o.row), 'q.insert.' + o.t).catch(function (e) { if (!/duplicate|already exists|23505/i.test(e.message)) throw e; });
    // Eliminar una primada es solo de quien administra (supabase/primadas_admin.sql). Sin permiso tampoco da error: no borra nada.
    if (o.op === 'delete' && o.t === 'primadas') return run(tbl.delete().eq('id', o.id).select('id'), 'q.delete.primadas').then(async function (r) {
      if (r.data && r.data.length) return;
      if (((await run(client.from('primadas').select('id').eq('id', o.id), 'q.leer.primadas')).data || []).length) throw new Error('row-level: primadas');
    });
    if (o.op === 'delete') return run(tbl.delete().eq('id', o.id), 'q.delete.' + o.t);
    if (o.op === 'rpc') return run(client.rpc(o.fn, o.args), 'q.rpc.' + o.fn);
    if (o.op === 'delete-where') { let q = tbl.delete(); o.where.forEach(([c, v]) => { q = q.eq(c, v); }); return run(q, 'q.deletewhere.' + o.t); }
  }
  /* LO QUE LLEGA TARDE (dic 2026). Un cambio que esperó señal puede encontrar la primada distinta: cuenta cerrada, o la
     persona o el producto ya quitados. Antes un borrado cambiaba una cuenta cerrada y un consumo quedaba sin dueño
     (sumaba a la cuenta y no lo debía nadie). Se mira la primada antes de escribir. Lo recién tocado no paga esa espera. */
  const TARDE_MS = 4000;
  let mirada = {};
  async function llegaTarde(o) {
    const viejo = !o.en || Math.abs(Date.now() - o.en) > TARDE_MS;   // abs: el reloj del celular se puede corregir hacia atrás
    if (o.t === 'primadas' && o.op === 'delete' && o.vistos != null && viejo) {
      const c = (await run(client.from('consumos').select('id').eq('primada_id', o.id), 'q.leer.consumos')).data || [];
      return c.length > o.vistos ? { t: 'con-consumos' } : null;
    }
    if (o.t !== 'consumos' || !o.prm || (o.op === 'insert' && !viejo)) return null;
    let m = mirada[o.prm];
    if (!m || Date.now() - m.en > 3000) m = mirada[o.prm] = { en: Date.now(), fila: ((await run(client.from('primadas').select('*').eq('id', o.prm), 'q.leer.primadas')).data || [])[0] };
    const f = m.fila; if (!f) return o.op === 'insert' ? { t: 'primadas' } : null;
    // ¿Ya había entrado y solo se perdió la respuesta? Entonces quedó: decir "no quedó" hacía apuntarlo dos veces.
    const d = f.data || {}, va = (d.asistencias || []).some(function (a) { return o.row && a.personaId === o.row.persona_id; }), esta = (d.productos || []).some(function (x) { return o.row && x.id === o.row.producto_id; });
    if (o.op === 'insert' && (f.estado === 'cerrada' || !va || !esta) && ((await run(client.from('consumos').select('id').eq('id', o.row.id), 'q.leer.consumos')).data || []).length) return { ya: true };
    if (f.estado === 'cerrada') return o.op === 'insert' ? { t: 'consumos' } : { t: 'congelado' };
    if (o.op !== 'insert') return null;
    if (!va) return { t: 'consumos', motivo: 'persona' };
    if (!esta) return { t: 'consumos', motivo: 'producto' };
    return null;
  }
  // Un error es DEFINITIVO (descartar) si es de RLS/validación/duplicado; si no, es de RED (reintentar).
  function esDefinitivo(msg) { return /row-level|\bRLS\b|no autoriz|not authorized|unauthorized|permission denied|violates|duplicate|already exists|invalid input|42501|23505|23502|23503|22P02|PGRST202|could not find the function|could not find the table|out of range|22008/i.test(String(msg || '')); }
  function flush() {
    if (!vaciando) {
      parado = false;
      vaciando = vaciar().catch(function () {}).then(function () {
        vaciando = null; avisarRechazos();
        if (cola.length && !parado && client && mode === 'supabase') return flush();   // algo entró justo al terminar: no queda varado
      });
    }
    return vaciando;
  }
  function parar(tipo, msg) { parado = true; colaTipo = tipo; colaError = msg; emitCola(); programarReintento(); }
  // El evento 'online' no llega cuando el wifi está conectado pero sin internet: mientras haya cola, se reintenta.
  function programarReintento() {
    if (reintento) return;
    reintento = setTimeout(function () { reintento = null; flush(); }, 10000);
    if (reintento && reintento.unref) reintento.unref();   // Node (tests): no retener el proceso
  }
  async function vaciar() {
    if (!client && sinSdk && Api.onSinSdk) Api.onSinSdk();
    if (!cola.length) { if (colaError) { colaError = null; colaTipo = null; emitCola(); } return; }
    if (!client) { if (sinSdk) parar('red', 'Sin conexión — se sincroniza al volver'); return; }
    if (mode !== 'supabase') return;
    // Sin sesión la nube rechaza todo: NO se bota lo apuntado, se guarda hasta que alguien entre. Se mira antes de CADA
    // envío y otra vez antes de descartar: si se vencía a mitad de camino, se perdía el resto de la cola.
    const haySesion = async function () {
      if (!(client.auth && client.auth.getSession)) return true;
      let ses = null; try { ses = (await conTope(client.auth.getSession(), 'sesion')).data.session; } catch (e) {}
      return !!ses;
    };
    const sinSesion = function () { const off = typeof navigator !== 'undefined' && navigator.onLine === false; parar(off ? 'red' : 'sesion', off ? 'Sin conexión — se sincroniza al volver' : 'Entrá para guardar lo pendiente'); };
    let avisar = false; mirada = {};
    while (cola.length) {
      const o = cola[0];
      if (!(await haySesion())) { sinSesion(); break; }
      try {
        const tarde = await llegaTarde(o);
        // Lo apuntado y deshecho antes de enviarse no se anuncia como perdido.
        const des = tarde && !tarde.ya && o.t === 'consumos' && o.op === 'insert' ? cola.findIndex(function (x) { return x.t === 'consumos' && x.op === 'delete' && x.id === o.row.id; }) : -1;
        if (des > 0) { cola.splice(des, 1); cola.shift(); colaWrite(); emitCola(); continue; }
        if (tarde) { cola.shift(); if (!tarde.ya) rechazar(tarde); else if (lecturas) hechas.push(o); colaWrite(); emitCola(); continue; }
        await execOp(o); cola.shift(); if (lecturas) hechas.push(o);
        if (o.t !== 'consumos') { avisar = true; mirada = {}; }
        colaWrite(); colaError = null; colaTipo = null; emitCola();
      } catch (e) {
        const msg = (e && e.message) || '';
        if (!esDefinitivo(msg)) { parar('red', 'Sin conexión — se sincroniza al volver'); break; }
        if (!(await haySesion())) { sinSesion(); break; }
        cola.shift(); colaWrite(); rechazar(o.t === 'consumos' && /23503|foreign key/.test(msg) ? { t: 'primadas' } : o); colaTipo = 'rechazo'; colaError = 'Un cambio fue rechazado (' + msg + ')'; emitCola();
      }
    }
    if (avisar) avisarCambio();
  }

  /* ---------- AVISO ENTRE CELULARES: "algo cambió, releé" ----------
     Broadcast de Realtime (no toca la base de datos). No lleva datos: cada celular relee de la nube. */
  let canalCambios = null;
  function subscribeCambios(fn) {
    if (mode !== 'supabase' || !client || typeof client.channel !== 'function') return function () {};
    const ch = client.channel('cambios'); let ya = false; canalCambios = ch;
    ch.on('broadcast', { event: 'cambio' }, function () { fn(); }).subscribe(function (st) {
      if (st !== 'SUBSCRIBED') return;
      if (ya) fn();   // el canal se cayó y volvió: pudo perderse un aviso
      ya = true;
    });
    return function () { canalCambios = null; try { client.removeChannel(ch); } catch (e) {} };
  }
  function avisarCambio() { try { if (canalCambios && canalCambios.send) canalCambios.send({ type: 'broadcast', event: 'cambio', payload: {} }); } catch (e) {} }

  /* ---------- commit(state, target): ENCOLA + intenta vaciar (Fase C) ----------
     Render OPTIMISTA: el Store ya mutó y renderizó; aquí solo persistimos. NO lanza: la durabilidad la
     da la cola; el estado (pendientes/error) se reporta por onQueueChange. target {local:true} → solo espejo. */
  async function commit(state, target) {
    cacheWrite(state);                                  // espejo de lectura (offline / cold start)
    if (!(mode === 'supabase' && client) && !sinSdk) return;
    if (!target || target.local) return;
    const o = buildOp(state, target);
    if (!o) return;
    o.en = Date.now();
    cola.push(o); colaWrite(); emitCola();
    return flush();
  }

  /* ---------- SYNC EN VIVO (Fase B): snapshot + incremental sobre consumos ----------
     fetchConsumos = SNAPSHOT de una primada (reconciliación en (re)conexión).
     subscribeConsumos = INCREMENTAL por Postgres Changes (INSERT/DELETE/UPDATE) filtrado por primada.
     onSubscribed dispara en cada (re)conexión del canal → el controller re-snapshota (no pierde eventos). */
  async function fetchConsumos(primadaId) {
    if (mode !== 'supabase' || !client) return null;
    const desde = abrirLectura();
    try {
      const filas = await leerConsumos(function (q) { return q.eq('primada_id', primadaId); });
      return reaplicar({ consumos: filas }, desde).consumos.filter(function (r) { return r.primada_id === primadaId; }).map(rowToConsumo);
    } finally { cerrarLectura(); }
  }
  // Mapa user_id(uuid) → persona (o correo, si no eligió quién es), para el detalle de AUDITORÍA ("quién apuntó"). La base entrega
  // solo la fila propia; el admin recibe todas (supabase/correos_privados.sql); anon obtiene {}. Tolerante: cualquier fallo → {}.
  async function fetchApuntadores() {
    if (mode !== 'supabase' || !client) return {};
    try {
      const res = await run(client.from('profiles').select('user_id,email,persona_id'), 'fetch.apuntadores');
      const map = {}; (res.data || []).forEach(r => { map[r.user_id] = r.persona_id || r.email; }); return map;
    } catch (e) { return {}; }
  }
  // La cuenta con que se entró: { rol, persona, tomadas } (supabase/perfiles.sql). El rol decide qué se le OFRECE; quien manda es
  // la base. `tomadas` = nombres que ya tienen dueño, solo si a esta cuenta le falta elegir. null = no se supo.
  async function perfil() {
    if (mode !== 'supabase' || !client || !(client.auth && client.auth.getSession)) return null;
    try {
      const s = (await conTope(client.auth.getSession(), 'sesion')).data.session; if (!s) return null;
      const f = ((await run(client.from('profiles').select('role,persona_id').eq('user_id', s.user.id), 'perfil')).data || [])[0]; if (!f) return null;
      const t = f.persona_id ? [] : (await run(client.rpc('personas_con_cuenta'), 'tomadas')).data || [];
      return { uid: s.user.id, rol: f.role, persona: f.persona_id || null, tomadas: t.map(function (x) { return typeof x === 'string' ? x : x.personas_con_cuenta; }) };
    } catch (e) { return null; }
  }
  // Lo que ahorró y ganó el grupo cada año, y lo propio (supabase/mi_recap.sql). Solo con el correo confirmado; si no, null y el recap sale sin árbol.
  async function miRecap() {
    if (mode !== 'supabase' || !client || !client.rpc) return null;
    try { const d = (await run(client.rpc('mi_recap'), 'miRecap')).data; return d && typeof d === 'object' ? d : null; } catch (e) { return null; }
  }
  // Une esta cuenta con una persona, una sola vez. Devuelve con cuál quedó; lanza si no se pudo ('tomado' = ya es de otra cuenta).
  async function soyPersona(pid) {
    try { return (await run(client.rpc('soy_persona', { p_id: pid }), 'soy')).data; }
    catch (e) { throw new Error(/duplicate|unique/i.test(e.message) ? 'tomado' : e.message); }
  }
  // Solo quien administra: con qué correo entra cada persona, si ya se confirmó que es suyo (`ok`; sin ese dato, no se pregunta), y soltar un nombre mal elegido (la app le vuelve a preguntar).
  async function correos() {
    const pedir = function (c) { return run(client.from('profiles').select(c), 'correos'); };
    try {
      const m = {}, ok = {}, r = await pedir('email,persona_id,persona_ok').catch(function () { return pedir('email,persona_id'); });
      (r.data || []).forEach(function (x) { if (!x.persona_id) return; m[x.persona_id] = x.email || ''; if (typeof x.persona_ok === 'boolean') ok[x.persona_id] = x.persona_ok; });
      return { correos: m, ok: ok };
    } catch (e) { return null; }
  }
  // Confirma que ese correo es de esa persona. Se pide con el correo que se vio: si en medio cambió de dueño, no confirma a otro.
  async function confirmarPersona(pid, correo) { return ((await run(client.from('profiles').update({ persona_ok: true }).eq('persona_id', pid).eq('email', correo).select('user_id'), 'confirmar')).data || []).length; }
  async function soltarPersona(pid) { return ((await run(client.from('profiles').update({ persona_id: null }).eq('persona_id', pid).select('user_id'), 'soltar')).data || []).length; }
  // Primadas eliminadas en los últimos 30 días (solo quien administra). null = no se pudo leer.
  async function eliminadas() {
    if (mode !== 'supabase' || !client) return [];
    try {
      const r = await run(client.rpc('primadas_eliminadas'), 'eliminadas');
      return (r.data || []).map(function (x) { return { id: x.id, primadaId: x.primada_id, nombre: x.nombre, fecha: x.fecha || '', mesContable: x.mes_contable, cuando: x.cuando, asistencias: [] }; });
    } catch (e) { return null; }
  }
  async function recuperar(id) { const r = await run(client.rpc('recuperar_primada', { p_id: id }), 'recuperar'); avisarCambio(); return r.data; }
  // Borra la cuenta del usuario en sesión (Apple 5.1.1(v)): RPC delete_own_account (SECURITY DEFINER).
  // Anonimiza sus consumos (apuntado_por→NULL, fila INTACTA) y borra profiles + auth.users. NO toca el
  // libro colectivo → saldos de primadas cerradas idénticos. Lanza si no hay backend o si el RPC rechaza
  // (p. ej. "única cuenta admin"). El controller hace signOut + recarga tras el éxito.
  async function deleteOwnAccount() {
    if (mode !== 'supabase' || !client) throw new Error('Borrado no disponible sin backend');
    const res = await run(client.rpc('delete_own_account'), 'deleteOwnAccount');
    return res.data;
  }
  function subscribeConsumos(primadaId, opts) {
    opts = opts || {};
    if (mode !== 'supabase' || !client || typeof client.channel !== 'function') return function () {};
    // SIN filtro server-side (los filtros de Postgres Changes NO aplican fiable a DELETE). Filtramos en
    // el CLIENTE. CLAVE: con RLS habilitado, el payload de DELETE trae SOLO la primary key (id), sin
    // primada_id → NO se puede filtrar por primada. Como los ids de consumo son ÚNICOS globales,
    // entregamos el DELETE por id y applyRemoteConsumo lo quita SOLO si está en la primada activa (no-op
    // si pertenece a otra). INSERT/UPDATE sí traen la fila completa → se filtran por primada_id.
    const ch = client.channel('consumos:' + primadaId)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'consumos' }, function (payload) {
        try {
          const op = payload.eventType || payload.type;
          if (op === 'DELETE') {
            const id = payload.old && payload.old.id;
            if (id != null && lecturas) hechas.push({ t: 'consumos', op: 'delete', id: id });   // más nuevo que la lectura en curso
            // Si alguien lo borró es porque había entrado: un reintento nuestro (se perdió la respuesta) lo haría volver solo.
            const k = id == null || vaciando ? -1 : cola.findIndex(function (o) { return o.t === 'consumos' && o.op === 'insert' && o.row.id === id; });
            if (k >= 0) { cola.splice(k, 1); colaWrite(); emitCola(); }
            if (id != null && opts.onChange) opts.onChange({ op: 'DELETE', id: id });
            return;
          }
          const row = payload.new;
          if (!row || row.primada_id !== primadaId) return;   // INSERT/UPDATE: fila completa → filtro por primada
          if (lecturas) hechas.push({ t: 'consumos', op: 'upsert', row: row });
          if (opts.onChange) opts.onChange({ op: op, consumo: rowToConsumo(row), id: row.id });
        } catch (e) {}
      })
      .subscribe(function (status) { if (status === 'SUBSCRIBED' && opts.onSubscribed) { try { opts.onSubscribed(); } catch (e) {} } });
    return function () { try { client.removeChannel(ch); } catch (e) {} };
  }

  /* ---------- PRESENCE (Fase C): "X está apuntando" (auto-coordinación, no bloqueo) ----------
     Canal de presencia por primada. Cada cliente publica su meta { nombre, apuntando } y recibe la
     lista de TODOS los presentes en cada 'sync'. setMeta re-publica (p. ej. al marcar "apuntando"). */
  function subscribePresence(primadaId, meta, onSync) {
    if (mode !== 'supabase' || !client || typeof client.channel !== 'function') return { setMeta: function () {}, unsubscribe: function () {} };
    const key = (meta && meta.key) || ('k' + Math.random().toString(36).slice(2));
    let current = Object.assign({}, meta || {});
    const ch = client.channel('presence:' + primadaId, { config: { presence: { key: key } } });
    ch.on('presence', { event: 'sync' }, function () {
      try {
        const st = ch.presenceState ? ch.presenceState() : {};
        const list = [];
        Object.keys(st).forEach(function (k) { (st[k] || []).forEach(function (m) { list.push(Object.assign({ _key: k }, m)); }); });
        if (onSync) onSync(list, key);
      } catch (e) {}
    }).subscribe(function (status) { if (status === 'SUBSCRIBED') { try { ch.track(current); } catch (e) {} } });
    return {
      setMeta: function (m) { current = Object.assign({}, current, m); try { ch.track(current); } catch (e) {} },
      unsubscribe: function () { try { client.removeChannel(ch); } catch (e) {} },
    };
  }

  const Api = {
    init, load, commit, fetchConsumos, fetchApuntadores, perfil, miRecap, quienEntro, soyPersona, correos, confirmarPersona, soltarPersona, eliminadas, recuperar, deleteOwnAccount, subscribeConsumos, subscribePresence,
    subscribeCambios, sombrear, usarNormalizador: function (fn) { normalizar = fn; }, usarSello: function (fn) { sello = fn; },
    onQueueChange, onRechazo, flush, queueState: function () { return { pendientes: cola.length, error: colaError, tipo: colaTipo }; },
    mode: function () { return mode; },
    leyoNube: function () { return leidoDeNube; },
    // Cambia el modo de DATOS sin tocar el client de auth: 'supabase' solo si hay client. Permite
    // tener el client (para el magic link) pero leer/escribir LOCAL hasta que haya sesión.
    setMode: function (m) { mode = (m === 'supabase' && client) ? 'supabase' : 'local'; return mode; },
    client: function () { return client; },   // el módulo Auth reusa ESTE client (un solo GoTrueClient)
    // expuestos para tests (round-trip / serialización):
    _ser: { personaToRow, rowToPersona, primadaToRow, rowToPrimada, settingsToRow, consumoToRow, rowToConsumo, fromRows, difPrimada, aplicarParche },
    _cacheRead: cacheRead, _cacheWrite: cacheWrite,
  };

  root.Api = Api;
  if (typeof module !== 'undefined' && module.exports) module.exports = { Api };
})(typeof window !== 'undefined' ? window : globalThis);
