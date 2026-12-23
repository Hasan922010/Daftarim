import { customerService } from '@/modules/customers';
import { inventoryService } from '@/modules/inventory';
import { ledgerService } from '@/modules/ledger';
import { salesService } from '@/modules/sales';
import { supplierService } from '@/modules/suppliers';
import { formatCurrency, todayKey } from '@/shared/lib/format';
import { normalizeUzbekText } from '@/shared/lib/i18n';
import type { UserRole } from '@/shared/types/common';
import { AI_SYSTEM_PROMPT, AI_TOOL_DECLARATIONS } from './system-prompt';
import { OWNER_ONLY_TOOLS } from './tools';
import type { AiToolName, ToolCall } from './types';

export interface LlmAttachment {
  base64: string;
  mimeType: string;
}

export interface LlmHistoryItem {
  role: 'user' | 'assistant';
  text: string;
}

interface LlmResponse {
  calls: ToolCall[];
  text?: string;
}

function prioritizeByPrompt<T>(
  items: T[],
  tokens: string[],
  getText: (item: T) => string,
  limit: number
): T[] {
  if (items.length <= limit || tokens.length === 0) return items.slice(0, limit);
  const scored = items.map((item, idx) => {
    const norm = normalizeUzbekText(getText(item));
    const score = tokens.reduce((acc, t) => (norm.includes(t) ? acc + 1 : acc), 0);
    return { item, score, idx };
  });
  scored.sort((a, b) => b.score - a.score || a.idx - b.idx);
  return scored.slice(0, limit).map((x) => x.item);
}

function selectToolsForPrompt<T extends { name: string }>(
  prompt: string,
  tools: T[],
  hasImage: boolean
): T[] {
  const norm = normalizeUzbekText(prompt);
  if (!norm || hasImage) return tools;

  const picked = new Set<string>();
  const add = (names: string[]) => names.forEach((n) => picked.add(n));

  if (/(sozlama|mavzu|rejim|tungi|yorug|alifbo|kirill|lotin|kurs|tts|ovoz|qulf)/.test(norm)) {
    add(['manage_settings', 'navigate_and_filter']);
  }
  if (/(savdo|foyda|statistika|hisobot|tarix|audit|eksport|excel|pdf|backup|zaxira|bugun|kecha|hafta|oy)/.test(norm)) {
    add(['get_analytics', 'get_history', 'export_report', 'undo_last_action']);
  }
  if (/(firma|yetkazib|optovik|kirim|avans|nakladnoy)/.test(norm)) {
    add([
      'create_or_update_supplier',
      'get_supplier_info',
      'add_supplier_transaction',
      'delete_supplier',
      'add_stock_in',
      'find_product',
      'create_or_update_product',
    ]);
  }
  if (/(mahsulot|tovar|ombor|qoldiq|narx|tannarx|kam|tuga)/.test(norm)) {
    add([
      'find_product',
      'get_low_stock',
      'create_or_update_product',
      'delete_product',
      'add_stock_in',
      'create_sale',
    ]);
  }
  if (/(qarz|nasiya|tolov|qaytar|muddat|mijoz|limit|eslatma|telegram|telefon|birlashtir|tahrir|ochir)/.test(norm)) {
    add([
      'create_or_update_customer',
      'get_customer_info',
      'delete_customer',
      'merge_customers',
      'add_debt',
      'record_payment',
      'update_due_date',
      'edit_transaction',
      'delete_transaction',
      'prepare_reminder',
      'create_sale',
    ]);
  }
  if (/(sot|oldi|vozvrat|chegirma|naqd|karta)/.test(norm)) {
    add(['create_sale', 'refund_sale', 'find_product', 'get_customer_info', 'add_debt', 'record_payment']);
  }

  if (picked.size === 0) return tools;
  const filtered = tools.filter((t) => picked.has(t.name));
  return filtered.length > 0 ? filtered : tools;
}

