import { useCallback, useEffect, useRef, useState } from 'react';
import { Bot, Sparkles, X } from 'lucide-react';
import { useAuthStore } from '@/modules/auth';
import { analyticsService } from '@/modules/reports';
import { useSettingsStore } from '@/modules/settings';
import { speechService, WaveformCanvas, type SpeechStatus } from '@/modules/speech';
import { newId, nowIso } from '@/shared/lib/format';
import { executeToolCall, runAgentPrompt } from '../dispatcher';
import type { LlmAttachment } from '../llm-client';
import type { AgentOutcome, ChatEntry, PendingConfirmation, ToolCall } from '../types';
import { AiChatComposer } from './AiChatComposer';
import { AiChatMessages } from './AiChatMessages';
import { useLiveVoice } from './useLiveVoice';

export function AiAgentSheet({
  onDataChanged,
  onNavigate,
  externalOpen,
  onExternalOpenChange,
  hideFab = false,
}: {
  onDataChanged: () => void;
  onNavigate: (tab: string) => void;
  externalOpen?: boolean;
  onExternalOpenChange?: (open: boolean) => void;
  hideFab?: boolean;
}) {
  const [internalOpen, setInternalOpen] = useState(false);
  const open = externalOpen ?? internalOpen;
  const setOpen = (next: boolean) => {
    setInternalOpen(next);
    onExternalOpenChange?.(next);
  };
  const [input, setInput] = useState('');
  const [speechStatus, setSpeechStatus] = useState<SpeechStatus>('idle');
  const [image, setImage] = useState<LlmAttachment | undefined>();
  const [hints, setHints] = useState<{ overdue: number; lowStock: number }>({ overdue: 0, lowStock: 0 });
  const [messages, setMessages] = useState<ChatEntry[]>([
    {
      id: 'welcome',
      role: 'assistant',
      text: "Assalomu alaykum! Savdo, kirim, nasiya yoki to'lovni ovoz bilan ayting yoki yozing.",
      createdAt: nowIso(),
    },
  ]);
  const [confirmation, setConfirmation] = useState<PendingConfirmation | null>(null);
  const [actionLink, setActionLink] = useState<{ label: string; url: string } | null>(null);
  const [disambiguation, setDisambiguation] = useState<{
    question: string;
    call: ToolCall;
    options: Array<{ id: string; label: string; patchArgs: Record<string, unknown> }>;
  } | null>(null);

  const profile = useAuthStore((s) => s.profile);
  const settings = useSettingsStore((s) => s.settings);
  const shopName = profile?.shopName ?? settings.shopName;
  const activeTurnRef = useRef<'user' | 'assistant' | null>(null);

  const pushMessage = useCallback((role: 'user' | 'assistant', text: string, undoable = false) => {
    activeTurnRef.current = null;
    setMessages((prev) => [
      ...prev.slice(-14),
      { id: newId(), role, text, undoable, createdAt: nowIso() },
    ]);
  }, []);

  const appendTranscript = useCallback((role: 'user' | 'assistant', chunk: string) => {
    const clean = chunk.trim();
    if (!clean) return;
    setMessages((prev) => {
      const last = prev[prev.length - 1];
      if (activeTurnRef.current === role && last && last.role === role) {
        const needsSpace = last.text.length > 0 && !/^[.,!?;:)\]]/.test(clean);
        const updated = { ...last, text: `${last.text}${needsSpace ? ' ' : ''}${clean}` };
        return [...prev.slice(0, -1), updated];
      }
      activeTurnRef.current = role;
      return [...prev.slice(-14), { id: newId(), role, text: clean, createdAt: nowIso() }];
    });
  }, []);

  const endTranscriptTurn = useCallback(() => {
    activeTurnRef.current = null;
  }, []);

  const applyLiveOutcome = useCallback(
    (outcome: AgentOutcome) => {
      pushMessage('assistant', outcome.reply, Boolean(outcome.undoable));
      setActionLink(outcome.actionLink ?? null);
      if (outcome.status === 'needs_confirmation' && outcome.confirmation) {
        setConfirmation(outcome.confirmation);
      } else if (outcome.status === 'needs_disambiguation' && outcome.disambiguation) {
        setDisambiguation(outcome.disambiguation);
      } else {
        setConfirmation(null);
        setDisambiguation(null);
        onDataChanged();
        if (outcome.navigateTo) onNavigate(outcome.navigateTo);
      }
    },
    [onDataChanged, onNavigate, pushMessage]
  );

  const onAssistantMsg = useCallback((txt: string) => appendTranscript('assistant', txt), [appendTranscript]);
  const onUserMsg = useCallback((txt: string) => appendTranscript('user', txt), [appendTranscript]);

  const { liveActive, voiceActive, liveRef, stopLive, toggleLive } = useLiveVoice({
    open,
    shopName,
    aiProxyUrl: settings.aiProxyUrl,
    role: profile?.role ?? 'owner',
    usdRate: settings.usdRate,
    setSpeechStatus,
    onMessage: onAssistantMsg,
    onUserMessage: onUserMsg,
    onTurnEnd: endTranscriptTurn,
    onOutcome: applyLiveOutcome,
  });

  const closeSheet = useCallback(() => {
    stopLive();
    speechService.stop();
    setOpen(false);
  }, [stopLive]);

  useEffect(() => {
    if (!open) return;
    if (settings.ttsEnabled) speechService.warmUp();
    void analyticsService
      .getDashboardSummary()
      .then((s) => setHints({ overdue: s.overdueCount, lowStock: s.lowStockCount }))
      .catch(() => {});
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeSheet();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, settings.ttsEnabled, closeSheet]);

  const speakIfEnabled = async (text: string) => {
    if (!settings.ttsEnabled) return;
    setSpeechStatus('speaking');
    try {
      await speechService.speak(text);
    } finally {
      setSpeechStatus('idle');
    }
  };

  const handleOutcome = async (outcome: AgentOutcome) => {
    applyLiveOutcome(outcome);
    await speakIfEnabled(outcome.reply);
  };

  const handlePromptSubmit = async (text: string) => {
    const clean = text.trim();
    if (!clean && !image) return;
    if (liveActive && liveRef.current && clean && !image) {
      setInput('');
      pushMessage('user', clean);
      liveRef.current.sendText(clean);
      return;
    }
    const attached = image;
    const history = messages
      .filter((m) => m.id !== 'welcome')
      .slice(-6)
      .map((m) => ({ role: m.role, text: m.text }));
    setInput('');
    setImage(undefined);
    pushMessage('user', attached ? `${clean || 'Rasm'} [Rasm biriktirildi]` : clean);
    setSpeechStatus('processing');
    try {
      const outcome = await runAgentPrompt(clean, {
        shopName,
        aiProxyUrl: settings.aiProxyUrl,
        role: profile?.role ?? 'owner',
        usdRate: settings.usdRate,
        history,
        image: attached,
      });
      await handleOutcome(outcome);
    } catch (err) {
      pushMessage('assistant', err instanceof Error ? err.message : 'Buyruqni bajarishda xatolik yuz berdi.');
    } finally {
      setSpeechStatus((s) => (s === 'processing' ? 'idle' : s));
    }
  };

  const handleVoiceStart = async () => {
    setSpeechStatus('loading');
    try {
      const text = await speechService.listen({
        onStart: () => setSpeechStatus('listening'),
        onPartial: (partial) => setInput(partial),
        onFinish: () => setSpeechStatus('processing'),
      });
      setSpeechStatus('idle');
      if (text) {
        await handlePromptSubmit(text);
      } else {
        setInput('');
        pushMessage('assistant', "Ovoz eshitilmadi, qaytadan urinib ko'ring.");
      }
    } catch (err) {
      setSpeechStatus('idle');
      pushMessage(
        'assistant',
        err instanceof Error ? err.message : "Ovozni tushunib bo'lmadi."
      );
    }
  };

  const handleImagePick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const res = String(reader.result ?? '');
      const base64 = res.split(',')[1];
      if (base64) setImage({ base64, mimeType: file.type || 'image/jpeg' });
    };
    reader.readAsDataURL(file);
  };

  const handleUndoLast = async () => {
    const out = await executeToolCall(
      { name: 'undo_last_action', args: {} },
      { shopName, role: profile?.role ?? 'owner', usdRate: settings.usdRate }
    );
    await handleOutcome(out);
  };

  return (
    <>
      {!hideFab && (
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label="AI Agentni ochish"
          className="fixed bottom-20 right-4 z-40 flex h-14 w-14 items-center justify-center rounded-full bg-teal-700 text-white shadow-lg shadow-teal-900/30 transition-transform hover:scale-105 active:scale-95"
        >
          <Sparkles className="h-6 w-6" aria-hidden="true" />
        </button>
      )}

      {open && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 sm:items-center sm:p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) closeSheet();
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="AI Yordamchi"
            className="flex max-h-[88vh] w-full max-w-lg flex-col rounded-t-3xl bg-white p-4 shadow-2xl sm:rounded-3xl dark:bg-slate-900"
          >
            <div className="mb-3 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-teal-100 text-teal-700 dark:bg-teal-950 dark:text-teal-300">
                  <Bot className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="font-semibold">AI Yordamchi</h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    O‘zbekcha ovozli va matnli boshqaruv
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={closeSheet}
                aria-label="Yopish"
                className="flex h-11 w-11 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            <AiChatMessages
              messages={messages}
              confirmation={confirmation}
              disambiguation={disambiguation}
              actionLink={actionLink}
              onUndoLast={() => void handleUndoLast()}
              onConfirm={async () => {
                if (!confirmation) return;
                const out = await executeToolCall(confirmation.call, {
                  shopName,
                  confirmed: true,
                  role: profile?.role ?? 'owner',
                  usdRate: settings.usdRate,
                });
                setConfirmation(null);
                if (liveActive && liveRef.current) {
                  applyLiveOutcome(out);
                  liveRef.current.sendText(`Tasdiqlandi: ${out.reply}`);
                } else {
                  await handleOutcome(out);
                }
              }}
              onCancelConfirm={() => {
                setConfirmation(null);
                pushMessage('assistant', 'Amal bekor qilindi.');
              }}
              onPickDisambiguation={async (opt) => {
                if (!disambiguation) return;
                const patched: ToolCall = {
                  name: disambiguation.call.name,
                  args: { ...disambiguation.call.args, ...opt.patchArgs },
                };
                setDisambiguation(null);
                const out = await executeToolCall(patched, {
                  shopName,
                  role: profile?.role ?? 'owner',
                  usdRate: settings.usdRate,
                });
                if (liveActive && liveRef.current) {
                  applyLiveOutcome(out);
                  liveRef.current.sendText(`Tanlandi: ${out.reply}`);
                } else {
                  await handleOutcome(out);
                }
              }}
            />

            {liveActive && (
              <div className="mb-2.5">
                <WaveformCanvas analyser={liveRef.current?.getAnalyser() ?? null} active={voiceActive} />
              </div>
            )}

            <AiChatComposer
              input={input}
              hasImage={Boolean(image)}
              hints={hints}
              speechStatus={speechStatus}
              liveActive={liveActive}
              onInputChange={setInput}
              onSubmit={(t) => void handlePromptSubmit(t)}
              onVoiceStart={() => void handleVoiceStart()}
              onToggleLive={() => void toggleLive()}
              onImagePick={handleImagePick}
            />
          </div>
        </div>
      )}
    </>
  );
}
