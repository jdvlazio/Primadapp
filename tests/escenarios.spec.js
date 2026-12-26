// @ts-check
// Escenarios que fallaron en la revisión del 23 dic 2026 (un anfitrión apurado, teléfonos chicos, links viejos).
const { test, expect } = require('@playwright/test');
const { SEL, abrirApp, entrarDetalle, irHome } = require('./helpers');

// Ana recibe; Beto y Caro asisten; Beto ya pagó. Primada pasada (en cobro).
async function sembrar(page, extra = {}) {
  return page.evaluate((x) => {
    const A = window.Store.actions, S = window.Store.select, ids = ['Ana', 'Beto', 'Caro'].map(nombre => A.addPersona({ nombre: x[nombre] || nombre, estado: 'ahorrador' }));
    const p = A.createPrimada({ principalId: ids[0], mesContable: '2019-05', fecha: '2019-05-04', asistentes: ids.slice(1), productos: [{ nombre: x.prod || 'Poker', costoNeto: 2500, precioVenta: 3500 }] });
    const pr = S.state().primadas[0].productos[0].id; ids.forEach(i => A.changeItem(p, i, pr, 2)); A.setPagado(p, ids[1], true);
    return { p, pr, ids };
  }, extra);
}
const ev = (page, f, a) => page.evaluate(f, a);
const prim = (page) => ev(page, () => window.Store.select.state().primadas[0]);
async function configurar(page) { await entrarDetalle(page, (await prim(page)).id); await page.waitForTimeout(400); await page.click(SEL.configPrimada); await page.waitForTimeout(400); }
const abrirPersona = (page, pid) => page.locator(`[data-act="config-persona"][data-pid="${pid}"]`).click();
// Atajo a una sección de Configurar: el botón que la abre.
async function seccion(page, texto) { await page.locator('[data-act="config-sub"]', { hasText: texto }).click(); await page.waitForTimeout(400); }

test('N1 — cambiar de anfitrión dice qué pasa con el anterior, y "Ya no organiza" lo deshace', async ({ page }) => {
  await abrirApp(page); const { p, ids } = await sembrar(page); const dichos = []; page.on('dialog', d => { dichos.push(d.message()); d.accept(); });
  await configurar(page); await seccion(page, 'Anfitrión'); await page.click(`[data-act="hacer-principal"][data-pid="${ids[1]}"]`); await page.waitForTimeout(400);
  expect(dichos.join()).toContain('Ana sigue organizando');
  await ev(page, ([p, a]) => window.Store.actions.setRol(p, a, 'principal'), [p, ids[0]]);   // fue un error: vuelve Ana
  await page.goBack(); await page.waitForTimeout(400); if (!await page.locator('[data-act="config-persona"]').count()) await configurar(page);
  await abrirPersona(page, ids[1]); await page.waitForTimeout(400);
  await page.click('[data-act="ya-no-organiza"]');
  expect((await prim(page)).asistencias.find(a => a.personaId === ids[1]).rol).toBe('asistente');
});

test('N2 — quitar a quien ya pagó avisa que se borra ese pago', async ({ page }) => {
  await abrirApp(page); const { ids } = await sembrar(page); let msg = ''; page.on('dialog', d => { msg = d.message(); d.dismiss(); });
  await configurar(page); await abrirPersona(page, ids[1]); await page.waitForTimeout(400); await page.click('[data-act="remove-asistencia"]');
  expect(msg).toMatch(/Ya pagó \$[\d.]+: ese pago también se borra/);
});

test('N3 — un día que no existe no borra la fecha, y avisa', async ({ page }) => {
  await abrirApp(page); await sembrar(page); await configurar(page);
  await seccion(page, 'Nombre y fecha');
  const dia = page.locator('[data-ch="dia-primada"]'); await dia.fill('199'); await dia.blur();
  await expect(page.locator('.toast')).toContainText('no tiene ese día'); expect((await prim(page)).fecha).toBe('2019-05-04'); await expect(dia).toHaveValue('04');
});

test('N3b — ese aviso no se come el toque siguiente', async ({ page }) => {
  await abrirApp(page); await sembrar(page); await configurar(page); await seccion(page, 'Nombre y fecha');
  await page.locator('[data-ch="dia-primada"]').fill('45'); await page.click('.sheet [data-act="close-overlay"]');
  await expect(page.locator('#overlay')).toBeHidden(); expect((await prim(page)).fecha).toBe('2019-05-04');
});

