# DESIGN.md — Contrato normativo de diseño · La Primada

> Fuente de verdad **visual** de la app. Es a los cambios de CSS lo que `CLAUDE.md`
> es a la arquitectura. **Antes de cualquier cambio de CSS, leer este documento.**
>
> Mantenido a mano (no autogenerado). Cada decisión canónica nueva la aprueba el
> Product Owner (Juan) antes de implementarse.
>
> Identidad de La Primada: **dark teal**, **Instrument Sans**, una sola columna mobile
> (referencia 390px, sin breakpoints). Liviandad radical: **el espacio y la jerarquía
> tipográfica organizan, no las cajas.**

---

## 0 · Regla de uso (LEER PRIMERO)

> **El documento manda sobre el código. Si difieren, el código está mal.**
> Cualquier valor que no esté aquí (color, tamaño, peso, espaciado, radio) requiere
> **decisión explícita del Product Owner** antes de implementarse.

Corolarios:
- **Cero valores raw** fuera de tokens: todo color/espaciado/radio/altura va por `var(--…)`
  del `:root` de `index.html`. Un literal suelto (`padding:14px`, `#1a2c2a`, `gap:10px`)
  es un bug. Las excepciones existentes están en §5.
- No introducir colores/tamaños/pesos nuevos para datos ya tipados aquí (nombre, rol,
  monto, sección, estado). Una desviación es **excepción** y va a §5 con su razón, aprobada.
- Este documento describe el **canónico aprobado**, no el estado histórico del CSS. Hay
  **componentes duplicados de dos épocas** (caja pesada vs fila liviana); §2 declara cuál
  es el canónico y marca el otro como **LEGADO a eliminar**. Mientras una sección no exista
  aquí, **no es una decisión tomada**.
- **Menos es más — no repetir entre niveles.** Si un dato ya está disponible **un nivel abajo**
  (acordeón, lista, desglose), **no se repite arriba** como conteo ni resumen. El elemento de arriba
  (héroe, cabecera) comunica el **número/dato clave**; el detalle (quiénes, cuánto cada uno) **vive
  dentro**. Aplica también entre piezas del mismo bloque: el microcopy y el teaser **no repiten** un
  dato ya visible en el héroe (ver §2.11.1.a).

---

## 1 · Tokens del sistema

Valores resueltos, extraídos de `:root` en `index.html`. **Son la única fuente de valores.**

### Color — superficies
| Token | Valor | Rol |
|---|---|---|
| `--paper` | `#0d1716` | Fondo profundo (lienzo de la app) |
| `--paper-2` | `#13201f` | Superficie de tarjeta / paneles / inputs activos |
| `--paper-3` | `#1a2c2a` | Superficie elevada (chips de estado, indicadores) |

### Color — texto
| Token | Valor | Rol |
|---|---|---|
| `--ink` | `#e2eeec` | **Primario** — nombres, montos, títulos |
| `--ink-soft` | `#8aa3a0` | **Secundario / terciario** — rol, meta, etiquetas, sección |

### Color — líneas
| Token | Valor | Uso |
|---|---|---|
| `--line` | `#25403d` | Borde de **controles** (input `.ti`, select `.sel`, chip, botón borde). **No** para separar filas/secciones |
| `--line-soft` | línea tenue | **LEGADO.** Antes separaba filas; **ya no se usa como divisor** (ver regla de abajo) |

> **REGLA — CERO líneas divisorias (decisión del PO).** La app **no** lleva separadores de filas ni de secciones:
> la separación es por **AIRE** (espacio/padding), nunca por hairline. Tampoco en los docks de Balance y
> Estadísticas (dic 2026). Los bordes de **controles** (inputs/selects) no son divisores. (Las menciones a "separación por línea tenue"
> en §2 son históricas — el canónico es **sin línea**.)

### Color — acento y semántica de estado
| Token | Valor | Rol |
|---|---|---|
| `--accent` (alias `--red`) | `#2DD4BF` | **Acento** — botón primario, foco, activo, ganancia |
| `--accent-ink` | `#0d1716` | Texto **sobre** el acento (nunca blanco) |
| `--red-deep` | `#14b8a6` | Teal de énfasis (hover, monto de ganancia) |
| `--pos` (alias `--green`) | `#4DD9A0` | **Pagó / éxito puntual** — texto (check de pago, toast saldado) |
| `--pos-bg` | `#103028` | Pagó / positivo — fondo |
| `--amber` | `#e0b341` | **Pendiente / en proceso** — por cobrar, los que deben, abierta sin actividad, incompleta, "Próximamente" |
| `--alert` | `#F08C8C` | **Destructivo / error** — botón borrar, error de sync. **NO** para deuda (eso es ámbar) |
| `--alert-bg` | `#3a1818` | Destructivo / error — fondo |

#### Semántica de estado — escalera de 4 registros (✅ CANÓNICO)

**Regla:** cada color de estado es **un registro emocional, no una decoración**. Antes de pintar un dato,
ubicá en cuál de los cuatro cae. No mezclar registros (el error histórico: la deuda saltaba entre ámbar y
salmón). El **copy** debe coincidir con el registro del color (ver "Voz y tono", §7).

| Registro | Token | Significado | Lo usa | Tono del copy |
|---|---|---|---|---|
| **Resuelto / definitivo** | `--accent` (teal) | cerrado, primario, valor logrado | Ganancia, "Entregado", activo, principal, acción primaria, el **✓** de quien pagó | afirmativo, en pasado/presente |
| **Éxito puntual** | `--pos` (verde) | confirmación de una acción que acaba de salir bien | check de pago, toast "✓ saldado" | celebratorio, breve |
| **Pendiente / en proceso** | `--amber` (ámbar) | algo abierto que **falta resolver** — **normal y esperado**, NI error NI urgencia | **Por cobrar** (héroe), **abierta sin actividad**, **incompleta / "Próximamente"** (`.badge.warn`) | **neutral y prospectivo** ("Por cobrar", "Falta principal") — **nunca** alarmista |
| **Destructivo / error** | `--alert` (salmón) | acción irreversible o fallo real — **STOP** | Borrar (`.mini.danger`, `.danger-sub`), (el aviso de señal NO: es ámbar, `.sync-linea`) | de advertencia, confirmación explícita |

**Por qué la deuda es ÁMBAR y no salmón** (decisión ratificada): cobrar es un **proceso normal en curso**, no un
error ni una emergencia. Pintar "los que deben" en salmón leería como alarma/culpa; en ámbar lee como
"pendiente de cerrar", coherente con el héroe **"Por cobrar"**. El salmón se **reserva** para lo que el usuario
no puede deshacer (borrar) o lo que está roto (sync). El `--alert` **no** colorea montos de deuda.

> ⚠️ **Anti-patrón (corregido):** existía un `.owe{color:var(--alert)}` (saldo deudor en salmón) que quedó como
> **CSS muerto** al mover la deuda a ámbar — eliminado. Si vuelve a hacer falta un "número de deuda", el TOTAL va en ámbar; los montos por persona, en tinta (§2.11.1.a).

### Espaciado (escala fija) — REGLA: ceñido al contenido
**Principio (global, no negociable):** la app es **compacta y minimalista**. Márgenes, paddings y
gaps van **ceñidos al contenido**, sin aire de más. Todo espaciado sale de un **token** (cero px
sueltos de margin/padding/gap). El **alto de los controles** lo dan los tokens `--tap-*` (ver
"Alturas"), compactos (44/36). **Default de separación entre secciones = `--space-4` (20px).**
`--space-5/6` (28/40) son la **excepción**: solo para **aire deliberado** (estado vacío, login hero),
nunca como ritmo normal. **Regla de las hojas (27 dic 2026):** del título al primer renglón, `--space-4`; si ese renglón trae alto
de toque (44/52), se le resta con margen negativo. El link del pie arranca en el mismo borde que la lista, sin raya. Un alto reservado nunca deja hueco: se reparte
(`.cal-dias`) o se iguala al paso vecino (productos y calendario miden lo mismo). Cualquier control nuevo hereda esto por los tokens — no inventar valores.
| Token | Valor | Uso |
|---|---|---|
| `--space-1` | 4px | gap mínimo (ícono↔texto, dot↔palabra) |
| `--space-2` | 8px | gap corto entre elementos contiguos |
| `--space-3` | 12px | gap medio / padding de fila |
| `--space-4` | 20px | padding de tarjeta · **separación entre secciones (default)** |
| `--space-5` | 28px | **excepción**: aire deliberado (login, padding inferior de sheet) |
| `--space-6` | 40px | **excepción**: hero / estado vacío grande. **No** como ritmo normal |
| `--space-safe` | 86px | padding inferior del contenido (reserva de espacio; legado de la tabbar, hoy sin tab bar) |

### Tipografía — pesos (Instrument Sans, única familia)
| Peso | Valor | Uso |
|---|---|---|
| Regular | 400 | **secundario** (rol, meta, cover, unidad) — peso base |
| Medium | 500 | énfasis suave (poco usado) |
| Bold | 700 | **primario** (nombre, monto, título), botones |
| Display | 800 | wordmark, títulos de sheet/wizard |

**Escala única (27 dic 2026).** Una cosa del mismo tipo se ve igual en todas las pantallas. Solo se cargan 400, 500 y 700 (600 y 800 se dibujaban
como 700): no usar otros.
| Qué | Tamaño y peso |
|---|---|
| Cifra principal: pantalla / hoja | 48 · 700 / 40 · 700 (la única mayor es la rifa, 64) |
| Título de pantalla / de hoja, año | 28 · 700 / 22 · 700 |
| **Nombre en una lista** (persona, primada, producto, opción) | **16 · 500** |
| Valor a la derecha de una fila | 16 · 500 si es lo que se debe o se ganó; 16 · 400 `--ink-soft` si solo informa |
| Rótulo de sección o de cifra | 14 · 700 `--ink-soft` |
| Texto secundario (piso) | 14 · 400 `--ink-soft` |
| Botón grande / chico / enlace | 15 · 700 / 14 · 700 / 14 · 700 |
| Opción para elegir (ronda, ya los vendimos) | 14 · 500 |
Excepciones: `.rc` (recap), `.informe-*` (imagen), burbuja de la ronda y nombres bajo los números de la rifa (12). **Textos:** "cada uno" y "en promedio" (sin
abreviar), mes de tres letras ("12 sep"), "Te enviamos", "×N" sin punto antes, y la llave en la misma letra que el resto, sin 🔑.
Donde otra sección de este documento diga 13px, vale esta tabla.

