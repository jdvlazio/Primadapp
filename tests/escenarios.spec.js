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
const abrirPersona = async (page, pid) => { if (await page.locator('[data-sub="asistentes"]').count()) await seccion(page, 'Asistentes'); await page.locator(`[data-act="config-persona"][data-pid="${pid}"]`).click(); };
// Atajo a una sección de Configurar: el botón que la abre.
async function seccion(page, texto) { await page.locator('[data-act="config-sub"]', { hasText: texto }).click(); await page.waitForTimeout(400); }

test('N1 — cambiar de anfitrión dice qué pasa con el anterior, y "Ya no organiza" lo deshace', async ({ page }) => {
  await abrirApp(page); const { p, ids } = await sembrar(page);
  await configurar(page); await seccion(page, 'Anfitrión'); await page.click(`[data-act="hacer-principal"][data-pid="${ids[1]}"]`); await page.waitForTimeout(400);
  await expect(page.locator('#overlay')).toContainText('Ana sigue organizando'); await page.click('[data-act="pregunta-si"]'); await page.waitForTimeout(400);
  await ev(page, ([p, a]) => window.Store.actions.setRol(p, a, 'principal'), [p, ids[0]]);   // fue un error: vuelve Ana
  await page.goBack(); await page.waitForTimeout(400); if (!await page.locator('[data-sub="asistentes"]').count()) await configurar(page);
  await abrirPersona(page, ids[1]); await page.waitForTimeout(400);
  await page.click('[data-act="ya-no-organiza"]');
  expect((await prim(page)).asistencias.find(a => a.personaId === ids[1]).rol).toBe('asistente');
});

test('N2 — quitar a quien ya pagó avisa que se borra ese pago', async ({ page }) => {
  await abrirApp(page); const { ids } = await sembrar(page);
  await configurar(page); await abrirPersona(page, ids[1]); await page.waitForTimeout(400); await page.click('[data-act="remove-asistencia"]');
  await expect(page.locator('.preg-txt')).toHaveText(/Ya pagó \$[\d.]+: ese pago también se borra/); await page.waitForTimeout(400);
  // "Atrás" del teléfono = Cancelar: vuelve a la persona, sin quitarla. "Cancelar", igual.
  await page.goBack(); await page.waitForTimeout(400); await expect(page.locator('.preg-txt')).toHaveCount(0); await expect(page.locator('[data-act="remove-asistencia"]')).toBeVisible();
  await page.click('[data-act="remove-asistencia"]'); await page.waitForTimeout(400); await page.click('[data-act="pregunta-no"]'); await page.waitForTimeout(400);
  await expect(page.locator('[data-act="remove-asistencia"]')).toBeVisible(); expect((await prim(page)).asistencias.some(a => a.personaId === ids[1])).toBe(true);
  await page.click('[data-act="remove-asistencia"]'); await page.waitForTimeout(400); await page.click('[data-act="pregunta-si"]'); await page.waitForTimeout(400);
  expect((await prim(page)).asistencias.some(a => a.personaId === ids[1])).toBe(false); await expect(page.locator('#overlay .sheet-title')).toContainText('Asistentes');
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

for (const [an, al] of [[320, 568], [390, 844]]) test(`N3c — ${an}: el calendario al crear: las flechas no se corren, cada día se deja tocar y el 31 de un mes no pasa al siguiente`, async ({ page }) => {
  await page.setViewportSize({ width: an, height: al }); await abrirApp(page); await ev(page, () => window.Store.actions.addPersona({ nombre: 'Ana', estado: 'ahorrador' }));
  const w = () => page.waitForTimeout(400), sig = async () => { await page.click(SEL.wzSiguiente); await w(); };
  await page.click(SEL.nuevaPrimada); await page.locator(SEL.wzPrincipal).first().click(); await w(); await sig(); await sig();
  await ev(page, () => { window.Controller._ui.wizard.mesContable = '2019-03'; window.View.render(window.Store.select.state(), window.Controller._ui); }); await w();
  const antes = page.locator('[data-act="wz-mes"][data-id="-1"]'), y = (await antes.boundingBox()).y;
  await page.click('[data-id="2019-03-31"]'); await expect(page.locator('.cal-mes')).toHaveText('Marzo 2019 domingo 31');
  await page.click('[data-act="wz-atras"]'); await w(); await sig(); await expect(page.locator('.cal-d.on')).toHaveText('31');
  for (let k = 0; k < 3; k++) { await antes.click(); expect(Math.abs((await antes.boundingBox()).y - y)).toBeLessThan(1); }
  await expect(page.locator('.cal-mes')).toHaveText('Diciembre 2018 sin día'); await expect(page.locator('.cal-d.on')).toHaveCount(0);
  const m = await page.locator('.cal-d').evaluateAll(l => ({ alto: Math.min(...l.map(b => b.getBoundingClientRect().height)), der: Math.max(...l.map(b => b.getBoundingClientRect().right)) })); expect(m.alto).toBeGreaterThanOrEqual(44); expect(m.der).toBeLessThan(an - 12);
  await page.click('[data-act="wz-mes"][data-id="1"]'); await page.click('[data-act="wz-mes"][data-id="1"]'); await page.click('[data-id="2019-02-28"]'); await w(); await page.click(SEL.wzCrear); await w(); expect((await prim(page)).fecha).toBe('2019-02-28');
});

test('N9 — "Ya no participa": sale de las listas y se puede volver atrás', async ({ page }) => {
  await abrirApp(page); await sembrar(page); const ex = await ev(page, () => window.Store.actions.addPersona({ nombre: 'Exnovio', estado: 'invitado' }));
  const w = () => page.waitForTimeout(400), toca = async (a, x = '') => { await page.click(`[data-act="${a}"]${x}`); await w(); };
  await page.locator('[data-act="open-ajustes"]').first().click(); await w(); await toca('perfil-sec', '[data-sec="personas"]'); await toca('toggle-ajustes-sec', '[data-sec="per-invitado"]'); await toca('editar-persona', `[data-pid="${ex}"]`);
  await toca('ocultar-persona'); await expect(page.locator('#overlay')).toContainText('¿Exnovio ya no participa?'); await toca('pregunta-si'); await expect(page.locator('.toast')).toContainText('Exnovio ya no sale en las listas');
  await expect(page.locator('.sheet')).toContainText('Ya no participan'); await toca('close-overlay');
  await page.click(SEL.nuevaPrimada); await w(); await expect(page.locator(SEL.wzPrincipal, { hasText: 'Beto' })).toHaveCount(1); await expect(page.locator(SEL.wizard)).not.toContainText('Exnovio');
  await toca('wz-cancelar'); await page.locator('[data-act="open-ajustes"]').first().click(); await w(); await toca('perfil-sec', '[data-sec="personas"]');
  if (!await page.locator(`[data-act="editar-persona"][data-pid="${ex}"]`).count()) await toca('toggle-ajustes-sec', '[data-sec="per-oculta"]');
  await toca('editar-persona', `[data-pid="${ex}"]`); await toca('ocultar-persona');
  expect(await ev(page, id => window.Store.select.persona(id).oculta, ex)).toBe(false);
});

test('N4 — doble toque en "Siguiente" no se salta los productos; "7.777" son siete mil', async ({ page }) => {
  await abrirApp(page); await ev(page, () => window.Store.actions.addPersona({ nombre: 'Ana', estado: 'ahorrador' }));
  await page.click(SEL.nuevaPrimada); await page.locator(SEL.wzPrincipal).first().click(); await page.waitForTimeout(400);
  await page.click(SEL.wzSiguiente); await page.click(SEL.wzSiguiente); await expect(page.locator('.wz')).toContainText('¿Qué se vende?'); await expect(page.locator(SEL.wzCrear)).toHaveCount(0);
  await page.waitForTimeout(400); await page.locator('.wz-prod').first().click(); const costo = page.locator('.wz-prodrow [data-plata]').first(); await costo.fill('7.777'); await page.waitForTimeout(400);
  await page.click(SEL.wzSiguiente); await page.waitForTimeout(400); await page.click(SEL.wzCrear); await page.waitForTimeout(300);
  expect((await prim(page)).productos.some(x => x.costoNeto === 7777 || x.precioVenta === 7777)).toBe(true);
});

test('N5 — doble toque al agregar una persona no muestra un error', async ({ page }) => {
  await abrirApp(page); await page.click(SEL.ajustes); await page.waitForTimeout(400); await page.click('[data-sec="personas"]'); await page.waitForTimeout(400); await page.click('[data-act="open-nueva-persona"]'); const n = page.locator('#np-nombre');
  await n.fill('Rosa'); await page.waitForTimeout(400); await page.click('[data-act="add-persona"]'); await page.click('[data-act="add-persona"]', { timeout: 500 }).catch(() => {}); await page.waitForTimeout(200);
  expect(await page.locator('.toast').allInnerTexts().then(t => t.join())).not.toContain('Escribí el nombre');
  expect(await ev(page, () => window.Store.select.state().personas.length)).toBe(1);
});

test('N6 — link de la cuenta de alguien que ya no está: lo dice', async ({ page }) => {
  await page.route(/supabase/i, r => r.abort()); await page.goto('/?cuenta=no-existe');
  await expect(page.locator('.toast').first()).toContainText(/ya no está|revisá la señal/, { timeout: 15000 });
});

test('N7 — "Atrás" vuelve de a un paso', async ({ page }) => {
  await abrirApp(page); await sembrar(page); await configurar(page); await seccion(page, 'Asistentes');
  await page.click('[data-act="open-exonerar"]'); await page.waitForTimeout(400); await page.goBack(); await page.waitForTimeout(400);
  await expect(page.locator('.sheet-title')).toHaveText('Asistentes'); await page.locator('[data-act="config-persona"]').first().click(); await page.waitForTimeout(400);
  await page.goBack(); await page.waitForTimeout(400); await expect(page.locator('.sheet-title')).toHaveText('Asistentes'); await page.goBack(); await page.waitForTimeout(400);
  await expect(page.locator('.sheet')).toContainText('Nombre y fecha'); await expect(page.locator('#overlay')).toBeVisible();
});

for (const w of [320, 390]) test('N8 — nada se sale de la pantalla ni queda chico para el dedo a ' + w + 'px', async ({ page }) => {
  await page.setViewportSize({ width: w, height: 700 }); await abrirApp(page); await sembrar(page, { Beto: 'Maximiliano Bartolomé Santacruz', prod: 'Aguardiente Antioqueño Sin Azúcar' });
  const sale = () => ev(page, () => { const W = innerWidth, q = document.querySelector('#overlay:not([hidden]) .sheet') || document.querySelector('#screen');
    return [...q.querySelectorAll('*')].filter(e => { const r = e.getBoundingClientRect(); return r.width && (r.right > W + 1 || r.left < -1); }).map(e => e.className + ':' + Math.round(e.getBoundingClientRect().right)).slice(0, 5); });
  expect(await sale()).toEqual([]); await configurar(page); expect(await sale()).toEqual([]);
  for (const s of ['Nombre y fecha', 'Anfitrión', 'Cover', 'Productos']) { await seccion(page, s); expect(await sale(), s).toEqual([]);
    if (s === 'Productos') { if (await page.locator('[data-act="ver-vendidos"]').count()) { await page.click('[data-act="ver-vendidos"]'); await page.waitForTimeout(400); } await page.click('[data-act="otro-producto"]'); await page.waitForTimeout(400); await expect(page.locator('.prod-new-bot')).toBeVisible(); expect(await sale(), 'Producto nuevo').toEqual([]); }
    await page.goBack(); await page.waitForTimeout(400); }
  await seccion(page, 'Asistentes'); expect(await sale(), 'Asistentes').toEqual([]); await page.click('[data-act="open-exonerar"]'); await page.waitForTimeout(400); expect(await sale(), 'Exonerar').toEqual([]); await page.goBack(); await page.waitForTimeout(400);
  await page.goBack(); await page.waitForTimeout(400); await page.goBack(); await page.waitForTimeout(400);
  if (!await page.locator('.balance-panel').count()) await page.click(SEL.balanceToggle); expect(await sale(), 'Balance').toEqual([]); await irHome(page); await page.waitForTimeout(400);
  await page.click(SEL.nuevaPrimada); await page.waitForTimeout(400); if (await page.locator(SEL.wzPrincipal).count()) await page.locator(SEL.wzPrincipal).first().click();
  await page.waitForTimeout(400); if (await page.locator(SEL.wzSiguiente).count()) { await page.click(SEL.wzSiguiente); await page.waitForTimeout(400); }
  expect(await sale(), 'crear').toEqual([]);
  const b = page.locator('.wz-prodrow .xmini'); if (await b.count()) { const r = await b.first().boundingBox(); expect(Math.min(r.width, r.height)).toBeGreaterThanOrEqual(36); }
});

test('N10 — el mismo día: la dirección que llega no corre los productos, y un doble toque no abre el mapa', async ({ page }) => {
  await abrirApp(page); let mapas = 0; await page.context().route(/google\.com\/maps/, r => { mapas++; r.abort(); });
  const id = await ev(page, () => { const A = window.Store.actions, ids = ['Ana', 'Beto'].map(nombre => A.addPersona({ nombre, estado: 'ahorrador' })), f = window.Util.diaDeFiesta();
    return A.createPrimada({ principalId: ids[0], mesContable: f.slice(0, 7), fecha: f, asistentes: [ids[1]], productos: [{ nombre: 'Poker', costoNeto: 2500, precioVenta: 3500 }] }); });
  await entrarDetalle(page, id); await page.waitForTimeout(400);
  await ev(page, () => { document.querySelector('#screen').style.paddingBottom = '900px'; });   // con de dónde bajar
  const y = async () => (await page.locator('.asis').first().boundingBox()).y, a = await y();
  await expect(page.locator('.cita-hoy')).toHaveCount(0); await expect(page.locator('.topbar-dia')).toContainText('Hoy, ');
  const con = (h, d) => ev(page, ([p, h, d]) => { window.Store.actions.setHora(p, h); window.Store.actions.setDireccion(p, d); window.View.render(window.Store.select.state(), window.Controller._ui); }, [id, h, d]);
  await con('19:00', ''); await expect(page.locator('.topbar-dia')).toContainText('Hoy, 7'); expect(await y()).toBe(a);
  await con('19:00', 'Carrera 45 número 12-30, urbanización Los Almendros del Poblado, torre 4, apartamento 1502, Medellín'); expect(await y()).toBe(a);
  await expect(page.locator('a.cita-hoy')).toHaveAttribute('href', /Medell/);
  const m = await page.locator('a.cita-hoy').boundingBox(), px = m.x + 60, py = m.y + m.height / 2; await irHome(page); await page.waitForTimeout(400);
  await ev(page, ([x, y]) => { const b = document.querySelector('[data-act="entrar-primada"], .hoy-card, [data-act="ficha-mia"]'); b.style.cssText += ';position:fixed;z-index:99;left:' + (x - 40) + 'px;top:' + (y - 20) + 'px'; }, [px, py]);
  await page.mouse.click(px, py); await page.waitForTimeout(60); await page.mouse.click(px, py); await page.waitForTimeout(500);
  expect(mapas).toBe(0); expect(page.context().pages().length).toBe(1); await expect(page.locator('a.cita-hoy')).toBeVisible();
});

// Una noche con catálogo largo: 12 personas y 11 productos, hoy.
async function nocheLarga(page) {
  return ev(page, () => { const A = window.Store.actions, hoy = window.Util.diaDeFiesta();
    const ids = ['Ana', 'Beto', 'Caro', 'Dani', 'Eli', 'Fede', 'Gabi', 'Hugo', 'Juan David', 'Juan Pablo', 'Kike', 'María Fernanda Villamizar'].map(nombre => A.addPersona({ nombre, estado: 'ahorrador' }));
    const em = [...'🍺🍻🥫🌭🥃💧🥤🍟🍫🍬🍿'], p = A.createPrimada({ principalId: ids[0], mesContable: hoy.slice(0, 7), fecha: hoy, asistentes: ids.slice(1), productos: em.map((emoji, i) => ({ nombre: 'Producto ' + (i + 1), emoji, costoNeto: 1000, precioVenta: 2000 })) });
    return { p, ids }; });
}
const fila = (page, pid) => page.locator(`.asis-fila[data-pid="${pid}"]`);

test('N11 — con la ficha abierta, el nombre se queda arriba al bajar y se va con su ficha', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 760 }); await abrirApp(page); const { p, ids } = await nocheLarga(page); await entrarDetalle(page, p); await page.waitForTimeout(400);
  await fila(page, ids[1]).click(); await page.waitForTimeout(700);
  const alFinal = () => ev(page, () => { const s = document.querySelector('.app-scroll'), r = document.querySelector('.asis.on').getBoundingClientRect(); s.scrollTop += r.bottom - 420; });
  await alFinal(); const nom = () => ev(page, pid => ({ y: document.querySelector(`.asis-fila[data-pid="${pid}"]`).getBoundingClientRect().top - document.querySelector('.app-scroll').getBoundingClientRect().top }), ids[1]);   // desde donde empieza la lista: arriba puede estar "Sin señal"
  expect(Math.round((await nom()).y)).toBe(0);
  // Lo que se ve en ese punto es el nombre, no el producto que quedó debajo
  expect(await ev(page, () => !!document.elementFromPoint(120, document.querySelector('.app-scroll').getBoundingClientRect().top + 20).closest('.asis.on > .asis-fila'))).toBe(true);
  // Apuntar con el nombre arriba no mueve nada
  const mas = page.locator('.asis.on [data-act="item-plus"]').last(), y = (await mas.boundingBox()).y; await mas.click(); await page.waitForTimeout(500);
  expect(Math.abs((await page.locator('.asis.on [data-act="item-plus"]').last().boundingBox()).y - y)).toBeLessThan(1.5); expect(Math.round((await nom()).y)).toBe(0);
  // Cerrarla desde arriba deja el nombre donde se tocó
  await fila(page, ids[1]).click(); await page.waitForTimeout(700); const tras = (await nom()).y; expect(tras).toBeGreaterThanOrEqual(-1); expect(tras).toBeLessThan(40);
  // Y abierta otra vez, más abajo de su ficha ya no está
  await fila(page, ids[1]).click(); await page.waitForTimeout(700);
  await ev(page, () => { const s = document.querySelector('.app-scroll'); s.scrollTop += document.querySelector('.asis.on').getBoundingClientRect().bottom + 5; });
  expect((await nom()).y).toBeLessThan(-40);
});

