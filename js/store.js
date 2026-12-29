/* ============================================================
   MODELO — Store (único dueño del estado) · esquema v4 DEFINITIVO
   Se carga tras CONFIG y Util.
   ------------------------------------------------------------
   AppState  { schemaVersion:13, settings{cover,defaultProducts}, personas[], primadas[], rifas[], lugares{}, miRifa, activePrimadaId }
   Persona   { id, nombre, estado:'ahorrador'|'invitado', breB }
   Primada   { id, nombre, fecha:'YYYY-MM-DD', mesContable:'YYYY-MM', organizadorPrincipalId,
               pago{breB}, cover{ahorrador,invitado}, coverPropio:bool, productos[], asistencias[], consumos[], estado }
             // coverPropio (v7): cover HISTÓRICO propio (registro de primadas pasadas) → coverDe usa primada.cover
             //   aunque esté abierta; cerrar no lo pisa. Default false = usa el cover vigente como cualquier primada.
   Producto  { id, nombre, emoji, costoNeto, precioVenta, aportadoPor }
   Asistencia{ personaId, estadoEnEseMomento, rol:'principal'|'organizador'|'asistente',
               coverExonerado, pagado:bool, aviso:'YYYY-MM-DD'|null }   // pagado = saldó su total (binario). SIN items (v6).
               // aviso (v9): el pago lo marcó la MISMA persona que debía, ese día (null = lo marcó otro). Solo informa.
   Primada.entrega (v9): { fecha, monto } | null — la ganancia que ya se le entregó al Tesorero.
   Consumo   { id, personaId, productoId, cantidad:1, apuntadoPor, createdAt }   // 1 fila = 1 pedido (v6,
              append-only). Cantidad de un producto = Σ filas de (personaId, productoId). Resuelve el
              lost-update del viejo items{} (dos +1 simultáneos = dos INSERT, no se pisan). +1=fila nueva;
              −1=borra la fila más reciente. Total/ganancia/cover/informe NO cambian: solo la forma del dato.
   ------------------------------------------------------------
   Flujo: evento → acción → commit (guarda) → notifica → render.
   Las ACCIONES hacen cumplir los invariantes (ver CLAUDE.md).
   ============================================================ */
