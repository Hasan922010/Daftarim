import { LiveAudioEngine } from '@/modules/speech';
import type { UserRole } from '@/shared/types/common';
import { executeToolCall } from './dispatcher';
import { prepareAiContextAndTools } from './llm-client';
import type { AgentOutcome, AiToolName } from './types';

export interface LiveServerMessage {
  setupComplete?: unknown;
  serverContent?: {
    interrupted?: boolean;
    turnComplete?: boolean;
    inputTranscription?: { text?: string };
    outputTranscription?: { text?: string };
    modelTurn?: {
      parts?: Array<{
        text?: string;
        inlineData?: { mimeType?: string; data?: string };
      }>;
    };
  };
  toolCall?: {
    functionCalls?: Array<{ id?: string; name: string; args?: Record<string, unknown> }>;
  };
}

export interface LiveSession {
  getAnalyser: () => AnalyserNode | null;
  sendText: (text: string) => void;
  interrupt: () => void;
  destroy: () => void;
}

export interface LiveSocketLike {
  readyState: number;
  send: (data: string) => void;
  close: (code?: number) => void;
  onopen: (() => void) | null;
  onmessage: ((ev: { data: string }) => void) | null;
  onerror: (() => void) | null;
  onclose: ((ev?: { code?: number; reason?: string }) => void) | null;
}

export function resolveLiveWsUrl(aiProxyUrl = ''): string {
  const envBase = (import.meta.env.VITE_API_BASE_URL || '').trim();
  const proxyBase = aiProxyUrl.trim().replace(/\/api\/ai-agent\/?$/, '');
  const rawBase = envBase || proxyBase || (typeof window !== 'undefined' ? window.location.origin : 'http://localhost:4173');
  const wsBase = rawBase.replace(/\/+$/, '').replace(/^http:/i, 'ws:').replace(/^https:/i, 'wss:');
  return `${wsBase}/api/live-agent`;
}

export async function handleLiveServerMessage(
  msg: LiveServerMessage,
  deps: {
    shopName: string;
    role: UserRole;
    usdRate: number;
    engine: Pick<LiveAudioEngine, 'enqueuePcm24k' | 'interrupt'>;
    sendJson: (payload: unknown) => void;
    onOutcome: (outcome: AgentOutcome) => void;
    onUserText?: (text: string) => void;
    onAssistantText?: (text: string) => void;
    onTurnEnd?: () => void;
  }
): Promise<void> {
  if (msg.serverContent?.interrupted) {
    deps.engine.interrupt();
    deps.onTurnEnd?.();
  }

  const userTranscript = msg.serverContent?.inputTranscription?.text?.trim();
  if (userTranscript) deps.onUserText?.(userTranscript);

  const outTranscript = msg.serverContent?.outputTranscription?.text?.trim();
  if (outTranscript) deps.onAssistantText?.(outTranscript);

  for (const part of msg.serverContent?.modelTurn?.parts ?? []) {
    if (part.inlineData?.data && part.inlineData.mimeType?.startsWith('audio/pcm')) {
      deps.engine.enqueuePcm24k(part.inlineData.data);
    }
    if (part.text?.trim()) {
      deps.onAssistantText?.(part.text.trim());
    }
  }

  if (msg.serverContent?.turnComplete) {
    deps.onTurnEnd?.();
  }

  const calls = msg.toolCall?.functionCalls ?? [];
  if (calls.length === 0) return;

  const responses: Array<{ id?: string; name: string; response: Record<string, unknown> }> = [];
  for (const fc of calls) {
    const outcome = await executeToolCall(
      { name: fc.name as AiToolName, args: fc.args ?? {} },
      { shopName: deps.shopName, role: deps.role, usdRate: deps.usdRate }
    );
    deps.onOutcome(outcome);
    const pendingGate =
      outcome.status === 'needs_confirmation' || outcome.status === 'needs_disambiguation';
    responses.push({
      id: fc.id,
      name: fc.name,
      response: {
        status: pendingGate ? 'PENDING_USER_CONFIRMATION' : outcome.status,
        result: outcome.reply,
      },
    });
  }

  deps.sendJson({ toolResponse: { functionResponses: responses } });
}

