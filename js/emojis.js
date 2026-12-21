/* ============================================================
   EMOJIS — qué emoji le toca a un producto según su NOMBRE. Puro, sin estado, sin red.
   El emoji ES la identidad del producto en los consumos ("🍺 ×2") y en el informe, así que SIEMPRE hay uno.
   ------------------------------------------------------------
   Emojis.sugerir(nombre, usados, memoria) → emoji (o '' solo si el nombre está vacío)
     usados  : emojis ya tomados en esa primada (nunca se repite uno)
     memoria : [{nombre, emoji}] de primadas anteriores, de la más reciente a la más vieja
   Emojis.clave(nombre) → identidad estable: "Costeñita", "kosteñita" y "Cerveza Costenita x6" dan la misma.
   Emojis.conocido(nombre) → ¿el catálogo lo reconoce?

   ORDEN DE DECISIÓN
     1. Memoria: el que la familia eligió para ese producto (no el que tocó por descarte, ni uno que es de otro).
     2. Catálogo: el emoji propio de la marca o del producto.
     3. Ocupado → los otros de esa ficha → los de su familia (cerveza, licor…) → la reserva general.
   En 3 se prefiere un emoji que no sea el principal de otro producto, para no quitárselo si llega después.

   Para AGREGAR una marca: una línea en CATALOGO. Emojis hasta la versión 13 (2020): los más nuevos salen como
   un cuadro vacío en celulares viejos. tests/run.js §9 revisa que ninguna ficha pise a otra.
   ============================================================ */
