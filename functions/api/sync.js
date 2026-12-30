// Cloudflare Pages Function: /api/sync
// Place this file at: functions/api/sync.js in your GitHub repo.
// Bind a Cloudflare KV namespace with variable name: SYNC_KV

const CODE_RE = /^[a-z0-9_-]{4,64}$/;
const MAX_BODY_BYTES = 131072; // 128 KB

function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}

function getNormalizedCode(request) {
  const url = new URL(request.url);
  const raw = (url.searchParams.get('code') || '').trim().toLowerCase();
  if (!CODE_RE.test(raw)) return null;
  return raw;
}

export async function onRequestGet({ request, env }) {
  if (!env.SYNC_KV) {
    return jsonResponse({ error: 'SYNC_KV binding is not configured.' }, 500);
  }
  const code = getNormalizedCode(request);
  if (!code) {
    return jsonResponse({ error: 'Invalid sync code. Use 4-64 letters, numbers, - or _.' }, 400);
  }

  const stored = await env.SYNC_KV.get(`dex:${code}`, 'text');
  if (!stored) {
    return jsonResponse({ empty: true });
  }

  try {
    return jsonResponse(JSON.parse(stored));
  } catch {
    return jsonResponse({ empty: true });
  }
}

export async function onRequestPost({ request, env }) {
  if (!env.SYNC_KV) {
    return jsonResponse({ error: 'SYNC_KV binding is not configured.' }, 500);
  }
  const code = getNormalizedCode(request);
  if (!code) {
    return jsonResponse({ error: 'Invalid sync code. Use 4-64 letters, numbers, - or _.' }, 400);
  }

  const rawBody = await request.text();
  if (rawBody.length > MAX_BODY_BYTES) {
    return jsonResponse({ error: 'Payload too large.' }, 413);
  }

  let body;
  try {
    body = JSON.parse(rawBody);
  } catch {
    return jsonResponse({ error: 'Invalid JSON body.' }, 400);
  }

  if (!body || typeof body !== 'object' || typeof body.progressByGame !== 'object') {
    return jsonResponse({ error: 'Missing progressByGame object.' }, 400);
  }

  const updatedAt = Date.now();
  const record = {
    version: 2,
    updatedAt,
    game: typeof body.game === 'string' ? body.game : 'platinum',
    tid: typeof body.tid === 'string' ? body.tid.slice(0, 10) : '',
    sid: typeof body.sid === 'string' ? body.sid.slice(0, 10) : '',
    progressByGame: body.progressByGame,
  };

  await env.SYNC_KV.put(`dex:${code}`, JSON.stringify(record));
  return jsonResponse({ ok: true, updatedAt });
}
