// El puente del teléfono con el reloj. Uso: node tests/reloj-puente.js
const assert = require('assert'); const salio = []; let sesion = null, res = null;
global.Api = { client: () => ({
  auth: { getSession: async () => ({ data: { session: sesion } }) },
  functions: { invoke: async n => { assert.equal(n, 'watch-auth'); if (res === 'cae') throw new Error('red'); return res; } }
}) };
global.webkit = { messageHandlers: { reloj: { postMessage: m => salio.push(m) } } };
global.Capacitor = { Plugins: { Reloj: { responder: async m => { salio.push(m); throw new Error('nadie'); } } } };
require('../js/reloj-puente.js');
const pide = async () => { salio.length = 0; await global.__primadaReloj('p"1'); return salio.slice(); };
(async () => {
  assert.deepEqual((await pide())[0], { pedido: 'p"1', error: 'sin-cuenta' });
  sesion = { user: { email: 'a@b.co' } }; res = { data: { token_hash: 'x' } };
  assert.deepEqual(await pide(), [{ pedido: 'p"1', pase: 'x' }, { pedido: 'p"1', pase: 'x' }]);
  for (const mala of [{ error: 1 }, { data: {} }, 'cae']) { res = mala; assert.equal((await pide())[0].error, 'sin-pase'); }
  global.webkit = undefined; global.Capacitor = undefined; assert.equal((await pide()).length, 0);
  console.log('Puente del reloj: bien');
})().catch(e => { console.error(e); process.exit(1); });