export async function prepareAiContextAndTools(
  prompt: string,
  role: UserRole,
  hasImage = false
) {
  const norm = normalizeUzbekText(prompt);
  const tokens = norm.split(' ').filter((w) => w.length >= 2);
  const isFullContext = !norm || hasImage;
  const needCustomers =
    isFullContext || /(qarz|nasiya|tolov|mijoz|eslatma|limit|sot|oldi|muddat|tarix|telefon|qancha)/.test(norm);
  const needProducts =
    isFullContext || /(mahsulot|tovar|ombor|qoldiq|narx|tannarx|kirim|sot|oldi|kam|tuga|nakladnoy)/.test(norm);
  const needSuppliers =
    isFullContext || /(firma|yetkazib|optovik|kirim|avans|qarz|tarix|nakladnoy)/.test(norm);
  const needSales =
    role === 'owner' && (isFullContext || /(savdo|sot|vozvrat|qaytar|foyda|tarix|hisobot)/.test(norm));

  const [customers, products, suppliers, custBalances, suppBalances, recentSales] = await Promise.all([
    needCustomers ? customerService.list() : Promise.resolve([]),
    needProducts ? inventoryService.listProducts() : Promise.resolve([]),
    needSuppliers ? supplierService.list() : Promise.resolve([]),
    needCustomers ? ledgerService.getAllBalancesMap('customer') : Promise.resolve(new Map()),
    needSuppliers ? ledgerService.getAllBalancesMap('supplier') : Promise.resolve(new Map()),
    needSales ? salesService.listRecent(5) : Promise.resolve([]),
  ]);

  const contextLines = [`Bugungi sana: ${todayKey()}. Joriy rol: ${role}.`];

  if (needCustomers) {
    const topCustomers = prioritizeByPrompt(
      customers,
      tokens,
      (c) => `${c.name} ${c.alias ?? ''} ${c.phone ?? ''}`,
      25
    );
    contextLines.push(
      `Mijozlar: ${
        topCustomers
          .map((c) => {
            const b = custBalances.get(c.id);
            const debt =
              b && (b.UZS > 0 || b.USD > 0)
                ? ` qarz:${b.UZS > 0 ? formatCurrency(b.UZS, 'UZS') : ''}${b.USD > 0 ? ` ${formatCurrency(b.USD, 'USD')}` : ''}`
                : '';
            return `${c.name}${c.alias ? ` (${c.alias})` : ''}${debt} [${c.id}]`;
          })
          .join(', ') || 'yoq'
      }.`
    );
  }

  if (needProducts) {
    const topProducts = prioritizeByPrompt(
      products,
      tokens,
      (p) => `${p.name} ${p.category ?? ''} ${p.barcode ?? ''}`,
      30
    );
    contextLines.push(
      `Mahsulotlar: ${
        topProducts
          .map((p) => `${p.name} [${p.salePrice} ${p.currency}, qoldiq:${p.stockQty} ${p.unit}, id:${p.id}]`)
          .join(', ') || 'yoq'
      }.`
    );
  }

  if (needSuppliers) {
    const topSuppliers = prioritizeByPrompt(suppliers, tokens, (s) => `${s.name} ${s.phone ?? ''}`, 15);
    contextLines.push(
      `Firmalar: ${
        topSuppliers
          .map((s) => {
            const b = suppBalances.get(s.id);
            const info =
              b && b.UZS !== 0
                ? ` ${b.UZS < 0 ? `avans:${formatCurrency(Math.abs(b.UZS), 'UZS')}` : `qarz:${formatCurrency(b.UZS, 'UZS')}`}`
                : '';
            return `${s.name}${info} [${s.id}]`;
          })
          .join(', ') || 'yoq'
      }.`
    );
  }

  if (needSales) {
    contextLines.push(
      `Oxirgi sotuvlar: ${
        recentSales.map((s) => `${s.id} (${s.totalAmount} ${s.currency}, ${s.status})`).join(', ') || 'yoq'
      }.`
    );
  }

  const roleTools =
    role === 'staff'
      ? AI_TOOL_DECLARATIONS.filter((t) => !OWNER_ONLY_TOOLS.has(t.name as AiToolName))
      : AI_TOOL_DECLARATIONS;
  const tools = selectToolsForPrompt(prompt, roleTools, hasImage);

  return { systemPrompt: AI_SYSTEM_PROMPT, contextText: contextLines.join('\n'), tools };
}

export async function callOnlineLlm(
  prompt: string,
  config: {
    aiProxyUrl: string;
    role?: UserRole;
    history?: LlmHistoryItem[];
    image?: LlmAttachment;
    contents?: unknown[];
  }
): Promise<LlmResponse | null> {
  if (!navigator.onLine) return null;
  const envBase = (import.meta.env.VITE_API_BASE_URL || '').trim().replace(/\/+$/, '');
  const endpoint = config.aiProxyUrl.trim() || (envBase ? `${envBase}/api/ai-agent` : '/api/ai-agent');

  const role = config.role ?? 'owner';
  const { contextText, tools } = await prepareAiContextAndTools(
    prompt,
    role,
    Boolean(config.image)
  );

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      context: contextText,
      prompt,
      history: config.history?.slice(-4).map((h) => ({ ...h, text: h.text.slice(0, 200) })),
      image: config.image,
      contents: config.contents,
      tools,
    }),
  });
  if (!res.ok) throw new Error(`AI proxy xatoligi: ${res.status}`);
  return (await res.json()) as LlmResponse;
}
