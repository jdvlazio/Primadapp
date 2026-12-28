// @ts-check
/**
 * visual-audit.spec.js — Auditoría visual contra DESIGN.md (el contrato).
 *
 * Dos cosas:
 *  1) EVIDENCIA — screenshots de cada estado principal (test-results/visual/*.png).
 *     No es pixel-diff (frágil entre OS); es evidencia automática para revisar a ojo.
 *     Falla solo si un selector crítico no existe (la pantalla no cargó).
 *  2) CONFORMIDAD — asserts de las reglas del DESIGN.md:
 *     · Reglas que el app YA cumple (tokens, tipografía, acento) → assert en VERDE.
 *     · Reglas D1–D4 (fila liviana, principal con punto, sin dashed, sin .empty legado):
 *       tras aplicar docs/AUDITORIA-VISUAL.md, el app las CUMPLE → pasan en verde SIN test.fail().
 *       Son el gate del contrato: si una falla, el CSS/view.js se desvió del DESIGN.md.
 *
 * Fuente de verdad: DESIGN.md §1 (tokens), §2 (componentes canónicos), §3 (jerarquía).
 */
const { test, expect } = require('@playwright/test');
const { SEL, abrirApp, sembrarPersonas, crearPrimada, abrirConfig, abrirGear, abrirAjustesSec, irHome, irPrimadas, entrarDetalle } = require('./helpers');

const ACCENT = 'rgb(45, 212, 191)';   // --accent #2DD4BF resuelto
const VISUAL = 'test-results/visual';

// Deja la app con una primada creada y la fila del principal EXPANDIDA (cuerpo visible).
async function appConPrimadaAbierta(page) {
  await abrirApp(page);
  await sembrarPersonas(page, [
    { nombre: 'Ana', estado: 'ahorrador' },
    { nombre: 'Beto', estado: 'ahorrador' },
    { nombre: 'Caro', estado: 'invitado' },
  ]);
  await crearPrimada(page, 'Ana');
  await page.locator(SEL.asisFila).first().click();   // activa la primera persona (reveal inline, lista viva)
}

