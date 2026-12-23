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

export async function prepareAiContextAndTools(prompt: string, role: UserRole) {
  const tokens = normalizeUzbekText(prompt)
    .split(' ')
    .filter((w) => w.length >= 2);

  const [customers, products, suppliers, custBalances, suppBalances, recentSales] = await Promise.all([
    customerService.list(),
    inventoryService.listProducts(),
    supplierService.list(),
    ledgerService.getAllBalancesMap('customer'),
    ledgerService.getAllBalancesMap('supplier'),
    role === 'owner' ? salesService.listRecent(5) : Promise.resolve([]),
  ]);

  const topCustomers = prioritizeByPrompt(
    customers,
    tokens,
    (c) => `${c.name} ${c.alias ?? ''} ${c.phone ?? ''}`,
    25
  );
  const topProducts = prioritizeByPrompt(
    products,
    tokens,
    (p) => `${p.name} ${p.category ?? ''} ${p.barcode ?? ''}`,
    30
  );
  const topSuppliers = prioritizeByPrompt(suppliers, tokens, (s) => `${s.name} ${s.phone ?? ''}`, 15);

  const contextLines = [
    `Bugungi sana: ${todayKey()}. Joriy rol: ${role}.`,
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
    }.`,
    `Mahsulotlar: ${
      topProducts
        .map((p) => `${p.name} [${p.salePrice} ${p.currency}, qoldiq:${p.stockQty} ${p.unit}, id:${p.id}]`)
        .join(', ') || 'yoq'
    }.`,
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
    }.`,
  ];

  if (role === 'owner') {
    contextLines.push(
      `Oxirgi sotuvlar: ${
        recentSales.map((s) => `${s.id} (${s.totalAmount} ${s.currency}, ${s.status})`).join(', ') || 'yoq'
      }.`
    );
  }

  const tools =
    role === 'staff'
      ? AI_TOOL_DECLARATIONS.filter((t) => !OWNER_ONLY_TOOLS.has(t.name as AiToolName))
      : AI_TOOL_DECLARATIONS;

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
  const { systemPrompt, contextText, tools } = await prepareAiContextAndTools(prompt, role);

  const secret = (import.meta.env.VITE_API_SECRET || '').trim();
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (secret) headers['X-Api-Secret'] = secret;

  const res = await fetch(endpoint, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      systemPrompt,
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
