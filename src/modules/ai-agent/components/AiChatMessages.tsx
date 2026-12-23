import { RotateCcw } from 'lucide-react';
import { Button, ConfirmCard } from '@/shared/ui/primitives';
import type { ChatEntry, PendingConfirmation, ToolCall } from '../types';

export function AiChatMessages({
  messages,
  confirmation,
  disambiguation,
  actionLink,
  onConfirm,
  onCancelConfirm,
  onPickDisambiguation,
  onUndoLast,
}: {
  messages: ChatEntry[];
  confirmation: PendingConfirmation | null;
  disambiguation: {
    question: string;
    call: ToolCall;
    options: Array<{ id: string; label: string; patchArgs: Record<string, unknown> }>;
  } | null;
  actionLink?: { label: string; url: string } | null;
  onConfirm: () => void;
  onCancelConfirm: () => void;
  onPickDisambiguation: (opt: { id: string; label: string; patchArgs: Record<string, unknown> }) => void;
  onUndoLast?: () => void;
}) {
  return (
    <div className="mb-3 flex-1 space-y-2.5 overflow-y-auto rounded-2xl bg-slate-50 p-3 dark:bg-slate-950">
      {messages.map((m, idx) => {
        const isLast = idx === messages.length - 1;
        return (
          <div key={m.id} className={m.role === 'user' ? 'flex justify-end' : 'space-y-1.5'}>
            <div
              className={`max-w-[88%] whitespace-pre-line rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed ${
                m.role === 'user'
                  ? 'bg-teal-700 text-white'
                  : 'bg-white text-slate-800 shadow-sm dark:bg-slate-800 dark:text-slate-100'
              }`}
            >
              {m.text}
            </div>
            {m.role === 'assistant' && m.undoable && isLast && onUndoLast && (
              <button
                type="button"
                onClick={onUndoLast}
                className="inline-flex min-h-[34px] items-center gap-1.5 rounded-full border border-slate-300 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Bekor qilish</span>
              </button>
            )}
          </div>
        );
      })}

      {actionLink && (
        <a
          href={actionLink.url}
          target="_blank"
          rel="noreferrer"
          className="inline-flex min-h-[40px] items-center rounded-xl bg-teal-700 px-3.5 text-sm font-medium text-white"
        >
          {actionLink.label}
        </a>
      )}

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
