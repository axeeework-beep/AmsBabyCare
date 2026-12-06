/**
 * AmsBabyCare Serverless Gemini Proxy (Cloudflare Worker)
 * Keeps GEMINI_API_KEY strictly on the server, never exposed in the website or APK.
 */

const PRIMARY_MODEL = 'gemini-3.5-flash-lite';
const FALLBACK_MODEL = 'gemini-3.8-flash';
const GEMINI_BASE = 'https://generativelanguage.googleapis.com/v1beta/models';

const ALLOWED_ORIGINS = [
  'https://axeeework-beep.github.io',
  'http://localhost',
  'https://localhost',
  'capacitor://localhost',
];

function corsHeaders(origin) {
  const allowOrigin = ALLOWED_ORIGINS.includes(origin) ? origin : 'https://axeeework-beep.github.io';
  return {
    'Access-Control-Allow-Origin': allowOrigin,
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
  };
}

async function callGemini(apiKey, model, body) {
  const res = await fetch(
    `${GEMINI_BASE}/${model}:generateContent?key=${encodeURIComponent(apiKey)}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }
  );
  const data = await res.json();
  return { ok: res.ok, status: res.status, data };
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get('Origin') || '';
    const headers = { ...corsHeaders(origin), 'Content-Type': 'application/json' };

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers });
    }

    if (request.method !== 'POST') {
      return new Response(JSON.stringify({ error: 'Method not allowed' }), { status: 405, headers });
    }

    if (!env.GEMINI_API_KEY) {
      return new Response(JSON.stringify({ error: 'GEMINI_API_KEY is not configured on proxy' }), {
        status: 500,
        headers,
      });
    }

    try {
      const payload = await request.json();
      const { parts, responseSchema } = payload;

      if (!Array.isArray(parts) || parts.length === 0) {
        return new Response(JSON.stringify({ error: 'Invalid request parts' }), { status: 400, headers });
      }

      const geminiBody = {
        contents: [{ role: 'user', parts }],
      };
      if (responseSchema) {
        geminiBody.generationConfig = {
          responseMimeType: 'application/json',
          responseSchema,
          maxOutputTokens: 2048,
        };
      }

      let result = await callGemini(env.GEMINI_API_KEY, PRIMARY_MODEL, geminiBody);
      if (!result.ok && (result.status === 429 || result.status === 503)) {
        result = await callGemini(env.GEMINI_API_KEY, FALLBACK_MODEL, geminiBody);
      }

      if (!result.ok) {
        return new Response(
          JSON.stringify({ error: result.data?.error?.message || `Gemini error (${result.status})` }),
          { status: result.status, headers }
        );
      }

      const text =
        result.data?.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('') || '';
      return new Response(JSON.stringify({ text }), { status: 200, headers });
    } catch (err) {
      return new Response(JSON.stringify({ error: err?.message || 'Proxy error' }), {
        status: 500,
        headers,
      });
    }
  },
};