test('N12 — letra más grande: se prende en el Perfil, queda guardada y nada se sale', async ({ browser }) => {
  for (const ancho of [390, 360, 320]) {
    const cx = await browser.newContext({ viewport: { width: ancho, height: 760 }, screen: { width: ancho, height: 760 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' }), page = await cx.newPage();
    await page.route(/supabase/i, r => r.abort());
    const abre = async () => { await page.goto('/'); await page.waitForFunction(() => window.__appReady === true); await ev(page, () => { const s = document.getElementById('splash'); if (s) s.remove(); }); };
    await abre(); const { p } = await nocheLarga(page); await page.waitForTimeout(400); await page.click('[data-act="open-ajustes"]'); await page.waitForTimeout(400);
    const boton = page.locator('[data-act="toggle-letra"]');
    if (ancho < 350) { expect(await boton.count()).toBe(0); await cx.close(); continue; }   // no hay de dónde agrandar
    const w = () => ev(page, () => window.innerWidth); expect(await w()).toBe(ancho);
    await boton.click(); await page.waitForTimeout(500); const chico = Math.max(320, Math.round(ancho / 1.2)); expect(await w()).toBe(chico); await expect(boton).toHaveAttribute('aria-checked', 'true');
    const cabe = async d => expect(await ev(page, () => [...document.querySelectorAll('.app-scroll, .sheet')].filter(x => x.offsetParent !== null || x.className.includes('app')).every(x => x.scrollWidth <= x.clientWidth)), d).toBe(true);
    await cabe('ajustes'); await abre(); await page.waitForTimeout(300); expect(await w()).toBe(chico); await cabe('inicio');
    await entrarDetalle(page, p); await page.waitForTimeout(500); await page.locator('.asis-fila').last().click(); await page.waitForTimeout(700); await cabe('primada');
    await irHome(page); await page.waitForTimeout(400); await page.click('[data-act="open-ajustes"]'); await page.waitForTimeout(400); await boton.click(); await page.waitForTimeout(500); expect(await w()).toBe(ancho);
    await cx.close();
  }
});

test('N13 — con el nombre pegado, abrir a otro no mueve la fila tocada', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 760 }); await abrirApp(page); const { p } = await nocheLarga(page); await irHome(page); await entrarDetalle(page, p); await page.waitForTimeout(500);
  const saltos = await ev(page, async () => {
    const sc = document.querySelector('.app-scroll'), ids = [...document.querySelectorAll('.asis-fila')].map(f => f.dataset.pid), mal = [], f = id => document.querySelector(`.asis-fila[data-pid="${id}"]`), dos = () => new Promise(r => setTimeout(r, 380));
    const abierta = id => f(id).getAttribute('aria-expanded') === 'true';
    for (const [a, b] of [[4, 5], [3, 4], [5, 7]]) { if (!ids[b]) continue;
      if (!abierta(ids[a])) { f(ids[a]).click(); await dos(); }
      const alto = f(ids[a]).parentElement.offsetTop + f(ids[a]).parentElement.offsetHeight; sc.scrollTop = alto - 450; await dos();
      const y = f(ids[b]).getBoundingClientRect().top; if (y < 60 || y > 600) { mal.push(['fuera', a, b, y]); continue; }
      f(ids[b]).click(); const y2 = f(ids[b]).getBoundingClientRect().top; if (Math.abs(y2 - y) > 2) mal.push([a, b, y, y2]); await dos();
    }
    return mal;
  });
  expect(saltos).toEqual([]);
});

test('N14 — Perfil: doble toque, "atrás", foco del interruptor y lugar en la lista', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 600 }); await abrirApp(page); await nocheLarga(page); await irHome(page);
  await page.click('[data-act="open-ajustes"]'); await page.waitForTimeout(450);
  const c = await page.locator('[data-act="perfil-sec"][data-sec="personas"]').boundingBox(), x = c.x + 40, y = c.y + c.height / 2;
  await page.mouse.click(x, y); await page.waitForTimeout(120); await page.mouse.click(x, y); await page.waitForTimeout(450);
  await expect(page.locator('.sheet-title')).toHaveText('Personas');
  if (!await page.locator('.persona-list [data-act="editar-persona"]').count()) { await page.click('[data-act="toggle-ajustes-sec"][data-sec="per-ahorrador"]'); await page.waitForTimeout(450); }
  const lugar = () => page.evaluate(() => Math.round(document.querySelector('.sheet').scrollTop));
  await page.evaluate(() => { document.querySelector('.sheet').scrollTop = 120; }); const antes = await lugar(); expect(antes).toBeGreaterThan(0);
  await page.evaluate(() => document.querySelectorAll('[data-act="editar-persona"]')[3].click()); await page.waitForTimeout(450); expect(await lugar()).toBe(0);
  await page.goBack(); await page.waitForTimeout(450); expect(await lugar()).toBe(antes);
  await page.goBack(); await page.waitForTimeout(450); await expect(page.locator('.sheet-title')).toHaveText('Perfil');
  const sw = page.locator('[data-act="toggle-letra"]');
  if (await sw.count()) { await sw.focus(); await page.keyboard.press('Space'); expect(await page.evaluate(() => document.activeElement.dataset.act)).toBe('toggle-letra'); await page.keyboard.press('Space'); await expect(sw).toHaveAttribute('aria-checked', 'false'); }
});

test('N20 — el último pago cierra la cuenta y otro toque lo deshace; la fila no se corre', async ({ page }) => {
  await abrirApp(page); const { p, ids } = await sembrar(page); await entrarDetalle(page, p); await page.waitForTimeout(500);
  const c = page.locator(`.bal-pay[data-pid="${ids[2]}"]`), y0 = (await c.boundingBox()).y;
  await c.click(); await expect(page.locator('.toast')).toContainText('la cuenta quedó cerrada'); expect((await prim(page)).estado).toBe('cerrada');
  await page.waitForTimeout(400); expect(Math.abs((await c.boundingBox()).y - y0)).toBeLessThan(2);
  await c.click(); await expect(page.locator('.toast')).toContainText('La cuenta se reabrió');
  const q = await prim(page); expect(q.estado).toBe('abierta'); expect(q.asistencias.find(a => a.personaId === ids[2]).pagado).toBe(false);
});

test('N20b — cerrada a mano: desmarcar a otra persona no la reabre', async ({ page }) => {
  await abrirApp(page); const { p, ids } = await sembrar(page); await entrarDetalle(page, p); await page.waitForTimeout(500);
  await page.click(`.bal-pay[data-pid="${ids[2]}"]`); await page.waitForTimeout(500);
  await page.click('.cerrar-link'); await page.waitForTimeout(500); expect((await prim(page)).estado).toBe('abierta');
  await page.locator('[data-act="cerrar-primada"]').first().click(); await page.waitForTimeout(400); await page.click('[data-act="pregunta-si"]'); await page.waitForTimeout(500);
  await expect(page.locator('.bal-lista')).toHaveCount(0); await page.click('[data-act="toggle-pagos"]'); await page.waitForTimeout(500);   // terminada: los pagos van plegados
  const c = await page.locator(`.bal-pay[data-pid="${ids[1]}"]`).boundingBox(), x = c.x + c.width / 2, y = c.y + c.height / 2, debe = async () => (await prim(page)).asistencias.filter(a => !a.pagado && a.rol !== 'principal').map(a => a.personaId).join();
  await page.mouse.click(x, y); await page.mouse.click(x, y); expect(await debe()).toBe(ids[1]);   // al volver la deuda cambia lo de arriba: el segundo toque seguido no marca nada
  await expect(page.locator('.bal-amount.por-cobrar')).toBeVisible(); expect((await prim(page)).estado).toBe('cerrada');
});

test('N21b — quien pagó antes y debe la de hoy no lee "Todo pagado"', async ({ page }) => {
  await abrirApp(page); const { ids } = await sembrar(page);
  await ev(page, i => { const A = window.Store.actions, h = window.Util.diaDeFiesta(); A.createPrimada({ principalId: i[0], mesContable: h.slice(0, 7), fecha: h, asistentes: [i[1]] }); Object.assign(window.Controller._ui, { yo: i[1], overlay: 'cuenta', cuentaPid: i[1], view: 'home' }); A.seleccionarPrimada(window.Store.select.state().primadas[0].id); }, ids);
  await expect(page.locator('.cuenta-ok')).toContainText('primadas anteriores'); await expect(page.locator('.cuenta-ya')).toHaveCount(1); await expect(page.locator('.cuenta-ya')).not.toContainText('Primada de');
});

test('N21 — "Al día" abre lo que ya pagaste, con su detalle, y "atrás" lo cierra', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await abrirApp(page); const { p, ids } = await sembrar(page, { Ana: 'Maximiliana Montenegro' });
  await ev(page, i => { window.Controller._ui.yo = i; window.Store.actions.seleccionarPrimada(window.Store.select.state().primadas[0].id); }, ids[1]); await irHome(page); await page.waitForTimeout(400);
  const b = page.locator('button.yo-aldia'); expect((await b.boundingBox()).height).toBeGreaterThanOrEqual(44); await b.click();
  await expect(page.locator('#overlay .sheet-title')).toHaveText(/^Pagaste en \d{4}$/); await expect(page.locator('.cobrar-tot.ya')).toHaveText(await page.locator('.cuenta-ya-n').first().textContent()); await expect(page.locator('.cuenta-ok')).toHaveCount(0); await page.waitForTimeout(400);
  const f = page.locator(`[data-act="cuenta-detalle"][data-id="${p}"]`); await f.click(); await expect(page.locator('.pagar-desglose')).toContainText('Poker');
  expect(await ev(page, () => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await page.goBack(); await expect(page.locator('#overlay')).toBeHidden();
});

test('N24 — se ve quién quedó sin nada, marcar un pago no corre la lista y el monto se copia pelado', async ({ page, context }) => {
  await page.setViewportSize({ width: 320, height: 640 }); await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await abrirApp(page); const { ids } = await sembrar(page);
  const r = await ev(page, i => { const A = window.Store.actions, S = window.Store.select, x = A.addPersona({ nombre: 'Maximiliana Montenegro', estado: 'invitado' }), y = A.addPersona({ nombre: 'Rosa', estado: 'invitado' });
    const mk = f => { const id = A.createPrimada({ principalId: i[0], mesContable: f.slice(0, 7), fecha: f, asistentes: [i[1], x, y], productos: [{ nombre: 'Poker', emoji: '🍺', costoNeto: 2000, precioVenta: 3500 }] }); A.changeItem(id, i[1], S.state().primadas.find(p => p.id === id).productos[0].id, 1); return id; };
    mk('2021-02-06'); const id = mk('2021-03-06'); A.seleccionarPrimada(id); return { id, x, y }; }, ids);
  await ev(page, r => { Object.assign(window.Controller._ui, { view: 'detalle', overlay: null, balanceOpen: true }); window.View.render(window.Store.select.state(), window.Controller._ui); }, r);
  const l = page.locator('.sin-ap > span:not([aria-hidden])'); await expect(l).toHaveText('Sin nada apuntado: Maximiliana Montenegro y Rosa');
  const f = page.locator('[data-act="toggle-pagado"]').first(), alto = async () => (await page.locator('.sin-ap').boundingBox()).height, h = await alto();
  await ev(page, r => window.Store.actions.setPagado(r.id, r.x, true), r); await expect(l).toHaveText('Sin nada apuntado: Rosa'); expect(await alto()).toBe(h);
  await ev(page, r => window.Store.actions.setPagado(r.id, r.y, true), r); await expect(l).toHaveCount(0); expect(await alto()).toBe(h); await expect(f).toBeVisible();
  expect(await ev(page, () => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await ev(page, i => { Object.assign(window.Controller._ui, { view: 'home', overlay: 'cuenta', yo: i, cuentaPid: i }); window.View.render(window.Store.select.state(), window.Controller._ui); }, ids[1]);
  const c = page.locator('[data-act="copiar-monto"]'); expect(await c.count()).toBeGreaterThan(1);
  for (const b of await c.all()) { const q = await b.boundingBox(); expect(q.height).toBeGreaterThanOrEqual(36); expect(q.x + q.width).toBeLessThanOrEqual(320); }
  const m = await c.first().getAttribute('data-monto'); expect(m).toMatch(/^\d+$/); await c.first().click(); await expect(page.locator('.toast')).toContainText('Monto copiado');
  expect(await ev(page, () => navigator.clipboard.readText())).toBe(m);
});

// Una primada vieja con cosas vendidas (una con nombre larguísimo) y la de hoy, que solo tiene Poker.
const conVendidos = (page, ids) => ev(page, i => { const A = window.Store.actions, S = window.Store.select, h = window.Util.diaDeFiesta();
  const v = A.createPrimada({ principalId: i[0], mesContable: '2021-03', fecha: '2021-03-06', productos: [['Smirnoff', '🧊', 13000, 14500], ['Agua', '💧', 2000, 3500], ['Aguardiente Antioqueño Sin Azúcar Grande', '🥃', 4000, 6000]].map(([nombre, emoji, costoNeto, precioVenta]) => ({ nombre, emoji, costoNeto, precioVenta })) });
  S.state().primadas.find(p => p.id === v).productos.forEach((x, n) => { for (let k = 0; k <= n; k++) A.changeItem(v, i[0], x.id, 1); });
  const hoy = A.createPrimada({ principalId: i[0], mesContable: h.slice(0, 7), fecha: h, asistentes: [i[1]], productos: [{ nombre: 'Poker', emoji: '🍺', costoNeto: 2000, precioVenta: 3500 }] }); A.seleccionarPrimada(hoy); return hoy; }, ids);

for (const alto of [640, 900]) test('N22 — ' + alto + ': un producto ya vendido se agrega sin escribir, desde la ficha y desde Configurar', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: alto });
  await abrirApp(page); const { ids } = await sembrar(page); const hoy = await conVendidos(page, ids); await entrarDetalle(page, hoy); await page.waitForTimeout(400);
  const de = () => ev(page, h => window.Store.select.state().primadas.find(p => p.id === h).productos.map(x => [x.nombre, x.emoji, x.costoNeto, x.precioVenta].join()), hoy);
  await ev(page, i => { Object.assign(window.Controller._ui, { overlay: 'add-prod', addProdPid: i }); window.View.render(window.Store.select.state(), window.Controller._ui); }, ids[1]);
  const c = n => page.locator(`.ya-chip[data-nom="${n}"]`);
  await page.waitForTimeout(400);   // que termine de subir la hoja
  await expect(c('Smirnoff')).toBeVisible(); expect(await page.locator('.ya-chip').evaluateAll(l => l.every(b => b.getBoundingClientRect().height >= 44 && b.getBoundingClientRect().right <= 320))).toBe(true);
  await expect(page.locator('#pn-nombre')).toHaveCount(0); await page.waitForTimeout(500); if (await page.locator('[data-act="ver-vendidos"]').count()) { await page.click('[data-act="ver-vendidos"]'); await page.waitForTimeout(400); } await page.click('[data-act="otro-producto"]'); await page.waitForTimeout(500); await expect(page.locator('.prod-mar')).toBeHidden(); const y = (await c('Agua').boundingBox()).y; await page.fill('#pn-costo', '999');
  await c('Smirnoff').click(); await expect(page.locator('#pn-nombre')).toHaveValue('Smirnoff'); await expect(page.locator('#pn-venta')).toHaveValue('$14.500'); await expect(page.locator('#pn-costo')).toHaveValue('$13.000'); await expect(c('Smirnoff')).toHaveClass(/on/); expect(Math.abs((await c('Agua').boundingBox()).y - y)).toBeLessThan(2);
  await page.waitForTimeout(400); await c('Agua').click(); await expect(page.locator('#pn-venta')).toHaveValue('$3.500'); await expect(page.locator('#pn-emoji')).toHaveValue('💧'); await expect(page.locator('.ya-chip.on')).toHaveCount(1);
  await page.fill('#pn-nombre', 'smirnof'); await expect(c('Agua')).not.toHaveClass(/on/);
  await page.waitForTimeout(400); await c('Agua').click(); await page.click('#overlay [data-act="add-producto"]');
  expect((await de())[1]).toBe('Agua,💧,2000,3500'); expect(await ev(page, h => window.Store.select.state().primadas.find(p => p.id === h).consumos.length, hoy)).toBe(1);
  await ev(page, () => { Object.assign(window.Controller._ui, { overlay: 'config-primada', configSub: 'productos', prodNuevo: false }); window.View.render(window.Store.select.state(), window.Controller._ui); });
  await expect(c('Agua')).toHaveCount(0); await page.waitForTimeout(500); // Configurar: los campos están guardados; el primer toque los abre llenos y un doble toque no elige otro
  await expect(c('Smirnoff')).toHaveCount(0); await page.click('[data-act="ver-vendidos"]'); await page.waitForTimeout(500);
  await expect(page.locator('#pn-nombre')).toHaveCount(0); const bx = await c('Smirnoff').boundingBox(), px = bx.x + bx.width / 2, py = bx.y + bx.height / 2; await page.mouse.click(px, py); await page.mouse.click(px, py); await expect(page.locator('#pn-nombre')).toHaveValue('Smirnoff');
  await expect(c('Smirnoff')).toHaveClass(/on/); await page.waitForTimeout(500); const y2 = (await c('Smirnoff').boundingBox()).y; await c('Smirnoff').click(); expect(Math.abs((await c('Smirnoff').boundingBox()).y - y2)).toBeLessThan(2); await page.waitForTimeout(400); await page.click('#overlay [data-act="add-producto"]'); expect((await de())[2]).toBe('Smirnoff,🧊,13000,14500');
});

