/**
 * DJ MON Studio — Roblox Open Cloud CORS proxy (Netlify Functions version)
 * --------------------------------------------------------------------------
 * Same job as the Cloudflare Worker version: Roblox's Open Cloud API
 * doesn't send CORS headers to browsers, so this function sits in between —
 * your browser calls this function (which DOES allow CORS), and it forwards
 * the exact same request to Roblox on your behalf.
 *
 * It never stores your API key — just passes through whatever header your
 * browser sent, request by request.
 *
 * Place this file at:  netlify/functions/roblox-proxy.mts
 *
 * Routes (after deploy, base URL + these paths):
 *   POST /proxy/assets/v1/assets          -> upload an audio asset
 *   GET  /proxy/assets/v1/operations/<id> -> poll moderation status
 */

export default async (req: Request) => {
  const corsHeaders = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'x-api-key, Content-Type',
    'Access-Control-Max-Age': '86400',
  };

  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  const url = new URL(req.url);
  const targetPath = url.pathname.replace('/proxy', ''); // e.g. /assets/v1/assets
  const targetUrl = 'https://apis.roblox.com' + targetPath + url.search;

  const apiKey = req.headers.get('x-api-key');
  if (!apiKey) {
    return new Response(JSON.stringify({ error: 'Missing x-api-key header' }), {
      status: 400,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }

  const init: RequestInit = {
    method: req.method,
    headers: { 'x-api-key': apiKey },
  };

  if (req.method === 'POST') {
    // Forward the raw multipart body untouched, including the
    // browser-generated boundary in Content-Type.
    init.body = await req.arrayBuffer();
    const contentType = req.headers.get('Content-Type');
    if (contentType) (init.headers as Record<string, string>)['Content-Type'] = contentType;
  }

  let robloxResp: Response;
  try {
    robloxResp = await fetch(targetUrl, init);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'unknown error';
    return new Response(JSON.stringify({ error: 'Upstream fetch to Roblox failed: ' + msg }), {
      status: 502,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }

  const respBody = await robloxResp.arrayBuffer();
  return new Response(respBody, {
    status: robloxResp.status,
    headers: {
      ...corsHeaders,
      'Content-Type': robloxResp.headers.get('Content-Type') || 'application/json',
    },
  });
};

// Makes the function answer at /proxy/* instead of the default /.netlify/functions/roblox-proxy/*
export const config = {
  path: '/proxy/*',
};
