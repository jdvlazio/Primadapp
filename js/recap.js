/* ============================================================
   RECAP — el año de primadas contado en pantalla completa (dic 2026).
   Un punto por persona: los mismos puntos forman la P, se sientan a la mesa, se vuelven lista y terminan juntos.
   Recibe los datos ya calculados (Store.select.recap): acá no se lee ni se escribe estado.
   ============================================================ */
(function (root) {
  'use strict';
  const esc = t => root.Util.esc(t);
  const N = ['cero', 'una', 'dos', 'tres', 'cuatro', 'cinco', 'seis', 'siete', 'ocho', 'nueve', 'diez', 'once', 'doce'];
  const num = n => N[n] || String(n);
  const cap = t => t.charAt(0).toUpperCase() + t.slice(1);
  // "Paulis, Juanfer y Santi" · "Juanfer e Isabella"
  const lista = a => a.length < 2 ? (a[0] || '') : a.slice(0, -1).join(', ') + (/^h?[ií]/i.test(a[a.length - 1]) ? ' e ' : ' y ') + a[a.length - 1];
  const mes = ym => root.Util.monthName(ym).toLowerCase();
  // Las 26 casillas de la P del ícono. Es un dibujo: si hay menos gente, la completan puntos sueltos.
  const P = ['XXXXX.', 'XX..XX', 'XX..XX', 'XXXXX.', 'XX....', 'XX....', 'XX....', 'XX....'].flatMap((f, y) => [...f].flatMap((c, x) => c === 'X' ? [[x, y]] : []));
  const AMBAR = 'var(--amber)', NOCHE = 'var(--paper)', CLARO = 'var(--ink)', TEAL = 'var(--accent)', BOSQUE = '#0f4640';

  let vivo = null;
  function cerrar() { if (vivo) { const v = vivo; vivo = null; v.quitar(); } }
  function abrir(R, op) { cerrar(); vivo = montar(R, op); }
  const RELOJ = { poner: (f, ms) => setTimeout(f, ms), quitar: i => clearTimeout(i), ahora: () => performance.now(), cuadro: f => requestAnimationFrame(f) };

  // Con `op.reloj` es el del video (js/recap-video.js): escondido, sin botones, y el tiempo lo lleva quien lo graba.
  function montar(R, op) {
    const video = !!op.reloj, rj = op.reloj || RELOJ;
    let el = null, fin = () => {};
    const nom = op.nombre, gente = R.gente, C = gente.length, V = R.veces, yo = R.yo;
    const quieto = !video && !!(root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches);
    const duenos = V.flatMap(v => v.casa), px = R.proxima && R.proxima.casa.length ? R.proxima : null;
    // Puntos: uno por persona y unos sueltos (los que completan la P, quien organizó dos veces, quien es nuevo en la próxima).
    const total = Math.max(C, P.length, R.fondo ? R.fondo.personas.length + 17 : 0) + duenos.length + (px ? px.casa.length : 0);
    el = document.createElement('div');
    el.className = video ? 'rc rcv' : 'rc'; if (video) { el.setAttribute('aria-hidden', 'true'); el.setAttribute('inert', ''); } else { el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); } el.tabIndex = -1; el.setAttribute('aria-label', 'Nuestro ' + R.anio + ' en primadas');
    const seccion = (html, extra) => `<section class="s">${html}${extra || ''}</section>`;
    const pie = (t, d, b) => `<p class="p up ab" style="bottom:${b || 44}px;--d:${d}">${t}</p>`;
    const cuantas = num(V.length) + (V.length === 1 ? ' primada' : ' primadas');
    const pasos = V.slice(1).filter(v => v.nuevos.length);

    /* ---- lo que dice la pantalla de cada quien ---- */
    let mio = '', mioT = '';
    if (yo) {
      const una = yo.veces === 1, k = yo.con.length;
      mioT = `${esc(nom(yo.id))}, ${una ? 'en ' + mes(yo.primera.mes) : 'este año'}<br>te viste con<br>${k} ${k === 1 ? 'persona' : 'personas'}.`;
      if (una) {
        const c = yo.primera.casa, otros = c.filter(id => id !== yo.id).map(id => esc(nom(id)));
        mio = yo.grande ? `Fue la primada más grande del año: ${yo.primera.personas.length} en el mismo lugar.`
          : c.includes(yo.id) ? 'Esa primada la organizaste vos' + (otros.length ? ', con ' + lista(otros) : '') + '.'
          : otros.length ? `Esa primada la ${otros.length > 1 ? 'organizaron' : 'organizó'} ${lista(otros)}.` : '';
        if (px && !px.casa.includes(yo.id)) mio += ` Ojalá nos veamos en ${mes(px.mes)}.`;
      } else if (yo.mas.length) {
        const q = lista(yo.mas.map(id => esc(nom(id))));
        mio = `Con ${q} coincidiste ${yo.masVeces === V.length ? 'las ' + num(V.length) + ' veces' : num(yo.masVeces) + ' veces'}.`;
      } else mio = `En ${lista(V.filter(v => v.personas.includes(yo.id)).map(v => mes(v.mes)).filter((m, i, a) => a.indexOf(m) === i))}.`;
    }

    /* ---- pantallas: [fondo, tinta, punto, punto destacado, ms, html, al entrar] ---- */
    const paso = Math.min(96, 482 / V.length), junta = paso < 62;
    const E = [];
    const pon = (...x) => E.push(x);
    pon(AMBAR, NOCHE, NOCHE, NOCHE, 5000, `<h1 class="up" style="font-size:52px">En ${R.anio}<br>nos juntamos<br>${num(V.length)} ${V.length === 1 ? 'vez' : 'veces'}.</h1>`, () => {
      const g = 56.6, X = 53.5, Y = 378;
      sueltos(P.length);
      P.forEach(([x, y], i) => { D[i].style.transition = 'none'; po(i, X + x * g, Y + y * g + (quieto ? 0 : 620), 1.27); });
      if (quieto) return;
      void ap.offsetWidth;                       // que arranquen desde abajo, no desde donde estaban
      P.forEach(([x, y], i) => { D[i].style.transition = 'transform .95s cubic-bezier(.16,1,.3,1)'; po(i, X + x * g, Y + y * g, 1.27); D[i].style.transitionDelay = (.75 + y * .1 + x * .05) + 's'; });
    });
    pon(NOCHE, CLARO, AMBAR, AMBAR, 6500, `<h1 class="up">${cap(num(V.length))} veces,<br>alguien<br>nos reunió.</h1>`
      + V.map((v, i) => `<div class="casa up${junta ? ' junta' : ''}" style="top:${258 + i * paso}px;right:${36 + v.casa.length * 37}px;--d:${.5 + i * .35}"><span>${cap(mes(v.mes))}</span><b>${lista(v.casa.map(id => esc(nom(id))))}</b></div>`).join('') + pie('Gracias por juntarnos.', 2.6, 48), () => {
      for (let i = 0; i < total; i++) po(i, 195, 900, .6, 0);
      const usados = new Set(); let s = Math.max(C, P.length);
      V.forEach((v, f) => v.casa.forEach((id, j) => { const k = gente.indexOf(id), i = k < 0 || usados.has(k) ? s++ : k; usados.add(i);
        po(i, 345 - (v.casa.length - 1 - j) * 37, 258 + f * paso + (junta ? 12 : 24), junta ? .7 : .85, 1, .6 + f * .35); }));
    });
    if (pasos.length) pon(BOSQUE, CLARO, TEAL, AMBAR, 2500 + pasos.length * 1750, '<h1 class="up">Y la mesa se fue agrandando.</h1><div class="mesa"></div><div class="cu"><b></b>en el año</div><div class="ab lleg"></div>', s => {
      const texto = (a, b) => { const l = b.length; s.querySelector('.lleg').innerHTML = `<div class="up"><p class="p">${a}</p><p class="p" style="font-size:${l > 75 ? 17 : l > 46 ? 21 : 26}px;letter-spacing:-.02em;line-height:1.2">${b}</p></div>`; };
      const mesa = (c, nuevos) => {
        const r = Math.min(150, 56 + c * 3.6), e = Math.min(.85, (2 * Math.PI * r / c - 2) / 40);
        s.querySelector('.cu b').textContent = c;
        s.querySelector('.mesa').style.cssText = `width:${2 * r - 52}px;height:${2 * r - 52}px;margin:${26 - r}px`;
        sueltos(C);
        gente.forEach((id, i) => { co(i, nuevos.includes(id)); if (i < c) { const a = -Math.PI / 2 + i / c * 2 * Math.PI; po(i, 195 + r * Math.cos(a), 437 + r * Math.sin(a), e); } else po(i, i % 2 ? 430 : -40, 300 + (i % 26) * 8, 1, 0); });
      };
      let c = V[0].nuevos.length;
      mesa(c, []); texto(cap(mes(V[0].mes)), `Empezamos ${c}.`);
      pasos.forEach((v, i) => { c += v.nuevos.length; const k = c; luego(() => { mesa(k, v.nuevos); texto(`${i ? 'En' : 'Por primera vez en el año, en'} ${mes(v.mes)}:`, lista(v.nuevos.map(id => esc(nom(id))))); }, 2000 + i * 1750); });
    });
    pon(TEAL, NOCHE, NOCHE, TEAL, 6500, `<h1 class="up" style="font-size:38px">Estos somos<br>los que nos vimos.</h1><div class="nom"></div>` + pie(`${C} personas, en ${cuantas}.`, 1.8), s => {
      const orden = gente.slice().sort((a, b) => nom(a).localeCompare(nom(b), 'es')), filas = Math.ceil(C / 2), g = Math.min(42, 546 / filas), caja = s.querySelector('.nom');
      let f = Math.min(22, g * .55);
      const W = orden.map((id, i) => [id, i < filas ? 54 : 214, 208 + (i % filas) * g]);
      caja.innerHTML = W.map(([id, x, y], i) => `<span class="nn up${yo && id === yo.id ? ' yo' : ''}" style="left:${x}px;top:${y}px;--d:${(.5 + i * .04).toFixed(2)}">${esc(nom(id))}</span>`).join('');
      caja.style.fontSize = f + 'px';
      const ancho = Math.max(1, ...[...caja.children].map(n => n.offsetWidth - (n.classList.contains('yo') ? 44 : 0)));
      if (ancho > 146) caja.style.fontSize = f * 146 / ancho + 'px';   // un nombre nunca se corta: baja la letra de todos
      sueltos(C);
      W.forEach(([id, x, y], m) => { const i = gente.indexOf(id); po(i, x - 17, y, .45, 1, m * .03); if (yo && id === yo.id) co(i, true); });
    });
    if (yo && yo.con.length) pon(CLARO, NOCHE, BOSQUE, AMBAR, 6500, `<h1 class="up">${mioT}</h1><div class="sol"></div><div class="cyo up"><span>${esc(nom(yo.id))}</span></div>` + (mio ? pie(mio, 2) : ''), s => {
      for (let i = 0; i < total; i++) po(i, 195, 480, .4, 0);
      cabe(s.querySelector('.cyo span'), 25, 104, 80);
      const k = yo.con.length, caja = s.querySelector('.sol'), tam = Math.min(19, Math.max(11, 2 * Math.PI * 80 / k * .95));
      caja.style.fontSize = tam + 'px';
      let o = gente.filter(id => yo.con.includes(id));
      // Repartidos: las personas más coincididas no quedan juntas arriba.
      yo.mas.forEach((id, i) => { o = o.filter(x => x !== id); o.splice(Math.round(k * (.12 + i * .24)), 0, id); });
      const grados = i => -90 + (i + .5) / k * 360;
      caja.innerHTML = o.map(id => `<div class="ry${yo.mas.includes(id) ? ' h' : ''}"><span>${esc(nom(id))}</span></div>`).join('');
      const largo = {}; o.forEach((id, i) => { largo[id] = caja.children[i].firstChild.offsetWidth; });
      // Cuánto cabe en cada dirección: a los lados, el borde; arriba, el título; abajo, el texto.
      const arriba = 480 - (84 + s.querySelector('h1').offsetHeight + 14), pp = s.querySelector('p'), abajo = (pp ? 800 - pp.offsetHeight : 800) - 14 - 480;
      const cabeEn = i => { const a = grados(i) * Math.PI / 180, x = Math.abs(Math.cos(a)), y = Math.sin(a); return Math.min(x > .01 ? 167 / x : 1e3, y < 0 ? arriba / -y : y > .01 ? abajo / y : 1e3) - 80; };
      for (let i = 0; i < k; i++) if (largo[o[i]] > cabeEn(i)) {        // el que no cabe cambia de puesto con el más cercano que sirva
        for (let d = 1, ya = false; d < k && !ya; d++) for (const j of [i + d, i - d]) if (!ya && o[j] && largo[o[i]] <= cabeEn(j) && largo[o[j]] <= cabeEn(i)) { [o[i], o[j]] = [o[j], o[i]]; ya = true; }
      }
      const peor = Math.min(1, ...o.map((id, i) => cabeEn(i) / largo[id])); if (peor < 1) caja.style.fontSize = tam * peor + 'px';
      caja.innerHTML = o.map((id, i) => { const a = grados(i), f = a > 90; return `<div class="ry${f ? ' f' : ''}${yo.mas.includes(id) ? ' h' : ''}" style="transform:${f ? `translateX(-170px) rotate(${a - 180}deg);transform-origin:100% 50%` : `rotate(${a}deg)`}"><span style="animation-delay:${(.5 + i * .05).toFixed(2)}s">${esc(nom(id))}</span></div>`; }).join('');
    });
    if (R.ganancia > 0) pon(BOSQUE, CLARO, TEAL, TEAL, 5500, `<h1 class="up">Juntarnos<br>también dejó<br>algo guardado.</h1><div class="ab up" style="bottom:44px;--d:1"><h1 class="pl" style="font-size:62px;letter-spacing:-.03em;margin-bottom:12px">${root.Util.peso(R.ganancia)}</h1><p class="p">para el ahorro común,<br>de las ${cuantas}.</p></div>`, s => {
      sueltos(P.length); P.forEach(([x, y], i) => po(i, 48 + x * 43, 290 + y * 43, .97, 1, (x + y) * .045));
      const t = s.querySelector('.pl'), q = v => { t.textContent = root.Util.peso(v); };
      q(R.ganancia); cabe(t, 62, 334);
      if (quieto) return;
      q(0); const z = rj.ahora() + 1000, aca = u;
      (function f() { if (!el || u !== aca) return; const r = Math.min(1, Math.max(0, (rj.ahora() - z) / 1300)); q(Math.round(R.ganancia * (1 - Math.pow(1 - r, 3)))); if (r < 1) rj.cuadro(f); })();
    });
    /* LO QUE SEMBRAMOS (R.fondo; sin datos, el recap queda como siempre). Un árbol: la copa son los ahorradores, cada uno con su nombre; el tronco y el suelo, los demás.
       Quien entró con su cuenta (F.yo) ve después el mismo árbol con su punto encendido. La plata va en la frase, nunca en una tabla. */
    const F = R.fondo;
    if (F) {
      const plata = root.Util.peso, gA = F.personas.slice().sort((a, b) => nom(a).localeCompare(nom(b), 'es')), n = gA.length, suma = de => de.reduce((t, x) => t + x[1], 0);
      const ix = id => { const k = gente.indexOf(id); return k < 0 ? total - 1 - gA.indexOf(id) : k; };
      // La copa: todos lo más separados posible dentro de un círculo, en espejo, y con el hueco de abajo para el tronco. Se lee por renglones, en orden alfabético.
      const X = 195, CY = 342, RA = 125, SUELO = 622, copa = (() => {
        let mejor = null;
        for (const eje of n % 2 ? [1, 3] : [0, 2]) for (let v = 0, k = (n - eje) / 2; k >= 0 && v < 14; v++) {
          const p = []; for (let i = 0; i < k; i++) { const r = Math.sqrt((i + .7) / k), a = v * .45 + i * 2.39996; p.push([Math.abs(r * Math.cos(a)) + .05, r * Math.sin(a)]); }
          for (let i = 0; i < eje; i++) p.push([0, eje === 1 ? -.9 + v * .13 : i * 1.6 / (eje - 1) - 1]);
          const todos = () => p.flatMap(([x, y], i) => i < k ? [[x * RA, y * RA, i], [-x * RA, y * RA, -1]] : [[0, y * RA, i]]);
          for (let t = 0; t < 900; t++) {
            const g = .05 * (1 - t / 900) + .0005, q = todos();
            const fu = p.map(([x, y], i) => { let a = 0, b = 0; const lejos = (X2, Y2, r) => { const dx = x * RA - X2, dy = y * RA - Y2, l = Math.hypot(dx, dy) || 1, w = Math.pow(r / l, 7) / l; a += dx * w; b += dy * w; }; q.forEach(z => { if (z[2] !== i) lejos(z[0], z[1], 90); }); lejos(0, RA * 1.02, 62); return [a, b]; });
            p.forEach((z, i) => { const m = Math.hypot(...fu[i]) || 1, w = Math.min(m, 1) * g / m; z[0] = i < k ? Math.max(.02, z[0] + fu[i][0] * w) : 0; z[1] += fu[i][1] * w; const l = Math.hypot(z[0], z[1]); if (l > 1) { z[0] /= l; z[1] /= l; } });
          }
          const q = todos(); let sep = 1e3; q.forEach((z, i) => { for (let w = i + 1; w < q.length; w++) sep = Math.min(sep, Math.hypot(z[0] - q[w][0], z[1] - q[w][1])); });
          const nota = Math.min(sep, 1.5 * Math.min(...q.map(z => Math.hypot(z[0], z[1] - RA * 1.02)))); if (!mejor || nota > mejor.nota) mejor = { nota, sep, q };
        }
        const q = mejor.q.map(z => [X + z[0], CY + z[1]]).sort((a, b) => Math.abs(a[1] - b[1]) > 4 ? a[1] - b[1] : a[0] - b[0]);
        return { d: Math.min(74, mejor.sep - 17), q: q.map((z, i) => [gA[i], ...z]) };
      })();
      // La madera: el tronco se afina hacia arriba y las raíces se afinan hacia los lados.
      const madera = []; for (let z = 28, y = SUELO - 14; y - z / 2 > CY + RA * .98 && madera.length < 9;) { madera.push([X, y, z, madera.length]); const w = Math.max(12, z * .88); y -= z / 2 + w / 2 + 4; z = w; }
      let rx = 14; [18, 12, 8, 5].forEach((z, i) => { rx += 4 + z / 2; madera.push([X + rx, SUELO - z / 2, z, i], [X - rx, SUELO - z / 2, z, i]); rx += z / 2; });
      const tramo = (t, a, z) => Math.min(1, Math.max(0, (t - a) / z)), sua = v => v * v * (3 - 2 * v), sale = v => 1 - Math.pow(1 - v, 3), salta = (v, k) => 1 + (k + 1) * Math.pow(v - 1, 3) + k * Math.pow(v - 1, 2), en = (a, b, v) => a + (b - a) * v;
      // El viento: mueve más lo que está más alto, y se calma antes de cambiar de pantalla.
      const aire = (t, dura, x, y, k) => { const f = sua(tramo(t, 3.4, 1.4)) * (1 - sua(tramo(t, dura - 1.1, 1))), a = Math.sin((t - 3.4) * 1.9), h = Math.max(0, (SUELO - y) / 450); return [f * (8 * Math.pow(h, 1.7) * a + h * 1.3 * Math.sin(t * 2.7 + k * 1.9)), f * ((x - X) * .022 * a + h * 1.1 * Math.cos(t * 2.3 + k * 2.3))]; };
      const arbol = (s, dura, mio) => {
        s.querySelectorAll('.pl').forEach(t => cabe(t, 48, 334));
        const caja = s.querySelector('.arb'), d = copa.d, nombres = copa.q.filter(([id]) => !mio || id === mio), grande = d * 1.28;
        caja.innerHTML = nombres.map(([id, x, y]) => `<div class="gr up" style="left:${x - d / 2}px;top:${y - 12}px;width:${d}px"><span>${esc(nom(id))}</span></div>`).join('');
        const T = [...caja.querySelectorAll('span')]; let g = mio ? 21 : 17; T.forEach(z => { cabe(z, g, mio ? grande - 14 : d - 12); g = Math.min(g, parseFloat(z.style.fontSize)); }); T.forEach(z => { z.style.fontSize = g + 'px'; });
        const personas = copa.q.map(([id, x, y], k) => ({ i: ix(id), x, y, z: (mio ? id === mio ? grande : d * .66 : d) / 40, k, id })), usados = personas.map(p => p.i), libres = [...Array(total).keys()].filter(i => !usados.includes(i));
        const palos = madera.map(([x, y, z, k], m) => ({ i: libres[m], x, y, z: z / 40, k, palo: true })), todos = personas.concat(palos), Yo = personas.find(p => p.id === mio);
        const de = todos.map(p => { const st = D[p.i].style, q = (st.transform.match(/-?[\d.]+/g) || [X, SUELO, .3]).map(Number); return [q[0], q[1], q[2], +st.opacity || 0]; });
        sueltos(0, todos.map(p => p.i));
        todos.forEach(p => { D[p.i].style.transition = 'background .7s'; po(p.i, p.x, p.y, p.z); co(p.i, !!mio && p.id === mio); });
        if (quieto || !D[0].animate) return;
        const pasos = Math.round(dura * 30), mover = (el, f) => el.animate([...Array(pasos + 1).keys()].map(q => f(q === pasos ? 1e3 : q / 30)), { duration: dura * 1000, id: 'm', fill: 'backwards' });
        const filas = [...new Set(personas.map(p => Math.round(p.y / 6)))].sort((a, b) => b - a);   // brotan por parejas, de abajo hacia arriba
        const brota = p => p.palo ? 1.2 + p.k * .07 : 1.5 + filas.indexOf(Math.round(p.y / 6)) * .15;
        todos.forEach((p, m) => {
          const [x0, y0, z0, o0] = de[m], a = (m * 7 % 12) * .02, b = brota(p), dist = Yo ? Math.hypot(p.x - Yo.x, p.y - Yo.y) : 0;
          mover(D[p.i], t => {
            let x, y, z, o = 1; const [vx, vy] = t > 99 ? [0, 0] : aire(t, dura, p.x, p.y, p.palo ? 0 : p.k);
            if (mio) {        // el mismo árbol: el punto de esa persona se enciende y la onda llega a los demás
              const v = sua(tramo(t, 0, .6)), c = p.id === mio ? salta(tramo(t, .4, .9), 2.2) : salta(tramo(t, .4 + dist / 700, .7), 1.4), w = p.palo || p === Yo ? 0 : 8 * Math.sin(Math.PI * tramo(t, .5 + dist / 600, .6)) / (dist || 1);
              const mz = p.palo ? p.z : d / 40; x = en(x0, p.x, v) + (Yo ? (p.x - Yo.x) * w : 0); y = en(y0, p.y, v) + (Yo ? (p.y - Yo.y) * w : 0); z = en(en(z0, mz, v), p.z, c); o = en(o0, 1, v);
            } else if (t < b) {   // los puntos caen, se juntan en el suelo y quedan hechos una semilla
              const q = tramo(t, a, .7), v = sua(tramo(t, .8, .35)); x = en(en(x0, X + (x0 - X) * .55, q), X, v); y = en(en(y0, SUELO - 4, q * q) - 16 * Math.sin(Math.PI * tramo(t, a + .7, .22)), SUELO - 14, v); z = en(en(z0, .2, sua(q)), .4, v); o = o0 ? 1 : t > 1.1 ? 1 : 0;
            } else if (p.palo) { const v = salta(tramo(t, b, .6), 1.1); x = en(X, p.x, v); y = en(SUELO - 14, p.y, v); z = en(.4, p.z, sale(tramo(t, b, .5))); }
            else {              // suben por el tronco y salen cada uno a su sitio
              const v = sale(tramo(t, b, 1.05)), w = 1 - v, c = [w * w * w, 3 * w * w * v, 3 * w * v * v, v * v * v];
              x = X * (c[0] + c[1]) + (X + (p.x - X) * .3) * c[2] + p.x * c[3]; y = (SUELO - 14) * c[0] + (CY + RA) * c[1] + ((p.y + CY + RA) / 2) * c[2] + p.y * c[3]; z = en(.26, p.z, salta(tramo(t, b + .52, .75), 1.5));
            }
            return { transform: `translate(${(x + vx).toFixed(2)}px,${(y + vy).toFixed(2)}px) scale(${Math.max(0, z).toFixed(4)})`, opacity: o };
          });
        });
        nombres.forEach(([id], m) => { const p = personas.find(q => q.id === id), b = mio ? .75 : brota(p) + .85; mover(caja.children[m], t => { const [vx, vy] = t > 99 ? [0, 0] : aire(t, dura, p.x, p.y, p.k), v = sale(tramo(t, b, .4)); return { transform: `translate(${vx.toFixed(2)}px,${vy.toFixed(2)}px) scale(${(.6 + .4 * v).toFixed(3)})`, opacity: v }; }); });
      };
      if (suma(F.de) > 0) {
        // La plata, bien grande (Juan, 30 dic 2026): se tiene que leer sin buscarla.
        const cifras = (a, x, b, y, d) => `<div class="ab" style="bottom:42px"><p class="p up" style="--d:${d}">${a}</p><h1 class="pl up" style="--d:${d}">${plata(x)}</h1>` + (y > 0 ? `<p class="p up" style="--d:${d + .5};margin-top:8px">${b}</p><h1 class="pl up" style="--d:${d + .5}">${plata(y)}</h1>` : '') + '</div>';
        pon(TEAL, NOCHE, NOCHE, NOCHE, 8500, `<h1 class="up" style="font-size:38px">Lo que sembramos<br>juntos creció.</h1><div class="arb"></div>` + cifras('Ahorramos', F.ahorrado, 'y además nos dio', suma(F.de), 2.8), s => arbol(s, 8.5));
        const f = F.yo; if (f && gA.includes(f.id) && f.ahorrado > 0) pon(BOSQUE, CLARO, TEAL, AMBAR, 7500, `<h1 class="up" style="font-size:38px">Una parte la<br>sembraste vos.</h1><div class="arb yo"></div>` + cifras('Este año ahorraste', f.ahorrado, 'y además te dio', suma(f.de), 1), s => arbol(s, 7.5, f.id));
      }
    }
    /* La próxima: quienes la organizan, en grande; los demás, chiquitos debajo. Estas posiciones son también el arranque del cierre. */
    const Y = 412, h = px ? px.casa.length : 0, sep = h ? Math.min(115, 334 / h) : 0, gran = h ? Math.min(2.6, (sep - 5) / 40) : 0;
    const ixPx = id => { const i = gente.indexOf(id); return i < 0 ? total - 1 - px.casa.indexOf(id) : i; };
    const resto = px ? gente.filter(id => !px.casa.includes(id)) : [], porFila = 12;
    const sitio = {};
    if (px) {
      px.casa.forEach((id, i) => { sitio[ixPx(id)] = [195 + (i - (h - 1) / 2) * sep, Y, gran]; });
      resto.forEach((id, m) => { const f = Math.floor(m / porFila), n = Math.min(porFila, resto.length - f * porFila); sitio[gente.indexOf(id)] = [195 + (m % porFila - (n - 1) / 2) * 28.5, Y + 98 + f * 28, .5]; });
      const [a, m, d] = (px.fecha || px.mes + '-00').split('-'), cuando = (+d ? `El ${+d} de ` : '') + mes(a + '-' + m) + ' de ' + a;
      pon(AMBAR, NOCHE, NOCHE, NOCHE, 6000, `<h1 class="up">La próxima<br>ya está en camino.</h1><p class="p up" style="--d:.4;margin-top:16px">${cap(cuando)}, con ${lista(px.casa.map(id => esc(nom(id))))}.</p>`
        + px.casa.map((id, i) => `<div class="gr up" style="left:${195 + (i - (h - 1) / 2) * sep - sep / 2}px;width:${sep}px;top:${Y - 12}px;--d:${.9 + i * .15}"><span>${esc(nom(id))}</span></div>`).join('')
        + (px.fecha ? '' : '<h1 class="up ab" style="bottom:44px;--d:1.8;font-size:36px">Pronto anunciamos<br>la fecha.</h1>'), s => {
        s.querySelectorAll('.gr span').forEach(t => cabe(t, 19, sep - 22));
        for (let i = 0; i < total; i++) { const q = sitio[i]; if (q) po(i, q[0], q[1], q[2], 1, q[2] > .5 ? .1 : .1 + (i % 26) * .015); else po(i, 195, Y, .3, 0); }
      });
    }
    const sig = String(+R.anio + 1), igual = [...sig].findIndex((c, i) => c !== R.anio[i]);
    pon(TEAL, NOCHE, NOCHE, NOCHE, 7500, `<h1 class="up">Por más<br>encuentros.</h1><div class="an up" style="--d:1.5" role="img" aria-label="${sig}">${sig.slice(0, igual)}${[...sig].slice(igual).map((c, i) => `<span><i>${R.anio[igual + i]}</i><i>${c}</i></span>`).join('')}</div>`
      + (video ? pie('Gracias por este año juntos.', 3.3, 122) + '<p class="p up ab" style="bottom:44px;--d:4.1;font-size:22px;line-height:1.2;letter-spacing:-.02em">¿Querés ver el tuyo?<br>Entrá a primada.app</p>'
        : pie('Gracias por este año juntos.', 3.3, yo ? 158 : 122) + `<button class="bt up${yo ? ' con-otro' : ''}" style="--d:4" data-rc="compartir">Compartir ${yo ? 'el mío' : 'en el grupo'}</button>` + (yo ? '<button class="bt2 up" style="--d:4.2" data-rc="compartir-todos">Compartir el de todos</button>' : '')), () => {
      // Todos a la mesa. Al ir se cruzan: los puntos se empujan un poco y nunca se montan.
      const cx = 195, cy = 462, ids = [...new Set(gente.map((_, i) => i).concat(px ? px.casa.map(ixPx) : []))], n = ids.length, r = 150, e = Math.min(.85, (2 * Math.PI * r / n - 2) / 40);
      const de = ids.map(i => sitio[i] || [cx, cy, .3]), or = ids.map((_, i) => i).sort((a, b) => Math.atan2(de[a][1] - cy, de[a][0] - cx) - Math.atan2(de[b][1] - cy, de[b][0] - cx));
      const sl = j => { const a = -Math.PI / 2 + j / n * 2 * Math.PI; return [cx + r * Math.cos(a), cy + r * Math.sin(a)]; };
      let mj = [Infinity, 0];
      for (let g = 0; g < n; g++) { const c = or.reduce((z, i, j) => { const q = sl((j + g) % n); return z + (q[0] - de[i][0]) ** 2 + (q[1] - de[i][1]) ** 2; }, 0); if (c < mj[0]) mj = [c, g]; }
      const a = []; or.forEach((i, j) => { a[i] = sl((j + mj[1]) % n); });
      sueltos(0, ids);
      ids.forEach((d, i) => { if (px && !quieto) D[d].style.transition = 'background .6s'; po(d, a[i][0], a[i][1], e); });
      if (!px || quieto || !D[0].animate) return;
      const su = (v, x, y) => { v = Math.min(1, Math.max(0, (v - x) / (y - x))); return v * v * v * (v * (6 * v - 15) + 10); }, KF = ids.map(() => []);
      for (let f = 0; f <= 90; f++) {
        const v = f / 90, m = su(v, .05, 1), q = ids.map((_, i) => { const z = de[i][2]; return [de[i][0] + (a[i][0] - de[i][0]) * m, de[i][1] + (a[i][1] - de[i][1]) * m, z + (e - z) * (z > .5 ? su(v, 0, .5) : su(v, .5, 1))]; });
        for (let k = 0, choca = true; k < 80 && choca; k++) { choca = false; for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
          const dx = q[j][0] - q[i][0], dy = q[j][1] - q[i][1], l = Math.hypot(dx, dy) || 1, x = (q[i][2] + q[j][2]) * 20 + 1.5 - l;
          if (x > .02) { choca = true; const w = x / 2 / l; q[i][0] -= dx * w; q[i][1] -= dy * w; q[j][0] += dx * w; q[j][1] += dy * w; }
        } }
        q.forEach((z, i) => KF[i].push({ transform: `translate(${z[0]}px,${z[1]}px) scale(${z[2]})` }));
      }
      ids.forEach((d, i) => D[d].animate(KF[i], { duration: 1700, id: 'm', fill: 'backwards' }));
    });

    /* ---- armado ---- */
    el.innerHTML = `<div class="ap"><div class="ds" aria-hidden="true">${'<div class="d"></div>'.repeat(total)}</div>${E.map(x => seccion(x[5])).join('')}
      <div class="mk">Primadapp</div><div class="bars" aria-hidden="true">${'<i></i>'.repeat(E.length)}</div>
      <div class="vo" aria-live="polite"></div><button class="vo" data-rc="antes">Anterior</button><button class="vo" data-rc="luego">Siguiente</button>
      <button class="cerrar" data-rc="cerrar" aria-label="Cerrar"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg></button></div>`;
    document.body.appendChild(el);
    const ap = el.querySelector('.ap'), D = [...el.querySelectorAll('.d')], S = [...el.querySelectorAll('.s')], bars = el.querySelector('.bars');
    let u = 0, t = null, tt = [];
    function luego(f, ms) { tt.push(rj.poner(f, ms)); }
    function po(i, x, y, e, o, r) { const s = D[i].style; s.transitionDelay = (r || 0) + 's,0s,0s'; s.transform = `translate(${x}px,${y}px) scale(${e})`; s.opacity = o == null ? 1 : o; }
    function co(i, h) { D[i].style.background = E[u][h ? 3 : 2]; }
    // Los que no participan de esta pantalla se desvanecen donde están.
    function sueltos(desde, menos) { for (let i = desde; i < total; i++) if (!menos || !menos.includes(i)) { D[i].style.transitionDelay = '0s'; D[i].style.opacity = 0; } }
    function cabe(n, f, ancho, alto) {   // baja la letra hasta que quepa: ningún nombre se corta
      n.style.fontSize = f + 'px'; n.style.display = 'inline-block';
      while (f > 11 && (n.scrollWidth > ancho || (alto && n.offsetHeight > alto) || n.offsetWidth > ancho)) n.style.fontSize = --f + 'px';
    }
    function ir(k) {
      u = Math.max(0, Math.min(E.length - 1, k)); rj.quitar(t); tt.forEach(rj.quitar); tt = [];
      const x = E[u];
      S.forEach((s, i) => s.classList.toggle('on', i === u));
      el.style.background = x[0]; el.style.color = x[1];
      bars.style.setProperty('--t', x[4] + 'ms');
      [...bars.children].forEach(b => { b.className = ''; }); void bars.offsetWidth;   // repetir la misma pantalla también reinicia su barra
      [...bars.children].forEach((b, i) => { b.className = i < u ? 'ya' : i === u ? 'va' : ''; });
      D.forEach((d, i) => { if (d.getAnimations) d.getAnimations().forEach(a => { if (a.id === 'm') a.cancel(); }); d.style.transition = ''; co(i, false); });
      const ti = S[u].querySelector('h1'); if (u && ti && !ti.style.fontSize) { let f = 42; while (f > 28 && ti.offsetHeight > f * 1.02 * 3 + 4) ti.style.fontSize = --f + 'px'; }   // un nombre largo no empuja la pantalla
      const vo = el.querySelector('.vo'); vo.textContent = S[u].querySelector('h1').innerHTML.replace(/<br>/g, ' ').replace(/<[^>]*>/g, '');
      x[6](S[u]);
      if (u < E.length - 1 && !quieto) t = rj.poner(() => ir(u + 1), x[4]);
    }
    // Escala el escenario entero; en un teléfono con muesca se corre lo justo para no quedar debajo.
    function medir() {
      const g = getComputedStyle(el), sa = n => parseFloat(g.getPropertyValue(n)) || 0;
      const arr = Math.max(0, sa('padding-top') - 12), aba = Math.max(0, sa('padding-bottom') - 28), w = root.innerWidth, hh = root.innerHeight - arr - aba, z = Math.min(w / 390, hh / 844);
      ap.style.top = arr + (hh - 844 * z) / 2 + 'px'; ap.style.transform = `scale(${z})`; ap.style.setProperty('--z', z);
    }
    const tecla = ev => { if (ev.key === 'Escape') { cerrar(); op.alSalir(); } else if (ev.key === 'ArrowRight') sigue(); else if (ev.key === 'ArrowLeft') ir(u - 1); };
    const oculto = () => { if (document.visibilityState === 'hidden') { rj.quitar(t); tt.forEach(rj.quitar); } else ir(u); };   // al volver, la pantalla empieza de nuevo
    const sigue = () => { if (u < E.length - 1) ir(u + 1); }, nacio = Date.now();
    el.addEventListener('click', ev => {
      if (ev.detail && Date.now() - nacio < 350) return;   // el segundo toque de un doble toque al abrir
      const b = ev.target.closest('[data-rc]');
      if (!b) { if (ev.clientX < root.innerWidth * .3) ir(u - 1); else sigue(); return; }
      if (b.dataset.rc === 'antes') { ir(u - 1); return; }
      if (b.dataset.rc === 'luego') { sigue(); return; }
      if (b.dataset.rc === 'compartir' || b.dataset.rc === 'compartir-todos') { op.alCompartir(b.dataset.rc === 'compartir' && !!yo); return; }
      cerrar(); op.alSalir(ev);
    });
    const dura = E.reduce((s, x, i) => s + (i < E.length - 1 ? x[4] : 8000), 0), foto = E.findIndex(x => x[5].includes(yo ? 'class="sol"' : 'class="nom"'));
    const M = { el, dura, foto: Math.max(0, foto), donde: () => u, quitar() { fin(); el.remove(); el = null; } };
    if (video) { ir(0); return M; }
    root.addEventListener('resize', medir); document.addEventListener('keydown', tecla); document.addEventListener('visibilitychange', oculto);
    const tapado = [...document.body.children].filter(n => n !== el && (n.classList.contains('app') || n.id === 'overlay')); tapado.forEach(n => n.setAttribute('inert', ''));
    fin = () => { tapado.forEach(n => n.removeAttribute('inert')); rj.quitar(t); tt.forEach(rj.quitar); root.removeEventListener('resize', medir); document.removeEventListener('keydown', tecla); document.removeEventListener('visibilitychange', oculto); };
    medir(); el.focus({ preventScroll: true });
    ir(0);
    return M;
  }

  root.Recap = { abrir, cerrar, montar };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.Recap;
})(typeof window !== 'undefined' ? window : globalThis);