Stack canónico: `font-family:"Instrument Sans",system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;`
Carga: Google Fonts vía `<link>` (`wght@400;500;700`). Una sola familia para todo; la
jerarquía se logra con **peso y tamaño**, nunca cambiando de fuente.

### Radios
| Token | Valor | Uso |
|---|---|---|
| `--radius-sm` | 8px | chips, badges, abonos |
| `--radius-md` | 12px | inputs, botones |
| `--radius-lg` | 20px | tarjeta genuina |
| `--radius-xl` | 28px | sheet / wizard / toast |

### Alturas mínimas de toque (PASADA DE COMPACTACIÓN)
**Regla:** los controles van **ceñidos a su contenido** — minimalista, sin aire vertical de más.
Los valores se compactaron (un input de fecha en 52px+12px de padding ocupaba demasiado). Pisos
tappables respetados: **44px** primario/input, **36px** secundario.
| Token | Valor | Elemento |
|---|---|---|
| `--tap-btn` | **46px** (antes 52) | botón primario |
| `--tap-sec` | **36px** (antes 40) | botón secundario / chip / ícono tocable |
| `--tap-row` | **48px** (antes 56) | fila de lista (cabecera de acordeón) |
| `--tap-input` | **44px** (antes 52) | input |
| `.ti` padding | `var(--space-2) var(--space-3)` (8/12, antes 12/12) | menos aire vertical en inputs |

### Layout
| Token | Valor | Uso |
|---|---|---|
| `--content-max` | 480px | ancho máximo del contenido (`.wrap`, `.sheet`), centrado |

Sin breakpoints desktop. Safe areas iOS: `viewport-fit=cover` + `env(safe-area-inset-*)`
con piso `max(env(...),20px)` (detalle en §6).

---

## 2 · Componentes canónicos

Cada componente se describe por su **clase + propiedades exactas**. Donde hay duplicado
histórico, se marca **✅ CANÓNICO** o **❌ LEGADO (eliminar)**.

> 🧭 **NAVEGACIÓN VIGENTE — IA LISTA→DETALLE (estilo Tricount).** La app es **home (lista) ↔ detalle (primada)** con
> `ui.view`, **sin tab bar**, topbar dinámica y back stack (`pushState`). **§2.8.1** (Perfil + configurar),
> **§2.11** (HOME) y **§2.11.1** (Balance panel) describen esta IA. Los **componentes** (fila de asistente §2.1,
> Lista viva §2.1.2, inputs §2.3, botones §2.4, sheets §2.5, colores §1) **no cambiaron** — solo cambió el contenedor.
> Donde abajo se nombren `tabbar` / `selector` / `gear de 4 tabs` en pasado, son **referencias históricas** ya
> eliminadas. Contrato de dominio/arquitectura: `CLAUDE.md` › **Navegación (DECIDIDA) — LISTA→DETALLE**.

### 2.1 · Fila de asistente — **el componente crítico** (✅ CANÓNICO)

Muestra una persona en la lista de una primada. Es el corazón de la Lista viva del detalle y fija el
lenguaje de **todas** las filas de la app (directorio, deudores, productos).

**Principio:** **sin caja con borde.** Separación entre filas por **línea tenue**
(`rgba(255,255,255,.06)`) o por **espacio** — nunca un recuadro. El peso visual baja al mínimo;
el dato manda, no el contenedor.

**Anatomía (cabecera del acordeón, estado cerrado):**

| Elemento | Valor canónico |
|---|---|
| **Contenedor de fila** | `display:flex; align-items:center; gap:var(--space-3); min-height:var(--tap-row)`. **Sin** `background`, **sin** `border` de caja, **sin** `border-radius` de tarjeta. Separación con la siguiente fila vía `border-bottom:1px solid rgba(255,255,255,.06)` (o sólo espacio) |
| **Caret** (`.acc-caret`) | `chevron-down`, `color:var(--ink-soft)`; cerrado `rotate(-90deg)`, abierto `rotate(0)`; transición .18s; ícono 18px |
| **Identidad** (`.acc-id`) | `flex:1; min-width:0; display:flex; align-items:center; gap:var(--space-2); flex-wrap:wrap` |
| · **Nombre** | **primario**: `color:var(--ink); font-weight:700; font-size:15px` |
| · **Rol** (Ahorrador / Invitado) | **etiqueta tenue en texto**, junto al nombre: `color:var(--ink-soft); font-weight:400; font-size:12px`. **NO** badge con borde |
| · **Anfitrión** | **la palabra "Anfitrión"** como etiqueta tenue (`--ink-soft`, 400), sin punto (28 dic 2026). **NO** badge rojo, **NO** borde en la fila |
| **Cifra-resumen** (`.acc-amt`) | total a la derecha: número **primario** `color:var(--ink); font-weight:700; font-size:14px`. Unidad/etiqueta pequeña (`i`, `font-size:11px; color:var(--ink-soft)`) |
| · **Debe** | el saldo se marca con **el color en el NÚMERO**: `color:var(--alert)`. **Nunca** borde rojo en la fila ni fondo |

**Cuerpo (`.acc-body`, sólo si abierto):** controles de consumo, cover, abonos. Entra con
`accIn` (~.18s). Su contenido sigue los componentes de §2.3–§2.6. Los divisores internos del
cuerpo usan **espacio o línea tenue**, no `dashed`.

**Markers — resumen de la regla:**
- Rol → **palabra tenue** (no badge).
- Principal → **dot teal + palabra** (no badge, no borde de fila).
- Debe → **color en el número** (no borde, no fondo).

> **Dos variantes de fila** (mismo lenguaje, distinta interacción): el **acordeón** (`.acc-head` + caret +
> `.acc-body`) lo usan el **Directorio** (§2.9) y **Configurar › Productos** (§2.8). La **Lista viva** del detalle usa la
> **Lista viva** (§2.1.2) — sin caret, sin `.acc-body`.

### 2.1.2 · Tab Consumos — LISTA VIVA (Modelo 3) (✅ CANÓNICO)

**Por qué.** Apuntar un consumo es la acción **más frecuente** durante una primada (fiesta, gente llegando).
El acordeón costaba 3-4 taps (abrir → "+ Consumo" → chip → "+"). La lista viva lo baja a **2 taps la primera vez,
1 las siguientes** — sin sacar de contexto al resto de la lista.

**Interacción:** cada asistente es una **fila siempre visible** (nombre + total), **sin caret**. Tap en la fila =
**activar** (`activar-asis`, `ui.activaPid`, **UNA sola activa**; tap otra colapsa la anterior). Al activarse, sus
productos aparecen **inline** como chips + el bloque de **pago** debajo.

