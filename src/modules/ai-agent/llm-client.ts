import { customerService } from '@/modules/customers';
import { inventoryService } from '@/modules/inventory';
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
  const endpoint = config.aiProxyUrl.trim() || '/api/ai-agent';

  const [customers, products] = await Promise.all([
    customerService.list(),
    inventoryService.listProducts(),
  ]);

  const contextHint = `Mijozlar: ${customers
    .slice(0, 40)
    .map((c) => `${c.name} (${c.id})`)
    .join(', ')}. Mahsulotlar: ${products
    .slice(0, 50)
    .map((p) => `${p.name} [${p.salePrice} ${p.currency}, qoldiq:${p.stockQty}] (${p.id})`)
    .join(', ')}.`;

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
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
