import { useState } from 'react';
import { Delete, Lock, Store } from 'lucide-react';
import { Button, Input } from '@/shared/ui/primitives';
import { useAuthStore } from '../store';

export function AuthGate() {
  const { initialized, setup, unlock } = useAuthStore();
  const [shopName, setShopName] = useState('');
  const [pin, setPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [step, setStep] = useState<'shop' | 'pin' | 'confirm'>('shop');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const handleDigit = async (digit: string) => {
    if (busy) return;
    setError('');
    if (!initialized) {
      if (step === 'pin') {
        const next = (pin + digit).slice(0, 6);
        setPin(next);
        if (next.length === 6) setStep('confirm');
      } else if (step === 'confirm') {
        const next = (confirmPin + digit).slice(0, 6);
        setConfirmPin(next);
        if (next.length === 6) {
          if (next !== pin) {
            setError('PIN kodlar mos kelmadi. Qaytadan kiriting.');
            setConfirmPin('');
            return;
          }
          setBusy(true);
          try {
            await setup(shopName, next);
          } catch (err) {
            setError(err instanceof Error ? err.message : 'Xatolik yuz berdi');
          } finally {
            setBusy(false);
          }
        }
      }
      return;
    }

    const next = (pin + digit).slice(0, 6);
    setPin(next);
    if (next.length === 6) {
      setBusy(true);
      const ok = await unlock(next);
      setBusy(false);
      if (!ok) {
        setError("Noto'g'ri PIN kod");
        setPin('');
      }
    }
  };

  const handleBackspace = () => {
    setError('');
    if (!initialized && step === 'confirm') {
      setConfirmPin((p) => p.slice(0, -1));
    } else {
      setPin((p) => p.slice(0, -1));
    }
  };

  const activePin = !initialized && step === 'confirm' ? confirmPin : pin;

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-slate-50 px-5 py-8 dark:bg-slate-950">
      <div className="w-full max-w-sm space-y-6 rounded-3xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-col items-center text-center">
          <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-teal-700 text-white">
            {initialized ? <Lock className="h-7 w-7" /> : <Store className="h-7 w-7" />}
          </div>
          <h1 className="text-xl font-bold">
            {initialized
              ? 'Daftarim qulflangan'
              : step === 'shop'
                ? "Do'koningizni yarating"
                : step === 'pin'
                  ? "6 raqamli PIN o'rnating"
                  : 'PIN kodni tasdiqlang'}
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            {initialized
              ? 'Kirish uchun 6 raqamli PIN kodni kiriting'
              : step === 'shop'
                ? "Internetsiz ishlaydigan qarz daftar va savdo tizimi"
                : "Ilova xavfsizligi uchun 6 ta raqam tanlang"}
          </p>
        </div>

        {!initialized && step === 'shop' ? (
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              if (!shopName.trim()) {
                setError("Do'kon nomini kiriting");
                return;
              }
              setError('');
              setStep('pin');
            }}
          >
            <Input
              label="Do'kon nomi"
              placeholder="Masalan: Baraka Market"
              value={shopName}
              onChange={(e) => setShopName(e.target.value)}
              error={error}
              autoFocus
            />
            <Button type="submit" className="w-full" size="lg">
              Davom etish
            </Button>
          </form>
        ) : (
          <div className="space-y-5">
            <div className="flex justify-center gap-3">
              {Array.from({ length: 6 }, (_, i) => (
                <div
                  key={i}
                  className={`h-3.5 w-3.5 rounded-full transition-colors ${
                    i < activePin.length ? 'bg-teal-700 dark:bg-teal-400' : 'bg-slate-200 dark:bg-slate-700'
                  }`}
                />
              ))}
            </div>

            {error && <p className="text-center text-sm font-medium text-rose-600">{error}</p>}

            <div className="grid grid-cols-3 gap-3">
              {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => void handleDigit(d)}
                  className="flex h-14 items-center justify-center rounded-2xl bg-slate-100 text-xl font-semibold hover:bg-slate-200 active:bg-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700"
                >
                  {d}
                </button>
              ))}
              <div />
              <button
                type="button"
                onClick={() => void handleDigit('0')}
                className="flex h-14 items-center justify-center rounded-2xl bg-slate-100 text-xl font-semibold hover:bg-slate-200 active:bg-slate-300 dark:bg-slate-800 dark:hover:bg-slate-700"
              >
                0
              </button>
              <button
                type="button"
                onClick={handleBackspace}
                aria-label="O'chirish"
                className="flex h-14 items-center justify-center rounded-2xl bg-slate-100 text-slate-700 hover:bg-slate-200 active:bg-slate-300 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                <Delete className="h-5 w-5" />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