for (const alto of [640, 900]) test('N23 — ' + alto + ': al crear una primada, los ya vendidos se prenden y se apagan sin correrse', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: alto });
  await abrirApp(page); const { ids } = await sembrar(page); await conVendidos(page, ids); await irHome(page); await page.click('[data-act="new-primada"]');
  await ev(page, () => { window.Controller._ui.wizard.paso = 2; window.View.render(window.Store.select.state(), window.Controller._ui); });
  const c = page.locator('.ya-chip', { hasText: 'Smirnoff' }), filas = page.locator('.wz-prodrow'), n = await filas.count(); await page.waitForTimeout(500); const y = (await c.boundingBox()).y;
  await c.click(); await expect(filas).toHaveCount(n + 1); await expect(c).toHaveClass(/on/); await page.waitForTimeout(400); expect(Math.abs((await c.boundingBox()).y - y)).toBeLessThan(2);
  await expect(page.locator('.wz-prod-v').last()).toHaveText(/14\.500/); await expect(page.locator('[data-wz]')).toHaveCount(0);
  await page.waitForTimeout(400); await c.click(); await expect(filas).toHaveCount(n); await expect(c).not.toHaveClass(/on/);
  await page.locator('[data-act="wz-prod-add"]').click(); await page.locator('[data-wz="nombre"]').last().fill('Smirnoff'); await expect(c).toHaveClass(/on/);
  expect(await ev(page, () => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});

test('N30 — la plata se escribe con puntos: teclado real, borrar en el medio, y se guarda aunque se cierre sin salir del campo', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await abrirApp(page); const { p, pr } = await sembrar(page); await configurar(page); await seccion(page, 'Productos');
  await page.locator('#overlay [data-act]', { hasText: 'Poker' }).first().click(); await page.waitForTimeout(400);
  const costo = page.locator('[data-ch="costo-producto"]'), venta = page.locator('[data-ch="venta-producto"]'), de = async () => { const x = (await prim(page)).productos[0]; return [x.costoNeto, x.precioVenta].join(); };
  await expect(venta).toHaveValue('$3.500'); expect(await venta.getAttribute('inputmode')).toBe('numeric');
  await venta.click(); await page.waitForTimeout(50); await page.keyboard.type('140000', { delay: 15 });   // al tocarlo queda elegido: se reemplaza
  await expect(venta).toHaveValue('$140.000'); expect(await venta.evaluate(i => i.scrollWidth <= i.clientWidth)).toBe(true);
  await page.keyboard.press('ArrowLeft'); await page.keyboard.press('ArrowLeft'); await page.keyboard.press('ArrowLeft'); await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('Backspace'); await expect(venta).toHaveValue('$14.000'); await page.keyboard.type('5'); await expect(venta).toHaveValue('$145.000');   // el cursor sigue en su cifra
  await costo.click(); await page.waitForTimeout(50); expect(await de()).toBe('2500,145000');   // salir del campo lo guardó
  await page.keyboard.type('4000'); await page.locator('#overlay [data-act="close-overlay"]').click(); expect(await de()).toBe('4000,145000');
  // Cover de ese mes: se guarda por tecla; vacío no vale y un 0 sí.
  await page.waitForTimeout(400); await configurar(page).catch(() => {}); await seccion(page, 'Cover');
  const cov = page.locator('[data-ch="cover-primada-ahorrador"]'), cv = async () => (await prim(page)).cover.ahorrador;
  await cov.click(); await page.waitForTimeout(50); await page.keyboard.type('20000'); await expect(cov).toHaveValue('$20.000'); expect(await cv()).toBe(20000);
  await page.keyboard.press('ControlOrMeta+a'); await page.keyboard.press('Backspace'); await cov.blur(); await expect(cov).toHaveValue(/^\$\d/); const q = await cv(); expect(q).toBeGreaterThan(0);
  await cov.click(); await page.waitForTimeout(50); await page.keyboard.type('0'); expect(await cv()).toBe(0); await expect(cov).toHaveValue('$0');
});

test('N46 — El círculo de la cuenta se queda bajo el dedo y se deshace; el margen se ve mientras se escribe', async ({ page }) => {
  await abrirApp(page); const { p, ids } = await sembrar(page); const w = () => page.waitForTimeout(450);
  const mes = new Date(Date.now() - 40 * 864e5).toISOString().slice(0, 10);
  await ev(page, ({ p, d }) => { window.Store.actions.setFecha(p, d); }, { p, d: mes });
  const pid = await ev(page, p => { const x = window.Store.select.state().primadas.find(q => q.id === p); return x.asistencias.find(a => window.Store.select.saldoDe(x, a) > 0).personaId; }, p);
  await ev(page, pid => { Object.assign(window.Controller._ui, { view: 'home', overlay: 'cuenta', cuentaPid: pid, cuentaLink: null, cuentaFijo: null }); window.View.render(window.Store.select.state(), window.Controller._ui); }, pid); await w();
  const c = page.locator('.cuenta-pay'), y = (await c.boundingBox()).y, pag = () => ev(page, ({ p, pid }) => window.Store.select.state().primadas.find(q => q.id === p).asistencias.find(a => a.personaId === pid).pagado, { p, pid });
  await c.click(); await w(); expect(await pag()).toBe(true); await expect(c).toHaveClass(/ on/); expect(Math.abs((await c.boundingBox()).y - y)).toBeLessThan(1);
  await c.click(); await w(); expect(await pag()).toBe(false); expect(Math.abs((await c.boundingBox()).y - y)).toBeLessThan(1);
  await page.click('[data-act="close-overlay"]'); await w();
  await ev(page, p => { Object.assign(window.Controller._ui, { view: 'detalle', overlay: 'config-primada', configSub: 'productos' }); window.Store.actions.seleccionarPrimada(p); window.View.render(window.Store.select.state(), window.Controller._ui); }, p); await w();
  await page.locator('[data-act="toggle-cfg-prod"]').first().click(); await w();
  await page.locator('[data-ch="costo-producto"]').fill('2000'); await page.locator('[data-ch="venta-producto"]').fill('5000'); await expect(page.locator('.prow.open .prod-mar')).toContainText('$3.000');
  await page.locator('[data-ch="venta-producto"]').fill('1000'); await expect(page.locator('.prow.open .prod-mar')).toHaveClass(/cero/);
  await page.locator('.prod-plegar').click(); await w(); await expect(page.locator('.acc-head').first()).toContainText('Pierde $1.000');
});

test('N47 — "Igual que" elige anfitrión con los nombres y "atrás" vuelve; en Pagar, el círculo de otro se queda en su sitio', async ({ page }) => {
  await abrirApp(page); const { p } = await sembrar(page); const w = () => page.waitForTimeout(450), tit = page.locator('.sheet-title');
  await ev(page, p => { window.Store.actions.setFecha(p, new Date(Date.now() - 40 * 864e5).toISOString().slice(0, 10)); }, p);
  const pid = await ev(page, p => { const x = window.Store.select.state().primadas.find(q => q.id === p); return x.asistencias.find(a => window.Store.select.saldoDe(x, a) > 0).personaId; }, p);
  await ev(page, ({ p, pid }) => { window.Store.actions.seleccionarPrimada(p); Object.assign(window.Controller._ui, { view: 'detalle', overlay: 'pagar', pagarPid: pid }); window.View.render(window.Store.select.state(), window.Controller._ui); }, { p, pid }); await w();
  const c = page.locator('.cuenta-pay'), y = (await c.boundingBox()).y, pag = () => ev(page, ({ p, pid }) => window.Store.select.state().primadas.find(q => q.id === p).asistencias.find(a => a.personaId === pid).pagado, { p, pid });
  for (const v of [true, false]) { await c.click(); await w(); expect(await pag()).toBe(v); expect(Math.abs((await c.boundingBox()).y - y)).toBeLessThan(1); }
  await page.click('[data-act="close-overlay"]'); await w();
  await page.click('[data-act="volver-home"]'); await w(); await page.click('[data-act="new-primada"]'); await expect(tit).toHaveText('¿Quién organiza?'); await w();
  await page.click('[data-act="wz-como"]'); await expect(tit).toHaveText(/^Igual que /); await w();
  await page.click('[data-act="wz-elegir"]'); await expect(tit).toHaveText('Anfitrión'); await w();
  await page.goBack(); await expect(tit).toHaveText(/^Igual que /); await expect(page.locator('.wz-anf')).toContainText('Elegir'); await w();
  await page.click('[data-act="wz-elegir"]'); await w(); const n = page.locator('[data-act="wz-anfitrion"]').first(), nom = await n.textContent(); await n.click(); await w();
  await expect(page.locator('.wz-anf')).toContainText(nom); await expect(page.locator('#overlay select')).toHaveCount(0);
});