(function (root) {
  'use strict';

  // Relevos de cada familia. Cerveza: colores (rubia, roja, negra…), que se distinguen de un vistazo.
  const FAMILIAS = {
    cerveza: ['🟡', '🟠', '🟤', '🔵', '🟣', '🟢', '🍺', '🍻'],
    licor:   ['🍸', '🍹', '🥂', '🍾', '🥃'],
    bebida:  ['🥤', '🧃', '🧋', '🥛', '🍶'],
    dulce:   ['🍬', '🍭', '🍰', '🧁', '🍮', '🍩'],
    comida:  ['🍽️', '🍲', '🥘', '🍱', '🥣', '🍴'],
    juego:   ['🎯', '🎰', '🃏', '🎱', '🎳'],
  };
  const RESERVA = ['✨', '🔶', '🔷', '💜', '🧡', '💚', '💙', '💛', '🎈', '🎉', '🔸', '🔹', '🟥', '🟧', '🟨', '🟩', '🟦', '🟪', '🟫'];

  // [nombres separados por |, emojis (el primero es el principal), familia, marca?]
  // Un nombre de varias palabras exige todas. Gana: marca sobre genérico, más palabras, y la que va primero
  // ("Torta de chocolate" es torta; "Cerveza Águila" es Águila).
  const CATALOGO = [
    // ---- Cervezas ----
    ['costeñita|costeña|costeñitas', '🍺', 'cerveza', 1],
    ['club colombia roja|club roja', '🔴', 'cerveza', 1],
    ['club colombia negra|club negra', '🟤', 'cerveza', 1],
    ['club colombia trigo|club trigo', '🌾', 'cerveza', 1],
    ['club colombia|clud colombia|clu colombia|cub colombia|club colombia dorada|club dorada|club', '🍻', 'cerveza', 1],
    ['aguila light|aguila', '🦅 🪶', 'cerveza', 1],
    ['poker', '🃏', 'cerveza', 1],
    ['pilsen', '🏅', 'cerveza', 1],
    ['corona|coronita|corona cero', '👑', 'cerveza', 1],
    ['heineken|heiniken|jaineken', '💚', 'cerveza', 1],
    ['stella artois|stella|estela', '⭐', 'cerveza', 1],
    ['budweiser|bud light|budwaiser|bud', '🐎', 'cerveza', 1],
    ['tres cordilleras rosada|3 cordilleras rosada|cordilleras rosada', '🌸', 'cerveza', 1],
    ['tres cordilleras|3 cordilleras|cordilleras', '⛰️', 'cerveza', 1],
    ['andina', '🏔️', 'cerveza', 1],
    ['bbc|bogota beer company|monserrate|cajica', '🏰', 'cerveza', 1],
    ['apostol', '⛪', 'cerveza', 1],
    ['redds|redd s', '🍏', 'cerveza', 1],
    ['polar', '🐻', 'cerveza', 1],
    ['cola y pola|refajo', '🍋 🥤', 'cerveza', 1],
    ['sol', '☀️', 'cerveza', 1],
    ['tecate', '🤠', 'cerveza', 1],
    ['modelo especial|modelo', '🦁', 'cerveza', 1],
    ['miller lite|miller', '🌙', 'cerveza', 1],
    ['michelob ultra|michelob', '🏃', 'cerveza', 1],
    ['peroni', '🛵', 'cerveza', 1],
    ['erdinger', '🥨', 'cerveza', 1],
    ['paulaner', '⛲', 'cerveza', 1],
    ['guinness', '☘️', 'cerveza', 1],
    ['michelada|michelado|michelar', '🧂', 'cerveza', 2],
    ['cerveza|pola|birra|beer|cerveza artesanal|cerveza tienda', '🍺', 'cerveza'],
    // ---- Licores ----
    ['aguardiente|guaro|antioqueño|aguardiente antioqueño|nectar aguardiente|blanco del valle|tapa roja|tapa azul|aguardiente amarillo', '🔥', 'licor', 1],
    ['ron|ron medellin|ron viejo de caldas|viejo de caldas|bacardi|havana club|ron caldas', '🏝️', 'licor', 1],
    ['whisky|whiskey|buchanans|old parr|johnnie walker|jack daniels|chivas|something special|sello rojo|sello negro|guisqui', '🥃', 'licor', 1],
    ['tequila|jose cuervo|jimador|don julio|mezcal|cuates', '🌵', 'licor', 1],
    ['smirnoff|smirnoff ice|vodka|absolut|four loko|ice', '🧊', 'licor', 1],
    ['ginebra|gin|gin tonic|martini', '🍸', 'licor', 1],
    ['vino|sangria|gato negro|vino tinto|vino blanco|vino caliente', '🍷', 'licor', 1],
    ['champaña|champagne|espumante|prosecco|vino espumoso', '🍾', 'licor', 1],
    ['baileys|crema de whisky|sabajon', '🥛', 'licor', 1],
    ['jagermeister|jager|yeguer', '🦌', 'licor', 1],
    ['trago|licor', '🍹', 'licor'],
    ['coctel|margarita|mojito|piña colada|daiquiri|aperol|cuba libre|canelazo', '🍹', 'licor', 1],
    // ---- Sin alcohol ----
    ['agua|agüita|agua con gas|agua cristal|agua brisa|botella de agua|bretaña', '💧', 'bebida'],
    ['gaseosa|refresco|soda|cocacola|coca cola|coca|pepsi|sprite|quatro|postobon|manzana postobon|colombiana|hipinto|fanta|7up|seven up|kola roman|ginger|big cola', '🥤', 'bebida', 1],
    ['jugo|hit|jugo hit|limonada|naranjada|del valle fresh|zumo', '🧃', 'bebida'],
    ['te hatsu|hatsu', '🍃', 'bebida', 1],
    ['te|mr tea|fuze tea|nestea|aromatica|te helado', '🍵', 'bebida'],
    ['cafe|tinto|capuchino|cappuccino|cafecito|latte|perico', '☕', 'bebida'],
    ['chocolate caliente|aguapanela|agua panela|agua de panela|panela|milo|chicha|masato|ponche|guarapo', '🍶', 'bebida'],
    ['pony malta|malta|pony', '🐴', 'bebida', 1],
    ['gatorade|powerade|red bull|vive 100|speed max|energizante|monster', '⚡', 'bebida', 1],
    ['malteada|milkshake|batido|bubble tea', '🧋', 'bebida'],
    ['leche|avena|kumis|yogurt|yogur', '🥛', 'bebida'],
    ['hielo|bolsa de hielo', '❄️', 'bebida'],
    // ---- Dulces ----
    ['brownie|chocolate|chocolatina|jet|chocolatina jet|bombon de chocolate', '🍫', 'dulce'],
    ['chocorramo|choco ramo', '🍫 🍰', 'dulce', 1],
    ['torta|pastel|ponque|cheesecake|cake|tres leches|gala|ponque ramo', '🍰 🎂', 'dulce'],
    ['galleta|cookie|galletica|oreo', '🍪', 'dulce'],
    ['rollo de canela|rollo|canela|cinnamon roll|roscon', '🌀', 'dulce'],
    ['dona|donut|donas|rosquilla', '🍩', 'dulce'],
    ['helado|paleta|gelato|bonice|cono', '🍦 🍨', 'dulce'],
    ['postre|flan|natilla|arequipe|gelatina|dulce de leche|arroz con leche', '🍮', 'dulce'],
    ['cupcake|muffin|magdalena|mantecada', '🧁', 'dulce'],
    ['oblea|crepe|pancake|panqueque|waffle', '🥞', 'dulce'],
    ['bombon|bon bon bum|bonbonbum|colombina|chupeta|chupetin', '🍭', 'dulce'],
    ['dulce|gomita|caramelo|masmelo|chicle|confite', '🍬', 'dulce'],
    // ---- Comida ----
    ['empanada|empanadita|pastel de pollo', '🥟', 'comida'],
    ['arepa|arepa de huevo|arepa de queso|arepita|arepa con chorizo', '🫓', 'comida'],
    ['pan|pandebono|pan de bono|pan de queso|buñuelo|almojabana|pan de yuca|pandeyuca', '🥖 🥐', 'comida'],
    ['croissant|palito de queso|pastel gloria|hojaldre', '🥐', 'comida'],
    ['chorizo|salchicha|perro caliente|hot dog|perro|choripan|butifarra|longaniza|morcilla', '🌭', 'comida'],
    ['hamburguesa|burger', '🍔', 'comida'],
    ['sandwich|sanduche|club sandwich|sandwich cubano', '🥪', 'comida'],
    ['pizza', '🍕', 'comida'],
    ['papas|papas fritas|salchipapa|papitas|margarita papas|papas margarita|deditos', '🍟', 'comida'],
    ['doritos|detodito|de todito|cheetos|chitos|choclitos|platanitos|mecato|snack|pasabocas|chicharrines|nachos|tostacos', '🌽', 'comida', 1],
    ['mazorca|maiz|chocolo', '🌽', 'comida'],
    ['crispetas|palomitas|maiz pira', '🍿', 'comida'],
    ['mani|almendras|frutos secos', '🥜', 'comida'],
    ['queso|quesito|tabla de quesos', '🧀', 'comida'],
    ['chicharron|tocineta|tocino|picada', '🥓', 'comida'],
    ['carne|asado|churrasco|res|bistec', '🥩', 'comida'],
    ['costilla|punta de anca|pincho|chuzo|brocheta', '🍢 🍖', 'comida'],
    ['pollo|alitas|nuggets|pollo asado|pollo frito', '🍗', 'comida'],
    ['sancocho|sopa|ajiaco|mondongo|frijoles|frijolada|lentejas', '🍲', 'comida'],
    ['arroz|arroz con pollo|lechona|arroz chino|paella', '🍚 🥘', 'comida'],
    ['bandeja paisa|almuerzo|comida|cena|plato', '🍽️', 'comida'],
    ['tamal|tamales|hayaca', '🫔', 'comida'],
    ['taco', '🌮', 'comida'], ['burrito', '🌯', 'comida'],
    ['pasta|espagueti|lasaña|macarrones', '🍝', 'comida'],
    ['sushi', '🍣', 'comida'], ['ceviche|camaron|coctel de camaron', '🍤', 'comida'],
    ['pescado|trucha|mojarra|tilapia', '🐟', 'comida'],
    ['huevo|huevos', '🥚', 'comida'], ['ensalada', '🥗', 'comida'],
    ['desayuno|calentado|huevos pericos', '🍳', 'comida'],
    ['patacon|platano|banano|aborrajado|marranita', '🍌', 'comida'],
    ['aguacate|guacamole', '🥑', 'comida'], ['aji|picante', '🌶️', 'comida'],
    ['mango|mango biche', '🥭', 'comida'], ['limon', '🍋', 'comida'], ['naranja|mandarina', '🍊', 'comida'],
    ['piña', '🍍', 'comida'], ['sandia|patilla', '🍉', 'comida'], ['uva', '🍇', 'comida'], ['manzana', '🍎', 'comida'],
    ['fruta|fresa|fresas con crema|ensalada de frutas|salpicon', '🍓', 'comida'],
    // ---- Juegos y otros ----
    ['rifa|boleta|boleta de rifa|tombola|sorteo|numero|talonario', '🎟️', 'juego'],
    ['premio|regalo|ancheta|amigo secreto', '🎁', 'juego'],
    ['bingo|juego|loteria|dado|dados|carton de bingo', '🎲', 'juego'],
    ['polla|futbol|partido', '⚽', 'juego'],
    ['sapo|rana', '🐸', 'juego'], ['tejo', '🎯', 'juego'],
    ['karaoke|cancion', '🎤', 'juego'],
    ['cigarrillo|cigarro|marlboro|tabaco|vape', '🚬', 'juego'],
    ['calendario', '📅', 'juego'], ['foto', '📸', 'juego'], ['vela|velita', '🕯️', 'juego'],
    ['camiseta|gorra', '👕', 'juego'], ['parqueadero|transporte|taxi', '🚗', 'juego'],
  ];

  // Palabras que no dicen qué es el producto: empaque, tamaño, conectores.
  const RELLENO = new Set(('de del la las el los un una unos unas y e o u con en a al por para sin lata latas botella botellas litro litros lt ml '
    + 'cc cl gr g kg oz unidad unidades und uni sixpack six pack paquete paq caja porcion vaso copa shot media medio grande pequeño pequeña '
    + 'personal mini helada helado frio fria x').split(' ').map(plano));
  function plano(s) { return String(s == null ? '' : s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''); }

  // Cómo SUENA: k/qu/c, s/z/c, b/v, ll/y, h muda y letras dobles se igualan ("servesa" = "cerveza").
  function suena(w) {
    return w.replace(/ch/g, '1').replace(/ph/g, 'f').replace(/h/g, '').replace(/c(?=[eiy])/g, 's').replace(/qu(?=[ei])/g, 'k')
      .replace(/[cq]/g, 'k').replace(/z/g, 's').replace(/v/g, 'b').replace(/ll/g, 'y').replace(/w/g, 'u').replace(/(.)\1+/g, '$1');
  }
  // Nombre → palabras. "x6", "330ml" y los números sueltos se van; "3 Cordilleras" y "7up" conservan el suyo.
  function palabras(nombre) {
    const ws = plano(nombre).replace(/['’`]/g, '').split(/[^a-z0-9]+/).filter(Boolean);
    return ws.filter((w, i) => !/^x?\d+(ml|cc|cl|l|lt|gr|g|kg|oz|x)?$/.test(w) || (w === '3' && /^cordi/.test(ws[i + 1] || '')) || (w === '100' && ws[i - 1] === 'vive'));
  }
  // Letras de diferencia entre dos palabras (cuenta como una el cambio de orden de dos vecinas).
  function distancia(a, b) {
    const d = [];
    for (let i = 0; i <= a.length; i++) {
      d[i] = [i];
      for (let j = 1; j <= b.length; j++) {
        d[i][j] = i === 0 ? j : Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
        if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
      }
    }
    return d[a.length][b.length];
  }
  // ¿Qué tanto se parece la palabra escrita `w` a la del catálogo `k`? 0 = no es; 3 = igual (o plural).
  // Las cortas exigen exactitud: con 4 letras, "roja" y "rosa" son cosas distintas.
  function parecido(w, k) {
    if (w === k || w === k + 's' || w === k + 'es' || k === w + 's' || k === w + 'es') return 3;
    const a = suena(w), b = suena(k);
    if (a.length > 2 && (a === b || a === b + 's' || a === b + 'es')) return 2.5;
    if (w.length >= 4 && k.startsWith(w)) return 2;                 // a medio escribir: "coste", "agui"
    const largo = Math.min(a.length, b.length), tol = largo >= 8 ? 2 : largo >= 5 ? 1 : 0;
    if (tol && Math.abs(a.length - b.length) <= tol && distancia(a, b) <= tol) return 1;
    return 0;
  }

  const FICHAS = CATALOGO.map(([nombres, emojis, familia, peso], i) => ({
    i, emojis: emojis.split(' '), familia, peso: peso || 0,
    escrito: nombres.split('|').map(n => n.split(/\s+/).filter(w => !RELLENO.has(plano(w)) || n.split(' ').length === 1)),   // igual que alias, con ñ y tildes
    alias: nombres.split('|').map(n => plano(n).split(/\s+/).filter(w => !RELLENO.has(w) || n.split(' ').length === 1)),
  }));
  const PRINCIPAL = {};   // emoji → fichas que lo tienen de principal
  FICHAS.forEach(f => { (PRINCIPAL[f.emojis[0]] = PRINCIPAL[f.emojis[0]] || []).push(f.i); });

  function reconocer(nombre) {
    const ws = palabras(nombre);
    let mejor = null;
    FICHAS.forEach(f => f.alias.forEach((al, na) => {
      let suma = 0, pos = 99, min = 3; const idx = [];
      for (const k of al) {
        let q = 0, en = -1;
        ws.forEach((w, i) => { if (idx.includes(i)) return; const s = parecido(w, k); if (s > q) { q = s; en = i; } });
        if (!q) return;
        suma += q; idx.push(en); pos = Math.min(pos, en); min = Math.min(min, q);
      }
      // Lo escrito tal cual manda sobre lo parecido; después la marca, el número de palabras y la que va primero.
      const pts = (min >= 2.5 ? 1000 : 0) + f.peso * 300 + al.length * 350 + suma / al.length * 10 - pos;
      if (!mejor || pts > mejor.pts) mejor = { f, idx, pts, na };
    }));
    return mejor && { f: mejor.f, na: mejor.na, idx: mejor.idx, resto: ws.filter((w, i) => !mejor.idx.includes(i)) };
  }

  // NOMBRE BIEN ESCRITO: "pocker" → "poker", "aguila lait" → "águila light". '' = no hay nada que corregir. Solo toca las
  // palabras que el catálogo reconoce y deja el resto igual; a medio escribir no opina. Siempre se PROPONE, nunca se impone.
  const TILDES = {};
  ('águila apóstol bogotá cajicá té café maní limón plátano patacón chicharrón ají camarón sandía maíz canción cóctel medellín bombón ponqué '
    + 'salpicón número fútbol almojábana josé néctar aromática jägermeister pavé').split(' ').forEach(w => { TILDES[plano(w)] = w; });
  Object.assign(TILDES, { buchanans: "buchanan's", redds: "redd's" });
  // Alias que existen solo para reconocer un error, con lo que quisieron escribir.
  const MAL = { heiniken: 'heineken', jaineken: 'heineken', estela: 'stella', budwaiser: 'budweiser', clud: 'club', clu: 'club', cub: 'club',
    guisqui: 'whisky', yeguer: 'jägermeister', chitos: 'cheetos', bonbonbum: 'bon bon bum', sanduche: 'sándwich', lait: 'light' };
  function bienEscrito(nombre) {
    const r = reconocer(nombre), toks = String(nombre || '').trim().split(/\s+/), ws = palabras(nombre);
    if (!r) return '';
    const cambios = {};
    r.idx.forEach((i, j) => {
      const w = ws[i], k = r.f.alias[r.na][j], q = parecido(w, k);
      if (w !== 'cereza' && (w === k || q === 2.5 || q === 1)) cambios[w] = MAL[k] || TILDES[k] || r.f.escrito[r.na][j];
    });
    ws.forEach(w => { if (MAL[w] && !cambios[w]) cambios[w] = MAL[w]; });
    const sale = toks.map(t => { const p = palabras(t); return p.length === 1 && cambios[p[0]] ? cambios[p[0]] : t; }).join(' ');
    const llano = s => String(s).toLowerCase().normalize('NFC').replace(/[’`]/g, "'").trim();
    return llano(sale) === llano(toks.join(' ')) ? '' : sale;
  }

  const GENERICAS = new Set(['cerveza', 'pola', 'birra'].map(suena));
  const VISTOS = new Map();   // se consulta en cada tecla y contra toda la memoria: cada nombre se analiza una vez
  function identidad(nombre) {
    const n = plano(nombre);
    if (!VISTOS.has(n)) { if (VISTOS.size > 800) VISTOS.clear(); VISTOS.set(n, analizar(n)); }
    return VISTOS.get(n);
  }
  function analizar(nombre) {
    const r = reconocer(nombre);
    const util = (r ? r.resto : palabras(nombre)).filter(w => !RELLENO.has(w)).map(w => suena(w).replace(/e?s$/, ''))
      .filter(w => w && !(r && GENERICAS.has(w))).sort();
    if (!r && !util.length) util.push(nombre.trim());   // solo relleno ("Vaso", "Six pack"): vale el nombre entero
    return { f: r && r.f, clave: [r ? '#' + r.f.alias[0].join('-') : ''].concat(util).join('|') };
  }
  function clave(nombre) { return identidad(nombre).clave; }
  function claveParecida(a, b) {
    const x = a.split('|'), y = b.split('|');
    return x.length === y.length && x.every((w, i) => w === y[i] || (w[0] !== '#' && y[i][0] !== '#' && parecido(w, y[i]) >= 1));
  }
  // ¿Son el MISMO producto (no solo el mismo emoji)? Para proponer el precio de la última vez. "Sprite" y "Coca-Cola"
  // comparten emoji pero no precio; "Club" y "Club Colombia" sí son lo mismo; "Corona" y "Corona Cero" no.
  const VARIANTES = new Set(['light', 'lait', 'lite', 'cero', 'zero', 'ultra', 'bud']);
  function mismoProducto(a, b) {
    const x = palabras(a).filter(w => !RELLENO.has(w)), y = palabras(b).filter(w => !RELLENO.has(w));
    if (!x.length || !y.length) return plano(a).trim() === plano(b).trim();
    const van = l => l.filter(w => VARIANTES.has(w)).map(w => w[0]).sort().join();
    if (van(x) !== van(y)) return false;
    const fa = identidad(a), fb = identidad(b);
    if (fa.f && fa.f === fb.f && fa.f.familia === 'cerveza' && fa.f.peso === 1) return fa.clave.replace(/\|lait/, '') === fb.clave.replace(/\|lait/, '');
    const libres = y.slice();
    return x.length === y.length && x.every(w => {
      const i = libres.findIndex(k => { const s = parecido(w, k); return s === 1 || s >= 2.5; });
      if (i < 0) return false; libres.splice(i, 1); return true;
    });
  }
  function limpio(e) { const x = String(e == null ? '' : e).trim(); return x === '•' ? '' : x; }

  function sugerir(nombre, usados, memoria) {
    if (!palabras(nombre).length && !String(nombre || '').trim()) return '';
    const tomados = new Set((usados || []).map(limpio).filter(Boolean));
    const { f, clave: k } = identidad(nombre);
    const propios = f ? f.emojis : [], fam = f ? (FAMILIAS[f.familia] || []) : [];
    const deOtro = e => (PRINCIPAL[e] || []).some(i => !f || i !== f.i);
    // Solo se recuerda lo ELEGIDO: un relevo (de su ficha o familia) tocó porque el principal estaba ocupado.
    const elegido = e => e && !deOtro(e) && !propios.includes(e) && !fam.includes(e);
    const mem = (memoria || []).filter(m => m && elegido(limpio(m.emoji)));
    const igual = mem.find(m => clave(m.nombre) === k) || (!f && mem.find(m => claveParecida(clave(m.nombre), k)));
    const orden = (igual ? [limpio(igual.emoji)] : []).concat(propios);
    const relevos = fam.concat(RESERVA);
    return orden.find(e => !tomados.has(e))
      || relevos.find(e => !tomados.has(e) && !deOtro(e))
      || relevos.concat(FICHAS.map(x => x.emojis[0])).find(e => !tomados.has(e))
      || '';
  }

  const Emojis = { sugerir, clave, mismoProducto, bienEscrito, conocido: n => !!reconocer(n), CATALOGO, FAMILIAS, RESERVA };
  root.Emojis = Emojis;
  if (typeof module !== 'undefined' && module.exports) module.exports = { Emojis };
})(typeof window !== 'undefined' ? window : globalThis);
