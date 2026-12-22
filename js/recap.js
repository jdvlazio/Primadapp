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

  let el = null, fin = null;
  function cerrar() { if (!el) return; fin(); el.remove(); el = null; }

  function abrir(R, op) {
    cerrar();
    const nom = op.nombre, gente = R.gente, C = gente.length, V = R.veces, yo = R.yo;
    const quieto = !!(root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches);
    const duenos = V.flatMap(v => v.casa), px = R.proxima && R.proxima.casa.length ? R.proxima : null;
    // Puntos: uno por persona y unos sueltos (los que completan la P, quien organizó dos veces, quien es nuevo en la próxima).
    const total = Math.max(C, P.length) + duenos.length + (px ? px.casa.length : 0);
    el = document.createElement('div');
    el.className = 'rc'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.tabIndex = -1; el.setAttribute('aria-label', 'Nuestro ' + R.anio + ' en primadas');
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
      q(0); const z = performance.now() + 1000, aca = u;
      (function f() { if (!el || u !== aca) return; const r = Math.min(1, Math.max(0, (performance.now() - z) / 1300)); q(Math.round(R.ganancia * (1 - Math.pow(1 - r, 3)))); if (r < 1) requestAnimationFrame(f); })();
    });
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
      + pie('Gracias por este año juntos.', 3.3, 122) + '<button class="bt up" style="--d:4" data-rc="compartir">Compartir en el grupo</button>', () => {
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
    function luego(f, ms) { tt.push(setTimeout(f, ms)); }
    function po(i, x, y, e, o, r) { const s = D[i].style; s.transitionDelay = (r || 0) + 's,0s,0s'; s.transform = `translate(${x}px,${y}px) scale(${e})`; s.opacity = o == null ? 1 : o; }
    function co(i, h) { D[i].style.background = E[u][h ? 3 : 2]; }
    // Los que no participan de esta pantalla se desvanecen donde están.
    function sueltos(desde, menos) { for (let i = desde; i < total; i++) if (!menos || !menos.includes(i)) { D[i].style.transitionDelay = '0s'; D[i].style.opacity = 0; } }
    function cabe(n, f, ancho, alto) {   // baja la letra hasta que quepa: ningún nombre se corta
      n.style.fontSize = f + 'px'; n.style.display = 'inline-block';
      while (f > 11 && (n.scrollWidth > ancho || (alto && n.offsetHeight > alto) || n.offsetWidth > ancho)) n.style.fontSize = --f + 'px';
    }
    function ir(k) {
      u = Math.max(0, Math.min(E.length - 1, k)); clearTimeout(t); tt.forEach(clearTimeout); tt = [];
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
      if (u < E.length - 1 && !quieto) t = setTimeout(() => ir(u + 1), x[4]);
    }
    // Escala el escenario entero; en un teléfono con muesca se corre lo justo para no quedar debajo.
    function medir() {
      const g = getComputedStyle(el), sa = n => parseFloat(g.getPropertyValue(n)) || 0;
      const arr = Math.max(0, sa('padding-top') - 12), aba = Math.max(0, sa('padding-bottom') - 28), w = root.innerWidth, hh = root.innerHeight - arr - aba, z = Math.min(w / 390, hh / 844);
      ap.style.top = arr + (hh - 844 * z) / 2 + 'px'; ap.style.transform = `scale(${z})`; ap.style.setProperty('--z', z);
    }
    const tecla = ev => { if (ev.key === 'Escape') { cerrar(); op.alSalir(); } else if (ev.key === 'ArrowRight') sigue(); else if (ev.key === 'ArrowLeft') ir(u - 1); };
    const oculto = () => { if (document.visibilityState === 'hidden') { clearTimeout(t); tt.forEach(clearTimeout); } else ir(u); };   // al volver, la pantalla empieza de nuevo
    const sigue = () => { if (u < E.length - 1) ir(u + 1); }, nacio = Date.now();
    el.addEventListener('click', ev => {
      if (ev.detail && Date.now() - nacio < 350) return;   // el segundo toque de un doble toque al abrir
      const b = ev.target.closest('[data-rc]');
      if (!b) { if (ev.clientX < root.innerWidth * .3) ir(u - 1); else sigue(); return; }
      if (b.dataset.rc === 'antes') { ir(u - 1); return; }
      if (b.dataset.rc === 'luego') { sigue(); return; }
      if (b.dataset.rc === 'compartir') { op.alCompartir(); return; }
      cerrar(); op.alSalir(ev);
    });
    root.addEventListener('resize', medir); document.addEventListener('keydown', tecla); document.addEventListener('visibilitychange', oculto);
    const tapado = [...document.body.children].filter(n => n !== el && (n.classList.contains('app') || n.id === 'overlay')); tapado.forEach(n => n.setAttribute('inert', ''));
    fin = () => { tapado.forEach(n => n.removeAttribute('inert')); clearTimeout(t); tt.forEach(clearTimeout); root.removeEventListener('resize', medir); document.removeEventListener('keydown', tecla); document.removeEventListener('visibilitychange', oculto); };
    medir(); el.focus({ preventScroll: true });
    ir(0);
  }

  root.Recap = { abrir, cerrar };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.Recap;
})(typeof window !== 'undefined' ? window : globalThis);