test('N48 — Un renglón por primada y por consumo, y la cuenta de otro igual desde Por cobrar y desde la primada', async ({ page }) => {
  await abrirApp(page); const { p } = await sembrar(page); const w = () => page.waitForTimeout(450);
  const ver = ui => ev(page, ui => { Object.assign(window.Controller._ui, ui); window.View.render(window.Store.select.state(), window.Controller._ui); }, ui);
  await ev(page, p => { window.Store.actions.setFecha(p, new Date(Date.now() - 40 * 864e5).toISOString().slice(0, 10)); window.Store.actions.seleccionarPrimada(p); }, p);
  const pid = await ev(page, p => { const x = window.Store.select.state().primadas.find(q => q.id === p); return x.asistencias.find(a => window.Store.select.saldoDe(x, a) > 0).personaId; }, p);
  await ver({ view: 'primadas', overlay: null }); await w();
  for (const s of ['.hist-fila.una .hist-sub']) expect(await page.locator(s).first().evaluate(x => { const n = x.parentNode.querySelector('.hist-name').getClientRects(), r = x.getClientRects()[0]; return Math.abs(r.bottom - n[n.length - 1].bottom); })).toBeLessThan(6);
  await expect(page.locator('.hist-fila.una').first()).not.toContainText('persona');
  await ev(page, p => { window.Store.select.state().primadas.find(q => q.id === p).pago.breB = '@prueba'; }, p);
  await ver({ view: 'detalle', overlay: 'ultimo' }); await w();
  for (const b of await page.locator('.ult-fila').evaluateAll(l => l.map(x => x.getBoundingClientRect().height))) expect(b).toBeLessThan(76);
  const lee = async ui => { await ver(ui); await w(); return ev(page, () => ['.sheet-title', '.pagar-amount', '.pagar-to', '.pagar-desglose', '.cuenta-pay'].map(s => (document.querySelector('#overlay ' + s) || {}).textContent)); };
  expect(await lee({ view: 'home', overlay: 'cuenta', cuentaPid: pid, cuentaLink: null, cuentaFijo: null })).toEqual(await lee({ view: 'detalle', overlay: 'pagar', pagarPid: pid }));
  expect(await ev(page, () => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('N49 — La llave se copia desde el Balance sin marcar a nadie, cobrar al último no mueve la lista, y cerrada no ofrece "Lo último"', async ({ page }) => {
  await abrirApp(page); const { p } = await sembrar(page); const w = () => page.waitForTimeout(450);
  const ver = ui => ev(page, ui => { Object.assign(window.Controller._ui, ui); window.View.render(window.Store.select.state(), window.Controller._ui); }, ui);
  await ev(page, p => { const A = window.Store.actions, x = window.Store.select.state().primadas.find(q => q.id === p); A.setFecha(p, new Date(Date.now() - 40 * 864e5).toISOString().slice(0, 10)); A.seleccionarPrimada(p); x.pago.breB = '@prueba'; }, p);
  await ver({ view: 'detalle', overlay: null, asisOpen: true, balanceOpen: true }); await w();
  await expect(page.locator('[data-act="open-ultimo"]')).toHaveCount(1);
  const pagos = () => page.locator('.bal-pay[data-estado="ya"]').count(), antes = await pagos();
  const c = page.locator('.bal-breb .copiar'); await c.scrollIntoViewIfNeeded(); const caja = await c.boundingBox(); expect(Math.min(caja.width, caja.height)).toBeGreaterThanOrEqual(44);
  await c.click(); await expect(page.locator('.toast')).toContainText('lave'); expect(await pagos()).toBe(antes);
  const alto = await page.locator('.bal-breb').evaluate(x => x.getBoundingClientRect().height);
  await ver({ pagoReciente: true }); await ev(page, p => { const x = window.Store.select.state().primadas.find(q => q.id === p); x.asistencias.forEach(a => { a.pagado = true; }); }, p); await ver({});
  await expect(page.locator('.bal-breb.hueco')).toHaveCount(1); expect(await page.locator('.bal-breb').evaluate(x => x.getBoundingClientRect().height)).toBe(alto);
  await ev(page, p => window.Store.actions.cerrarPrimada(p), p); await ver({ asisOpen: true }); await expect(page.locator('[data-act="open-ultimo"], .asis-ronda')).toHaveCount(0);
  expect(await ev(page, () => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

for (const an of [320, 390]) test(`N50 — ${an}: cobrar al último no mueve la lista, el calendario dice el mes una vez y "Agendar" es un enlace de buen tamaño`, async ({ page }) => {
  await page.setViewportSize({ width: an, height: 844 }); await abrirApp(page); const { p } = await sembrar(page); const w = () => page.waitForTimeout(450);
  const ver = ui => ev(page, ui => { Object.assign(window.Controller._ui, ui); window.View.render(window.Store.select.state(), window.Controller._ui); }, ui);
  await ev(page, p => { const A = window.Store.actions, x = window.Store.select.state().primadas.find(q => q.id === p); A.setFecha(p, new Date(Date.now() - 40 * 864e5).toISOString().slice(0, 10)); A.seleccionarPrimada(p); x.pago.breB = '@prueba'; A.addAsistencia(p, A.addPersona({ nombre: 'Rosa', estado: 'invitado' })); x.productos.forEach(q => { q.precioVenta += 150000; }); }, p);
  await ver({ view: 'detalle', overlay: null, asisOpen: false, balanceOpen: true }); await w();
  await expect(page.locator('.bal-label span')).toHaveText(/^\d+ de \d+ ya pag/);
  const sitio = () => page.locator('.bal-lista').evaluate(x => { const r = x.closest('.balance-panel').getBoundingClientRect(); return x.getBoundingClientRect().top - r.top; }), antes = await sitio();
  await expect(page.locator('.sin-ap')).toHaveCount(1);
  const deben = () => page.locator('.bal-pay[data-estado="debe"]').count();
  for (let k = 0; k < 5 && await deben(); k++) { await page.locator('.bal-pay[data-estado="debe"]').first().click(); await w(); }
  await expect(page.locator('.bal-hero')).toContainText('Todo cobrado');
  expect(Math.abs(await sitio() - antes)).toBeLessThan(1);
  await expect(page.locator('.bal-entrega b')).toHaveText(/^\$\d{3}\.\d{3}$/);
  await ev(page, () => { const f = new Date(Date.now() + 20 * 864e5).toISOString().slice(0, 10), A = window.Store.actions, S = window.Store.select; A.seleccionarPrimada(A.createPrimada({ principalId: S.state().personas.find(x => x.estado === 'ahorrador').id, fecha: f, mesContable: f.slice(0, 7) })); });
  await ver({ view: 'detalle' }); await w();
  const c = await page.locator('[data-act="al-calendario"]').boundingBox(); expect(Math.min(c.width, c.height)).toBeGreaterThanOrEqual(44);
  await expect(page.locator('.cita .mini')).toHaveCount(0);
  expect(await ev(page, () => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

for (const an of [320, 390]) test(`N51 — ${an}: una cifra por renglón en Primadas, "Por cobrar" no cambia de alto al marcar, productos en un renglón y el nombre de título`, async ({ page }) => {
  await page.route(/supabase/i, r => r.abort());   // sin nube desde el principio: el aviso de señal, al salir, frena los pagos medio segundo
  await page.setViewportSize({ width: an, height: 844 }); await abrirApp(page); const { p } = await sembrar(page); const w = () => page.waitForTimeout(450);
  const ver = ui => ev(page, ui => { Object.assign(window.Controller._ui, ui); window.View.render(window.Store.select.state(), window.Controller._ui); }, ui);
  await ev(page, p => { const A = window.Store.actions, x = window.Store.select.state().primadas.find(q => q.id === p); A.setFecha(p, new Date(Date.now() - 40 * 864e5).toISOString().slice(0, 10)); A.renombrarPrimada(p, 'Ana + Caro'); A.addAsistencia(p, A.addPersona({ nombre: 'Rosa', estado: 'invitado' })); x.productos.forEach((q, i) => { q.precioVenta = i ? q.costoNeto + 1000 : q.costoNeto; }); }, p);
  await ver({ view: 'primadas', overlay: null }); await expect(page.locator('.hist-gan')).toHaveText(/^faltan \$/);
  await ver({ view: 'detalle', overlay: 'config-primada', configSub: null, editor: true, admin: true }); await w(); await expect(page.locator('#overlay .sheet-title')).toHaveText('Ana y Caro');
  await ver({ configSub: 'productos' }); await expect(page.locator('#overlay .acc-sub')).toHaveText(['No deja ganancia']);
  await ver({ view: 'home', overlay: null }); await page.locator('#screen [data-act="open-cobrar"]').first().click(); await w();
  const alto = () => page.locator('.cobrar-hero').evaluate(x => x.getBoundingClientRect().height), antes = await alto(), n = await page.locator('.cobrar-pay').count(); expect(n).toBeGreaterThan(0);
  for (let i = 0; i < n; i++) { await page.locator('.cobrar-pay').nth(i).click(); await w(); expect(Math.abs(await alto() - antes)).toBeLessThan(1); }
  await expect(page.locator('.cobrar-tot')).toHaveText('Todo cobrado');
  await ver({ view: 'primadas', overlay: null }); await expect(page.locator('.hist-gan')).toHaveText(/^\$/);
  expect(await ev(page, () => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

for (const an of [320, 390]) test(`N52 — ${an}: ganancias y primada terminada con el dato al lado, productos del asistente en un renglón, hora corta y nombres seguidos`, async ({ page }) => {
  await page.setViewportSize({ width: an, height: 844 }); await abrirApp(page); const { p } = await sembrar(page); const w = () => page.waitForTimeout(450);
  const ver = ui => ev(page, ui => { Object.assign(window.Controller._ui, ui); window.View.render(window.Store.select.state(), window.Controller._ui); }, ui);
  await ev(page, p => window.Store.actions.seleccionarPrimada(p), p);
  // La hora: sin "p. m." de noche; en la mañana se dice.
  await ev(page, p => { window.Store.select.state().primadas.find(q => q.id === p).consumos.forEach((c, i) => { const d = new Date(); d.setHours(i ? 21 : 9, 5, 0, 0); c.createdAt = d.toISOString(); }); }, p);
  await ver({ view: 'detalle', overlay: 'ultimo', ultFijo: null }); await w();
  const horas = await page.locator('.ult-h').allTextContents(); expect(horas.length).toBeGreaterThan(1);
  expect(horas.filter(h => /^9:05$/.test(h.trim())).length).toBe(horas.length - 1); expect(horas.filter(h => /^9:05\sa\.\sm\.$/.test(h.trim())).length).toBe(1);
  // Terminada: "cada uno" al lado de "Ganancia".
  const yo = await ev(page, p => { const A = window.Store.actions, x = window.Store.select.state().primadas.find(q => q.id === p); A.setFecha(p, new Date(Date.now() - 40 * 864e5).toISOString().slice(0, 10)); x.asistencias.forEach(a => { a.pagado = true; }); A.cerrarPrimada(p); return x.organizadorPrincipalId; }, p);
  await ver({ overlay: null, balanceOpen: true, balOrden: null }); await w();
  await expect(page.locator('.cierre .bal-label')).toHaveText(/entrega al Tesorero$/); await expect(page.locator('.cierre-mas')).toContainText(/Reparto\s*\$[\d.]+ cada uno/);
  await ver({ view: 'home', overlay: 'ganancias', yo }); await w();
  await expect(page.locator('.gan-tot .cobrar-nota')).toHaveText(/^en \d+ primadas?$/); expect(await page.locator('.gan-tot').evaluate(x => x.getBoundingClientRect().height)).toBeLessThan(50);
  // Asistente: un renglón por producto; el aviso de que no deja ganancia sigue.
  await ev(page, () => { window.Controller._ui.wizard = { paso: 2, principalId: window.Store.select.state().personas[0].id, coorg: [], productos: [{ nombre: 'Costeñita', emoji: '🍺', costoNeto: 2500, precioVenta: 3500 }, { nombre: 'Agua', emoji: '💧', costoNeto: 2000, precioVenta: 2000 }], fecha: '', mesContable: '2030-02', invitar: [], candidatos: [] }; });
  await ver({ overlay: 'nueva', editor: true, admin: true }); await w();
  await expect(page.locator('.wz-prod-m')).toHaveText(['No deja ganancia']);
  for (const h of await page.locator('.wz-prod').evaluateAll(l => l.map(x => x.getBoundingClientRect().height))) { expect(h).toBeGreaterThanOrEqual(44); expect(h).toBeLessThan(56); }
  await page.locator('.wz-prod').first().click(); await w(); await expect(page.locator('#overlay')).toContainText('deja $1.000');
  // Quién va: seguidos, con nombres que traen código escritos tal cual.
  await ev(page, () => { const f = new Date(Date.now() + 20 * 864e5).toISOString().slice(0, 10), A = window.Store.actions, S = window.Store.select, id = A.createPrimada({ principalId: S.state().personas.find(x => x.estado === 'ahorrador').id, fecha: f, mesContable: f.slice(0, 7) }); A.addAsistencia(id, A.addPersona({ nombre: 'Rosa <b>', estado: 'invitado' })); A.seleccionarPrimada(id); });
  await ver({ view: 'detalle', overlay: null, wizard: null }); await w();
  await expect(page.locator('.vas-nombres.van')).toHaveText(/\(anfitrión\).*Rosa <b>\s\(invitado\)/); await expect(page.locator('.vas-nombres.van b, .por-venir .asis')).toHaveCount(0);
  expect(await ev(page, () => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

for (const an of [320, 390]) test(`N53 — ${an}: ayudas de un renglón en Lo último, la llave y Estadísticas; Primadas no repite lo que falta`, async ({ page }) => {
  await page.setViewportSize({ width: an, height: 844 }); await abrirApp(page); const { p } = await sembrar(page); const w = () => page.waitForTimeout(450);
  const ver = ui => ev(page, ui => { Object.assign(window.Controller._ui, ui); window.View.render(window.Store.select.state(), window.Controller._ui); }, ui);
  const unRenglon = async s => expect(await page.locator(s).evaluate(x => { const r = document.createRange(); r.selectNodeContents(x); return new Set([...r.getClientRects()].map(q => Math.round(q.top))).size; })).toBe(1);
  const anio = await ev(page, p => { const A = window.Store.actions, x = window.Store.select.state().primadas.find(q => q.id === p); A.setFecha(p, new Date(Date.now() - 40 * 864e5).toISOString().slice(0, 10)); A.renombrarPrimada(p, 'Ana + Caro'); x.productos.forEach(q => { q.precioVenta = q.costoNeto + 1000; }); A.seleccionarPrimada(p); return window.Store.select.anioContable(x); }, p);
  await ver({ view: 'detalle', overlay: 'ultimo', ultFijo: null }); await w(); await unRenglon('.ult-sub span');
  await ver({ overlay: 'llave', llaveId: null }); await w(); await unRenglon('.llave-body p'); await ver({ llaveId: p }); await unRenglon('.llave-body p');
  await ver({ view: 'primadas', overlay: null, llaveId: null }); await expect(page.locator('.prims')).toContainText('faltan $'); await expect(page.locator('.prims')).not.toContainText(/falta cerrar/i);
  await ver({ overlay: 'stats', statsAnio: anio }); await w();
  if (await page.locator('.stats-panel .bal-note', { hasText: 'Sin contar' }).count()) await unRenglon('.stats-panel .bal-note:has-text("Sin contar")');
  await ver({ overlay: null }); await ev(page, p => window.Store.select.state().primadas.find(q => q.id === p).asistencias.forEach(a => { a.pagado = true; }), p);
  await ver({}); await expect(page.locator('.prims')).toContainText(/falta cerrar la del/i);
  expect(await ev(page, () => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

for (const an of [320, 390]) test(`N54 — ${an}: la rifa no repite mi número, y la llave de la cuenta de otro cabe corta o larga`, async ({ page }) => {
  await page.setViewportSize({ width: an, height: 844 }); await abrirApp(page); const { p } = await sembrar(page); const w = () => page.waitForTimeout(450);
  const ver = ui => ev(page, ui => { Object.assign(window.Controller._ui, ui); window.View.render(window.Store.select.state(), window.Controller._ui); }, ui);
  const quien = await ev(page, p => window.Store.select.state().primadas.find(q => q.id === p).asistencias.find(a => a.rol === 'asistente').personaId, p);
  for (const ll of ['@corta1', 'nombre.larguito@gmail.com']) {
    await ev(page, ([p, ll]) => { window.Store.actions.setLlavePrimada(p, ll); window.Store.actions.seleccionarPrimada(p); }, [p, ll]);
    await ver({ view: 'detalle', overlay: 'pagar', pagarPid: quien, yo: null }); await w();
    const m = await ev(page, () => { const c = document.querySelector('.pagar-llave.una'), v = c.querySelector('.breb-val'), r = document.createRange(); r.selectNodeContents(v); return { txt: v.textContent, filas: new Set([...r.getClientRects()].map(x => Math.round(x.top))).size, alto: c.getBoundingClientRect().height, sale: c.scrollWidth > c.clientWidth + 1 }; });
    expect(m.txt).toBe(ll); expect(m.filas, 'la llave no se parte').toBe(1); expect(m.sale).toBe(false); if (ll === '@corta1') expect(m.alto).toBeLessThan(50);
  }
  await ev(page, () => { const st = window.Store.select.state(), a = st.personas.filter(x => x.estado === 'ahorrador').slice(0, 2); st.rifas = [{ id: '2099-01', fecha: '2099-01-30', segura: true, numeros: { [a[0].id]: '31', [a[1].id]: '07' }, sorteo: null }]; window.Controller._ui.yo = a[0].id; });
  await ver({ view: 'home', overlay: 'rifa', rifaMes: null }); await w();
  await expect(page.locator('.rifa-mi')).toHaveText('31'); await expect(page.locator('.rifa-n')).toHaveCount(1); await expect(page.locator('.rifa-n b')).toHaveText('07');
});

for (const an of [320, 390]) test(`N55 — ${an}: el correo va con Cerrar sesión y cabe aunque sea largo; cerrar con deuda lo dice en un renglón`, async ({ page }) => {
  await page.setViewportSize({ width: an, height: 844 }); await abrirApp(page); const { p } = await sembrar(page); const w = () => page.waitForTimeout(450);
  const ver = ui => ev(page, ui => { Object.assign(window.Controller._ui, ui); window.View.render(window.Store.select.state(), window.Controller._ui); }, ui);
  for (const correo of ['ana@x.co', 'un.nombre.bastante.largo.de.verdad@privaterelay.appleid.com']) {
    await ver({ view: 'home', overlay: 'ajustes', perfilSec: null, sesion: true, miEmail: correo }); await w();
    await expect(page.locator('.pf-salida .pf-c')).toHaveText(correo); await expect(page.locator('#overlay', { hasText: correo })).toHaveCount(1);
    const m = await ev(page, () => { const f = document.querySelector('.pf-salida'), r = f.getBoundingClientRect(), c = f.querySelector('.pf-c').getBoundingClientRect(), b = f.querySelector('button').getBoundingClientRect(); return { cabe: c.left >= r.left - 1 && c.right <= r.right + 1, pisa: c.left < b.right && c.top < b.bottom && c.bottom > b.top, alto: b.height }; });
    expect(m).toEqual({ cabe: true, pisa: false, alto: expect.any(Number) }); expect(m.alto).toBeGreaterThanOrEqual(44);
  }
  await ev(page, p => window.Store.actions.seleccionarPrimada(p), p);
  await ver({ view: 'detalle', overlay: null, balanceOpen: true, sesion: true }); await w();
  await page.locator('[data-act="cerrar-primada"]').last().click(); await w();
  await expect(page.locator('#overlay')).toContainText(/Solo quedan los pagos: faltan \$/);
  const filas = await ev(page, () => { const n = [...document.querySelectorAll('#overlay *')].find(x => !x.children.length && /Solo quedan/.test(x.textContent)), r = document.createRange(); r.selectNodeContents(n); return r.getClientRects().length; });
  expect(filas).toBe(1);
});

// Cinco ajustes del 28 dic: tu cuenta sin "Debés", precios a todo el ancho, fecha sin año, avisos cortos, dirección y Agendar juntos.
for (const an of [320, 390]) test(`N56 — ${an}: precios a todo el ancho, la que viene sin año y la dirección con Agendar`, async ({ page }) => {
  await page.setViewportSize({ width: an, height: 844 }); await abrirApp(page); const { p, ids } = await sembrar(page); const w = () => page.waitForTimeout(450);
  const ver = ui => ev(page, ui => { Object.assign(window.Controller._ui, ui); window.View.render(window.Store.select.state(), window.Controller._ui); }, ui);
  await ev(page, p => window.Store.actions.seleccionarPrimada(p), p);
  await ver({ view: 'detalle', overlay: 'add-prod', activaPid: null, prodNuevo: true }); await w();
  const m = await ev(page, () => { const r = s => document.querySelector(s).getBoundingClientRect(), n = r('#pn-nombre'), c = r('#pn-costo'), v = r('#pn-venta'), h = r('#overlay .btn'); return { izq: c.left - h.left, der: h.right - v.right, igual: Math.abs(c.width - v.width) < 1, aire: v.left - c.right, mismo: c.top === v.top, n: n.right - v.right }; });
  expect(Math.abs(m.izq)).toBeLessThan(1.5); expect(Math.abs(m.der)).toBeLessThan(1.5); expect(m.igual && m.mismo).toBe(true); expect(m.aire).toBeGreaterThan(8);
  const anio = await ev(page, () => { const a = window.Store.select.activePrimada(), y = Number(window.Util.diaDeFiesta().slice(0, 4)) + 1; a.fecha = `${y}-01-23`; a.mesContable = `${y}-01`; a.hora = '19:30'; a.conLugar = true; a.estado = 'abierta'; a.consumos = []; return y; });
  await ver({ overlay: 'config-primada', configSub: null }); await w();
  await expect(page.locator('.cfg-cuando')).toContainText('23 ene, 7:30'); await expect(page.locator('.cfg-cuando')).not.toContainText(String(anio));
  await ver({ overlay: null, authEstado: 'out' }); await w();
  const c = await ev(page, () => { const b = [...document.querySelectorAll('.cita-acc .add-link')].map(x => x.getBoundingClientRect()), f = document.querySelector('.cita-acc').getBoundingClientRect(); return { n: b.length, junta: b.length === 2 && b[0].top === b[1].top, dentro: b.every(x => x.left >= f.left - 9 && x.right <= f.right + 9), alto: Math.min(...b.map(x => x.height)) }; });
  expect(c.n).toBe(2); expect(c.dentro).toBe(true); expect(c.alto).toBeGreaterThanOrEqual(36); if (an === 390) expect(c.junta).toBe(true);
});
for (const an of [320, 390]) test(`N57 — ${an}: Ahorrador e Invitado centrados, "Código" normal, el acta con borde y sin ficha de cobro vacía`, async ({ page }) => {
  await page.route(/supabase/i, r => r.abort()); await page.setViewportSize({ width: an, height: 844 }); await abrirApp(page); const { p, ids } = await sembrar(page); const w = () => page.waitForTimeout(450);
  const ver = ui => ev(page, ui => { Object.assign(window.Controller._ui, ui); window.View.render(window.Store.select.state(), window.Controller._ui); }, ui);
  await ver({ view: 'home', admin: true, overlay: 'ajustes', perfilSec: 'personas', editPersonaId: ids[1] }); await w();
  expect(await ev(page, () => [...document.querySelectorAll('.estado-chips .chip')].map(b => { const r = document.createRange(); r.selectNodeContents(b); const t = r.getBoundingClientRect(), c = b.getBoundingClientRect(); return Math.abs((t.left + t.right) - (c.left + c.right)) < 3; }))).toEqual([true, true]);
  await ver({ overlay: 'login', loginEstado: 'sent', loginEmail: 'a@b.co' }); await w();
  const sep = () => page.locator('#login-codigo').evaluate(x => getComputedStyle(x).letterSpacing);
  expect(await sep()).toBe('normal'); await page.fill('#login-codigo', '1234'); expect(await sep()).not.toBe('normal');
  await ev(page, p => { const S = window.Store; S.actions.seleccionarPrimada(p); const x = S.select.activePrimada(); x.asistencias.forEach(a => { a.pagado = true; }); x.estado = 'cerrada'; }, p);
  await ver({ overlay: null, view: 'detalle', balanceOpen: true }); await w();
  const cta = page.locator('[data-act="compartir-informe"]'); await expect(cta).toHaveText('Compartir acta'); expect(await cta.evaluate(b => getComputedStyle(b).backgroundColor)).toBe('rgba(0, 0, 0, 0)');
  await ver({ view: 'home' }); await w(); await expect(page.locator('[data-act="open-cobrar"]')).toHaveCount(0); await expect(page.locator('.ficha').first()).toBeVisible();
});
test('N58 — el acta: nada cortado, dos renglones iguales por persona y las cifras en la misma línea', async ({ page }) => {
  await page.route(/supabase/i, r => r.abort()); await page.setViewportSize({ width: 390, height: 844 }); await abrirApp(page); const { p } = await sembrar(page);
  const m = await ev(page, p => {
    const S = window.Store; S.actions.seleccionarPrimada(p); const x = S.select.activePrimada(); x.asistencias.forEach(a => { a.pagado = true; });
    const pinta = () => { const h = document.createElement('div'); h.className = 'informe-host'; h.innerHTML = window.View.informeTemplateHTML(x); document.body.appendChild(h); return h; };
    const alto = v => Math.round(v.getBoundingClientRect().height / parseFloat(getComputedStyle(v).lineHeight));
    const ab = pinta(), abierta = [...ab.querySelectorAll('.informe-cell-v')].map(alto), eraActa = !!ab.querySelector('.acta'); ab.remove();
    x.estado = 'cerrada'; const h = pinta(), c = h.querySelector('.informe-card').getBoundingClientRect(), r = q => [...h.querySelectorAll(q)].map(n => n.getBoundingClientRect());
    return { abierta, eraActa, celdas: [...h.querySelectorAll('.informe-cell-v')].map(alto), der: [...new Set(r('.acta-l b').map(b => Math.round(b.right - c.left)))].sort((a, b) => a - b), altos: new Set(r('.acta-p').map(b => Math.round(b.height))).size,
      veces: h.textContent.split('Todos pagaron').length - 1, sale: [...h.querySelectorAll('.informe-card *')].some(n => n.getBoundingClientRect().right > c.right + 1), gan: h.querySelector('.informe-cell-v').textContent === window.Util.peso(S.select.ganancia(x)) };
  }, p);
  expect(m.eraActa).toBe(false); expect(m.abierta.every(n => n === 1)).toBe(true); expect(m.celdas).toEqual([1, 1]); expect([450, 852]).toEqual(expect.arrayContaining(m.der)); expect(m.altos).toBe(1); expect(m.veces).toBe(1); expect(m.sale).toBe(false); expect(m.gan).toBe(true);
});

for (const an of [320, 390]) test(`N59 — ${an}: al cobrar al último, quien organizó ve cuánto entrega y cuánto le queda; la lista de atrás no se mueve`, async ({ page }) => {
  await page.route(/supabase/i, r => r.abort());
  await page.setViewportSize({ width: an, height: 844 }); await abrirApp(page); const { p, ids } = await sembrar(page); const w = () => page.waitForTimeout(450);
  await ev(page, ([p, yo]) => { window.Controller._ui.yo = yo; window.Store.select.state().primadas.find(q => q.id === p).productos.forEach(q => { q.costoNeto = 125000; q.precioVenta = 135000; }); }, [p, ids[0]]);
  await entrarDetalle(page, p); await expect(page.locator('.sync-linea')).toBeVisible(); await page.waitForTimeout(1200); /* el aviso de señal, al salir, frena los pagos */ const c = page.locator(`.bal-pay[data-pid="${ids[2]}"]`), y0 = (await c.boundingBox()).y;
  await c.click(); await w(); const h = page.locator('#overlay .cierre');
  await expect(h).toBeVisible(); expect(Math.abs((await c.boundingBox()).y - y0)).toBeLessThan(2);
  const cta = await ev(page, p => { const x = window.Store.select.state().primadas.find(q => q.id === p), k = window.Store.select.cuentaAnfitrion(x); return { ...k, gan: window.Store.select.ganancia(x) }; }, p);
  expect(cta.recibe - cta.entrega).toBe(cta.queda); expect(cta.queda).toBe(cta.puso - cta.consumio); expect(cta.entrega).toBe(cta.gan);   // las cuentas dan
  const plata = n => new RegExp('\\$\\s?' + String(n).replace(/\B(?=(\d{3})+$)/g, '\\.'));
  for (const n of [cta.recibe, cta.entrega, cta.queda]) await expect(h).toContainText(plata(n));
  // Ninguna cifra ni nombre se monta con el de al lado.
  expect(await h.locator('.cierre-fila').evaluateAll(l => l.every(f => f.children[0].getBoundingClientRect().right <= f.children[1].getBoundingClientRect().left && f.getBoundingClientRect().height < 48))).toBe(true);
  expect(await ev(page, () => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.goBack(); await w(); await expect(page.locator('#overlay')).toBeHidden(); await expect(c).toHaveAttribute('data-estado', 'ya');   // "atrás" cierra solo la hoja
  await page.locator('.topbar-back').click(); await w(); await entrarDetalle(page, p); await page.waitForTimeout(900);
  await expect(page.locator('#screen .cierre')).toHaveCount(1); await page.locator('#screen .cierre [data-act="toggle-entrega"]').click(); await w();
  await expect(page.locator('#screen .cierre .bal-label')).toContainText('Entregado al Tesorero'); await page.locator('#screen .cierre .entrega-pay').click(); await w();
  await expect(page.locator('#screen .cierre .bal-label')).toContainText('Entregale al Tesorero');
  // Otra persona que fue ve lo suyo. Quien administra tiene la cuenta de quien organizó a un toque, en tercera persona y sin poder marcarla.
  const como = (yo, admin) => ev(page, ([yo, admin]) => { Object.assign(window.Controller._ui, { yo, admin }); window.View.render(window.Store.select.state(), window.Controller._ui); }, [yo, admin]);
  await como(ids[2], false); const mio = page.locator('#screen .cierre'); await expect(mio).toHaveCount(1); await expect(mio).toContainText('Tu consumo'); await expect(mio).not.toContainText('entrega'); await expect(page.locator('[data-act="toggle-cuenta-anf"]')).toHaveCount(0);
  await como(ids[2], true); await page.locator('[data-act="toggle-cuenta-anf"]').click(); await w(); await expect(mio).toHaveCount(2); await expect(mio.nth(1)).toContainText('Ana le entrega al Tesorero'); await expect(mio.locator('[data-act="toggle-entrega"]')).toHaveCount(0);
  expect(await ev(page, () => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('.cierre-fila')].every(f => f.children[0].getBoundingClientRect().right <= f.children[1].getBoundingClientRect().left))).toBe(true);
});
for (const an of [320, 390]) test(`N60 — ${an}: Administración es una pestaña solo para quien administra; ir y volver no mueve nada de sitio`, async ({ page }) => {
  await page.route(/supabase/i, r => r.abort());
  await page.addInitScript(() => { window.__nube = { auth: { getSession: async () => ({ data: { session: {} } }) }, from: () => ({ select: () => ({ eq: () => ({ single: async () => ({ data: { rev: 0, datos: null } }) }) }) }), rpc: async f => ({ data: f === 'is_admin' ? window.name !== 'otro' : null }) }; });
  await page.setViewportSize({ width: an, height: 844 }); await abrirApp(page); await sembrar(page);
  const pintar = x => ev(page, x => { const u = window.Controller._ui; Object.assign(u, { view: 'home', overlay: null }, x); window.View.render(window.Store.select.state(), u); }, x);
  await pintar({ admin: false, editor: true, sesion: true }); await expect(page.locator('.adm-t')).toHaveCount(0);
  await pintar({ admin: true, sesion: false }); await expect(page.locator('.adm-t')).toHaveCount(0);
  await pintar({ admin: true, sesion: true }); const t = page.locator('.adm-t'); await expect(t).toHaveCount(1); await expect(t.locator('[aria-current]')).toHaveText('Primadas');
  const a = await t.boundingBox(); expect(await ev(page, () => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('.adm-t a')].every(x => x.getBoundingClientRect().height >= 44))).toBe(true);
  await t.getByText('Administración').click(); await page.waitForURL(/fondo\.html/); await expect(page.locator('#cuerpo .adm-t [aria-current]')).toHaveText('Administración');
  const b = await page.locator('.adm-t').boundingBox(); for (const k of ['x', 'y', 'width', 'height']) expect(Math.abs(a[k] - b[k])).toBeLessThan(1.5);
  await expect(page.locator('body')).not.toContainText(/prueba|ejemplo|Verlo como/i);
  await page.locator('.adm-t').getByText('Primadas').click(); await page.waitForURL(u => !/fondo/.test(u.href)); await page.waitForFunction(() => window.__appReady === true);
  // Sin ser de la administración no se ve nada, aunque se tenga el link.
  await page.goto('fondo.html'); await page.evaluate(() => { window.name = 'otro'; }); await page.reload();
  await expect(page.locator('#suyo')).toContainText('quien administra'); await expect(page.locator('#cuerpo')).toBeHidden();
});

for (const an of [320, 390]) test(`N61 — ${an}: las ganancias de una persona, por año y de mayor a menor; un celular viejo no borra el historial`, async ({ page }) => {
  await page.route(/supabase\.co/i, r => /personas/.test(r.request().url()) ? r.fulfill({ json: [{ id: 'a1', nombre: 'Ana', estado: 'ahorrador', oculta: false }, { id: 'b1', nombre: 'Beto', estado: 'ahorrador', oculta: false }], headers: { 'access-control-allow-origin': '*' } }) : r.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }, body: '' }));
  await page.addInitScript(() => {
    const ini = (id, monto) => ({ id: 'i' + id, tipo: 'inicial', personaId: id, fecha: '2026-01-01', monto });
    const datos = { v: 1, cuando: 'x', personas: [], movs: [ini('a1', 500000), ini('b1', 100000)], inicio: { mes: '2026-01', fecha: '2026-01-01' }, arranque: null, reglas: [{ desde: '2000-01', gasto: 0, cuotaRifa: 0, tasa: 2, base: 'saldo' }], alias: {}, numeros: {}, sorteos: {}, cuadre: null, bases: {}, hasta: {},
      historial: { 2024: { a1: { inversion: 90000, primada: 30000, interes: 0, calendarios: 12000 } }, 2025: { a1: { inversion: -20000, primada: 5000, interes: 0, calendarios: 0 } } } };
    const n = window.__n = { rev: 1, datos }; localStorage.setItem('laPrimada_yo', 'a1');
    window.__nube = { auth: { getSession: async () => ({ data: { session: {} } }) }, from: () => ({ select: () => ({ eq: () => ({ single: async () => ({ data: JSON.parse(JSON.stringify(n)) }) }) }) }), rpc: async (f, x) => { if (f === 'is_admin') return { data: true }; if (x.p_rev !== n.rev) return { data: null }; n.rev++; n.datos = x.p_datos; return { data: n.rev }; } };
  });
  await page.setViewportSize({ width: an, height: 844 }); await page.goto('fondo.html'); await page.waitForFunction(() => window.__fondo && __fondo.select.gananciasDe('a1').length === 2);
  const total = () => page.evaluate(() => __fondo.select.cuentas().total); expect(await total()).toBe(600000);
  await page.click('.ficha[data-a=gente]'); await page.click('.g-lista [data-p=b1]'); await expect(page.locator('h1')).toHaveText('Beto'); await expect(page.locator('.gv')).toHaveCount(0); await page.waitForTimeout(400); await page.locator('.topbar-back').click(); await page.waitForTimeout(400);
  await page.click('.g-lista [data-p=a1]');
  await expect(page.locator('h1')).toHaveText('Ana'); await expect(page.locator('.gv .f-fila')).toHaveText(/Perd(ió|iste) en 2025\s*\$15\.000/); await expect(page.locator('.gv-n')).toHaveClass(/mal/); await page.locator('.g-links [data-a=cuenta]').click(); await page.waitForTimeout(450); await page.locator('.sheet .g-por > summary').first().click(); await expect(page.locator('.sheet .f-v.mal', { hasText: '−$20.000' }).first()).toBeVisible(); await page.locator('.sheet [data-f=cerrar]').click(); await page.waitForTimeout(450);
  await page.waitForTimeout(400); await page.getByRole('button', { name: '2024' }).click(); await expect(page.locator('.gv-n')).toHaveText('$132.000');
  // El extracto: un año anterior va plegado y cada año empieza con lo que terminó el de antes.
  const A = await page.evaluate(() => __fondo.select.aniosDe('a1')); expect(A.map(x => x.anio)).toEqual(['2025', '2024']); A.forEach(x => expect(x.traia + x.ahorro + x.gano - x.retiro).toBe(x.fin)); expect([A[0].fin, A[0].traia]).toEqual([500000, A[1].fin]);
  await page.waitForTimeout(400); await page.locator('.g-links [data-a=cuenta]').click(); await page.waitForTimeout(450); const viejo = page.locator('.sheet .g-acabo').first(); await viejo.locator(':scope > summary').click(); await viejo.locator('.g-por > summary').click(); for (const t of [/Inversiones\s*\$90\.000/, /Primadas\s*\$30\.000/, /Calendarios\s*\$12\.000/]) await expect(viejo.locator('.f-fila', { hasText: t })).toBeVisible(); await page.locator('.sheet [data-f=cerrar]').click(); await page.waitForTimeout(450);
  await expect(page.locator('#cuerpo .f-num')).toHaveText('$500.000');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('#cuerpo button')].every(x => x.getBoundingClientRect().height >= 44))).toBe(true);
  // Un celular con la versión anterior guarda sin el historial: acá no se pierde y vuelve a subir.
  await page.evaluate(() => { const d = JSON.parse(JSON.stringify(__n.datos)); delete d.historial; d.cuando = 'y'; __n.datos = d; __n.rev++; });
  await page.waitForFunction(() => __n.datos.historial && __n.datos.historial['2024'], null, { timeout: 9000 }); await expect(page.locator('.gv-n')).toHaveText('$132.000'); expect(await total()).toBe(600000);
});

// Lo de todos los días en Administración: recibir ahorro, un retiro y el pago de un préstamo. Gente y valores inventados; hoy se fija en el 28 de marzo de 2027.
for (const an of [320, 390]) test(`N62 — ${an}: anotar ahorro, retiro y pago de un préstamo, cada uno en pocos toques`, async ({ page }) => {
  await page.clock.setFixedTime(new Date('2027-03-28T15:00:00-05:00'));
  await page.route(/supabase\.co/i, r => /personas/.test(r.request().url()) ? r.fulfill({ json: [{ id: 'a1', nombre: 'Ana', estado: 'ahorrador', oculta: false }, { id: 'b1', nombre: 'Beto', estado: 'ahorrador', oculta: false }], headers: { 'access-control-allow-origin': '*' } }) : r.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }, body: '' }));
  await page.addInitScript(() => {
    const ini = (id, monto) => ({ id: 'i' + id, tipo: 'inicial', personaId: id, fecha: '2027-01-01', monto });
    const datos = { v: 1, cuando: 'x', personas: [], movs: [ini('a1', 5000000), ini('b1', 1000000), { id: 'p1', tipo: 'prestamo', fecha: '2027-01-28', monto: 1000000, deudor: 'Vecino', tasa: 2, impuesto: 0, meses: null }], inicio: { mes: '2027-01', fecha: '2027-01-01' }, arranque: null, reglas: [{ desde: '2000-01', gasto: 4000, cuotaRifa: 6000, tasa: 2, base: 'saldo' }], alias: {}, numeros: {}, sorteos: {}, cuadre: null, bases: {}, hasta: { a1: '2027-01', b1: '2027-03' } };
    const n = window.__n = { rev: 1, datos }; window.__nube = { auth: { getSession: async () => ({ data: { session: {} } }) }, from: () => ({ select: () => ({ eq: () => ({ single: async () => ({ data: JSON.parse(JSON.stringify(n)) }) }) }) }), rpc: async (f, x) => { if (f === 'is_admin') return { data: true }; if (x.p_rev !== n.rev) return { data: null }; n.rev++; n.datos = x.p_datos; return { data: n.rev }; } };
  });
  const w = () => page.waitForTimeout(450), sh = page.locator('.sheet'), movs = t => page.evaluate(t => __fondo.select.movimientos().filter(m => m.tipo === t), t), ancho = async () => expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.setViewportSize({ width: an, height: 844 }); await page.goto('fondo.html'); await page.waitForFunction(() => window.__fondo && __fondo.select.tiene('a1') > 0);
  // Quién está al día y a quién le falta, con los meses.
  await page.click('.ficha[data-a=gente]'); await expect(page.locator('.g-lista [data-p=a1] .f-s')).toHaveText('Debe febrero'); await expect(page.locator('.g-lista [data-p=b1]')).toHaveText('Beto$1.000.000'); await expect(page.locator('.g-lista .g-ya')).toHaveCount(1); await expect(page.locator('.g-van')).toHaveText('Marzo: entregó 1 de 2'); await ancho(); await page.locator('.topbar-back').click(); await w();
  // Ahorro: los meses que debe ya vienen marcados y la fecha es hoy, en un renglón.
  await page.locator('.mom-bot', { hasText: 'Mañana' }).click(); await w();   // la pregunta del banco, para después
  await page.locator('[data-f=abrir][data-a=recibir]').first().click(); await w(); await expect(sh).toContainText('¿Quién entregó?'); await sh.locator('button', { hasText: 'Ana' }).click(); await w();
  await expect(sh.locator('.f-chip.on')).toHaveText(['Feb', 'Mar', 'Hoy']); await expect(sh.locator('[data-k=fecha]')).toBeHidden(); await expect(sh.locator('.g-uso')).toHaveText(/^Hoy, \d+ [a-z]{3}Cambiar$/); await ancho(); await sh.locator('.g-uso').click(); await w();
  await sh.getByText('Otro día').click(); await expect(sh.locator('[data-k=fecha]')).toBeVisible();
  await sh.locator('[data-k=monto]').fill('200000'); await sh.getByText('Recibir $200.000', { exact: true }).click(); await expect(page.locator('body')).toContainText('✓ Ana: $200.000, feb y mar');
  expect((await movs('aporte')).reduce((t, m) => t + m.monto, 0)).toBe(200000); expect(await page.evaluate(() => __fondo.select.ahorroDe('a1').faltan)).toBe(0); await w();
  await expect(sh).toContainText('¿Quién entregó?'); await expect(sh.locator('button', { hasText: 'Ana' })).not.toContainText('Falta'); await expect(sh.locator('button', { hasText: 'Ana' }).locator('.g-ya')).toHaveCount(1); await expect(sh.locator('button', { hasText: 'Ana' })).not.toContainText('$'); await sh.locator('[data-f=cerrar]').click(); await w();   // vuelve a la lista, para anotar al siguiente
  // Retiro: primero la persona, con lo que tiene.
  await page.locator('[data-f=abrir][data-a=anotar]').first().click(); await w(); await sh.locator('[data-a=retiro]').click(); await w(); await expect(sh).toContainText('¿Quién retira?'); await ancho(); await sh.locator('button', { hasText: 'Beto' }).click(); await w();
  await sh.locator('[data-k=monto]').fill('100000'); await sh.getByText('Retirar $100.000', { exact: true }).click(); await w(); expect((await movs('retiro')).map(m => [m.personaId, m.monto])).toEqual([['b1', 100000]]); if (await sh.count()) { await sh.locator('[data-f=cerrar]').click(); await w(); }
  // Préstamo: el pago ya propone los intereses que se deben.
  await page.click('.ficha[data-a=fondo]'); await w(); await page.locator('#cuerpo .f-fila', { hasText: 'Prestado' }).click(); await w(); await expect(page.locator('.topbar-back')).toHaveText('Fondo'); await expect(page.locator('#cuerpo > .f-lab')).toHaveText('Vecino debe'); await expect(page.locator('#cuerpo > .f-num')).toHaveText('$1.040.000'); expect(await page.evaluate(() => [...document.querySelectorAll('#cuerpo > .f-fila .f-v')].reduce((t, x) => t + Number(x.textContent.replace(/\D/g, '')), 0))).toBe(1040000); await page.locator('#cuerpo').getByText('Recibir pago').click(); await w();
  await expect(sh.locator('[data-k=monto]')).toHaveValue(/40\.000/); await expect(sh.locator('.f-chip.on').first()).toContainText('Intereses'); await ancho(); await sh.getByText('Recibir $40.000', { exact: true }).click(); await w();
  expect(await page.evaluate(() => { const p = __fondo.select.prestamo('p1'); return [p.debe, p.interes]; })).toEqual([1000000, 0]);
  await page.waitForFunction(() => __n.datos.movs.length >= 6, null, { timeout: 9000 });   // y todo quedó en la nube
});

// Administración sin repetir: atrasados en el inicio, una pantalla por persona, el extracto que cuadra con ella, los meses con nombres y los saldos iniciales en un renglón. Todo inventado; hoy es 28 de marzo de 2027.
for (const an of [320, 390]) test(`N63 — ${an}: cada dato una vez, y el extracto dice lo mismo que la pantalla de la persona`, async ({ page }) => {
  await page.clock.setFixedTime(new Date('2027-03-28T15:00:00-05:00'));
  const G = [['a1', 'Ana'], ['b1', 'Beto'], ['c1', 'Caro'], ['d1', 'Dani']];
  await page.route(/supabase\.co/i, r => /personas/.test(r.request().url()) ? r.fulfill({ json: G.map(([id, nombre]) => ({ id, nombre, estado: 'ahorrador', oculta: false })), headers: { 'access-control-allow-origin': '*' } }) : r.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }, body: '' }));
  await page.addInitScript(() => {
    const ini = (id, monto) => ({ id: 'i' + id, tipo: 'inicial', personaId: id, fecha: '2027-01-01', monto });
    const datos = { v: 1, cuando: 'x', personas: [], movs: [ini('a1', 5000000), ini('b1', 1000000), ini('c1', 700000), ini('d1', 300000), { id: 'v1', tipo: 'inversion', fecha: '2027-02-10', monto: 2000000, nota: 'Virtual', vence: '2027-03-10' }], inicio: { mes: '2027-01', fecha: '2027-01-01' }, arranque: null, reglas: [{ desde: '2000-01', gasto: 4000, cuotaRifa: 6000, tasa: 2, base: 'saldo' }], alias: {}, numeros: {}, sorteos: {}, cuadre: null, bases: {}, hasta: { a1: '2027-01', b1: '2027-03', c1: '2027-02', d1: '2027-01' },
      historial: { 2026: { a1: { inversion: 40000, primada: 30000, interes: 20000, calendarios: 10000 } } } };
    const n = window.__n = { rev: 1, datos }; window.__nube = { auth: { getSession: async () => ({ data: { session: {} } }) }, from: () => ({ select: () => ({ eq: () => ({ single: async () => ({ data: JSON.parse(JSON.stringify(n)) }) }) }) }), rpc: async (f, x) => { if (f === 'is_admin') return { data: true }; if (x.p_rev !== n.rev) return { data: null }; n.rev++; n.datos = x.p_datos; return { data: n.rev }; } };
  });
  const w = () => page.waitForTimeout(450), sh = page.locator('.sheet'), ancho = async () => expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('.sheet *')].every(x => x.getBoundingClientRect().right <= innerWidth + 1))).toBe(true);
  await page.setViewportSize({ width: an, height: 844 }); await page.goto('fondo.html'); await page.waitForFunction(() => window.__fondo && __fondo.select.tiene('a1') > 0);
  // Inicio: atrasado es quien debe un mes que ya terminó (Ana y Dani deben febrero; Caro, solo marzo, que no ha terminado).
  await expect(page.locator('.ficha[data-a=gente]')).toContainText('2 atrasados'); await expect(page.locator('.ficha[data-a=fondo]')).toContainText('Falta cuadrarlo'); await expect(page.locator('.ficha')).toHaveCount(2); await ancho();
  // Fondo: dónde está la plata y de quién es; las dos listas suman el total. Lo invertido, un toque adentro.
  await page.click('.ficha[data-a=fondo]'); await w(); await ancho();
  const suma = q => page.locator(q).allTextContents().then(l => l.reduce((t, x) => t + Number(x.replace(/\D/g, '')), 0)), total = await suma('#cuerpo > .f-num'); expect(total).toBe(7000000); expect(await suma('.g-partes .f-v')).toBe(total); expect(await suma('.g-dequien .f-v')).toBe(total);
  await page.locator('#cuerpo .f-fila', { hasText: 'Invertido' }).click(); await w(); await expect(page.locator('#cuerpo')).toContainText('Virtual'); await page.locator('.topbar-back').click(); await w(); await expect(page.locator('h1')).toHaveText('Fondo'); await page.locator('.topbar-back').click(); await w();
  // Una pantalla por persona.
  await page.click('.ficha[data-a=gente]'); await w(); await page.click('.g-lista [data-p=a1]'); await w();
  await expect(sh).toHaveCount(0); await expect(page.locator('h1')).toHaveText('Ana'); await expect(page.locator('#cuerpo')).toContainText('Faltan feb y mar'); await expect(page.locator('.gv-n').last()).toHaveText(/\$100\.000$/); await expect(page.locator('.gv-r, .gv-l')).toHaveCount(0);
  await expect(page.locator('.g-links button')).toHaveText(['Extracto', 'Retiro', 'Prestar']); await ancho();
  // El extracto: sin renglones en cero y con las mismas ganancias; la imagen que se manda, igual.
  await page.locator('.g-links [data-a=cuenta]').click(); await w(); await expect(sh.locator('.f-num')).toHaveText('$5.000.000'); await expect(sh).toContainText('$100.000');
  // El año suma de arriba abajo y termina en el saldo; "Ganó" se abre y dice de dónde.
  const cuenta = await sh.evaluate(x => { const q = x.querySelector('.f-sub').parentElement, v = [...q.querySelectorAll(':scope>.f-fila,:scope>.g-por>summary')].map(f => { const t = f.querySelector('.f-v').textContent; return (/^−/.test(t) ? -1 : 1) * Number(t.replace(/\D/g, '')); }); return [v.slice(0, -1).reduce((a, b) => a + b, 0), v[v.length - 1]]; }); expect(cuenta).toEqual([5000000, 5000000]);
  await sh.locator('.g-por > summary').first().click(); await expect(sh.locator('.g-por').first().locator(':scope > .f-fila .f-n, :scope > .g-por > summary .f-n').filter({ hasText: /Inversiones|Primadas|Préstamos|Calendarios/ })).toHaveCount(4); await expect(sh).not.toContainText(/\$0(?!\d)/); await ancho();
  const img = await page.evaluate(() => { const d = document.createElement('div'); d.innerHTML = FondoView.imagen(__fondo.select.resumen('a1')); return d.textContent; }); expect(img).toContain('$100.000'); expect(img).toContain('Tenés'); expect(img).not.toMatch(/\$0(?!\d)/);
  await sh.locator('[data-f=cerrar]').click(); await w(); await page.locator('.topbar-back').click(); await w();
  // Quién falta: una vez cada persona, primero quien más debe; y desde ahí se anota.
  await page.locator('.g-van').click(); await w(); await expect(sh).toContainText('Ahorros que faltan'); const quienes = sh.locator('.f-fila[data-a=aporte]'); await expect(quienes).toHaveCount(3); await expect(quienes.filter({ hasText: 'Ana' })).toHaveCount(1); await expect(quienes.last()).toContainText(/Caro\s*Marzo/); await expect(quienes.filter({ hasText: 'Dani' })).toContainText('Feb y mar'); await ancho();
  await quienes.filter({ hasText: 'Dani' }).click(); await w();
  await sh.locator('[data-k=monto]').fill('50000'); await sh.getByText('Recibir $50.000', { exact: true }).click(); await w(); if (await sh.count()) { await sh.locator('[data-f=cerrar]').click(); await w(); }
  expect(await page.evaluate(() => __fondo.select.debe('d1').includes('2027-02'))).toBe(false);
  // Movimientos: los cuatro saldos con los que se empezó son un renglón, el más viejo, y al tocarlo se corrigen.
  await page.locator('.topbar-back').click(); await w(); await page.click('.ficha[data-a=fondo]'); await w(); await page.getByText('Movimientos').click(); await w();
  await expect(page.locator('#cuerpo .f-fila', { hasText: 'Saldos iniciales' })).toHaveCount(1); await expect(page.locator('#cuerpo .f-fila').last()).toContainText('$7.000.000'); await ancho();
  await page.locator('#cuerpo .f-fila').last().click(); await w(); await expect(sh).toContainText('Saldos iniciales'); await expect(sh).toContainText('Dani'); await expect(sh.locator('input, select')).toHaveCount(0); await expect(sh).toContainText('Lo que tenía cada uno'); await ancho(); await sh.getByText('Corregir').click(); await w(); await expect(sh.locator('input').first()).toBeVisible(); await ancho();
  // Ajustes: lo que casi no se usa vive junto, un toque adentro. Sin nada invertido nunca, Inversiones dice $0.
  await sh.locator('[data-f=cerrar]').click(); await w(); await page.locator('.topbar-back').click(); await w(); await page.locator('#cuerpo [data-f=ir][data-a=inversiones]').first().click(); await w(); await expect(page.locator('#cuerpo > .f-lab')).toHaveText(/Invertido|(Ganaron|Perdieron) en \d{4}/); await ancho(); await page.locator('.topbar-back').click(); await w(); await page.locator('.topbar-back').click(); await w();
  await page.locator('[data-f=ir][data-a=ajustes]').click(); await w(); await expect(page.locator('#cuerpo .f-fila')).toHaveCount(3); await page.getByText('Datos y copias').click(); await w(); await expect(sh.locator('.f-fila')).toHaveText([/Saldos iniciales/, /Subir Excel/, /Guardar una copia/, /Abrir una copia/]); await ancho();
});

// Anotar, corregir y quitar. Todo inventado; hoy es 28 de marzo de 2027.
for (const an of [320, 390]) test(`N64 — ${an}: una entrega es un renglón, se corrige entera y quitarla se deshace tal cual`, async ({ page }) => {
  await page.clock.setFixedTime(new Date('2027-03-28T15:00:00-05:00'));
  await page.route(/supabase\.co/i, r => /personas/.test(r.request().url()) ? r.fulfill({ json: [['a1', 'Ana'], ['b1', 'Beto']].map(([id, nombre]) => ({ id, nombre, estado: 'ahorrador', oculta: false })), headers: { 'access-control-allow-origin': '*' } }) : r.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }, body: '' }));
  await page.addInitScript(() => {
    const ini = (id, monto) => ({ id: 'i' + id, tipo: 'inicial', personaId: id, fecha: '2027-01-01', monto }), pre = (id, deudor) => ({ id, tipo: 'prestamo', fecha: '2027-01-28', monto: 500000, deudor, tasa: 2, impuesto: 0, meses: null });
    const datos = { v: 1, cuando: 'x', personas: [], movs: [ini('a1', 5000000), ini('b1', 1000000), pre('p1', 'Vecino'), pre('p2', 'Prima')], inicio: { mes: '2027-01', fecha: '2027-01-01' }, arranque: null, reglas: [{ desde: '2000-01', gasto: 4000, cuotaRifa: 6000, tasa: 2, base: 'saldo' }], alias: {}, numeros: {}, sorteos: {}, cuadre: null };
    const n = window.__n = { rev: 1, datos }; window.__nube = { auth: { getSession: async () => ({ data: { session: {} } }) }, from: () => ({ select: () => ({ eq: () => ({ single: async () => ({ data: JSON.parse(JSON.stringify(n)) }) }) }) }), rpc: async (f, x) => { if (f === 'is_admin') return { data: true }; if (x.p_rev !== n.rev) return { data: null }; n.rev++; n.datos = x.p_datos; return { data: n.rev }; } };
  });
  const w = () => page.waitForTimeout(450), sh = page.locator('.sheet'), boton = sh.locator('[data-f=guardar]'), movs = () => page.evaluate(() => JSON.stringify(__fondo.select.movimientos())), ancho = async () => expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('.sheet *, .toast.show')].every(x => x.getBoundingClientRect().right <= innerWidth + 1))).toBe(true);
  await page.setViewportSize({ width: an, height: 844 }); await page.goto('fondo.html'); await page.waitForFunction(() => window.__fondo && __fondo.select.tiene('a1') > 0);
  const anotar = async a => { await page.locator('[data-f=abrir][data-a=anotar]').first().click(); await w(); if (a) { await sh.locator(a).click(); await w(); } }, cerrar = async () => { if (await sh.count()) { await sh.locator('[data-f=cerrar]').click(); await w(); } };
  // Lo que entra y lo que sale; con dos préstamos, el pago pregunta de quién es.
  await anotar(); await expect(sh.locator('.f-sub')).toHaveText(['Entra', 'Sale']); await expect(sh).not.toContainText('Fin de una inversión'); await ancho();
  await sh.getByText('Pago de préstamo').click(); await w(); await expect(sh).toContainText('¿Quién pagó?'); await ancho(); await sh.getByText('Prima').click(); await w(); await expect(sh).toContainText('Pago de Prima'); await cerrar();
  // Una inversión: el lugar bien escrito y el vencimiento a un toque, contado desde el día elegido.
  await anotar('[data-a=invertir]'); await expect(boton).toHaveText('Invertir'); await sh.locator('[data-k=nota]').fill('cdt bancolombia'); await sh.locator('[data-k=monto]').fill('1000000'); await expect(sh.locator('[data-k=nota]')).toHaveValue('CDT Bancolombia');
  await sh.getByText('3 meses').click(); await expect(sh.locator('.g-ven')).toHaveText('Vence el 28 jun.'); await sh.locator('.g-uso').click(); await w(); await sh.getByText('Ayer').click(); await expect(sh.locator('.g-ven')).toHaveText('Vence el 27 jun.'); await ancho(); await expect(boton).toHaveText('Invertir $1.000.000'); await boton.click(); await w();
  expect(await page.evaluate(() => { const m = __fondo.select.movimientos().find(x => x.tipo === 'inversion'); return [m.nota, m.fecha, m.vence, m.monto]; })).toEqual(['CDT Bancolombia', '2027-03-27', '2027-06-27', 1000000]);
  await anotar(); await sh.getByText('Fin de una inversión').click(); await w(); await expect(sh).toContainText('CDT Bancolombia'); await cerrar();
  // Una entrega de tres meses: un solo renglón.
  await anotar('[data-a=recibir]'); await sh.locator('button', { hasText: 'Ana' }).click(); await w(); await sh.locator('[data-k=monto]').fill('200000'); await expect(sh.locator('.g-queda')).toContainText('Queda ahorrado'); await boton.click(); await w(); await cerrar();
  await page.click('.ficha[data-a=fondo]'); await w(); await page.getByText('Movimientos').click(); await w();
  const fila = page.locator('#cuerpo .f-fila', { hasText: 'Ahorro de ene a mar' }); await expect(fila).toHaveCount(1); await expect(fila).toContainText('+$200.000'); await ancho();
  // Se corrige entera, y se ve cuánto era.
  await fila.click(); await w(); await expect(sh).toContainText('Ahorro de Ana'); await expect(sh.locator('.g-era')).toBeHidden(); await expect(boton).toHaveText('Guardar cambios'); await sh.locator('[data-k=monto]').fill('220000'); await expect(sh.locator('.g-era')).toHaveText('Eran $200.000.'); await ancho(); await expect(boton).toHaveText('Corregir a $220.000'); await boton.click(); await w();
  await expect(fila).toContainText('+$220.000'); expect(await page.evaluate(() => __fondo.select.movimientos().filter(m => m.tipo === 'aporte').reduce((t, m) => t + m.monto, 0))).toBe(220000);
  // Quitar es un toque; Deshacer la deja idéntica.
  const antes = await movs(); await fila.click(); await w(); await sh.getByText('Quitar este ahorro').click(); await expect(page.locator('.toast')).toContainText('Quitaste el ahorro de Ana'); await expect(fila).toHaveCount(0); await w(); await ancho();
  const d = page.locator('.toast button'); expect((await d.boundingBox()).height).toBeGreaterThanOrEqual(44); await d.click(); await expect(fila).toHaveCount(1); expect(await movs()).toBe(antes);
});

for (const an of [320, 390]) test(`N65 — ${an}: la rifa dice el acumulado y qué falta para jugar, y quien administra confirma un correo`, async ({ page }) => {
  await page.setViewportSize({ width: an, height: 844 }); await abrirApp(page); await sembrar(page); const w = () => page.waitForTimeout(450);
  const ver = ui => ev(page, ui => { Object.assign(window.Controller._ui, ui); window.View.render(window.Store.select.state(), window.Controller._ui); }, ui), cabe = async () => expect(await ev(page, () => { const s = document.querySelector('#overlay .sheet'); return s.scrollWidth <= s.clientWidth + 1; })).toBe(true);
  const id = await ev(page, () => { const st = window.Store.select.state(), a = st.personas.filter(x => x.estado === 'ahorrador').slice(0, 2); st.rifas = [{ id: '2099-01', fecha: '2099-01-30', segura: true, numeros: { [a[0].id]: '31', [a[1].id]: '07' }, sorteo: null }]; st.miRifa = { mes: '2099-01', bote: 774000, faltan: null }; return window.Controller._ui.yo = a[0].id; });
  const hoja = page.locator('#overlay .sheet');
  await ver({ view: 'home', overlay: 'rifa', rifaMes: null }); await w(); await expect(hoja).toContainText(/Acumulado: \$\s?774\.000/); await expect(hoja).toContainText('Juega quien tenga diciembre ahorrado.'); await cabe();
  await ev(page, () => { window.Store.select.state().miRifa.faltan = []; }); await ver({}); await expect(hoja).toContainText('Ya ahorraste diciembre: jugás.'); await cabe();
  await ev(page, () => { window.Store.select.state().miRifa.faltan = ['2098-11', '2098-12']; }); await ver({}); await expect(hoja).toContainText('Te falta ahorrar noviembre y diciembre. Si lo hacés a más tardar el 30, jugás.'); await expect(hoja).not.toContainText('Juega quien tenga'); await cabe();
  await ev(page, () => { const r = window.Store.select.state().rifas[0]; r.sorteo = { numero: '4431', fecha: '2099-01-30', sorteo: null, ganador: null }; }); await ver({}); await expect(hoja).toContainText('Sin ganador: se acumula'); await expect(page.locator('.rifa-n.gano')).toHaveCount(0); await expect(hoja).not.toContainText('Acumulado:'); await cabe();
  await ver({ overlay: 'ajustes', perfilSec: 'personas', editPersonaId: id, admin: true, editor: true, correos: { [id]: 'un.correo.bastante.largo@example.com' }, correosOk: { [id]: false } }); await w();
  const b = page.locator('[data-act="confirmar-persona"]'); await expect(b).toBeVisible(); expect((await b.boundingBox()).height).toBeGreaterThanOrEqual(44); await cabe();
  await ver({ correosOk: { [id]: true } }); await expect(b).toHaveCount(0);
});

for (const an of [390, 320]) test(`N66 · administración: propone cuánto, cuándo y con quién, y no guarda sola (${an})`, async ({ page }) => {
  await page.clock.setFixedTime(new Date('2027-01-18T10:00:00-05:00')); const G = [['a1', 'Ana'], ['b1', 'Beto'], ['c1', 'Cata'], ['d1', 'Dina']];
  await page.route(/supabase\.co/i, r => /personas/.test(r.request().url()) ? r.fulfill({ json: G.map(([id, nombre]) => ({ id, nombre, estado: 'ahorrador', oculta: false })), headers: { 'access-control-allow-origin': '*' } }) : r.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }, body: '' }));
  await page.addInitScript(G => {
    const s = (d, v) => ['08', '09', '10', '11'].map(m => ['2026-' + m, `2026-${m}-${d}`, v]);
    const datos = { v: 1, cuando: 'x', personas: [], movs: G.map(([id]) => ({ id: 'i' + id, tipo: 'inicial', personaId: id, fecha: '2027-01-01', monto: 1000000 })), inicio: { mes: '2027-01', fecha: '2027-01-01' }, arranque: null, reglas: [{ desde: '2000-01', gasto: 4000, cuotaRifa: 6000, tasa: 2, base: 'saldo' }], hasta: { a1: '2026-12', b1: '2026-11', c1: '2026-12', d1: '2026-12' }, costumbre: { a1: s('18', 90000), b1: s('04', 40000), c1: s('04', 60000) }, alias: {}, numeros: {}, sorteos: {}, cuadre: null };
    const n = window.__n = { rev: 1, datos }; window.__nube = { auth: { getSession: async () => ({ data: { session: {} } }) }, from: () => ({ select: () => ({ eq: () => ({ single: async () => ({ data: JSON.parse(JSON.stringify(n)) }) }) }) }), rpc: async (f, x) => { if (f === 'is_admin') return { data: true }; if (x.p_rev !== n.rev) return { data: null }; n.rev++; n.datos = x.p_datos; return { data: n.rev }; } };
  }, G);
  const w = () => page.waitForTimeout(450), sh = page.locator('.sheet'), boton = sh.locator('[data-f=guardar]'), monto = sh.locator('[data-k=monto]'), on = l => sh.locator(l + ' .on, ' + l + '.on'), ap = () => page.evaluate(() => __fondo.select.movimientos().filter(m => m.tipo === 'aporte').map(m => [m.personaId, m.monto, m.mes || m.fecha.slice(0, 7)]));
  const ancho = async () => expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('.sheet *')].every(x => x.getBoundingClientRect().right <= innerWidth + 1))).toBe(true), meses = () => sh.locator('[data-f=cubre].on').allTextContents();
  await page.setViewportSize({ width: an, height: 844 }); await page.goto('fondo.html'); await page.waitForFunction(() => window.__fondo && __fondo.select.tiene('a1') > 0);
  // La tarjeta dice a quién le toca; el monto viene puesto y nada se guardó.
  await expect(page.locator('#cuerpo')).toContainText('Ana suele entregar hoy'); await expect(page.locator('#cuerpo')).toContainText('Le falta enero'); await page.locator('.mom-bot', { hasText: 'Anotar' }).click(); await w();
  await expect(monto).toHaveValue('100.000'); const linea = sh.locator('.g-uso'), chips = sh.locator('[data-f=cubre]').first(); await expect(linea).toHaveText('Enero, entregado hoyCambiar'); await expect(chips).toBeHidden(); await expect(boton).toHaveText('Recibir $100.000'); await ancho(); expect(await ap()).toEqual([]); await sh.locator('[data-f=cerrar]').click(); await w(); expect(await ap()).toEqual([]);
  // La lista: primero quienes suelen entregar por estos días, y cuánto. Al anotar, nadie cambia de sitio.
  await page.getByRole('button', { name: 'Otra persona' }).click(); await w(); const f = n => sh.locator('.f-fila', { hasText: n }); await expect(sh.locator('.f-sub')).toHaveText(['Por estos días', 'Los demás']); await expect(sh.locator('.f-n')).toHaveText(['Ana', 'Beto', 'Cata', 'Dina']); await expect(sh.locator('.g-lista').first().locator('.f-n')).toHaveText(['Ana']); await expect(f('Beto')).toContainText('$50.000'); await expect(f('Dina').locator('.g-cos')).toHaveCount(0); await ancho();
  // Debe dos meses: el monto y los meses van juntos.
  await f('Beto').click(); await w(); await expect(monto).toHaveValue('50.000'); expect(await meses()).toEqual(['Dic']); await expect(on('[data-f=cuantos]')).toHaveText('1 mes $50.000');
  await sh.locator('[data-f=cuantos]').nth(1).click(); await w(); await expect(monto).toHaveValue('100.000'); expect(await meses()).toEqual(['Dic', 'Ene']); await expect(on('[data-f=cuantos]')).toHaveText('2 meses $100.000'); await ancho();
  await expect(linea).toContainText('Dic y ene, entregado hoy'); await linea.click(); await expect(chips).toBeVisible(); expect((await chips.boundingBox()).height).toBeGreaterThanOrEqual(44); await ancho(); await sh.locator('[data-f=cubre]', { hasText: 'Ene' }).click(); await w(); await expect(chips).toBeVisible(); await expect(monto).toHaveValue('50.000'); await expect(on('[data-f=cuantos]')).toHaveText('1 mes $50.000');
  await sh.locator('[data-f=cuantos]').nth(1).click(); await w(); await monto.fill('52000'); expect(await meses()).toEqual(['Dic']); await monto.fill('50000');
  // Cata entrega el mismo día: se quita y se pone; quedan las dos de una vez.
  const cata = sh.locator('[data-f=junto]'); await expect(cata).toHaveText('Cata $70.000'); await expect(boton).toHaveText('Recibir las 2: $120.000'); await cata.click(); await expect(boton).toHaveText('Recibir $50.000'); await w(); await cata.click(); await expect(boton).toHaveText('Recibir las 2: $120.000');
  await boton.click(); await w(); await expect(page.locator('.toast')).toContainText('Beto y Cata: $120.000'); expect((await ap()).sort()).toEqual([['b1', 50000, '2026-12'], ['c1', 70000, '2027-01']]); await page.waitForFunction(() => window.__n.datos.movs.filter(m => m.tipo === 'aporte').length === 2, null, { timeout: 6000 }); expect(await page.evaluate(() => Object.keys(window.__n.datos.costumbre))).toEqual(['a1', 'b1', 'c1']);
  // La persona: lo que ahorró cada año.
  if (await sh.count()) { await sh.locator('[data-f=cerrar]').click(); await w(); } // El fondo: lo que está en $0 no ocupa renglón y se entra por los enlaces.
  await page.click('.ficha[data-a=fondo]'); await w(); await expect(page.locator('#cuerpo .g-partes .f-n')).toHaveText(['En caja']); await expect(page.locator('.g-pie button').first()).toHaveText('Inversiones'); await expect(page.locator('.g-pie button').last()).toHaveText('Movimientos'); await ancho();
  const cifra = q => page.locator(q).allTextContents().then(l => l.reduce((t, x) => t + Number(x.replace(/\D/g, '')), 0)), T = await cifra('#cuerpo > .f-num'); expect(await cifra('.g-partes .f-v')).toBe(T); expect(await cifra('.g-dequien .f-v')).toBe(T);
  await page.locator('.g-pie').getByText('Préstamos').click(); await w(); await expect(page.locator('h1')).toHaveText('Préstamos'); await page.locator('.topbar-back').click(); await w(); await page.locator('.topbar-back').click(); await w();
  await page.click('.ficha[data-a=gente]'); await w(); await expect(page.locator('.g-van')).toHaveText('Enero: entregó 1 de 4'); await expect(page.locator('.g-lista [data-p=c1] .g-ya')).toHaveCount(1); await expect(page.locator('.g-lista .f-s')).toHaveCount(0); await page.locator('#cuerpo').getByText('Ana').first().click(); await w(); const y = page.locator('.gv').first(); await expect(y).toContainText('Ahorró en 2026'); await expect(y).toContainText('$360.000'); await expect(page.locator('.g-sub')).toContainText('Suele entregar $100.000 el 18.'); await ancho();
  // La rifa sin números todavía: el próximo sorteo (nunca uno que ya pasó) y quiénes ya pueden jugar; entre los dos grupos están todos.
  await page.locator('.topbar-back').click(); await w(); await page.locator('.topbar-back').click(); await w(); await page.click('.ficha[data-a=fondo]'); await w(); await page.locator('#cuerpo [data-f=ir][data-a=rifa]').first().click(); await w();
  await expect(page.locator('#cuerpo')).toContainText('Próximo sorteo'); expect(await page.evaluate(() => { const S = __fondo.select, x = S.rifaQueSigue(); return x.fecha >= S.hoy() && x.pueden.length + x.sinPoder.length === S.personas().length && x.sinPoder.every(p => document.querySelector('#cuerpo').textContent.includes(p.nombre)); })).toBe(true); await ancho();
});