test('N3c — al crear: un día malo frena siempre, y cambiar de mes acomoda el 31', async ({ page }) => {
  await abrirApp(page); await ev(page, () => window.Store.actions.addPersona({ nombre: 'Ana', estado: 'ahorrador' }));
  const w = () => page.waitForTimeout(400), sig = async () => { await page.click(SEL.wzSiguiente); await w(); };
  await page.click(SEL.nuevaPrimada); await page.selectOption(SEL.wzPrincipal, { index: 1 }); await w(); await sig(); await sig();
  await page.fill('#wz-dia', '45'); await page.click('[data-act="wz-atras"]'); await w(); await sig(); await expect(page.locator('#wz-dia')).toHaveValue('45');
  await page.click(SEL.wzCrear); await expect(page.locator('.toast')).toContainText('no tiene ese día'); await expect(page.locator(SEL.wizard)).toBeVisible();
  await page.fill('#wz-mes', '2019-03'); await page.fill('#wz-dia', '31'); await page.click('[data-act="wz-atras"]'); await w(); await sig();
  await page.fill('#wz-mes', '2019-02'); await w(); await page.click(SEL.wzCrear); await w(); expect((await prim(page)).fecha).toBe('2019-02-28');
});

test('N9 — "Ya no participa": sale de las listas y se puede volver atrás', async ({ page }) => {
  await abrirApp(page); await sembrar(page); const ex = await ev(page, () => window.Store.actions.addPersona({ nombre: 'Exnovio', estado: 'invitado' }));
  const w = () => page.waitForTimeout(400), toca = async (a, x = '') => { await page.click(`[data-act="${a}"]${x}`); await w(); };
  await page.locator('[data-act="open-ajustes"]').first().click(); await w(); await toca('toggle-ajustes-sec', '[data-sec="per-invitado"]'); await toca('editar-persona', `[data-pid="${ex}"]`);
  await toca('ocultar-persona'); await expect(page.locator('.toast')).toContainText('Exnovio ya no sale en las listas');
  await expect(page.locator('.sheet')).toContainText('Ya no participan'); await toca('close-overlay');
  await page.click(SEL.nuevaPrimada); await w(); await expect(page.locator(SEL.wzPrincipal)).toContainText('Beto'); await expect(page.locator(SEL.wizard)).not.toContainText('Exnovio');
  await toca('wz-cancelar'); await page.locator('[data-act="open-ajustes"]').first().click(); await w();
  if (!await page.locator(`[data-act="editar-persona"][data-pid="${ex}"]`).count()) await toca('toggle-ajustes-sec', '[data-sec="per-oculta"]');
  await toca('editar-persona', `[data-pid="${ex}"]`); await toca('ocultar-persona');
  expect(await ev(page, id => window.Store.select.persona(id).oculta, ex)).toBe(false);
});

test('N4 — doble toque en "Siguiente" no se salta los productos; "7.777" son siete mil', async ({ page }) => {
  await abrirApp(page); await ev(page, () => window.Store.actions.addPersona({ nombre: 'Ana', estado: 'ahorrador' }));
  await page.click(SEL.nuevaPrimada); await page.selectOption(SEL.wzPrincipal, { index: 1 }); await page.waitForTimeout(400);
  await page.click(SEL.wzSiguiente); await page.click(SEL.wzSiguiente); await expect(page.locator('.wz')).toContainText('roductos'); await expect(page.locator(SEL.wzCrear)).toHaveCount(0);
  const costo = page.locator('.wz-prodrow input[type=number]').first(); await costo.fill('7.777'); await page.waitForTimeout(400);
  await page.click(SEL.wzSiguiente); await page.waitForTimeout(400); await page.click(SEL.wzCrear); await page.waitForTimeout(300);
  expect((await prim(page)).productos.some(x => x.costoNeto === 7777 || x.precioVenta === 7777)).toBe(true);
});

test('N5 — doble toque al agregar una persona no muestra un error', async ({ page }) => {
  await abrirApp(page); await page.click(SEL.ajustes); await page.click('[data-act="open-nueva-persona"]'); const n = page.locator('#np-nombre');
  await n.fill('Rosa'); await page.waitForTimeout(400); await page.click('[data-act="add-persona"]'); await page.click('[data-act="add-persona"]', { timeout: 500 }).catch(() => {}); await page.waitForTimeout(200);
  expect(await page.locator('.toast').allInnerTexts().then(t => t.join())).not.toContain('Escribí el nombre');
  expect(await ev(page, () => window.Store.select.state().personas.length)).toBe(1);
});

test('N6 — link de la cuenta de alguien que ya no está: lo dice', async ({ page }) => {
  await page.route(/supabase/i, r => r.abort()); await page.goto('/?cuenta=no-existe');
  await expect(page.locator('.toast').first()).toContainText(/ya no está|revisá la señal/, { timeout: 15000 });
});

test('N7 — "Atrás" vuelve de a un paso', async ({ page }) => {
  await abrirApp(page); await sembrar(page); await configurar(page);
  await page.click('[data-act="open-exonerar"]'); await page.waitForTimeout(400); await page.goBack(); await page.waitForTimeout(400);
  await expect(page.locator('.sheet')).toContainText('Nombre y fecha'); await expect(page.locator('#overlay')).toBeVisible();
});

