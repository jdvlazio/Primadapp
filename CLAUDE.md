# La Primada — Guía del proyecto (CLAUDE.md)

**La Primada** es el conjunto: la app entera. Es una **natillera familiar** donde, por ahora,
construimos el **núcleo de eventos**: las reuniones mensuales (las **primadas**) generan
ganancias para un **fondo**, que se reparte entre los **ahorradores que asistieron** a cada evento.
El módulo de ahorro/tesorería se aplaza, pero el modelo ya lo acomoda sin reformas traumáticas.
Hospedada en GitHub Pages: **https://jdvlazio.github.io/Primadapp/** (el repo se llama `Primadapp`; antes era
`la-primada`). ⚠️ La URL vieja `https://jdvlazio.github.io/la-primada/` quedó como **Pages FANTASMA congelado**
(bundle muy viejo, `version.json` 404 → NO auto-actualiza). Verificar el deploy SIEMPRE contra `/Primadapp/`;
si una PWA quedó instalada desde `/la-primada/`, reinstalarla desde `/Primadapp/`.

> No hay "natilleras" ni un año-contenedor. La raíz es la app: un directorio de personas y la
> lista de primadas. El año es solo una **etiqueta** derivada del **mes contable** de cada primada.

> 📐 **Constitución visual → [`DESIGN.md`](DESIGN.md).** Documento hermano de este `CLAUDE.md`: así como aquí vive el
> **dominio + arquitectura**, en `DESIGN.md` vive el **sistema visual**. **Léelo al arrancar, igual que este archivo.**
> Hoy define **solo tipografía** (Instrument Sans); paleta, espaciado, componentes y patrones se sumarán en pasadas
> futuras. Toda decisión visual sale de ahí — **nada de fuentes/estilos hardcodeados sueltos** en el código.

> 🌐 **primada.app (Juan, 29 dic 2026)** es SOLO la página para instalar (repo `primada.app`, `CONFIG.sitio`): lo que se comparte lleva ahí, no a la app.
> La app sigue en `/Primadapp/`, que es lo que abren las instaladas: no ponerle dominio propio a este repo. El recap se comparte como video. Los links `?primada=`, `?llave=` y `?cuenta=` ya enviados siguen abriendo.

## Dominio
**Personas (directorio en la raíz, persisten para siempre).**
- `personas[]` con `estado: 'ahorrador' | 'invitado'` (estado **vigente**, puede cambiar con el tiempo).
- Una persona pasa de **invitado → ahorrador** (o viceversa) cambiando solo su `estado`. **No se borra su historia.**
- Cada persona guarda su llave de pago **`breB`** (Bre-B / QR); se usa cuando es organizador principal.

**Primadas (reuniones mensuales = eventos de rentabilidad).**
- Las organizan **uno o más ahorradores**, a veces con sus parejas (que pueden ser invitados).
  **Todos los organizadores van sin cover y consumen normal** (su margen sí entra al fondo).
- Hay un **organizador principal** (rol `principal`): recibe los pagos (pone su llave `breB`),
  **recupera de su bolsillo el costo neto** de los productos que frontó, y **entrega solo la ganancia al Tesorero**.
  El principal **siempre es ahorrador** (invariante).
- Los **productos varían por evento**. Una **rifa o juego** es un producto normal con `costoNeto` bajo o **0**
  (la venta es casi toda ganancia).
- Cada producto tiene **dos precios**: `costoNeto` (lo que costó, lo frontea su `aportadoPor`) y
  `precioVenta` (lo que paga el asistente). **margen = `precioVenta − costoNeto`** → ganancia del fondo.

**Ahorro / Tesorería (módulo FUTURO, aún no se construye).**
- Aportes mensuales variables, retiros, préstamos, inversiones, y **actividades extra** (ej. venta de calendarios)
  son ingresos al fondo **fuera de los eventos**. Irá como tab **"Próximamente"**. No tiene entidades todavía.

### Reglas de negocio (núcleo de eventos)
```
gananciaPrimada = Σ cover cobrado + Σ (precioVenta − costoNeto) × unidades   // de TODAS las asistencias
nAhorradoras    = nº de asistencias con estadoEnEseMomento === 'ahorrador'
parteIgual      = floor(gananciaPrimada / nAhorradoras)                       // piso: nada de centavos
sobranteFondo   = gananciaPrimada − parteIgual × nAhorradoras                 // lo indivisible queda en el fondo
```
- El reparto va **solo** a las asistencias **ahorradoras en ese momento**. El **principal entra siempre**
  (es ahorrador); un **co-organizador entra solo si es ahorrador**. **Invitados generan ganancia pero no la reciben.**
- **Lo indivisible NO se redondea a nadie:** queda en el fondo.
- Total que paga un asistente = `cover (si aplica) + Σ(precioVenta × consumos)`. El **principal** se considera
  **auto-saldado** (tiene la plata en mano): su saldo es 0, no es deudor.
- **Cover-free** = es organizador **O** tiene `coverExonerado` (override manual: cortesía / niños).

### Informe del organizador principal (lo calcula la app)
```
recaudadoTeorico   = Σ total de todas las asistencias         // = Σ costoNeto + gananciaPrimada (identidad)
recuperaPrincipal  = Σ costoNeto × unidades de los productos que él frontó (aportadoPor)
entregaTesorero    = gananciaPrimada
pagadoTerceros     = Σ total de las asistencias NO principal que marcaron `pagado` (BINARIO, no parcial)
autoAbonoPrincipal = total del principal                      // su parte EN MANO: no se debe a sí mismo
recaudadoReal      = pagadoTerceros + autoAbonoPrincipal
saldoPendiente     = recaudadoTeorico − recaudadoReal         // = Σ saldos de los terceros (deuda real)
```
- **El principal cuenta como auto-abonado:** su total entra a `recaudadoReal` como abono automático, de modo
  que **`saldoPendiente` refleja solo la deuda de terceros** (la palanca de "quién debe"). Esto **mantiene las dos
  identidades**: `recaudadoReal + saldoPendiente = recaudadoTeorico` **y** `recaudadoTeorico = Σ costoNeto + ganancia`
  (no se toca el teórico). *No* se resta el principal del teórico — eso rompería la segunda identidad.
- **Pago BINARIO (decisión de producto, v5):** cada asistencia está **`pagado` o no** — NO hay abonos parciales.
  El que paga **se autosirve**: en su ficha (Lista viva del detalle) toca **"Pagar"** → hoja con la **llave Bre-B del
  anfitrión** + el monto → **"Ya pagué"** marca `pagado`. **Sin comprobante en la app** (se comparte por fuera).
  Saber **quién debe cuánto** sigue siendo protagonista. (El historial de abonos parciales se eliminó.)

## Stack y restricciones (no negociables)
- **Vanilla JS**, sin librerías de frontend (no React/Vue). Sin build, sin bundler, sin npm en producción.
- **Multi-archivo servido tal cual por GitHub Pages.** `index.html` es solo shell + CSS embebido +
  `<script src>` de cada módulo. Pages sirve esto sin ningún cambio de configuración. **El deploy del frontend NO cambia.**
- Fuentes desde CDN de Google (Instrument Sans). CSS embebido en `index.html`.
- **SOLO mobile (390px de referencia).** Sin estilos ni adaptaciones desktop. **Sin breakpoints.** El ancho máximo
  es `--content-max` (480px). La app vive en una única columna mobile (ver `DESIGN.md` › Espaciado y layout).
- **Persistencia: migración CONFIRMADA de localStorage → Supabase** (backend en la nube). Ver
  **"Arquitectura de backend — Supabase (CONFIRMADA)"**. El SDK de Supabase va **copiado en el repo** (`js/supabase-<versión>.js`; antes por CDN: si no cargaba, el celular quedaba con lo viejo y sin avisar)
  (no npm en producción), igual que las fuentes. *(Implementación en sesión dedicada; hoy aún corre sobre localStorage.)*
- Moneda y formato: pesos colombianos, locale `es-CO`.

## Arquitectura de backend — Supabase (CONFIRMADA)
> **CONFIRMADA (producto + técnica).** No "en revisión": estas son las decisiones definitivas.
> 🚧 **La implementación de Supabase arranca en sesión dedicada — no mezclar con otros cambios.**
> Hasta entonces el código sigue corriendo sobre localStorage; esta sección es el plano a ejecutar.

**Por qué.** Los datos deben **persistir entre dispositivos y navegadores**; localStorage no alcanza. **Arrancamos limpio
en Supabase — NO se migra localStorage** (los datos de prueba no tienen valor real).

> ⚠️ **PAUSA POR INACTIVIDAD (tier gratis).** Regla oficial (docs › Project Pausing): se pausa si hubo poca actividad
> en 7 días; "unas pocas consultas de usuario **cada día**" suelen bastar, **sin garantía** salvo plan Pro. Avisan por
> correo ~1 semana antes. Una lectura cada 2 días no bastó (pausado el 18 nov 2026); un latido diario tampoco (aviso el
> 25 nov). Hoy `.github/workflows/supabase-keepalive.yml` corre **cada 4 horas**: lee 4 tablas, escribe el latido
> (`keepalive_latido()`, `supabase/keepalive.sql`) y, si el proyecto está `INACTIVE`, lo reactiva con
> `SUPABASE_ACCESS_TOKEN` y deja el job en rojo (**reactivación aún sin ejercer en una pausa real**). GitHub desactiva
> los workflows programados tras 60 días sin commits: se reactiva desde Actions. Se prueba con "Run workflow".
>
> **DUEÑO DEL PROYECTO (16 dic 2026):** se transfirió de la organización Otrofestiv a la organización **La Primada**
> (otra cuenta, plan Free) para liberar un cupo gratis. Misma URL, llaves, datos y usuarios. La cuenta de siempre quedó
> como **Developer**: no puede cambiar ajustes del proyecto (Auth, plantillas, pausar). El secreto del keep-alive es un
> token de la cuenta dueña, limitado a esa organización.

**Stack.** **Supabase** (PostgreSQL + Auth + RLS), tier gratis. **SDK copiado en `js/supabase-<versión>.js`** (el oficial de npm, sin tocar). Para actualizarlo: archivo nuevo con su versión y cambiar el nombre en `index.html`, `sw.js` y `pedirSdk`. ⚠️ No volver al CDN.
**GitHub Pages sigue sirviendo el frontend sin cambios.** Free tier durmiente es **aceptable**: La Primada se usa intensamente
alrededor de cada primada mensual, no a diario.

**Autenticación — código OTP, sin registro.** *(IMPLEMENTADO. El plan original era magic link; al construir se usó
**código OTP** por ser más robusto en PWA/móvil. Ver roadmap "Backend Supabase".)*
- Supabase Auth con **código OTP por email (passwordless)**: plantilla con `{{ .Token }}` + `signInWithOtp` SIN
  `emailRedirectTo`. **Nadie se registra:** el **admin siembra los emails**. **No hay formulario de registro.**
- **Login OPT-IN, gate INVERTIDO:** la app **carga en LECTURA con solo el link** (RLS abre `SELECT` a `anon`) y es
  usable; el login (hoja cerrable con X) **salta al intentar ESCRIBIR** (o desde el ícono de Cuenta). Al iniciar sesión
  se recargan los datos en modo autenticado; al volver (`onChange`) se cierra la hoja y se recarga.

