import { useEffect, useState } from 'react';
import { Bot, Send, Sparkles, X } from 'lucide-react';
import { useAuthStore } from '@/modules/auth';
import { useSettingsStore } from '@/modules/settings';
import { PushToTalkButton, speechService, type SpeechStatus } from '@/modules/speech';
import { newId, nowIso } from '@/shared/lib/format';
import { Button, ConfirmCard } from '@/shared/ui/primitives';
import { executeToolCall, runAgentPrompt } from '../dispatcher';
import type { ChatEntry, PendingConfirmation, ToolCall } from '../types';

export function AiAgentSheet({
  onDataChanged,
  onNavigate,
}: {
  onDataChanged: () => void;
  onNavigate: (tab: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState('');
  const [speechStatus, setSpeechStatus] = useState<SpeechStatus>('idle');
  const [messages, setMessages] = useState<ChatEntry[]>([
    {
      id: 'welcome',
      role: 'assistant',
      text: "Assalomu alaykum! Savdo, kirim, nasiya yoki to'lovni ovoz bilan ayting yoki yozing.",
      createdAt: nowIso(),
    },
  ]);
  const [confirmation, setConfirmation] = useState<PendingConfirmation | null>(null);
  const [disambiguation, setDisambiguation] = useState<{
    question: string;
    call: ToolCall;
    options: Array<{ id: string; label: string; patchArgs: Record<string, unknown> }>;
  } | null>(null);

  const profile = useAuthStore((s) => s.profile);
  const settings = useSettingsStore((s) => s.settings);
  const shopName = profile?.shopName ?? settings.shopName;

  useEffect(() => {
    if (open && settings.ttsEnabled) {
      speechService.warmUp();
    }
  }, [open, settings.ttsEnabled]);

  const pushMessage = (role: 'user' | 'assistant', text: string) => {
    setMessages((prev) => [...prev.slice(-14), { id: newId(), role, text, createdAt: nowIso() }]);
  };

  const speakIfEnabled = async (text: string) => {
    if (!settings.ttsEnabled) return;
    setSpeechStatus('speaking');
    try {
      await speechService.speak(text);
    } finally {
      setSpeechStatus('idle');
    }
  };

  const handleOutcome = async (outcome: Awaited<ReturnType<typeof runAgentPrompt>>) => {
    pushMessage('assistant', outcome.reply);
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
    await speakIfEnabled(outcome.reply);
  };

  const handlePromptSubmit = async (text: string) => {
    const clean = text.trim();
    if (!clean) return;
    setInput('');
    pushMessage('user', clean);
    setSpeechStatus('processing');
    try {
      const outcome = await runAgentPrompt(clean, {
        shopName,
        aiProxyUrl: settings.aiProxyUrl,
        role: profile?.role ?? 'owner',
        usdRate: settings.usdRate,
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
        onFinish: () => setSpeechStatus('processing'),
      });
      setSpeechStatus('idle');
      if (text) {
        await handlePromptSubmit(text);
      } else {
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

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="AI Agentni ochish"
        className="fixed bottom-20 right-4 z-40 flex h-14 w-14 items-center justify-center rounded-full bg-teal-700 text-white shadow-lg shadow-teal-900/30 transition-transform hover:scale-105 active:scale-95"
      >
        <Sparkles className="h-6 w-6" />
      </button>

      {open && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 sm:items-center sm:p-4">
          <div className="flex max-h-[88vh] w-full max-w-lg flex-col rounded-t-3xl bg-white p-4 shadow-2xl sm:rounded-3xl dark:bg-slate-900">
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
                onClick={() => {
                  speechService.stop();
                  setSpeechStatus('idle');
                  setOpen(false);
                }}
                aria-label="Yopish"
                className="flex h-11 w-11 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mb-3 flex-1 space-y-2.5 overflow-y-auto rounded-2xl bg-slate-50 p-3 dark:bg-slate-950">
              {messages.map((m) => (
                <div
                  key={m.id}
                  className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-sm ${
                    m.role === 'user'
                      ? 'ml-auto bg-teal-700 text-white'
                      : 'bg-white text-slate-800 shadow-sm dark:bg-slate-800 dark:text-slate-100'
                  }`}
                >
                  {m.text}
                </div>
              ))}

              {confirmation && (
                <ConfirmCard
                  title={confirmation.title}
                  message={confirmation.message}
                  tone={confirmation.tone}
                  onConfirm={async () => {
                    const out = await executeToolCall(confirmation.call, {
                      shopName,
                      confirmed: true,
                      role: profile?.role ?? 'owner',
                      usdRate: settings.usdRate,
                    });
                    setConfirmation(null);
                    await handleOutcome(out);
                  }}
                  onCancel={() => {
                    setConfirmation(null);
                    pushMessage('assistant', 'Amal bekor qilindi.');
                  }}
                />
              )}

              {disambiguation && (
                <div className="space-y-2 rounded-2xl border border-teal-200 bg-teal-50 p-3 dark:border-teal-800 dark:bg-teal-950/40">
                  <p className="text-sm font-medium">{disambiguation.question}</p>
                  <div className="flex flex-wrap gap-2">
                    {disambiguation.options.map((opt) => (
                      <Button
                        key={opt.id}
                        size="sm"
                        variant="secondary"
                        onClick={async () => {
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
                          await handleOutcome(out);
                        }}
                      >
                        {opt.label}
                      </Button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="space-y-2.5">
              <PushToTalkButton
                status={speechStatus}
                onStart={() => void handleVoiceStart()}
                onStop={() => {
                  speechService.finishListening();
                }}
              />
              <form
                className="flex gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  void handlePromptSubmit(input);
                }}
              >
                <input
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  placeholder='Masalan: "Ali 2 ta non nasiyaga oldi"'
                  className="min-h-[44px] flex-1 rounded-xl border border-slate-300 bg-white px-3.5 text-sm focus:border-teal-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800"
                />
                <Button type="submit" aria-label="Yuborish" className="px-3.5">
                  <Send className="h-4 w-4" />
                </Button>
              </form>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
