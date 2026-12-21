/* ============================================================
   Util — utilidades puras, sin estado
   Se carga tras CONFIG. Expone window.Util (browser) y module.exports (Node/tests).
   ============================================================ */
(function (root) {
  'use strict';

  const CONFIG = root.CONFIG || (typeof require !== 'undefined' ? require('./config.js').CONFIG : {});

  const Util = {
    uid: (prefix = 'p') => prefix + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
    peso: n => '$' + Number(n || 0).toLocaleString(CONFIG.locale),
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
      const s = new Date(y, m - 1, d).toLocaleDateString(CONFIG.locale, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
      return s.charAt(0).toUpperCase() + s.slice(1);
    },
    // 'YYYY-MM-DD' → "6 jun" (día + mes corto, sin "de"). Para filas compactas (historial del home).
    diaMes(ymd) {
      const [y, m, d] = String(ymd || '').split('-').map(Number);
      if (!y || !m || !d) return '';
      return new Date(y, m - 1, d).toLocaleDateString(CONFIG.locale, { day: 'numeric', month: 'short' }).replace(/ de /, ' ');
    },

    // ISO 'createdAt' → hora corta local "10:05" (para el detalle de auditoría). Tolerante.
    horaCorta(iso) {
      if (!iso) return '—';
      try { const d = new Date(iso); if (isNaN(d.getTime())) return '—'; return d.toLocaleTimeString(CONFIG.locale, { hour: '2-digit', minute: '2-digit' }); }
      catch (e) { return '—'; }
    },

    // Autosugerencia de emoji a partir del NOMBRE del producto (primer match del catálogo gana).
    // Puro: lee CONFIG.emojiKeywords [[regex, emoji], ...]. Si no hay match → devuelve `fallback`
    // (lo que el llamante quiera conservar; '' = sin sugerencia). Tolerante a regex inválidas.
    // `usados` (opcional): emojis ya en uso en la primada → NO se sugieren (emoji único por primada). Si el match
    // del nombre ya está usado, devuelve `fallback` en vez de un duplicado.
    emojiSugerido(nombre, fallback, usados) {
      const n = String(nombre || '').toLowerCase().trim();
      const fb = (fallback != null) ? fallback : '';
      if (!n) return fb;
      const usadosSet = new Set((usados || []).map(x => String(x || '').trim()).filter(Boolean));
      const kws = CONFIG.emojiKeywords || [];
      for (let k = 0; k < kws.length; k++) {
        try { if (new RegExp(kws[k][0], 'i').test(n)) { const em = kws[k][1]; return usadosSet.has(em) ? fb : em; } } catch (e) {}
      }
      return fb;
    },
  };

  root.Util = Util;
  if (typeof module !== 'undefined' && module.exports) module.exports = { Util };
})(typeof window !== 'undefined' ? window : globalThis);
