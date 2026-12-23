import { useRef, useState } from 'react';
import { ImagePlus, Radio, Send, Square } from 'lucide-react';
import { PushToTalkButton, speechService, type SpeechStatus } from '@/modules/speech';
import { Button } from '@/shared/ui/primitives';

export function AiChatComposer({
  input,
  hasImage,
  hints,
  speechStatus,
  liveActive,
  onInputChange,
  onSubmit,
  onVoiceStart,
  onToggleLive,
  onImagePick,
}: {
  input: string;
  hasImage: boolean;
  hints: { overdue: number; lowStock: number };
  speechStatus: SpeechStatus;
  liveActive: boolean;
  onInputChange: (val: string) => void;
  onSubmit: (text: string) => void;
  onVoiceStart: () => void;
  onToggleLive: () => void;
  onImagePick: (e: React.ChangeEvent<HTMLInputElement>) => void;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [voiceMode, setVoiceMode] = useState<'ptt' | 'live'>('ptt');
  const activeMode = liveActive ? 'live' : voiceMode;

  return (
    <div className="space-y-2.5">
      {(hints.overdue > 0 || hints.lowStock > 0) && (
        <div className="flex flex-wrap gap-1.5">
          {hints.overdue > 0 && (
            <button
              type="button"
              onClick={() => onSubmit("Muddati o'tgan qarzdorlar kimlar")}
              className="rounded-full bg-rose-100 px-2.5 py-1 text-xs font-medium text-rose-800 dark:bg-rose-950/60 dark:text-rose-300"
            >
              {hints.overdue} ta muddati o'tgan qarz
            </button>
          )}
          {hints.lowStock > 0 && (
            <button
              type="button"
              onClick={() => onSubmit('Kam qolgan mahsulotlar')}
              className="rounded-full bg-amber-100 px-2.5 py-1 text-xs font-medium text-amber-800 dark:bg-amber-950/60 dark:text-amber-300"
            >
              {hints.lowStock} ta kam tovar
            </button>
          )}
        </div>
      )}

      <div className="space-y-2">
        <div
          role="tablist"
          aria-label="Ovoz rejimi"
          className="grid grid-cols-2 rounded-xl bg-slate-100 p-1 text-xs font-medium dark:bg-slate-800"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeMode === 'ptt'}
            disabled={liveActive}
            onClick={() => setVoiceMode('ptt')}
            className={`min-h-[34px] rounded-lg transition-colors ${
              activeMode === 'ptt'
                ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-slate-100'
                : 'text-slate-500 hover:text-slate-800 disabled:opacity-50 dark:text-slate-400'
            }`}
          >
            Qisqa buyruq (oflayn)
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeMode === 'live'}
            onClick={() => setVoiceMode('live')}
            className={`min-h-[34px] rounded-lg transition-colors ${
              activeMode === 'live'
                ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-slate-100'
                : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
            }`}
          >
            Jonli suhbat (AI)
          </button>
        </div>

        {activeMode === 'ptt' ? (
          <PushToTalkButton
            status={speechStatus}
            onStart={onVoiceStart}
            onStop={() => speechService.finishListening()}
          />
        ) : (
          <Button
            type="button"
            variant={liveActive ? 'danger' : 'primary'}
            size="lg"
            onClick={onToggleLive}
            className="w-full rounded-2xl"
          >
            {liveActive ? <Square className="h-4 w-4" aria-hidden="true" /> : <Radio className="h-4 w-4" aria-hidden="true" />}
            <span>{liveActive ? 'Jonli suhbatni tugatish' : 'Jonli suhbatni boshlash'}</span>
          </Button>
        )}
      </div>

      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          onSubmit(input);
        }}
      >
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={onImagePick}
        />
        <Button
          type="button"
          variant={hasImage ? 'primary' : 'secondary'}
          aria-label="Rasm yoki nakladnoy biriktirish"
          onClick={() => fileRef.current?.click()}
          className="px-3"
        >
          <ImagePlus className="h-4 w-4" aria-hidden="true" />
        </Button>
        <input
          value={input}
          onChange={(e) => onInputChange(e.target.value)}
          placeholder='Masalan: "Ali 2 ta non nasiyaga oldi"'
          className="min-h-[44px] flex-1 rounded-xl border border-slate-300 bg-white px-3.5 text-sm focus:border-teal-600 focus:outline-none dark:border-slate-700 dark:bg-slate-800"
        />
        <Button type="submit" aria-label="Yuborish" className="px-3.5">
          <Send className="h-4 w-4" aria-hidden="true" />
        </Button>
      </form>
    </div>
  );
}