// ─────────────────────────────────────────────────────────────────────────────
// 1 · EVIDENCIA VISUAL — screenshots de los estados principales
// ─────────────────────────────────────────────────────────────────────────────
test.describe('Evidencia visual', () => {
  test('V1 — HOME (vacío): invitación + "+" en la topbar (único punto de creación)', async ({ page }) => {
    await abrirApp(page);
    await page.screenshot({ path: `${VISUAL}/primadas-vacio.png`, fullPage: false });
    await expect(page.locator('#screen').getByText('Tu primera primada')).toBeVisible();
    expect(await page.locator('#screen [data-act="new-primada"]').count()).toBe(0);  // no inline
    expect(await page.locator('#topbar [data-act="new-primada"]').count()).toBe(1);  // sí en la topbar
  });

  test('V2 — panel de Balance (chip lo despliega bajo la Lista viva)', async ({ page }) => {
    await appConPrimadaAbierta(page);
    await page.click(SEL.balanceToggle);
    await page.screenshot({ path: `${VISUAL}/balance.png`, fullPage: false });
    await expect(page.locator(`${SEL.balanceToggle}.on`)).toBeVisible();
    await expect(page.locator(SEL.balancePanel)).toBeVisible();
    await expect(page.locator(SEL.screen)).toContainText('Ganancia');
  });

  test('V3 — HOME con primadas (hero de la activa + historial)', async ({ page }) => {
    await abrirApp(page);
    await sembrarPersonas(page, [{ nombre: 'Ana', estado: 'ahorrador' }]);
    await crearPrimada(page, 'Ana');
    await irHome(page);
    await page.screenshot({ path: `${VISUAL}/home.png`, fullPage: false });
    await expect(page.locator(SEL.hero)).toBeVisible();
  });

  test('V4 — wizard Nueva primada (desde el "+" del home)', async ({ page }) => {
    await abrirApp(page);
    await page.click(SEL.nuevaPrimada);
    await expect(page.locator(SEL.wizard)).toBeVisible();
    await page.screenshot({ path: `${VISUAL}/wizard.png`, fullPage: false });
  });

  test('V5 — detalle de primada con persona activa (reveal inline)', async ({ page }) => {
    await appConPrimadaAbierta(page);
    await page.screenshot({ path: `${VISUAL}/primada-detalle.png`, fullPage: false });
    await expect(page.locator(SEL.asisFila).first()).toBeVisible();
    await expect(page.locator('.asis-reveal').first()).toBeVisible();   // lista viva: chips inline al activar
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 2 · CONFORMIDAD — reglas del DESIGN.md que el app YA cumple (VERDE)
// ─────────────────────────────────────────────────────────────────────────────
test.describe('Conformidad DESIGN.md — verde', () => {
  test('C1 — tipografía Instrument Sans en el body (§1)', async ({ page }) => {
    await abrirApp(page);
    const ff = await page.evaluate(() => getComputedStyle(document.body).fontFamily);
    expect(ff).toContain('Instrument Sans');
  });

  test('C2 — tokens de color en :root (§1)', async ({ page }) => {
    await abrirApp(page);
    const tok = await page.evaluate(() => {
      const cs = getComputedStyle(document.documentElement);
      return {
        accent: cs.getPropertyValue('--accent').trim(),
        paper: cs.getPropertyValue('--paper').trim(),
        ink: cs.getPropertyValue('--ink').trim(),
        space4: cs.getPropertyValue('--space-4').trim(),
      };
    });
    expect(tok.accent.toLowerCase()).toBe('#2dd4bf');
    expect(tok.paper.toLowerCase()).toBe('#0d1716');
    expect(tok.ink.toLowerCase()).toBe('#e2eeec');
    expect(tok.space4).toBe('20px');
  });

  test('C3 — acción de topbar (gear/cuenta) diferenciada en acento (§1)', async ({ page }) => {
    await abrirApp(page);
    const color = await page.evaluate(() => getComputedStyle(document.querySelector('#topbar .gear')).color);
    expect(color).toBe(ACCENT);
  });

  test('C4 — fix cold-start (IA list→detalle, SIN tabbar): .app=100vh, .app-scroll llena y es el único scroll (§6)', async ({ page }) => {
    await abrirApp(page);
    const r = await page.evaluate(() => {
      const app = document.querySelector('.app');
      const sc = document.querySelector('.app-scroll');
      const rect = sc.getBoundingClientRect();
      return {
        hasApp: !!app,
        appDisplay: app ? getComputedStyle(app).display : null,
        appHeight: app ? Math.round(app.getBoundingClientRect().height) : null,
        scrollerFlexGrow: sc ? getComputedStyle(sc).flexGrow : null,
        scrollerOverflowY: sc ? getComputedStyle(sc).overflowY : null,
        bodyOverflow: getComputedStyle(document.body).overflow,
        hasTabbar: !!document.querySelector('.tabbar'),
        scrollerBottom: Math.round(rect.bottom),
        innerHeight: window.innerHeight,
      };
    });
    // FIX del cold-start de iOS PWA: el alto lo manda .app=100vh (pantalla completa fiable en standalone),
    // NO 100dvh ni un fixed. Sin tab bar, .app-scroll es el único hijo flex → llena hasta el borde físico.
    expect(r.hasApp).toBe(true);
    expect(r.appDisplay).toBe('flex');              // columna flex
    expect(r.appHeight).toBe(r.innerHeight);        // .app = 100vh = alto del viewport
    expect(r.scrollerFlexGrow).toBe('1');           // .app-scroll ocupa el alto disponible
    expect(r.scrollerOverflowY).toBe('auto');       // y es el único que scrollea
    expect(r.bodyOverflow).toBe('hidden');          // el body no scrollea
    expect(r.hasTabbar).toBe(false);                // tab bar eliminado (IA list→detalle)
    expect(r.scrollerBottom).toBe(r.innerHeight);   // el scroller llega al borde inferior físico
  });

  test('C5 — deuda/pendiente = ÁMBAR en el NÚMERO, no borde (DESIGN.md §1 escalera de estado)', async ({ page }) => {
    // Semántica ratificada: la DEUDA / lo pendiente es ÁMBAR (proceso normal), NO salmón (alarma).
    // El monto que falta cobrar (.kv b.pend) colorea el TEXTO del número con --amber, nunca un borde.
    await abrirApp(page);
    const c = await page.evaluate(() => {
      const kv = document.createElement('div'); kv.className = 'kv';
      const b = document.createElement('b'); b.className = 'pend'; kv.appendChild(b);
      document.body.appendChild(kv);
      const out = { color: getComputedStyle(b).color, border: getComputedStyle(b).borderStyle };
      kv.remove();
      return out;
    });
    expect(c.color).toBe('rgb(224, 179, 65)'); // --amber #e0b341 (pendiente / en proceso)
    expect(c.border).toBe('none');             // color en el número, NO borde de fila
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 3 · CONFORMIDAD — rediseño aplicado (D1–D4). Cada uno corresponde a una entrada
//     de docs/AUDITORIA-VISUAL.md, ya corregida.
// ─────────────────────────────────────────────────────────────────────────────
// Tras la pasada de rediseño (docs/AUDITORIA-VISUAL.md aplicada), estas reglas pasan en VERDE.
// Ya NO llevan test.fail(): son el gate del contrato. Si alguna falla, el CSS/view.js se desvió.
test.describe('Conformidad DESIGN.md — rediseño aplicado', () => {
  test('D1 — fila de asistente SIN caja con borde (§2.1)', async ({ page }) => {
    await appConPrimadaAbierta(page);
    const bw = await page.evaluate(() => {
      const el = document.querySelector('.asis');
      return el ? getComputedStyle(el).borderTopWidth : '0px';
    });
    expect(bw).toBe('0px'); // canónico: sin caja
  });

  test('D2 — principal marcado con punto+texto, NO badge con borde (§2.1)', async ({ page }) => {
    await appConPrimadaAbierta(page);
    const ident = await page.evaluate(() => ({
      // La identidad va en DOS líneas (.asis-fila-stack): nombre arriba, rol/Anfitrión de subtexto abajo.
      badges: document.querySelectorAll('.asis-fila-stack .badge').length,
      anfitrion: [...document.querySelectorAll('.asis-fila-stack .rol-tag')].filter(x => x.textContent === 'Anfitrión').length,
    }));
    expect(ident.badges).toBe(0);     // cero badges en la identidad
    expect(ident.anfitrion).toBe(1); // lo dice la palabra, sin punto (28 dic 2026)
  });

  test('D3 — sin divisores punteados en el detalle de primada (§2 / Densidad)', async ({ page }) => {
    await appConPrimadaAbierta(page);
    const dashed = await page.evaluate(() => {
      const dentro = document.querySelectorAll('#screen *');
      let n = 0;
      for (const el of dentro) {
        const cs = getComputedStyle(el);
        if ([cs.borderTopStyle, cs.borderBottomStyle].includes('dashed')) n++;
      }
      return n;
    });
    expect(dashed).toBe(0); // canónico: ningún divisor dashed
  });

  test('D4 — estado vacío sin caja punteada (§2.6 .empty-soft, .empty eliminado)', async ({ page }) => {
    await abrirApp(page);
    const emptyBorder = await page.evaluate(() => {
      const probe = document.createElement('div');
      probe.className = 'empty';
      document.body.appendChild(probe);
      const bs = getComputedStyle(probe).borderTopStyle;
      probe.remove();
      return bs;
    });
    expect(emptyBorder).toBe('none'); // la clase legado .empty ya no existe en el CSS
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 4 · AJUSTES tab Primadas / Configurar (productos movidos) + tabbar fija
// ─────────────────────────────────────────────────────────────────────────────
test.describe('Ajustes: productos en Configurar + tabbar fija', () => {
  test('E1 — tab Primadas NO edita productos (solo asistentes)', async ({ page }) => {
    await appConPrimadaAbierta(page);
    expect(await page.locator('#screen .prodrow').count()).toBe(0);
    expect(await page.locator('[data-act="toggle-panel-productos"]').count()).toBe(0);
    expect(await page.locator('#screen .asis-fila').count()).toBeGreaterThan(0); // sí hay asistentes (lista viva)
  });

  test('E2 — Configurar: productos como filas-acordeón (clon Personas); costo/venta al expandir', async ({ page }) => {
    await abrirApp(page);
    await sembrarPersonas(page, [{ nombre: 'Ana', estado: 'ahorrador' }]);
    await crearPrimada(page, 'Ana');
    await abrirConfig(page);
    await expect(page.locator('.overlay')).toBeVisible();
    await page.click('.overlay [data-act="config-sub"][data-sub="productos"]');
    // Filas de producto = mismas clases que Personas (.prow + .acc-head). Colapsadas: sin inputs.
    expect(await page.locator('.overlay .prow').count()).toBeGreaterThan(0);
    expect(await page.locator('.overlay [data-ch="costo-producto"]').count()).toBe(0); // colapsado
    // Expandir la primera fila de producto → aparecen costo/venta (.fld + .ti).
    await page.locator('.overlay [data-act="toggle-cfg-prod"]').first().click();
    await expect(page.locator('.overlay [data-ch="costo-producto"]').first()).toBeVisible();
    await expect(page.locator('.overlay [data-ch="venta-producto"]').first()).toBeVisible();
  });

  test('E2b — Configurar: Asistentes = lista compacta; Productos = filas .prow (clon Personas)', async ({ page }) => {
    await abrirApp(page);
    await sembrarPersonas(page, [{ nombre: 'Ana', estado: 'ahorrador' }]);
    await crearPrimada(page, 'Ana');
    await abrirConfig(page);
    await page.click('.overlay [data-sub="asistentes"]'); await page.waitForTimeout(400);
    // Una lista de filas: la persona se abre un toque adentro; nada destructivo a la vista.
    expect(await page.locator('.overlay [data-act="config-persona"]').count()).toBeGreaterThan(0);
    expect(await page.locator('.overlay [data-act="remove-asistencia"]').count()).toBe(0);
    expect(await page.locator('.overlay [data-act="toggle-cfg-asis"]').count()).toBe(0);
    await page.click('.overlay .back-link'); await page.waitForTimeout(400);
    // Tab PRODUCTOS: filas .prow + .acc-head (clon de Personas).
    await page.click('.overlay [data-act="config-sub"][data-sub="productos"]');
    expect(await page.locator('.overlay .prow .acc-head').count()).toBeGreaterThan(0);
    expect(await page.locator('.overlay [data-act="toggle-cfg-prod"]').count()).toBeGreaterThan(0);
    await page.click('[data-act="close-overlay"]');
    // Personas: LISTA COMPACTA (.persona-fila) dentro del acordeón Ahorradores (colapsado por defecto).
    await abrirGear(page); await page.waitForTimeout(400); await page.click('[data-act="perfil-sec"][data-sec="personas"]'); await page.waitForTimeout(400);
    await abrirAjustesSec(page, 'per-ahorrador');
    expect(await page.locator('.overlay .persona-fila').count()).toBeGreaterThan(0);
  });

  test('E3 — el scroll del CONTENIDO (.app-scroll) no mueve la ventana (body fijo, sin tabbar)', async ({ page }) => {
    await appConPrimadaAbierta(page);
    const r = await page.evaluate(() => {
      const scroller = document.querySelector('.app-scroll');
      const spacer = document.createElement('div');     // forzar contenido alto en el scroller
      spacer.style.height = '3000px';
      scroller.appendChild(spacer);
      const bottom0 = Math.round(scroller.getBoundingClientRect().bottom);
      scroller.scrollTop = 600;                          // scrollea el contenedor interno, no el body
      const bottom1 = Math.round(scroller.getBoundingClientRect().bottom);
      const scrolled = scroller.scrollTop;
      const windowScrolled = window.scrollY;
      spacer.remove();
      return { bottom0, bottom1, scrolled, windowScrolled, innerHeight: window.innerHeight };
    });
    // El scroll vive SOLO en .app-scroll; el body no scrollea (overflow:hidden). Sin tab bar, el scroller
    // llega al borde inferior físico y se mantiene ahí aunque el contenido interno scrollee.
    expect(r.scrolled).toBeGreaterThan(0);    // el contenido interno SÍ scrollea
    expect(r.windowScrolled).toBe(0);         // el body/ventana NO scrollea
    expect(r.bottom0).toBe(r.innerHeight);    // tocaba el borde inferior...
    expect(r.bottom1).toBe(r.innerHeight);    // ...y sigue ahí tras scrollear el contenido
  });

  test('E4 — los <select> usan appearance:none + chevron (no flechas nativas)', async ({ page }) => {
    await appConPrimadaAbierta(page);
    // El único que queda en la app es el del anfitrión en "Igual que…" (.sel): se mira la clase misma.
    await page.evaluate(() => document.querySelector('#screen').insertAdjacentHTML('beforeend', '<select class="sel" id="sel-prueba"><option>Ana</option></select>'));
    const sel = page.locator('#sel-prueba');
    const css = await sel.evaluate(el => ({ ap: getComputedStyle(el).appearance, bg: getComputedStyle(el).backgroundImage }));
    expect(css.ap).toBe('none');
    expect(css.bg).toContain('svg'); // chevron-down como background data-URI
  });

  test('E4b — persona nueva: el estado se elige con botones, sin perder el nombre ni salirse', async ({ page }) => {
    await appConPrimadaAbierta(page);
    await abrirGear(page); await page.waitForTimeout(400); await page.click('[data-act="perfil-sec"][data-sec="personas"]'); await page.waitForTimeout(400);
    await page.click('.overlay [data-act="open-nueva-persona"]'); await page.fill('#np-nombre', 'Zoe');
    const inv = page.locator('.overlay [data-act="set-np-estado"][data-estado="invitado"]');
    expect((await inv.boundingBox()).height).toBeGreaterThanOrEqual(40);
    await inv.click(); await expect(inv).toHaveAttribute('aria-pressed', 'true'); await expect(page.locator('#np-nombre')).toHaveValue('Zoe');
    await page.click('.overlay [data-act="add-persona"]');
    expect(await page.evaluate(() => Store.select.personasOrdenadas().find(p => p.nombre === 'Zoe').estado)).toBe('invitado');
    await expect(page.locator('#np-nombre')).toHaveValue('');
    await expect(page.locator('.overlay [data-act="set-np-estado"][data-estado="ahorrador"]')).toHaveAttribute('aria-pressed', 'true');
  });

  test('E5 — agregar asistente desde la hoja del directorio', async ({ page }) => {
    await abrirApp(page);
    await sembrarPersonas(page, [{ nombre: 'Ana', estado: 'ahorrador' }, { nombre: 'Beto', estado: 'ahorrador' }]);
    await crearPrimada(page, 'Ana');               // solo Ana (principal) como asistente
    expect(await page.locator('#screen .asis').count()).toBe(1);
    await page.click('[data-act="open-add-asis"]'); // hoja simple
    await expect(page.locator('.overlay .addrow').first()).toBeVisible();
    await page.locator('.overlay [data-act="add-asistencia"]').first().click(); // un toque agrega
    expect(await page.locator('#screen .asis').count()).toBe(2);
  });

  test('E6 — quitar asistente desde Configurar (con confirmación)', async ({ page }) => {
    await appConPrimadaAbierta(page);              // Ana principal (1 asistente)
    // sumar al resto del directorio como asistentes para tener varios
    await page.evaluate(() => {
      const S = window.Store, st = S.select.state(), p = st.primadas[0];
      st.personas.forEach(per => { if (per.id !== p.organizadorPrincipalId) S.actions.addAsistencia(p.id, per.id); });
    });
    await abrirConfig(page);
    await page.click('.overlay [data-sub="asistentes"]'); await page.waitForTimeout(400);
    const rows = page.locator('.overlay [data-act="config-persona"]');
    const before = await rows.count();
    expect(before).toBeGreaterThan(1);
    await rows.last().click();                                      // la persona, un toque adentro
    await page.locator('.overlay [data-act="remove-asistencia"]').click();
    await page.waitForTimeout(400); await page.click('[data-act="pregunta-si"]');
    await expect(rows).toHaveCount(before - 1);
  });

  test('E6b — doble toque: el segundo no cae en el control que quedó debajo; repetir sobre el mismo sí cuenta', async ({ page }) => {
    await appConPrimadaAbierta(page);
    await page.evaluate(() => {
      const S = window.Store, p = S.select.activePrimada();
      for (let i = 0; i < 14; i++) S.actions.addAsistencia(p.id, S.actions.addPersona({ nombre: 'Prima ' + i, estado: 'ahorrador' }));
    });
    const estados = () => page.evaluate(() => window.Store.select.activePrimada().asistencias.map(a => a.estadoEnEseMomento).join());
    const antes = await estados();
    await abrirConfig(page);
    await page.waitForTimeout(400);                                // que termine de subir la hoja
    await page.click('.overlay [data-sub="asistentes"]'); await page.waitForTimeout(400);
    const n = await page.locator('.overlay [data-act="config-persona"]').count();
    let probadas = 0;
    for (let i = 0; i < n; i++) {
      const c = await page.locator('.overlay [data-act="config-persona"]').nth(i).boundingBox();
      if (!c || c.y + c.height > 830) continue;
      await page.mouse.click(c.x + 60, c.y + 20); await page.waitForTimeout(80); await page.mouse.click(c.x + 60, c.y + 20);
      probadas++;
      await page.waitForTimeout(360);
      const atras = page.locator('.overlay .back-link[data-sub="asistentes"]'); if (await atras.count()) await atras.click();
      await page.waitForTimeout(360);
    }
    expect(probadas).toBeGreaterThan(3);
    expect(await estados()).toBe(antes);
    // +1 +1 rápido sobre el MISMO producto cuenta dos veces.
    await page.click('[data-act="close-overlay"]'); await page.waitForTimeout(360);
    if (!await page.locator('[data-act="item-plus"]').count()) { await page.locator('[data-act="activar-asis"]').first().click(); await page.waitForTimeout(360); }
    const mas = await page.locator('[data-act="item-plus"]').first().boundingBox();
    const cuenta = () => page.evaluate(() => window.Store.select.activePrimada().consumos.length);
    const c0 = await cuenta();
    await page.mouse.click(mas.x + mas.width / 2, mas.y + mas.height / 2); await page.mouse.click(mas.x + mas.width / 2, mas.y + mas.height / 2);
    expect(await cuenta()).toBe(c0 + 2);
  });

  test('E7 — editar persona ENFOCADO (drill-in) en el tab Personas', async ({ page }) => {
    await abrirApp(page);
    await sembrarPersonas(page, [{ nombre: 'Ana', estado: 'ahorrador' }]);
    await abrirGear(page); await page.waitForTimeout(400); await page.click('[data-act="perfil-sec"][data-sec="personas"]'); await page.waitForTimeout(400);
    await abrirAjustesSec(page, 'per-ahorrador');                                     // expandir el acordeón
    await expect(page.locator('.overlay .persona-fila')).toBeVisible();              // lista compacta
    expect(await page.locator('.overlay [data-ch="rename-persona"]').count()).toBe(0); // lista: sin editor inline
    await page.waitForTimeout(360);
    await page.locator('.overlay [data-act="editar-persona"]').first().click();      // drill-in al detalle
    const inp = page.locator('.overlay [data-ch="rename-persona"]');
    await expect(inp).toBeVisible();
    await expect(page.locator('.overlay [data-act="cerrar-persona-edit"]')).toBeVisible();  // back "‹ Personas"
    await inp.fill('Anita');
    await inp.blur();                               // el rename se aplica en 'change' (al salir del campo)
    const nombre = await page.evaluate(() => window.Store.select.state().personas[0].nombre);
    expect(nombre).toBe('Anita');
  });

  test('E8 — el scroll del sheet se preserva al re-renderizar el MISMO overlay (no salta al tope)', async ({ page }) => {
    await abrirApp(page);
    // muchas personas → el .sheet del overlay scrollea
    await page.evaluate(() => {
      const A = window.Store.actions;
      for (let i = 1; i <= 20; i++) A.addPersona({ nombre: 'Persona ' + i, estado: i % 2 ? 'ahorrador' : 'invitado' });
    });
    await abrirGear(page); await page.waitForTimeout(400); await page.click('[data-act="perfil-sec"][data-sec="personas"]'); await page.waitForTimeout(400);
    await abrirAjustesSec(page, 'per-ahorrador');   // expandir ambos grupos → lista alta que scrollea
    await abrirAjustesSec(page, 'per-invitado');
    await page.evaluate(() => { document.querySelector('#overlay .sheet').scrollTop = 300; });
    const before = await page.evaluate(() => document.querySelector('#overlay .sheet').scrollTop);
    expect(before).toBeGreaterThan(0);
    // re-render del MISMO overlay (agregar persona vía acción → commit → render): el scroll NO debe saltar al tope
    await page.evaluate(() => window.Store.actions.addPersona({ nombre: 'ZZZ', estado: 'invitado' }));
    const after = await page.evaluate(() => document.querySelector('#overlay .sheet').scrollTop);
    expect(Math.abs(after - before)).toBeLessThan(5);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 5 · HOME (lista→detalle): hero + historial + entrar; nombre automático
// ─────────────────────────────────────────────────────────────────────────────
test.describe('Home lista→detalle + nombre automático', () => {
  test('F1 — vacío = invitación + "+" en la topbar; con ≥1 primada = hero en el home', async ({ page }) => {
    await abrirApp(page);
    // VACÍO (primer uso): invitación centrada; el "+" vive en la topbar (único punto), no inline.
    await expect(page.locator('#screen .primada-vacia')).toBeVisible();
    await expect(page.locator('#screen').getByText('Tu primera primada')).toBeVisible();
    expect(await page.locator('#screen [data-act="new-primada"]').count()).toBe(0);
    expect(await page.locator('#topbar [data-act="new-primada"]').count()).toBe(1);
    // Tras crear la primera y volver al home, aparece el hero de la activa.
    await sembrarPersonas(page, [{ nombre: 'Ana', estado: 'ahorrador' }]);
    await crearPrimada(page, 'Ana');
    await irHome(page);
    expect(await page.locator('#screen .hero-card').count()).toBe(1);
    await expect(page.locator('#screen .primada-vacia')).toHaveCount(0);
  });

  test('F2 — hero del home: "Primada de {organizador}" + mes; "+" en la topbar', async ({ page }) => {
    await abrirApp(page);
    await sembrarPersonas(page, [{ nombre: 'Ana', estado: 'ahorrador' }]);
    await crearPrimada(page, 'Ana');
    await irHome(page);
    const name = page.locator('#screen .hero-name').first();
    const mes = page.locator('#screen .hero-mes').first();
    await expect(name).toBeVisible();
    await expect(name).toContainText('Ana');              // el organizador identifica la primada
    await expect(name).toHaveText('Primada de Ana');      // dic 2026: el nombre solo parecía una persona
    await expect(mes).toBeVisible();                       // mes/año como guía secundaria
    // crear vive en la topbar del home → "+".
    await page.click('#topbar [data-act="new-primada"]');
    await expect(page.locator('.wz')).toBeVisible();
  });

  test('F3 — una tarjeta grande y las fichas; todas las primadas por año en su pantalla', async ({ page }) => {
    await abrirApp(page);
    await sembrarPersonas(page, [{ nombre: 'Ana', estado: 'ahorrador' }, { nombre: 'Beto', estado: 'invitado' }]);
    // tres primadas relativas a hoy: un mes que pasó, el actual (activa) y el que viene.
    const ids = await page.evaluate(() => {
      const S = window.Store, st = S.select.state();
      const ana = st.personas.find(p => p.nombre === 'Ana').id;
      const mes = n => { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() + n); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'); };
      const pas = S.actions.createPrimada({ principalId: ana, organizadores: [ana], mesContable: mes(-2) });
      const fut = S.actions.createPrimada({ principalId: ana, organizadores: [ana], mesContable: mes(1) });
      const act = S.actions.createPrimada({ principalId: ana, organizadores: [ana], mesContable: mes(0) });
      S.actions.seleccionarPrimada(act);
      return { pas, fut, act };
    });
    await irHome(page);
    await expect(page.locator('#screen .hero-card')).toHaveCount(1);
    await expect(page.locator('#screen .hist-fila')).toHaveCount(0);
    await irPrimadas(page);
    for (const id of [ids.pas, ids.fut, ids.act]) await expect(page.locator(`#screen .hist-fila[data-id="${id}"]`)).toHaveCount(1);
    // tocar la pasada → entra a su detalle y la activa
    await page.click(`#screen [data-act="entrar-primada"][data-id="${ids.pas}"]`);
    await expect(page.locator(SEL.volverHome)).toBeVisible();
    expect(await page.evaluate(() => window.Store.select.state().activePrimadaId)).toBe(ids.pas);
  });

  test('F4 — nombre automático "Primada N1 + N2" con dos organizadores (vía wizard)', async ({ page }) => {
    await abrirApp(page);
    await sembrarPersonas(page, [{ nombre: 'Ana López', estado: 'ahorrador' }, { nombre: 'Beto', estado: 'invitado' }]);
    await page.click('#topbar [data-act="new-primada"]');
    await page.waitForSelector('.wz');
    await page.locator('[data-act="wz-org"]', { hasText: 'Ana' }).click();
    await page.locator('[data-act="wz-org"]', { hasText: 'Beto' }).click();
    await page.waitForTimeout(360);
    await page.click('[data-act="wz-siguiente"]');   // 1→2
    await page.waitForTimeout(360);
    await page.click('[data-act="wz-siguiente"]');   // 2→3
    await page.waitForTimeout(360);
    await page.click('[data-act="wz-crear"]');
    await page.waitForSelector('.wz', { state: 'detached' });
    const nombre = await page.evaluate(() => window.Store.select.activePrimada().nombre);
    expect(nombre).toBe('Primada Ana + Beto');       // primer token de cada uno
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 6 · PAGO binario: "Pagar" → hoja con llave Bre-B → "Ya pagué" (no hay "Abonar")
// ─────────────────────────────────────────────────────────────────────────────
test.describe('Pagar (binario) + llave Bre-B', () => {
  test('G1 — NO existe "Abonar" en la app', async ({ page }) => {
    await abrirApp(page);
    await sembrarPersonas(page, [{ nombre: 'Ana', estado: 'ahorrador' }]);
    await crearPrimada(page, 'Ana');
    expect(await page.locator('[data-act="abonar"]').count()).toBe(0);
    expect(await page.locator('[data-act="remove-abono"]').count()).toBe(0);
  });

  test('G2 — Pagar muestra la llave del principal y "Ya pagué" marca pagado', async ({ page }) => {
    await abrirApp(page);
    await sembrarPersonas(page, [{ nombre: 'Ana', estado: 'ahorrador' }, { nombre: 'Beto', estado: 'invitado' }]);
    // Ana (futura principal) tiene su llave Bre-B ANTES de crear → queda en el snapshot pago.breB.
    await page.evaluate(() => {
      const S = window.Store, ana = S.select.state().personas.find(p => p.nombre === 'Ana');
      S.actions.setBreBPersona(ana.id, 'ana-bre-b-123');
    });
    await crearPrimada(page, 'Ana');
    // Beto entra como asistente y consume → debe.
    const betoId = await page.evaluate(() => {
      const S = window.Store, st = S.select.state(), p = st.primadas[0];
      const beto = st.personas.find(x => x.nombre === 'Beto');
      S.actions.addAsistencia(p.id, beto.id);
      S.actions.changeItem(p.id, beto.id, p.productos[0].id, 1);
      return beto.id;
    });
    await page.click(`#screen [data-act="activar-asis"][data-pid="${betoId}"]`);   // activar su fila (reveal con pago)
    await expect(page.locator(`[data-act="open-pagar"][data-pid="${betoId}"]`)).toBeVisible();
    await page.click(`[data-act="open-pagar"][data-pid="${betoId}"]`);
    // la hoja muestra la llave Bre-B del principal
    await expect(page.locator('.overlay .pagar-llave-val')).toContainText('ana-bre-b-123');
    await page.click(`.overlay [data-act="marcar-pagado"][data-pid="${betoId}"]`);  // la mira otro: círculo "Ya pagó", la hoja se queda
    await expect(page.locator('.overlay .cuenta-pay')).toHaveClass(/ on/); await page.waitForTimeout(400);
    await page.click('.overlay [data-act="close-overlay"]'); await expect(page.locator('.overlay')).toBeHidden();
    const r = await page.evaluate((id) => {
      const p = window.Store.select.state().primadas[0];
      const a = p.asistencias.find(x => x.personaId === id);
      return { pagado: a.pagado, saldo: window.Store.select.saldoDe(p, a) };
    }, betoId);
    expect(r.pagado).toBe(true);
    expect(r.saldo).toBe(0);
    // Beto era el ÚLTIMO deudor → acordeones simétricos: Asistentes se COLAPSA y el Balance se ABRE solo.
    await expect(page.locator('#screen .asis-list')).toHaveCount(0);                // Asistentes colapsado
    await expect(page.locator('.balance-panel')).toBeVisible();                     // Balance desplegado
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 7 · HOME "···": Reabrir / Eliminar una primada (Fase 4)
// ─────────────────────────────────────────────────────────────────────────────
test.describe('Reabrir y eliminar, desde adentro de la primada', () => {
  test('H1 — sin "···" en la lista: Reabrir en el Balance, Eliminar en Configurar › Nombre y fecha', async ({ page }) => {
    await abrirApp(page);
    await sembrarPersonas(page, [{ nombre: 'Ana', estado: 'ahorrador' }]);
    await crearPrimada(page, 'Ana');
    const id = await page.evaluate(() => window.Store.select.state().activePrimadaId);
    await page.evaluate((x) => window.Store.actions.cerrarPrimada(x), id);
    await irPrimadas(page);
    await expect(page.locator('.row-menu')).toHaveCount(0);
    await page.click(`.hist-fila[data-id="${id}"]`);
    await page.click(`[data-act="reabrir-primada"][data-id="${id}"]`);
    expect(await page.evaluate((x) => window.Store.select.state().primadas.find(p => p.id === x).estado, id)).toBe('abierta');
    await page.waitForTimeout(360);
    await page.click('[data-act="open-config-primada"]');
    await expect(page.locator('#overlay [data-act="borrar-primada"]')).toHaveCount(0);
    await page.click('#overlay [data-sub="nombre"]');
    await page.waitForTimeout(360);
    await page.click(`#overlay [data-act="borrar-primada"][data-id="${id}"]`);
    await page.waitForTimeout(400); await page.click('[data-act="pregunta-si"]');
    await expect(page.locator('#overlay')).toBeHidden();
    expect(await page.evaluate(() => [window.Store.select.state().primadas.length, window.Controller._ui.view])).toEqual([0, 'home']);
  });
});