// ---- Los guardianes: lo de las primadas llega solo, se cruza, y lo que no cuadra no entra ----
for (const an of [390, 320]) test(`N67 · administración: las primadas llegan solas, avisa lo que no cuadra y pregunta el banco una vez al mes (${an})`, async ({ page }) => {
  await page.clock.install({ time: new Date('2027-02-10T10:00:00-05:00') }); const G = [['a1', 'Ana'], ['b1', 'Beto']];
  await page.route(/supabase\.co/i, r => /personas/.test(r.request().url()) ? r.fulfill({ json: G.map(([id, nombre]) => ({ id, nombre, estado: 'ahorrador', oculta: false })), headers: { 'access-control-allow-origin': '*' } }) : r.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }, body: '' }));
  await page.addInitScript(G => {
    const h = p => ({ inversion: 0, primada: p, interes: 0, calendarios: 0, rifa: 0 }), P = (id, nombre, mes, parte, entrega) => ({ id, nombre, mes, monto: parte * 2, parte, personas: ['a1', 'b1'], entrega });
    const datos = { v: 1, cuando: 'x', personas: [], movs: G.map(([id]) => ({ id: 'i' + id, tipo: 'inicial', personaId: id, fecha: '2027-01-01', monto: 1000000 })), inicio: { mes: '2027-01', fecha: '2027-01-01' }, arranque: null, reglas: [{ desde: '2000-01', gasto: 4000, cuotaRifa: 6000, tasa: 2, base: 'saldo' }], hasta: { a1: '2027-02', b1: '2027-02' }, historial: { 2026: { a1: h(20000), b1: h(25000) } }, alias: {}, numeros: {}, sorteos: {}, cuadre: null };
    const n = window.__n = { rev: 1, datos, cerrar: false, intentos: 0, prim: [P('k0', 'Ana', '2026-11', 20000, null), P('k1', 'Beto', '2027-01', 30000, '2027-02-03'), P('k2', 'Ana + Beto', '2027-02', 45000, null)] };
    window.__nube = { auth: { getSession: async () => ({ data: { session: {} } }) }, from: () => ({ select: () => ({ eq: () => ({ single: async () => ({ data: JSON.parse(JSON.stringify(n)) }) }) }) }), rpc: async (f, x) => { if (f === 'is_admin') return { data: true };
      if (f === 'fondo_cruce') return { data: { primadas: n.prim, problemas: Object.entries(n.datos.historial[2026]).filter(([, v]) => v.primada !== 20000).map(([personaId, v]) => ({ que: 'primada', anio: '2026', personaId, fondo: v.primada, app: 20000 })) } };
      if (f !== 'fondo_prueba_guardar') return { data: null }; n.intentos++; if (n.cerrar) return { error: { message: 'no-cuadra: mov:x:monto' } }; if (x.p_rev !== n.rev) return { data: null }; n.rev++; n.datos = x.p_datos; return { data: n.rev }; } };
  }, G);
  const paso = ms => page.clock.runFor(ms), sh = page.locator('.sheet'), cuerpo = page.locator('#cuerpo'), linea = page.locator('.g-cruce'), tiene = id => page.evaluate(i => __fondo.select.tiene(i), id);
  const cabe = async () => expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('#cuerpo *, .sheet *')].every(x => x.getBoundingClientRect().right <= innerWidth + 1))).toBe(true);
  await page.setViewportSize({ width: an, height: 844 }); await page.goto('fondo.html'); await page.waitForFunction(() => window.__fondo && __fondo.select.tiene('a1') > 0); await paso(800);
  // La de enero ya se entregó: entra sola, una vez. La de noviembre ya estaba en los saldos y la de febrero la tiene quien organizó.
  expect(await tiene('a1')).toBe(1030000); expect(await page.evaluate(() => __fondo.select.movimientos().filter(m => m.tipo === 'primada').map(m => m.id))).toEqual(['primada-k1']); expect(await page.evaluate(() => __n.datos.movs.length)).toBe(2);
  // El cruce dice de quién y por cuánto; al corregir, vale lo de las primadas y el saldo cambia en lo mismo.
  await expect(linea).toContainText('Lo de las primadas de Beto no cuadra por $5.000'); await cabe(); await linea.click(); await paso(600); await expect(sh).toContainText('Acá $25.000 · en las primadas $20.000'); await cabe();
  await sh.locator('[data-f=tomar]').click(); await paso(5000); await expect(linea).toHaveCount(0); expect(await tiene('b1')).toBe(1025000); expect(await page.evaluate(() => [__n.datos.historial[2026].b1.primada, __n.datos.movs.find(m => m.personaId === 'b1').monto])).toEqual([20000, 995000]);
  // El banco, una vez al mes. Si la diferencia es una primada sin entregar, lo dice.
  await expect(cuerpo).toContainText('Banco de febrero'); await expect(cuerpo).toContainText('¿Cuánto hay hoy?'); await page.locator('.mom-bot', { hasText: 'Mañana' }).click(); await paso(500); await expect(cuerpo).not.toContainText('Banco de febrero');
  await page.evaluate(() => localStorage.setItem('x', '1')); await page.clock.setFixedTime(new Date('2027-02-11T10:00:00-05:00')); await page.reload(); await page.waitForFunction(() => window.__fondo && __fondo.select.tiene('a1') > 0); await expect(cuerpo).toContainText('Banco de febrero'); await cabe();
});
for (const an of [390, 320]) test(`N68 · administración: lo que la base no deja entrar se dice y no se insiste (${an})`, async ({ page }) => {
  await page.route(/supabase\.co/i, r => /personas/.test(r.request().url()) ? r.fulfill({ json: [{ id: 'a1', nombre: 'Ana', estado: 'ahorrador', oculta: false }], headers: { 'access-control-allow-origin': '*' } }) : r.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }, body: '' }));
  await page.addInitScript(() => { const datos = { v: 1, cuando: 'x', personas: [], movs: [{ id: 'ia1', tipo: 'inicial', personaId: 'a1', fecha: '2026-01-01', monto: 1000000 }], inicio: { mes: '2026-01', fecha: '2026-01-01' }, arranque: null, reglas: [{ desde: '2000-01', gasto: 4000, cuotaRifa: 6000, tasa: 2, base: 'saldo' }], hasta: { a1: '2030-01' }, alias: {}, numeros: {}, sorteos: {}, cuadre: null }, n = window.__n = { rev: 1, datos, intentos: 0 };
    window.__nube = { auth: { getSession: async () => ({ data: { session: {} } }) }, from: () => ({ select: () => ({ eq: () => ({ single: async () => ({ data: JSON.parse(JSON.stringify({ rev: n.rev, datos: n.datos })) }) }) }) }), rpc: async (f, x) => { if (f === 'is_admin') return { data: true }; if (f !== 'fondo_prueba_guardar') return { data: null }; if (x.p_datos.movs.length > 1) n.intentos++; return { error: { message: 'no-cuadra: mov:x:monto' } }; } }; });
  await page.setViewportSize({ width: an, height: 844 }); await page.goto('fondo.html'); await page.waitForFunction(() => window.__fondo && __fondo.select.tiene('a1') > 0); await page.waitForTimeout(500);
  await page.evaluate(() => __fondo.actions.anotar({ tipo: 'aporte', personaId: 'a1', fecha: new Date().toLocaleDateString('sv'), monto: 100000 })); await expect(page.locator('#donde')).toContainText('Lo último no cuadra y no se subió', { timeout: 9000 });
  // Se cuentan solo los envíos de lo anotado: al abrir, la app también sube sola el resumen para todos (a los 3 s), y ese es otro envío.
  await expect.poll(() => page.evaluate(() => __n.intentos)).toBe(1); await page.waitForTimeout(7000); expect(await page.evaluate(() => __n.intentos)).toBe(1); expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
