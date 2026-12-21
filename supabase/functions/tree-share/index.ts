import { createClient } from 'npm:@supabase/supabase-js@2.49.8';
import { handleTreeShareAction, ShareError } from './handler.mjs';
import { hash } from './validation.mjs';

const headers = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'content-type, apikey',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Cache-Control': 'no-store',
};

const reply = (body: unknown, status = 200) => Response.json(body, { status, headers });

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers });
  if (request.method !== 'POST') return reply({ error: 'Unsupported request.' }, 405);

  try {
    const reader = request.body?.getReader();
    if (!reader) return reply({ error: 'Request body cannot be empty.' }, 400);

    let bytes = 0;
    const chunks: Uint8Array[] = [];
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.length;
      if (bytes > 2 * 1024 * 1024) {
        await reader.cancel();
        return reply({ error: 'Request payload is too large. Please resize the image and retry.' }, 413);
      }
      chunks.push(value);
    }

    const body = new Uint8Array(bytes);
    let offset = 0;
    for (const chunk of chunks) {
      body.set(chunk, offset);
      offset += chunk.length;
    }

    let input: unknown;
    try {
      input = JSON.parse(new TextDecoder().decode(body));
    } catch {
      return reply({ error: 'Invalid request format.' }, 400);
    }
    if (!input || typeof input !== 'object') {
      return reply({ error: 'Invalid request format.' }, 400);
    }

    const secret = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
    const db = createClient(Deno.env.get('SUPABASE_URL') || '', secret, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const clientIp = (request.headers.get('x-forwarded-for') || 'unknown').split(',')[0].trim();
    const sourceHash = await hash(`${secret}|${clientIp}`);

    return reply(await handleTreeShareAction(input, db, sourceHash));
  } catch (error) {
    if (error instanceof ShareError) {
      return reply({ error: error.message }, error.status);
    }
    if (
      error instanceof Error &&
      /photo manifest|photo count|JPEG|image dimensions|photo encoding|Only JPEG/i.test(error.message)
    ) {
      return reply({ error: error.message }, 400);
    }
    console.error('Tree share failed');
    return reply({ error: 'Sharing service is temporarily unavailable. Please try again later.' }, 503);
  }
});
