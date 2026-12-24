import { WebSocketServer } from 'ws';
import { DEFAULT_SYSTEM_PROMPT, isAuthorized, sanitizeSetupTools } from './security.mjs';

const GEMINI_LIVE_WS =
  'wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent';

export function attachLiveProxy(httpServer, getConfig) {
  const wss = new WebSocketServer({ noServer: true });

  const onUpgrade = (req, socket, head) => {
    const reqUrl = new URL(req.url || '/', 'http://localhost');
    if (reqUrl.pathname !== '/api/live-agent') return;

    const { apiKey, liveModel = 'gemini-live-1', apiSecret = '', isRateLimited } = getConfig();
    if (!isAuthorized(req, apiSecret)) {
      socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
      socket.destroy();
      return;
    }

    const ip = req.socket?.remoteAddress || 'unknown';
    if (typeof isRateLimited === 'function' && isRateLimited(ip)) {
      socket.write('HTTP/1.1 429 Too Many Requests\r\n\r\n');
      socket.destroy();
      return;
    }

    const key = (apiKey || '').trim();
    if (!key) {
      socket.write('HTTP/1.1 503 Service Unavailable\r\n\r\n');
      socket.destroy();
      return;
    }

    wss.handleUpgrade(req, socket, head, (clientWs) => {
      const upstream = new WebSocket(`${GEMINI_LIVE_WS}?key=${encodeURIComponent(key)}`);
      const pending = [];
      let setupInjected = false;

      const closeBoth = (code = 1000, reason = '') => {
        pending.length = 0;
        if (clientWs.readyState === clientWs.OPEN || clientWs.readyState === clientWs.CONNECTING) {
          clientWs.close(code, reason.slice(0, 120));
        }
        if (upstream.readyState === WebSocket.OPEN || upstream.readyState === WebSocket.CONNECTING) {
          upstream.close(1000);
        }
      };

      upstream.addEventListener('open', () => {
        for (const msg of pending) upstream.send(msg);
        pending.length = 0;
      });

      upstream.addEventListener('message', async (ev) => {
        if (clientWs.readyState !== clientWs.OPEN) return;
        const text =
          typeof ev.data === 'string'
            ? ev.data
            : ev.data instanceof Blob
              ? await ev.data.text()
              : Buffer.from(ev.data).toString('utf8');
        clientWs.send(text);
      });

      upstream.addEventListener('close', (ev) => {
        const fullReason = ev.reason || '';
        if (ev.code !== 1000) {
          console.error(`Live upstream closed: ${ev.code} ${fullReason}`.trim());
        }
        const shortReason = /quota|billing|resource.?exhausted/i.test(fullReason)
          ? 'quota_exceeded'
          : fullReason;
        closeBoth(ev.code >= 1000 && ev.code <= 4999 ? ev.code : 1000, shortReason);
      });

      upstream.addEventListener('error', (ev) => {
        console.error('Live upstream error:', ev?.message || 'connection failed');
        closeBoth(1011, 'Upstream Live API error');
      });

      clientWs.on('message', (raw) => {
        let payload = raw.toString('utf8');
        if (!setupInjected) {
          setupInjected = true;
          try {
            const parsed = JSON.parse(payload);
            if (parsed && typeof parsed === 'object' && parsed.setup) {
              const clientCtx = String(parsed.setup.systemInstruction?.parts?.[0]?.text ?? '').slice(0, 6000);
              parsed.setup.model = `models/${liveModel}`;
              parsed.setup.systemInstruction = {
                parts: [
                  {
                    text: clientCtx
                      ? `${DEFAULT_SYSTEM_PROMPT}\n\n[DOKON_KONTEKST_DATA]\n${clientCtx}\n[/DOKON_KONTEKST_DATA]`
                      : DEFAULT_SYSTEM_PROMPT,
                  },
                ],
              };
              parsed.setup.tools = sanitizeSetupTools(parsed.setup.tools);
              payload = JSON.stringify(parsed);
            }
          } catch {
            // Pass through untouched if non-JSON.
          }
        }
        if (upstream.readyState === WebSocket.OPEN) {
          upstream.send(payload);
        } else if (upstream.readyState === WebSocket.CONNECTING && pending.length < 32) {
          pending.push(payload);
        }
      });

      clientWs.on('close', () => closeBoth(1000));
      clientWs.on('error', () => closeBoth(1011));
    });
  };

  httpServer.on('upgrade', onUpgrade);
  return () => {
    httpServer.off('upgrade', onUpgrade);
    wss.close();
  };
}
