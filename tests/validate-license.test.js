'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const handler = require('../api/validate-license.js');

function fakeRes() {
  return {
    statusCode: 0, headers: {}, body: null,
    setHeader(k, v) { this.headers[k] = v; },
    end(s) { this.body = JSON.parse(s); }
  };
}
async function call({ method = 'POST', body = { key: 'ABC-123' }, env = {}, polar } = {}) {
  const saved = { ...process.env };
  Object.assign(process.env, { POLAR_ORGANIZATION_ID: 'org-1', ...env });
  for (const k of Object.keys(env)) if (env[k] === undefined) delete process.env[k];
  const realFetch = global.fetch;
  const seen = [];
  global.fetch = async (url, opts) => {
    seen.push({ url, opts });
    if (polar instanceof Error) throw polar;
    return polar;
  };
  const res = fakeRes();
  try { await handler({ method, body }, res); } finally {
    global.fetch = realFetch;
    process.env = saved;
  }
  return { res, seen };
}
const polarOk = (data, status = 200) => ({ ok: status < 300, status, json: async () => data });

test('rechaza métodos que no son POST', async () => {
  const { res } = await call({ method: 'GET' });
  assert.equal(res.statusCode, 405);
});
test('sin configuración devuelve not_configured', async () => {
  const { res } = await call({ env: { POLAR_ORGANIZATION_ID: undefined } });
  assert.equal(res.statusCode, 500);
  assert.equal(res.body.reason, 'not_configured');
});
test('clave vacía o gigante -> 400, sin llamar a Polar', async () => {
  for (const key of ['', '   ', 'x'.repeat(500), 123]) {
    const { res, seen } = await call({ body: { key } });
    assert.equal(res.statusCode, 400);
    assert.equal(seen.length, 0);
  }
});
test('clave concedida -> valid y se envía organización y beneficio', async () => {
  const { res, seen } = await call({
    env: { POLAR_BENEFIT_ID: 'ben-1' },
    polar: polarOk({ status: 'granted', benefit_id: 'ben-1', expires_at: null })
  });
  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.body, { valid: true, status: 'granted', expiresAt: null });
  assert.equal(seen[0].url, 'https://api.polar.sh/v1/customer-portal/license-keys/validate');
  assert.deepEqual(JSON.parse(seen[0].opts.body), { key: 'ABC-123', organization_id: 'org-1', benefit_id: 'ben-1' });
  assert.equal(seen[0].opts.headers.Authorization, undefined, 'no debe enviar tokens');
});
test('sandbox configurable', async () => {
  const { seen } = await call({ env: { POLAR_API_BASE: 'https://sandbox-api.polar.sh/' }, polar: polarOk({ status: 'granted' }) });
  assert.match(seen[0].url, /^https:\/\/sandbox-api\.polar\.sh\/v1\//);
});
test('404 y 422 -> invalid (200 con valid:false)', async () => {
  for (const st of [404, 422]) {
    const { res } = await call({ polar: polarOk({}, st) });
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body, { valid: false, reason: 'invalid' });
  }
});
test('revocada o deshabilitada -> revoked', async () => {
  for (const status of ['revoked', 'disabled']) {
    const { res } = await call({ polar: polarOk({ status }) });
    assert.equal(res.body.reason, 'revoked');
  }
});
test('vencida -> expired', async () => {
  const { res } = await call({ polar: polarOk({ status: 'granted', expires_at: '2020-01-01T00:00:00Z' }) });
  assert.equal(res.body.reason, 'expired');
});
test('clave de otro producto -> wrong_product', async () => {
  const { res } = await call({ env: { POLAR_BENEFIT_ID: 'ben-1' }, polar: polarOk({ status: 'granted', benefit_id: 'otro' }) });
  assert.equal(res.body.reason, 'wrong_product');
});
test('Polar caído o respuesta rota -> 502 (el cliente no debe revocar)', async () => {
  for (const polar of [new Error('red'), polarOk({}, 500), { ok: true, status: 200, json: async () => { throw new Error('x'); } }]) {
    const { res } = await call({ polar });
    assert.equal(res.statusCode, 502);
    assert.equal(res.body.reason, 'provider_error');
  }
});