for (const an of [390, 320]) test(`N70 — ${an}: cobrar primero, los asistentes una vez, quién está acá sin mover nada, sin ficha vacía y cuánto pagaste`, async ({ page }) => {
  await page.setViewportSize({ width: an, height: 844 }); await abrirApp(page); const { p, ids } = await sembrar(page), w = () => page.waitForTimeout(450);
  const cabe = async () => expect(await ev(page, () => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('#topbar *, #screen *, .sheet *')].every(x => x.getBoundingClientRect().right <= innerWidth + 1))).toBe(true);
  const ver = ui => ev(page, ui => { Object.assign(window.Controller._ui, ui); window.View.render(window.Store.select.state(), window.Controller._ui); }, ui);
  // Quien no debe nada también cuenta como asistente.
  const cero = await ev(page, p => { const A = window.Store.actions, x = A.addPersona({ nombre: 'Cero', estado: 'invitado' }); A.addAsistencia(p, x); A.toggleCoverExonerado(p, x); return x; }, p);
  await entrarDetalle(page, p); await w();
  // 1. Lo primero es la plata; los asistentes, al final, y ahí se sigue corrigiendo.
  await expect(page.locator('[data-act="toggle-balance-panel"]')).toHaveCount(0); await expect(page.locator('#screen .bal-hero')).toContainText('Por cobrar');
  const y = s => page.locator(s).first().evaluate(b => b.getBoundingClientRect().top); expect(await y('.bal-hero')).toBeLessThan(200); expect(await y('.bal-lista')).toBeLessThan(await y('[data-act="toggle-asis-panel"]')); await cabe();
  await page.click('[data-act="toggle-asis-panel"]'); await w(); await page.click(`.asis-fila[data-pid="${ids[2]}"]`); await page.waitForTimeout(800); await expect(page.locator('.asis.on [data-act="item-plus"]').first()).toBeVisible(); await cabe();
  await page.locator('.asis.on [data-act="item-plus"]').first().click(); await w(); expect(await ev(page, ([p, c]) => window.Store.select.state().primadas.find(x => x.id === p).consumos.filter(x => x.personaId === c).length, [p, ids[2]])).toBe(3);
  await page.click('[data-act="toggle-asis-panel"]'); await w();
  // 3. Aparecer o irse no corre nada; solo gente del directorio, sin repetir "alguien".
  const t0 = await y('.bal-hero'); await ver({ presentes: [{ pid: ids[1], apuntando: 0 }, { nombre: 'alguien', apuntando: 0 }] }); await expect(page.locator('.presencia')).toHaveText('Beto está acá'); expect(await y('.bal-hero')).toBe(t0); await cabe();
  await ver({ presentes: ids.map(pid => ({ pid, apuntando: 0 })) }); await expect(page.locator('.presencia')).toHaveText('Ana y 2 más están acá'); expect(await y('.bal-hero')).toBe(t0); await cabe(); await ver({ presentes: [] }); await expect(page.locator('.presencia')).toHaveCount(0);
  // 2. Al volver, ya terminada: una sola línea de asistentes, con todos.
  await page.click(`.bal-pay[data-pid="${ids[2]}"]`); await w(); await irHome(page); await w();
  await expect(page.locator('[data-act="open-cobrar"]')).toHaveCount(0); await cabe();   // 4
  await entrarDetalle(page, p); await w(); await expect(page.locator('.cierre-mas .bal-gan')).toHaveCount(2); await page.locator('.cierre-mas .bal-gan', { hasText: 'Asistentes 4' }).click(); await w();
  await expect(page.locator('.bal-lista .bal-persona')).toHaveCount(4); await expect(page.locator('.bal-lista .bal-persona').last()).toContainText('Cero'); await page.click(`[data-act="toggle-recibo"][data-pid="${cero}"]`); await w(); await cabe();
  // 5. Cuánto pagaste en el año, y los años anteriores debajo.
  await ev(page, i => { const A = window.Store.actions, q = A.createPrimada({ principalId: i[0], mesContable: '2020-05', fecha: '2020-05-04', asistentes: [i[1]] }); A.setPagado(q, i[1], true); }, ids);
  await ver({ view: 'home', yo: ids[1], overlay: 'cuenta', cuentaPid: ids[1] }); await w(); await expect(page.locator('.sheet-title')).toHaveText('Pagaste en 2020'); await expect(page.locator('.sheet .grp-head')).toContainText('2019'); await expect(page.locator('.cuenta-ya')).toHaveCount(2); await expect(page.locator('.cobrar-nota')).toHaveText('en 1 primada'); await cabe();
});
for (const an of [390, 320]) test(`N71 — ${an}: en la fiesta, la ronda a mano y la cuenta sin repetir a la gente; la ganancia abre las estadísticas`, async ({ page }) => {
  await page.setViewportSize({ width: an, height: 844 }); await abrirApp(page); const { p, ids } = await sembrar(page), w = (n = 450) => page.waitForTimeout(n);
  const cabe = async () => expect(await ev(page, () => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('#topbar *, #screen *, .sheet *')].every(x => x.getBoundingClientRect().right <= innerWidth + 1))).toBe(true);
  // Hoy es la fiesta, con quince personas y varios productos.
  await ev(page, p => { const A = window.Store.actions, S = window.Store.select, pr = S.state().primadas.find(x => x.id === p); pr.fecha = window.Util.diaDeFiesta(); pr.mesContable = pr.fecha.slice(0, 7);
    for (let i = 0; i < 12; i++) A.addAsistencia(p, A.addPersona({ nombre: 'Persona ' + String.fromCharCode(65 + i), estado: 'invitado' })); ['Club', 'Costeñita', 'Agua', 'Ron'].forEach(n => A.addProducto(p, { nombre: n, costoNeto: 1000, precioVenta: 2500 })); }, p);
  await entrarDetalle(page, p); await w();
  const bt = page.locator('.ronda-fija .btn'), caja = async l => l.evaluate(x => { const r = x.getBoundingClientRect(); return { a: r.top, b: r.bottom }; });
  // 2. El botón, siempre a mano, y nada asoma debajo; "Lo último" junto al título.
  await expect(page.locator('.asis-tit')).toHaveText(/Asistentes 15\s*Lo último/); await expect(page.locator('[data-act="open-ronda"]')).toHaveCount(1); await expect(page.locator('[data-act="toggle-asis-panel"]')).toHaveCount(0);
  const quieto = await caja(bt); expect(quieto.b).toBeLessThanOrEqual(844); expect(quieto.b).toBeGreaterThan(790); expect((await caja(page.locator('.ronda-fija'))).b).toBeGreaterThanOrEqual(843.5); await cabe();
  await ev(page, () => { document.querySelector('.app-scroll').scrollTop = 120; }); expect((await caja(bt)).a).toBeCloseTo(quieto.a, 0);
  // Alguien de abajo: sus productos quedan por encima del botón, y se puede apuntar el último.
  const f = page.locator('.asis-fila', { hasText: 'Persona F' }); await f.click(); await w(1200); const mas = page.locator('.asis.on [data-act="item-plus"]').last(); expect((await caja(mas)).b).toBeLessThanOrEqual((await caja(bt)).a + 1);
  await mas.click(); await w(); await expect(page.locator('.asis.on .asis-sub')).toHaveText(/×1/); await expect(page.locator('.asis-list')).not.toContainText('Invitado');   // 3
  await bt.click(); await w(); await expect(page.locator('.sheet.ronda')).toBeVisible(); await page.goBack(); await w();
  // 1. La cuenta va en…, sin la gente otra vez; y a quien paga antes de irse se le marca y se le deshace desde su nombre.
  await page.click('[data-act="toggle-balance-panel"]'); await w(); const bal = page.locator('.balance-panel'); await expect(bal).toContainText('La cuenta va en'); await expect(bal.locator('.bal-persona, [data-act="toggle-pagado"]')).toHaveCount(0); await expect(bal.locator('[data-act="compartir-informe"]')).toHaveCount(1); await cabe();
  const pago = () => ev(page, ([p, i]) => window.Store.select.state().primadas.find(x => x.id === p).asistencias.find(a => a.personaId === i).pagado, [p, ids[2]]);
  await page.click(`.asis-fila[data-pid="${ids[2]}"]`); await w(1200); await page.click('.asis.on [data-act="open-pagar"]'); await w(); await page.click('[data-act="marcar-pagado"]'); await w(); expect(await pago()).toBe(true); await page.goBack(); await w();
  await page.click('.asis.on [data-act="set-no-pagado"]'); await w(); expect(await pago()).toBe(false);
  // Al otro día, el cobro con sus círculos.
  await ev(page, p => { window.Store.select.state().primadas.find(x => x.id === p).fecha = '2019-05-04'; window.Store.actions.seleccionarPrimada(p); }, p); await w(); await expect(page.locator('.bal-lista .bal-persona')).toHaveCount(15); await expect(page.locator('.ronda-fija')).toHaveCount(0);
  // 4. Una sola puerta a las estadísticas, con su nombre; la ganancia es texto.
  await ev(page, p => window.Store.actions.cerrarPrimada(p), p); await ev(page, () => { window.Controller._ui.view = 'primadas'; window.View.render(window.Store.select.state(), window.Controller._ui); }); await w();
  const g = page.locator('[data-act="open-stats"]').first(); await expect(g).toHaveText('Estadísticas'); await expect(page.locator('.prims-gan').first()).toHaveText(/^\$[\d.]+ de ganancia/); expect((await g.boundingBox()).height).toBeGreaterThanOrEqual(43.5); await cabe(); await g.click(); await w(); await expect(page.locator('.sheet-title')).toContainText('Estadísticas');
});

