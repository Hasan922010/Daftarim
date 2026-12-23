import type { Currency } from '@/shared/types/common';
import type { ParsedAmount, ParsedSaleItem, ToolCall } from './types';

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

function detectCurrency(text: string): Currency {
  return /\$|dollar|usd/i.test(text) ? 'USD' : 'UZS';
}

function extractCustomerPrefix(clause: string): string | undefined {
  const match = clause
    .trim()
    .match(/^([A-Za-zO'‘’Gʻʻʼ\-]+(?:\s+(?:aka|opa|uka|xola|amaki))?)/i);
  if (!match) return undefined;
  const candidate = match[1]
    .replace(/(?:ning|ga|dan|ni)$/i, '')
    .trim();
  const stopWords = new Set([
    'bugungi', 'jami', 'kam', 'omborga', 'ombor', 'bekor', 'ortga',
    'excel', 'pdf', 'sotuv', 'kirim', 'yangi', 'oxirgi', 'kimlar', 'qarzdorlar',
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
    prod = prod.replace(/\b(nasiyaga|qarzga|naqdga|kartaga|sot\w*|oldi|va|esa)\b.*$/i, '').trim();
    const firstWord = prod.split(/\s+/)[0]?.toLowerCase() ?? '';
    if (!prod || skipWords.has(firstWord)) continue;
    if (qty > 0) items.push({ productName: prod, quantity: qty });
  }
  return items;
}

function parseSingleClause(rawClause: string): ToolCall | null {
  const clause = normalizeUzbekNumbers(rawClause.trim());
  if (!clause) return null;
  const lower = clause.toLowerCase();

  if (/(bekor qil|ortga qaytar|\bundo\b)/i.test(lower)) {
    return { name: 'undo_last_action', args: {} };
  }

  if (/(oxirgi savdo\w* qaytar|sotuvni qaytar|vozvrat)/i.test(lower)) {
    return { name: 'refund_sale', args: { latest: true } };
  }

  if (/(bugungi savdo|foyda|jami qarz|statistika|hisobotni ko'rsat|hisobot$)/i.test(lower)) {
    return { name: 'get_analytics', args: {} };
  }

  if (/(kam qolgan|tugayotgan)/i.test(lower)) {
    return { name: 'get_low_stock', args: {} };
  }

  if (/(kimlar qarzdor|qarzdorlar)/i.test(lower)) {
    return { name: 'get_customer_info', args: {} };
  }

  if (/\bexcel\b/i.test(lower)) {
    return { name: 'export_report', args: { format: 'excel' } };
  }
  if (/\bpdf\b/i.test(lower)) {
    return { name: 'export_report', args: { format: 'pdf' } };
  }

  // Create customer: "yangi mijoz Sardor telefon +998..."
  const createCust = clause.match(/(?:yangi mijoz|mijoz qo['‘’]?sh)\s+([A-Za-zO'‘’Gʻʻʼ\-]+(?:\s+(?:aka|opa|uka))?)/i);
  if (createCust) {
    const phoneMatch = clause.match(/(\+?\d[\d\s\-]{7,15}\d)/);
    return {
      name: 'create_or_update_customer',
      args: {
        customerName: createCust[1].trim(),
        phone: phoneMatch ? phoneMatch[1].replace(/\s+/g, '') : undefined,
      },
    };
  }

  // Delete customer: "Ali mijozini o'chir"
  const delCust = clause.match(/^(.+?)\s+mijoz\w*\s+o['‘’]?chir/i);
  if (delCust) {
    return { name: 'delete_customer', args: { customerName: delCust[1].trim() } };
  }

  // Create product: "yangi mahsulot Shakar sotuv 16 ming kirim 14 ming qoldiq 20"
  const createProd = clause.match(/(?:yangi mahsulot|mahsulot qo['‘’]?sh)\s+([A-Za-zO'‘’Gʻʻʼ\-]+)/i);
  if (createProd) {
    const saleMatch = clause.match(/(?:sotuv(?:\s+narxi)?|narxi)\s+([^\s,]+(?:\s*(?:ming|mln|million|dollar|\$))?)/i);
    const costMatch = clause.match(/(?:kirim(?:\s+narxi)?|tannarx\w*)\s+([^\s,]+(?:\s*(?:ming|mln|million|dollar|\$))?)/i);
    const qtyMatch = clause.match(/(?:qoldiq|soni)\s+(\d+(?:[.,]\d+)?)/i);
    const saleAmt = saleMatch ? parseUzbekAmount(saleMatch[1]) : null;
    const costAmt = costMatch ? parseUzbekAmount(costMatch[1]) : null;
    return {
      name: 'create_or_update_product',
      args: {
        productName: createProd[1].trim(),
        salePrice: saleAmt?.amount ?? 0,
        costPrice: costAmt?.amount ?? 0,
        stockQty: qtyMatch ? Number(qtyMatch[1].replace(',', '.')) : 0,
        currency: saleAmt?.currency ?? costAmt?.currency ?? detectCurrency(clause),
      },
    };
  }

  // Delete product: "Non mahsulotini o'chir"
  const delProd = clause.match(/^(.+?)\s+mahsulot\w*\s+o['‘’]?chir/i);
  if (delProd) {
    return { name: 'delete_product', args: { productName: delProd[1].trim() } };
  }

  // Update product price: "Non narxini 5 ming qil"
  const updPrice = clause.match(/^(.+?)\s+(?:sotuv\s+)?narx\w*\s+(.+?)\s*(?:ga\s+)?(?:qil|o['‘’]?zgartir|tushir|ko['‘’]?tar)/i);
  if (updPrice) {
    const amt = parseUzbekAmount(updPrice[2]);
    if (amt) {
      return {
        name: 'create_or_update_product',
        args: { productName: updPrice[1].trim(), salePrice: amt.amount },
      };
    }
  }

  // Create supplier: "yangi firma Optom Baza"
  const createSupp = clause.match(/(?:yangi firma|yetkazib beruvchi qo['‘’]?sh)\s+([A-Za-zO'‘’Gʻʻʼ\-\s]{2,40})/i);
  if (createSupp) {
    return { name: 'create_or_update_supplier', args: { supplierName: createSupp[1].trim() } };
  }

  // Stock-in: "10 ta non 3 mingdan kirim"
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

  // Update customer phone: "Ali telefonini +998901234567 qil"
  if (customerName && /telefon/i.test(lower)) {
    const phoneMatch = clause.match(/(\+?\d[\d\s\-]{7,15}\d)/);
    if (phoneMatch) {
      return {
        name: 'create_or_update_customer',
        args: { customerName, phone: phoneMatch[1].replace(/\s+/g, '') },
      };
    }
  }

  // Update customer credit limit: "Ali limitini 500 ming qil"
  if (customerName && /limit/i.test(lower)) {
    const amt = parseUzbekAmount(clause);
    if (amt) {
      return {
        name: 'create_or_update_customer',
        args:
          amt.currency === 'USD'
            ? { customerName, creditLimitUSD: amt.amount }
            : { customerName, creditLimitUZS: amt.amount },
      };
    }
  }

  // Reminder: "Ali akaga eslatma"
  if (customerName && /eslatma/i.test(lower)) {
    return { name: 'prepare_reminder', args: { customerName } };
  }

  // Customer info: "Ali qarzi qancha"
  if (customerName && /(qarzi qancha|balans|qancha qarzdor)/i.test(lower)) {
    return { name: 'get_customer_info', args: { customerName } };
  }

  // Delete latest transaction: "Ali oxirgi operatsiyasini o'chir" or "oxirgi qarzni o'chir"
  if (/(operatsiya\w*\s+o['‘’]?chir|qarz\w*\s+o['‘’]?chir)/i.test(lower)) {
    return {
      name: 'delete_transaction',
      args: { customerName, latest: true },
    };
  }

  if (/(qaytardi|to'ladi|toladi|berdi|to'ladim|toladim)/i.test(lower)) {
    const amountInfo = parseUzbekAmount(clause);
    if (amountInfo) {
      if (/(to'ladim|toladim|firmaga)/i.test(lower) && customerName) {
        return {
          name: 'add_supplier_transaction',
          args: {
            supplierName: customerName,
            type: 'payment',
            amount: amountInfo.amount,
            currency: amountInfo.currency,
          },
        };
      }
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
          note: rawClause.trim(),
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
