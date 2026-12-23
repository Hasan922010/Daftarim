import { z } from 'zod';
import { customerService } from '@/modules/customers';
import { inventoryService } from '@/modules/inventory';
import { ledgerService, undoManager } from '@/modules/ledger';
import { analyticsService, exportToExcel, exportDailyZReportPdf } from '@/modules/reports';
import { salesService } from '@/modules/sales';
import { supplierService } from '@/modules/suppliers';
import { formatCurrency } from '@/shared/lib/format';
import { callOnlineLlm } from './llm-client';
import { parseOfflineCommand } from './offline-parser';
import type { AgentOutcome, ToolCall } from './types';

const amountSchema = z.object({
  customerId: z.string().optional(),
  customerName: z.string().optional(),
  amount: z.number().positive(),
  currency: z.enum(['UZS', 'USD']).default('UZS'),
  dueDate: z.string().optional(),
  note: z.string().optional(),
});

const saleSchema = z.object({
  customerId: z.string().optional(),
  customerName: z.string().optional(),
  paymentMethod: z.enum(['cash', 'card', 'debt', 'mixed']).default('cash'),
  items: z
    .array(
      z.object({
        productId: z.string().optional(),
        productName: z.string().optional(),
        quantity: z.number().positive(),
        unitPrice: z.number().nonnegative().optional(),
      })
    )
    .min(1),
  discount: z.number().nonnegative().default(0),
  dueDate: z.string().optional(),
});

const stockInToolSchema = z.object({
  productId: z.string().optional(),
  productName: z.string().optional(),
  quantity: z.number().positive(),
  unitCost: z.number().nonnegative(),
  currency: z.enum(['UZS', 'USD']).default('UZS'),
  paymentMethod: z.enum(['cash', 'card', 'debt', 'mixed']).default('cash'),
  supplierName: z.string().optional(),
});

async function resolveCustomer(id?: string, name?: string) {
  if (id) {
    const c = await customerService.getById(id);
    return { customer: c, candidates: c ? [c] : [] };
  }
  if (!name?.trim()) return { customer: undefined, candidates: [] };
  const matches = await customerService.search(name);
  if (matches.length === 1) return { customer: matches[0], candidates: matches };
  const exact = matches.find((c) => c.name.toLowerCase() === name.trim().toLowerCase());
  if (exact) return { customer: exact, candidates: [exact] };
  return { customer: undefined, candidates: matches };
}

async function resolveProduct(id?: string, name?: string) {
  const all = await inventoryService.listProducts();
  if (id) {
    const p = all.find((x) => x.id === id);
    return { product: p, candidates: p ? [p] : [] };
  }
  if (!name?.trim()) return { product: undefined, candidates: [] };
  const q = name.trim().toLowerCase();
  const matches = all.filter((p) => p.name.toLowerCase().includes(q));
  if (matches.length === 1) return { product: matches[0], candidates: matches };
  const exact = matches.find((p) => p.name.toLowerCase() === q);
  if (exact) return { product: exact, candidates: [exact] };
  return { product: undefined, candidates: matches };
}

