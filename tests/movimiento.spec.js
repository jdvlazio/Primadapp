// Movimiento (dic 2026): las primadas entran y salen de lado, las hojas suben y bajan con el dedo. Nada se marca por accidente.
const { test, expect } = require('@playwright/test');
const { abrirApp } = require('./helpers');
const NOMBRES = 'Ana,Carlos,Caro,Christopher,Cris,Daniel,David,Diego,Eddie,Isabella,Jeaneth,Joha,Juanca,Juanda,Juanes,Juanfer,Juango,Maria Victoria,Moni,Natalia,Paulis,Saris,Valen'.split(',');
test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

async function sembrar(page) {
  await abrirApp(page); await page.evaluate(() => { const s = document.getElementById('splash'); if (s) s.remove(); });   // la bienvenida tapa los toques
  return page.evaluate(ns => {
    const A = Store.actions, ids = ns.map(n => A.addPersona({ nombre: n, estado: 'ahorrador' }));
    const id = A.createPrimada({ principalId: ids[0], organizadores: [ids[0], ids[2]], mesContable: Util.currentMonth(), fecha: Util.diaDeFiesta(), asistentes: ids.slice(0, 12) });
    window.scrollTo(0, 0); return { ids, id };
  }, NOMBRES);
}
const consumos = page => page.evaluate(() => Store.select.state().primadas.reduce((n, p) => n + p.consumos.length, 0));
const vivas = page => page.evaluate(() => document.getAnimations().filter(a => a.effect && a.effect.target && a.effect.target.matches('.app-scroll,.sheet,.overlay,.copia') && a.effect.getKeyframes().some(k => k.transform)).length);
// Gesto con el dedo por el protocolo del navegador (toques reales, no eventos inventados).
async function dedo(page, de, a, { pasos = 8, ms = 16, soltar = true, quieto = 0 } = {}) {
  const c = await page.context().newCDPSession(page), en = (x, y) => [{ x, y }];
  await c.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: en(...de) });
  for (let i = 1; i <= pasos; i++) { await c.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: en(de[0] + (a[0] - de[0]) * i / pasos, de[1] + (a[1] - de[1]) * i / pasos) }); await page.waitForTimeout(ms); }
  if (quieto) await page.waitForTimeout(quieto);
  if (soltar) await c.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  return c;
}
const tope = page => page.evaluate(() => { const s = document.querySelector('#overlay .sheet'); return s ? Math.round(s.getBoundingClientRect().top) : null; });

test('M1 — entrar y volver se mueve; al terminar no queda copia ni transform, y la fila pegada sigue pegada', async ({ page }) => {
  await sembrar(page);
  await page.evaluate(() => document.querySelector('[data-act="open-primadas"]').click());
  expect(await page.locator('.copia').count()).toBe(1);
  await page.waitForTimeout(550);
  await page.evaluate(() => document.querySelector('.hist-fila').click());
  const medio = await page.evaluate(() => ({ copias: document.querySelectorAll('.copia').length, ids: document.querySelectorAll('.copia [id], .copia [data-act]').length, x: document.querySelector('.app-scroll').getBoundingClientRect().left }));
  expect(medio.copias).toBe(1); expect(medio.ids).toBe(0); expect(medio.x).toBeGreaterThan(100);
  await page.waitForTimeout(550);
  expect(await page.evaluate(() => [document.querySelectorAll('.copia').length, getComputedStyle(document.querySelector('.app-scroll')).transform, document.querySelector('.app-scroll').getBoundingClientRect().left])).toEqual([0, 'none', 0]);
  await page.locator('.asis-fila').nth(1).click(); await page.waitForTimeout(500);
  await page.evaluate(() => { const s = document.querySelector('.app-scroll'), a = document.querySelector('.asis.on'); s.scrollTop += a.getBoundingClientRect().top + 90; }); await page.waitForTimeout(80);
  expect(await page.evaluate(() => Math.round(document.querySelector('.asis.on > .asis-fila').getBoundingClientRect().top - document.querySelector('.app-scroll').getBoundingClientRect().top))).toBe(0);
  await page.goBack(); expect(await page.evaluate(() => document.querySelector('.app-scroll').getBoundingClientRect().left)).toBeLessThan(1);
  await page.waitForTimeout(550); await expect(page.locator('.copia')).toHaveCount(0);
});

