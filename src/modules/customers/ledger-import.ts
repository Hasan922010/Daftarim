import { newId } from '@/shared/lib/format';
import type { Currency } from '@/shared/types/common';

export interface LedgerImportRow {
  id: string;
  selected: boolean;
  name: string;
  amount: number;
  currency: Currency;
  phone?: string;
  dueDate?: string;
  note?: string;
}

export const LEDGER_IMPORT_PROMPT = [
  "Ushbu qog'oz qarz daftari sahifasidagi barcha qarzdorlik yozuvlarini o'qib chiq.",
  "Hech qanday izohsiz, FAQAT JSON massiv qaytar. Har bir qator formati:",
  '[{"name":"Ism","amount":50000,"currency":"UZS","phone":"","dueDate":"","note":"izoh"}]',
  "Valyuta dollar/usd/$ bo'lsa \"USD\", aks holda \"UZS\". Sana bo'lsa YYYY-MM-DD, bo'lmasa \"\".",
  "Agar hech qanday yozuv topilmasa [] qaytar.",
].join(' ');

export function parseLedgerImportRows(rawText: string): LedgerImportRow[] {
  const cleaned = rawText
    .replace(/```json\s*/gi, '')
    .replace(/```/g, '')
    .trim();

  const start = cleaned.indexOf('[');
  const end = cleaned.lastIndexOf(']');
  if (start === -1 || end === -1 || end <= start) return [];

  let parsed: unknown;
  try {
    parsed = JSON.parse(cleaned.slice(start, end + 1));
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) return [];

  const rows: LedgerImportRow[] = [];
  for (const item of parsed) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const name = String(rec.name ?? '').trim();
    const rawAmt = typeof rec.amount === 'number' ? rec.amount : Number(String(rec.amount ?? '').replace(/[^\d.-]/g, ''));
    if (!name || !Number.isFinite(rawAmt) || rawAmt <= 0) continue;

    const rawCurr = String(rec.currency ?? '').trim().toUpperCase();
    const currency: Currency = rawCurr === 'USD' || rawCurr === '$' ? 'USD' : 'UZS';
    const phone = String(rec.phone ?? '').trim() || undefined;
    const rawDue = String(rec.dueDate ?? '').trim();
    const dueDate = /^\d{4}-\d{2}-\d{2}$/.test(rawDue) ? rawDue : undefined;
    const note = String(rec.note ?? '').trim() || undefined;

    rows.push({
      id: newId(),
      selected: true,
      name,
      amount: Math.round(rawAmt * 100) / 100,
      currency,
      phone,
      dueDate,
      note,
    });
  }
  return rows;
}

export async function extractLedgerRowsFromImage(
  image: { base64: string; mimeType: string },
  aiProxyUrl: string
): Promise<LedgerImportRow[]> {
  if (!navigator.onLine) {
    throw new Error("Daftar rasmini o'qish uchun internet kerak.");
  }
  const envBase = (import.meta.env.VITE_API_BASE_URL || '').trim().replace(/\/+$/, '');
  const endpoint = aiProxyUrl.trim() || (envBase ? `${envBase}/api/ai-agent` : '/api/ai-agent');

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      prompt: LEDGER_IMPORT_PROMPT,
      context: 'Qogoz qarz daftari sahifasini jadvalga ajratish.',
      image,
      tools: [],
    }),
  });
  if (!res.ok) throw new Error(`AI xatoligi: ${res.status}`);
  const data = (await res.json()) as { text?: string };
  return parseLedgerImportRows(data.text ?? '');
}
