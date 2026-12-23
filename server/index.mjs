import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { handleAiAgentRequest, readJsonBody } from './ai-proxy.mjs';
import { attachLiveProxy } from './live-proxy.mjs';
import { isAuthorized } from './security.mjs';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST_DIR = path.join(ROOT_DIR, 'dist');
const DATA_DIR = path.join(ROOT_DIR, '.data');
const SYNC_FILE = path.join(DATA_DIR, 'sync-log.jsonl');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.wasm': 'application/wasm',
  '.onnx': 'application/octet-stream',
  '.tzf': 'application/octet-stream',
  '.bin': 'application/octet-stream',
  '.webmanifest': 'application/manifest+json',
};

function readDotEnv(filePath) {
  const env = {};
  if (!fs.existsSync(filePath)) return env;
  for (const line of fs.readFileSync(filePath, 'utf8').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq > 0) env[trimmed.slice(0, eq).trim()] = trimmed.slice(eq + 1).trim();
  }
  return env;
}

function getEnv() {
  const fileEnv = readDotEnv(path.join(ROOT_DIR, '.env'));
  return {
    apiKey: process.env.GEMINI_API_KEY || fileEnv.GEMINI_API_KEY || '',
    model: process.env.GEMINI_MODEL || fileEnv.GEMINI_MODEL || 'gemini-3.5-flash-lite',
    liveModel: process.env.GEMINI_LIVE_MODEL || fileEnv.GEMINI_LIVE_MODEL || 'gemini-live-1',
    port: Number(process.env.PORT || 4173),
    apiSecret: (process.env.API_SECRET || fileEnv.API_SECRET || '').trim(),
    allowedOrigin: (process.env.ALLOWED_ORIGIN || fileEnv.ALLOWED_ORIGIN || '').trim(),
  };
}

const rateBuckets = new Map();
function isRateLimited(ip, limit = 30, windowMs = 60_000) {
  const now = Date.now();
  if (rateBuckets.size > 1000) {
    for (const [k, v] of rateBuckets) {
      if (now - v.start >= windowMs) rateBuckets.delete(k);
    }
  }
  const bucket = rateBuckets.get(ip);
  if (!bucket || now - bucket.start >= windowMs) {
    rateBuckets.set(ip, { start: now, count: 1 });
    return false;
  }
  bucket.count += 1;
  return bucket.count > limit;
}

function rotateSyncLogIfLarge(maxBytes = 10_485_760) {
  if (fs.existsSync(SYNC_FILE) && fs.statSync(SYNC_FILE).size >= maxBytes) {
    fs.renameSync(SYNC_FILE, path.join(DATA_DIR, 'sync-log.prev.jsonl'));
  }
}

function setSecurityHeaders(res, allowedOrigin) {
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  res.setHeader('Cross-Origin-Embedder-Policy', 'credentialless');
  if (allowedOrigin) {
    res.setHeader('Access-Control-Allow-Origin', allowedOrigin);
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Api-Secret');
  }
}

function serveStatic(reqPath, res) {
  let decoded = '/';
  try {
    decoded = decodeURIComponent((reqPath || '/').split('?')[0]);
  } catch {
    decoded = '/';
  }
  const normalized = path.normalize(decoded).replace(/^(\.\.[/\\])+/, '');
  let target = path.resolve(DIST_DIR, `.${normalized === '/' ? '/index.html' : normalized}`);
  if (
    !target.startsWith(`${DIST_DIR}${path.sep}`) ||
    !fs.existsSync(target) ||
    fs.statSync(target).isDirectory()
  ) {
    target = path.join(DIST_DIR, 'index.html');
  }
  const ext = path.extname(target).toLowerCase();
  const baseName = path.basename(target);
  res.statusCode = 200;
  res.setHeader('Content-Type', MIME_TYPES[ext] || 'application/octet-stream');
  if (baseName === 'index.html' || baseName === 'sw.js') {
    res.setHeader('Cache-Control', 'no-cache');
  } else if (target.includes(`${path.sep}assets${path.sep}`)) {
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
  }
  fs.createReadStream(target).pipe(res);
}

export function createServer() {
  const server = http.createServer(async (req, res) => {
    const env = getEnv();
    setSecurityHeaders(res, env.allowedOrigin);
    if (req.method === 'OPTIONS') {
      res.statusCode = 204;
      res.end();
      return;
    }

    const pathname = (req.url || '/').split('?')[0];
    if (pathname === '/api/health') {
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ ok: true }));
      return;
    }

    const isApiWrite =
      (pathname === '/api/ai-agent' || pathname === '/api/sync') && req.method === 'POST';
    if (isApiWrite) {
      if (!isAuthorized(req, env.apiSecret)) {
        res.statusCode = 401;
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({ error: 'Unauthorized' }));
        return;
      }
      const clientIp = req.socket?.remoteAddress || 'unknown';
      if (isRateLimited(clientIp)) {
        res.statusCode = 429;
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({ error: 'Too many requests' }));
        return;
      }
    }

    if (pathname === '/api/ai-agent' && req.method === 'POST') {
      await handleAiAgentRequest(req, res, { apiKey: env.apiKey, model: env.model });
      return;
    }

    if (pathname === '/api/sync' && req.method === 'POST') {
      try {
        const body = await readJsonBody(req, 1_048_576);
        const items = Array.isArray(body.items) ? body.items : [];
        fs.mkdirSync(DATA_DIR, { recursive: true });
        if (items.length > 0) {
          rotateSyncLogIfLarge();
          const lines = items.map((item) => JSON.stringify(item)).join('\n') + '\n';
          fs.appendFileSync(SYNC_FILE, lines, 'utf8');
        }
        res.statusCode = 200;
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({ syncedIds: items.map((i) => i.id).filter(Boolean) }));
      } catch (err) {
        res.statusCode = err?.statusCode || 500;
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({ error: err instanceof Error ? err.message : 'Sync error' }));
      }
      return;
    }

    serveStatic(pathname, res);
  });

  attachLiveProxy(server, () => {
    const env = getEnv();
    return { ...env, isRateLimited };
  });
  return server;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { port } = getEnv();
  createServer().listen(port, '0.0.0.0', () => {
    console.log(`Daftarim server listening on http://0.0.0.0:${port}`);
  });
}