(function (root) {
  'use strict';

  const CONFIG = root.CONFIG || (typeof require !== 'undefined' ? require('./config.js').CONFIG : {});
  const Util   = root.Util   || (typeof require !== 'undefined' ? require('./util.js').Util   : {});
  const Emojis = root.Emojis || (typeof require !== 'undefined' ? require('./emojis.js').Emojis : null);
  const Api    = root.Api    || (typeof require !== 'undefined' ? require('./api.js').Api     : null);

  let state = null;
  const listeners = [];
  const syncListeners = [];     // observadores del estado de sincronización (para el indicador "sin sincronizar")

  /* ---------- Estado por defecto ---------- */
  function defaultState() {
    return {
      schemaVersion: CONFIG.schemaVersion,
      settings: { cover: { ...CONFIG.defaultCover }, defaultProducts: CONFIG.defaultProducts.map(p => ({ ...p })) },
      personas: [],
      primadas: [],
      rifas: [],
      lugares: {},
      miRifa: null,
      activePrimadaId: null,
    };
  }

  // Catálogo base (con costoNeto real) para settings; catálogo "histórico" sin costos (margen 0) para envolver datos viejos.
  function catalogoBase()      { return CONFIG.defaultProducts.map(p => ({ ...p })); }
  function catalogoHistorico() { return CONFIG.defaultProducts.map(p => ({ id: p.id, nombre: p.nombre, emoji: p.emoji, precioVenta: p.precioVenta })); }

  /* ---------- Normalizadores (tolerantes) ---------- */
  function normEstado(t) { return t === 'invitado' ? 'invitado' : 'ahorrador'; }
  // Estado de una PRIMADA: 'abierta' | 'cerrada'. Default 'abierta'. (El viejo 'programada' se ELIMINÓ:
  // TOLERANCIA HACIA ATRÁS → cualquier 'programada' histórica se normaliza a 'abierta'. Como load() aplica
  // migrate() también a los datos de Supabase, esto auto-convierte las filas viejas en cada lectura.)
  function normEstadoPrimada(t) { return t === 'cerrada' ? 'cerrada' : 'abierta'; }
  function normRol(r)    { return (r === 'principal' || r === 'organizador') ? r : 'asistente'; }
  // Emoji "real" (no vacío ni el placeholder '•'): los que sí distinguen un producto en el chip de consumo.
  function emojiReal(em) { const e = String(em || '').trim(); return (e && e !== '•') ? e : ''; }
  // SIEMPRE hay emoji: es la identidad del producto en los consumos. `usados` = los de los otros productos.
  // La memoria son los productos de las primadas, de la más reciente a la más vieja (lo que la familia ya eligió).
  function emojiPara(nombre, usados) {
    const orden = p => p.fecha || (p.mesContable || '') + '-00', vistos = new Set(), memoria = [];
    state.primadas.slice().sort((a, b) => orden(b).localeCompare(orden(a))).forEach(p => (p.productos || []).forEach(x => {
      const k = x.nombre + x.emoji; if (!vistos.has(k)) { vistos.add(k); memoria.push({ nombre: x.nombre, emoji: x.emoji }); }
    }));
    return Emojis.sugerir(nombre, usados, memoria);
  }
  // Precio de la ÚLTIMA vez que se vendió ese producto (la primada más reciente donde está), o null. Solo se propone.
  function precioAnterior(nombre) {
    if (!String(nombre || '').trim()) return null;
    const orden = p => p.fecha || (p.mesContable || '') + '-00';
    for (const p of state.primadas.slice().sort((a, b) => orden(b).localeCompare(orden(a)))) {
      const x = (p.productos || []).find(y => Number(y.precioVenta) > 0 && Emojis.mismoProducto(nombre, y.nombre));
      if (x) return { costoNeto: Number(x.costoNeto) || 0, precioVenta: Number(x.precioVenta) || 0, primada: p };
    }
    return null;
  }
  // LO QUE YA VENDIMOS: cada producto una sola vez ("Club" y "Club Colombia" son el mismo), con su nombre y precio más
  // recientes, los más pedidos primero. `fuera`: nombres que ya están en la primada.
  function vendidos(fuera, max) {
    const orden = p => p.fecha || (p.mesContable || '') + '-00', l = [];
    state.primadas.slice().sort((a, b) => orden(b).localeCompare(orden(a))).forEach(p => (p.productos || []).forEach(x => {
      const n = (p.consumos || []).filter(c => c.productoId === x.id).reduce((s, c) => s + (Number(c.cantidad) || 0), 0);
      if (!n || !(Number(x.precioVenta) > 0)) return;
      const ya = l.find(y => Emojis.mismoProducto(y.nombre, x.nombre));
      if (ya) ya.unidades += n; else l.push({ nombre: x.nombre, emoji: x.emoji, unidades: n });
    }));
    return l.filter(x => !(fuera || []).some(n => Emojis.mismoProducto(n, x.nombre))).sort((a, b) => b.unidades - a.unidades).slice(0, max || 6);
  }
  // Producto de la primada que YA usa este emoji (excluyendo `exceptId`). null si el emoji es "no real" o libre.
  function productoConEmoji(primada, emoji, exceptId) {
    const em = emojiReal(emoji); if (!em) return null;
    return (primada.productos || []).find(x => x.id !== exceptId && emojiReal(x.emoji) === em) || null;
  }
  // v8: quienes avisaron que NO van. Nadie puede estar en las dos listas: si asiste, manda la asistencia.
  function normNoVan(lista, asistencias) {
    const van = new Set((Array.isArray(asistencias) ? asistencias : []).map(a => a && a.personaId)), vistos = new Set();
    return (Array.isArray(lista) ? lista : []).filter(x => x && x.personaId && !van.has(x.personaId) && !vistos.has(x.personaId) && vistos.add(x.personaId))
      .map(x => ({ personaId: x.personaId }));
  }
  function normCover(c)  { return { ahorrador: Number((c || {}).ahorrador) || 0, invitado: Number((c || {}).invitado) || 0 }; }
  function normFecha(f) {
    const s = String(f || '');
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
    if (/^\d{4}-\d{2}$/.test(s)) return s + '-01';
    return Util.currentDate();
  }
  // DÍA OPCIONAL: una fecha completa YYYY-MM-DD conserva el día; cualquier otra cosa = SIN día ('').
  // El ancla es el MES (mesContable); la fecha (día) es opcional. Reemplaza al viejo '' → hoy en la carga.
  // Un día que ese mes no tiene (31 de febrero) baja al último: la base de datos rechaza una fecha imposible.
  function fechaOpcional(f) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(f || '')); if (!m) return '';
    const ultimo = new Date(+m[1], +m[2], 0).getDate();
    return m[1] + '-' + m[2] + '-' + String(Math.min(+m[3], ultimo)).padStart(2, '0');
  }
  function diaDeFecha(f) { const m = /^\d{4}-\d{2}-(\d{2})$/.exec(String(f || '')); return m ? Number(m[1]) : null; }
  function mesPrefijo(s) { const m = /^(\d{4}-\d{2})/.exec(String(s || '')); return m ? m[1] : null; }
  // Mes ancla de una primada: el mesContable explícito, o el de su fecha (con día), o el prefijo de su fecha, o el mes actual.
  function mesAncla(p) {
    if (/^\d{4}-\d{2}$/.test(String(p.mesContable))) return p.mesContable;
    if (/^\d{4}-\d{2}-\d{2}$/.test(String(p.fecha))) return Util.mesDeFecha(p.fecha);
    return mesPrefijo(p.fecha) || (Util.currentMonth ? Util.currentMonth() : '');
  }
  function normProducts(arr) {
    return (arr || []).map(p => {
      const precioVenta = Number(p.precioVenta != null ? p.precioVenta : p.price) || 0;
      // costoNeto: usa el que venga (incl. costoReal de borradores); si no, = precioVenta (margen 0, sin inventar costos).
      const costoNetoRaw = (p.costoNeto != null) ? p.costoNeto : (p.costoReal != null ? p.costoReal : precioVenta);
      return {
        id: p.id || Util.uid('prod'),
        nombre: Util.titleCase(String(p.nombre || p.name || 'Ítem').slice(0, 40)),   // regla: Título Por Palabras
        emoji: p.emoji || '•',
        costoNeto: Number(costoNetoRaw) || 0,
        precioVenta,
        aportadoPor: p.aportadoPor || null,
      };
    });
  }
  function normItems(productos, raw) {
    const items = {};
    productos.forEach(prod => { items[prod.id] = Math.max(0, parseInt((raw || {})[prod.id]) || 0); });
    return items;
  }
  // Normaliza filas de consumo (v6). Tolerante: descarta filas sin persona/producto.
  function normConsumos(arr) {
    return (arr || []).filter(c => c && c.personaId != null && c.productoId != null).map(c => ({
      id: c.id || Util.uid('cns'),
      personaId: c.personaId,
      productoId: c.productoId,
      cantidad: Math.max(1, parseInt(c.cantidad) || 1),
      apuntadoPor: c.apuntadoPor != null ? c.apuntadoPor : null,
      createdAt: c.createdAt != null ? c.createdAt : null,
    }));
  }
  // v9: día en que la propia persona avisó que pagó (solo tiene sentido si está pagado) y entrega al Tesorero.
  function normAviso(v, pagado) { return pagado && /^\d{4}-\d{2}-\d{2}$/.test(String(v || '')) ? String(v) : null; }
  function normEntrega(v) {
    return v && typeof v === 'object' && Number(v.monto) > 0 ? { fecha: /^\d{4}-\d{2}-\d{2}$/.test(String(v.fecha || '')) ? String(v.fecha) : '', monto: Number(v.monto) } : null;
  }
  // v12: hora de la primada ('19:00' o null). La DIRECCIÓN va aparte (`lugares`): la primada la lee cualquiera con el link.
  function normHora(v) { return Util.hora12(v) ? String(v) : null; }
  // ¿Todavía sirve decir dónde es? Hasta las 6 a. m. del día siguiente; sin día, hasta que se acabe su mes. La base hace la misma cuenta.
  function sirveLugar(p) { return p.fecha ? p.fecha >= Util.diaDeFiesta() : String(p.mesContable || '') >= Util.mesDeFiesta(); }
  // Lo vencido se descarta también acá: la copia del celular no puede guardar la dirección de alguien más allá de su día.
  function normLugares(v, primadas) {
    const o = {}; v = v && typeof v === 'object' ? v : {};
    primadas.forEach(p => { const d = Object.prototype.hasOwnProperty.call(v, p.id) ? String(v[p.id] || '').trim().slice(0, 200) : ''; if (d && sirveLugar(p)) o[p.id] = d; });
    return o;
  }
  // v11: la rifa de cada mes (la escribe la base; la app solo la muestra). Lo que no calza se descarta: nunca se muestra un número dudoso.
  function normRifas(v) {
    const dia = x => (/^\d{4}-\d{2}-\d{2}/.exec(String(x || '')) || [''])[0].slice(0, 10);
    return (Array.isArray(v) ? v : []).filter(r => r && /^\d{4}-\d{2}$/.test(r.id) && dia(r.fecha)).map(r => ({
      id: r.id, fecha: dia(r.fecha), segura: !!r.segura,
      numeros: Object.fromEntries(Object.entries(r.numeros || {}).filter(([, n]) => /^\d{2}$/.test(n))),
      sorteo: r.sorteo && /^\d{4}$/.test(r.sorteo.numero) ? { numero: r.sorteo.numero, fecha: dia(r.sorteo.fecha), sorteo: /^\d{4}$/.test(r.sorteo.sorteo) ? r.sorteo.sorteo : null, ...('ganador' in r.sorteo ? { ganador: r.sorteo.ganador || null } : {}) } : null,
    })).sort((a, b) => (a.id < b.id ? -1 : 1));
  }
  // v13: lo de la rifa que solo se le dice a quien entró (supabase/rifa_requisito.sql): cuánto hay acumulado y qué meses de ahorro le faltan
  // para jugar. `faltan` null = no se sabe (su correo sin confirmar, o no ahorra); vacío = está al día.
  function normMiRifa(v) {
    const mes = x => /^\d{4}-(0[1-9]|1[0-2])$/.test(x);
    if (!v || typeof v !== 'object' || !mes(v.mes)) return null;
    return { mes: v.mes, bote: Number.isSafeInteger(v.bote) && v.bote > 0 ? v.bote : null, faltan: Array.isArray(v.faltan) ? v.faltan.filter(mes).sort() : null };
  }
  // Timestamp ISO para acciones en runtime. (En migrate() NO se usa: la historia queda con createdAt null.)
  function nowIso() { try { return new Date().toISOString(); } catch (e) { return null; } }

  // ensureV6: post-procesador que converge CUALQUIER estado ya normalizado (v5 con items{} o v6 con
  // consumos[]) a la forma v6. Si la primada ya trae consumos[] → los normaliza; si no → los DERIVA del
  // viejo items{} (k unidades → k filas) y SUELTA items de las asistencias. Idempotente.
  function ensureV6(s) {
    (s.primadas || []).forEach(p => {
      if (Array.isArray(p.consumos)) {
        p.consumos = normConsumos(p.consumos);
      } else {
        const consumos = [];
        (p.asistencias || []).forEach(a => {
          const items = a.items || {};
          Object.keys(items).forEach(prodId => {
            const k = Math.max(0, parseInt(items[prodId]) || 0);
            for (let n = 0; n < k; n++) consumos.push({ id: Util.uid('cns'), personaId: a.personaId, productoId: prodId, cantidad: 1, apuntadoPor: null, createdAt: null });
          });
        });
        p.consumos = consumos;
      }
      (p.asistencias || []).forEach(a => { delete a.items; });   // v6: la cantidad vive en consumos[]
    });
    s.schemaVersion = CONFIG.schemaVersion;
    return s;
  }
  /* ---------- Migración: cualquier dato viejo → v6 (ensureV6 converge la forma de consumos) ---------- */
  // Un id viaja a los atributos de la pantalla. La entrada es abierta: uno con comillas o "<" podría meter código en el celular de otra
  // persona, así que esa fila no entra. Sin id se deja pasar (el normalizador le pone uno).
  const idOk = v => v == null || v === '' || /^[\w.-]{1,80}$/.test(String(v));
  const consumoOk = c => !!c && idOk(c.id) && idOk(c.personaId) && idOk(c.productoId);
  function soloSanos(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return raw;
    const lista = (v, ok) => Array.isArray(v) ? v.filter(x => x && ok(x)) : v, r = { ...raw };
    if ('personas' in r) r.personas = lista(r.personas, x => idOk(x.id));
    if (r.settings && r.settings.defaultProducts) r.settings = { ...r.settings, defaultProducts: lista(r.settings.defaultProducts, x => idOk(x.id)) };
    if ('primadas' in r) r.primadas = Array.isArray(r.primadas) ? r.primadas.filter(p => p && idOk(p.id)).map(p => {
      const q = { ...p };
      if ('productos' in q) q.productos = lista(q.productos, x => idOk(x.id) && idOk(x.aportadoPor));
      ['asistencias', 'noVan'].forEach(k => { if (k in q) q[k] = lista(q[k], x => idOk(x.personaId)); });
      if ('consumos' in q) q.consumos = lista(q.consumos, consumoOk);
      return q;
    }) : r.primadas;
    return r;
  }
  function migrate(raw) {
    raw = soloSanos(raw);
    if (raw == null) return ensureV6(defaultState());

    // Ya tiene forma v4/v5/v6 (personas[] + primadas[]) → normalizar tolerante (sube también borradores parciales)
    if (typeof raw === 'object' && Array.isArray(raw.personas) && Array.isArray(raw.primadas)) {
      return ensureV6(normV4(raw));
    }
    // v3: primadas[] con asistentes{tipo,nombre} y Producto.price
    if (typeof raw === 'object' && Array.isArray(raw.primadas)) {
      return ensureV6(migrateV3toV4(raw));
    }
    // v1 (arreglo pelado) / v2 ({products, people}) → envolver como una primada (cover 0, no había) y migrar como v3
    let products = catalogoHistorico(), people = [];
    if (Array.isArray(raw)) {
      people = raw;
    } else if (typeof raw === 'object') {
      if (Array.isArray(raw.products) && raw.products.length) products = raw.products;
      if (Array.isArray(raw.people)) people = raw.people;
    }
    const pseudoV3 = {
      settings: { defaultProducts: products },
      primadas: [{
        nombre: 'Primada actual',
        fecha: Util.currentMonth(),
        cover: { ahorrador: 0, invitado: 0 },        // v1/v2 no cobraban cover: no inventamos cargos
        productos: products,
        asistentes: people.map(pe => ({ nombre: pe.name || pe.nombre, tipo: pe.tipo, items: pe.items })),
        estado: 'abierta',
      }],
      activePrimadaId: null,
    };
    return ensureV6(migrateV3toV4(pseudoV3));
  }

  // v3 → v4: levanta el directorio de personas desde los asistentes y congela el snapshot por asistencia.
  function migrateV3toV4(raw) {
    const s = defaultState();
    // Cover VIGENTE: se preserva si venía; si no, queda el sugerido (solo afecta el valor actual, no la historia).
    s.settings.cover = (raw.settings && raw.settings.cover) ? normCover(raw.settings.cover) : { ...CONFIG.defaultCover };
    s.settings.defaultProducts = normProducts(
      (raw.settings && raw.settings.defaultProducts && raw.settings.defaultProducts.length)
        ? raw.settings.defaultProducts : catalogoBase()
    );

    const primadasRaw = raw.primadas || [];

    // --- Pase 1: directorio de personas. Última aparición (por fecha) gana el estado VIGENTE. ---
    const byNombre = new Map();
    primadasRaw.map((p, i) => ({ p, i }))
      .sort((a, b) => { const fa = String(a.p.fecha || ''), fb = String(b.p.fecha || ''); return fa < fb ? -1 : fa > fb ? 1 : a.i - b.i; })
      .forEach(({ p }) => {
        (p.asistentes || []).forEach(a => {
          const nombre = String(a.nombre || a.name || 'Primo').slice(0, 40);
          const estado = normEstado(a.tipo);
          let per = byNombre.get(nombre);
          if (!per) { per = { id: Util.uid('per'), nombre, estado, breB: null, oculta: false }; byNombre.set(nombre, per); s.personas.push(per); }
          else { per.estado = estado; }   // procesamos viejo→nuevo: la aparición más reciente gana
        });
      });

    // --- Pase 2: primadas en su orden original; asistencias enlazadas + snapshot inmutable. ---
    s.primadas = primadasRaw.map(p => {
      const productos = normProducts(p.productos && p.productos.length ? p.productos : catalogoHistorico());
      const fecha = normFecha(p.fecha);
      const asistencias = (p.asistentes || []).map(a => {
        const nombre = String(a.nombre || a.name || 'Primo').slice(0, 40);
        const per = byNombre.get(nombre);
        return {
          personaId: per ? per.id : null,
          estadoEnEseMomento: normEstado(a.tipo),      // SNAPSHOT, independiente del estado actual
          rol: 'asistente',
          coverExonerado: !!a.coverExonerado,
          items: normItems(productos, a.items),
          pagado: false, aviso: null,
        };
      });
      return {
        id: p.id || Util.uid('prm'),
        nombre: String(p.nombre || p.familia || 'Primada').slice(0, 40),
        fecha,
        mesContable: Util.mesDeFecha(fecha),
        organizadorPrincipalId: null,                  // incompleta: principal desconocido en datos viejos
        pago: { breB: null },
        cover: normCover(p.cover),                     // SNAPSHOT preservado (no se reescribe historia)
        coverPropio: !!p.coverPropio,                  // v7: default false (idempotencia con normV4)
        noVan: normNoVan(p.noVan, p.asistencias),
        entrega: normEntrega(p.entrega),
        hora: normHora(p.hora), conLugar: !!p.conLugar,   // v12
        productos,
        asistencias,
        consumos: p.consumos,                          // v3 no trae → ensureV6 los deriva de items
        estado: p.estado === 'cerrada' ? 'cerrada' : 'abierta',
      };
    });

    s.activePrimadaId = s.primadas.some(p => p.id === raw.activePrimadaId)
      ? raw.activePrimadaId : (s.primadas[0] ? s.primadas[0].id : null);
    return s;
  }

  // v4 → v4: normaliza tolerante conservando ids (idempotente). Rellena campos faltantes con defaults.
  function normV4(raw) {
    const s = defaultState();
    s.settings.cover = (raw.settings && raw.settings.cover) ? normCover(raw.settings.cover) : { ...CONFIG.defaultCover };
    s.settings.defaultProducts = normProducts(
      (raw.settings && raw.settings.defaultProducts && raw.settings.defaultProducts.length)
        ? raw.settings.defaultProducts : catalogoBase()
    );

    s.personas = (raw.personas || []).map(p => ({
      id: p.id || Util.uid('per'),
      nombre: String(p.nombre || 'Primo').slice(0, 40),
      estado: normEstado(p.estado),
      breB: (p.breB != null && p.breB !== '') ? String(p.breB) : null,
      oculta: !!p.oculta,   // v10: ya no participa (no sale en las listas; su historia queda)
    }));

    s.rifas = normRifas(raw.rifas); s.miRifa = normMiRifa(raw.miRifa);
    s.primadas = (raw.primadas || []).map(p => {
      const estadoP = normEstadoPrimada(p.estado);   // 'programada' histórica → 'abierta' (tolerancia)
      // Productos: los propios o, si faltan (p.ej. una 'programada' migrada que nunca tuvo), los defaults
      // vigentes (settings) o el catálogo base. Esto AUTOSANA: la migrada queda como una abierta completa,
      // igual que hacía el viejo abrirPrimada (productos + fecha de hoy si estaba por definir).
      const defs = (s.settings.defaultProducts && s.settings.defaultProducts.length) ? s.settings.defaultProducts : catalogoBase();
      const productos = normProducts(Array.isArray(p.productos) && (p.productos.length || p.estado !== 'programada') ? p.productos : defs);   // [] = los quitaron todos: no reaparecen
      const fecha = fechaOpcional(p.fecha);          // día OPCIONAL: fecha completa conserva día; resto = '' (sin día)
      const asisRaw = Array.isArray(p.asistencias) ? p.asistencias : (Array.isArray(p.asistentes) ? p.asistentes : []);
      const asistencias = asisRaw.map(a => {
        const rol = normRol(a.rol);
        const estado = normEstado(a.estadoEnEseMomento != null ? a.estadoEnEseMomento : a.tipo);
        const items = normItems(productos, a.items);
        // pagado (v5, BINARIO): si ya viene → respetar; migración v4 (abonos[]) → pagado solo si los
        // abonos cubrían el total; el principal queda auto-saldado (true). Reemplaza el historial de abonos.
        let pagado;
        if (typeof a.pagado === 'boolean') pagado = a.pagado;
        else if (rol === 'principal') pagado = true;
        else {
          const consumo = productos.reduce((s, prod) => s + (Number(prod.precioVenta) || 0) * (items[prod.id] || 0), 0);
          const cover = (rol === 'asistente' && !a.coverExonerado) ? (Number((p.cover || {})[estado]) || 0) : 0;
          const abon = Array.isArray(a.abonos) ? a.abonos.reduce((s, b) => s + (Number(b.monto) || 0), 0) : 0;
          pagado = (consumo + cover) > 0 && abon >= (consumo + cover);
        }
        return { personaId: a.personaId || null, estadoEnEseMomento: estado, rol, coverExonerado: !!a.coverExonerado, items, pagado, aviso: normAviso(a.aviso, pagado) };
      });

      // Reconciliar el principal con un único rol coherente.
      let principalId = (p.organizadorPrincipalId != null && asistencias.some(a => a.personaId === p.organizadorPrincipalId))
        ? p.organizadorPrincipalId : null;
      if (principalId) {
        asistencias.forEach(a => { if (a.personaId === principalId) a.rol = 'principal'; else if (a.rol === 'principal') a.rol = 'organizador'; });
      } else {
        const prin = asistencias.filter(a => a.rol === 'principal');
        if (prin.length === 1) { principalId = prin[0].personaId; }
        else { asistencias.forEach(a => { if (a.rol === 'principal') a.rol = 'organizador'; }); }
      }

      return {
        id: p.id || Util.uid('prm'),
        nombre: String(p.nombre || p.familia || 'Primada').slice(0, 40),
        fecha,
        mesContable: mesAncla(p),
        organizadorPrincipalId: principalId,
        pago: { breB: (p.pago && p.pago.breB != null && p.pago.breB !== '') ? String(p.pago.breB) : null },
        cover: normCover(p.cover),
        coverPropio: !!p.coverPropio,                  // v7: cover HISTÓRICO propio (registro de primadas pasadas)
        noVan: normNoVan(p.noVan, p.asistencias),
        entrega: normEntrega(p.entrega),
        hora: normHora(p.hora), conLugar: !!p.conLugar,   // v12
        productos,
        asistencias,
        consumos: p.consumos,                          // v6: se respetan; v4/v5: undefined → ensureV6 deriva de items
        estado: estadoP,
      };
    });

    s.lugares = normLugares(raw.lugares, s.primadas);
    s.activePrimadaId = s.primadas.some(p => p.id === raw.activePrimadaId)
      ? raw.activePrimadaId : (s.primadas[0] ? s.primadas[0].id : null);
    return s;
  }

  /* ---------- Persistencia (vía adaptador Api: localStorage en tests/offline, Supabase en prod) ----------
     El Store NO habla con el SDK: todo pasa por Api. Render OPTIMISTA: la acción ya mutó el estado
     en memoria; commit() notifica de inmediato (render) y dispara el upsert async en background.
     Si el upsert falla, NO se revierte (no perder lo tecleado): se marca "sin sincronizar", se avisa
     (toast) y se reintenta. activePrimadaId es LOCAL por dispositivo: no se sincroniza. */

  // --- estado de sincronización (alimenta el indicador "sin sincronizar" del header) ---
  const sync = { pendientes: 0, error: null };
  function emitSync() { const snap = { pendientes: sync.pendientes, error: sync.error, tipo: sync.tipo }; syncListeners.forEach(fn => fn(snap)); }
  function subscribeSync(fn) { syncListeners.push(fn); }
  function syncState() { return { pendientes: sync.pendientes, error: sync.error }; }

  // Espejo local del activePrimadaId (decisión: local por dispositivo, no viaja a Supabase).
  function loadLocalActiveId() {
    try {
      if (typeof localStorage === 'undefined') return null;
      const raw = JSON.parse(localStorage.getItem(CONFIG.storageKey));
      return raw && raw.activePrimadaId || null;
    } catch (e) { return null; }
  }

  // Fase C: la durabilidad (cola persistente + reintento al reconectar) la maneja Api. El Store solo
  // delega; el estado de sincronización (pendientes/error) llega por Api.onQueueChange → emitSync.
  function pushUpsert(target) {
    if (!Api || !target) return;
    Api.commit(state, target);
  }
  if (Api && Api.onQueueChange) {
    Api.onQueueChange(function (snap) { sync.pendientes = snap.pendientes; sync.error = snap.error; sync.tipo = snap.tipo; emitSync(); });
  }
  // Api compara y mezcla filas con la MISMA forma que usa el modelo.
  if (Api && Api.usarNormalizador) Api.usarNormalizador(p => migrate({ settings: state ? state.settings : null, personas: [], primadas: [p] }).primadas[0]);

  if (Api && Api.usarSello) Api.usarSello(function (p, vigente) {
    if (!p.coverPropio && vigente) p.cover = Object.assign({}, vigente);
    p.coverPropio = true;   // que las cuentas usen ESE cover y no el que recuerda este celular
    return select.primadaIncompleta(p) || select.informePrincipal(p).saldoPendiente > 0 ? null : p.cover;
  });

  // load() ASYNC: hidrata el AppState desde Api (Supabase o espejo local) y le aplica migrate()
  // (reusa el normalizador tolerante). Superpone el activePrimadaId local. Nunca rompe al cargar.
  async function load() {
    try {
      const raw = Api ? await Api.load({ antes: flushQuiet }) : null;
      if (raw && (raw.rifas === null || raw.lugares === null || raw.miRifa === null)) {   // null = no se pudo leer: vale lo que había en el celular
        const c = (Api._cacheRead && Api._cacheRead()) || {};
        if (raw.rifas === null) raw.rifas = c.rifas;
        if (raw.lugares === null) raw.lugares = c.lugares;
        if (raw.miRifa === null) raw.miRifa = c.miRifa;
      }
      state = migrate(raw);
      if (Api && Api.sombrear) Api.sombrear(state.primadas, state.personas);
    } catch (e) { state = defaultState(); }
    const localActive = loadLocalActiveId();
    if (localActive && state.primadas.some(p => p.id === localActive)) state.activePrimadaId = localActive;
    if (state.primadas.length) mirrorLocal();   // quien solo miró también la tiene al reabrir sin red
    return state;
  }

  // Relee la nube SIN perder lo local (Api reaplica lo que falta enviar). La disparan el aviso de otro celular, volver a
  // la app y un cambio rechazado. No redibuja si no cambió nada. false = sin red: queda lo que había.
  let pedido = 0, aplicado = 0;
  async function refrescar(opts) {
    if (!Api || !state) return false;
    const n = ++pedido; let raw;
    try { raw = await Api.load(Object.assign({ antes: flushQuiet, sinCache: true }, opts)); } catch (e) { return false; }
    if (!raw || n < aplicado) return false;     // ya se aplicó una lectura más nueva
    // Una primada que este celular no tenía (la recuperaron o la crearon) y sin sus consumos: se lee todo, o la cuenta saldría mal.
    if (opts && opts.sinConsumos && raw.primadas.some(p => p.consumos == null && !findPrimada(p.id))) return refrescar(Object.assign({}, opts, { sinConsumos: false }));
    aplicado = n;
    raw.primadas.forEach(p => { if (p.consumos == null) { const q = findPrimada(p.id); p.consumos = q ? q.consumos : []; } });
    if (!raw.rifas) raw.rifas = state.rifas;
    if (!raw.lugares) raw.lugares = state.lugares;
    if (raw.miRifa == null) raw.miRifa = state.miRifa;
    const activa = state.activePrimadaId, antes = JSON.stringify(state);
    state = migrate(raw);
    if (state.primadas.some(p => p.id === activa)) state.activePrimadaId = activa;
    if (Api.sombrear) Api.sombrear(state.primadas, state.personas);
    mirrorLocal();
    if (JSON.stringify(state) !== antes) notify(true);
    return true;
  }

  // remoto = el cambio viene de otro celular: la Vista no toca una hoja donde se está escribiendo.
  function notify(remoto) { listeners.forEach(fn => fn(state, { remoto: !!remoto })); }

  // Refresca el espejo local (caché de lectura) sin tocar la red. Para cambios LOCALES
  // (p.ej. activePrimadaId) que igual deben sobrevivir a un refresh en este dispositivo.
  // Cerró la sesión: la dirección y lo suyo de la rifa se van de la pantalla y de la copia del celular en ese momento, sin esperar otra lectura.
  function olvidarLugares() { if (state && (state.miRifa || Object.keys(state.lugares || {}).length)) { state.lugares = {}; state.miRifa = null; mirrorLocal(); notify(); } }
  function mirrorLocal() { if (Api && Api._cacheWrite) Api._cacheWrite(state); }

  // commit(target): render inmediato (optimista) + upsert async en background.
  // target = { kind:'persona'|'primada'|'settings', id, op? } → upsert remoto + espejo.
  // target { local:true } o sin target → solo notifica + espeja (cambio local, sin red).
  function commit(target) {
    notify();
    if (target && target.kind) pushUpsert(target);
    else mirrorLocal();
  }

  // commitQuiet(target): edición de texto en vivo (no re-render para no romper foco/cursor).
  // DEBOUNCED ~500ms por target para no escribir a la red por tecla; flushQuiet() fuerza el envío (blur).
  const quietTimers = {};
  function quietKey(t) { return t ? (t.kind + ':' + (t.id || '')) : 'none'; }
  function commitQuiet(target) {
    if (!Api || !target) return;
    const k = quietKey(target);
    if (quietTimers[k]) clearTimeout(quietTimers[k]);
    quietTimers[k] = setTimeout(() => { delete quietTimers[k]; pushUpsert(target); }, 500);
  }
  // Fuerza el envío inmediato de cualquier edición de texto pendiente (llamar en blur).
  function flushQuiet() {
    Object.keys(quietTimers).forEach(k => {
      clearTimeout(quietTimers[k]); delete quietTimers[k];
      const [kind, id] = k.split(':');
      pushUpsert({ kind, id: id || undefined });
    });
  }

  function subscribe(fn) { listeners.push(fn); }

  /* ---------- Helpers de derivación ---------- */
  // v6: las cantidades se cuentan desde consumos[] (Σ filas), no desde el viejo items{}.
  function cantidadConsumo(primada, personaId, prodId) {
    return (primada.consumos || []).reduce((n, c) => (c.personaId === personaId && c.productoId === prodId ? n + (Number(c.cantidad) || 1) : n), 0);
  }
  // Solo lo de quien está en la primada: un consumo de alguien ya quitado sumaba a la cuenta y no lo debía nadie.
  function unidadesVendidas(primada, prod) { const van = new Set((primada.asistencias || []).map(a => a.personaId)); return (primada.consumos || []).reduce((sum, c) => (c.productoId === prod.id && van.has(c.personaId) ? sum + (Number(c.cantidad) || 1) : sum), 0); }
  function aportanteEfectivo(primada, prod) { return prod.aportadoPor || primada.organizadorPrincipalId || null; }
  function findPrimada(id) { return state ? (state.primadas.find(p => p.id === id) || null) : null; }

  /* ---------- Selectores (lectura / derivados puros) ---------- */
  const select = {
    emojiPara, precioAnterior, vendidos,
    state: () => state,
    activePrimada: () => (state ? state.primadas.find(p => p.id === state.activePrimadaId) || null : null),
    persona: (id) => (state ? state.personas.find(p => p.id === id) || null : null),
    personasOrdenadas: () => (state ? state.personas.slice().sort((a, b) => a.nombre.localeCompare(b.nombre, CONFIG.locale)) : []),
    // Para ELEGIR gente de aquí en adelante. Lo ya vivido (cuentas, recap, estadísticas) sigue usando el directorio entero.
    personasVigentes: () => select.personasOrdenadas().filter(p => !p.oculta),
    ahorradores: () => (state ? state.personas.filter(p => p.estado === 'ahorrador') : []),
    invitados: () => (state ? state.personas.filter(p => p.estado === 'invitado') : []),
    // En cuántas primadas aparece la persona (refuerza que su historia se conserva al cambiar de estado).
    aparicionesDe: (personaId) => (state ? state.primadas.reduce((n, p) =>
      n + (p.asistencias.some(a => a.personaId === personaId) ? 1 : 0), 0) : 0),

    margenProducto: (prod) => (Number(prod.precioVenta) || 0) - (Number(prod.costoNeto) || 0),
    esOrganizador: (a) => a.rol === 'principal' || a.rol === 'organizador',
    aplicaCover: (a) => a.rol === 'asistente' && !a.coverExonerado,
    // Cover de una asistencia. ABIERTA: deriva del cover VIGENTE (settings) → SIEMPRE refleja el valor
    // actual, sin depender de re-sellar/persistir un snapshot por primada (robusto ante recargas). CERRADA:
    // usa el snapshot CONGELADO de la primada (historia, INVARIANTE #4). El snapshot se sella al CERRAR.
    coverDe(primada, a) {
      if (!select.aplicaCover(a)) return 0;
      const vigente = state && state.settings && state.settings.cover;
      // CERRADA o con cover PROPIO (histórico, v7) → usa el snapshot de la primada. ABIERTA normal → cover vigente.
      const c = (primada.estado === 'cerrada' || primada.coverPropio) ? primada.cover : (vigente || primada.cover);
      return (c && c[a.estadoEnEseMomento]) || 0;
    },
    // Cantidad de un producto para una asistencia (v6: Σ filas de consumo).
    cantidadDe(primada, a, prod) { return cantidadConsumo(primada, a.personaId, prod.id); },
    consumoDe(primada, a) {
      return (primada.consumos || []).reduce((sum, c) => {
        if (c.personaId !== a.personaId) return sum;
        const prod = primada.productos.find(p => p.id === c.productoId);
        return sum + (prod ? (prod.precioVenta || 0) : 0) * (Number(c.cantidad) || 1);
      }, 0);
    },
    // Progressive disclosure del consumo: lo consumido (cantidad>0) vs lo disponible para agregar (cantidad=0).
    // Puros y en orden del catálogo de la primada. consumidosDe.length + disponiblesPara.length === productos.length.
    consumidosDe(primada, a) { return primada.productos.filter(prod => cantidadConsumo(primada, a.personaId, prod.id) > 0); },
    disponiblesPara(primada, a) { return primada.productos.filter(prod => cantidadConsumo(primada, a.personaId, prod.id) === 0); },
    // VISTA POR DEFECTO (resumen sumado): [{prod, cantidad}] de lo consumido por la asistencia.
    resumenConsumoDe(primada, a) { return select.consumidosDe(primada, a).map(prod => ({ prod, cantidad: cantidadConsumo(primada, a.personaId, prod.id) })); },
    // ORDEN de productos para los RECIBOS por persona: del FACTOR COMÚN (lo que más gente consumió) al más PARTICULAR
    // (lo que solo uno pidió). Al leer varios recibos seguidos, las partidas comunes quedan alineadas arriba y las
    // raras al final → el informe se lee ordenado de un vistazo. Criterio: nº de PERSONAS distintas que lo consumieron
    // (desc) — "común" es cuánta gente, no cuántas unidades—, desempate por unidades totales (desc) y por último el
    // orden del catálogo (estable, determinista). Devuelve Map productId → posición (0 = el más común).
    rankProductos(primada) {
      const stats = (primada.productos || []).map((prod, i) => {
        const personas = new Set(); let unidades = 0;
        (primada.consumos || []).forEach(c => { if (c.productoId === prod.id) { personas.add(c.personaId); unidades += (Number(c.cantidad) || 1); } });
        return { id: prod.id, personas: personas.size, unidades, i };
      });
      stats.sort((a, b) => (b.personas - a.personas) || (b.unidades - a.unidades) || (a.i - b.i));
      const rank = new Map(); stats.forEach((s, k) => rank.set(s.id, k)); return rank;
    },
    // LO ÚLTIMO APUNTADO en toda la primada, de lo más nuevo a lo más viejo. Copias: la hoja las deja fijas mientras se ve.
    ultimosConsumos(primada) {
      const t = c => Date.parse(c.createdAt) || 0;   // la nube y el celular escriben la hora con formatos distintos
      return (primada.consumos || []).map((c, i) => ({ c, i })).sort((x, y) => t(y.c) - t(x.c) || y.i - x.i).map(x => ({ ...x.c }));
    },
    totalAsistencia(primada, a) { return select.coverDe(primada, a) + select.consumoDe(primada, a); },
    // PRESENTACIÓN (no muta el Store): asistencias de mayor a menor totalAsistencia (el que más debe
    // arriba). Copia + sort ESTABLE → empates conservan el orden de inserción; con todos en 0 (inicio)
    // queda el orden de inserción. Lo usan la cara Consumos y el informe; el orden en primada.asistencias
    // NO cambia. Precalcula el total por asistencia (el comparador se llama O(n log n) veces).
    asistenciasPorConsumo(primada) {
      const arr = (primada.asistencias || []).slice();
      const tot = new Map(arr.map(a => [a, select.totalAsistencia(primada, a)]));
      return arr.sort((a, b) => tot.get(b) - tot.get(a));
    },
    // ORDEN de la LISTA VIVA, por estado. ABIERTA (se está operando): orden ESTABLE alfabético → la fila de la persona
    // que estás apuntando NO salta de posición tras cada +1 (antes se reordenaba por total en cada render: la fila
    // con los chips abiertos "se movía" y el anfitrión, con $0, quedaba enterrado al fondo), y el asistente se
    // encuentra por nombre. CERRADA (ya es documento): por total desc, coherente con Balance e informe
    // (asistenciasPorConsumo). Empates → orden de inserción (sort estable). No muta el Store.
    asistenciasLista(primada) {
      if (primada.estado === 'cerrada') return select.asistenciasPorConsumo(primada);
      const nom = a => ((select.persona(a.personaId) || {}).nombre || '');
      return (primada.asistencias || []).slice().sort((a, b) => nom(a).localeCompare(nom(b), CONFIG.locale, { sensitivity: 'base' }));
    },
    esPrincipal(primada, a) { return a.personaId != null && a.personaId === primada.organizadorPrincipalId; },
    // Saldo BINARIO: el principal está auto-saldado (plata en mano); un asistente debe su total
    // completo hasta que marca "pagado" (entonces 0). No hay pagos parciales (v5).
    saldoDe(primada, a) { return (select.esPrincipal(primada, a) || a.pagado) ? 0 : select.totalAsistencia(primada, a); },

    recaudado(primada) { return (primada.asistencias || []).reduce((sum, a) => sum + select.totalAsistencia(primada, a), 0); },
    ventaProductos(primada) { return primada.productos.reduce((sum, prod) => sum + (prod.precioVenta || 0) * unidadesVendidas(primada, prod), 0); },
    costoNetoTotal(primada) { return primada.productos.reduce((sum, prod) => sum + (prod.costoNeto || 0) * unidadesVendidas(primada, prod), 0); },
    coverCobrado(primada) { return (primada.asistencias || []).reduce((sum, a) => sum + select.coverDe(primada, a), 0); },
    margenTotal(primada) { return select.ventaProductos(primada) - select.costoNetoTotal(primada); },
    ganancia(primada) { return select.coverCobrado(primada) + select.margenTotal(primada); },

    asistenciasAhorradoras(primada) { return (primada.asistencias || []).filter(a => a.estadoEnEseMomento === 'ahorrador'); },
    parteIgual(primada) { const n = select.asistenciasAhorradoras(primada).length; return n ? Math.floor(select.ganancia(primada) / n) : 0; },
    sobranteFondo(primada) { const n = select.asistenciasAhorradoras(primada).length; return select.ganancia(primada) - select.parteIgual(primada) * n; },
    repartoPorPersona(primada) { const pi = select.parteIgual(primada); const r = {}; select.asistenciasAhorradoras(primada).forEach(a => { r[a.personaId] = pi; }); return r; },
    // LO QUE LE HA TOCADO A ALGUIEN en un año: su parte de cada primada CERRADA donde entró al reparto. Sin `anio`, el más
    // reciente en que recibió algo (en enero todavía interesa el año que pasó). Mira el estado de ENTONCES, no el vigente.
    // `faltan`: ya pasaron y le van a sumar cuando se cierre la cuenta. null = nunca ha recibido nada.
    gananciasDe(personaId, anio) {
      const suma = p => p.estado === 'cerrada' ? (select.repartoPorPersona(p)[personaId] || 0) : 0;
      const todas = (state ? state.primadas : []).slice().sort((a, b) => String(b.fecha || b.mesContable).localeCompare(String(a.fecha || a.mesContable)));
      const an = anio ? String(anio) : todas.filter(p => suma(p) !== 0).map(p => select.anioContable(p)).sort().pop();
      if (!an) return null;
      const filas = todas.filter(p => select.anioContable(p) === an && suma(p) !== 0).map(p => ({ primada: p, monto: suma(p) }));
      return { anio: an, filas, total: filas.reduce((t, x) => t + x.monto, 0),
        faltan: select.sinCerrar(an).filter(p => select.repartoPorPersona(p)[personaId]) };
    },
    recuperaDe(primada, personaId) {
      return primada.productos.reduce((sum, prod) =>
        aportanteEfectivo(primada, prod) === personaId ? sum + (prod.costoNeto || 0) * unidadesVendidas(primada, prod) : sum, 0);
    },
    informePrincipal(primada) {
      const pid = primada.organizadorPrincipalId;
      const recaudadoTeorico = select.recaudado(primada);
      // Pagos REALES de terceros (no el principal): el total de los que marcaron "pagado".
      const pagadoTerceros = (primada.asistencias || []).reduce((sum, a) =>
        (select.esPrincipal(primada, a) || !a.pagado) ? sum : sum + select.totalAsistencia(primada, a), 0);
      // El principal tiene su parte EN MANO: su total cuenta como ABONO AUTOMÁTICO (no es deuda).
      // Así el pendiente refleja solo deuda de terceros y la identidad real+pendiente=teórico se mantiene.
      const principalAsis = (primada.asistencias || []).find(a => select.esPrincipal(primada, a));
      const autoAbonoPrincipal = principalAsis ? select.totalAsistencia(primada, principalAsis) : 0;
      const recaudadoReal = pagadoTerceros + autoAbonoPrincipal;
      return {
        incompleta: pid == null,
        recaudadoTeorico,
        recuperaPrincipal: pid ? select.recuperaDe(primada, pid) : 0,
        entregaTesorero: select.ganancia(primada),
        pagadoTerceros,
        autoAbonoPrincipal,
        recaudadoReal,
        saldoPendiente: recaudadoTeorico - recaudadoReal,   // = Σ saldos de los terceros
      };
    },
    // La fiesta terminó: cerrada, o con su día ya pasado. Con día puesto no depende de cuál primada se miró última.
    // ENTREGA AL TESORERO: el último paso. null = todavía no toca (falta cobrar, sigue la fiesta o no hubo ganancia).
    entregaDe(p) {
      if (!p || !select.enCobro(p) || select.porVenir(p)) return null;
      const inf = select.informePrincipal(p); if (inf.incompleta || inf.saldoPendiente > 0 || !(inf.entregaTesorero > 0)) return null;
      const e = p.entrega || null;
      return { monto: inf.entregaTesorero, hecha: !!e && e.monto === inf.entregaTesorero, fecha: e ? e.fecha : '', antes: e ? e.monto : 0 };
    },
    // LA CUENTA DE QUIEN ORGANIZÓ, con la plata que de verdad pasó por sus manos: lo que le pagaron − lo que entrega = lo que le queda.
    // Lo suyo (su consumo) no se lo pagó nadie: por eso le queda el costo de los productos MENOS lo que consumió. Negativo = pone de su bolsillo.
    cuentaAnfitrion(p) {
      const inf = select.informePrincipal(p), entrega = Math.max(0, inf.entregaTesorero);
      return { recibe: inf.pagadoTerceros, entrega, queda: inf.pagadoTerceros - entrega, puso: select.costoNetoTotal(p), consumio: inf.autoAbonoPrincipal };
    },
    faseCobro(p) {
      if (!p) return false;
      return p.estado === 'cerrada' || (/^\d{4}-\d{2}-\d{2}$/.test(String(p.fecha || '')) && p.fecha < Util.diaDeFiesta());
    },
    // ¿Su saldo cuenta como deuda? Una de este mes SIN día: la fecha la dice lo primero que se apuntó (la fiesta ya fue si
    // eso pasó otro día). Nunca depende de cuál se abrió última: todos los celulares deben decir lo mismo.
    // De un mes ya pasado, en cobro; de un mes que no llegó, no.
    enCobro(p) {
      if (select.faseCobro(p)) return true;
      if (!p || p.fecha) return false;
      const mes = String(p.mesContable || ''), hoy = Util.mesDeFiesta();
      if (mes !== hoy) return mes < hoy;
      const cs = (p.consumos || []).map(c => c.createdAt).filter(Boolean).map(x => new Date(x)).filter(d => !isNaN(d));
      return !!cs.length && Util.diaDeFiesta(new Date(Math.min(...cs))) < Util.diaDeFiesta();
    },
    deudores(primada) {
      return (primada.asistencias || [])
        .map(a => ({ personaId: a.personaId, saldo: select.saldoDe(primada, a) }))
        .filter(d => d.saldo > 0);
    },

    // DEUDA VIVA DE TODA LA APP — la plata que todavía no entra, en cualquier primada.
    // Una primada CERRADA con saldo pendiente quedaba INVISIBLE en el home: su fila se veía idéntica a una
    // cobrada al 100% (dot gris + ganancia), y la única forma de acordarse era entrar y desplegar el Balance
    // (auditoría de producto, sep 2026). Cerrar NO cobra (INVARIANTE #4), así que esa deuda tiene que vivir
    // en algún lado. Devuelve una fila por primada con saldo > 0, de la más reciente a la más vieja.
    // Las INCOMPLETAS (sin anfitrión) se excluyen: sin principal no hay cobro que reclamar.
    // Solo entran las que están EN COBRO (enCobro): cerradas, o abiertas con su día ya pasado — se paga en los días
    // siguientes y casi nunca se cierra esa noche. La fiesta corriendo no es plata por cobrar: su cifra cambia a cada rato.
    deudasPendientes() {
      return (state.primadas || [])
        .filter(p => !select.primadaIncompleta(p) && select.enCobro(p))
        .map(p => ({ primada: p, saldo: select.informePrincipal(p).saldoPendiente, deudores: select.deudores(p).filter(d => d.personaId !== p.organizadorPrincipalId) }))
        .filter(x => x.saldo > 0)
        .sort((a, b) => String(mesAncla(b.primada)).localeCompare(String(mesAncla(a.primada))));
    },
    deudaTotal() { return select.deudasPendientes().reduce((t, x) => t + x.saldo, 0); },
    // LA MISMA DEUDA, POR PERSONA: quién debe cuánto sumando todas las primadas (mismo universo que
    // deudasPendientes → la suma cuadra con deudaTotal). De mayor a menor deuda.
    deudoresPorPersona() {
      const acc = {};
      select.deudasPendientes().forEach(({ deudores }) => deudores.forEach(d => {
        const x = acc[d.personaId] || (acc[d.personaId] = { personaId: d.personaId, total: 0, n: 0 });
        x.total += d.saldo; x.n++;
      }));
      return Object.keys(acc).map(k => acc[k]).sort((a, b) => b.total - a.total);
    },
    // LA CUENTA DE UNA PERSONA: lo que debe en cada primada (con su anfitrión). Mismo universo que
    // deudasPendientes (solo las que están en cobro): así la fila del home y la hoja dicen la misma cifra, y no se
    // ofrece "Ya pagué" sobre una cuenta que sigue creciendo (pago binario: escondería lo apuntado después).
    // Lo que YA PAGÓ, de la más reciente a la más vieja. Sin las que organizó (ahí no se paga a sí mismo) ni las de $0.
    pagadasDe(personaId) {
      const dia = p => p.fecha || mesAncla(p);
      return (state.primadas || [])
        .filter(p => !select.primadaIncompleta(p) && p.organizadorPrincipalId !== personaId)
        .map(p => { const a = (p.asistencias || []).find(x => x.personaId === personaId); return a && a.pagado ? { primada: p, asistencia: a, total: select.totalAsistencia(p, a) } : null; })
        .filter(x => x && x.total > 0)
        .sort((a, b) => String(dia(b.primada)).localeCompare(String(dia(a.primada))));
    },
    cuentaDe(personaId) {
      return (state.primadas || [])
        .filter(p => !select.primadaIncompleta(p) && p.organizadorPrincipalId !== personaId)
        .filter(p => select.enCobro(p))
        .map(p => {
          const a = (p.asistencias || []).find(x => x.personaId === personaId);
          return a ? { primada: p, asistencia: a, saldo: select.saldoDe(p, a) } : null;
        })
        .filter(x => x && x.saldo > 0)
        .sort((a, b) => String(mesAncla(b.primada)).localeCompare(String(mesAncla(a.primada))));
    },
    // La primada más reciente (por mes y día): base del "Como {primada}" del asistente de creación.
    // Solo las que tienen gente además del anfitrión (una futura recién creada no sirve de molde).
    primadaAnterior() {
      const ps = (state.primadas || []).filter(p => (p.asistencias || []).length > 1 && !select.porHacer(p));   // la que viene todavía no es molde de nada
      if (!ps.length) return null;
      const k = p => String(mesAncla(p)) + '|' + String(p.fecha || '');
      return ps.sort((a, b) => k(b).localeCompare(k(a)))[0];
    },

    primadaIncompleta(primada) { return primada.organizadorPrincipalId == null; },
    // Nombre automático: "Primada {N1} + {N2}" con el PRIMER token del nombre de cada persona.
    // N1 = principal (primero de la lista). N2 = segundo organizador. Solo los dos primeros entran
    // (3+ organizadores → igual solo N1 + N2). Un solo organizador → "Primada {N1}" (sin el +).
    // Nombre por defecto = SUMA de TODOS los organizadores (primer token c/u), unidos con " + ".
    // (Antes capaba en 2 → una primada con 3 organizadores mostraba solo 2.) Se recorta a 40 por seguridad;
    // para casos especiales el nombre es editable en Configurar (acción renombrarPrimada).
    // El primer nombre, salvo que otra persona del directorio también lo lleve: ahí hace falta algo más
    // ("Juan Pablo", no "Juan"). Lo más corto que alcance para no confundir a dos personas.
    nombreDistinto(id) {
      const per = select.persona(id), partes = String((per && per.nombre) || '').trim().split(/\s+/).filter(Boolean);
      const otros = (state ? state.personas : []).filter(x => x.id !== id).map(x => String(x.nombre || '').trim().toLowerCase().split(/\s+/));
      for (let n = 1; n < partes.length; n++) {
        const corto = partes.slice(0, n).join(' ');
        if (!otros.some(o => o.slice(0, n).join(' ') === corto.toLowerCase())) return corto;
      }
      return partes.join(' ');
    },
    nombreSugerido(organizadorIds) {
      const ids = (organizadorIds || []).filter(id => select.persona(id));
      const armar = nombres => { const n = nombres.filter(Boolean); return n.length ? 'Primada ' + n.join(' + ') : 'Primada'; };
      const claro = armar(ids.map(id => select.nombreDistinto(id)));
      // El nombre guardado tiene tope: antes que cortar a alguien por la mitad, van los primeros nombres (la Vista los completa).
      return (claro.length <= 40 ? claro : armar(ids.map(id => String(select.persona(id).nombre || '').trim().split(/\s+/)[0]))).slice(0, 40);
    },
    anioContable(primada) { return String(primada.mesContable || '').slice(0, 4); },
    // POR VENIR: su día no llegó y nadie ha apuntado nada → la pregunta es quién va, no cuánto falta por cobrar. Sin día
    // puesto solo cuenta un mes futuro: el asistente crea sin día, y la de este mes puede ser la de esta noche.
    porVenir(p) {
      if (!p || p.estado === 'cerrada' || (p.consumos || []).length) return false;
      return p.fecha ? p.fecha > Util.diaDeFiesta() : String(p.mesContable || '') > Util.mesDeFiesta();
    },
    // ¿Ya se puede preguntar "¿vas?"? Solo con DÍA puesto: con el mes solo es una tentativa (Juan, 22 dic 2026).
    direccionDe: (p) => (p && sirveLugar(p) && state.lugares[p.id]) || '',
    sirveLugar: (p) => !!p && sirveLugar(p),
    preguntaVas(p) { return !!(p && p.fecha) && select.porVenir(p); },
    // 'va' | 'no' | null (sin responder)
    respuestaDe(p, personaId) {
      if ((p.asistencias || []).some(a => a.personaId === personaId)) return 'va';
      return (p.noVan || []).some(x => x.personaId === personaId) ? 'no' : null;
    },
    // QUÉ AVISARLE a esta persona en su celular (Juan, 22 dic 2026: pocos y puntuales). Solo primadas CON día y solo lo que
    // todavía no pasó: 'vas' (5 días antes, si no respondió), 'hoy' (si va), 'pago' (al día siguiente) y 'pago2' (a los 7 días, el último). A las 11 a. m.
    // El teléfono solo sabe lo que vio la última vez que se abrió la app: por eso 'pago' pregunta y no afirma una deuda.
    avisosDe(personaId, ahora) {
      if (!personaId || !select.persona(personaId)) return [];
      const t = (ahora || new Date()).getTime(), sale = [];
      state.primadas.forEach(p => {
        const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(p.fecha || ''); if (!m) return;
        const poner = (tipo, dias) => {
          const c = new Date(+m[1], +m[2] - 1, +m[3] + dias, 11).getTime();
          if (c > t) sale.push({ tipo, primada: p, cuando: c });
        };
        const a = (p.asistencias || []).find(x => x.personaId === personaId), viene = select.porVenir(p);
        if (viene && select.sinResponder(p).indexOf(personaId) >= 0) poner('vas', -5);
        if (!a) return;
        // Al anfitrión no se le recuerda su propia primada; al día siguiente, si alguien le debe, que envíe la cuenta. Uno solo.
        if (a.rol === 'principal') { if (select.informePrincipal(p).saldoPendiente > 0) poner('cobro', 1); return; }
        if (p.estado === 'abierta') poner('hoy', 0);
        if (!select.primadaIncompleta(p) && select.saldoDe(p, a) > 0) { poner('pago', 1); poner('pago2', 7); }   // sin cover y sin consumos no hay nada que pagar
      });
      // LA RIFA, solo a los ahorradores: el día 1 (salen los números) y el día que juega. Nada mientras la fecha no esté confirmada.
      const yo = select.persona(personaId);
      if (yo.estado === 'ahorrador' && !yo.oculta) (state.rifas || []).forEach(r => {
        const poner = (tipo, dia) => { const [y, m, d] = dia.split('-').map(Number), c = new Date(y, m - 1, d, 11).getTime(); if (c > t) sale.push({ tipo, rifa: r, numero: r.numeros[personaId] || null, cuando: c }); };
        const hay = Object.keys(r.numeros).length > 0;
        if (!hay) poner('rifaNumeros', r.id + '-01');
        if (!r.segura || r.sorteo || (hay && !r.numeros[personaId])) return;
        // A quien le falta ahorrar, el día antes: todavía puede jugar. No se le dice "Hoy juega": este celular no sabe si ya se puso al día.
        const falta = state.miRifa && state.miRifa.mes === r.id && (state.miRifa.faltan || []).length;
        if (falta) poner('rifaFalta', new Date(Date.parse(r.fecha) - 864e5).toISOString().slice(0, 10)); else poner('rifa', r.fecha);
      });
      return sale.sort((x, y) => x.cuando - y.cuando);
    },
    // SIN NADA APUNTADO, para verlo antes de enviar la cuenta: solo con la fiesta ya pasada y la cuenta abierta (cerrada no se puede
    // apuntar). `todos` incluye a quienes ya pagaron: la Vista les guarda el sitio para que marcar un pago no corra la lista.
    sinApuntar(p) {
      if (!p || p.estado !== 'abierta' || !(p.consumos || []).length || !select.enCobro(p)) return { todos: [], faltan: [] };
      const con = new Set(p.consumos.map(c => c.personaId)), todos = (p.asistencias || []).filter(a => a.rol !== 'principal' && !con.has(a.personaId));
      return { todos: todos.map(a => a.personaId), faltan: todos.filter(a => !a.pagado).map(a => a.personaId) };
    },
    // A quién vale la pena esperar: los ahorradores y quienes fueron a alguna de las dos últimas primadas. No todo el
    // directorio, que trae invitados de una sola vez.
    sinResponder(p) {
      const ult = state.primadas.filter(x => x.id !== p.id && !select.porVenir(x) && (x.asistencias || []).length)
        .sort((a, b) => String(b.fecha || b.mesContable).localeCompare(String(a.fecha || a.mesContable))).slice(0, 2);
      const cerca = new Set(); ult.forEach(x => x.asistencias.forEach(a => cerca.add(a.personaId)));
      return state.personas.filter(x => !x.oculta && (x.estado === 'ahorrador' || cerca.has(x.id)) && !select.respuestaDe(p, x.id)).map(x => x.id);
    },
    /* EL INICIO CAMBIA CON EL MOMENTO (dic 2026). Tres primadas mandan y salen de su fecha, no de cuál se abrió última:
       la que está pasando, la que viene y la última que pasó. */
    enVivo() {
      const hoy = Util.diaDeFiesta(), k = p => (p.fecha === hoy ? '1' : '0') + (p.id === state.activePrimadaId ? '1' : '0');
      return (state ? state.primadas : []).filter(p => p.estado === 'abierta' && !select.enCobro(p) && !select.porVenir(p) && (p.fecha === hoy || (p.consumos || []).length))
        .sort((a, b) => k(b).localeCompare(k(a)))[0] || null;
    },
    // Una de este mes, sin día y sin nada apuntado, también está por hacerse.
    porHacer(p) { return !!p && (select.porVenir(p) || (p.estado === 'abierta' && !p.fecha && !(p.consumos || []).length && p.mesContable === Util.mesDeFiesta())); },
    proxima() {
      const k = p => String(p.fecha || p.mesContable + '-99');
      return (state ? state.primadas : []).filter(select.porHacer).sort((a, b) => k(a).localeCompare(k(b)))[0] || null;
    },
    ultima() {
      const k = p => String(p.fecha || p.mesContable), viva = select.enVivo();
      return (state ? state.primadas : []).filter(p => p !== viva && !select.porHacer(p)).sort((a, b) => k(b).localeCompare(k(a)))[0] || null;
    },
    // LA TARJETA GRANDE: lo primero que aplique. La fiesta, lo que debés, lo que te deben, el recap sin ver, la entrega al
    // Tesorero, la que viene si ya tiene día, el recap ya visto, la que viene sin día y, si no hay ninguna, la última.
    // LA RIFA de los ahorradores: la del mes con números y, si todavía no hay, la que se anunció. null = no hay ninguna.
    // El día termina a las 6 a. m., como en las primadas: el resultado llega pasadas las 11 p. m.
    rifa(personaId, mes) {   // mes: la que nombra un aviso del celular
      const l = (state && state.rifas) || [], hoy = Util.diaDeFiesta(), ayer = new Date(Date.parse(hoy) - 864e5).toISOString().slice(0, 10), con = l.filter(r => Object.keys(r.numeros).length);
      // La que jugó ayer manda aunque ya haya números nuevos: si juega el último día del mes, el resultado se ve igual.
      const r = (mes && l.find(x => x.id === mes)) || con.find(x => x.fecha === ayer) || con[con.length - 1] || l[l.length - 1];
      if (!r) return null;
      const sig = l.find(x => x.id > r.id), mia = state.miRifa && state.miRifa.mes === r.id ? state.miRifa : null;
      // Quién ganó lo dice la base, que sabe quién estaba al día. Las rifas de antes no lo traen: ahí es quien tenga el número.
      const quien = r.sorteo && ('ganador' in r.sorteo ? (r.numeros[r.sorteo.ganador] ? r.sorteo.ganador : null) : Object.keys(r.numeros).find(i => r.numeros[i] === r.sorteo.numero.slice(-2)));
      return { mes: r.id, fecha: r.fecha, segura: r.segura, numeros: r.numeros, sorteo: r.sorteo, numero: r.numeros[personaId] || null, ganador: quien || null, gane: !!quien && quien === personaId,
        esHoy: hoy === r.fecha, paso: hoy > r.fecha, reciente: r.fecha === hoy || r.fecha === ayer, proxima: sig ? sig.fecha : null, bote: mia && !r.sorteo ? mia.bote : null, faltan: mia && !r.sorteo && mia.faltan || [],
        juega: !!mia && !r.sorteo && Array.isArray(mia.faltan) && !mia.faltan.length };   // la base ya dijo que está al día
    },
    momento(personaId, recapVisto) {
      const viva = select.enVivo(); if (viva) return { tipo: 'vivo', primada: viva };
      // El día de la rifa y el siguiente mandan sobre lo demás: lo que alguien debe pasa al saludo.
      const rifa = select.rifa(personaId); if (rifa && rifa.reciente && (rifa.numero || rifa.sorteo)) return { tipo: 'rifa', rifa };
      if (personaId) {
        const cuenta = select.cuentaDe(personaId);
        if (cuenta.length) return { tipo: 'debes', cuenta, monto: cuenta.reduce((t, x) => t + x.saldo, 0), primada: cuenta.length === 1 ? cuenta[0].primada : null };
        const mias = select.deudasPendientes().filter(x => x.primada.organizadorPrincipalId === personaId);
        if (mias.length) return { tipo: 'teDeben', monto: mias.reduce((t, x) => t + x.saldo, 0), personas: new Set(mias.flatMap(x => x.deudores.map(d => d.personaId))).size, primada: mias.length === 1 ? mias[0].primada : null, primadas: mias.map(x => x.primada) };
      }
      // Entregar va antes que el recap (28 dic 2026): el recap tapaba el último paso de quien organizó.
      const ult = select.ultima(), ent = ult && personaId && ult.organizadorPrincipalId === personaId ? select.entregaDe(ult) : null;   // solo la última: de las viejas no se avisa
      if (ent && !ent.hecha) return { tipo: 'entrega', monto: ent.monto, primada: ult };
      const anio = select.recapDeHoy(), recap = { tipo: 'recap', anio }; if (anio && String(recapVisto || '') !== anio) return recap;
      const prox = select.proxima();
      // Ya visto, el recap sigue en el inicio toda la temporada (Juan, 22 dic 2026: escondido parecía que faltaba); cede cuando la próxima ya tiene día y pregunta quién va.
      if (anio && !(prox && personaId && select.preguntaVas(prox))) return recap;
      if (prox) return { tipo: 'proxima', primada: prox };
      return ult ? { tipo: 'ultima', primada: ult } : null;
    },
    // Primadas agrupadas por AÑO → (dentro) por MES, más reciente arriba. Para el historial del selector
    // y del gear. → [{ anio, primadas:[…desc por mes, desempate fecha desc] }, …]
    primadasPorAnio() {
      const grupos = {};
      state.primadas.forEach(p => {
        const anio = select.anioContable(p) || '—';
        (grupos[anio] = grupos[anio] || []).push(p);
      });
      const desc = (a, b) => (a < b ? 1 : a > b ? -1 : 0);
      return Object.keys(grupos).sort(desc).map(anio => ({
        anio,
        primadas: grupos[anio].slice().sort((a, b) =>
          a.mesContable !== b.mesContable ? desc(a.mesContable, b.mesContable) : desc(a.fecha, b.fecha)),
      }));
    },

    // Años (mesContable) que tienen al menos una primada CERRADA, ascendente. Cada uno muestra sus estadísticas. Vacío si no hay cerradas.
    aniosEstadisticas() {
      const set = {};
      (state ? state.primadas : []).forEach(p => { if (p.estado === 'cerrada') { const a = select.anioContable(p); if (a) set[a] = true; } });
      return Object.keys(set).sort();
    },
    // ESTADÍSTICAS ANUALES (derivado puro, sin estado nuevo). Agrega SOLO primadas CERRADAS (firmes; las
    // abiertas son provisionales) de un AÑO (mesContable); sin `anio` = todas. Datos más dicientes del evento:
    // GANANCIA del año (héroe) + promedio, asistencia promedio, producto estrella (más vendido / más rentable) y
    // consumidor estrella. (Sin "Recaudado": Σ cover+consumos incluye el reembolso de productos → engaña; la cifra
    // que cuenta es la Ganancia.) Producto se agrega por NOMBRE (el mismo suma parejo). Vacío seguro si no hay cerradas.
    // QUIÉN PUSO LA CASA: los organizadores y, además, quien da nombre a la primada ("Ana + Caro" con Ana de asistente:
    // volverla organizadora le quitaría el cover). Solo si el nombre señala a UNA persona de las que fueron.
    casaDe(p) {
      const norm = t => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();
      const ids = (p.asistencias || []).filter(a => a.rol === 'principal').concat((p.asistencias || []).filter(a => a.rol === 'organizador')).map(a => a.personaId);
      norm(p.nombre).replace(/^primada\s+(de\s+)?/, '').split(/\s*[+&,]\s*|\s+y\s+/).filter(Boolean).forEach(t => {
        const son = (p.asistencias || []).filter(a => { const n = norm((select.persona(a.personaId) || {}).nombre); return n === t || n.split(/\s+/)[0] === t; });
        if (son.length === 1 && !ids.includes(son[0].personaId)) ids.push(son[0].personaId);
      });
      return ids.filter(id => select.persona(id));
    },
    // EL RECAP del año (dic 2026): quiénes se juntaron, no quién gastó más. null con menos de dos primadas (no hay qué contar).
    recap(anio, personaId) {
      const cuando = p => String(p.fecha || p.mesContable), esta = id => !!select.persona(id);
      const ps = (state ? state.primadas : []).filter(p => select.anioContable(p) === String(anio) && !select.porVenir(p) && (p.asistencias || []).length)
        .sort((a, b) => cuando(a).localeCompare(cuando(b)));
      if (ps.length < 2) return null;
      const gente = [];
      const veces = ps.map(p => {
        const personas = p.asistencias.map(a => a.personaId).filter(esta), nuevos = personas.filter(id => !gente.includes(id));
        gente.push(...nuevos);
        return { id: p.id, mes: p.mesContable, casa: select.casaDe(p), personas, nuevos };
      });
      const viene = state.primadas.filter(p => select.porVenir(p) && String(p.mesContable) > String(anio)).sort((a, b) => cuando(a).localeCompare(cuando(b)))[0];
      const mias = veces.filter(v => v.personas.includes(personaId)); let yo = null;
      if (mias.length) {
        const con = {}; mias.forEach(v => v.personas.forEach(id => { if (id !== personaId) con[id] = (con[id] || 0) + 1; }));
        const max = Math.max(0, ...Object.values(con)), mas = Object.keys(con).filter(id => con[id] === max);
        yo = { id: personaId, veces: mias.length, primera: mias[0], con: Object.keys(con), mas: max > 1 && mas.length <= 2 ? mas : [], masVeces: max,
          grande: veces.every(v => v === mias[0] || v.personas.length < mias[0].personas.length) };
      }
      return { anio: String(anio), veces, gente, yo, ganancia: ps.reduce((t, p) => t + select.ganancia(p), 0),
        proxima: viene ? { mes: viene.mesContable, fecha: viene.fecha || '', casa: select.casaDe(viene) } : null };
    },
    // Listo = todas las del año ya pasaron (en cobro o cerradas). No espera a que alguien cierre la cuenta: casi nunca se hace.
    recapListo(anio) {
      const ps = (state ? state.primadas : []).filter(p => select.anioContable(p) === String(anio));
      return ps.every(p => select.enCobro(p)) && !!select.recap(anio);
    },
    // El año que toca mostrar HOY: en diciembre el que termina (si ya hubo primada ese mes) y en enero el que pasó.
    recapDeHoy(hoy) {
      const [y, m] = String(hoy || Util.diaDeFiesta()).split('-').map(Number);
      // En enero se va el día de la primera primada del año nuevo: esa ya es la noticia.
      const empezo = m === 1 && state.primadas.some(p => select.anioContable(p) === String(y) && (p.fecha ? p.fecha <= String(hoy || Util.diaDeFiesta()) : (p.consumos || []).length));
      const anio = m === 12 && state.primadas.some(p => p.mesContable === y + '-12') ? String(y) : m === 1 && !empezo ? String(y - 1) : null;
      return anio && select.recapListo(anio) ? anio : null;
    },
    // Para volver a verlo cuando quieras: los años que ya terminaron y, en temporada, el que termina.
    recapGuardado(anio) { return (String(anio) < Util.diaDeFiesta().slice(0, 4) || select.recapDeHoy() === String(anio)) && select.recapListo(anio); },
    // Lo que las estadísticas de ese año NO cuentan todavía: ya pasó (está en cobro) y nadie cerró la cuenta.
    sinCerrar(anio) {
      return (state ? state.primadas : []).filter(p => p.estado !== 'cerrada' && select.enCobro(p)
        && select.ganancia(p) > 0 && select.anioContable(p) === String(anio))
        .sort((a, b) => String(b.fecha || b.mesContable).localeCompare(String(a.fecha || a.mesContable)));
    },
    estadisticas(anio) {
      let cerradas = (state ? state.primadas : []).filter(p => p.estado === 'cerrada');
      if (anio != null && anio !== '') cerradas = cerradas.filter(p => select.anioContable(p) === String(anio));
      const n = cerradas.length;
      const ganancia = cerradas.reduce((s, p) => s + select.ganancia(p), 0);
      const totalAsis = cerradas.reduce((s, p) => s + (p.asistencias || []).length, 0);
      // Producto estrella: acumula unidades y margen por NOMBRE de producto a lo largo de las cerradas.
      const porProd = {};
      cerradas.forEach(p => (p.productos || []).forEach(prod => {
        const u = unidadesVendidas(p, prod);
        if (u <= 0) return;
        const key = prod.nombre || prod.id;
        const r = porProd[key] || (porProd[key] = { nombre: prod.nombre || prod.id, emoji: prod.emoji || '', unidades: 0, margen: 0, primadas: 0 });
        r.unidades += u;
        r.margen += select.margenProducto(prod) * u;
        r.primadas += 1;   // nº de primadas donde se CONSUMIÓ → denominador del promedio por primada (planear la compra)
        if (!r.emoji && prod.emoji) r.emoji = prod.emoji;
      }));
      // promedioPorPrimada = cuántas unidades se consumen en una primada típica (las que lo tuvieron). Sirve para
      // saber CUÁNTO COMPRAR: "≈50 cervezas por primada". Redondeado (piso de claridad, sin decimales).
      const prods = Object.keys(porProd).map(k => {
        const r = porProd[k];
        r.promedioPorPrimada = r.primadas ? Math.round(r.unidades / r.primadas) : 0;
        return r;
      });
      const masVendido = prods.slice().sort((a, b) => b.unidades - a.unidades)[0] || null;
      const masRentable = prods.slice().sort((a, b) => b.margen - a.margen)[0] || null;
      // Por persona, a lo largo de las cerradas: consumo total + nº de asistencias. De aquí salen el PROMEDIO de
      // consumo por persona y el RECONOCIMIENTO (celebrar a los más activos de la familia): quién consumió más y
      // quién asistió a más primadas. (Antes se quitó el nombrar; se recupera a pedido del PM para reconocer.)
      const porPersona = {};
      let sumaConsumo = 0;
      cerradas.forEach(p => (p.asistencias || []).forEach(a => {
        const c = select.consumoDe(p, a);
        sumaConsumo += c;
        const r = porPersona[a.personaId] || (porPersona[a.personaId] = { consumo: 0, asistencias: 0 });
        r.consumo += c; r.asistencias += 1;
      }));
      const consumoPorPersona = totalAsis ? Math.round(sumaConsumo / totalAsis) : 0;
      // Reparto: lo que recibe en promedio CADA AHORRADOR por primada (parteIgual promediado sobre las cerradas).
      // Es el número que más le importa a un ahorrador en una natillera.
      const repartoPorAhorrador = n ? Math.round(cerradas.reduce((s, p) => s + select.parteIgual(p), 0) / n) : 0;
      const nombreDe = pid => { const per = select.persona(pid); return per ? per.nombre : '—'; };
      const ordenAlfa = (a, b) => a.localeCompare(b);
      // "Quien más consumió": el consumo es CONTINUO ($) → casi siempre hay un ganador claro; los empates exactos
      // (rarísimos) se COMPARTEN, alfabético. La vista decide cuántos nombres muestra.
      const masConsumio = (() => {
        const pares = Object.keys(porPersona).map(pid => ({ pid, v: porPersona[pid].consumo })).filter(x => x.v > 0);
        if (!pares.length) return null;
        const max = pares.reduce((m, x) => (x.v > m ? x.v : m), 0);
        return { nombres: pares.filter(x => x.v === max).map(x => nombreDe(x.pid)).sort(ordenAlfa), valor: max };
      })();
      // NÚCLEO FIEL: quiénes fueron a TODAS las cerradas (asistencias === n). Reemplaza a "quien más asistió":
      // la asistencia está ACOTADA por arriba (techo = n) y CONCENTRADA → el máximo lo compartían casi todos y no
      // informaba. El núcleo fiel es un CONJUNTO con sentido (los 100% leales). Solo con ≥2 primadas ("fiel" = no
      // faltar a VARIAS). La vista nombra si son pocos (≤3); si son muchos, muestra "N personas".
      let nucleoFiel = null;
      if (n >= 2) {
        const fieles = Object.keys(porPersona).filter(pid => porPersona[pid].asistencias === n).map(nombreDe).sort(ordenAlfa);
        if (fieles.length) nucleoFiel = { nombres: fieles, total: fieles.length };
      }
      return {
        anio: (anio != null && anio !== '') ? String(anio) : null,
        nPrimadas: n,
        ganancia,
        gananciaPromedio: n ? Math.round(ganancia / n) : 0,
        asistentesPromedio: n ? Math.round(totalAsis / n) : 0,
        masVendido, masRentable, consumoPorPersona, repartoPorAhorrador, masConsumio, nucleoFiel,
      };
    },
  };

  /* ---------- Acciones (único punto que muta; hacen cumplir invariantes) ---------- */
  function sellarCierre(p) { if (!p.coverPropio) p.cover = { ...state.settings.cover }; p.estado = 'cerrada'; }
  const actions = {
    // ----- personas -----
    addPersona({ nombre, estado, breB } = {}) {
      const per = { id: Util.uid('per'), nombre: String(nombre || 'Persona').slice(0, 40), estado: normEstado(estado), breB: (breB != null && breB !== '') ? String(breB) : null, oculta: false };
      state.personas.push(per); commit({ kind: 'persona', id: per.id }); return per.id;
    },
    // INVARIANTE #1 (inmutabilidad histórica): solo cambia el estado VIGENTE; NUNCA toca estadoEnEseMomento de asistencias.
    setEstadoPersona(personaId, estado) { const per = select.persona(personaId); if (!per) return; per.estado = normEstado(estado); commit({ kind: 'persona', id: personaId }); },
    // Ya no participa: sale de las listas para elegir gente. No borra nada: sus primadas y el recap quedan igual.
    setOculta(personaId, oculta) { const per = select.persona(personaId); if (!per || !!per.oculta === !!oculta) return; per.oculta = !!oculta; commit({ kind: 'persona', id: personaId }); },
    // El nombre vive en UN lugar, el directorio. Lo único que lo copia es el título de cada primada ("Maritoria + Juanes"):
    // al cambiar a la persona, sus títulos la siguen. Un título inventado ("Las Arbeláez & Los Mellos") no se toca.
    renombrarPersona(personaId, nombre) {
      const per = select.persona(personaId), nuevo = String(nombre || '').trim().slice(0, 40); if (!per || !nuevo || nuevo === per.nombre) return;
      const k = x => String(x || '').trim().replace(/\s+/g, ' ').toLowerCase(), antes = new Set([k(per.nombre), k(select.nombreDistinto(personaId))]);
      per.nombre = nuevo; commitQuiet({ kind: 'persona', id: personaId });
      const cambiar = (t, x) => { const m = /^(primada\s+(?:de\s+)?)?([\s\S]*)$/i.exec(t); return (m[1] || '') + m[2].split(/(\s*[+&,]\s*|\s+y\s+)/).map(q => antes.has(k(q)) ? x : q).join(''); };
      state.primadas.forEach(p => {
        const largo = cambiar(p.nombre, select.nombreDistinto(personaId)), t = largo.length <= 40 ? largo : cambiar(p.nombre, nuevo.split(/\s+/)[0]);
        if (t !== p.nombre && t.length <= 40) { p.nombre = t; commitQuiet({ kind: 'primada', id: p.id }); }
      });
    },
    // La llave se persiste por su PROPIO canal ({kind:'llave'} → RPC set_llave_persona), no con el upsert de la
    // persona: el directorio es UPDATE solo-admin (RLS), y la llave la puede cargar cualquiera con sesión.
    setBreBPersona(personaId, breB) { const per = select.persona(personaId); if (!per) return; per.breB = (breB != null && String(breB).trim() !== '') ? String(breB).trim() : null; commitQuiet({ kind: 'llave', id: personaId }); },

    // ----- settings -----
    // Cover VIGENTE: solo guarda el valor (settings) + re-render. NO toca primadas: las ABIERTAS derivan
    // del cover vigente en vivo (ver coverDe) → sus totales se actualizan al instante y SIN depender de
    // re-sellar/persistir cada primada. Las CERRADAS ya tienen su snapshot congelado. commit (no
    // commitQuiet) para que la Vista re-renderice los totales.
    // opts.quiet: edición EN VIVO (evento `input`) → guarda el modelo + upsert DEBOUNCED, SIN re-render. En
    // Ajustes no hay total in-place que dependa del cover, así que no hace falta re-renderizar por tecla (los
    // totales del detalle se refrescan al cerrar Ajustes). Esto BLINDA contra el `change` perdido en Android:
    // el valor queda guardado aunque el blur nunca dispare. Sin quiet (change/blur): commit normal (re-render).
    // Una cuenta que YA se está cobrando no cambia de precio: antes de tocar el vigente, conserva el que tenía.
    setCover({ ahorrador, invitado } = {}, opts = {}) {
      const nuevo = { ahorrador: ahorrador != null ? Util.precio(ahorrador) : state.settings.cover.ahorrador, invitado: invitado != null ? Util.precio(invitado) : state.settings.cover.invitado };
      const cambia = nuevo.ahorrador !== state.settings.cover.ahorrador || nuevo.invitado !== state.settings.cover.invitado;
      if (cambia) state.primadas.forEach(p => {
        // La misma regla que decide si se cobra: con otra, una primada sin día subía de precio ya en cobro.
        if (p.estado === 'cerrada' || p.coverPropio || !select.enCobro(p)) return;
        p.cover = { ...state.settings.cover }; p.coverPropio = true;
        pushUpsert({ kind: 'primada', id: p.id });
      });
      if (ahorrador != null) state.settings.cover.ahorrador = nuevo.ahorrador;
      if (invitado != null) state.settings.cover.invitado = nuevo.invitado;
      if (opts.quiet) commitQuiet({ kind: 'settings' });   // input en vivo: modelo + upsert debounced, sin re-render
      else commit({ kind: 'settings' });
    },
    upsertDefaultProducto(prod) {
      const np = normProducts([prod])[0];
      const i = state.settings.defaultProducts.findIndex(p => p.id === np.id);
      if (i >= 0) state.settings.defaultProducts[i] = np; else state.settings.defaultProducts.push(np);
      commit({ kind: 'settings' });
    },
    removeDefaultProducto(id) { state.settings.defaultProducts = state.settings.defaultProducts.filter(p => p.id !== id); commit({ kind: 'settings' }); },

    // ----- ciclo de primada -----
    createPrimada({ fecha, mesContable, organizadores, principalId, nombre, productos, asistentes } = {}) {
      organizadores = Array.isArray(organizadores) ? organizadores.slice() : [];
      if (principalId && !organizadores.includes(principalId)) organizadores.unshift(principalId);
      // INV#2 (dic 2026): el anfitrión PUEDE ser invitado — solo recibe pagos; el reparto sigue siendo de ahorradores.
      let principalPer = null;
      if (principalId) {
        principalPer = select.persona(principalId);
        if (!principalPer) throw new Error('createPrimada: el organizador principal no existe');
      }
      const f = fechaOpcional(fecha);                // día OPCIONAL: si no viene fecha completa → SIN día ('')
      // productos: si el wizard pasa un set propio (editado/desde cero) se usa ese (snapshot del evento);
      // si no, se copia el catálogo por defecto. En ambos casos aportadoPor por defecto = principal.
      const baseProductos = (Array.isArray(productos) && productos.length) ? productos : state.settings.defaultProducts;
      const productos_ = normProducts(baseProductos).map(x => ({ ...x, aportadoPor: x.aportadoPor || principalId || null }));
      // Emoji ÚNICO por primada (wizard): ningún par de productos puede compartir un emoji real.
      productos_.forEach((pr, i) => { if (!emojiReal(pr.emoji)) pr.emoji = emojiPara(pr.nombre, productos_.filter((_, j) => j !== i).map(x => x.emoji)); });
      const vistos = {};
      productos_.forEach(pr => { const em = emojiReal(pr.emoji); if (em) { if (vistos[em]) throw new Error('Dos productos tienen el emoji ' + em + ' — usá uno distinto'); vistos[em] = true; } });
      const asistencias = organizadores.map(pid => {
        const per = select.persona(pid);
        return {
          personaId: pid,
          estadoEnEseMomento: per ? normEstado(per.estado) : 'ahorrador',
          rol: pid === principalId ? 'principal' : 'organizador',
          coverExonerado: false,
          pagado: false, aviso: null,
        };
      });
      // "Como {primada anterior}": entran de una los asistentes marcados (rol asistente, estado VIGENTE como
      // snapshot). Un solo commit: crear + 11 addAsistencia eran 12 escrituras de la misma fila.
      (Array.isArray(asistentes) ? asistentes : []).forEach(pid => {
        if (organizadores.includes(pid) || asistencias.some(a => a.personaId === pid)) return;
        const per = select.persona(pid); if (!per) return;
        asistencias.push({ personaId: pid, estadoEnEseMomento: normEstado(per.estado), rol: 'asistente', coverExonerado: false, pagado: false, aviso: null });
      });
      const prm = {
        id: Util.uid('prm'),
        nombre: (nombre && String(nombre).trim()) ? String(nombre).slice(0, 40) : select.nombreSugerido(organizadores),
        fecha: f,
        mesContable: mesAncla({ mesContable, fecha: f }),   // mes explícito (puede diferir de la fecha) o derivado
        organizadorPrincipalId: principalId || null,
        pago: { breB: principalPer ? principalPer.breB : null },
        cover: { ...state.settings.cover },        // SNAPSHOT del cover vigente
        coverPropio: false,                        // v7: cover propio OFF (usa el vigente como cualquier primada nueva)
        noVan: [],
        hora: null, conLugar: false,
        entrega: null,
        productos: productos_, asistencias, consumos: [],
        estado: 'abierta',
      };
      state.primadas.unshift(prm);
      state.activePrimadaId = prm.id;
      commit({ kind: 'primada', id: prm.id }); return prm.id;
    },
    // activePrimadaId es LOCAL por dispositivo → no se sincroniza; solo se espeja local.
    seleccionarPrimada(id) { if (findPrimada(id)) { state.activePrimadaId = id; commit({ local: true }); } },
    renombrarPrimada(id, nombre) { const p = findPrimada(id); if (!p) return; p.nombre = String(nombre || p.nombre).slice(0, 40); commitQuiet({ kind: 'primada', id }); },
    setFecha(id, fecha) { const p = findPrimada(id); if (!p) return; p.fecha = fechaOpcional(fecha); commitQuiet({ kind: 'primada', id }); },
    // Editar el MES de la primada (mesContable, el ancla). Si tiene día, lo MUEVE al nuevo mes; si no, queda sin día.
    setMesContable(id, mes) {
      const p = findPrimada(id); if (!p) return;
      if (!/^\d{4}-\d{2}$/.test(String(mes))) return;
      p.mesContable = mes;
      const d = diaDeFecha(p.fecha);
      p.fecha = d ? fechaOpcional(mes + '-' + String(d).padStart(2, '0')) : '';
      commitQuiet({ kind: 'primada', id });
    },
    // Editar el DÍA (opcional) dentro del mes de la primada. Vacío = SIN día (''). Un día que no existe no se guarda (false).
    setDiaPrimada(id, dia) {
      const p = findPrimada(id); if (!p) return false;
      const mes = mesPrefijo(p.mesContable); if (!mes) return false;
      const f = dia === '' || dia == null ? '' : Util.fechaDe(mes, dia);
      if (f === null) return false;   // un día que no existe NO borra el que había
      p.fecha = f;
      commitQuiet({ kind: 'primada', id }); return true;
    },
    setHora(id, hora) { const p = findPrimada(id); if (!p) return; p.hora = normHora(hora); commitQuiet({ kind: 'primada', id }); },
    // La dirección va en su propia tabla (solo la lee quien entró y la base la borra al otro día). En la primada queda solo si HAY.
    setDireccion(id, txt) {
      const p = findPrimada(id); if (!p || !sirveLugar(p)) return;
      const d = String(txt || '').replace(/\s+/g, ' ').trim().slice(0, 200);
      if (d) state.lugares[id] = d; else delete state.lugares[id];
      if (p.conLugar !== !!d) { p.conLugar = !!d; commitQuiet({ kind: 'primada', id }); }
      commitQuiet({ kind: 'lugar', id });
    },
    // Al CERRAR se SELLA el cover vigente en el snapshot (historia congelada): de ahí en más coverDe usa
    // primada.cover, ya no settings. Antes de cerrar, una abierta deriva del cover vigente (ver coverDe).
    cerrarPrimada(id) { const p = findPrimada(id); if (!p) return; sellarCierre(p); commit({ kind: 'primada', id }); },
    // Reabrir conserva el cover con que se cerró (si no, tomaba el de hoy y al cerrar de nuevo se perdía el original).
    reabrirPrimada(id) { const p = findPrimada(id); if (!p) return; if (p.estado === 'cerrada') p.coverPropio = true; p.estado = 'abierta'; commit({ kind: 'primada', id }); },
    borrarPrimada(id) {
      const vistos = ((findPrimada(id) || {}).consumos || []).length;   // si al llegar hay más, otro celular siguió apuntando: no se borra
      state.primadas = state.primadas.filter(p => p.id !== id); delete state.lugares[id];
      if (state.activePrimadaId === id) state.activePrimadaId = state.primadas[0] ? state.primadas[0].id : null;
      commit({ kind: 'primada', id, op: 'delete', vistos });
    },

    // ----- productos de la primada (INVARIANTE #4: bloqueado si cerrada) -----
    addProducto(primadaId, prod) {
      const p = findPrimada(primadaId); if (!p || p.estado === 'cerrada') return;
      const np = normProducts([prod])[0]; if (!np.aportadoPor) np.aportadoPor = p.organizadorPrincipalId || null;
      if (!emojiReal(np.emoji)) np.emoji = emojiPara(np.nombre, p.productos.map(x => x.emoji));
      // Emoji ÚNICO por primada: el chip de consumo se distingue por el emoji → no se permite repetir.
      const dup = productoConEmoji(p, np.emoji, np.id);
      if (dup) throw new Error('El emoji ' + np.emoji + ' ya lo usa "' + dup.nombre + '" — elegí otro');
      p.productos.push(np);   // v6: sin items que inicializar; las cantidades viven en consumos[]
      commit({ kind: 'primada', id: primadaId });
      return np.id;           // el alta desde la ficha de una persona apunta enseguida a ese producto
    },
    // Llave Bre-B de ESTA primada (snapshot `pago.breB`, la que el informe usa primero). Se pide al enviar la
    // cuenta si falta. Se guarda en la PRIMADA y no en la persona: el directorio solo lo edita el admin (RLS),
    // mientras que la primada la puede escribir cualquier autenticado. Se acepta también con la cuenta CERRADA
    // (es para cobrar, y los pagos siguen después de cerrar — INV#4).
    setLlavePrimada(primadaId, breB) {
      const p = findPrimada(primadaId); if (!p) return;
      const v = String(breB == null ? '' : breB).trim();
      p.pago = Object.assign({}, p.pago, { breB: v || null });
      commit({ kind: 'primada', id: primadaId });
    },
    setPreciosProducto(primadaId, prodId, { costoNeto, precioVenta } = {}) {
      const p = findPrimada(primadaId); if (!p || p.estado === 'cerrada') return;
      const prod = p.productos.find(x => x.id === prodId); if (!prod) return;
      if (costoNeto != null) prod.costoNeto = Util.precio(costoNeto);
      if (precioVenta != null) prod.precioVenta = Util.precio(precioVenta);
      commitQuiet({ kind: 'primada', id: primadaId });   // edición de texto en vivo (precio): no re-render
    },
    // Renombrar / cambiar emoji de un producto SIN borrarlo. Solo toca el snapshot de ESA primada (no los
    // defaults ni otras primadas). Los consumos referencian el `id`, NO el nombre → no se rompen. Nombre vacío
    // = se conserva el anterior. commitQuiet (edición de texto en vivo: no re-render, no pierde foco).
    setIdProducto(primadaId, prodId, { nombre, emoji } = {}) {
      const p = findPrimada(primadaId); if (!p || p.estado === 'cerrada') return;
      const prod = p.productos.find(x => x.id === prodId); if (!prod) return;
      if (nombre != null) { const n = Util.titleCase(String(nombre).slice(0, 40)); if (n) prod.nombre = n; }   // regla Title Case
      if (emoji != null) {
        const em = emojiReal(String(emoji).slice(0, 4)) || emojiPara(prod.nombre, p.productos.filter(x => x.id !== prodId).map(x => x.emoji));   // borrarlo = que la app lo sugiera
        const dup = productoConEmoji(p, em, prodId);   // emoji ÚNICO por primada (excluye este producto)
        if (dup) throw new Error('El emoji ' + em + ' ya lo usa "' + dup.nombre + '" — elegí otro');
        prod.emoji = em; prod.emojiManual = true;
      }
      commitQuiet({ kind: 'primada', id: primadaId });
    },
    setAportadoPor(primadaId, prodId, personaId) {
      const p = findPrimada(primadaId); if (!p || p.estado === 'cerrada') return;
      const prod = p.productos.find(x => x.id === prodId); if (!prod) return;
      prod.aportadoPor = personaId || null; commit({ kind: 'primada', id: primadaId });
    },
    removeProducto(primadaId, prodId) {
      const p = findPrimada(primadaId); if (!p || p.estado === 'cerrada') return;
      p.productos = p.productos.filter(x => x.id !== prodId);
      p.consumos = (p.consumos || []).filter(c => c.productoId !== prodId);   // v6: borra sus consumos (no huérfanos)
      commit({ kind: 'primada', id: primadaId });
      commit({ kind: 'consumo', op: 'delete-prod', primadaId, prodId });       // limpieza remota de las filas
    },

    // ----- asistencias (INVARIANTE #4: bloqueado si cerrada) -----
    addAsistencia(primadaId, personaId) {
      const p = findPrimada(primadaId); if (!p || p.estado === 'cerrada') return;
      if (p.asistencias.some(a => a.personaId === personaId)) return;
      const per = select.persona(personaId); if (!per) return;
      p.asistencias.push({ personaId, estadoEnEseMomento: normEstado(per.estado), rol: 'asistente', coverExonerado: false, pagado: false, aviso: null });
      p.noVan = (p.noVan || []).filter(x => x.personaId !== personaId);
      commit({ kind: 'primada', id: primadaId });
    },
    // "Voy" / "No voy" a una que todavía no llega. Decir que sí ES ser asistente (la lista ya queda armada). false = no se
    // puede: quien organiza o ya pagó no se quita solo. Devuelve true si quedó respondido.
    responderAsistencia(primadaId, personaId, va) {
      const p = findPrimada(primadaId); if (!p || !select.preguntaVas(p) || !select.persona(personaId)) return false;
      if (va) { actions.addAsistencia(primadaId, personaId); return true; }
      const a = p.asistencias.find(x => x.personaId === personaId);
      if (a && (a.rol !== 'asistente' || a.pagado)) return false;
      p.asistencias = p.asistencias.filter(x => x.personaId !== personaId);
      if (!(p.noVan || []).some(x => x.personaId === personaId)) p.noVan = (p.noVan || []).concat({ personaId });
      commit({ kind: 'primada', id: primadaId });
      return true;
    },
    removeAsistencia(primadaId, personaId) {
      const p = findPrimada(primadaId); if (!p || p.estado === 'cerrada') return;
      p.asistencias = p.asistencias.filter(a => a.personaId !== personaId);
      p.consumos = (p.consumos || []).filter(c => c.personaId !== personaId);   // v6: borra sus consumos
      if (p.organizadorPrincipalId === personaId) { p.organizadorPrincipalId = null; p.pago = { breB: null }; }
      commit({ kind: 'primada', id: primadaId });
      commit({ kind: 'consumo', op: 'delete-persona', primadaId, personaId });   // limpieza remota
    },
    setRol(primadaId, personaId, rol) {
      const p = findPrimada(primadaId); if (!p || p.estado === 'cerrada') return;
      const a = p.asistencias.find(x => x.personaId === personaId); if (!a) return;
      if (rol === 'principal') {
        // INV#2 (dic 2026): el anfitrión puede ser invitado (recibe pagos, NO entra al reparto).
        p.asistencias.forEach(x => { if (x.rol === 'principal') x.rol = 'organizador'; });   // INVARIANTE #3: único principal
        // Lo que había frontado el anfitrión anterior pasa al nuevo (si no, su reembolso quedaba en $0).
        const prev = p.organizadorPrincipalId;
        if (prev && prev !== personaId) (p.productos || []).forEach(pr => { if (pr.aportadoPor === prev) pr.aportadoPor = personaId; });
        a.rol = 'principal';
        p.organizadorPrincipalId = personaId;
        const per = select.persona(personaId); p.pago = { breB: per ? per.breB : null };
      } else {
        a.rol = normRol(rol);
        if (p.organizadorPrincipalId === personaId) { p.organizadorPrincipalId = null; p.pago = { breB: null }; }
      }
      commit({ kind: 'primada', id: primadaId });
    },
    toggleCoverExonerado(primadaId, personaId) {
      const p = findPrimada(primadaId); if (!p || p.estado === 'cerrada') return;
      const a = p.asistencias.find(x => x.personaId === personaId); if (!a) return;
      a.coverExonerado = !a.coverExonerado; commit({ kind: 'primada', id: primadaId });
    },
    // REGISTRO HISTÓRICO (v7) — cover PROPIO de la primada (lo que se cobraba EN SU MOMENTO, distinto del vigente).
    // Al ajustarlo, `coverPropio=true` → coverDe usa este snapshot aunque esté abierta; cerrarPrimada NO lo pisa.
    // opts.quiet: edición EN VIVO (evento `input`) → muta el modelo + upsert DEBOUNCED, SIN re-render (el header
    // de arriba se refresca quirúrgico desde la Vista, sin reconstruir el overlay → no pierde foco ni suelta teclas
    // en Android). Sin quiet (evento `change`/blur): commit normal → re-render estructural completo. En AMBOS casos
    // `coverPropio=true` deja el modelo correcto AUNQUE el `change` nunca llegue a dispararse en el dispositivo.
    setCoverPrimada(primadaId, { ahorrador, invitado } = {}, opts = {}) {
      const p = findPrimada(primadaId); if (!p || p.estado === 'cerrada') return;
      const c = normCover(p.coverPropio ? p.cover : state.settings.cover);   // sin cover propio rige el vigente: tocar uno no cambia el otro
      if (ahorrador != null) c.ahorrador = Util.precio(ahorrador);
      if (invitado != null) c.invitado = Util.precio(invitado);
      p.cover = c;
      p.coverPropio = true;   // ajustar el cover histórico LO FIJA (vale aunque sea 0; el usuario lo está registrando)
      if (opts.quiet) commitQuiet({ kind: 'primada', id: primadaId });   // input en vivo: modelo + upsert debounced, sin re-render
      else commit({ kind: 'primada', id: primadaId });                    // change/blur: re-render estructural completo
    },
    // REGISTRO HISTÓRICO (v7) — corrige el estadoEnEseMomento de UNA asistencia (cómo fue ESA persona en ESA
    // primada: p.ej. era invitada y hoy es ahorradora). Es una corrección DELIBERADA del snapshot histórico, NO
    // el cambio del estado vigente (eso es setEstadoPersona, que jamás toca snapshots — INVARIANTE #1). Respeta
    // INVARIANTE #2: el anfitrión (principal) debe ser ahorrador. NO toca el directorio: su estado de HOY no cambia.
    setEstadoEnEseMomento(primadaId, personaId, estado) {
      const p = findPrimada(primadaId); if (!p || p.estado === 'cerrada') return;
      const a = p.asistencias.find(x => x.personaId === personaId); if (!a) return;
      const e = normEstado(estado);
      a.estadoEnEseMomento = e; commit({ kind: 'primada', id: primadaId });
    },
    // v6: cada +1 = INSERT una fila de consumo (granular, evita el lost-update); cada −1 = DELETE la
    // fila MÁS RECIENTE de (persona, producto). El commit granular {kind:'consumo'} no upserta la primada.
    changeItem(primadaId, personaId, prodId, delta) {
      const p = findPrimada(primadaId); if (!p || p.estado === 'cerrada') return;
      if (!p.asistencias.some(x => x.personaId === personaId)) return;
      if (!Array.isArray(p.consumos)) p.consumos = [];
      const n = Math.trunc(Number(delta)) || 0;
      for (let k = 0; k < n; k++) {                 // +n: n filas nuevas (cada una granular)
        const c = { id: Util.uid('cns'), personaId, productoId: prodId, cantidad: 1, apuntadoPor: null, createdAt: nowIso(), mio: true };   // mio: de este celular; la nube pone quién
        p.consumos.push(c);
        commit({ kind: 'consumo', op: 'insert', id: c.id, primadaId });
      }
      for (let k = 0; k < -n; k++) {                 // −n: borra n filas más recientes de (persona, producto)
        let idx = -1;
        for (let i = p.consumos.length - 1; i >= 0; i--) { if (p.consumos[i].personaId === personaId && p.consumos[i].productoId === prodId) { idx = i; break; } }
        if (idx < 0) break;
        const id = p.consumos[idx].id; p.consumos.splice(idx, 1); commit({ kind: 'consumo', op: 'delete', id, primadaId });
      }
    },

    // Quita UN consumo puntual (desde "Lo último"). Devuelve si lo quitó.
    quitarConsumo(primadaId, id) {
      const p = findPrimada(primadaId); if (!p || p.estado === 'cerrada') return false;
      const i = (p.consumos || []).findIndex(c => c.id === id); if (i < 0) return false;
      p.consumos.splice(i, 1); commit({ kind: 'consumo', op: 'delete', id, primadaId }); return true;
    },

    // Una ronda: 1 unidad de `prodId` a cada persona. Mismo camino que +1 (una fila por consumo). Todo lo que no
    // corresponda —cuenta cerrada, producto ajeno, alguien que no asiste, repetidos— se ignora. Devuelve cuántas apuntó.
    apuntarRonda(primadaId, prodId, personaIds) {
      const p = findPrimada(primadaId); if (!p || p.estado === 'cerrada') return 0;
      if (!p.productos.some(x => x.id === prodId)) return 0;
      const ids = [...new Set(personaIds || [])].filter(pid => p.asistencias.some(a => a.personaId === pid));
      ids.forEach(pid => actions.changeItem(primadaId, pid, prodId, +1));
      return ids.length;
    },

    // ----- pago (BINARIO; INVARIANTE #4: permitido AUNQUE la primada esté cerrada: los pagos llegan
    //         después de cerrar la cuenta). El que paga marca su propio "pagado". -----
    // opts.aviso: lo está marcando la MISMA persona que debe → queda el día, para que quien cobra sepa cuál revisar.
    setPagado(primadaId, personaId, valor, opts) {
      const p = findPrimada(primadaId); if (!p) return;
      const a = p.asistencias.find(x => x.personaId === personaId); if (!a) return;
      const debia = select.informePrincipal(p).saldoPendiente > 0;
      a.pagado = !!valor; a.aviso = a.pagado && opts && opts.aviso ? Util.diaDeFiesta() : null;
      // El ÚLTIMO pago cierra la cuenta (Juan, 26 dic 2026), pero solo si ya está en cobro: en plena fiesta se sigue apuntando.
      // `reabrir`: deshacer ese mismo pago la deja como estaba.
      let paso = null;
      if (a.pagado && debia && p.estado === 'abierta' && !select.primadaIncompleta(p) && select.enCobro(p) && select.informePrincipal(p).saldoPendiente === 0) { sellarCierre(p); paso = 'cerrada'; }
      else if (!a.pagado && opts && opts.reabrir && p.estado === 'cerrada') { if (['ahorrador', 'invitado'].some(k => p.cover[k] !== state.settings.cover[k])) p.coverPropio = true; p.estado = 'abierta'; paso = 'reabierta'; }
      commit({ kind: 'primada', id: primadaId, auto: paso === 'cerrada' });
      return paso;
    },
    // La ganancia se le entregó al Tesorero (o se deshace). Guarda CUÁNTO: si la cuenta cambia después, vuelve a quedar pendiente.
    setEntrega(primadaId, valor) {
      const p = findPrimada(primadaId), e = p && select.entregaDe(p); if (!e) return false;
      p.entrega = valor ? { fecha: Util.diaDeFiesta(), monto: e.monto } : null;
      commit({ kind: 'primada', id: primadaId }); return true;
    },

    // ----- SYNC EN VIVO (Fase B): aplica cambios REMOTOS sin re-emitir (evita el eco) -----
    // applyRemoteConsumo: un INSERT/DELETE/UPDATE llegado por Postgres Changes. IDEMPOTENTE por id:
    // si el INSERT ya está (nuestro propio eco, o doble entrega) se ignora; un DELETE inexistente, igual.
    // Muta + notifica (render) + espeja local; NO hace pushUpsert (es de origen remoto).
    applyRemoteConsumo(primadaId, evt) {
      const p = findPrimada(primadaId); if (!p || !evt || (evt.consumo && !consumoOk(evt.consumo))) return;
      if (!Array.isArray(p.consumos)) p.consumos = [];
      let cambio = false;
      if (evt.op === 'INSERT' && evt.consumo) {
        if (!p.consumos.some(c => c.id === evt.consumo.id)) { p.consumos.push(evt.consumo); cambio = true; }
      } else if (evt.op === 'DELETE' && evt.id != null) {
        const i = p.consumos.findIndex(c => c.id === evt.id);
        if (i >= 0) { p.consumos.splice(i, 1); cambio = true; }
      } else if (evt.op === 'UPDATE' && evt.consumo) {
        const i = p.consumos.findIndex(c => c.id === evt.consumo.id);
        if (i >= 0) { p.consumos[i] = evt.consumo; cambio = true; }
      }
      if (cambio) { notify(true); mirrorLocal(); }
    },
    // replaceConsumos: SNAPSHOT de reconciliación (al (re)conectar el canal). Reemplaza la lista de
    // consumos de la primada con la verdad de la nube → recupera eventos perdidos durante una desconexión.
    replaceConsumos(primadaId, consumos) {
      const p = findPrimada(primadaId); if (!p) return;
      p.consumos = Array.isArray(consumos) ? consumos.filter(consumoOk) : [];
      notify(true); mirrorLocal();
    },

    // ----- infra -----
    // replaceState reemplaza TODO el estado (restore/import): notifica + espeja local. No intenta
    // un upsert masivo a Supabase (no hay un target único); la sincronización fina ocurre por acción.
    replaceState(raw) { state = migrate(raw); commit({ local: true }); },
  };

  const Store = { load, refrescar, olvidarLugares, subscribe, subscribeSync, syncState, flushQuiet, select, actions, defaultState, migrate };
  root.Store = Store;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { Store, defaultState, migrate, select, actions, normProducts };
  }
})(typeof window !== 'undefined' ? window : globalThis);
