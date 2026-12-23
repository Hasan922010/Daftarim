import { useRef, useState } from 'react';
import { Camera, Loader2, Plus, Trash2 } from 'lucide-react';
import { ledgerService } from '@/modules/ledger';
import { useSettingsStore } from '@/modules/settings';
import { newId } from '@/shared/lib/format';
import type { Currency } from '@/shared/types/common';
import { Button, Modal, useToast } from '@/shared/ui/primitives';
import { extractLedgerRowsFromImage, type LedgerImportRow } from '../ledger-import';
import { customerService } from '../service';
import type { Customer } from '../types';

export function LedgerImportModal({
  open,
  existingCustomers,
  onClose,
  onDataChanged,
}: {
  open: boolean;
  existingCustomers: Customer[];
  onClose: () => void;
  onDataChanged: () => void;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const aiProxyUrl = useSettingsStore((s) => s.settings.aiProxyUrl);
  const { showToast } = useToast();

  const [rows, setRows] = useState<LedgerImportRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const resetAndClose = () => {
    setRows([]);
    setError('');
    setLoading(false);
    setSaving(false);
    onClose();
  };

  const handleFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setError('');
    setLoading(true);
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const res = String(reader.result ?? '');
        const base64 = res.split(',')[1];
        if (!base64) throw new Error("Rasmni o'qib bo'lmadi.");
        const parsed = await extractLedgerRowsFromImage(
          { base64, mimeType: file.type || 'image/jpeg' },
          aiProxyUrl
        );
        if (parsed.length === 0) {
          setError("Rasmdan qarz yozuvlari topilmadi. Yorug'roq va aniqroq rasm yuklang.");
        }
        setRows(parsed);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Rasmni tahlil qilishda xatolik.");
      } finally {
        setLoading(false);
      }
    };
    reader.onerror = () => {
      setLoading(false);
      setError("Faylni o'qishda xatolik.");
    };
    reader.readAsDataURL(file);
  };

  const updateRow = (id: string, patch: Partial<LedgerImportRow>) => {
    setRows((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  };

  const removeRow = (id: string) => {
    setRows((prev) => prev.filter((r) => r.id !== id));
  };

  const selectedRows = rows.filter((r) => r.selected && r.name.trim() && r.amount > 0);

  const handleSave = async () => {
    if (selectedRows.length === 0) return;
    setSaving(true);
    try {
      const byName = new Map(existingCustomers.map((c) => [c.name.trim().toLowerCase(), c]));
      let savedCount = 0;

      for (const row of selectedRows) {
        const key = row.name.trim().toLowerCase();
        let customer = byName.get(key);
        if (!customer) {
          customer = await customerService.create({
            name: row.name.trim(),
            phone: row.phone,
          });
          byName.set(key, customer);
        }
        await ledgerService.addDebt({
          entityType: 'customer',
          entityId: customer.id,
          amount: row.amount,
          currency: row.currency,
          sourceType: 'manual',
          dueDate: row.dueDate,
          note: row.note || "Qog'oz daftardan import",
        });
        savedCount += 1;
      }

      showToast(`${savedCount} ta qarz yozuvi import qilindi`, 'success');
      onDataChanged();
      resetAndClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Saqlashda xatolik yuz berdi.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open={open} title="Qog'oz daftardan import" onClose={resetAndClose}>
      <div className="space-y-3">
        <p className="text-sm text-slate-600 dark:text-slate-400">
          Daftar sahifasini rasmga oling — AI mijoz va qarz summalarini jadvalga chiqaradi. Saqlashdan oldin tekshirib olishingiz mumkin.
        </p>

        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          capture="environment"
          className="hidden"
          onChange={handleFile}
        />

        <Button
          type="button"
          variant="secondary"
          className="w-full"
          disabled={loading || saving}
          onClick={() => fileRef.current?.click()}
        >
          {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Camera className="h-4 w-4" />}
          {loading ? "AI daftar sahifasini o'qiyapti..." : 'Rasm tanlash / Suratga olish'}
        </Button>

        {error && (
          <p className="rounded-xl bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:bg-rose-950/40 dark:text-rose-300">
            {error}
          </p>
        )}

        {rows.length > 0 && (
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs font-medium text-slate-500">
              <span>Topilgan yozuvlar: {rows.length} ta</span>
              <button
                type="button"
                onClick={() =>
                  setRows((prev) => [
                    ...prev,
                    { id: newId(), selected: true, name: '', amount: 0, currency: 'UZS' },
                  ])
                }
                className="inline-flex items-center gap-1 text-teal-700 dark:text-teal-400"
              >
                <Plus className="h-3.5 w-3.5" /> Qator qo'shish
              </button>
            </div>

            <div className="max-h-72 space-y-2 overflow-y-auto pr-0.5">
              {rows.map((row) => (
                <div
                  key={row.id}
                  className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-2.5 dark:border-slate-700 dark:bg-slate-800/60"
                >
                  <div className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={row.selected}
                      onChange={(e) => updateRow(row.id, { selected: e.target.checked })}
                      aria-label={`${row.name || 'Yozuv'} ni tanlash`}
                      className="h-4 w-4 accent-teal-700"
                    />
                    <input
                      value={row.name}
                      onChange={(e) => updateRow(row.id, { name: e.target.value })}
                      placeholder="Mijoz ismi"
                      className="min-h-[36px] flex-1 rounded-lg border border-slate-300 bg-white px-2.5 text-sm dark:border-slate-600 dark:bg-slate-900"
                    />
                    <button
                      type="button"
                      onClick={() => removeRow(row.id)}
                      aria-label="O'chirish"
                      className="flex h-9 w-9 items-center justify-center rounded-lg text-rose-500 hover:bg-rose-100 dark:hover:bg-rose-950/50"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                  <div className="grid grid-cols-[1fr_76px_1fr] gap-2">
                    <input
                      type="number"
                      min="0"
                      value={row.amount || ''}
                      onChange={(e) => updateRow(row.id, { amount: Number(e.target.value) })}
                      placeholder="Summa"
                      className="min-h-[36px] rounded-lg border border-slate-300 bg-white px-2.5 text-sm dark:border-slate-600 dark:bg-slate-900"
                    />
                    <select
                      value={row.currency}
                      onChange={(e) => updateRow(row.id, { currency: e.target.value as Currency })}
                      className="min-h-[36px] rounded-lg border border-slate-300 bg-white px-1.5 text-xs dark:border-slate-600 dark:bg-slate-900"
                    >
                      <option value="UZS">UZS</option>
                      <option value="USD">USD</option>
                    </select>
                    <input
                      value={row.note ?? ''}
                      onChange={(e) => updateRow(row.id, { note: e.target.value })}
                      placeholder="Izoh"
                      className="min-h-[36px] rounded-lg border border-slate-300 bg-white px-2.5 text-sm dark:border-slate-600 dark:bg-slate-900"
                    />
                  </div>
                </div>
              ))}
            </div>

            <Button
              type="button"
              className="w-full"
              disabled={selectedRows.length === 0 || saving}
              onClick={() => void handleSave()}
            >
              {saving ? 'Saqlanmoqda...' : `Tanlanganlarni saqlash (${selectedRows.length} ta)`}
            </Button>
          </div>
        )}
      </div>
    </Modal>
  );
}
