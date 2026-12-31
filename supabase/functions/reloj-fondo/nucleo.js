// ── reloj-fondo — lo que Administración le muestra al reloj y lo que el reloj anota ──
// El reloj no hace cuentas: dice "Ana entregó $200.000" o "Beto pagó". Acá corren los MISMOS módulos de fondo.html (los pega
// scripts/armar-reloj-fondo.js), así una entrega hecha en el reloj queda idéntica a una hecha en el teléfono, y la base la vuelve a revisar.
const CAMPOS = ['personas', 'movs', 'inicio', 'arranque', 'reglas', 'alias', 'numeros', 'sorteos', 'cuadre', 'bases', 'hasta', 'historial', 'costumbre', 'calendarios'];
const MESES = 'enero febrero marzo abril mayo junio julio agosto septiembre octubre noviembre diciembre'.split(' ');
const id = s => typeof s === 'string' && /^[A-Za-z0-9_.-]{1,80}$/.test(s), dia = s => typeof s === 'string' && /^\d{4}-\d\d-\d\d$/.test(s) && !isNaN(Date.parse(s));
const no = que => { const e = new Error(que); e.no = que; throw e; };

// El almacén con lo que hay en la nube. x = { datos, personas, rifas, juegan, primadas, hoy }
function abrir(x, nuevoId, guardar) {
  const grupo = x.personas.filter(p => p.estado === 'ahorrador' && !p.oculta).map(p => ({ id: p.id, nombre: p.nombre })), hay = new Set(grupo.map(p => p.id));
  const usa = new Set(x.datos.movs.map(m => m.personaId).concat(Object.keys(x.datos.bases || {}))), rifas = {}, d = {};
  (x.rifas || []).forEach(r => { const s = r.sorteo || null, f = s ? s.fecha : r.fecha, l = (x.juegan || []).filter(j => j.mes === r.id && j.dia <= f).sort((a, b) => a.dia < b.dia ? -1 : 1).pop();
    rifas[r.id] = Object.assign({ fecha: r.fecha, segura: !!r.segura, numeros: r.numeros || {}, sorteo: s }, l ? { juegan: l.personas } : {}); });
  CAMPOS.forEach(k => { d[k] = x.datos[k] === undefined ? null : JSON.parse(JSON.stringify(x.datos[k])); });
  d.personas = grupo.concat(x.datos.personas.filter(p => !hay.has(p.id) && usa.has(p.id)));
  return FondoStore.crear(Object.assign(d, { hoy: x.hoy, calendario: [], rifas, primadas: x.primadas || [], nuevoId, guardar }));
}
// Los meses que debe alguien. Antes del día en que empieza el fondo no se recibe nada (igual que en el teléfono).
const debe = (s, p) => { if (s.select.inicio() && s.select.hoy() < s.select.inicio().fecha) return []; const m = s.select.mesAhorro(), l = m > s.select.mesHoy() ? [m] : s.select.debe(p); return l.filter(k => !(s.select.cuentas().pagos[k] || {})[p]); };

// De dónde arranca la cifra si no entrega siempre lo mismo: lo último que entregó.
const ultima = (s, p) => { const a = s.select.ahorros(p)[0], R = s.select.valores()[0]; return a && a.ultimo ? a.ultimo + R.gasto + R.cuotaRifa : 0; };

// Lo que se ve en el reloj: a quién le falta el ahorro y quién debe calendarios. Nada más sale de acá.
function lista(s) {
  const personas = s.select.personas(), c = s.select.calendarios(), mes = s.select.mesAhorro();
  const faltan = personas.map(p => ({ p, l: debe(s, p.id) })).filter(x => x.l.length).map(({ p, l }) => { const k = s.select.costumbre(p.id), u = ultima(s, p.id);
    return { id: p.id, nombre: p.nombre, mes: l[0], dice: MESES[+l[0].slice(5) - 1], meses: l.length, suele: k.cada || null, pone: k.cada || u || 0 }; });
  const gente = c ? [].concat(...c.familias.map(f => f.gente.map(g => Object.assign({ familia: f.nombre }, g)))).filter(g => g.compra && g.debe > 0) : [];
  const orden = (a, b) => a.nombre.localeCompare(b.nombre, 'es'), veces = n => gente.filter(g => g.nombre === n).length;
  const deben = gente.map(g => ({ id: c.anio + '-' + g.id, nombre: veces(g.nombre) > 1 ? g.nombre + ' (' + g.familia + ')' : g.nombre, que: [g.pared ? g.pared + ' de pared' : '', g.escritorio ? g.escritorio + ' de escritorio' : ''].filter(Boolean).join(' y '), monto: g.debe })).sort(orden);
  return { mes, dice: MESES[+mes.slice(5) - 1], faltan: faltan.sort(orden), deben, anio: c ? String(c.anio) : null };
}

// Aplica UNA cosa. Devuelve { datos } para guardar, o { ya: true } si ya estaba. Lo que no se puede, tira { no }.
function aplicar(x, q) {
  if (!q || !id(q.id) || !/^rlj/.test(q.id)) no('pedido');
  let n = 0, e = null; const s = abrir(x, () => ++n === 1 ? q.id : q.id + '-' + n, (c, st) => { e = st; }), D = x.datos;
  const ped = id(q.pedido) ? (D.calendarios || { pedidos: {} }).pedidos[q.pedido] : null;
  const suma = (a, k) => new Date(Date.parse(a) + k * 864e5).toISOString().slice(0, 10), fecha = dia(q.fecha) && q.fecha <= x.hoy && q.fecha >= suma(x.hoy, -14) ? q.fecha : x.hoy;
  if (q.que === 'ahorro') {
    if (D.movs.some(m => m.id === q.id)) return { ya: true };
    if (!id(q.persona) || !Number.isSafeInteger(q.monto) || q.monto <= 0 || q.monto > 5e7) no('pedido');
    if (!s.select.personas().some(p => p.id === q.persona)) no('persona');
    const l = debe(s, q.persona); if (!l.includes(q.mes)) no('ya-entrego');   // otro teléfono la anotó mientras tanto: no entra dos veces
    const c = s.select.costumbre(q.persona).cada, van = l.slice(l.indexOf(q.mes)).slice(0, c ? Math.max(1, Math.round(q.monto / c)) : 1);
    s.actions.anotarCubre({ tipo: 'aporte', personaId: q.persona, fecha, monto: q.monto }, van);
  } else if (q.que === 'calendario') {
    if (!ped) no('sin-pedido'); if (ped.pago) { if (ped.pago.de === q.id) return { ya: true }; no('ya-pago'); }
    const c = s.select.calendarios(), g = [].concat(...c.familias.map(f => f.gente)).find(z => c.anio + '-' + z.id === q.pedido); if (!g) no('sin-pedido'); if (g.debe !== q.monto) no('otro-valor');
    s.actions.pagarCalendario(g.id, true); const p = e.calendarios.pedidos[q.pedido].pago; p.fecha = fecha; p.de = q.id;
  } else if (q.que === 'deshacer') {
    // Solo lo que anotó ese mismo toque.
    if (D.movs.some(m => m.id === q.de)) s.actions.quitar(q.de);
    else if (ped && ped.pago && ped.pago.de === q.de) s.actions.pagarCalendario(q.pedido.slice(5), false);
    else return { ya: true };
  } else no('pedido');
  return { datos: Object.assign({}, D, { cuando: new Date().toISOString(), movs: e.movs, calendarios: e.calendarios, publico: s.select.paraTodos() }) };
}
