import { useCallback, useEffect, useRef, useState } from 'react';
import { speechService, type SpeechStatus } from '@/modules/speech';
import type { UserRole } from '@/shared/types/common';
import { createLiveSession, type LiveSession } from '../live-client';
import type { AgentOutcome } from '../types';

export function useLiveVoice(params: {
  open: boolean;
  shopName: string;
  aiProxyUrl: string;
  role: UserRole;
  usdRate: number;
  setSpeechStatus: (status: SpeechStatus) => void;
  onMessage: (text: string) => void;
  onUserMessage?: (text: string) => void;
  onTurnEnd?: () => void;
  onOutcome: (outcome: AgentOutcome) => void;
}) {
  const [liveActive, setLiveActive] = useState(false);
  const [voiceActive, setVoiceActive] = useState(false);
  const liveRef = useRef<LiveSession | null>(null);
  const paramsRef = useRef(params);
  paramsRef.current = params;

  const stopLive = useCallback(() => {
    liveRef.current?.destroy();
    liveRef.current = null;
    setLiveActive(false);
    setVoiceActive(false);
    paramsRef.current.setSpeechStatus('idle');
  }, []);

  useEffect(() => {
    if (!params.open) stopLive();
  }, [params.open, stopLive]);

  useEffect(() => {
    return () => {
      liveRef.current?.destroy();
      liveRef.current = null;
    };
  }, []);

  const toggleLive = async () => {
    if (liveActive) {
      stopLive();
      return;
    }
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      paramsRef.current.onMessage("Internet yo'q — chapdagi tugma orqali oflayn ovozdan foydalaning.");
      return;
    }
    speechService.stop();
    paramsRef.current.setSpeechStatus('loading');
    try {
      const p = paramsRef.current;
      const session = await createLiveSession({
        shopName: p.shopName,
        aiProxyUrl: p.aiProxyUrl,
        role: p.role,
        usdRate: p.usdRate,
        onOutcome: (out) => paramsRef.current.onOutcome(out),
        onUserText: (txt) => paramsRef.current.onUserMessage?.(txt),
        onAssistantText: (txt) => paramsRef.current.onMessage(txt),
        onTurnEnd: () => paramsRef.current.onTurnEnd?.(),
        onVoiceActivity: setVoiceActive,
        onFallback: (reason) => {
          stopLive();
          paramsRef.current.onMessage(reason);
        },
      });
      liveRef.current = session;
      setLiveActive(true);
      paramsRef.current.setSpeechStatus('live');
    } catch (err) {
      stopLive();
      paramsRef.current.onMessage(err instanceof Error ? err.message : 'Jonli rejim ishga tushmadi.');
    }
  };

  return { liveActive, voiceActive, liveRef, stopLive, toggleLive };
}