export async function createLiveSession(options: {
  shopName: string;
  aiProxyUrl: string;
  role?: UserRole;
  usdRate?: number;
  onOutcome: (outcome: AgentOutcome) => void;
  onUserText?: (text: string) => void;
  onAssistantText?: (text: string) => void;
  onTurnEnd?: () => void;
  onVoiceActivity?: (active: boolean, rms: number) => void;
  onFallback: (reason: string) => void;
  createSocket?: (url: string) => LiveSocketLike;
  engine?: LiveAudioEngine;
}): Promise<LiveSession> {
  if (typeof window !== 'undefined' && window.isSecureContext === false) {
    throw new Error("Real-time ovoz uchun HTTPS yoki localhost kerak.");
  }

  const role = options.role ?? 'owner';
  const usdRate = options.usdRate ?? 12_850;
  const engine = options.engine ?? new LiveAudioEngine();
  const { contextText, tools } = await prepareAiContextAndTools('', role);

  let destroyed = false;
  let ws: LiveSocketLike | null = null;
  let reconnectAttempts = 0;
  let fallbackSent = false;
  let setupReady = false;

  const notifyFallback = (reason: string) => {
    if (destroyed || fallbackSent) return;
    fallbackSent = true;
    options.onFallback(reason);
  };

  const sendJson = (payload: unknown) => {
    if (ws && ws.readyState === 1) {
      ws.send(JSON.stringify(payload));
    }
  };

  const closeSocket = () => {
    ws?.close(1000);
    ws = null;
  };

  const connect = (waitForOpen: boolean) =>
    new Promise<void>((resolve, reject) => {
      if (destroyed) {
        resolve();
        return;
      }
      const url = resolveLiveWsUrl(options.aiProxyUrl);
      const socket = options.createSocket
        ? options.createSocket(url)
        : (new WebSocket(url) as unknown as LiveSocketLike);
      ws = socket;

      let settled = false;
      const timer = waitForOpen
        ? setTimeout(() => {
            if (settled) return;
            settled = true;
            socket.close(1000);
            reject(new Error('Jonli ulanish vaqti tugadi (serverni ./run.sh bilan qayta ishga tushiring).'));
          }, 6000)
        : undefined;

      socket.onopen = () => {
        reconnectAttempts = 0;
        setupReady = false;
        sendJson({
          setup: {
            model: 'models/gemini-live-1',
            generationConfig: {
              responseModalities: ['AUDIO'],
              speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Puck' } } },
            },
            inputAudioTranscription: {},
            outputAudioTranscription: {},
            systemInstruction: { parts: [{ text: contextText }] },
            tools: [{ functionDeclarations: tools }],
          },
        });
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          resolve();
        }
      };

      socket.onmessage = (ev) => {
        try {
          const msg = JSON.parse(String(ev.data)) as LiveServerMessage;
          if (msg.setupComplete !== undefined) setupReady = true;
          void handleLiveServerMessage(msg, {
            shopName: options.shopName,
            role,
            usdRate,
            engine,
            sendJson,
            onOutcome: options.onOutcome,
            onUserText: options.onUserText,
            onAssistantText: options.onAssistantText,
            onTurnEnd: options.onTurnEnd,
          });
        } catch {
          // Ignore malformed upstream frames.
        }
      };

      socket.onerror = () => {
        if (!settled && waitForOpen) {
          settled = true;
          clearTimeout(timer);
          reject(
            new Error('Jonli ulanish ochilmadi (serverni ./run.sh bilan qayta ishga tushiring).')
          );
          return;
        }
        notifyFallback('Jonli ulanishda xatolik — oflayn/REST rejimga o‘tildi.');
      };

      socket.onclose = (ev) => {
        const rawReason = ev?.reason || '';
        const quotaHit = /quota|billing|quota_exceeded|resource.?exhausted/i.test(rawReason);
        const quotaMsg =
          'Gemini API kvotasi tugagan. "Qisqa buyruq (oflayn)" rejimidan foydalaning yoki Google AI Studio\'da billing/kalitni tekshiring.';
        const detail = rawReason ? ` (${ev?.code}: ${rawReason})` : ev?.code && ev.code !== 1000 ? ` (${ev.code})` : '';
        if (!settled && waitForOpen) {
          settled = true;
          clearTimeout(timer);
          reject(new Error(quotaHit ? quotaMsg : `Jonli ulanish rad etildi${detail}.`));
          return;
        }
        if (destroyed) return;
        if (quotaHit) {
          notifyFallback(quotaMsg);
          return;
        }
        if (typeof navigator !== 'undefined' && navigator.onLine && reconnectAttempts < 1 && ev?.code !== 1000) {
          reconnectAttempts += 1;
          setTimeout(() => void connect(false), 1200);
        } else {
          notifyFallback(`Jonli suhbat yakunlandi${detail}.`);
        }
      };

      if (!waitForOpen && !settled) {
        settled = true;
        resolve();
      }
    });

  await connect(true);
  try {
    await engine.start({
      onMicChunk: (data) => {
        if (!setupReady) return;
        sendJson({
          realtimeInput: { mediaChunks: [{ mimeType: 'audio/pcm;rate=16000', data }] },
        });
      },
      onVoiceActivity: options.onVoiceActivity,
    });
  } catch (err) {
    destroyed = true;
    closeSocket();
    engine.destroy();
    throw err;
  }

  return {
    getAnalyser: () => engine.getAnalyser(),
    sendText: (text) => {
      if (!text.trim()) return;
      sendJson({
        clientContent: { turns: [{ role: 'user', parts: [{ text: text.trim() }] }], turnComplete: true },
      });
    },
    interrupt: () => engine.interrupt(),
    destroy: () => {
      destroyed = true;
      closeSocket();
      engine.destroy();
    },
  };
}
