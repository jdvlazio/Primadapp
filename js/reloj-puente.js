/* RELOJ-PUENTE — le presta tu entrada al reloj
   El reloj le pide a Primadapp en el teléfono un pase de un solo uso. La app instalada llama `__primadaReloj(pedido)`, esto lo
   pide a la función watch-auth con la sesión de quien está en la app, y lo devuelve por el canal nativo (iPhone o Android).
   En la web, sin la app instalada, nadie lo llama y no hace nada. */
(function (root) {
  'use strict';

  function alReloj(msg) {
    try { const h = root.webkit && root.webkit.messageHandlers && root.webkit.messageHandlers.reloj; if (h) h.postMessage(msg); } catch (e) { /* sin app instalada */ }
    try { const p = root.Capacitor && root.Capacitor.Plugins && root.Capacitor.Plugins.Reloj; if (p) { const r = p.responder(msg); if (r && r.catch) r.catch(function () {}); } } catch (e) { /* igual */ }
  }
  async function pase(pedido) {
    const id = String(pedido), Api = root.Api || null;
    try {
      const c = Api && Api.client ? Api.client() : null, s = c ? (await c.auth.getSession()).data.session : null;
      if (!s || !s.user || !s.user.email) return alReloj({ pedido: id, error: 'sin-cuenta' });
      const r = await c.functions.invoke('watch-auth');
      if (r.error || !r.data || !r.data.token_hash) return alReloj({ pedido: id, error: 'sin-pase' });
      alReloj({ pedido: id, pase: r.data.token_hash });
    } catch (e) { alReloj({ pedido: id, error: 'sin-pase' }); }
  }
  root.__primadaReloj = pase;
})(typeof window !== 'undefined' ? window : globalThis);
