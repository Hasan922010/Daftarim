import { ZodError } from 'zod';
import type { UserRole } from '@/shared/types/common';
import { callOnlineLlm } from './llm-client';
import { parseOfflineCommand } from './offline-parser';
import { OWNER_ONLY_TOOLS, stripNulls, TOOL_HANDLERS } from './tools';
import type { AgentOutcome, ToolCall } from './types';

export async function executeToolCall(
  rawCall: ToolCall,
  options: { shopName: string; confirmed?: boolean; role?: UserRole; usdRate?: number }
): Promise<AgentOutcome> {
  const role = options.role ?? 'owner';
  if (role === 'staff' && OWNER_ONLY_TOOLS.has(rawCall.name)) {
    return {
      status: 'error',
      reply: "Bu amal faqat do'kon egasi uchun ruxsat etilgan.",
    };
  }

  const handler = TOOL_HANDLERS[rawCall.name];
  if (!handler) {
    return { status: 'error', reply: "Bu buyruq hozircha qo'llab-quvvatlanmaydi." };
  }

  const call: ToolCall = {
    name: rawCall.name,
    args: stripNulls(rawCall.args) as Record<string, unknown>,
  };

  try {
    return await handler(call, {
      shopName: options.shopName,
      confirmed: Boolean(options.confirmed),
      role,
      usdRate: options.usdRate ?? 12_850,
    });
  } catch (err) {
    if (err instanceof ZodError) {
      return {
        status: 'error',
        reply: "Buyruq parametrlari noto'g'ri yoki to'liq emas. Qaytadan aniqroq ayting.",
      };
    }
    throw err;
  }
}

export async function runAgentPrompt(
  prompt: string,
  options: { shopName: string; aiProxyUrl: string; role?: UserRole; usdRate?: number }
): Promise<AgentOutcome> {
  const trimmed = prompt.trim();
  if (!trimmed) return { status: 'error', reply: 'Buyruq matni kiritilmadi.' };

  let calls: ToolCall[] = [];
  let llmText: string | undefined;
  let llmError: string | undefined;

  try {
    const llm = await callOnlineLlm(trimmed, options);
    if (llm) {
      calls = llm.calls;
      llmText = llm.text;
    }
  } catch (err) {
    llmError = err instanceof Error ? err.message : 'AI ulanish xatoligi';
  }

  if (calls.length === 0) {
    calls = parseOfflineCommand(trimmed);
  }

  if (calls.length === 0) {
    return {
      status: llmText ? 'done' : 'error',
      reply:
        llmText ??
        (llmError
          ? `AI ulanish xatosi (${llmError}). Oflayn formatda yozib ko'ring: "Ali 2 ta non nasiyaga oldi".`
          : "Buyruqni aniq tushunmadim. Masalan: \"Yangi mijoz Ali qo'sh\", \"Ali 2 ta non nasiyaga oldi\" yoki \"Non narxini 5 ming qil\" deb ayting."),
    };
  }

  const replies: string[] = [];
  let navigateTo: string | undefined;

  for (let i = 0; i < calls.length; i += 1) {
    const outcome = await executeToolCall(calls[i], {
      shopName: options.shopName,
      role: options.role,
      usdRate: options.usdRate,
    });
    if (outcome.status === 'needs_confirmation' || outcome.status === 'needs_disambiguation') {
      const prefix = replies.length > 0 ? `${replies.join(' ')} ` : '';
      const remaining = calls.length - i - 1;
      const suffix =
        remaining > 0 ? ` (Keyingi ${remaining} ta amal tasdiqdan keyin alohida bajariladi.)` : '';
      return {
        ...outcome,
        reply: `${prefix}${outcome.reply}${suffix}`,
      };
    }
    if (outcome.navigateTo) navigateTo = outcome.navigateTo;
    replies.push(outcome.reply);
  }

  return {
    status: 'done',
    reply: replies.join(' '),
    navigateTo,
  };
}
