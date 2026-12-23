import { customerService } from '@/modules/customers';
import { inventoryService } from '@/modules/inventory';
import { salesService } from '@/modules/sales';
import { supplierService } from '@/modules/suppliers';
import { todayKey } from '@/shared/lib/format';
import { AI_SYSTEM_PROMPT, AI_TOOL_DECLARATIONS } from './system-prompt';
import type { ToolCall } from './types';

interface LlmResponse {
  calls: ToolCall[];
  text?: string;
}

export async function callOnlineLlm(
  prompt: string,
  config: { aiProxyUrl: string }
): Promise<LlmResponse | null> {
  if (!navigator.onLine) return null;
  const envBase = (import.meta.env.VITE_API_BASE_URL || '').trim().replace(/\/+$/, '');
  const endpoint = config.aiProxyUrl.trim() || (envBase ? `${envBase}/api/ai-agent` : '/api/ai-agent');

  const [customers, products, suppliers, recentSales] = await Promise.all([
    customerService.list(),
    inventoryService.listProducts(),
    supplierService.list(),
    salesService.listRecent(5),
  ]);

  const contextHint = [
    `Bugungi sana: ${todayKey()}.`,
    `Mijozlar: ${customers
      .slice(0, 50)
      .map((c) => `${c.name}${c.alias ? ` (${c.alias})` : ''} [${c.id}]`)
      .join(', ') || 'yoq'}.`,
    `Mahsulotlar: ${products
      .slice(0, 60)
      .map((p) => `${p.name} [${p.salePrice} ${p.currency}, qoldiq:${p.stockQty} ${p.unit}, id:${p.id}]`)
      .join(', ') || 'yoq'}.`,
    `Firmalar: ${suppliers
      .slice(0, 30)
      .map((s) => `${s.name} [${s.id}]`)
      .join(', ') || 'yoq'}.`,
    `Oxirgi sotuvlar: ${recentSales
      .map((s) => `${s.id} (${s.totalAmount} ${s.currency}, ${s.status})`)
      .join(', ') || 'yoq'}.`,
  ].join('\n');

  const secret = (import.meta.env.VITE_API_SECRET || '').trim();
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (secret) headers['X-Api-Secret'] = secret;

  const res = await fetch(endpoint, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      systemPrompt: AI_SYSTEM_PROMPT,
      context: contextHint,
      prompt,
      tools: AI_TOOL_DECLARATIONS,
    }),
  });
  if (!res.ok) throw new Error(`AI proxy xatoligi: ${res.status}`);
  return (await res.json()) as LlmResponse;
}
