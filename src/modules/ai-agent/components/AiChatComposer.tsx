import { useRef } from 'react';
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

      <div className="grid grid-cols-2 gap-2">
        <PushToTalkButton
          status={speechStatus}
          onStart={onVoiceStart}
          onStop={() => speechService.finishListening()}
        />
        <Button
          type="button"
          variant={liveActive ? 'danger' : 'secondary'}
          size="lg"
          onClick={onToggleLive}
          className="rounded-2xl"
        >
          {liveActive ? <Square className="h-4 w-4" aria-hidden="true" /> : <Radio className="h-4 w-4" aria-hidden="true" />}
          <span>{liveActive ? 'Jonli tugatish' : 'Jonli suhbat'}</span>
        </Button>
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
