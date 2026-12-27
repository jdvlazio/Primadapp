/* ============================================================
   Util — utilidades puras, sin estado
   Se carga tras CONFIG. Expone window.Util (browser) y module.exports (Node/tests).
   ============================================================ */
(function (root) {
  'use strict';

  const CONFIG = root.CONFIG || (typeof require !== 'undefined' ? require('./config.js').CONFIG : {});

  const Util = {
    uid: (prefix = 'p') => prefix + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
    peso: n => (Number(n) < 0 ? '−$' : '$') + Math.abs(Number(n || 0)).toLocaleString(CONFIG.locale),
    // Precio tecleado. En pesos no hay centavos: "5.000" o "5,000" son cinco mil, no cinco.
    precio(v) { const s = String(v == null ? '' : v).trim().replace(/^\$\s*/, ''); return Math.round(Number(/^\d{1,3}([.,]\d{3})+$/.test(s) ? s.replace(/[.,]/g, '') : s)) || 0; },
    // Lo que se va tecleando en un campo de plata: solo cifras, con $ y puntos ("20000" → "$20.000"). Vacío sigue vacío.
    plata(v) { const d = String(v == null ? '' : v).replace(/\D/g, '').slice(0, 9); return d ? Util.peso(Number(d)) : ''; },
    esc: s => String(s).replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m])),

    // Title Case para NOMBRES (regla de producto): cada palabra con inicial mayúscula EXCEPTO conectores
    // cortos en español (de, la, y…), que van en minúscula salvo si son la primera palabra. "club colombia"
    // → "Club Colombia"; "rollo de canela" → "Rollo de canela". Idempotente (re-aplicar no cambia nada).
    titleCase(s) {
      const min = new Set(['de', 'del', 'la', 'las', 'el', 'los', 'un', 'una', 'unos', 'unas', 'y', 'e', 'o', 'u', 'con', 'en', 'a', 'al', 'por', 'para', 'sin']);
      const words = String(s == null ? '' : s).trim().toLowerCase().split(/\s+/).filter(Boolean);
      return words.map((w, i) => (i > 0 && min.has(w)) ? w : (w.charAt(0).toUpperCase() + w.slice(1))).join(' ');
    },

    // 'YYYY-MM' del mes actual
    currentMonth() { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; },
    // 'YYYY-MM-DD' de hoy
    currentDate() {
      const d = new Date();
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    },
    // El "día" de una primada termina a las 6 a. m.: a la 1 a. m. la fiesta del 19 sigue siendo la del 19.
    diaDeFiesta(ahora) {
      const d = new Date((ahora || new Date()).getTime() - 6 * 3600 * 1000);
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    },
    // Extrae 'YYYY-MM' de una fecha 'YYYY-MM-DD' (o 'YYYY-MM'); fallback al mes actual.
    // 'YYYY-MM' + día tecleado → fecha, o null si ese día no existe (199, 31 de febrero).
    fechaDe(mes, dia) {
      const n = Number(dia), [y, m] = String(mes).split('-').map(Number);
      return Number.isInteger(n) && n >= 1 && n <= new Date(y, m, 0).getDate() ? mes + '-' + String(n).padStart(2, '0') : null;
    },
    mesDeFiesta() { return Util.diaDeFiesta().slice(0, 7); },   // la noche del último día del mes sigue siendo de ese mes
    mesDeFecha(f) { const m = String(f || '').match(/^(\d{4}-\d{2})/); return m ? m[1] : Util.currentMonth(); },

    // 'YYYY-MM' → "Mayo de 2026" (capitalizado)
    monthLabel(ym) {
      if (!ym) return '';
      const [y, m] = String(ym).split('-').map(Number);
      if (!y || !m) return ym;
      const s = new Date(y, m - 1, 1).toLocaleDateString(CONFIG.locale, { month: 'long', year: 'numeric' });
      return s.charAt(0).toUpperCase() + s.slice(1);
    },
    // 'YYYY-MM' → "Junio" (solo el mes, capitalizado). Para filas agrupadas bajo el año.
    monthName(ym) {
      if (!ym) return '';
      const [y, m] = String(ym).split('-').map(Number);
      if (!y || !m) return ym;
      const s = new Date(y, m - 1, 1).toLocaleDateString(CONFIG.locale, { month: 'long' });
      return s.charAt(0).toUpperCase() + s.slice(1);
    },
    // 'YYYY-MM' → "Junio 2026" (mes + año, SIN "de"). Línea principal del selector cerrado.
    monthYear(ym) {
      if (!ym) return '';
      const [y, m] = String(ym).split('-').map(Number);
      if (!y || !m) return ym;
      return Util.monthName(ym) + ' ' + y;
    },
    // 'YYYY-MM-DD' → "Sáb 15" (día de la semana corto + número). Para mostrar la fecha confirmada de
    // una primada programada. Vacío/inválido → '' (la vista muestra "Fecha por definir").
    fechaDia(ymd) {
      const [y, m, d] = String(ymd || '').split('-').map(Number);
      if (!y || !m || !d) return '';
      const s = new Date(y, m - 1, d).toLocaleDateString(CONFIG.locale, { weekday: 'short', day: 'numeric' });
      return s.charAt(0).toUpperCase() + s.slice(1);
    },
    // 'YYYY-MM-DD' → "Sáb, 6 jun 2026" (día semana + número + mes corto + año). Fecha EXACTA, minimalista
    // pero diciente. Para el hero del home. Vacío/inválido → '' (la vista cae al mes contable).
    fechaCompleta(ymd) {
      const [y, m, d] = String(ymd || '').split('-').map(Number);
      if (!y || !m || !d) return '';
      const s = new Date(y, m - 1, d).toLocaleDateString(CONFIG.locale, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }).replace('sept', 'sep');
      return s.charAt(0).toUpperCase() + s.slice(1);
    },
    // 'YYYY-MM-DD' → "6 jun" (día + mes corto, sin "de"). Para filas compactas (historial del home).
    diaMes(ymd) {
      const [y, m, d] = String(ymd || '').split('-').map(Number);
      if (!y || !m || !d) return '';
      return new Date(y, m - 1, d).toLocaleDateString(CONFIG.locale, { day: 'numeric', month: 'short' }).replace(/ de /, ' ').replace('sept', 'sep');
    },

    // '19:00' → "7 p. m." · '19:30' → "7:30 p. m." (vacío o inválido → ''). El espacio no se parte.
    hora12(hm) {
      const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(String(hm || '')); if (!m) return '';
      const h = +m[1];
      return `${h % 12 || 12}${m[2] === '00' ? '' : ':' + m[2]}\u00a0${h < 12 ? 'a' : 'p'}.\u00a0m.`;
    },
    // Dentro de una frase: "a las 7 p. m." · "a la 1 p. m."
    aLas(hm) { const h = this.hora12(hm); return h && (/^1\D/.test(h) ? 'a la ' : 'a las ') + h; },
    // Un evento para el calendario del celular: el link de Google Calendar. Sin hora, todo el día; con hora, cuatro horas.
    evento({ titulo, fecha, hora, lugar, link }) {
      const dos = n => String(n).padStart(2, '0'), f = String(fecha).split('-').map(Number), h = String(hora || '').split(':').map(Number);
      const sello = d => `${d.getUTCFullYear()}${dos(d.getUTCMonth() + 1)}${dos(d.getUTCDate())}`, largo = d => `${sello(d)}T${dos(d.getUTCHours())}${dos(d.getUTCMinutes())}00Z`;
      const a = new Date(Date.UTC(f[0], f[1] - 1, f[2], hora ? h[0] + 5 : 0, hora ? h[1] : 0)), b = new Date(a.getTime() + (hora ? 4 : 24) * 3600000);   // Colombia: UTC-5 todo el año
      const k = hora ? largo : sello;
      const q = [['action', 'TEMPLATE'], ['text', titulo], ['dates', k(a) + '/' + k(b)], ['details', link], ['location', lugar || '']].filter(y => y[1]).map(y => y[0] + '=' + encodeURIComponent(y[1])).join('&');
      return 'https://calendar.google.com/calendar/render?' + q;
    },
    // ISO 'createdAt' → hora corta local "10:05" (para el detalle de auditoría). Tolerante.
    horaCorta(iso) {
      if (!iso) return '—';
      try { const d = new Date(iso); if (isNaN(d.getTime())) return '—'; return d.toLocaleTimeString(CONFIG.locale, { hour: '2-digit', minute: '2-digit' }); }
      catch (e) { return '—'; }
    },
  };

  root.Util = Util;
  if (typeof module !== 'undefined' && module.exports) module.exports = { Util };
})(typeof window !== 'undefined' ? window : globalThis);
