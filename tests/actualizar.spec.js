// Un deploy nuevo se toma al abrir, sin esperar; con la app en uso, solo cuando es seguro.
const { test, expect } = require('@playwright/test');
test.use({ serviceWorkers: 'block' });
async function abrir(page) {
  const d = { nueva: false, cargas: 0 };
  page.on('load', () => d.cargas++);
  await page.route('**/version.json*', async r => {
    const b = await page.evaluate(() => document.querySelector('meta[name="build"]').content).catch(() => 'x');
    r.fulfill({ json: { build: d.nueva ? 'otra' : b } });
  });
  return d;
}
const volver = page => page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
test('Al abrir con una versión vieja se actualiza sin esperar, y no entra en bucle', async ({ page }) => {
  const d = await abrir(page); d.nueva = true;
  await page.goto('/');
  await expect.poll(() => d.cargas, { timeout: 5000 }).toBeGreaterThan(1);
  await page.waitForTimeout(6000);
  expect(d.cargas).toBeLessThanOrEqual(4);   // la primera y tres intentos
});
test('En uso no recarga; al volver a la app sin tocarla, sí', async ({ page }) => {
  const d = await abrir(page);
  await page.goto('/'); await page.waitForFunction(() => window.__appReady); await page.waitForTimeout(500);
  const antes = d.cargas; d.nueva = true;
  await volver(page); await page.mouse.click(5, 300);           // volvió y la empezó a usar
  await page.waitForTimeout(3000);
  const tras = d.cargas;
  await volver(page);
  await expect.poll(() => d.cargas, { timeout: 5000 }).toBeGreaterThan(tras);
  expect(tras - antes).toBeLessThanOrEqual(1);
});
