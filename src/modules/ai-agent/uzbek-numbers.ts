import type { ParsedAmount } from './types';

const UZBEK_NUMS: Record<string, number> = {
  bir: 1, bitta: 1, ikki: 2, ikkita: 2, uch: 3, uchta: 3,
  "to'rt": 4, tort: 4, "to'rtta": 4, besh: 5, beshta: 5,
  olti: 6, oltita: 6, yetti: 7, yettita: 7, sakkiz: 8, sakkizta: 8,
  "to'qqiz": 9, toqqiz: 9, "o'n": 10, on: 10,
  yigirma: 20, "o'ttiz": 30, ottiz: 30, qirq: 40, ellik: 50,
  oltmish: 60, yetmish: 70, sakson: 80, "to'qson": 90, toqson: 90,
  yuz: 100,
};

export function normalizeUzbekNumbers(text: string): string {
  const tokens = text.split(/(\s+)/);
  const out: string[] = [];
  let acc = 0;
  let hasNum = false;

  const flush = () => {
    if (hasNum) {
      out.push(String(acc));
      acc = 0;
      hasNum = false;
    }
  };

  for (const tok of tokens) {
    if (/^\s+$/.test(tok)) {
      if (!hasNum) out.push(tok);
      continue;
    }
    const clean = tok.toLowerCase().replace(/[.,!?]+$/, '');
    const val = UZBEK_NUMS[clean];
    if (val !== undefined) {
      if (val === 100) acc = (acc || 1) * 100;
      else acc += val;
      hasNum = true;
    } else {
      if (hasNum) {
        flush();
        out.push(' ');
      }
      out.push(tok);
    }
  }
  flush();
  return out.join('');
}

export function parseUzbekAmount(text: string): ParsedAmount | null {
  const normalized = normalizeUzbekNumbers(text);
  const lower = normalized.toLowerCase();
  const usdMatch = lower.match(/(?:\$\s*(\d+(?:[.,]\d+)?)|(\d+(?:[.,]\d+)?)\s*(?:dollar|usd|\$))/i);
  if (usdMatch) {
    const raw = (usdMatch[1] ?? usdMatch[2]).replace(',', '.');
    return { amount: Number(raw), currency: 'USD' };
  }

  const uzsMatch = lower.match(/(\d+(?:[.,]\d+)?)\s*(mln|million|ming|som|so'm|so‘m)?/i);
  if (!uzsMatch) return null;
  let num = Number(uzsMatch[1].replace(',', '.'));
  if (!Number.isFinite(num) || num <= 0) return null;

  const unit = (uzsMatch[2] ?? '').toLowerCase();
  if (unit === 'mln' || unit === 'million') num *= 1_000_000;
  else if (unit === 'ming') num *= 1_000;

  return { amount: num, currency: 'UZS' };
}
