import type { Currency } from '@/shared/types/common';
import type { ParsedSaleItem, ToolCall } from './types';
import { normalizeUzbekNumbers, parseUzbekAmount } from './uzbek-numbers';

export { normalizeUzbekNumbers, parseUzbekAmount };

function detectCurrency(text: string): Currency {
  return /\$|dollar|usd/i.test(text) ? 'USD' : 'UZS';
}

function extractCustomerPrefix(clause: string): string | undefined {
  const match = clause
    .trim()
    .match(/^([A-Za-zO'‘’Gʻʻʼ\-]+(?:\s+(?:aka|opa|uka|xola|amaki))?)/i);
  if (!match) return undefined;
  const candidate = match[1].replace(/(?:ning|ga|dan|ni)$/i, '').trim();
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
  if (/(bugungi savdo|foyda|jami qarz|qancha bo['‘’]?ldi|statistika|hisobotni ko'rsat|hisobot$)/i.test(lower)) {
    return { name: 'get_analytics', args: {} };
  }
  if (/(kam qolgan|tugayotgan)/i.test(lower)) {
    return { name: 'get_low_stock', args: {} };
  }
  if (/(kimlar qarzdor|qarzdorlar)/i.test(lower)) {
    return { name: 'get_customer_info', args: {} };
  }
  if (/(tarix|barcha operatsiya|hamma operatsiya)/i.test(lower)) {
    return { name: 'get_history', args: { scope: 'all', limit: 12 } };
  }
  if (/(firma\w*.*qarz|yetkazib beruvch\w*.*balans|avans\w*)/i.test(lower)) {
    return { name: 'get_supplier_info', args: {} };
  }
  if (/(tungi rejim|dark mode)/i.test(lower)) return { name: 'manage_settings', args: { theme: 'dark' } };
  if (/(yorug['‘’]? rejim|light mode)/i.test(lower)) return { name: 'manage_settings', args: { theme: 'light' } };
  if (/(kirill.*yozuv|kirillcha)/i.test(lower)) return { name: 'manage_settings', args: { script: 'cyrl' } };
  if (/(lotin.*yozuv|lotincha)/i.test(lower)) return { name: 'manage_settings', args: { script: 'latn' } };
  if (/dollar kurs\w*/i.test(lower)) {
    const amt = parseUzbekAmount(clause);
    if (amt) return { name: 'manage_settings', args: { usdRate: amt.amount } };
  }
  if (/\bexcel\b/i.test(lower)) return { name: 'export_report', args: { format: 'excel' } };
  if (/\bpdf\b/i.test(lower)) return { name: 'export_report', args: { format: 'pdf' } };
  if (/\b(json|backup|zaxira)\b/i.test(lower)) return { name: 'export_report', args: { format: 'json' } };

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

  const delCust = clause.match(/^(.+?)\s+mijoz\w*\s+o['‘’]?chir/i);
  if (delCust) return { name: 'delete_customer', args: { customerName: delCust[1].trim() } };

  const createProd = clause.match(
    /(?:yangi mahsulot|mahsulot qo['‘’]?sh)\s+(.+?)(?=\s+(?:sotuv|narxi|kirim|tannarx|qoldiq|soni)\b|,|$)/i
  );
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

  const delProd = clause.match(/^(.+?)\s+mahsulot\w*\s+o['‘’]?chir/i);
  if (delProd) return { name: 'delete_product', args: { productName: delProd[1].trim() } };

  const updPrice = clause.match(/^(.+?)\s+(?:sotuv\s+)?narx\w*\s+(.+?)\s*(?:ga\s+)?(?:qil|o['‘’]?zgartir|tushir|ko['‘’]?tar)/i);
  if (updPrice) {
    const amt = parseUzbekAmount(updPrice[2]);
    if (amt) {
      return {
        name: 'create_or_update_product',
        args: { productName: updPrice[1].trim(), salePrice: amt.amount, currency: amt.currency },
      };
    }
  }

  const createSupp = clause.match(/(?:yangi firma|yetkazib beruvchi qo['‘’]?sh)\s+([A-Za-zO'‘’Gʻʻʼ\-\s]{2,40})/i);
  if (createSupp) return { name: 'create_or_update_supplier', args: { supplierName: createSupp[1].trim() } };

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

  if (customerName && /telefon/i.test(lower)) {
    const phoneMatch = clause.match(/(\+?\d[\d\s\-]{7,15}\d)/);
    if (phoneMatch) {
      return { name: 'create_or_update_customer', args: { customerName, phone: phoneMatch[1].replace(/\s+/g, '') } };
    }
  }
  if (customerName && /limit/i.test(lower)) {
    const amt = parseUzbekAmount(clause);
    if (amt) {
      return {
        name: 'create_or_update_customer',
        args: amt.currency === 'USD' ? { customerName, creditLimitUSD: amt.amount } : { customerName, creditLimitUZS: amt.amount },
      };
    }
  }
  if (customerName && /eslatma/i.test(lower)) return { name: 'prepare_reminder', args: { customerName } };
  if (customerName && /(qarzi qancha|balans|qancha qarzdor)/i.test(lower)) {
    return { name: 'get_customer_info', args: { customerName } };
  }
  if (/(operatsiya\w*\s+o['‘’]?chir|qarz\w*\s+o['‘’]?chir)/i.test(lower)) {
    return { name: 'delete_transaction', args: { customerName, latest: true } };
  }

  if (/(qaytardi|to'ladi|toladi|berdi|to'ladim|toladim)/i.test(lower)) {
    const amountInfo = parseUzbekAmount(clause);
    if (amountInfo) {
      if (/(to'ladim|toladim|firmaga)/i.test(lower) && customerName) {
        return {
          name: 'add_supplier_transaction',
          args: { supplierName: customerName, type: 'payment', amount: amountInfo.amount, currency: amountInfo.currency },
        };
      }
      return { name: 'record_payment', args: { customerName, amount: amountInfo.amount, currency: amountInfo.currency } };
    }
  }

  if (/(sot|oldi|sotvor|yozvor)/i.test(lower)) {
    const items = extractSaleItems(clause);
    if (items.length > 0) {
      const paymentMethod = /nasiya|qarz/i.test(lower) ? 'debt' : /karta|click|payme/i.test(lower) ? 'card' : 'cash';
      return { name: 'create_sale', args: { customerName, paymentMethod, items } };
    }
  }

  if (/(nasiya|qarz)/i.test(lower)) {
    const amountInfo = parseUzbekAmount(clause);
    if (amountInfo) {
      return { name: 'add_debt', args: { customerName, amount: amountInfo.amount, currency: detectCurrency(clause), note: rawClause.trim() } };
    }
  }

  const findMatch = lower.match(/^(.+?)\s+(?:qoldig|narx|nechta)/i);
  if (findMatch) return { name: 'find_product', args: { query: findMatch[1].trim() } };

  return null;
}

export function parseOfflineCommand(text: string): ToolCall[] {
  return text
    .split(/[;\n]+/)
    .map((c) => parseSingleClause(c))
    .filter((call): call is ToolCall => call !== null);
}
