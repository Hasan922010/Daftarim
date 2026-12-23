import type { Currency } from '@/shared/types/common';
import type { ParsedAmount, ParsedSaleItem, ToolCall } from './types';

export function parseUzbekAmount(text: string): ParsedAmount | null {
  const lower = text.toLowerCase();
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

function detectCurrency(text: string): Currency {
  return /\$|dollar|usd/i.test(text) ? 'USD' : 'UZS';
}

function extractCustomerPrefix(clause: string): string | undefined {
  const match = clause
    .trim()
    .match(/^([A-Za-zO'‘’Gʻʻʼ\-]+(?:\s+(?:aka|opa|uka|xola|amaki))?)\b/i);
  if (!match) return undefined;
  const candidate = match[1].trim();
  const stopWords = new Set([
    'bugungi',
    'jami',
    'kam',
    'omborga',
    'ombor',
    'bekor',
    'ortga',
    'excel',
    'pdf',
    'sotuv',
    'kirim',
  ]);
  return stopWords.has(candidate.toLowerCase()) ? undefined : candidate;
}

function extractSaleItems(clause: string): ParsedSaleItem[] {
  const items: ParsedSaleItem[] = [];
  const itemRegex = /(\d+(?:[.,]\d+)?)\s*(?:ta|kg|litr|l|qop|pachka|metr)?\s+([A-Za-zO'‘’Gʻʻʼ\-]+(?:\s+[A-Za-zO'‘’Gʻʻʼ\-]+)?)/gi;
  const skipWords = new Set(['ming', 'mln', 'million', 'dollar', 'usd', 'som', "so'm", 'so‘m']);

  for (const m of clause.matchAll(itemRegex)) {
    const qty = Number(m[1].replace(',', '.'));
    let prod = m[2].trim();
    prod = prod.replace(/\b(nasiyaga|qarzga|naqdga|kartaga|sot|oldi|va|esa)\b.*$/i, '').trim();
    const firstWord = prod.split(/\s+/)[0]?.toLowerCase() ?? '';
    if (!prod || skipWords.has(firstWord)) continue;
    if (qty > 0) items.push({ productName: prod, quantity: qty });
  }
  return items;
}

function parseSingleClause(rawClause: string): ToolCall | null {
  const clause = rawClause.trim();
  if (!clause) return null;
  const lower = clause.toLowerCase();

  if (/(bekor qil|ortga qaytar|undo)/i.test(lower)) {
    return { name: 'undo_last_action', args: {} };
  }

  if (/(bugungi savdo|foyda|jami qarz|statistika|hisobotni ko'rsat|hisobot$)/i.test(lower)) {
    return { name: 'get_analytics', args: {} };
  }

  if (/(kam qolgan|tugayotgan)/i.test(lower)) {
    return { name: 'get_low_stock', args: {} };
  }

  if (/\bexcel\b/i.test(lower)) {
    return { name: 'export_report', args: { format: 'excel' } };
  }
  if (/\bpdf\b/i.test(lower)) {
    return { name: 'export_report', args: { format: 'pdf' } };
  }

  if (/\b(kirim|keldi)\b/i.test(lower)) {
    const items = extractSaleItems(clause);
    const amountInfo = parseUzbekAmount(clause.replace(/^\d+\s*(?:ta|kg|litr|qop|pachka|metr)?/i, ''));
    if (items.length > 0 && amountInfo) {
      return {
        name: 'add_stock_in',
        args: {
          productName: items[0].productName,
          quantity: items[0].quantity,
          unitCost: amountInfo.amount,
          currency: amountInfo.currency,
          paymentMethod: /nasiya|qarz/i.test(lower) ? 'debt' : 'cash',
        },
      };
    }
  }

  const customerName = extractCustomerPrefix(clause);

  if (/(qaytardi|to'ladi|toladi|berdi)/i.test(lower)) {
    const amountInfo = parseUzbekAmount(clause);
    if (amountInfo) {
      return {
        name: 'record_payment',
        args: {
          customerName,
          amount: amountInfo.amount,
          currency: amountInfo.currency,
        },
      };
    }
  }

  if (/(sot|oldi)/i.test(lower)) {
    const items = extractSaleItems(clause);
    if (items.length > 0) {
      const paymentMethod = /nasiya|qarz/i.test(lower)
        ? 'debt'
        : /karta|click|payme/i.test(lower)
          ? 'card'
          : 'cash';
      return {
        name: 'create_sale',
        args: {
          customerName,
          paymentMethod,
          items,
        },
      };
    }
  }

  if (/(nasiya|qarz)/i.test(lower)) {
    const amountInfo = parseUzbekAmount(clause);
    if (amountInfo) {
      return {
        name: 'add_debt',
        args: {
          customerName,
          amount: amountInfo.amount,
          currency: detectCurrency(clause),
          note: clause,
        },
      };
    }
  }

  const findMatch = lower.match(/^(.+?)\s+(?:qoldig|narx|nechta)/i);
  if (findMatch) {
    return { name: 'find_product', args: { query: findMatch[1].trim() } };
  }

  return null;
}

export function parseOfflineCommand(text: string): ToolCall[] {
  const clauses = text
    .split(/[;\n]+/)
    .map((c) => c.trim())
    .filter(Boolean);

  const calls: ToolCall[] = [];
  for (const clause of clauses) {
    const parsed = parseSingleClause(clause);
    if (parsed) calls.push(parsed);
  }
  return calls;
}
