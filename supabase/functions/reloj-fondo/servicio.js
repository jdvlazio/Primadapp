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