test('M2 — tocar rápido mientras se mueve no apunta ni cobra nada, y al terminar apuntar es inmediato', async ({ page }) => {
  const { ids } = await sembrar(page);
  await page.evaluate(x => { const u = Controller._ui; u.personaActiva = x; u.balanceOpen = true; }, ids[3]);
  const pagos = () => page.evaluate(() => Store.select.state().primadas[0].asistencias.filter(a => a.pagado).length), antes = await pagos();
  await page.evaluate(() => { const o = [...document.querySelectorAll('[data-act="entrar-primada"],[data-act="open-primadas"]')]; o[0].click(); const h = document.querySelector('.hist-fila'); if (h) h.click(); });
  for (let i = 0; i < 6; i++) await page.touchscreen.tap(60 + i * 50, 330 + i * 70);
  expect(await consumos(page)).toBe(0); expect(await pagos()).toBe(antes);
  await page.waitForTimeout(500);
  await page.evaluate(() => { const s = document.querySelector('[data-act="item-plus"]'); if (!s) document.querySelectorAll('.asis-fila')[3].click(); }); await page.waitForTimeout(900);
  const t = await page.evaluate(() => { const b = document.querySelector('[data-act="item-plus"]'), t0 = performance.now(); b.click(); return performance.now() - t0; });
  expect(await consumos(page)).toBe(1); expect(t).toBeLessThan(80); expect(await vivas(page)).toBe(0);
});

test('M3 — la hoja sube al abrir, no se repite al redibujar, y baja sin dejar la pantalla bloqueada', async ({ page }) => {
  await sembrar(page);
  await page.evaluate(() => document.querySelector('#topbar [data-act="open-ajustes"]').click());
  const y0 = await tope(page); await page.waitForTimeout(450); const y1 = await tope(page);
  expect(y0).toBeGreaterThan(y1 + 50);
  await page.evaluate(() => View.render(Store.select.state(), Controller._ui)); expect(await tope(page)).toBe(y1); expect(await vivas(page)).toBe(0);
  await page.evaluate(() => document.querySelector('#overlay .gear').click());
  expect(await page.evaluate(() => [document.getElementById('overlay').hidden, document.querySelectorAll('.capa').length])).toEqual([true, 1]);
  await page.waitForTimeout(450); await expect(page.locator('.copia')).toHaveCount(0);
  await page.locator('#topbar [data-act="open-ajustes"]').tap(); await expect(page.locator('#overlay .sheet')).toBeVisible();
});

test('M4 — con el dedo: poco vuelve, bastante cierra, y "atrás" queda emparejado', async ({ page }) => {
  await sembrar(page);
  const abre = async () => { await page.evaluate(() => document.querySelector('#topbar [data-act="open-ajustes"]').click()); await page.waitForTimeout(450); return tope(page); };
  let y = await abre();
  await dedo(page, [150, y + 40], [150, y + 95], { quieto: 150, ms: 30 }); await page.waitForTimeout(350);
  expect(await tope(page)).toBe(y);                                          // 55 px: vuelve
  await dedo(page, [150, y + 40], [150, y + 260]); await page.waitForTimeout(400);
  await expect(page.locator('#overlay')).toBeHidden();
  expect(await page.evaluate(() => (history.state && history.state.lp) || 0)).toBe(0);
  y = await abre();
  await dedo(page, [150, y + 40], [150, y + 110], { pasos: 3, ms: 8 }); await page.waitForTimeout(400);
  await expect(page.locator('#overlay')).toBeHidden();                       // corto pero rápido: cierra
  y = await abre();
  await dedo(page, [150, y + 40], [300, y + 70]); await page.waitForTimeout(300); await expect(page.locator('#overlay')).toBeVisible();   // de lado: nada
});