| Elemento | Canónico |
|---|---|
| **Fila** (`.asis-fila`) | flex, `min-height:var(--tap-row)`, **sin caret** ni fondo, alineada al margen; tap = `activar-asis` |
| **Identidad** (`.asis-fila-id`) | igual que §2.1 (nombre primario, rol tenue, dot+palabra del principal). **SALDADA**: nombre y monto atenuados (`--ink-soft`/400) + ✓ teal (`.asis-check`) |
| **Total** (`.acc-amt`) | a la derecha, siempre visible; se actualiza EN VIVO al apuntar |
| **Reveal** (`.asis-reveal`) | solo en la activa: chips (arriba, apuntar = frecuente) + pago (footer, saldar = menos frecuente). Entra con `accIn` |
| **Fila de producto** (`.chip.has`) | **Sin recuadro** (PM, dic 2026), 48px, columnas FIJAS `[emoji nombre \| − \| ×N +]`: el nombre (`.chip-plus`) y el bloque `×N +` (`.chip-add`, `+` teal al borde derecho) suman **+1**; el `−` (`.chip-minus`, 44px) resta. Todos `item-plus`/`item-minus` |
| **ORDEN ESTABLE** (sep 2026) | Se dibuja **una fila por CADA producto del catálogo, SIEMPRE, en orden de catálogo**. Ya **no** hay dos grupos (consumidos / disponibles) ni chip "disponible" suelto: al saltar de grupo, el producto **se movía bajo el dedo** y el punto recién tocado pasaba a ser el `+1` de otro (error medido de $64.000 en un triple toque). ⚠️ **Nunca reordenar ni agrupar esta lista.** |
| **Fila en CERO** (`.chip.has.cero`) | Mismas columnas que una con N —**0→1 no mueve ni un píxel**— pero atenuada: nombre `--ink-soft`/400, **precio** en vez de `×N`. El `−` es invisible y **su hueco no suma**: si sumara, el segundo toque caería en el `−` recién aparecido y desharía el primero |
| **Lo consumido se lee por TINTA** | Nombre `--ink`/700 y `×N` 17px/700 en `--ink`; el teal queda en el `+` |
| **Confirmación al apuntar** | Destello corto (`flashNum`, `transform` + color hacia `--accent`) sobre el `×N` y sobre el total de la persona. Respeta `prefers-reduced-motion`. |
| **Cerrada** | la misma fila sin controles (`.chip.has.ro`, `×N` al borde derecho); el pago SIGUE activo (INVARIANTE #4) pero **se marca desde el Balance** |
| **Qué lleva** (`.asis-sub`, `subFila`; dic 2026) | Bajo el nombre, lo consumido (`🍺 ×2`), un solo renglón y en orden del catálogo; si no cabe, `+N`. "Ahorrador" solo se dice cuando no ha pedido nada; Invitado y Anfitrión, siempre |

**Orden:** por mayor consumo (`asistenciasPorConsumo`, DESC). **Decisión:** se **acepta el re-orden en vivo** — al
+1 la persona puede subir de posición (sin congelar). Rol/cover/quitar siguen siendo **Configuración** (§2.8), no viven aquí.

#### 2.1.2.b · Nombre pegado arriba y letra más grande (✅ CANÓNICO · 26 dic 2026)
Con la ficha abierta, la fila del nombre se queda arriba: fondo `--paper`, sin línea ni sombra; debajo, 12px en los que los productos se desvanecen.
En el Perfil, **"Letra más grande"** agranda la pantalla entera 1,2 veces: mismas proporciones, sin tamaños nuevos. De lado, vuelve a la normal.

### 2.1.L · Caja de asistente pesada (❌ LEGADO — eliminar)

Implementación actual a reemplazar por 2.1:

| Clase | Estado |
|---|---|
| `.asis` | `background:var(--paper-2); border:2px solid var(--line); border-radius:var(--radius-lg)` → **eliminar la caja**; volver fila liviana |
| `.asis.is-principal` | `border-color:var(--red)` → **eliminar**; principal = dot + palabra |
| `.asis.debe` | `border-color:var(--alert)` → **eliminar** (además **muerto**: `view.js` nunca lo aplica) |
| `badge('principal','red')` en `.acc-id` | badge rojo con borde → **reemplazar** por dot + "Principal" |
| `badge(estado,'good')` en `.acc-id` | badge con borde → **reemplazar** por etiqueta de rol tenue |
| `.asis-foot` | `border-top:1px dashed var(--line)` → **espacio o línea tenue sólida** |

> La fila liviana **`.pitem`** (directorio de personas: `background:transparent; border:none`)
> ya es el modelo correcto. `.asis` debe **converger a ese lenguaje**.

### 2.2 · Sección (✅ CANÓNICO)

Título de sección + acción en la misma línea, separada del resto por **espacio**, nunca por borde.

| Clase | Propiedades canónicas |
|---|---|
| `.sec-head` | `display:flex; align-items:center; justify-content:space-between; gap:var(--space-3); margin-bottom:var(--space-3)` |
| `.h2` (título) | **título pequeño, uno solo en toda la app** (27 dic 2026): `font-size:14px; font-weight:600; letter-spacing:0; color:var(--ink-soft)`, sin mayúsculas. Lo comparten `.home-sub`, `.grp-titulo`, `.pf-s`, `.sub`, `.fld` y `.prodrow-f`: una sola regla al final del CSS |
| `.add-link` (acción texto) | `color:var(--accent); font-weight:700; font-size:14px; background:transparent; border:none; min-height:var(--tap-sec)` + ícono `plus-circle` |
| `.icon-btn` (acción ícono) | `width/height:var(--tap-sec); background:transparent; border:none; color:var(--ink-soft)`; hover → `--accent` |
| Separación entre secciones | **`--space-5`** (margin). **Nunca** `border-bottom` ni `dashed` |

**❌ LEGADO:** `.sub` (`border-top:1px dashed var(--line)`) como separador de sub-bloque →
reemplazar por espacio.

### 2.3 · Input / campo (✅ CANÓNICO)

El input **sí** lleva borde: es la affordance del control, no una caja decorativa. El borde es
**`1px solid var(--line)`** (fino — la liviandad pesa: marca el campo sin convertirlo en caja gruesa).

| Clase | Propiedades canónicas |
|---|---|
| `.ti` (texto) | `font-size:14px; min-height:var(--tap-input)` (44px, compacto); `padding:var(--space-2) var(--space-3)` (8/12, poco aire vertical); `border:1px solid var(--line); border-radius:var(--radius-md); background:var(--paper); color:var(--ink); width:100%` |
| `.ti:focus` | `border-color:var(--accent)` (foco = acento) |
| `.ti.name` | variante título: `font-weight:700; font-size:18px` |
| `.ti[type=date]` / `.ti[type=month]` | **`appearance:none; text-align:left`** — en iOS el control nativo rendea más alto que el `min-height` y centrado (parece un botón grande); esto lo ciñe al alto del `.ti` y lo alinea como campo. El picker nativo sigue abriéndose al tocar |
| `.sel` (select) | igual al `.ti` (`border:1px`) + chevron-down de Lucide (`appearance:none` + background data-URI), una sola flecha como el caret de fila |
| `input` de número y de mes | sin flechitas ni ícono de calendario del navegador (dic 2026); el mes usa el mismo chevron de `.sel` |
| `.fld` (etiqueta de campo) | el título pequeño de §2.2 + gap al control. **Secciones de una hoja separadas por aire, no por divisores** |
| `.stepper` / `.step` (±) · `.mini` (botón chico) | borde **`1px solid var(--line)`** (afinado de 2px → 1px en la pasada de liviandad) |
| **Quitar inline** (`.xmini` + `trash-2`) | **ícono discreto sin caja**, `color:var(--alert)` (destructivo), toque mínimo 36×36 al crear una primada. **No** un botón con borde/caja roja |

### 2.4 · Botones — tres roles (✅ CANÓNICO)

**Un solo botón primario sólido por pantalla.** Todo lo demás es secundario o destructivo.

| Rol | Clase | Propiedades canónicas |
|---|---|---|
| **Primario** (sólido teal, único/pantalla) | `.btn` | `background:var(--accent); color:var(--accent-ink); min-height:var(--tap-btn); border:none; border-radius:var(--radius-md); font-weight:700; width:100%`. Hover → `--red-deep` |
| **Secundario** (texto o borde sutil) | `.btn.ghost` · `.mini` · `.add-link` · `.icon-btn` | `.btn.ghost`: `background:var(--paper-2); border:2px solid var(--line); color:var(--ink)`. `.mini`: chico, `border:2px solid var(--line)`. `.add-link`/`.icon-btn`: texto/ícono sin caja |
| **Salida de una hoja** ("Cancelar", "Ahora no", "Enviar sin llave") | `.btn-txt` | Texto suave centrado, 44px de toque, sin caja: cada hoja tiene UN solo botón. En el asistente no hay "Cancelar" ni "Atrás" abajo: están la X y la flecha del título |
| **Ahorrador o invitado** | `estadoChips(acción, valor, pid)` | Dos botones como los de nombres (`.wz-gente`), el elegido en teal. Es la única forma de elegirlo: persona, alta, asistente nuevo y Configurar |
| **Destructivo** (rojo, escondido + confirmación) | `.mini.danger` · `.xmini` | `color:var(--alert)`; ícono `trash-2`. **Siempre** tras confirmación, en la hoja de la app (`preguntaSheet`: pregunta 22·700, una línea 14 suave, botón con la acción en `.btn.ghost.peligro` y "Cancelar" en `.btn-txt`); nunca `confirm()`. No es nunca el botón primario de la pantalla |

### 2.5 · Overlay / sheet (✅ CANÓNICO)

Pantallas secundarias (Personas, Perfil, wizard) entran como sheet desde abajo.

| Clase | Propiedades canónicas |
|---|---|
| `.overlay` | `position:fixed; inset:0; background:rgba(0,0,0,.55); z-index:1100; display:flex; justify-content:center; align-items:flex-end` (bottom-sheet) |
| `.sheet` | `background:var(--paper); width:100%; max-width:var(--content-max); max-height:92vh; overflow:auto; border-radius:var(--radius-xl); border:2px solid var(--line); padding-bottom:calc(var(--space-5) + max(env(safe-area-inset-bottom),20px))` |
| `.sheet.full` | `min-height:0` — **se AJUSTA AL CONTENIDO** (bottom-sheet que abraza su alto). **No** se fuerza a llenar la pantalla; si el contenido supera `max-height:92vh`, scrollea adentro. Una hoja corta (p. ej. el selector con pocas primadas) queda pegada abajo, ocupando solo lo necesario |
| `.sheet-head` | título (`.sheet-title`, 800/22px) + cerrar (`x`); `margin-bottom:var(--space-5)` |

### 2.5.1 · Movimiento (✅ CANÓNICO · 27 dic 2026)
Una sola curva, `cubic-bezier(.32,.72,0,1)`. Pantallas de lado en 300 ms (la de abajo se corre 24 %); hojas de abajo hacia arriba en 280 y de vuelta en 220. Bajan con el dedo desde el título o con la hoja arriba del todo:
cierran a los 110px o con un gesto rápido, y con algo sin guardar se resisten. Nada se mueve al apuntar ni al redibujar. Con "reducir movimiento", sin animación.

**Encabezado del detalle:** los nombres y debajo el día ("Sábado 19 de diciembre", 14px `--ink-soft`), nunca repetido con la tarjeta del día.
**Cifras grandes:** números proporcionales; las columnas de montos siguen con `tabular-nums`.

### 2.6 · Estado vacío (✅ CANÓNICO)

| Clase | Propiedades canónicas |
|---|---|
| `.empty-soft` | **sin caja**: `text-align:center; color:var(--ink-soft); font-size:14px; padding:var(--space-5) var(--space-3)`. Variante `.big` con más aire. Texto: `Sin <cosa>` |

**❌ LEGADO:** `.empty` (`border:2px dashed var(--line); border-radius:var(--radius-lg)`) →
reemplazar por `.empty-soft`.

### 2.7 · Estado (abierta / cerrada) (✅ CANÓNICO)

Estado de una primada = **punto de color** (`.dot`) + texto (`.estado-tag`).
**No** un badge con borde. Abierta → `--pos`; cerrada → `--ink-soft`. Mismo patrón en el
detalle (`.prm-meta`) y en el historial (`.estado-tag`).

### 2.8 · Configurar el evento activo = UNA LISTA de filas (✅ CANÓNICO · dic 2026)

Se abre tocando el **nombre** de la primada en la topbar del detalle (`open-config-primada` → `configPrimadaSheet`).
> *(Reemplaza las pestañas Asistentes | Productos, la `[✕]` y el "Hacer anfitrión" repetidos en cada fila: 15 acciones
> destructivas a la vista y a un toque de distancia. Se eliminaron `config-tab`, `.asis-compact`, `.cfg-seg`,
> `.cfg-hist`, `.cfg-aviso`, `.hacer-prin`.)*

**Regla: la primera pantalla INFORMA; se cambia un toque adentro.** Nada destructivo en la lista.
- `configLista`: filas `.cfg-fila` (`config-sub`): **Nombre y fecha · Anfitrión · Productos** · **Cover** (solo mes
  pasado) · **Asistentes**, cada una en UN renglón: qué es a la izquierda, su valor a la derecha en `--ink-soft` (28 dic 2026; sin subtextos). Producto abierto: los campos SON la fila, sin cabecera que los repita. Cinco líneas: los nombres NO van acá (27 dic 2026).
- `configAsistentes`: **Ahorradores** e **Invitados** con `Cover $X` una vez por grupo y un botón por persona (`.wz-gente`, `config-persona`; cerrada, texto);
  solo la excepción lleva marca (`Anfitrión`, `sin cover`). "Atrás" desde una persona, Agregar o Exonerar vuelve a esta lista.
- **Volver va en el título** (27 dic 2026): `.back-link` es solo la flecha, 44px, a la izquierda del título de la hoja (`volverBtn`); nunca un renglón propio. Igual en Perfil.
- **Productos:** la flecha a la derecha, como toda lista. Los campos de uno nuevo salen con "Otro producto" o al tocar uno ya vendido (`ui.prodNuevo`).
- **Pagar** sigue el orden de "Tu cuenta": monto, llave, "Ya pagué" y debajo el detalle. **Reparto:** quienes reciben van seguidos, separados por comas. **Por cobrar:** si todos deben de la misma primada, la fecha va una vez al lado del total (`.cobrar-nota`).
- Adentro, UNA tarea: `configNombre` (nombre, mes, día) · `configAnfitrion` (elegir; vuelve sola a la
  lista) · Productos · `configCover` · `configPersona` (estado en esta primada + quitar). El **anfitrión no se quita**:
  primero se elige otro, y la pantalla lo dice.
- Al pie de Asistentes: `+ Agregar asistente` · `+ Exonerar cover`. **Cerrada**: el anfitrión es una fila sin toque y las personas, texto.

**PRODUCTOS — CLON del componente de Personas (§2.9), SIN cambios.** Las filas de producto usan EXACTAMENTE
las mismas clases que la fila de Personas — mismo componente acordeón.

| Clase (compartida con Personas §2.9) | Uso en Productos |
|---|---|
| `.prow-list` / `.prow` | contenedor + fila acordeón (sin caja; separación por línea tenue `border-bottom`) |
| `.acc-head` + `.acc-caret` + `.acc-id-stack` (`.acc-id` + `.acc-sub`) | cabecera colapsada: emoji+nombre · `Venta $X · margen $Y` (tenue) |
| `.acc-body` | al expandir: Costo/Venta (`.grid2`+`.fld`+`.ti`) + Quitar (`.mini.danger`) |
| `.prow-foot` / `.prow-new` | alta de producto nuevo, igual que "Agregar persona" |
| toggle | `data-act="toggle-cfg-prod"` (mismo patrón que `toggle-persona`) |

**❌ ELIMINADAS** (el acordeón de asistente de Configurar ya no existe): `toggle-cfg-asis`, `asistenteConfigRow`,
`coverLinea`, `rolSelect` (el `select.sel` de rol desapareció). La lógica de precios y de cover **no** cambia;
solo **dónde** se editan (rol → creación; exoneración → Agregar; identidad → creación).

### 2.8.1 · Perfil (home) + configurar del detalle (✅ CANÓNICO, 26 dic 2026)

> *(El gear de 4 tabs `overlaySheet` — Primada | Calendario | Personas | Ajustes, context-aware `#gearBtn` — se
> ELIMINÓ con la IA list→detalle. Su config se repartió en dos lugares según el alcance.)*

**Config del EVENTO activo = el nombre en la topbar del detalle** → `configPrimadaSheet` (§2.8). Nada global.

**PERFIL = tus iniciales en el home** (`ajustesSheet`). Cabecera: círculo de 56px con las iniciales (`.pf-cir`), nombre a 22px y correo a 14px. Debajo, una fila de 52px por cosa
(`.pf-f`, 16px): etiqueta a la izquierda; a la derecha el valor con `›` si abre algo, o un interruptor (`.pf-sw`, 48×28, `role="switch"`) si se prende y se apaga. **Nunca un botón con texto
del tipo "Activados · Apagar".** Subtítulo "La Primada" (`.pf-s`) con Personas y Cover, solo para quien puede editarlos. "Cerrar sesión" en teal; al pie, a 13px y atenuado, Privacidad y Borrar
mi cuenta. Lo que tiene detalle (Llave, Personas, Cover) ocupa la hoja con "‹ Perfil" arriba. Sin líneas divisorias. Las iniciales del botón van a 15px en teal; sin nombre elegido, una silueta.

**Reabrir / Eliminar una primada** ya no viven en un calendario: Reabrir está al pie del Balance y Eliminar en Configurar › Nombre y fecha
(`rowMenuBtn` → `primadaMenuSheet`, §2.11) — Reabrir (si cerrada) / Eliminar (confirmación).

### 2.9 · Directorio Personas — LISTA COMPACTA + editar ENFOCADO (✅ CANÓNICO)

**Por qué.** El directorio puede ser largo; un muro de acordeones inline (editar fila por fila) se hace tedioso.
Patrón **lista → detalle**: la lista queda escaneable y editar es un drill-in de UNA persona (no inputs por fila).

| Estado | Anatomía |
|---|---|
| **Lista** (`.persona-list` + `.persona-fila`) | agrupada por estado (`.grp-head` = "Ahorradores"/"Invitados" + conteo, igual que la lista compacta de Asistentes §2.8). Cada fila = una línea: `<b>nombre</b>` + nº de primadas (`.persona-fila-meta`, tenue) + chevron de drill-in (`chevron-right`). Tap = `editar-persona`. Sin caja, sin editor inline |
| **Detalle enfocado** (`personaEditView`) | back **`‹ Personas`** (`.back-link`, `cerrar-persona-edit`) + campos: Nombre (`.ti`, `rename-persona`), Estado (`estadoChips`, `set-estado-persona`), Bre-B (`.ti`, `breb-persona`), y nº de primadas. Conserva TODO lo ajustable; solo cambia la presentación |
| **Alta** | al pie de la lista, botón **`+ Agregar persona`** (`.add-link`) que despliega un form inline (`.prow-new`) |

> El acordeón inline anterior (`.prow` + `.acc-head` en Personas) se **ELIMINÓ**. Las clases `.prow`/`.acc-*`
> siguen vivas en **Configurar › Productos** (§2.8), no en Personas.

### 2.10 · Hoja "Agregar asistente" (✅ CANÓNICO)

Acción **simple**: el **"+ Agregar asistente"** (pie de Configurar › Asistentes) abre un sheet (overlay `add-asis`)
con el directorio; **un toque agrega** (`add-asistencia`, cobra el cover de su grupo) y la hoja queda abierta para
sumar varios. **Agregar es UN solo gesto** — la cortesía NO se decide aquí.

| Clase | Propiedades canónicas |
|---|---|
| `.addrow` | fila tappable: `min-height:var(--tap-row)`; identidad (`.acc-id`: nombre + rol tenue) a la izquierda, `+` de acento (`.addrow-plus`) a la derecha; separación por línea tenue. Sin caja |
| pie | enlace **"¿Falta alguien? Agregar en Personas"** (`.link-inline`) → overlay Personas. **"Nueva persona" NO vive aquí** |

> **Cortesía (exonerar cover) = "+ Exonerar cover"** (pie de Configurar › Asistentes, junto a "+ Agregar"):
> abre `exonerarSheet` con los asistentes que **pagan** cover, en los botones de nombres (`.wz-gente`); marcado = no paga.
> En la lista de Configurar, **solo el exonerado** sale en la línea "Sin cover: X" (muestra la excepción, no la regla).
> Ya NO se decide al agregar (era confuso) ni hay toggle por fila.

### 2.11 · HOME — lista de primadas (pantalla de inicio) (✅ CANÓNICO)

> *(Reemplaza al selector-overlay de la IA anterior: `.selrow`/`.prm-selector`/`selectorSheet` se ELIMINARON.)*

La app **arranca en el HOME** (`ui.view='home'`): la lista de primadas ES la pantalla de inicio, no un overlay.

**Topbar del home:** marca **Primadapp** + acciones `[+ Nueva primada] [tus iniciales]`. El **"+"**
(`new-primada`) es el **ÚNICO punto de creación** → wizard. Las **iniciales** abren el Perfil (§2.8.1).

**Nombres:** `primadaDe(p)` → **"Primada de Sofía"** / "Primada de Ana y Beto" cuando el nombre son personas del directorio
(un "Sofía" suelto parecía una persona). **De título** (tarjeta grande y Configurar) va sin "Primada de" si nombra a varios (`comoTitulo`, 28 dic 2026). **Solo cuando va sola**: en una lista de primadas (la pantalla Primadas, la cuenta con varias) el
encabezado ya lo dice → `enLista(p)`, "Sofía"; y cada deudor dice la fecha (`19 nov`), no el nombre de la primada. Un nombre propio ("Año nuevo") se respeta.

**Regla (dic 2026):** el inicio se había llenado de renglones porque cada mejora sumaba uno. Ahora es **saludo + UNA tarjeta grande + fichas**,
y cabe en una pantalla. ⚠️ **Lo nuevo no suma un renglón:** o es un momento de la tarjeta, o reemplaza una ficha, o vive un toque adentro.

**Saludo** (`.ini-hola`, 22px): "Hola, X" y a la derecha "✓ Al día ›" (botón de 44px: abre lo que ya pagaste). Si hay fiesta y además deuda de antes: "Debés $X ›" en ámbar (`.yo-debe`).

**La tarjeta grande** (`momentoCard`, `.mom`, alto mínimo 236px): muestra lo primero que aplique (`Store.select.momento`):
1. **vivo**: "● Hoy", nombre, "Lo tuyo: 🍺 ×3" (más de 3 productos → los 2 mayores y `+N`), **Apuntar** + total. 2. **debes**: "Tu cuenta", monto a 48px
en ámbar, **Pagar**. 3. **teDeben**: monto, **Ver quiénes** (y **Poner mi llave** si falta). 4. **recap**: fondo ámbar con la P de puntos; ya visto, sigue ahí y cede solo a 5 y a una próxima con día.
5. **entrega**: "Falta entregar al Tesorero" (solo de la última). 6. **proxima**: con día, **Voy / No voy** (al responder los botones no cambian de sitio ni de ancho).
7. **ultima**. El día de la **rifa** y el siguiente, ella va después de 1. Toda la tarjeta se toca (`.hero-card::after`); los botones van encima.

**Impar:** la última ocupa el ancho en UN renglón (`.ficha.ancha`, 64px): título y aclaración a la izquierda, cifra a la derecha.
**Fichas** (`.ficha`, 2×2, mínimo 118px): título, UN dato a 25px y una aclaración. Primadas · La rifa (si hay) · Tus ganancias
(solo quien entró a un reparto) · Por cobrar. Si quedan impares, la última ocupa el renglón.
En Primadas lo grande es **de quién es la próxima** (sin próxima, o si ya es la tarjeta: cuántas hay, "Ver todas"); al entrar rifa, La próxima y Todas las primadas se volvieron una.
Lo grande va (`.ficha-n`, 19px; 16 en 320; un solo tamaño para todos, nunca se corta) y abajo la fecha:
"Enero, sin día" · "23 ene · ¿Vas?", en un renglón (Juan, 22 dic 2026: con el mes en grande la ficha decía "Enero", "Febrero"… y nada más). Lo que dice la tarjeta no se repite.

**La rifa:** ficha con el número propio en acento (`.ficha-r`, 34px); sin número, la fecha; después, quién ganó. Su día y el siguiente ocupa la tarjeta grande (número a 88px,
`.rifa-mi`; resultado a 64px con las dos cifras que cuentan en acento, `.rifa-salio`) y su ficha no se repite. Hoja `rifaSheet`: rejilla de 4 columnas sin título; el propio NO se repite ahí (ya está en grande), salvo que haya ganado; el ganador relleno.
Bajo la fecha, "Acumulado: $X" en el mismo tono; bajo la rejilla, una línea: qué hay que tener ahorrado, o qué le falta a quien mira. Sin ganador no se resalta a nadie.

**Por cobrar** (hoja `cobrarSheet`): total a 40px y una fila por persona con el **mismo círculo del Balance** (`.cobrar-pay`, 48px); el nombre (con `›`) abre su
cuenta y al cerrarla se vuelve a la lista. Con deuda en varias primadas, un renglón por primada (`.cobrar-parte`). Quien pagó se atenúa con ✓ hasta cerrar la hoja.
A quien organizó: "Te deben" arriba, "De otras primadas" debajo, `.falta-llave` y `.cobrar-entrega` (debajo de la lista, para no correrla).

**Primadas** (`ui.view='primadas'`, `primadasBody`; una primada, un renglón: nombre, fecha chica al lado y cifra; la que viene sin día dice su mes a la derecha): "‹ Inicio", título, y un bloque por año (el más nuevo arriba): "Recap ›" (cuando ya se puede ver; queda ahí para siempre) y "Estadísticas ›" de ese año, ganancia del
año (la misma cifra de Estadísticas: solo cerradas; dice cuál falta cerrar solo si ya pagaron todos: con deuda lo dice su renglón), y las filas: nombre / día · personas, y a la derecha la ganancia y "faltan $X".

**Cada correo es una persona:** "¿Quién sos?" se pregunta una sola vez, al entrar, y se confirma con el nombre. No hay "Cambiar" en ninguna parte.

La fila de Primadas no lleva "···" (27 dic 2026): todas las cifras terminan en el mismo borde. Ganancia en `--ink`; el color queda para "¿Vas?" (acento) y "faltan" (ámbar).

**Estado vacío** (0 primadas): "Tu primera primada" + texto que orienta al **"+"** de la topbar.

> **Ciclo de vida (`abierta → cerrada`, sin `programada`):** una primada se crea **abierta**. No hay estado intermedio.

> **Nombre automático (decisión de producto):** al crear, `Store.select.nombreSugerido` arma **"Primada {N1 + N2 + …}"**
> con el **primer token** del nombre de **TODOS** los organizadores (recortado a 40). **Editable** en Configurar
> (campo Nombre, `renombrarPrimada`). Aplica a primadas nuevas; las viejas conservan su nombre.

### 2.11.1 · Balance como PANEL inferior del detalle (✅ CANÓNICO)

> *(Reemplaza al seg-nav Consumos|Balance de la IA anterior: `.cara-switch` / `ui.cara` / `set-cara` se ELIMINARON.)*

En el **detalle**, el Balance ya no es una cara conmutada: es un **PANEL** debajo de la **Lista viva** (Consumos),
en el **mismo scroll**, **subordinado** a operar. Un chip **"Balance ▲/▼"** (`.balance-toggle`, `toggle-balance-panel`,
`ui.balanceOpen`) lo despliega/colapsa; el panel (`.balance-panel`) aparece debajo. Patrón Tricount: separar "ver" de
"operar" sin sacar al usuario del contexto de la primada.

| Elemento | Canónico |
|---|---|
| `.balance-dock` | contenedor al pie de la Lista viva, separado por AIRE (sin línea) |
| `.balance-toggle` / `.asis-toggle` | título 18px/700 a la izquierda + flecha a la derecha (› plegado / ⌄ desplegado) |
| acción | `data-act="toggle-balance-panel"` — **navegación, NO escritura** (un viewer sin sesión despliega y VE el Balance) |

**Default por ESTADO** (`balanceAbierto`, `ui.balanceOpen=null` = derivar): **abierta → colapsado** (Consumos es lo
que importa); **cerrada → desplegado** (su documento final). Se resetea (`resetBalancePanel`) al entrar / cerrar /
reabrir. El **cálculo no cambia**: es el mismo `reparto` + `informe` (state-aware). La identidad (nombre/fecha) la da
la topbar del detalle → el panel **no repite cabecera**.

#### 2.11.1.a · El panel BALANCE — el COBRO primero (✅ CANÓNICO · dic 2026)

> *(Antes abría con la Ganancia, el reparto y la composición; para marcar el primer pago había que bajar una pantalla entera y el
> panel medía ~3.400px. Se invirtió: al Balance se entra a cobrar.)* Una card `.bal-cuerpo`, en este orden:

0. **UNA CIFRA MANDA** (PM, dic 2026): el titular va a **48px/700** y es lo ÚNICO en ámbar. En las filas, quien debe va en `--ink`/500 con aro
   vacío `--ink-soft`; quien pagó, atenuado con ✓ teal. Lo mismo en Asistentes, "Tu cuenta" y "Por cobrar" del inicio.
0. **Subtexto y entrega (`.bal-aviso`, 13px `--ink-soft`):** "Avisó que pagó · 20 dic" bajo el nombre. Con todo cobrado, la fila
   `.bal-entrega` ("Entregar al Tesorero $X" + círculo) ocupa el alto que ya reservaba el titular: la lista no se mueve.
1. **TITULAR** `.bal-hero`: "Por cobrar" + `.bal-amount.por-cobrar` (ámbar) con "5 de 15 ya pagaron" a la derecha, en el mismo renglón; sin deuda,
   `.bal-cobro-ok` "Todo cobrado" (teal).
2. **Enviar cuenta** (`.cobro-cta`): dentro del panel cuando está abierto, bajo el chip cuando está plegado. Siempre UNO.
3. **Llave Bre-B** (`.bal-breb`), en un renglón con su ícono de copiar, visible solo con deuda y llave cargada; sin deuda su alto queda reservado (`.hueco`) para que la
   lista no suba al marcar el último pago.
4. **Una fila por persona** (`.bal-lista > .bal-persona > .bal-linea`): nombre + monto (`toggle-recibo` abre SU recibo
   `.bal-desglose`) y, a la derecha, el check de pago (`toggle-pagado`; el anfitrión reserva la columna vacía). Son **dos blancos
   distintos**: mirar nunca marca un pago. Orden por total descendente, **estable**.
5. **Ganancia y reparto** (`.bal-gan`, `toggle-ganancia`): una línea plegada, solo con el total en teal. Al abrir:
   Cover · Margen · Reembolso · Sobrante (cifras suaves: manda la ganancia) y "Reciben $X cada uno" sobre los nombres (28 dic 2026). Se abre sola únicamente en la **cerrada sin deuda**: ahí el cobro terminó y toca repartir.

**Primada terminada** (`View.terminada`: cerrada y cobrada; 28 dic 2026, `cuentaCierre`): reemplaza a "Asistentes" y "Balance". Primero LA CUENTA DE QUIEN ORGANIZÓ: "Entregale al Tesorero" y la cifra
a 48px en teal (`.bal-amount.entregado`); debajo **Te pagaron − Entregás = Te queda** (el resultado en `--ink`/700) y una línea chica que lo explica ("Pusiste $X en productos y consumiste $Y"). "Ya entregué" es el botón
lleno; el acta queda de contorno. Quien no organizó lo lee en tercera persona y sin botón. Entregado, el botón se vuelve un ✓ junto al título. **Quien fue y no organizó** ve lo suyo con la misma forma: "Te tocan" y la cifra a 48px, debajo Ganancia, Entre ahorradores y Tu consumo; sin botón lleno. Para los admins, "Cuenta de {Anfitrión}" es una línea más.
Al final, tres líneas de un renglón: **Pagos**, **Reparto** ("$X cada uno") y **Asistentes**.
Si el Balance se abrió con deuda, la lista se queda como estaba hasta volver a entrar (`ui.balOrden.cobrando`); en el celular de quien organizó, el último pago sube esa misma cuenta en una hoja (`cierreSheet`, "Todos pagaron").

Se ancla el scroll al marcar un pago (`View.anclarNodo`) y, si la fila no pudo quedar quieta, los toques de pago se
descartan 300 ms. Las identidades del modelo no cambian: solo cambió qué se muestra primero.

### 2.11.2 · Apuntar una ronda (✅ CANÓNICO · dic 2026)

En la fiesta, botón lleno pegado abajo (`.ronda-fija`, sticky con degradado; tapa el aire de `.app-scroll` para que no asome la lista) y descansa al final de ella; después, link sobre la lista de asistentes (`open-ronda` → `rondaSheet`): **varios productos, cada uno para los suyos**. Se toca un producto y a su gente, otro
y a la suya. Lo elegido va en una marca SOBRE el botón (`.ronda-m`: `×2` en el producto, sus emojis en la persona): el botón no crece y nada se corre. Productos y gente van en una rejilla de dos columnas iguales, con "pagó" a la derecha; un nombre largo baja de renglón. Nada viene marcado; el botón fijo al
pie dice exactamente lo que va a pasar ("Apuntar 5 Club Colombia") y está apagado hasta tener ambos. La ficha por persona no cambia.
Los productos van en el orden del catálogo. Los `:hover` de chips viven bajo `@media(hover:hover)`: en táctil el
hover se queda pegado y un chip sin marcar parecía marcado.
Arriba, si ya hubo una en esa primada, **"Otra igual"** (`.ronda-otra`: `.btn.ghost` con los nombres debajo) marca lo mismo sin apuntarlo.

**Lo último** (`open-ultimo` → `ultimoSheet`, a la derecha de "Asistentes" en la fiesta y del renglón de la ronda después; con la cuenta cerrada no sale: no hay nada que deshacer): cada consumo en UN renglón de 48px: nombre y emoji (único por primada; sin emoji, el nombre del producto), la hora a la derecha y "por vos" si lo apuntaste vos (el admin ve debajo quién fue), y la flecha de deshacer (`undo-2`, teal, 22px, toque de 44) en su La hora va sin "p. m." (28 dic 2026); solo en la mañana dice "a. m.".
fila. La lista queda fija mientras se ve: lo deshecho se tacha y ofrece "Rehacer"; lo que llega de otro celular se ofrece arriba ("Ver 2 nuevos").

### 2.11.3 · La próxima y Tus ganancias (✅ CANÓNICO · dic 2026)
**Cuándo y dónde** (`.cita`): el día y la hora a 17px/700, la dirección debajo a 15px `--ink-soft`, y "Cómo llegar" / "Agendar" como enlaces con ícono (`.add-link`), sin caja (sin haber entrado, "Entrá para ver la dirección" y "Agendar" comparten renglón si caben): el botón fuerte es "Voy". Va una sola vez:
la pregunta "¿vas?" no repite el día. El mismo día, "Hoy" y la hora van en el subtítulo y la dirección en UNA línea (`.cita-hoy`, `--tap-input`) que se recorta con "…"; sin dirección no hay renglón. El mapa recibe la dirección completa.
- **Pregunta:** `.yo-card` con dos botones iguales de ancho ("Voy" primario, "No voy" secundario). Respondida, se pliega a UNA línea con la
  opción contraria a la derecha. Grupos con `.grp-head`; la gente sin responder va como texto corrido, no como filas. Sin montos.
- **Tus ganancias:** una ficha del inicio. En la hoja la única cifra grande es el total; cada primada, un renglón (nombre, fecha chica al lado, cifra) y la abierta dice "Al cerrar". Con el correo confirmado, cuatro renglones (Inversiones, Primadas ›, Rifa y calendarios, Préstamos) y, aparte, "Ganancia de todos"; las primadas se abren ahí mismo.
- **Tu ahorro** (quien ahorra, con el correo confirmado): ficha con lo que tiene y "Ganaste $X". En la hoja, el total grande en teal y debajo la suma en renglones: Traías de 2025 · Ahorraste en 2026 › · Ganaste en 2026 › · Retiraste −$X (solo si hubo). Un mes vacío dice "Sin ahorro".
- **Por cobrar** sin deudas no sale en el inicio (30 dic 2026); si la hoja quedó abierta, dice "Todo cobrado" una sola vez. Una ficha impar al final ocupa las dos columnas.

### 2.12 · Pago BINARIO — "Pagar" + hoja con la llave Bre-B (✅ CANÓNICO)

**No hay "Abonar" ni pagos parciales.** Cada asistencia está `pagado` o no. El que paga **se autosirve**.
- **En la ficha del asistente** (operación, `.acc-body`, `pagarLink`): si no pagó → **"Pagar ›"** a la derecha del renglón de "+ Producto nuevo" (`.ficha-pie`)
  (`open-pagar`); si pagó → `.pay.paid` = **"✓ Pagado"** (`.pay-state`, `--pos`) + **"Deshacer"** (`set-no-pagado`).
  El **principal** no muestra pago (auto-saldado). Activo aún con la cuenta **cerrada** (INVARIANTE #4).
- **Hoja "Pagar a {Principal}"** (overlay `pagar`, `pagarSheet`, ajustada al contenido):
  | Elemento | Canónico |
  |---|---|
  | `.pagar-amount` | monto que debe, **800/34px** (lo primero que se ve) |
  | `.pagar-to` | "Llave Bre-B" (a quién ya lo dice el título) |
  | `.pagar-llave` | la **llave Bre-B** del principal (`pago.breB`, fallback a la vigente), 22·700, sin caja; en la cuenta de otro va en un renglón (`.una`): "Bre-B de Caro @llave", 14·700. El monto y la llave llevan cada uno su ícono `.copiar` (22px teal, toque de 44, con `aria-label`); nunca un botón "Copiar" |
  | `.btn` "Ya pagué" | `marcar-pagado` → marca `pagado`, cierra la hoja, toast. Si la mira otro: círculo "Ya pagó" (`.cuenta-pay`) debajo del detalle, que se queda y se deshace |

> **Sin comprobante en la app** (decisión de producto): el comprobante se comparte por fuera (ej. WhatsApp).
> La llave Bre-B es el dato para **recibir** (no sensible, visible para todos). QR queda para una fase
> futura (el QR oficial de Bre-B usa un payload estándar que no se puede generar solo desde la llave).

### 2.12.1 · Feedback del pago — confirmación visible + progreso legible (✅ CANÓNICO)

> **Principio.** *Las acciones exitosas merecen confirmación visible; el progreso acumulado debe ser legible
> sin contar ausencias — en la app y en los documentos que genera.* El pago es el momento de mayor valor
> emocional: cuando alguien salda, el saldo **no debe desaparecer en silencio**. Quien cobra necesita saber que
> quedó bien, y leer cuánto se avanzó **sin tener que notar quién falta**.

Cuatro señales, todas **presentación pura** (los cálculos no cambian; `saldoDe`, `deudores`, `informePrincipal` intactos):

| Señal | Dónde | Canónico |
|---|---|---|
| **Toast positivo** | al marcar `pagado` que deja saldo 0 | `View.toast('✓ {Nombre} saldado', 'ok')` → `.toast.ok` (`--pos-bg`/`--pos`, tono celebratorio, tokens existentes) |
| **Check en la tarjeta** | cara Consumos, `asistenciaCard` | persona con `saldoDe === 0 && total > 0` lleva `.asis-check` (ícono `check`, teal) junto al `<b>` del nombre. Discreto; la tarjeta sigue completa. Saldo>0 no cambia |
| **Lista de cobro completa** | Recaudo (Balance), acorde "Debe" | **nadie desaparece**: PENDIENTES (`saldo>0`) arriba con monto que falta en **ámbar** (`.kv b.pend`); SALDADAS (terceros `pagado`, `saldo 0`) al **final**, `.kv.saldada` = check teal + nombre **gris** (`--ink-soft`) + **el monto que pagó** (su total) en **teal** (`.kv b.pagado`, `--accent` = saldado, NO ámbar). El **valor nunca desaparece**: se lee cuánto debe / cuánto aportó cada quien. Jerarquía pendiente→saldado |
| **Check en el PNG** | `informeTemplateHTML` | pendientes (saldo>0) primero; saldadas (saldo 0) al **final** con `✓` (`.informe-check`, teal) delante del nombre. El total sigue teal. El documento refleja el estado COMPLETO del cobro |

> **ESTRUCTURA DEL INFORME COMPARTIDO — v18 (dic 2026).** Retícula única (ver el comentario `INFORME —
> RETÍCULA` en `index.html`): 940px, márgenes 88, dos columnas de 362 + medianil 40. Texto al borde izquierdo de
> columna; cifras de lista al borde derecho; cifras héroe a la izquierda bajo su etiqueta. Paneles con margen −32
> (el contenido queda en la retícula). Espacios ×8 (secciones 48, internos 24, etiqueta→cifra 12, filas 48+16).
> Tipografía 56/44/32/25/22. Íconos Lucide 22 (24 en cabeceras de grupo) a 10px, color del texto que acompañan.
> Sin divisores salvo la raya vertical del panel superior (pseudo-elemento). Copy: Falta por pagar · Pagale a X ·
> Bre-B · Cada uno recibe · Total recogido · Reembolso anfitrión · Queda en el fondo · Ganancia al Tesorero · Corte.
> ⚠️ html2canvas: `tabular-nums` en cifras grandes abría un hueco ("$1 78.000") → solo en los montos de fila.

- El check usa el mismo criterio en app y PNG: `saldoDe === 0 && total > 0` (incluye al **principal**, auto-saldado).
- La lista del Recaudo **excluye al principal** (`personaId !== prinId`): es la palanca de "quién debe / quién pagó" de **terceros**.

### 2.13 · Input de producto — emoji + nombre (✅ CANÓNICO)

**Una sola anatomía** para capturar un producto, **idéntica** en *Configurar › Productos* (el alta) y en el
*Wizard Paso 2*. La produce el helper `prodIdInput()` (`view.js`); nunca se maquetan estos dos inputs sueltos.

- **Estructura:** `.prod-id` = fila flex con **caja de emoji CHICA y fija** (`.ti.emoji`, `flex:0 0 52px`,
  centrada, 20px) + **campo de nombre DOMINANTE** (`.ti.prod-name`, `flex:1`). El nombre manda; el emoji es un
  acento. Tocar el emoji enfoca el campo → el teclado del sistema permite elegir/cambiar emoji.
- **SIEMPRE hay emoji (PM, dic 2026):** es la identidad del producto en los consumos y en el informe. Al teclear el **nombre** se
  sugiere con `Store.select.emojiPara` ← `js/emojis.js` (reglas en su cabecera): lo que la familia eligió antes → el propio de la
  marca → un relevo si está ocupado (cervezas: 🟡 🟠 🟤 🔵…). Tolera errores ("kosteñita"). `data-auto`: `'1'` = se sigue sugiriendo;
  `'0'` = **puesto a mano** (en el wizard, `prod.emojiManual`). Borrar el campo lo devuelve a sugerido. El Store completa lo que llegue vacío.
- **Nombre bien escrito (dic 2026):** `.nom-prop`, link de 44px bajo el nombre; aparece al escribir, no al salir del campo (movería lo que se va a tocar).
- **Ya los vendimos (dic 2026):** `.ya-chip`, dos columnas parejas, 44px, fondo `--paper-2` sin borde; encendido en `--accent`. Van ARRIBA del formulario (6; 8 en el asistente) y no se corren al tocarlos (en Configurar y en la ficha, el primer toque abre los campos). El rótulo solo va en Configurar: en las otras dos el título ya pregunta.
- **Elegir entre nombres o productos es siempre el mismo botón (27 dic 2026):** sin borde, `--paper-2`, `--radius-md`, y lleno de acento al elegirlo: Nueva primada, Anfitrión (`.wz-gente`),
  Ya los vendimos (`.ya-chip`) y Apuntar una ronda. Las ayudas de una hoja caben en un renglón. En la primada que viene, quienes van se leen seguidos (`.vas-nombres.van`, 14 en `--ink`), como los de "Sin responder"; "Ahorrador" no se dice: solo "(anfitrión)" e "(invitado)", en suave.
- **Crear primada (27 dic 2026):** la pregunta de cada paso es el título de la hoja; gente en columnas parejas (`.wz-gente`, mínimo 96px, sin borde, como `.ya-chip`); "Igual que {anterior}" es una fila de 48px con flecha, sin subtexto; el mes se lee una vez ("Febrero 2027 sin día" / "sábado 20");
  cada producto, una línea (`.wz-prod`: 48px, nombre 16·500, venta a la derecha; "Cada uno deja" solo al abrirla, el aviso de que no deja ganancia siempre a la vista), con un solo producto abierto a la vez. **Calendario** (`.cal`): días de 44px, el elegido
  en círculo `--accent`, hoy en letra `--accent`, el día en palabras bajo el título.
- **Precio de la última vez (dic 2026):** junto con el emoji se llenan costo y venta (`Store.select.precioAnterior`) y sale `.prod-prev`:
  en el alta "Precio de la última vez · 19 nov"; en el asistente, igual, dentro del producto abierto. Nunca pisa un precio puesto a mano (`precioManual`). Tocar un precio lo selecciona.
- **Sin re-render:** la autosugerencia escribe **directo** el `value` del emoji hermano (listener `input` del
  controller) — **no** dispara render (no pierde foco), igual de seguro que `commitQuiet`. `wzSync`/`add-producto`
  leen ese `value` del DOM al confirmar.
- **Costo/venta debajo** (`.prod-new-bot` / `.wz-prodrow-bot`): etiqueta apilada `.prodrow-f` + `.ti.num`,
  separación por **aire** (sin cajas anidadas; el Paso 3 es el referente de ligereza). En la hoja "Producto nuevo" los dos campos reparten todo el ancho (`.ancho`).

---

**Un botón lleno pide algo; uno con borde solo ofrece (28 dic 2026).** "Compartir acta" (`.cobro-cta.acta`) va con borde: ya pagaron todos y manda la
ganancia. "Enviar cuenta de cobro" sigue lleno. Ahorrador/Invitado (`.estado-chips`) lleva el texto centrado; una ficha sin plata dice "Nada", no "$0".

## 3 · Jerarquía tipográfica por roles

Toda string de dato cae en un rol con **color + peso + tamaño fijos**. La jerarquía la
sostienen el peso/tamaño/aire, no las cajas.

| Rol | Color | Peso | Tamaño | Dónde |
|---|---|---|---|---|
| **Primario** | `--ink` (#e2eeec) | 700 | 15px fila · 22px título primada · 14px monto | nombre de persona, monto/total, nombre de primada |
| **Secundario** | `--ink-soft` (#8aa3a0) | 400 | **14px** (piso) | rol (Ahorrador/Invitado), meta (fecha, mes), cover, unidad del monto |
| **Terciario** (sección) | `--ink-soft` | 600 | 14px, sin mayúsculas ni espaciado | título pequeño (Asistentes, Productos) |
| **Display** | `--ink` | 800 | 22–40px | wordmark, `.sheet-title` |

Roles **semánticos** (sobreescriben el color, no el peso/tamaño):
- **Debe / saldo pendiente** → `--alert`, en el **número** (`.owe`). Nunca borde/fondo de fila.
- **Pagó / positivo** → `--pos` (check de abono, "Pagó").
- **Ganancia / acento** → `--accent` / `--red-deep` (montos de ganancia, foco, activo).

Reglas universales:
- **Primario** siempre `--ink` / 700.
- **Secundario** siempre `--ink-soft` / 400, peso **declarado explícito** (no heredar el del browser).
- **Texto sobre el acento** → `--accent-ink` (nunca blanco).

---

## 4 · Capitalización por rol

La capitalización se decide por **ROL del texto**, no por capricho. Cuatro categorías:

| Categoría | Regla | Cuándo | Ejemplos |
|---|---|---|---|
| **Title Case** | Cada Palabra | nombres propios y términos del glosario, tabs, nombres de persona/primada | Balance · Primadas · Fondo · Principal · Cover · Tesorero · Primada Juan |
| **Sentence case** | Solo la primera | acciones/botones, estados vacíos, toasts, confirmaciones, hints | Crear primada · Agregar · Sin asistentes · Primada creada · ¿Borrar la primada? |
| **minúscula** | todo minúscula | fragmentos que se concatenan en una oración | · del principal · sin principal |

Reglas de borde:
- **Etiqueta de rol del asistente** (Ahorrador / Invitado / Principal) → **Title Case**, una
  palabra. Render como **etiqueta tenue en texto** (§2.1), la string conserva su capitalización.
- **Títulos de sección** van en Sentence case, en la string y en pantalla.
- **Glosario** (§7) → siempre el mismo término, en Title Case cuando es nombre propio del dominio.
- **Nombres de PRODUCTO → Title Case obligatorio (regla enforced en datos).** El usuario teclea como sea;
  `Util.titleCase` normaliza al guardar ("club colombia" → **"Club Colombia"**, "postre vainilla" → **"Postre
  Vainilla"**). Conectores en minúscula salvo si abren ("Rollo de Canela"). Se aplica en `normProducts` (alta /
  wizard / carga, idempotente) y en `setIdProducto` (renombrar); el input refleja el nombre normalizado al confirmar.
- **Sin emoji** en texto de estado: el estado se comunica con color/dot, no con 🟢/🔒.

---

## 5 · Excepciones documentadas

Desviaciones **intencionales** del canónico, con razón. Aprobadas por el PO.

| Componente | Desviación | Razón |
|---|---|---|
| `rgba(255,255,255,.06)` (separador de filas) | valor raw, aún sin token | Línea tenue de separación de listas. **Pendiente de tokenizar** (`--line-soft`) cuando se aplique 2.1 — aprobar nombre con el PO |
| `.chip` (picker "+ Agregar") | `border:2px solid var(--line)` | Es un **control interactivo** (chip-picker de productos), no una caja decorativa. El borde es la affordance, como en inputs |
| `.ti` / `.sel` / `.step` | `border:2px solid var(--line)` | Inputs y steppers: el borde es affordance de control, permitido (§2.3) |
| ~~`.tabbar` / `.tab.active`~~ | **ELIMINADO** (IA list→detalle): ya no hay tab bar inferior. El alto de la app sigue anclado por `.app{height:100vh}` con `.app-scroll` como único hijo flex. Ver "App shell y scroll — fix del cold-start" |
| `.toast` opacidad/blur raw | sombras y alphas a negro | Componentes flotantes (toast); profundidad sobre oscuro |
| `.informe-*` — **ESCALA PROPIA en px** (940px de ancho, tipografía ~2,5× la de la app) | no usa `--space-*` ni la escala tipográfica de §2 | **No es una pantalla, es un RASTER de ancho fijo.** La escala de la app está construida para 390px; el informe se rasteriza a 940px y se mira **ajustado al ancho** en un chat. Lo que decide su legibilidad es la **fracción del ancho** que ocupa el texto, no el tamaño absoluto → sus medidas son propias y se expresan en px. *(Ya era así antes de sep 2026: el componente nunca usó los tokens de espaciado.)* **Por qué 940:** a 380px la relación era **4,5:1** y el teléfono ajustaba la imagen **por ALTO** (se veía a 166pt en una pantalla de 390pt → había que hacer zoom y la vista previa recortaba la cabecera). **Por debajo de ~2,1:1 el ajuste pasa a ser por ANCHO.** Medido hoy: 15 personas **1,59:1** · 22 personas **1,66:1** · 30 personas y 20 productos **2,15:1** (caso extremo, justo en el borde: la natillera real ronda 12-15). ⚠️ **Cualquier cambio que suba la relación por encima de ~2,1:1 rompe la legibilidad del documento.** Dos trampas verificadas con el rasterizador real (html2canvas 1.4.1), no con el DOM: **(1)** los hijos flex de la banda necesitan `min-width:0` — sin él, como `.informe-kv` es `nowrap`, el mínimo intrínseco lo fija el texto y el bloque se sale de la tarjeta: con un nombre de anfitrión largo se salía **+325px** y las cifras de Cover/Margen/Reembolso **desaparecían del PNG**; **(2)** html2canvas mide mal un **nodo de texto suelto** dentro de un flex con `letter-spacing` (el rótulo salía "R EPARTOA A HORRADORES") y también `text-transform:capitalize` (la fecha salía "Sáb, 28  Feb2026") → todo texto en un flex va **envuelto en su propio `<span>`** y sin `capitalize` |
| `.informe-*` (informe compartible PNG) | superficie **CLARA** con literales (`#fff`, `#0d1716`, `#e3e8e7`, …) | **Captura-only**: vive offscreen (`.informe-host`) solo para rasterizarse a imagen vía html2canvas; **no es UI de la app**. El tema es oscuro y no hay token de superficie clara → literales aprobados. Acento/ámbar sí salen de tokens (`--accent`/`--amber`). Fuente Instrument Sans + cola de emoji (`Apple Color Emoji`…) para color en el canvas. Trigger `data-act="compartir-informe"` (ícono `share-2`) en la cabecera, visible si hay consumo/cover. Comparte vía `navigator.share({files})`; fallback = descarga del PNG |

**Badges con borde** (`.badge.warn/.good/.red`): **legado**. Permitidos **sólo** de forma
transitoria en avisos de sistema (`incompleta`, `Próximamente`) hasta migrarlos a etiqueta
tenue / dot. **Prohibidos** en la identidad de fila (§2.1). Decisión final pendiente del PO.

---

**Cifras del raster sin `tabular-nums`:** html2canvas mide el texto con ellas y lo dibuja sin ellas, y el borde derecho queda dentado. **`.acta` (28 dic 2026):**
una cifra en teal (la ganancia), los montos en tinta; cada persona ocupa dos renglones de 32px aunque no haya consumido.

**La cuenta de UNA persona (28 dic 2026, `.informe-card.una`)** es otro raster, del mismo lenguaje: 800px de ancho, márgenes de 72, dos columnas
de 308 con medianil de 40. Arriba cuánto falta y a quién se le paga; debajo, una línea por partida. Con varias primadas, cada una lleva su
monto en ámbar y la llave de su anfitrión.

## 6 · Densidad, safe areas y patrones (heredado)

### Densidad y peso visual
- **Un solo botón sólido por pantalla** (la acción principal). El resto, texto/ícono sin caja.
- **Secciones separadas por ESPACIO** (`--space-5`/`--space-6`), nunca por borde/divisor.
- **Cajas con borde sólo** para inputs/controles y, transitoriamente, la tarjeta de datos
  genuina. **Nunca** para agrupar secciones, estados vacíos, ni barras de control.
- Liviano pero **claro y con vida**: no esconder acciones esenciales; la principal siempre visible.

### App shell y scroll (iOS / PWA standalone) — fix del cold-start (`.app = 100vh`) ✅ CONFIRMADO
> **Nota IA list→detalle:** ya NO hay tab bar; el principio del alto se conserva (lo nombrado abajo como `.tabbar` es
> histórico). Hoy **`.app-scroll` es el único hijo flex** y llena el alto. **Pendiente: re-verificar en iPhone real** el
> cold-start sin tab bar (verificado por código/Playwright: `.app-scroll` llega al borde inferior).

**El alto de la app lo manda `.app { height:100vh }`, NO `100dvh` ni `window.innerHeight` ni un
`position:fixed` que dependa del viewport.** El bug original (la **tabbar** "muy arriba" al lanzar) se resolvió así;
con la IA list→detalle la barra desapareció, pero el fix del alto sigue siendo el correcto. CAUSA del bug histórico:
en una PWA standalone el viewport no está asentado en el cold-start, así que `100dvh` y el anclaje de
`position:fixed; bottom:0` caen cortos. Se probó `window.innerHeight` (vía `--app-height`) y en el
device real devolvía MENOS que la pantalla (excluía el inset inferior) → la barra quedaba arriba de
forma estable. **En standalone (sin barra de direcciones) `100vh` es el alto de pantalla completa y
es fiable desde el cold-start** (el roto es `100dvh`; `100vh` solo falla en Safari-navegador, que
aquí no aplica). (Otrofestiv no lo sufre porque es app **NATIVA Capacitor** = viewport fijo; su CSS
`position:fixed;bottom:0` basta ahí, NO en una PWA pura.)
Modelo:
1. **Viewport:** `width=device-width, initial-scale=1.0, viewport-fit=cover` (sin `maximum-scale`/`user-scalable`).
2. **`html, body { height:100% }` + `body { overflow:hidden; touch-action:pan-y; overscroll-behavior:none }`** → el body no scrollea.
3. **`.app`** = **`height:100vh; display:flex; flex-direction:column`**. Pantalla completa en standalone,
   fiable en cold-start. **Nunca `100dvh`** (se rompe al lanzar) ni `window.innerHeight` (dio corto).
4. **`.app-scroll`** = `flex:1 1 auto; min-height:0; overflow-y:auto` (**único hijo flex y único scroller**;
   como `.app` tiene el alto correcto desde el cold-start, llega al borde inferior físico).
5. *(LEGADO)* La tab bar (`.tabbar`, hijo flex al fondo) se ELIMINÓ con la IA list→detalle. Ya no hay barra inferior.
6. **z-index de overlays:** `.overlay`=1100, `.toast`=1200. El aviso de señal (`.sync-linea`) no flota: es una línea propia arriba de lo que se desplaza.
7. Header bajo el Island: `padding-top:env(safe-area-inset-top)` dentro de `@supports`.

> **Si vuelve a fallar en otro device:** se puede re-agregar temporalmente un diagnóstico en el Perfil
> que muestre `window.innerHeight`, `documentElement.clientHeight`, `visualViewport.height`,
> `screen.height` y el alto de `.app` — esa comparación revela cuál medida = pantalla completa. Fue
> la que confirmó que `innerHeight` daba corto y `100vh` (= alto de `.app`) era el correcto.

> **Por qué los intentos previos fallaron:** `position:fixed;bottom:0` (copia de Otrofestiv, app
> nativa) asume viewport asentado → en PWA cold-start cae corto y baja al tocar. `100dvh` se rompe en
> cold-start. `window.innerHeight` dio corto (excluía el inset). Hacks de compositor (doble-rAF) eran
> parches frágiles. El fix robusto es `.app { height:100vh }` (pantalla completa fiable en standalone)
> con la barra como hijo flex al fondo. Refs: gist *iphone-pwa-game-guide*, *frontend.fyi*, *susiekim9*.
> Refs: gist *iphone-pwa-game-guide*, *frontend.fyi*, *susiekim9* (Medium), *dev.to/maciejtrzcinski*.

### Acordeón (progressive disclosure)
Cerrado por defecto: cada ítem es una **línea-resumen**; el detalle aparece al expandir.
Multiabierto. El estado abierto/cerrado es **UI efímero** (vive en el Controller, `ui.abiertos`),
**no** en el Store. Cabecera = `<button>` con `aria-expanded`. Anatomía en §2.1.

### Iconografía
**Lucide** como SVG inline (sin CDN ni npm): paths copiados a `ICON_PATHS` en `js/view.js`.
Estilo canónico: `viewBox="0 0 24 24"; fill="none"; stroke="currentColor"; stroke-width="1.75";
linecap/linejoin:round`. El color sale del contexto (`currentColor`): teal por defecto,
`--alert` en destructivos, `--pos` en el check. Tamaños: 20px base, 18px en botón con texto,
16px `.sm`/`.xmini`. Semántica fija: `plus-circle`=agregar, `trash-2`=destruir, `x`=cerrar,
`check`=pagado, `chevron-down`=caret del acordeón.

---

## 7 · Voz y tono (heredado)

**Neutro y funcional. La interfaz etiqueta, no explica.** Las reglas del dominio las aplica
el código; **no se narran en pantalla** (regla de oro: si un texto explica una regla del
sistema, **bórralo**).

- **Acciones:** verbo en infinitivo, sin artículos (`Agregar`, `Crear primada`, `Borrar`).
- **"Agregar" lleva su objeto cuando hay ambigüedad en pantalla.** Si conviven dos "Agregar" en
  contextos distintos, cada uno nombra QUÉ agrega, con la palabra del **glosario** (no la del catálogo):
  - cabecera de Asistentes → **`Agregar`** (agrega un asistente; el contexto de la sección lo aclara).
  - dentro de la tarjeta de una persona → **`Consumo`** (registra el **consumo** de esa persona —
    término del dominio—; **nunca** "Producto", que es el ítem del catálogo, otro concepto).
- **Estados vacíos:** `Sin <cosa>` (`Sin asistentes`, `Sin productos`). Nada de "Aún no hay…".
- **Títulos de sección:** sustantivo + conteo (`Asistentes (0)`, `Productos (4)`).
- **Toasts:** confirmación corta en pasado/sustantivo (`Primada creada`, `Abono registrado`).
- **Confirmaciones:** pregunta de una idea (`¿Borrar la primada?`), sin explicar consecuencias.
- **El copy coincide con el REGISTRO del color** (escalera de estado, §1). Lo **ámbar** (pendiente / en
  proceso) se nombra **neutral y prospectivo** — `Por cobrar`, `Falta principal`,
  `Próximamente` — **nunca** alarmista (`¡Deuda!`, `¡Atrasado!`). El lenguaje de **alarma/stop** se reserva
  para lo **salmón** (destructivo/error: `¿Borrar la primada?`). Un dato pendiente no se dramatiza: se etiqueta.
- **Una idea por texto.** Sin emoji decorativo en estado.

**Glosario (una palabra por concepto, igual en toda la app):** Primada · Principal ·
Organizador · Co-organizador · Cover · Consumo · Ganancia · Fondo · Debe · Pagó · Asistente ·
Persona · Producto · **Tesorero** (único término para quien recibe la ganancia).

---

## 7.0 · Abrir la app, el link y el toquecito (27 dic 2026)
- **Bienvenida:** la entrada completa (3,3 s) se ve UNA vez por celular (`laPrimada_bienvenida`). Después, `#splash.corto`: el logo está mientras
  llegan los datos (mínimo 0,5 s) y se va en 0,22 s. No alargarla: hacía esperar con todo listo.
- **Tarjeta del link:** `icons/tarjeta.png` (1200×630) y las etiquetas `og:` del `<head>`. Una sola para todos los links, sin nombres ni cifras.
- **Vibración** (`vibrar` en el controller): solo al apuntar, quitar un consumo o cambiar un pago. En nada más, o deja de significar algo.

## 7.0.b · Las pestañas del inicio (`.adm-t`, 28 dic 2026)
Solo las ve quien administra. Tira de `--paper-2` con 4px de aire y radio 14; dos mitades de 44px, 14·700; la activa, fondo teal y tinta oscura. Va a 20px del saludo y **mide y cae igual** en el inicio y en
`fondo.html`: al pasar de una a otra nada salta (lo mide N60).

## 7.0.c · La pantalla de cada persona (`.gv-*`, `fondo.html`, 28 dic 2026)
El saldo manda (la cifra grande). Debajo, un renglón con cómo va (`.g-sub`) y dos filas: "Ahorró en 2026" y "Ganó en 2026" (en ámbar). De dónde salió lo ganado se abre en el extracto. Sin gráfico: las cifras se leen mejor escritas
(Juan descartó barras y puntos). Una pérdida va en `--alert`; con varios años, el año se elige arriba.

**Hojas de Administración (29 dic 2026):** los meses en una rejilla pareja (`.g-meses`); lo que queda ahorrado, un renglón sin caja (`.g-queda`); quitar es una línea en `--ink-soft` (`.f-quitar`), sin rojo, porque se deshace desde el aviso (`.toast.con`, botón de 44px, 6 s). En listas, quien ya entregó lleva ✓ teal pegado al nombre (`.g-ya`, 16px); el resumen de arriba es un renglón de 44px en `--ink-soft` (`.g-van`); los enlaces del pie, `.g-links.g-pie` a 24px.

## 7.1 · El recap del año (`.rc`, `js/recap.js`)

Única pantalla que no sigue la columna de la app: escenario fijo de 390×844 que se escala entero. Paleta de la app (más `#0f4640`), solo
Instrument Sans, márgenes de 28px. Un punto = una persona, y los mismos puntos arman todo (la P del ícono, las casas, la mesa, la lista).
**Los puntos nunca se tocan ni cruzan el título** (medido cuadro por cuadro) y **ningún nombre se corta**: baja la letra. Con
`prefers-reduced-motion` no hay movimiento.

**El video** (`.rv`, 1080×1920): la misma pantalla, centrada, entre 160 y 1800 px de alto y sin barras de avance (se manda por WhatsApp). Mientras se arma: "Armando el video…", barra teal y "Cancelar"; listo: el video, **Compartir** y Cerrar.

---

## 8 · Relación con CLAUDE.md

- `CLAUDE.md` → contrato de **arquitectura** (capas MVC, modelo de datos, proceso).
- `DESIGN.md` (este) → contrato **visual** (tokens, anatomía de componentes, jerarquía,
  capitalización).

Ambos son fuente de verdad. Ante un cambio **visual**, manda este documento; ante uno
**estructural**, manda `CLAUDE.md`.