for (const w of [320, 390]) test('N8 — nada se sale de la pantalla ni queda chico para el dedo a ' + w + 'px', async ({ page }) => {
  await page.setViewportSize({ width: w, height: 700 }); await abrirApp(page); await sembrar(page, { Beto: 'Maximiliano Bartolomé Santacruz', prod: 'Aguardiente Antioqueño Sin Azúcar' });
  const sale = () => ev(page, () => { const W = innerWidth, q = document.querySelector('#overlay:not([hidden]) .sheet') || document.querySelector('#screen');
    return [...q.querySelectorAll('*')].filter(e => { const r = e.getBoundingClientRect(); return r.width && (r.right > W + 1 || r.left < -1); }).map(e => e.className + ':' + Math.round(e.getBoundingClientRect().right)).slice(0, 5); });
  expect(await sale()).toEqual([]); await configurar(page); expect(await sale()).toEqual([]);
  for (const s of ['Nombre y fecha', 'Anfitrión', 'Cover de ese mes', 'Productos']) { await seccion(page, s); expect(await sale(), s).toEqual([]);
    if (s === 'Productos') { await expect(page.locator('.prod-new-bot')).toBeVisible(); expect(await sale(), 'Producto nuevo').toEqual([]); }
    await page.goBack(); await page.waitForTimeout(400); }
  await page.click('[data-act="open-exonerar"]'); await page.waitForTimeout(400); expect(await sale(), 'Exonerar').toEqual([]);
  await page.goBack(); await page.waitForTimeout(400); await page.goBack(); await page.waitForTimeout(400);
  if (!await page.locator('.balance-panel').count()) await page.click(SEL.balanceToggle); expect(await sale(), 'Balance').toEqual([]); await irHome(page); await page.waitForTimeout(400);
  await page.click(SEL.nuevaPrimada); await page.waitForTimeout(400); if (await page.locator(SEL.wzPrincipal).count()) await page.selectOption(SEL.wzPrincipal, { index: 1 });
  await page.waitForTimeout(400); if (await page.locator(SEL.wzSiguiente).count()) { await page.click(SEL.wzSiguiente); await page.waitForTimeout(400); }
  expect(await sale(), 'crear').toEqual([]);
  const b = page.locator('.wz-prodrow .xmini'); if (await b.count()) { const r = await b.first().boundingBox(); expect(Math.min(r.width, r.height)).toBeGreaterThanOrEqual(36); }
});

test('N10 — el mismo día: la línea del lugar mide igual con o sin dirección, y un doble toque no abre el mapa', async ({ page }) => {
  await abrirApp(page); let mapas = 0; await page.context().route(/google\.com\/maps/, r => { mapas++; r.abort(); });
  const id = await ev(page, () => { const A = window.Store.actions, ids = ['Ana', 'Beto'].map(nombre => A.addPersona({ nombre, estado: 'ahorrador' })), f = window.Util.diaDeFiesta();
    return A.createPrimada({ principalId: ids[0], mesContable: f.slice(0, 7), fecha: f, asistentes: [ids[1]], productos: [{ nombre: 'Poker', costoNeto: 2500, precioVenta: 3500 }] }); });
  await entrarDetalle(page, id); await page.waitForTimeout(400);
  const y = async () => (await page.locator('.asis').first().boundingBox()).y, a = await y();
  const con = (h, d) => ev(page, ([p, h, d]) => { window.Store.actions.setHora(p, h); window.Store.actions.setDireccion(p, d); window.View.render(window.Store.select.state(), window.Controller._ui); }, [id, h, d]);
  await con('19:00', ''); await expect(page.locator('.cita-hoy')).toContainText('7'); expect(await y()).toBe(a);
  await con('19:00', 'Carrera 45 número 12-30, urbanización Los Almendros del Poblado, torre 4, apartamento 1502, Medellín'); expect(await y()).toBe(a);
  await expect(page.locator('a.cita-hoy')).toHaveAttribute('href', /Medell/);
  const m = await page.locator('a.cita-hoy').boundingBox(), px = m.x + 60, py = m.y + m.height / 2; await irHome(page); await page.waitForTimeout(400);
  await ev(page, ([x, y]) => { const b = document.querySelector('[data-act="entrar-primada"], .hoy-card, [data-act="ficha-mia"]'); b.style.cssText += ';position:fixed;z-index:99;left:' + (x - 40) + 'px;top:' + (y - 20) + 'px'; }, [px, py]);
  await page.mouse.click(px, py); await page.waitForTimeout(60); await page.mouse.click(px, py); await page.waitForTimeout(500);
  expect(mapas).toBe(0); expect(page.context().pages().length).toBe(1); await expect(page.locator('a.cita-hoy')).toBeVisible();
});
