/// <reference types="vite/client" />
import { defineConfig, loadEnv, type Connect, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';
import { handleAiAgentRequest } from './server/ai-proxy.mjs';
import { attachLiveProxy } from './server/live-proxy.mjs';

function localAiProxyPlugin(mode: string): Plugin {
  const rootDir = new URL('.', import.meta.url).pathname;
  const middleware: Connect.NextHandleFunction = async (req, res, next) => {
    const reqAny = req as unknown as { url?: string; method?: string };
    const pathname = reqAny.url?.split('?')[0];
    if (pathname !== '/api/ai-agent' || reqAny.method !== 'POST') return next();
    const env = loadEnv(mode, rootDir, '');
    await handleAiAgentRequest(req, res, {
      apiKey: env.GEMINI_API_KEY ?? '',
      model: env.GEMINI_MODEL || undefined,
    });
  };
  const attachLive = (httpServer: unknown) => {
    if (!httpServer) return;
    attachLiveProxy(httpServer, () => {
      const env = loadEnv(mode, rootDir, '');
      return {
        apiKey: env.GEMINI_API_KEY ?? '',
        liveModel: env.GEMINI_LIVE_MODEL || undefined,
        apiSecret: env.API_SECRET || undefined,
      };
    });
  };
  return {
    name: 'daftarim-ai-proxy',
    configureServer(server) {
      server.middlewares.use(middleware);
      attachLive(server.httpServer);
    },
    configurePreviewServer(server) {
      server.middlewares.use(middleware);
      attachLive(server.httpServer);
    },
  };
}

export default defineConfig(({ mode }) => ({
  plugins: [
    localAiProxyPlugin(mode),
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png'],
      manifest: {
        id: '/',
        name: 'Daftarim — AI Qarz Daftar & Savdo',
        short_name: 'Daftarim',
        description: "Internetsiz ishlaydigan, o'zbekcha ovozli AI Agentga ega qarz daftar va savdo PWA",
        theme_color: '#0f766e',
        background_color: '#f8fafc',
        display: 'standalone',
        orientation: 'portrait',
        lang: 'uz',
        scope: '/',
        start_url: '/',
        categories: ['business', 'finance', 'productivity'],
        icons: [
          {
            src: '/icons/icon-192.png',
            sizes: '192x192',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: '/icons/icon-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: '/icons/icon-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
          {
            src: '/icons/icon.svg',
            sizes: 'any',
            type: 'image/svg+xml',
            purpose: 'any',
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
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          vendor: ['react', 'react-dom', 'dexie', 'zod', 'zustand'],
          reports: ['xlsx', 'jspdf', 'jspdf-autotable', 'recharts'],
        },
      },
    },
  },
  resolve: {
    alias: {
      '@': new URL('./src', import.meta.url).pathname,
    },
  },
}));
