/**
 * WavingTools - Validación de licencias Pro contra Polar.
 *
 * POST /api/validate-license   { "key": "XXXX-XXXX-..." }
 *   -> 200 { valid: true,  status: "granted", expiresAt: null|ISO }
 *   -> 200 { valid: false, reason: "invalid" | "revoked" | "expired" | "wrong_product" }
 *   -> 400 { valid: false, reason: "bad_request" }
 *   -> 502 { valid: false, reason: "provider_error" }   (Polar caído: el cliente NO debe revocar)
 *   -> 500 { valid: false, reason: "not_configured" }
 *
 * Variables de entorno (Vercel > Settings > Environment Variables):
 *   POLAR_ORGANIZATION_ID  (obligatoria)  ID de tu organización en Polar (no es secreto)
 *   POLAR_BENEFIT_ID       (recomendada)  ID del beneficio "License Key" del producto Pro
 *   POLAR_API_BASE         (opcional)     https://api.polar.sh (por defecto) o https://sandbox-api.polar.sh
 *
 * Usa el endpoint público de Polar (customer-portal), que valida con clave + organización
 * y no requiere ningún token secreto.
 */
'use strict';

const MAX_KEY_LENGTH = 200;
const TIMEOUT_MS = 8000;

function send(res, statusCode, body) {
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(body));
}

async function readJsonBody(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  if (typeof req.body === 'string') {
    try { return JSON.parse(req.body); } catch (_) { return null; }
  }
  return new Promise((resolve) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 4096) { resolve(null); req.destroy(); }
    });
    req.on('end', () => {
      try { resolve(JSON.parse(raw)); } catch (_) { resolve(null); }
    });
    req.on('error', () => resolve(null));
  });
}

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return send(res, 405, { valid: false, reason: 'bad_request' });
  }

  const orgId = process.env.POLAR_ORGANIZATION_ID;
  if (!orgId) return send(res, 500, { valid: false, reason: 'not_configured' });

  const body = await readJsonBody(req);
  const key = body && typeof body.key === 'string' ? body.key.trim() : '';
  if (!key || key.length > MAX_KEY_LENGTH) {
    return send(res, 400, { valid: false, reason: 'bad_request' });
  }

  const base = (process.env.POLAR_API_BASE || 'https://api.polar.sh').replace(/\/+$/, '');
  const benefitId = process.env.POLAR_BENEFIT_ID || '';
  const payload = { key, organization_id: orgId };
  if (benefitId) payload.benefit_id = benefitId;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);

  let response;
  try {
    response = await fetch(`${base}/v1/customer-portal/license-keys/validate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: controller.signal
    });
  } catch (_) {
    return send(res, 502, { valid: false, reason: 'provider_error' });
  } finally {
    clearTimeout(timer);
  }

  // 404 = la clave no existe (o no es de esta organización / beneficio); 422 = formato inválido
  if (response.status === 404 || response.status === 422) {
    return send(res, 200, { valid: false, reason: 'invalid' });
  }
  if (!response.ok) {
    return send(res, 502, { valid: false, reason: 'provider_error' });
  }

  let data;
  try {
    data = await response.json();
  } catch (_) {
    return send(res, 502, { valid: false, reason: 'provider_error' });
  }

  if (benefitId && data.benefit_id && data.benefit_id !== benefitId) {
    return send(res, 200, { valid: false, reason: 'wrong_product' });
  }
  if (data.status && data.status !== 'granted') {
    return send(res, 200, { valid: false, reason: 'revoked' });
  }
  if (data.expires_at && Date.parse(data.expires_at) < Date.now()) {
    return send(res, 200, { valid: false, reason: 'expired' });
  }

  return send(res, 200, { valid: true, status: 'granted', expiresAt: data.expires_at || null });
};