export async function executeToolCall(
  call: ToolCall,
  options: { shopName: string; confirmed?: boolean }
): Promise<AgentOutcome> {
  const confirmed = Boolean(options.confirmed);

  switch (call.name) {
    case 'undo_last_action': {
      const res = await undoManager.undoLastAction();
      return { status: 'done', reply: res.summary };
    }

    case 'get_analytics': {
      const s = await analyticsService.getDashboardSummary();
      return {
        status: 'done',
        reply: `Bugungi savdo ${formatCurrency(s.todaySalesUZS, 'UZS')}, sof foyda ${formatCurrency(s.todayProfitUZS, 'UZS')}. Jami haqqingiz ${formatCurrency(s.customerDebtUZS, 'UZS')}, yetkazib beruvchilarga qarz ${formatCurrency(s.supplierDebtUZS, 'UZS')}.`,
      };
    }

    case 'get_low_stock': {
      const low = await inventoryService.getLowStockProducts();
      if (low.length === 0) return { status: 'done', reply: 'Barcha mahsulotlar qoldigi yetarli.' };
      return {
        status: 'done',
        reply: `Kam qolgan mahsulotlar: ${low
          .slice(0, 5)
          .map((p) => `${p.name} (${p.stockQty} ${p.unit})`)
          .join(', ')}.`,
      };
    }

    case 'find_product': {
      const query = String(call.args.query ?? '');
      const list = await inventoryService.findProducts(query);
      if (list.length === 0) return { status: 'done', reply: `"${query}" bo'yicha mahsulot topilmadi.` };
      return {
        status: 'done',
        reply: list
          .slice(0, 4)
          .map((p) => `${p.name}: ${p.stockQty} ${p.unit}, narxi ${formatCurrency(p.salePrice, p.currency)}`)
          .join('; '),
      };
    }

    case 'export_report': {
      const format = call.args.format === 'pdf' ? 'pdf' : 'excel';
      if (format === 'excel') {
        const file = await exportToExcel();
        return { status: 'done', reply: `Excel hisobot yuklab olindi: ${file}` };
      }
      const summary = await analyticsService.getDashboardSummary();
      const file = exportDailyZReportPdf(options.shopName, summary);
      return { status: 'done', reply: `PDF hisobot yuklab olindi: ${file}` };
    }

    case 'navigate_and_filter': {
      const tab = String(call.args.tab ?? 'dashboard');
      return { status: 'done', reply: `${tab} bo'limi ochildi.`, navigateTo: tab };
    }

    case 'add_debt': {
      const args = amountSchema.parse(call.args);
      const { customer, candidates } = await resolveCustomer(args.customerId, args.customerName);
      if (!customer) {
        if (candidates.length > 1) {
          return {
            status: 'needs_disambiguation',
            reply: `"${args.customerName}" bo'yicha bir nechta mijoz topildi. Qaysi biri?`,
            disambiguation: {
              question: 'Qaysi mijozga yozilsin?',
              call,
              options: candidates.map((c) => ({
                id: c.id,
                label: `${c.name}${c.alias ? ` (${c.alias})` : ''}`,
                patchArgs: { customerId: c.id },
              })),
            },
          };
        }
        return { status: 'error', reply: `Mijoz topilmadi: ${args.customerName ?? 'noma’lum'}` };
      }

      const bal = await ledgerService.getEntityBalances('customer', customer.id);
      const limit = args.currency === 'UZS' ? customer.creditLimitUZS : customer.creditLimitUSD;
      const exceedsLimit = limit !== undefined && limit > 0 && bal[args.currency] + args.amount > limit;
      const largeAmount = args.currency === 'UZS' ? args.amount >= 2_000_000 : args.amount >= 200;

      if (!confirmed && (exceedsLimit || largeAmount)) {
        return {
          status: 'needs_confirmation',
          reply: exceedsLimit
            ? `${customer.name} kredit limitidan oshmoqda. Tasdiqlaysizmi?`
            : `Katta summa (${formatCurrency(args.amount, args.currency)}). Tasdiqlaysizmi?`,
          confirmation: {
            title: exceedsLimit ? 'Kredit limiti ogohlantirishi' : 'Qarzni tasdiqlash',
            message: `${customer.name} ga ${formatCurrency(args.amount, args.currency)} nasiya yozilsinmi?`,
            tone: 'warning',
            call,
          },
        };
      }

      await ledgerService.addDebt(
        {
          entityType: 'customer',
          entityId: customer.id,
          amount: args.amount,
          currency: args.currency,
          dueDate: args.dueDate,
          note: args.note,
          sourceType: 'ai',
        },
        'ai'
      );
      return {
        status: 'done',
        reply: `${customer.name} ga ${formatCurrency(args.amount, args.currency)} nasiya yozildi.`,
      };
    }

    case 'record_payment': {
      const args = amountSchema.parse(call.args);
      const { customer, candidates } = await resolveCustomer(args.customerId, args.customerName);
      if (!customer) {
        if (candidates.length > 1) {
          return {
            status: 'needs_disambiguation',
            reply: `"${args.customerName}" bo'yicha bir nechta mijoz topildi.`,
            disambiguation: {
              question: "Qaysi mijoz to'lov qildi?",
              call,
              options: candidates.map((c) => ({
                id: c.id,
                label: `${c.name}${c.alias ? ` (${c.alias})` : ''}`,
                patchArgs: { customerId: c.id },
              })),
            },
          };
        }
        return { status: 'error', reply: `Mijoz topilmadi: ${args.customerName ?? 'noma’lum'}` };
      }

      const bal = await ledgerService.getEntityBalances('customer', customer.id);
      if (!confirmed && args.amount > bal[args.currency]) {
        return {
          status: 'needs_confirmation',
          reply: `${customer.name} ning qarzi (${formatCurrency(bal[args.currency], args.currency)}) dan ko'proq to'lov kiritildi. Tasdiqlaysizmi?`,
          confirmation: {
            title: "Ortiqcha to'lov",
            message: `${customer.name} dan ${formatCurrency(args.amount, args.currency)} qabul qilinsinmi?`,
            tone: 'warning',
            call,
          },
        };
      }

      await ledgerService.recordPayment(
        {
          entityType: 'customer',
          entityId: customer.id,
          amount: args.amount,
          currency: args.currency,
          note: args.note,
          sourceType: 'ai',
        },
        'ai'
      );
      return {
        status: 'done',
        reply: `${customer.name} dan ${formatCurrency(args.amount, args.currency)} to'lov qabul qilindi.`,
      };
    }

    case 'create_sale': {
      const args = saleSchema.parse(call.args);
      let resolvedCustomerId = args.customerId;
      let resolvedCustomerName = args.customerName;

      if (args.paymentMethod === 'debt' || args.customerName || args.customerId) {
        const { customer, candidates } = await resolveCustomer(args.customerId, args.customerName);
        if (!customer) {
          if (candidates.length > 1) {
            return {
              status: 'needs_disambiguation',
              reply: `"${args.customerName}" bo'yicha bir nechta mijoz topildi.`,
              disambiguation: {
                question: 'Qaysi mijozga sotilsin?',
                call,
                options: candidates.map((c) => ({
                  id: c.id,
                  label: `${c.name}${c.alias ? ` (${c.alias})` : ''}`,
                  patchArgs: { customerId: c.id },
                })),
              },
            };
          }
          if (args.paymentMethod === 'debt') {
            return { status: 'error', reply: `Nasiya sotuv uchun mijoz topilmadi: ${args.customerName ?? ''}` };
          }
        } else {
          resolvedCustomerId = customer.id;
          resolvedCustomerName = customer.name;
        }
      }

      const saleItems: Array<{ productId: string; quantity: number; unitPrice?: number }> = [];
      let currency: 'UZS' | 'USD' = 'UZS';
      let estimatedTotal = 0;

      for (const item of args.items) {
        const { product, candidates } = await resolveProduct(item.productId, item.productName);
        if (!product) {
          if (candidates.length > 1) {
            return {
              status: 'needs_disambiguation',
              reply: `"${item.productName}" bo'yicha bir nechta mahsulot topildi.`,
              disambiguation: {
                question: 'Qaysi mahsulot nazarda tutildi?',
                call,
                options: candidates.map((p) => ({
                  id: p.id,
                  label: `${p.name} (${formatCurrency(p.salePrice, p.currency)})`,
                  patchArgs: {
                    items: args.items.map((x) =>
                      x.productName === item.productName ? { ...x, productId: p.id } : x
                    ),
                  },
                })),
              },
            };
          }
          return { status: 'error', reply: `Mahsulot topilmadi: ${item.productName ?? 'noma’lum'}` };
        }
        currency = product.currency;
        estimatedTotal += (item.unitPrice ?? product.salePrice) * item.quantity;
        saleItems.push({ productId: product.id, quantity: item.quantity, unitPrice: item.unitPrice });
      }

      if (args.paymentMethod === 'debt' && resolvedCustomerId && !confirmed) {
        const cust = await customerService.getById(resolvedCustomerId);
        const bal = await ledgerService.getEntityBalances('customer', resolvedCustomerId);
        const limit = currency === 'UZS' ? cust?.creditLimitUZS : cust?.creditLimitUSD;
        if (limit !== undefined && limit > 0 && bal[currency] + estimatedTotal > limit) {
          return {
            status: 'needs_confirmation',
            reply: `${cust?.name} kredit limitidan oshmoqda. Sotuvni tasdiqlaysizmi?`,
            confirmation: {
              title: 'Kredit limiti ogohlantirishi',
              message: `${cust?.name} ga ${formatCurrency(estimatedTotal, currency)} nasiya sotuv yozilsinmi?`,
              tone: 'warning',
              call,
            },
          };
        }
      }

      const sale = await salesService.completeSale(
        {
          customerId: resolvedCustomerId,
          items: saleItems,
          discount: args.discount,
          currency,
          paymentMethod: args.paymentMethod,
          paidCash: args.paymentMethod === 'cash' ? estimatedTotal : 0,
          paidCard: args.paymentMethod === 'card' ? estimatedTotal : 0,
          debtAmount: args.paymentMethod === 'debt' ? estimatedTotal : 0,
          dueDate: args.dueDate,
        },
        'ai'
      );

      const who = resolvedCustomerName ? `${resolvedCustomerName} ga ` : '';
      return {
        status: 'done',
        reply: `${who}${formatCurrency(sale.totalAmount, sale.currency)} lik sotuv yozildi, ombor qoldig'i yangilandi.`,
      };
    }

    case 'add_stock_in': {
      const args = stockInToolSchema.parse(call.args);
      const { product } = await resolveProduct(args.productId, args.productName);
      if (!product) return { status: 'error', reply: `Mahsulot topilmadi: ${args.productName ?? ''}` };

      let supplierId: string | undefined;
      if (args.supplierName) {
        const suppliers = await supplierService.list();
        const found = suppliers.find((s) =>
          s.name.toLowerCase().includes(args.supplierName!.toLowerCase())
        );
        supplierId = found?.id;
      }

      const total = args.quantity * args.unitCost;
      const isLarge = args.currency === 'UZS' ? total >= 5_000_000 : total >= 500;
      if (!confirmed && isLarge) {
        return {
          status: 'needs_confirmation',
          reply: `Katta kirim summasi (${formatCurrency(total, args.currency)}). Tasdiqlaysizmi?`,
          confirmation: {
            title: 'Kirimni tasdiqlash',
            message: `${product.name} (${args.quantity} ${product.unit}) kirim qilinsinmi?`,
            tone: 'warning',
            call,
          },
        };
      }

      await inventoryService.stockIn(
        {
          supplierId,
          items: [{ productId: product.id, quantity: args.quantity, unitCost: args.unitCost }],
          currency: product.currency,
          paymentMethod: args.paymentMethod,
        },
        'ai'
      );
      return {
        status: 'done',
        reply: `${product.name} dan ${args.quantity} ${product.unit} omborga kirim qilindi.`,
      };
    }

    case 'delete_transaction': {
      const txId = String(call.args.transactionId ?? '');
      if (!txId) return { status: 'error', reply: 'Operatsiya ID topilmadi' };
      if (!confirmed) {
        return {
          status: 'needs_confirmation',
          reply: "Operatsiyani o'chirishni tasdiqlang.",
          confirmation: {
            title: "Operatsiyani o'chirish",
            message: "Ushbu yozuv o'chirilsinmi? Keyinchalik Undo orqali tiklash mumkin.",
            tone: 'danger',
            call,
          },
        };
      }
      await ledgerService.softDelete(txId, 'ai');
      return { status: 'done', reply: "Operatsiya o'chirildi." };
    }

    case 'merge_customers': {
      const sourceId = String(call.args.sourceId ?? '');
      const targetId = String(call.args.targetId ?? '');
      if (!sourceId || !targetId) return { status: 'error', reply: 'Mijoz ID lari yetarli emas' };
      if (!confirmed) {
        return {
          status: 'needs_confirmation',
          reply: 'Ikki mijozni birlashtirishni tasdiqlang.',
          confirmation: {
            title: 'Mijozlarni birlashtirish',
            message: "Barcha qarz va sotuvlar bitta mijozga ko'chirilsinmi?",
            tone: 'danger',
            call,
          },
        };
      }
      await customerService.mergeCustomers(sourceId, targetId, 'ai');
      return { status: 'done', reply: 'Mijozlar muvaffaqiyatli birlashtirildi.' };
    }

    default:
      return { status: 'error', reply: "Bu buyruq hozircha qo'llab-quvvatlanmaydi." };
  }
}

