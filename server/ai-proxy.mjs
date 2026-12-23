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
    let contents;
    if (Array.isArray(body.contents) && body.contents.length > 0) {
      contents = body.contents;
    } else {
      const history = Array.isArray(body.history)
        ? body.history
            .filter((h) => h && typeof h.text === 'string' && h.text.trim())
            .slice(-6)
            .map((h) => ({
              role: h.role === 'assistant' ? 'model' : 'user',
              parts: [{ text: h.text }],
            }))
        : [];
      const userParts = [{ text: body.prompt ?? '' }];
      if (body.image?.base64 && body.image?.mimeType) {
        userParts.push({
          inlineData: { mimeType: body.image.mimeType, data: body.image.base64 },
        });
      }
      contents = [...history, { role: 'user', parts: userParts }];
    }

    const upstream = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(key)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(20_000),
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: `${body.systemPrompt ?? ''}\n${body.context ?? ''}` }] },
          contents,
          tools: [{ functionDeclarations: body.tools ?? [] }],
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
    const parts = data.candidates?.[0]?.content?.parts ?? [];
    const calls = parts
      .filter((p) => p.functionCall)
      .map((p) => ({ name: p.functionCall.name, args: p.functionCall.args ?? {} }));
    const text = parts.map((p) => p.text ?? '').join('').trim() || undefined;

    res.statusCode = 200;
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ calls, text }));
  } catch (err) {
    res.statusCode = err?.statusCode || 500;
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ error: err instanceof Error ? err.message : 'AI proxy error' }));
  }
}
