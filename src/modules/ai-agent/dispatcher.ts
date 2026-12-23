import { ZodError } from 'zod';
import type { UserRole } from '@/shared/types/common';
import { callOnlineLlm, type LlmAttachment, type LlmHistoryItem } from './llm-client';
import { parseOfflineCommand } from './offline-parser';
import { OWNER_ONLY_TOOLS, READ_ONLY_TOOLS, stripNulls, TOOL_HANDLERS } from './tools';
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
    const out = await handler(call, {
      shopName: options.shopName,
      confirmed: Boolean(options.confirmed),
      role,
      usdRate: options.usdRate ?? 12_850,
    });
    const isUndoable =
      out.status === 'done' && !READ_ONLY_TOOLS.has(call.name) && call.name !== 'undo_last_action';
    return isUndoable ? { ...out, undoable: true } : out;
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
  options: {
    shopName: string;
    aiProxyUrl: string;
    role?: UserRole;
    usdRate?: number;
    history?: LlmHistoryItem[];
    image?: LlmAttachment;
  }
): Promise<AgentOutcome> {
  const trimmed = prompt.trim();
  if (!trimmed && !options.image) return { status: 'error', reply: 'Buyruq matni kiritilmadi.' };

  let calls: ToolCall[] = [];
  let llmText: string | undefined;
  let llmError: string | undefined;
  let fromOnline = false;

  // Save Gemini API tokens by resolving clear Uzbek commands locally before calling the LLM.
  if (trimmed && !options.image) {
    calls = parseOfflineCommand(trimmed);
  }

  if (calls.length === 0) {
    try {
      const llm = await callOnlineLlm(trimmed || 'Ushbu rasm/nakladnoyni tahlil qil', options);
      if (llm) {
        fromOnline = true;
        calls = llm.calls;
        llmText = llm.text;
      }
    } catch (err) {
      llmError = err instanceof Error ? err.message : 'AI ulanish xatoligi';
    }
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
  const readResults: Array<{ call: ToolCall; reply: string }> = [];
  let navigateTo: string | undefined;
  let undoable = false;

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
    if (outcome.undoable) undoable = true;
    replies.push(outcome.reply);
    if (READ_ONLY_TOOLS.has(calls[i].name)) {
      readResults.push({ call: calls[i], reply: outcome.reply });
    }
  }

  // Allow a single follow-up agent turn when online LLM ran read-only tools without final text.
  if (fromOnline && !llmText && readResults.length === calls.length && readResults.length > 0) {
    try {
      const contents = [
        ...(options.history ?? [])
          .filter((h) => h.text.trim())
          .slice(-6)
          .map((h) => ({ role: h.role === 'assistant' ? 'model' : 'user', parts: [{ text: h.text }] })),
        { role: 'user', parts: [{ text: trimmed }] },
        {
          role: 'model',
          parts: readResults.map((r) => ({ functionCall: { name: r.call.name, args: r.call.args } })),
        },
        {
          role: 'user',
          parts: readResults.map((r) => ({
            functionResponse: { name: r.call.name, response: { result: r.reply } },
          })),
        },
      ];
      const followUp = await callOnlineLlm(trimmed, { ...options, image: undefined, contents });
      if (followUp) {
        const nextCalls = followUp.calls.filter((c) => !READ_ONLY_TOOLS.has(c.name));
        if (nextCalls.length > 0) {
          for (const call of nextCalls) {
            const out = await executeToolCall(call, {
              shopName: options.shopName,
              role: options.role,
              usdRate: options.usdRate,
            });
            if (out.status === 'needs_confirmation' || out.status === 'needs_disambiguation') {
              return out;
            }
            if (out.navigateTo) navigateTo = out.navigateTo;
            if (out.undoable) undoable = true;
            replies.push(out.reply);
          }
          return { status: 'done', reply: replies.join(' '), navigateTo, undoable };
        }
        if (followUp.text) {
          return { status: 'done', reply: followUp.text, navigateTo };
        }
      }
    } catch {
      // Fall back to already collected tool replies.
    }
  }

  return {
    status: 'done',
    reply: replies.join(' '),
    navigateTo,
    undoable,
  };
}