for (const an of [390, 320]) test(`N72 — ${an}: calendarios por familia, quién pidió, quién pagó y quién debe; dos celulares no se pisan`, async ({ page }) => {
  await page.clock.setFixedTime(new Date('2027-01-12T15:00:00-05:00'));
  await page.route(/supabase\.co/i, r => /personas/.test(r.request().url()) ? r.fulfill({ json: [['a1', 'Ana'], ['a2', 'Beto'], ['a3', 'Caro']].map(([id, nombre]) => ({ id, nombre, estado: 'ahorrador', oculta: false })), headers: { 'access-control-allow-origin': '*' } }) : r.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }, body: '' }));
  await page.addInitScript(() => {
    const g = (id, nombre, personaId) => Object.assign({ id, nombre }, personaId ? { personaId } : {}), datos = { v: 1, cuando: 'x', personas: [], movs: [{ id: 'i1', tipo: 'inicial', personaId: 'a1', fecha: '2027-01-01', monto: 500000 }], inicio: { mes: '2027-01', fecha: '2027-01-01' }, arranque: null, reglas: [{ desde: '2000-01', gasto: 4000, cuotaRifa: 6000, tasa: 2, base: 'saldo' }], alias: {}, numeros: {}, sorteos: {}, cuadre: null, bases: {}, hasta: {}, historial: {}, costumbre: {},
      calendarios: { familias: [{ id: 'f1', nombre: 'Familia de Rosa', gente: [g('rosa', 'Rosa'), g('ana', 'Ana Lucía', 'a1'), g('x1', '<img src=x onerror=window.__mal=1>')] }, { id: 'f2', nombre: 'Familia de Luis', gente: [g('luis', 'Luis')] }], precios: { 2027: { pared: 35000, escritorio: 30000, costo: { pared: 27500, escritorio: 21200 }, reparte: ['a1', 'a2', 'a3'] } }, pedidos: {} } };
    const n = window.__n = { rev: 1, datos }; window.__nube = { auth: { getSession: async () => ({ data: { session: {} } }) }, from: () => ({ select: () => ({ eq: () => ({ single: async () => ({ data: JSON.parse(JSON.stringify(n)) }) }) }) }), rpc: async (f, x) => { if (f === 'is_admin') return { data: true }; if (f !== 'fondo_prueba_guardar') return { error: {} }; if (x.p_rev !== n.rev) return { data: null }; n.rev++; n.datos = JSON.parse(JSON.stringify(x.p_datos)); return { data: n.rev }; } };
  });
  const w = () => page.waitForTimeout(420), sh = page.locator('.sheet'), total = page.locator('#cuerpo .f-num'), mas = (k, d) => sh.locator(`[data-f=calMas][data-a=${k}][data-n="${d}"]`).click().then(w), cabe = async () => expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('#cuerpo *, .sheet *')].every(x => x.getBoundingClientRect().right <= innerWidth + 1))).toBe(true);
  await page.setViewportSize({ width: an, height: 844 }); await page.goto('fondo.html'); await page.waitForFunction(() => window.__fondo && __fondo.select.calendarios());
  const antes = await page.evaluate(() => __fondo.select.tiene('a1')), ficha = page.locator('.ficha[data-a=calendarios]'); await expect(ficha).toContainText('pedidos anotados'); await ficha.click(); await w();
  await page.locator('.fam-h').first().click(); await w(); await expect(sh.locator('.f-chip').nth(1)).toHaveText('Ana'); await sh.locator('[data-id=ana]').click(); await w(); await mas('pared', 1); await mas('escritorio', 1); await mas('escritorio', 1); await expect(sh).toContainText('$95.000'); await cabe(); await sh.locator('.btn').click(); await w();
  await page.locator('.fam-h').nth(1).click(); await w(); await mas('escritorio', 1); await sh.locator('.btn').click(); await w();
  await expect(total).toHaveText('$125.000'); await expect(page.locator('.fam-l').first()).toContainText('1 de pared y 2 de escritorio'); await cabe();
  // Se marca y se deshace con el mismo toque; la lista no se mueve.
  const c = page.locator('.asis-pay[data-id=ana]'), y = (await c.boundingBox()).y; await c.click(); await w(); await expect(total).toHaveText('$30.000'); expect((await c.boundingBox()).y).toBe(y); await c.click(); await w(); await expect(total).toHaveText('$125.000'); await c.click(); await w();
  // La ganancia es de 2026 y se reparte sola: entra con el pago entero, sale al deshacerlo y nunca descuadra el fondo.
  const plata = () => page.evaluate(() => { const S = __fondo.select, c = S.cuentas(), g = S.gananciasDe('a1')[0]; return [S.tiene('a1'), g ? g.anio + ':' + g.de.calendarios : '', S.paraTodos().recap['2026'] ? S.paraTodos().recap['2026'].a2[4] : 0, c.diferencia]; });
  const pagada = await page.evaluate(() => !__fondo.select.calendarios().familias[0].gente[1].debe); if (!pagada) { await c.click(); await w(); }
  expect(await plata()).toEqual([antes + 8366, '2026:8366', 8366, 0]); await expect(page.locator('.fam-g')).toContainText('Ganancia para 2026'); await expect(page.locator('.fam-g .f-fila').nth(2)).toContainText('$33.900'); await expect(page.locator('.fam-g .f-fila').nth(3)).toContainText('$25.100');
  await c.click(); await w(); expect(await plata()).toEqual([antes, '', 0, 0]); await expect(page.locator('.fam-g .f-fila').nth(3)).toContainText('$0');
  // Deben y Pagaron: la lista filtrada no se corre al marcar.
  const ver = a => page.locator(`[data-f=calVer][data-a="${a}"]`); await expect(ver('debe')).toHaveText('Deben 2'); await ver('debe').click(); await w(); await c.click(); await w(); await expect(page.locator('.fam-l')).toHaveCount(2); await expect(ver('debe')).toHaveText('Deben 1'); await expect(ver('pago')).toHaveText('Pagaron 1');
  await ver('pago').click(); await w(); await expect(page.locator('.fam-l')).toHaveCount(1); await cabe(); await ver('').click(); await w(); await expect(page.locator('.fam-l')).toHaveCount(2);
  // Pide otro después de pagar: debe solo ese. Quien ya pagó no queda en cero sin querer.
  await page.locator('.f-fila[data-p=ana]').click(); await w(); await mas('pared', 1); await expect(sh).toContainText('Falta'); await expect(sh.locator('.f-fila .f-v')).toHaveText('$35.000'); await mas('pared', -1); await mas('pared', -1); await mas('escritorio', -1); await mas('escritorio', -1); await expect(sh.locator('.f-error')).toHaveText('Ya pagó: primero quitá el pago'); await mas('pared', 1); await mas('escritorio', 1); await sh.locator('.btn').click(); await w();
  // El otro celular anota en medio, y uno con la versión de antes los deja afuera: no se pierde nada.
  await page.evaluate(() => { __n.datos.calendarios.pedidos['2027-rosa'] = { pared: 1, escritorio: 0, pago: null }; __n.rev++; }); await page.locator('.asis-pay[data-id=luis]').click();
  await expect.poll(() => page.evaluate(() => { const p = __n.datos.calendarios.pedidos; return !!(p['2027-rosa'] && p['2027-luis'].pago); }), { timeout: 9000 }).toBe(true);
  await expect.poll(() => page.evaluate(() => { const s = __fondo.select.calendarios(); return s.debe; }), { timeout: 9000 }).toBe(35000);
  await page.evaluate(() => { delete __n.datos.calendarios; __n.rev++; }); await expect.poll(() => page.evaluate(() => !!(__n.datos.calendarios && __n.datos.calendarios.pedidos['2027-luis'].pago)), { timeout: 12000 }).toBe(true);
  // No toca la plata del fondo, y con todo pagado la ficha se va del inicio y queda en Fondo.
  await page.locator('.asis-pay[data-id=rosa]').click(); await w(); await expect(page.locator('#cuerpo .f-lab')).toHaveText('Recibido'); expect((await plata())[3]).toBe(0); expect(await page.evaluate(() => window.__mal)).toBeUndefined();
  await page.locator('.topbar-back').click(); await w(); await expect(ficha).toHaveCount(0); await page.click('.ficha[data-a=fondo]'); await w(); await page.getByText('Calendarios', { exact: true }).click(); await w(); await expect(page.locator('h1')).toHaveText('Calendarios 2027'); await page.locator('.topbar-back').click(); await w(); await expect(page.locator('h1')).toHaveText('Fondo');
});