export async function runAgentPrompt(
  prompt: string,
  options: { shopName: string; aiProxyUrl: string; geminiApiKey: string }
): Promise<AgentOutcome> {
  const trimmed = prompt.trim();
  if (!trimmed) return { status: 'error', reply: 'Buyruq matni kiritilmadi.' };

  let calls: ToolCall[] = [];
  let llmText: string | undefined;

  try {
    const llm = await callOnlineLlm(trimmed, options);
    if (llm) {
      calls = llm.calls;
      llmText = llm.text;
    }
  } catch {
    // Offline parser serves as seamless resilience when online LLM fails.
  }

  if (calls.length === 0) {
    calls = parseOfflineCommand(trimmed);
  }

  if (calls.length === 0) {
    return {
      status: llmText ? 'done' : 'error',
      reply:
        llmText ??
        "Buyruqni aniq tushunmadim. Masalan: \"Ali 2 ta non nasiyaga oldi\" yoki \"Vali 50 ming qaytardi\" deb ayting.",
    };
  }

  const replies: string[] = [];
  let navigateTo: string | undefined;

  for (const call of calls) {
    const outcome = await executeToolCall(call, { shopName: options.shopName });
    if (outcome.status === 'needs_confirmation' || outcome.status === 'needs_disambiguation') {
      return outcome;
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
