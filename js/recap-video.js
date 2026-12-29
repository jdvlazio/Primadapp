/* ============================================================
   VIDEO DEL RECAP (Juan, 28 dic 2026) — el celular arma el video y lo comparte: un link en el grupo no invitaba a abrirlo.
   No hay una segunda versión del recap: se monta el mismo (js/recap.js) escondido, con un reloj propio que avanza cuadro por
   cuadro, y cada cuadro se copia a un lienzo y se comprime en el teléfono (WebCodecs). Sin servidor y sin bajar nada.
   ============================================================ */
(function (root) {
  'use strict';
  const W = 1080, H = 1920, FPS = 30, Z = H / 844, X0 = (W - 390 * Z) / 2;

  /* ---- reloj propio: los temporizadores y las animaciones solo avanzan cuando se pide ---- */
  function crearReloj() {
    let v = 0, id = 0, R = []; const T = new Map(), base = new WeakMap(), ya = new WeakSet(); let el = null;
    const anima = () => { if (!el) return; for (const a of el.getAnimations({ subtree: true })) {
      if (!base.has(a)) { base.set(a, v); a.pause(); } else if (a.playState === 'finished' || ya.has(a)) continue;
      const t = v - base.get(a), z = a.effect.getComputedTiming().endTime; if (t < z) a.currentTime = t; else if (root.CSSAnimation && a instanceof CSSAnimation) { a.currentTime = z; ya.add(a); } else a.finish();
      if (a.effect.target) a.effect.target.style.setProperty('--rv', v);   // sin este cambio, Safari no vuelve a calcular la opacidad y el texto queda invisible
    } };
    return { poner(f, ms) { T.set(++id, [v + (ms || 0), f]); return id; }, quitar(i) { T.delete(i); }, ahora: () => v, cuadro(f) { R.push(f); }, mirar(n) { el = n; anima(); },
      paso(ms) { const h = v + ms; for (;;) { let s = null; T.forEach((x, k) => { if (x[0] <= h && (!s || x[0] < s[1])) s = [k, x[0], x[1]]; }); if (!s) break; v = Math.max(v, s[1]); T.delete(s[0]); anima(); s[2](); anima(); }
        v = h; R.splice(0).forEach(f => f()); anima(); } };
  }

  /* ---- copiar la pantalla al lienzo ---- */
  const mat = t => (!t || t === 'none') ? null : (t.match(/^matrix\((.+)\)/) || [, '1,0,0,1,0,0'])[1].split(',').map(Number);
  function crearPintor(el, cx) {
    const ap = el.querySelector('.ap'), D = [...el.querySelectorAll('.d')], S = [...el.querySelectorAll('.s')], bars = [...el.querySelectorAll('.bars i')], mk = el.querySelector('.mk');
    const med = document.createElement('canvas').getContext('2d');
    let clave = '', arbol = null, marca = null;
    const MUEVE = n => n.classList.contains('up') || n.classList.contains('ry') || (n.parentElement && n.parentElement.classList.contains('ry')) || (n.tagName === 'I' && n.parentElement.tagName === 'SPAN');
    // Dónde cae cada letra, medido por el navegador con todo ya en su sitio: así sale igual en cualquier celular (y ningún nombre se corta).
    function nodo(n, dx, dy) {
      const cs = getComputedStyle(n); if (cs.display === 'none') return null;
      const o = { n, m: MUEVE(n), op: +cs.opacity, hijos: [], letras: [] };
      if (o.m) { const f = mat(cs.transform); if (f) { dx -= f[4]; dy -= f[5]; } }
      const org = ap.getBoundingClientRect(), r = n.getBoundingClientRect();
      o.x = r.left - org.left + dx; o.y = r.top - org.top + dy; o.w = r.width; o.h = r.height;
      if (o.m) { const q = cs.transformOrigin.split(' ').map(parseFloat); o.ox = o.x + q[0]; o.oy = o.y + q[1]; }
      o.vivo = n.classList.contains('mesa'); o.recorta = cs.overflowX === 'hidden';
      if (o.vivo || !/^rgba\(.*, 0\)$|^transparent$/.test(cs.backgroundColor)) o.fondo = /%/.test(cs.borderTopLeftRadius) ? 1e4 : parseFloat(cs.borderTopLeftRadius) || 0;
      o.fuente = `${cs.fontWeight} ${cs.fontSize} "Instrument Sans", sans-serif`; med.font = o.fuente;
      const mt = med.measureText('Ag'), asc = mt.fontBoundingBoxAscent, alto = asc + mt.fontBoundingBoxDescent;
      n.childNodes.forEach(c => {
        if (c.nodeType === 1) { const h = nodo(c, dx, dy); if (h) o.hijos.push(h); return; }
        if (c.nodeType !== 3) return;
        const g = document.createRange(); let i = 0;
        for (const ch of (root.Intl && Intl.Segmenter ? [...new Intl.Segmenter('es').segment(c.data)].map(s => s.segment) : [...c.data])) {
          g.setStart(c, i); g.setEnd(c, i += ch.length); if (!ch.trim()) continue;
          const b = g.getClientRects()[0]; if (b && b.width) o.letras.push([ch, b.left - org.left + dx, b.top - org.top + dy + asc * b.height / alto]);
        }
      });
      return o;
    }
    function medir(s) {
      const A = el.getAnimations({ subtree: true }).filter(a => a.effect.target && s.contains(a.effect.target) && a.playState !== 'finished').map(a => [a, a.currentTime]);
      A.forEach(([a]) => { a.currentTime = a.effect.getComputedTiming().endTime; });
      const ry = [...s.querySelectorAll('.ry')].map(n => [n, n.style.transform]); ry.forEach(([n]) => { n.style.transform = 'none'; });
      const r = nodo(s, 0, 0);
      ry.forEach(([n, t]) => { n.style.transform = t; }); A.forEach(([a, t]) => { a.currentTime = t; });
      return r;
    }
    const caja = (x, y, w, h, r) => { r = Math.min(r, w / 2, h / 2); cx.beginPath(); cx.moveTo(x + r, y); cx.arcTo(x + w, y, x + w, y + h, r); cx.arcTo(x + w, y + h, x, y + h, r); cx.arcTo(x, y + h, x, y, r); cx.arcTo(x, y, x + w, y, r); cx.closePath(); };
    function dibuja(o, al, solo) {
      const gr = o.n.classList.contains('gr'); if (solo === 'antes' && gr) return; if (solo === 'encima' && !gr && !o.n.classList.contains('s') && !o.n.classList.contains('arb')) return;
      const cs = getComputedStyle(o.n); al *= o.m ? +cs.opacity : o.op; if (al < .004) return;
      cx.save();
      if (o.m) { const q = mat(cs.transform); if (q) { cx.translate(o.ox, o.oy); cx.transform(...q); cx.translate(-o.ox, -o.oy); } }
      cx.globalAlpha = al;
      if (o.vivo) { const k = p => parseFloat(cs[p]) || 0; cx.fillStyle = cs.backgroundColor; caja(k('left') + k('marginLeft'), k('top') + k('marginTop'), k('width'), k('height'), 1e4); cx.fill(); }
      else if (o.fondo != null) { cx.fillStyle = cs.backgroundColor; caja(o.x, o.y, o.w, o.h, o.fondo); cx.fill(); }
      if (o.recorta) { cx.beginPath(); cx.rect(o.x, o.y, o.w, o.h); cx.clip(); }
      if (o.letras.length) { cx.font = o.fuente; cx.fillStyle = cs.color; for (const l of o.letras) cx.fillText(l[0], l[1], l[2]); }
      o.hijos.forEach(h => dibuja(h, al, solo === 'encima' && gr ? null : solo));
      cx.restore();
    }
    return function pintar() {
      const s = S.find(x => x.classList.contains('on')), cs = getComputedStyle(el), k = S.indexOf(s) + s.textContent + s.querySelectorAll('.up').length;
      if (!marca) marca = nodo(mk, 0, 0);
      if (k !== clave) { clave = k; arbol = medir(s); }
      cx.setTransform(1, 0, 0, 1, 0, 0); cx.globalAlpha = 1; cx.fillStyle = cs.backgroundColor; cx.fillRect(0, 0, W, H);
      cx.setTransform(Z, 0, 0, Z, X0, 0); cx.textBaseline = 'alphabetic'; if ('fontKerning' in cx) cx.fontKerning = 'none';
      dibuja(arbol, 1, 'antes');
      for (const d of D) { const c = getComputedStyle(d), a = +c.opacity, q = mat(c.transform); if (a < .004 || !q) continue; cx.globalAlpha = a; cx.fillStyle = c.backgroundColor; cx.beginPath(); cx.arc(q[4], q[5], 20 * Math.abs(q[0]), 0, 7); cx.fill(); }
      dibuja(arbol, 1, 'encima');
      const an = (334 - 5 * (bars.length - 1)) / bars.length; cx.fillStyle = cs.color;
      bars.forEach((b, i) => { const x = 28 + i * (an + 5), q = mat(getComputedStyle(b, '::after').transform), l = q ? q[0] : 1; cx.globalAlpha = .28; caja(x, 18, an, 3, 1.5); cx.fill(); if (l > .001) { cx.globalAlpha = 1; caja(x, 18, an * l, 3, 1.5); cx.fill(); } });
      dibuja(marca, 1);
    };
  }

  /* ---- armar el archivo .mp4 con los cuadros ya comprimidos ---- */
  function mp4(Q, desc, col, total) {
    const u8 = a => a instanceof Uint8Array ? a : Uint8Array.from(a), n4 = n => [n >>> 24 & 255, n >>> 16 & 255, n >>> 8 & 255, n & 255], n2 = n => [n >> 8 & 255, n & 255], tx = t => [...t].map(c => c.charCodeAt(0));
    const junta = L => { const o = new Uint8Array(L.reduce((s, x) => s + x.length, 0)); let i = 0; L.forEach(x => { o.set(x, i); i += x.length; }); return o; };
    const c = (t, ...p) => { p = p.map(u8); return junta([u8(n4(8 + p.reduce((s, x) => s + x.length, 0))), u8(tx(t)), ...p]); };
    const E = 90000, du = E / FPS, N = Q.length, dur = total * du, I = [65536, 0, 0, 0, 65536, 0, 0, 0, 0x40000000].flatMap(n4);
    const pts = Q.map(q => Math.round(q.ts * FPS / 1e6) * du), salto = N < total,   // si el teléfono se saltó algún cuadro, el anterior dura un poco más
      atras = salto ? 0 : Math.max(0, ...pts.map((p, i) => i * du - p));   // si reordena cuadros, se anota
    const orden = !salto && (atras || pts.some((p, i) => p !== i * du)), cl = Q.flatMap((q, i) => q.k ? n4(i + 1) : []);
    const ftyp = c('ftyp', tx('isom'), n4(512), tx('isomiso2avc1mp41'));
    const PR = { bt709: 1, bt470bg: 5, smpte170m: 6 }, TR = { bt709: 1, smpte170m: 6, 'iec61966-2-1': 13 }, MX = { rgb: 0, bt709: 1, bt470bg: 5, smpte170m: 6 };
    const colr = col && col.matrix ? [c('colr', tx('nclx'), n2(PR[col.primaries] || 2), n2(TR[col.transfer] || 2), n2(MX[col.matrix] == null ? 2 : MX[col.matrix]), [col.fullRange ? 128 : 0])] : [];
    const moov = ini => c('moov', c('mvhd', n4(0), n4(0), n4(0), n4(E), n4(dur), n4(65536), n2(256), Array(10).fill(0), I, Array(24).fill(0), n4(2)),
      c('trak', c('tkhd', n4(3), n4(0), n4(0), n4(1), n4(0), n4(dur), Array(16).fill(0), I, n4(W * 65536), n4(H * 65536)),
        ...(atras ? [c('edts', c('elst', n4(0), n4(1), n4(dur), n4(atras), n4(65536)))] : []),
        c('mdia', c('mdhd', n4(0), n4(0), n4(0), n4(E), n4(dur), n2(0x55c4), n2(0)), c('hdlr', n4(0), n4(0), tx('vide'), Array(12).fill(0), tx('Primadapp'), [0]),
          c('minf', c('vmhd', n4(1), Array(8).fill(0)), c('dinf', c('dref', n4(0), n4(1), c('url ', n4(1)))),
            c('stbl', c('stsd', n4(0), n4(1), c('avc1', Array(6).fill(0), n2(1), Array(16).fill(0), n2(W), n2(H), n4(0x480000), n4(0x480000), n4(0), n2(1), Array(32).fill(0), n2(24), [255, 255], c('avcC', desc), ...colr)),
              salto ? c('stts', n4(0), n4(N), pts.flatMap((p, i) => [...n4(1), ...n4((i + 1 < N ? pts[i + 1] : dur) - p)])) : c('stts', n4(0), n4(1), n4(N), n4(du)), ...(orden ? [c('ctts', n4(0), n4(N), pts.flatMap((p, i) => [...n4(1), ...n4(p - i * du + atras)]))] : []),
              c('stss', n4(0), n4(cl.length / 4), cl), c('stsc', n4(0), n4(1), n4(1), n4(N), n4(1)), c('stsz', n4(0), n4(0), n4(N), Q.flatMap(q => n4(q.d.length))), c('stco', n4(0), n4(1), n4(ini)))))));
    const cab = ftyp.length + moov(0).length + 8, peso = Q.reduce((s, q) => s + q.d.length, 0);
    return new Blob([ftyp, moov(cab), u8([...n4(peso + 8), ...tx('mdat')]), ...Q.map(q => q.d)], { type: 'video/mp4' });
  }
  async function ajuste() {
    if (!root.VideoEncoder || !root.VideoFrame || !Element.prototype.getAnimations) return null;
    for (const codec of ['avc1.640028', 'avc1.4d0028', 'avc1.42e028']) {
      const a = { codec, width: W, height: H, bitrate: 6000000, framerate: FPS, latencyMode: 'realtime', avc: { format: 'avc' } };   // sin 'realtime', el motor de Safari se guarda los cuadros y nunca termina; con menos peso, se salta algunos
      try { if ((await VideoEncoder.isConfigSupported(a)).supported) return a; } catch (_) {}
    }
    return null;
  }

  /* Devuelve { blob, video }. Si el celular no sabe armar videos, sale una imagen: la pantalla de esa persona, o la de los nombres. */
  async function armar(R, op, aviso, sigue) {
    const a = await ajuste(); if (!sigue()) return null;
    if (a) try { return await grabar(R, op, aviso, sigue, a); } catch (_) { if (!sigue()) return null; }   // no pudo: sale la imagen
    return grabar(R, op, aviso, sigue, null);
  }
  async function grabar(R, op, aviso, sigue, a) {
    try { await Promise.all([700, 500].map(p => document.fonts.load(p + ' 20px "Instrument Sans"'))); await document.fonts.ready; } catch (_) {}
    if (!sigue()) return null;
    // El video viaja por WhatsApp: la plata de cada quien nunca va ahí, solo la de todos.
    if (R.fondo) R = Object.assign({}, R, { fondo: Object.assign({}, R.fondo, { yo: null }) });
    const reloj = crearReloj(), M = root.Recap.montar(R, { nombre: op.nombre, reloj });
    let enc = null;
    try {
      reloj.mirar(M.el);
      const lz = document.createElement('canvas'); lz.width = W; lz.height = H; const cx = lz.getContext('2d', { alpha: false }), pintar = crearPintor(M.el, cx);
      if (!a) {
        const png = () => new Promise(r => lz.toBlob(r, 'image/png'));
        while (M.donde() !== M.foto) reloj.paso(500);
        for (let i = 0; i < 120; i++) reloj.paso(1000 / FPS);
        pintar(); return { blob: await png(), video: false };
      }
      const Q = [], n = Math.round(M.dura / 1000 * FPS); let desc = null, col = null, falla = null, aire = performance.now(), vivo = aire;
      const quieto = () => { if (performance.now() - vivo > 8000) throw new Error('El teléfono dejó de armar el video'); };
      enc = new VideoEncoder({ error: e => { falla = e; }, output: (ch, me) => {
        vivo = performance.now();
        const c = me && me.decoderConfig; if (c && c.description && !desc) { const s = c.description; desc = new Uint8Array(ArrayBuffer.isView(s) ? s.buffer.slice(s.byteOffset, s.byteOffset + s.byteLength) : s.slice(0)); col = c.colorSpace; }
        const d = new Uint8Array(ch.byteLength); ch.copyTo(d); Q.push({ d, ts: ch.timestamp, k: ch.type === 'key' });
      } });
      enc.configure(a);
      for (let f = 0; f < n; f++) {
        if (falla) throw falla; if (!sigue()) return null;
        pintar(); const v = new VideoFrame(lz, { timestamp: Math.round(f * 1e6 / FPS), duration: Math.round(1e6 / FPS) }); enc.encode(v, { keyFrame: f % 60 === 0 }); v.close();
        reloj.paso(1000 / FPS);
        if (enc.encodeQueueSize > 8 || performance.now() - aire > 40) { do { await new Promise(r => setTimeout(r, 0)); if (falla) throw falla; if (!sigue()) return null; if (enc.encodeQueueSize > 4) quieto(); else vivo = performance.now(); } while (enc.encodeQueueSize > 4); aire = performance.now(); aviso(f / n); }
      }
      vivo = performance.now(); let listo = false; const fin = enc.flush().then(() => { listo = true; }, e => { falla = falla || e; });
      while (!listo && !falla) { await Promise.race([fin, new Promise(r => setTimeout(r, 200))]); if (!sigue()) return null; if (!listo) quieto(); }
      if (falla) throw falla; if (!sigue()) return null;
      if (!desc || Q.length < n * .97 || Q.length > n || !Q[0].k || Q[0].ts) throw new Error('El video quedó incompleto');
      return { blob: mp4(Q, desc, col, n), video: true };
    } finally { M.quitar(); if (enc && enc.state !== 'closed') try { enc.close(); } catch (_) {} }
  }

  root.RecapVideo = { armar, _mp4: mp4 };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.RecapVideo;
})(typeof window !== 'undefined' ? window : globalThis);
