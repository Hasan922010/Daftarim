import { Button, ConfirmCard } from '@/shared/ui/primitives';
import type { ChatEntry, PendingConfirmation, ToolCall } from '../types';

export function AiChatMessages({
  messages,
  confirmation,
  disambiguation,
  onConfirm,
  onCancelConfirm,
  onPickDisambiguation,
}: {
  messages: ChatEntry[];
  confirmation: PendingConfirmation | null;
  disambiguation: {
    question: string;
    call: ToolCall;
    options: Array<{ id: string; label: string; patchArgs: Record<string, unknown> }>;
  } | null;
  onConfirm: () => void;
  onCancelConfirm: () => void;
  onPickDisambiguation: (opt: { id: string; label: string; patchArgs: Record<string, unknown> }) => void;
}) {
  return (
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
          onConfirm={onConfirm}
          onCancel={onCancelConfirm}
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
                onClick={() => onPickDisambiguation(opt)}
              >
                {opt.label}
              </Button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
