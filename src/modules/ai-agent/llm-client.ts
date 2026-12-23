import { customerService } from '@/modules/customers';
import { inventoryService } from '@/modules/inventory';
import { AI_SYSTEM_PROMPT, AI_TOOL_DECLARATIONS } from './system-prompt';
import type { AiToolName, ToolCall } from './types';

interface LlmResponse {
  calls: ToolCall[];
  text?: string;
}

export async function callOnlineLlm(
  prompt: string,
  config: { aiProxyUrl: string; geminiApiKey: string }
): Promise<LlmResponse | null> {
  if (!navigator.onLine) return null;
  if (!config.aiProxyUrl && !config.geminiApiKey) return null;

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

  if (config.aiProxyUrl) {
    const res = await fetch(config.aiProxyUrl, {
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

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(config.geminiApiKey)}`;
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: `${AI_SYSTEM_PROMPT}\n${contextHint}` }] },
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      tools: [{ functionDeclarations: AI_TOOL_DECLARATIONS }],
    }),
  });
  if (!res.ok) throw new Error(`Gemini API xatoligi: ${res.status}`);

  const json = (await res.json()) as {
    candidates?: Array<{
      content?: { parts?: Array<{ text?: string; functionCall?: { name: string; args?: Record<string, unknown> } }> };
    }>;
  };
  const parts = json.candidates?.[0]?.content?.parts ?? [];
  const calls: ToolCall[] = [];
  let text = '';
  for (const part of parts) {
    if (part.functionCall) {
      calls.push({
        name: part.functionCall.name as AiToolName,
        args: part.functionCall.args ?? {},
      });
    } else if (part.text) {
      text += part.text;
    }
  }
  return { calls, text: text.trim() || undefined };
}
