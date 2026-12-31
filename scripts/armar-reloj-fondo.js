// Arma supabase/functions/reloj-fondo/index.ts: los módulos del ahorro que ya lleva fondo.html, más nucleo.js y servicio.js.
// Correr cada vez que cambie fondo.html y volver a publicar la función. `--revisar` solo dice si está al día.
const fs = require('fs'), path = require('path'), R = f => path.join(__dirname, '..', f), D = 'supabase/functions/reloj-fondo/';
const html = fs.readFileSync(R('fondo.html'), 'utf8'), FIN = "})(typeof window !== 'undefined' ? window : globalThis);";
const modulo = n => { const g = html.indexOf(`root.${n} = {`); if (g < 0) throw new Error('No está ' + n + ' en fondo.html'); const a = html.lastIndexOf('(function (root) {', g), b = html.indexOf(FIN, g); if (a < 0 || b < 0) throw new Error('No se pudo recortar ' + n); return html.slice(a, b) + FIN; };
const todo = `// @ts-nocheck — GENERADO por scripts/armar-reloj-fondo.js. No editar acá.\n` + ['Fondo', 'Rifa', 'ExcelEntender', 'FondoStore'].map(modulo).join('\n') + '\nconst { FondoStore } = globalThis;\n' + ['nucleo.js', 'servicio.js'].map(f => fs.readFileSync(R(D + f), 'utf8')).join('\n');
const sale = R(D + 'index.ts');
if (process.argv.includes('--revisar')) { const ya = fs.existsSync(sale) && fs.readFileSync(sale, 'utf8') === todo; console.log(ya ? 'reloj-fondo: al día con fondo.html' : 'FALLA reloj-fondo no está al día: node scripts/armar-reloj-fondo.js'); process.exit(ya ? 0 : 1); }
fs.writeFileSync(sale, todo); console.log('reloj-fondo', todo.length, 'letras');
