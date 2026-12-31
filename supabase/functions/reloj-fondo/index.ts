// @ts-nocheck — GENERADO por scripts/armar-reloj-fondo.js. No editar acá.
(function (root) {
  const TIPOS = ['inicial', 'aporte', 'retiro', 'rifa', 'inversion', 'rendimiento', 'cierre', 'prestamo', 'pago', 'abono', 'primada', 'calendarios', 'gasto', 'banco'];
  const REGLAS = { gasto: 0, cuotaRifa: 10000, base: 'saldo', tasa: 2 };
  const dia = f => Math.round(Date.UTC(+f.slice(0, 4), +f.slice(5, 7) - 1, +f.slice(8, 10)) / 864e5);
  const mesDe = m => m.mes || m.fecha.slice(0, 7);
  const suma = (l, f) => l.reduce((t, x) => t + f(x), 0);

  // El mismo día, k meses después (el 31 cae en el último día del mes).
  function masMeses(f, k) { const y = +f.slice(0, 4), m = +f.slice(5, 7) - 1 + k, fin = new Date(Date.UTC(y, m + 1, 0)).getUTCDate(); return new Date(Date.UTC(y, m, Math.min(+f.slice(8, 10), fin))).toISOString().slice(0, 10); }
  // Meses entre dos fechas, con los días sueltos como fracción de ese mes.
  function mesesEntre(a, b) {
    if (b <= a) return 0; let k = (+b.slice(0, 4) - +a.slice(0, 4)) * 12 + (+b.slice(5, 7) - +a.slice(5, 7)); if (masMeses(a, k) > b) k--;
    const x = dia(masMeses(a, k)); return k + (dia(b) - x) / (dia(masMeses(a, k + 1)) - x);
  }
  // Para los intereses, los días sueltos van sobre 30, como en las cuentas de la administradora. Un mes completo es un mes, tenga los días que tenga.
  const mesesDe30 = (a, b) => { const k = Math.floor(mesesEntre(a, b) + 1e-9); return b <= a ? 0 : k + Math.min(1, (dia(b) - dia(masMeses(a, k))) / 30); };
  const interesDe = (p, saldo, a, b) => Math.round(Math.max(0, saldo) * (p.tasa || 0) / 100 * Math.max(0, mesesDe30(p.fecha, b) - mesesDe30(p.fecha, a)));
  // Cómo va un préstamo un día dado: lo que debe con intereses y la cuota que toca (o la atrasada).
  function alDia(p, hoy) {
    const interes = f => p.interesPend + interesDe(p, p.debe, p.corte, f), r = { interes: interes(hoy), total: p.debe + (p.impPend || 0) + interes(hoy), cuota: null }, pagado = p.monto - p.debe;
    if (p.debe <= 0 && !p.impPend && !r.interes) return r;
    // Unos días de retraso dejan una colita de intereses: no es "debe la cuota", pasa a la siguiente. En la última sí se cobra todo.
    const cola = Math.round(p.monto * (p.tasa || 0) / 200), debia = j => !p.meses ? 0 : j >= p.meses ? p.monto : Math.round(p.monto * j / p.meses), cumplio = j => debia(j) - pagado <= (j < p.meses ? Math.min(cola, debia(1) / 4) : 0), k = Math.floor(mesesEntre(p.fecha, hoy) + 1e-9);
    const cuota = (j, desde, n) => { const f = masMeses(p.fecha, j), c = Math.max(0, debia(j) - pagado), i = interes(f), imp = p.meses ? p.impPend || 0 : 0; return { fecha: masMeses(p.fecha, desde), capital: c, interes: i, impuesto: imp, total: c + i + imp, atrasada: masMeses(p.fecha, desde) < hoy, cuantas: n }; };
    if (p.meses) { let j = 1; while (cumplio(j) && j < p.meses) j++; r.cuota = j <= k ? cuota(Math.min(k, p.meses), j, Math.min(k, p.meses) - j + 1) : cuota(j, j, 1);
      if (r.cuota.atrasada) { r.cuota.interes = r.interes; r.cuota.total = r.cuota.capital + r.cuota.impuesto + r.interes; } return r; }   // atrasada: con los intereses hasta hoy, para que al pagarla quede al día
    if (!p.tasa) return r;
    // Sin plazo solo se esperan los intereses de cada mes. Lo que quede por pagar unos días antes no es un atraso.
    const mes = Math.round(p.debe * p.tasa / 100), c = k > 0 ? cuota(k, k, 1) : null; r.cuota = c && c.interes * 2 >= mes && c.interes > 0 ? c : cuota(k + 1, k + 1, 1); return r;
  }
  // Lo que costaría un préstamo, antes de hacerlo.
  function plan(p) { if (!p.meses) return { mensual: Math.round(p.monto * (p.tasa || 0) / 100) }; let saldo = p.monto, total = 0, primera = 0, ultima = 0;
    for (let j = 1; j <= p.meses; j++) { const c = Math.round(p.monto * j / p.meses) - (p.monto - saldo), i = Math.round(saldo * (p.tasa || 0) / 100); total += i; saldo -= c; const v = c + i + (j === 1 ? p.impuesto || 0 : 0); if (j === 1) primera = v; ultima = v; } return { primera, ultima, intereses: total }; }

  // Reparte `monto` según pesos enteros, hacia abajo. BigInt: millones × (millones × días) no cabe exacto en un número.
  function repartir(monto, pesos) {
    const ids = Object.keys(pesos).filter(i => pesos[i] > 0), W = ids.reduce((t, i) => t + BigInt(Math.round(pesos[i])), 0n);
    const partes = {}, s = monto < 0 ? -1 : 1, M = BigInt(Math.abs(Math.round(monto)));
    if (W > 0n) ids.forEach(i => { partes[i] = s * Number(M * BigInt(Math.round(pesos[i])) / W) || 0; });
    return { partes, sobra: Math.round(monto) - suma(ids, i => partes[i] || 0) };
  }

  // Lo que un movimiento le hace a la caja.
  const SALE = ['retiro', 'rifa', 'gasto', 'inversion', 'prestamo'], efecto = m => SALE.includes(m.tipo) ? -m.monto - (m.tipo === 'prestamo' && m.impuesto || 0) : m.monto + (m.interes || 0);

  // Las reglas tienen fecha: cambiarlas hoy no reescribe los meses pasados. [{desde:'YYYY-MM', cuotaRifa, base}]
  function vigente(reglas, mes) {
    const l = (Array.isArray(reglas) ? reglas : [Object.assign({ desde: '0000-00' }, reglas)]).slice().sort((a, b) => a.desde.localeCompare(b.desde));
    return Object.assign({}, REGLAS, l[0], l.filter(r => r.desde <= mes).pop());
  }
  const fechaReal = f => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(f || ''); return !!m && new Date(Date.UTC(+m[1], m[2] - 1, +m[3])).toISOString().slice(0, 10) === f; };
  const entero = n => Number.isSafeInteger(n) && n >= 0;

  // ÚNICO lugar que decide si un movimiento sirve. El que no sirve no se cuenta, y se avisa cuál y por qué.
  function validar(movs) {
    const malos = [], buenos = [], ids = new Set(), primadas = new Set(), no = (mov, que) => malos.push({ que, mov });
    movs.forEach(m => {
      if (!TIPOS.includes(m.tipo)) no(m, 'tipo'); else if (m.id && ids.has(m.id)) no(m, 'repetido'); else if (m.tipo === 'primada' && m.primadaId && primadas.has(m.primadaId)) no(m, 'repetido'); else if (!fechaReal(m.fecha) || (m.mes && !fechaReal(m.mes + '-01'))) no(m, 'fecha');
      else if (!entero(m.monto) || (m.interes != null && !entero(m.interes)) || (m.impuesto != null && !entero(m.impuesto)) || (m.tasa != null && !(m.tasa >= 0 && m.tasa <= 20)) || (m.meses != null && !(entero(m.meses) && m.meses >= 1 && m.meses <= 120))) no(m, 'monto'); else if (['aporte', 'retiro', 'prestamo'].includes(m.tipo) && !m.personaId && !(m.tipo === 'prestamo' && m.deudor) || (m.tipo === 'inicial' && !m.personaId === !['rifa', 'administracion'].includes(m.para))) no(m, 'persona');
      else if (['primada', 'calendarios'].includes(m.tipo) && (!m.partes || !Object.values(m.partes).every(entero) || suma(Object.values(m.partes), x => x) > m.monto)) no(m, 'monto'); else buenos.push(m);
      if (m.id) ids.add(m.id); if (m.tipo === 'primada' && m.primadaId) primadas.add(m.primadaId);   // la misma primada no se reparte dos veces
    });
    const origen = {}, cierre = {}; buenos.forEach(m => { if (m.tipo === 'inversion' || m.tipo === 'prestamo') origen[m.id] = m; });
    buenos.forEach(m => { if (m.tipo === 'cierre' && origen[m.ref] && m.fecha >= origen[m.ref].fecha && !cierre[m.ref]) cierre[m.ref] = m; });
    return { malos, buenos: buenos.filter(m => {
      if (!['abono', 'pago', 'rendimiento', 'cierre'].includes(m.tipo)) return true; const o = origen[m.ref], que = !o || o.tipo !== (m.tipo === 'abono' || m.tipo === 'pago' ? 'prestamo' : 'inversion') ? 'origen' : m.fecha < o.fecha ? 'antes' : m.tipo === 'cierre' && cierre[m.ref] !== m ? 'dos-cierres' : m.tipo === 'rendimiento' && cierre[m.ref] && m.fecha > cierre[m.ref].fecha ? 'despues' : null;
      if (que) no(m, que); return !que; }) };
  }

  // QUIÉN JUEGA LA RIFA de un mes (la misma regla que rifa_faltan en supabase/rifa_requisito.sql): quien tenga ahorrado hasta el mes anterior,
  // contando lo entregado hasta el día del sorteo. El mes de la rifa no se exige. Devuelve los meses que le faltan; vacío = juega.
  function faltanPara(id, mes, dia, movs, hasta, inicio) {
    const mas = (k, n) => masMeses(k + '-01', n).slice(0, 7), ult = mas(mes, -1), cub = new Set(movs.filter(m => m.tipo === 'aporte' && m.personaId === id && m.monto > 0 && m.fecha <= dia).map(mesDe));
    const h = (hasta || {})[id] || (inicio && inicio.mes && movs.some(m => m.tipo === 'inicial' && m.personaId === id) ? mas(inicio.mes, -1) : null), l = [];
    let k = h ? mas(h, 1) : [...cub].sort()[0]; if (!k || k > ult) return h ? [] : [ult];
    for (; k <= ult; k = mas(k, 1)) if (!cub.has(k)) l.push(k); return l;
  }

  // `juega(mes, persona)` dice quién juega: ese pone la cuota de la rifa de ese mes, aunque ahorre tarde; los demás, solo administración (Juan, 29 dic 2026).
  // `ganadores` = { mes: personaId } según el número que salió: su premio queda apartado aunque no se haya entregado, y no se le suma a la rifa siguiente.
  function calcular(movs, reglas, ganadores, hasta, juega) {
    const v = validar(movs), avisos = v.malos.map(x => ({ que: 'malo', porque: x.que, mov: x.mov })), base = f => vigente(reglas, f.slice(0, 7)).base;
    // Mismo día: primero lo que entra y al final lo que sale.
    const orden = { inicial: 0, aporte: 0, abono: 1, pago: 1, rendimiento: 1, cierre: 1.5, primada: 1, calendarios: 1, banco: 1, rifa: 2, gasto: 2, inversion: 3, prestamo: 3, retiro: 4 };
    const L = v.buenos.map((m, i) => ({ m, i })).sort((a, b) => (b.m.tipo === 'inicial') - (a.m.tipo === 'inicial') || a.m.fecha.localeCompare(b.m.fecha) || orden[a.m.tipo] - orden[b.m.tipo] || (a.m.id && b.m.id ? (a.m.id < b.m.id ? -1 : a.m.id > b.m.id ? 1 : 0) : 0) || a.i - b.i).map(x => x.m);

    // Ahorro de cada uno en el tiempo: [{dia, delta}]
    const pagos = {}, meses = {}, lineas = {};   // meses[mes][persona] = { entrego, gasto, rifa, ahorro }
    const linea = (p, f, d) => { (lineas[p] = lineas[p] || []).push({ dia: dia(f), d }); };
    L.forEach(m => {   // sin `juega`, un mes pagado tarde pone solo la administración
      if (m.tipo === 'inicial') { if (m.personaId) linea(m.personaId, '1900-01-01', m.monto); }
      else if (m.tipo === 'aporte') {
        const mes = mesDe(m), R = hasta && hasta[m.personaId] >= mes ? { gasto: 0, cuotaRifa: 0 } : vigente(reglas, mes), r = meses[mes] = meses[mes] || {}, y = r[m.personaId] = r[m.personaId] || { entrego: 0, gasto: 0, rifa: 0, ahorro: 0 };
        const gasto = Math.min(m.monto, Math.max(0, R.gasto - y.gasto)), cuota = !(juega ? juega(mes, m.personaId) : m.fecha.slice(0, 7) <= mes) ? 0 : Math.min(m.monto - gasto, Math.max(0, R.cuotaRifa - y.rifa)), neto = m.monto - gasto - cuota;
        y.entrego += m.monto; y.gasto += gasto; y.rifa += cuota; y.ahorro += neto;
        const x = pagos[mes] = pagos[mes] || {}; x[m.personaId] = (x[m.personaId] || 0) + m.monto;
        linea(m.personaId, m.fecha, neto);
      } else if (m.tipo === 'retiro' && m.de !== 'ganancias') {
        if (m.monto > saldoEn(m.personaId, dia(m.fecha))) avisos.push({ que: 'retiro', mov: m });
        linea(m.personaId, m.fecha, -m.monto);
      }
    });
    function saldoEn(p, d) { return suma(lineas[p] || [], x => x.dia <= d ? x.d : 0); }
    const gente = () => Object.keys(lineas);
    function pesosSaldo(f) { const w = {}; gente().forEach(p => { w[p] = Math.max(0, saldoEn(p, dia(f))); }); return w; }
    // Suma del saldo de cada noche entre las dos fechas (al menos una).
    function pesosDias(a, b) {
      const A = dia(a), B = Math.max(A + 1, dia(b)), w = {};
      gente().forEach(p => { let t = 0; const cortes = [A, B].concat(lineas[p].map(x => x.dia).filter(d => d > A && d < B)).sort((x, y) => x - y);
        for (let i = 1; i < cortes.length; i++) t += Math.max(0, saldoEn(p, cortes[i - 1])) * (cortes[i] - cortes[i - 1]); w[p] = t; });
      return w;
    }
    // La forma de repartir es la que regía cuando SALIÓ la plata.
    const pesos = (salio, desde, hasta) => base(salio) === 'dias' ? pesosDias(desde, hasta) : pesosSaldo(salio);

    const iguales = f => { const w = pesosSaldo(f); Object.keys(w).forEach(p => { w[p] = w[p] > 0 ? 1 : 0; }); return w; };   // a cada ahorrador, lo mismo

    const repartos = [];   // cada ganancia repartida, con su porqué
    const reparto = (tipo, f, monto, w, extra) => { const r = Object.assign({ tipo, fecha: f, monto, pesos: w }, repartir(monto, w), extra); repartos.push(r); return r; };

    const porque = (m, x, desde) => Object.assign({ ref: m.id, mov: x.id, desde, salio: m.fecha }, base(m.fecha) === 'dias' ? { dias: Math.max(1, dia(x.fecha) - dia(desde)) } : {});   // con esto se le explica a cada uno lo que le tocó

    const inversiones = L.filter(m => m.tipo === 'inversion').map(m => {
      const suyos = L.filter(x => x.ref === m.id && (x.tipo === 'rendimiento' || x.tipo === 'cierre'));
      const fin = suyos.find(x => x.tipo === 'cierre'); let desde = m.fecha, ganancia = 0, vence = m.vence || null;
      suyos.forEach(x => {
        const g = x.tipo === 'cierre' ? x.monto - m.monto : x.monto; ganancia += g; if (x.tipo === 'rendimiento') vence = x.vence || (vence && x.fecha >= vence ? null : vence);   // pagó y sigue: vence otro día, o no se sabe
        reparto('inversion', x.fecha, g, pesos(m.fecha, desde, x.fecha), porque(m, x, desde)); desde = x.fecha;
      });
      return { id: m.id, nota: m.nota || 'Inversión', fecha: m.fecha, monto: m.monto, ganancia, vence, cierre: fin ? fin.fecha : null };
    });
    const prestamos = L.filter(m => m.tipo === 'prestamo').map(m => {
      let desde = m.fecha, debe = m.monto, impPend = m.impuesto || 0, interesPend = 0, corte = m.fecha, intereses = 0; const pagos = [];
      L.filter(x => (x.tipo === 'abono' || x.tipo === 'pago') && x.ref === m.id).forEach(x => {
        interesPend += interesDe(m, debe, corte, x.fecha); corte = x.fecha;
        const interes = x.tipo === 'pago' ? Math.min(interesPend, x.monto) : x.interes || 0, impuesto = x.tipo === 'pago' ? Math.min(impPend, x.monto - interes) : 0, capital = x.tipo === 'pago' ? x.monto - interes - impuesto : x.monto;   // primero intereses, después el 4 por 1000 y lo demás baja la deuda
        interesPend = Math.max(0, interesPend - interes); impPend -= impuesto; debe -= capital; intereses += interes; pagos.push({ id: x.id, fecha: x.fecha, interes, impuesto, capital, queda: debe });
        if (interes) { reparto('interes', x.fecha, interes, iguales(m.fecha), { ref: m.id, mov: x.id, desde, salio: m.fecha }); desde = x.fecha; }
      });
      if (debe < 0) avisos.push({ que: 'abono-de-mas', mov: m });
      return { id: m.id, personaId: m.personaId || null, deudor: m.deudor || null, fecha: m.fecha, monto: m.monto, impuesto: m.impuesto || 0, impPend, tasa: m.tasa || 0, meses: m.meses || null, debe, interesPend, corte, intereses, pagos };
    });
    const gana = ganadores || {}, mesesRifa = new Set(Object.keys(meses).concat(Object.keys(gana), L.filter(m => m.tipo === 'rifa' || m.para === 'rifa').map(mesDe))), habia = para => suma(L.filter(m => m.tipo === 'inicial' && m.para === para), m => m.monto);
    let bote = habia('rifa'), apartado = 0;
    const rifas = [...mesesRifa].sort().map(mes => {
      const recogido = suma(Object.values(meses[mes] || {}), x => x.rifa), s = L.filter(m => m.tipo === 'rifa' && mesDe(m) === mes);
      if (s.length > 1) avisos.push({ que: 'rifa-doble', mes });
      const premio = suma(s, x => x.monto), hay = bote += recogido; bote -= premio; if (premio && bote < 0) avisos.push({ que: 'bote', mes });
      if (!s.length && gana[mes] && hay > 0) { apartado += hay; bote -= hay; }
      return { mes, recogido, bote: hay, jugada: !!s.length, premio, ganador: s.length ? s[0].personaId || null : null, queda: bote };
    });
    // Lo que dejó cada primada ya viene repartido desde la app (partes iguales entre los ahorradores que fueron): acá no se recalcula.
    L.filter(m => m.tipo === 'primada' || m.tipo === 'calendarios').forEach(m => { repartos.push({ tipo: m.tipo, mes: m.mes || null, fecha: m.fecha, monto: m.monto, pesos: {}, partes: Object.assign({}, m.partes), sobra: m.monto - suma(Object.values(m.partes), x => x), ref: m.id }); });
    repartos.sort((a, b) => a.fecha.localeCompare(b.fecha));

    const FIN = 9e9, ahorro = {}, ganado = {};
    gente().forEach(p => { ahorro[p] = saldoEn(p, FIN); });
    repartos.forEach(r => Object.keys(r.partes).forEach(p => { const g = ganado[p] = ganado[p] || { primada: 0, calendarios: 0, inversion: 0, interes: 0, total: 0 }; g[r.tipo] += r.partes[p]; g.total += r.partes[p]; }));
    const cobrado = {}; L.filter(m => m.tipo === 'retiro' && m.de === 'ganancias').forEach(m => {
      const p = m.personaId, hasta = suma(repartos.filter(x => x.fecha <= m.fecha), x => x.partes[p] || 0); cobrado[p] = (cobrado[p] || 0) + m.monto; if (cobrado[p] > hasta) avisos.push({ que: 'retiro', mov: m }); });
    const totalAhorro = suma(Object.values(ahorro), x => x), sobrante = suma(repartos, r => r.sobra);
    // La caja se sigue movimiento a movimiento: si un día quedó en rojo se avisa, aunque hoy ya no lo esté.
    let caja = 0, rojo = null, peor = 0;
    L.forEach(m => { caja += efecto(m); if (caja < 0 && !rojo) rojo = m.fecha; peor = Math.min(peor, caja); });
    const invertido = suma(inversiones.filter(i => !i.cierre), i => i.monto), prestado = suma(prestamos, p => p.debe + p.impPend);
    const rifaPorJugar = bote + apartado, gastos = { inicial: habia('administracion'), recogido: suma(Object.values(meses), r => suma(Object.values(r), x => x.gasto)), pagado: suma(L.filter(m => m.tipo === 'gasto'), m => m.monto), banco: suma(L.filter(m => m.tipo === 'banco'), m => m.monto) }; gastos.hay = gastos.inicial + gastos.recogido + gastos.banco - gastos.pagado;
    const tiene = caja + invertido + prestado, debeTener = totalAhorro + suma(Object.values(ganado), g => g.total) - suma(Object.values(cobrado), x => x) + sobrante + rifaPorJugar + gastos.hay;
    if (rojo) avisos.push({ que: 'caja', fecha: rojo });
    if (tiene !== debeTener) avisos.push({ que: 'descuadre', monto: tiene - debeTener });
    const inicial = {}; L.forEach(m => { if (m.tipo === 'inicial' && m.personaId) inicial[m.personaId] = (inicial[m.personaId] || 0) + m.monto; });
    return { inicial, ahorro, ganado, cobrado, totalAhorro, repartos, inversiones, prestamos, rifas, pagos, meses, gastos, caja, peor, rojo, invertido, prestado, rifaPorJugar, sobrante,
      total: tiene, diferencia: tiene - debeTener, avisos, movs: L,
      // Lo que alguien podía retirar un día dado.
      tenia: (p, f, de) => de !== 'ganancias' ? saldoEn(p, dia(f)) : suma(repartos.filter(x => x.fecha <= f), x => x.partes[p] || 0) - suma(L.filter(m => m.tipo === 'retiro' && m.de === 'ganancias' && m.personaId === p && m.fecha <= f), m => m.monto),
      parteDe: p => totalAhorro > 0 ? (ahorro[p] || 0) / totalAhorro : 0,
      premiosDe: p => suma(L.filter(m => m.tipo === 'rifa' && m.personaId === p), m => m.monto) };
  }
  root.Fondo = { faltanPara, efecto, SALE, alDia, plan, masMeses, mesesEntre, calcular, validar, vigente, repartir, REGLAS, TIPOS };
  if (typeof module !== 'undefined' && module.exports) module.exports = { Fondo: root.Fondo };
})(typeof window !== 'undefined' ? window : globalThis);
(function (root) {
  const MES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  const CUANTOS = 100, dos = n => String(n).padStart(2, '0'), mas = (f, d) => new Date(Date.parse(f) + d * 864e5).toISOString().slice(0, 10);
  function viernes(mes) { const f = new Date(Date.UTC(+mes.slice(0, 4), +mes.slice(5, 7), 0)); f.setUTCDate(f.getUTCDate() - (f.getUTCDay() + 2) % 7); return f.toISOString().slice(0, 10); }
  function pascua(y) { const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = b >> 2, e = b % 4, g = Math.floor((8 * b + 13) / 25), h = (19 * a + b - d - g + 15) % 30, i = c >> 2, k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451), n = h + l - 7 * m + 114; return `${y}-${dos(Math.floor(n / 31))}-${dos(n % 31 + 1)}`; }
  // Solo los festivos que pueden caer viernes (los demás se corren al lunes).
  const festivo = f => ['01-01', '05-01', '07-20', '08-07', '12-08', '12-25'].includes(f.slice(5)) || f === mas(pascua(+f.slice(0, 4)), -2);
  // Azar del sistema, sin sesgo. Math.random no sirve para repartir plata.
  function azar(n) { const c = root.crypto || require('crypto').webcrypto, x = new Uint32Array(1), tope = Math.floor(2 ** 32 / n) * n; do c.getRandomValues(x); while (x[0] >= tope); return x[0] % n; }
  // Un número distinto para cada uno. Respeta los ya entregados (`tienen`) y no repite el que cada quien tuvo el mes pasado (`antes`).
  function numeros(ids, tienen, antes, al) {
    al = al || azar; tienen = tienen || {}; antes = antes || {}; const faltan = ids.filter(i => !tienen[i]), usados = new Set(Object.values(tienen));
    if (faltan.length > CUANTOS - usados.size) { const e = new Error('cupo'); e.que = 'cupo'; throw e; }
    for (let v = 0; ; v++) {
      const l = []; for (let i = 0; i < CUANTOS; i++) if (!usados.has(dos(i))) l.push(dos(i));
      for (let i = l.length - 1; i > 0; i--) { const j = al(i + 1); [l[i], l[j]] = [l[j], l[i]]; }
      if (v > 500 || faltan.every((id, i) => l[i] !== antes[id])) return Object.assign({}, tienen, Object.fromEntries(faltan.map((id, i) => [id, l[i]])));
    }
  }
  const cifras = numero => numero.slice(-2), ganador = (nums, numero) => Object.keys(nums).find(i => nums[i] === cifras(numero)) || null;
  // ¿Este sorteo es el de la rifa de ese mes? Entre dos días antes y uno después del último viernes.
  const sirve = (mes, s) => !!s && /^\d{4}$/.test(s.numero || '') && s.fecha >= mas(viernes(mes), -2) && s.fecha <= mas(viernes(mes), 1);
  // Calendario oficial del año: [{fecha, sorteo}], solo los ordinarios.
  function calendario(html) {
    const t = String(html).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' '), l = [];
    for (const m of t.matchAll(/(\d{1,2})-([a-z]+)-(\d{4}) (\d{4}) 11:00 p\.m\.? ORDINARIO/gi)) { const k = MES.indexOf(m[2].toLowerCase()); if (k >= 0) l.push({ fecha: `${m[3]}-${dos(k + 1)}-${dos(m[1])}`, sorteo: m[4] }); }
    return l;
  }
  // Qué día juega la rifa de un mes. `segura` = lo dice el calendario oficial.
  function cuando(mes, cal) { const v = viernes(mes), x = (cal || []).find(c => c.fecha >= mas(v, -2) && c.fecha <= mas(v, 1)); return x ? { fecha: x.fecha, segura: true } : { fecha: v, segura: !festivo(v) }; }
  // Lee la página oficial de resultados. Si algo no calza devuelve null: nunca adivina un número.
  function leer(html) {
    for (const b of String(html).split('class="elementor-lottery-jackpot"').slice(1)) {
      const t = b.slice(0, 3000).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' '), m = /Sorteo (\d{4}) (\d{1,2})\/([a-z]+)\/(\d{4}) N[uú]mero (\d{4}) Serie (\d{3})\b/i.exec(t);
      if (!m || +m[1] < 1000) continue;   // los de la «Extra» empiezan en 0001
      const k = MES.indexOf(m[3].toLowerCase()); if (k >= 0) return { sorteo: m[1], fecha: `${m[4]}-${dos(k + 1)}-${dos(m[2])}`, numero: m[5], serie: m[6] };
    }
    return null;
  }
  root.Rifa = { viernes, festivo, numeros, cifras, ganador, sirve, leer, calendario, cuando, mas };
  if (typeof module !== 'undefined' && module.exports) module.exports = { Rifa: root.Rifa };
})(typeof window !== 'undefined' ? window : globalThis);
(function (root) {
  const plano = s => String(s == null ? '' : s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9ñ ]+/g, ' ').replace(/\s+/g, ' ').trim();
  const iso = (y, m, d) => { const x = new Date(Date.UTC(y, m - 1, d)); return x.getUTCMonth() === m - 1 && x.getUTCDate() === d ? `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}` : null; };
  const MES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'], LARGO = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  const mesNum = w => { const i = LARGO.indexOf(w); if (i >= 0) return i + 1; if (w === 'sept' || w === 'setiembre') return 9; return MES.indexOf(w) + 1; };
  function mesDeCelda(v, anio) {
    let m = /^(20\d{2})-(\d{2})-01$/.exec(v); if (m) return m[1] + '-' + m[2];   // con otro día es una fecha, no el nombre de un mes
    m = /^([a-z]+)(?: (?:de |del )?(\d{4}|[23]\d))?$/.exec(plano(v)); if (!m || !mesNum(m[1])) return null;   // "Ene 15" es un día, no el año 2015
    const y = m[2] ? (m[2].length === 2 ? '20' + m[2] : m[2]) : anio; return y ? y + '-' + String(mesNum(m[1])).padStart(2, '0') : null;
  }
  function fechaDeCelda(v, anio) {
    if (typeof v === 'number') return null;
    const s = String(v || '').trim(); let m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(s); if (m) return iso(+m[1], +m[2], +m[3]);
    m = /^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4}|\d{2})$/.exec(s); if (m) return iso(m[3].length === 2 ? 2000 + +m[3] : +m[3], +m[2], +m[1]);   // en Colombia va primero el día
    m = /^(\d{1,2}) (?:de )?([a-z]+)(?: (?:de |del )?(\d{4}|\d{2}))?$/.exec(plano(s)); if (m && mesNum(m[2]) && (m[3] || anio)) return iso(m[3] ? (m[3].length === 2 ? 2000 + +m[3] : +m[3]) : +anio, mesNum(m[2]), +m[1]);
    return null;
  }
  // Lo que no tenga forma clara de plata devuelve null y se pregunta: "1,5", "5-10", "1.234.56" o un teléfono no son montos.
  function plata(v) {
    if (typeof v === 'number') return Number.isFinite(v) ? Math.round(v) : null;
    let s = String(v == null ? '' : v).trim(); if (!s || /^[-–—]$/.test(s)) return 0;
    const neg = /^\(.*\)$/.test(s) || /^\$?\s*[-−]|[-−]$/.test(s); s = s.replace(/^\(|\)$|[$\s]|cop/gi, '').replace(/^[-−]|[-−]$/, '');
    const c = /^(.*?)([.,])(\d{1,2})$/.exec(s); if (c) { const miles = c[2] === '.' ? ',' : '.'; if (!/^0+$/.test(c[3]) && !c[1].includes(miles)) return null; if (c[1].includes(c[2])) return null; s = c[1]; }
    if (!/^\d+$|^\d{1,3}(\.\d{3})+$|^\d{1,3}(,\d{3})+$/.test(s)) return null;
    return (neg ? -1 : 1) * Number(s.replace(/[.,]/g, ''));
  }
  const dist = (a, b) => { const d = Array.from({ length: a.length + 1 }, (_, i) => [i]); for (let j = 1; j <= b.length; j++) d[0][j] = j; for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] !== b[j - 1])); return d[a.length][b.length]; };
  // seguro = se usa solo; si no, se PROPONE y la persona confirma. La plata de alguien nunca se asigna adivinando.
  function quien(nombre, personas, alias) {
    const n = plano(nombre); if (!n) return { id: null, seguro: false }; if (alias && alias[n]) return { id: alias[n], seguro: true };
    const P = personas.map(p => ({ id: p.id, n: plano(p.nombre) })), igual = P.filter(p => p.n === n); if (igual.length === 1) return { id: igual[0].id, seguro: true };
    if (igual.length) return { id: null, seguro: false };
    const emp = P.filter(p => n.startsWith(p.n + ' ') || p.n.startsWith(n + ' ')); if (emp.length) return { id: emp.length === 1 ? emp[0].id : null, seguro: false };
    const c = P.map(p => ({ id: p.id, d: dist(p.n, n) })).filter(x => x.d <= (n.length > 5 ? 2 : 1)).sort((a, b) => a.d - b.d);
    return { id: c.length && (c.length === 1 || c[0].d < c[1].d) ? c[0].id : null, seguro: false };
  }
  // Lista CERRADA de conceptos: "Intereses préstamo", "Cuota rifa" o "Devolución" no se adivinan, se preguntan.
  const MESES_RE = '(?:' + LARGO.concat(MES).join('|') + ')';
  const CONCEPTOS = [['aporte', new RegExp('^(?:ahorro|aporte|consignacion|deposito|mensualidad|cuota)s?(?: (?:mensual|de ahorro|ahorro|familiar))?(?: (?:de |mes de )?' + MESES_RE + ')?(?: (?:de )?20\\d{2})?$')], ['retiro', /^retiros?(?: de(?:l)? ahorros?)?$/], ['prestamo', /^prestamos?$/]];
  const tipoDe = s => { const p = plano(s), t = p ? CONCEPTOS.find(x => x[1].test(p)) : CONCEPTOS[0]; return t ? t[0] : null; };
  const anioDe = filas => { const y = new Set(filas.flat().filter(x => typeof x === 'string' && !/^\d{4}-/.test(x)).flatMap(x => x.match(/\b20\d{2}\b/g) || [])); return y.size === 1 ? [...y][0] : null; };   // "2025-2026" no dice cuál

  const NOMBRE = /^(nombres?(?: completos?| y apellidos?)?|ahorrador(es|as?)?|personas?|socios?|integrantes?|participantes?|primos?)$/;
  // Si la hoja, un título o una columna habla de esto, lo que hay ahí NO es ahorro.
  const OTRA_COSA = /\b(retiros?|prestamos?|interes(es)?|rifas?|gastos?|premios?|inversion(es)?|deudas?)\b/, otraCosa = s => { const t = plano(s); return OTRA_COSA.test(t) && !/\bahorros?\b/.test(t); };
  // ¿Esta fila es un encabezado? Dice la forma y en qué columna está cada cosa.
  function encabezado(f, anio) {
    f = Array.from(f || [], x => x == null ? '' : x); const t = f.map(plano), busca = re => t.findIndex(x => re.test(x));
    const per = busca(NOMBRE), fe = busca(/^(fecha|dia)\b/), me = busca(/^mes\b/);
    const mas = [busca(/^(rifa|cuota rifa|valor rifa)$/), busca(/^(gastos?|administracion|gastos? administrativos?|gastos? de administracion|cuota (?:de )?administracion)$/)].filter(x => x >= 0), total = busca(/^(total|valor total|total pagado)$/), va = t.findIndex(x => /^(valor|monto|ahorro|aporte|consignacion|cantidad)\b/.test(x) && !/acumulad|anterior|saldo|total/.test(x));
    // Lo que se anota es TODO lo que entregó: con columnas de rifa o gastos, el total; si no hay total, la suma.
    const valor = mas.length && total >= 0 ? [total] : mas.length && va >= 0 ? [va, ...mas] : va >= 0 ? [va] : total >= 0 ? [total] : [];
    if ((fe >= 0 || me >= 0) && per >= 0 && valor.length) return { forma: 'lista', per, fe, me, valor, ti: busca(/^(concepto|tipo|detalle|descripcion|motivo)\b/), no: busca(/^(nota|observacion)/), dice: valor.map(c => String(f[c]).trim()).join(' + ') };
    if (f.some(x => typeof x === 'number' && (x < 2000 || x > 2100))) return null;   // con plata adentro es una fila de datos
    const meses = f.map((v, c) => ({ c, mes: typeof v === 'string' ? mesDeCelda(v, anio) : null, nom: typeof v === 'string' && /^[a-z]+$/.test(plano(v)) && mesNum(plano(v)) > 0 })).filter(x => x.mes || x.nom);
    if (new Set(meses.map(x => x.mes || t[x.c])).size >= 2) return { forma: 'cuadro', fe: -1, per: per >= 0 ? per : Math.max(0, meses[0].c - 1), meses, dice: 'un valor por mes' };
    return null;
  }
  // El mes escrito al lado de una fecha: "diciembre" pagado el 3 de enero es el diciembre más cercano.
  function mesJunto(v, fecha, anio) {
    const n = typeof v === 'number' ? v : /^\d{1,2}$/.test(String(v).trim()) ? +v : 0; if (n && !(n >= 1 && n <= 12)) return null; const w = n ? LARGO[n - 1] : v;
    if (!fecha) return mesDeCelda(w, anio); const y = +fecha.slice(0, 4), con = mesDeCelda(w, null); if (con) return con; const T = x => Math.abs(Date.parse(x + '-15') - Date.parse(fecha));
    return [y - 1, y, y + 1].map(a => mesDeCelda(w, String(a))).filter(Boolean).sort((a, b) => T(a) - T(b))[0] || null;
  }

  /* hojas → { filas:[{clave, hoja, fila, estado:'nuevo'|'ya'|'cambia'|'duda', motivo, nombre, sugerido, mov, antes}], columnas:[{hoja, dice, fuera:[columnas con plata que no se leyeron]}], sinLeer:[hoja] }
     motivo de una duda: nombre · sin-nombre · valor · fecha · concepto · anio · repetido (la misma línea dos veces en el archivo) · mes (ya hay otro ahorro de esa
     persona ese mes, guardado o en otra hoja). opt: alias{nombre:id}, anio, aceptar:Set(clave) = "sí es otro pago". */
  function entender(hojas, personas, movs, opt) {
    opt = opt || {}; const out = [], sinLeer = [], columnas = [], aceptar = opt.aceptar || new Set();
    const firma = m => [m.tipo, m.personaId, m.fecha, m.monto].join('|'), quedan = {}, guardado = {}, delArchivo = {}, vistas = new Set();
    movs.forEach(m => { quedan[firma(m)] = (quedan[firma(m)] || 0) + 1; if (m.tipo === 'aporte') { const k = m.personaId + '|' + (m.mes || m.fecha.slice(0, 7)); guardado[k] = (guardado[k] || 0) + m.monto; } });

    function juzgar(x, q, h, forma) {
      const mov = x.mov, duda = m => { x.estado = 'duda'; x.motivo = m; };
      if (x.motivo) return duda(x.motivo); if (!q.seguro) return duda('nombre');
      mov.personaId = q.id; const k = q.id + '|' + (mov.mes || mov.fecha.slice(0, 7)), f = firma(mov), aporte = mov.tipo === 'aporte';
      if (forma === 'cuadro' && guardado[k] != null) { x.estado = guardado[k] === mov.monto ? 'ya' : 'cambia'; x.antes = guardado[k]; return; }
      if (forma === 'lista' && quedan[f] > 0) { quedan[f]--; x.estado = 'ya'; return; }
      const otra = delArchivo[k];
      if (!aceptar.has(x.clave)) {
        if (vistas.has(f)) return duda('repetido');
        if (aporte && (guardado[k] != null || (otra && (otra !== h.nombre || forma === 'cuadro')))) return duda('mes');
      }
      vistas.add(f); if (aporte) delArchivo[k] = h.nombre; x.estado = 'nuevo';
    }

    hojas.forEach(h => {
      if (h.oculta) { sinLeer.push(h.nombre + ' (oculta)'); return; } if (h.cortada) sinLeer.push(h.nombre + ' (desde la fila 20.000)');
      let C = null, anio = null, desde = 0, bloques = 0, otra = otraCosa(h.nombre), seccion = false;
      // Una sola fecha como 12/15/2026 dice que el archivo pone primero el mes: entonces 03/04/2026 no se puede saber.
      const alReves = h.filas.some(f => f.some(x => { const m = typeof x === 'string' && /^(\d{1,2})[\/.-](\d{1,2})[\/.-](?:\d{4}|\d{2})$/.exec(x.trim()); return m && +m[2] > 12 && +m[1] <= 12; })), dia = (v, a) => alReves && typeof v === 'string' && /^\d{1,2}[\/.-]\d/.test(v.trim()) ? null : fechaDeCelda(v, a);
      h.filas.forEach((f, i) => {
        const llenas = f.filter(x => x != null && String(x).trim() !== ''), nom = C ? f[C.per] : null;
        // Una fila con su fecha es un pago, aunque la persona se llame Julio o tenga dos fechas.
        const anioAca = anioDe(h.filas.slice(desde, i + 1)) || (bloques ? null : anioDe([[h.nombre]])) || opt.anio, cab = C && C.fe >= 0 && fechaDeCelda(f[C.fe], anio) ? null : encabezado(f, anioAca);
        if (llenas.length === 1 && typeof llenas[0] === 'string') { if (otraCosa(llenas[0])) { seccion = true; return; } if (/\bahorros?\b/.test(plano(llenas[0]))) seccion = false; }
        if (cab) { C = cab; anio = anioAca; desde = i + 1; bloques++; C.titulos = f.map(x => String(x == null ? '' : x).trim()); C.sale = { hoja: h.nombre, dice: C.dice, anio, fuera: [] }; columnas.push(C.sale); return; }
        if (!C) return;
        // Otro encabezado que no conocemos: lo que sigue no se lee con las columnas del bloque de arriba.
        if (f.some(x => NOMBRE.test(plano(x))) && !f.some(x => typeof x === 'number') && llenas.length > 1) { C = null; sinLeer.push(`${h.nombre} (desde la fila ${i + 1})`); return; }
        const usadas = C.forma === 'lista' ? [C.per, C.fe, C.me, C.ti, C.no, ...C.valor] : [C.per, ...C.meses.map(m => m.c)];
        f.forEach((x, c) => { const t = C.titulos[c]; if (t && !usadas.includes(c) && !/^(total|cedula|telefono|celular|cuenta|numero|n|no|id)\b/.test(plano(t)) && !C.sale.fuera.includes(t) && typeof x !== 'undefined' && !fechaDeCelda(x) && Math.abs(plata(x) || 0) >= 1000) C.sale.fuera.push(t); });
        if ( /^((sub|gran) ?)?total(es)?\b|^suma\b|^promedio\b/.test(plano(nom))) return;
        if (!plano(nom)) { // Plata sin nombre: se cuenta y se dice.
          const v = (C.forma === 'lista' ? C.valor : C.meses.map(m => m.c)).map(c => plata(f[c])).find(x => x > 0); if (v) out.push({ clave: [h.nombre, i + 1, ''].join('|'), hoja: h.nombre, fila: i + 1, nombre: '', sugerido: null, estado: 'duda', motivo: 'sin-nombre', mov: { tipo: 'aporte', fecha: C.forma === 'lista' ? dia(f[C.fe], anio) : null, monto: v } }); return; }
        const q = quien(nom, personas, opt.alias), base = { hoja: h.nombre, fila: i + 1, nombre: String(nom == null ? '' : nom).trim(), sugerido: q.id };
        const poner = (mov, motivo) => { const x = Object.assign({ clave: [h.nombre, i + 1, mov.mes || ''].join('|') }, base, { mov, motivo }); juzgar(x, q, h, C.forma); out.push(x); };
        if (C.forma === 'lista') {
          const vs = C.valor.map(c => plata(f[c])), monto = vs.includes(null) ? null : vs.reduce((a, b) => a + b, 0), suFecha = C.fe >= 0 ? dia(f[C.fe], anio) : null, hayMes = C.me >= 0 && plano(f[C.me]), mes = hayMes ? mesJunto(f[C.me], suFecha, anio) : null, fecha = C.fe < 0 && mes ? mes + '-01' : suFecha, tipo = C.ti < 0 && (otra || seccion) ? null : tipoDe(C.ti >= 0 ? f[C.ti] : '');
          const demas = h.csv && f.slice(C.titulos.length).some(x => String(x).trim());   // "200,000" sin comillas se parte en dos celdas
          // Una fila con nombre y nada más (o un título entre bloques) no es un pago.
          if (monto === 0 && (fecha || f.filter(c => c != null && c !== '').length < 2)) return;
          poner(Object.assign({ tipo, fecha, monto, nota: C.no >= 0 && f[C.no] ? String(f[C.no]) : '' }, mes && tipo === 'aporte' ? { mes } : {}, C.fe < 0 ? { sinDia: true } : {}), demas || monto == null || monto <= 0 ? 'valor' : hayMes && !mes ? (C.fe < 0 && !anio && mesJunto(f[C.me], null, '2024') ? 'anio' : 'fecha') : !fecha ? (!anio && !fechaDeCelda(f[C.fe]) && fechaDeCelda(f[C.fe], 2024) ? 'anio' : 'fecha') : !tipo ? 'concepto' : null);
        } else C.meses.forEach(m => {
          const v = f[m.c]; if (v == null || String(v).trim() === '') return; const monto = plata(v); if (monto === 0) return;
          poner({ tipo: 'aporte', fecha: m.mes ? m.mes + '-01' : null, mes: m.mes, monto, sinDia: true }, monto == null || monto < 0 ? 'valor' : otra || seccion ? 'concepto' : !m.mes ? 'anio' : null);
        });
      });
      if (!bloques && h.filas.some(f => f.some(x => x != null && x !== ''))) sinLeer.push(h.nombre);
    });
    return { filas: out, columnas, sinLeer };
  }
  root.ExcelEntender = { entender, quien, plata, fechaDeCelda, mesDeCelda, plano };
  if (typeof module !== 'undefined' && module.exports) module.exports = { ExcelEntender: root.ExcelEntender };
})(typeof window !== 'undefined' ? window : globalThis);
(function (root) {
  const req = (n, f) => root[n] || require(f)[n], Fondo = req('Fondo', './fondo.js'), Rifa = req('Rifa', './rifa.js'), ExcelEntender = req('ExcelEntender', './excel-entender.js');
  const falla = (que, x) => { const e = new Error(que); e.que = que; Object.assign(e, x); throw e; };   // el texto lo pone la Vista

  // Dónde se invirtió, bien escrito: las siglas en mayúscula, los nombres con la primera en mayúscula y lo demás en minúscula. "cdt bancolombia" → "CDT Bancolombia".
  const SIGLAS = new Set('cdt bbva tes fic etf gnb av usd eur hsbc cfa jfk btg s.a. s.a.s'.split(' ')), CHICAS = new Set('de del la las los el y e a en con por para al un una día días dia dias mes meses año años virtual virtuales inversión inversion fondo a.m. e.a.'.split(' '));
  const lugar = t => String(t || '').trim().replace(/\s+/g, ' ').split(/ (?![^(]*\))/).map((p, i) => { const k = p.toLowerCase(); if (p[0] === '(') return p; if (SIGLAS.has(k.replace(/[(),;:]/g, ''))) return p.toUpperCase(); if (/^cdts$/.test(k)) return 'CDTs'; if (i && CHICAS.has(k)) return k; if (p !== k && p !== p.toUpperCase()) return p; return k.replace(/^([^a-záéíóúñü0-9]*)([a-záéíóúñü])/, (z, a, b) => a + b.toUpperCase()); }).join(' ');
  const conLugar = m => m.tipo === 'inversion' && m.nota ? Object.assign({}, m, { nota: lugar(m.nota) }) : m;

  function crear(o) {
    // inicio = { mes, fecha }: desde cuándo se anota acá; lo anterior ya está en los saldos iniciales. arranque = { hechos:[] } mientras se prepara el fondo; null = ya funciona.
    const st = { personas: o.personas, movs: (o.movs || []).slice(), inicio: o.inicio || null, arranque: o.arranque || null, reglas: (o.reglas || [Object.assign({ desde: '2000-01' }, Fondo.REGLAS, o.arranque ? { gasto: 0, cuotaRifa: 0, tasa: 0 } : { gasto: 4000, cuotaRifa: 3000 })]).slice(), alias: Object.assign({}, o.alias), hoy: o.hoy,
      numeros: Object.assign({}, o.numeros), sorteos: Object.assign({}, o.sorteos), calendario: o.calendario || [], cuadre: o.cuadre || null, bases: Object.assign({}, o.bases), hasta: Object.assign({}, o.hasta), rifas: o.rifas || null, primadas: o.primadas || null, problemas: [], pospuesto: o.pospuesto || null,   // rifas[mes] = { fecha, segura, numeros, sorteo, juegan? } de la nube: la sortea y la juega la base sola. null = sin nube (pruebas)
      costumbre: Object.keys(o.costumbre || {}).reduce((r, id) => { const l = o.costumbre[id]; r[id] = (Array.isArray(l) ? l : []).filter(x => Array.isArray(x) && /^\d{4}-\d\d$/.test(x[0]) && /^\d{4}-\d\d-\d\d$/.test(x[1]) && Number.isSafeInteger(x[2])); return r; }, {}),   // costumbre[persona] = [[mes, fecha, ahorro]]: lo que entregó antes de empezar acá. Solo para proponer; ninguna cuenta lo lee.
      calendarios: o.calendarios || null,   // { familias:[{ id, nombre, gente:[{ id, nombre, personaId? }] }], precios:{ año:{ pared, escritorio } }, pedidos:{ 'año-persona':{ pared, escritorio, pago:{ fecha, monto }|null } } }. Los nombres viven en la base. Solo el cobro: ninguna cuenta del fondo lo lee.
      historial: Object.assign({}, o.historial) };   // historial[año][persona] = lo que ganó antes de empezar acá. Solo para mostrar: ya está dentro de los saldos y ninguna cuenta lo lee.
    // hasta[persona] = último mes que ya tenía ahorrado al empezar acá
    const oyen = []; let memo = null, n = 0; const nuevoId = o.nuevoId || (() => 'fm' + Date.now().toString(36) + (++n) + Math.random().toString(36).slice(2, 6));
    // Todo cambio pasa por acá: se aplica, se guarda y se avisa. Si guardar falla, queda como estaba y el error sale a la vista.
    const cambio = (parche, c) => { const antes = Object.assign({}, st); Object.assign(st, parche); memo = null; try { if (o.guardar) o.guardar(c, st); } catch (e) { Object.assign(st, antes); memo = null; throw e; } oyen.forEach(f => f()); };
    // La rifa de un mes, venga de la nube o de lo anotado acá.
    const deRifa = m => { const x = st.rifas ? st.rifas[m] || {} : { numeros: st.numeros[m], sorteo: st.sorteos[m] }, d = Rifa.cuando(m, st.calendario), s = x.sorteo || null; return { fecha: s ? s.fecha : x.fecha || d.fecha, segura: !!s || (x.fecha ? !!x.segura : d.segura), numeros: x.numeros || {}, sorteo: s, juegan: x.juegan || null }; };
    // Quién juega: la lista que la base guardó a las 11 p. m. del sorteo; mientras no exista, la regla con lo anotado hasta hoy.
    const faltanRifa = (m, id, l) => { const x = deRifa(m); return x.juegan ? (x.juegan.includes(id) ? [] : [sumaMes(m, -1)]) : Fondo.faltanPara(id, m, x.fecha, l || st.movs, st.hasta, st.inicio); };
    // La regla corre desde que el fondo tiene su punto de partida (qué mes tenía ahorrado cada uno). Sin él no hay contra qué comparar: null.
    const quienJuega = l => { if (!st.rifas && !st.inicio && !Object.keys(st.hasta || {}).length) return null; const ya = {}; return (m, id) => { const k = m + id; return k in ya ? ya[k] : ya[k] = !faltanRifa(m, id, l).length; }; };
    const ganaDe = m => { const x = deRifa(m), s = x.sorteo; if (!s) return null; if ('ganador' in s) return s.ganador; const g = Rifa.ganador(x.numeros, s.numero); return g && (!quienJuega(st.movs) || !faltanRifa(m, g).length) ? g : null; };
    const ganadores = () => { const o = {}; Object.keys(st.rifas || st.sorteos).forEach(m => { const g = ganaDe(m); if (g) o[m] = g; }); return o; }, 
      // UN SOLO ORIGEN: lo que dejó cada primada y a quién le toca lo dice la primada (fondo_cruce, en la nube). No se anota ni se guarda acá: se suma al hacer
      // la cuenta. Entra cuando su ganancia ya se le entregó al Tesorero (antes, la plata no está). Las de antes de empezar ya van en los saldos.
      nuevas = () => (st.primadas || []).filter(p => st.inicio && p.mes >= st.inicio.mes && p.monto > 0),
      dePrimadas = () => nuevas().filter(p => p.entrega).map(p => ({ id: 'primada-' + p.id, tipo: 'primada', primadaId: p.id, fecha: p.entrega, mes: p.mes, monto: p.monto, nota: p.nombre, partes: Object.fromEntries(p.personas.map(q => [q, p.parte])) })),
      // Calendarios: los del año que viene se venden este, y su ganancia es de ESTE (Juan, 31 dic 2026). precios[año] = { pared, escritorio, costo: { pared, escritorio }, reparte: [personaId] }.
      // Un pedido deja ganancia cuando está pagado entero; al quitar el pago, sale. En partes iguales; lo indivisible queda en el fondo. La misma cuenta la hace la base (fondo_calendarios).
      deja = anio => { const c = st.calendarios, p = c && c.precios && c.precios[anio]; if (!p || !p.costo || !(p.reparte || []).length) return null; let gana = 0, ya = 0, costo = 0;
        Object.keys(c.pedidos || {}).forEach(k => { if (!k.startsWith(anio + '-')) return; const q = c.pedidos[k], n = x => ['pared', 'escritorio'].reduce((t, y) => t + (q[y] || 0) * x[y], 0), v = n(p), g = v - n(p.costo); gana += g; costo += n(p.costo); if (v && q.pago && q.pago.monto >= v) ya += g; });
        const N = p.reparte.length; return { para: String(anio - 1), gana, ya, costo, entre: N, parte: Math.floor(gana / N), parteYa: Math.max(0, Math.floor(ya / N)), reparte: p.reparte }; },
      deCalendarios = () => Object.keys((st.calendarios || {}).precios || {}).map(a => [a, deja(a)]).filter(x => x[1] && x[1].ya > 0).map(([a, d]) => ({ id: 'calendarios-' + a, tipo: 'calendarios', fecha: d.para + '-12-31', monto: d.ya, nota: 'Calendarios ' + a, partes: Object.fromEntries(d.reparte.map(q => [q, d.parteYa])) })),
      calc = (l, r) => Fondo.calcular(l.filter(m => m.tipo !== 'primada' || !st.primadas).concat(dePrimadas(), deCalendarios()), r || st.reglas, ganadores(), st.hasta, quienJuega(l));
    const cuentas = () => memo || (memo = calc(st.movs)), mesHoy = () => st.hoy.slice(0, 7), mesDe = m => m.mes || m.fecha.slice(0, 7), sumaMes = (h, k) => Fondo.masMeses(h + '-01', k).slice(0, 7), sigue = h => sumaMes(h, 1);
    // El mes que se está recibiendo: el de hoy, o el primero si se decidió empezar el mes que viene. Un ahorro sin mes va a ese.
    const mesAhorro = () => st.inicio && st.inicio.mes > mesHoy() ? st.inicio.mes : mesHoy();
    const conMes = m => m.tipo === 'aporte' && m.fecha && mesAhorro() > mesHoy() && mesDe(m) === (m.mes ? mesAhorro() : mesHoy()) ? Object.assign({}, m, { mes: mesAhorro(), adelanto: true }) : m;

    // Ningún cambio puede dejar las cuentas peor de lo que estaban: ni caja en rojo, ni pagos huérfanos, ni gente en negativo.
    const seña = a => a.que === 'caja' || a.que === 'descuadre' ? a.que : [a.que, a.porque, a.mes, a.mov && a.mov.id].join('|');
    // Lo que ya pasó (una pérdida, un ahorro mal anotado) se puede escribir aunque alguien quede debiendo o la rifa quede corta: se avisa, no se frena.
    const yaPaso = (a, id) => a.que === 'bote' || (a.que === 'retiro' && a.mov.id !== id && st.movs.some(m => m.id === a.mov.id));
    function daño(lista, reglas, pasa) { const r = cuentas(), antes = new Set(r.avisos.map(seña)), n = calc(lista, reglas); return n.avisos.find(a => !antes.has(seña(a)) && !(pasa && pasa(a))) || (n.peor < Math.min(0, r.peor) ? { que: 'caja', fecha: n.rojo } : null); }
    function sinDaño(lista, id, reglas, suave) { const mal = daño(lista, reglas, suave && (a => yaPaso(a, id))); if (mal) falla(mal.que === 'malo' && mal.mov.id === id ? mal.porque : mal.que === 'caja' ? 'rojo' : mal.que === 'bote' ? 'bote' : 'usado', { fecha: mal.fecha }); return lista; }
    const conPrestamo = p => p && Object.assign({}, p, Fondo.alDia(p, st.hoy));

    // Todo lo que tiene que ser cierto para anotar algo. Lanza el motivo. Con `id` se revisa una corrección: las cuentas se miran sin ese movimiento.
    const menos = id => id ? st.movs.filter(x => Array.isArray(id) ? !id.includes(x.id) : x.id !== id) : st.movs, cuentasSin = id => id ? calc(menos(id)) : cuentas();
    // Una entrega que cubrió varios meses son varios ahorros con la misma `entrega`: se ve, se corrige y se quita entera.
    const grupo = id => { const m = st.movs.find(x => x.id === id); return !m ? [] : m.entrega ? st.movs.filter(x => x.entrega === m.entrega) : [m]; }, ids = l => l.map(x => x.id);
    const sinEsos = (q, f) => { if (!q || !q.length) return f(); const era = st.movs, m = memo; st.movs = menos(q); memo = null; try { return f(); } finally { st.movs = era; memo = m; } };   // las cuentas, como si esos no estuvieran
    const entera = g => g.length ? Object.assign({}, g[0], { monto: g.reduce((t, x) => t + x.monto, 0), meses: g.map(mesDe).sort() }) : null;
    const hastaAhorro = (r, p) => Math.max(0, Math.min(r.ahorro[p] || 0, (r.ahorro[p] || 0) + (r.ganado[p] ? r.ganado[p].total : 0) - (r.cobrado[p] || 0)));   // si perdió, no puede retirar todo lo que ahorró
    function revisar(m, id) {
      const r = cuentasSin(id), resto = menos(id), prest = r.prestamos.find(x => x.id === m.ref), quiere = ['aporte', 'retiro', 'rifa'].includes(m.tipo) || (m.tipo === 'prestamo' && m.deudor == null), sale = m.monto + (m.impuesto || 0);
      if (quiere && !st.personas.some(p => p.id === m.personaId)) falla('persona');
      if (!Number.isSafeInteger(m.monto) || m.monto < 0 || (m.monto === 0 && !(m.interes > 0) && m.tipo !== 'cierre')) falla('monto');
      if (m.interes != null && (!Number.isSafeInteger(m.interes) || m.interes < 0)) falla('monto');
      if (m.tipo === 'prestamo' && m.deudor != null && (typeof m.deudor !== 'string' || !m.deudor.trim() || m.deudor.length > 60)) falla('deudor'); if (m.impuesto != null && (!Number.isSafeInteger(m.impuesto) || m.impuesto < 0 || m.impuesto >= m.monto)) falla('impuesto');
      if (!m.fecha) falla('fecha'); if (m.fecha > st.hoy || (m.tipo === 'aporte' && m.mes > (m.adelanto ? sumaMes(mesHoy(), 12) : mesHoy()))) falla('futuro'); if (+m.fecha.slice(0, 4) < +st.hoy.slice(0, 4) - 10) falla('lejana');
      // Lo de antes de empezar ya está en los saldos: anotarlo otra vez lo contaría doble. Solo lo que venía andando (al preparar el fondo) lleva fecha anterior.
      const era = id && st.movs.find(x => x.id === id), viene = ['inversion', 'prestamo'].includes(m.tipo) && (st.arranque || (era && era.fecha < (st.inicio || {}).fecha));
      if (st.inicio && !viene && m.fecha < st.inicio.fecha) falla('antes-inicio', { fecha: st.inicio.fecha, mes: st.inicio.mes });
      if (['inversion', 'rendimiento'].includes(m.tipo) && m.vence && m.vence <= m.fecha) falla('vence');
      if (!id && ['inversion', 'prestamo', 'gasto'].includes(m.tipo) && sale > r.caja) falla('disponible', { monto: r.caja });
      if (m.tipo === 'prestamo' && m.tasa != null && !(m.tasa >= 0 && m.tasa <= 20)) falla('tasa'); if (m.tipo === 'prestamo' && m.meses != null && !(Number.isInteger(m.meses) && m.meses > 0 && m.meses <= 120)) falla('plazo');
      if (m.tipo === 'abono' && prest && m.monto > prest.debe) falla('debe', { monto: prest.debe });
      if (m.tipo === 'pago' && prest && m.fecha >= prest.fecha) { const t = Fondo.alDia(prest, m.fecha).total; if (m.monto > t) falla('debe', { monto: t }); }
      if (m.tipo === 'retiro') { const g = r.ganado[m.personaId], hay = m.de === 'ganancias' ? (g ? g.total : 0) - (r.cobrado[m.personaId] || 0) : hastaAhorro(r, m.personaId); if (m.monto > hay) falla('tiene', { monto: Math.max(0, hay) }); const ese = r.tenia(m.personaId, m.fecha, m.de); if (m.monto > ese) falla('tiene-dia', { monto: Math.max(0, ese), fecha: m.fecha }); if (m.monto > r.caja) falla('disponible', { monto: r.caja }); }
      if (m.tipo === 'rifa' && r.rifas.some(x => x.mes === mesDe(m) && x.jugada)) falla('jugada'); if (m.tipo === 'rifa') { const y = rifa(mesDe(m)); if (m.monto > y.bote) falla('bote', { monto: y.bote }); if (y.ganador && y.ganador !== m.personaId) falla('no-gano', { personaId: y.ganador }); }
      const l = resto.concat(m), mal = Fondo.validar(l).malos.find(x => x.mov === m); if (mal) falla(mal.que); sinDaño(l, id, null, !['retiro', 'rifa', 'gasto', 'inversion', 'prestamo'].includes(m.tipo));
      return m;
    }
    // Lo que un cambio les mueve a los demás. Se dice antes de guardar.
    function efectos(lista, m) {
      const a = cuentas(), b = calc(lista), l = [], T = (c, p) => (c.ahorro[p] || 0) + (c.ganado[p] ? c.ganado[p].total : 0) - (c.cobrado[p] || 0), antes = new Set(a.avisos.map(seña)), debe = new Set();
      st.personas.forEach(p => { const x = T(b, p.id); if (x < 0 && x < T(a, p.id)) { debe.add(p.id); l.push({ que: 'en-contra', personaId: p.id, monto: -x }); } });
      b.avisos.filter(x => x.que === 'retiro' && !antes.has(seña(x)) && !debe.has(x.mov.personaId)).forEach(x => { debe.add(x.mov.personaId); l.push({ que: 'ya-retiro', personaId: x.mov.personaId }); });
      if (b.rifaPorJugar < 0 && b.rifaPorJugar < a.rifaPorJugar) l.push({ que: 'bote-corto', monto: -b.rifaPorJugar });
      // Un ahorro o un retiro viejo cambia cuánto tenía cada quien, y con eso lo que ya se repartió.
      if (['aporte', 'retiro', 'inicial'].includes(m.tipo)) { const f = a.repartos.filter(x => x.mov).filter(x => { const y = b.repartos.find(z => z.mov === x.mov); return y && y.monto === x.monto && [...new Set(Object.keys(x.partes).concat(Object.keys(y.partes)))].some(p => (x.partes[p] || 0) !== (y.partes[p] || 0)); }).map(x => x.fecha).sort()[0]; if (f) l.push({ que: 'repartidas', fecha: f }); }
      return l;
    }
    const con = (m, id) => Object.assign({ id: 'previa' }, id && st.movs.find(x => x.id === id), m);   // una corrección trae solo los campos del formulario
    // Lo que SE PUEDE guardar pero casi seguro es un error. No bloquea: se dice con la cifra y pide un segundo toque. Lo usan los formularios y el Excel.
    const libre = r => Math.max(0, r.caja - Math.max(0, r.rifaPorJugar) - Math.max(0, r.gastos.hay));
    function raroMonto(m, habitual, R) {
      const minimo = m.tipo === 'aporte' ? R.gasto + R.cuotaRifa : 0;
      if (m.monto > 0 && m.monto < 1000) return { que: 'chico', monto: m.monto };
      if (m.monto < minimo) return { que: 'no-alcanza', monto: m.monto, minimo };
      if (m.tipo === 'aporte' && habitual && (m.monto >= habitual * 5 || m.monto * 5 <= habitual)) return { que: 'lejos', monto: m.monto, habitual, personaId: m.personaId };
      return null;
    }
    const raro = (m, id) => propio(m, id).concat(efectos(menos(id).concat(m), m));
    function propio(m, id) {
      const r = cuentasSin(id), l = [], pone = (que, x) => l.push(Object.assign({ que }, x)), prest = r.prestamos.find(x => x.id === m.ref), inv = r.inversiones.find(x => x.id === m.ref), primero = !st.arranque && r.movs.find(x => x.tipo !== 'inicial'), era = id && st.movs.find(x => x.id === id);
      const saldaTodo = m.tipo === 'pago' && prest && m.monto >= Fondo.alDia(prest, m.fecha).total, yaHoy = m.tipo === 'aporte' && ((r.pagos[mesDe(m)] || {})[m.personaId] || 0), x = saldaTodo || m.monto === 0 ? null : raroMonto(m, m.tipo === 'aporte' && !yaHoy ? deSiempre(m, id) : null, yaHoy ? { gasto: 0, cuotaRifa: 0 } : Fondo.vigente(st.reglas, mesDe(m)));
      if (x && m.tipo !== 'banco') l.push(x);   // los intereses del banco sí pueden ser de $312
      if (m.tipo === 'aporte' && !m.mes && mesDe(m) !== mesHoy() && !(era && mesDe(era) === mesDe(m))) pone('otro-mes', { mes: mesDe(m), monto: yaHoy });
      if (primero && m.fecha < primero.fecha && !(era && era.fecha === m.fecha)) pone('vieja', { fecha: primero.fecha });
      if (m.tipo === 'cierre' && inv && m.monto < inv.monto) pone('perdida', { monto: inv.monto - m.monto, invertido: inv.monto });
      if (inv && (m.tipo === 'cierre' ? m.monto - inv.monto : m.tipo === 'rendimiento' ? m.monto : 0) > inv.monto / 2) pone(m.tipo === 'rendimiento' && m.monto >= inv.monto ? 'con-lo-invertido' : 'mucha', { monto: m.tipo === 'cierre' ? m.monto - inv.monto : m.monto });
      if (m.tipo === 'gasto' && m.monto > r.gastos.hay) pone('administracion', { monto: m.monto - r.gastos.hay });
      if (!id && !st.arranque && ['inversion', 'prestamo'].includes(m.tipo) && m.monto + (m.impuesto || 0) > libre(r)) pone('libre', { monto: libre(r) });
      if (m.tipo === 'retiro') { const d = r.prestamos.map(p => Object.assign({ p: p.personaId }, Fondo.alDia(p, st.hoy))).filter(p => p.p && p.p === m.personaId).reduce((t, p) => t + p.total, 0); if (d) pone('debiendo', { monto: d, personaId: m.personaId }); }
      return l;
    }
    // Lo que alguien entrega siempre: el valor que más se repite en sus últimos seis ahorros (si empatan, el más reciente). Una excepción no cambia lo de siempre.
    function masRepetido(l) { const n = {}; l.forEach((v, i) => { n[v] = n[v] || { c: 0, i: 0 }; n[v].c++; n[v].i = i; }); const k = Object.keys(n).sort((a, b) => n[b].c - n[a].c || n[b].i - n[a].i)[0]; return k ? +k : null; }
    const habitual = () => null;   // el ahorro no es una cifra fija: cada entrega se escribe (Juan, 28 dic 2026)
    // Lo que cada uno acostumbra: sale de sus entregas, las de antes y las de acá. PROPONE; nada se guarda hasta que alguien lo confirma.
    const descuenta = mes => { const R = Fondo.vigente(st.reglas, mes); return R.gasto + R.cuotaRifa; };
    // Cada mes con lo que quedó ahorrado (sin administración ni rifa, que cambian de año a año), y los días en que entregó.
    function entregadoPor(id, sin) {
      const mes = {}, dias = new Set(), g = {}; ((st.costumbre || {})[id] || []).forEach(x => { mes[x[0]] = (mes[x[0]] || 0) + x[2]; dias.add(x[1]); });
      st.movs.forEach(m => { if (m.tipo !== 'aporte' || m.personaId !== id || (sin && (Array.isArray(sin) ? sin.includes(m.id) : sin === m.id))) return; const k = m.entrega || m.id; (g[k] = g[k] || []).push(m); if (!m.sinDia) dias.add(m.fecha); });
      const b = {}; Object.values(g).forEach(l => { const t = l.reduce((a, m) => a + m.monto, 0) / l.length; l.forEach(m => { b[mesDe(m)] = (b[mesDe(m)] || 0) + t; }); });
      Object.keys(b).forEach(k => { mes[k] = Math.round((mes[k] || 0) + Math.max(0, b[k] - descuenta(k))); });
      return { mes: Object.keys(mes).sort().map(k => [k, mes[k]]), dias: [...dias].sort() };
    }
    // cada = lo que entrega por un mes: lo que se repite en sus tres últimos; si no se repite pero cambia poco, el último; si cambia mucho, nada.
    // a–b = los días del mes en que cae la mayoría de sus seis últimas entregas; si no caben en una semana, no hay día.
    function costumbre(id, sin) {
      const x = entregadoPor(id, sin), t = x.mes.slice(-3).map(y => y[1]).filter(v => v > 0), u = t[t.length - 1], r = masRepetido(t), M = Math.max(...t), m = Math.min(...t), hoy = descuenta(mesAhorro());
      const v = t.length < 2 ? null : t.filter(y => y === r).length > 1 ? r : t.length === 3 && M <= m * 1.25 ? u : null;
      const l = x.dias.slice(-6), D = l.map(f => +f.slice(8)).sort((a, b) => a - b), n = Math.ceil(l.length * 2 / 3); let a = null, b = null, ancho = 7;
      if (l.length >= 3) D.forEach((d, i) => { const j = i + n - 1, f = D[j % D.length] + (j >= D.length ? 31 : 0); if (f - d < ancho) { ancho = f - d; a = d; b = f > 31 ? f - 31 : f; } });
      return { cada: v ? v + hoy : null, varia: !v && t.length > 1, a, b, dias: x.dias, bajo: t.length === 3 ? m + hoy : null, alto: t.length === 3 ? M + hoy : null };
    }
    // Con qué comparar lo escrito, para avisar de un cero de más: lo de siempre o, si varía, lo más cercano a lo que ha entregado.
    const suele = (id, sin, monto) => { const c = costumbre(id, sin); if (c.cada) return c.cada; if (c.alto) return monto > c.alto ? c.alto : monto < c.bajo ? c.bajo : null; const l = entregadoPor(id, sin).mes.map(y => y[1]).filter(v => v > 0); return l.length ? masRepetido(l.slice(-6)) + descuenta(mesAhorro()) : null; };
    // Lo de siempre por los meses que cubre; o una entrega entera como las que ya hizo, así cubra otros meses.
    const deSiempre = (m, sin) => { const n = m.veces || 1, s = suele(m.personaId, sin, m.monto / n), g = {}; st.movs.forEach(x => { if (x.tipo === 'aporte' && x.personaId === m.personaId && !(sin && (Array.isArray(sin) ? sin.includes(x.id) : sin === x.id))) g[x.entrega || x.id] = (g[x.entrega || x.id] || 0) + x.monto; }); const l = Object.values(g).slice(-6), e = l.length ? masRepetido(l) : 0; return e && m.monto < e * 5 && m.monto > e / 5 ? e : s && s * n; };
    const reciente = id => { const d = new Date(Date.parse(st.hoy) - 15 * 864e5).toISOString().slice(0, 10); return st.movs.some(m => m.tipo === 'aporte' && m.personaId === id && m.fecha > d); };   // ya entregó en estos días
    // Entregó dos o más veces lo de siempre: probablemente son varios meses. Dice cuáles: primero los que debe, después los que vienen. Pregunta; no decide.
    function varios(m) {
      const h = habitual(m.personaId), k = m.monto / h; if (m.tipo !== 'aporte' || !h || !m.fecha || m.fecha > st.hoy || !Number.isInteger(k) || k < 1 || k > 12) return null;
      const pg = cuentas().pagos, pago = x => !!(pg[x] || {})[m.personaId], base = m.mes || mesDe(m), ini = desde(m.personaId), l = []; if (k === 1 && !pago(base)) return null;   // uno solo se pregunta cuando ese mes ya lo había entregado: puede ser el que sigue
       let x = m.mes || !ini ? base : sumaMes(base, -11); if (!m.mes && ini && ini > x) x = ini;
      for (const fin = sumaMes(mesHoy(), 12); l.length < k && x <= fin; x = sigue(x)) if (!pago(x)) l.push(x);
      return l.length === k ? { meses: l, cada: h, base, fija: !!st.bases[m.personaId] } : null;
    }
    // El primer mes que se le espera a alguien: su primer ahorro, o el mes en que se empezó si ya venía ahorrando.
    const desde = id => { if ((st.hasta || {})[id]) return sigue(st.hasta[id]); const l = st.movs.filter(m => m.tipo === 'aporte' && m.personaId === id).map(mesDe); if (st.inicio && cuentas().inicial[id]) l.push(st.inicio.mes); return l.sort()[0]; };
    // Una entrega llena los meses vacíos: de cada mes salen la administración y, si jugó esa rifa, su cuota; el resto es ahorro del último mes marcado.
    const vacios = id => { const h = mesHoy(), pg = cuentas().pagos, l = []; let k = desde(id); if (st.inicio && !(st.hasta || {})[id] && k < st.inicio.mes && !(pg[k] || {})[id]) k = st.inicio.mes; for (; k && k < h; k = sigue(k)) if (!(pg[k] || {})[id]) l.push(k); return l; };
    const cubrir = (m, meses) => { let queda = m.monto || 0; const l = meses.slice().sort(), h = m.fecha.slice(0, 7), jg = quienJuega(st.movs.concat(l.map(k => ({ tipo: 'aporte', personaId: m.personaId, fecha: m.fecha, mes: k, monto: 1 })))); return l.map((k, i) => { const ya = ((cuentas().meses[k] || {})[m.personaId] || { gasto: 0, rifa: 0 }), R = (st.hasta || {})[m.personaId] >= k ? { gasto: 0, cuotaRifa: 0 } : Fondo.vigente(st.reglas, k), v = i === l.length - 1 ? queda : Math.min(queda, Math.max(0, R.gasto - ya.gasto) + ((jg ? jg(k, m.personaId) : k >= h) ? Math.max(0, R.cuotaRifa - ya.rifa) : 0)); queda -= v; return Object.assign({}, m, { monto: v }, k !== h ? { mes: k } : {}, k > mesHoy() ? { adelanto: true } : {}); }).filter(x => x.monto > 0); };
    const partido = (m, v) => v.meses.map(mes => Object.assign({}, m, { monto: v.cada, mes }, mes > mesHoy() ? { adelanto: true } : {}));
    // Lo que cambió en la caja desde la última vez que cuadró con el banco: lo nuevo, lo corregido y lo que se quitó.
    const foto = () => Object.fromEntries(cuentas().movs.map(m => [m.id, Fondo.efecto(m)]));
    // La rifa de un mes: cuándo juega, quién tiene qué número y qué salió. `ganador` sale del número y de quién juega, no lo escribe nadie.
    function rifa(mes) {
      const d = deRifa(mes), nums = d.numeros, s = d.sorteo, van = quienJuega(st.movs) || (() => true), ant = cuentas().rifas.filter(x => x.mes < mes).pop(), c = cuentas().rifas.find(x => x.mes === mes) || { bote: ant ? ant.queda : 0, recogido: 0, jugada: false, premio: 0, ganador: null };
      return { mes, fecha: d.fecha, segura: d.segura, confirmada: d.segura && (!st.rifas || !!(st.rifas[mes] || {}).fecha), pueden: st.personas.filter(p => van(mes, p.id)), sinPoder: st.personas.filter(p => !van(mes, p.id)), numeros: nums, juegan: st.personas.filter(p => nums[p.id] && van(mes, p.id)), noJuegan: st.personas.filter(p => nums[p.id] && !van(mes, p.id)), exige: sumaMes(mes, -1), soloEse: st.personas.every(p => !nums[p.id] || van(mes, p.id) || faltanRifa(mes, p.id).includes(sumaMes(mes, -1))), hay: Object.keys(nums).length > 0, faltan: st.personas.filter(p => !nums[p.id]), sorteo: s, salio: s ? Rifa.cifras(s.numero) : null, ganador: ganaDe(mes),
        bote: c.bote, recogido: c.recogido, pagada: c.jugada, premio: c.premio, gano: c.ganador };
    }
    // Los calendarios del año más reciente, por familia. Lo pagado es una cifra: si después piden otro, se debe solo lo que falta.
    const calendarios = () => { const c = st.calendarios; if (!c || !c.precios) return null; const anio = Object.keys(c.precios).sort().pop(), precios = c.precios[anio]; if (!anio) return null;
      const familias = (c.familias || []).map(f => { const gente = f.gente.map(g => { const q = (c.pedidos || {})[anio + '-' + g.id], n = q ? { pared: q.pared || 0, escritorio: q.escritorio || 0 } : { pared: 0, escritorio: 0 }, total = n.pared * precios.pared + n.escritorio * precios.escritorio, pago = q && q.pago ? q.pago.monto : 0, p = g.personaId && st.personas.find(x => x.id === g.personaId);
        return Object.assign({ id: g.id, nombre: p ? p.nombre : g.nombre, compra: n.pared + n.escritorio > 0, total, pago, fecha: q && q.pago ? q.pago.fecha : null, debe: Math.max(0, total - pago) }, n); }); return { id: f.id, nombre: f.nombre, gente, debe: gente.reduce((t, g) => t + g.debe, 0) }; });
      const l = [].concat(...familias.map(f => f.gente)).filter(g => g.compra), s = k => l.reduce((t, g) => t + g[k], 0); return { anio, precios, familias, deja: deja(anio), debe: s('debe'), total: s('total'), pago: s('pago'), pared: s('pared'), escritorio: s('escritorio'), compran: l.length, pagaron: l.filter(g => !g.debe).length }; };
    const pedido = (id, f) => { const c = calendarios(), g = c && [].concat(...c.familias.map(x => x.gente)).find(x => x.id === id); if (!g) falla('persona'); const k = c.anio + '-' + id, ped = Object.assign({}, st.calendarios.pedidos), y = f(g, ped[k] || { pared: 0, escritorio: 0, pago: null }); if (y) ped[k] = y; else delete ped[k]; cambio({ calendarios: Object.assign({}, st.calendarios, { pedidos: ped }) }, { calendarios: ped }); return calendarios().familias.reduce((r, x) => r || x.gente.find(z => z.id === id), null); };
    const select = {
      calendarios,
      rifa, lugar, rifaQueSigue: () => { const x = rifa(mesHoy()); return !x.hay && !x.sorteo && st.hoy > x.fecha ? rifa(sumaMes(mesHoy(), 1)) : x; },   // un sorteo que ya pasó sin números no dice nada: se mira el que viene
      rifaSola: () => !!st.rifas,   // la nube la sortea, la juega y dice quién ganó
      // Lo único que se le muestra a la familia sin ser de nadie: el premio acumulado de la rifa que sigue.
      paraTodos: () => { const l = Object.keys(st.rifas || {}).sort().filter(m => !st.rifas[m].sorteo && m >= mesHoy()), mes = l[0] || mesHoy(); const recap = {};   // lo que cada quien ahorró y ganó cada año: la base entrega el total y, a cada persona, solo lo suyo (supabase/mi_recap.sql)
        st.personas.forEach(p => { const de = y => (recap[y] = recap[y] || {})[p.id] = recap[y][p.id] || [0, 0, 0, 0, 0]; select.ahorros(p.id).forEach(x => { de(x.anio)[0] = x.total; }); select.gananciasDe(p.id).forEach(x => { const v = de(x.anio); ['inversion', 'primada', 'interes'].forEach((k, i) => { v[i + 1] = x.de[k] || 0; }); v[4] = (x.de.calendarios || 0) + (x.de.rifa || 0); }); });
        const suyo = {}; st.personas.forEach(p => { const s = select.suyo(p.id); if (s) suyo[p.id] = s; });
        return { rifa: { mes, monto: Math.max(0, rifa(mes).bote) }, recap, suyo }; },
      // Lo que cada quien ve en "Tu ahorro": cuánto tiene, qué ahorró cada mes y qué retiró cada año. Lo que traía sale de la resta, así la suma siempre cierra. null = nunca ahorró.
      suyo: id => { const M = {}, R = {}, mas = (o, k, v) => { if (v) o[k] = (o[k] || 0) + v; }, H = st.historial || {}, C = cuentas(); ((st.costumbre || {})[id] || []).forEach(x => mas(M, x[0], x[2])); Object.keys(C.meses).forEach(k => { const x = C.meses[k][id]; if (x && x.entrego) mas(M, k, x.ahorro); });
        Object.keys(H).forEach(y => { const h = H[y][id]; if (h && h.retiro > 0) mas(R, y, h.retiro); }); st.movs.forEach(m => { if (m.tipo === 'retiro' && m.personaId === id) mas(R, m.fecha.slice(0, 4), m.monto); });
        const t = select.tiene(id); return t || Object.keys(M).length ? { tiene: t, meses: Object.keys(M).sort().map(k => [k, M[k]]), retiro: R } : null; },
      cuentas, mesHoy, mesAhorro, arranque: () => st.arranque, admin: () => o.admin || '', inicio: () => st.inicio, personas: () => st.personas, hoy: () => st.hoy, reglas: () => Fondo.vigente(st.reglas, mesHoy()),
      rigeDesde: () => { const h = mesHoy(), u = st.movs.filter(m => m.tipo === 'aporte').map(mesDe).sort().pop(); return u && u >= h ? sigue(u) : h; },   // después del último mes que alguien ya pagó
      // Administración y rifa se deciden en la primera primada del año y rigen desde enero, aunque alguien ya haya entregado ese mes.
      valoresDesde: () => { const h = mesHoy(), a = +h.slice(0, 4); return (h.slice(5) <= '03' ? a : a + 1) + '-01'; },
      yaEntregaron: d => new Set(st.movs.filter(m => m.tipo === 'aporte' && mesDe(m) >= d).map(m => m.personaId)).size,
      valores: () => st.reglas.slice().sort((a, b) => a.desde < b.desde ? -1 : 1).filter((r, i, l) => !i || ['gasto', 'cuotaRifa', 'tasa'].some(k => r[k] !== l[i - 1][k])).reverse(),   // lo consignado, del más nuevo al más viejo
      reglasNuevas: () => Fondo.vigente(st.reglas, select.rigeDesde()),
      nombre: id => (st.personas.find(p => p.id === id) || { nombre: '—' }).nombre,
      ganancias: () => { const r = cuentas(), t = o => Object.values(o).reduce((a, b) => a + (b.total != null ? b.total : b), 0); return t(r.ganado) - t(r.cobrado); },
      tiene: id => { const r = cuentas(); return (r.ahorro[id] || 0) + (r.ganado[id] ? r.ganado[id].total : 0) - (r.cobrado[id] || 0); },
      // Los meses que puede cubrir una entrega y los que se proponen: los vacíos y el de hoy.
      mesesDe: (id, de) => { const f = () => { const h = mesHoy(), v = vacios(id); return { l: [...new Set(v.concat(h, sigue(h)))].sort(), va: select.propone(id) ? [select.debe(id)[0]] : v.concat(h) }; }; if (!de) return f(); const g = grupo(de), x = sinEsos(ids(g), f), va = [...new Set(g.map(mesDe))].sort(); return { l: [...new Set(x.l.concat(va))].sort(), va }; },
      entrega: id => entera(grupo(id)),   // con el total y sus meses
      // Los movimientos, una entrega por renglón.
      entregas: () => { const ya = new Set(); return select.movimientos().filter(m => !m.entrega || (!ya.has(m.entrega) && ya.add(m.entrega))).map(m => m.tipo === 'aporte' ? select.entrega(m.id) : m); },
      // Los meses que alguien debe hasta hoy, con el de hoy incluido.
      debe: id => { const h = mesHoy(); return vacios(id).concat((cuentas().pagos[h] || {})[id] || (st.hasta || {})[id] >= h ? [] : h); },
      // Los meses que alguien debe, del más nuevo al más viejo, con sus nombres; y cuántas personas deben de un mes que ya terminó.
      // Una vez cada persona con lo que le falta; primero quien más debe.
      conFalta: () => st.personas.map(p => ({ p, meses: select.debe(p.id) })).filter(x => x.meses.length).sort((a, b) => b.meses.length - a.meses.length),
      // Lo que dejaron las inversiones en el año más reciente con algo (null = nunca).
      ganoInvirtiendo: () => { const t = {}; st.personas.forEach(p => select.gananciasDe(p.id).forEach(x => { t[x.anio] = (t[x.anio] || 0) + (x.de.inversion || 0); })); const y = Object.keys(t).filter(k => t[k]).sort().pop(); return y ? { anio: y, total: t[y] } : null; },
      quienesFaltan: () => { const t = {}; st.personas.forEach(p => select.debe(p.id).forEach(k => (t[k] = t[k] || []).push(p))); return Object.keys(t).sort().reverse().map(mes => ({ mes, faltan: t[mes] })); },
      conAtraso: () => { const h = mesHoy(); return st.personas.filter(p => select.debe(p.id).some(k => k < h)).length; },
      previaCubre: (m, meses, id) => { if (!m.monto || !m.fecha || !m.personaId || !meses.length) return null; if (id) return sinEsos(ids(grupo(id)), () => select.previaCubre(m, meses)); const a = cuentas(), b = calc(st.movs.concat(cubrir(m, meses).map((x, i) => Object.assign(x, { id: 'previa' + i })))), t = { gasto: 0, rifa: 0, ahorro: 0 }; Object.keys(b.meses).forEach(k => { const v = c => (c.meses[k] || {})[m.personaId] || { gasto: 0, rifa: 0, ahorro: 0 }, p = v(a), q = v(b); Object.keys(t).forEach(z => { t[z] += q[z] - p[z]; }); }); return t; },
      recibidoEn: mes => { const t = {}; st.movs.forEach(m => { if (m.tipo === 'aporte' && m.fecha.slice(0, 7) === mes) t[m.personaId] = (t[m.personaId] || 0) + m.monto; }); return t; },
      aportesDe: (id, mes) => st.movs.filter(m => m.tipo === 'aporte' && m.personaId === id && mesDe(m) === mes),
      varios: m => varios(conMes(m)), previaVarios: z => { const m = conMes(z), v = varios(m); if (!v) return null; const l = partido(m, v).map((x, i) => Object.assign(x, { id: 'previa' + i })), a = cuentas(), b = calc(st.movs.concat(l)), t = { gasto: 0, rifa: 0, ahorro: 0 };
        v.meses.forEach(k => { const y = c => (c.meses[k] || {})[m.personaId] || { gasto: 0, rifa: 0, ahorro: 0 }; Object.keys(t).forEach(q => { t[q] += y(b)[q] - y(a)[q]; }); }); return t; },
      adelanto: id => { const pg = cuentas().pagos, u = Object.keys(pg).filter(k => pg[k][id]).sort().pop(); return u > mesHoy() ? u : null; },   // hasta qué mes pagó por adelantado
      cuadre: () => st.cuadre && { fecha: st.cuadre.fecha, monto: st.cuadre.monto },
      // Lo que hay de verdad contra lo que dice la app. No ajusta nada: dice cuánto, desde cuándo y qué puede ser.
      comparar: hay => { const caja = cuentas().caja, dif = hay - caja, visto = st.cuadre ? st.cuadre.visto : {}, ahora = foto(), cambios = cuentas().movs.filter(m => visto[m.id] !== ahora[m.id]).map(m => ({ id: m.id, efecto: ahora[m.id] - (visto[m.id] || 0), corregido: m.id in visto })).reverse();
        Object.keys(visto).filter(k => !(k in ahora) && visto[k]).forEach(k => cambios.push({ id: null, efecto: -visto[k], quitado: true }));
        const juntos = []; cambios.splice(0).forEach(c => { const m = c.id && select.mov(c.id), e = m && m.entrega, y = e && juntos.find(z => z.entrega === e); if (y) { y.efecto += c.efecto; y.corregido = y.corregido || c.corregido; } else juntos.push(e ? Object.assign({ entrega: e }, c) : c); }); cambios.push(...juntos.filter(c => c.efecto));   // una entrega es UN cambio
        return { hay, caja, dif, desde: st.cuadre ? st.cuadre.fecha : null, cambios, puede: dif ? cambios.filter(c => c.id && c.efecto === -dif) : [], sinDar: dif > 0 ? select.porEntregar().filter(p => p.monto === dif) : [], sinAnotar: dif > 0 && !st.arranque ? select.faltan(mesAhorro()).filter(p => habitual(p.id) === dif) : [] }; },
      // Lo que se le propone a alguien por un mes, si debe alguno; y si paga varios, cuántos caben en lo que entregó.
      propone: id => !st.arranque && select.debe(id).length ? costumbre(id).cada : null, costumbre: id => costumbre(id),
      mesesPara: (id, monto) => { const c = select.propone(id), l = select.debe(id); return c ? l.slice(0, Math.min(l.length, Math.max(1, Math.round(monto / c)))) : null; },
      // A quién le toca hoy: debe, no ha entregado en estos días y hoy cae en sus días (o pasaron hasta tres). Primero quien tiene hoy su día exacto.
      // Quienes suelen entregar por estos días: en sus días, tres antes o tres después. Haber entregado ya no los saca, para que la lista no se mueva.
      porEstosDias: () => { const h = st.hoy, D = [-3, -2, -1, 0, 1, 2, 3].map(k => +new Date(Date.parse(h) + k * 864e5).toISOString().slice(8, 10)); return new Set(st.personas.filter(p => { const c = costumbre(p.id); return c.a && D.some(x => c.a <= c.b ? x >= c.a && x <= c.b : x >= c.a || x <= c.b); }).map(p => p.id)); },
      leToca: () => { const h = st.hoy, d = k => +new Date(Date.parse(h) - k * 864e5).toISOString().slice(8, 10), l = [];
        st.personas.forEach((p, i) => { const c = costumbre(p.id); if (!c.a || !select.propone(p.id) || reciente(p.id)) return; const en = x => c.a <= c.b ? x >= c.a && x <= c.b : x >= c.a || x <= c.b, k = [0, 1, 2, 3].find(k => en(d(k))); if (k != null) l.push({ personaId: p.id, monto: c.cada, a: c.a, b: c.b, hoy: !k, orden: k * 100 + (c.a === c.b ? 0 : 50) + i }); });
        return l.sort((x, y) => x.orden - y.orden)[0] || null; },
      // Quienes entregan junto con alguien: al menos cuatro de sus seis últimas entregas fueron el mismo día.
      juntoCon: id => { if (!select.propone(id)) return []; const u = new Set(costumbre(id).dias.slice(-6)); return st.personas.filter(p => p.id !== id && select.propone(p.id) && !reciente(p.id) && costumbre(p.id).dias.slice(-6).filter(f => u.has(f)).length >= 4); },
      // Lo que ahorró cada año, sin administración ni rifa. Del más nuevo al más viejo.
      ahorros: id => { const a = {}, pon = (k, v) => { const y = a[k.slice(0, 4)] = a[k.slice(0, 4)] || { total: 0, meses: new Set() }; y.total += v; y.meses.add(k); }; ((st.costumbre || {})[id] || []).forEach(x => pon(String(x[0]), x[2])); const M = cuentas().meses; Object.keys(M).forEach(k => { const x = M[k][id]; if (x && x.entrego) pon(k, x.ahorro); });
        const u = entregadoPor(id).mes.pop(); return Object.keys(a).sort().reverse().filter(y => a[y].total > 0).map((y, i) => ({ anio: y, total: a[y].total, promedio: Math.round(a[y].total / a[y].meses.size), ultimo: i || !u ? null : u[1] })); },
      sugerido: id => habitual(id), base: id => st.bases[id] || null, libre: () => libre(cuentas()), raro, probar: (m, id) => { const x = conMes(con(m, id)); revisar(x, id); return raro(x, id); },
      // Una entrega, nueva o corregida: lo raro se mira sobre el total y lo que les mueve a los demás, contra lo que hay hoy.
      probarEntrega: (m, meses, id) => { const g = id ? grupo(id) : [], q = ids(g); let l, r; if (!m.monto) falla('monto'); if (!meses.length) falla('varios'); if (!m.fecha) falla('fecha');
        sinEsos(q, () => { l = cubrir(m, meses).map((x, i) => revisar(Object.assign({ id: 'previa' + i }, x))); r = propio(Object.assign({ id: 'previa' }, conMes(m), { veces: meses.length })).filter(x => x.que !== 'otro-mes' && !(x.que === 'vieja' && g[0] && g[0].fecha === m.fecha)); });
        return r.concat(efectos(menos(q).concat(l), m)); },
      probarQuitar: id => { const l = menos(ids(grupo(id))); sinDaño(l, id, null, true); return efectos(l, select.mov(id)); },
      // Lo que hay que decir siempre a la vista. Quién quedó debiendo va aparte (enContra).
      sinNada: () => st.personas.filter(p => !st.movs.some(m => m.personaId === p.id && ['aporte', 'inicial'].includes(m.tipo))),
      // LO QUE NO CUADRA con las primadas, ya con nombre y cifra. Lo calcula la nube sobre lo guardado; vacío = nada que decir.
      noCuadra: () => { const l = st.problemas.filter(p => p.que === 'primada').map(p => ({ anio: p.anio, personaId: p.personaId, nombre: select.nombre(p.personaId), fondo: p.fondo, app: p.app, dif: p.fondo - p.app })); return { primadas: l, otros: st.problemas.length - l.length }; },
      porEntregar: () => nuevas().filter(p => !p.entrega).map(p => ({ id: p.id, nombre: p.nombre, monto: p.monto })),   // cerradas, con la ganancia todavía en manos de quien organizó
      // Una vez al mes se compara con el banco.
      tocaBanco: () => st.pospuesto !== st.hoy && !st.arranque && !!st.inicio && st.movs.length > 0 && (!st.cuadre || st.cuadre.fecha.slice(0, 7) < mesHoy()),
      avisos: () => { const r = cuentas(); return r.avisos.filter(a => a.que !== 'retiro' && (a.que !== 'bote' || r.rifaPorJugar < 0)); },
      raroReglas: r => ['gasto', 'cuotaRifa'].filter(k => r[k] > 0 && r[k] < 1000).map(k => ({ que: 'chico', monto: r[k], campo: k })),
      // Los saldos se escriben una vez y de ellos sale todo: se dice quién quedó sin valor y lo que parece un error de ceros.
      raroSaldos: x => { const sin = st.personas.filter(p => x.saldos[p.id] == null).map(p => p.nombre), l = sin.length ? [{ que: 'sin-valor', nombres: sin }] : [];
        return l.concat(st.personas.filter(p => x.saldos[p.id] > 0 && x.saldos[p.id] < 1000).map(p => ({ que: 'chico', monto: x.saldos[p.id], campo: 's-' + p.id }))); },
      // Lo que ya había: cuánto tenía cada uno, la rifa y administración.
      saldos: () => { const l = st.movs.filter(m => m.tipo === 'inicial'), de = f => (l.find(f) || { monto: null }).monto; return { hay: l.length > 0, total: l.reduce((t, m) => t + m.monto, 0), rifa: de(m => m.para === 'rifa'), administracion: de(m => m.para === 'administracion'), de: id => de(m => m.personaId === id) }; },
      hasta: id => (st.hasta || {})[id] || null, mesPropuesto: () => +st.hoy.slice(8) >= 20 ? sigue(mesHoy()) : null,   // a fin de mes, lo que se escribe es lo de hoy
      // Cambiar el mes en que se empezó solo se puede antes de anotar algo.
      inicioFijo: () => !st.arranque && st.movs.some(m => !['inicial', 'inversion', 'prestamo'].includes(m.tipo)),
      hastaRetirar: id => hastaAhorro(cuentas(), id), enContra: () => st.personas.filter(p => select.tiene(p.id) < 0).map(p => ({ id: p.id, nombre: p.nombre, monto: -select.tiene(p.id) })),
      quienTiene: (mes, numero) => /^\d{4}$/.test(numero || '') ? { salio: Rifa.cifras(numero), ganador: Rifa.ganador(st.numeros[mes] || {}, numero) } : null,
      pagoHasta: (id, fecha) => { const p = cuentas().prestamos.find(x => x.id === id), a = Fondo.alDia(p, fecha); return { total: a.total, cuota: !p.meses && a.interes > 0 ? a.interes : a.cuota ? Math.min(a.cuota.total, a.total) : a.total, capital: !!(a.cuota && a.cuota.capital) }; },
      // Quién no entregó un mes: cuenta desde el primer ahorro de cada uno.
      faltaron: mes => { const pg = cuentas().pagos[mes] || {}; return st.personas.filter(p => !pg[p.id] && !(st.inicio && mes < st.inicio.mes && !(st.hasta || {})[p.id]) && (mes === mesAhorro() ? !((st.hasta || {})[p.id] >= mes) : desde(p.id) <= mes)); },
      // Todos los meses que alguien quedó debiendo, del más viejo al último cerrado.
      atrasados: () => { const M = mesAhorro(), l = [], pg = cuentas().pagos, D = st.personas.map(p => ({ p, d: desde(p.id) })).filter(x => x.d); let k = D.map(x => x.d).sort()[0]; if (!k) return l; if (st.inicio && k < st.inicio.mes && !Object.keys(st.hasta || {}).length) k = st.inicio.mes;
        for (; k < M; k = sigue(k)) { const f = D.filter(x => x.d <= k && !(pg[k] || {})[x.p.id]).map(x => x.p); if (f.length) l.push({ mes: k, faltan: f }); } return l; },
      // Un mes: lo que entró, lo que se descuenta y lo que queda ahorrado. `de` = lo mismo, por persona.
      delMes: mes => { const de = cuentas().meses[mes] || {}, t = { entrego: 0, gasto: 0, rifa: 0, ahorro: 0 }; Object.values(de).forEach(x => Object.keys(t).forEach(k => { t[k] += x[k]; })); return Object.assign(t, { de }); },
      mov: id => st.movs.find(m => m.id === id) || dePrimadas().concat(deCalendarios()).find(m => m.id === id), movimientos: () => cuentas().movs.slice().reverse(),
      prestamo: id => conPrestamo(cuentas().prestamos.find(p => p.id === id)), prestamos: () => cuentas().prestamos.map(conPrestamo), plan: Fondo.plan,
      deudor: x => x.deudor || select.nombre(x.personaId), deudores: () => [...new Set(st.movs.filter(m => m.deudor).map(m => m.deudor))].sort((a, b) => a.localeCompare(b)),   // a quién se le prestó: alguien de afuera o un ahorrador
      faltan: mes => { const pg = cuentas().pagos[mes] || {}; return st.personas.filter(p => !pg[p.id]); },
      // Lo que hay que hacer hoy, lo más urgente primero. Sale de las fechas; nadie lo escribe.
      porHacer: () => { const r = cuentas(), h = st.hoy, mes = mesHoy(), pronto = new Date(Date.parse(h) + 7 * 864e5).toISOString().slice(0, 10), l = [];
        select.prestamos().filter(p => p.cuota && p.cuota.total > 0 && p.cuota.fecha <= pronto).sort((a, b) => a.cuota.fecha.localeCompare(b.cuota.fecha)).forEach(p => l.push({ que: 'cuota', id: p.id, personaId: p.personaId, deudor: p.deudor, cuota: p.cuota }));
        r.inversiones.filter(i => !i.cierre && i.vence && i.vence <= h).forEach(i => l.push({ que: 'vencida', id: i.id, nota: i.nota, fecha: i.vence }));
        const f = select.faltan(mesAhorro()); // Con números: se espera el resultado; después se entrega el premio. Sin números (meses viejos): se anota a mano.
        r.rifas.filter(x => !x.jugada && x.mes <= mes && x.bote > 0).forEach(x => { const y = rifa(x.mes), otra = r.rifas.some(z => z.mes > x.mes && z.jugada); if (y.sorteo) { if (y.ganador) l.push({ que: 'premio', id: x.mes, personaId: y.ganador, monto: x.bote, espera: h > new Date(Date.parse(y.fecha) + 7 * 864e5).toISOString().slice(0, 10) }); } else if (otra || st.rifas) return; else if (y.hay) { if (h > y.fecha) l.push({ que: 'resultado', id: x.mes, fecha: y.fecha }); } else if (x.mes < mes) l.push({ que: 'rifa', id: x.mes, monto: x.bote }); });
        if (f.length) l.push({ que: 'ahorro', cuantos: f.length, de: st.personas.length }); return l; },
      // La rifa vista por la familia: los números son públicos (así nadie duda del sorteo); la plata de cada uno, no.
      miRifa: id => { const con = Object.keys(st.rifas || st.numeros).sort().filter(m => m <= mesHoy() && Object.keys(deRifa(m).numeros).length).pop(), r = rifa(con || mesHoy());
        return { mes: r.mes, fecha: r.fecha, segura: r.segura, esHoy: st.hoy === r.fecha, yaPaso: st.hoy > r.fecha, numero: r.numeros[id] || null, sorteo: r.sorteo, salio: r.salio, ganaste: !!id && r.ganador === id, ganador: r.ganador ? select.nombre(r.ganador) : null, todos: st.personas.filter(p => r.numeros[p.id]).map(p => ({ nombre: p.nombre, numero: r.numeros[p.id], tuyo: p.id === id, gano: p.id === r.ganador })) }; },
      // Lo que UN ahorrador puede ver: solo lo suyo. Al integrarlo, es lo único que le llega a su teléfono.
      resumen: id => { const r = cuentas(), g = r.ganado[id] || { primada: 0, calendarios: 0, inversion: 0, interes: 0, total: 0 };
        const e = { entrego: 0, gasto: 0, rifa: 0 }; Object.values(r.meses).forEach(m => { if (m[id]) Object.keys(e).forEach(k => { e[k] += m[id][k]; }); });
        // De dónde salió cada peso de SUS ganancias. De los demás no dice nada: ni cuánto tienen ni quién debía el préstamo.
        const origen = r.repartos.filter(x => x.partes[id] != null).map(x => { const W = Object.values(x.pesos).reduce((t, v) => t + v, 0), w = x.pesos[id] || 0, inv = x.tipo === 'inversion' && r.inversiones.find(i => i.id === x.ref), pr = ['primada', 'calendarios'].includes(x.tipo) && select.mov(x.ref);
          return { tipo: x.tipo, nota: inv ? inv.nota : pr ? pr.nota || null : null, desde: x.desde || null, hasta: x.fecha, gano: x.monto, toco: x.partes[id], entre: x.tipo !== 'inversion' ? Object.keys(x.partes).length : null, tenia: Math.round(w / (x.dias || 1)), promedio: !!x.dias, parte: W ? w / W : 0 }; }).reverse();
        return { origen, porAnio: select.gananciasDe(id), anios: select.aniosDe(id), inicial: r.inicial[id] || 0, inicio: r.inicial[id] && st.inicio ? st.inicio.mes : null, adelanto: select.adelanto(id), entrego: e.entrego, gasto: e.gasto, rifaPuesta: e.rifa, retirado: (r.inicial[id] || 0) + e.entrego - e.gasto - e.rifa - (r.ahorro[id] || 0), parte: r.parteDe(id), personaId: id, nombre: select.nombre(id), ahorro: r.ahorro[id] || 0, ganado: g, cobrado: r.cobrado[id] || 0, tiene: select.tiene(id), premios: r.premiosDe(id), prestamos: select.prestamos().filter(p => p.personaId === id && p.total > 0), rifa: select.miRifa(id), hoy: st.hoy,
          movimientos: st.movs.filter(m => m.personaId === id && (m.tipo === 'aporte' || m.tipo === 'retiro')).sort((a, b) => b.fecha.localeCompare(a.fecha)) }; },
      // Cada año de una persona, del más nuevo al más viejo. Lo que traía sale de la resta, así la suma siempre cierra con lo que tiene.
      aniosDe: id => { const A = select.ahorros(id), G = select.gananciasDe(id), R = (select.suyo(id) || { retiro: {} }).retiro; let fin = select.tiene(id);
        return [...new Set(A.concat(G).map(x => String(x.anio)).concat(Object.keys(R)))].sort().reverse().map(y => { const g = G.find(x => String(x.anio) === y) || { total: 0, de: {} }, ahorro = (A.find(x => String(x.anio) === y) || { total: 0 }).total, retiro = R[y] || 0, traia = fin - ahorro - g.total + retiro, x = { anio: y, traia, ahorro, gano: g.total, de: g.de, retiro, fin }; fin = traia; return x; }); },
      // Lo que alguien ganó cada año y de dónde: el historial y lo que se reparte acá. Del año más nuevo al más viejo; un año sin nada no sale.
      gananciasDe: id => { const a = {}, de = y => a[y] = a[y] || { inversion: 0, primada: 0, interes: 0, calendarios: 0, rifa: 0 };
        Object.keys(st.historial || {}).forEach(y => { const h = st.historial[y][id]; if (h) Object.keys(de(y)).forEach(k => { a[y][k] += h[k] || 0; }); });
        cuentas().repartos.forEach(x => { if (x.partes[id]) de((x.mes || x.fecha).slice(0, 4))[x.tipo] += x.partes[id]; });
        return Object.keys(a).sort().reverse().map(y => ({ anio: y, de: a[y], total: Object.values(a[y]).reduce((t, v) => t + v, 0) })).filter(x => Object.values(x.de).some(v => v)); },
      // Hasta qué mes ahorró y cuántos le faltan (el de hoy todavía no cuenta).
      ahorroDe: id => { const u = [(st.hasta || {})[id]].concat(st.movs.filter(m => m.tipo === 'aporte' && m.personaId === id).map(mesDe)).filter(Boolean).sort().pop(); return { ultimo: u || null, faltan: vacios(id).length }; },
      // Cómo quedaría, sin guardar: con la misma cuenta que después se guarda.
      previa: (m, id) => { let x; try { x = revisar(conMes(con(m, id)), id); } catch (e) { return null; } const a = cuentasSin(id), b = calc(menos(id).concat(x));
        if (x.tipo === 'aporte') { const t = { gasto: 0, rifa: 0, ahorro: 0 }; Object.keys(b.meses).forEach(k => Object.keys(t).forEach(z => { const v = c => ((c.meses[k] || {})[x.personaId] || {})[z] || 0; t[z] += v(b) - v(a); })); return t; }
        if (x.tipo === 'rifa') return { bote: b.rifas.find(y => y.mes === mesDe(x)).bote - x.monto };
        if (x.tipo === 'prestamo') return { plan: Fondo.plan(x), meses: x.meses, sale: x.impuesto ? x.monto + x.impuesto : 0 };
        if (x.tipo === 'pago') { const p = b.prestamos.find(y => y.id === x.ref); return { pago: p.pagos.find(y => y.id === x.id), debe: p.debe + p.impPend, faltan: p.interesPend }; }
        if (!['abono', 'rendimiento', 'cierre'].includes(x.tipo)) return null;   // los demás no reparten nada
        const r = b.repartos.find(y => y.mov === x.id); return r ? { reparto: r } : null; }
    };
    // La rifa del mes tiene números sin que nadie los pida, y quien entra a mitad de mes recibe el suyo.
    const solo = () => { if (st.rifas) return; const r = rifa(mesHoy()); if (!r.sorteo && !r.pagada && r.faltan.length && st.hoy <= r.fecha) try { actions.sortear(r.mes); } catch (e) { /* sin señal: se reparten la próxima vez que se abra */ } };
    const marcada = (l, e) => { if (l.length > 1) { const k = e || nuevoId(); l.forEach(x => { x.entrega = k; }); } else l.forEach(x => { delete x.entrega; }); return l; };
    const actions = {
      calendario(id, cual, d) { if (!['pared', 'escritorio'].includes(cual) || Math.abs(d) !== 1) falla('monto'); return pedido(id, (g, q) => { const y = Object.assign({}, q, { pared: g.pared, escritorio: g.escritorio }); y[cual] = Math.min(99, Math.max(0, y[cual] + d)); if (y.pared + y.escritorio) return y; if (g.pago) falla('cal-pago'); return null; }); },
      pagarCalendario(id, si) { return pedido(id, (g, q) => { if (!g.compra) falla('monto'); return Object.assign({}, q, { pago: si ? { fecha: st.hoy, monto: g.total } : null }); }); },
      ponerRifas(x) { if (JSON.stringify(x) === JSON.stringify(st.rifas)) return; st.rifas = x; memo = null; oyen.forEach(g => g()); },   // lo que dice la nube: no se guarda con lo anotado
      posponerBanco() { st.pospuesto = st.hoy; if (o.posponer) o.posponer(st.hoy); oyen.forEach(g => g()); },   // vuelve a preguntar mañana, en este celular
      ponerPrimadas(x) { if (JSON.stringify([x.primadas, x.problemas]) === JSON.stringify([st.primadas, st.problemas])) return; st.primadas = x.primadas; st.problemas = x.problemas || []; memo = null; oyen.forEach(g => g()); },   // igual que la rifa: se lee, no se guarda
      // Toma lo que dicen las primadas de años anteriores: cambia lo que figura de cada uno y, en lo mismo, su saldo.
      tomarPrimadas() { const l = select.noCuadra().primadas; if (!l.length) return 0; const historial = JSON.parse(JSON.stringify(st.historial || {})); let movs = st.movs.slice(); const van = [];
        l.forEach(p => { const y = historial[p.anio] = historial[p.anio] || {}, h = y[p.personaId] = y[p.personaId] || {}; if ((h.primada || 0) !== p.fondo) falla('primadas'); h.primada = p.app;
          const i = movs.findIndex(m => m.tipo === 'inicial' && m.personaId === p.personaId), m = i < 0 ? { id: nuevoId(), tipo: 'inicial', fecha: st.inicio.fecha, personaId: p.personaId, monto: 0 } : Object.assign({}, movs[i]); m.monto -= p.dif; if (m.monto < 0) falla('primadas'); if (i < 0) movs.push(m); else movs[i] = m; van.push(m); });
        cambio({ historial, movs: sinDaño(movs) }, { historial, movs: van }); st.problemas = st.problemas.filter(p => p.que !== 'primada'); oyen.forEach(g => g()); return l.length; },
      traer(x) { Object.assign(st, x); memo = null; oyen.forEach(g => g()); },   // lo que llegó de otro celular, ya junto con lo de acá: no se vuelve a guardar
      hoyEs(f) { st.hoy = f; memo = null; oyen.forEach(g => g()); solo(); },   // pasar de día no es un cambio: no se guarda
      // Los números se sacan UNA vez: volver a tocar solo le da número a quien no tenía. Nadie puede repetir el sorteo hasta que le guste.
      sortear(mes) { const r = rifa(mes); if (st.rifas || r.sorteo || st.hoy > r.fecha) falla('tarde'); const [y, m] = mes.split('-').map(Number), ant = m === 1 ? (y - 1) + '-12' : y + '-' + String(m - 1).padStart(2, '0');
        const numeros = Rifa.numeros(st.personas.map(p => p.id), r.numeros, st.numeros[ant]); cambio({ numeros: Object.assign({}, st.numeros, { [mes]: numeros }) }, { numeros: { mes, numeros } }); },
      resultado(mes, s) { if (!/^\d{4}$/.test(s.numero || '')) falla('cuatro'); if (!s.fecha || s.fecha > st.hoy) falla('futuro'); if (!Rifa.sirve(mes, s)) falla('otra-rifa'); if (rifa(mes).pagada) falla('jugada'); cambio({ sorteos: Object.assign({}, st.sorteos, { [mes]: s }) }, { sorteo: { mes, s } }); },
      // ---- preparar el fondo, una sola vez ----
      paso(k, si) { const hechos = st.arranque.hechos.filter(x => x !== k).concat(si === false ? [] : k), arranque = { hechos }; cambio({ arranque }, { arranque }); },
      empezar() { cambio({ arranque: null }, { arranque: null }); },
      // Las primeras reglas rigen desde siempre: todavía no hay nada que respetar.
      primerasReglas(r) { if (![r.gasto, r.cuotaRifa].every(v => Number.isSafeInteger(v) && v >= 0)) falla('monto'); if (!(r.tasa >= 0 && r.tasa <= 20)) falla('tasa');
        const reglas = [Object.assign({ desde: '2000-01' }, Fondo.REGLAS, r)]; sinDaño(st.movs, null, reglas); cambio({ reglas }, { reglas }); actions.paso('reglas'); },
      // Lo que había al empezar. Reemplaza lo que se haya escrito antes; nadie queda contado dos veces.
      ponerSaldos(x) { if (!x.mes || ![mesHoy(), sigue(mesHoy())].includes(x.mes) && x.mes !== (st.inicio || {}).mes) falla('mes'); const inicio = st.inicio && st.inicio.mes === x.mes ? st.inicio : { mes: x.mes, fecha: x.mes === mesHoy() ? x.mes + '-01' : st.hoy };
        if (inicio !== st.inicio && select.inicioFijo()) falla('mes'); if (st.movs.some(m => m.tipo === 'aporte' && mesDe(m) < x.mes && !(st.inicio && m.fecha >= st.inicio.fecha))) falla('con-historia');
        const pone = st.personas.map(p => [{ personaId: p.id }, x.saldos[p.id]]).concat([[{ para: 'rifa', nota: 'Rifa acumulada' }, x.rifa], [{ para: 'administracion', nota: 'Administración' }, x.administracion]]);
        if (pone.every(y => y[1] == null)) falla('saldos-vacio'); pone.forEach(([q, v]) => { if (v != null && (!Number.isSafeInteger(v) || v < 0)) falla('saldo-mal', q); });
        const era = st.movs.filter(m => m.tipo === 'inicial'), l = pone.filter(y => y[1] > 0).map(([q, v]) => Object.assign({ id: (era.find(m => m.personaId === q.personaId && m.para === q.para) || { id: nuevoId() }).id, tipo: 'inicial', fecha: inicio.fecha, monto: v }, q)), van = new Set(l.map(m => m.id));
        const movs = l.concat(st.movs.filter(m => m.tipo !== 'inicial')); try { sinDaño(movs); } catch (e) { falla(e.que === 'rojo' ? 'saldos-cortos' : e.que); }
        const hasta = Object.assign({}, st.hasta); Object.keys(x.hasta || {}).forEach(id => { if (/^\d{4}-\d\d$/.test(x.hasta[id])) hasta[id] = x.hasta[id]; });
        cambio({ movs, inicio, hasta }, { hasta, movs: l, quitar: era.filter(m => !van.has(m.id)).map(m => m.id), inicio }); if (st.arranque) actions.paso('saldos'); },
      anotar(z) { const m = conMes(conLugar(z)), x = revisar(Object.assign({ id: nuevoId() }, m)); cambio({ movs: st.movs.concat(x) }, { movs: [x] }); return x.id; },
      // Una entrega que cubre varios meses: un ahorro por mes, todos o ninguno, con el día en que llegó la plata.
      anotarCubre(m, meses) { if (!m.monto) falla('monto'); if (!meses.length) falla('varios'); if (!m.fecha) falla('fecha'); const l = marcada(cubrir(m, meses).map(x => revisar(Object.assign({ id: nuevoId() }, x)))); cambio({ movs: sinDaño(st.movs.concat(l), null, null, true) }, { movs: l }); return l[0].id; },
      // Varias personas que entregan juntas: todas o ninguna. l = [{ m, meses }]
      anotarJuntos(l) { const t = []; l.forEach(({ m, meses }) => { if (!m.monto) falla('monto'); if (!meses.length) falla('varios'); if (!m.fecha) falla('fecha'); t.push(...marcada(cubrir(m, meses).map(x => revisar(Object.assign({ id: nuevoId() }, x))))); }); cambio({ movs: sinDaño(st.movs.concat(t), null, null, true) }, { movs: t }); return t.length; },
      // Corregir una entrega: cada mes que sigue conserva su movimiento; los demás salen y entran de una sola vez.
      corregirEntrega(id, m, meses) { const g = grupo(id), q = ids(g); if (!g.length) falla('origen'); if (!m.monto) falla('monto'); if (!meses.length) falla('varios'); if (!m.fecha) falla('fecha');
        const x = Object.assign({}, g[0], m, { personaId: g[0].personaId }); ['id', 'mes', 'adelanto', 'sinDia', 'entrega'].forEach(k => delete x[k]);
        const l = marcada(sinEsos(q, () => cubrir(x, meses).map(y => revisar(Object.assign({}, y, { id: (g.find(z => mesDe(z) === mesDe(y)) || { id: nuevoId() }).id })))), g[0].entrega), i = st.movs.findIndex(y => q.includes(y.id)), movs = menos(q); movs.splice(i, 0, ...l);
        cambio({ movs: sinDaño(movs, id, null, true) }, { movs: l, quitar: q.filter(k => !l.some(y => y.id === k)) }); },
      anotarVarios(z) { const m = conMes(z), v = varios(m); if (!v) falla('monto'); const l = partido(m, v).map(x => revisar(Object.assign({ id: nuevoId() }, x))); cambio({ movs: sinDaño(st.movs.concat(l), null, null, true) }, { movs: l }); return v.meses; },
      // Un valor por persona; vacío = sin definir. Rige de ahora en adelante: no toca lo ya anotado.
      ponerBases(x) { const bases = Object.assign({}, st.bases), R = Fondo.vigente(st.reglas, mesHoy()), min = R.gasto + R.cuotaRifa;
        Object.keys(x).forEach(id => { const v = x[id]; if (!st.personas.some(p => p.id === id)) falla('persona'); if (v == null) { delete bases[id]; return; } if (!Number.isSafeInteger(v) || v <= 0) falla('base-mal', { personaId: id }); if (v <= min) falla('base-chica', { personaId: id, minimo: min }); bases[id] = v; });
        cambio({ bases }, { bases }); },
      // Solo se guarda cuando cuadra, con la foto de ese momento: la próxima vez se busca solo en lo que cambió.
      cuadrar(hay) { if (!Number.isSafeInteger(hay) || hay < 0) falla('monto'); if (hay !== cuentas().caja) falla('no-cuadra'); const cuadre = { fecha: st.hoy, monto: hay, visto: foto() }; cambio({ cuadre }, { cuadre }); },
      // Corregir o quitar recalcula todo lo que vino después; si faltaría plata en la caja, no se hace.
      corregir(id, m) { const i = st.movs.findIndex(x => x.id === id), x = conLugar(Object.assign({}, st.movs[i], m, { id })); if (i < 0) falla('origen'); if (m.fecha && x.sinDia) delete x.sinDia;
        revisar(x, id); const l = st.movs.slice(); l[i] = x; cambio({ movs: l }, { movs: [x] }); },
      // Quitar devuelve lo que salió, para poder deshacerlo tal cual.
      quitar(id) { const g = grupo(id), q = ids(g); if (!g.length) falla('origen'); const lugar = st.movs.findIndex(x => q.includes(x.id)); cambio({ movs: sinDaño(menos(q), id, null, true) }, { quitar: q }); return { movs: g, lugar }; },
      reponer(x) { const l = x.movs.filter(m => !select.mov(m.id)); if (!l.length) return; const movs = st.movs.slice(); movs.splice(Math.min(x.lugar, movs.length), 0, ...l); cambio({ movs: sinDaño(movs, null, null, true) }, { movs: l }); },
      // Un toque: entregó lo de siempre, hoy.
      recibir(personaId, mes) { const monto = select.sugerido(personaId); if (!monto) falla('monto'); return actions.anotar(Object.assign({ tipo: 'aporte', personaId, fecha: st.hoy, monto }, mes && mes !== mesAhorro() ? { mes } : {})); },
      // Varios a la vez: entran todos o ninguno.
      recibirVarios(ids) { const l = [...new Set(ids)].map(id => { const monto = select.sugerido(id); if (!st.personas.some(p => p.id === id)) falla('persona'); if (!monto) falla('monto'); return conMes({ id: nuevoId(), tipo: 'aporte', personaId: id, fecha: st.hoy, monto }); });
        cambio({ movs: sinDaño(st.movs.concat(l), null, null, true) }, { movs: l }); },
      // Si este mes ya hay pagos (o alguno pagó por adelantado), rige desde el siguiente: a quien ya pagó no se le cambia la cuenta.
      cambiarReglas(r, d) { d = d || select.rigeDesde(); if (![select.rigeDesde(), select.valoresDesde()].includes(d)) falla('fecha'); const x = Object.assign({}, Fondo.vigente(st.reglas, d), r, { desde: d }); if (![x.cuotaRifa, x.gasto].every(v => Number.isSafeInteger(v) && v >= 0)) falla('monto'); if (!(x.tasa >= 0 && x.tasa <= 20)) falla('tasa'); if (!['saldo', 'dias'].includes(x.base)) falla('base'); const reglas = st.reglas.filter(y => y.desde < d).concat(x, st.reglas.filter(y => y.desde > d).map(y => Object.assign({}, y, r))); sinDaño(st.movs, null, reglas); cambio({ reglas }, { reglas }); },
      // El Excel pasa por las mismas reglas que un formulario. Lo imposible no entra ('no') y lo raro pide un toque ('raro').
      proponer(hojas, op) {
        op = op || {}; const ac = op.aceptar || new Set(), r = ExcelEntender.entender(hojas, st.personas, st.movs, Object.assign({}, op, { alias: Object.assign({}, st.alias, op.alias) })), nuevos = () => r.filas.filter(x => x.estado === 'nuevo'), duda = (x, motivo, mas) => Object.assign(x, { estado: 'duda', motivo }, mas), suyos = {};
        r.filas.filter(x => x.estado === 'cambia').forEach(x => { const l = select.aportesDe(x.mov.personaId, mesDe(x.mov)); x.puede = l.length === 1; if (x.puede && ac.has(x.clave)) x.cambiar = l[0].id; });
        nuevos().forEach(x => { if (x.mov.tipo === 'aporte') (suyos[x.mov.personaId] = suyos[x.mov.personaId] || []).push(x.mov.monto); });
        nuevos().forEach(x => { const m = x.mov, y = raroMonto(m, m.tipo === 'aporte' ? suele(m.personaId) || (suyos[m.personaId].length > 2 ? masRepetido(suyos[m.personaId]) : null) : null, Fondo.vigente(st.reglas, mesDe(m)));
          if (m.fecha > st.hoy || mesDe(m) > mesHoy()) duda(x, 'no', { porque: { que: 'futuro' } }); else if (+m.fecha.slice(0, 4) < +st.hoy.slice(0, 4) - 10) duda(x, 'no', { porque: { que: 'lejana' } }); else if (st.inicio && (mesDe(m) < st.inicio.mes || (!m.sinDia && m.fecha < st.inicio.fecha))) duda(x, 'no', { porque: { que: 'en-saldos' } });
          else if (m.tipo === 'prestamo') duda(x, 'no', { porque: { que: 'a-mano' } }); else if (y && !ac.has(x.clave + '|raro')) duda(x, 'raro', { porque: y }); });
        // Los retiros, de a uno y en orden: el que deje a alguien o a la caja en rojo no entra.
        const con = nuevos().map((x, i) => Object.assign({ id: 'x' + i }, x.mov)); if (daño(st.movs.concat(con))) { let l = st.movs.concat(nuevos().filter(x => x.mov.tipo === 'aporte').map((x, i) => Object.assign({ id: 'a' + i }, x.mov)));
          nuevos().filter(x => x.mov.tipo !== 'aporte').sort((a, b) => a.mov.fecha.localeCompare(b.mov.fecha)).forEach((x, i) => { const n = l.concat(Object.assign({ id: 'z' + i }, x.mov)); if (daño(n)) duda(x, 'no', { porque: { que: 'no-hay' } }); else l = n; }); }
        return r; },
      // Los nombres que se aclararon se recuerdan solo si se guardó.
      importar(filas, alias) { const l = filas.filter(x => x.estado === 'nuevo').map(x => Object.assign({ id: nuevoId() }, x.mov)), c = filas.filter(x => x.cambiar).map(x => Object.assign({}, select.mov(x.cambiar), { monto: x.mov.monto })), van = new Set(c.map(x => x.id)); if (l.some(m => m.fecha > st.hoy || mesDe(m) > mesHoy())) falla('futuro'); if (st.inicio && l.some(m => mesDe(m) < st.inicio.mes)) falla('antes-inicio', st.inicio);
        const movs = sinDaño(st.movs.map(m => van.has(m.id) ? c.find(x => x.id === m.id) : m).concat(l), null, null, true), suyo = Object.assign({}, st.alias, alias); cambio({ movs, alias: suyo }, { movs: l.concat(c), alias: suyo }); return l.length + c.length; }
    };
    solo();
    return { select, actions, subscribe: f => { oyen.push(f); } };
  }
  root.FondoStore = { crear };
  if (typeof module !== 'undefined' && module.exports) module.exports = { FondoStore: root.FondoStore };
})(typeof window !== 'undefined' ? window : globalThis);
const { FondoStore } = globalThis;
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

