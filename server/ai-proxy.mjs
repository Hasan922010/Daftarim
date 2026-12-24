import { DEFAULT_SYSTEM_PROMPT, sanitizeSetupTools } from './security.mjs';

export async function readJsonBody(req, maxBytes = 262_144) {
  const chunks = [];
  let totalBytes = 0;
  for await (const chunk of req) {
    totalBytes += chunk.length;
    if (totalBytes > maxBytes) {
      const err = new Error('Payload too large');
      err.statusCode = 413;
      throw err;
    }
    chunks.push(chunk);
  }
  const merged = new Uint8Array(totalBytes);
  let offset = 0;
  for (const c of chunks) {
    merged.set(c, offset);
    offset += c.length;
  }
  try {
    return JSON.parse(new TextDecoder().decode(merged));
  } catch {
    const err = new Error('Invalid JSON payload');
    err.statusCode = 400;
    throw err;
  }
}

const responseCache = new Map();
const CACHE_TTL_MS = 120_000;
const READ_ONLY_CACHE_TOOLS = new Set([
  'find_product',
  'get_low_stock',
  'get_customer_info',
  'get_supplier_info',
  'get_analytics',
  'get_history',
]);

export async function handleAiAgentRequest(req, res, { apiKey, model = 'gemini-3.5-flash-lite' }) {
  const key = (apiKey || '').trim();
  if (!key) {
    res.statusCode = 503;
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ error: 'GEMINI_API_KEY .env faylda kiritilmagan' }));
    return;
  }

  try {
    const body = await readJsonBody(req, 4_194_304);
    const cacheable = !body.image && !Array.isArray(body.contents);
    const normalizedPrompt = String(body.prompt ?? '').trim().toLowerCase();
    const cacheKey = cacheable ? JSON.stringify([model, normalizedPrompt, body.context ?? '']) : '';
    if (cacheable) {
      const hit = responseCache.get(cacheKey);
      if (hit && Date.now() - hit.at < CACHE_TTL_MS) {
        console.log(`AI cache HIT (${model}): in=0 out=0 total=0`);
        res.statusCode = 200;
        res.setHeader('Content-Type', 'application/json');
        res.end(hit.json);
        return;
      }
    }

    let contents;
    if (Array.isArray(body.contents) && body.contents.length > 0) {
      contents = body.contents;
    } else {
      const userParts = [];
      if (typeof body.context === 'string' && body.context.trim()) {
        userParts.push({
          text: `[DOKON_KONTEKST_DATA]\n${body.context.slice(0, 6000)}\n[/DOKON_KONTEKST_DATA]`,
        });
      }
      userParts.push({ text: String(body.prompt ?? '').slice(0, 2000) });
      if (body.image?.base64 && body.image?.mimeType) {
        userParts.push({
          inlineData: { mimeType: body.image.mimeType, data: body.image.base64 },
        });
      }
      contents = [{ role: 'user', parts: userParts }];
    }

    const tools = sanitizeSetupTools([{ functionDeclarations: body.tools ?? [] }]);

    const upstream = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(key)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(20_000),
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: DEFAULT_SYSTEM_PROMPT }] },
          contents,
          tools,
          generationConfig: { maxOutputTokens: 320, temperature: 0.2 },
        }),
      }
    );

    if (!upstream.ok) {
      res.statusCode = upstream.status;
      res.setHeader('Content-Type', 'application/json');
      res.end(await upstream.text());
      return;
    }

    const data = await upstream.json();
    if (data.usageMetadata) {
      const u = data.usageMetadata;
      console.log(
        `AI tokens (${model}): in=${u.promptTokenCount ?? 0} out=${u.candidatesTokenCount ?? 0} total=${u.totalTokenCount ?? 0}`
      );
    }
    const parts = data.candidates?.[0]?.content?.parts ?? [];
    const calls = parts
      .filter((p) => p.functionCall)
      .map((p) => ({ name: p.functionCall.name, args: p.functionCall.args ?? {} }));
    const text = parts.map((p) => p.text ?? '').join('').trim() || undefined;
    const responseJson = JSON.stringify({ calls, text });

    const readOnlyResult = calls.length === 0 || calls.every((c) => READ_ONLY_CACHE_TOOLS.has(c.name));
    if (cacheable && readOnlyResult) {
      if (responseCache.size >= 50) responseCache.delete(responseCache.keys().next().value);
      responseCache.set(cacheKey, { at: Date.now(), json: responseJson });
    }

    res.statusCode = 200;
    res.setHeader('Content-Type', 'application/json');
    res.end(responseJson);
  } catch (err) {
    res.statusCode = err?.statusCode || 500;
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ error: err instanceof Error ? err.message : 'AI proxy error' }));
  }
}
