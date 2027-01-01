/* ============================================================
   VISTA — View (funciones puras estado → DOM)
   PASO 2: tab Primadas (corazón) + overlays Personas/Ajustes.
   Render puro: recibe (state, ui) y dibuja. NO muta estado ni persiste.
   `ui` es estado EFÍMERO de navegación (tab/overlay) que vive en el
   Controller — NO es estado de dominio, por eso no entra al Store v4.
   ============================================================ */
(function (root) {
  'use strict';

  const Util  = root.Util;
  const Store = root.Store;
  const S     = () => Store.select;
  const els = {};

  function cache() {
    els.screen  = document.getElementById('screen');
    els.overlay = document.getElementById('overlay');
    els.toast   = document.getElementById('toast');
    els.topbar  = document.getElementById('topbar');
    els.tabbar  = document.getElementById('tabbar');   // ya no existe (IA list→detalle); guard tolera null
  }

  /* ---------- helpers de marcado ---------- */
  const e = Util.esc;
  const $peso = Util.peso;
  function badge(text, cls) { return `<span class="badge ${cls || ''}">${e(text)}</span>`; }
  // Capitaliza una palabra de rol/estado para mostrarla (DESIGN.md §4: Title Case). El dato crudo
  // (data-*, modelo) sigue en minúscula; esto es SOLO presentación.
  function cap(s) { return s ? s.charAt(0).toUpperCase() + s.slice(1) : s; }
  // Etiqueta de rol/estado en texto tenue (reemplaza los badges con borde en la identidad).
  function rolTag(estado) { return `<span class="rol-tag">${e(cap(estado))}</span>`; }
  function nombrePersona(id) { const p = S().persona(id); return p ? p.nombre : '—'; }
  // Nombre CORTO para el selector: quita el prefijo "Primada " (el período ya es la guía; el resto
  // —los organizadores— es la identidad real). Si el nombre no empieza con "Primada", se muestra tal cual.
  function nombreCorto(nombre) { const n = String(nombre || '').trim(); return n.replace(/^primada\s+/i, '') || n; }

  // El nombre de una primada son sus anfitriones. Si dos personas comparten el primer nombre, "Juan" no dice cuál:
  // se completa con el del anfitrión de ESA primada. Solo cambia lo que se muestra, no lo guardado.
  function nombreClaro(p) {
    const corto = nombreCorto(p && p.nombre), sel = S(), k = x => String(x || '').trim().toLowerCase();
    const quedan = ((p && p.asistencias) || []).filter(a => a.rol !== 'asistente')
      .sort((a, b) => (b.rol === 'principal') - (a.rol === 'principal')).map(a => sel.persona(a.personaId)).filter(Boolean);
    const partes = corto.split(/\s+\+\s+/);
    const esDe = (per, x) => !!k(x) && (k(per.nombre) + ' ').replace(/\s+/g, ' ').startsWith(k(x) + ' ');
    // Solo si no hay duda: tantos anfitriones con ese primer nombre como veces aparece.
    const cuenta = x => partes.filter(y => k(y) === k(x)).length === quedan.filter(per => esDe(per, x)).length;
    const seguros = partes.map(cuenta);
    return partes.map((x, i) => {
      if (!seguros[i]) return x;
      const claro = sel.nombreDistinto(quedan.splice(quedan.findIndex(per => esDe(per, x)), 1)[0].id);
      return claro.length > x.length ? claro : x;   // solo completa, nunca acorta lo escrito
    }).join(' + ');
  }

  // Nombre de la primada como se dice en la familia: "Primada de Ana y Beto". En una lista donde también hay
  // personas, "Sofía" a secas no se sabía si era alguien o su primada. Solo si el nombre son personas del
  // directorio; un nombre propio ("Año nuevo") se muestra tal cual.
  // En una LISTA de primadas el encabezado ya dice que lo son: `enLista` da solo "Ana y Beto".
  function enLista(p) { return primadaDe(p, true); }
  function primadaDe(p, soloNombres) {
    const corto = nombreClaro(p);
    const partes = corto.replace(/^de\s+/i, '').split(/\s+\+\s+/).map(x => x.trim()).filter(Boolean);
    const k = x => String(x || '').trim().toLowerCase();
    const conocidos = new Set();
    (S().state().personas || []).forEach(x => { const w = k(x.nombre).split(/\s+/); w.forEach((_, i) => conocidos.add(w.slice(0, i + 1).join(' '))); });
    if (!partes.length || !partes.every(x => conocidos.has(k(x)))) return corto;
    return (soloNombres ? '' : 'Primada de ') + (partes.length === 1 ? partes[0] : partes.slice(0, -1).join(', ') + ' y ' + partes[partes.length - 1]);
  }
  // Cuando va de TÍTULO (28 dic 2026): "Ana y Caro", como al abrirla. Con UNA sola persona conserva "Primada de Sofía": sola parecía alguien.
  function comoTitulo(p) { const n = enLista(p); return / y /.test(n) ? n : primadaDe(p); }
  // Lo que falta por cobrar en una primada (0 si no tiene anfitrión: no hay a quién pagarle).
  function faltanDe(p) { const i = S().informePrincipal(p); return i.incompleta ? 0 : Math.max(0, i.saldoPendiente); }

  // ¿La primada tiene algo que mostrar en el informe? (al menos un asistente con consumo o con cover).
  // Gatea la visibilidad del botón "Compartir informe" en la cabecera.
  function hayDatosInforme(p) {
    if (!p || !Array.isArray(p.asistencias)) return false;
    const sel = S();
    return p.asistencias.some(a => sel.coverDe(p, a) > 0 || sel.resumenConsumoDe(p, a).length > 0);
  }

  /* ============================================================
     INFORME COMPARTIBLE — template HTML (PURO) para capturar como PNG (html2canvas). Es el DOCUMENTO
     FINAL del Tesorero (sobre todo cerrada + todos pagaron): MISMO resumen ejecutivo que el Balance in-app.
     Superficie OSCURA fiel al sistema (paper/ink/accent/amber), NO una tarjeta blanca. SIN llave Bre-B
     (el cómo-pagar vive en la hoja Pagar) y SIN footer. Jerarquía:
       wordmark + período → título → HÉROE Ganancia (teal, banda) → KPI Parte igual c/u → COMPOSICIÓN
       (Cover · Margen · Reembolso atenuado · Sobrante si>0) → COBRO (debe/pagó: ✓ teal / ámbar + total).
     ============================================================ */
  // DESGLOSE de lo que paga una persona: "Cover $10.000 · 🍺 ×2 $7.000 · 🍫 ×1 $5.000". UNA sola línea atenuada
  // que SUMA exactamente el total (cover + subtotal por ítem): resuelve el "¿y esto por qué?" sin quitarle
  // protagonismo al nombre y al total. Reusa el lenguaje de los chips (🍺 ×2). Cover 0 (organizador/exonerado)
  // se omite. Vacío si no hay nada que desglosar. Se usa en el INFORME y en la hoja PAGAR (el momento de pagar).
  // PARTIDAS de lo que paga una persona (datos puros): cover (si >0) + cada producto con cantidad y subtotal.
  function desglosePartidas(p, a) {
    const L = [];
    const cov = S().coverDe(p, a);
    if (cov > 0) L.push({ lbl: 'Cover', q: '', m: cov });   // el Cover es el factor común universal: siempre primero
    // Productos del FACTOR COMÚN al más PARTICULAR (Store.select.rankProductos): así los recibos de varias personas
    // quedan alineados entre sí — lo que todos tomaron arriba, lo raro al final — y el informe se lee ordenado.
    const rank = S().rankProductos(p);
    const pos = id => (rank.has(id) ? rank.get(id) : 0);
    S().resumenConsumoDe(p, a).slice().sort((x, y) => pos(x.prod.id) - pos(y.prod.id)).forEach(({ prod, cantidad }) => {
      L.push({ lbl: `${e(prod.emoji)} ${e(prod.nombre)}`, q: `×${cantidad}`, m: (Util.precio(prod.precioVenta) || 0) * cantidad });
    });
    return L;
  }
  // MINI RECIBO por persona — el patrón universal de "qué me están cobrando". Partidas en FILAS indentadas bajo
  // el nombre: etiqueta a la izquierda (con el NOMBRE del producto: el emoji es decoración, no identidad) y cifra
  // a la derecha en COLUMNA con números tabulares, para sumar a ojo contra el total. Reusa las filas etiqueta/cifra
  // que el sistema ya usa (informe-kv / bal-row) → cero vocabulario visual nuevo; `rowClass` elige el sabor por
  // superficie. Reemplazó a una línea corrida "emoji ×N $x · emoji ×N $y" que no alineaba cifras ni decía el nombre.
  // Vacío si no hay nada que desglosar. El MISMO bloque va en Informe, Balance y hoja Pagar.
  function desgloseHTML(p, a, rowClass, wrapClass, sinCover) {
    // `sinCover`: el informe compartido sube el Cover al renglón del nombre (se repetía idéntico en TODAS las
    // personas y costaba una línea entera cada vez). Balance y hoja Pagar lo siguen listando como partida.
    const L = desglosePartidas(p, a).filter(x => !(sinCover && x.lbl === 'Cover'));
    if (!L.length) return '';
    const filas = L.map(x => `<div class="${rowClass}"><span>${x.lbl}${x.q ? ` <span class="q">${x.q}</span>` : ''}</span><b>${$peso(x.m)}</b></div>`).join('');
    return `<div class="${wrapClass}">${filas}</div>`;
  }
  // Cover NOMINAL del grupo al que pertenece la asistencia (lo que paga alguien de ese estado en esta primada),
  // sin mirar la exoneración individual. Mismo criterio que Store.coverDe para elegir snapshot vs vigente.
  function coverGrupoDe(p, a) {
    const st = S().state();
    const vigente = st && st.settings && st.settings.cover;
    const c = (p.estado === 'cerrada' || p.coverPropio) ? p.cover : (vigente || p.cover);
    return (c && c[a.estadoEnEseMomento]) || 0;
  }

  // "sáb 25 oct · 9:40 p. m." — momento en que se genera la cuenta de una primada abierta.
  function cuentaAhora() {
    const d = new Date();
    const loc = (root.CONFIG || {}).locale || 'es-CO';
    const dia = d.toLocaleDateString(loc, { weekday: 'short', day: 'numeric', month: 'short' })
      .replace(/\./g, '').replace(',', '').replace(' de ', ' ');
    // Hora SIN cero inicial ("9:40 p. m.") y con espacio duro antes de "p. m.": html2canvas partía la nota
    // y dejaba "P. M." solo en la segunda línea.
    const hora = d.toLocaleTimeString(loc, { hour: 'numeric', minute: '2-digit' }).replace(/\s/g, '\u00a0');
    return `${dia} · ${hora}`;
  }

  // La llave que usa una primada: el snapshot de la primada y, si no hay, la de la persona anfitriona vigente.
  function llaveDe(p) {
    if (!p) return '';
    const pid = p.organizadorPrincipalId;
    return ((p.pago && p.pago.breB) || (pid ? (S().persona(pid) || {}).breB : null) || '').toString().trim();
  }

  // Sin llave no hay a dónde pagar: lo útil es pedirla, no "Ya pagué". A quien organiza se le ofrece ponerla.
  function sinLlaveHTML(p, ui, segundo) {   // `segundo`: la hoja ya tiene su botón principal
    const pr = p.organizadorPrincipalId, mia = pr && yoId(ui) === pr;
    return `<div class="muted small">${mia ? 'Todavía no pusiste tu llave Bre-B.' : e(pr ? nombrePersona(pr) : 'El anfitrión') + ' no ha puesto su llave Bre-B.'}</div>
      ${pr ? `<button class="btn${segundo ? ' ghost' : ''}" data-act="${mia ? 'open-mi-llave' : 'pedir-llave'}" data-id="${e(p.id)}">${mia ? 'Poner mi llave' : icon('share-2') + 'Pedirle la llave'}</button>` : ''}`;
  }
  // Hoja que pide la llave Bre-B ANTES de enviar la cuenta (solo aparece si alguien debe y no hay llave).
  function llaveSheet(state, ui) {
    const sola = ui && ui.llaveId;   // abierta desde el inicio o por el link "pedir la llave": solo guarda, no envía nada
    const p = sola ? state.primadas.find(x => x.id === sola) : S().activePrimada();
    const anf = p && p.organizadorPrincipalId ? nombrePersona(p.organizadorPrincipalId) : 'el anfitrión';
    return `<div class="sheet">
      <div class="sheet-head"><div class="sheet-title">Llave Bre-B de ${e(anf)}</div>
        <button class="gear" data-act="close-overlay" aria-label="Cerrar">${icon('x')}</button></div>
      <div class="sheet-body llave-body">
        <p class="muted small">${sola ? 'Así te pagan directo.' : 'Así cada quien le paga directo.'}</p>
        <input class="ti" id="llave-breb" placeholder="Celular, correo o llave" autocomplete="off" enterkeyhint="send" autocapitalize="off" maxlength="80" aria-label="Llave Bre-B"${sola && ui.llaveTxt ? ` value="${e(ui.llaveTxt)}"` : ''}>
        ${sola ? `<button class="btn" data-act="guardar-mi-llave" data-id="${e(sola)}">${icon('check')}Guardar</button>`
          : `<button class="btn" data-act="guardar-llave-enviar">${icon('share-2')}Guardar y enviar</button>
        <button class="btn-txt" data-act="enviar-sin-llave">Enviar sin llave</button>`}
      </div>
    </div>`;
  }

  // Ícono del INFORME: mismo trazo Lucide que icon(), pero con color y tamaño EXPLÍCITOS. html2canvas
  // serializa cada <svg> como imagen aparte y ahí `currentColor` pierde el CSS → saldría negro.
  function iconInf(name, color, size) {
    const d = ICON_PATHS[name]; if (!d) return '';
    return `<svg class="informe-ic" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  }
  const INF_ACC = '#2DD4BF', INF_SOFT = '#8aa3a0';

  /* INFORME v14 (rediseño con el PM, dic 2026). Orden de lectura = el orden de las preguntas de quien lo abre
     en el chat familiar: ¿cuánto falta y a quién le pago? (Por cobrar + Bre-B) → ¿cuánto debo yo? (una LÍNEA por
     persona, agrupada Ahorradores / Invitados; el grupo de Ahorradores dice "Cada uno recibe": invita a ahorrar)
     → ¿cómo cuadra? (Recaudo − Reembolso = Ganancia al Tesorero). Una línea por persona: el producto va como
     emoji×N (el emoji es ÚNICO por primada, invariante) y una sola leyenda dice qué es cada emoji y su precio. */
  function informeTemplateHTML(p) {
    const sel = S();
    const inf = sel.informePrincipal(p);
    if (terminadaInf(p, inf)) return actaTemplateHTML(p, inf);
    const completa = !inf.incompleta;
    const principalId = p.organizadorPrincipalId;
    const ahorr = sel.asistenciasAhorradoras(p);
    const pi = sel.parteIgual(p);
    const sob = sel.sobranteFondo(p);
    const gan = sel.ganancia(p);
    const anf = completa ? nombrePersona(principalId) : '';
    const pend = completa ? inf.saldoPendiente : 0;
    const breB = llaveDe(p);
    const rank = sel.rankProductos(p);
    const pos = id => (rank.has(id) ? rank.get(id) : 0);
    // Sin emoji real (placeholder `•` o vacío, que SÍ se puede repetir) la fila usa el NOMBRE del producto.
    const sinEmoji = pr => !String(pr.emoji || '').trim() || String(pr.emoji).trim() === '•';

    // ARRIBA: lo accionable. Con deuda, "Por cobrar" (ámbar) y la llave para pagar; sin deuda, "Todo cobrado".
    // ARRIBA: UN panel con dos celdas (lo que falta · a quién pagarle), separadas por una raya vertical.
    const celda = (ic, k, v, cls) => `<div class="informe-cell"><div class="informe-cell-k">${ic}<span>${k}</span></div><div class="informe-cell-v ${cls}">${v}</div></div>`;
    const top = !completa ? '' : (pend > 0
      ? `<div class="informe-panel informe-top">${celda(iconInf('wallet', '#e0b341', 26), 'Falta por pagar', $peso(pend), 'pend xl')}${breB ? `${celda(iconInf('key-round', INF_ACC, 26), `Pagale a ${e(anf)} · Bre-B`, e(breB), 'acc llave')}` : ''}</div>`
      : `<div class="informe-panel informe-top">${celda(iconInf('check', INF_ACC, 26), 'Cobro', 'Todos pagaron', 'acc xl')}</div>`);

    // PERSONAS: primero los que deben (de mayor a menor), después el resto por total. Todas las asistencias
    // (el grupo de Ahorradores es el PADRÓN del reparto: incluye a quien no consumió).
    const deud = (completa ? sel.deudores(p).filter(d => d.personaId !== principalId) : []).slice().sort((a, b) => b.saldo - a.saldo);
    const ordenDeuda = new Map(deud.map((d, i) => [d.personaId, i]));
    const entradas = (completa ? (p.asistencias || []) : []).slice().sort((x, y) => {
      const dx = ordenDeuda.has(x.personaId), dy = ordenDeuda.has(y.personaId);
      if (dx !== dy) return dx ? -1 : 1;
      if (dx) return ordenDeuda.get(x.personaId) - ordenDeuda.get(y.personaId);
      return sel.totalAsistencia(p, y) - sel.totalAsistencia(p, x);
    });
    const sinCoverDe = a => !sel.esPrincipal(p, a) && sel.coverDe(p, a) === 0 && coverGrupoDe(p, a) > 0;   // el anfitrión no paga cover por rol: no es la excepción
    const ticketX = iconInf('ticket-x', INF_SOFT, 22);
    const fila = a => {
      const debe = ordenDeuda.has(a.personaId);
      const monto = debe ? sel.saldoDe(p, a) : sel.totalAsistencia(p, a);
      const cls = debe ? 'pend' : (monto > 0 ? 'ok' : 'cero');
      const cons = sel.resumenConsumoDe(p, a).slice().sort((x, y) => pos(x.prod.id) - pos(y.prod.id))
        .map(({ prod, cantidad }) => `<span class="informe-q">${sinEmoji(prod) ? e(prod.nombre) + ' ' : `<span class="informe-emo">${e(prod.emoji)}</span>`}×${cantidad}</span>`).join('');
      return `<div class="informe-asis ${cls}">
          <div class="informe-nombre"><span class="informe-nom">${e(nombrePersona(a.personaId))}${sinCoverDe(a) ? ticketX : ''}</span>${sel.esPrincipal(p, a) ? '<span class="informe-anf">Anfitrión</span>' : ''}</div>
          <div class="informe-cons">${cons}</div>
          ${cls === 'ok' ? `<div class="informe-ck">${iconInf('check', INF_ACC, 22)}</div>` : ''}
          <div class="informe-total ${cls}">${$peso(monto)}</div>
        </div>`;
    };
    const grupo = (estado, titulo, ic) => {
      const gs = entradas.filter(a => a.estadoEnEseMomento === estado);
      if (!gs.length) return '';
      // El cover se anuncia UNA vez y solo si alguien del grupo lo paga.
      const cov = gs.some(a => sel.coverDe(p, a) > 0) ? coverGrupoDe(p, gs[0]) : 0;
      const sub = cov > 0 ? `${gs.length} · cover ${$peso(cov)}` : `${gs.length} ${gs.length === 1 ? 'persona' : 'personas'}`;
      const recibe = (estado === 'ahorrador' && ahorr.length && pi > 0)
        ? `<div class="informe-recibe">${iconInf('hand-coins', INF_ACC, 26)}<span class="informe-recibe-k">Cada uno recibe</span><span class="informe-recibe-v">${$peso(pi)}</span></div>`
        : '';
      return `<div class="informe-grupo">
          <div class="informe-grupo-head"><div class="informe-grupo-l">${ic}<span class="informe-grupo-t">${titulo}</span><span class="informe-grupo-sub">${sub}</span></div>${recibe}</div>
          <div class="informe-grid">${gs.map(fila).join('')}</div>
        </div>`;
    };
    const grupos = grupo('ahorrador', 'Ahorradores', iconInf('piggy-bank', INF_ACC, 30))
      + grupo('invitado', 'Invitados', iconInf('user', INF_SOFT, 30));

    // LEYENDA única: qué es cada emoji y su precio (solo lo que alguien consumió) + el ícono de "sin cover".
    const usados = new Map();
    entradas.forEach(a => sel.resumenConsumoDe(p, a).forEach(({ prod }) => usados.set(prod.id, prod)));
    const ley = [...usados.values()].sort((x, y) => pos(x.id) - pos(y.id))
      .map(pr => `<span class="informe-ley-i">${sinEmoji(pr) ? '' : e(pr.emoji) + ' '}${e(pr.nombre)} ${$peso(pr.precioVenta)}</span>`);
    if (entradas.some(sinCoverDe)) ley.push(`<span class="informe-ley-i">${ticketX}sin cover</span>`);
    const leyenda = ley.length ? `<div class="informe-leyenda">${ley.join('')}</div>` : '';

    // LA CUENTA en las MISMAS dos columnas de la retícula: a la izquierda la operación como lista
    // (etiqueta a la izquierda, cifra al borde derecho, igual que las filas de personas); a la derecha
    // el resultado como héroe (etiqueta y cifra alineadas a la izquierda, igual que "Por cobrar").
    const rec = sel.costoNetoTotal(p)   /* la misma regla que el Balance */;
    const lin = (k, v, cls) => `<div class="informe-lin ${cls || ''}"><span>${k}</span><b>${v}</b></div>`;
    const comp = [`Cover ${$peso(sel.coverCobrado(p))}`, `Margen ${$peso(sel.margenTotal(p))}`];
    const cuenta = `<div class="informe-panel informe-cuenta">
        <div class="informe-col informe-ops">
          ${completa ? lin(pend > 0 ? 'Total de la cuenta' : 'Total recogido', $peso(inf.recaudadoTeorico)) + lin('Reembolso anfitrión', '−' + $peso(rec)) : ''}
          ${sob > 0 ? lin('Queda en el fondo', $peso(sob)) : ''}
        </div>
        <div class="informe-col">
          ${celda(iconInf('landmark', INF_ACC, 22), 'Ganancia al Tesorero', $peso(gan), 'acc xl')}
          <div class="informe-comp">${comp.join(' · ')}</div>
        </div>
      </div>`;

    return `<div class="informe-card">
        <div class="informe-head"><div class="informe-title">${e(nombreClaro(p))}</div><span class="informe-brand">Primad<span class="informe-brand-ac">app</span></span></div>
        <div class="informe-period">${iconInf('calendar', INF_SOFT, 24)}<span>${e(p.fecha ? Util.fechaCompleta(p.fecha) : Util.monthYear(p.mesContable))}</span>${p.estado === 'cerrada' ? '' : `<span class="informe-nota">Corte: ${e(cuentaAhora())}</span>`}</div>
        ${top}
        ${grupos}
        ${leyenda}
        ${cuenta}
      </div>`;
  }

  /* EL ACTA (Juan, 28 dic 2026): cerrada y todos pagaron. Ya no hay nada que cobrar, así que arriba va lo que se logró: la ganancia y
     cuánto recibe cada ahorrador. "Todos pagaron" se dice UNA vez (sin un ✓ por persona) y cada quien ocupa siempre dos renglones: nombre
     y monto, y debajo qué llevó. Al pie, las dos cuentas que dan la ganancia. */
  const terminadaInf = (p, inf) => !inf.incompleta && p.estado === 'cerrada' && inf.saldoPendiente <= 0 && (p.asistencias || []).length > 0;
  function actaTemplateHTML(p, inf) {
    const sel = S(), rank = sel.rankProductos(p), pos = id => (rank.has(id) ? rank.get(id) : 0), usados = new Map();
    const conEmo = pr => String(pr.emoji || '').trim() && String(pr.emoji).trim() !== '•';
    const celda = (ic, k, v, cls) => `<div class="informe-cell"><div class="informe-cell-k">${ic}<span>${k}</span></div><div class="informe-cell-v xl ${cls}">${v}</div></div>`;
    const fila = a => {
      const cons = sel.resumenConsumoDe(p, a).slice().sort((x, y) => pos(x.prod.id) - pos(y.prod.id));
      cons.forEach(({ prod }) => usados.set(prod.id, prod));
      const cover = sel.coverDe(p, a) > 0, rol = sel.esPrincipal(p, a) ? 'Anfitrión' : cover ? (cons.length ? '' : 'Solo cover') : coverGrupoDe(p, a) > 0 ? 'Sin cover' : '';
      return `<div class="acta-p"><div class="acta-l"><span>${e(nombrePersona(a.personaId))}</span><b>${$peso(sel.totalAsistencia(p, a))}</b></div>
          <div class="acta-s">${rol ? `<span>${rol}</span>` : ''}${cons.map(({ prod, cantidad }) => `<span class="informe-q">${conEmo(prod) ? `<span class="informe-emo">${e(prod.emoji)}</span>` : e(prod.nombre) + ' '}×${cantidad}</span>`).join('')}</div></div>`;
    };
    const grupo = (estado, titulo, ic) => {
      const gs = p.asistencias.filter(a => a.estadoEnEseMomento === estado).sort((x, y) => sel.totalAsistencia(p, y) - sel.totalAsistencia(p, x));
      if (!gs.length) return '';
      const cov = gs.some(a => sel.coverDe(p, a) > 0) ? coverGrupoDe(p, gs[0]) : 0;
      return `<div class="informe-grupo"><div class="informe-grupo-head"><div class="informe-grupo-l">${ic}<span class="informe-grupo-t">${titulo}</span><span class="informe-grupo-sub">${gs.length}</span></div>${cov ? `<span class="informe-grupo-sub">Cover ${$peso(cov)}</span>` : ''}</div>
          <div class="informe-grid">${gs.map(fila).join('')}</div></div>`;
    };
    const grupos = grupo('ahorrador', 'Ahorradores', iconInf('piggy-bank', INF_ACC, 24)) + grupo('invitado', 'Invitados', iconInf('user', INF_SOFT, 24));
    const ley = [...usados.values()].filter(conEmo).sort((x, y) => pos(x.id) - pos(y.id)).map(pr => `<span class="informe-ley-i">${e(pr.emoji)} ${e(pr.nombre)} ${$peso(pr.precioVenta)}</span>`).join('');
    const lin = (k, v) => `<div class="informe-lin"><span>${k}</span><b>${v}</b></div>`, pi = sel.parteIgual(p);
    return `<div class="informe-card acta">
        <div class="informe-head"><div class="informe-title">${e(enLista(p))}</div><span class="informe-brand">Primad<span class="informe-brand-ac">app</span></span></div>
        <div class="informe-period">${iconInf('calendar', INF_SOFT, 24)}<span>${e(p.fecha ? Util.fechaCompleta(p.fecha) : Util.monthYear(p.mesContable))}</span><span class="acta-ok">${iconInf('check', INF_ACC, 24)}<span>Todos pagaron</span></span></div>
        <div class="informe-panel informe-top">${celda(iconInf('landmark', INF_ACC, 24), 'Ganancia al Tesorero', $peso(sel.ganancia(p)), 'acc')}${pi > 0 ? celda(iconInf('hand-coins', INF_ACC, 24), 'Cada ahorrador recibe', $peso(pi), '') : ''}</div>
        ${grupos}
        ${ley ? `<div class="informe-leyenda">${ley}</div>` : ''}
        <div class="informe-panel acta-cuenta"><div>${lin('Total recogido', $peso(inf.recaudadoTeorico))}${lin('Reembolso anfitrión', '−' + $peso(sel.costoNetoTotal(p)))}</div><div>${lin('Cover', $peso(sel.coverCobrado(p)))}${lin('Margen', $peso(sel.margenTotal(p)))}</div></div>
      </div>`;
  }

  /* CUENTA DE UNA PERSONA (Juan, 28 dic 2026): "Enviar cuenta de cobro" desde Por cobrar manda una IMAGEN, como el informe; antes
     mandaba un texto con el link de la app. Mismo lenguaje del informe, más angosta: es un solo recibo. Con una primada, cuánto y a
     quién arriba y el detalle debajo; con varias, cada una lleva su monto, su detalle y la llave de SU anfitrión. */
  function cuentaTemplateHTML(pid) {
    const filas = S().cuentaDe(pid), una = filas.length === 1, total = filas.reduce((t, x) => t + x.saldo, 0);
    const celda = (ic, k, v, cls) => `<div class="informe-cell"><div class="informe-cell-k">${ic}<span>${k}</span></div><div class="informe-cell-v ${cls}">${v}</div></div>`;
    const llaveK = p => `Pagale a ${e(nombrePersona(p.organizadorPrincipalId))} · Bre-B`;
    const llave = p => { const ll = llaveDe(p); return ll ? celda(iconInf('key-round', INF_ACC, 26), llaveK(p), e(ll), 'acc llave') : ''; };
    const fecha = p => e(p.fecha ? Util.diaMes(p.fecha) : Util.monthName(p.mesContable).toLowerCase());
    const corte = filas.some(x => x.primada.estado !== 'cerrada') ? `<span class="informe-nota">Corte: ${e(cuentaAhora())}</span>` : '';
    return `<div class="informe-card una">
        <div class="informe-head"><div class="informe-title">Cuenta de ${e(nombrePersona(pid))}</div><span class="informe-brand">Primad<span class="informe-brand-ac">app</span></span></div>
        ${una ? `<div class="informe-period">${iconInf('calendar', INF_SOFT, 24)}<span>${e(enLista(filas[0].primada))}, ${fecha(filas[0].primada)}</span></div>` : ''}
        <div class="informe-panel informe-top">${celda(iconInf('wallet', '#e0b341', 26), 'Falta por pagar', $peso(total), 'pend xl')}${una ? llave(filas[0].primada) : ''}</div>
        ${filas.map(({ primada: p, asistencia: a, saldo }) => `<div class="informe-una">
          ${una ? '' : `<div class="informe-lin prm"><span>${e(enLista(p))} <small>${fecha(p)}</small></span><b>${$peso(saldo)}</b></div>`}
          ${desgloseHTML(p, a, 'informe-lin', 'informe-partidas')}
          ${una || !llaveDe(p) ? '' : `<div class="informe-lin"><span>${llaveK(p)}</span><b class="acc">${e(llaveDe(p))}</b></div>`}
        </div>`).join('')}
        ${corte ? `<div class="informe-period pie">${corte}</div>` : ''}
      </div>`;
  }

  /* ---------- Iconografía: Lucide, SVG inline (ver DESIGN.md › Iconografía) ----------
     Solo los <path>/<line> de cada ícono, copiados de lucide.dev (licencia ISC).
     stroke = currentColor (hereda el color del botón → teal por defecto, --alert en destructivos),
     sin fill, stroke-width 1.75, viewBox 0 0 24 24. */
  const ICON_PATHS = {
    'settings-2': '<path d="M20 7h-9"/><path d="M14 17H5"/><circle cx="17" cy="17" r="3"/><circle cx="7" cy="7" r="3"/>',
    'users':      '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
    'chevron-up': '<path d="m18 15-6-6-6 6"/>',
    'user':       '<path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
    'log-in':     '<path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4"/><polyline points="10 17 15 12 10 7"/><line x1="15" x2="3" y1="12" y2="12"/>',
    'log-out':    '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" x2="9" y1="12" y2="12"/>',
    'plus-circle':'<circle cx="12" cy="12" r="10"/><path d="M8 12h8"/><path d="M12 8v8"/>',
    'trash-2':    '<path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/><line x1="10" x2="10" y1="11" y2="17"/><line x1="14" x2="14" y1="11" y2="17"/>',
    'check':      '<polyline points="20 6 9 17 4 12"/>',
    'copy':       '<rect width="14" height="14" x="8" y="8" rx="2" ry="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/>',
    'x':          '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
    'chevron-down':'<path d="m6 9 6 6 6-6"/>',
    'chevron-left':'<path d="m15 18-6-6 6-6"/>',
    'chevron-right':'<path d="m9 18 6-6-6-6"/>',
    'more-vertical':'<circle cx="12" cy="5" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="12" cy="19" r="1"/>',
    'rotate-ccw': '<path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/>',
    'undo-2': '<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>',
    'redo-2': '<path d="m15 14 5-5-5-5"/><path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13"/>',
    'eye':        '<path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/>',
    'edit':       '<path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/>',
    'piggy-bank': '<path d="M19 5c-1.5 0-2.8 1.4-3 2-3.5-1.5-11-.3-11 5 0 1.8 0 3 2 4.5V20h4v-2h3v2h4v-4c1-.5 1.7-1 2-2h2v-4h-2c0-1-.5-1.5-1-2V5z"/><path d="M2 9v1c0 1.1.9 2 2 2h1"/><path d="M16 11h.01"/>',
    'key-round':  '<path d="M2.586 17.414A2 2 0 0 0 2 18.828V21a1 1 0 0 0 1 1h3a1 1 0 0 0 1-1v-1a1 1 0 0 1 1-1h1a1 1 0 0 0 1-1v-1a1 1 0 0 1 1-1h.172a2 2 0 0 0 1.414-.586l.814-.814a6.5 6.5 0 1 0-4-4z"/><circle cx="16.5" cy="7.5" r=".5"/>',
    'ticket-x':   '<path d="M2 9a3 3 0 0 1 0 6v2a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-2a3 3 0 0 1 0-6V7a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2Z"/><path d="m9.5 14.5 5-5"/><path d="m9.5 9.5 5 5"/>',
    'hand-coins': '<path d="M11 15h2a2 2 0 1 0 0-4h-3c-.6 0-1.1.2-1.4.6L3 17"/><path d="m7 21 1.6-1.4c.3-.4.8-.6 1.4-.6h4c1.1 0 2.1-.4 2.8-1.2l4.6-4.4a2 2 0 0 0-2.75-2.91l-4.2 3.9"/><path d="m2 16 6 6"/><circle cx="16" cy="9" r="2.9"/><circle cx="6" cy="5" r="3"/>',
    'wallet':     '<path d="M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1"/><path d="M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4"/>',
    'landmark':   '<line x1="3" x2="21" y1="22" y2="22"/><line x1="6" x2="6" y1="18" y2="11"/><line x1="10" x2="10" y1="18" y2="11"/><line x1="14" x2="14" y1="18" y2="11"/><line x1="18" x2="18" y1="18" y2="11"/><polygon points="12 2 20 7 4 7"/>',
    'coins':      '<circle cx="8" cy="8" r="6"/><path d="M18.09 10.37A6 6 0 1 1 10.34 18"/><path d="M7 6h1v4"/><path d="m16.71 13.88.7.71-2.82 2.82"/>',
    'a-large-small': '<path d="M21 14h-5"/><path d="M16 16v-3.5a2.5 2.5 0 0 1 5 0V16"/><path d="M4.5 13h6"/><path d="m3 16 4.5-9 4.5 9"/>',
    'bell':       '<path d="M10.268 21a2 2 0 0 0 3.464 0"/><path d="M3.262 15.326A1 1 0 0 0 4 17h16a1 1 0 0 0 .74-1.673C19.41 13.956 18 12.499 18 8A6 6 0 0 0 6 8c0 4.499-1.411 5.956-2.738 7.326"/>',
    'map-pin':    '<path d="M20 10c0 4.993-5.539 10.193-7.399 11.799a1 1 0 0 1-1.202 0C9.539 20.193 4 14.993 4 10a8 8 0 0 1 16 0"/><circle cx="12" cy="10" r="3"/>',
    'calendar':   '<path d="M8 2v4"/><path d="M16 2v4"/><rect width="18" height="18" x="3" y="4" rx="2"/><path d="M3 10h18"/>',
    'package':    '<path d="M11 21.73a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73z"/><path d="M12 22V12"/><path d="m3.3 7 7.703 4.734a2 2 0 0 0 2.094 0L20.7 7"/>',
    'share-2':    '<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><line x1="8.59" x2="15.42" y1="13.51" y2="17.49"/><line x1="15.41" x2="8.59" y1="6.51" y2="10.49"/>',
  };
  // icon(name, cls?) → <svg> inline. La clase .icon dimensiona; cls extra opcional.
  function icon(name, cls) {
    const p = ICON_PATHS[name]; if (!p) return '';
    return `<svg class="icon ${cls || ''}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
  }

  // (LEGADO ELIMINADO) El selector-overlay de primada (`primadaSelectorRow`/`selectorSheet`/`selectorFila`)
  // se quitó con la IA list→detalle: la lista de primadas es ahora el HOME (`homeBody`).

  // CONFIGURACIÓN del evento activo = DOS tabs operativos (seg-nav interno): Asistentes (participación,
  // lista compacta) | Productos (precios). NADA MÁS. La identidad (nombre/fecha/mes) se fija al crear
  // (wizard). UN SOLO punto de config: el gear global › Primadas EMBEBE este cuerpo arriba del calendario
  // (se eliminó el segundo engranaje del selector). ui.configTab = pestaña activa (Asistentes/Productos).
  // CONFIGURAR SIN RIESGO (dic 2026). Antes la lista traía por fila "Hacer anfitrión" y una ✕ —15 veces cada
  // uno, pegados al dedo— y los campos de la primada arriba. Ahora la hoja es una lista de NOMBRES: cada fila dice
  // qué es y su valor, y lo que cambia algo vive UN toque más adentro (`ui.configSub`), donde se ve a quién afecta.
  //   null = lista · 'nombre' · 'anfitrion' · 'productos' · 'cover' (primada pasada) · 'persona' (+ ui.configPid)
  function configSubDe(p, ui) {
    const sub = (ui && ui.configSub) || null, cerrada = p.estado === 'cerrada';
    if (sub === 'persona' && (cerrada || !asisDe(p, ui.configPid))) return 'asistentes';
    if ((sub === 'anfitrion' && cerrada) || (sub === 'cover' && !coverDeEntonces(p))) return null;
    return sub;
  }
  function asisDe(p, pid) { return (p.asistencias || []).find(a => a.personaId === pid) || null; }
  // Primada de un MES PASADO y abierta: se puede anotar el cover de entonces (registro histórico, v7).
  function coverDeEntonces(p) { return p.estado !== 'cerrada' && (String(p.mesContable || '') < Util.mesDeFiesta() || S().enCobro(p)); }
  function porNombre(a, b) {
    return nombrePersona(a.personaId).localeCompare(nombrePersona(b.personaId), (root.CONFIG || {}).locale, { sensitivity: 'base' });
  }
  function configTitulo(p, ui) {
    const sub = configSubDe(p, ui);
    return { nombre: tituloNombre(p), anfitrion: 'Anfitrión', productos: 'Productos', cover: 'Cover de ese mes', asistentes: 'Asistentes' }[sub]
      || (sub === 'persona' ? nombrePersona(ui.configPid) : comoTitulo(p));
  }
  // VOLVER va en el título (27 dic 2026): la flecha sola, al lado; el destino lo dice la etiqueta para lectores de pantalla.
  function volverBtn(attrs, a) { return `<button class="back-link" ${attrs} aria-label="Volver a ${a}">${icon('chevron-left')}</button>`; }
  function configPrimadaBody(p, ui) {
    const sub = configSubDe(p, ui);
    if (!sub) return configLista(p);
    return sub === 'nombre' ? configNombre(p, ui) : sub === 'anfitrion' ? configAnfitrion(p)
      : sub === 'productos' ? productosConfig(p, ui) : sub === 'cover' ? configCover(p) : sub === 'asistentes' ? configAsistentes(p) : configPersona(p, asisDe(p, ui.configPid));
  }
  const tituloNombre = p => S().sirveLugar(p) ? 'Fecha y lugar' : 'Nombre y fecha';
  function configLista(p) {
    const cerrada = p.estado === 'cerrada', incompleta = S().primadaIncompleta(p);
    // El año solo se dice si ya pasó: la que viene se entiende sola.
    const otroAnio = !S().sirveLugar(p) && String(p.fecha || '').slice(0, 4) !== Util.mesDeFiesta().slice(0, 4);
    const cuando = p.fecha ? Util.diaMes(p.fecha) + (otroAnio ? ' ' + String(p.fecha).slice(0, 4) : '') : Util.monthYear(p.mesContable);
    const fila = (sub, t, v, fijo) => {
      const cont = `<span class="cfg-id"><span class="cfg-t">${t}</span></span>${v}`;
      return fijo ? `<div class="cfg-fila">${cont}<span class="cfg-sp"></span></div>`
        : `<button class="cfg-fila" data-act="config-sub" data-sub="${sub}">${cont}${icon('chevron-right', 'sm')}</button>`;
    };
    const anf = incompleta ? badge('falta anfitrión', 'warn') : `<span class="cfg-v">${e(nombrePersona(p.organizadorPrincipalId))}</span>`;
    return `<div class="cfg-lista">
        ${fila('nombre', tituloNombre(p), `<span class="cfg-v cfg-cuando">${e(cuando)}${p.hora && S().sirveLugar(p) ? ', ' + Util.hora12(p.hora) : ''}</span>`)}
        ${fila('anfitrion', 'Anfitrión', anf, cerrada)}
        ${fila('productos', 'Productos', `<span class="cfg-v">${p.productos.length}</span>`)}
        ${coverDeEntonces(p) ? fila('cover', 'Cover', `<span class="cfg-v cfg-cov">${$peso(S().coverDe(p, { estadoEnEseMomento: 'ahorrador', rol: 'asistente' }))} · ${$peso(S().coverDe(p, { estadoEnEseMomento: 'invitado', rol: 'asistente' }))}</span>`) : ''}
        ${fila('asistentes', 'Asistentes', `<span class="cfg-v">${p.asistencias.length}</span>`)}
      </div>`;
  }
  // Quiénes son: agrupados por su estado de entonces, con el cover una vez por grupo. Agregar y exonerar viven acá.
  const enFrase = l => l.length < 2 ? l.join('') : l.slice(0, -1).join(', ') + ' y ' + l[l.length - 1];
  function configAsistentes(p) {
    const cerrada = p.estado === 'cerrada';
    const grupo = (estado, titulo) => {
      const g = p.asistencias.filter(a => a.estadoEnEseMomento === estado).sort(porNombre);
      if (!g.length) return '';
      const cover = S().coverDe(p, { estadoEnEseMomento: estado, rol: 'asistente', coverExonerado: false });
      // Muestra la EXCEPCIÓN, no la regla: el cover va una vez en el encabezado; los exonerados, en una línea al pie del grupo.
      const exo = g.filter(a => a.coverExonerado && a.rol === 'asistente' && cover > 0).map(a => e(nombrePersona(a.personaId)));
      const sinCover = exo.length ? `<div class="sin-cover">Sin cover: <b>${enFrase(exo)}</b></div>` : '';
      // Cerrada no se toca nada: los nombres van como texto, no como botones.
      const gente = cerrada ? `<div class="bal-rep-list">${g.map(a => e(nombrePersona(a.personaId))).join(', ')}</div>`
        : `<div class="wz-chips wz-gente">${g.map(a => `<button class="chip" data-act="config-persona" data-pid="${e(a.personaId)}">${e(nombrePersona(a.personaId))}</button>`).join('')}</div>`;
      return `<div class="grp-head"><span class="grp-titulo">${titulo} <span class="grp-n">${g.length}</span></span>${cover > 0 ? `<span class="grp-cover">Cover ${$peso(cover)}</span>` : ''}</div>${gente}${sinCover}`;
    };
    const personas = p.asistencias.length ? grupo('ahorrador', 'Ahorradores') + grupo('invitado', 'Invitados')
      : '<div class="empty-soft">Nadie todavía. Agregá a quien llegue.</div>';
    return `${personas}${addAsisFoot(p)}`;
  }
  function configNombre(p, ui) {
    // Día OPCIONAL: seguido se programa el mes sin saber el día. Texto en vivo (commitQuiet) → no pierde el foco.
    const dia = (/^\d{4}-\d{2}-(\d{2})$/.exec(String(p.fecha)) || [])[1] || '';
    return `<label class="fld cfg-nombre"><span>Nombre</span>
        <input class="ti" data-ch="rename-primada" data-id="${e(p.id)}" value="${e(p.nombre)}" maxlength="40" aria-label="Nombre de la primada"></label>
      <div class="grid2 cfg-fecha">
        <label class="fld"><span>Mes</span>
          <input class="ti" type="month" data-ch="mes-primada" data-id="${e(p.id)}" value="${e(p.mesContable)}" aria-label="Mes de la primada"></label>
        <label class="fld"><span>Día</span>
          <input class="ti" type="number" min="1" max="31" inputmode="numeric" placeholder="—" data-ch="dia-primada" data-id="${e(p.id)}" value="${dia}" aria-label="Día de la primada"></label>
      </div>
      ${S().sirveLugar(p) ? `<label class="fld cfg-hora"><span>Hora</span>
          <input class="ti" type="time" data-ch="hora-primada" data-id="${e(p.id)}" value="${e(p.hora || '')}" aria-label="Hora de la primada"></label>
      <label class="fld cfg-dir"><span>Dirección</span>
        <textarea class="ti" rows="2" data-ch="dir-primada" data-id="${e(p.id)}" maxlength="200"${ui && ui.authEstado === 'out' ? ' readonly data-act="poner-cita"' : ''} autocomplete="off" autocapitalize="words" placeholder="${p.conLugar && ui && ui.authEstado === 'out' ? 'Entrá para verla' : 'Calle, número y apartamento'}" aria-label="Dirección">${e(S().direccionDe(p))}</textarea></label>
      <div class="cfg-hint">La ven quienes entran y el grupo, hasta el otro día.</div>` : ''}
      ${ui && ui.admin ? `<button class="menu-item danger cfg-quitar" data-act="borrar-primada" data-id="${e(p.id)}">${icon('trash-2')}Eliminar esta primada</button>` : ''}`;
  }
  // Cualquier asistente puede ser anfitrión, también un invitado: recibe los pagos, pero no entra al reparto.
  function configAnfitrion(p) {
    if (!p.asistencias.length) return `<div class="empty-soft">Primero agregá a los asistentes.</div>`;
    return `<div class="cfg-hint">Recibe los pagos y no paga cover.</div>
      <div class="wz-chips wz-gente">${p.asistencias.slice().sort(porNombre).map(a => {
        const es = S().esPrincipal(p, a);
        return `<button class="chip${es ? ' on' : ''}" ${es ? 'data-act="config-sub" data-sub=""' : `data-act="hacer-principal" data-pid="${e(a.personaId)}"`} aria-pressed="${es ? 'true' : 'false'}">${e(nombrePersona(a.personaId))}</button>`;
      }).join('')}</div>`;
  }
  function configCover(p) {
    const inp = (est, lbl) => `<label class="fld"><span>${lbl}</span>
        <input class="ti" type="text" data-plata autocomplete="off" inputmode="numeric" value="${$peso(S().coverDe(p, { estadoEnEseMomento: est, rol: 'asistente', coverExonerado: false }))}" data-ch="cover-primada-${est}" data-id="${e(p.id)}" aria-label="Cover ${est} de esta primada"></label>`;
    return `<div class="cfg-hint">No cambia el cover actual.</div>
      <div class="grid2">${inp('ahorrador', 'Ahorrador')}${inp('invitado', 'Invitado')}</div>`;
  }
  // Ahorrador o invitado: UNA forma de elegirlo en toda la app, con los mismos botones de los nombres.
  const estadoChips = (act, on, pid) => `<div class="wz-chips wz-gente estado-chips">${['ahorrador', 'invitado'].map(est =>
    `<button class="chip${on === est ? ' on' : ''}" data-act="${act}"${pid ? ` data-pid="${e(pid)}"` : ''} data-estado="${est}" aria-pressed="${on === est}">${cap(est)}</button>`).join('')}</div>`;
  function configPersona(p, a) {
    const pid = a.personaId, nom = e(nombrePersona(pid)), esPrin = S().esPrincipal(p, a);
    return `<div class="fld"><span>En esta primada fue</span>${estadoChips('set-estado-momento', a.estadoEnEseMomento, pid)}</div>
      <div class="cfg-hint">Cambia su cover y si entra al reparto.</div>
      ${a.rol === 'organizador' ? `<div class="cfg-hint cfg-quitar">${nom} organiza: no paga cover.</div><button class="menu-item cfg-noorg" data-act="ya-no-organiza" data-pid="${e(pid)}">${icon('user')}Ya no organiza</button>` : ''}
      ${esPrin
        ? `<div class="cfg-hint cfg-quitar">Es quien recibe los pagos. Para quitar a ${nom}, primero elegí otro anfitrión.</div>`
        : `<button class="menu-item danger cfg-quitar" data-act="remove-asistencia" data-pid="${e(pid)}">${icon('trash-2')}Quitar de esta primada</button>`}`;
  }
  // ¿Hay algún asistente que PAGA cover (rol 'asistente' + cover del grupo > 0)? → tiene sentido ofrecer exonerar.
  function hayCoverParaExonerar(p) {
    return (p.asistencias || []).some(a => a.rol === 'asistente'
      && S().coverDe(p, { estadoEnEseMomento: a.estadoEnEseMomento, rol: 'asistente', coverExonerado: false }) > 0);
  }
  function addAsisFoot(p) {
    if (p.estado === 'cerrada') return '';
    // "+ Agregar asistente" (alta) y, si alguien paga cover, "+ Exonerar cover" (cortesía: elegir a quién no cobrar).
    const exonerar = hayCoverParaExonerar(p)
      ? `<button class="add-link al-ras" data-act="open-exonerar">${icon('plus-circle')}Exonerar cover</button>` : '';
    return `<div class="prow-foot"><button class="add-link al-ras" data-act="open-add-asis">${icon('plus-circle')}Agregar asistente</button>${exonerar}</div>`;
  }

  // Hoja "Exonerar cover" (cortesía): los que PAGAN cover, en los mismos botones de nombres del Anfitrión; tap = exonerar/cobrar.
  function exonerarSheet(state, ui) {
    const p = S().activePrimada();
    const head = `<div class="sheet-head"><div class="sheet-title">Exonerar cover</div>
      <button class="gear" data-act="close-overlay" aria-label="Cerrar">${icon('x')}</button></div>`;
    if (!p) return `<div class="sheet">${head}<div class="empty-soft">Sin primada</div></div>`;
    const cands = (p.asistencias || []).filter(a => a.rol === 'asistente'
      && S().coverDe(p, { estadoEnEseMomento: a.estadoEnEseMomento, rol: 'asistente', coverExonerado: false }) > 0).sort(porNombre);
    const filas = cands.length
      ? `<div class="cfg-hint">Los marcados no pagan cover.</div><div class="wz-chips wz-gente">${cands.map(a => `<button class="chip${a.coverExonerado ? ' on' : ''}" data-act="toggle-exonerado" data-pid="${e(a.personaId)}" aria-pressed="${a.coverExonerado ? 'true' : 'false'}">${e(nombrePersona(a.personaId))}</button>`).join('')}</div>`
      : '<div class="empty-soft">Nadie paga cover en esta primada.</div>';
    return `<div class="sheet">${head}
      <div class="sheet-body">
        ${filas}
      </div></div>`;
  }

  // Progressive disclosure: SOLO lo consumido (cantidad>0) con stepper. Bajar a 0 lo quita
  // (vuelve a estar disponible en el chip picker). Vacío → mensaje, no tarjeta en blanco.
  // MODELO 3 — Lista viva: los productos de la persona ACTIVA se muestran INLINE como CHIPS (no acordeón
  // + stepper). Dos tipos de chip, en una sola fila que envuelve:
  //   · CONSUMIDO (`.chip.has`): emoji + NOMBRE + ×cantidad. El nombre NO desaparece al pasar de disponible a
  //     consumido (antes quedaba solo el emoji → confundía al apuntar, sobre todo con un producto recién creado).
  //     El cuerpo es +1 (gesto frecuente); un `−` chico
  //     subordinado hace −1 (corrección). Solo aparece en la persona activa (es el único lugar con chips).
  //   · DISPONIBLE (`.chip`): emoji + nombre + precio; tap = +1 (0→1 → pasa a ser consumido).
  // CERRADA: chips de solo lectura (sin +/−); si no consumió, "Sin consumo".
  function chipsConsumoViva(p, a, ui) {
    const cerrada = p.estado === 'cerrada';
    // CERRADA: solo lo consumido, de solo lectura (la misma fila, sin controles).
    if (cerrada) {
      const cons = S().consumidosDe(p, a);
      const ro = cons.map(prod =>
        `<span class="chip has ro"><span class="chip-nom">${e(prod.emoji)} ${e(prod.nombre)}</span> <b class="chip-q">×${S().cantidadDe(p, a, prod)}</b></span>`).join('');
      const vacioRO = cons.length ? '' : '<div class="muted small consumo-vacio">Sin consumo</div>';
      return `<div class="chips-viva">${ro}${vacioRO}</div>`;
    }
    // ══ ORDEN ESTABLE: TODOS los productos, SIEMPRE, en orden de catálogo ══════════════════════════════
    // ANTES la lista se partía en dos grupos (consumidos arriba, disponibles abajo): al apuntar, el producto
    // SALTABA al grupo de arriba y TODO lo de abajo se reacomodaba **bajo el dedo**. Medido con datos reales:
    // el punto exacto que acababas de tocar pasaba a ser el +1 de OTRO producto, sin animación y en 0,1ms.
    // Querer 3 brownies con 3 toques en el mismo sitio registraba 3 productos distintos (error medido de
    // $64.000, uno de ellos la botella de aguardiente). La causa NO era "un toque = +1" —que es lo mejor del
    // patrón, y se conserva— sino el REFLOW. Hoy nada se mueve nunca: consumir solo cambia el ×N.
    // (Es lo que hacen Square y Toast: rejilla de productos FIJA + el ticket aparte.)
    // La fila mide igual con 0 que con N (mismas columnas): a 0 muestra el PRECIO y el − va inerte; a N≥1
    // muestra ×N y el − corrige. Así tampoco hay salto al pasar de 0 a 1.
    const filas = (p.productos || []).map(prod => {
      const q = S().cantidadDe(p, a, prod);   // v6: cantidad = Σ filas de consumo
      const cero = q === 0;
      const lbl = e(prod.nombre);
      return `<span class="chip has${cero ? ' cero' : ''}">
          <button class="chip-plus" data-act="item-plus" data-pid="${e(a.personaId)}" data-prod="${e(prod.id)}" aria-label="${lbl}: más"><span class="chip-nom">${e(prod.emoji)} ${lbl}</span></button>
          <button class="chip-minus" data-act="item-minus" data-pid="${e(a.personaId)}" data-prod="${e(prod.id)}" aria-label="${lbl}: menos"${cero ? ' disabled aria-hidden="true"' : ''}>−</button>
          <button class="chip-add" data-act="item-plus" data-pid="${e(a.personaId)}" data-prod="${e(prod.id)}" aria-label="${lbl}: más">${cero ? `<i class="chip-precio">${$peso(prod.precioVenta)}</i>` : `<b class="chip-q">×${q}</b>`}<span class="chip-mas">+</span></button>
        </span>`;
    }).join('');
    const chipsCons = filas, chipsDisp = '', vacio = '';
    // PRODUCTO NUEVO desde la ficha (fricción reportada en primadas reales, oct 2026): agregar un ASISTENTE
    // era obvio ("+ Agregar" a la vista) pero agregar un PRODUCTO solo existía escondido en ⚙ Configurar ›
    // Productos. El caso real es "alguien pide algo que no estaba en la lista": se resuelve desde la ficha de
    // ESA persona, y el producto se crea y se le apunta en el mismo gesto. Va al pie de la rejilla, así que
    // no mueve nada de lo que ya está (orden estable: el producto nuevo entra al final del catálogo).
    const addProd = `<button class="add-link add-prod" data-act="open-add-prod" data-pid="${e(a.personaId)}">${icon('plus-circle')}Producto nuevo</button>`;
    return `<div class="chips-viva">${chipsCons}${chipsDisp}${vacio}</div><div class="ficha-pie">${addProd}${pagarLink(p, a)}</div>`;
  }

  // QUÉ LLEVA CADA QUIEN (dic 2026): el renglón de abajo del nombre repetía "Ahorrador" en casi todos; ahora dice lo que
  // pidió. Solo se nombra al Anfitrión: Invitado se lee en Configurar y en la cuenta que se comparte. Siempre UN renglón, en el orden del catálogo: apuntar no cambia el alto.
  function subFila(p, a, esPrin) {
    const cons = S().resumenConsumoDe(p, a);
    if (!cons.length) {   // sin consumos, dice de dónde sale su monto
      if (esPrin) return '<span class="rol-tag">Anfitrión</span>';
      const q = a.rol !== 'asistente' ? 'organiza' : S().coverDe(p, a) ? 'solo cover' : 'sin cover';
      return `<span class="rol-tag">${cap(q)}</span>`;
    }
    // Lo que entra en 320px sin cortar una cantidad: 4 emojis (2 si además dice Anfitrión); un nombre ocupa por dos.
    const peso = x => conEmoji(x.prod) ? 1 : 2, tope = esPrin ? 2 : 4, ver = [];
    let van = 0; for (const x of cons) { if (ver.length && van + peso(x) > (ver.length === cons.length - 1 ? tope : tope - (esPrin ? 0 : 1))) break; ver.push(x); van += peso(x); }
    return (esPrin ? '<span class="rol-tag">Anfitrión</span>' : '')
      + ver.map(({ prod, cantidad }) => conEmoji(prod) ? `<span class="asis-q">${e(prod.emoji)} ×${cantidad}</span>` : `<span class="asis-q nom"><span>${e(prod.nombre)}</span> ×${cantidad}</span>`).join('')
      + (cons.length > ver.length ? `<span class="asis-q mas">+${cons.length - ver.length}</span>` : '');
  }
  function conEmoji(prod) { const em = String((prod && prod.emoji) || '').trim(); return !!em && em !== '•'; }

  // MODELO 3 — Lista viva: la fila del asistente está SIEMPRE visible (nombre + total), sin chevron ni
  // acordeón. Tap en la fila = ACTIVAR (única activa a la vez, `ui.activaPid`); al activarse, sus productos
  // aparecen INLINE debajo como chips (apuntar en 1 tap) + el bloque de PAGO como footer. El resto de la
  // lista sigue visible. SALDADA: nombre y monto atenuados + ✓ teal.
  function asistenteFilaViva(p, a, ui) {
    const total = S().totalAsistencia(p, a);
    const esPrin = S().esPrincipal(p, a);
    const activa = ui && ui.activaPid === a.personaId;
    const saldado = S().saldoDe(p, a) === 0 && total > 0;
    // AQUÍ NO SE COBRA (decisión del PM, sep 2026): esta lista es para APUNTAR el consumo. El check de pago
    // vivía también en la fila y quedaba DUPLICADO con el del Balance; se quitó de acá. Pagar es un momento
    // distinto del consumo —pasa mirando el Balance, casi siempre al día siguiente— y ahí vive su control.
    // La fila SÍ sigue DICIENDO quién saldó (atenuado, con ✓) y quién debe (en tinta plena):
    // informar es lectura, cobrar es acción, y son dos trabajos distintos.
    const checkInline = saldado ? ` <span class="asis-check" title="Saldado">${icon('check', 'sm')}</span>` : '';
    const fila = `<button class="asis-fila ${activa ? 'on' : ''}${S().saldoDe(p, a) === 0 ? ' saldada' : ''}" data-act="activar-asis" data-pid="${e(a.personaId)}" aria-expanded="${activa ? 'true' : 'false'}">
          <span class="asis-fila-stack">
            <span class="asis-fila-id ${saldado ? 'saldado' : ''}"><b>${e(nombrePersona(a.personaId))}</b>${checkInline}</span>
            <span class="asis-sub">${subFila(p, a, esPrin)}</span>
          </span>
          <span class="acc-amt">${$peso(total)}</span>
        </button>`;
    if (!activa) return `<div class="asis">${fila}</div>`;
    // REVEAL de la persona activa: chips (apuntar) ARRIBA, PAGO abajo (saldar = menos frecuente). El rol,
    // el cover y "Quitar" son CONFIGURACIÓN (overlay Configurar › Asistentes), no aquí.
    return `<div class="asis on">
      ${fila}
      <div class="asis-reveal">
        ${chipsConsumoViva(p, a, ui)}
        ${pagoBlock(p, a, ui)}
      </div>
    </div>`;
  }

  // Bloque de PAGO por asistencia (binario). El que paga se autosirve: "Pagar" abre una hoja con la
  // llave Bre-B del principal + el monto. SIGUE activo aunque la primada esté cerrada (INVARIANTE #4:
  // la cuenta se cierra, los pagos llegan después). El principal está auto-saldado → sin pago.
  function pagoBlock(p, a, ui) {
    if (S().esPrincipal(p, a)) return '';
    const total = S().totalAsistencia(p, a);
    if (total <= 0) return '';
    // Pidió algo DESPUÉS de pagar: la misma línea lo dice y ofrece volverlo a cobrar. No se decide solo.
    if (a.pagado && ui && ui.pagadoCon && S().totalAsistencia(p, a) > ui.pagadoCon[p.id + '|' + a.personaId]) {
      return `<div class="pay paid">
        <span class="pay-state otra">Ya había pagado</span>
        <button class="pay-debe" data-act="set-no-pagado" data-pid="${e(a.personaId)}">Vuelve a deber</button>
      </div>`;
    }
    if (a.pagado) {
      return `<div class="pay paid">
        <span class="pay-state">${icon('check', 'sm')}Pagado</span>
        <button class="mini ghost" data-act="set-no-pagado" data-pid="${e(a.personaId)}">Deshacer</button>
      </div>`;
    }
    return p.estado === 'cerrada' ? `<div class="ficha-pie">${pagarLink(p, a)}</div>` : '';   // abierta: va en el renglón de "Producto nuevo"
  }
  function pagarLink(p, a) {
    return S().esPrincipal(p, a) || a.pagado || S().totalAsistencia(p, a) <= 0 ? '' : `<button class="add-link pagar-l" data-act="open-pagar" data-pid="${e(a.personaId)}">Pagar${icon('chevron-right', 'sm')}</button>`;
  }

  // Hoja "Pagar": muestra la llave Bre-B del PRINCIPAL de esta primada (snapshot pago.breB, fallback
  // a la llave vigente del principal) + el monto que debe la persona + "Copiar" + "Ya pagué" (el que
  // paga se autosirve y marca su propio pago). Sin comprobante en la app (se comparte por fuera).
  const copiarMonto = n => `<button class="copiar" data-act="copiar-monto" data-monto="${e(String(Math.round(n)))}" aria-label="Copiar el monto">${icon('copy')}</button>`;   // solo el número: así lo recibe el banco
  // La llave, sin caja: el dato y su ícono de copiar, igual que el monto.
  const copiarLlave = ll => `<button class="copiar" data-act="copiar-llave" data-llave="${e(ll)}" aria-label="Copiar la llave">${icon('copy')}</button>`;
  const llaveFila = ll => `<div class="pagar-llave"><span class="pagar-llave-val breb-val">${e(ll)}</span>${copiarLlave(ll)}</div>`;
  // La cuenta de OTRO: de quién es la llave y la llave, en un renglón (como en el Balance). Quien paga la ve en grande.
  const llaveUna = (prin, ll) => `<div class="pagar-llave una"><span class="una-id"><span class="pagar-to">Bre-B de <b>${e(prin)}</b></span> <span class="pagar-llave-val breb-val">${e(ll)}</span></span>${copiarLlave(ll)}</div>`;
  function pagarSheet(state, ui) {
    const p = S().activePrimada();
    const a = p && (p.asistencias || []).find(x => x.personaId === (ui && ui.pagarPid));
    const head = (titulo) => `<div class="sheet-head"><div class="sheet-title">${titulo}</div>
      <button class="gear" data-act="close-overlay" aria-label="Cerrar">${icon('x')}</button></div>`;
    if (!p || !a) return `<div class="sheet">${head('Pagar')}<div class="empty-soft">Sin datos</div></div>`;
    const total = S().totalAsistencia(p, a);
    const principalId = p.organizadorPrincipalId;
    const llave = (p.pago && p.pago.breB) || (principalId ? (S().persona(principalId) || {}).breB : null) || '';
    const nombrePrin = principalId ? nombrePersona(principalId) : '—';
    const desg = desgloseHTML(p, a, 'bal-row', 'pagar-desglose');   // qué está pagando: debajo de lo que hay que hacer, como en "Tu cuenta"
    const mia = yoId(ui) === a.personaId;   // si la abre otro, la cuenta dice de quién es y nadie habla por quien debe
    const llaveBlock = !llave ? sinLlaveHTML(p, ui) : mia ? `<div class="pagar-to">Por Bre-B</div>${llaveFila(llave)}` : llaveUna(nombrePrin, llave);
    const cuerpo = `
      <div class="monto-fila"><div class="pagar-amount${!mia && a.pagado ? ' cero' : ''}">${$peso(total)}</div>${copiarMonto(total)}</div>
      ${llaveBlock}
      ${mia ? `<button class="btn${llave ? '' : ' ghost'}" data-act="marcar-pagado" data-pid="${e(a.personaId)}">${icon('check')}Ya pagué</button>${desg}`
        : `${desg}<button class="asis-pay cuenta-pay${a.pagado ? ' on' : ''}" data-act="marcar-pagado" data-pid="${e(a.personaId)}" data-estado="${a.pagado ? 'ya' : 'debe'}" aria-pressed="${!!a.pagado}"><span>Ya pagó</span><span class="circ">${a.pagado ? icon('check', 'sm') : ''}</span></button>`}`;
    return `<div class="sheet">${head(mia ? 'Pagar a ' + e(nombrePrin) : 'Cuenta de ' + e(nombrePersona(a.personaId)))}<div class="sheet-body pagar">${cuerpo}</div></div>`;
  }

  // "+ Agregar" en operación = acción simple: abre una HOJA con el directorio (addAsisSheet).
  // Nada de selector inline ni "Nueva persona" desparramados aquí.
  function pickerAsistentes(p, ui) {
    if (p.estado === 'cerrada') return '';
    return `<button class="add-link" data-act="open-add-asis">${icon('plus-circle')}Agregar</button>`;
  }
  // EN PLENA FIESTA: abierta, con anfitrión y todavía sin cobrar. Acá se apunta; el cobro (nombre por nombre) es de después.
  function enFiesta(p) { return !!p && p.estado === 'abierta' && !S().porVenir(p) && !S().primadaIncompleta(p) && !S().enCobro(p); }
  // La ronda es lo que más se usa esa noche: queda pegada abajo mientras se ve la lista y descansa al final de ella, antes del Balance.
  function rondaPie(p) {
    return p.asistencias.length > 1 && p.productos.length ? `<div class="ronda-fija"><button class="btn" data-act="open-ronda">${icon('users')}Apuntar una ronda</button></div>` : '';
  }
  // Fuera de la fiesta (se corrige algo al cobrar) va ARRIBA de la lista, en un renglón con "Lo último".
  function rondaLink(p) {
    if (p.estado === 'cerrada') return '';   // cerrada no se apunta ni se deshace nada
    const ronda = p.asistencias.length > 1 && p.productos.length;
    const ult = (p.consumos || []).length;   // ocupa su sitio desde antes: que aparezca no mueve nada
    if (!ronda && !ult) return '';
    return `<div class="asis-ronda">${ronda ? `<button class="add-link" data-act="open-ronda">${icon('users')}Apuntar una ronda</button>` : '<span></span>'}
      ${ult ? '<button class="add-link" data-act="open-ultimo">Lo último</button>' : ''}</div>`;
  }

  // LO ÚLTIMO APUNTADO (dic 2026): con varios celulares y relojes a la vez, la misma cerveza se puede apuntar dos veces.
  // La lista queda FIJA mientras se ve (`ui.ultFijo`): lo que llega de otro celular se ofrece arriba y lo deshecho se queda
  // en su sitio, para que ningún "Deshacer" cambie de dueño bajo el dedo. Dos renglones por consumo; dice "Vos" en lo tuyo.
  function ultimoSheet(state, ui) {
    const p = S().activePrimada(), cerrada = !p || p.estado === 'cerrada';
    const head = `<div class="sheet-head"><div class="sheet-title">Lo último</div>
      <button class="gear" data-act="close-overlay" aria-label="Cerrar">${icon('x')}</button></div>`;
    if (!p) return `<div class="sheet">${head}</div>`;   // otro celular la eliminó: el controller vuelve al inicio
    const filas = (ui && ui.ultFijo) || (p ? S().ultimosConsumos(p) : []), nuevo = (ui && ui.ultNuevo) || {};
    const vivos = new Set(((p && p.consumos) || []).map(c => c.id)), vistos = new Set(filas.map(f => f.id).concat(Object.values(nuevo)));
    const faltan = [...vivos].filter(id => !vistos.has(id)).length;
    const map = (ui && ui.apuntadores) || {}, mio = ui && ui.miUid;
    const fila = f => {
      const esta = vivos.has(nuevo[f.id] || f.id);
      const prod = p.productos.find(x => x.id === f.productoId), va = p.asistencias.some(x => x.personaId === f.personaId);
      const de = map[f.apuntadoPor], quien = f.mio || (f.apuntadoPor && f.apuntadoPor === mio) ? 'vos' : !de ? '' : S().persona(de) ? nombrePersona(de) : de;   // el admin ve quién; los demás, solo lo suyo
      // Todo pasa la misma tarde o noche: "p. m." en cada renglón no dice nada. Solo se dice en la mañana, donde sí haría dudar.
      const h = f.createdAt ? new Date(f.createdAt).getHours() : 0, larga = f.createdAt ? Util.horaCorta(f.createdAt).replace(/^0/, '').replace(/\s/g, '\u00a0') : '';
      const hora = h >= 6 && h < 12 ? larga : larga.replace(/\s*[ap]\.?\s*m\.?$/i, '');
      const btn = cerrada || (!esta && !(prod && va)) ? '' : `<button class="ult-btn" data-act="${esta ? 'quitar-consumo' : 'rehacer-consumo'}" data-id="${e(f.id)}" aria-label="${esta ? 'Deshacer' : 'Rehacer'}: ${e(prod ? prod.nombre : '')} de ${e(nombrePersona(f.personaId))}">${icon(esta ? 'undo-2' : 'redo-2')}</button>`;
      return `<div class="ult-fila${esta ? '' : ' no'}"><div class="ult-id"><b>${e(nombrePersona(f.personaId))}</b> ${prod && conEmoji(prod) ? `<span role="img" aria-label="${e(prod.nombre)}">${e(prod.emoji)}</span>` : `<span>${e(prod ? prod.nombre : '—')}</span>`}${va ? quien ? ` <small${quien === 'vos' ? '' : ' class="de"'}>por ${e(quien)}</small>` : '' : ' <small>ya no está en la primada</small>'}</div>${va && hora ? `<span class="ult-h">${e(hora)}</span>` : ''}${btn}</div>`;
    };
    const sub = faltan ? `<button class="add-link" data-act="open-ultimo">Ver ${faltan} ${faltan === 1 ? 'nuevo' : 'nuevos'}</button>` : `<span>${cerrada ? 'La cuenta está cerrada.' : 'La flecha deshace el que sobra.'}</span>`;
    return `<div class="sheet full">${head}<div class="sheet-body"><div class="ult-sub">${sub}</div>${filas.length ? filas.map(fila).join('') : '<div class="empty-soft">Nada apuntado todavía.</div>'}</div></div>`;
  }

  // APUNTAR UNA RONDA (dic 2026): "cinco cervezas para estos cinco" eran 10 toques y 7 desplazamientos, ficha por
  // ficha. MEZCLADA: se toca un producto y a quienes lo pidieron, otro producto y a los suyos, y se apunta todo junto.
  // Lo elegido va en una marca SOBRE el botón (`.ronda-m`), no adentro: si el botón creciera, los demás se correrían
  // bajo el dedo. Nada viene marcado: no se apunta sin elegir.
  // Resumen de una ronda: [{ prod, n }] en el orden del catálogo, solo con quien y lo que sigue estando.
  function rondaResumen(p, sel) {
    return p.productos.map(prod => ({ prod, n: p.asistencias.filter(a => sel.has(a.personaId + '|' + prod.id)).length })).filter(x => x.n);
  }
  function rondaTexto(rs) { return rs.map(({ prod, n }) => `${conEmoji(prod) ? prod.emoji : prod.nombre} ×${n}`).join('  '); }
  function rondaSheet(state, ui) {
    const p = S().activePrimada();
    const head = `<div class="sheet-head"><div class="sheet-title">Apuntar una ronda</div>
      <button class="gear" data-act="close-overlay" aria-label="Cerrar">${icon('x')}</button></div>`;
    if (!p || p.estado === 'cerrada') return `<div class="sheet">${head}<div class="empty-soft">La cuenta está cerrada.</div></div>`;
    const r = ui.ronda || { prod: null, sel: new Set(), espera: new Set() };
    const prod = p.productos.find(x => x.id === r.prod) || null;
    // La gente y los productos quedan como estaban AL ABRIR (`r.fija`): si otro celular quita a alguien o marca un pago, nada
    // se corre bajo el dedo. Quien ya no está sigue en su sitio, apagado y sin sumar.
    const fija = r.fija || { prods: p.productos, gente: p.asistencias.map(a => ({ personaId: a.personaId, pago: a.pagado && !S().esPrincipal(p, a) })) };
    const gente = fija.gente.slice().sort(porNombre), hayP = new Set(p.productos.map(x => x.id)), hayA = new Set(p.asistencias.map(a => a.personaId));
    const rs = rondaResumen(p, r.sel), total = rs.reduce((t, x) => t + x.n, 0), esperan = gente.some(a => hayA.has(a.personaId) && r.espera.has(a.personaId));
    const marca = t => t ? `<em class="ronda-m">${t}</em>` : '';
    const chipP = x => { const y = rs.find(k => k.prod.id === x.id), on = !!prod && prod.id === x.id;
      return `<button class="chip ${on ? 'on' : ''}" data-act="ronda-prod" data-prod="${e(x.id)}" ${hayP.has(x.id) ? '' : 'disabled'} aria-pressed="${on ? 'true' : 'false'}">${conEmoji(x) ? e(x.emoji) + ' ' : ''}${e(x.nombre)}${marca(y ? '×' + y.n : '')}</button>`; };
    const chipA = a => {
      const suyos = p.productos.filter(x => r.sel.has(a.personaId + '|' + x.id)), esta = hayA.has(a.personaId);
      // Marcado = tiene el producto ACTIVO; lo demás se ve solo en la marca, con el activo primero.
      const on = esta && (prod ? r.sel.has(a.personaId + '|' + prod.id) : suyos.length || r.espera.has(a.personaId));
      if (on && prod) suyos.sort((x, y) => (y.id === prod.id) - (x.id === prod.id));
      const m = suyos.slice(0, suyos.length > 3 ? 2 : 3).map(x => conEmoji(x) ? e(x.emoji) : e(x.nombre.charAt(0))).join('') + (suyos.length > 3 ? '+' + (suyos.length - 2) : '');
      return `<button class="chip ${on ? 'on' : ''}" data-act="ronda-quien" data-pid="${e(a.personaId)}" ${esta ? '' : 'disabled'} aria-pressed="${on ? 'true' : 'false'}">${e(nombrePersona(a.personaId))}${a.pago ? '<i>pagó</i>' : ''}${marca(esta ? m : '')}</button>`; };
    const listo = total > 0 && !esperan;
    const todos = gente.filter(a => hayA.has(a.personaId)).every(a => prod ? r.sel.has(a.personaId + '|' + prod.id) : r.espera.has(a.personaId) || p.productos.some(x => r.sel.has(a.personaId + '|' + x.id)));
    // La ronda anterior de ESTA primada (la recuerda el celular mientras la app está abierta), solo con quien sigue estando.
    const u = ui.rondaUlt && ui.rondaUlt.prm === p.id ? ui.rondaUlt : null, us = u ? rondaResumen(p, u.sel) : [];
    const uq = u ? gente.filter(a => us.some(x => u.sel.has(a.personaId + '|' + x.prod.id))) : [];
    const otra = us.length ? `<button class="btn ghost ronda-otra" data-act="ronda-otra"><span>Otra igual: ${e(rondaTexto(us))}</span><small>${e(uq.map(a => nombrePersona(a.personaId)).join(', '))}</small></button>` : '';
    const lbl = listo ? (rs.length === 1 ? `Apuntar ${total} ${e(rs[0].prod.nombre)}` : rs.length < 4 && rs.every(x => conEmoji(x.prod)) ? `Apuntar ${total}:  ${e(rondaTexto(rs))}` : `Apuntar ${total} · ${rs.length} productos`)
      : esperan ? 'Elegí qué' : prod ? 'Elegí para quiénes' : 'Elegí qué y para quiénes';
    return `<div class="sheet full ronda">${head}<div class="sheet-body">
        ${otra}
        <div class="home-sub">Qué</div><div class="wz-chips">${p.productos.map(chipP).join('')}</div>
        <div class="home-sub ronda-q"><span class="ronda-de">Para quiénes${prod ? ' · ' + (conEmoji(prod) ? e(prod.emoji) + ' ' : '') + e(prod.nombre) : ''}</span><button class="add-link" data-act="ronda-todos">${todos ? 'Ninguno' : 'Todos'}</button></div><div class="wz-chips">${gente.map(chipA).join('')}</div>
      </div><div class="ronda-pie"><button class="btn" data-act="apuntar-ronda" ${listo ? '' : 'disabled'}>${lbl}</button></div></div>`;
  }

  // Hoja simple "Agregar asistente": lista del directorio (los que NO están aún). Tocar uno lo
  // agrega y queda abierta para sumar varios. "Nueva persona" NO vive aquí: enlace a Personas.
  // Hoja "Producto nuevo" abierta desde la ficha de una persona: mismo formulario que Configurar › Productos
  // (mismos ids pn-*, así hereda la autosugerencia de emoji), pero el botón CREA y APUNTA 1 a esa persona.
  function addProdSheet(state, ui) {
    const p = S().activePrimada();
    const pid = ui && ui.addProdPid;
    const nom = pid ? nombrePersona(pid) : '';
    const head = `<div class="sheet-head"><div class="sheet-title">${nom ? `¿Qué pidió ${e(nom)}?` : 'Producto nuevo'}</div>
      <button class="gear" data-act="close-overlay" aria-label="Cerrar">${icon('x')}</button></div>`;
    if (!p || p.estado === 'cerrada') return `<div class="sheet">${head}<div class="empty-soft">La cuenta está cerrada</div></div>`;
    const ya = vendidosChips(S().vendidos(p.productos.map(x => x.nombre)), [], true);
    if (ya && !ui.prodNuevo) return `<div class="sheet">${head}<div class="sheet-body prod-new">${ya}<button class="add-link al-ras" data-act="otro-producto">${icon('plus-circle')}Otro producto</button></div></div>`;
    return `<div class="sheet">${head}
      <div class="sheet-body prod-new">
        ${ya}
        ${prodIdInput('', '', 'id="pn-emoji"', 'id="pn-nombre"', false)}
        ${nombreProp('')}
        <div class="prod-new-bot ancho">
          <label class="prodrow-f"><span>Costo</span><input class="ti num" id="pn-costo" type="text" data-plata autocomplete="off" inputmode="numeric" enterkeyhint="next" aria-label="Costo neto"></label>
          <label class="prodrow-f"><span>Venta</span><input class="ti num" id="pn-venta" type="text" data-plata autocomplete="off" inputmode="numeric" enterkeyhint="done" aria-label="Precio de venta"></label>
        </div>
        ${margenNota('', '')}${precioPrevio('')}
        <button class="btn" data-act="add-producto" data-pid="${e(pid || '')}">${icon('plus-circle')}${nom ? `Agregar y apuntar 1 a ${e(nom)}` : 'Agregar'}</button>
        <div class="alta-hint">Queda para todos en esta primada.</div>
      </div>
    </div>`;
  }

  function addAsisSheet(state, ui) {
    const p = S().activePrimada();
    if (!p) return `<div class="sheet full"><div class="sheet-head"><div class="sheet-title">Agregar asistente</div>
      <button class="gear" data-act="close-overlay" aria-label="Cerrar">${icon('x')}</button></div>
      <div class="empty-soft">Sin primada</div></div>`;
    const dentro = new Set(p.asistencias.map(a => a.personaId));
    const fuera = S().personasVigentes().filter(per => !dentro.has(per.id));
    // Agregar = UN solo gesto: "+ Agregar" (entra cobrando el cover de su grupo). La CORTESÍA (exonerar el
    // cover a niños/invitados gratis) NO se decide aquí (era confuso): se hace después con el toggle "Sin cover"
    // por asistente en Configurar › Asistentes. Tras agregar, la fila desaparece de esta hoja.
    const filas = fuera.length
      ? fuera.map(per => `<div class="addrow">
          <span class="acc-id"><b>${e(per.nombre)}</b> ${rolTag(per.estado)}</span>
          <button class="mini" data-act="add-asistencia" data-pid="${e(per.id)}">${icon('plus-circle')}Agregar</button>
        </div>`).join('')
      : '<div class="empty-soft">Ya están todos</div>';
    return `<div class="sheet full">
      <div class="sheet-head">
        <div class="sheet-title">Agregar asistente</div>
        <button class="gear" data-act="close-overlay" aria-label="Cerrar">${icon('x')}</button>
      </div>
      <div class="sheet-body">
        <div class="addrow-list">${filas}</div>
        ${altaInline(ui)}
      </div>
    </div>`;
  }

  // ALTA EN LÍNEA de alguien que NO está en el directorio (auditoría de producto, sep 2026).
  // ANTES el pie decía "¿Falta alguien? Agregar en Personas" y llevaba a Ajustes: 9 toques y 3 pantallas,
  // en el momento de mayor presión del anfitrión (alguien parado al frente pidiendo cerveza). Y el form de
  // Ajustes trae "Ahorrador" preseleccionado → el recién llegado entraba al REPARTO y pagaba el cover
  // equivocado, sin que nadie lo notara. Aquí el default es INVITADO (quien llega de sorpresa casi siempre
  // lo es) y la elección se ve, en chips, en vez de esconderse en un <select> que nadie abre.
  function altaInline(ui) {
    const abierta = !!(ui && ui.nuevoAsis);
    if (!abierta) return `<div class="alta-foot"><button class="add-link" data-act="open-nuevo-asis">${icon('plus-circle')}Agregar a alguien nuevo</button></div>`;
    const est = (ui && ui.nuevoAsisEstado) || 'invitado';
    const nom = (ui && ui.nuevoAsisNombre) || '';
    return `<div class="alta-foot alta-inline">
      <input class="ti" id="na-nombre" placeholder="Nombre" maxlength="40" autocomplete="off" autocapitalize="words" enterkeyhint="done" value="${e(nom)}">
      ${estadoChips('set-nuevo-asis-estado', est)}
      <button class="mini alta-go" data-act="add-asis-nuevo">${icon('plus-circle')}Agregar</button>
      <div class="alta-hint">Se guarda en el directorio para las próximas primadas.</div>
    </div>`;
  }

  // Tab Primadas = solo OPERAR: asistencias (registrar consumo). La identidad (mes/nombre/estado) y
  // la navegación viven en el SELECTOR de arriba; la config tras el engranaje; la plata en BALANCE.
  // ¿La sección Asistentes está desplegada? SIMÉTRICA al Balance (acordeón): null = default por estado
  // (abierta→abierto para operar, cerrada→colapsado: el documento es el Balance); bool = el usuario lo
  // fijó a mano con el encabezado tocable. Al pagar el ÚLTIMO deudor, el controller la colapsa y abre Balance.
  // Fase de COBRO: cerrada, o abierta pero su día YA PASÓ (casi nunca se cierra esa noche; al otro día lo que
  // toca es cobrar, oct 2026). Sin día o el mismo día = fiesta en curso. Solo decide qué acordeón se despliega.
  function faseCobro(p) {
    return S().faseCobro(p);
  }
  function asisAbierto(p, ui) {
    if (enFiesta(p)) return true;   // la lista es la página: no hay qué plegar
    if (ui && ui.asisOpen != null) return !!ui.asisOpen;
    return !faseCobro(p);
  }
  /* LA QUE VIENE (dic 2026): antes de la fiesta importa quién va. Se responde acá, "Voy" ya lo deja en la lista, y no hay
     Balance: mostraba "Por cobrar" y ofrecía enviar la cuenta de algo que no ha pasado. */
  /* CUÁNDO Y DÓNDE (dic 2026). La hora la ve cualquiera; la dirección, solo quien entró. Va arriba y una sola vez: la pregunta de
     abajo no repite el día. */
  const mapaDe = dir => 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(dir);
  const conHora = (dia, p) => dia + (p.hora ? ', ' + Util.hora12(p.hora) : '');
  const verLugar = (p, ui) => p.conLugar && ui.authEstado === 'out' ? `<button class="add-link al-ras" data-act="ver-lugar">${icon('map-pin')}Entrá para ver la dirección</button>` : '';
  // En iPhone no hay "Agendar": su hoja de compartir no ofrece el Calendario (probado en iOS 27.3, 26 dic 2026).
  function citaCard(p, ui) {
    const agenda = !/iPhone|iPad|iPod/.test(navigator.userAgent);
    const dir = S().direccionDe(p), a = p.asistencias.find(x => x.personaId === yoId(ui)), falta = [!p.hora && 'la hora', !dir && !(p.conLugar && ui.authEstado === 'out') && 'la dirección'].filter(Boolean).join(' y ');
    const ver = dir ? '' : verLugar(p, ui);
    return `<div class="cita"><div class="cita-dia">${e(conHora(rifaDiaLargo(p.fecha).replace(/^./, x => x.toUpperCase()), p))}</div>
      ${dir ? `<div class="cita-dir">${e(dir)}</div>` : ''}
      ${falta && a && a.rol !== 'asistente' ? `<button class="add-link al-ras" data-act="poner-cita">${icon('map-pin')}Poné ${falta}</button>` : ''}
      ${dir || ver || agenda ? `<div class="cita-acc${ver ? ' ver' : ''}">${ver}${dir ? `<a class="add-link al-ras" data-act="mapa" href="${e(mapaDe(dir))}" target="_blank" rel="noopener">${icon('map-pin')}Cómo llegar</a>` : ''}${agenda ? `<button class="add-link al-ras" data-act="al-calendario" data-id="${e(p.id)}">${icon('calendar')}Agendar</button>` : ''}</div>` : ''}</div>`;
  }
  // El mismo día: la dirección, o ponerla. "Hoy" y la hora los dice el título. Si la línea llega o se va desde otro celular, `render` compensa el scroll.
  function citaHoy(p, ui) {
    if (p.estado !== 'abierta' || p.fecha !== Util.diaDeFiesta()) return '';
    const dir = S().direccionDe(p), a = p.asistencias.find(x => x.personaId === yoId(ui)), fuera = p.conLugar && ui.authEstado === 'out';
    const linea = (abre, txt, cierra) => `${abre}${icon('map-pin')}<span>${txt}</span>${cierra}`;
    if (dir) return linea(`<a class="add-link al-ras cita-hoy" data-act="mapa" href="${e(mapaDe(dir))}" target="_blank" rel="noopener">`, e(dir), '</a>');
    if (fuera) return linea('<button class="add-link al-ras cita-hoy" data-act="ver-lugar">', 'Entrá para ver la dirección', '</button>');
    if (a && a.rol !== 'asistente') return linea('<button class="add-link al-ras cita-hoy" data-act="poner-cita">', p.hora ? 'Poné la dirección' : 'Poné la hora y la dirección', '</button>');
    return '';
  }
  function vasCard(p, ui) {
    const pid = yoId(ui);
    if (!pid) return `<div class="yo-card"><div class="yo-hola">¿Vas?</div><div class="yo-acc"><button class="mini" data-act="open-yo">Elegir mi nombre</button></div></div>`;
    const r = S().respuestaDe(p, pid), a = p.asistencias.find(x => x.personaId === pid);
    if (a && a.rol !== 'asistente') return '';   // quien organiza va
    const bot = (va, cls) => `<button class="${cls}" data-act="responder" data-pid="${e(pid)}" data-estado="${va ? 'va' : 'no'}">${va ? 'Voy' : 'No voy'}</button>`;
    if (r) return `<div class="yo-linea vas-linea"><span class="yo-hola">${r === 'va' ? 'Vas' : 'No vas'}</span>${bot(r !== 'va', 'mini')}</div>`;
    return `<div class="yo-card"><div class="yo-hola">${e(nombrePersona(pid))}, ¿vas?</div><div class="vas-acc">${bot(true, 'btn')}${bot(false, 'mini')}</div></div>`;
  }
  // Antes del día los nombres van seguidos, como los de "Sin responder" (28 dic 2026): no hay nada que abrir, apuntar ni pagar.
  // Lo normal (ahorrador) no se dice: solo quién es el anfitrión y quién va de invitado.
  function asistenteQuieto(a) {
    const sub = [a.estadoEnEseMomento === 'invitado' && 'invitado', a.rol === 'principal' && 'anfitrión'].filter(Boolean).join(', ');
    return e(nombrePersona(a.personaId)) + (sub ? `\u00a0<span>(${sub})</span>` : '');
  }
  // La llave se pide ANTES de la fiesta, solo a quien va a recibir los pagos y solo si no la tiene (Juan, 26 dic 2026).
  const faltaMiLlave = (p, ui) => p.estado === 'abierta' && !!yoId(ui) && p.organizadorPrincipalId === yoId(ui) && !llaveDe(p);
  const llaveCard = (p, ui) => faltaMiLlave(p, ui) ? `<div class="yo-card llave-antes"><div class="yo-hola">Poné tu llave Bre-B</div><div class="yo-sub">Así ese día ya te pueden pagar.</div>
      <div class="yo-acc"><button class="btn" data-act="open-mi-llave" data-id="${e(p.id)}">Poner mi llave</button></div></div>` : '';
  function porVenirBody(p, ui) {
    const nombres = ids => ids.map(nombrePersona).sort((x, y) => x.localeCompare(y, 'es')).map(e).join(', ');
    const pregunta = S().preguntaVas(p), falta = pregunta ? S().sinResponder(p) : [], no = (p.noVan || []).map(x => x.personaId).filter(id => S().persona(id));
    const grupo = (t, n) => `<div class="grp-head"><span class="grp-titulo">${t} <span class="grp-n">${n}</span></span></div>`;
    return `${llaveCard(p, ui)}${pregunta ? citaCard(p, ui) + vasCard(p, ui) : pedirDia(p)}<div class="por-venir">${grupo(!p.fecha && p.asistencias.length && p.asistencias.every(a => a.rol !== 'asistente') ? 'Organizan' : 'Van', p.asistencias.length)}
      <div class="vas-nombres van">${S().asistenciasLista(p).map(asistenteQuieto).join(', ') || 'Nadie todavía'}</div>
      <div class="asis-add">${pickerAsistentes(p, ui)}</div>
      ${falta.length ? `${grupo('Sin responder', falta.length)}<div class="vas-nombres">${nombres(falta)}</div>
      <button class="add-link" data-act="preguntar-grupo" data-id="${e(p.id)}">${icon('share-2')}Preguntar en el grupo</button>` : ''}
      ${no.length ? `${grupo('No van', no.length)}<div class="vas-nombres">${nombres(no)}</div>` : ''}</div>`;
  }
  // Sin día es una tentativa (o la de esta noche): no se pregunta, se ofrece poner el día. Con el primer consumo deja de verse pero CONSERVA SU HUECO:
  // si se quita, la página se acorta y los productos se corren bajo el dedo (arriba siempre; al final, con el scroll en el fondo).
  function pedirDia(p) {
    return p.estado === 'abierta' && !p.fecha && String(p.mesContable || '') >= Util.mesDeFiesta()
      ? `<button class="add-link al-ras${(p.consumos || []).length ? ' hueco' : ''}" data-act="open-config-primada">${icon('calendar')}Poné el día para preguntar quién va</button>` : '';
  }
  // Texto de cada aviso del celular (Store.select.avisosDe dice cuáles). La primada va de título: sirve con cualquier nombre.
  function textoAviso(a) {
    if (a.tipo === 'rifaFalta') return { titulo: 'Mañana juega la rifa', cuerpo: `Todavía estás a tiempo: si te falta ahorrar ${mesMin(rifaExige(a.rifa.id))}, hacelo hoy y jugás.` };
    if (a.rifa) return { titulo: 'La rifa', cuerpo: a.tipo === 'rifaNumeros' ? `Ya salieron los números de ${Util.monthName(a.rifa.id).toLowerCase()}. Mirá el tuyo.` : `Hoy juega. ${a.numero ? 'Tu número es el ' + a.numero : 'Mirá tu número'}.` };
    const cuerpo = a.tipo === 'vas' ? `Es el ${Util.diaMes(a.primada.fecha)}. ¿Vas?`
      : a.tipo === 'hoy' ? (a.primada.hora ? `Es hoy ${Util.aLas(a.primada.hora)}` : 'Es hoy.')
      : a.tipo === 'cobro' ? '¿Ya enviaste la cuenta de cobro? Tocá para enviarla.'
      : a.tipo === 'pago2' ? '¿Todavía te falta pagarla? Tocá para ver tu cuenta.' : '¿Ya pagaste tu cuenta?';
    return { titulo: primadaDe(a.primada), cuerpo };
  }

  function asisCuerpo(p, ui) {
    const picker = pickerAsistentes(p, ui);
    const fiesta = enFiesta(p);
    return `${fiesta ? '' : rondaLink(p)}<div class="asis-list">
          ${p.asistencias.length
            ? S().asistenciasLista(p).map(a => asistenteFilaViva(p, a, ui)).join('')   // abierta: alfabético ESTABLE (no salta al apuntar); cerrada: por total
            : '<div class="empty-soft">Nadie todavía. Agregá a quien llegue.</div>'}
        </div>${picker ? `<div class="asis-add">${picker}</div>` : ''}${fiesta ? rondaPie(p) : ''}`;
  }
  function primadaDetalle(p, ui) {
    // CTA contextual para CERRAR (P5 lote visual): NO vive en Configuración. Aparece como banner arriba
    // de la operación SOLO cuando ya hubo plata y TODOS saldaron (saldoPendiente 0 = nadie debe; el
    // principal está auto-saldado). Es el momento natural de cerrar la cuenta del evento.
    const inf = S().informePrincipal(p);
    const cerrarCTA = (p.estado === 'abierta' && !inf.incompleta && inf.recaudadoTeorico > 0 && inf.saldoPendiente === 0 && !balanceAbierto(p, ui))   // abierto, el botón ya está a su pie
      ? `<button class="cerrar-cta" data-act="cerrar-primada" data-id="${e(p.id)}">${icon('check')}Cerrar la cuenta</button>`
      : '';
    // ASISTENTES = acordeón SIMÉTRICO al Balance: título a la izquierda, flecha a la derecha. Que todos
    // pagaron lo dice el Balance, no se repite acá. El "+ Agregar" vive en el cuerpo.
    const abierto = asisAbierto(p, ui);
    const chip = enFiesta(p) ? `<div class="asis-tit"><h2>Asistentes ${p.asistencias.length}</h2>${(p.consumos || []).length ? '<button class="add-link" data-act="open-ultimo">Lo último</button>' : ''}</div>`
      : `<button class="asis-toggle ${abierto ? 'on' : ''}" data-act="toggle-asis-panel" aria-expanded="${abierto ? 'true' : 'false'}">
        <span>Asistentes ${p.asistencias.length}</span>${icon(abierto ? 'chevron-down' : 'chevron-right')}
      </button>`;
    const body = abierto ? asisCuerpo(p, ui) : '';
    return `${citaHoy(p, ui)}${cerrarCTA}<div class="asis-dock">${chip}${body}</div>`;
  }

  // QUIÉN MÁS ESTÁ EN LA PRIMADA (o apuntó hace menos de 4 s). Va en el renglón de "‹ Inicio", que siempre está: aparecer o irse no mueve
  // nada. Solo gente del directorio: quien no ha dicho quién es no se menciona. Auto-coordinación, NO bloqueo.
  function presenciaTexto(ui) {
    const otros = ((ui && ui.presentes) || []).filter(o => S().persona(o.pid));
    if (!otros.length) return '';
    const apuntan = otros.filter(o => o.apuntando && (Date.now() - o.apuntando < 4000)), n = (apuntan.length ? apuntan : otros).map(o => nombrePersona(o.pid));
    const dos = n.join(' y '), quien = n.length === 1 ? n[0] : n.length === 2 && dos.length <= 18 ? dos : `${n[0]} y ${n.length - 1} más`;
    return `<span class="presencia">${e(quien)} ${apuntan.length ? 'apuntando…' : n.length > 1 ? 'están acá' : 'está acá'}</span>`;
  }

  // Gestión de productos PROPIOS de la primada (overlay Configurar). CLON del componente de Personas:
  // cada producto es una FILA ACORDEÓN (.prow + .acc-head + .acc-id-stack). Colapsada = línea liviana
  // (emoji+nombre arriba, venta·margen tenue abajo); abierta = .acc-body con costo/venta (.fld+.ti) y
  // quitar. El alta vive en .prow-foot/.prow-new, igual que "Agregar persona". Precio en vivo →
  // setPreciosProducto usa commitQuiet (sin re-render, no pierde foco).
  // ANATOMÍA CANÓNICA del input de producto (DESIGN.md › "Input de producto"): caja de emoji CHICA
  // (fija) + campo de NOMBRE dominante (ancho). Idéntica en Configurar›Productos (alta) y Wizard Paso 2.
  // El emoji lleva data-auto: '1' = sigue autosugiriéndose al teclear el nombre (vía Emojis.sugerir
  // en el controller); '0' = el usuario lo fijó A MANO (no se sobreescribe). `manual` es EXPLÍCITO (NO se
  // deriva de si hay emoji): un emoji de catálogo o ya sugerido sigue siendo auto, así la sugerencia
  // sigue al nombre cada vez. Solo tocar el campo de emoji lo pasa a manual. Tocar el emoji abre el teclado.
  function prodIdInput(emojiVal, nombreVal, emojiAttrs, nombreAttrs, manual) {
    const auto = manual ? '0' : '1';
    return `<div class="prod-id">
        <input class="ti emoji" maxlength="2" value="${e(emojiVal || '')}" data-auto="${auto}" ${emojiAttrs} placeholder="🙂" aria-label="Emoji" inputmode="text">
        <input class="ti prod-name" value="${e(nombreVal || '')}" maxlength="40" placeholder="Nombre del producto" ${nombreAttrs} aria-label="Nombre del producto">
      </div>`;
  }

  // LO QUE YA VENDIMOS, a un toque (dic 2026). Encendido = es el que está puesto. No se reordenan ni se van al tocarlos.
  function vendidosChips(lista, puestos, solo) {
    const on = n => puestos.some(x => root.Emojis.mismoProducto(x, n));
    return lista.length ? `<div class="ya">${solo ? '' : '<div class="home-sub">Ya los vendimos</div>'}<div class="ya-chips" role="group" aria-label="Ya los vendimos">${lista.map(x =>
      `<button type="button" class="ya-chip${on(x.nombre) ? ' on' : ''}" data-act="usar-vendido" data-nom="${e(x.nombre)}" aria-pressed="${on(x.nombre)}">${e(x.emoji)} ${e(x.nombre)}</button>`).join('')}</div></div>` : '';
  }
  // De cuándo es el precio que se llenó solo. Vacío = no se propuso ninguno (o ya lo cambiaron a mano).
  // "¿Quisiste decir Poker?" — aparece MIENTRAS se escribe (al salir del campo movería lo que se va a tocar).
  function nombreProp(nombre) {
    const n = root.Emojis.bienEscrito(nombre || '');
    return `<button type="button" class="add-link al-ras nom-prop" data-act="usar-nombre"${n ? '' : ' hidden'}><span>¿Quisiste decir <b>${e(n ? Util.titleCase(n) : '')}</b>?</span></button>`;
  }
  // Cuánto entra al fondo por cada uno, mientras se escriben los precios. Avisa, no bloquea.
  function margenNota(costo, venta) {
    const hay = String(venta).trim() !== '', m = (Util.precio(venta) || 0) - (Util.precio(costo) || 0);
    return `<div class="prod-mar${m <= 0 ? ' cero' : ''}"${hay ? '' : ' hidden'}>${m > 0 ? `Cada uno deja <b>${$peso(m)}</b>` : m === 0 ? 'Se vende a lo que costó: no deja ganancia' : `Se pierden <b>${$peso(-m)}</b> en cada uno`}</div>`;
  }
  // En el asistente va corta y al lado de los precios: su sitio siempre está reservado, nada se corre al escribir.
  function margenCorta(costo, venta) {
    const v = Util.precio(venta) || 0, c = Util.precio(costo) || 0, m = v - c;
    return `<span class="wz-mar${m <= 0 ? ' cero' : ''}">${!v && !c ? '' : m > 0 ? `deja <b>${$peso(m)}</b>` : m === 0 ? 'no deja ganancia' : `pierde ${$peso(-m)}`}</span>`;
  }
  function precioPrevio(txt) { return `<div class="prod-prev"${txt ? '' : ' hidden'}>${e(txt || '')}</div>`; }
  function productosConfig(p, ui) {
    const cerrada = p.estado === 'cerrada';
    const filas = p.productos.map(prod => productoConfigRow(p, prod, ui)).join('');
    const ya = vendidosChips(S().vendidos(p.productos.map(x => x.nombre)), []);
    // De a un paso (28 dic 2026): "Agregar producto" → los ya vendidos → los campos. Sin productos todavía, los vendidos salen de una.
    const alta = cerrada ? '' : !(ui && ui.prodNuevo) && p.productos.length ? `<div class="prod-new"><button class="add-link al-ras" data-act="${ya ? 'ver-vendidos' : 'otro-producto'}">${icon('plus-circle')}Agregar producto</button></div>`
      : ya && ui && ui.prodNuevo !== true ? `<div class="prod-new">${ya}<button class="add-link al-ras" data-act="otro-producto">${icon('plus-circle')}Otro producto</button></div>` : `<div class="prod-new">
      ${ya}
      ${prodIdInput('', '', 'id="pn-emoji"', 'id="pn-nombre"', false)}
      ${nombreProp('')}
      <div class="prod-new-bot">
        <label class="prodrow-f"><span>Costo</span><input class="ti num" id="pn-costo" type="text" data-plata autocomplete="off" inputmode="numeric" enterkeyhint="next" aria-label="Costo neto"></label>
        <label class="prodrow-f"><span>Venta</span><input class="ti num" id="pn-venta" type="text" data-plata autocomplete="off" inputmode="numeric" enterkeyhint="done" aria-label="Precio de venta"></label>
        <button class="mini" data-act="add-producto">${icon('plus-circle')}Agregar</button>
      </div>
      ${margenNota('', '')}${precioPrevio('')}
    </div>`;
    return `${p.productos.length ? `<div class="prow-list">${filas}</div>` : '<div class="empty-soft">Sin productos: agregá lo que se va a vender.</div>'}
      <div class="prow-foot">${alta}</div>`;
  }
  const dejaTxt = m => m > 0 ? 'Cada uno deja ' + $peso(m) : m === 0 ? 'No deja ganancia' : 'Pierde ' + $peso(-m);   // en Configurar solo sale si no deja ganancia; al tocarlo se ve siempre
  function productoConfigRow(p, prod, ui) {
    const cerrada = p.estado === 'cerrada';
    const abierto = !cerrada && ui && ui.configProd && ui.configProd.has(prod.id);
    const margen = (Util.precio(prod.precioVenta) || 0) - (Util.precio(prod.costoNeto) || 0);
    const id = `<span class="acc-id-stack">
          <span class="acc-id"><b>${e(prod.emoji)} ${e(prod.nombre)}</b></span>
          ${margen > 0 ? '' : `<span class="acc-sub mar0">${dejaTxt(margen)}</span>`}
        </span><span class="wz-prod-v">${$peso(prod.precioVenta)}</span>`;
    if (cerrada) return `<div class="prow"><div class="acc-head fija">${id}</div></div>`;   // nada que cambiar: no se abre
    if (!abierto) return `<div class="prow"><button class="acc-head" data-act="toggle-cfg-prod" data-id="${e(prod.id)}" aria-expanded="false">${id}<span class="acc-caret">${icon('chevron-down')}</span></button></div>`;
    // Abierta, los campos SON la fila: el nombre y los precios no se dicen dos veces (28 dic 2026).
    return `<div class="prow open">
      <div class="acc-body">
        <div class="prod-abierto">${prodIdInput(prod.emoji, prod.nombre, `data-ch="emoji-producto" data-id="${e(prod.id)}"`, `data-ch="nombre-producto" data-id="${e(prod.id)}"`, true)}<button class="prod-plegar" data-act="toggle-cfg-prod" data-id="${e(prod.id)}" aria-expanded="true" aria-label="Cerrar ${e(prod.nombre)}">${icon('chevron-down')}</button></div>
        <div class="grid2">
          <label class="fld"><span>Costo</span>
            <input class="ti" type="text" data-plata autocomplete="off" inputmode="numeric" value="${$peso(prod.costoNeto)}" data-ch="costo-producto" data-id="${e(prod.id)}"></label>
          <label class="fld"><span>Venta</span>
            <input class="ti" type="text" data-plata autocomplete="off" inputmode="numeric" value="${$peso(prod.precioVenta)}" data-ch="venta-producto" data-id="${e(prod.id)}"></label>
        </div>
        ${margenNota(prod.costoNeto, prod.precioVenta)}
        <button class="menu-item danger prod-quitar" data-act="remove-producto" data-id="${e(prod.id)}">${icon('trash-2')}Quitar de esta primada</button>
      </div>
    </div>`;
  }

  // Tab Primadas: SELECTOR de primada arriba (navegación: activa + acceso a todas, agrupadas por
  // año→mes, vía la hoja) + la OPERACIÓN de la activa debajo. El historial ya NO es una lista aparte:
  // vive dentro del selector. CREAR vive SOLO en el gear global › Primadas › "Nueva primada".
  // ── TOPBAR (dinámica por vista) ────────────────────────────────────────────
  // Las iniciales de quien entró; sin nombre elegido, una silueta. Dos palabras, dos letras: "Juan Pablo" → JP.
  function iniciales(ui) {
    const per = yoId(ui) && S().persona(yoId(ui));
    return per ? String(per.nombre).trim().split(/\s+/).slice(0, 2).map(w => (Array.from(w)[0] || '').toUpperCase()).join('') : '';
  }

  // HOME: marca + [ + Nueva primada · tus iniciales = Perfil ]. El "+" es el ÚNICO punto de creación.
  function topbarHome(state, ui) {
    return `<div class="brand"><h1>Primad<span class="accent">app</span></h1></div>
      <div class="header-actions">
        <button class="gear" data-act="new-primada" title="Nueva primada" aria-label="Nueva primada">${icon('plus-circle')}</button>
        ${ui && ui.authEstado === 'out' ? `<button class="gear" id="authBtn" data-act="open-ajustes" title="Entrar" aria-label="Entrar">${icon('log-in')}</button>`
          : `<button class="gear" id="authBtn" data-act="open-ajustes" title="Perfil" aria-label="Tu perfil">${iniciales(ui) ? `<span class="pf-av">${e(iniciales(ui))}</span>` : icon('user')}</button>`}
      </div>`;
  }

  // DETALLE: ← Inicio · NOMBRE ›  — el nombre ES el botón de configurar esta primada (como "Info del grupo"
  // en WhatsApp). Antes era un engranaje idéntico al de Ajustes de la app en el home → no se distinguían.
  function topbarDetalle(state, ui) {
    const p = S().activePrimada();
    if (!p) return topbarHome(state, ui);
    const inc = S().primadaIncompleta(p) ? ' ' + badge('sin anfitrión', 'warn') : '';
    // El día va debajo, una sola vez: en la que viene lo dice la tarjeta "Viernes 23 de enero".
    const dia = p.fecha && p.fecha === Util.diaDeFiesta() ? (p.hora ? conHora('Hoy', p) : 'Hoy, ' + rifaDiaLargo(p.fecha)) : p.fecha ? (S().preguntaVas(p) ? '' : rifaDiaLargo(p.fecha) + (String(p.fecha).slice(0, 4) !== Util.diaDeFiesta().slice(0, 4) ? ' de ' + String(p.fecha).slice(0, 4) : '')) : `${Util.monthName(p.mesContable)}, sin día`;
    return `<button class="topbar-back" data-act="volver-home" aria-label="Volver a ${ui.desdePrimadas ? 'primadas' : 'inicio'}">${icon('chevron-left')}<span>${ui.desdePrimadas ? 'Primadas' : 'Inicio'}</span></button>${presenciaTexto(ui)}
      <button class="topbar-name topbar-name-btn" data-act="open-config-primada" aria-label="Configurar ${e(enLista(p))}${inc ? ', sin anfitrión' : ''}"><span class="topbar-name-row"><span class="topbar-name-txt">${e(enLista(p))}</span>${icon('chevron-right', 'sm')}</span>${dia ? `<span class="topbar-dia">${e(dia)}</span>` : ''}${inc}</button>`;
  }

  /* ============================================================
     HOME — lista de primadas (pantalla de inicio). Reemplaza el tab bar y el selector-overlay.
     · Hero card de la ACTIVA: nombre + mes + dot (SIN monto). · Historial: filas compactas con GANANCIA.
     Tap en cualquier fila/hero = entrar a su detalle (data-act="entrar-primada"). Secciones relativas a la
     activa (Próximas/Pasadas) para no meter una primada futura en "Pasadas" (determinista, no por reloj).
     ============================================================ */
  // ESTADÍSTICAS ANUALES (home) = tarjeta COLAPSABLE AL PIE del home (mismo lugar y dock que el Balance).
  // Toggle (título + flecha) + selector de AÑO (‹ 2026 ›). Solo aparece si hay primadas CERRADAS. Jerarquía (reusa
  // los componentes del Balance): HÉROE Ganancia del año → lista PLANA. Los PROMEDIOS no nombran a nadie; el
  // marcador es la palabra "en prom." (no hay símbolo universal de promedio); "por primada" NO se repite
  // (redundante). Las filas de TOTAL del año (Ganancia, Más rentable) van SIN "en prom." para distinguirlas del
  // promedio. "Cada ahorrador recibe" = el número clave en una natillera. Al final, dos filas de RECONOCIMIENTO
  // (celebrar a los activos): "Quien más consumió" (ganador claro, variable continua $) y "Núcleo fiel" = quiénes
  // fueron a TODAS las primadas (reemplaza a "quien más asistió", que era un máximo poco informativo en datos
  // acotados/concentrados: lo compartían casi todos). El núcleo nombra si son pocos (≤3); si son muchos, "N personas".
  // Empates en el reconocimiento: lista hasta 3 nombres ("Ana, Beto y Caro"); de 4+ → "Ana, Beto y N más"
  // (no listar a media familia). Nombres ya vienen ordenados alfabético del selector.
  function nombresLista(nombres) {
    const ns = (nombres || []).map(x => e(x));
    if (ns.length <= 1) return ns[0] || '';
    if (ns.length === 2) return `${ns[0]} y ${ns[1]}`;
    if (ns.length === 3) return `${ns[0]}, ${ns[1]} y ${ns[2]}`;
    return `${ns[0]}, ${ns[1]} y ${ns.length - 2} más`;
  }
  function estadisticasBody(st, faltan) {
    // La cifra solo cuenta cerradas: sin decir cuáles faltan, el año parece peor de lo que fue.
    const f = faltan || [];
    const sinSumar = f.length ? `<div class="bal-note">Sin contar ${f.length === 1 ? `${e(enLista(f[0]))}, ${e(cuandoDe(f[0]))}` : `${f.length} primadas por cerrar`}</div>` : '';
    const heroe = `<div class="bal-hero">
        <div class="bal-label">Ganancia</div>
        <div class="bal-amount entregado">${$peso(st.ganancia)}</div>
        <div class="bal-note">${st.nPrimadas} primada${st.nPrimadas === 1 ? '' : 's'} · ${$peso(st.gananciaPromedio)} en promedio</div>
        ${sinSumar}
      </div>`;
    const row = (lbl, valStr) => `<div class="bal-row"><span>${lbl}</span><b>${valStr}</b></div>`;
    // Dos grupos: lo que es PROMEDIO por primada y lo que es TOTAL del año (el subtítulo lo dice una vez).
    const prodRow = (lbl, prod, valStr) => prod
      ? row(lbl, `${e(prod.emoji)} ${e(prod.nombre)}${valStr[0] === '×' ? ' ' : ' · '}${valStr}`) : '';
    // Sin ranking de personas (PM, dic 2026). "Más rentable" solo si es OTRO producto que el más vendido: si no, repite.
    const otro = st.masRentable && (!st.masVendido || st.masRentable.nombre !== st.masVendido.nombre) ? st.masRentable : null;
    const stats = `<div class="bal-group">
        <div class="bal-label">Promedio por primada</div>
        ${row('Asistencia', `${st.asistentesPromedio} ${st.asistentesPromedio === 1 ? 'persona' : 'personas'}`)}
        ${st.nPrimadas ? row('Cada ahorrador recibe', $peso(st.repartoPorAhorrador)) : ''}
        ${st.nPrimadas ? row('Consumo por persona', $peso(st.consumoPorPersona)) : ''}
      </div>${st.masVendido || st.nucleoFiel ? `<div class="bal-group">
        ${st.masVendido ? '<div class="bal-label">Todo el año</div>' + prodRow('Más vendido', st.masVendido, '×' + st.masVendido.unidades) : ''}${otro ? prodRow('Más rentable', otro, $peso(otro.margen)) : ''}
        ${st.nucleoFiel ? row(st.masVendido ? 'Fueron a todas' : 'Fueron todo el año', st.nucleoFiel.total <= 3 ? nombresLista(st.nucleoFiel.nombres) : `${st.nucleoFiel.total} personas`) : ''}
      </div>` : ''}`;
    return `<div class="card dark bal-card">${heroe}${stats}</div>`;
  }
  function estadisticasSheet(state, ui) {
    const an = String((ui && ui.statsAnio) || '');
    return `<div class="sheet"><div class="sheet-head"><div class="sheet-title">Estadísticas ${e(an)}</div>
        <button class="gear" data-act="close-overlay" aria-label="Cerrar">${icon('x')}</button></div>
      <div class="sheet-body stats-panel">${estadisticasBody(S().estadisticas(an), S().sinCerrar(an))}</div></div>`;
  }

  /* EL INICIO (dic 2026): un saludo, UNA tarjeta grande que cambia con el momento (Store.select.momento) y fichas fijas con
     un solo dato cada una; al tocarlas se abre lo demás. Antes cada cosa nueva sumaba un renglón y era una lista de renglones. */
  // Las dos pestañas del inicio, solo para quien administra (la misma tira está en fondo.html). Nadie más las ve.
  const pestanas = ui => ui && ui.admin && ui.sesion ? '<nav class="adm-t" aria-label="Secciones"><a aria-current="page">Primadas</a><a href="fondo.html">Administración</a></nav>' : '';
  function homeBody(state, ui) {
    if (!state.primadas.length) {
      return `${pestanas(ui)}<div class="empty-soft big primada-vacia">
        <div class="ph-title">Tu primera primada</div>
        <div>Tocá <b>+</b> arriba para crear la primera.</div>
      </div>`;
    }
    const m = S().momento(yoId(ui), ui && ui.recapVisto);
    return `${pestanas(ui)}<div class="home">${yoPregunta(state, ui)}${saludo(ui, m)}${m ? momentoCard(m, ui) : ''}${fichas(m, ui)}</div>`;
  }
  function saludo(ui, m) {
    const pid = yoId(ui); if (!pid) return '';
    const debe = S().cuentaDe(pid).reduce((t, x) => t + x.saldo, 0), viva = m && m.tipo === 'vivo' ? m.primada : null;
    const a = viva && viva.asistencias.find(x => x.personaId === pid);
    // En plena fiesta la tarjeta es la de hoy: lo que debés de ANTES queda al frente del saludo.
    const der = debe > 0 ? (m.tipo === 'debes' ? '' : `<button class="yo-debe" data-act="open-cuenta" data-pid="${e(pid)}">Debés ${$peso(debe)}${icon('chevron-right', 'sm')}</button>`)
      : a && S().saldoDe(viva, a) > 0 ? '' : S().pagadasDe(pid).length ? `<button class="yo-aldia" data-act="open-cuenta" data-pid="${e(pid)}">${icon('check', 'sm')}Al día${icon('chevron-right', 'sm')}</button>` : `<span class="yo-aldia">${icon('check', 'sm')}Al día</span>`;
    return `<div class="yo-linea ini-hola"><span class="yo-hola">Hola, ${e(nombrePersona(pid))}</span>${der}</div>`;
  }
  const VECES = ['', 'Una vez', 'Dos veces', 'Tres veces', 'Cuatro veces', 'Cinco veces', 'Seis veces', 'Siete veces', 'Ocho veces', 'Nueve veces', 'Diez veces', 'Once veces', 'Doce veces'];
  // La P de puntos del recap: la misma marca que se forma al abrirlo.
  const P_PUNTOS = ['XXXXX.', 'XX..XX', 'XX..XX', 'XXXXX.', 'XX....', 'XX....', 'XX....', 'XX....']
    .map((f, y) => [...f].map((c, x) => c === 'X' ? `<circle cx="${8 + x * 17}" cy="${8 + y * 17}" r="7.4"/>` : '').join('')).join('');
  /* La tarjeta entera se toca: el texto es el botón y se estira hasta el borde (.hero-card::after); los de abajo van encima. */
  function momentoCard(m, ui) {
    const pid = yoId(ui), p = m.primada, abrir = p ? `data-act="entrar-primada" data-id="${e(p.id)}"` : '';
    const caja = (act, rot, tit, sub, pie, cls) => `<div class="mom ${cls || ''}"><button class="hero-card" ${act}>
        ${rot ? `<span class="mom-rot">${rot}</span>` : ''}${tit}${sub ? `<span class="hero-mes">${sub}</span>` : ''}</button>${pie ? `<div class="mom-pie">${pie}</div>` : ''}</div>`;
    const nombre = () => `<span class="hero-name">${e(comoTitulo(p))}</span>`, monto = v => `<span class="yo-monto" style="--n:${$peso(v).length}">${$peso(v)}</span>`;
    const bot = (act, t, cls) => `<button class="mom-bot ${cls || ''}" ${act}>${t}</button>`;
    const cual = () => p ? e(primadaDe(p)) + ', ' + e(cuandoDe(p)) : '';
    if (m.tipo === 'vivo') {
      const a = enVivoDe(p, ui), t = a ? S().totalAsistencia(p, a) : 0;
      return caja(abrir, `<span class="dot open"></span>${p.fecha === Util.diaDeFiesta() ? conHora('Hoy', p) : 'En curso'}`, nombre(), a ? `<span class="hero-cons">${miConsumo(p, a)}</span>` : `${p.asistencias.length} ${p.asistencias.length === 1 ? 'persona' : 'personas'}`,
        bot(abrir, 'Apuntar') + (t > 0 && !S().esPrincipal(p, a) ? `<span class="hero-tot">${$peso(t)}${a.pagado ? icon('check', 'sm') : ''}</span>` : ''));
    }
    if (m.tipo === 'debes') return caja(`data-act="open-cuenta" data-pid="${e(pid)}"`, 'Tu cuenta', monto(m.monto), p ? cual() : `En ${m.cuenta.length} primadas`, bot(`data-act="open-cuenta" data-pid="${e(pid)}"`, 'Pagar', 'yo-pagar'));
    if (m.tipo === 'teDeben') {
      const sin = m.primadas.find(x => !llaveDe(x));
      return caja('data-act="open-cobrar"', 'Te deben', monto(m.monto), `${m.personas} ${m.personas === 1 ? 'persona' : 'personas'}${p ? ' · ' + e(cuandoDe(p)) : ''}`,
        bot('data-act="open-cobrar"', 'Ver quiénes') + (sin ? bot(`data-act="open-mi-llave" data-id="${e(sin.id)}"`, 'Poner mi llave', 'gh falta-llave') : ''));
    }
    if (m.tipo === 'rifa') {
      const r = m.rifa, act = 'data-act="open-rifa"';
      if (r.sorteo) return caja(act, r.gane ? '¡Ganaste la rifa!' : 'Rifa de ' + mesMin(r.mes), rifaSalio(r), rifaGano(r) + rifaTenias(r), bot(act, 'Ver los números', 'gh'));
      return caja(act, r.esHoy ? 'Hoy juega la rifa' : 'Esperando el resultado', `<span class="rifa-mi">${r.numero}</span>`, r.esHoy ? 'Tu número · Lotería de Medellín, 11\u00a0p.\u00a0m.' : 'Tu número', bot(act, 'Ver los de todos', 'gh'));
    }
    if (m.tipo === 'entrega') return caja(abrir, 'Falta entregar al Tesorero', monto(m.monto), cual(), bot(abrir, 'Abrir'), 'mom-entrega');
    if (m.tipo === 'recap') {
      const r = S().recap(m.anio, pid), n = r.yo ? r.yo.veces : r.veces.length, act = `data-act="open-recap" data-id="${e(m.anio)}"`;
      return caja(act, '', `<span class="hero-name">${r.yo ? 'Tu' : 'Nuestro'} ${e(m.anio)}<br>en primadas</span>`, `${VECES[n] || n + ' veces'} juntos.`,
        bot(act, r.yo ? 'Ver el tuyo' : 'Ver') + `<svg class="mom-p" viewBox="0 0 101 135" aria-hidden="true">${P_PUNTOS}</svg>`, 'mom-recap');
    }
    if (m.tipo === 'ultima') return caja(abrir, 'La última', nombre(), e(cuandoDe(p)), bot(abrir, 'Ver', 'gh'));
    // LA QUE VIENE. Con día se responde acá mismo; los dos botones no cambian de sitio ni de ancho al responder.
    const va = p.asistencias.length, preg = S().preguntaVas(p), a = pid && p.asistencias.find(x => x.personaId === pid);
    const sub = p.fecha ? `${p.hora ? rifaDia(p.fecha).replace(/^./, x => x.toUpperCase()) + ', ' + Util.hora12(p.hora) : e(Util.fechaCompleta(p.fecha))} · ${va === 1 ? 'va 1' : 'van ' + va}` : `${e(Util.monthName(p.mesContable))} · Sin día todavía`;
    let pie = bot(abrir, preg ? 'Ver quién va' : 'Ver', 'gh');
    if (preg && pid && !(a && a.rol !== 'asistente')) {
      const r = S().respuestaDe(p, pid);
      const resp = (est, t, ya) => `<button class="mom-bot vas ${r === est ? 'ya' : r || est === 'no' ? 'gh' : ''}" data-act="responder" data-id="${e(p.id)}" data-pid="${e(pid)}" data-estado="${est}" aria-pressed="${r === est}">${r === est ? icon('check', 'sm') + ya : t}</button>`;
      pie = resp('va', 'Voy', 'Vas') + resp('no', 'No voy', 'No vas');
    }
    if (faltaMiLlave(p, ui)) pie += bot(`data-act="open-mi-llave" data-id="${e(p.id)}"`, 'Poner mi llave', 'gh falta-llave');
    return caja(abrir, 'La próxima', nombre(), sub, pie);
  }
  // LA RIFA. `rifaSalio`: el número de la lotería con las dos cifras que cuentan encendidas.
  const rifaSalio = r => `<span class="rifa-salio" aria-label="Salió el ${r.sorteo.numero}">${r.sorteo.numero.slice(0, 2)}<b>${r.sorteo.numero.slice(2)}</b></span>`;
  const sinDueno = r => r.mes.slice(5) === '12' ? 'se reparte' : 'se acumula';   // en diciembre termina el año: lo que nadie ganó se reparte entre quienes pusieron
  const rifaGano = r => r.gane ? 'Salió tu número' : r.ganador ? 'Ganó ' + e(nombrePersona(r.ganador)) : 'Sin ganador: ' + sinDueno(r);
  const rifaTenias = r => (r.numero && r.ganador && !r.gane ? ' · tenías el ' + r.numero : '');
  const enFecha = (f, o) => new Date(f + 'T12:00:00Z').toLocaleDateString('es-CO', Object.assign({ timeZone: 'UTC' }, o)).replace(/[.,]/g, '');
  const rifaDia = f => `${enFecha(f, { weekday: 'short' })} ${+f.slice(8)} ${enFecha(f, { month: 'short' })}`;           // "vie 29 ene"
  const rifaDiaLargo = f => `${enFecha(f, { weekday: 'long' })} ${+f.slice(8)} de ${enFecha(f, { month: 'long' })}`;   // "viernes 29 de enero"
  const mesMin = ym => e(Util.monthName(ym).toLowerCase());
  // Para jugar la rifa de un mes hay que tener ahorrado el anterior; el mismo mes no se exige (Juan, 29 dic 2026).
  const rifaExige = ym => new Date(Date.parse(ym + '-01T12:00:00Z') - 20 * 864e5).toISOString().slice(0, 7);
  function rifaSheet(state, ui) {
    const pid = yoId(ui), r = S().rifa(pid, ui && ui.rifaMes), cab = t => `<div class="sheet"><div class="sheet-head"><div class="sheet-title">${t}</div>
        <button class="gear" data-act="close-overlay" aria-label="Cerrar">${icon('x')}</button></div>`;
    if (!r) return cab('La rifa') + '<p class="cfg-hint">Todavía no hay una rifa.</p></div>';
    const l = Object.keys(r.numeros).map(id => ({ id, n: r.numeros[id] })).filter(x => x.id !== pid || x.id === r.ganador).sort((a, b) => a.n < b.n ? -1 : 1);   // el mío ya está en grande (o en "tenías el 31")
    const fija = r.segura ? '' : ' Fecha por confirmar.', solo = !r.sorteo && !r.numero && !r.esHoy && !r.paso;   // sin número propio, lo grande es la fecha
    const top = solo ? `<span class="rifa-mi rifa-dia">${+r.fecha.slice(8)} ${enFecha(r.fecha, { month: 'short' }).replace('.', '')}</span><span class="hero-mes">${enFecha(r.fecha, { weekday: 'long' })}, 11\u00a0p.\u00a0m.${fija}</span>` : r.sorteo ? `${rifaSalio(r)}<span class="hero-mes">${rifaGano(r)}${rifaTenias(r)}</span>`
      : `${r.numero ? `<span class="mom-rot">Tu número</span><span class="rifa-mi">${r.numero}</span>` : ''}<span class="hero-mes">${r.esHoy ? 'Juega hoy, 11\u00a0p.\u00a0m.' : r.paso ? 'Esperando el resultado' : `Juega el ${rifaDiaLargo(r.fecha)}, 11\u00a0p.\u00a0m.${fija}`}</span>`;
    const nums = l.length ? `<div class="rifa-g">${l.map(x => `<div class="rifa-n${x.id === r.ganador ? ' gano' : ''}"><b>${x.n}</b><span>${x.id === pid ? 'Vos' : e(nombrePersona(x.id))}</span></div>`).join('')}</div>` : '';
    const ahorra = pid && (S().persona(pid) || {}).estado === 'ahorrador', ab = !!(ui && ui.rifaReglas);
    const dato = !Object.keys(r.numeros).length && !r.sorteo ? `<p class="hero-mes rifa-dato">${ahorra ? 'Tu número sale' : 'Los números salen'} el 1 de ${mesMin(r.mes)}.</p>` : r.proxima ? `<p class="hero-mes rifa-dato">La próxima es el ${rifaDiaLargo(r.proxima)}.</p>` : '';
    const reglas = `Con las dos últimas cifras de la Lotería de Medellín. Si nadie las tiene, se acumula; en diciembre, se reparte.${r.sorteo && r.sorteo.sorteo ? ` Este fue el sorteo ${r.sorteo.sorteo}, ${rifaDia(r.sorteo.fecha)}.` : ''}`;
    const bote = r.bote ? `<span class="hero-mes">Acumulado: ${$peso(r.bote)}</span>` : '', m = r.faltan.map(mesMin), y = m.length < 2 ? m[0] : m.slice(0, -1).join(', ') + ' y ' + m[m.length - 1];
    const juega = r.sorteo || r.paso ? '' : `<p class="hero-mes rifa-dato">${m.length ? `Te falta ahorrar ${y}. Si lo hacés a más tardar el ${+r.fecha.slice(8)}, jugás.` : r.juega ? `Ya ahorraste ${mesMin(rifaExige(r.mes))}: jugás.` : `Juega quien tenga ${mesMin(rifaExige(r.mes))} ahorrado.`}</p>`;
    return cab('Rifa de ' + mesMin(r.mes)) + `<div class="rifa-top">${top}${bote}</div>${nums}${juega}${dato}<button class="cfg-fila rifa-como" data-act="toggle-rifa-reglas" aria-expanded="${ab ? 'true' : 'false'}"><span>Cómo se gana</span>${icon(ab ? 'chevron-down' : 'chevron-right', 'sm')}</button>${ab ? `<p class="cfg-hint">${reglas}</p>` : ''}</div>`;
  }
  // LAS FICHAS: un dato y a dónde lleva. Lo que ya dice la tarjeta grande no se repite.
  function fichas(m, ui) {
    const sel = S(), pid = yoId(ui), prox = sel.proxima(), grande = m ? m.tipo : '';
    // Impar: la última ocupa el ancho y, si es una cifra, va en un renglón (título a la izquierda, cifra a la derecha).
    const ficha = (act, t, v, sub, cls) => (sola) => `<button class="ficha${sola && !cls ? ' ancha' : ''}" ${act}><span class="ficha-t">${t}</span><span class="ficha-v${cls ? ' ' + cls : ''}" style="--n:${String(v).length}">${v}</span><span class="ficha-s">${sub}</span></button>`;
    // PRIMADAS: la que viene (DE QUIÉN es, no solo el mes) y un toque a todas, con la próxima arriba. Son la misma ficha
    // desde que entró la rifa: una quinta ficha volvía a llenar el inicio.
    const cuantas = sel.state().primadas.length, out = [];
    if (prox && grande !== 'proxima') {
      const r = pid && sel.preguntaVas(prox) ? sel.respuestaDe(prox, pid) : undefined, nom = /^(primada)?$/i.test(enLista(prox).trim()) ? 'Sin anfitrión' : enLista(prox);
      out.push(ficha('data-act="open-primadas"', 'Primadas', e(nom).replace(/ (&amp;|y) /g, ' $1\u00a0'), `${e(cuandoDe(prox).replace(/^./, x => x.toUpperCase()))}${!prox.fecha ? ', sin día' : r === undefined ? '' : ' · ' + (r === 'va' ? 'Vas' : r === 'no' ? 'No vas' : '<b>¿Vas?</b>')}`, 'ficha-n'));
    } else out.push(ficha('data-act="open-primadas"', 'Primadas', cuantas, 'Ver todas'));
    const rf = sel.rifa(pid);
    if (rf && grande !== 'rifa') {
      const act = 'data-act="open-rifa"', hay = Object.keys(rf.numeros).length;
      if (rf.sorteo) out.push(ficha(act, 'La rifa', rf.gane ? '¡Ganaste!' : rf.ganador ? 'Ganó ' + e(nombrePersona(rf.ganador)) : sinDueno(rf).replace('s', 'S'), rf.proxima ? 'Próxima: ' + rifaDia(rf.proxima) : 'Rifa de ' + mesMin(rf.mes), 'ficha-n'));
      else if (rf.numero) out.push(ficha(act, 'La rifa', rf.numero, rf.esHoy ? 'Tu número, <b>juega hoy</b>' : rf.paso ? 'Esperando el resultado' : 'Tu número, ' + rifaDia(rf.fecha), 'ficha-r'));
      else out.push(ficha(act, 'La rifa', rifaDia(rf.fecha).replace(/^./, x => x.toUpperCase()), rf.paso ? 'Esperando el resultado' : hay ? 'Ver los números' : 'Números el 1 de ' + mesMin(rf.mes), 'ficha-n'));
    }
    const g = pid && sel.gananciasDe(pid), mio = pid && miAhorro(pid, ui);
    if (mio) out.push(ficha('data-act="open-ganancias"', 'Tu ahorro', $peso(mio.tiene), mio.gano > 0 ? `Ganaste ${$peso(mio.gano)}` : ''));
    else if (g) { const x = gananTodo(g, pid, ui); out.push(ficha('data-act="open-ganancias"', x === '…' && (sel.persona(pid) || {}).estado === 'ahorrador' ? 'Tu ahorro' : 'Tus ganancias', x === '…' ? x : $peso(x ? x.total : g.total), 'en ' + e(g.anio))); }
    // Si la tarjeta ya dice "Te deben", acá va solo lo de otras primadas.
    const deudas = sel.deudasPendientes().filter(x => grande !== 'teDeben' || x.primada.organizadorPrincipalId !== pid), t = deudas.reduce((n, x) => n + x.saldo, 0);
    const n = new Set(deudas.flatMap(x => x.deudores.map(d => d.personaId))).size;
    if (t > 0) out.push(ficha('data-act="open-cobrar"', grande === 'teDeben' ? 'Por cobrar de otras' : 'Por cobrar', $peso(t), `${n} ${n === 1 ? 'persona' : 'personas'}`));   // sin nada por cobrar no sale: abría una hoja vacía
    return `<div class="fichas">${out.map((f, i) => f(out.length % 2 === 1 && i === out.length - 1)).join('')}</div>`;
  }

  /* TODAS LAS PRIMADAS (`ui.view='primadas'`): año por año, la más nueva arriba. Es donde viven el recap, las estadísticas de
     cada año y el "···" de cada primada. */
  function topbarPrimadas() {
    return `<button class="topbar-back" data-act="volver-home" aria-label="Volver a inicio">${icon('chevron-left')}<span>Inicio</span></button><h1 class="topbar-name-txt prims-tit">Primadas</h1>`;
  }
  function primadasBody(state, ui) {
    const sel = S(), conStats = sel.aniosEstadisticas();
    // La cifra del año es la MISMA de Estadísticas (solo cerradas) y dice cuál falta: eran dos ganancias distintas para un mismo año.
    return `<div class="prims">${sel.primadasPorAnio().map(g => {
      const suma = g.primadas.filter(p => p.estado === 'cerrada').reduce((t, p) => t + sel.ganancia(p), 0), sin = sel.sinCerrar(g.anio).filter(p => !faltanDe(p)), rec = sel.recapGuardado(g.anio);
      // Estadísticas se llama por su nombre (Juan, 31 dic 2026): cuando la puerta era solo la cifra, parecía que las habíamos quitado.
      const ir = (act, clase, t, attr) => `<button class="prims-stats${clase}" data-act="${act}" ${attr} aria-label="${t} de ${e(g.anio)}">${t}${icon('chevron-right', 'sm')}</button>`;
      const gano = suma > 0 ? $peso(suma) + ' de ganancia' : '';
      return `<section class="prims-anio"><div class="prims-head"><h2>${e(g.anio)}</h2><div class="prims-ir">${conStats.includes(g.anio) ? ir('open-stats', '', 'Estadísticas', `data-anio="${e(g.anio)}"`) : ''}${rec ? ir('open-recap', ' prims-recap', 'Recap', `data-id="${e(g.anio)}"`) : ''}</div></div>
        ${gano || sin.length ? `<div class="hist-sub prims-gan">${[gano, sin.length ? (gano ? 'falta' : 'Falta') + ' cerrar ' + (sin.length === 1 ? 'la ' + (sin[0].fecha ? 'del ' : 'de ') + e(cuandoDe(sin[0])) : sin.length) : ''].filter(Boolean).join(' · ')}</div>` : ''}
        <div class="hist-list">${g.primadas.map(p => historialFila(p, ui)).join('')}</div></section>`;
    }).join('')}${eliminadasLista(ui)}</div>`;
  }

  // LO ELIMINADO (30 días), solo para quien administra. `ui.eliminadas` lo trae el controller de la nube; sin nada, no sale.
  function eliminadasLista(ui) {
    const l = ui.admin && ui.eliminadas || []; if (!l.length) return '';
    const dia = c => { const d = new Date(c), f = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; return f === Util.currentDate() ? 'hoy' : 'el ' + Util.diaMes(f); };
    return `<section class="prims-anio prims-elim"><div class="grp-head"><span class="grp-titulo">Eliminadas</span></div>
      <div class="hist-list">${l.map(x => { const q = { nombre: x.nombre, fecha: x.fecha, mesContable: x.mesContable, asistencias: [] };
        return `<div class="hist-row"><div class="hist-fila"><span class="hist-id"><span class="hist-name">${e(enLista(q))}</span><span class="hist-sub">${e(cuandoDe(q))} · eliminada ${e(dia(x.cuando))}</span></span></div>
          <button class="mini" data-act="recuperar-primada" data-id="${e(x.id)}" aria-label="Recuperar ${e(primadaDe(q))}">Recuperar</button></div>`; }).join('')}</div></section>`;
  }

  // POR COBRAR — la plata que falta por entrar, de TODAS las primadas, en UNA sola lista: por PERSONA (a quien
  // se le cobra). Antes salía dos veces —por primada y por persona— y había que cruzarlas de cabeza. La deuda por
  // primada se lee ahora en su fila de Pasadas ("faltan $X"). Sin deuda no se pinta nada (la excepción, no la regla).
  // Se dice con la FECHA: "Primada de Carolina" repetido en cada deudor no distinguía nada (dic 2026).
  function cuandoDe(p) { return p.fecha ? Util.diaMes(p.fecha) : Util.monthName(p.mesContable); }
  // LA LISTA QUEDA FIJA mientras se ve (`ui.cobrarFijo`, como el orden del Balance): quien paga sigue en su sitio, atenuado y
  // con ✓, y se deshace con otro toque. Si se fuera, la persona de abajo quedaría bajo el dedo. Lo nuevo entra al final.
  function cobrarFilas(previo) {
    const sel = S(), out = [];
    const vale = (pid, id) => { const p = sel.state().primadas.find(x => x.id === id); return !!p && !sel.primadaIncompleta(p) && p.organizadorPrincipalId !== pid && sel.enCobro(p) && p.asistencias.some(a => a.personaId === pid); };
    (previo || []).forEach(f => { const ids = f.ids.filter(id => vale(f.pid, id)); if (ids.length) out.push({ pid: f.pid, ids }); });
    sel.deudoresPorPersona().forEach(d => {
      const ids = sel.cuentaDe(d.personaId).map(x => x.primada.id), f = out.find(x => x.pid === d.personaId);
      if (!f) out.push({ pid: d.personaId, ids }); else ids.forEach(id => { if (!f.ids.includes(id)) f.ids.push(id); });
    });
    return out;
  }
  function cobrarFijas(ui) { return (ui && ui.cobrarFijo) || cobrarFilas(); }
  // Dos controles por fila, sin anidar: el NOMBRE abre su cuenta (detalle, llave, enviar); el CÍRCULO marca el pago. Quien
  // debe en varias primadas lleva un círculo por CADA una: cada una se le paga a un anfitrión distinto.
  // `mias`: true = solo lo que le deben a quien mira; false = solo lo de otras primadas; sin decirlo, todo.
  function esMia(id, ui) { const p = S().state().primadas.find(x => x.id === id), yo = yoId(ui); return !!yo && !!p && p.organizadorPrincipalId === yo; }
  function filasCobrar(ui, mias) {
    return cobrarFijas(ui).map(f => ({ pid: f.pid, ids: mias == null ? f.ids : f.ids.filter(id => esMia(id, ui) === mias) })).filter(f => f.ids.length);
  }
  function deudoresLista(ui, mias, sinFecha) {
    const sel = S();
    return `<div class="cobrar-list">${filasCobrar(ui, mias).map(({ pid, ids }) => {
      const nom = e(nombrePersona(pid));
      const deudas = ids.map(id => { const p = sel.state().primadas.find(x => x.id === id), a = p.asistencias.find(x => x.personaId === pid); return { p, pagado: !!a.pagado, total: sel.totalAsistencia(p, a) }; }).filter(x => x.total > 0);
      if (!deudas.length) return '';
      const debe = deudas.filter(x => !x.pagado).reduce((t, x) => t + x.total, 0), ya = !debe, una = deudas.length === 1;
      const circ = ({ p, pagado }) => `<button class="asis-pay cobrar-pay${pagado ? ' on' : ''}" data-act="cobrar-pagado" data-pid="${e(pid)}" data-id="${e(p.id)}" data-estado="${pagado ? 'ya' : 'debe'}" aria-pressed="${pagado ? 'true' : 'false'}" aria-label="${nom}, ${e(cuandoDe(p))}: ${pagado ? 'pagado, tocar para deshacer' : 'marcar como pagado'}"><span class="circ">${pagado ? icon('check', 'sm') : ''}</span></button>`;
      return `<div class="cobrar-persona${ya ? ' ya' : ''}">
        <div class="cobrar-linea"><button class="cobrar-fila" data-act="open-cuenta" data-pid="${e(pid)}">
          <span class="cobrar-id"><span class="cobrar-name">${nom}${icon('chevron-right', 'sm')}</span>${una && sinFecha ? '' : `<span class="cobrar-quien">${una ? e(cuandoDe(deudas[0].p)) : deudas.length + ' primadas'}</span>`}</span>
          <span class="cobrar-monto">${$peso(debe || deudas.reduce((t, x) => t + x.total, 0))}</span>
        </button>${una ? circ(deudas[0]) : '<span class="asis-pay-sp" aria-hidden="true"></span>'}</div>
        ${una ? '' : deudas.map(x => `<div class="cobrar-linea cobrar-parte${x.pagado ? ' ya' : ''}"><span class="cobrar-quien">${e(cuandoDe(x.p))}</span><span class="cobrar-monto">${$peso(x.total)}</span>${circ(x)}</div>`).join('')}
      </div>`;
    }).join('')}</div>`;
  }
  // La hoja: una lista. A quien organizó, lo suyo primero y lo de otras primadas debajo; nadie sale dos veces.
  function cobrarSheet(state, ui) {
    const total = S().deudaTotal(), mias = filasCobrar(ui, true), otras = filasCobrar(ui, false);
    const ps = [...new Set(mias.flatMap(f => f.ids))].map(id => state.primadas.find(p => p.id === id)), sin = ps.find(p => !llaveDe(p));   // aunque ya hayan pagado todos: quitar la fila correría la lista bajo el dedo
    const ent = ps.map(p => S().entregaDe(p)).reduce((t, x) => t + (x && !x.hecha ? x.monto : 0), 0);
    // Si todos deben de la misma primada, la fecha se dice UNA vez, al lado del total. El alto es fijo (.cobrar-hero): marcar un pago no corre la lista.
    const filas = [...mias, ...otras], unica = new Set(filas.flatMap(f => f.ids)).size === 1 && state.primadas.find(p => p.id === filas[0].ids[0]);
    const deben = S().deudoresPorPersona().length, nota = !total ? '' : [deben + (deben === 1 ? ' persona' : ' personas'), unica ? e(cuandoDe(unica)) : ''].filter(Boolean).map(x => `<span>${x}</span>`).join(', ');
    const pagar = `<div class="cobrar-card">${sin ? `<button class="cobrar-fila falta-llave" data-act="open-mi-llave" data-id="${e(sin.id)}"><span class="cobrar-id"><span class="cobrar-name">Falta tu llave Bre-B</span><span class="cobrar-quien">Sin ella no saben a dónde pagarte</span></span><span class="falta-llave-ir">Ponerla</span></button>` : ''}
      ${mias.length && otras.length ? `<div class="home-sub">Te deben</div>${deudoresLista(ui, true, ps.length === 1)}` : deudoresLista(ui, null, !!unica)}
      ${ent ? `<div class="cobrar-entrega">Falta entregar ${$peso(ent)} al Tesorero</div>` : ''}
      ${mias.length && otras.length ? `<div class="home-sub">De otras primadas</div>${deudoresLista(ui, false)}` : ''}</div>`;
    return `<div class="sheet"><div class="sheet-head"><div class="sheet-title">${mias.length && !otras.length ? 'Te deben' : 'Por cobrar'}</div>
        <button class="gear" data-act="close-overlay" aria-label="Cerrar">${icon('x')}</button></div>
      <div class="sheet-body"><div class="cobrar-hero"><div class="cobrar-tot${total ? '' : ' ya'}">${total ? $peso(total) : 'Todo cobrado'}</div>${nota ? `<div class="cobrar-nota">${nota}</div>` : ''}</div>${mias.length || otras.length ? pagar : ''}</div></div>`;
  }

  /* CADA QUIEN VE LO SUYO. Cada correo es una persona (26 dic 2026, supabase/perfiles.sql): se elige UNA vez y queda fijo; '-' = no está
     en la lista. `ui.yo` lo mantiene el Controller. Es solo para mostrar: los permisos van en el rol de la cuenta. */
  function yoId(ui) { const y = ui && ui.yo; return (y && y !== '-' && S().persona(y)) ? y : null; }
  function yoPregunta(state, ui) {
    if (!state.personas.length || yoId(ui) || (ui && (ui.yo === '-' || ui.yoEspera))) return '';
    const fuera = ui && ui.authEstado === 'out', prop = !fuera && ui && ui.yoPropuesto && S().persona(ui.yoPropuesto);
    if (prop) return `<div class="yo-card">
      <div class="yo-hola">¿Sos ${e(prop.nombre)}?</div>
      <div class="yo-sub">Se elige una sola vez y queda con tu correo.</div>
      <div class="yo-acc"><button class="mini" data-act="set-yo" data-pid="${e(prop.id)}">Sí, soy yo</button><button class="mini ghost" data-act="open-yo">Soy otra persona</button></div>
    </div>`;
    return `<div class="yo-card">
      <div class="yo-hola">¿Quién sos?</div>
      <div class="yo-sub">${fuera ? 'Entrá con tu correo y la app te muestra tu cuenta apenas la abras.' : 'Elegí tu nombre y la app te muestra tu cuenta apenas la abras.'}</div>
      <div class="yo-acc"><button class="mini" data-act="open-yo">${fuera ? 'Entrar' : 'Elegir mi nombre'}</button><button class="mini ghost" data-act="yo-saltar">Ahora no</button></div>
    </div>`;
  }
  // TODO lo que ganó en el año: lo de sus primadas (lo dice la app, un solo origen) más inversiones, préstamos, rifa y calendarios (lo del ahorro, que la
  // base entrega solo a su dueño con el correo confirmado). null = no hay más que primadas; '…' = viene en camino, para no mostrar una cifra y después otra.
  function gananTodo(g, pid, ui) {
    if (!ui || !ui.ahorro) return ui && ui.ahorroEspera ? '…' : null;
    const x = ui.ahorro[g.anio], de = x && x.yo && x.yo.id === pid && x.yo.de; if (!Array.isArray(de) || de.length !== 4 || !de.every(Number.isSafeInteger)) return null;
    const filas = [['Inversiones', de[0]], ['Primadas', g.total], ['Rifa y calendarios', de[3]], ['Préstamos', de[2]]].filter(f => f[1]);
    return filas.some(f => f[0] !== 'Primadas') ? { total: filas.reduce((t, f) => t + f[1], 0), filas, todos: Number.isSafeInteger(x.gano) ? x.gano : null } : null;
  }
  // TU AHORRO: lo que cada quien tiene y de dónde sale, en una suma que cierra: traías + ahorraste + ganaste − retiraste. Solo lo propio: lo entrega la
  // base a su dueño con el correo confirmado (mi_recap). null = no ahorra, o todavía no se sabe: queda "Tus ganancias".
  function miAhorro(pid, ui) {
    const T = ui && ui.ahorro, m = T && T.mio, n = Number.isSafeInteger; if (!m || m.id !== pid || !n(m.tiene) || !Array.isArray(m.meses)) return null;
    const meses = m.meses.filter(x => Array.isArray(x) && /^\d{4}-(0[1-9]|1[0-2])$/.test(x[0]) && n(x[1])), R = m.retiro || {}, suyo = y => T[y] && T[y].yo && T[y].yo.id === pid && n(T[y].yo.gano) ? T[y].yo : null;
    const anio = [...new Set(meses.map(x => x[0].slice(0, 4)).concat(Object.keys(T).filter(suyo), Object.keys(R)))].filter(y => /^\d{4}$/.test(y)).sort().pop(); if (!anio) return null;
    const del = meses.filter(x => x[0].slice(0, 4) === anio), ahorro = del.reduce((t, x) => t + x[1], 0), gano = suyo(anio) ? suyo(anio).gano : 0, retiro = n(R[anio]) ? R[anio] : 0, traia = m.tiene - ahorro - gano + retiro;
    if (traia < 0) return null;   // algo no cuadra: mejor solo las ganancias que una suma mala
    // Los meses que ya pasaron salen todos: el que está vacío dice "Sin ahorro". El de hoy, solo si ya ahorró.
    const de = {}; del.forEach(x => { de[x[0]] = (de[x[0]] || 0) + x[1]; }); const hoy = Util.mesDeFiesta();
    const lista = Array.from({ length: 12 }, (_, i) => anio + '-' + String(i + 1).padStart(2, '0')).filter(k => de[k] || k < hoy).reverse().map(k => [k, de[k] || 0]);
    return { anio, tiene: m.tiene, ahorro, gano, retiro, traia, meses: lista };
  }
  // Cada primada con lo que le tocó (la abierta, "Al cerrar"), detrás de un toque en "Primadas".
  const ganFila = (t, sub, v, cls) => `<div class="cfg-fila gan-fila"><span class="gan-id"><span class="cfg-t">${e(t)}</span>${sub ? ` <span class="cfg-s">${e(sub)}</span>` : ''}</span><span class="cfg-v ${cls || ''}">${v}</span></div>`;
  const primadasDet = g => g.faltan.map(p => ganFila(enLista(p), cuandoDe(p), 'Al cerrar')).join('') + g.filas.map(x => ganFila(enLista(x.primada), cuandoDe(x.primada), $peso(x.monto))).join('');
  const primadasFila = (v, prims, ui) => { const ab = !!ui.ganPrimadas; return `<button class="cfg-fila gan-fila gan-ab" data-act="toggle-gan-primadas" aria-expanded="${ab}"><span class="gan-id"><span class="cfg-t">Primadas</span>${icon(ab ? 'chevron-down' : 'chevron-right', 'sm')}</span><span class="cfg-v">${$peso(v)}</span></button>${ab ? `<div class="gan-det">${prims}</div>` : ''}`; };
  function ahorroSheet(a, pid, ui) {
    const fila = (t, v, cls) => ganFila(t, '', v, cls);
    const abre = (k, t, v, det) => { const ab = ui.ahorroAb === k; return `<button class="cfg-fila gan-fila gan-ab" data-act="toggle-ahorro" data-k="${k}" aria-expanded="${ab}"><span class="gan-id"><span class="cfg-t">${t}</span>${icon(ab ? 'chevron-down' : 'chevron-right', 'sm')}</span><span class="cfg-v">${v}</span></button>${ab ? `<div class="gan-det">${det()}</div>` : ''}`; };
    const x = ui.ahorro[a.anio] || {}, q = x.yo && Array.isArray(x.yo.de) ? x.yo.de : [], de = [['Inversiones', q[0]], ['Primadas', q[1]], ['Rifa y calendarios', q[3]], ['Préstamos', q[2]]];
    const g = S().gananciasDe(pid), prims = g && g.anio === a.anio ? primadasDet(g) : '';
    const meses = () => a.meses.map(([m, v]) => fila(mesMin(m).replace(/^./, c => c.toUpperCase()), v ? $peso(v) : 'Sin ahorro')).join('');
    return `<div class="sheet"><div class="sheet-head"><div class="sheet-title">Tu ahorro</div><button class="gear" data-act="close-overlay" aria-label="Cerrar">${icon('x')}</button></div><div class="sheet-body">
      <div class="cobrar-hero gan-tot"><div class="cobrar-tot ya">${$peso(a.tiene)}</div></div>
      <div class="cfg-lista">${a.traia ? fila('Traías de ' + (a.anio - 1), $peso(a.traia)) : ''}${abre('meses', 'Ahorraste en ' + a.anio, $peso(a.ahorro), meses)}${!a.gano ? '' : !de.some(f => f[1]) ? fila('Ganaste en ' + a.anio, $peso(a.gano)) : abre('gano', 'Ganaste en ' + a.anio, $peso(a.gano), () => de.filter(f => f[1]).map(f => f[0] === 'Primadas' && prims ? primadasFila(f[1], prims, ui) : fila(f[0], $peso(f[1]))).join(''))}${a.retiro ? fila('Retiraste', '−' + $peso(a.retiro)) : ''}</div>
      ${Number.isSafeInteger(x.gano) ? `<div class="cfg-lista gan-todos">${fila('Ganancia de todos', $peso(x.gano), 'ac')}</div>` : ''}
    </div></div>`;
  }
  function gananciasSheet(state, ui) {
    const pid = yoId(ui), a = pid && miAhorro(pid, ui); if (a) return ahorroSheet(a, pid, ui);
    const g = pid && S().gananciasDe(pid);
    const head = t => `<div class="sheet-head"><div class="sheet-title">${t}</div>
      <button class="gear" data-act="close-overlay" aria-label="Cerrar">${icon('x')}</button></div>`;
    if (!g) return `<div class="sheet">${head('Tus ganancias')}<div class="empty-soft">Todavía no hay primadas cerradas con tu parte</div></div>`;
    const fila = ganFila;
    const st = S().estadisticas(g.anio), todo = gananTodo(g, pid, ui), prims = primadasDet(g);
    if (todo && todo !== '…') {
      return `<div class="sheet">${head('Tus ganancias ' + e(g.anio))}<div class="sheet-body">
      <div class="cobrar-hero gan-tot"><div class="cobrar-tot ya">${$peso(todo.total)}</div></div>
      <div class="cfg-lista">${todo.filas.map(([t, v]) => t !== 'Primadas' ? fila(t, '', $peso(v)) : primadasFila(v, prims, ui)).join('')}</div>
      ${todo.todos ? `<div class="cfg-lista gan-todos">${fila('Ganancia de todos', '', $peso(todo.todos), 'ac')}</div>` : ''}
    </div></div>`; }
    return `<div class="sheet">${head('Tus ganancias ' + e(g.anio))}<div class="sheet-body">
      <div class="cobrar-hero gan-tot"><div class="cobrar-tot ya">${$peso(g.total)}</div><div class="cobrar-nota"><span>en ${g.filas.length} ${g.filas.length === 1 ? 'primada' : 'primadas'}</span></div></div>
      <div class="cfg-lista">${prims}</div>
      <div class="cfg-lista gan-todos">${fila('Ganancia de todos', '', $peso(st.ganancia), 'ac')}</div>
    </div></div>`;
  }
  // MI CONSUMO en la primada EN CURSO: un renglón en su tarjeta ("🍺 ×3 · 🌭 ×1   $19.000"). Es el ÚNICO sitio del inicio
  // que lo dice, y no habla de deuda: en plena fiesta nadie está en mora. Antes del día no aparece (nadie consumió);
  // al día siguiente tampoco (ahí manda lo que se debe, arriba). Más de 3 productos: los 2 mayores y "+N".
  function enVivoDe(p, ui) {
    const pid = yoId(ui), a = pid && p && (p.asistencias || []).find(x => x.personaId === pid);
    if (!a || S().faseCobro(p)) return null;
    return (p.fecha === Util.diaDeFiesta() || (p.consumos || []).length) ? a : null;
  }
  function miConsumo(p, a) {
    const cons = S().resumenConsumoDe(p, a).slice().sort((x, y) => y.cantidad - x.cantidad);
    const ver = cons.length > 3 ? cons.slice(0, 2) : cons;
    const que = ver.map(({ prod, cantidad }) => { const em = String(prod.emoji || '').trim();
      return `<span class="hero-q">${em && em !== '•' ? e(em) : e(prod.nombre)} ×${cantidad}</span>`; }).join('')
      + (cons.length > ver.length ? `<span class="hero-q">+${cons.length - ver.length}</span>` : '');
    return que ? 'Lo tuyo: ' + que : S().totalAsistencia(p, a) > 0 ? 'Solo cover' : 'Nada apuntado';
  }
  // Una sola vez y antes del permiso del teléfono, que solo se puede pedir una vez: dice cuántos avisos son y cuáles.
  // Antes de algo que no se deshace: el botón dice lo que va a pasar (lo arma `preguntar` en el controller).
  function preguntaSheet(ui) {
    const q = ui.pregunta;
    return `<div class="sheet"><div class="sheet-head"><div class="sheet-title">${e(q.t)}</div></div>
      <div class="sheet-body preg"><p class="preg-txt">${e(q.txt)}</p>
        <button class="btn${q.peligro ? ' ghost peligro' : ''}" data-act="pregunta-si">${e(q.si)}</button>
        <button class="btn-txt" data-act="pregunta-no">Cancelar</button></div></div>`;
  }
  function avisosSheet(state, ui) {
    const yo = yoId(ui) && S().persona(yoId(ui)), rifa = yo && yo.estado === 'ahorrador';
    return `<div class="sheet"><div class="sheet-head"><div class="sheet-title">¿Te avisamos de las primadas?</div></div>
      <div class="sheet-body"><p class="avisos-txt">Pocos: si vas${rifa ? ', tu pago y la rifa del mes' : ' y tu pago'}.</p>
        <button class="btn" data-act="avisos-si">Sí, avisame</button>
        <button class="btn-txt" data-act="avisos-no">Ahora no</button></div></div>`;
  }
  function yoSheet(state, ui) {
    const rec = ui && ui.recapTras, tom = (!rec && ui && ui.tomadas) || [];   // un nombre que ya tiene dueño no se ofrece
    const per = state.personas.filter(x => rec || (!x.oculta && !tom.includes(x.id))).sort((a, b) => a.nombre.localeCompare(b.nombre, (root.CONFIG || {}).locale, { sensitivity: 'base' }));
    return `<div class="sheet"><div class="sheet-head"><div class="sheet-title">¿Quién sos?</div>
        <button class="gear" data-act="close-overlay" aria-label="Cerrar">${icon('x')}</button></div>
      <div class="sheet-body"><div class="cfg-hint">${rec ? `Elegí tu nombre y mirá tu ${e(rec)}.` : 'Se elige una sola vez y queda con tu correo.'}</div>
        <div class="wz-chips wz-gente yo-gente">${per.map(x => `<button class="chip" data-act="set-yo" data-pid="${e(x.id)}">${e(x.nombre)}</button>`).join('')}</div>
        <button class="add-link al-ras" data-act="${rec ? 'recap-general' : 'yo-saltar'}">No estoy en la lista</button>
      </div></div>`;
  }

  // LA CUENTA DE UNA PERSONA — lo que debe en cada primada, a quién y con qué llave. Es la misma hoja que
  // abre el link personal (?cuenta=<id>): el que debe la mira para pagar; "Ya pagué" se autosirve igual
  // que en la hoja Pagar. El anfitrión cambia por primada, así que cada bloque trae SU llave.
  function cuentaSheet(state, ui) {
    const pid = ui && ui.cuentaPid;
    const per = pid && S().persona(pid);
    const head = (t) => `<div class="sheet-head"><div class="sheet-title">${t}</div>
      <button class="gear" data-act="close-overlay" aria-label="Cerrar">${icon('x')}</button></div>`;
    if (!per) return `<div class="sheet">${head('Cuenta')}<div class="empty-soft">Sin datos</div></div>`;
    const deuda = S().cuentaDe(pid);
    // PAGA = la mira quien debe: es suya en este celular, o llegó por el link que le mandaron. Para esa persona lo
    // primero es a dónde pagar; el detalle va debajo, y "Enviar cuenta de cobro" no le sirve de nada.
    const paga = yoId(ui) === pid || ui.cuentaLink === pid;
    // Si la mira otro, lo que marca se queda en su sitio con ✓ y otro toque lo deshace, como en Por cobrar (`ui.cuentaFijo`).
    const fijas = paga ? [] : ui.cuentaFijo || [], enSitio = id => { const p = state.primadas.find(x => x.id === id), a = p && asisDe(p, pid); return a && a.pagado ? { primada: p, asistencia: a, saldo: 0 } : null; };
    const filas = fijas.length ? fijas.map(id => deuda.find(x => x.primada.id === id) || enSitio(id)).filter(Boolean).concat(deuda.filter(x => !fijas.includes(x.primada.id))) : deuda;
    const pagadas = paga && !filas.length ? S().pagadasDe(pid) : [];
    if (pagadas.length) {
      const hoyDebe = state.primadas.some(p => p.estado === 'abierta' && !S().porVenir(p) && p.asistencias.some(a => a.personaId === pid && S().saldoDe(p, a) > 0));
      const anios = [...new Set(pagadas.map(x => S().anioContable(x.primada)))], del = an => pagadas.filter(x => S().anioContable(x.primada) === an), suma = an => $peso(del(an).reduce((t, x) => t + x.total, 0));
      const fila = ({ primada: p, asistencia: a, total }) => { const ab = ui.cuentaAbierta === p.id; return `<button class="cuenta-ya" data-act="cuenta-detalle" data-id="${e(p.id)}" aria-expanded="${ab}">
        <span class="cuenta-ya-id"><b>${e(enLista(p))}</b> <span class="cfg-s">${e(p.fecha ? Util.diaMes(p.fecha) : Util.monthName(p.mesContable))}</span></span><span class="cuenta-ya-n">${$peso(total)}</span>${icon(ab ? 'chevron-down' : 'chevron-right', 'sm')}</button>${ab ? desgloseHTML(p, a, 'bal-row', 'pagar-desglose') : ''}`; };
      // El año más reciente manda; los anteriores, debajo, con su total.
      return `<div class="sheet full">${head('Pagaste en ' + e(anios[0]))}<div class="sheet-body"><div class="cobrar-hero gan-tot"><div class="cobrar-tot ya">${suma(anios[0])}</div><div class="cobrar-nota"><span>en ${del(anios[0]).length} ${del(anios[0]).length === 1 ? 'primada' : 'primadas'}</span></div></div>
      ${hoyDebe ? '<div class="cuenta-ok">No tenés pagos pendientes de primadas anteriores</div>' : ''}
      ${anios.map((an, i) => `${i ? `<div class="grp-head"><span class="grp-titulo">${e(an)} <span class="grp-n">${suma(an)}</span></span></div>` : ''}${del(an).map(fila).join('')}`).join('')}</div></div>`;
    }
    if (!filas.length) return `<div class="sheet">${head(yoId(ui) === pid ? 'Tu cuenta' : paga ? e(per.nombre) : 'Cuenta de ' + e(per.nombre))}<div class="sheet-body"><div class="cuenta-ok">${icon('check')}${paga ? 'No tenés pagos pendientes de primadas anteriores' : 'Todo cobrado'}</div></div></div>`;
    const total = filas.reduce((t, x) => t + x.saldo, 0);
    const pagoCirc = (p, saldo) => `<button class="asis-pay cuenta-pay${saldo ? '' : ' on'}" data-act="cuenta-pagado" data-pid="${e(pid)}" data-id="${e(p.id)}" data-estado="${saldo ? 'debe' : 'ya'}" aria-pressed="${saldo ? 'false' : 'true'}"><span>Ya pagó</span><span class="circ">${saldo ? '' : icon('check', 'sm')}</span></button>`;
    const enviar = `<button class="btn cobro-cta${total ? '' : ' guarda'}" data-act="enviar-cuenta" data-pid="${e(pid)}"${total ? '' : ' disabled aria-hidden="true"'}>${icon('share-2')}Enviar cuenta de cobro</button>`;
    // La cuenta de otro, de UNA primada: la misma hoja que se abre desde el detalle (pagarSheet), con la primada y el botón de enviar.
    if (!paga && filas.length === 1) {
      const { primada: p, asistencia: a, saldo } = filas[0], monto = S().totalAsistencia(p, a), llave = llaveDe(p), prin = nombrePersona(p.organizadorPrincipalId);
      return `<div class="sheet full">${head('Cuenta de ' + e(per.nombre))}<div class="sheet-body pagar">
        <div class="monto-fila"><div class="pagar-amount${saldo ? '' : ' cero'}">${$peso(monto)}</div>${copiarMonto(monto)}</div>
        ${llave ? llaveUna(prin, llave) : sinLlaveHTML(p, ui, true)}
        <div class="cuenta-de"><span class="cfg-t">${e(enLista(p))}</span> <span class="cfg-s">${e(cuandoDe(p))}</span></div>
        ${desgloseHTML(p, a, 'bal-row', 'pagar-desglose')}${pagoCirc(p, saldo)}${enviar}
      </div></div>`;
    }
    const bloque = ({ primada: p, asistencia: a, saldo }) => {
      const llave = llaveDe(p);
      const prin = nombrePersona(p.organizadorPrincipalId);
      const cuando = p.fecha ? Util.diaMes(p.fecha) : Util.monthName(p.mesContable);
      return `<div class="cuenta-prm">
        <div class="bal-row cuenta-prm-head"><span><b>${e(filas.length > 1 ? enLista(p) : primadaDe(p))}</b> <span class="hist-mes">${e(cuando)}</span></span>${filas.length > 1 ? `<b class="debe${saldo ? '' : ' cero'}">${$peso(saldo || S().totalAsistencia(p, a))}</b>${paga ? copiarMonto(saldo) : ''}` : ''}</div>
        ${paga ? '' : desgloseHTML(p, a, 'bal-row', 'pagar-desglose')}
        ${llave ? (paga ? `<div class="pagar-to">Pagale a <b>${e(prin)}</b> por Bre-B</div>${llaveFila(llave)}` : llaveUna(prin, llave))
          : paga ? sinLlaveHTML(p, ui) : `<div class="muted small">${e(prin)} no ha puesto su llave Bre-B.</div>`}
        ${paga ? `<button class="${llave ? 'btn' : 'btn ghost'}" data-act="cuenta-pagado" data-pid="${e(pid)}" data-id="${e(p.id)}">${icon('check')}Ya pagué</button>`
          : pagoCirc(p, saldo)}
        ${paga ? desgloseHTML(p, a, 'bal-row', 'pagar-desglose') : ''}
      </div>`;
    };
    return `<div class="sheet full">${head(yoId(ui) === pid ? 'Tu cuenta' : (paga ? 'Hola, ' : 'Cuenta de ') + e(per.nombre))}
      <div class="sheet-body">
        <div class="cuenta-tot${total ? '' : ' cero'}">${yoId(ui) === pid ? '' : `<span class="home-sub">${paga ? 'Debés' : 'Debe'}</span>`}${paga && filas.length === 1 ? `<div class="monto-fila"><b>${$peso(total)}</b>${copiarMonto(total)}</div>` : `<b>${$peso(total)}</b>`}
          <span class="muted small">${filas.length === 1 ? '' : 'en ' + filas.length + ' primadas'}</span></div>
        ${filas.map(bloque).join('')}
        ${paga ? '' : enviar}
      </div>
    </div>`;
  }

  // Fila de una primada en "Primadas": UN renglón (28 dic 2026): nombre y fecha chica al lado; a la derecha UNA cifra: lo que falta por
  // entrar o, ya cobrada, la ganancia. La que viene sin día dice solo su mes, a la derecha.
  function historialFila(p, ui) {
    const falta = S().enCobro(p) ? faltanDe(p) : 0, n = p.asistencias.length, haber = S().porHacer(p);
    const voy = S().preguntaVas(p) && yoId(ui) ? S().respuestaDe(p, yoId(ui)) : undefined;
    return `<div class="hist-row">
      <button class="hist-fila una" data-act="entrar-primada" data-id="${e(p.id)}" aria-label="Abrir ${e(primadaDe(p))}">
        <span class="hist-id"><span class="hist-name">${e(enLista(p))}</span>${haber && !p.fecha ? '' : ` <span class="hist-sub"><span class="hist-mes">${e(cuandoDe(p))}</span>${haber ? ` · ${n === 1 ? 'va 1' : 'van ' + n}` : ''}</span>`}</span>
        <span class="hist-gan${!haber ? '' : voy === null ? ' vas' : ' ya'}">${falta > 0 ? `<span class="faltan">faltan ${$peso(falta)}</span>` : !haber ? $peso(S().ganancia(p)) : !p.fecha ? `<span class="hist-mes">${e(cuandoDe(p))}</span>` : voy === 'va' ? 'Vas' : voy === 'no' ? 'No vas' : voy === null ? '¿Vas?' : 'Por venir'}</span>
      </button>
    </div>`;
  }

  /* ============================================================
     DETALLE — espacio operativo de la primada activa. La identidad (nombre/mes) vive en la topbar.
     El Balance ya NO es un seg-nav: es un PANEL inferior (mismo scroll), subordinado a la Lista viva.
     Un chip "Balance ▲/▼" lo despliega/colapsa. Default por estado: ABIERTA = colapsado (Consumos es lo
     que importa); CERRADA = desplegado (el Balance es el documento final). Reusa balancePrimada() tal cual.
     ============================================================ */
  // ¿El panel de Balance está desplegado? null = default por estado (cerrada→sí, abierta→no); bool = manual.
  // COBRAR PRIMERO (30 dic 2026): pasada la fiesta y con algo por cobrar, la página ES el cobro: sin "Asistentes" ni "Balance" que
  // plegar antes de la plata. Los asistentes quedan al final, por si hay que corregir un consumo.
  function esCobro(p) {
    return !!p && !S().porVenir(p) && faseCobro(p) && !S().primadaIncompleta(p) && p.asistencias.some(a => !S().esPrincipal(p, a) && S().totalAsistencia(p, a) > 0);
  }
  function balanceAbierto(p, ui) {
    if (esCobro(p)) return true;
    if (ui && ui.balanceOpen != null) return !!ui.balanceOpen;
    return faseCobro(p);
  }
  function detalleBody(state, ui) {
    const activa = S().activePrimada();
    if (!activa) return homeBody(state, ui);
    if (S().porVenir(activa)) return porVenirBody(activa, ui);
    const abierto = balanceAbierto(activa, ui);
    // El chip lleva el DATO CLAVE (DESIGN §0: el elemento de arriba comunica el número; el detalle vive dentro).
    // Con deuda → "· Por cobrar $X" (ámbar), abierta O cerrada (cerrar no la esconde: es plata que aún falta);
    // sin deuda → cerrada "· Ganancia $X" (teal) / abierta "· ✓ Todo cobrado". Antes solo decía "Balance" y la
    // pregunta nº 1 de la noche ("¿cuánto falta?") exigía desplegar el panel y hacer scroll. Incompleta → nada.
    const pc = S().activePrimada();
    const infc = pc ? S().informePrincipal(pc) : null;
    let kv = '';
    if (infc && !infc.incompleta) {
      if (infc.saldoPendiente > 0 && enFiesta(pc)) kv = `<span class="bt-kv">· Va en ${$peso(infc.recaudadoTeorico)}</span>`;
      else if (infc.saldoPendiente > 0)   kv = `<span class="bt-kv pend">· Por cobrar ${$peso(infc.saldoPendiente)}</span>`;
      else if (pc.estado === 'cerrada')   kv = `<span class="bt-kv ok">· Ganancia ${$peso(S().ganancia(pc))}</span>`;
      else if (infc.recaudadoTeorico > 0) kv = `<span class="bt-kv ok">· ✓ Todo cobrado</span>`;
    }
    if (abierto) kv = '';   // desplegado, el dato clave ya es el titular del panel: no se dice dos veces
    const chip = `<button class="balance-toggle ${abierto ? 'on' : ''}" data-act="toggle-balance-panel" aria-expanded="${abierto ? 'true' : 'false'}">
      <span>Balance</span>${kv}${icon(abierto ? 'chevron-down' : 'chevron-right')}</button>`;
    // ENVIAR LA CUENTA (fricción en una primada real, oct 2026). "Compartir informe" vivía al FONDO del panel de
    // Balance —que en una abierta arranca COLAPSADO— y junto a "Cerrar la cuenta", con el mismo aspecto: en
    // plena fiesta nadie lo encontraba, ni entendía que sirve ANTES de cerrar. Ahora es un botón primario
    // justo bajo el chip de Balance, visible aunque el panel esté cerrado, y su texto dice lo que hace según el
    // momento: con deuda "Enviar cuenta de cobro · $X"; abierta sin deuda "Compartir cuenta"; cerrada
    // "Compartir acta". (No vuelve a la topbar: ahí se tocaba sin querer mientras se operaba.)
    let enviar = '';
    if (hayDatosInforme(activa)) {
      // Con DEUDA siempre "Enviar cuenta de cobro", abierta o cerrada: cerrar no cobra (INV#4) y después de
      // cerrar es justo cuando más se manda la cuenta. SIN el monto: el chip de encima ya dice "Por cobrar $X".
      const debe = infc && !infc.incompleta && infc.saldoPendiente > 0;
      const lbl = debe ? 'Enviar cuenta de cobro'
        : activa.estado === 'cerrada' ? 'Compartir acta'
        : 'Compartir cuenta';
      // Tras el último pago (que puede cerrar la cuenta) la línea ya no se ve, pero guarda su alto: la lista no se corre bajo el dedo.
      const sa = debe ? S().sinApuntar(activa) : ui.pagoReciente && (activa.estado === 'abierta' || String(ui.autoCerrada || '').startsWith(activa.id + '|')) ? { todos: S().sinApuntar({ ...activa, estado: 'abierta' }).todos, faltan: [] } : { todos: [], faltan: [] }, nom = l => l.map(id => `<b>${e(nombrePersona(id))}</b>`).join(', ').replace(/, (?=[^,]*$)/, ' y ');
      const falta = sa.faltan.length ? `<div class="sin-ap"><span aria-hidden="true">Sin nada apuntado: ${nom(sa.todos)}</span><span>Sin nada apuntado: ${nom(sa.faltan)}</span></div>`
        : sa.todos.length ? `<div class="sin-ap"><span aria-hidden="true">Sin nada apuntado: ${nom(sa.todos)}</span></div>` : '';
      enviar = `${falta}<button class="cobro-cta${lbl === 'Compartir acta' ? ' acta' : ''}" data-act="compartir-informe">${icon('share-2')}${lbl}</button>`;
    }
    // CERRAR (o REABRIR) la cuenta, al pie del Balance, SOLO y explicado: es otra cosa que enviar la cuenta.
    // Cerrar congela los consumos pero SIGUE aceptando pagos (INV#4), así que no hace falta que todos hayan
    // pagado. Se separa por AIRE (no por línea: DESIGN.md §1) y con una frase que dice qué hace.
    const cerrar = activa.estado === 'cerrada'
      ? `<div class="cerrar-zona"><button class="cerrar-link" data-act="reabrir-primada" data-id="${e(activa.id)}">${icon('rotate-ccw')}Reabrir la cuenta</button></div>`
      : `<div class="cerrar-zona"><button class="cerrar-link" data-act="cerrar-primada" data-id="${e(activa.id)}">${icon('check')}Cerrar la cuenta</button></div>`;
    // Terminada: sin "Balance" que desplegar; la cuenta de quien organizó es la página.
    if (terminada(activa, ui, infc)) return `${citaHoy(activa, ui)}${balancePrimada(activa, ui, enviar)}${cerrar}`;
    if (esCobro(activa)) return `${citaHoy(activa, ui)}<div class="balance-panel">${balancePrimada(activa, ui, enviar)}${cerrar}</div>${pedirDia(activa)}`;
    const panel = abierto ? `<div class="balance-panel">${balancePrimada(activa, ui, enviar)}${cerrar}</div>` : '';
    return `${primadaDetalle(activa, ui)}<div class="balance-dock">${chip}${abierto ? '' : enviar}${panel}</div>${pedirDia(activa)}`;
  }

  // Hoja "···" de configuración de la primada activa (re-wrap de configPrimadaBody: Asistentes | Productos).
  function configPrimadaSheet(state, ui) {
    const p = S().activePrimada(), sub = p && configSubDe(p, ui), deUna = sub === 'persona';   // una persona vuelve a la lista de asistentes
    const head = `<div class="sheet-head">${sub ? volverBtn(`data-act="config-sub" data-sub="${deUna ? 'asistentes' : ''}"`, deUna ? 'Asistentes' : 'Configurar') : ''}<div class="sheet-title">${p ? e(configTitulo(p, ui)) : 'Configurar'}</div>
      <button class="gear" data-act="close-overlay" aria-label="Cerrar">${icon('x')}</button></div>`;
    if (!p) return `<div class="sheet full">${head}<div class="empty-soft">Sin primada activa.</div></div>`;
    return `<div class="sheet full">${head}<div class="sheet-body">${configPrimadaBody(p, ui)}</div></div>`;
  }

  /* ============================================================
     BALANCE — COBRAR PRIMERO (dic 2026, aprobado por el PM). El orden anterior (ganancia → reparto →
     composición → cobro) servía al Tesorero, pero quien abre el Balance casi siempre viene a COBRAR: había que
     pasar 869px para llegar al primer check. Ahora:
       1) POR COBRAR $X (ámbar) · "N de M ya pagaron" · Enviar cuenta · llave Bre-B (solo si alguien debe).
       2) UNA fila por persona: nombre · total · check de pago. Tocar el NOMBRE abre su recibo debajo.
       3) "Ganancia y reparto": una línea plegada con el resumen del Tesorero (reparto + composición).
     Mismos selectores → cifras idénticas; solo cambia el orden y qué está plegado. */
  // Orden de la lista de cobro: por total, CONGELADO mientras el Balance está abierto (dic 2026). Si otro celular apunta
  // algo, cambia la cifra pero nadie cambia de sitio: antes la persona de al lado quedaba bajo el dedo y se le marcaba el
  // pago a quien no era. Quien aparece nuevo va al final; quien queda en $0 conserva su fila. `previo` = orden ya en pantalla.
  function ordenBalance(p, previo) {
    const tot = a => S().totalAsistencia(p, a), as = p.asistencias || [], antes = previo || [];
    const siguen = antes.filter(id => as.some(a => a.personaId === id));
    const nuevos = as.filter(a => tot(a) > 0 && !siguen.includes(a.personaId)).sort((x, y) => tot(y) - tot(x)).map(a => a.personaId);
    return siguen.concat(nuevos);
  }
  // EL ÚLTIMO PASO: la ganancia pasa al Tesorero. Ocupa el alto que ya reservaba el titular, así que al cobrar al último
  // la lista no se mueve. Si la cuenta cambia después de entregar, vuelve a quedar pendiente y dice cuánto se había dado.
  function entregaFila(ent, inf) {
    const sub = ent.hecha ? (ent.fecha ? Util.diaMes(ent.fecha) : '') : ent.antes ? `Ya diste ${$peso(ent.antes)}` : inf.recuperaPrincipal > 0 ? 'Ya sin el reembolso' : '';
    return `<div class="bal-linea bal-entrega"><div class="bal-row${ent.hecha ? ' saldada' : ''}"><span>${ent.hecha ? 'Entregado al Tesorero' : 'Entregar al Tesorero'}${sub ? `<span class="bal-aviso">${e(sub)}</span>` : ''}</span><b>${$peso(ent.monto)}</b></div>
      <button class="asis-pay entrega-pay${ent.hecha ? ' on' : ''}" data-act="toggle-entrega" data-estado="${ent.hecha ? 'ya' : 'debe'}" aria-pressed="${ent.hecha ? 'true' : 'false'}" aria-label="${ent.hecha ? 'Entregado al Tesorero, tocar para deshacer' : 'Marcar como entregado al Tesorero'}"><span class="circ">${ent.hecha ? icon('check', 'sm') : ''}</span></button></div>`;
  }
  // LA CUENTA DE QUIEN ORGANIZÓ (28 dic 2026): cuánto entrega, cuánto le queda y por qué. Antes decía "Reembolso" y "Ganancia", que
  // sumados no daban lo que le habían pagado (faltaba lo que consumió). La misma en la página y en la hoja del último pago.
  function cuentaCierre(p, ui, enviar) {
    const c = S().cuentaAnfitrion(p), ent = S().entregaDe(p), mia = yoId(ui) === p.organizadorPrincipalId, quien = e(nombrePersona(p.organizadorPrincipalId)), hecha = !!ent && ent.hecha;
    const fila = (t, v, cl) => `<div class="cierre-fila${cl || ''}"><span>${t}</span><b>${v}</b></div>`;
    const tit = !ent ? 'Ganancia' : hecha ? 'Entregado al Tesorero' : mia ? 'Entregale al Tesorero' : quien + ' le entrega al Tesorero';
    const nota = !ent ? '' : hecha ? (ent.fecha ? e(Util.diaMes(ent.fecha)) : '') : ent.antes ? `Ya ${mia ? 'diste' : 'dio'} ${$peso(ent.antes)}` : '';
    const partes = [c.puso > 0 ? `${mia ? 'Pusiste' : 'Puso'} ${$peso(c.puso)} en productos` : '', c.consumio > 0 ? `${mia ? 'consumiste' : 'consumió'} ${$peso(c.consumio)}` : ''].filter(Boolean).join(' y ');
    const act = `data-act="toggle-entrega" data-id="${e(p.id)}"`;
    return `<div class="cierre"><div class="bal-label">${tit}${nota ? `<span>${nota}</span>` : ''}${hecha && mia ? `<button class="asis-pay entrega-pay on" ${act} data-estado="ya" aria-pressed="true" aria-label="Entregado al Tesorero, tocar para deshacer"><span class="circ">${icon('check', 'sm')}</span></button>` : ''}</div>
      <div class="bal-amount entregado">${$peso(ent ? ent.monto : S().ganancia(p))}</div>
      <div class="cierre-cuenta">${fila(mia ? 'Te pagaron' : 'Le pagaron', $peso(c.recibe))}${ent ? fila(mia ? 'Entregás' : 'Entrega', '− ' + $peso(c.entrega)) : ''}
        ${c.queda < 0 ? fila(mia ? 'Ponés de lo tuyo' : 'Pone de lo suyo', $peso(-c.queda), ' total') : fila(mia ? 'Te queda' : 'Le queda', $peso(c.queda), ' total')}
        ${partes ? `<div class="cierre-nota">${partes.replace(/^./, x => x.toUpperCase())}.</div>` : ''}</div>
      ${ent && !hecha && mia ? `<button class="cobro-cta" ${act} data-estado="debe">Ya entregué</button>` : ''}${enviar || ''}</div>`;
  }
  // LA PRIMADA TERMINADA, PARA QUIEN FUE (29 dic 2026): lo suyo. La cuenta de quien organizó la ven esa persona y, un toque adentro, los admins.
  const fuiYo = (p, ui) => { const y = yoId(ui); return y && y !== p.organizadorPrincipalId && (p.asistencias || []).find(a => a.personaId === y) || null; };
  function cierreMio(p, a, enviar) {
    const gana = a.estadoEnEseMomento === 'ahorrador' && S().parteIgual(p) > 0, fila = (t, v) => `<div class="cierre-fila"><span>${t}</span><b>${v}</b></div>`, n = S().asistenciasAhorradoras(p).length;
    return `<div class="cierre"><div class="bal-label">${gana ? 'Te tocan' : 'Ganancia'}</div><div class="bal-amount entregado">${$peso(gana ? S().parteIgual(p) : S().ganancia(p))}</div>
      <div class="cierre-cuenta">${gana ? fila('Ganancia', $peso(S().ganancia(p))) : ''}${n ? fila('Entre ahorradores', n) : ''}${fila('Tu consumo', $peso(S().totalAsistencia(p, a)))}</div>${enviar || ''}</div>`;
  }
  // Sube al marcar el ÚLTIMO pago en el celular de quien organizó: el paso que sigue no queda escondido, y la lista de atrás no se mueve.
  function cierreSheet(state, ui) {
    const p = state.primadas.find(x => x.id === ui.cierreId);
    return `<div class="sheet"><div class="sheet-head"><div class="sheet-title">Todos pagaron</div>
        <button class="gear" data-act="close-overlay" aria-label="Cerrar">${icon('x')}</button></div>
      <div class="sheet-body">${p ? cuentaCierre(p, ui) : ''}</div></div>`;
  }
  // PRIMADA TERMINADA (dic 2026): cerrada y cobrada, lo que se viene a ver es el RESULTADO; los pagos y el reparto quedan en
  // dos líneas. Si el Balance se abrió cobrando, la lista NO se cambia por esto hasta volver a entrar: se movería bajo el dedo.
  function terminada(p, ui, inf) {
    return !!p && p.estado === 'cerrada' && !inf.incompleta && !(inf.saldoPendiente > 0) && !(ui && (ui.pagoReciente || (ui.balOrden && ui.balOrden.id === p.id && ui.balOrden.cobrando)))
      && p.asistencias.some(a => !S().esPrincipal(p, a) && S().totalAsistencia(p, a) > 0);
  }
  function lineaPlegada(act, abierto, t, v) {
    return `<button class="bal-gan" data-act="${act}" aria-expanded="${abierto ? 'true' : 'false'}"><span class="bal-gan-id"><span class="bal-gan-t">${t}</span></span>${v ? `<span class="cfg-v">${v}</span>` : ''}${icon(abierto ? 'chevron-down' : 'chevron-right')}</button>`;
  }
  function balancePrimada(p, ui, enviar) {
    const sel = S();
    const inf = sel.informePrincipal(p);
    const completa = !inf.incompleta;
    const breB = llaveDe(p);
    const abiertos = (ui && ui.recibos) || new Set();

    // ══ ORDEN ESTABLE (revisión de estabilidad táctil, sep 2026): UNA sola lista por TOTAL descendente —criterio
    // que NO depende de si pagó—. Agrupar por estado de pago hacía MIGRAR a la persona al chulearla: tres toques
    // en el mismo punto marcaron a TRES personas distintas. Pagar solo cambia la tinta. ══
    const orden = (ui && ui.balOrden && ui.balOrden.id === p.id) ? ui.balOrden.pids : ordenBalance(p);
    // Terminada, la lista es la de TODOS los asistentes: quien no debía nada va al final, así la cifra de la línea cuadra con lo que abre.
    const fin = terminada(p, ui, inf), sitio = x => { const i = orden.indexOf(x.a.personaId); return i < 0 ? orden.length : i; };
    const filas = (completa ? (p.asistencias || []) : [])
      .map(a => ({ a, total: sel.totalAsistencia(p, a), anf: sel.esPrincipal(p, a) }))
      .filter(x => fin || orden.includes(x.a.personaId))
      .sort((x, y) => sitio(x) - sitio(y));
    const terceros = filas.filter(x => !x.anf && x.total > 0);
    const pagaron = terceros.filter(x => x.a.pagado).length;

    let cobro = '';
    if (!completa) {
      cobro = `<div class="bal-vacio">Asigná un anfitrión para el cobro</div>${enviar || ''}`;
    } else if (!filas.length) {
      cobro = `<div class="bal-vacio">Todavía no hay nada que cobrar</div>`;
    } else {
      const ent = sel.entregaDe(p);
      const debe = inf.saldoPendiente > 0, hueco = !!(ui && ui.pagoReciente) && terceros.length > 0;   // solo tras marcar acá; al volver a entrar ya no hace falta
      const fiesta = enFiesta(p), van = p.asistencias.length;
      const head = `<div class="bal-hero${terceros.length ? '' : ' solo'}">
          ${fiesta && (debe || !terceros.length)
            ? `<div class="bal-label">La cuenta va en<span>${pagaron ? `${pagaron} ya ${pagaron === 1 ? 'pagó' : 'pagaron'}` : `${van} ${van === 1 ? 'persona' : 'personas'}`}</span></div><div class="bal-amount">${$peso(inf.recaudadoTeorico)}</div>`
            : debe
            ? `<div class="bal-label">Por cobrar<span>${pagaron} de ${terceros.length} ya ${pagaron === 1 ? 'pagó' : 'pagaron'}</span></div><div class="bal-amount por-cobrar">${$peso(inf.saldoPendiente)}</div>`
            : `<div class="bal-cobro-ok">${icon('check')}Todo cobrado</div>`}
          ${ent ? entregaFila(ent, inf) : ''}
        </div>`;
      // Al cobrar al último la llave deja de verse, pero su alto se RESERVA: si no, la lista subía y el dedo quedaba
      // sobre otra persona (pasaba en la cerrada, sin scroll para compensar).
      const breBLine = (breB && (debe || hueco))
        ? `<div class="bal-breb${debe ? '' : ' hueco'}"${debe ? '' : ' aria-hidden="true"'}>Bre-B <span class="breb-val">${e(breB)}</span>${copiarLlave(breB)}</div>` : '';
      // Dos controles por fila, sin anidar: el NOMBRE abre el recibo; el CÍRCULO marca el pago. El anfitrión está
      // auto-saldado → columna vacía, para que los montos no se descuadren.
      const lista = filas.map(({ a, total, anf }) => {
        const pid = a.personaId, nom = e(nombrePersona(pid));
        const saldada = anf || !!a.pagado, abierto = abiertos.has(pid);
        const pay = (anf || !(total > 0))
          ? '<span class="asis-pay-sp" aria-hidden="true"></span>'
          : `<button class="asis-pay bal-pay ${a.pagado ? 'on' : ''}" data-act="toggle-pagado" data-pid="${e(pid)}" data-estado="${a.pagado ? 'ya' : 'debe'}" aria-pressed="${a.pagado ? 'true' : 'false'}" aria-label="${nom}: ${a.pagado ? 'pagado, tocar para deshacer' : 'marcar como pagado'}"><span class="circ">${a.pagado ? icon('check', 'sm') : ''}</span></button>`;
        return `<div class="bal-persona">
          <div class="bal-linea"><button class="bal-row${saldada ? ' saldada' : ''}" data-act="toggle-recibo" data-pid="${e(pid)}" aria-expanded="${abierto ? 'true' : 'false'}"><span>${nom}${anf ? ' <span class="bal-rep-anf">Anfitrión</span>' : ''}${a.pagado && a.aviso && !anf ? `<span class="bal-aviso">Avisó que pagó · ${e(Util.diaMes(a.aviso))}</span>` : ''}</span><b class="${saldada ? 'pagado' : 'pend'}">${$peso(total)}</b></button>${pay}</div>
          ${abierto ? desgloseHTML(p, a, 'bal-row', 'bal-desglose') : ''}
        </div>`;
      }).join('');
      if (fin) {
        const ab = !!(ui && ui.pagosOpen), mio = fuiYo(p, ui), cu = !!(ui && ui.cuentaAnfOpen);
        return `${mio ? cierreMio(p, mio, enviar) : cuentaCierre(p, ui, enviar)}<div class="cierre-mas">${mio && ui.admin ? lineaPlegada('toggle-cuenta-anf', cu, 'Cuenta de ' + e(nombrePersona(p.organizadorPrincipalId)), '') + (cu ? cuentaCierre(p, ui) : '') : ''}${lineaPlegada('toggle-pagos', ab, `Asistentes ${p.asistencias.length}`, 'Todos pagaron')}${ab ? `<div class="bal-lista">${lista}</div>` : ''}${gananciaReparto(p, ui, inf)}</div>`;
      } else cobro = `${head}${enviar || ''}${breBLine}
        ${fiesta ? '' : `<div class="bal-lista">${lista}</div>`}`;   // en la fiesta esa gente y esos montos ya están arriba; quien paga antes de irse, desde su nombre
    }
    const as = asisAbierto(p, ui);
    const gente = esCobro(p) ? `<button class="bal-gan" data-act="toggle-asis-panel" aria-expanded="${as ? 'true' : 'false'}"><span class="bal-gan-id"><span class="bal-gan-t">Asistentes</span></span>
        <span class="cfg-v">${p.asistencias.length}</span><span class="acc-caret${as ? ' open' : ''}">${icon('chevron-down')}</span></button>${as ? asisCuerpo(p, ui) : ''}` : '';
    return `<div class="bal-cuerpo">${cobro}${gananciaReparto(p, ui, inf)}${gente}</div>`;
  }

  // "Ganancia y reparto": lo del Tesorero, en UNA línea que se despliega. Default: abierta solo si la primada ya
  // está cerrada y cobrada (ahí el cobro terminó y lo que queda es entregar).
  function gananciaAbierta(p, ui, inf) {
    if (ui && ui.gananciaOpen != null) return !!ui.gananciaOpen;
    return p.estado === 'cerrada' && !inf.incompleta && !(inf.saldoPendiente > 0) && !terminada(p, ui, inf);
  }
  function gananciaReparto(p, ui, inf) {
    const sel = S();
    const ahorr = sel.asistenciasAhorradoras(p);
    const pi = sel.parteIgual(p), sob = sel.sobranteFondo(p);
    const prinId = p.organizadorPrincipalId, fin = terminada(p, ui, inf);   // terminada: cuánto recibe cada uno ya lo dice su línea, y el reembolso, la cuenta de arriba
    const abierto = gananciaAbierta(p, ui, inf);
    let det = '';
    if (abierto) {
      // A quiénes se distribuye: solo nombres (el monto ya está en la línea). Anfitrión primero, luego por nombre.
      const nombres = ahorr.slice().sort((a, b) =>
        (sel.esPrincipal(p, b) ? 1 : 0) - (sel.esPrincipal(p, a) ? 1 : 0)
        || nombrePersona(a.personaId).localeCompare(nombrePersona(b.personaId)))
        .map((a, i, t) => `<span>${e(nombrePersona(a.personaId))}${i < t.length - 1 ? ',' : ''}</span>`).join(' ');   // seguidos; un nombre nunca se parte
      det = `<div class="bal-gan-det${fin ? ' al-ras' : ''}">
          <div class="bal-group">
            <div class="bal-row"><span>Cover</span><b>${$peso(sel.coverCobrado(p))}</b></div>
            <div class="bal-row"><span>Margen</span><b>${$peso(sel.margenTotal(p))}</b></div>
            ${!inf.incompleta && !fin ? `<div class="bal-row"><span>Reembolso a ${e(nombrePersona(prinId))}</span><b>${$peso(sel.costoNetoTotal(p))}</b></div>` : ''}
            ${sob > 0 ? `<div class="bal-row"><span>Sobrante al fondo</span><b>${$peso(sob)}</b></div>` : ''}
          </div>
          ${nombres ? `<div class="bal-label">Reciben${fin ? '' : ` ${$peso(pi)} cada uno`}</div><div class="bal-rep-list">${nombres}</div>` : fin ? '' : '<div class="bal-label">Sin ahorradores aún</div>'}
        </div>`;
    }
    if (fin) return lineaPlegada('toggle-ganancia', abierto, 'Reparto', !ahorr.length ? 'Sin ahorradores' : fuiYo(p, ui) ? '' : `${$peso(pi)} cada uno`) + det;
    return `<button class="bal-gan" data-act="toggle-ganancia" aria-expanded="${abierto ? 'true' : 'false'}">
        <span class="bal-gan-id"><span class="bal-gan-t">Ganancia y reparto</span></span>
        <b class="bal-gan-v">${$peso(sel.ganancia(p))}</b><span class="acc-caret${abierto ? ' open' : ''}">${icon('chevron-down')}</span></button>${det}`;
  }

  /* ============================================================
     PANTALLAS de Ajustes globales: Personas (directorio) y Ajustes
     ============================================================ */
  // Fila liviana de persona (DESIGN.md §2.9): dos líneas, expandible inline para editar.
  // Cerrada: línea 1 = nombre + rol (etiqueta tenue, igual que la fila de asistente);
  //          línea 2 tenue = nº de primadas. Abierta: edición en contexto (nombre, rol, Bre-B).
  // Su historia se conserva al cambiar de estado (INVARIANTE #1).
  // Directorio PERSONAS = LISTA COMPACTA agrupada (Ahorradores / Invitados), una línea por persona
  // (nombre + nº de primadas + chevron de drill-in). Tap → EDITAR ENFOCADO (personaEditView): la lista
  // queda escaneable y editar es un detalle de una sola persona, no un muro de acordeones inline.
  // Sección COLAPSABLE de Ajustes (acordeón con caret (v)). key = clave en ui.ajustesSec (Set de abiertas);
  // colapsadas por defecto → la primera pantalla queda corta y "Agregar persona" cae a la mano.
  function ajustesSecAbierta(ui, key) { return !!(ui && ui.ajustesSec && ui.ajustesSec.has && ui.ajustesSec.has(key)); }
  function accAjustes(key, titulo, meta, abierto, body) {
    return `<div class="aj-acc">
      <button class="aj-acc-head" data-act="toggle-ajustes-sec" data-sec="${key}" aria-expanded="${abierto ? 'true' : 'false'}">
        <span class="aj-acc-title">${titulo}</span>${meta ? `<span class="aj-acc-meta">${meta}</span>` : ''}<span class="acc-caret ${abierto ? 'open' : ''}">${icon('chevron-down')}</span>
      </button>
      ${abierto ? `<div class="aj-acc-body">${body}</div>` : ''}
    </div>`;
  }

  function personasBody(state, ui) {
    if (ui && ui.editPersonaId) {
      const per = S().persona(ui.editPersonaId);
      if (per) return personaEditView(per, ui);
    }
    const personas = S().personasOrdenadas();
    // Ahorradores / Invitados como ACORDEONES (v): colapsados por defecto → no llenan la pantalla.
    const grupo = (estado, titulo) => {
      const filas = personas.filter(p => estado === 'oculta' ? p.oculta : !p.oculta && p.estado === estado);
      const body = filas.length
        ? `<div class="persona-list">${filas.map(p => personaFilaCompacta(p, ui)).join('')}</div>`
        : '<div class="empty-soft">Ninguno todavía</div>';
      return accAjustes('per-' + estado, titulo, String(filas.length), ajustesSecAbierta(ui, 'per-' + estado), body);
    };
    const lista = `${grupo('ahorrador', 'Ahorradores')}${grupo('invitado', 'Invitados')}${personas.some(p => p.oculta) ? grupo('oculta', 'Ya no participan') : ''}`;
    const nueva = ui && ui.nuevaPersona;
    const alta = nueva
      ? `<div class="prow-new">
          <input class="ti" id="np-nombre" placeholder="Nombre" maxlength="40" autocapitalize="words" enterkeyhint="done" value="${e(ui.npNombre || '')}">
          ${estadoChips('set-np-estado', ui.npEstado || 'ahorrador')}
          <button class="mini" data-act="add-persona">${icon('plus-circle')}Agregar</button>
        </div>`
      : `<button class="add-link al-ras" data-act="open-nueva-persona">${icon('plus-circle')}Agregar persona</button>`;
    return `${lista}<div class="prow-foot">${alta}</div>`;
  }
  const porConfirmar = (per, ui) => !!(ui && ui.correos && ui.correos[per.id] && ui.correosOk && ui.correosOk[per.id] === false);
  // Fila compacta de persona (drill-in): nombre + nº primadas; tap = editar enfocado.
  function personaFilaCompacta(per, ui) {
    const ap = S().aparicionesDe(per.id);
    const meta = porConfirmar(per, ui) ? 'Falta confirmar su correo' : ap ? (ap + ' primada' + (ap > 1 ? 's' : '')) : 'Sin primadas';
    return `<button class="persona-fila" data-act="editar-persona" data-pid="${e(per.id)}">
      <span class="persona-fila-id"><b>${e(per.nombre)}</b> <span class="persona-fila-meta">${meta}</span></span>
      <span class="persona-fila-caret">${icon('chevron-right')}</span>
    </button>`;
  }
  // EDICIÓN ENFOCADA de UNA persona (drill-in dentro del tab Personas): back + nombre + estado + Bre-B.
  // Conserva TODO lo ajustable; solo cambia la presentación (detalle, no acordeón en una lista gigante).
  function personaEditView(per, ui) {
    return `<div class="persona-edit">
        <label class="fld"><span>Nombre</span>
          <input class="ti" data-ch="rename-persona" data-pid="${e(per.id)}" value="${e(per.nombre)}" maxlength="40" autocapitalize="words" aria-label="Nombre"></label>
        ${estadoChips('set-estado-persona', per.estado, per.id)}
        <label class="fld"><span>Llave Bre-B</span>
          <input class="ti breb" data-ch="breb-persona" data-pid="${e(per.id)}" value="${per.breB ? e(per.breB) : ''}" placeholder="Sin llave" aria-label="Llave Bre-B"></label>
        ${ui && ui.correos && ui.correos[per.id] ? `<div class="fld"><span>Entra con</span><div class="pf-f"><span class="pf-c">${e(ui.correos[per.id])}</span><button class="mini" data-act="soltar-persona" data-pid="${e(per.id)}">No es suyo</button></div>${porConfirmar(per, ui) ? `<button class="btn" data-act="confirmar-persona" data-pid="${e(per.id)}">Sí, es su correo</button>` : ''}</div>` : ''}
        <button class="menu-item cfg-noorg quieta" data-act="ocultar-persona" data-pid="${e(per.id)}">${per.oculta ? 'Vuelve a participar' : 'Ya no participa'}</button>
      </div>`;
  }

  // El título de la hoja es su nombre: al cambiarlo en el campo, cambia ahí mismo (el campo guarda sin redibujar).
  function tituloPersona(nombre) { const t = document.querySelector('#overlay .sheet-title'); if (t && String(nombre).trim()) t.textContent = String(nombre).trim(); }

  // Sheet a pantalla completa con seg-nav Personas | Ajustes.
  /* ============================================================
     WIZARD "Nueva primada" — 3 pasos sobre la app (estado efímero en ui.wizard)
     ui.wizard = { paso, principalId, coorg:[ids], productos:[...], fecha, mesContable }
     1) organizadores (principal ahorrador + co-organizadores) · 2) productos del evento · 3) fecha + mes
     ============================================================ */
  // Todos los nombres a la vista. El PRIMERO que se toca es el anfitrión (recibe los pagos); los demás organizan con él.
  function wizardPaso1(state, w) {
    const gente = S().personasVigentes(), org = [w.principalId].concat(w.coorg).filter(Boolean), anf = S().persona(w.principalId);
    const chips = gente.map(p => { const on = org.includes(p.id); return `<button class="chip${on ? ' on' : ''}" data-act="wz-org" data-pid="${e(p.id)}" aria-pressed="${on}">${e(p.nombre)}</button>`; }).join('');
    // ATAJO "Como {la anterior}": casi toda primada repite la gente y los productos de la última.
    const ant = S().primadaAnterior();
    const como = ant && (ant.productos || []).length ? `<button class="wz-como" data-act="wz-como">
        <span class="wz-prod-id"><span class="wz-prod-n">Igual que ${e(primadaDe(ant, true))}</span></span>${icon('chevron-right', 'sm')}</button>` : '';
    return `<div class="wz-step">
      ${como}
      <div class="muted small wz-hint" aria-live="polite">${anf ? `${e(anf.nombre)} recibe los pagos` : 'Tocá primero a quien recibe los pagos'}</div>
      ${chips ? `<div class="chips wz-chips wz-gente">${chips}</div>` : '<div class="muted small">Todavía no hay personas. <button class="link-inline" data-act="open-personas">Agregar en Personas</button></div>'}
    </div>`;
  }

  // Cada producto es UNA línea: nombre y a cómo se vende (y el aviso, si no deja ganancia). Al tocarla se abren sus campos, de a una (`abierto`).
  function wizardPaso2(state, w) {
    const filas = w.productos.map((prod, i) => {
      const nom = (prod.nombre || '').trim(), venta = Util.precio(prod.precioVenta) || 0, m = venta - (Util.precio(prod.costoNeto) || 0);
      const cab = nom ? `<button class="wz-prod" data-act="wz-prod-abrir" data-i="${i}" aria-expanded="${!!prod.abierto}">
          <span class="wz-prod-id"><span class="wz-prod-n">${e(prod.emoji)} ${e(nom)}</span>${prod.abierto ? '' : `${m <= 0 ? `<span class="wz-prod-m mar0">${dejaTxt(m)}</span>` : ''}`}</span>
          ${prod.abierto ? '' : `<span class="wz-prod-v">${$peso(venta)}</span>`}<span class="acc-caret${prod.abierto ? ' open' : ''}">${icon('chevron-down')}</span></button>` : '';
      if (!prod.abierto && nom) return `<div class="wz-prodrow">${cab}</div>`;
      return `<div class="wz-prodrow">${cab}
      ${prodIdInput(prod.emoji, prod.nombre, `data-wz="emoji" data-i="${i}"`, `data-wz="nombre" data-i="${i}"`, !!prod.emojiManual)}
      ${nombreProp(prod.nombre)}
      <div class="wz-prodrow-bot">
        <label class="prodrow-f"><span>Costo</span><input class="ti num" type="text" data-plata autocomplete="off" inputmode="numeric" value="${$peso(prod.costoNeto)}" data-wz="costoNeto" data-i="${i}"></label>
        <label class="prodrow-f"><span>Venta</span><input class="ti num" type="text" data-plata autocomplete="off" inputmode="numeric" value="${$peso(prod.precioVenta)}" data-wz="precioVenta" data-i="${i}"></label>
        ${margenCorta(prod.costoNeto, prod.precioVenta)}
        <button class="xmini" data-act="wz-prod-remove" data-i="${i}" aria-label="Quitar">${icon('trash-2', 'sm')}</button>
      </div>
      ${precioPrevio(prod.precioDe)}
    </div>`; }).join('');
    return `<div class="wz-step">
      ${vendidosChips(S().vendidos([], 8), w.productos.map(x => x.nombre).filter(Boolean), true)}
      <div class="prodlist wz-prods-l">${filas}</div>
      <button class="add-link al-ras" data-act="wz-prod-add">${icon('plus-circle')}Otro producto</button>
    </div>`;
  }

  // CALENDARIO al crear: el mes que se ve es el de la primada; el día es opcional (tocar el elegido lo quita). Siempre seis
  // renglones, para que las flechas no se corran bajo el dedo al pasar de mes.
  function calendario(w) {
    const mes = String(w.mesContable).slice(0, 7), [y, m] = mes.split('-').map(Number), n = new Date(y, m, 0).getDate(), hueco = (new Date(y, m - 1, 1).getDay() + 6) % 7, hoy = Util.diaDeFiesta();
    const dias = Array.from({ length: n }, (_, k) => { const f = mes + '-' + String(k + 1).padStart(2, '0'), on = f === w.fecha;
      return `<button class="cal-d${on ? ' on' : ''}${f === hoy ? ' hoy' : ''}"${k ? '' : ` style="grid-column-start:${hueco + 1}"`} data-act="wz-dia" data-id="${f}" aria-pressed="${on}" aria-label="${e(largo(f))}"><span>${k + 1}</span></button>`; }).join('');
    return `<div class="cal" id="wz-cal">
      <div class="cal-top"><span class="cal-mes" aria-live="polite">${e(Util.monthYear(mes))} <span class="cal-dia">${w.fecha ? e(largo(w.fecha).split(' de ')[0].toLowerCase()) : 'sin día'}</span></span>
        <button class="cal-f" data-act="wz-mes" data-id="-1" aria-label="Mes anterior">${icon('chevron-left')}</button><button class="cal-f" data-act="wz-mes" data-id="1" aria-label="Mes siguiente">${icon('chevron-right')}</button></div>
      <div class="cal-g cal-s" aria-hidden="true">${['L', 'M', 'M', 'J', 'V', 'S', 'D'].map(x => `<span>${x}</span>`).join('')}</div>
      <div class="cal-g cal-dias">${dias}</div></div>`;
  }
  function largo(f) { return cap(new Date(f + 'T12:00:00').toLocaleDateString((root.CONFIG || {}).locale || 'es-CO', { weekday: 'long', day: 'numeric', month: 'long' }).replace(',', '')); }

  // "Como {la anterior}" en UNA pantalla: anfitrión (cambia cada mes), asistentes de la anterior ya
  // marcados (tocar quita), productos con sus precios (resumen) y fecha. Crear sale de aquí mismo.
  function wizardRevisar(state, w) {
    const anf = S().persona(w.principalId);
    const chips = (w.candidatos || []).filter(id => id !== w.principalId && S().persona(id)).sort((a, b) => porNombre({ personaId: a }, { personaId: b })).map(id => {
      const on = w.invitar.indexOf(id) >= 0;
      return `<button class="chip${on ? ' on' : ''}" data-act="wz-toggle-inv" data-pid="${e(id)}" aria-pressed="${on}">${e(S().persona(id).nombre)}</button>`;
    }).join('');
    const viene = S().porVenir({ fecha: w.fecha, mesContable: w.mesContable });
    const sinGan = w.productos.filter(x => (Number(x.precioVenta) || 0) <= (Number(x.costoNeto) || 0)).map(x => x.nombre);
    const prods = w.productos.map(x => `${x.emoji ? e(x.emoji) + ' ' : ''}${e(x.nombre)}`).join(' · ');
    return `<div class="wz-step">
      <button class="cfg-fila wz-anf" data-act="wz-elegir"><span class="cfg-id"><span class="cfg-t">Anfitrión</span></span><span class="cfg-v">${anf ? e(anf.nombre) : 'Elegir'}</span>${icon('chevron-right')}</button>
      ${calendario(w)}
      ${viene || !chips ? '' : `<div class="wz-van"><div class="wz-van-t"><span class="sub">Asistentes</span><span class="muted small">Tocá a quien no viene</span></div><div class="chips wz-chips wz-gente">${chips}</div></div>`}
      <div class="small wz-prods">${prods}</div>
      ${sinGan.length ? `<div class="small mar0">${e(sinGan.join(', '))}: no ${sinGan.length === 1 ? 'deja' : 'dejan'} ganancia</div>` : ''}
      <div class="muted small">Con los mismos precios.${viene ? ' A los demás se les pregunta si van.' : ''}</div>
    </div>`;
  }

  function wizardSheet(state, ui) {
    const w = ui.wizard;
    // El anfitrión de "Igual que" se elige con los nombres de siempre; tocar uno vuelve.
    if (w.paso === 'rev' && w.eligiendo) {
      return `<div class="sheet full wz">
        <div class="sheet-head">${volverBtn('data-act="wz-atras"', 'la primada')}<div class="sheet-title">Anfitrión</div>
          <button class="gear" data-act="wz-cancelar" aria-label="Cerrar">${icon('x')}</button></div>
        <div class="sheet-body"><div class="muted small">Recibe los pagos</div><div class="chips wz-chips wz-gente">${S().personasVigentes().map(p => `<button class="chip${p.id === w.principalId ? ' on' : ''}" data-act="wz-anfitrion" data-pid="${e(p.id)}" aria-pressed="${p.id === w.principalId}">${e(p.nombre)}</button>`).join('')}</div></div>
      </div>`;
    }
    if (w.paso === 'rev') {
      const ant = S().primadaAnterior();
      return `<div class="sheet full wz">
        <div class="sheet-head">${volverBtn('data-act="wz-atras"', 'Nueva primada')}<div class="sheet-title">${ant ? 'Igual que ' + e(primadaDe(ant, true)) : 'Nueva primada'}</div>
          <button class="gear" data-act="wz-cancelar" aria-label="Cerrar">${icon('x')}</button></div>
        <div class="sheet-body">${wizardRevisar(state, w)}</div>
        <div class="wz-nav"><button class="btn" data-act="wz-crear">Crear</button></div>
      </div>`;
    }
    const titulos = ['¿Quién organiza?', '¿Qué se vende?', '¿Cuándo es?'];
    const cuerpo = w.paso === 1 ? wizardPaso1(state, w) : (w.paso === 2 ? wizardPaso2(state, w) : `<div class="wz-step">${calendario(w)}</div>`);
    const adelante = w.paso < 3
      ? `<button class="btn" data-act="wz-siguiente">Siguiente</button>`
      : `<button class="btn" data-act="wz-crear">Crear</button>`;
    return `<div class="sheet full wz${w.paso === 2 ? ' alto' : ''}">
      <div class="sheet-head">
        ${w.paso > 1 ? volverBtn('data-act="wz-atras"', 'paso anterior').replace('Volver a', 'Volver al') : ''}<div class="sheet-title">${titulos[w.paso - 1]}</div>
        <button class="gear" data-act="wz-cancelar" aria-label="Cerrar">${icon('x')}</button>
      </div>
      <div class="wz-barra" role="img" aria-label="Nueva primada, paso ${w.paso} de 3">${[1, 2, 3].map(n => `<i${n <= w.paso ? ' class="on"' : ''}></i>`).join('')}</div>
      <div class="sheet-body">${cuerpo}</div>
      <div class="wz-nav">${adelante}</div>
    </div>`;
  }

  // GEAR GLOBAL = ÚNICA configuración, CUATRO tabs con alcances SEPARADOS (cada uno UNA intención):
  //   Primada (config del evento activo: Asistentes/Productos) · Calendario (todas las primadas: crear/
  //   eliminar/reabrir) · Personas (directorio) · Ajustes (globales). Antes "Primadas" mezclaba config +
  //   calendario en un scroll → mala IA; ahora son tabs distintos. seg-nav full-width (`.cols4`) para 4 tabs.
  // PERFIL (26 dic 2026) = la única puerta a lo propio y a lo del grupo, desde tus iniciales. Reemplaza Ajustes y el botón de salir.
  // "La Primada" (personas, cover) solo para quien puede editarlo. Una cosa por pantalla: `ui.perfilSec` 'personas' | 'cover' | 'llave'.
  // El sello del deploy (20261228-063616-hash) dicho como fecha: sirve igual para saber qué versión corre en el celular.
  function versionLegible(b) {
    const m = /^(\d{4})(\d\d)(\d\d)-(\d\d)(\d\d)/.exec(b);
    return m ? `del ${Util.diaMes(`${m[1]}-${m[2]}-${m[3]}`)}, ${+m[4] % 12 || 12}:${m[5]} ${+m[4] < 12 ? 'a. m.' : 'p. m.'}` : b;
  }
  function ajustesSheet(state, ui) {
    ui = ui || {};
    const hoja = (t, cuerpo, atras) => `<div class="sheet full"><div class="sheet-head">${atras || ''}<div class="sheet-title">${t}</div>
        <button class="gear" data-act="close-overlay" aria-label="Cerrar">${icon('x')}</button></div><div class="sheet-body">${cuerpo}</div></div>`;
    const volver = volverBtn('data-act="perfil-sec" data-sec=""', 'Perfil');
    const c = state.settings.cover, per = yoId(ui) && S().persona(yoId(ui)), sec = ui.perfilSec;
    if (ui.editor && ui.editPersonaId && S().persona(ui.editPersonaId)) return hoja(e(S().persona(ui.editPersonaId).nombre), personaEditView(S().persona(ui.editPersonaId), ui), volverBtn('data-act="cerrar-persona-edit"', 'Personas'));
    if (sec === 'personas' && ui.editor) return hoja('Personas', personasBody(state, ui), volver);
    if (sec === 'cover' && ui.editor) return hoja('Cover', `<div class="grid2">
        <label class="fld"><span>Ahorrador</span>
          <input class="ti" type="text" data-plata autocomplete="off" inputmode="numeric" data-ch="cover-ahorrador" value="${$peso(c.ahorrador)}"></label>
        <label class="fld"><span>Invitado</span>
          <input class="ti" type="text" data-plata autocomplete="off" inputmode="numeric" data-ch="cover-invitado" value="${$peso(c.invitado)}"></label>
      </div>`, volver);
    if (sec === 'llave' && per) return hoja('Tu llave Bre-B', `<label class="fld"><span>Para recibir los pagos cuando organizás</span>
          <input class="ti breb" data-ch="breb-persona" data-pid="${e(per.id)}" value="${e(per.breB || '')}" placeholder="@tullave" aria-label="Tu llave Bre-B" autocapitalize="none" autocomplete="off" spellcheck="false"></label>`, volver);
    const fila = (s2, t, v) => `<button class="pf-f" data-act="perfil-sec" data-sec="${s2}"><span>${t}</span><span class="pf-v">${v}${icon('chevron-right', 'sm')}</span></button>`;
    const sw = (act, t, on) => `<button class="pf-f" role="switch" data-act="${act}" aria-checked="${on ? 'true' : 'false'}"><span>${t}</span><span class="pf-sw" aria-hidden="true"></span></button>`;
    const build = (typeof document !== 'undefined' && (document.querySelector('meta[name="build"]') || {}).content) || '—';
    const cab = `${!per && state.personas.length && !ui.yoEspera ? `<button class="pf-f" data-act="open-yo"><span>Elegir mi nombre</span>${icon('chevron-right', 'sm')}</button>` : ''}`;
    // Avisos: solo en la app instalada que ya sabe avisar. "Borrar mi cuenta" es obligatorio para Apple (5.1.1(v)).
    return hoja(per ? e(per.nombre) : 'Perfil', `${cab}
      ${per ? fila('llave', 'Llave Bre-B', per.breB ? `<span>${e(per.breB)}</span>` : '<span>Ponerla</span>') : ''}
      ${ui.avisos && per ? sw('toggle-avisos', 'Avisos', ui.avisos === 'si') : ''}
      ${ui.letra ? sw('toggle-letra', 'Letra más grande', ui.letra === 'grande') : ''}
      ${ui.editor ? `<div class="pf-s">La Primada</div>${fila('personas', 'Personas', `<span>${state.personas.filter(x => !x.oculta).length}</span>`)}${fila('cover', 'Cover', `<span>${$peso(c.ahorrador)} · ${$peso(c.invitado)}</span>`)}` : ''}
      ${ui.sesion ? `<div class="pf-salida"><button class="pf-f pf-salir" data-act="cerrar-sesion">Cerrar sesión</button>${ui.miEmail ? `<span class="pf-c">${e(ui.miEmail)}</span>` : ''}</div>` : ''}
      <div class="pf-pie"><a href="privacy.html" target="_blank" rel="noopener">Privacidad</a>${ui.sesion ? '<button data-act="borrar-mi-cuenta">Borrar mi cuenta</button>' : ''}<span class="pf-ver">Versión ${e(versionLegible(build))}</span></div>`);
  }
  // (LEGADO ELIMINADO) `primadaAdminFila` (Reabrir/Eliminar en la lista del gear › Calendario) se quitó:
  // Cerrar y Reabrir viven al pie del Balance; Eliminar, en Configurar › Nombre y fecha (solo admins).

  /* ============================================================
     RENDER raíz: (state, ui) → DOM
     ------------------------------------------------------------
     Re-render completo de la sección (deliberado). Para que escribir
     sea fluido, las ediciones de texto persisten SIN disparar render
     (Store.commitQuiet): así no se reconstruye el campo en plena
     edición ni se pelea con el foco. Los cambios estructurales
     (consumos, roles, abonos, navegación) sí re-renderizan.
     ============================================================ */
  const LISTA_PER = 'ajustes:personas:'; let scrollPer = 0;
  let lastOverlayKey = null;   // overlay del último render (para preservar el scroll del .sheet entre re-renders)
  let bajoPregunta = { k: null, y: 0 };   // la hoja que quedó debajo de una pregunta: vuelve donde estaba
  // ¿Alguien está llenando la hoja abierta? (campo con foco, o algo escrito sin guardar)
  function hojaEnUso() {
    const f = document.activeElement;
    if (f && els.overlay.contains(f) && /^(INPUT|SELECT|TEXTAREA)$/.test(f.tagName)) return true;
    return Array.from(els.overlay.querySelectorAll('input, textarea')).some(i => i.value !== i.defaultValue);
  }
  /* ---------- MOVIMIENTO (dic 2026) ----------
     Una primada entra desde la derecha y se va por ahí; las hojas suben y bajan. Todo con element.animate: no deja clases ni
     `transform` puestos (romperían la fila pegada). Lo que sale es una COPIA sin ids ni acciones: la pantalla nueva ya está
     lista debajo. Mientras algo se mueve no recibe toques (`pointerEvents` va en el cuadro y se quita solo). */
  const CURVA = 'cubic-bezier(.32,.72,0,1)', ENTRA = 300, SUBE = 280, BAJA = 220, FONDO = a => `rgba(0,0,0,${a})`;
  const seMueve = () => !!(els.screen.animate && !(root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches) && document.visibilityState !== 'hidden');
  const ahora = () => (root.performance ? performance.now() : Date.now());
  let subeDesde = -1e9;
  const subiendo = () => Math.max(0, SUBE - (ahora() - subeDesde));   // ms que le faltan a la hoja que está subiendo
  function copia(nodo) {
    const c = nodo.cloneNode(true);
    [c].concat(Array.from(c.querySelectorAll('*'))).forEach(n => { ['id', 'data-act', 'data-ch', 'href', 'aria-modal', 'role'].forEach(a => n.removeAttribute(a)); });
    c.setAttribute('aria-hidden', 'true'); c.inert = true; c.classList.add('copia');
    return c;
  }
  const capaDe = o => { const c = copia(o); c.className = 'capa copia'; return c; };
  const bajada = sh => { const m = /matrix\(([^)]+)\)/.exec(getComputedStyle(sh).transform); return m ? parseFloat(m[1].split(',')[5]) || 0 : 0; };
  function deslizar(sc, vieja, y, atras) {
    const r = sc.getBoundingClientRect();
    Object.assign(vieja.style, { position: 'fixed', top: r.top + 'px', left: r.left + 'px', width: r.width + 'px', height: r.height + 'px', background: 'var(--paper)', zIndex: atras ? 3 : 1 });
    sc.parentNode.appendChild(vieja); vieja.scrollTop = y;
    const o = { duration: ENTRA, easing: CURVA }, der = 'translateX(100%)', izq = 'translateX(-24%)', q = 'none';
    sc.animate([{ transform: atras ? izq : der, pointerEvents: q, position: 'relative', zIndex: 2, background: 'var(--paper)' }, { transform: 'none', pointerEvents: q, position: 'relative', zIndex: 2, background: 'var(--paper)' }], o);
    const a = vieja.animate([{ transform: 'none' }, { transform: atras ? der : izq }], Object.assign({ fill: 'forwards' }, o));
    a.onfinish = a.oncancel = () => vieja.remove(); setTimeout(() => vieja.remove(), ENTRA + 200);
  }
  function subirHoja() {
    const sh = els.overlay.querySelector('.sheet'), falta = subiendo(); if (!sh || falta <= 0) return;
    const o = { duration: SUBE, easing: CURVA };
    [sh.animate([{ transform: 'translateY(100%)', pointerEvents: 'none' }, { transform: 'none', pointerEvents: 'none' }], o),
      els.overlay.animate([{ backgroundColor: FONDO(0) }, { backgroundColor: FONDO(.55) }], o)].forEach(a => { a.currentTime = SUBE - falta; });
  }
  // `capa` = copia de la hoja que se va; `y` = cuánto la habían bajado ya con el dedo.
  function bajarHoja(capa, y, scroll) {
    const sh = capa.querySelector('.sheet'); document.body.appendChild(capa); sh.style.transform = ''; sh.scrollTop = scroll;
    const o = { duration: BAJA, easing: 'cubic-bezier(.4,0,.8,.6)', fill: 'forwards' };
    const a = sh.animate([{ transform: `translateY(${y}px)` }, { transform: 'translateY(105%)' }], o);
    capa.animate([{ backgroundColor: FONDO(.55 * Math.max(.2, 1 - y / 600)) }, { backgroundColor: FONDO(0) }], o);
    a.onfinish = a.oncancel = () => capa.remove(); setTimeout(() => capa.remove(), BAJA + 200);
  }
  // Con el dedo: la hoja lo sigue y el fondo se aclara. Soltar sin llegar la devuelve.
  function arrastrar(y) {
    const sh = els.overlay.querySelector('.sheet'); if (!sh) return;
    sh.style.transform = y > 0 ? `translateY(${y}px)` : ''; els.overlay.style.backgroundColor = y > 0 ? FONDO(.55 * Math.max(.2, 1 - y / 600)) : '';
  }
  function devolverHoja() {
    const sh = els.overlay.querySelector('.sheet'), y = sh ? bajada(sh) : 0; arrastrar(0);
    if (sh && y && seMueve()) sh.animate([{ transform: `translateY(${y}px)` }, { transform: 'none' }], { duration: 200, easing: CURVA });
  }

  const NIVEL = { home: 0, primadas: 1, detalle: 2 };
  // En el asistente se desliza el cuerpo (los botones quedan fijos abajo); en las demás, la hoja entera.
  const rueda = () => els.overlay.querySelector('.sheet.wz .sheet-body') || els.overlay.querySelector('.sheet');
  let lastVista = null; const scrollDe = {};
  // opts.remoto: el cambio vino de otro celular → si la hoja está en uso no se redibuja (borraba lo que escribías).
  function render(state, ui, opts) {
    ui = ui || { view: 'home', overlay: null, activaPid: null, editPersonaId: null };

    // IA LISTA→DETALLE (estilo Tricount): `ui.view` ∈ {'home','primadas','detalle'}.
    //  · HOME = saludo, la tarjeta grande y las fichas. · PRIMADAS = todas, por año. · DETALLE = el espacio operativo de la primada activa.
    // No hay tab bar. La topbar es DINÁMICA por vista (home: marca + "+" + ajustes; detalle: ← + nombre + 🔗 + ···).
    const enDetalle = ui.view === 'detalle' && !!(state && S().activePrimada());

    // 1) Topbar dinámica.
    const enPrimadas = ui.view === 'primadas' && !!state && state.primadas.length > 0;
    const sc = document.querySelector('.app-scroll'), vista = enDetalle ? 'detalle' : enPrimadas ? 'primadas' : 'home', cambia = vista !== lastVista;
    // Con una hoja que se cierra a la vez (crear, eliminar) solo se mueve la hoja.
    const mueve = !!(sc && state && cambia && lastVista && !lastOverlayKey && !ui.recap && !(opts && opts.quieto) && seMueve());
    const vieja = mueve ? copia(sc) : null, viejaY = mueve ? sc.scrollTop : 0;
    if (els.topbar) els.topbar.classList.toggle('det', !!(state && (enDetalle || enPrimadas)));   // detalle: el nombre va como título
    if (els.topbar) els.topbar.innerHTML = !state ? '' : (enDetalle ? topbarDetalle(state, ui) : enPrimadas ? topbarPrimadas() : topbarHome(state, ui));

    // 2) Contenido: HOME (lista) o DETALLE (operación de la activa).
    let html;
    if (!state)        html = '<div class="empty-soft">Cargando…</div>';   // primer pintado: aún hidratando (load async)
    else if (enDetalle) html = detalleBody(state, ui);
    else if (enPrimadas) html = primadasBody(state, ui);
    else               html = homeBody(state, ui);
    // Cada pantalla conserva su sitio: al volver de una primada, "Primadas" sigue donde la dejaste.
    if (sc && cambia && lastVista) scrollDe[lastVista] = sc.scrollTop;
    const altoDe = () => { const c = els.screen.querySelector('.cita-hoy'); return c ? c.offsetHeight : 0; }, cita0 = altoDe();
    els.screen.innerHTML = html;
    if (!cambia && enDetalle && sc) sc.scrollTop += altoDe() - cita0;   // la dirección llegó o se fue: los productos no se corren
    if (sc && cambia && lastVista) sc.scrollTop = vista === 'detalle' || (vista === 'primadas' && lastVista === 'home') ? 0 : (scrollDe[vista] || 0);
    if (mueve) deslizar(sc, vieja, viejaY, NIVEL[vista] < NIVEL[lastVista]);
    lastVista = vista;

    // 3) overlay: wizard (prioridad) · pantalla del engranaje (Personas / Primadas / Ajustes) · etc.
    // El re-render reescribe els.overlay.innerHTML → recrea el .sheet (el scroll vive ahí, overflow:auto) y
    // saltaría al TOPE en cada toggle interno (p.ej. desplegar una persona). PRESERVAMOS el scrollTop del
    // .sheet cuando seguimos en el MISMO overlay (mismo overlayKey); al cambiar de overlay/tab, arranca arriba.
    const overlayKey = ui.pregunta ? 'pregunta' : ui.wizard ? 'wizard:' + ui.wizard.paso + (ui.wizard.eligiendo ? ':anf' : '') : (ui.overlay ? ui.overlay + (ui.overlay === 'config-primada' ? ':' + (ui.configSub || '') : ui.overlay === 'ajustes' ? ':' + (ui.perfilSec || '') + ':' + (ui.editPersonaId || '') : '') : null);
    const prevSheet = rueda(), hojaAntes = els.overlay.querySelector('.sheet');
    const keepScroll = (prevSheet && overlayKey && overlayKey === lastOverlayKey) ? prevSheet.scrollTop : lastOverlayKey === 'pregunta' && overlayKey && overlayKey === bajoPregunta.k ? bajoPregunta.y : overlayKey === LISTA_PER && String(lastOverlayKey).startsWith(LISTA_PER) ? scrollPer : 0;
    if (overlayKey === 'pregunta' && lastOverlayKey !== 'pregunta') bajoPregunta = { k: lastOverlayKey, y: prevSheet ? prevSheet.scrollTop : 0 };
    if (prevSheet && lastOverlayKey === LISTA_PER) scrollPer = prevSheet.scrollTop;   // al volver de una persona, la lista sigue donde estaba

    if (opts && opts.remoto && overlayKey && overlayKey === lastOverlayKey && hojaEnUso()) return;
    // La que se va: al cerrarla, o si la bajaron con el dedo y debajo quedaba otra.
    const y0 = hojaAntes && !els.overlay.hidden && overlayKey !== lastOverlayKey && seMueve() ? bajada(hojaAntes) : 0;
    const seVa = hojaAntes && !els.overlay.hidden && lastOverlayKey && (!overlayKey || (overlayKey !== lastOverlayKey && y0 > 20)) && !ui.recap && !(opts && opts.quieto) && seMueve() ? { capa: capaDe(els.overlay), y: y0, scroll: hojaAntes.scrollTop } : null;
    const sigueY = hojaAntes && overlayKey === lastOverlayKey ? hojaAntes.style.transform : '';
    if (overlayKey !== lastOverlayKey) els.overlay.style.backgroundColor = '';
    if (overlayKey && !lastOverlayKey && !(opts && opts.quieto) && seMueve()) subeDesde = ahora(); else if (!overlayKey) subeDesde = -1e9;

    if (ui.pregunta)                                           els.overlay.innerHTML = preguntaSheet(ui);
    else if (ui.wizard)                                         els.overlay.innerHTML = wizardSheet(state, ui);
    else if (ui.overlay === 'login')                           els.overlay.innerHTML = loginSheet(state, ui);
    else if (ui.overlay === 'pagar')                           els.overlay.innerHTML = pagarSheet(state, ui);
    else if (ui.overlay === 'cierre')                          els.overlay.innerHTML = cierreSheet(state, ui);
    else if (ui.overlay === 'ultimo')                          els.overlay.innerHTML = ultimoSheet(state, ui);
    else if (ui.overlay === 'ronda')                           els.overlay.innerHTML = rondaSheet(state, ui);
    else if (ui.overlay === 'yo')                              els.overlay.innerHTML = yoSheet(state, ui);
    else if (ui.overlay === 'avisos')                          els.overlay.innerHTML = avisosSheet(state, ui);
    else if (ui.overlay === 'rifa')                            els.overlay.innerHTML = rifaSheet(state, ui);
    else if (ui.overlay === 'ganancias')                       els.overlay.innerHTML = gananciasSheet(state, ui);
    else if (ui.overlay === 'cobrar')                          els.overlay.innerHTML = cobrarSheet(state, ui);
    else if (ui.overlay === 'stats')                           els.overlay.innerHTML = estadisticasSheet(state, ui);
    else if (ui.overlay === 'cuenta')                          els.overlay.innerHTML = cuentaSheet(state, ui);
    else if (ui.overlay === 'config-primada')                  els.overlay.innerHTML = configPrimadaSheet(state, ui);
    else if (ui.overlay === 'add-asis')                        els.overlay.innerHTML = addAsisSheet(state, ui);
    else if (ui.overlay === 'add-prod')                        els.overlay.innerHTML = addProdSheet(state, ui);
    else if (ui.overlay === 'llave')                           els.overlay.innerHTML = llaveSheet(state, ui);
    else if (ui.overlay === 'exonerar')                        els.overlay.innerHTML = exonerarSheet(state, ui);
    else if (ui.overlay === 'ajustes' || ui.overlay === 'personas') els.overlay.innerHTML = ajustesSheet(state, ui);
    else                                                        els.overlay.innerHTML = '';

    if (keepScroll) { const ns = rueda(); if (ns) ns.scrollTop = keepScroll; }
    if (sigueY) els.overlay.querySelector('.sheet').style.transform = sigueY;   // se redibujó con el dedo puesto
    lastOverlayKey = overlayKey;
    els.overlay.hidden = !(ui.pregunta || ui.wizard || ui.overlay);
    if (seVa) bajarHoja(seVa.capa, seVa.y, seVa.scroll);
    if (overlayKey) subirHoja();
    if (els.toast.classList.contains('show')) els.toast.classList.toggle('over-sheet', !els.overlay.hidden);   // un aviso que sigue a la vista no tapa el botón de la hoja recién abierta
    const titulo = els.overlay.querySelector('.sheet-title');   // el lector de pantalla anuncia qué hoja se abrió
    els.overlay.setAttribute('aria-label', titulo ? titulo.textContent.trim() : '');
  }

  let toastTimer;
  // toast(msg, kind?) — kind 'ok' = tono POSITIVO (confirmación de acción exitosa, p.ej. pago saldado).
  // kind: 'ok' = confirmación positiva · 'err' = validación o fallo · sin kind = neutro.
  // Antes TODO salía en el mismo chip gris (31 llamadas, solo 2 con kind): el éxito, el error y el aviso se
  // veían idénticos, contra los cuatro registros de DESIGN.md §1.
  function toast(msg, kind) {
    els.toast.textContent = msg;
    els.toast.classList.toggle('ok', kind === 'ok');
    els.toast.classList.toggle('err', kind === 'err');
    // Con una hoja abierta el toast SUBE: si no, cae encima del botón al que se refiere (medido: 39 de sus
    // 41px de alto superpuestos con "Siguiente" del wizard). Se calcula al mostrarlo, no con :has() (soporte).
    els.toast.classList.toggle('over-sheet', !!(els.overlay && !els.overlay.hidden));
    els.toast.classList.toggle('over-pie', !!document.querySelector('.ronda-fija'));   // no tapa el botón de la ronda
    els.toast.classList.add('show');
    clearTimeout(toastTimer); toastTimer = setTimeout(() => els.toast.classList.remove('show'), 2400);
  }

  /* ============================================================
     COMPARTIR INFORME — captura el template (informeTemplateHTML) como PNG y lo comparte.
     html2canvas se carga LAZY por CDN en el primer uso (no infla el cold-start; el SW no intercepta CDN).
     Antes de capturar se espera document.fonts para rasterizar Instrument Sans (si no, html2canvas cae a
     fuente del sistema). Compartir: navigator.share({files}) en móvil; fallback = descarga del PNG.
     ============================================================ */
  let _h2cPromise;
  function loadHtml2Canvas() {
    if (typeof window !== 'undefined' && window.html2canvas) return Promise.resolve(window.html2canvas);
    if (_h2cPromise) return _h2cPromise;
    _h2cPromise = new Promise((res, rej) => {
      const s = document.createElement('script');
      s.src = 'https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js';
      s.onload = () => res(window.html2canvas);
      s.onerror = () => { _h2cPromise = null; rej(new Error('No se pudo cargar el generador de imagen')); };
      document.head.appendChild(s);
    });
    return _h2cPromise;
  }

  async function esperarFuentes() {
    if (typeof document === 'undefined' || !document.fonts) return;
    try { await document.fonts.load('700 16px "Instrument Sans"'); await document.fonts.load('400 16px "Instrument Sans"'); } catch (e) {}
    try { await document.fonts.ready; } catch (e) {}
  }

  // Construye el template oculto (el informe o la cuenta de una persona), lo rasteriza y abre el menú de compartir (o descarga).
  // Con 3–4 productos por persona los emojis TAPABAN el nombre (dic 2026). Se mide ya maquetado: si a alguien no le cabe
  // todo en una línea, el consumo baja a un renglón propio en todas las filas. El nombre no se toca.
  function acomodarInforme(host) {
    const filas = [...host.querySelectorAll('.informe-asis')];
    const noCabe = f => { const n = f.querySelector('.informe-nombre'); return n.scrollWidth > n.clientWidth || f.scrollWidth > f.clientWidth; };
    if (filas.some(noCabe)) filas.forEach(f => f.classList.add('dos'));   // todos igual: mezclar una y dos líneas desordena la retícula
  }
  const shareInforme = p => p && compartirImagen(informeTemplateHTML(p), p.nombre, 'primada-' + (aSlug(p.nombre) || 'primada'));
  const shareCuenta = pid => compartirImagen(cuentaTemplateHTML(pid), nombrePersona(pid), 'cuenta-' + (aSlug(nombrePersona(pid)) || 'primada'));
  const aSlug = t => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/gi, '-').replace(/^-+|-+$/g, '').toLowerCase();
  async function compartirImagen(html, titulo, archivo) {
    if (_generando) return;              // doble toque mientras se genera → ignorar
    _generando = true;
    let host = null;
    toast('Preparando la imagen…');      // feedback inmediato: en Android generar tarda unos segundos
    try {
      const h2c = await loadHtml2Canvas();
      host = document.createElement('div');
      host.className = 'informe-host';
      host.innerHTML = html;
      document.body.appendChild(host);
      await esperarFuentes();
      acomodarInforme(host);
      const node = host.firstElementChild;
      const canvas = await h2c(node, { scale: Math.max(2, (typeof window !== 'undefined' && window.devicePixelRatio) || 1), backgroundColor: '#0b1412', useCORS: true, logging: false });
      const blob = await new Promise(r => canvas.toBlob(r, 'image/png'));
      if (!blob) throw new Error('No se pudo generar la imagen');
      const file = new File([blob], `${archivo}.png`, { type: 'image/png' });
      await entregarInforme(blob, file, titulo);
    } catch (err) {
      if (err && err.name === 'AbortError') return;   // el usuario cerró el share sheet → no es error
      toast(err && err.message ? err.message : 'No se pudo compartir la imagen');
    } finally {
      _generando = false;
      if (host) host.remove();
    }
  }

  /* ENTREGAR EL PNG — tres caminos, del mejor al último recurso (dic 2026, fallo reportado en Android):
     1) App nativa (Capacitor) con los plugins Share + Filesystem → hoja nativa de compartir. El WebView de
        Android NO trae navigator.share y una descarga <a download> de un blob se IGNORA EN SILENCIO ahí:
        el botón "no hacía nada". (En iOS el WKWebView sí trae navigator.share.)
     2) navigator.share({files}). Chrome Android exige que se llame DENTRO del gesto del usuario (~5 s);
        generar la imagen puede tardar más → NotAllowedError. Entonces se muestra la imagen lista con un
        botón "Compartir" que vuelve a llamar share con un gesto NUEVO.
     3) Sin ninguno: se muestra la imagen (mantener presionado para guardarla) + intento de descarga. */
  let _generando = false;
  function blobABase64(blob) {
    return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1]); r.onerror = rej; r.readAsDataURL(blob); });
  }
  async function entregarInforme(blob, file, titulo) {
    const cap = typeof window !== 'undefined' && window.Capacitor;
    const P = cap && cap.Plugins;
    if (cap && cap.isNativePlatform && cap.isNativePlatform() && P && P.Share && P.Filesystem) {
      const data = await blobABase64(blob);
      const w = await P.Filesystem.writeFile({ path: file.name, data, directory: 'CACHE' });
      await P.Share.share({ title: titulo, files: [w.uri], dialogTitle: 'Enviar cuenta' });
      return;
    }
    const nav = typeof navigator !== 'undefined' ? navigator : null;
    const puede = nav && nav.share && nav.canShare && nav.canShare({ files: [file] });
    if (puede) {
      try { await nav.share({ files: [file], title: titulo }); return; }
      catch (err) { if (err && err.name === 'AbortError') return; if (!err || err.name !== 'NotAllowedError') throw err; }
    }
    vistaPreviaInforme(blob, file, titulo, puede);
  }
  /* EL VIDEO DEL RECAP (js/recap-video.js): tarda más de lo que el teléfono deja pasar entre el toque y el menú de compartir, así que
     primero se arma (con su avance y "Cancelar") y después se ve listo, con su botón. */
  let _rv = null;
  function cerrarVideo() { if (!_rv) return; const v = _rv; _rv = null; v.m.remove(); if (v.url) setTimeout(() => URL.revokeObjectURL(v.url), 1000); }
  async function compartirVideo(datos, nombre, titulo) {
    if (_rv) return;
    const m = document.createElement('div'), yo = _rv = { m, url: null }, es = () => _rv === yo;
    m.className = 'rv'; m.setAttribute('role', 'dialog'); m.setAttribute('aria-modal', 'true'); m.setAttribute('aria-label', titulo); m.tabIndex = -1;
    m.innerHTML = '<h2>Armando el video…</h2><div class="rv-barra"><i></i></div><p>Dejá la app abierta un momento.</p><button class="add-link" data-rv="x">Cancelar</button>';
    m.addEventListener('keydown', ev => { if (ev.key === 'Escape') { ev.stopPropagation(); cerrarVideo(); } });
    m.addEventListener('click', ev => { ev.stopPropagation(); if (ev.target.closest('[data-rv="x"]')) cerrarVideo(); });
    document.body.appendChild(m); m.focus({ preventScroll: true });
    try {
      const r = await root.RecapVideo.armar(datos, { nombre }, x => { const b = m.querySelector('.rv-barra i'); if (b) b.style.transform = `scaleX(${x})`; }, es);
      if (!r || !es()) return;
      const file = new File([r.blob], aSlug(titulo) + (r.video ? '.mp4' : '.png'), { type: r.blob.type }), url = yo.url = URL.createObjectURL(r.blob);
      const cap = root.Capacitor, P = cap && cap.isNativePlatform && cap.isNativePlatform() && cap.Plugins, nativa = P && P.Share && P.Filesystem;
      const puede = nativa || (navigator.share && navigator.canShare && navigator.canShare({ files: [file] }));
      m.innerHTML = `${r.video ? `<video src="${url}" muted autoplay loop playsinline></video>` : `<img src="${url}" alt="${e(titulo)}">`}
        <div class="rv-acc"><button class="btn" data-rv="va">${puede ? icon('share-2') + 'Compartir' : 'Descargar'}</button><button class="btn ghost" data-rv="x">Cerrar</button></div>`;
      let ocupado = false;
      m.querySelector('[data-rv="va"]').addEventListener('click', async () => {
        if (ocupado) return; ocupado = true;
        try {
          if (nativa) { const w = await P.Filesystem.writeFile({ path: file.name, data: await blobABase64(r.blob), directory: 'CACHE' }); await P.Share.share({ title: titulo, files: [w.uri], dialogTitle: 'Compartir' }); }
          else if (puede) await navigator.share({ files: [file] });
          else { const a = document.createElement('a'); a.href = url; a.download = file.name; document.body.appendChild(a); a.click(); a.remove(); }
        } catch (err) { if (!err || (err.name !== 'AbortError' && !/cancel/i.test(err.message || ''))) toast('No se pudo compartir', 'err'); }
        ocupado = false;
      });
    } catch (err) { if (es()) { cerrarVideo(); toast('No se pudo armar el video. Probá otra vez', 'err'); } }
  }
  function vistaPreviaInforme(blob, file, titulo, puede) {
    const url = URL.createObjectURL(blob);
    const m = document.createElement('div');
    m.className = 'informe-prev';
    m.innerHTML = `<div class="informe-prev-box">
        <img src="${url}" alt="Cuenta de ${e(titulo || '')}">
        <p>${puede ? 'La imagen está lista.' : 'Mantené presionada la imagen para guardarla o compartirla.'}</p>
        <div class="informe-prev-acc">
          ${puede ? '<button class="btn" data-prev="share">Compartir</button>' : '<button class="btn" data-prev="dl">Descargar</button>'}
          <button class="btn ghost" data-prev="x">Cerrar</button>
        </div></div>`;
    const cerrar = () => { m.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000); };
    m.addEventListener('click', async ev => {
      const b = ev.target.closest('[data-prev]');
      if (!b) { if (ev.target === m) cerrar(); return; }
      if (b.dataset.prev === 'x') return cerrar();
      if (b.dataset.prev === 'share') {
        try { await navigator.share({ files: [file], title: titulo }); cerrar(); }
        catch (err) { if (!err || err.name !== 'AbortError') toast('No se pudo compartir', 'err'); }
        return;
      }
      const a = document.createElement('a'); a.href = url; a.download = file.name;
      document.body.appendChild(a); a.click(); a.remove();
    });
    document.body.appendChild(m);
  }

  // Pantalla de LOGIN (auth gate). Magic link: email + "Entrar". Estados: 'form' | 'sent' | 'error'.
  // Se renderiza en #screen; oculta tabbar/engranaje mientras no haya sesión.
  // Login = HOJA desde abajo (mismo lenguaje que el resto de la app: overlay + sheet), NO full-pantalla.
  // El topbar (la marca) queda visible detrás, atenuado; los botones de acción se ocultan (no hay sesión).
  // Login = HOJA OPT-IN (overlay cerrable, se abre desde el ícono de perfil), NO un gate. La app
  // sigue usable detrás; la hoja lleva su X. Estado por ui.loginEstado ('form' | 'sent').
  function loginSheet(state, ui) {
    const enviado = ui && ui.loginEstado === 'sent';
    const email = (ui && ui.loginEmail) || '';
    const err = (ui && ui.loginError) ? `<p class="login-err" role="alert">${e(ui.loginError)}</p>` : '';   // queda a la vista, no se va solo
    const cuerpo = enviado
      ? `<div class="login-sent">
           <p>Lo enviamos a <b class="login-a">${e(email || 'tu correo')}</b></p>
           <input class="ti login-code" id="login-codigo" inputmode="numeric" autocomplete="one-time-code"
                  pattern="[0-9]*" maxlength="10" placeholder="Código" aria-label="Código del correo" value="${e((ui && ui.loginCodigo) || '')}">
           ${err}
           <button class="btn" data-act="login-verificar">Verificar</button>
           <div class="login-mas"><button class="add-link" data-act="login-reenviar">Pedir otro código</button><button class="add-link" data-act="login-reset">Otro correo</button></div>
         </div>`
      : `<div class="login-form">
           <p class="muted small">Te enviamos un código al correo; pegalo acá.</p>
           <input class="ti" id="login-email" type="email" inputmode="email" autocomplete="email"
                  placeholder="tu@correo.com" value="${e(email)}" aria-label="Correo">
           ${err}
           <button class="btn" data-act="login-enviar">Enviar código</button>
         </div>`;
    return `<div class="sheet login-sheet">
        <div class="sheet-head"><div class="sheet-title">${enviado
            ? 'Escribí el código'
            : ((ui && ui.loginMotivo) ? 'Entrá para ' + e(ui.loginMotivo) : 'Entrar')}</div>
          <button class="gear" data-act="close-overlay" aria-label="Cerrar">${icon('x')}</button></div>
        <div class="sheet-body">${cuerpo}${enviado ? '' : `
          <p class="login-legal muted small">Al entrar aceptás nuestra
            <a href="privacy.html" target="_blank" rel="noopener">Política de Privacidad</a>.</p>`}
        </div>
      </div>`;
  }

  // Restaura topbar/tabbar/engranaje al entrar autenticado (tras el login).
  function showAppChrome() {
    if (els.tabbar) els.tabbar.style.display = '';
    const topbar = document.querySelector('.topbar'); if (topbar) topbar.style.display = '';
    const actions = document.querySelector('.header-actions'); if (actions) actions.style.display = '';
    const gear = document.getElementById('gearBtn'); if (gear) gear.style.display = '';
  }

  // Indicador de sincronización con la nube. Crea/actualiza un chip flotante (no depende del
  // markup de index.html). { pendientes, error } viene del Store.subscribeSync.
  // Indicador offline/sync: vive DENTRO del detalle (no en el home). `visible` lo gatea el controller
  // (ui.view==='detalle'); fuera del detalle se oculta aunque haya pendientes (se ven al entrar a operar).
  // Va en su PROPIA línea, arriba de lo que se desplaza: el aviso anterior flotaba y tapaba los valores. Lo normal (guardar
  // en un instante) no se anuncia: solo si demora más de 2 s. Al aparecer o irse se compensa el scroll; devuelve true si
  // aun así algo se corrió, para que el controller no acepte toques por un momento.
  let syncLento = null, syncListo = false;
  function renderSync(s, visible) {
    if (typeof document === 'undefined') return false;
    let el = document.getElementById('syncIndicator');
    const hayError = !!(s && s.error && s.tipo !== 'rechazo');   // el rechazo se avisa una vez, con toast
    const hayPend = !!(s && s.pendientes > 0);
    if (!hayPend || hayError) { clearTimeout(syncLento); syncLento = null; syncListo = hayError; }   // de "Sin señal" pasa a "Guardando…" sin irse y volver
    else if (!syncLento) syncLento = setTimeout(() => { syncListo = true; if (alSyncLento) alSyncLento(); }, 2000);
    const ver = visible !== false && (hayError || (hayPend && syncListo)), app = document.querySelector('.app'), sc = document.querySelector('.app-scroll');
    if (ver) {
      const n = s.pendientes, txt = s.tipo === 'red' ? `Sin señal${n ? ` · ${n} ${n === 1 ? 'guardado' : 'guardados'} en este celular` : ''}`
        : s.tipo === 'sesion' ? `Entrá para guardar ${n} ${n === 1 ? 'cambio' : 'cambios'}` : 'Guardando…';
      if (el) { el.textContent = txt; return false; }
      el = document.createElement('div'); el.id = 'syncIndicator'; el.className = 'sync-linea'; el.setAttribute('role', 'status'); el.textContent = txt;
    } else if (!el) return false;
    if (!app || !sc) return false;
    const y = els.screen ? els.screen.getBoundingClientRect().top : 0, bajado = sc.scrollTop > 0;
    if (ver) app.insertBefore(el, sc); else el.remove();
    app.classList.toggle('con-aviso', ver);
    const d = els.screen ? els.screen.getBoundingClientRect().top - y : 0;
    if (bajado) sc.scrollTop += d;
    return !!els.screen && Math.abs(els.screen.getBoundingClientRect().top - y) > 1;
  }
  let alSyncLento = null;
  function onSyncLento(fn) { alSyncLento = fn; }

  // Actualización QUIRÚRGICA del header de cover de un grupo (Ahorradores/Invitados) en Configurar.
  // Para el ajuste EN VIVO del cover de "Cómo fue en su momento": el "Cover $X" de ARRIBA cambia mientras
  // se teclea ABAJO, SIN reconstruir el overlay (no pierde foco ni suelta teclas en Android). El re-render
  // estructural completo (filas "sin cover", sobrante, etc.) llega en el blur/change. Devuelve si lo encontró
  // (si el cover venía en 0 no hay header que tocar → cae al re-render de blur).
  // CONFIRMACIÓN IMPLÍCITA del registro (auditoría de captura, sep 2026). Apuntar NO avisaba NADA: ni toast ni
  // animación — el único rastro era el ×N y el total, y un consumo fantasma quedaba con aspecto de dato
  // legítimo. Esto no PREVIENE el error (de eso se encarga el orden estable) pero lo hace DETECTABLE: un
  // destello corto sobre la cifra que cambió y sobre el total de la persona. Se pinta QUIRÚRGICO (la Vista
  // dibuja → MVC intacto), para no meter estado efímero de animación en el
  // Store ni forzar un segundo render. El controller lo llama JUSTO DESPUÉS de la acción, cuando el commit ya
  // re-renderizó y los nodos están frescos.
  function flashConsumo(personaId, prodId) {
    const cuerpo = document.querySelector(`.chip-add[data-pid="${e(personaId)}"][data-prod="${e(prodId)}"]`);
    const cifra = cuerpo && cuerpo.querySelector('.chip-q, .chip-precio');
    const total = document.querySelector(`.asis-fila[data-pid="${e(personaId)}"] .acc-amt`);
    [cifra, total].forEach(el => {
      if (!el) return;
      el.classList.remove('flash');
      void el.offsetWidth;            // fuerza reflow: reinicia la animación si se toca rápido varias veces
      el.classList.add('flash');
      setTimeout(() => el.classList.remove('flash'), 400);
    });
  }

  // ANCLA DE SCROLL al cambiar de persona activa (auditoría de interacción, sep 2026). Al activar a alguien,
  // la ficha de la persona ANTERIOR se colapsa (mide ~716px con 11 productos) → todo lo que estaba debajo
  // SUBE de golpe y la fila que acabás de tocar se va hacia arriba **bajo el dedo** (medido: saltos de 202px
  // y 360px según el scroll). Es el mismo bug del reflow, un nivel más arriba. Acá se corrige compensando el
  // scroll: la fila tocada se queda donde estaba. Es la Vista ajustando su propio scroll → MVC intacto.
  // Si el scroll ya está en 0 no hay margen para compensar (queda clampeado): mejora igual, no puede empeorar.
  // Devuelve el RESIDUAL: los px que NO se pudieron compensar (0 = la fila quedó clavada donde estaba).
  // Cuánto hay que bajar para que la ficha quede pegada arriba, sin meterse bajo el reloj del celular. Se mide la CAJA de la
  // persona y no su fila: la fila de quien está abierto se queda quieta arriba (sticky) y su posición no dice dónde está.
  function aireArriba(fila, sc) {
    const app = document.querySelector('.app'), franja = app ? parseFloat(getComputedStyle(app, '::before').height) || 0 : 0, r = sc.getBoundingClientRect();
    return fila.parentElement.getBoundingClientRect().top - Math.max(r.top, franja) - 8;
  }
  function anclarFila(personaId, topAntes) {
    const sc = document.querySelector('.app-scroll');
    const fila = document.querySelector(`.asis-fila[data-pid="${e(personaId)}"]`);
    if (!sc || !fila || topAntes == null) return 0;
    // Se mide la CAJA: la fila puede estar pegada arriba y entonces no dice cuánto se movió.
    const delta = fila.parentElement.getBoundingClientRect().top - topAntes;
    if (delta) sc.scrollTop += delta;
    let residual = Math.round(fila.parentElement.getBoundingClientRect().top - topAntes);
    // CLAMPEO: si arriba no había suficiente scroll para devolver, la fila igual se movió. En vez de dejarla
    // donde caiga (medido: hasta 500px de salto, con un `item-plus` quedando bajo el dedo), se la FIJA en un
    // sitio DETERMINISTA —pegada arriba— para que el resultado sea siempre el mismo y el usuario lo aprenda.
    if (residual) {
      sc.scrollTop += aireArriba(fila, sc);
      residual = Math.round(fila.parentElement.getBoundingClientRect().top - topAntes);
    }
    return residual;
  }

  // Al abrir a alguien de ABAJO en la lista, sus productos quedaban fuera de la pantalla y había que buscarlos. Sube lo
  // justo para verlos (sin perder de vista la fila tocada). Devuelve cuánto dura, para no aceptar consumos mientras se mueve.
  // Lo que tapa abajo el botón de la ronda: los productos se muestran por encima.
  function altoPie() { const x = document.querySelector('.ronda-fija'); return x ? x.offsetHeight : 0; }
  function subirFicha(personaId) {
    const sc = document.querySelector('.app-scroll'), fila = document.querySelector(`.asis-fila[data-pid="${e(personaId)}"]`);
    if (!sc || !fila || fila.getAttribute('aria-expanded') !== 'true') return 0;
    const caja = fila.closest('.asis-item') || fila.parentElement, r = sc.getBoundingClientRect();
    const sobra = caja.getBoundingClientRect().bottom + 8 - r.bottom + altoPie(), techo = aireArriba(fila, sc);
    const mover = Math.min(sobra, techo);
    if (mover < 8) return 0;
    const quieto = root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (sc.scrollBy) sc.scrollBy({ top: mover, behavior: quieto ? 'auto' : 'smooth' }); else sc.scrollTop += mover;
    return quieto ? 300 : 600;
  }

  // Deja a la vista la ficha de una persona al entrar; si ya cabe entera, no mueve nada.
  function mostrarFicha(personaId) {
    const sc = document.querySelector('.app-scroll'), fila = document.querySelector(`.asis-fila[data-pid="${e(personaId)}"]`);
    if (!sc || !fila) return;
    const caja = fila.closest('.asis-item') || fila.parentElement, r = sc.getBoundingClientRect();
    if (caja.getBoundingClientRect().bottom > r.bottom - altoPie()) sc.scrollTop += aireArriba(fila, sc);
  }
  // Tras un cambio que altera lo de ARRIBA, devuelve el nodo tocado a donde estaba bajo el dedo. Devuelve lo que
  // no se pudo compensar (sin scroll disponible) para que el controller descarte un segundo toque accidental.
  function anclarNodo(selector, topAntes) {
    const n = document.querySelector(selector), sc = n && (n.closest('.sheet') || document.querySelector('.app-scroll'));
    if (!sc || !n || topAntes == null) return 0;
    const delta = n.getBoundingClientRect().top - topAntes;
    if (delta) sc.scrollTop += delta;
    return Math.round(n.getBoundingClientRect().top - topAntes);
  }

  root.View = { compartirVideo, cerrarVideo, tituloPersona, arrastrar, devolverHoja, subiendo, rueda, margenNota, margenCorta, primadaDe, textoAviso, ordenBalance, cobrarFilas, esMia, enVivoDe, gananciaAbierta, anclarNodo, cache, render, showAppChrome, renderSync, onSyncLento, balanceAbierto, asisAbierto, toast, shareInforme, shareCuenta, cuentaTemplateHTML, informeTemplateHTML, acomodarInforme, flashConsumo, anclarFila, subirFicha, mostrarFicha, llaveDe };
  if (typeof module !== 'undefined' && module.exports) module.exports = { View: root.View };
})(typeof window !== 'undefined' ? window : globalThis);