> ⚠️ **TRAMPA DE AUTH (diagnosticada en vivo, sep 2026) — hay DOS plantillas de correo, no una.**
> `signInWithOtp({ shouldCreateUser: true })` manda al usuario **NUEVO** por la plantilla **"Confirm signup"**,
> NO por "Magic Link". Si solo se personalizó la de Magic Link con `{{ .Token }}`, los que YA existen reciben el
> código y **los nuevos reciben el enlace por defecto** → lo abren, Supabase consume el token de un solo uso y los
> redirige al **Site URL**; si ese Site URL no es el de la app, aterrizan en un 404 y el login queda roto (síntoma
> reportado: "nunca me llegó el código / me salió un error de GitHub"). Firma en los logs: `/verify` con **303**
> (clic en enlace) y luego `One-time token not found`; el flujo sano es `/otp` 200 → `/verify` **200**.
> **AMBAS plantillas deben renderizar `{{ .Token }}` y NINGUNA debe traer `{{ .ConfirmationURL }}`.** El **Site URL**
> debe ser `https://jdvlazio.github.io/Primadapp/` (no la raíz). Para probar: pedir código con un correo NUEVO
> (sirve un alias `tucorreo+loquesea@gmail.com`) — un correo ya existente NO ejerce esta ruta.
>
> **REMITENTE PROPIO (30 dic 2026):** los códigos salen de `hola@primada.app` por Resend (SMTP en Supabase › Authentication › Emails; clave `primadapp-codigos`, solo para enviar). 30 por hora, ajustable en Rate Limits; 100 al día, compartidos con otro proyecto. Cambiarlo exige la cuenta dueña.
>
> **EL CÓDIGO SE SUGIERE EN EL TECLADO (22 dic 2026, confirmado por Juan en iPhone; Android sin probar).** Las dos plantillas llevan el
> asunto `{{ .Token }} es tu código de Primadapp` y el mismo cuerpo. **No quitar el código del asunto:** con el anterior ("Tu código de acceso —
> La Primada") Juan pidió esta mejora, y el número se ve además en la notificación. El campo necesita `autocomplete="one-time-code"` y no ser `type=number`.

**Roles y permisos.**
- **admin** = email designado, **sembrado a mano** en Supabase. **Todos los demás** = acceso **completo de lectura y escritura**
  de los datos de primadas. **Transparencia total — todos ven todo** (confianza familiar).
- **RLS = frontera real de seguridad** (no el frontend):
  - `SELECT`: **todos** los autenticados.
  - `INSERT / UPDATE` de **datos de primadas**: **todos** los autenticados. `DELETE` de una primada: solo **admin** (26 dic 2026).
  - **settings globales y `personas`** (directorio): los cambian **admins y editores** (`profiles.role`; `puede_editar()`; 26 dic 2026). Borrar una persona, un correo o una primada: solo admin. **Excepción: la llave Bre-B**
    la puede cargar **cualquier autenticado** vía la RPC `set_llave_persona(p_id, p_breb)` (SECURITY DEFINER, solo
    toca `breb`; SQL en `supabase/set_llave_persona.sql`). Nombre y estado siguen solo-admin: deciden el reparto.
    En el cliente, `setBreBPersona` commitea `{kind:'llave'}` → `Api` lo traduce a esa RPC (no al upsert de personas).
- **`breB` visible para todos:** es la llave para **RECIBIR** pagos (pensada para compartirse), **no es dato sensible**.
- La `anon key` pública en el bundle es **por diseño** (como las fuentes); **NUNCA** exponer la `service_role key`. RLS protege.

- **Entrada ABIERTA (Juan, 21 dic 2026):** cualquiera con el link puede entrar con su correo y editar; se evaluó limitarla a correos
  autorizados y se descartó (grupo privado, riesgo mínimo). Lo que protege es el historial, no la puerta.

**Historial (dic 2026, `supabase/historial.sql`, ya aplicado).** Triggers en `primadas`/`personas`/`consumos`/`settings` copian la fila de
antes de cada cambio o borrado (y la de cada alta) en `historial`; hubo foto inicial. La app no lo usa: es para rescates, desde el panel, con las consultas que trae el
archivo. Solo lo lee el admin y nadie lo escribe. Guarda el id de quien cambió, nunca el correo. Una tabla nueva de datos necesita su
trigger. Vive en la misma base: no reemplaza una copia por fuera.

**Ids sanos (23 dic 2026, `supabase/ids_sanos.sql`).** Con la entrada abierta, un id o un texto pueden traer código. Tres capas: la base solo recibe ids de letras, números,
`_`, `-` y `.` (y primadas de menos de 100.000 letras), `Store` descarta los demás (`soloSanos`) y la Vista escapa TODO lo que pone en un atributo, ids incluidos
(`data-id="${e(p.id)}"`). `tests/codigo-ajeno.js` lo comprueba en todas las pantallas: una hoja nueva se suma ahí.

**Los correos son privados (23 dic 2026, `supabase/correos_privados.sql`, ya aplicado).** Cada quien lee solo su fila de `profiles`; el admin, todas. Antes
cualquiera con sesión leía los de todos. "Quién apuntó" dice "Vos" o nada (el admin ve el nombre, o el correo si no eligió quién es). Con la entrada abierta, "autenticado" NO es "de la familia".

**Esquema — Opción C (híbrido relacional + JSONB).**
- `personas` **relacional** (directorio mutable, referenciado por muchas primadas; sede de la INVARIANTE #1).
- `primadas` con **columnas indexables** (`fecha`, `mes_contable`, `estado`, `organizador_principal_id`) **+ `data jsonb`**
  para los **snapshots congelados** (`pago`, `cover`, `productos[]`, `asistencias[]`).
- `settings` singleton (`jsonb`), `profiles` (`user_id → role`, `role:'admin'|'miembro'`; `is_admin()` = SECURITY DEFINER).
- **`consumos` relacional (v6, NO en el jsonb):** `{ id text PK, primada_id text FK→primadas, persona_id text FK→personas,
  producto_id text, cantidad int default 1, apuntado_por uuid default auth.uid(), created_at timestamptz }`. 1 fila = 1 pedido
  (append-only) → concurrencia sin lost-update. `replica identity full` (para realtime de la Fase B).
- **IDs de texto actuales se conservan** (PK `text`, p. ej. `'per…'`, `'prm…'`, `'cns…'`) — **sin migrar a uuid** → cero cambios al modelo.
- Granularidad **por fila**: editar la primada A no pisa la B ni el directorio; los consumos son filas independientes.

> **🟢 FASE A IMPLEMENTADA (sesión Supabase):** tabla `consumos` + modelo v6 (consumos-como-filas, `migrate()` v5→v6) +
> **gate INVERTIDO** (la app carga en LECTURA con solo el link; el login salta al intentar ESCRIBIR) + RLS verificado.
> **RLS real (verificado):** `SELECT` abierto a **anon** en `personas`/`primadas`/`settings`/`consumos`; escritura de primadas/consumos
> a **autenticados**; `settings`/`personas` UPDATE/DELETE solo **admin** (`is_admin()`); `consumos` no inserta si la primada está
> **cerrada** (subquery en la policy). **Primer editor sembrado:** `jdvlazio@gmail.com` (admin).
>
> **🟢 FASE B IMPLEMENTADA (sync en vivo):** `consumos` en la publicación `supabase_realtime` (replica identity full). Patrón
> **snapshot + incremental**: `Api.subscribeConsumos(primadaId, {onChange, onSubscribed})` (Postgres Changes sobre consumos) +
> `Api.fetchConsumos` (snapshot). El controller mantiene UNA suscripción a la primada ACTIVA; al (re)conectar re-snapshota
> (reconcilia). `Store.actions.applyRemoteConsumo` (idempotente por id → ignora el eco propio) y `replaceConsumos` (snapshot);
> NO hacen upsert (origen remoto). **GOTCHA verificado:** con RLS, el evento **DELETE de Postgres Changes trae SOLO la PK** (sin
> `primada_id`, aunque replica identity sea full) → el DELETE se entrega **por id sin filtrar por primada** (ids únicos globales;
> `applyRemoteConsumo` lo quita solo si está en la primada activa). INSERT/UPDATE traen la fila completa → filtrados por `primada_id`
> en el cliente (los filtros server-side de Realtime no aplican fiable a DELETE). **Verificado en vivo (2 clientes vs Supabase real):**
> INSERT $0→$1.000 y DELETE $1.000→$0 sin recargar. Pendiente: **Fase C** (cola offline + presence + botón de auditoría).

**Store — qué cambia y qué NO.**
- **NO cambian:** `select` (derivados), `actions` (mutaciones + invariantes), `migrate()` (normalizador tolerante), ni la forma
  del `AppState` en memoria. El **MVC se respeta**: el Store sigue siendo el **único dueño del estado**, síncrono para la Vista.
- **SÍ cambia:** `load()`/`persist()` (localStorage) se reemplazan por un **adaptador `js/api.js`** que **aísla todo Supabase**
  (igual que antes `persist()` escondía localStorage; el Store nunca habla con el SDK directo).
  - `load()` se vuelve **async**: hidrata el `AppState` desde Supabase (reusa el normalizador) → primer render tras el auth gate.
  - **`commit(target)`** recibe un **descriptor `{kind:'primada'|'persona'|'settings', id}`** para **upserts granulares** por entidad.
  - **`commitQuiet`** (edición de texto en vivo) pasa a **debounced** para no escribir por tecla.
- **Render optimista:** las acciones **mutan en memoria → render inmediato** y disparan el **upsert async en background**.
  Si el upsert **falla, el usuario lo ve** (manejo de error visible: toast / reintento). *El cómo es del implementador.*
- **Caché offline = solo LECTURA:** localStorage espeja el último estado para **ver datos sin conexión** y arranque en frío.
  **La fuente de verdad es Supabase. Nunca se escribe lógica de dominio a localStorage** (solo el espejo de lectura).
- **EXCEPCIÓN documentada — cola de tránsito de ESCRITURA (Fase C):** además del espejo de lectura, existe una **cola
  persistente** (`localStorage` clave `laPrimada_cola`, SEPARADA del estado de dominio) con las **escrituras pendientes**
  cuando no hay red. NO es estado de dominio: es **tránsito** (operaciones Supabase autocontenidas) que se vacía al
  reconectar (evento `online`) y se descarta si el backend la rechaza definitivamente (RLS/validación). Vive **dentro de
  `js/api.js`** (el Store no la conoce; solo recibe el estado `{pendientes,error}` vía `Api.onQueueChange` para el indicador).
  Esto resuelve "una primada es una fiesta con red mala": el que apunta no reintenta a mano (render optimista + sync al volver).
- **DOS CELULARES NO SE PISAN (dic 2026).** Antes cada cambio subía la fila ENTERA de la primada: un celular desactualizado borraba
  pagos y productos ajenos, reabría cuentas cerradas y revivía primadas eliminadas. Hoy `Api` guarda la última versión conocida
  (`sombras`), envía **solo lo que cambió** (parche por columna, producto y asistencia) y escribe **si nadie tocó la fila en medio**
  (`data.rev`); si la tocaron, relee y repite. ⚠️ **NUNCA volver a hacer `upsert` de una primada existente.** Si llega tarde a una cuenta
  cerrada entran solo pagos, llave, nombre y fecha (INV#4), y se avisa. Toda lectura **reaplica lo pendiente** encima (`reaplicar`).
  Un aviso Realtime sin datos (`subscribeCambios`, canal `cambios`) hace releer a los demás (`Store.refrescar`); también al volver a la app.
- **LO QUE LLEGA TARDE (23 dic 2026, `llegaTarde`).** Antes de escribir un consumo que esperó señal se mira la primada: a una cuenta cerrada no
  le entra ni un −1, y un consumo de alguien (o de un producto) que otro celular quitó no entra; siempre se avisa cuántos no quedaron. Borrar una
  primada en la que otro siguió apuntando no la borra. La llave Bre-B viaja con su anfitrión (`patch.de`), el directorio también envía solo lo que
  cambió, la sesión se mira antes de CADA envío y si una lectura falla se avisa una vez y se reintenta cada 10 s (`siFalloLeer`).
- **Respuesta perdida:** antes de decir que un consumo "no quedó" se mira si su id ya está en la nube (`llegaTarde` → `ya`); decirlo mal hacía apuntarlo dos veces.
- **El aviso de señal es una línea propia** (`renderSync`, `.sync-linea`), nunca encima de un valor; "Guardando…" solo si demora más de 2 s.
- **La cola no bota nada por falta de sesión o de señal:** reintenta cada 10 s, espera a que alguien entre y, si el SDK no cargó (o llegó dañado), avisa,
  encola y lo vuelve a pedir. Los consumos se leen por páginas (Supabase corta callado en 1.000).
- **Un cambio de OTRO celular no redibuja la hoja donde se está escribiendo** (`notify(true)` → `render(…, {remoto})` → `hojaEnUso`).
- **View pura intacta** (sin cambios). **Controller** solo cambia el **bootstrap** (auth gate + carga async).

## Estructura de archivos
```
index.html         ← shell HTML + CSS embebido + <script src> de cada módulo (en orden)
js/config.js       ← CONFIG (constantes y valores por defecto)
js/util.js         ← Util (uid, esc, peso, fechas) — sin estado
js/emojis.js       ← Emojis (qué emoji le toca a cada producto según su nombre; catálogo de marcas de acá) — sin estado
js/store.js        ← Store (MODELO: estado, migraciones, selectores, acciones, invariantes, persistencia)
js/avisos.js       ← Avisos (programa los avisos en el celular; solo en la app instalada)
js/recap.js        ← Recap (el año en pantalla completa; recibe datos ya calculados, no lee ni escribe estado)
js/recap-video.js  ← RecapVideo (arma en el celular el video del recap, cuadro por cuadro, con la misma pantalla de js/recap.js)
js/reloj-puente.js ← Puente con el reloj: solo lo llama la app instalada, para pedir el pase de entrada (`watch-auth`)
js/view.js         ← View (VISTA: render puro estado→DOM)            [PASO 1: mínimo · tabs en PASO 2]
js/controller.js   ← Controller (eventos por delegación → Store.actions) + bootstrap [PASO 1: mínimo]
tests/             ← run.js (modelo) · api.js · perfil.js (cuentas y personas) · celulares.js + simulador.js (varios celulares) · e2e.js · *.spec.js (Playwright)
package.json       ← solo para npm test; jsdom como devDependency (no entra a producción)
```
Orden de carga de los `<script>`: **config → util → emojis → api → auth → store → avisos → recap → recap-video → reloj-puente → view → controller**.

## Arquitectura MVC (regla central)
El JS vive en módulos separados. **Respetar la separación es la regla #1.**
- `CONFIG` (`js/config.js`) — constantes y valores por defecto (productos con dos precios, cover sugerido, locale).
- `Util` (`js/util.js`) — utilidades puras sin estado (ids, escape, formato de pesos y fechas).
- `Store` (`js/store.js`, MODELO) — **único dueño del estado**. Único lugar donde el estado muta, vía *acciones*.
  Expone `select` (lectura/derivados) y `actions` (mutaciones, que **hacen cumplir los invariantes**). Persiste en localStorage.
- `View` (`js/view.js`, VISTA) — funciones puras estado→DOM. **No** muta estado ni toca persistencia.
- `Controller` (`js/controller.js`) — escucha eventos (delegación) y llama `Store.actions`. **No** dibuja ni persiste.
- Flujo único e inviolable: **evento → acción → commit (guarda) → notifica → render**.
- La Vista se suscribe a Store y **re-renderiza la sección completa** en cada cambio (deliberado).
- **Excepción `commitQuiet` (fluidez de inputs):** las ediciones de **texto en vivo** (`renombrarPrimada`, `setFecha`,
  `setMesContable`, `renombrarPersona`, `setBreBPersona`, `setPreciosProducto`, `setIdProducto`) persisten **sin notificar** (`commitQuiet`),
  por lo que **no** disparan re-render. Motivo: el re-render completo reconstruiría el `<input>` en plena escritura y
  rompería foco y cursor; el campo ya muestra lo tecleado y el próximo render estructural reflejará lo derivado.
  Todo lo demás (consumos ±, roles, abonos, alta/baja, navegación) usa `commit` normal (persiste **y** re-renderiza).
  Regla: una acción nueva de **edición de texto en un input** usa `commitQuiet`; cualquier cambio **estructural** usa `commit`.
- **TERCER MODO — commit EN VIVO por evento `input` (inputs `type=number` que mueven un total derivado):**
  `setCoverPrimada` (cover histórico) y `setCover` (cover global) **NO** pueden depender del evento `change` (que en
  `type=number` dispara **al blur**), porque **en Android ese `change` se PIERDE** si un re-render destruye el `<input>`
  antes (o si el blur no llega). Patrón robusto: el controller (`onInput`) commitea el modelo **por tecla** con
  `setX(..., { quiet:true })` (= muta + upsert **debounced**, **sin** re-render, no rompe foco). El
  `change` (blur) sigue haciendo el **re-render estructural** completo. Clave: con `{quiet:true}` el modelo queda
  correcto **aunque el `change` nunca dispare** en el dispositivo. *(El viejo "`setCover` es la excepción a la excepción
  con `commit`" quedó OBSOLETO: ahora ambos covers usan este tercer modo.)*
- **Blur-guard en `onClick` (red de seguridad del `change` perdido):** antes de procesar un click en una acción
  (`data-act`), si hay un input `data-ch` **enfocado** el controller lo **desenfoca** (`blur()` dispara su `change`
  **síncrono**) → la edición pendiente se **commitea ANTES** del re-render que destruiría el input. Cubre TODOS los
  inputs `change`-based (mes, día, precios…), no solo el cover, y evita la pérdida de datos al cerrar con la **X**.
  Es **load-bearing**: cualquier input nuevo basado en `change` depende de él.

## Navegación (DECIDIDA) — LISTA→DETALLE (estilo Tricount), SIN tab bar
> **Refactor estructural (IA list→detalle).** Se ELIMINÓ el tab bar inferior y el selector-overlay. La app es ahora
> **una lista (HOME) y un detalle (la primada)**, con `ui.view ∈ {'home','primadas','detalle'}` (reemplaza al viejo `ui.tab`).
> `render()` bifurca por `ui.view`; la **topbar es dinámica** por vista. Back stack con `history.pushState`/`popstate`
> (el back del sistema en el detalle retrocede UN paso, no sale de la PWA: sección de Configurar → Configurar → primada →
> Primadas (si vino de ahí) → home; una entrada de history por nivel, `emparejarHistory`).

- **HOME = saludo + UNA tarjeta grande + fichas (dic 2026, aprobado por Juan; detalle en DESIGN.md §2.11).** Cada mejora sumaba un renglón y el inicio era
  "líneas y líneas". ⚠️ Lo nuevo NO suma un renglón: es un momento de la tarjeta, reemplaza una ficha o vive un toque adentro.
  - **La tarjeta cambia sola** (`select.momento(yo, recapVisto)`), lo primero que aplique: la primada en curso · la rifa (su día y el siguiente) · lo que debés · lo que te deben · el recap sin ver ·
    la entrega al Tesorero · la próxima · la última. Sale de las FECHAS (`enVivo`, `proxima`, `ultima`, `porHacer`), no de cuál se abrió última.
  - **Primada en curso + elegiste quién sos** → la tarjeta abre tu ficha (`mostrarFicha`). El anfitrión ve la lista.
  - **Fichas:** Primadas (la próxima y, con un toque, todas) → pantalla **Primadas** · La rifa → su hoja · Tu ahorro (o Tus ganancias) → su hoja · Por cobrar → hoja con los círculos (**solo si hay algo por cobrar**; una ficha impar al final ocupa todo el ancho; 30 dic 2026).
- **PRIMADAS (`ui.view='primadas'`)**: todas, por año; al lado del año, **Estadísticas ›** y **Recap ›** por su nombre, y debajo la ganancia como texto (Juan, 31 dic 2026: con la cifra de botón parecía que se habían quitado); una primada, un renglón, sin cuánta gente fue (28 dic 2026). Una primada abierta desde ahí vuelve ahí
  (`ui.desdePrimadas`; "atrás" también: `nivelUi`). Cada pantalla conserva su scroll.
  - **Topbar del home:** **"+" Nueva primada** (ÚNICO punto de creación → wizard) · **tus iniciales = Perfil** (sin entrar, lleva a entrar). Nada más arriba.
  - **Sin "···" en las filas (Juan, 27 dic 2026):** Reabrir vive al pie del Balance; **Eliminar**, en Configurar › Nombre y fecha ("Fecha y lugar" si no ha pasado; solo admins, con confirmación). ⚠️ Nada que borre en la lista ni en la primera pantalla.
  - **MOVIMIENTO (27 dic 2026; `deslizar`, `subirHoja`, `bajarHoja` en la Vista, `onTouchStart` en el controller):** las pantallas entran y salen de lado (300 ms), las hojas suben (280) y bajan (220), también con el dedo. El estado cambia
    ENSEGUIDA; lo que se mueve no recibe toques y lo que se va es una copia sin acciones. Con algo sin guardar la hoja se resiste. Web Animations: no deja `transform` puesto (rompería el nombre pegado). Quien pidió menos movimiento no ve nada. `tests/movimiento.spec.js`.
  - **Asistente:** se tocan nombres (`wz-org`): el primero recibe los pagos, los demás organizan con él. Título, barra y botones fijos; solo se deslizan los nombres. Los productos van en UNA línea cada uno
    (tocarla abre sus campos, de a uno: `wz-prod-abrir`) y la fecha es un calendario (`calendario`, también en "Igual que"): el mes que se ve es el de la primada, el día se toca y se quita, siempre el mismo alto para que nada se corra: un mes de cuatro o cinco semanas reparte el aire entre ellas.
- **ABRIR SIN ESPERA (27 dic 2026):** la bienvenida completa sale una vez por celular; después el logo se va apenas llegan los datos (`__splashCorto`, DESIGN.md §7.0).
- **VIBRACIÓN (`vibrar`):** al apuntar, quitar o cambiar un pago. La dan las apps instaladas (canal `toque` en iOS, plugin `Toque` en Android; desde iOS 10 y Android 8) y Chrome de Android; Safari no deja.
- **DETALLE = espacio operativo de la primada activa.**
  - **Topbar del detalle:** **← Inicio** (`volver-home`) · **el NOMBRE "Ana + Caro ›" ES el botón de configurar**
    (`open-config-primada` → hoja `configPrimadaSheet`: una LISTA de filas, ver "Configurar sin riesgo"). *(Oct 2026: antes era un engranaje
    idéntico al de Ajustes de la app en el home y no se distinguían. Patrón "Info del grupo" de WhatsApp: lo que es
    de algo se abre tocando ese algo.)*
  - **Cuerpo:** **Lista viva** (Consumos, Modelo 3) **+ panel de Balance** debajo (mismo scroll, subordinado). Un chip
    **"Balance ›/⌄"** lo despliega/colapsa (`toggle-balance-panel`, `ui.balanceOpen`). Default por FASE (`faseCobro`): en curso =
    colapsado; CERRADA **o abierta con su día YA PASADO** = desplegado y Asistentes plegado (oct 2026: casi nunca se
    cierra esa noche y al otro día lo que toca es cobrar; sin día o el mismo día sigue siendo fiesta en curso). Reusa `balancePrimada()` (resumen ejecutivo, state-aware).
  - **PASADA LA FIESTA, LA PÁGINA ES EL COBRO (30 dic 2026; `esCobro`):** sin los títulos "Asistentes" y "Balance": arranca en "Por cobrar"; la lista viva va al final, en la línea
    "Asistentes N", para corregir un consumo. El chip de Balance solo existe durante la fiesta o en una primada incompleta.
  - **EN PLENA FIESTA (`enFiesta`: abierta y todavía no en cobro; Juan, 30 dic 2026)** la página es la lista: título "Asistentes 12" sin flecha, "Lo último" a su derecha y **"Apuntar una ronda" pegado abajo** (`rondaPie`; `altoPie` hace que los
    productos de una ficha queden por encima). El Balance dice "La cuenta va en $X · 12 personas", SIN la lista ni los círculos: repetía a la gente de arriba. Quien paga antes de irse, desde su nombre › Pagar (ahí mismo se deshace). Al otro día, el cobro.
    Bajo el nombre solo va lo que lleva cada quien: "Invitado" se lee en Configurar y en la cuenta que se comparte.
  - **Balance = EL COBRO PRIMERO (DESIGN.md §2.11.1.a; dic 2026, revierte "héroe Ganancia"):** titular **Por cobrar $X** +
    "5 de 15 ya pagaron" · Enviar cuenta · 🔑 Bre-B (solo con deuda) · **una fila por persona** · **"Ganancia y reparto"**
    en una línea plegada (Cover · Margen · Reembolso a {Anfitrión} · Sobrante · quiénes reciben, anfitrión marcado). Solo se
    abre sola en la **cerrada sin deuda**. Motivo medido: el primer check de pago estaba a 869px y el panel medía 3.380px.
    **Se cobra acá y en la hoja "Por cobrar"** (Juan, 22 dic 2026; mismo círculo): el check `toggle-pagado` (aro vacío = debe / ✓ teal = pagó) vive acá y no en la
    lista viva, que solo INFORMA (pagar es otro momento que consumir). Tocar el **nombre** abre el recibo
    (`toggle-recibo`, `ui.recibos`), nunca marca. El anfitrión está auto-saldado: sin check, con la columna vacía reservada
    (`.asis-pay-sp`). Pago reversible de un toque, avisa con la cifra.
    **Primada terminada** (cerrada y cobrada; Juan, 28 dic 2026, a Caro no le quedó claro cuánto entregar; `cuentaCierre`, `select.cuentaAnfitrion`): **Te pagaron − Entregás = Te queda**, con lo que son plata que de verdad pasó por sus
    manos (⚠️ "Reembolso" y "Ganancia" no sumaban lo recibido: faltaba lo que consumió). "Asistentes N · Todos pagaron" (todos, con su pago y su recibo) y Reparto, plegados; la gente sale UNA vez. Al marcar el ÚLTIMO pago en el celular de quien organizó sube esa cuenta en una hoja (`cierre`); la lista de atrás no cambia
    mientras el Balance siga abierto desde que alguien debía. En su inicio la entrega va antes que el recap sin ver.
    **Quien fue y no organizó ve lo suyo** (`cierreMio`, 29 dic 2026): "Te tocan $X" · Ganancia · Entre ahorradores · Tu consumo; un invitado, la ganancia y su consumo. Los admins tienen "Cuenta de {Anfitrión}" a un toque.
    ⚠️ **ORDEN ESTABLE:** UNA lista por **total DESCENDENTE**, que no depende de si pagó. Agrupar por estado de pago hacía
    que tres toques en el mismo punto marcaran a TRES PERSONAS DISTINTAS. **Nunca volver a agrupar por pago.** Y mientras el Balance está ABIERTO el orden queda
    CONGELADO (`ui.balOrden`, `View.ordenBalance`): un consumo de otro celular cambia la cifra, no el sitio; al cerrarlo se reordena. Además
    `View.anclarNodo` mantiene quieta la fila tocada y `bloqueoPagoHasta` (300 ms) descarta el toque siguiente si no se pudo.
    La sección de consumo se sigue llamando "Asistentes" en las dos fases. Bre-B va en Balance Y en el informe PNG, solo con
    deuda y llave (`pago.breB`, respaldo en la persona). Cerrar no detiene los pagos (INV#4). El auto-abono del principal
    sigue en el modelo (`real+pendiente=teórico`), solo no se pinta.
  - **Presencia** ("Paulis está acá" / "apuntando…"; `presenciaTexto`) va en el renglón de "‹ Inicio": aparecer no mueve nada. Se publica el id de la persona elegida, nunca el correo; quien no la eligió no se menciona. Ella y el **indicador offline** viven DENTRO del detalle (se desuscriben en el home).
- **PERFIL (Juan, 26 dic 2026; `ajustesSheet`, `ui.perfilSec`)** = la única puerta a lo propio y a lo del grupo: el título es tu nombre (sin elegirlo, "Perfil"; el correo va al lado de "Cerrar sesión"); Llave Bre-B, Avisos y Letra más
  grande (interruptores), Cerrar sesión. **"La Primada" (Personas · Cover) solo la ven admins y editores.** Al pie, chico: Privacidad, Borrar mi cuenta (Apple lo exige) y la versión, dicha como fecha ("del 28 dic, 6:36 a. m.", `versionLegible`).
  ⚠️ No sumar cosas sueltas acá: una fila por cosa, y lo que tiene detalle vive un toque adentro (con su "atrás"). Reemplazó Ajustes, el engranaje y el botón de salir.
- **ADMINISTRACIÓN (Juan, 28 dic 2026; `pestanas` en la Vista, `fondo.html`).** Pestañas **Primadas | Administración** bajo la cabecera del inicio, **solo para admins con sesión**; para los demás el inicio es el de siempre.
  `fondo.html` es una página aparte que se basta sola (sus módulos van adentro) y repite la misma tira en el mismo sitio. Sin sesión de admin no muestra nada. Lo anotado vive en `fondo_prueba` (solo admins), se guarda también en el celular y se junta
  si los dos anotan a la vez. ⚠️ Cifras reales y nombres de quien debe, nunca en el código: el repo es público. Cada persona todavía no ve lo suyo.
  - **Una persona, UNA pantalla (`persona`, `gananciasDe`):** Ahorradores → la persona: saldo, si está al día, "Anotar ahorro", cuánto ganó y de dónde (de mayor a menor), y al pie Extracto · Retiro · Prestar. Es una cuenta, no un gráfico (Juan descartó barras y puntos). Lo de antes de empezar en la app va en
    `historial[año][persona]`, **solo para mostrar**: ya está dentro de los saldos y ninguna cuenta lo lee (el extracto y su imagen lo dicen: el saldo inicial ya lo trae). Las cifras viven en la base, nunca en el código. Por ahora solo la ven los admins; no se
    abre a cada quien hasta confirmar correos y que la base entregue solo lo propio.
  - **Cada dato una vez:** las fichas del inicio dicen el estado en un renglón ("2 atrasados": deben un mes que ya terminó, `conAtraso`); el extracto no trae renglones en cero; "Ahorros que faltan" nombra a quién le falta cada mes (`quienesFaltan`); en Movimientos los saldos iniciales son un renglón.
  - **Anotar en pocos toques:** ahorro y retiro empiezan por la persona ("¿Quién entregó?", con lo que le falta; "¿Quién retira?", con lo que tiene). Los meses que debe vienen marcados y, al guardar un ahorro, se vuelve a la lista. El pago de un
    préstamo propone los intereses. El día va a un toque (Hoy · Ayer · Otro día; el vencimiento, 3 o 6 meses) y lo que casi nunca cambia, en un renglón con "Cambiar" (`fecha()`, `plazo()`, `.g-uso`): los campos siguen ahí, escondidos, y se guardan igual. Lo prueba N62.
    Con el monto propuesto, también los meses del ahorro quedan en ese renglón ("Diciembre, entregado hoy", `entregado`).
  - **Quién ya entregó (30 dic 2026):** en Ahorradores, arriba, "Enero: entregaron 2 de 11" (abre el detalle por mes) y ✓ en quien ya entregó este mes. Ámbar solo por meses TERMINADOS ("Debe nov y dic", `atrasado`). La tarjeta del inicio dice qué meses le faltan a esa persona.
  - **Cada cosa en un solo lugar (30 dic 2026):** en "¿Quién entregó?", ✓ y sin monto a quien no le falta nada. En las hojas, el día es "Hoy, 30 dic · Cambiar" (`fecha`). La persona dice "Al día. Suele entregar…", lo que ahorró y lo que ganó; de dónde salió vive en el extracto,
    que suma de arriba abajo: Traía + Ahorró + Ganó − Retiró = Tiene (`aniosDe`; lo que traía sale de la resta, así siempre cierra). La Rifa, pasado el sorteo, muestra el próximo (`rifaQueSigue`), con "Fecha por confirmar" mientras la base no la tenga.
    En Fondo lo que está en $0 no ocupa renglón: se entra por los enlaces de abajo. Préstamos dice "Por recibir", que es la suma de sus renglones (con intereses vencidos); "Prestado", en Fondo, es solo el capital. Lo prueban N62, N63 y N66.
  - **Leer antes que editar (30 dic 2026):** los saldos iniciales se abren como lista; las casillas salen con "Corregir" (o si quedó algo a medias). Con UN solo préstamo, su pantalla ES ese préstamo; con dos, la lista.
    "Ahorros que faltan" es una fila por persona (`conFalta`), no por mes. Sin plata invertida, Inversiones dice cuánto ganaron en el año más reciente con algo (`ganoInvirtiendo`). Ajustes: tres filas; saldos, Excel y copias, en "Datos y copias".
  - **Una entrega, un renglón (29 dic 2026, `select.entregas`, `corregirEntrega`):** un ahorro que cubre varios meses se guarda por mes, pero se ve, se corrige y se quita ENTERO. Quitar es un toque y se deshace (`quitar` devuelve lo quitado, `reponer` lo deja idéntico); solo pregunta si algo queda raro.
    Anotar separa Entra y Sale, el botón dice la cifra (`rotulo`) y el lugar de una inversión se escribe bien solo (`lugar`: "cdt bancolombia" → "CDT Bancolombia"). Lo prueba N64.
  **Propone, nunca decide** (Juan, 29 dic 2026; `costumbre`, `leToca`, `juntoCon`): de lo que cada quien ha entregado sale cuánto (si se repite o cambia poco), qué días y con quién. La tarjeta dice a quién le toca hoy, el monto viene puesto y nada se guarda sin tocar "Recibir". A quien varía mucho no se le propone cifra. Las entregas de 2026 viven solo en `fondo_prueba` (`costumbre`), nunca en el código, y ninguna cuenta las lee.
  **Los intereses de los préstamos se reparten en partes iguales** entre quienes tenían ahorro el día en que salió la plata; las inversiones, según lo ahorrado.
- **QUE LAS CUENTAS CUADREN SOLAS (Juan, 29 dic 2026; `supabase/fondo_guardianes.sql`).** En febrero alguien que no ahorraba quedó en el reparto porque esa cifra se copió del Excel. Desde entonces:
  - **Un solo origen:** lo que gana cada quien en una primada lo dice la primada (`primadas_reparto`, las mismas fórmulas de `Store.select`). ⚠️ Nunca volver a escribirlo a mano en el fondo. Desde 2027 entra al marcar la entrega al Tesorero.
  - **Cruce:** al abrir Administración se comparan (`fondo_cruce`, solo admins). Si algo difiere, un renglón dice de quién y por cuánto, y "Corregir" toma lo de las primadas. Si todo cuadra no sale nada.
  - **CALENDARIOS (Juan, 31 dic 2026; `select.calendarios`, `calendario`, `pagarCalendario`).** Toda la familia, por rama: quién pidió, quién pagó y quién debe. Pared $35.000, escritorio $30.000. Ficha en el inicio de Administración mientras falte
    cobrar; después queda en Fondo. Cada toque se guarda solo. Lo pagado es una cifra: quien pide otro después de pagar debe solo ese. ⚠️ Los nombres viven en la base (`calendarios` del documento del fondo), nunca en el código: el repo es público.
    **Los de un año se venden el año anterior y su ganancia es de ESE año: los 2027 ganan en 2026** (los 2026, vendidos en 2025, son otra cuenta y ya venían en el Excel). La ganancia (`deja`: precio − costo, `precios[año].costo`) no se guarda, se deriva: cada pedido la suma cuando está pagado entero y sale si se quita el pago; en partes iguales entre `precios[año].reparte` (los ahorradores de ese año), lo indivisible queda en el fondo. La base hace la misma cuenta (`fondo_calendarios`): si cambia una, cambia la otra. Con Deben o Pagaron a la vista la lista queda fija. Dos celulares se juntan pedido por pedido.
  - **Candado:** la base no guarda un cambio que deje un problema NUEVO (`no-cuadra`), venga de donde venga. Uno que ya estaba no frena el ahorro del mes.
  - **Vigía:** el keep-alive pregunta `fondo_vigia()` (solo responde "bien" o "revisar", sin cifras) y queda en rojo si algo no cuadra.
  - **Banco:** una vez al mes la tarjeta pregunta cuánto hay; cede el turno si ese día alguien suele entregar. "Mañana" la aplaza en ese celular.
  Si cambian las fórmulas del reparto en `js/store.js`, cambian en `primadas_reparto` (`tests/guardianes-base.mjs` compara las dos).
- **Identidad de la primada (TODO editable en Configurar, commitQuiet):** **Nombre** (por defecto = suma de TODOS
  los organizadores `nombreSugerido`, `renombrarPrimada`) · **Mes** (`mesContable`, el ancla; `setMesContable` —
  si tiene día, lo MUEVE al nuevo mes) · **Día OPCIONAL** (`setDiaPrimada` — vacío = "sin día"; 1–31 = fecha completa).
  El wizard también crea con **mes + día opcional** (default: mes actual, SIN día — se programa el mes y el día se
  agrega después). **El día puede estar vacío:** el normalizador YA NO rellena `fecha:''` con hoy (queda sin día); el
  home muestra solo el mes (`monthYear`) cuando no hay día. El **mesContable puede diferir** de la fecha del evento
  (el modelo lo soporta vía `createPrimada`/acciones; el editor simple los mueve juntos).
- Toda feature nueva debe caber en esta IA (home ↔ detalle). Si no cabe → **pausar y consultar**.

## Modelo de datos (esquema v13 — DEFINITIVO)
```
AppState  { schemaVersion:13, settings{cover{ahorrador,invitado}, defaultProducts[]},
            personas[], primadas[], rifas[], lugares{primadaId:dirección}, miRifa:{mes,bote,faltan}|null, activePrimadaId }
Rifa      { id:'YYYY-MM', fecha, segura:bool, numeros:{personaId:'47'}, sorteo:{numero,fecha,ganador?}|null }   // solo lectura: la escribe la base
Persona   { id, nombre, estado:'ahorrador'|'invitado', breB:string|null, oculta:bool }   // oculta (v10): ya no participa
Primada   { id, nombre, fecha:'YYYY-MM-DD', mesContable:'YYYY-MM',
            organizadorPrincipalId:personaId|null, pago{ breB:string|null },
            cover{ahorrador,invitado}, coverPropio:bool, productos[], asistencias[], consumos[], noVan[{personaId}], entrega:{fecha,monto}|null, hora:'HH:MM'|null, conLugar:bool, estado:'abierta'|'cerrada' }
            // noVan (v8): avisaron que NO van. Quien va es una asistencia normal; nadie está en las dos (manda la asistencia).
            // coverPropio (v7): cover HISTÓRICO propio (registro de primadas pasadas). coverDe usa primada.cover
            //   aunque esté abierta; cerrar no lo pisa. Default false = usa el cover vigente como cualquier primada.
Producto  { id, nombre, emoji, costoNeto, precioVenta, aportadoPor:personaId|null }   // default aportadoPor = principal
Asistencia{ personaId, estadoEnEseMomento:'ahorrador'|'invitado', rol:'principal'|'organizador'|'asistente',
            coverExonerado:bool, pagado:bool, aviso:'YYYY-MM-DD'|null }   // pagado = saldó su total (binario). SIN items (v6).
            // aviso (v9): el pago lo marcó la MISMA persona que debía. entrega (v9): ganancia ya dada al Tesorero.
Consumo   { id, personaId, productoId, cantidad:1, apuntadoPor, createdAt }   // 1 fila = 1 pedido (v6, append-only)
```
- **CONSUMOS COMO FILAS (v6, decisión Supabase #1):** cada pedido es una **fila** (no un contador `items{}`).
  La cantidad de un producto para una asistencia = **Σ filas** de `(personaId, productoId)`. **+1 = INSERT** una fila;
  **−1 = DELETE** la fila más reciente. Resuelve el **lost-update** (dos +1 simultáneos = dos INSERT, no se pisan).
  Tabla `consumos` **relacional aparte** (NO en el jsonb de la primada). `apuntadoPor` = sesión que lo registró
  (auditoría). **Las fórmulas (ganancia, cover, informe) NO cambian:** solo la forma del dato; los selectores cuentan
  desde `consumos`. Selectores nuevos: `resumenConsumoDe` (vista por defecto sumada) y `ultimosConsumos` (auditoría: hoja "Lo último").
- **Organizadores = `rol` dentro de la asistencia** (asisten y consumen). El `principal` es la asistencia con `rol:'principal'`;
  `organizadorPrincipalId` es el puntero de integridad. **"Sin cover" se deriva del `rol`** (o de `coverExonerado`).
- **`estadoEnEseMomento` es un SNAPSHOT inmutable** del estado que la persona tenía al asistir — igual que los precios.
  Si la persona cambia de estado después, **la historia NO se reescribe**.
- **`fecha` con día** (`YYYY-MM-DD`) + **`mesContable`** independiente (`YYYY-MM`): una primada puede contar para un
  mes contable distinto al de su fecha (ej. la del 31 de mayo cuenta como junio). El **año-etiqueta** sale de `mesContable`.
- **Snapshot por primada:** al crearla se copian **cover** y **productos** (con sus dos precios) y la **llave `breB`** del principal.
  Editar lo global o la persona **NO** reescribe primadas ya creadas — solo aplica a las futuras.
- **Total asistencia** = `cover (si rol 'asistente' y no exonerado) + Σ(precioVenta × consumos)`. **Total primada** = Σ asistencias.

### Invariantes que blindan las acciones
1. **Inmutabilidad histórica (corazón del modelo):** cambiar el `estado` vigente de una persona **NUNCA** altera el
   `estadoEnEseMomento` ya congelado en asistencias pasadas. `setEstadoPersona` solo toca `Persona.estado`.
2. **~~Principal siempre ahorrador~~ → el anfitrión PUEDE ser invitado (decisión de Juan, 21 dic 2026):** ser anfitrión
   = poner la casa y recibir los pagos; ser ahorrador = entrar al reparto. Son independientes. Un anfitrión invitado
   recibe los pagos y su reembolso, pero **NO** entra al reparto. "Hacer anfitrión" se ofrece en Configurar a cualquier
   asistente, también con la primada ya completa (cambiar de anfitrión sin borrar a nadie).
3. **A lo sumo un `rol:'principal'`** por primada, coherente con `organizadorPrincipalId`.
4. **"Cerrada" congela la edición de la cuenta** (consumos, cover, productos, roles) **pero SIGUE aceptando pagos**
   (`setPagado`): la cuenta del evento se cierra; los pagos siguen llegando después.

## Selectores y acciones del Store
- **`select` (derivados puros):** `coverDe`, `consumoDe`, `totalAsistencia`, `saldoDe` (binario: principal/pagado = 0),
  `margenProducto`, `ventaProductos`, `costoNetoTotal`, `coverCobrado`, `margenTotal`, `ganancia`,
  `asistenciasAhorradoras`, `parteIgual`, `sobranteFondo`, `repartoPorPersona`, `recuperaDe`, `informePrincipal`,
  `deudores`, `recaudado`, `primadaIncompleta`, `nombreSugerido`, `anioContable`, `primadasPorAnio`,
  **`deudasPendientes()`** / **`deudaTotal()`** (la plata que falta por entrar en TODAS las primadas; una fila
  por primada con saldo > 0, de la más reciente a la más vieja; excluye las **incompletas** —sin anfitrión no
  hay a quién pagarle— y las que **no están en cobro** (`enCobro`). **En cobro** = cerrada, o abierta con su **día ya
  pasado** (Juan, 21 dic 2026: se paga en los días siguientes y casi nunca se cierra esa noche). El día termina a las
  **6 a. m.** (`Util.diaDeFiesta`): de madrugada la fiesta sigue. Sin día puesto: un mes pasado cuenta, uno futuro no, y el actual cuenta si lo primero apuntado fue otro día; nunca depende de cuál se abrió última),
  `aniosEstadisticas`, `estadisticas(anio)` (agregado ANUAL del HOME: **Ganancia** + promedio, asistencia promedio,
  "Más vendido", "Más rentable" (solo si es OTRO producto) y "Fueron a todas", las tres bajo "Todo el año" con el total del año; en pantalla NO se señala a quien más consumió (PM, dic 2026) —
  **solo primadas CERRADAS del año**; `anio` opcional = todas;
  **sin "Recaudado"**: Σ cover+consumos incluye el reembolso → engaña, la cifra que cuenta es Ganancia), + directorio (…).
- **`actions` (mutan + invariantes):** personas (`addPersona`, `setEstadoPersona`, `renombrarPersona`, `setBreBPersona`);
  settings (`setCover`, `upsertDefaultProducto`, `removeDefaultProducto`); ciclo de primada (`createPrimada`,
  `seleccionarPrimada`, `renombrarPrimada`, `setFecha`, `setMesContable`, `cerrarPrimada`, `reabrirPrimada`, `borrarPrimada`);
  productos de la primada (`addProducto`, `setPreciosProducto`, `setIdProducto` (renombrar/emoji sin borrar — snapshot local, consumos van por id), `setLlavePrimada` (llave Bre-B del snapshot `pago.breB`), `setAportadoPor`, `removeProducto`);
  asistencias (`addAsistencia`, `removeAsistencia`, `setRol`, `toggleCoverExonerado`, `changeItem`);
  registro histórico de primadas pasadas (`setCoverPrimada` (cover propio + flag `coverPropio`), `setEstadoEnEseMomento`
  (corrige el snapshot histórico de una asistencia — respeta INV#2, no toca el directorio → INV#1 intacta));
  pago binario (`setPagado`); infra (`replaceState`).

## Reglas de datos y migraciones (evitan cambios traumáticos)
- **Todo cambio de forma del estado = subir `schemaVersion` + caso en `Store.migrate()` + tests primero.**
- Datos corruptos o nulos → `defaultState()`. Nunca romper al cargar.
- El **normalizador es tolerante**: rellena campos faltantes con defaults seguros, de modo que datos parciales (incluido
  cualquier borrador previo) suben limpio.

### Migración v1 → … → v7 (implementada)
`migrate()` detecta la versión y converge a la actual (normalizador tolerante).
- **Salto v12 → v13 (quién juega la rifa):** se agrega `miRifa` (default `null`; lo entrega `mi_rifa()` de `supabase/rifa_requisito.sql` a quien entró). Si no existe o falla, la app sigue igual.
- **Salto v11 → v12 (hora y lugar):** se agregan `Primada.hora`, `Primada.conLugar` y `lugares{}` (tabla aparte, `supabase/lugares.sql`, va ANTES que el código).
- **Salto v10 → v11 (rifa):** se agrega `rifas` (default `[]`; tabla en `supabase/rifa.sql`). Si la tabla no existe o no responde, la app sigue igual.
- **Salto v9 → v10 (ya no participa):** se agrega `Persona.oculta` (default `false`; columna en `supabase/persona_oculta.sql`, va ANTES que el código).
- **Salto v8 → v9 (cobro):** se agregan `Asistencia.aviso` y `Primada.entrega` (default `null`; no se inventa nada de lo ya pagado). En una
  cerrada también entran si llegan tarde (`soloLoPermitido`).
- **Salto v7 → v8 (quién va):** se agrega `Primada.noVan` (default `[]`, `normNoVan`). Va en el jsonb y se parcha por persona (`LISTAS`).
- **Salto v6 → v7 (cover histórico):** se agrega `Primada.coverPropio:bool`. El normalizador (`normV4` y
  `migrateV3toV4`) lo rellena con `!!p.coverPropio` (default **false**) → todo dato viejo sube sin cambios y la
  migración es **idempotente**. No reescribe el cover ni los snapshots históricos.
- **Salto v5 → v6 (consumos-como-filas):** `Asistencia.items{}` → tabla `consumos[]` (1 fila = 1 pedido). `ensureV6` deriva.
- **Salto v4 → v5 (pago binario):** `Asistencia.abonos[]` → **`pagado:bool`**. El normalizador deriva
  `pagado = (Σ abonos ≥ total)` (si los abonos cubrían el total → pagado); el principal queda `true`.
  Se **elimina** el historial de abonos parciales (decisión de producto). Idempotente: si ya viene `pagado`, se respeta.

Casos clave del salto a v4 (siguen vigentes dentro del normalizador):
- v3 tenía `primadas[]` con `asistentes[]{ tipo, nombre, items }` y `Producto.price` (un solo precio).
- **Directorio `personas[]`:** se crea de los **nombres distintos** de los asistentes; `estado` = el tipo que traían,
  **última aparición (por fecha) gana**. `breB` arranca `null`.
- **Asistencias:** se enlazan por `personaId` y guardan `estadoEnEseMomento` = el tipo de **esa** asistencia (snapshot).
  Todas entran como `rol:'asistente'`, `abonos:[]`.
- **Productos:** `precioVenta = price` viejo; `costoNeto = precioVenta` (**margen 0**). **No se inventan costos ni ganancias retroactivas.**
- **Primadas migradas quedan "incompletas":** `organizadorPrincipalId = null` (no se sabe quién organizó). La UI pedirá asignar principal.
  **No se auto-asigna.** Los selectores/informe **toleran `null`** sin romper.
- **`fecha`:** `'YYYY-MM'` viejo → `'YYYY-MM-01'`; `mesContable` = ese mes. **`cover`** se preserva tal cual (no se reescribe historia).
- v1 (arreglo pelado) y v2 (`{products, people}`) se envuelven como una primada con **cover 0** (no había cover) y pasan por el mismo camino.
- Se **conserva** `activePrimadaId`. La migración es **idempotente** y **estable en ids**.

## Informe compartido (PNG) — es un RASTER, no una pantalla
El acta que se comparte por WhatsApp (`informeTemplateHTML` + `shareInforme`) **no se rige por el viewport de
390px**: es una imagen de **940px de ancho** con tipografía ~2,5× la de la app. Lo que decide su legibilidad es
la **fracción del ancho** que ocupa el texto, y sobre todo la **RELACIÓN de aspecto**: a 4,5:1 el teléfono
ajustaba la imagen **por ALTO** (se veía a 166pt en una pantalla de 390pt → zoom obligatorio y la vista previa
recortaba la cabecera); **por debajo de ~2,1:1 el ajuste pasa a ser por ANCHO**. Detalle, medidas y las dos
trampas de html2canvas (`min-width:0` en los hijos flex · texto suelto en flex con `letter-spacing`) en
`DESIGN.md` §5.
**Diseño v18 (aprobado por el PM, dic 2026).** UNA RETÍCULA para todo: márgenes 88px, dos columnas de 362px
con medianil de 40 (A = 88–450, B = 490–852). Todo texto arranca en 88 o 490; las cifras de LISTA terminan en
450 u 852; las cifras HÉROE van a la izquierda bajo su etiqueta. Los paneles sobresalen 32px para que su
contenido caiga en la retícula. Espacios ×8; tipografía de 5 tamaños (56·44·32·25·22); íconos 22/24 a 10px.
Orden: título + fecha (a la derecha "Corte: {momento}", solo abierta) → panel **"Falta por pagar $X"** |
**"Pagale a {Anfitrión} · Bre-B"** (sin deuda: "Todos pagaron") → grupos **Ahorradores** ("Cada uno recibe $X")
/ **Invitados**, una línea por persona (nombre · emoji×N · ✓ si pagó · monto) → leyenda única → panel de la
cuenta: izquierda **Total recogido (o Total de la cuenta si falta plata) · Reembolso anfitrión · Queda en el fondo** (si > 0), derecha **Ganancia al
Tesorero** + "Cover $X · Margen $Y". **El ACTA (cerrada y todos pagaron; Juan, 28 dic 2026) es otra plantilla** (`actaTemplateHTML`): arriba **Ganancia al Tesorero | Cada ahorrador recibe**, "Todos pagaron" una
sola vez junto a la fecha, dos renglones fijos por persona (nombre y monto; qué llevó) y al pie Total recogido − Reembolso | Cover + Margen.
Copy revisado por redactor UX. Ahorradores/Invitados innegociable; emoji
único por primada (sin emoji real → nombre); "sin cover" nunca en el anfitrión; nombres no se truncan ni se tapan (si a alguien no le cabe
el consumo al lado, baja a un segundo renglón en TODAS las filas: `acomodarInforme`, medido antes de rasterizar); marca
intacta (sin filetes de color ni degradados en tarjetas). Íconos Lucide (`piggy-bank`, `user`, `hand-coins`, `key-round`, `ticket-x`, `check`) con color en atributo
(`iconInf`): html2canvas pierde `currentColor`. La hoja Pagar y el Balance **siguen** con el recibo por partidas.

## Feedback al usuario — el TOAST (registros y posición)
- **Tres registros:** `toast(msg)` neutro · `toast(msg,'ok')` confirmación positiva (`--pos`) · `toast(msg,'err')`
  **validación o fallo** (`--alert`). Antes **todo** salía en el mismo chip gris (31 llamadas, solo 2 con `kind`):
  el éxito, el error y el aviso se veían idénticos, contra los cuatro registros de `DESIGN.md` §1.
- **Copy en registro de ACCIÓN, no de reproche:** "Elegí el anfitrión" (no "Falta el anfitrión"), "Agregá al
  menos un producto", "Escribí el nombre".
- **Con una hoja abierta el toast se va ARRIBA** (`.toast.over-sheet`, la clase la pone `View.toast` mirando
  `#overlay.hidden`). Abajo caía **encima del botón al que se refiere** (medido: 39 de sus 41px de alto sobre
  "Siguiente" → se leía *"Cancela… Falta el anfitrión …guiente"*). **Subirlo "un botón" NO basta:** los botones
  de una hoja no están anclados al fondo, están donde termine su cuerpo. Arriba solo vive el título → nunca tapa
  un control. *(Se usa una clase y no `:has()` por soporte.)*

## Detalles de uso (mejoras mínimas, oct 2026)
- **Altas sin cerrar el teclado:** "+ Nuevo" (asistente) y "Producto nuevo" enfocan el campo al abrir; tras agregar
  un asistente el foco vuelve al nombre (la hoja sigue abierta para sumar más). **Enter = botón principal** en
  asistente nuevo, llave Bre-B y alta de persona; en el **producto Enter AVANZA** nombre → costo → venta y solo
  agrega desde la venta (si agregara desde el nombre quedaría a $0). Nombres de persona con `autocapitalize="words"`.
- **Tamaños de toque:** "← Inicio", `.add-link` y los chips del wizard a `--tap-input` (44px); medían 28/36.
- **Textos:** las confirmaciones de borrar NOMBRAN lo que se pierde; el aviso de pago trae la CIFRA ("✓ Beto pagó
  $25.500" / "Beto vuelve a deber $25.500") —el riesgo del toque accidental en el Balance se asumió confiando en
  ese aviso—; login en voseo; errores de código que dicen qué hacer; estados vacíos con el siguiente paso.

## Convenciones
- Comentarios y nombres de dominio en español (persona, asistencia, primada, organizador, cover, abono, fondo, Tesorero).
- IDs vía `Util.uid(prefix)`. Escapar texto de usuario con `Util.esc()` antes de inyectar HTML.
- **Nombres de PRODUCTO en Title Case (regla enforced en datos):** `Util.titleCase` normaliza al guardar
  ("club colombia" → "Club Colombia"); se aplica en `normProducts` (alta/wizard/carga, idempotente) y `setIdProducto`
  (renombrar). Conectores en minúscula salvo si abren el nombre. Los defaults del `CONFIG` ya cumplen la regla. Ver `DESIGN.md` §4.
- **LISTA VIVA — ORDEN ESTABLE: la rejilla de productos NO SE MUEVE NUNCA (auditoría de captura, sep 2026).**
  Antes la lista se partía en dos grupos —**consumidos arriba, disponibles abajo**— así que al apuntar el
  producto **saltaba** al grupo de arriba y **todo se reacomodaba BAJO EL DEDO**. Medido con datos reales: el
  punto exacto que acababas de tocar pasaba a ser el `+1` de **OTRO producto**, sin animación y en 0,1ms →
  querer 3 de algo con 3 toques en el mismo sitio registraba **3 productos distintos** (error medido de
  $64.000). Hoy se dibuja **una fila por CADA producto del catálogo, siempre, en el orden del catálogo**;
  consumir solo cambia el `×N`. La fila en **cero** (`.chip.has.cero`) mide **igual** que una con N (mismas 3
  columnas): muestra el **precio** en vez del `×N` y su `−` va **inerte** — así 0→1 tampoco mueve nada.
  Es el patrón de **Square y Toast**: rejilla de productos **fija** + el ticket aparte. ⚠️ **NO volver a
  ordenar esta lista por consumo, ni agrupar consumidos aparte**: el reflow bajo el dedo es el bug.
  **"Un toque = +1" se CONSERVA** (es lo mejor del patrón; la causa del error nunca fue esa).
  Cuesta alto de pantalla (11 productos ≈ 608px) y se acepta: a cambio, la posición de cada producto es
  **predecible** y la memoria muscular funciona.
- **ANCLA DE SCROLL al cambiar de persona activa (`View.anclarFila`):** al activar a alguien, la ficha de la
  persona ANTERIOR se colapsa (~716px con 11 productos) → todo lo de abajo SUBE y la fila que tocaste se va
  **bajo el dedo** (medido: 202px, 360px, 681px según el scroll; en un recorrido real, **7 de 12** cambios
  dejaban un `item-plus` bajo el punto tocado). El controller mide el `top` ANTES del re-render y la Vista
  compensa `scrollTop` después. **Devuelve el RESIDUAL**: si no se pudo compensar (no había scroll arriba, el
  navegador clampea), la fila se **fija en un sitio determinista** (`scrollTop = fila.offsetTop − 8`, pegada
  arriba) para que el resultado sea siempre el mismo, y el controller activa `bloqueoConsumoHasta = now + 300`
  → durante 300ms se **descartan `item-plus`/`item-minus`** (el segundo toque de un doble toque accidental no
  apunta nada). El guarda va justo después del gate de escritura y **solo** se arma tras un cambio de persona
  que se movió: apuntar rápido varias veces seguidas no se ve afectado.
- **PRODUCTOS A LA VISTA (`View.subirFicha`, dic 2026):** al abrir a alguien de abajo en la lista, después del ancla la lista sube lo
  justo para mostrar sus productos, sin perder de vista la fila tocada; mientras se mueve no se aceptan consumos (`bloqueoConsumoHasta`).
- **UN SOLO LUGAR PARA LOS NOMBRES (Juan, 27 dic 2026):** el directorio (`personas`), que se lee en UN solo llamado (`Api.load`). Ninguna pantalla guarda copia, salvo el título de la primada, que es texto: `renombrarPersona`
  cambia también los títulos que la nombran, incluso en las cerradas (los inventados no). ⚠️ Un nombre se cambia en Perfil › Personas, no por SQL: por SQL los títulos no se enteran.
- **NOMBRES QUE NO SE CONFUNDEN (`select.nombreDistinto`, dic 2026):** primer nombre, salvo que otra persona del directorio lo comparta
  ("Juan Pablo"). Lo usan `nombreSugerido` y `View.nombreClaro`, que completa al MOSTRAR las primadas viejas sin tocar lo guardado.
- **EL NOMBRE SIEMPRE A LA VISTA (26 dic 2026):** con la ficha abierta, la fila queda pegada arriba (`.asis.on>.asis-fila`, sticky) mientras se baja por los productos.
  ⚠️ Por eso el sitio de una ficha se mide en su CAJA (`.asis`: `aireArriba`, `anclarFila`), nunca en `fila.offsetTop`: pegada, la fila no dice dónde está. `.app::before` tapa la franja del reloj del celular.
- **LETRA MÁS GRANDE (26 dic 2026):** en el Perfil, por celular (`laPrimada_letra`, no es dominio). Agranda TODO parejo 1,2 veces cambiando el `viewport` (`__letra`, en el `<head>`): la
  página se dibuja en menos ancho, nunca menos de 320px. Mira la ventana (pantalla partida) y de lado vuelve a la normal. No tocar tamaños uno por uno ni usar `zoom`. No se ofrece en pantallas de menos de 350px ni en la app de Android (su WebView ignora ese ancho y
  ya sigue la letra del teléfono). La cuenta que se comparte y el recap no cambian.
- **LO ÚLTIMO APUNTADO (26 dic 2026, `ultimoSheet`):** con celulares y relojes a la vez algo se apunta dos veces. Hoja con todos los consumos de la primada y
  una flecha teal para deshacer cada uno (`undo-2`; `redo-2` lo devuelve; `quitarConsumo`, por id: no el más reciente). **Reemplaza al ⓘ por persona**; no volver a ponerlo. Un renglón por consumo: nombre, emoji y hora (28 dic 2026). Lista FIJA mientras se ve (`ui.ultFijo`).
- **CONFIRMACIÓN IMPLÍCITA al apuntar:** `View.flashConsumo(pid, prodId)` — destello corto (`transform`, no
  toca layout) sobre la cifra que cambió y sobre el total de la persona. Apuntar **no avisaba NADA** (ni toast
  ni animación) y un consumo fantasma quedaba con aspecto de dato legítimo. Es **quirúrgico** (la Vista dibuja
  → MVC intacto, igual que `anclarFila`). El keyframe anima el color hacia el acento (el `×N` es `--ink` en reposo). Lo llama el controller **justo después** de la acción
  —cuando el commit ya re-renderizó— y así no mete estado de animación en el Store. Respeta
  `prefers-reduced-motion`. **NO se usó toast con "Deshacer"** (descartado: dispararía en cada cerveza y tapa
  justo la zona donde se apunta).
- **TRES DECISIONES VISUALES DEL PM (dic 2026; detalle en DESIGN.md §2.1.2 y §2.11):**
  - **Un solo margen:** `.wrap` 20px y todo arranca ahí. En el detalle, "‹ Inicio" arriba y el nombre como título (28px, `.topbar.det`);
    "Asistentes"/"Balance"/"Estadísticas" son títulos a la izquierda con la flecha a la derecha. Cero líneas divisorias.
  - **Consumo sin recuadros:** fila `[emoji nombre][−][×N +]` de columnas fijas; el `+` teal clavado en el borde derecho. El nombre va en
    `.chip-nom` (se elide). En cero el `−` es invisible y su hueco NO suma. Cerrada (`.chip.has.ro`): la misma fila sin controles.
  - **Una cifra manda:** el total a 48px es lo único en ámbar. Quien debe = tinta plena + aro vacío; quien pagó = atenuado + ✓ teal.
    (Reemplaza la escalera anterior de montos y aros ámbar por fila y nombres en teal.)
  - ⚠️ **RECHAZADO, no volver a proponer:** quitar los recuadros de los íconos de la cabecera, la tarjeta de la primada activa, o el
    marco de las hojas. "Le quitan estilo": son parte de la identidad.
- **IDENTIDAD DE LA FILA EN DOS LÍNEAS (idea del PM, sep 2026; desde el 26 dic 2026 el subtexto dice QUÉ LLEVA cada quien, `subFila`; sin consumos, de dónde sale su monto: "Solo cover", "Sin cover" u "Organiza", nunca "Ahorrador"):** **nombre** arriba (`.asis-fila-id`, lleva
  `.saldado`), **rol / Anfitrión** como **subtexto** debajo (`.asis-sub`), ambos en `.asis-fila-stack`. Con el
  rol en la MISMA línea, un nombre de tres palabras se comía el ancho y envolvía; bajándolo, el nombre dispone
  de la fila entera. Mismo patrón que `.acc-id-stack`. *(El anfitrión lo dice la palabra, sin punto: 28 dic 2026.)*
- **COLUMNA DE MONTOS (regla de maquetación):** todo monto en lista lleva **ancho reservado + `tabular-nums`**
  (`.acc-amt{min-width:84px}`), y las filas sin círculo de pago (anfitrión, quien no debe) reservan la
  **columna vacía** (`.asis-pay-sp`) para no descuadrar la columna 48px. ⚠️ **El NOMBRE DE UNA PERSONA NO SE
  TRUNCA NUNCA** (decisión del PM, sep 2026): se probó elidirlo con "…" y es inaceptable — en esta familia
  muchos comparten el primer nombre ("Juan David", "Juan Carlos", "Juan Pablo") y `Juan C…` vuelve
  INDISTINGUIBLES a dos personas. El nombre **envuelve a dos líneas**; la fila crece y no pasa nada, porque la
  columna de montos ya tiene ancho propio. (El nombre de PRODUCTO sí se elide en el chip: ahí el **emoji es
  único por primada** —invariante— y desambigua.) En el informe, `.informe-kv` lleva `gap` (su gemelo `.bal-row` ya lo tenía): sin él, nombre
  y cifra **se tocaban** en el PNG que se comparte por WhatsApp.
- **Emoji ÚNICO por primada (regla enforced en datos):** dos productos de la misma primada NO pueden compartir un
  emoji REAL (el placeholder `•`/vacío sí se repite — "sin emoji"). Motivo: el **chip de consumo** muestra **solo el
  emoji** (`🍺 ×2`, sin nombre, `view.js`), así que repetirlo confunde. `addProducto`/`setIdProducto`(emoji)/`createPrimada`
  **LANZAN** si choca (helper `productoConEmoji`) → controller las envuelve con `tryAction`/try-catch + toast ("🍺 ya lo
  usa Costeñita — elegí otro").
- **SIEMPRE hay emoji (PM, dic 2026)** — `js/emojis.js`, sin red ni servicio de IA (instantáneo, gratis, sirve sin señal y da siempre lo
  mismo). Tolera tildes, plurales, tamaños y errores ("kosteñita x6"). Orden: lo que la familia eligió antes para ese producto → el propio
  de la marca → un relevo si está ocupado. **No** se recuerda un relevo ni un emoji que es el principal de otro producto. Marca nueva = una
  línea en `CATALOGO` (emojis hasta la versión 13; los tests avisan si pisa a otra). Los productos ya guardados no cambian.
- **Precio de la última vez** (`precioAnterior`): al escribir un producto se proponen su costo y venta más recientes. Solo si es el MISMO
  producto (`Emojis.mismoProducto`: Sprite y Coca-Cola comparten emoji, no precio) y nunca sobre lo puesto a mano.
- **Ya los vendimos** (`select.vendidos`, `vendidosChips`, Juan, 26 dic 2026): al agregar un producto (ficha, Configurar y asistente) salen a un toque los que ya se vendieron, los
  más pedidos primero, sin repetir ("Club" y "Club Colombia" son uno, con el nombre más reciente). En el alta llena los campos; en el asistente prende y apaga. ⚠️ No se mueven al tocarlos (en Configurar salen con "Agregar producto", o de una si no hay ninguno; el primer toque abre los campos). Con ellos a la vista el teclado no se abre solo.
- **La venta se propone** (`proponerVenta`, Juan, 26 dic 2026): al escribir el costo de un producto nuevo, la venta sale con $1.500 más
  (`CONFIG.margenSugerido`; puede subir a $2.000 en 2027). Nunca sobre una venta puesta a mano ni sobre el precio de la última vez.
- **Cuánto deja cada producto** (`View.margenNota`, 23 dic 2026): al escribir los precios dice "Cada uno deja $X" y avisa en ámbar si no deja ganancia o
  pierde; no bloquea (puede ser a propósito). También al crear una primada (`margenCorta`, al lado de los precios) y al copiar otra ("X: no deja ganancia"). Hubo un producto real vendido a su costo sin que nadie lo notara.
- **ASISTENTES: se confirman días antes** (Juan, 23 dic 2026). Agregar a alguien ese día es la excepción: la hoja "Agregar asistente" se queda como está.
- **Nombre bien escrito** (`Emojis.bienEscrito`): "pocker" → "¿Quisiste decir Poker?". Se PROPONE mientras se escribe (`.nom-prop`), nunca se
  cambia solo; solo opina sobre palabras del catálogo.
- Acciones nuevas van en `Store.actions`; selectores/derivados en `Store.select`. Nada de lógica en la Vista.
- **Precios tecleados:** siempre `Util.precio` ("5.000" son cinco mil), nunca `Number`. **Todo campo de plata** es `type="text" data-plata inputmode="numeric"` y muestra $ y puntos mientras se escribe
  (`ponerPuntos`, `Util.plata`; 27 dic 2026): se llena con `Util.peso`, nunca con el número pelado. ⚠️ Al escribir por código el navegador ya no manda `change`: lo manda el `blur` (`_sinAvisar`). **Mes de hoy** para decidir si una primada está en curso o en
  cobro: `Util.mesDeFiesta` (el mes también cambia a las 6 a. m.). **Un día que no existe** no se guarda ni borra el que había (`Util.fechaDe`).
- **Un solo término en toda la app para quien recibe la ganancia: "Tesorero".**
- **El organizador principal se LLAMA "Anfitrión" en la UI** (etiquetas, badges, tooltips, wizard, toasts). El término
  de DOMINIO/código sigue siendo `principal` (`rol:'principal'`, `organizadorPrincipalId`, `principalId`, `esPrincipal`,
  `informePrincipal`, `data-act="hacer-principal"`, etc.) — **solo cambió el texto mostrado**, no el modelo ni los ids.

## Protocolo de cambio (cumplirlo SIEMPRE antes de cada commit)
1. Si el cambio afecta el **esquema de datos** → subir `schemaVersion` + escribir migración + **tests primero**.
2. Si es **feature nueva** → verificar que cabe en la IA **list→detalle** (home ↔ detalle); si no, **pausar y consultar**.
3. Si es **UI** → el `Store.action` y `Store.select` correspondientes deben **existir y estar testeados** antes de que la Vista los use.
4. Ante cualquier **decisión de producto ambigua** → **preguntar, no inventar**.
5. Antes de cada commit: `node --check` (cada `js/*.js`), tests de migración + reglas, test e2e con `jsdom` (cuando exista UI).
6. Tests viven en `tests/`. El script de prueba se llama `npm test` ó `node tests/run.js`.

## Pruebas (correr antes de dar por terminado un cambio)
- **Antes de CADA publicación:** `npm test` (modelo, api, varios celulares, código ajeno, perfil, e2e) y `npx playwright test` (incluye `escenarios.spec.js`).
- **`tests/celulares.js`** (motor en `tests/simulador.js`): varios celulares con los módulos reales contra una nube en memoria, con cortes de señal, sesión
  vencida y noches al azar. Todo cambio en `js/api.js` o en lo que se sincroniza lleva su caso ahí. `APP_JS=<carpeta js>` la corre contra otra versión.
- **`tests/escenarios.spec.js`**: anfitrión apurado, links viejos y pantallas de 320 y 390px (nada se sale).
- Sintaxis: `node --check` sobre cada módulo en `js/`.
- Modelo/migración: alimentar datos v1/v2/v3 → v4 y verificar **forma, totales, ganancias y reparto**.
- **Invariante de inmutabilidad histórica:** test explícito de que cambiar el estado vigente no toca snapshots pasados.
- Flujo MVC (cuando haya UI): test e2e con `jsdom` por clics reales, re-consultando nodos tras cada render.
- **Tests con fecha: NUNCA hardcodear un mes/año.** Derivar lo esperado del dato (`Util.monthYear(p.mesContable)`),
  no de una cadena fija: un `/Junio 2026/` pasa verde solo mientras el reloj esté en ese mes y estalla al cambiar.
- ⚠️ **TRAMPA DEL ENTORNO — iCloud (RESUELTA moviendo el repo, oct 2026).** El repo vive en **`~/Developer/la-primada`**,
  FUERA de iCloud. **No clonarlo en `~/Documents` ni `~/Desktop`:** iCloud Drive los sincroniza y, con "Optimizar
  almacenamiento", macOS deja archivos **`dataless`** (0 bytes reales, ver `ls -lO`). Al pasar a un Mac nuevo
  (30 oct 2026) iCloud bajó solo 6 de 37 archivos del repo; se clonó limpio desde GitHub. Historia del síntoma:
  Al `require()` uno, Node **se cuelga para siempre esperando la descarga** — sin error y sin salida: el síntoma
  es `node tests/e2e.js` colgado ANTES del primer test (fue `form-data`, dependencia de `jsdom`). **NO es un bug
  del código.** Arreglo: `rm -rf node_modules && npm install` (es devDependency, no toca producción). Antes de
  culpar a un cambio por un e2e colgado, verificar con `ls -lO node_modules/<paquete>/lib/`.

## Despliegue
- El deployable es `index.html` + `js/*.js` + `manifest.json` + `sw.js` + `icons/`. GitHub Pages (rama `main`, root) publica solo.
- Tras push, Pages actualiza en ~1 min. Si no se ve el cambio, es caché: forzar recarga o `?v=N` en los `<script src>`.
- Token de deploy es del usuario; pedirlo solo cuando se necesite y nunca guardarlo en el repo.

### PWA (instalable, mobile)
- `manifest.json` (Primadapp, standalone, portrait, theme `#0d1716`, acento `#2DD4BF`) + íconos `icons/` (192, 512, maskable).
- **Service Worker `sw.js` — network-first** (red primero; caché de respaldo offline). No intercepta CDN/Supabase (van directo a la red).
  - ⚠️ **El `activate` NO hace `clients.navigate()`** (lo hacía: recargaba la página en pleno arranque → `GET / net::ERR_ABORTED`
    + doble booteo → **botones muertos al primer ingreso tras un deploy**, peor en iOS; evidencia en el trazado de red).
    La actualización ya está garantizada sin esa recarga por: network-first no-store (código fresco siempre) + chequeo de
    `version.json` (recarga si el build corriendo es viejo) + `controllerchange` (no-iOS). `activate` solo limpia cachés + `claim`.
- **`CACHE_VERSION` auto-versionado:** el hook git `pre-commit` corre `node scripts/stamp-sw.js`, que sella `CACHE_VERSION`
  con `fecha-hash` y re-stagea `sw.js`. Así **cada commit invalida el caché viejo** y el celular ve la versión nueva sin borrar caché.
  ⚠️ El hook vive en `.git/hooks/` (no se versiona): tras un clon nuevo, recrearlo o correr `node scripts/stamp-sw.js` antes de commitear.
- **Propagación de versión (modelo Otrofestiv):** `version.json` + `<meta name="build">` sellados cada deploy; la app compara
  el build INCRUSTADO (no `localStorage`, que podía "mentir") contra `version.json` no-store al abrir/volver de background → reload
  duro si difiere. **Con la app ABIERTA (oct 2026):** además chequea cada 2 min mientras está visible (y al volver
  la red), pero la recarga se aplica **solo cuando es segura** —sin hoja abierta, sin campo con foco y tras 15 s sin
  tocar la pantalla—; si no, reintenta cada segundo. Antes un teléfono con la app en pantalla (típico en plena
  primada) nunca tomaba un deploy. Recargar no pierde datos (Supabase + cola offline); solo se pierde la
  persona desplegada. Verificado simulando un build nuevo: recarga sola en reposo y NO recarga con un campo enfocado. **El Perfil muestra el build vigente** al pie, para confirmar a ojo qué versión corre en el celular.
  **Al abrir o volver a la app, si todavía no la tocaron, se actualiza de una** (dic 2026: antes esperaba 15 s y quien la usaba enseguida seguía en la vieja).
  Tope por versión: 3 intentos y luego uno cada 5 min.
- **Cold-start en iOS PWA — alto fiable (RESUELTO):** el fix nació por la tabbar "muy arriba" al lanzar; con la IA
  list→detalle **ya NO hay tab bar**, pero el principio del alto se conserva. CAUSA: en PWA standalone el viewport no está
  asentado en el cold-start → `100dvh`, `position:fixed;bottom:0` y hasta `window.innerHeight` dan un alto CORTO. FIX:
  **`.app { height:100vh }`** (pantalla completa fiable en standalone; el roto es `100dvh`), columna flex con **`.app-scroll`
  como único hijo** que llena el alto. Otrofestiv no lo sufre por ser app **nativa Capacitor** (viewport fijo).
  **Pendiente: re-verificar en iPhone real el cold-start sin tab bar** (verificado por código/Playwright: `.app-scroll` llega al borde).

## Roadmap
- [x] Paso 0: arquitectura MVC + migraciones, verificada con tests.
- [x] Paso 1: dominio Primadas (crear/listar/seleccionar/renombrar/borrar) + migración v2→v3.
- [x] Paso 2: **modelo v4 definitivo** — capa de datos (config/util/store), migración v1→v4 tolerante,
      selectores + acciones + invariantes, todo con tests. *(UI pendiente.)*
- [x] **PASO 1:** split del `index.html` a shell + `<script src>` (config→util→store→view→controller) + `view.js`/`controller.js`
      mínimos cableados al modelo v4 (migra localStorage al abrir). Sin tabs todavía.
- [x] **PASO 2:** UI Tab **Primadas** (corazón): crear/seleccionar primada, organizadores/principal, asistencias, consumos (±),
      cover automático por tipo con exoneración, resumen de ganancia + informe del principal. Verificado en navegador real
      (Chrome) + e2e con jsdom (clics reales). Personas/Ajustes mínimos tras el engranaje como prerrequisito.
- [x] Historial **dentro del tab Primadas** (no es tab aparte): la activa arriba, las pasadas debajo (lista con
      nombre, fecha, recaudo y ganancia, ordenadas por fecha); tap abre cualquiera. Abrir una vieja muestra sus
      **snapshots congelados** (cover y precios de cuando se creó), no se recalcula con valores de hoy.
      Verificado en navegador real. Abonos y "quién debe" ya integrados en el detalle.
- [x] Directorio de personas en UI (pantalla propia tras el engranaje): alta, edición de nombre, cambio de estado
      ahorrador↔invitado (vigente, sin reescribir snapshots), llave `breB`, y nº de primadas donde aparece.
      Verificado en navegador real (INVARIANTE #1: misma persona, dos primadas, dos snapshots distintos).
- [x] **HECHO (sesión dedicada) — Backend Supabase** (localStorage → nube; OTP por código, RLS, híbrido, arranque limpio).
      **Fase A HECHA:** modelo v6 (consumos-como-filas) + RLS (ver anon / editar autenticado / admin en settings·personas /
      cerrada solo-lectura, verificado) + gate invertido + editor sembrado (jdvlazio admin).
      **Fase B HECHA:** sync en vivo (Postgres Changes + snapshot/incremental + reconexión), verificado contra Supabase real
      (INSERT/DELETE en vivo entre clientes; DELETE entregado por id por el gotcha de RLS).
      **Fase C HECHA:** (C1) cola de reintento OFFLINE persistente (tránsito, separada del dominio; flush al reconectar;
      descarta rechazos definitivos); (C2) AUDITORÍA (hora + quién apuntó; hoy en "Lo último");
      (C3) PRESENCE ("X está apuntando", auto-coordinación). **Migración Supabase COMPLETA.**
      Auth por **CÓDIGO OTP** (no solo magic link): plantilla de email con `{{ .Token }}` + `signInWithOtp` sin `emailRedirectTo`.
- [x] **HECHO — Refactor de IA: LISTA→DETALLE (estilo Tricount).** Reemplaza el tab bar por home (lista) + detalle
      (operación). **Fase 1:** `ui.view {home|detalle}`, topbar dinámica, back stack (`pushState`/`popstate`), home con
      hero+historial, "+" único de creación. **Fase 2:** Balance pasa de seg-nav a **panel inferior** (`toggle-balance-panel`,
      default por estado); presencia/offline gateados al detalle. **Fase 3:** **Ajustes planos** (`ajustesSheet`, sin tabs);
      se elimina el gear de 4 tabs (`overlaySheet`/`calendarioBody`/`primadaConfigTab`); ··· del detalle = `configPrimadaSheet`.
      **Fase 4:** **"···" por primada en el home** → Reabrir/Eliminar (sin swipe). Verificado: 192 modelo · 78 api · 181 e2e ·
      36 Playwright. **Pendiente:** reubicar "Fondo" (placeholder) y verificación en iOS real del cold-start sin tabbar.
- [ ] Tab "Próximamente" (placeholder). *(Resumen y Fondo ya muestran placeholder en PASO 2.)*
- [ ] **Futuro:** módulo de **Ahorro/Tesorería** (aportes mensuales, retiros, préstamos, inversiones, actividades extra).
- [ ] **Futuro:** cierre de año / liquidación por persona (aún NO; el año es solo etiqueta).
- [ ] **Futuro:** **costo fijo de rifa/premio.** Hoy la rifa se modela como producto con `costoNeto = 0` (ganancia bruta);
      el descuento del premio (costo fijo, no por unidad) lo manejará el módulo de tesorería futuro.

## Decisiones de producto ya tomadas
- **La Primada = la app entera.** No hay natilleras ni contenedor anual; el año es etiqueta derivada de `mesContable`.
- Las reuniones mensuales son **primadas**; el nombre se **autosugiere de los organizadores** pero es **editable**.
- **Directorio de personas** en la raíz; cambian de estado sin perder historia. La **asistencia** congela `estadoEnEseMomento`.
- Ganancia = **cover + margen**, repartida en **partes iguales** entre **asistencias ahorradoras**; **lo indivisible queda en el fondo**.
- **Organizadores y principal:** sin cover, consumen normal, su margen va al fondo. El **principal siempre es ahorrador**,
  recibe los pagos (llave `breB`), **recupera su costo neto** y **entrega solo la ganancia al Tesorero** (saldo del principal = 0).
- **Cambiar de anfitrión deja al anterior como organizador, sin cover** (como Ana y Caro); la confirmación lo dice. Si fue un error,
  **"Ya no organiza"** en su pantalla de Configurar lo vuelve asistente y paga cover (Juan, 23 dic 2026).
- **Reembolso al anfitrión = todo el costo de los productos** (`costoNetoTotal`), igual en el Balance y en el informe.
- **`coverExonerado`** existe como override manual (cortesía/niños), además del cover-free por rol. **La cortesía se
  edita desde "+ Exonerar cover"** al pie de Configurar › Asistentes (junto a "+ Agregar asistente"): abre una hoja
  (`exonerarSheet`) con los asistentes que PAGAN cover, en los botones de nombres del Anfitrión (`.wz-gente`); tap = exonerar/cobrar (toggle, `toggle-exonerado`).
  **Ya NO se decide al agregar** (el doble botón "Agregar / Sin cover" era confuso) **ni hay toggle por fila** (metía
  "Sin cover" en cada asistente). En la lista de Configurar, **solo el exonerado** sale en la línea "Sin cover: X"
  ("muestra la excepción, no la regla").
- **`aportadoPor`** por producto (default = principal) permite que un co-organizador frontee productos.
- **Cover "fijo" = un único valor vigente** (ahorrador/invitado), **editable hacia adelante**; sugerido inicial
  **$15.000 / $10.000**. El cover de una asistencia (`coverDe`) se **DERIVA según el estado**: primada **ABIERTA →
  usa el cover VIGENTE** (`settings.cover`, en vivo) → editar el cover en Perfil refleja los totales de **todas las
  abiertas al instante**, sin depender de re-sellar/persistir un snapshot por primada (robusto ante recargas);
  primada **CERRADA → usa su snapshot CONGELADO** (`primada.cover`, historia, INVARIANTE #4). **Una primada que ya está EN COBRO no cambia de precio:** `setCover` le deja
  antes el cover que tenía (`coverPropio`), y reabrir una cerrada conserva el suyo. **Un cover vacío o negativo no se guarda** (queda el que
  había; $0 se escribe con un 0). El **snapshot se sella
  al CERRAR** (`cerrarPrimada` copia el cover vigente). `setCover` solo guarda `settings` + re-render (no toca primadas).
- **REGISTRO DE PRIMADAS PASADAS (v7) — `coverPropio` + estado histórico.** Para anotar una primada de un mes anterior
  (cuando el cover y los estados eran otros): **cover PROPIO** (`setCoverPrimada` → `primada.cover` + `coverPropio=true`;
  `coverDe` lo usa **aunque esté abierta**; `cerrarPrimada` NO lo pisa; default false = se comporta como cualquiera) +
  **estado EN ESE MOMENTO por asistente** (`setEstadoEnEseMomento` corrige el snapshot histórico de una asistencia —
  p.ej. alguien que era invitado y hoy es ahorrador; respeta INV#2, **no toca el directorio** → INV#1 intacta). UI:
  fila **"Cover"** en Configurar (adentro, "Cover de ese mes") (el estado de entonces, en la pantalla de cada persona), visible SOLO si `mesContable < Util.currentMonth()` (mes pasado).
- **PRODUCTO NUEVO DESDE LA FICHA DE UNA PERSONA (fricción en primadas reales, oct 2026).** Agregar un asistente
  era obvio ("+ Agregar" a la vista), pero agregar un producto solo existía escondido en ⚙ Configurar › Productos.
  El caso real es "alguien pide algo que no estaba": la ficha de esa persona lleva **"+ Producto nuevo"** al pie de
  la rejilla → hoja `addProdSheet` (mismo formulario y mismos ids `pn-*` que Configurar, hereda la autosugerencia
  de emoji) cuyo botón dice **"Agregar y apuntar 1 a {persona}"**: crea el producto y le apunta 1 en el mismo
  gesto (`addProducto` ahora **devuelve el id**). El producto entra **al final del catálogo** → no mueve la rejilla.
  La hoja pregunta "¿Qué pidió Eddie?" con los ya vendidos; los campos salen al tocar uno o con "Otro producto" (27 dic 2026). "Pagar ›" va en el mismo renglón que "+ Producto nuevo".
  Configurar › Productos sigue igual (ahí se edita precio/costo y se agrega sin apuntar).
- **ALTA EN LÍNEA DE UN ASISTENTE NUEVO — el default es INVITADO (auditoría de producto, sep 2026).** Agregar
  a alguien que no está en el directorio costaba **9 toques y 3 pantallas** (hoja → Ajustes → alta → volver),
  en el momento de **mayor presión** del anfitrión (alguien parado al frente pidiendo cerveza). Peor: el form
  de Ajustes trae **"Ahorrador" preseleccionado** en un `<select>` que nadie abre → el recién llegado entraba
  al **REPARTO** y pagaba el **cover equivocado**, sin que nadie lo notara (único hallazgo con consecuencia
  económica). Hoy la hoja "Agregar asistente" lleva `altaInline`: **nombre + estado en CHIPS (Invitado por
  defecto) + Agregar**, sin salir de la hoja, y la persona **entra a esa primada de una**. El estado va en
  chips **porque la elección tiene que VERSE**. *(El alta de Perfil › Personas conserva su default ahorrador: ahí se dan
  de alta los de la natillera.)* ⚠️ El campo se **limpia ANTES** de mutar: cada acción commitea y el commit ya
  dispara render con el `ui` de ese momento.
- **POR COBRAR EN EL HOME — la deuda no puede desaparecer al cerrar (auditoría de producto, sep 2026).** Una
  primada **cerrada con saldo pendiente** se veía en el home **idéntica** a una cobrada al 100% (dot gris +
  ganancia): la única forma de acordarse era entrar y desplegar el Balance, y al mes siguiente esa plata se
  olvidaba. Hoy la ficha **Por cobrar** del inicio dice total y personas (y abre la hoja), y en **Primadas** la fila dice "faltan $X" en vez de la ganancia (28 dic 2026).
- **EL LOGIN DICE A QUÉ VENÍA Y NO SE COME EL TOQUE (auditoría de producto, sep 2026).** El gate invertido
  abría una hoja **muda** ("Entrar · Te enviamos un código") y **descartaba la acción**: el anfitrión tocaba
  `🍺 +` en la fiesta, veía una pantalla de correo sin explicación y, al volver, la cerveza **no estaba
  apuntada**. Hoy `pedirLogin(b, act)` guarda **por qué** saltó (`ui.loginMotivo` → título **"Entrá para
  apuntar"** + copy *"Te enviamos un código al correo; pegalo acá."*) y **cómo repetirlo**
  (`ui.intentoSel`, un **selector** —no el nodo: tras el login la app recarga y re-renderiza—). Al volver con
  sesión, `reanudarIntento()` **re-dispara el click real**. Solo se repiten las **frecuentes y de un toque**
  (`item-plus`, `item-minus`, `toggle-pagado`, `add-asistencia`): las **destructivas NO** se repiten solas.
- **¿QUIÉN VA A LA PRÓXIMA? (dic 2026).** `select.porVenir(p)`: abierta, sin consumos y su día no ha llegado (sin día: solo un mes futuro).
  **Solo pregunta si tiene DÍA** (`preguntaVas`; Juan, 22 dic 2026): con el mes solo es una tentativa → "Sin día" en el inicio (en Primadas, su mes) y "Poné el día…" en el detalle.
  Su detalle NO tiene Balance ni "Enviar cuenta" (mostraba "Por cobrar" de algo que no pasó): pregunta "Felo, ¿vas el 23 ene?" → Voy / No
  voy, y listas Van / Sin responder / No van. **"Voy" = asistencia normal**, así la lista ya está armada esa noche. "Sin responder" = ahorradores
  + quienes fueron a una de las dos últimas. Quien organiza o ya pagó no se quita solo. "Preguntar en el grupo" comparte primada.app.
  El primer consumo o la llegada del día la vuelven una primada normal. Responder pide login (escribe).
  Las filas no se abren (nada que apuntar ni pagar). **Vale la última respuesta** entre celulares, pero un "No voy" que llega tarde no quita a
  quien ya pagó u organiza, ni a nadie si la primada ya empezó (`resolverNoVan`). La de este mes SIN día no pregunta: ofrece "Poné el día…"
  al final, y tras el primer consumo ese botón deja de verse pero CONSERVA SU HUECO (quitarlo corría los productos bajo el dedo). La que viene nunca cae en Pasadas ni es molde de "Igual que".
- **LA LLAVE ANTES DE LA PRIMADA (`llaveCard`, Juan, 26 dic 2026):** a quien recibe los pagos y no tiene llave se le pide en el detalle de la que viene y en la
  tarjeta grande. ⚠️ **El día se acuerda por WhatsApp:** no reproponer votar fechas en la app.
- **HORA Y DIRECCIÓN (Juan, 26 dic 2026; `citaCard`, `citaHoy`).** Se ponen en Configurar › Fecha y lugar. La hora la ve cualquiera; **la dirección, solo quien entró**: es
  la casa de alguien y cualquiera con el link lee `primadas`, por eso vive en `lugares` y la primada solo dice `conLugar`. No va al historial ni a las copias, y desde las 6 a. m. del día
  siguiente la base ya no la entrega y se borra. Sí viaja en "Preguntar en el grupo" y en "Agendar". "Agendar" (Google Calendar) no sale en iPhone: ahí no se puede llegar al Calendario. Cambiar el día NO la borra en el acto (al corregir la fecha se pasa por días vencidos).
  El mismo día, el título dice "Hoy, 7:30 p. m." (sin hora, "Hoy, sábado 19 de diciembre") y debajo solo va la dirección, o la línea para ponerla o para entrar a verla; sin nada de eso, ningún renglón.
  Si esa línea llega o se va desde otro celular, el scroll lo compensa y por 700 ms no entra ningún consumo.
- **ELIMINAR Y RECUPERAR: SOLO ADMINS (Juan y Paulis; 26 dic 2026, `supabase/primadas_admin.sql`).** Lo impone la base; la app solo esconde (`ui.admin`). Lo eliminado queda 30 días al final de
  Primadas con "Recuperar", que la trae con sus consumos (la dirección no vuelve). Una primada que reaparece en otro celular se lee entera (`refrescar`), o la cuenta saldría de menos.
- **AVISOS DEL CELULAR (dic 2026).** Los programa el MISMO teléfono con el plugin LocalNotifications de la app instalada (`js/avisos.js`), sin
  servidor ni Firebase: en la web no existen. `select.avisosDe` dice cuáles: "¿Vas?" (5 días antes, si no respondió), "Es hoy." (si va) y
  "¿Ya pagaste tu cuenta?" (al día siguiente; a los 7 días, uno más y último: "¿Todavía te falta pagarla?"), a las 11 a. m., solo con día puesto. Al anfitrión, uno solo (Juan, 26 dic 2026): al día siguiente, si alguien le debe, "¿Ya enviaste la cuenta de cobro?" (`cobro`, abre la primada). El teléfono solo sabe lo que vio la última vez que
  se abrió la app: por eso el de pago PREGUNTA y no dice cifra. Al salir de la app se programan ya, sin espera. Antes del permiso del teléfono sale UNA vez la hoja
  "¿Te avisamos de las primadas?" (`avisosSheet`): al elegir el nombre, al responder, tras "Ya pagué" o al abrir la app si ya tenía nombre (nunca en plena fiesta). "Ahora no" no insiste; se
  prenden y apagan en el Perfil. **En cascada** (Juan, 22 dic 2026; `siguientePregunta`): mirar no pide nada; al escribir pide correo → se cumple lo que tocó → quién sos → avisos.
  **La rifa** (Juan, 26 dic 2026), solo a ahorradores: el día 1 (salen los números) y el día que juega, con su número si el celular ya lo vio (si no, "Mirá tu número"). Con la fecha sin confirmar no se dice "Hoy juega".
  Llegada real confirmada por Juan en iPhone (22 dic 2026); en Android falta.
- **TUS GANANCIAS (dic 2026).** Ficha del inicio, solo para quien ya entró a un reparto → hoja con cada primada cerrada, las que faltan por
  cerrar y la ganancia del fondo (`select.gananciasDe`; año más reciente con algo; estado de ENTONCES).
  **Con la sesión y el correo confirmado** (29 dic 2026; `gananTodo`, `ui.ahorro`) suma todo: Inversiones, Primadas (se abre), Rifa y calendarios, Préstamos, y la ganancia de todos. Lo da `mi_recap` (`yo.de`), solo lo propio,
  y no se guarda en el celular. Lo de las primadas sale siempre de la app. Mientras llega dice "…"; si no llega en 4 s, solo las primadas, como a los demás.
- **TU AHORRO (Juan, 30 dic 2026; `miAhorro`, `ahorroSheet`).** Para quien ahorra y tiene el correo confirmado, la ficha y la hoja "Tus ganancias" pasan a "Tu ahorro": cuánto tiene y de dónde sale (Traías + Ahorraste + Ganaste − Retiraste). Los meses y
  las ganancias se abren adentro, uno a la vez. Lo da `mi_recap` (`mio`, de `publico.suyo`, que arma la Administración): solo lo propio, y no se guarda en el celular. Lo que traía sale de la resta; si no cierra o está dañado, queda "Tus ganancias". A los demás no les cambia nada.
- **YA NO PARTICIPA (`Persona.oculta`, Juan, 23 dic 2026).** Para quien dejó de venir (exparejas de primos): nunca se borra a nadie. Sale de las listas
  para ELEGIR gente (`select.personasVigentes`: anfitrión, organizadores, asistentes, "Igual que", "¿Quién sos?") y de "Sin responder". El recap, sus
  primadas, las cuentas y las estadísticas quedan idénticos; el "¿Quién sos?" del recap sí la muestra. Se cambia en Perfil › Personas (pregunta antes); quedan en "Ya no participan".
  Una lista nueva para elegir gente usa `personasVigentes`, no `personasOrdenadas`.
- **DESCARTADO por el PM (22 y 26 dic 2026), no volver a proponer:** "Otra igual" en el inicio (casi todo son rondas distintas) · que la pantalla no se apague · "Van N" de cada producto · pago por parejas · foto de cada primada · mensaje de cobro para todo el grupo · gastos de la primada (cada producto
  ya lleva su costo) · código QR para entrar.
- **ENVIAR LA CUENTA ≠ CERRAR LA CUENTA (fricción en una primada real, oct 2026).** Son dos acciones
  independientes: **enviar** (`compartir-informe` → PNG por WhatsApp) sirve **en cualquier momento**, abierta o
  cerrada; **cerrar** solo congela consumos y no envía nada. "Compartir informe" vivía **al fondo del panel de
  Balance** —colapsado por defecto en una abierta— y **junto a "Cerrar la cuenta"** con el mismo aspecto: nadie lo
  encontraba ni entendía que sirve antes de cerrar. Hoy es un **botón primario `.cobro-cta` bajo el chip de
  Balance, visible con el panel colapsado**, con el texto según el momento: con deuda —abierta **o cerrada**, porque cerrar no cobra— **"Enviar cuenta de cobro"** (sin el monto: el chip de encima ya lo dice), abierta sin deuda **"Compartir cuenta"**, cerrada y cobrada **"Compartir acta"**. "Cerrar/Reabrir la cuenta" queda
  **solo al pie del panel**, separado por aire (`.cerrar-zona`), en una línea sin caja; qué hace lo dice la pregunta al tocarla (28 dic 2026). En la imagen, la
  nota de una abierta pasó de "Provisional — se confirma al cerrar" (se leía "todavía no paguen") a **"Cuenta al
  sáb 25 oct · 9:40 p. m."** (`cuentaAhora()`, el momento en que se genera). No vuelve a la topbar: ahí se
  tocaba sin querer mientras se operaba.
- **LA LLAVE SE PIDE ANTES DE ENVIAR LA CUENTA (oct 2026).** Si alguien debe y el anfitrión **no tiene llave
  Bre-B** (ni en la primada ni en su ficha, `View.llaveDe`), tocar "Enviar cuenta de cobro" abre primero la hoja
  `llave` ("🔑 Llave Bre-B de {Anfitrión}") con **"Guardar y enviar"** y **"Enviar sin llave"**. Se guarda en la
  **primada** (`setLlavePrimada`, snapshot `pago.breB`) **y en la ficha del anfitrión** (`setBreBPersona` → RPC
  `set_llave_persona`), así no se la vuelve a pedir en sus próximas primadas. Se acepta aun con la cuenta cerrada.
- **"IGUAL QUE {LA ANTERIOR}" EN EL ASISTENTE (oct 2026).** El paso 1 ofrece copiar la primada más reciente con
  gente (`primadaAnterior`): sus productos con precios y sus asistentes ya marcados, en UNA pantalla titulada "Igual que Ana y Caro"
  (anfitrión —fila que abre los nombres, `wz-elegir`—, calendario, asistentes en botones, resumen de productos). `createPrimada({asistentes})`
  los mete en un solo commit con su estado vigente como snapshot. NO copia organizadores (se asignan en Configurar).
  Si la fecha es futura (`porVenir`) entra SOLO el anfitrión: a los demás se les pregunta (Juan, 22 dic 2026).
  Si es de este mes, pide el día: sin él no se sabe si marcar gente o preguntar.
- **CINCO MEJORAS DE UX (dic 2026, aprobadas por el PM con antes/después).** Detalle visual en DESIGN.md.
  - **Cobrar primero:** ver Balance arriba.
  - **Apuntar una ronda:** `rondaSheet` (botón fijo abajo en la fiesta; al corregir después, link sobre la lista) → **mezclada** (26 dic 2026): cada producto para los suyos (`ui.ronda.sel` = `persona|producto`; gente y productos FIJOS desde que se abre, `fija`) →
    `Store.actions.apuntarRonda(primadaId, prodId, personaIds)` (1 fila por persona, ignora repetidos y no asistentes, nada si
    está cerrada; devuelve cuántos). 5 personas: de 10 toques + 7 scrolls a 8 toques. La ficha por persona no cambia.
    **"Otra igual"** (23 dic 2026) deja marcada la ronda anterior, con su mezcla, de esa primada (`ui.rondaUlt`, no se guarda) para revisar y apuntar; **"Todos/Ninguno"**.
  - **UNA lista de deudas, por PERSONA** (hoja `cobrarSheet`): la deuda por
    primada se lee en la fila de la primada ("faltan $77.500"). `primadaDe(p)` → "Primada de Sofía".
  - **CADA CORREO ES UNA PERSONA, PARA SIEMPRE (Juan, 26 dic 2026; `profiles.persona_id`, `supabase/perfiles.sql`, `cargarPerfil`).** Al entrar por primera vez la app
    pregunta UNA vez "¿Quién sos?", lo confirma con el nombre y queda con la cuenta: vale en todos sus celulares. Sin "Cambiar". Un nombre con dueño no se ofrece. Si se eligió mal,
    solo un admin lo suelta (Personas › "Entra con … · No es suyo") y la app le vuelve a preguntar. A quien ya había elegido en su celular se le propone ese nombre ("¿Sos X?"); nunca se une solo: pudo ser el recap de otra persona. Sin entrar no hay saludo ni cuenta
    propia (los links de cobro y el recap siguen abriendo). `ui.yo` / `laPrimada_yo` es solo la copia del celular (para saludar sin señal) y `laPrimada_yoDe` dice de qué cuenta es.
    Decide el saludo y la tarjeta grande; los permisos van en el rol, nunca en la persona.
    **Se confirma una vez (29 dic 2026; `profiles.persona_ok`, `confirmar-persona`):** Juan o Paulis dicen "Sí, es su correo" en Personas. Sin eso no se le muestra a nadie nada de su ahorro. Si la cuenta cambia de persona, se confirma de nuevo (lo impone la base).
  - **NADA SE DICE DOS VECES (auditoría de duplicados, dic 2026):** la tarjeta de la primada no repite lo que se debe; todos
    pagaron lo dice SOLO el Balance; un solo nombre, "Cerrar la cuenta", y un solo botón a la vez (al pie del
    Balance; arriba solo si está plegado y todos pagaron, así marcar el último pago no mueve la lista); la cuenta de una sola deuda no repite el monto. **Mi consumo en vivo** (`View.enVivoDe`/`miConsumo`) sale en la tarjeta de
    la primada en curso y por eso el inicio se suscribe a los consumos (`sincronizarVivo`) mientras se muestra.
  - **LAS PREGUNTAS SON DE LA APP (27 dic 2026; `preguntar` en el controller, `preguntaSheet` en la Vista):** nada de `confirm()`, que salía gris y con "Cancel" y "Ok". Una hoja con la pregunta, una línea con lo que pasa y un
    botón que dice la acción ("Quitar a Eddie", en `--alert` si algo se pierde). Vive en `ui.pregunta`, encima de la hoja abierta: "Cancelar" y "atrás" vuelven a ella donde estaba. Lo que sigue va en la función que recibe, nunca después.
  - **Configurar sin riesgo:** lista de filas; nada destructivo en la primera pantalla (`config-sub`, `config-persona`). Los nombres viven en su fila **Asistentes** (27 dic 2026), en botones (`.wz-gente`, como "¿Quién sos?") y con "Sin cover: X" al pie del grupo; cerrada, como texto.
  - **GUARDIÁN DE DOBLE TOQUE (`toqueCaidoEnOtro`, controller):** descarta un toque en el MISMO punto (<24px, <350 ms) si el
    control ya es OTRO (hoja que se cerró o cambió bajo el dedo). Medido sin él: el segundo toque de "Apuntar" cambiaba el pago
    de otra persona (24 de 45) y en Configurar pasaba a alguien de ahorrador a invitado. Repetir sobre el mismo (+1 +1) pasa.
    En Playwright, dos controles distintos en el mismo punto necesitan 360 ms entre clics.
  - Cambiar de anfitrión **confirma** con los dos nombres; cambiar el estado de alguien en la primada avisa con toast; la
    ronda a quien ya pagó lo NOMBRA en el aviso (no lo vuelve a poner en deuda: eso lo decide el anfitrión).
- **ANTES DE ENVIAR LA CUENTA (Juan, 26 dic 2026; `select.sinApuntar`):** con la fiesta pasada y la cuenta abierta, encima del botón dice "Sin nada apuntado: Pilar y Rosa" (sin el anfitrión ni quien ya pagó). Solo informa. ⚠️ Conserva su alto al marcar pagos (`.sin-ap`).
- **COPIAR EL MONTO** (`copiar-monto`): quien paga copia la llave y el número pelado (31500), uno por primada si debe en varias.
- **LO QUE YA PAGASTE (Juan, 26 dic 2026; `select.pagadasDe`):** "Al día" en el saludo es un botón que abre "Pagaste en {año}": el total, en cuántas primadas y cada una (los años anteriores, debajo); tocar una muestra el detalle. No suma nada al inicio.
- **LA CUENTA DE CADA PERSONA (oct 2026).** "Por cobrar" del home es la lista **por persona**
  (`deudoresPorPersona`) → hoja `cuenta` (`cuentaDe`): lo que debe en cada primada, la llave Bre-B del anfitrión de
  CADA una, "Ya pagué" por primada y "Enviar cuenta de cobro", que manda una IMAGEN de esa cuenta como la del informe (`shareCuenta`, `cuentaTemplateHTML`; Juan,
  28 dic 2026: antes era un texto con el link de la app). Los links `?cuenta=<id>` ya enviados siguen abriendo la hoja. Mismo universo que `deudasPendientes` (solo las que están en cobro) → la fila y la
  hoja dicen la misma cifra, y no se ofrece "Ya pagué" sobre una cuenta que sigue creciendo. Autosirve al deudor.
  **CÍRCULOS EN "POR COBRAR" (22 dic 2026, pedido de Juan):** cada fila de la hoja marca el pago (`cobrar-pagado`, sobre la primada de ESA fila);
  el nombre sigue abriendo la cuenta. Quien debe en varias lleva un círculo por primada (cada una se le paga a otro anfitrión). ⚠️ La lista
  queda FIJA mientras se ve (`ui.cobrarFijo`): quien paga sigue en su sitio con ✓ y se deshace con otro toque; sale al cerrar la hoja. Un cambio de
  otro celular sostiene el círculo del medio y, si algo se corrió, no acepta pagos por 700 ms (`sostenerCirculos`). Cerrar el login sin entrar
  olvida el toque pendiente.
  **Para quien PAGA** (dic 2026: es su cuenta o llegó por el link, `ui.cuentaLink`): "Hola, X", llave + "Ya pagué" grande primero y el
  detalle debajo, sin "Enviar cuenta de cobro". Si la mira otro, "Ya pagó" es el mismo círculo de Por cobrar (28 dic 2026; `ui.cuentaFijo`: lo marcado queda en su sitio y se deshace con otro toque): nadie habla por quien debe. La hoja Pagar, igual: "Cuenta de Eddie", "Bre-B de Caro" y el mismo círculo (`marcar-pagado`), sin cerrarse. ⚠️ La cuenta de otro es LA MISMA hoja desde Por cobrar que desde la primada (N48): si cambia una, cambia la otra.
  ⚠️ El nombre se EDITA con el + ("Ana + Caro"): a Juan le gusta mucho más así; no reproponer cambiarlo por "y".
- **CUATRO MEJORAS DE COBRO (22 dic 2026, pedidas por Juan tras ver el antes/después).**
  - **"Te deben":** quien organizó lo ve en la tarjeta grande (total y personas) y al tocarla, la hoja con los círculos: lo suyo arriba, lo "De otras
    primadas" debajo (`filasCobrar(ui, mias)`); nadie sale dos veces. La lista queda fija mientras se ve, también con todo cobrado.
  - **Llave que falta:** quien organiza ve "Falta tu llave Bre-B · Ponerla" (`open-mi-llave`: guarda en todas sus primadas en cobro sin llave y
    en su ficha, sin enviar nada). A quien debe se le ofrece "Pedirle la llave" (comparte primada.app) y "Ya pagué" pasa a secundario.
  - **"Avisó que pagó · 20 dic"** bajo el nombre en el Balance si el pago lo marcó quien debía (`esPropio`: es su celular o su link).
    Los círculos marcados por otro no lo ponen. Solo informa: sigue siendo todo o nada.
  - **Entrega al Tesorero (`select.entregaDe`, `setEntrega`):** con todo cobrado, fila con círculo en el Balance y recordatorio en el inicio de quien
    organizó. Es UNA entrega (supuesto dicho a Juan, sin confirmar). Guarda el monto: si la ganancia cambia, vuelve a pendiente y dice "Ya diste $X".
    De primadas viejas no se avisa: el recordatorio es solo de la activa o de las que acaba de cobrar ahí.
- **LA RIFA (Juan, 23 dic 2026; `supabase/rifa.sql`, `select.rifa`, `rifaSheet`).** El último viernes del mes, con la Lotería de Medellín. **Nadie la sortea:** la base lo hace
  sola con un reloj (`pg_cron`, `rifa_al_dia()`) que **solo corre cuando toca**: el día 1, y las dos noches del sorteo, que el día 1 deja agendadas (`rifa_agendar`). El 1 da a cada ahorrador un número de dos cifras (azar criptográfico, distinto, nunca el del mes pasado), toma la
  fecha del calendario oficial (un festivo la corre y no siempre igual) y desde las 11 p. m. lee el resultado. Gana quien tenga las dos últimas del premio mayor. La app solo LEE:
  nadie puede cambiar un número desde un celular. **Cinco fuentes** (la oficial y otras cuatro): vale la oficial si otra coincide —sola, desde las 8 a. m. del
  día siguiente— o, sin la oficial, dos que coincidan y ninguna que contradiga. Si no hay certeza no adivina: se anota desde el panel con `rifa_anotar`. **Candado** (`rifa_candado`): un número dado
  o un resultado anotado no se cambia ni desde el panel. El keep-alive de GitHub la vigila (`scripts/vigilar-rifa.sh`; solo del 1 al 3 y del 21 en adelante) y queda en rojo si faltan números o resultado. Empieza en enero de 2027.
  Si nadie tenía el número, **se acumula** para el mes siguiente (Juan, 23 dic 2026): "Sin ganador: se acumula". **En diciembre no pasa al otro año: se reparte como ganancia entre quienes pusieron, según cuánto puso cada uno** (Juan y Paulis, 29 dic 2026): "Sin ganador: se reparte" y enero empieza de cero. A quien entró se le dice el acumulado. El simulador de la base no está en `npm test`.
  **Quién juega (Juan, 29 dic 2026; `supabase/rifa_requisito.sql`, se corre DESPUÉS de `rifa.sql`, y otra vez si `rifa.sql` se vuelve a correr).** Para jugar la de un mes hay que tener ahorrado el ANTERIOR a más
  tardar el día del sorteo; el propio mes no se exige. Los números se dan igual, a todos los ahorradores. La base guarda sola a las 11 p. m. quiénes estaban al día (`rifas_juegan`) y con eso decide `sorteo.ganador`:
  lo que se anote después no cuenta. Si el número era de alguien que no estaba al día, **"Sin ganador: se acumula"**, sin nombrar a nadie. Quien jugó paga la rifa de ese mes aunque ahorre tarde; quien no, solo la
  administración. Lo que le falta a cada quien (`miRifa.faltan`) solo se le entrega a esa persona y con su correo confirmado. Prueba de la base: `tests/rifa-base.mjs` (fuera de `npm test`).
  **El día antes**, a las 11 a. m., el aviso `rifaFalta` a quien le falte ("Mañana juega la rifa"); a esa persona no se le manda el del día, porque el celular no sabe si ya se puso al día.
- **EL RELOJ (24 dic 2026, Apple Watch y Wear OS).** Persona → producto, para apuntar consumos. Las apps viven en `~/Developer/Primadapp-native/reloj` (fuera de este repo); acá está lo que usan de la
  nube: `reloj_enviar` (`supabase/reloj.sql`: cada envío entra entero o no entra, y repetirlo no duplica) y la función `watch-auth`, que le da al reloj un pase de un solo uso
  para la cuenta que está abierta en el teléfono. **Nunca se comparte la sesión del teléfono.** En Wear OS se entra solo desde el teléfono (Google prohíbe pedir el usuario en el reloj).
  Las reglas de "cuál es la primada en curso" están repetidas en los relojes: si cambian acá, cambian allá (casos en `reloj/casos`).
  **Administración en el reloj (31 dic 2026):** sin primada en curso, los admins ven Ahorro (quién falta) y Calendarios (quién debe). El reloj no hace cuentas: la función `reloj-fondo` usa los MISMOS módulos
  de `fondo.html` y guarda con el pase de quien toca, por `fondo_prueba_guardar`. ⚠️ Si cambia `fondo.html`: `node scripts/armar-reloj-fondo.js` y volver a subir la función (`--revisar` dice si quedó vieja).
  Pruebas: `node tests/reloj-fondo.mjs <node_modules>`. Al deshacer, la persona sigue en su sitio ("Deshaciendo…"). Préstamos, inversiones y corregir lo viejo, solo en el teléfono.
- **RECAP DEL AÑO (dic 2026, `js/recap.js`).** Pantalla completa, para celebrar habernos juntado: sin rankings, sin comparar, sin culpa por faltar,
  la plata en UNA sola pantalla, más el árbol (abajo). Se dice "alguien nos reunió" / "organizó", nunca "puso la casa": hubo una en un escape room (Juan, 22 dic 2026). `select.recap(anio, personaId)` lo calcula todo; `recapListo` = todas las del año ya pasaron (`enCobro`), nadie tiene que
  cerrar. Entrada: la tarjeta grande desde el día siguiente a la primada de diciembre hasta el 31 de enero, o hasta el día de la primera del año nuevo
  (`recapDeHoy`). Ya visto (`laPrimada_recapVisto`, del celular) SIGUE en la tarjeta (Juan, 22 dic 2026: escondido parecía que faltaba) y cede solo a la
  entrega al Tesorero o a la próxima con día ("¿Vas?"). Queda siempre en Primadas, en su año (`recapGuardado`). Nunca se abre solo. **Se comparte como VIDEO (Juan, 28 dic 2026; `js/recap-video.js`, `View.compartirVideo`):**
  "Compartir el mío" o "el de todos"; lo arma el celular (WebCodecs, sin servidor), sin enlace, y al final manda a primada.app. ⚠️ Nunca lleva la plata de una persona. Si el celular no sabe armar videos sale una imagen.
  No hay segunda versión: es la misma pantalla con otro reloj (`op.reloj`). El link `?recap=<año>` ya enviado sigue abriendo: sin cuenta y
  sin instalar; pregunta quién sos y "No estoy en la lista" abre el general. `casaDe` incluye a quien nombra el título de la primada aunque no figure
  como organizador ("Ana + Caro"), sin cambiarle el rol. "Atrás" lo cierra (`ui.recap`) y no se recarga la app mientras está abierto.
- **EL ÁRBOL DEL RECAP (Juan, 29 dic 2026; `supabase/mi_recap.sql`, `fondoDelRecap`).** "Lo que sembramos juntos creció": lo que ahorró y ganó el grupo y, en otra pantalla, lo propio. Solo lo recibe quien entró con un
  correo que un admin confirmó: sin entrar o sin confirmar, el recap sale sin árbol. La base entrega el total, quiénes ahorraron y las cifras de quien pregunta, nunca las de otro. No se guarda en el celular y el video nunca lleva lo personal.
  Las cifras las deja la Administración al guardar (`paraTodos().recap`); si faltan, no hay árbol. El dibujo es definitivo: no rediseñarlo.
  La plata va grande a los lados del tronco (30 dic 2026). El video se comparte por WhatsApp, no en historias: el contenido usa de 160 a 1800 px de alto y no lleva barras de avance.
- **PIDIÓ DESPUÉS DE PAGAR (dic 2026).** La línea del pago pasa a "Ya había pagado · Vuelve a deber" (`ui.pagadoCon`: con cuánto
  vio pagada la cuenta este celular; no es dato y se olvida al recargar). No cambia el pago sola ni mueve nada; tocarla devuelve la cuenta ENTERA a deuda (todo o nada).
- **ESTADÍSTICAS DICEN QUÉ FALTA (`select.sinCerrar(anio)`, dic 2026):** solo suman las cerradas; una línea ("Sin contar Ana y Caro, 19 dic") nombra la que ya pasó,
  dejó ganancia y sigue abierta. Primadas dice esa MISMA cifra por año ("$X de ganancia"; "· falta cerrar la del 19 dic" solo si ya pagaron todos): antes sumaba también las abiertas. En el informe, con deuda dice "Total de la cuenta"; "Total recogido" solo si pagaron todos.
- **CERRAR LA CUENTA SE PUEDE SIEMPRE, DESDE EL DETALLE (auditoría de producto, sep 2026).** El único cerrar
  del detalle era el banner verde **"Todos pagaron · Cerrar primada"** (hoy solo "Cerrar la cuenta"), que exige `saldoPendiente === 0` → **con
  deuda no había forma de cerrar sin volver al home**. El caso real del anfitrión a la 1 a.m. es el CONTRARIO
  (la fiesta se acabó, falta plata por cobrar, quiere congelar para que nadie apunte más) y la **INVARIANTE #4**
  lo soporta. Hoy el pie del **panel de Balance** lleva `.cerrar-link` → **"Cerrar la cuenta"** (o **"Reabrir la
  cuenta"** si está cerrada), justo debajo de "Por cobrar $X": se decide con la deuda a la vista. Va ahí —y no en
  la topbar ni en Configurar— porque el Balance es la superficie del final de la noche. La **confirmación NOMBRA
  la deuda**: *"¿Cerrar la cuenta? Solo quedan los pagos: faltan $X."* El banner verde se
  conserva como **atajo feliz**.
- **EL ÚLTIMO PAGO CIERRA LA CUENTA (Juan, 26 dic 2026; `setPagado`, `pagar` en el controller).** Solo si la primada ya está en cobro (nunca en plena fiesta) y desde cualquier lugar donde se marque.
  Deshacer ese pago en el mismo celular la reabre (`ui.autoCerrada`); la cerrada a mano no se reabre sola.
  La nube manda: al enviar ese cierre se vuelve a mirar la primada (`cierreReal` en `js/api.js`); si alguien debe, entra solo el pago y se avisa "Alguien todavía debe: la cuenta sigue abierta". Dos últimos pagos a la vez en dos celulares pueden dejarla abierta: queda el botón de siempre.
- **"Cerrada"** congela la cuenta del evento pero **sigue aceptando abonos**.
- **CICLO DE VIDA SIMPLIFICADO — `estado:'abierta' | 'cerrada'` (el `'programada'` se ELIMINÓ):** una primada
  siempre se crea **abierta**. No hay un estado separado "agendada": una primada recién creada sin consumos y una
  "programada" son lo mismo funcionalmente. **La distinción que importa al usuario (¿ya tiene actividad?) se MUESTRA
  visualmente, no se modela**: por hacerse (`porHacer`), en curso (`enVivo`), en cobro o cerrada salen de la fecha y los consumos.
  - **PUNTO ÚNICO DE CREACIÓN:** el wizard de 3 pasos, lanzado SOLO desde el **"+" de la topbar del HOME**. (En la IA
    anterior vivía en el gear › Calendario; ese ger/selector se ELIMINÓ.) Históricamente también se quitaron
    "Programar próxima", `programarSheet`, `createProgramada`, `abrirPrimada` y el flujo `prog-*`/`open-programar`.
    Estado vacío (0 primadas) orienta al "+" del home.
  - **MIGRACIÓN (tolerancia hacia atrás):** `normEstadoPrimada` mapea cualquier `'programada'` histórica → `'abierta'`.
    Como `Store.load()` aplica `migrate()` también a los datos de Supabase, esto **auto-convierte** las filas viejas en
    **cada lectura**, y el normalizador **AUTOSANA** los `productos` por defecto. **(Día opcional, cambio v-actual: el
    normalizador YA NO rellena `fecha:''` con hoy — una fecha vacía queda SIN día, con el mes como ancla.)**
    La app no depende del SQL para funcionar. **SQL de limpieza (corrido aparte):**
    `UPDATE primadas SET estado='abierta' WHERE estado='programada'` (solo la columna; el jsonb se autosana al leer/escribir).
  - **Persistencia de `fecha` (sigue vigente):** la columna DATE `fecha` es `NOT NULL`; una fila con `fecha:''` recibe un
    **placeholder = `mesContable + '-01'`** en la columna y la fecha real en `data.fecha` (defensivo; ya casi no aplica
    porque el normalizador da `fecha` de hoy a las que no tienen).
- **Tesorería** (ahorro, préstamos, actividades extra) es **módulo futuro**; va como tab **"Próximamente"**.
- **Backend Supabase (CONFIRMADO, implementación en sesión dedicada):** datos en la nube para persistir entre dispositivos.
  **Auth por código OTP sin registro** (el admin siembra los emails). **Transparencia total — todos ven todo y todos editan**
  los datos de primadas; el **admin** controla además **settings globales y `personas`** (vía **RLS**). **`breB` no es sensible**
  (llave para recibir pagos). **Arranque limpio** (no se migra localStorage). **Caché offline solo lectura** (verdad = Supabase).
  **Render optimista** con error visible si el upsert falla. GitHub Pages sigue; **MVC intacto** (modelo v6) — solo cambia la
  capa de persistencia del Store (`load`/`persist` → adaptador `js/api.js`; `commit(target)` para upserts granulares).

## Cómo trabajamos
- Las **decisiones de producto/arquitectura** se toman fuera de código (chat PM) y se reflejan aquí.
- El **trabajo de código** lo hace Claude Code: implementa el roadmap respetando esta guía, corre pruebas y commitea.
- Ante una decisión de producto ambigua, **preguntar** antes de inventar; no cambiar el alcance por cuenta propia.
- **Secuencial en operaciones sensibles, no en paralelo.** Para cualquier paso que toque **git** (commits, reset,
  reordenar historial) o **edición encadenada de un mismo archivo**, ejecutar **un paso a la vez** y verificar el
  resultado antes del siguiente. El trabajo en paralelo aquí ya causó historial duplicado que hubo que reescribir y
  un bug que se coló entre ediciones (la Vista dejó de recibir `ui` y el acordeón no abría). Lento y ordenado > rápido y a reparar.
- **Nunca confiar en un preview reusado sin recarga limpia.** El servidor de Preview reutiliza el proceso y puede servir
  el **bundle viejo**, dando verificaciones falsas. Antes de verificar en navegador: forzar recarga / reiniciar el server,
  y confirmar que el código nuevo está cargado (p. ej. una señal del DOM que solo exista con el cambio) **antes** de dar fe del resultado.