test('M5 — una hoja deslizada hacia abajo no se cierra al volver a subir, y con algo escrito tampoco', async ({ page }) => {
  await sembrar(page);
  await page.evaluate(() => { const u = Controller._ui; u.overlay = 'ajustes'; u.perfilSec = 'personas'; View.render(Store.select.state(), u); }); await page.waitForTimeout(450);
  await page.evaluate(() => { document.querySelector('#overlay .sheet').scrollTop = 300; });
  await dedo(page, [150, 400], [150, 560]); await page.waitForTimeout(400);
  await expect(page.locator('#overlay')).toBeVisible(); expect(await page.evaluate(() => document.querySelector('#overlay .sheet').scrollTop)).toBeLessThan(300);
  await page.evaluate(() => { const u = Controller._ui; u.perfilSec = null; u.overlay = null; View.render(Store.select.state(), u); }); await page.waitForTimeout(400);
  await page.evaluate(() => document.querySelector('[data-act="new-primada"]').click()); await page.waitForTimeout(450);
  await page.evaluate(() => document.querySelector('[data-act="wz-org"]').click());
  const y = await tope(page); await dedo(page, [150, y + 30], [150, y + 330]); await page.waitForTimeout(400);
  expect(await tope(page)).toBe(y); expect(await page.evaluate(() => Controller._ui.wizard.principalId)).toBeTruthy();   // lo elegido no se pierde
});

test('M6 — si otro celular redibuja la hoja a mitad del gesto, sigue al dedo y cierra igual', async ({ page }) => {
  await sembrar(page);
  await page.evaluate(() => document.querySelector('#topbar [data-act="open-ajustes"]').click()); await page.waitForTimeout(450);
  const y = await tope(page), c = await dedo(page, [150, y + 40], [150, y + 140], { soltar: false });
  await page.evaluate(() => View.render(Store.select.state(), Controller._ui)); expect(await tope(page)).toBeGreaterThan(y + 60);
  await c.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 150, y: y + 220 }] });
  await c.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await page.waitForTimeout(400);
  await expect(page.locator('#overlay')).toBeHidden(); await expect(page.locator('.copia')).toHaveCount(0);
});

test('M7 — quien pidió menos movimiento no ve ninguno', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' }); await sembrar(page);
  await page.evaluate(() => { document.querySelector('[data-act="open-primadas"]').click(); document.querySelector('#screen .hist-fila').click(); document.querySelector('[data-act="open-config-primada"]').click(); });
  expect(await page.locator('.copia').count()).toBe(0); expect(await vivas(page)).toBe(0);
});

for (const [w, h] of [[320, 568], [375, 667], [390, 844]]) test(`M8 — asistente en ${w}×${h}: 23 nombres, los botones siempre a la vista y tocar no mueve la lista`, async ({ page }) => {
  await page.setViewportSize({ width: w, height: h }); await sembrar(page);
  await page.click('[data-act="new-primada"]'); await page.waitForTimeout(450);
  const m = () => page.evaluate(() => { const n = document.querySelector('.wz-nav').getBoundingClientRect(), b = document.querySelector('.wz .sheet-body'), c = [...document.querySelectorAll('[data-act="wz-org"]')]; return { n: n.bottom, alto: innerHeight, s: b.scrollTop, chips: c.length, min: Math.min(...c.map(x => x.getBoundingClientRect().height)), ancho: document.querySelector('.sheet').scrollWidth - document.querySelector('.sheet').clientWidth, x: Math.max(...c.map(x => x.getBoundingClientRect().right)) }; });
  let a = await m(); expect(a.chips).toBe(23); expect(a.n).toBeLessThanOrEqual(a.alto); expect(a.min).toBeGreaterThanOrEqual(44); expect(a.ancho).toBe(0); expect(a.x).toBeLessThan(w - 12);
  const u = page.locator('[data-act="wz-org"]', { hasText: 'Valen' }); await u.scrollIntoViewIfNeeded(); const antes = (await u.boundingBox()).y, s = (await m()).s;
  await u.tap(); expect(Math.abs((await u.boundingBox()).y - antes)).toBeLessThan(1); a = await m(); expect(a.s).toBe(s); expect(a.n).toBeLessThanOrEqual(a.alto);
  await expect(page.locator('.wz')).toContainText('Valen recibe los pagos');
  for (const sig of ['¿Qué se vende?', '¿Cuándo es?']) { await page.waitForTimeout(380); await page.click('[data-act="wz-siguiente"]'); await expect(page.locator('.sheet-title')).toHaveText(sig); a = await page.evaluate(() => document.querySelector('.wz-nav').getBoundingClientRect().bottom - innerHeight); expect(a).toBeLessThanOrEqual(0); }
});
