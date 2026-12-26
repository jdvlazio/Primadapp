// Tocar un aviso del celular con otra primada abierta: abre la correcta y "atrás" vuelve al inicio (no saca de la app).
const { test, expect } = require('@playwright/test');
const BASE = process.env.BASE_URL || 'http://localhost:4178';
test.beforeEach(({ page }) => page.route(/supabase/i, r => r.abort()));   // sin nube: el celular es de uno solo
test('AV1 — aviso con otra primada (o una hoja) abierta, y después "atrás"', async ({ page }) => {
  await page.goto(BASE + '/index.html'); await page.waitForFunction(() => window.__appReady);
  const ids = await page.evaluate(() => {
    const A = Store.actions, an = A.addPersona({ nombre: 'Ana', estado: 'ahorrador' }), y = new Date().getFullYear() + 1;
    return [1, 2].map(m => A.createPrimada({ principalId: an, mesContable: `${y}-0${m}`, fecha: `${y}-0${m}-10` }));
  });
  for (const caso of ['otra', 'misma', 'hoja']) {
    if (!await page.locator(`[data-act="entrar-primada"][data-id="${ids[caso === 'misma' ? 1 : 0]}"]`).count()) { await page.click('[data-act="open-primadas"]'); await page.waitForTimeout(400); }
    await page.locator(`[data-act="entrar-primada"][data-id="${ids[caso === 'misma' ? 1 : 0]}"]`).first().click();
    await expect(page.locator('[data-act="volver-home"]')).toBeVisible();
    const desde = await page.evaluate(() => Controller._ui.desdePrimadas ? 'primadas' : 'home');
    if (caso === 'hoja') await page.locator('[data-act="open-config-primada"]').first().click();
    await page.waitForTimeout(400);
    await page.evaluate(id => Controller._abrirAviso({ tipo: 'hoy', primada: id }), ids[1]); await page.waitForTimeout(400);
    expect(await page.evaluate(() => [Controller._ui.view, Controller._ui.overlay || null, Store.select.activePrimada().id])).toEqual(['detalle', null, ids[1]]);
    await page.goBack(); await page.waitForTimeout(300);
    expect(await page.evaluate(() => Controller._ui.view)).toBe(desde);   // vuelve a donde estaba, sin salir de la app
    if (desde === 'primadas') { await page.goBack(); await page.waitForTimeout(300); expect(await page.evaluate(() => Controller._ui.view)).toBe('home'); }
  }
});
const nativa = page => page.addInitScript(() => { window.pedidos = 0; window.Capacitor = { isNativePlatform: () => true, Plugins: { LocalNotifications: {
  requestPermissions: async () => { window.pedidos++; return { display: 'granted' }; }, checkPermissions: async () => ({ display: 'granted' }), getPending: async () => ({ notifications: [] }), schedule: async () => {}, cancel: async () => {}, addListener() {} } } }; });
const estado = page => page.evaluate(() => [Controller._ui.overlay || null, localStorage.getItem('laPrimada_avisos'), window.pedidos]);
test('AV2 — tras elegir el nombre, la pregunta de los avisos se queda abierta hasta que respondan', async ({ page }) => {
  await nativa(page); await page.goto(BASE + '/index.html'); await page.waitForFunction(() => window.__appReady);
  await page.evaluate(() => { const A = Store.actions, an = A.addPersona({ nombre: 'Ana', estado: 'ahorrador' }), y = new Date().getFullYear() + 1; A.createPrimada({ principalId: an, mesContable: `${y}-01`, fecha: `${y}-01-10` }); });
  await page.locator('[data-act="open-yo"]').first().click(); await page.waitForTimeout(400);
  await page.locator('[data-act="set-yo"]').first().click(); await page.waitForTimeout(700);
  expect(await estado(page)).toEqual(['avisos', null, 0]);
  await page.click('[data-act="avisos-si"]'); await page.waitForTimeout(400);
  expect(await estado(page)).toEqual([null, 'si', 1]);
});
