import { Mic, Square, Volume2 } from 'lucide-react';
import type { SpeechStatus } from '../types';

export function PushToTalkButton({
  status,
  onStart,
  onStop,
}: {
  status: SpeechStatus;
  onStart: () => void;
  onStop: () => void;
}) {
  const isListening = status === 'listening' || status === 'loading';
  const label =
    status === 'loading'
      ? 'Model yuklanmoqda...'
      : status === 'listening'
        ? "Tinglayapman... (to'xtatish)"
        : status === 'processing'
          ? 'Tahlil qilyapman...'
          : status === 'speaking'
            ? 'Gapiryapman...'
            : 'Bosib gapiring';

  return (
    <button
      type="button"
      onClick={isListening ? onStop : onStart}
      disabled={status === 'processing'}
      className={`flex min-h-[52px] w-full items-center justify-center gap-2.5 rounded-2xl px-4 py-3 text-base font-semibold text-white transition-all active:scale-[0.98] ${
        isListening
          ? 'animate-pulse bg-rose-600 hover:bg-rose-700'
          : status === 'speaking'
            ? 'bg-emerald-600'
            : 'bg-teal-700 hover:bg-teal-800'
      }`}
    >
      {isListening ? (
        <Square className="h-5 w-5" />
      ) : status === 'speaking' ? (
        <Volume2 className="h-5 w-5" />
      ) : (
        <Mic className="h-5 w-5" />
      )}
      <span>{label}</span>
    </button>
  );
}
