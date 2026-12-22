/* AVISOS — adaptador de los avisos del celular (igual que Api aísla Supabase). Los programa el MISMO teléfono con el plugin
   LocalNotifications de la app instalada: sin servidor ni Firebase. En la web, o en una app instalada vieja, no existe y todo
   esto no hace nada. QUÉ avisar lo decide Store.select.avisosDe; acá solo se programa. */
const Avisos = (() => {
  const KEY = 'laPrimada_avisos';                      // 'si' | 'no' | null: preferencia de ESTE celular, no dato de dominio
  const plugin = () => {
    const c = typeof window !== 'undefined' && window.Capacitor;
    return (c && c.isNativePlatform && c.isNativePlatform() && c.Plugins && c.Plugins.LocalNotifications) || null;
  };
  const pref = () => { try { return localStorage.getItem(KEY); } catch (_) { return null; } };
  const guardar = v => { try { localStorage.setItem(KEY, v); } catch (_) {} };
  const PRUEBAS = 3;                                   // los números 1 a 3 son de la prueba: sincronizar no los cancela
  let cola = Promise.resolve(), primera = true;
  // Número estable: el MISMO aviso lleva siempre el mismo; si cambia el día o el texto, es otro.
  function numero(a) { let h = 7; const t = [a.tipo, a.primadaId, a.cuando, a.titulo, a.cuerpo].join('|'); for (let i = 0; i < t.length; i++) h = (h * 31 + t.charCodeAt(i)) | 0; return (h & 0x7fffffff) || 1; }

  // Solo la diferencia: quita lo que ya no va y agrega lo que falta (cancelar y reprogramar el mismo número puede perderlo en iOS).
  async function programar(lista) {
    const N = plugin(); if (!N) return;
    const quiere = (pref() === 'si' ? lista : []).map(a => Object.assign({ id: numero(a) }, a));
    const hay = (((await N.getPending()) || {}).notifications || []).map(n => +n.id);
    const sobran = hay.filter(id => id > PRUEBAS && !quiere.some(a => a.id === id));
    // Al abrir la app van TODOS: al forzar el cierre, Android borra las alarmas y el plugin las sigue contando como puestas.
    const faltan = primera ? quiere : quiere.filter(a => hay.indexOf(a.id) < 0);
    if (sobran.length) await N.cancel({ notifications: sobran.map(id => ({ id })) });
    if (faltan.length) {
      await N.schedule({ notifications: faltan.map(a => ({
        id: a.id, title: a.titulo, body: a.cuerpo, schedule: { at: new Date(a.cuando), allowWhileIdle: true },
        extra: { tipo: a.tipo, primada: a.primadaId },
      })) });
    }
    primera = false;
  }
  // En fila: dos sincronizaciones a la vez podrían cancelar lo que la otra acaba de programar.
  function sincronizar(lista) { cola = cola.then(() => programar(lista)).catch(e => console.warn('Avisos:', e && e.message)); return cola; }

  // Pide el permiso del sistema. true = quedaron encendidos.
  async function encender() {
    const N = plugin(); if (!N) return false;
    let ok = false;
    try { ok = ((await N.requestPermissions()) || {}).display === 'granted'; } catch (_) {}
    guardar(ok ? 'si' : 'no'); return ok;
  }
  // Si quitaron el permiso desde los ajustes del teléfono, acá no puede seguir diciendo "activados". true = cambió.
  async function revisar() {
    const N = plugin(); if (!N || pref() !== 'si' || !N.checkPermissions) return false;
    try { if (((await N.checkPermissions()) || {}).display === 'granted') return false; } catch (_) { return false; }
    guardar('no'); return true;
  }
  // TEMPORAL (22 dic 2026): los avisos de verdad en unos segundos, para verlos llegar en el iPhone de Juan. Quitar tras la prueba.
  const enIphone = () => !!plugin() && !!window.Capacitor.getPlatform && window.Capacitor.getPlatform() === 'ios';
  async function probar(lista) {
    const N = plugin(); if (!N) return false;
    try {
      const t = Date.now();
      await N.schedule({ notifications: lista.slice(0, PRUEBAS).map((a, i) => ({
        id: i + 1, title: a.titulo, body: a.cuerpo, schedule: { at: new Date(t + 10000 + i * 8000), allowWhileIdle: true },
        extra: { tipo: a.tipo, primada: a.primadaId },
      })) });
      return true;
    } catch (_) { return false; }
  }
  function apagar() { guardar('no'); }
  function alTocar(fn) {
    const N = plugin(); if (!N || !N.addListener) return;
    try { N.addListener('localNotificationActionPerformed', a => { const x = a && a.notification && a.notification.extra; if (x) fn(x); }); } catch (_) {}
  }
  return { hay: () => !!plugin(), pref, encender, apagar, revisar, sincronizar, alTocar, enIphone, probar };
})();
if (typeof window !== 'undefined') window.Avisos = Avisos;