// ── El pedido del reloj ───────────────────────────────────────────────────────
// Entra con la sesión PROPIA de quien usa el reloj: la base decide si administra y revisa que todo cuadre. Acá no hay llave de servicio.
const responde = (c, status = 200) => new Response(JSON.stringify(c), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });

export async function atender(req, pedir = fetch, ahora = () => Date.now()) {
  if (req.method !== 'POST') return responde({ error: 'method' }, 405);
  const token = req.headers.get('Authorization') || ''; if (!/^Bearer .+/.test(token)) return responde({ error: 'token' }, 401);
  const url = Deno.env.get('SUPABASE_URL'), llave = Deno.env.get('SUPABASE_ANON_KEY');
  const nube = async (donde, cuerpo) => {
    const r = await pedir(url + '/rest/v1/' + donde, { method: cuerpo ? 'POST' : 'GET', headers: { apikey: llave, Authorization: token, 'Content-Type': 'application/json' }, ...(cuerpo ? { body: JSON.stringify(cuerpo) } : {}) });
    const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch { /* no es JSON */ }
    if (!r.ok) { const e = new Error((j && j.message) || 'nube'); e.status = r.status; throw e; } return j;
  };
  try {
    let q = null; try { q = JSON.parse(await req.text() || 'null'); } catch { return responde({ error: 'pedido' }, 400); }
    if (await nube('rpc/is_admin', {}) !== true) return responde({ admin: false }, 200);
    const hoy = new Date(ahora() - 5 * 36e5).toISOString().slice(0, 10);   // el día de Colombia
    const [personas, rifas, juegan, cruce] = await Promise.all([nube('personas?select=id,nombre,estado,oculta&order=nombre'), nube('rifas?select=id,fecha,segura,numeros,sorteo'), nube('rifas_juegan?select=mes,dia,personas'), nube('rpc/fondo_cruce', {})]);
    const cargar = async () => { const f = (await nube('fondo_prueba?select=rev,datos&id=eq.1'))[0]; if (!f || !f.datos || f.datos.v !== 1 || !Array.isArray(f.datos.movs)) throw new Error('datos'); return { rev: f.rev, datos: f.datos, personas, rifas, juegan, primadas: (cruce && cruce.primadas) || [], hoy }; };
    let x = await cargar(), quedo = null;
    if (q && q.hacer) for (let i = 0; !quedo; i++) {
      let r; try { r = aplicar(x, q.hacer); } catch (e) { quedo = { no: e.no || e.que || 'cuentas' }; if (!e.no && !e.que) console.error('[reloj-fondo]', e.message); break; }
      if (r.ya) { quedo = { ok: 'ya' }; break; }
      let rev; try { rev = await nube('rpc/fondo_prueba_guardar', { p_rev: x.rev, p_datos: r.datos }); } catch (e) { if (/no-cuadra/.test(e.message)) { quedo = { no: 'no-cuadra' }; break; } throw e; }
      if (rev) { quedo = { ok: 'si' }; x = { ...x, rev, datos: r.datos }; break; }
      if (i === 5) throw new Error('ocupado');
      x = await cargar();   // otro teléfono guardó en medio: se vuelve a mirar y se repite
    }
    return responde({ admin: true, ...lista(abrir(x)), ...(quedo ? { quedo } : {}) });
  } catch (e) {
    if (e.status === 401) return responde({ error: 'token' }, 401);
    console.error('[reloj-fondo]', e.message); return responde({ error: 'internal' }, 503);
  }
}
if (import.meta.main) Deno.serve(r => atender(r));
