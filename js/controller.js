/* ============================================================
   CONTROLADOR — Controller (eventos por delegación → Store.actions)
   PASO 2: cableado del tab Primadas + overlays Personas/Ajustes.
   No dibuja ni persiste; solo traduce eventos a acciones y re-renderiza.
   Flujo: evento → acción → commit (Store guarda+notifica) → render.
   ------------------------------------------------------------
   `ui` = estado EFÍMERO de navegación (tab/overlay). Vive aquí, NO en
   el Store: no es estado de dominio ni se persiste. La Vista lo recibe
   como segundo argumento y es pura sobre (estado de dominio + ui).
   ============================================================ */
(function (root) {
  'use strict';

  const Store = root.Store;
  const View  = root.View;
  const Auth  = root.Auth || null;
  const Util  = root.Util || {};
  const CONFIG = root.CONFIG || {};

  // Inicializa el estado del wizard "Nueva primada": principal vacío, sin co-organizadores,
  // productos = copia editable del catálogo por defecto, fecha = hoy, mes = mes de hoy.
  function nuevoWizard() {
    const prods = (CONFIG.defaultProducts || []).map(p => ({ emoji: p.emoji, nombre: p.nombre, costoNeto: p.costoNeto, precioVenta: p.precioVenta }));
    // Por defecto: mes ACTUAL, SIN día (el caso común — se programa el mes, el día se agrega después).
    const mes = Util.currentMonth ? Util.currentMonth() : (Util.mesDeFecha && Util.currentDate ? Util.mesDeFecha(Util.currentDate()) : '');
    return { paso: 1, principalId: '', coorg: [], productos: prods, fecha: '', mesContable: mes, invitar: [], candidatos: [] };
  }

  // Vuelca los inputs del paso actual del wizard al estado ui.wizard (antes de avanzar/crear).
  // El wizard es UI pura: no pasa por el Store, así que leemos el DOM directamente.
  function wzSync() {
    const w = ui.wizard; if (!w) return;
    if (w.paso === 2) {
      document.querySelectorAll('[data-wz]').forEach(el => {
        const i = Number(el.dataset.i), campo = el.dataset.wz; if (!w.productos[i]) return;
        w.productos[i][campo] = (campo === 'costoNeto' || campo === 'precioVenta') ? Util.precio(el.value) : el.value;
        // Captura el "manual" del emoji (data-auto '0') para que sobreviva al re-render.
        if (campo === 'emoji') w.productos[i].emojiManual = (el.dataset.auto === '0');
      });
    }
  }
  // Un solo producto abierto a la vez; el que quedó sin nombre se descarta.
  function abrirProd(w, x) { w.productos = w.productos.filter(y => y === x || (y.nombre || '').trim()); w.productos.forEach(y => { y.abierto = y === x; }); }

  // ui = estado EFÍMERO (no dominio, no se persiste):
  // - activaPid: personaId de la fila ACTIVA en el tab Consumos (Modelo 3, lista viva; UNA a la vez).
  //   Al activarse, sus productos salen inline como chips (apuntar en 1 tap) + el bloque de pago. null = ninguna.
  // - editPersonaId: personaId en EDICIÓN ENFOCADA dentro del tab Personas (drill-in detalle); null = lista
  // - nuevaPersona: form "Agregar persona" desplegado al pie del overlay Personas
  // - overlay 'add-asis': hoja simple para agregar asistentes del directorio
  // - configSub: sección abierta en Configurar (null = la lista) · configPid: persona, si configSub === 'persona'
  // - configProd: Set de filas-acordeón de PRODUCTO expandidas en Configurar (clon de Personas)
  // - balanceOpen: panel de Balance del detalle DESPLEGADO (null = default por estado: cerrada→abierto,
  //   abierta→colapsado; bool = el usuario lo fijó a mano con el chip "Balance ▲/▼"). Se resetea a null
  //   al entrar a una primada y al cerrar/reabrir (re-deriva del nuevo estado). Reemplaza al viejo ui.cara.
  // - asisOpen: sección Asistentes del detalle DESPLEGADA (acordeón SIMÉTRICO al Balance; null = default por
  //   estado: abierta→abierto para operar, cerrada→colapsado; bool = manual con el encabezado tocable). Al
  //   pagar al ÚLTIMO deudor (saldoPendiente >0→0) se colapsa Asistentes y se abre Balance. Se resetea con balanceOpen.
  // - view: VISTA actual (IA list→detalle) — 'home' (lista de primadas) | 'detalle' (operación de la activa).
  //   Reemplaza al viejo ui.tab. Cold-start y "volver" → 'home'; entrar a una primada → 'detalle' (+ pushState).
  // - authEstado: estado de la cuenta para el ícono de la topbar del home ('in'|'out'|'placeholder').
  const ui = { view: 'home', balanceOpen: null, asisOpen: null, gananciaOpen: null, recibos: new Set(), overlay: null, activaPid: null, wizard: null,
               authEstado: 'placeholder', editPersonaId: null, nuevaPersona: false,
               configSub: null, configPid: null, configProd: new Set(), pagarPid: null,
               ultFijo: null, ultNuevo: {}, apuntadores: {}, miUid: null, presentes: [],
               ajustesSec: new Set(), pagadoCon: {}, recap: null, recapTras: null, loginEstado: 'form', loginEmail: '', statsAnio: null,
               desdePrimadas: false, cuentaDesde: null, recapVisto: null };   // desdePrimadas: el detalle se abrió desde "Primadas" → vuelve ahí
  let sesionActiva = false;   // hay sesión Supabase (gate INVERTIDO: lectura sin sesión, escritura requiere login)
  let miEmail = null;         // email de la sesión (para presence "quién está apuntando")

  // Acciones que ESCRIBEN datos de dominio (gate invertido: sin sesión se abre el login en vez de mutar).
  // Lectura/navegación (tabs, selector, abrir tarjetas, colapsar Balance, Configurar, copiar llave,
  // open-pagar) NO están aquí: la app es usable en LECTURA con solo el link. seleccionar-primada es local.
  const WRITE_ACTS = new Set([
    'new-primada', 'wz-crear', 'recuperar-primada', 'cerrar-primada', 'reabrir-primada', 'borrar-primada',
    'add-asistencia', 'hacer-principal', 'ya-no-organiza', 'remove-asistencia', 'toggle-exonerado', 'item-plus', 'item-minus',
    'remove-producto', 'add-producto', 'marcar-pagado', 'set-no-pagado', 'toggle-pagado', 'add-persona', 'set-estado-persona', 'ocultar-persona',
    'set-estado-momento', 'borrar-mi-cuenta', 'add-asis-nuevo', 'guardar-llave-enviar', 'cuenta-pagado', 'cobrar-pagado', 'open-ronda', 'apuntar-ronda', 'quitar-consumo', 'rehacer-consumo', 'poner-cita', 'responder', 'guardar-mi-llave', 'toggle-entrega',
  ]);
  // Ventana corta tras un cambio de persona en el que la lista se movió: descarta consumos accidentales.
  let bloqueoConsumoHasta = 0;
  let pasoHace = 0, altaHace = 0;   // cuándo se cambió de paso al crear / se agregó a alguien: para el doble toque
  // DOBLE TOQUE QUE CAE EN OTRA COSA: si una hoja se cierra o cambia bajo el dedo, el segundo toque aterriza en el
  // control que quedó debajo (medido: marcaba el pago de otra persona, o la pasaba de ahorradora a invitada). Se
  // descarta un toque en el MISMO punto, a <350 ms, si el control ya es OTRO. Repetir sobre el mismo (+1 +1) pasa.
  let ultimoToque = { t: 0, x: 0, y: 0, k: '' };
  function toqueCaidoEnOtro(ev, b) {
    if (!ev.detail) return false;                       // teclado o programático: no hay dedo
    const u = ultimoToque, d = b.dataset, t = Date.now();
    const k = [d.act, d.pid, d.id, d.prod, d.sub, d.sec, d.estado, d.i, d.nom].join('|');
    const cae = t - u.t < 350 && Math.abs(ev.clientX - u.x) < 24 && Math.abs(ev.clientY - u.y) < 24 && k !== u.k;
    ultimoToque = { t, x: ev.clientX, y: ev.clientY, k: cae ? u.k : k };
    return cae;
  }
  let bloqueoPagoHasta = 0;   // ídem para los checks de pago, si la lista de cobro se movió
  // ?cuenta=<personaId> del link personal: se lee UNA vez al cargar y se aplica tras hidratar.
  let cuentaDelLink = null, llaveDelLink = null, recapDelLink = null, primadaDelLink = null;   // ?primada=<id>: la invitación a la próxima
  try { const q = new URLSearchParams(location.search); cuentaDelLink = q.get('cuenta'); llaveDelLink = q.get('llave'); primadaDelLink = q.get('primada'); recapDelLink = q.get('recap'); } catch (_) {}
  // Quién sos (personaId, '-' = "no estoy en la lista", null = sin responder). Lo guarda la CUENTA (Api.perfil); esto es la copia del
  // celular, para saludar sin señal. YO_DE = de qué cuenta es la copia: sin eso, viene de cuando se elegía por celular.
  const YO_KEY = 'laPrimada_yo';
  try { ui.yo = localStorage.getItem(YO_KEY) || null; } catch (_) { ui.yo = null; }
  // Qué recap ya se vio en este celular: la tarjeta grande no insiste (sigue en "Primadas").
  const VISTO_KEY = 'laPrimada_recapVisto';
  try { ui.recapVisto = localStorage.getItem(VISTO_KEY) || null; } catch (_) {}
  // Letra más grande: también es de este celular. null = acá no se ofrece.
  const LETRA_KEY = 'laPrimada_letra', cap = root.Capacitor;
  try { if (root.__letra && !(cap && cap.getPlatform && cap.getPlatform() === 'android') && Math.min(screen.width, screen.height) >= 350 && matchMedia('(pointer: coarse)').matches) ui.letra = localStorage.getItem(LETRA_KEY) === 'grande' ? 'grande' : 'normal'; } catch (_) {}
  const YO_DE = 'laPrimada_yoDe';
  function yoDe() { try { return localStorage.getItem(YO_DE); } catch (_) { return null; } }
  function guardarYo(v, de) {
    ui.yo = v;
    try { if (v) localStorage.setItem(YO_KEY, v); else localStorage.removeItem(YO_KEY); if (v && de) localStorage.setItem(YO_DE, de); else localStorage.removeItem(YO_DE); } catch (_) {}
  }
  function backendOn() { return !!(Auth && Auth.enabled()); }     // hay backend Supabase (RLS es la frontera real)
  // Acciones que vale la pena REPETIR tras iniciar sesión: frecuentes, de un toque y sin confirmación.
  // Las destructivas (cerrar/borrar) NO se repiten solas: el usuario vuelve a pedirlas a conciencia.
  const REPETIBLES = { 'poner-cita': 'poner la hora y la dirección', 'ver-lugar': 'ver la dirección', 'item-plus': 'apuntar', 'item-minus': 'apuntar', 'toggle-pagado': 'marcar pagos', 'add-asistencia': 'agregar asistentes', 'cuenta-pagado': 'marcar pagos', 'cobrar-pagado': 'marcar pagos', 'open-ronda': 'apuntar', 'quitar-consumo': 'deshacer', 'rehacer-consumo': 'apuntar', 'responder': 'responder', 'guardar-mi-llave': 'guardar tu llave', 'toggle-entrega': 'marcar la entrega' };
  // El login saltaba MUDO ("Entrar · Te enviamos un código") y además se COMÍA el toque: el anfitrión tocaba
  // 🍺 + en la fiesta, veía una pantalla de correo sin explicación y, al volver, la cerveza no estaba apuntada
  // (auditoría de producto, sep 2026). Ahora la hoja dice a qué venía y el toque se reanuda solo.
  // Nombre visible de una persona; un nombre de puros espacios no puede dejar un aviso "✓    pagó".
  function nomDe(pid, resp) { return String(((Store.select.persona(pid) || {}).nombre) || '').trim() || resp; }
  // El video del año: el de quien lo comparte (con quiénes se vio) o el de todos. Sin link: se ve ahí mismo en el chat.
  function compartirRecap(anio, pid, nombre) {
    const datos = Store.select.recap(anio, pid || null); if (!datos) return; datos.fondo = fondoDelRecap(anio, null);
    View.compartirVideo(datos, nombre, pid ? 'El ' + anio + ' de ' + nomDe(pid, 'la primada') : 'Nuestro ' + anio + ' en primadas');
  }
  // Comparte un texto con su link (menú del teléfono; si no hay, al portapapeles). Sin `query` lleva a la página para instalar la app, no a la app.
  function compartirLink(text, query) {
    const url = query ? location.origin + location.pathname + query : CONFIG.sitio;
    const copiar = () => {
      try { navigator.clipboard.writeText(text + '\n' + url).then(() => View.toast('Link copiado', 'ok')).catch(() => View.toast(url)); }
      catch (_) { View.toast(url); }
    };
    if (navigator.share) navigator.share({ title: 'La Primada', text, url }).catch(err => { if (!err || err.name !== 'AbortError') copiar(); });
    else copiar();
  }
  // Un cover a medio escribir (vacío) o negativo no vale: queda el que había. $0 se escribe con un 0.
  const coverDe = t => { const v = String(t.value).trim(); return v === '' || /^\D*-/.test(v) ? t.defaultValue : v; };
  // Campo de plata: los puntos se ponen solos mientras se escribe y el cursor queda detrás de la misma cifra.
  function ponerPuntos(t, ev) {
    const antes = t.value; if (/^\s*-/.test(antes)) return;
    const pos = t.selectionStart == null ? antes.length : t.selectionStart;
    let der = antes.slice(pos).replace(/\D/g, '').length;
    // Pegado con centavos ("3.500,00"): los centavos no cuentan.
    const v = Util.plata(ev && ev.inputType === 'insertFromPaste' ? antes.replace(/[.,]\d{1,2}\s*$/, () => { der = 0; return ''; }) : antes);
    if (v === antes) return;
    t.value = v; t._sinAvisar = true;   // tras escribir por código, el navegador ya no manda su `change` al salir: lo manda el `blur`
    let i = v.length; while (i > 0 && der > 0) { i--; if (/\d/.test(v[i])) der--; }
    if (document.activeElement === t && t.setSelectionRange) t.setSelectionRange(i, i);
  }
  const coverListo = t => { t.value = t.defaultValue = coverDe(t); return t.value; };
  // Tras redibujar, el foco vuelve al mismo control (teclado y lectores de pantalla).
  function refoco(act) { const n = document.querySelector(`#overlay [data-act="${act}"]`); if (n) n.focus({ preventScroll: true }); }
  function enfocar(id) { setTimeout(() => { const n = document.getElementById(id); if (n) n.focus(); }, Math.max(50, View.subiendo() + 20)); }   // el teclado espera a que la hoja termine de subir
  // Marca o desmarca un pago. El último cierra la cuenta (lo decide el Store): devuelve la frase que lo dice en el aviso.
  // Deshacerlo acá mismo la reabre: un toque equivocado no puede dejar la cuenta cerrada.
  // UN TOQUECITO al apuntar o marcar un pago: confirma sin mirar. En el iPhone y en la app de Android lo da la app instalada
  // (canal `toque`); en Chrome de Android, el navegador. Safari no deja: ahí no pasa nada.
  function vibrar() {
    try {
      const h = root.webkit && root.webkit.messageHandlers && root.webkit.messageHandlers.toque; if (h) { h.postMessage(1); return; }
      const C = root.Capacitor, p = C && C.isNativePlatform && C.isNativePlatform() ? C.Plugins && C.Plugins.Toque : null;
      if (p) { const r = p.dar(); if (r && r.catch) r.catch(() => {}); }
      else if (root.navigator && root.navigator.vibrate) root.navigator.vibrate(12);
    } catch (_) { /* sin vibración: todo sigue igual */ }
  }
  function pagar(id, pid, valor) {
    vibrar();
    const pr = Store.select.state().primadas.find(x => x.id === id), debia = pr && Store.select.informePrincipal(pr).saldoPendiente > 0;
    const paso = Store.actions.setPagado(id, pid, valor, { aviso: esPropio(pid), reabrir: ui.autoCerrada === id + '|' + pid });
    if (paso) ui.autoCerrada = paso === 'cerrada' ? id + '|' + pid : null;
    // Era el último y lo marcó quien organizó: sube su cuenta (cuánto entrega y cuánto le queda).
    const ent = pr && debia && pr.estado === 'cerrada' && ui.yo && ui.yo === pr.organizadorPrincipalId ? Store.select.entregaDe(pr) : null;
    if (ent && !ent.hecha) { ui.cierreDesde = ui.overlay; ui.overlay = 'cierre'; ui.cierreId = id; return paso === 'cerrada' ? '. La cuenta quedó cerrada' : ''; }
    return paso === 'cerrada' ? '. Todos pagaron: la cuenta quedó cerrada' : paso === 'reabierta' ? '. La cuenta se reabrió' : '';
  }
  // ¿El pago lo está marcando quien debe? (es su celular, o llegó por su link personal)
  function esPropio(pid) { return ui.yo === pid || (ui.overlay === 'cuenta' && ui.cuentaLink === pid); }
  // Con cuánto se vio PAGADA cada cuenta abierta: si hoy suma más, pidió algo después (acá, en una ronda o en otro celular).
  function anotarPagadas() {
    const S = Store.select, ve = {};
    ((S.state() || {}).primadas || []).forEach(p => { if (p.estado === 'abierta') p.asistencias.forEach(a => {
      if (!a.pagado || S.esPrincipal(p, a)) return;
      const k = p.id + '|' + a.personaId; ve[k] = ui.pagadoCon[k] == null ? S.totalAsistencia(p, a) : ui.pagadoCon[k];
    }); });
    ui.pagadoCon = ve;
  }
  function totalDe(pid) {
    const ap = Store.select.activePrimada(); const a = ap && (ap.asistencias || []).find(x => x.personaId === pid);
    return a ? Store.select.totalAsistencia(ap, a) : 0;
  }
  // El error queda escrito en la hoja (un toast de 2 segundos no se alcanza a leer) y el foco vuelve al campo.
  function loginFalla(msg) { ui.loginError = msg || 'Algo falló. Probá de nuevo.'; rerender(); enfocar(ui.loginEstado === 'sent' ? 'login-codigo' : 'login-email'); }
  function pedirCodigo(otro) {
    Promise.resolve(Auth && Auth.signIn(ui.loginEmail))
      .then(() => { ui.loginEstado = 'sent'; ui.loginError = null; ui.loginCodigo = ''; rerender(); if (otro) View.toast('Te enviamos otro código', 'ok'); enfocar('login-codigo'); })
      .catch((err) => loginFalla(err && err.message));
  }
  function pedirLogin(b, act) {
    ui.loginError = null; ui.loginCodigo = '';
    ui.overlayPrevio = ui.overlay;   // la hoja de cuenta vuelve tras entrar (su "Ya pagué" se reanuda ahí)
    ui.overlay = 'login'; ui.loginEstado = 'form';
    ui.loginMotivo = REPETIBLES[act] || null;
    // El intento se guarda como SELECTOR, no como nodo: tras el login la app recarga y re-renderiza, así que
    // el botón original ya no existe. Se vuelve a buscar y se dispara el camino real (mismo click).
    ui.intentoSel = (b && REPETIBLES[act])
      ? `[data-act="${act}"]` + ['pid', 'prod', 'id', 'estado'].map(k => (b.dataset && b.dataset[k]) ? `[data-${k}="${b.dataset[k]}"]` : '').join('')
      : null;
    rerender();
  }
  // Reanuda el toque que disparó el login (si el elemento sigue existiendo tras recargar).
  function reanudarIntento() {
    const sel = ui.intentoSel; ui.intentoSel = null; ui.loginMotivo = null;
    if (!sel || !sesionActiva) return;
    const el = document.querySelector(sel);
    if (el) el.click();
  }

  // Indicador offline/sync: solo visible mientras se OPERA (detalle). Guardamos el último estado de sync
  // y lo re-pintamos en cada render para que el cambio de vista (home↔detalle) lo oculte/muestre.
  let ultimoSync = null;
  // Si el aviso de señal corrió la lista, por un momento no se aceptan consumos ni pagos: el dedo ya iba en camino.
  function refrescarSync() {
    if (!View.renderSync || !View.renderSync(ultimoSync, ui.view === 'detalle')) return;
    bloqueoConsumoHasta = Math.max(bloqueoConsumoHasta, Date.now() + 500); bloqueoPagoHasta = Math.max(bloqueoPagoHasta, Date.now() + 500);
  }
  // La ronda guarda la gente y los productos de cuando se abrió: otro celular no los corre bajo el dedo.
  function nuevaRonda() {
    const p = Store.select.activePrimada();
    return { prod: null, sel: new Set(), espera: new Set(), fija: p && { prods: p.productos.map(x => ({ ...x })), gente: p.asistencias.map(a => ({ personaId: a.personaId, pago: a.pagado && !Store.select.esPrincipal(p, a) })) } };
  }
  // Suelta lo que otro celular quitó: quien tenía solo ese producto queda marcado, a la espera de otro.
  function rondaAlDia() {
    const r = ui.ronda, p = Store.select.activePrimada(), hayP = new Set(p.productos.map(x => x.id)), hayA = new Set(p.asistencias.map(a => a.personaId)), sueltos = [];
    if (r.prod && !hayP.has(r.prod)) r.prod = null;
    [...r.sel].forEach(k => { const [q, x] = k.split('|'); if (hayP.has(x) && hayA.has(q)) return; r.sel.delete(k); if (hayA.has(q)) sueltos.push(q); });
    sueltos.forEach(q => { if (![...r.sel].some(k => k.startsWith(q + '|'))) r.espera.add(q); });
    r.espera.forEach(q => { if (!hayA.has(q)) r.espera.delete(q); });
    return r;
  }
  // Quién es quién en "Lo último": solo el admin recibe correos de otros (los demás solo ven "Vos" en lo suyo).
  function cargarApuntadores() {
    if (!root.Api || !root.Api.fetchApuntadores || ui._apuntadoresCargados) return;
    ui._apuntadoresCargados = sesionActiva;   // sin sesión no llega nada: tras entrar se vuelve a pedir
    Promise.all([root.Api.fetchApuntadores(), root.Auth ? root.Auth.getUser() : null]).then(([m, u]) => { ui.apuntadores = m || {}; ui.miUid = u ? u.id : null; if (!Object.keys(ui.apuntadores).length) ui._apuntadoresCargados = false; if (ui.overlay === 'ultimo') rerender(); }).catch(() => { ui._apuntadoresCargados = false; });
  }

  // Con el Balance abierto, el orden de la gente queda FIJO (ver View.ordenBalance); al cerrarlo o salir se suelta.
  function fijarOrdenBalance(remoto) {
    const p = ui.view === 'detalle' ? Store.select.activePrimada() : null;
    if (!p || !View.balanceAbierto(p, ui)) { ui.balOrden = null; return; }
    const previo = ui.balOrden && ui.balOrden.id === p.id ? ui.balOrden : null, i = Store.select.informePrincipal(p);
    const cobrando = !!(previo && previo.cobrando) || p.estado !== 'cerrada' || i.incompleta || i.saldoPendiente > 0;   // ver View.terminada
    if (remoto && previo && cobrando && !previo.cobrando) bloqueoPagoHasta = Math.max(bloqueoPagoHasta, Date.now() + 700);   // otro celular la reabrió: todo se corre
    ui.balOrden = { id: p.id, pids: View.ordenBalance(p, previo ? previo.pids : null), cobrando };
  }
  // Lo mismo con la hoja "Por cobrar": fija mientras esté abierta (o debajo de la cuenta de alguien o del login).
  function fijarCobrar() {
    let h = ui.overlay; if (h === 'login' || h === 'llave') h = ui.overlayPrevio; if (h === 'cierre') h = ui.cierreDesde;   // la hoja que quedó debajo
    const abierta = h === 'cobrar' || (h === 'cuenta' && ui.cuentaDesde === 'cobrar');
    ui.cobrarFijo = abierta && Store.select.state() ? View.cobrarFilas(ui.cobrarFijo) : null;
  }
  // Un cambio de OTRO celular puede agrandar una fila o achicar lo de arriba justo cuando alguien va a tocar un círculo: se
  // sostiene el del medio y, si alguno igual se corrió, se ignoran los pagos por un instante.
  function circulosALaVista() {
    if (ui.overlay !== 'cobrar') return [];
    return [...document.querySelectorAll('.cobrar-pay')].map(b => ({ s: `.cobrar-pay[data-pid="${b.dataset.pid}"][data-id="${b.dataset.id}"]`, y: b.getBoundingClientRect().top }))
      .filter(c => c.y > -48 && c.y < root.innerHeight);
  }
  function sostenerCirculos(antes) {
    if (!antes.length) return;
    const n = antes.filter(c => document.querySelector(c.s)), m = n[Math.floor(n.length / 2)];
    if (m) View.anclarNodo(m.s, m.y);
    if (n.length < antes.length || n.some(c => Math.abs(document.querySelector(c.s).getBoundingClientRect().top - c.y) > 2)) bloqueoPagoHasta = Date.now() + 700;
  }
  // PRECIO DE LA ÚLTIMA VEZ: al escribir el nombre se llenan costo y venta, salvo que ya los hayan tocado a mano.
  function proponerPrecio(t) {
    const caja = t.closest('.wz-prodrow, .prod-new'); if (!caja) return;
    const w = t.dataset.wz && ui.wizard ? ui.wizard.productos[Number(t.dataset.i)] : null, est = w || caja;   // el alta no se re-dibuja: guarda sus marcas en la caja
    if (est.precioManual) { if (est.ventaProp) { ponerVenta(caja, w, est); notaPrecio(caja, w); } return; }   // escribió primero el costo
    const costo = caja.querySelector('#pn-costo, [data-wz="costoNeto"]'), venta = caja.querySelector('#pn-venta, [data-wz="precioVenta"]'), ant0 = est.precioDe;
    const ant = Store.select.precioAnterior(t.value);
    if (!ant && !ant0) return;                      // nada propuesto antes: no se toca lo que haya
    costo.value = ant ? Util.peso(ant.costoNeto) : (w ? '$0' : ''); venta.value = ant ? Util.peso(ant.precioVenta) : (w ? '$0' : '');
    est.precioDe = deCuando(ant);
    notaPrecio(caja, w);
  }
  function deCuando(ant) { return ant ? 'Precio de la última vez · ' + (ant.primada.fecha ? Util.diaMes(ant.primada.fecha) : Util.monthName(ant.primada.mesContable)) : ''; }
  // El producto escrito a mano también enciende su botón (en el asistente, si no, tocarlo lo quitaría sin avisar).
  function marcarVendidos(t) {
    const puestos = t.id === 'pn-nombre' ? [t.value] : ui.wizard.productos.map((x, i) => i === Number(t.dataset.i) ? t.value : x.nombre || '');
    document.querySelectorAll('#overlay .ya-chip').forEach(c => { const on = puestos.some(n => n.trim() && root.Emojis.mismoProducto(n, c.dataset.nom)); c.classList.toggle('on', on); c.setAttribute('aria-pressed', on); });
  }
  function notaPrecio(caja, w) {
    const n = caja.querySelector('.prod-prev'); if (!n) return;
    n.textContent = (w || caja).precioDe || '';
    n.hidden = !n.textContent;
  }
  function notaMargen(t) {
    const fila = t.closest('.wz-prodrow'), mc = fila && fila.querySelector('.wz-mar');
    if (mc) { mc.outerHTML = View.margenCorta(fila.querySelector('[data-wz="costoNeto"]').value, fila.querySelector('[data-wz="precioVenta"]').value); return; }
    const caja = t.closest('.prod-new, .prow.open'), m = caja && caja.querySelector('.prod-mar'); if (!m) return;
    const v = q => caja.querySelector(q).value;
    m.outerHTML = View.margenNota(v('#pn-costo, [data-ch="costo-producto"]'), v('#pn-venta, [data-ch="venta-producto"]'));
  }
  // Se escribe el costo → la venta se propone. Nunca sobre una venta puesta a mano (ni la de la última vez): solo si está vacía o era propuesta.
  function proponerVenta(t, caja, w, est) {
    if (t.id === 'pn-venta' || t.dataset.wz === 'precioVenta') { est.ventaProp = false; est.ventaMano = t.value.trim() !== ''; return; }   // un 0 a mano (cortesía) también vale
    const venta = caja.querySelector('#pn-venta, [data-wz="precioVenta"]');
    if (est.ventaMano || (!est.ventaProp && Util.precio(venta.value) > 0)) return;
    ponerVenta(caja, w, est);
  }
  // La de la última vez si el producto ya se vendió; si no, costo + lo de siempre.
  function ponerVenta(caja, w, est) {
    const venta = caja.querySelector('#pn-venta, [data-wz="precioVenta"]'), costo = Util.precio(caja.querySelector('#pn-costo, [data-wz="costoNeto"]').value) || 0;
    const ant = Store.select.precioAnterior(caja.querySelector('#pn-nombre, [data-wz="nombre"]').value);
    est.ventaProp = costo >= 100;                    // con una o dos cifras todavía está escribiendo
    venta.value = !est.ventaProp ? (w ? '$0' : '') : Util.peso(ant ? ant.precioVenta : costo + CONFIG.margenSugerido);
    if (w) w.precioVenta = Util.precio(venta.value) || 0;
  }
  function precioAMano(t) {
    const caja = t.closest('.wz-prodrow, .prod-new'); if (!caja) return;
    const w = t.dataset.wz && ui.wizard ? ui.wizard.productos[Number(t.dataset.i)] : null, est = w || caja;
    proponerVenta(t, caja, w, est);
    est.precioManual = true; est.precioDe = '';
    notaPrecio(caja, w);
  }
  // Quién es esta cuenta y qué puede. Admin: todo. Editor: personas y cover. Sin nube, el celular es de uno solo.
  let turnoPerfil = 0;   // solo vale la última lectura, y ninguna que haya empezado antes de elegir nombre
  const elegidoAntes = () => { try { const v = !yoDe() && localStorage.getItem(YO_KEY); return v && v !== '-' ? v : null; } catch (_) { return null; } };   // de cuando se elegía por celular
  // La plata del recap: queda en la memoria mientras la app está abierta, nunca guardada en el celular. undefined = todavía no se sabe.
  let sembrado, sembrando = null;
  // Lo mismo, para "Tus ganancias": mientras viene se muestra …, nunca una cifra que después cambia. A los 4 s, o si no se puede leer, lo de las primadas.
  function ponerAhorro(v) { const antes = ui.ahorroEspera || ui.ahorro; ui.ahorro = v; ui.ahorroEspera = false; if ((antes || v) && !ui.recap) rerender({ remoto: true }); }
  function cargarSembrado(uid) { const p = sembrando = Promise.resolve(root.Api.miRecap ? root.Api.miRecap() : null).then(r => { if (p === sembrando && uid === ultimoUid) { sembrado = r; ponerAhorro(r); } }, () => { if (p === sembrando) { sembrado = null; ponerAhorro(null); } }); }
  function fondoDelRecap(anio, pid) {
    const x = sesionActiva && sembrado && sembrado[anio]; if (!x || !Array.isArray(x.personas)) return null;
    const ids = x.personas.filter(id => Store.select.persona(id)); if (ids.length < 2 || !(x.ahorrado > 0) || !(x.gano > 0)) return null;
    const yo = x.yo && x.yo.id === pid ? { id: pid, ahorrado: x.yo.ahorrado, de: [['', x.yo.gano]] } : null;
    return { ahorrado: x.ahorrado, de: [['', x.gano]], personas: ids, yo };
  }
  async function cargarPerfil() {
    const uid = ultimoUid, turno = ++turnoPerfil; ui.tomadas = null; ui.yoPropuesto = null;
    sembrado = undefined; sembrando = null; ui.ahorro = null;
    if (!sesionActiva) { ui.ahorroEspera = false; ui.rol = undefined; ui.eliminadas = null; ui.correos = null; ui.correosOk = null; ui.yoEspera = false; if (ui.yo && ui.yo !== '-' && !yoDe()) ui.yo = null; return; }
    if (yoDe() && yoDe() !== uid) guardarYo(null);          // entró otra cuenta en este celular
    ui.ahorroEspera = !!ui.yo && yoDe() === uid; if (ui.ahorroEspera) setTimeout(() => { if (turno === turnoPerfil && ui.ahorroEspera) ponerAhorro(null); }, 4000);
    ui.yoEspera = !ui.yo || !yoDe();                         // todavía no se sabe: no se pregunta de más
    const r = await root.Api.perfil(); if (!r || turno !== turnoPerfil || uid !== ultimoUid || r.uid !== uid) return;
    ui.rol = r.rol; ui.yoEspera = false; ui.tomadas = r.tomadas;
    const viejo = elegidoAntes();
    if (r.persona) { guardarYo(r.persona, uid); cargarSembrado(uid); } else ui.ahorroEspera = false;
    // Había un nombre elegido en este celular, pero pudo ser el recap de otra persona: se propone, no se une solo.
    if (r.persona) { /* ya está */ } else if (viejo && !r.tomadas.includes(viejo)) { ui.yo = null; ui.yoPropuesto = viejo; }
    else if (!(ui.yo === '-' && yoDe() === uid)) guardarYo(null);
    rerender({ remoto: true });
    if (r.rol === 'admin') { cargarEliminadas(); cargarCorreos(); }
  }
  async function cargarCorreos() { const m = await root.Api.correos(); if (m && ui.rol === 'admin') { ui.correos = m.correos; ui.correosOk = m.ok; if (ui.editPersonaId || (ui.overlay === 'ajustes' && ui.perfilSec === 'personas')) rerender({ remoto: true }); } }
  /* Las preguntas ("¿Quitar a Eddie?") son una hoja de la app, no la ventana del teléfono, que salía con "Cancel" y "Ok".
     Se dibuja encima de lo que haya: al cancelar, la hoja de abajo sigue igual. El botón dice lo que va a pasar. */
  function preguntar(q, seguir) { ui.pregunta = Object.assign({}, q, { seguir }); rerender(); }
  // Une la cuenta con el nombre elegido. Queda para siempre: se confirma con el nombre.
  async function elegirYo(pid, b) {
    if (backendOn()) {
      const uid = ultimoUid; b.disabled = true; turnoPerfil++;
      try { const q = await root.Api.soyPersona(pid); if (uid !== ultimoUid) return; turnoPerfil++; guardarYo(q, uid); Store.refrescar({ sinConsumos: true }); }
      catch (e) {
        if (uid !== ultimoUid) return; b.disabled = false;
        if (e.message === 'tomado') { ui.yoPropuesto = null; ui.tomadas = (ui.tomadas || []).concat(pid); View.toast('Ese nombre ya está con otro correo', 'err'); rerender(); }
        else View.toast('No se pudo guardar. Probá de nuevo en un momento.', 'err');
        return;
      }
      if (ui.overlay !== 'yo') { rerender(); return; }
    } else guardarYo(pid);
    ui.cobrarFijo = null; ui.overlay = null; siguientePregunta(); rerender();   // de hoja a hoja SIN dibujar en medio: el "atrás" en camino cerraba la recién abierta
  }
  async function cargarEliminadas() {
    if (ui.rol !== 'admin') return;
    await root.Api.flush();
    const l = await root.Api.eliminadas(); if (!l) return;
    const antes = JSON.stringify(ui.eliminadas); ui.eliminadas = l;
    if (ui.view === 'primadas' && JSON.stringify(l) !== antes) rerender({ remoto: true });
  }
  function rerender(opts) {
    ui.admin = backendOn() ? ui.rol === 'admin' : true;
    ui.editor = ui.admin || ui.rol === 'editor'; ui.miEmail = miEmail;
    ui.sesion = sesionActiva;
    ui.avisos = root.Avisos && root.Avisos.hay() ? (root.Avisos.pref() || 'no') : null;
    ui.authEstado = backendOn() ? (sesionActiva ? 'in' : 'out') : 'placeholder';
    // Cerró el login sin entrar: lo que había tocado se olvida. Si no, al entrar otro día se marcaba ese pago solo.
    if (ui.overlay !== 'login' && !sesionActiva) { ui.intentoSel = null; ui.loginMotivo = null; }
    anotarPagadas();
    if (ui.overlay !== 'yo') { ui.recapTras = null; ui.yoDesde = false; }
    fijarOrdenBalance(!!(opts && opts.remoto)); fijarCobrar();
    const antes = opts && opts.remoto ? circulosALaVista() : [];
    const cita = () => !!document.querySelector('.cita-hoy'), habia = cita();
    View.render(Store.select.state(), ui, opts);
    if (opts && opts.remoto && ui.view === 'detalle' && cita() !== habia) bloqueoConsumoHasta = Math.max(bloqueoConsumoHasta, Date.now() + 700);   // otro celular puso o quitó la dirección: lo que se corrió no recibe el toque
    sostenerCirculos(antes);
    emparejarHistory();
    sincronizarVivo(); sincronizarPresencia(); refrescarSync(); programarAvisos();
  }

  /* ---------- Avisos del celular (solo la app instalada; ver js/avisos.js) ---------- */
  const Avisos = root.Avisos || null;
  let avisosTimer = null;
  function programarAvisos() {
    if (!Avisos || !Avisos.hay()) return;
    clearTimeout(avisosTimer);
    avisosTimer = setTimeout(avisosYa, 1500);
  }
  function avisosYa() {
    clearTimeout(avisosTimer);
    if (!Avisos || !Avisos.hay() || !yaCargo || (Avisos.pref() === 'si' && !Store.select.state().primadas.length)) return;   // sin datos no se sabe nada: no se borra lo ya programado
    Avisos.sincronizar(Store.select.avisosDe(ui.yo || elegidoAntes()).map(a => Object.assign({ tipo: a.tipo, primadaId: a.rifa ? a.rifa.id : a.primada.id, cuando: a.cuando }, View.textoAviso(a))));
  }
  // La hoja "¿Te avisamos?" sale UNA vez y explica antes de que el teléfono pida el permiso. Cerrarla es "Ahora no".
  function ofrecerAvisos(pid) {
    if (!Avisos || !Avisos.hay() || Avisos.pref() || !pid || pid !== ui.yo || !Store.select.persona(pid)) return false;
    ui.avisosTras = ui.overlay; ui.overlay = 'avisos'; rerender(); return true;   // al cerrarla vuelve la hoja de abajo
  }
  // EN CASCADA, de a una pregunta y nunca encima de otra cosa: correo (al escribir) → quién sos → avisos.
  let preguntaEnEspera = false;   // entró desde una hoja que sigue abierta: se pregunta al cerrarla
  function siguientePregunta(trasEntrar) {
    preguntaEnEspera = !!(trasEntrar && ui.overlay);
    if (!yaCargo || ui.pregunta || ui.overlay || ui.wizard || ui.recap || cuentaDelLink || llaveDelLink || recapDelLink || primadaDelLink) return;
    if (trasEntrar && sesionActiva && !ui.yo && !ui.yoEspera && !ui.yoPropuesto && Store.select.state().personas.length) { ui.overlay = 'yo'; rerender(); return; }
    ofrecerAvisos(ui.yo);
  }
  let rifaDelAviso = null;
  function abrirAviso(x) {
    const rifa = /^rifa/.test(x.tipo);
    if (!yaCargo) { if (rifa) rifaDelAviso = x.primada; else if (/^pago/.test(x.tipo)) cuentaDelLink = ui.yo || elegidoAntes(); else primadaDelLink = x.primada; return; }   // la app arrancó con el toque
    if (ui.recap) { ui.recap = null; View.cerrarVideo(); root.Recap.cerrar(); }   // tapaba lo que el aviso vino a mostrar
    if (/^pago/.test(x.tipo)) { ui.cuentaDesde = null; ui.overlay = 'cuenta'; ui.cuentaPid = ui.cuentaLink = ui.yo || elegidoAntes(); rerender(); return; }
    if (rifa) { ui.overlay = 'rifa'; ui.rifaMes = x.primada; rerender(); return; }
    ui.overlay = null;
    // Directo, sin pasar por el inicio: volverHome() deja un "atrás" en camino que cerraba la primada recién abierta.
    if (Store.select.state().primadas.some(p => p.id === x.primada)) { entrarDetalle(x.primada); return; }
    primadaDelLink = x.primada; rerender(); ponerAlDia();
  }

  /* ---------- Navegación list→detalle + back stack (history.pushState/popstate) ----------
     HOME = lista (ui.view='home', base del history). DETALLE = operación de una primada (un push encima).
     Sin esto,
     el back del sistema (Android hardware / iOS gesture) sacaría al usuario de la PWA. */
  function entrarDetalle(id) {
    if (id) Store.actions.seleccionarPrimada(id);
    if (!Store.select.activePrimada()) return;   // id inválido → quedate en home
    resetBalancePanel();
    ui.desdePrimadas = ui.view === 'primadas' || (ui.view === 'detalle' && ui.desdePrimadas);
    ui.view = 'detalle'; ui.overlay = null;
    rerender();
  }
  /* ---------- El recap del año (js/recap.js) ---------- */
  function pedirRecap(anio) {
    const yo = ui.yo && ui.yo !== '-' && Store.select.persona(ui.yo);
    if (yo) { abrirRecap(anio, ui.yo); return; }
    ui.overlay = 'yo'; ui.recapTras = anio; rerender();   // rerender conserva recapTras mientras la hoja sea 'yo'
  }
  function abrirRecap(anio, pid, ya) {
    const datos = Store.select.recap(anio, pid); if (!datos) return;
    if (!ya && sembrando && sesionActiva && sembrado === undefined) {   // la plata viene en camino: se espera un poco y, si no llega, abre sin el árbol
      const p = sembrando; Promise.race([p, new Promise(r => setTimeout(r, 2000))]).then(() => { if (p === sembrando && !ui.recap && !ui.overlay && !ui.pregunta && !ui.wizard && ui.view !== 'detalle') abrirRecap(anio, pid, true); }); return;
    }
    datos.fondo = fondoDelRecap(anio, pid);
    if ((pid || ui.yo === '-') && String(anio) > String(ui.recapVisto || '')) { ui.recapVisto = String(anio); try { localStorage.setItem(VISTO_KEY, ui.recapVisto); } catch (_) {} }
    ui.recap = anio; if (ui.view !== 'primadas') ui.view = 'home'; rerender();
    const nombre = id => { const n = nomDe(id, 'Alguien'); return n.length > 16 ? Store.select.nombreDistinto(id) : n; };   // un nombre muy largo va corto, nunca cortado
    root.Recap.abrir(datos, {
      nombre,
      alSalir: ev => {
        if (ev && ev.detail) ultimoToque = { t: Date.now(), x: ev.clientX, y: ev.clientY, k: 'recap' };   // un doble toque en la X no cae en el inicio
        ui.recap = null; rerender();
        setTimeout(() => { const b = !ui.overlay && (document.querySelector('[data-act="open-recap"]') || document.querySelector('.hero-card')); if (b) b.focus({ preventScroll: true }); }, 60);   // después del "atrás", que redibuja
      },
      alCompartir: mio => compartirRecap(anio, mio ? pid : null, nombre),
    });
  }
  // Link ?recap=<año>, el que va al grupo: sin cuenta y sin instalar nada.
  function abrirRecapDelLink(seguro) {
    const an = recapDelLink; if (!an) return true;
    const listo = Store.select.recapListo(an);
    if (!listo && !seguro) return false;
    if (listo && (ui.pregunta || ui.overlay || ui.view === 'detalle')) return false;
    recapDelLink = null;
    try { history.replaceState(history.state, '', location.pathname); } catch (_) {}
    if (listo) pedirRecap(an); else View.toast('Ese resumen todavía no está listo');
    return true;
  }
  // "‹": del detalle a donde estabas (Primadas o el inicio).
  function subir() { ui.view = ui.view === 'detalle' && ui.desdePrimadas ? 'primadas' : 'home'; ui.desdePrimadas = false; }
  function volverHome() { subir(); ui.overlay = null; rerender(); }
  /* "Atrás" del teléfono = UN paso: sección de Configurar → Configurar → la primada → inicio. El history lleva una
     entrada por nivel (`lp` = profundidad) y se empareja en cada render: abrir empuja, cerrar con la X retrocede.
     Las entradas se empujan con el toque que abre: Chrome se salta las que se crean sin un gesto. */
  function nivelUi() {
    const base = ui.view === 'primadas' ? 1 : ui.view === 'detalle' && Store.select.activePrimada() ? (ui.desdePrimadas ? 2 : 1) : 0;
    if (ui.recap) return base + 1;                     // "atrás" lo cierra
    if (ui.wizard) return base + (ui.wizard.paso === 'rev' ? (ui.wizard.eligiendo ? 3 : 2) : ui.wizard.paso);   // el asistente: un paso por nivel
    return base + (ui.pregunta ? 1 : 0) + (ui.overlay ? 1 : 0) + (ui.overlay === 'config-primada' && ui.configSub ? (ui.configSub === 'persona' ? 2 : 1) : 0) + (ui.cuentaDesde && (ui.overlay === 'cuenta' || (ui.overlay === 'login' && ui.overlayPrevio === 'cuenta')) ? 1 : 0) + (tras() ? 1 : 0) + (ui.overlay === 'cierre' && ui.cierreDesde ? 1 + (ui.cierreDesde === 'cuenta' && ui.cuentaDesde ? 1 : 0) : 0) + (ui.overlay === 'yo' && ui.yoDesde ? 1 : 0) + (tieneAtras() ? 2 : 0) + (ui.overlay === 'ajustes' ? (ui.perfilSec ? 1 : 0) + (ui.editPersonaId ? 1 : 0) : 0);
  }
  // La hoja que quedó debajo: cerrar el login o la llave abiertos desde "Por cobrar" (o desde una cuenta) vuelve ahí.
  const tras = () => (ui.overlay === 'login' || (ui.overlay === 'llave' && ui.llaveId)) && ['cobrar', 'cuenta', 'ultimo', 'cierre'].includes(ui.overlayPrevio) ? ui.overlayPrevio : null;
  // La cuenta de alguien abierta desde "Por cobrar" vuelve a la lista, no al inicio.
  // Agregar asistente y Exonerar cover, abiertas desde Configurar › Asistentes, vuelven ahí (dos niveles).
  const tieneAtras = () => !!ui.desdeConfig && (ui.overlay === 'exonerar' || ui.overlay === 'add-asis');
  function cerrarHoja() {
    if (tieneAtras()) { ui.desdeConfig = false; ui.overlay = 'config-primada'; ui.configSub = 'asistentes'; return; }
    if (ui.overlay === 'avisos') { if (Avisos && !Avisos.pref()) Avisos.apagar(); ui.overlay = ui.avisosTras || null; ui.avisosTras = null; return; }
    if (ui.overlay === 'cierre') { ui.overlay = ui.cierreDesde || null; ui.cierreDesde = ui.cierreId = null; return; }
    if (ui.overlay === 'yo' && ui.yoDesde) { ui.overlay = 'ajustes'; return; }   // se abrió desde el Perfil
    const t = tras(); ui.overlayPrevio = null;
    if (t) { ui.overlay = t; return; }
    ui.overlay = ui.overlay === 'cuenta' ? ui.cuentaDesde : null; ui.cuentaDesde = null;
  }
  function wzAtras() {
    const w = ui.wizard;
    if (w.eligiendo) w.eligiendo = false;
    else if (w.paso === 'rev') { w.paso = 1; w.productos = nuevoWizard().productos; w.invitar = []; w.candidatos = []; w.coorg = []; }
    else if (w.paso > 1) { wzSync(); w.paso--; }
  }
  let nivelNav = null;   // dónde quedó (o va a quedar) el history: `go` es asíncrono
  function emparejarHistory() {
    const h = root.history; if (!h || !h.pushState) return;
    try {
      if (nivelNav == null) nivelNav = (h.state && Number(h.state.lp)) || 0;
      const n = nivelUi();
      if (n < nivelNav) { const d = nivelNav - n; nivelNav = n; h.go(-d); }
      while (nivelNav < n) { nivelNav++; h.pushState({ lp: nivelNav }, ''); }
    } catch (_) {}
  }
  function onPopstate(ev) {
    nivelNav = (ev && ev.state && Number(ev.state.lp)) || 0;
    while (nivelUi() > nivelNav) {
      if (ui.recap) { ui.recap = null; View.cerrarVideo(); root.Recap.cerrar(); }
      else if (ui.pregunta) ui.pregunta = null;   // "atrás" = Cancelar
      else if (ui.wizard) { if (ui.wizard.paso === 1) ui.wizard = null; else wzAtras(); }
      else if (ui.overlay === 'config-primada' && ui.configSub) ui.configSub = ui.configSub === 'persona' ? 'asistentes' : null;
      else if (ui.overlay === 'ajustes' && ui.editPersonaId) ui.editPersonaId = null;
      else if (ui.overlay === 'ajustes' && ui.perfilSec) ui.perfilSec = null;
      else if (ui.overlay) cerrarHoja();
      else subir();
    }
    rerender({ quieto: !!(ev && ev.hasUAVisualTransition) });   // el teléfono ya hizo su propia animación al deslizar el borde
  }

  // Bajar una hoja con el dedo = tocar su X (mismo camino: guarda lo pendiente y empareja "atrás"). Solo desde el título o con la
  // hoja arriba del todo; si hay algo sin guardar, se resiste y vuelve.
  function hojaConPendiente() {
    const o = document.getElementById('overlay'), w = ui.wizard;
    if (w && (w.paso !== 1 || w.principalId)) return true;
    if (ui.overlay === 'ronda' && ui.ronda && ui.ronda.sel.size) return true;
    return Array.from(o.querySelectorAll('input:not([data-ch]), textarea:not([data-ch])')).some(i => i.value !== i.defaultValue);
  }
  function onTouchStart(ev) {
    const nodo = ev.target, o = document.getElementById('overlay');
    if (ev.touches.length !== 1 || !nodo.closest || !o.contains(nodo)) return;
    const hoja = nodo.closest('.sheet'), t0 = ev.touches[0];
    if (!hoja || View.subiendo() || nodo.closest('input, select, textarea') || !o.querySelector('.sheet-head .gear')) return;
    const enTitulo = !!nodo.closest('.sheet-head'), arriba = enTitulo || (View.rueda().scrollTop <= 0 && hoja.scrollTop <= 0);
    let va = null, y = 0, antes = { y: t0.clientY, t: ev.timeStamp }, vel = 0;
    const mover = e2 => {
      const t = e2.touches[0], dy = t.clientY - t0.clientY, dx = Math.abs(t.clientX - t0.clientX);
      if (e2.touches.length !== 1) { va = false; View.devolverHoja(); return; }
      if (va === null) {
        if (Math.abs(dy) < 7 && dx < 7) return;
        va = arriba && dy > dx && e2.cancelable && !root.getSelection().toString();
      }
      if (!va) return;
      e2.preventDefault();
      y = Math.max(0, dy - 7) * (hojaConPendiente() ? .18 : 1);
      const dt = e2.timeStamp - antes.t; if (dt > 0) vel = .5 * vel + .5 * (t.clientY - antes.y) / dt;
      antes = { y: t.clientY, t: e2.timeStamp };
      View.arrastrar(y);
    };
    const fin = e2 => {
      nodo.removeEventListener('touchmove', mover); nodo.removeEventListener('touchend', fin); nodo.removeEventListener('touchcancel', fin);
      if (!va) return;
      const quieto = e2.timeStamp - antes.t > 90, x = o.querySelector('.sheet-head .gear');
      if (e2.type === 'touchend' && x && !hojaConPendiente() && (y > 110 || (y > 30 && !quieto && vel > .5))) x.click(); else View.devolverHoja();
    };
    // En el nodo tocado, no en la hoja: si otro celular la redibuja a mitad del gesto, los eventos le siguen llegando a él.
    nodo.addEventListener('touchmove', mover, { passive: false }); nodo.addEventListener('touchend', fin); nodo.addEventListener('touchcancel', fin);
  }

  // PRESENCE (Fase C): publica mi presencia en la primada ACTIVA y mantiene ui.presentes (los OTROS).
  // "Auto-coordinación, no bloqueo": solo informa quién está y quién apunta. Re-suscribe al cambiar de
  // primada o cuando se conoce mi nombre (tras login). Sin client (local/tests) → noop.
  let presencia = null, presenciaKey = null, apuntandoTimer = null;
  const miPid = () => sesionActiva && ui.yo && Store.select.persona(ui.yo) ? ui.yo : null;   // se dice QUIÉN es, nunca su correo; sin elegirlo no se lo menciona
  function sincronizarPresencia() {
    if (!(root.Api && root.Api.subscribePresence)) return;
    // Presencia VIVE dentro del detalle: en el home no hay primada "abierta operando" → desuscribir.
    const p = (ui.view === 'detalle') ? Store.select.activePrimada() : null;
    const id = p ? p.id : null;
    const key = id ? (id + '|' + miPid()) : null;
    if (key === presenciaKey) return;                 // misma primada + mismo nombre → nada que hacer
    if (presencia) { try { presencia.unsubscribe(); } catch (e) {} presencia = null; }
    presenciaKey = key;
    if (!id) { if (ui.presentes && ui.presentes.length) { ui.presentes = []; } return; }
    presencia = root.Api.subscribePresence(id, { pid: miPid(), apuntando: 0 }, (lista, ownKey) => {
      const uno = {}; (lista || []).forEach(m => { if (m._key !== ownKey && m.pid && m.pid !== ui.yo && !(uno[m.pid] && uno[m.pid].apuntando > (m.apuntando || 0))) uno[m.pid] = m; });   // con dos celulares, una vez
      const antes = JSON.stringify(ui.presentes || []); ui.presentes = Object.values(uno).map(m => ({ pid: m.pid, apuntando: m.apuntando || 0 }));
      if (JSON.stringify(ui.presentes) === antes) return;
      rerender({ remoto: true });
    });
  }
  // Avisa "estoy apuntando" al registrar consumo (se apaga solo a los ~3s).
  function marcarApuntando() {
    if (!presencia) return;
    presencia.setMeta({ apuntando: Date.now() });
    if (apuntandoTimer) clearTimeout(apuntandoTimer);
    apuntandoTimer = setTimeout(() => { if (presencia) presencia.setMeta({ apuntando: 0 }); }, 3000);
  }

  // SYNC EN VIVO (Fase B): mantiene UNA suscripción a los consumos de la primada ACTIVA (Postgres
  // Changes). Al cambiar de primada → re-suscribe; al (re)conectar el canal → re-snapshota (reconcilia
  // lo perdido). applyRemoteConsumo es idempotente (ignora el eco propio). Sin client (local/tests) → noop.
  let vivoUnsub = null, vivoPrmId = null;
  function sincronizarVivo() {
    if (!(root.Api && root.Api.subscribeConsumos)) return;
    // En el detalle siempre; en el inicio SOLO si muestra mi consumo de la primada en curso (si no, sería una cifra vieja).
    const act = Store.select.activePrimada();
    const viva = ui.view === 'home' ? Store.select.enVivo() : null;
    const p = ui.view === 'detalle' ? act : viva && View.enVivoDe(viva, ui) ? viva : null;
    const id = p ? p.id : null;
    if (id === vivoPrmId) return;                 // misma primada activa → nada que re-suscribir
    if (vivoUnsub) { try { vivoUnsub(); } catch (e) {} vivoUnsub = null; }
    vivoPrmId = id;
    if (!id) return;
    vivoUnsub = root.Api.subscribeConsumos(id, {
      onChange: (evt) => Store.actions.applyRemoteConsumo(id, evt),
      onSubscribed: () => Promise.resolve(root.Api.fetchConsumos(id)).then(rows => { if (rows) Store.actions.replaceConsumos(id, rows); }).catch(() => siFalloLeer(false)),   // sin esta lectura faltaría lo que pasó sin señal
    });
  }

  // Envuelve acciones que pueden lanzar por invariante (principal ahorrador, etc.)
  function tryAction(fn) {
    try { fn(); }
    catch (err) { View.toast(err && err.message ? err.message : 'Acción no permitida', 'err'); rerender(); }
  }

  function activeId() { const p = Store.select.activePrimada(); return p ? p.id : null; }

  // El panel de Balance del detalle arranca con su DEFAULT por estado (null → la Vista deriva: cerrada =
  // abierto, abierta = colapsado). Se resetea al entrar a una primada y al cerrar/reabrir, para que el
  // cambio de estado re-derive el default (p. ej. al cerrar, el Balance se despliega solo).
  function resetBalancePanel() { ui.balanceOpen = null; ui.asisOpen = null; ui.gananciaOpen = null; ui.pagosOpen = false; ui.cuentaAnfOpen = false; ui.balOrden = null; ui.recibos = new Set(); ui.pagoReciente = false; }   // ambos acordeones: default por estado

  /* ---------- Clicks (delegados en document) ---------- */
  function onClick(ev) {
    // IA list→detalle: no hay tab bar ni #gearBtn estático. La navegación va por data-act
    // (entrar-primada / volver-home / open-ajustes / open-config-primada). Perfil = tus iniciales (topbar home).
    const b = ev.target.closest('[data-act]'); if (!b) return;
    if (toqueCaidoEnOtro(ev, b)) { ev.preventDefault(); return; }   // preventDefault: "Cómo llegar" es un enlace
    // Android/móvil: si hay un input data-ch ENFOCADO con edición pendiente y el usuario toca una acción
    // que re-renderiza, el re-render DESTRUYE el input antes de que su evento 'change' (que en number/
    // type=number dispara al perder foco) alcance a correr → la edición se PIERDE. Caso real: el cover de
    // "Cómo fue en su momento" se editaba y, al tocar la X o el toggle de estado sin desenfocar, no se
    // commiteaba → el total seguía con el cover vigente. Lo desenfocamos primero: blur() dispara 'change'
    // SÍNCRONO → onChange commitea (setCoverPrimada → re-render) ANTES de procesar el click. (jsdom no lo
    // reproduce porque el e2e despacha 'change' a mano; en el dispositivo el blur natural no ocurría.)
    const ae = document.activeElement;
    if (ae && ae !== b && ae.matches && ae.matches('[data-ch]') && !b.contains(ae)) ae.blur();
    const act = b.dataset.act;
    const pid = b.dataset.pid;          // personaId
    const id  = b.dataset.id;           // primadaId
    const prm = activeId();
    const A = Store.actions;
    if (sesionActiva && REPETIBLES[act]) ui.intentoSel = null;   // ya lo está haciendo a mano: no se repite solo

    // GATE INVERTIDO (decisión #5): la app carga en LECTURA para cualquiera con el link; el login salta
    // SOLO al intentar ESCRIBIR. La frontera real es RLS (rechaza al anon); esto es el aviso amable.
    if (act === 'guardar-mi-llave') ui.llaveTxt = ((document.getElementById('llave-breb') || {}).value || '').trim();   // sobrevive al login
    if (WRITE_ACTS.has(act) && backendOn() && !sesionActiva) { pedirLogin(b, act); return; }

    // GUARDA ANTI-TOQUE-FANTASMA: si la lista acaba de moverse bajo el dedo al cambiar de persona (ver
    // 'activar-asis'), se descartan los consumos por un instante — el segundo toque de un doble toque
    // accidental no apunta nada. Ventana mínima y solo en ese caso.
    if ((act === 'item-plus' || act === 'item-minus') && Date.now() < bloqueoConsumoHasta) return;

    switch (act) {
      // ----- auth (hoja de login, opt-in desde el ícono de perfil) -----
      case 'login-enviar': {
        const inp = document.getElementById('login-email');
        const email = (inp && inp.value || '').trim();
        ui.loginEmail = email;
        if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { loginFalla('Revisá el correo: algo no está bien escrito.'); return; }
        b.disabled = true; pedirCodigo(); return;
      }
      case 'login-reenviar': b.disabled = true; pedirCodigo(true); return;
      // Verifica el CÓDIGO pegado → sesión EN ESTE dispositivo. El onChange (gate) cierra la hoja y carga.
      case 'login-verificar': {
        const inp = document.getElementById('login-codigo');
        const code = ui.loginCodigo = (inp && inp.value || '').replace(/\s/g, '').trim();
        if (!/^\d{4,10}$/.test(code)) { loginFalla('Escribí los números que llegaron al correo.'); return; }   // Supabase OTP = 6–10 dígitos
        b.disabled = true;
        Promise.resolve(Auth && Auth.verifyOtp(ui.loginEmail, code))
          .then(() => { ui.loginError = null; ui.loginCodigo = ''; View.toast('Sesión iniciada', 'ok'); /* onChange cierra y recarga */ })
          .catch((err) => loginFalla(err && err.message));
        return;
      }
      case 'login-reset': ui.loginEstado = 'form'; ui.loginError = null; ui.loginCodigo = ''; rerender(); enfocar('login-email'); return;

      // Borrar mi cuenta (Apple 5.1.1(v)): revoca el login + anonimiza la auditoría; el libro colectivo
      // (primadas/consumos) se CONSERVA. RPC delete_own_account. Tras el éxito, signOut → el onChange
      // del gate recarga en modo LECTURA. Distinto de "Cerrar primada" (saldar) y de "Cerrar cuenta".
      case 'borrar-mi-cuenta': {
        preguntar({ t: '¿Borrar tu cuenta?', txt: 'Se elimina tu acceso. Las cuentas de las primadas se conservan. No se puede deshacer.', si: 'Borrar mi cuenta', peligro: true }, () => Promise.resolve(root.Api && root.Api.deleteOwnAccount && root.Api.deleteOwnAccount())
          .then(() => { guardarYo(null); View.toast('Cuenta borrada'); if (Auth && Auth.signOut) Auth.signOut(); })
          .catch((err) => View.toast(err && err.message ? err.message : 'No se pudo borrar la cuenta', 'err')));
        return;
      }

      case 'cerrar-sesion':
        preguntar({ t: '¿Cerrar sesión?', txt: 'Para volver a apuntar, entrás de nuevo con tu correo.', si: 'Cerrar sesión' }, () => Auth.signOut().then(ok => { if (!ok) { View.toast('No se pudo cerrar. Revisá la señal y probá de nuevo.', 'err'); return; }
          guardarYo(null); ui.overlay = null; View.toast('Sesión cerrada'); rerender(); }));
        return;
      // Una sola vez por correo: sin esto, la app no le muestra a nadie nada de su ahorro.
      case 'confirmar-persona': {
        const c = (ui.correos || {})[pid];
        root.Api.confirmarPersona(pid, c).then(n => { if (!n) { View.toast('Ese correo cambió. Miralo de nuevo.', 'err'); cargarCorreos(); return; }
          if (ui.correosOk) ui.correosOk[pid] = true; View.toast('✓ Es el correo de ' + nomDe(pid, 'esta persona'), 'ok'); rerender(); }).catch(() => View.toast('No se pudo. Probá de nuevo en un momento.', 'err'));
        return;
      }
      case 'soltar-persona':
        preguntar({ t: `¿Ese correo no es de ${nomDe(pid, 'esta persona')}?`, txt: 'La app le vuelve a preguntar quién es.', si: 'No es suyo' }, () => root.Api.soltarPersona(pid).then(() => { if (ui.correos) delete ui.correos[pid]; if (ui.yo === pid) guardarYo(null); View.toast(nomDe(pid, 'Esta persona') + ' ya no está con ese correo', 'ok'); rerender(); cargarPerfil(); })
          .catch(() => View.toast('No se pudo. Probá de nuevo en un momento.', 'err')));
        return;

      // ----- navegación list→detalle (IA Tricount) -----
      case 'entrar-primada': {   // hero/historial del home → abre el detalle
        // La tarjeta en curso muestra TU consumo → abre tu ficha, lista para apuntar. El anfitrión apunta a todos: ve la lista.
        const pr = b.closest('.mom') ? Store.select.state().primadas.find(x => x.id === id) : null, mia = pr && View.enVivoDe(pr, ui);
        const directo = mia && pr.estado === 'abierta' && !Store.select.esPrincipal(pr, mia);
        if (directo) ui.activaPid = mia.personaId;
        entrarDetalle(id);
        if (directo) { View.mostrarFicha(mia.personaId); bloqueoConsumoHasta = Date.now() + 300; }
        return;
      }
      case 'usar-nombre': {
        const inp = b.closest('.wz-prodrow, .prod-new').querySelector('#pn-nombre, [data-wz="nombre"]');
        inp.value = b.querySelector('b').textContent;
        inp.focus(); inp.dispatchEvent(new Event('input', { bubbles: true }));
        return;
      }
      case 'usar-vendido': {
        const nom = b.dataset.nom, w = ui.wizard;
        if (w) {   // en el asistente se prende y se apaga
          wzSync();
          const es = x => root.Emojis.mismoProducto(x.nombre || '', nom), sin = w.productos.filter(x => !es(x));
          if (sin.length < w.productos.length) w.productos = sin;
          else {
            const ant = Store.select.precioAnterior(nom), i = w.productos.findIndex(x => !String(x.nombre || '').trim());
            const usados = w.productos.map(x => x.emoji), v = Store.select.vendidos([], 8).find(x => x.nombre === nom);   // el mismo emoji del botón, si está libre
            const f = { nombre: nom, emoji: v && v.emoji && !usados.includes(v.emoji) ? v.emoji : Store.select.emojiPara(nom, usados), emojiManual: false, costoNeto: ant ? ant.costoNeto : 0, precioVenta: ant ? ant.precioVenta : 0, precioDe: deCuando(ant) };
            if (i >= 0) w.productos[i] = f; else w.productos.push(f);
          }
          rerender(); return;
        }
        // En el alta llena los campos por el mismo camino que escribir el nombre, y manda sobre lo que hubiera.
        let caja = b.closest('.prod-new');
        if (!caja.querySelector('#pn-nombre')) {   // los campos estaban guardados
          ui.prodNuevo = true; rerender(); caja = document.querySelector('#overlay .prod-new');
          const bot = caja.querySelector('.prod-prev'); if (bot && bot.scrollIntoView) bot.scrollIntoView({ block: 'nearest' });
        }
        const inp = caja.querySelector('#pn-nombre');
        caja.precioManual = caja.ventaMano = caja.ventaProp = false; caja.querySelector('#pn-emoji').dataset.auto = '1';
        inp.value = nom; inp.dispatchEvent(new Event('input', { bubbles: true }));
        return;
      }
      case 'volver-home':     volverHome(); return;          // ← Inicio en la topbar del detalle
      case 'poner-cita': ui.overlay = 'config-primada'; ui.configSub = 'nombre'; rerender(); return;
      case 'ver-lugar': if (!sesionActiva) pedirLogin(b, act); return;
      case 'open-config-primada': ui.overlay = 'config-primada'; ui.configSub = null; ui.prodNuevo = false; rerender(); return;  // nombre de la primada en la topbar del detalle

      // ----- panel de Balance del detalle (debajo de la Lista viva, mismo scroll): NO escritura -----
      // Recibo de una persona en el cobro (varios pueden quedar abiertos: cerrar el anterior movería la lista bajo el dedo).
      case 'toggle-recibo':
        if (!ui.recibos) ui.recibos = new Set();
        if (ui.recibos.has(pid)) ui.recibos.delete(pid); else ui.recibos.add(pid);
        rerender(); return;
      case 'toggle-ganancia': {
        const p = Store.select.activePrimada(); if (!p) return;
        ui.gananciaOpen = !View.gananciaAbierta(p, ui, Store.select.informePrincipal(p));
        rerender(); return;
      }
      case 'toggle-cuenta-anf': ui.cuentaAnfOpen = !ui.cuentaAnfOpen; rerender(); return;
      case 'toggle-ahorro': ui.ahorroAb = ui.ahorroAb === b.dataset.k ? null : b.dataset.k; rerender(); return;
      case 'toggle-gan-primadas': ui.ganPrimadas = !ui.ganPrimadas; rerender(); return;
      case 'toggle-pagos': ui.pagosOpen = !ui.pagosOpen; rerender(); return;
      case 'toggle-rifa-reglas': ui.rifaReglas = !ui.rifaReglas; rerender(); return;
      case 'toggle-balance-panel': ui.balanceOpen = !View.balanceAbierto(Store.select.activePrimada(), ui); rerender(); return;
      case 'open-primadas':        ui.view = 'primadas'; ui.desdePrimadas = false; rerender(); cargarEliminadas(); return;
      case 'open-stats':           ui.statsAnio = b.dataset.anio; ui.overlay = 'stats'; rerender(); return;
      case 'toggle-asis-panel':    ui.asisOpen = !View.asisAbierto(Store.select.activePrimada(), ui); rerender(); return;

      // ----- compartir informe como imagen (PNG → share sheet / descarga): I/O de vista, NO escritura -----
      // ENVIAR LA CUENTA: si alguien debe y el anfitrión NO tiene llave Bre-B (ni en la primada ni en su ficha),
      // primero se la pide: una cuenta de cobro sin llave obliga a cada deudor a preguntar a dónde pagar.
      case 'compartir-informe': {
        const p = Store.select.activePrimada(); if (!p || !View.shareInforme) return;
        const inf = Store.select.informePrincipal(p);
        if (!inf.incompleta && inf.saldoPendiente > 0 && !View.llaveDe(p)) { ui.overlay = 'llave'; ui.llaveId = null; rerender(); setTimeout(() => { const i = document.getElementById('llave-breb'); if (i) i.focus(); }, 50); return; }
        View.shareInforme(p); return;
      }
      case 'guardar-llave-enviar': {
        const inp = document.getElementById('llave-breb');
        const v = ((inp && inp.value) || '').trim();
        if (!v) { View.toast('Escribí la llave', 'err'); return; }
        A.setLlavePrimada(prm, v);
        // …y también en la ficha del anfitrión, para que no se la vuelva a pedir en sus próximas primadas.
        const apL = Store.select.activePrimada();
        if (apL && apL.organizadorPrincipalId) A.setBreBPersona(apL.organizadorPrincipalId, v);
        ui.overlay = null; rerender();
        View.shareInforme(Store.select.activePrimada()); return;
      }
      // La llave SIN enviar nada: desde "Falta tu llave" del inicio o por el link con que la piden (?llave=<primada>).
      case 'open-mi-llave': ui.overlayPrevio = ui.overlay; ui.overlay = 'llave'; ui.llaveId = id; ui.llaveTxt = ''; rerender(); enfocar('llave-breb'); return;
      case 'guardar-mi-llave': {
        const v = ui.llaveTxt, pl = Store.select.state().primadas.find(x => x.id === id);
        if (!v) { View.toast('Escribí la llave', 'err'); return; }
        if (!pl || !pl.organizadorPrincipalId) return;
        // La pusieron desde otro celular mientras tanto: no se pisa, decide a dónde va la plata.
        if (View.llaveDe(pl)) { cerrarHoja(); ui.llaveId = null; ui.llaveTxt = ''; rerender(); View.toast('Esa llave ya está puesta: ' + View.llaveDe(pl)); return; }
        const anf = pl.organizadorPrincipalId;
        // En todas sus primadas en cobro que no la tenían, y en su ficha para las próximas.
        Store.select.state().primadas.filter(x => x.id === id || (x.organizadorPrincipalId === anf && Store.select.enCobro(x) && !View.llaveDe(x))).forEach(x => A.setLlavePrimada(x.id, v));
        A.setBreBPersona(anf, v); if (Store.flushQuiet) Store.flushQuiet();   // si la app se cierra enseguida, la ficha también queda
        cerrarHoja(); ui.llaveId = null; ui.llaveTxt = ''; rerender(); View.toast('✓ Llave guardada', 'ok'); return;
      }
      case 'pedir-llave': {
        const pl = Store.select.state().primadas.find(x => x.id === id); if (!pl) return;
        compartirLink(nomDe(pl.organizadorPrincipalId, 'Hola') + ', para pagarte la primada ' + (pl.fecha ? 'del ' + Util.diaMes(pl.fecha) : 'de ' + Util.monthName(pl.mesContable).toLowerCase()) + ' necesito tu llave Bre-B. Ponela en Primadapp:'); return;
      }
      case 'enviar-sin-llave': { ui.overlay = null; rerender(); View.shareInforme(Store.select.activePrimada()); return; }

      // ----- wizard "Nueva primada" (3 pasos, estado efímero en ui.wizard) — ÚNICO punto de creación -----
      // "Nueva primada" (ÚNICO punto de creación, vive en el gear › Primadas) abre el wizard SOBRE el gear.
      case 'new-primada':   ui.wizard = nuevoWizard(); rerender(); if (backendOn()) ponerAlDia({ sinConsumos: true }); return;   // la gente, como está HOY en la nube
      // Cancelar/crear cierran el wizard Y el gear que lo lanzó → vuelven a la app (no quedan en el gear).
      case 'wz-cancelar':   ui.wizard = null; ui.overlay = null; rerender(); return;
      case 'wz-atras': {
        if (!ui.wizard) return;
        // Desde "Igual que" se vuelve al paso 1 y se suelta lo copiado (empezar de cero es otra cosa).
        wzAtras();
        rerender(); return;
      }
      // "Como {la anterior}": copia sus productos (con precios) y marca a sus asistentes → una sola pantalla.
      case 'wz-como': {
        const w = ui.wizard; const ant = Store.select.primadaAnterior(); if (!w || !ant) return;
        wzSync();
        w.productos = (ant.productos || []).map(x => ({ emoji: x.emoji, nombre: x.nombre, costoNeto: x.costoNeto, precioVenta: x.precioVenta, emojiManual: true, precioManual: true }));
        w.candidatos = (ant.asistencias || []).map(a => a.personaId).filter(id => { const x = Store.select.persona(id); return x && !x.oculta; });
        w.invitar = w.candidatos.slice(); w.coorg = [];
        w.paso = 'rev'; rerender(); return;
      }
      case 'wz-toggle-inv': {
        const w = ui.wizard; if (!w) return;
        const i = w.invitar.indexOf(pid);
        if (i >= 0) w.invitar.splice(i, 1); else w.invitar.push(pid);
        rerender(); return;
      }
      case 'wz-elegir': if (ui.wizard) { ui.wizard.eligiendo = true; rerender(); } return;
      case 'wz-anfitrion': if (ui.wizard) { ui.wizard.principalId = pid; ui.wizard.eligiendo = false; rerender(); } return;
      // El primero que se toca recibe los pagos; al quitarlo, pasa a recibirlos el siguiente.
      case 'wz-org': {
        const w = ui.wizard; if (!w) return;
        const org = [w.principalId].concat(w.coorg).filter(Boolean), i = org.indexOf(pid);
        if (i >= 0) org.splice(i, 1); else org.push(pid);
        w.principalId = org.shift() || ''; w.coorg = org;
        rerender(); return;
      }
      // wzSync ANTES de mutar la lista: si no, el re-render reconstruye desde el modelo viejo y se
      // pierde lo tecleado (nombre + emoji) en las demás filas.
      case 'wz-prod-add':    if (ui.wizard) { wzSync(); const x = { emoji: '', nombre: '', costoNeto: 0, precioVenta: 0, emojiManual: false }; ui.wizard.productos.push(x); abrirProd(ui.wizard, x); rerender(); const n = document.querySelector('.wz-prodrow:last-child [data-wz="nombre"]'); if (n) n.focus(); } return;
      case 'wz-prod-remove': if (ui.wizard) { wzSync(); ui.wizard.productos.splice(Number(b.dataset.i), 1); } rerender(); return;
      case 'wz-prod-abrir': { const w = ui.wizard; if (!w) return; wzSync(); const x = w.productos[Number(b.dataset.i)]; abrirProd(w, x && !x.abierto ? x : null); rerender();
        const f = document.querySelector('.wz-prodrow [data-wz="costoNeto"]'); if (f && f.scrollIntoView) f.closest('.wz-prodrow').scrollIntoView({ block: 'nearest' }); return; }
      // El mes que se ve es el de la primada; pasar de mes suelta el día elegido (lo dice el renglón de abajo).
      case 'wz-mes': { const w = ui.wizard; if (!w) return; wzSync(); const [y, m] = w.mesContable.split('-').map(Number), d = new Date(y, m - 1 + Number(b.dataset.id), 1);
        w.mesContable = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'); w.fecha = ''; rerender(); return; }
      case 'wz-dia': { const w = ui.wizard; if (!w) return; wzSync(); w.fecha = w.fecha === b.dataset.id ? '' : b.dataset.id; rerender(); return; }
      case 'wz-siguiente': {
        const w = ui.wizard; if (!w) return;
        if (ev.detail && Date.now() - pasoHace < 350) return;   // doble toque: se saltaba los productos sin mostrarlos
        // sincronizar inputs del paso actual antes de avanzar (los selects/date no disparan change si no se tocaron)
        wzSync();
        if (w.paso === 1) {
          if (!w.principalId) { View.toast('Elegí el anfitrión', 'err'); return; }
          const per = Store.select.persona(w.principalId);
          if (!per) { View.toast('Elegí el anfitrión', 'err'); return; }
        }
        if (w.paso === 2) {
          w.productos = w.productos.filter(p => (p.nombre || '').trim());   // descarta filas vacías
          if (!w.productos.length) { View.toast('Agregá al menos un producto', 'err'); return; }
        }
        w.paso++; pasoHace = Date.now(); rerender(); return;
      }
      case 'wz-crear': {
        const w = ui.wizard; if (!w) return;
        wzSync();
        if (w.paso === 'rev') {
          if (!w.principalId) { View.toast('Elegí el anfitrión', 'err'); return; }
          const per = Store.select.persona(w.principalId);
          if (!per) { View.toast('Elegí el anfitrión', 'err'); return; }
          // De este mes y sin día no se sabe si ya fue (se marcan asistentes) o si viene (se les pregunta): daba a todos por confirmados.
          if (!w.fecha && w.mesContable === Util.mesDeFiesta()) { View.toast('Poné el día: así sabemos si preguntar quién va', 'err'); const c = document.getElementById('wz-cal'); if (c && c.scrollIntoView) c.scrollIntoView({ block: 'nearest' }); return; }
        }
        try {
          const id = A.createPrimada({
            // La que todavía no llega: a los de la anterior se les PREGUNTA (quedan "Sin responder"), no se dan por hechos.
            asistentes: w.paso === 'rev' && !Store.select.porVenir({ fecha: w.fecha, mesContable: w.mesContable }) ? w.invitar.slice() : [],
            principalId: w.principalId,
            organizadores: [w.principalId].concat(w.coorg),
            productos: w.productos.filter(p => (p.nombre || '').trim()),
            fecha: w.fecha, mesContable: w.mesContable,
          });
          ui.view = 'detalle'; ui.desdePrimadas = false;   // antes de soltar el wizard: pasar por el inicio dejaba un "atrás" en camino
          ui.wizard = null;                // cierra wizard → aterriza DENTRO de la primada nueva (detalle)
          entrarDetalle(id);               // selecciona + fija cara + ui.view='detalle' + pushState + render
          View.toast('Primada creada');
        } catch (err) { View.toast(err && err.message ? err.message : 'No se pudo crear', 'err'); }
        return;
      }
      // Configurar: entrar a una fila / volver a la lista.
      case 'ver-vendidos':     ui.prodNuevo = 'ya'; rerender(); return;
      case 'otro-producto':    ui.prodNuevo = true; rerender(); enfocar('pn-nombre'); return;
      case 'config-sub':       ui.configSub = b.dataset.sub || null; ui.prodNuevo = false; rerender(); return;
      case 'config-persona':   ui.configSub = 'persona'; ui.configPid = pid; rerender(); return;
      // Acciones destructivas: con confirmación (la cuenta cerrada congela consumos).
      // cerrar/reabrir cambian el ESTADO → la cara por defecto cambia. La acción commitea y dispara un
      // rerender por el subscribe, pero con la cara aún vieja; fijamos la cara y RE-renderizamos explícito
      // (return) para que el pintado final refleje el nuevo estado (cerrada → 'balance', abierta → 'operacion').
      // Se invoca desde el banner "Todos pagaron" (atajo feliz) Y desde el "···" de la primada. INVARIANTE #4:
      // cerrar CONGELA la cuenta pero sigue aceptando pagos → cerrar con deuda pendiente es un caso VÁLIDO
      // (se cierra el evento, la gente paga después). Por eso el menú ofrece cerrar siempre, no solo al saldar.
      case 'cerrar-primada': {
        // La confirmación NOMBRA la deuda: cerrar con saldo pendiente es válido (INV#4) pero el anfitrión
        // debe saber con qué está cerrando. Sin deuda, la pregunta corta de siempre.
        const pC = (Store.select.state().primadas || []).find(x => x.id === id);
        const pend = pC ? Store.select.informePrincipal(pC).saldoPendiente : 0;
        preguntar({ t: '¿Cerrar la cuenta?', txt: pend > 0 ? 'Solo quedan los pagos: faltan ' + Util.peso(pend) + '.' : 'Ya no se puede apuntar nada más.', si: 'Cerrar la cuenta' }, () => {
          ui.autoCerrada = null; A.cerrarPrimada(id); resetBalancePanel(); ui.overlay = null; View.toast('Cuenta cerrada'); rerender();
        });
        return;
      }
      case 'reabrir-primada':  ui.autoCerrada = null; A.reabrirPrimada(id); resetBalancePanel(); ui.overlay = null; View.toast('Cuenta reabierta'); rerender(); return;
      case 'borrar-primada':
        const pB = (Store.select.state().primadas || []).find(x => x.id === id);
        const nB = pB ? String(pB.nombre || '').replace(/^primada\s+/i, '').trim() : '';
        preguntar({ t: nB ? '¿Eliminar «' + nB + '»?' : '¿Eliminar esta primada?', txt: backendOn() ? 'Se puede recuperar durante 30 días, al final de Primadas.' : 'Se pierden sus consumos y pagos. No se puede deshacer.', si: 'Eliminar la primada', peligro: true }, () => {
          A.borrarPrimada(id); subir(); if (!Store.select.state().primadas.length) ui.view = 'home'; ui.overlay = null; ui.configSub = null; View.toast('Primada eliminada'); rerender(); cargarEliminadas();
        });
        return;
      case 'recuperar-primada': {
        b.disabled = true;
        const x = (ui.eliminadas || []).find(y => String(y.id) === id);
        root.Api.recuperar(Number(id)).then(() => Store.refrescar()).then(() => {
          ui.eliminadas = (ui.eliminadas || []).filter(y => y !== x); rerender();
          View.toast(x ? '✓ Recuperada: ' + x.nombre : '✓ Recuperada', 'ok'); cargarEliminadas();
        }).catch(() => { b.disabled = false; View.toast('No se pudo recuperar. Probá de nuevo', 'err'); });
        return;
      }

      // ----- asistencias -----
      // "+ Agregar" abre la hoja simple del directorio (overlay 'add-asis').
      // Producto nuevo desde la ficha de una persona (hoja 'add-prod'): crea el producto y le apunta 1.
      case 'open-add-prod': ui.overlay = 'add-prod'; ui.prodNuevo = false; ui.addProdPid = pid || null; rerender(); setTimeout(() => { const n = document.getElementById('pn-nombre'); if (n && !document.querySelector('#overlay .ya')) n.focus(); }, 50); return;   // con los ya vendidos a la vista, el teclado los taparía
      case 'open-add-asis': ui.desdeConfig = ui.overlay === 'config-primada'; ui.overlay = 'add-asis'; ui.nuevoAsis = false; ui.nuevoAsisNombre = ''; ui.nuevoAsisEstado = 'invitado'; rerender(); return;
      // ALTA EN LÍNEA de alguien que no está en el directorio, SIN salir de la hoja (antes: 9 toques y 3
      // pantallas hasta Ajustes). Default INVITADO: el que llega de sorpresa casi siempre lo es, y marcarlo
      // ahorrador por descuido lo mete al REPARTO y le cobra el cover que no es.
      case 'open-nuevo-asis': ui.nuevoAsis = true; ui.nuevoAsisEstado = ui.nuevoAsisEstado || 'invitado'; rerender(); enfocar('na-nombre'); return;
      // Al cambiar de chip se RE-RENDERIZA: hay que preservar lo ya tecleado o se pierde el nombre.
      case 'set-nuevo-asis-estado': {
        const inp = document.getElementById('na-nombre');
        ui.nuevoAsisNombre = inp ? inp.value : (ui.nuevoAsisNombre || '');
        ui.nuevoAsisEstado = (b.dataset.estado === 'ahorrador') ? 'ahorrador' : 'invitado';
        rerender(); return;
      }
      case 'add-asis-nuevo': {
        const inp = document.getElementById('na-nombre');
        const nombre = ((inp && inp.value) || '').trim();
        if (!nombre) { if (Date.now() - altaHace > 600) View.toast('Escribí el nombre', 'err'); return; }   // el segundo de un doble toque: ya quedó
        const estado = (ui.nuevoAsisEstado === 'ahorrador') ? 'ahorrador' : 'invitado';
        // El campo se limpia ANTES de mutar: cada acción commitea y el commit YA dispara un render con el
        // `ui` que haya en ese momento (si se limpia después, el input se repinta con el nombre viejo).
        ui.nuevoAsisNombre = '';                 // el form queda abierto para sumar varios
        const nuevoId = A.addPersona({ nombre, estado });
        A.addAsistencia(prm, nuevoId);           // entra a ESTA primada de una: es a lo que se vino
        View.toast(nombre + ' agregado'); altaHace = Date.now();
        rerender(); enfocar('na-nombre');   // la hoja sigue abierta para sumar más: el teclado no se cierra
        return;
      }
      // "+ Exonerar cover" (cortesía): hoja para elegir a quién no cobrarle cover (toggle por asistente).
      case 'open-exonerar': ui.desdeConfig = ui.overlay === 'config-primada'; ui.overlay = 'exonerar'; rerender(); return;
      // En la hoja: cada fila lleva data-pid → agregar y quedarse en la hoja para sumar varios.
      case 'add-asistencia': { if (pid) A.addAsistencia(prm, pid); break; }
      // CORTESÍA (exonerar el cover): toggle "Sin cover" por asistente en Configurar (ya no se decide al agregar).
      case 'toggle-exonerado': { if (pid) A.toggleCoverExonerado(prm, pid); break; }
      // "Hacer principal" (fix mínimo de primada incompleta): asigna el rol principal a un ahorrador.
      // INVARIANTE #2: setRol('principal') lanza si el snapshot no es ahorrador → tryAction avisa.
      case 'hacer-principal':
        { // Reemplazar a un anfitrión mueve la llave y el reembolso: se confirma con los dos nombres.
          const ph = Store.select.activePrimada(), antes = ph && ph.organizadorPrincipalId;
          const cambiar = () => {
            ui.configSub = null;   // antes de mutar: el commit ya re-renderiza
            tryAction(() => { A.setRol(prm, pid, 'principal'); View.toast(nomDe(pid, 'Esa persona') + ' recibe los pagos', 'ok'); }); rerender();
          };
          if (!antes) { cambiar(); return; }
          preguntar({ t: '¿Cambiar el anfitrión de ' + nomDe(antes, 'esta persona') + ' a ' + nomDe(pid, 'esta persona') + '?', txt: nomDe(pid, 'Esta persona') + ' va a recibir los pagos y el reembolso de lo que puso ' + nomDe(antes, 'quien estaba') + '. ' + nomDe(antes, 'Quien estaba') + ' sigue organizando, sin pagar cover.', si: 'Cambiar a ' + nomDe(pid, 'esta persona') }, cambiar);
          return;
        }
      // Deshace un anfitrión puesto por error (o un co-organizador): vuelve a ser un asistente y paga su cover.
      case 'ya-no-organiza': {
        A.setRol(prm, pid, 'asistente');
        const pn = Store.select.activePrimada(), an = pn && pn.asistencias.find(x => x.personaId === pid), cov = an ? Store.select.coverDe(pn, an) : 0;
        View.toast(nomDe(pid, 'Esta persona') + ' ya no organiza' + (!cov ? '' : an.pagado ? '. Figura como pagado: revisá si pagó el cover de ' + Util.peso(cov) : ': paga cover de ' + Util.peso(cov)), 'ok'); break;
      }
      // Registro histórico (v7): estado de un asistente EN ESE MOMENTO (Configurar › persona).
      // INV#2: el anfitrión no puede quedar invitado → tryAction avisa.
      case 'set-estado-momento': tryAction(() => { A.setEstadoEnEseMomento(prm, pid, b.dataset.estado);
        View.toast(nomDe(pid, 'Esta persona') + ': ' + b.dataset.estado + ' en esta primada', 'ok'); }); break;
      // "Quitar" / [✕] vive en Configurar (no en operación) y pide confirmación.
      case 'remove-asistencia':
        const apQ = Store.select.activePrimada();
        const tieneCons = !!(apQ && (apQ.consumos || []).some(x => x.personaId === pid));
        const aQ = apQ && apQ.asistencias.find(x => x.personaId === pid), pagoQ = aQ && aQ.pagado && aQ.rol !== 'principal' ? Store.select.totalAsistencia(apQ, aQ) : 0;
        preguntar({ t: '¿Quitar a ' + nomDe(pid, 'esta persona') + '?', txt: 'Sale de esta primada' + (tieneCons ? ' y se borran sus consumos' : '') + '.' + (pagoQ ? ' Ya pagó ' + Util.peso(pagoQ) + ': ese pago también se borra.' : ''), si: 'Quitar a ' + nomDe(pid, 'esta persona'), peligro: true },
          () => { ui.configSub = 'asistentes'; A.removeAsistencia(prm, pid); if (ui.activaPid === pid) ui.activaPid = null; rerender(); });
        return;
      // MODELO 3 — Lista viva: el chip (consumido o disponible) usa item-plus/minus directo (changeItem).
      // El disponible 0→1 también es item-plus (ya no hay "add-item" ni picker aparte).
      // El destello va DESPUÉS de la acción: changeItem commitea y el commit ya re-renderizó, así que los
      // nodos están frescos. Confirma lo que acaba de pasar (antes apuntar no avisaba nada).
      case 'item-plus':         A.changeItem(prm, pid, b.dataset.prod, +1); vibrar(); marcarApuntando(); View.flashConsumo(pid, b.dataset.prod); break;
      case 'item-minus':        A.changeItem(prm, pid, b.dataset.prod, -1); vibrar(); marcarApuntando(); View.flashConsumo(pid, b.dataset.prod); break;

      // ----- Una ronda: varios productos, cada uno para quienes lo pidieron. `sel` = 'persona|producto'; `espera` = gente
      // marcada antes de elegir qué. Volver a tocar el ÚNICO producto suelta a los suyos (era otro); si hay más, solo lo desactiva. -----
      case 'open-ronda':  ui.overlay = 'ronda'; ui.ronda = nuevaRonda(); rerender(); return;
      case 'ronda-prod': {
        const r = rondaAlDia(), x = b.dataset.prod, as = Store.select.activePrimada().asistencias;
        if (r.prod === x) { if ([...r.sel].every(k => k.split('|')[1] === x)) as.forEach(a => { if (r.sel.delete(a.personaId + '|' + x)) r.espera.add(a.personaId); }); r.prod = null; }
        else { r.prod = x; r.espera.forEach(q => r.sel.add(q + '|' + x)); r.espera.clear(); }
        rerender(); return;
      }
      case 'ronda-quien': {
        const r = rondaAlDia(), conj = r.prod ? r.sel : r.espera, k = r.prod ? pid + '|' + r.prod : pid;
        if (!conj.delete(k)) {
          // Sin producto activo, tocar a quien ya tiene lo suyo lo desmarca.
          const suyos = r.prod ? [] : [...r.sel].filter(z => z.startsWith(pid + '|'));
          if (suyos.length) suyos.forEach(z => r.sel.delete(z)); else conj.add(k);
        }
        rerender(); return;
      }
      case 'ronda-todos': {
        // Con un producto activo, "Todos" es para ese producto; sin producto, para la gente (y "Ninguno" la suelta entera).
        const r = rondaAlDia(), pids = Store.select.activePrimada().asistencias.map(a => a.personaId);
        if (r.prod) { const ks = pids.map(x => x + '|' + r.prod), hay = ks.every(k => r.sel.has(k)); ks.forEach(k => { if (hay) r.sel.delete(k); else r.sel.add(k); }); }
        else {
          const tiene = new Set([...r.sel].map(k => k.split('|')[0]).concat([...r.espera]));
          if (pids.every(x => tiene.has(x))) { r.sel.clear(); r.espera.clear(); } else pids.forEach(x => { if (!tiene.has(x)) r.espera.add(x); });
        }
        rerender(); return;
      }
      case 'ronda-otra': { const pr = new Set([...ui.rondaUlt.sel].map(k => k.split('|')[1])); Object.assign(ui.ronda, { prod: pr.size === 1 ? [...pr][0] : null, sel: new Set(ui.rondaUlt.sel), espera: new Set() }); } rerender(); return;
      case 'apuntar-ronda': {
        const r = ui.ronda, ap = Store.select.activePrimada(); if (!ap || !r) return;
        const ped = ap.productos.map(pr => ({ pr, pids: ap.asistencias.map(a => a.personaId).filter(x => r.sel.has(x + '|' + pr.id)) })).filter(x => x.pids.length);
        if (!ped.length) return;
        ui.overlay = null; ui.ronda = null;                 // antes de mutar: cada commit re-renderiza
        // Quien ya había pagado queda con un consumo que nadie cobró: se NOMBRA, no se decide por el anfitrión.
        const yaPagaron = ap.asistencias.filter(a => a.pagado && !Store.select.esPrincipal(ap, a) && ped.some(x => x.pids.includes(a.personaId))).map(a => a.personaId);
        const n = ped.reduce((t, x) => t + A.apuntarRonda(prm, x.pr.id, x.pids), 0);
        ui.rondaUlt = { prm, sel: new Set(r.sel) };
        marcarApuntando();
        if (n) vibrar();
        if (n) View.toast('Apuntado: ' + ped.map(({ pr, pids }) => (pr.emoji && pr.emoji !== '•' ? pr.emoji + ' ' : '') + (ped.length === 1 || !pr.emoji || pr.emoji === '•' ? pr.nombre + ' ' : '') + '×' + pids.length).join(', ') + (yaPagaron.length ? '. Ya había pagado: ' + yaPagaron.map(x => nomDe(x, '')).join(', ') : ''), 'ok');
        else View.toast('No se apuntó nada', 'err');
        rerender(); return;
      }
      // ----- Lo último apuntado: la lista se toma al abrir y queda fija (tocar "Ver N nuevos" la vuelve a tomar) -----
      case 'open-ultimo': {
        const ap = Store.select.activePrimada(); if (!ap) return;
        ui.overlay = 'ultimo'; ui.ultFijo = Store.select.ultimosConsumos(ap); ui.ultNuevo = {}; cargarApuntadores(); rerender(); return;
      }
      case 'quitar-consumo': {
        const ap = Store.select.activePrimada(); if (!ap) return;
        if (!A.quitarConsumo(ap.id, ui.ultNuevo[id] || id)) View.toast(ap.estado === 'cerrada' ? 'La cuenta está cerrada' : 'Ya lo habían deshecho', 'err');
        marcarApuntando(); rerender(); return;
      }
      case 'rehacer-consumo': {
        const ap = Store.select.activePrimada(), f = (ui.ultFijo || []).find(x => x.id === id); if (!ap || !f) return;
        const antes = ap.consumos.length; ui.ultNuevo[id] = null; A.changeItem(ap.id, f.personaId, f.productoId, +1);
        const q = Store.select.activePrimada().consumos; if (q.length > antes) ui.ultNuevo[id] = q[q.length - 1].id;
        marcarApuntando(); rerender(); return;
      }
      // ----- Lista viva: activar/colapsar la persona (UNA a la vez). Tap otra reemplaza (colapsa la anterior). -----
      case 'activar-asis': {
        // Se mide ANTES del re-render dónde estaba la fila tocada; después la Vista compensa el scroll para
        // que no se mueva (al colapsar la ficha anterior, ~716px, la fila saltaba hacia arriba bajo el dedo).
        const topAntes = b.getBoundingClientRect().top;
        ui.activaPid = (ui.activaPid === pid) ? null : pid;
        rerender();
        // Si el ancla NO pudo compensar (no había scroll arriba), la fila se movió igual y bajo el dedo puede
        // quedar un `+1`. Se ignoran los consumos por un instante: el segundo toque de un doble toque
        // accidental no apunta nada. Es una ventana mínima y SOLO tras un cambio de persona que se movió.
        if (View.anclarFila(pid, topAntes)) bloqueoConsumoHasta = Date.now() + 300;
        const dura = ui.activaPid ? View.subirFicha(pid) : 0;
        if (dura) bloqueoConsumoHasta = Date.now() + dura;
        return;
      }
      // ----- gestión de productos del evento (en el overlay Configurar) -----
      case 'remove-producto': {
        const p = Store.select.activePrimada(), pr = p && p.productos.find(x => x.id === id); if (!pr) return;
        const n = p.consumos.filter(c => c.productoId === id).reduce((s, c) => s + c.cantidad, 0);
        const quitar = () => { A.removeProducto(prm, id); rerender(); };
        if (!n) { quitar(); return; }
        preguntar({ t: `¿Quitar ${pr.nombre}?`, txt: `Se ${n === 1 ? 'borra 1 consumo ya apuntado' : 'borran ' + n + ' consumos ya apuntados'}: ${Util.peso(n * pr.precioVenta)} menos en la cuenta.`, si: 'Quitar ' + pr.nombre, peligro: true }, quitar);
        return;
      }
      case 'add-producto': {
        // Sugerido (no puesto a mano) → lo decide el Store al guardar, con lo que haya en ESE momento: nunca choca.
        const emojiEl = document.getElementById('pn-emoji') || { value: '', dataset: {} };
        const emoji = emojiEl.dataset.auto === '0' ? emojiEl.value.trim() : '';
        const nombre = ((document.getElementById('pn-nombre') || {}).value || '').trim();
        const costoNeto = Util.precio((document.getElementById('pn-costo') || {}).value);
        const precioVenta = Util.precio((document.getElementById('pn-venta') || {}).value);
        if (!nombre) { View.toast('Escribí el nombre', 'err'); return; }
        try {
          const nuevoId = A.addProducto(prm, { nombre, emoji, costoNeto, precioVenta });
          const nuevo = ((Store.select.activePrimada() || {}).productos || []).find(x => x.id === nuevoId) || { nombre, emoji };
          // Desde la ficha de una persona: además de crearlo, se le APUNTA 1 (es a lo que se abrió la hoja).
          if (pid && nuevoId) {
            ui.overlay = null; ui.addProdPid = null;
            A.changeItem(prm, pid, nuevoId, +1);
            rerender();
            vibrar(); View.flashConsumo(pid, nuevoId);
            View.toast(nuevo.emoji + ' ' + nuevo.nombre + ' agregado · 1 a ' + ((Store.select.persona(pid) || {}).nombre || ''), 'ok');
            return;
          }
          View.toast(nuevo.emoji + ' ' + nuevo.nombre + ' agregado');
          enfocar('pn-nombre');   // listo para cargar el siguiente
        } catch (err) { View.toast(err && err.message ? err.message : 'No se pudo agregar', 'err'); }
        break;
      }

      // ----- pago BINARIO (válido AUNQUE la primada esté cerrada: los pagos llegan después) -----
      // "Pagar" abre la hoja con la llave Bre-B del principal; "Ya pagué" marca pagado; "Deshacer" revierte.
      case 'open-pagar':    ui.overlay = 'pagar'; ui.pagarPid = pid; rerender(); return;
      case 'marcar-pagado': {
        const antes = Store.select.informePrincipal(Store.select.activePrimada()).saldoPendiente;
        const mia = ui.yo === pid, nom = nomDe(pid, 'Alguien');
        // La cuenta de OTRO es un círculo, como en Por cobrar: la hoja se queda y otro toque lo deshace.
        const suya = Store.select.activePrimada().asistencias.find(x => x.personaId === pid);
        if (!mia && suya && suya.pagado) { const f = pagar(prm, pid, false); View.toast(nom + ' vuelve a deber ' + Util.peso(totalDe(pid)) + f); rerender(); return; }
        const fin = pagar(prm, pid, true); if (mia) { ui.overlay = null; ui.pagarPid = null; }
        View.toast('✓ ' + nom + ' pagó ' + Util.peso(totalDe(pid)) + fin, 'ok');
        // Si este pago SALDÓ la última deuda (saldoPendiente >0 → 0): cierra la ficha del asistente,
        // COLAPSA la sección Asistentes y DESPLIEGA el Balance —el documento de cierre. Acordeones simétricos.
        const despues = Store.select.informePrincipal(Store.select.activePrimada()).saldoPendiente;
        if (antes > 0 && despues === 0) { ui.activaPid = null; ui.asisOpen = false; ui.balanceOpen = true; }
        rerender(); return;
      }
      case 'set-no-pagado': { const fin = pagar(prm, pid, false); View.toast(nomDe(pid, 'Alguien') + ' vuelve a deber ' + Util.peso(totalDe(pid)) + fin); break; }
      // CHECK de pago en la FILA: un toque marca/desmarca, sin abrir la hoja "Pagar" (que es para QUIEN PAGA,
      // porque necesita la llave). Este es el gesto del ANFITRIÓN chuleando quién pagó. Mismo cierre simétrico
      // que "Ya pagué" cuando se salda al ÚLTIMO deudor: colapsa Asistentes y despliega el Balance.
      case 'toggle-pagado': {
        ui.pagoReciente = true;   // reserva el alto de lo que se oculta al cobrar al último
        const ap = Store.select.activePrimada();
        const asis = ap && (ap.asistencias || []).find(x => x.personaId === pid);
        if (!asis) return;
        const eraPagado = !!asis.pagado;
        if (Date.now() < bloqueoPagoHasta) return;
        const topAntes = b.getBoundingClientRect ? b.getBoundingClientRect().top : null;
        const antes = Store.select.informePrincipal(ap).saldoPendiente;
        const fin = pagar(prm, pid, !eraPagado);
        const nom = nomDe(pid, 'Alguien');
        // Con la CIFRA: el riesgo del toque accidental en el Balance se asumió porque "avisa con toast";
        // con el monto a la vista, el error se ve en el momento.
        if (eraPagado) View.toast(nom + ' vuelve a deber ' + Util.peso(totalDe(pid)) + fin);
        else View.toast('✓ ' + nom + ' pagó ' + Util.peso(totalDe(pid)) + fin, 'ok');
        const despues = Store.select.informePrincipal(Store.select.activePrimada()).saldoPendiente;
        if (!eraPagado && antes > 0 && despues === 0) { ui.activaPid = null; ui.asisOpen = false; ui.balanceOpen = true; }
        rerender();
        // Saldar al último pliega Asistentes y quita la llave: lo de arriba cambia de alto. La fila tocada se queda
        // bajo el dedo; si no hubo scroll para compensar, se ignora un segundo toque inmediato.
        if (View.anclarNodo(`.bal-pay[data-pid="${pid}"]`, topAntes)) bloqueoPagoHasta = Date.now() + 300;
        return;
      }
      case 'toggle-entrega': {
        if (Date.now() < bloqueoPagoHasta) return;
        const cual = id || prm, ent = Store.select.entregaDe(Store.select.state().primadas.find(x => x.id === cual)); if (!ent) return;
        if (ui.overlay === 'cierre') cerrarHoja();
        A.setEntrega(cual, !ent.hecha);
        View.toast(ent.hecha ? 'Falta entregar ' + Util.peso(ent.monto) + ' al Tesorero' : '✓ Entregaste ' + Util.peso(ent.monto) + ' al Tesorero', ent.hecha ? undefined : 'ok'); return;
      }
      // ----- La cuenta de UNA persona (todas sus primadas) -----
      case 'responder': {
        const va = b.dataset.estado === 'va';
        const cual = id || prm;   // desde el inicio es la de la tarjeta, no la última abierta
        if (!A.responderAsistencia(cual, pid, va)) {
          if (Store.select.porVenir(Store.select.state().primadas.find(x => x.id === cual))) View.toast('Ya pagaste: pedile al anfitrión que te quite', 'err');
          else { View.toast('Esa primada ya empezó', 'err'); rerender(); }
          return;
        }
        View.toast(va ? '✓ Quedaste en la lista' : 'Listo: no vas', 'ok'); ofrecerAvisos(pid); return;
      }
      case 'preguntar-grupo': {
        const q = Store.select.activePrimada(); if (!q) return;
        const dir = Store.select.direccionDe(q);
        compartirLink((View.primadaDe(q) + (q.fecha ? ', el ' + Util.diaMes(q.fecha) + (q.hora ? ' ' + Util.aLas(q.hora) : '') + (dir ? ', en ' + dir : '') : ', en ' + Util.monthName(q.mesContable).toLowerCase())).replace(/\.$/, '') + '. ¿Vas? Respondé en Primadapp:'); return;
      }
      case 'al-calendario': {
        const q = Store.select.state().primadas.find(x => x.id === id); if (!q) return;
        root.open(Util.evento({ titulo: View.primadaDe(q), fecha: q.fecha, hora: q.hora, lugar: Store.select.direccionDe(q), link: location.origin + location.pathname + '?primada=' + encodeURIComponent(q.id) }), '_blank', 'noopener');
        return;
      }
      case 'avisos-si':     b.disabled = true; Avisos.encender().then(ok => { cerrarHoja(); avisosYa(); rerender(); View.toast(ok ? '✓ Avisos activados' : 'Quedaron apagados. Se prenden en tu Perfil', ok ? 'ok' : undefined); }); return;
      case 'avisos-no':     cerrarHoja(); rerender(); return;
      case 'toggle-avisos':
        if (Avisos.pref() === 'si') { Avisos.apagar(); avisosYa(); View.toast('Avisos apagados'); rerender(); refoco(act); return; }
        Avisos.encender().then(ok => { avisosYa(); View.toast(ok ? '✓ Avisos activados' : 'Activalos en los ajustes del teléfono', ok ? 'ok' : 'err'); rerender(); refoco(act); }); return;
      case 'toggle-letra':  ui.letra = ui.letra === 'grande' ? 'normal' : 'grande'; try { localStorage.setItem(LETRA_KEY, ui.letra); } catch (_) {} root.__letra(ui.letra === 'grande'); rerender(); refoco(act); return;
      case 'open-recap':    pedirRecap(id); return;
      case 'recap-general': { const an = ui.recapTras; ui.overlay = null; abrirRecap(an, null); return; }
      case 'open-rifa': ui.overlay = 'rifa'; ui.rifaMes = null; ui.rifaReglas = false; rerender(); return;
      case 'open-ganancias': ui.ganPrimadas = false; ui.ahorroAb = null; ui.overlay = 'ganancias'; rerender(); return;
      case 'open-yo':       if (backendOn() && !sesionActiva) { pedirLogin(b, act); return; } ui.yoDesde = ui.overlay === 'ajustes'; ui.overlay = 'yo'; rerender(); return;
      case 'set-yo':        { const an = ui.recapTras; if (an) { ui.overlay = null; abrirRecap(an, pid); }
        else if (backendOn() && !b.closest('.yo-card')) preguntar({ t: `¿Sos ${nomDe(pid, 'esta persona')}?`, txt: 'Tu correo queda con ese nombre.', si: 'Sí, soy ' + nomDe(pid, 'esta persona') }, () => elegirYo(pid, b));
        else elegirYo(pid, b); return; }   // el recap se mira sin cuenta: ahí no se une nada
      case 'yo-saltar':     ui.cobrarFijo = null; guardarYo('-', sesionActiva ? ultimoUid : null); ui.overlay = null; rerender(); return;
      case 'open-cobrar':   ui.overlay = 'cobrar'; rerender(); return;
      case 'open-cuenta':   ui.cuentaDesde = ui.overlay === 'cobrar' ? 'cobrar' : null; ui.overlay = 'cuenta'; ui.cuentaPid = pid; ui.cuentaLink = null; ui.cuentaAbierta = null; ui.cuentaFijo = null; rerender(); return;
      case 'cuenta-detalle': ui.cuentaAbierta = ui.cuentaAbierta === id ? null : id; rerender(); refoco(`cuenta-detalle"][data-id="${id}`); return;
      // CÍRCULO de "Por cobrar": el mismo gesto del Balance, sobre la primada de ESA fila (no la activa).
      case 'cobrar-pagado': {
        if (Date.now() < bloqueoPagoHasta) return;
        const p = (Store.select.state().primadas || []).find(x => x.id === id);
        const a = p && (p.asistencias || []).find(x => x.personaId === pid);
        if (!a) return;
        const era = !!a.pagado, monto = Util.peso(Store.select.totalAsistencia(p, a)), nom = nomDe(pid, 'Alguien');
        const topAntes = b.getBoundingClientRect ? b.getBoundingClientRect().top : null;
        const fin = pagar(id, pid, !era);
        View.toast((era ? nom + ' vuelve a deber ' + monto : '✓ ' + nom + ' pagó ' + monto) + fin, era ? undefined : 'ok');
        rerender();
        if (View.anclarNodo(`.cobrar-pay[data-pid="${pid}"][data-id="${id}"]`, topAntes)) bloqueoPagoHasta = Date.now() + 300;
        return;
      }
      case 'cuenta-pagado': {
        const p = (Store.select.state().primadas || []).find(x => x.id === id);
        const a = p && (p.asistencias || []).find(x => x.personaId === pid);
        if (!a) return;
        const monto = Store.select.totalAsistencia(p, a);
        const circ = b.classList.contains('cuenta-pay'), era = circ && !!a.pagado, nom = nomDe(pid, 'Alguien');
        if (circ && Date.now() < bloqueoPagoHasta) return;
        const topAntes = circ ? b.getBoundingClientRect().top : null;
        if (circ && !ui.cuentaFijo) ui.cuentaFijo = Store.select.cuentaDe(pid).map(x => x.primada.id);
        const fin = pagar(id, pid, !era);
        View.toast((era ? nom + ' vuelve a deber ' : '✓ ' + nom + ' pagó ') + Util.peso(monto) + fin, era ? undefined : 'ok');
        if (!era) ofrecerAvisos(pid);
        rerender();
        if (circ && View.anclarNodo(`.cuenta-pay[data-id="${id}"]`, topAntes)) bloqueoPagoHasta = Date.now() + 300;
        return;
      }
      // La cuenta de esa persona, en imagen, como el informe. (El link ?cuenta=<id> que ya se mandó sigue abriendo su hoja.)
      case 'enviar-cuenta': View.shareCuenta(pid); return;
      case 'copiar-monto':
      case 'copiar-llave': {
        const monto = b.dataset.monto, llave = monto || b.dataset.llave || '';
        const ok = () => View.toast(monto ? 'Monto copiado: ' + Util.peso(+monto) : 'Llave copiada: ya podés pegarla en tu banco', 'ok');
        const fallo = () => View.toast(monto ? 'No se pudo copiar. El monto: ' + Util.peso(+monto) : 'No se pudo copiar. Tu llave: ' + llave);
        try {
          if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(llave).then(ok).catch(fallo);
          else fallo();
        } catch (e) { fallo(); }
        return;
      }

      // ----- Ajustes GLOBALES = pantalla PLANA (sin tabs): Personas · Cover · Legal · Versión · Cuenta -----
      // El link del wizard ("Agregar en Personas") dejaba al usuario ENCERRADO: seteaba el overlay pero
      // render() evalúa `if (ui.wizard)` primero, así que el wizard seguía pintado y Ajustes nunca aparecía.
      // Era el primer minuto de la app (sin ahorradores no se puede crear primada) → hay que cerrar el wizard.
      case 'open-personas':   ui.wizard = null; ui.overlay = 'ajustes'; ui.perfilSec = 'personas'; ui.editPersonaId = null; rerender(); return;
      case 'open-ajustes':   // el Perfil; sin sesión, es la puerta para entrar
        if (backendOn() && !sesionActiva) { pedirLogin(b, act); return; }
        ui.overlay = 'ajustes'; ui.perfilSec = null; ui.editPersonaId = null; ui.nuevaPersona = false; rerender(); if (ui.rol === 'admin') cargarCorreos(); return;
      case 'perfil-sec':     ui.perfilSec = b.dataset.sec || null; ui.editPersonaId = null; ui.nuevaPersona = false; rerender(); return;
      // Acordeón de Ajustes (Ahorradores/Invitados/Cover/Legal/Versión): (v) despliega/colapsa.
      case 'toggle-ajustes-sec': { const k = b.dataset.sec; if (ui.ajustesSec.has(k)) ui.ajustesSec.delete(k); else ui.ajustesSec.add(k); rerender(); return; }
      case 'pregunta-no': ui.pregunta = null; rerender(); return;
      case 'pregunta-si': { const q = ui.pregunta; ui.pregunta = null; if (q) q.seguir(); rerender(); return; }
      case 'close-overlay':  cerrarHoja(); if (preguntaEnEspera && !ui.overlay) siguientePregunta(true); rerender(); return;
      // Personas (lista compacta → editar ENFOCADO): tap fila = drill-in al detalle; back = volver a la lista.
      case 'editar-persona':       ui.editPersonaId = pid; ui.nuevaPersona = false; rerender(); return;
      case 'cerrar-persona-edit':  ui.editPersonaId = null; rerender(); return;
      // Configurar: fila-acordeón de PRODUCTO (clon de la fila de Persona, multiabierto). Los asistentes
      // ya no son acordeón (lista compacta) → no hay toggle-cfg-asis.
      case 'toggle-cfg-prod': {
        if (ui.configProd.has(id)) ui.configProd.delete(id); else ui.configProd.add(id);
        rerender(); return;
      }
      case 'set-np-estado': ui.npNombre = (document.getElementById('np-nombre') || {}).value || ''; ui.npEstado = b.dataset.estado; rerender(); return;
      case 'open-nueva-persona': ui.nuevaPersona = true; ui.npNombre = ''; ui.npEstado = null; rerender(); enfocar('np-nombre'); return;
      case 'add-persona': {
        const n = document.getElementById('np-nombre');
        const nombre = (n && n.value || '').trim();
        if (!nombre) { if (Date.now() - altaHace > 600) View.toast('Escribí el nombre', 'err'); return; }
        altaHace = Date.now();
        const estado = ui.npEstado || 'ahorrador'; ui.npNombre = ''; ui.npEstado = null;   // limpio ANTES de mutar: el commit ya redibuja
        A.addPersona({ nombre, estado });
        View.toast('Persona agregada'); enfocar('np-nombre');
        break;   // el form queda abierto (nuevaPersona) para sumar varias
      }
      // INVARIANTE #1: solo cambia el estado VIGENTE; NUNCA toca estadoEnEseMomento de asistencias pasadas.
      case 'ocultar-persona': {
        const x = Store.select.persona(pid); if (!x) return;
        const o = !x.oculta, nom = nomDe(pid, 'Esta persona');
        const poner = () => { ui.editPersonaId = null; A.setOculta(pid, o); View.toast(nom + (o ? ' ya no sale en las listas' : ' vuelve a las listas'), 'ok'); };
        if (o) { preguntar({ t: `¿${nom} ya no participa?`, txt: 'Deja de salir en las listas. Su historia y el recap quedan igual.', si: 'Ya no participa' }, poner); return; }
        poner(); break;
      }
      case 'set-estado-persona': A.setEstadoPersona(pid, b.dataset.estado); break;
      default: break;
    }
  }

  /* ---------- Cambios de inputs/selects (delegados en document) ---------- */
  function onChange(ev) {
    const t = ev.target.closest('[data-ch]'); if (!t) return;
    t._sinAvisar = false;
    // Todo data-ch es EDICIÓN (escritura): sin sesión, abre el login en vez de aplicar (gate invertido).
    if (backendOn() && !sesionActiva) { pedirLogin(null, null); return; }
    const ch = t.dataset.ch;
    const pid = t.dataset.pid;
    const id  = t.dataset.id;
    const v   = t.value;
    const prm = activeId();
    const A = Store.actions;

    switch (ch) {
      // INVARIANTE #2: setRol('principal') lanza si el snapshot no es ahorrador → atrapamos y avisamos.
      case 'rol':            tryAction(() => A.setRol(prm, pid, v)); break;
      case 'rename-persona': A.renombrarPersona(pid, v); View.tituloPersona((Store.select.persona(pid) || {}).nombre || ''); break;
      case 'rename-primada': A.renombrarPrimada(id, v); break;   // nombre editable (commitQuiet, sin re-render)
      case 'mes-primada':    A.setMesContable(id, v); break;     // mes (ancla) editable; mueve el día si lo hay
      case 'dia-primada':    if (!A.setDiaPrimada(id, v)) { View.toast('Ese mes no tiene ese día', 'err');   // sin redibujar: se comía el toque siguiente
        const pd = Store.select.state().primadas.find(x => x.id === id), cd = document.querySelector('[data-ch="dia-primada"]'); if (pd && cd) cd.value = String(pd.fecha || '').slice(8); } break;      // día opcional (vacío = sin día)
      case 'hora-primada':   A.setHora(id, v); break;
      case 'dir-primada':    A.setDireccion(id, v); break;
      case 'breb-persona':   A.setBreBPersona(pid, v); break;
      // Covers en el `change` (blur): MISMO camino que onInput → quiet + actualización quirúrgica del header,
      // SIN re-render completo. Motivo (Android): si el cover está enfocado y el usuario toca OTRO control (p.ej.
      // el toggle Ahorrador/Invitado de "Cómo fue en su momento"), el blur del cover dispara este onChange; un
      // re-render aquí DESTRUIRÍA ese control antes de que su tap registre → el tap se PIERDE. Quiet = el header
      // ya se refrescó en vivo (onInput) y el modelo está correcto; el re-render estructural llega en la próxima
      // interacción (el propio toggle, o cerrar Configurar). onInput ya cubre el vivo; esto es la red del blur.
      case 'cover-ahorrador': A.setCover({ ahorrador: coverListo(t) }, { quiet: true }); break;
      case 'cover-invitado':  A.setCover({ invitado: coverListo(t) }, { quiet: true }); break;
      case 'cover-primada-ahorrador': A.setCoverPrimada(id, { ahorrador: coverListo(t) }, { quiet: true }); break;
      case 'cover-primada-invitado':  A.setCoverPrimada(id, { invitado: coverListo(t) }, { quiet: true }); break;
      // Precios de producto de la primada → commitQuiet en el Store (sin re-render, no pierde foco).
      case 'costo-producto':  A.setPreciosProducto(prm, id, { costoNeto: v }); break;
      case 'venta-producto':  A.setPreciosProducto(prm, id, { precioVenta: v }); break;
      // Renombrar / cambiar emoji del producto SIN borrarlo (commitQuiet; los consumos van por id, no se rompen).
      case 'nombre-producto': {
        A.setIdProducto(prm, id, { nombre: v });
        // Reflejar la regla (Title Case) en el input al confirmar: leo el nombre ya normalizado del modelo.
        const ap = Store.select.activePrimada();
        const prod = ap && (ap.productos || []).find(x => x.id === id);
        if (prod) t.value = prod.nombre;
        break;
      }
      case 'emoji-producto': {
        // Emoji ÚNICO por primada: si choca, setIdProducto lanza → aviso + revierto el input al emoji actual.
        // Si lo borraron, el Store pone el sugerido: el campo siempre termina mostrando el emoji real.
        try { A.setIdProducto(prm, id, { emoji: v }); }
        catch (err) { View.toast(err && err.message ? err.message : 'Ese emoji ya está usado', 'err'); }
        const prodE = ((Store.select.activePrimada() || {}).productos || []).find(x => x.id === id);
        if (prodE) t.value = prodE.emoji;
        break;
      }
      default: break;
    }
  }

  // Autosugerencia de emoji EN VIVO (Punto 1 del lote visual). Al teclear el NOMBRE de un producto,
  // rellena el emoji HERMANO si aún es "auto" (data-auto !== '0'). Si el usuario edita el emoji a mano,
  // lo marca manual. Escribe DIRECTO el value del input hermano → NO re-renderiza (no pierde foco),
  // igual de seguro que commitQuiet. wzSync/add-producto leen ese value del DOM al confirmar.
  function onInput(ev) {
    const t = ev.target; if (!t || !t.dataset) return;
    if ('plata' in t.dataset) ponerPuntos(t, ev);
    // Cover PROPIO en vivo (Configurar › "Cover de ese mes"): commitea el modelo EN CADA TECLA (evento `input`, no
    // espera al `change`/blur que en Android se PERDÍA), sin re-render → no pierde foco. La lista de Configurar lo
    // muestra al volver. Gate de escritura igual que onChange.
    const chLive = t.dataset.ch;
    if (chLive === 'cover-primada-ahorrador' || chLive === 'cover-primada-invitado') {
      if (backendOn() && !sesionActiva) return;   // sin sesión: onChange/onClick abre el login; acá no escribimos
      const estado = chLive === 'cover-primada-ahorrador' ? 'ahorrador' : 'invitado';
      Store.actions.setCoverPrimada(t.dataset.id, { [estado]: coverDe(t) }, { quiet: true });
      return;
    }
    // Cover GLOBAL en vivo (Ajustes): guarda el modelo POR TECLA (no espera al change/blur que en Android se
    // perdía). No hay total in-place en Ajustes que refrescar → solo commit quiet; los totales del detalle se
    // refrescan al cerrar Ajustes. Mismo gate de escritura.
    if (chLive === 'cover-ahorrador' || chLive === 'cover-invitado') {
      if (backendOn() && !sesionActiva) return;
      const campo = chLive === 'cover-ahorrador' ? 'ahorrador' : 'invitado';
      Store.actions.setCover({ [campo]: coverDe(t) }, { quiet: true });
      return;
    }
    const esNombre = t.id === 'pn-nombre' || t.dataset.wz === 'nombre';
    if (t.dataset.ch === 'costo-producto' || t.dataset.ch === 'venta-producto') { notaMargen(t); return; }
    if (t.id === 'pn-costo' || t.id === 'pn-venta' || t.dataset.wz === 'costoNeto' || t.dataset.wz === 'precioVenta') { precioAMano(t); notaMargen(t); return; }
    if (esNombre) {
      proponerPrecio(t); notaMargen(t); marcarVendidos(t);
      const caja = t.closest('.wz-prodrow, .prod-new'), prop = caja && caja.querySelector('.nom-prop');
      if (prop) { const bien = root.Emojis.bienEscrito(t.value); prop.hidden = !bien; prop.querySelector('b').textContent = bien ? Util.titleCase(bien) : ''; }
      const emojiEl = (t.id === 'pn-nombre')
        ? document.getElementById('pn-emoji')
        : (t.closest('.prod-id') && t.closest('.prod-id').querySelector('[data-wz="emoji"]'));
      if (emojiEl && emojiEl.dataset.auto !== '0') {
        // Los YA usados no se sugieren: en Configurar, los de la primada activa; en el wizard, las otras filas en pantalla.
        const usados = t.id === 'pn-nombre'
          ? ((Store.select.activePrimada() || {}).productos || []).map(x => x.emoji)
          : ui.wizard.productos.filter((x, i) => i !== Number(t.dataset.i)).map(x => x.emoji);
        const n = t.value.trim();
        // Con 1 o 2 letras solo si ya es algo ("Té"): si no, parpadearía el comodín mientras se escribe.
        emojiEl.value = (n.length > 2 || root.Emojis.conocido(n)) ? Store.select.emojiPara(n, usados) : '';
      }
      return;
    }
    if (t.id === 'pn-emoji' || t.dataset.wz === 'emoji') {
      t.dataset.auto = t.value.trim() ? '0' : '1';   // puesto a mano → deja de autosugerirse; borrado → vuelve a sugerirse
      // Wizard: persistir el "manual" en el modelo para que SOBREVIVA al re-render (si no, al volver
      // de un paso el emoji volvería a auto y el nombre lo pisaría).
      if (t.dataset.wz === 'emoji' && ui.wizard) {
        const i = Number(t.dataset.i);
        if (ui.wizard.productos[i]) ui.wizard.productos[i].emojiManual = t.dataset.auto === '0';
      }
    }
  }

  function init() {
    document.addEventListener('click', onClick);
    document.getElementById('overlay').addEventListener('touchstart', onTouchStart, { passive: true });
    document.getElementById('overlay').addEventListener('touchmove', () => {}, { passive: false });   // sin esto el navegador se queda con el gesto y no deja bajar la hoja
    // Tocar un precio lo selecciona: escribir lo REEMPLAZA (sobre un "3500" ya puesto, "4000" quedaba "35004000").
    document.addEventListener('focusin', (ev) => {
      const t = ev.target;
      if (t && t.matches && t.matches('[data-plata]')) setTimeout(() => { if (document.activeElement === t) t.select(); }, 0);
    });
    // ENTER del teclado = el botón principal de la hoja (antes no hacía nada: había que cerrar el teclado para
    // llegar al botón). Solo en los campos de alta, donde la acción es inequívoca.
    document.addEventListener('keydown', (ev) => {
      if (ev.key !== 'Enter' || !ev.target || ev.isComposing || ev.keyCode === 229) return;   // 229 = Safari confirmando IME
      const id = ev.target.id || '';
      // En el producto, Enter AVANZA (nombre → costo → venta) y solo agrega desde la venta: si agregara desde el
      // nombre, el producto quedaría con precio $0.
      const sig = { 'pn-emoji': 'pn-nombre', 'pn-nombre': 'pn-costo', 'pn-costo': 'pn-venta' }[id];
      if (sig) { const n = document.getElementById(sig); if (n) { ev.preventDefault(); n.focus(); } return; }
      const act = id === 'na-nombre' ? 'add-asis-nuevo'
        : id === 'login-email' ? 'login-enviar'
        : id === 'login-codigo' ? 'login-verificar'
        : id === 'pn-venta' ? 'add-producto'
        : id === 'llave-breb' ? (ui.llaveId ? 'guardar-mi-llave' : 'guardar-llave-enviar')
        : id === 'np-nombre' ? 'add-persona' : null;
      if (!act) return;
      const btn = document.querySelector(`#overlay [data-act="${act}"]`) || document.querySelector(`[data-act="${act}"]`);
      if (btn) { ev.preventDefault(); btn.click(); }
    });
    document.addEventListener('change', onChange);
    document.addEventListener('input', onInput);
    // Al salir de un input de texto en vivo (commitQuiet debounced), forzar el envío pendiente.
    document.addEventListener('blur', (ev) => {
      if (ev.target && ev.target._sinAvisar) { ev.target._sinAvisar = false; if (ev.target.matches('[data-ch]')) ev.target.dispatchEvent(new Event('change', { bubbles: true })); }
      if (ev.target && ev.target.matches && ev.target.matches('[data-ch]') && Store.flushQuiet) Store.flushQuiet();
    }, true);
    // Back stack (IA list→detalle): el back del sistema en el detalle vuelve al home, no sale de la PWA.
    root.addEventListener('popstate', onPopstate);
  }

  let appIniciada = false;
  let yaCargo = false;

  // Hidrata y muestra la app autenticada (una sola vez).
  async function iniciarApp() {
    if (appIniciada) { rerender(); return; }
    appIniciada = true;
    if (View.showAppChrome) View.showAppChrome();
    // Ícono del botón de cuenta: 'in' si hay sesión real; 'user' (placeholder) si el backend está off.
    rerender();                                // "Cargando…" (ligero, detrás del splash)
    // Dejar respirar la ENTRADA del splash en un main-thread limpio antes de la carga pesada (load + render
    // del home). Si no, el bootstrap janquea los primeros frames de la animación → el "glitch" en el celular.
    // El splash cubre la pantalla, así que este respiro no se ve (y el min-display lo absorbe).
    // Solo en la bienvenida completa (la primera vez en el celular): en la corta no hay nada que esperar.
    if (!root.__splashCorto) await new Promise(function (r) { setTimeout(r, 650); });
    await Store.load();                        // hidrata el AppState desde Api (async)
    if (!yaCargo) { resetBalancePanel(); yaCargo = true; }   // default por estado; al volver del login NO se pliega lo que estabas usando
    // Link personal (?cuenta=<id>): abre la cuenta de esa persona encima del home.
    if (cuentaDelLink && !abrirCuentaDelLink(false)) {
      Store.refrescar().then(ok => { if (!ok) View.toast('No pudimos abrir el link: revisá la señal', 'err'); abrirCuentaDelLink(ok); });
    }
    if (llaveDelLink && !abrirLlaveDelLink(false)) {
      Store.refrescar().then(ok => { if (!ok) View.toast('No pudimos abrir el link: revisá la señal', 'err'); abrirLlaveDelLink(ok); });
    }
    if (primadaDelLink && !abrirPrimadaDelLink(false)) {     // puede ser que la copia de este celular sea vieja: se pregunta a la nube
      Store.refrescar().then(ok => { if (!ok) View.toast('No pudimos abrir la primada: revisá la señal', 'err'); abrirPrimadaDelLink(ok); });
    }
    if (recapDelLink && !abrirRecapDelLink(false)) {
      Store.refrescar().then(ok => { if (!ok) View.toast('No pudimos abrir el resumen: revisá la señal', 'err'); abrirRecapDelLink(ok); });
    }
    if (rifaDelAviso) { if (!ui.overlay && !ui.pregunta) { ui.overlay = 'rifa'; ui.rifaMes = rifaDelAviso; } rifaDelAviso = null; }
    rerender();
    if (ui.view === 'home' && !Store.select.enVivo()) siguientePregunta();   // quien ya eligió su nombre: la próxima vez que abre (nunca en plena fiesta)
    if (root.Api && root.Api.mode() === 'supabase') siFalloLeer(root.Api.leyoNube());
    try { root.__appReady = true; } catch (_) {}   // señal para los tests (la app terminó de bootear)
    // App lista → cerrar el splash (idempotente; respeta el min-display; tiene su propio fallback a 6s).
    try { if (root.__hideSplash) root.__hideSplash(); } catch (_) {}
  }

  // Link ?cuenta=<persona>. Mismo trato que ?primada: si no está en este celular se pregunta a la nube antes de rendirse.
  function abrirCuentaDelLink(seguro) {
    const id = cuentaDelLink; if (!id) return true;
    const esta = !!Store.select.persona(id);
    if (!esta && !seguro) return false;
    if (esta && yaCargo && ui.overlay) return false;
    cuentaDelLink = null;
    try { history.replaceState(history.state, '', location.pathname); } catch (_) {}
    if (esta) { ui.overlay = 'cuenta'; ui.cuentaPid = ui.cuentaLink = id; rerender(); } else View.toast('Esa persona ya no está');
    return true;
  }
  // Si la lectura falló se ve la copia del celular: se dice una vez y se vuelve a intentar sola.
  let releer = null, avisoCopia = false;
  function siFalloLeer(ok) {
    if (ok) { avisoCopia = false; return; }
    if (!avisoCopia) { avisoCopia = true; View.toast(Store.select.state().primadas.length ? 'Sin señal: estás viendo lo último que se guardó acá' : 'No pudimos traer las primadas: revisá la señal'); }
    if (!releer) releer = setTimeout(() => { releer = null; ponerAlDia(); }, 10000);
  }
  // Link ?llave=<primada>: quien debe le pide la llave a quien organizó. Mismo trato que ?primada.
  function abrirLlaveDelLink(seguro) {
    const id = llaveDelLink; if (!id) return true;
    const pl = Store.select.state().primadas.find(p => p.id === id);
    if (!pl && !seguro) return false;
    if (pl && ui.overlay) return false;   // está en otra cosa: no se la quitamos de las manos
    llaveDelLink = null;
    try { history.replaceState(history.state, '', location.pathname); } catch (_) {}
    if (!pl || !pl.organizadorPrincipalId) View.toast('Esa primada ya no está');
    else if (View.llaveDe(pl)) View.toast('Esa llave ya está puesta', 'ok');
    else { ui.overlayPrevio = null; ui.overlay = 'llave'; ui.llaveId = id; ui.llaveTxt = ''; rerender(); }
    return true;
  }
  // Link ?primada=<id>. Solo se da por perdido cuando lo dice la NUBE (seguro); sin señal queda pendiente y se abre al volver.
  function abrirPrimadaDelLink(seguro) {
    const id = primadaDelLink; if (!id) return true;
    const esta = Store.select.state().primadas.some(p => p.id === id);
    if (!esta && !seguro) return false;
    if (esta && (ui.pregunta || ui.overlay || ui.view === 'detalle')) return false;   // está en otra cosa: no se la quitamos de las manos
    primadaDelLink = null;
    try { history.replaceState(history.state, '', location.pathname); } catch (_) {}
    if (esta) entrarDetalle(id); else View.toast('Esa primada ya no está');
    return true;
  }

  let ultimoUid, soltarCambios = null, alDiaTimer = null, alDiaTodo = false;
  // Releer la nube sin perder lo local. Se junta en una sola lectura si llegan varios avisos seguidos.
  function ponerAlDia(opts) {
    if (!(opts && opts.sinConsumos)) alDiaTodo = true;
    clearTimeout(alDiaTimer);
    alDiaTimer = setTimeout(async () => {
      const todo = alDiaTodo; alDiaTodo = false;
      if (!yaCargo || root.Api.mode() !== 'supabase') return;
      await root.Api.flush();
      const abierta = ui.view === 'detalle' ? activeId() : null;
      if (sesionActiva && ui.rol === undefined) cargarPerfil();   // abrió sin señal: todavía no se sabía
      const ok = await Store.refrescar(todo ? undefined : { sinConsumos: true });
      siFalloLeer(ok || root.Api.leyoNube());
      abrirCuentaDelLink(ok); abrirLlaveDelLink(ok); abrirPrimadaDelLink(ok); abrirRecapDelLink(ok);
      if (abierta && !Store.select.state().primadas.some(p => p.id === abierta)) { ui.desdePrimadas = false; volverHome(); View.toast('Esa primada la eliminaron desde otro celular'); }
    }, 300);
  }
  // Sin SDK (no bajó, o bajó dañado): se avisa, se vuelve a pedir cada 10 s y, cuando llega, la app se conecta sola y vacía la cola.
  function pedirSdk(cred) {
    if (pedirSdk.en || typeof document === 'undefined') return; pedirSdk.en = true;
    const t = document.createElement('script'); t.src = 'js/supabase-2.121.0.js?r=' + Date.now();   // `r`: de la red, nunca la copia guardada
    t.onerror = () => {
      t.remove(); setTimeout(() => { pedirSdk.en = false; pedirSdk(cred); }, 10000);
      if (yaCargo && !avisoCopia) { avisoCopia = true; View.toast('Sin conexión con la nube: estás viendo lo último que se guardó acá'); }
    };
    t.onload = () => { if (!(root.supabase && root.supabase.createClient)) { t.onerror(); return; } root.Api.init(cred); appIniciada = false; gate(); };
    document.head.appendChild(t);
  }

  // Auth OPT-IN (no gate): la app SIEMPRE entra; el login se abre desde el ícono de perfil.
  // Con sesión, los datos vienen de Supabase; sin sesión, lo que el backend permita (RLS). Al cambiar
  // Carga el email de la sesión (presencia). Al obtenerlo, re-render → re-suscribe la presencia con el nombre real.
  function cargarMiEmail() {
    if (!(Auth && Auth.getUser)) return;
    if (!sesionActiva) { miEmail = null; return; }
    Promise.resolve(Auth.getUser()).then(u => { const nuevo = u && u.email; if (nuevo !== miEmail) { miEmail = nuevo || null; rerender(); } }).catch(() => {});
  }

  // la sesión (login/logout, o al volver del magic link) se recargan los datos y se actualiza el ícono.
  async function gate() {
    if (Auth && Auth.enabled()) {
      Auth.cleanUrl();                         // limpia el token del magic link de la URL
      // GATE INVERTIDO (decisión #5): modo 'supabase' SIEMPRE que haya client → lectura anon para
      // cualquiera con el link. La sesión NO cambia la fuente de datos, solo HABILITA la escritura
      // (RLS rechaza al anon). Al iniciar/cerrar sesión recargamos (para traer/soltar lo que RLS permita).
      if (root.Api && root.Api.setMode) root.Api.setMode('supabase');
      Auth.onChange((session) => {
        // El SDK avisa también al renovar la sesión o al volver a la app: si es la misma persona no hay nada que recargar.
        const uid = (session && session.user && session.user.id) || null;
        if (uid) setTimeout(() => root.Api.flush(), 0);   // lo que quedó esperando a que hubiera sesión
        if (uid === ultimoUid) return;
        ultimoUid = uid;
        sesionActiva = !!session; if (!sesionActiva && yaCargo) Store.olvidarLugares();
        ui._apuntadoresCargados = false; ui.apuntadores = {}; ui.miUid = uid;   // otra cuenta: "Vos" es otra persona
        const perfilListo = cargarPerfil(); cargarMiEmail();
        if (!sesionActiva) ui.pregunta = null;
        if (!sesionActiva && ui.overlay === 'ajustes') { ui.overlay = null; ui.perfilSec = null; ui.editPersonaId = null; }
        if (ui.overlay === 'login' && sesionActiva) ui.overlay = ui.overlayPrevio === 'cuenta' || ui.overlayPrevio === 'config-primada' || ui.overlayPrevio === 'cobrar' || ui.overlayPrevio === 'ultimo' || (ui.overlayPrevio === 'llave' && ui.llaveId) || (ui.overlayPrevio === 'ronda' && ui.ronda) ? ui.overlayPrevio : null;   // cerrar la hoja al iniciar sesión
        appIniciada = false;
        // Recargar y, YA con los datos frescos pintados, repetir el toque que disparó el login.
        // No espera al perfil: con mala señal lo volvían a tocar y quedaba apuntado dos veces.
        const lista = iniciarApp().then(reanudarIntento);
        Promise.all([lista, perfilListo]).then(() => { if (sesionActiva) siguientePregunta(true); });
      });
      // Con mala señal el SDK tarda hasta 30 s en renovar el permiso: a los 3 s (o ya, sin señal) vale quién había entrado acá.
      // Si después la nube dice otra cosa, llega por onChange.
      const uid = await root.Api.quienEntro(Auth.getSession(), 3000);
      sesionActiva = !!uid; ultimoUid = uid;
      if (!soltarCambios) soltarCambios = root.Api.subscribeCambios(() => ponerAlDia({ sinConsumos: true }));
      cargarPerfil(); cargarMiEmail();
    }
    await iniciarApp();                         // entra directo en LECTURA (login solo al editar)
  }

  // Bootstrap único (async). evento → acción → commit (render optimista + upsert async) → notifica → render.
  async function start() {
    View.cache();
    // Inicializa el adaptador con las credenciales públicas SOLO si el backend está habilitado
    // (CONFIG.backendEnabled). Con backend → modo 'supabase' + auth gate. Sin backend (flag false, o
    // sin SDK en tests/offline) → modo 'local': la app corre sobre localStorage, sin login, usable ya.
    if (root.CONFIG && root.CONFIG.backendEnabled && root.Api && root.CONFIG.supabase) {
      const cred = { url: root.CONFIG.supabase.url, anonKey: root.CONFIG.supabase.anonKey };
      root.Api.onSinSdk = () => pedirSdk(cred);
      root.Api.onRechazo((msg) => { View.toast(msg, 'err'); ponerAlDia(); });
      root.Api.init(cred);
      root.addEventListener('online', () => ponerAlDia());
      document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') ponerAlDia(); else { ui.cobrarFijo = null; rerender({ remoto: true }); } });
    }
    if (Avisos) {
      Avisos.alTocar(abrirAviso);
      const revisar = () => Avisos.revisar().then(cambio => { if (cambio) rerender(); });
      revisar();
      // Al salir se programa YA: con la espera, apagar los avisos (o pagar) y cerrar la app los dejaba puestos.
      document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') avisosYa(); else revisar(); });
    }
    Store.subscribe((_s, o) => rerender(o));                 // re-render completo en cada commit del Store
    if (View.onSyncLento) View.onSyncLento(refrescarSync);
    if (Store.subscribeSync) Store.subscribeSync(s => { ultimoSync = s; refrescarSync(); });
    init();
    await gate();                              // auth gate: login o app
  }

  root.Controller = { init, start, _ui: ui, _abrirAviso: abrirAviso };

  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
    else start();
  }
  if (typeof module !== 'undefined' && module.exports) module.exports = { Controller: root.Controller };
})(typeof window !== 'undefined' ? window : globalThis);
