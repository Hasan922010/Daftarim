/// <reference types="vite/client" />
import { defineConfig, loadEnv, type Connect, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

type NodeReq = { url?: string; method?: string } & AsyncIterable<Uint8Array>;
type NodeRes = {
  statusCode: number;
  setHeader: (name: string, value: string) => void;
  end: (body?: string) => void;
};

function createAiProxyMiddleware(
  getEnv: () => { apiKey: string; model: string }
): Connect.NextHandleFunction {
  return async (rawReq, rawRes, next) => {
    const req = rawReq as unknown as NodeReq;
    const res = rawRes as unknown as NodeRes;
    const pathname = req.url?.split('?')[0];
    if (pathname !== '/api/ai-agent' || req.method !== 'POST') return next();
    const { apiKey, model } = getEnv();
    if (!apiKey) {
      res.statusCode = 503;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ error: 'GEMINI_API_KEY .env faylda kiritilmagan' }));
      return;
    }
    try {
      const chunks: Uint8Array[] = [];
      let totalBytes = 0;
      for await (const chunk of req) {
        totalBytes += chunk.length;
        if (totalBytes > 262_144) {
          res.statusCode = 413;
          res.end(JSON.stringify({ error: 'Payload too large' }));
          return;
        }
        chunks.push(chunk);
      }
      const body = JSON.parse(new TextDecoder().decode(concatBytes(chunks))) as {
        systemPrompt: string;
        context: string;
        prompt: string;
        tools: unknown[];
      };

      const upstream = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: AbortSignal.timeout(20_000),
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: `${body.systemPrompt}\n${body.context}` }] },
            contents: [{ role: 'user', parts: [{ text: body.prompt }] }],
            tools: [{ functionDeclarations: body.tools }],
          }),
        }
      );

      if (!upstream.ok) {
        res.statusCode = upstream.status;
        res.end(await upstream.text());
        return;
      }

      const data = (await upstream.json()) as {
        candidates?: Array<{
          content?: { parts?: Array<{ text?: string; functionCall?: { name: string; args?: Record<string, unknown> } }> };
        }>;
      };
      const parts = data.candidates?.[0]?.content?.parts ?? [];
      const calls = parts
        .filter((p) => p.functionCall)
        .map((p) => ({ name: p.functionCall!.name, args: p.functionCall!.args ?? {} }));
      const text = parts.map((p) => p.text ?? '').join('').trim() || undefined;

      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ calls, text }));
    } catch (err) {
      res.statusCode = 500;
      res.end(JSON.stringify({ error: err instanceof Error ? err.message : 'AI proxy error' }));
    }
  };
}

function concatBytes(chunks: Uint8Array[]): Uint8Array {
  const total = chunks.reduce((s, c) => s + c.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.length;
  }
  return out;
}

function localAiProxyPlugin(): Plugin {
  const rootDir = new URL('.', import.meta.url).pathname;
  // Read .env dynamically on request so pasting a key into .env works after restart without rebuild.
  const getEnv = () => {
    const env = loadEnv('production', rootDir, '');
    return {
      apiKey: (env.GEMINI_API_KEY ?? '').trim(),
      model: (env.GEMINI_MODEL ?? 'gemini-3.5-flash-lite').trim() || 'gemini-3.5-flash-lite',
    };
  };
  const middleware = createAiProxyMiddleware(getEnv);
  return {
    name: 'daftarim-ai-proxy',
    configureServer(server) {
      server.middlewares.use(middleware);
    },
    configurePreviewServer(server) {
      server.middlewares.use(middleware);
    },
  };
}

export default defineConfig({
  plugins: [
    localAiProxyPlugin(),
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icons/icon.svg'],
      manifest: {
        name: 'Daftarim — AI Qarz Daftar & Savdo',
        short_name: 'Daftarim',
        description: "Internetsiz ishlaydigan, o'zbekcha ovozli AI Agentga ega qarz daftar va savdo PWA",
        theme_color: '#0f766e',
        background_color: '#f8fafc',
        display: 'standalone',
        orientation: 'portrait',
        lang: 'uz',
        start_url: '/',
        icons: [
          {
            src: '/icons/icon.svg',
            sizes: 'any',
            type: 'image/svg+xml',
            purpose: 'any maskable',
          },
        ],
      },
      workbox: {
        // Keep initial precache lean; cache large speech-assets lazily on first use.
        globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
        globIgnores: ['**/speech-assets/**'],
        runtimeCaching: [
          {
            urlPattern: /\/speech-assets\/.*/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'daftarim-speech-assets-v1',
              expiration: {
                maxEntries: 40,
                maxAgeSeconds: 60 * 60 * 24 * 365,
              },
              cacheableResponse: {
                statuses: [0, 200],
              },
            },
          },
        ],
      },
    }),
  ],
  server: {
    headers: {
      'Cross-Origin-Opener-Policy': 'same-origin',
      'Cross-Origin-Embedder-Policy': 'credentialless',
    },
  },
  preview: {
    allowedHosts: true,
    headers: {
      'Cross-Origin-Opener-Policy': 'same-origin',
      'Cross-Origin-Embedder-Policy': 'credentialless',
    },
  },
  resolve: {
    alias: {
      '@': new URL('./src', import.meta.url).pathname,
    },
  },
});
