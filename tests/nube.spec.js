// LA CONEXIÓN CON LA NUBE NO DEPENDE DE OTRO SITIO (27 dic 2026). Si la pieza que conecta no cargaba, el celular mostraba nombres
// viejos sin avisar, y si llegaba dañada no la volvía a pedir. Nube falsa: nada sale a Supabase.
const { test, expect } = require('@playwright/test');
const VIEJO = { schemaVersion: 12, settings: { cover: { ahorrador: 15000, invitado: 10000 }, defaultProducts: [] }, personas: [{ id: 'per1', nombre: 'Nombre Viejo', estado: 'ahorrador', breB: null }], primadas: [], rifas: [], lugares: {} };
async function preparar(page, pieza) {
  const fuera = [];
  await page.route(/^https?:\/\/(?!localhost)/, r => { fuera.push(r.request().url()); return r.abort(); });
  await page.route(/supabase\.co/, r => r.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }, json: /personas/.test(r.request().url()) ? [{ id: 'per1', nombre: 'Nombre Nuevo', estado: 'ahorrador', breb: null, oculta: false }] : [] }));
  let n = 0; if (pieza) await page.route(/js\/supabase-/, r => ++n === 1 ? pieza(r) : r.continue());
  await page.addInitScript(v => localStorage.setItem('laPrimada', v), JSON.stringify(VIEJO));
  await page.goto('/'); return fuera;
}
const nombre = page => page.evaluate(() => { const s = Store.select.state(); return s ? s.personas.map(p => p.nombre).join() : ''; });
test('la app se conecta sin pedirle nada a otro sitio (salvo la letra)', async ({ page }) => {
  const fuera = await preparar(page); await expect.poll(() => nombre(page), { timeout: 12000 }).toBe('Nombre Nuevo');
  expect(fuera.filter(u => !/fonts\.g/.test(u))).toEqual([]);
});
for (const [n, pieza] of [['no llega', r => r.abort()], ['llega dañada', r => r.fulfill({ contentType: 'application/javascript', body: 'var a = {' })]])
  test('si la pieza ' + n + ', se vuelve a pedir sola y los nombres se corrigen', async ({ page }) => {
    await preparar(page, pieza); await expect.poll(() => nombre(page), { timeout: 20000 }).toBe('Nombre Nuevo');
  });
test('si no hay forma de conectarse, avisa que lo que se ve es lo guardado', async ({ page }) => {
  await page.route(/js\/supabase-/, r => r.abort()); await preparar(page, null);
  await page.unroute(/js\/supabase-/); await page.route(/js\/supabase-/, r => r.abort());
  await expect(page.locator('.toast')).toContainText('lo último que se guardó', { timeout: 25000 });
});
test('sin contestar la nube, al abrir se muestra lo guardado y se avisa (no se queda cargando)', async ({ page }) => {
  await page.route(/supabase\.co/, () => {}); await page.addInitScript(v => localStorage.setItem('laPrimada', v), JSON.stringify({ ...VIEJO, primadas: [{ id: 'p1', nombre: 'Primada Ana', mesContable: '2020-03', fecha: '2020-03-07' }] }));
  await page.goto('/'); await expect.poll(() => nombre(page), { timeout: 12000 }).toBe('Nombre Viejo');
  await expect(page.locator('.toast')).toContainText('lo último que se guardó');
});
