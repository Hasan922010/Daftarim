import { z } from 'zod';
import { customerService } from '@/modules/customers';
import { inventoryService, type ProductUnit } from '@/modules/inventory';
import { ledgerService, undoManager } from '@/modules/ledger';
import { remindersService } from '@/modules/reminders';
import { analyticsService, exportDailyZReportPdf, exportToExcel } from '@/modules/reports';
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
  paidCash: z.number().nonnegative().optional(),
  paidCard: z.number().nonnegative().optional(),
  debtAmount: z.number().nonnegative().optional(),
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

const customerUpsertSchema = z.object({
  customerId: z.string().optional(),
  customerName: z.string().optional(),
  newName: z.string().optional(),
  alias: z.string().optional(),
  phone: z.string().optional(),
  creditLimitUZS: z.number().nonnegative().optional(),
  creditLimitUSD: z.number().nonnegative().optional(),
});

const productUpsertSchema = z.object({
  productId: z.string().optional(),
  productName: z.string().optional(),
  newName: z.string().optional(),
  unit: z.enum(['dona', 'kg', 'litr', 'qop', 'pachka', 'metr']).optional(),
  costPrice: z.number().nonnegative().optional(),
  salePrice: z.number().nonnegative().optional(),
  stockQty: z.number().nonnegative().optional(),
  minStockQty: z.number().nonnegative().optional(),
  currency: z.enum(['UZS', 'USD']).optional(),
  barcode: z.string().optional(),
  category: z.string().optional(),
});

const supplierTxSchema = z.object({
  supplierId: z.string().optional(),
  supplierName: z.string().optional(),
  type: z.enum(['debt', 'payment']),
  amount: z.number().positive(),
  currency: z.enum(['UZS', 'USD']).default('UZS'),
  note: z.string().optional(),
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

async function resolveSupplier(id?: string, name?: string) {
  const all = await supplierService.list();
  if (id) {
    const s = all.find((x) => x.id === id);
    return { supplier: s, candidates: s ? [s] : [] };
  }
  if (!name?.trim()) return { supplier: undefined, candidates: [] };
  const q = name.trim().toLowerCase();
  const matches = all.filter((s) => s.name.toLowerCase().includes(q));
  if (matches.length === 1) return { supplier: matches[0], candidates: matches };
  const exact = matches.find((s) => s.name.toLowerCase() === q);
  if (exact) return { supplier: exact, candidates: [exact] };
  return { supplier: undefined, candidates: matches };
}

function disambiguateCustomer(
  call: ToolCall,
  queryName: string | undefined,
  question: string,
  candidates: Array<{ id: string; name: string; alias?: string }>
): AgentOutcome {
  return {
    status: 'needs_disambiguation',
    reply: `"${queryName ?? ''}" bo'yicha bir nechta mijoz topildi. Qaysi biri?`,
    disambiguation: {
      question,
      call,
      options: candidates.map((c) => ({
        id: c.id,
        label: `${c.name}${c.alias ? ` (${c.alias})` : ''}`,
        patchArgs: { customerId: c.id },
      })),
    },
  };
}

function stripNulls(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stripNulls);
  if (value && typeof value === 'object') {
    const clean: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      if (v !== null && v !== undefined) clean[k] = stripNulls(v);
    }
    return clean;
  }
  return value;
}

export async function executeToolCall(
  rawCall: ToolCall,
  options: { shopName: string; confirmed?: boolean }
): Promise<AgentOutcome> {
  const call: ToolCall = {
    name: rawCall.name,
    args: stripNulls(rawCall.args) as Record<string, unknown>,
  };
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
      const file = await exportDailyZReportPdf(options.shopName, summary);
      return { status: 'done', reply: `PDF hisobot yuklab olindi: ${file}` };
    }

    case 'navigate_and_filter': {
      const tab = String(call.args.tab ?? 'dashboard');
      return { status: 'done', reply: `${tab} bo'limi ochildi.`, navigateTo: tab };
    }

    case 'create_or_update_customer': {
      const args = customerUpsertSchema.parse(call.args);
      const { customer, candidates } = await resolveCustomer(args.customerId, args.customerName);
      if (!customer && candidates.length > 1) {
        return disambiguateCustomer(call, args.customerName, 'Qaysi mijoz yangilansin?', candidates);
      }
      if (customer) {
        const updated = await customerService.update(
          customer.id,
          {
            name: args.newName ?? customer.name,
            alias: args.alias ?? customer.alias,
            phone: args.phone ?? customer.phone,
            creditLimitUZS: args.creditLimitUZS ?? customer.creditLimitUZS,
            creditLimitUSD: args.creditLimitUSD ?? customer.creditLimitUSD,
          },
          'ai'
        );
        return { status: 'done', reply: `Mijoz yangilandi: ${updated.name}.` };
      }
      const name = args.newName ?? args.customerName;
      if (!name?.trim()) return { status: 'error', reply: 'Mijoz ismini kiriting.' };
      const created = await customerService.create(
        {
          name: name.trim(),
          alias: args.alias,
          phone: args.phone,
          creditLimitUZS: args.creditLimitUZS,
          creditLimitUSD: args.creditLimitUSD,
        },
        'ai'
      );
      return { status: 'done', reply: `Yangi mijoz qo'shildi: ${created.name}.` };
    }

    case 'get_customer_info': {
      const id = call.args.customerId ? String(call.args.customerId) : undefined;
      const name = call.args.customerName ? String(call.args.customerName) : undefined;
      if (!id && !name) {
        const list = await customerService.list();
        const balances = await ledgerService.getAllBalancesMap('customer');
        const debtors = list
          .map((c) => ({ c, b: balances.get(c.id) }))
          .filter((x) => x.b && (x.b.UZS > 0 || x.b.USD > 0))
          .sort((a, b) => (b.b?.UZS ?? 0) - (a.b?.UZS ?? 0));
        if (debtors.length === 0) return { status: 'done', reply: "Hozir qarzdor mijozlar yo'q." };
        return {
          status: 'done',
          reply: `Qarzdorlar (${debtors.length} ta): ${debtors
            .slice(0, 5)
            .map((x) => `${x.c.name} (${formatCurrency(x.b!.UZS, 'UZS')}${x.b!.USD > 0 ? ` + ${formatCurrency(x.b!.USD, 'USD')}` : ''})`)
            .join(', ')}.`,
        };
      }
      const { customer, candidates } = await resolveCustomer(id, name);
      if (!customer) {
        if (candidates.length > 1) {
          return disambiguateCustomer(call, name, "Qaysi mijoz ma'lumoti kerak?", candidates);
        }
        return { status: 'error', reply: `Mijoz topilmadi: ${name ?? ''}` };
      }
      const b = await ledgerService.getEntityBalances('customer', customer.id);
      return {
        status: 'done',
        reply: `${customer.name}: qarzi ${formatCurrency(b.UZS, 'UZS')}${b.USD !== 0 ? `, ${formatCurrency(b.USD, 'USD')}` : ''}${customer.phone ? `, tel: ${customer.phone}` : ''}.`,
      };
    }

    case 'delete_customer': {
      const id = call.args.customerId ? String(call.args.customerId) : undefined;
      const name = call.args.customerName ? String(call.args.customerName) : undefined;
      const { customer, candidates } = await resolveCustomer(id, name);
      if (!customer) {
        if (candidates.length > 1) {
          return disambiguateCustomer(call, name, "Qaysi mijoz o'chirilsin?", candidates);
        }
        return { status: 'error', reply: `Mijoz topilmadi: ${name ?? ''}` };
      }
      if (!confirmed) {
        return {
          status: 'needs_confirmation',
          reply: `${customer.name} ni o'chirishni tasdiqlang.`,
          confirmation: {
            title: "Mijozni o'chirish",
            message: `"${customer.name}" ro'yxatdan o'chirilsinmi?`,
            tone: 'danger',
            call: { name: 'delete_customer', args: { customerId: customer.id } },
          },
        };
      }
      await customerService.softDelete(customer.id, 'ai');
      return { status: 'done', reply: `Mijoz o'chirildi: ${customer.name}.` };
    }

    case 'create_or_update_product': {
      const args = productUpsertSchema.parse(call.args);
      const { product, candidates } = await resolveProduct(args.productId, args.productName);
      if (!product && candidates.length > 1) {
        return {
          status: 'needs_disambiguation',
          reply: `"${args.productName}" bo'yicha bir nechta mahsulot topildi.`,
          disambiguation: {
            question: 'Qaysi mahsulot yangilansin?',
            call,
            options: candidates.map((p) => ({
              id: p.id,
              label: `${p.name} (${formatCurrency(p.salePrice, p.currency)})`,
              patchArgs: { productId: p.id },
            })),
          },
        };
      }
      if (product) {
        const updated = await inventoryService.updateProduct(
          product.id,
          {
            name: args.newName ?? product.name,
            unit: (args.unit as ProductUnit | undefined) ?? product.unit,
            costPrice: args.costPrice ?? product.costPrice,
            salePrice: args.salePrice ?? product.salePrice,
            stockQty: args.stockQty ?? product.stockQty,
            minStockQty: args.minStockQty ?? product.minStockQty,
            currency: args.currency ?? product.currency,
            barcode: args.barcode ?? product.barcode,
            category: args.category ?? product.category,
          },
          'ai'
        );
        return {
          status: 'done',
          reply: `${updated.name} yangilandi: sotuv ${formatCurrency(updated.salePrice, updated.currency)}, qoldiq ${updated.stockQty} ${updated.unit}.`,
        };
      }
      const name = args.newName ?? args.productName;
      if (!name?.trim()) return { status: 'error', reply: 'Mahsulot nomini kiriting.' };
      const created = await inventoryService.createProduct(
        {
          name: name.trim(),
          unit: args.unit ?? 'dona',
          costPrice: args.costPrice ?? 0,
          salePrice: args.salePrice ?? 0,
          stockQty: args.stockQty ?? 0,
          minStockQty: args.minStockQty ?? 5,
          currency: args.currency ?? 'UZS',
          barcode: args.barcode,
          category: args.category,
        },
        'ai'
      );
      return {
        status: 'done',
        reply: `Yangi mahsulot qo'shildi: ${created.name} (${formatCurrency(created.salePrice, created.currency)}).`,
      };
    }

    case 'delete_product': {
      const id = call.args.productId ? String(call.args.productId) : undefined;
      const name = call.args.productName ? String(call.args.productName) : undefined;
      const { product, candidates } = await resolveProduct(id, name);
      if (!product) {
        if (candidates.length > 1) {
          return {
            status: 'needs_disambiguation',
            reply: `"${name}" bo'yicha bir nechta mahsulot topildi.`,
            disambiguation: {
              question: "Qaysi mahsulot o'chirilsin?",
              call,
              options: candidates.map((p) => ({
                id: p.id,
                label: p.name,
                patchArgs: { productId: p.id },
              })),
            },
          };
        }
        return { status: 'error', reply: `Mahsulot topilmadi: ${name ?? ''}` };
      }
      if (!confirmed) {
        return {
          status: 'needs_confirmation',
          reply: `${product.name} ni o'chirishni tasdiqlang.`,
          confirmation: {
            title: "Mahsulotni o'chirish",
            message: `"${product.name}" ombordan o'chirilsinmi?`,
            tone: 'danger',
            call: { name: 'delete_product', args: { productId: product.id } },
          },
        };
      }
      await inventoryService.deleteProduct(product.id, 'ai');
      return { status: 'done', reply: `Mahsulot o'chirildi: ${product.name}.` };
    }

    case 'add_debt': {
      const args = amountSchema.parse(call.args);
      const { customer, candidates } = await resolveCustomer(args.customerId, args.customerName);
      if (!customer) {
        if (candidates.length > 1) {
          return disambiguateCustomer(call, args.customerName, 'Qaysi mijozga yozilsin?', candidates);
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
          return disambiguateCustomer(call, args.customerName, "Qaysi mijoz to'lov qildi?", candidates);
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

    case 'update_due_date': {
      const dueDate = String(call.args.dueDate ?? '').trim();
      if (!dueDate) return { status: 'error', reply: 'Yangi muddatni kiriting.' };
      let txId = call.args.transactionId ? String(call.args.transactionId) : undefined;
      if (!txId) {
        const custId = call.args.customerId ? String(call.args.customerId) : undefined;
        const custName = call.args.customerName ? String(call.args.customerName) : undefined;
        const { customer, candidates } = await resolveCustomer(custId, custName);
        if (!customer) {
          if (candidates.length > 1) {
            return disambiguateCustomer(call, custName, 'Qaysi mijoz muddati uzaytirilsin?', candidates);
          }
          return { status: 'error', reply: 'Mijoz topilmadi.' };
        }
        const txs = await ledgerService.listByEntity('customer', customer.id);
        const openDebt = txs.find((t) => t.type === 'debt' && (t.remainingAmount ?? t.amount) > 0);
        if (!openDebt) return { status: 'error', reply: `${customer.name} da ochiq qarz topilmadi.` };
        txId = openDebt.id;
      }
      await ledgerService.updateDueDate(txId, dueDate, 'ai');
      return { status: 'done', reply: `Qarz muddati ${dueDate} ga o'zgartirildi.` };
    }

    case 'create_sale': {
      const args = saleSchema.parse(call.args);
      let resolvedCustomerId = args.customerId;
      let resolvedCustomerName = args.customerName;

      if (args.paymentMethod === 'debt' || args.paymentMethod === 'mixed' || args.customerName || args.customerId) {
        const { customer, candidates } = await resolveCustomer(args.customerId, args.customerName);
        if (!customer) {
          if (candidates.length > 1) {
            return disambiguateCustomer(call, args.customerName, 'Qaysi mijozga sotilsin?', candidates);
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
      const netTotal = Math.max(0, estimatedTotal - args.discount);

      if (args.paymentMethod === 'debt' && resolvedCustomerId && !confirmed) {
        const cust = await customerService.getById(resolvedCustomerId);
        const bal = await ledgerService.getEntityBalances('customer', resolvedCustomerId);
        const limit = currency === 'UZS' ? cust?.creditLimitUZS : cust?.creditLimitUSD;
        if (limit !== undefined && limit > 0 && bal[currency] + netTotal > limit) {
          return {
            status: 'needs_confirmation',
            reply: `${cust?.name} kredit limitidan oshmoqda. Sotuvni tasdiqlaysizmi?`,
            confirmation: {
              title: 'Kredit limiti ogohlantirishi',
              message: `${cust?.name} ga ${formatCurrency(netTotal, currency)} nasiya sotuv yozilsinmi?`,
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
          paidCash: args.paymentMethod === 'cash' ? netTotal : (args.paidCash ?? 0),
          paidCard: args.paymentMethod === 'card' ? netTotal : (args.paidCard ?? 0),
          debtAmount: args.paymentMethod === 'debt' ? netTotal : (args.debtAmount ?? 0),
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

    case 'refund_sale': {
      let saleId = call.args.saleId ? String(call.args.saleId) : undefined;
      if (!saleId) {
        const recent = await salesService.listRecent(10);
        const active = recent.find((s) => s.status === 'completed');
        if (!active) return { status: 'error', reply: 'Qaytarish uchun sotuv topilmadi.' };
        saleId = active.id;
      }
      if (!confirmed) {
        return {
          status: 'needs_confirmation',
          reply: 'Sotuvni qaytarishni (vozvrat) tasdiqlang.',
          confirmation: {
            title: 'Sotuvni qaytarish',
            message: 'Mahsulotlar omborga qaytarilib, sotuv bekor qilinsinmi?',
            tone: 'danger',
            call: { name: 'refund_sale', args: { saleId } },
          },
        };
      }
      const refunded = await salesService.refundSale(saleId, 'ai');
      return {
        status: 'done',
        reply: `${formatCurrency(refunded.totalAmount, refunded.currency)} lik sotuv qaytarildi.`,
      };
    }

    case 'add_stock_in': {
      const args = stockInToolSchema.parse(call.args);
      const { product } = await resolveProduct(args.productId, args.productName);
      if (!product) return { status: 'error', reply: `Mahsulot topilmadi: ${args.productName ?? ''}` };

      let supplierId: string | undefined;
      if (args.supplierName) {
        const { supplier } = await resolveSupplier(undefined, args.supplierName);
        supplierId = supplier?.id;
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
      let txId = call.args.transactionId ? String(call.args.transactionId) : '';
      if (!txId) {
        const custName = call.args.customerName ? String(call.args.customerName) : undefined;
        if (custName) {
          const { customer } = await resolveCustomer(undefined, custName);
          if (customer) {
            const list = await ledgerService.listByEntity('customer', customer.id);
            txId = list[0]?.id ?? '';
          }
        } else {
          const all = await ledgerService.listAllActive();
          txId = all[0]?.id ?? '';
        }
      }
      if (!txId) return { status: 'error', reply: "O'chirish uchun operatsiya topilmadi." };
      if (!confirmed) {
        return {
          status: 'needs_confirmation',
          reply: "Operatsiyani o'chirishni tasdiqlang.",
          confirmation: {
            title: "Operatsiyani o'chirish",
            message: "Ushbu yozuv o'chirilsinmi? Keyinchalik Undo orqali tiklash mumkin.",
            tone: 'danger',
            call: { name: 'delete_transaction', args: { transactionId: txId } },
          },
        };
      }
      await ledgerService.softDelete(txId, 'ai');
      return { status: 'done', reply: "Operatsiya o'chirildi." };
    }

    case 'merge_customers': {
      let sourceId = String(call.args.sourceId ?? '');
      let targetId = String(call.args.targetId ?? '');
      if (!sourceId && call.args.sourceName) {
        sourceId = (await resolveCustomer(undefined, String(call.args.sourceName))).customer?.id ?? '';
      }
      if (!targetId && call.args.targetName) {
        targetId = (await resolveCustomer(undefined, String(call.args.targetName))).customer?.id ?? '';
      }
      if (!sourceId || !targetId) return { status: 'error', reply: 'Mijozlar topilmadi' };
      if (!confirmed) {
        return {
          status: 'needs_confirmation',
          reply: 'Ikki mijozni birlashtirishni tasdiqlang.',
          confirmation: {
            title: 'Mijozlarni birlashtirish',
            message: "Barcha qarz va sotuvlar bitta mijozga ko'chirilsinmi?",
            tone: 'danger',
            call: { name: 'merge_customers', args: { sourceId, targetId } },
          },
        };
      }
      await customerService.mergeCustomers(sourceId, targetId, 'ai');
      return { status: 'done', reply: 'Mijozlar muvaffaqiyatli birlashtirildi.' };
    }

    case 'create_or_update_supplier': {
      const id = call.args.supplierId ? String(call.args.supplierId) : undefined;
      const name = call.args.supplierName ? String(call.args.supplierName) : undefined;
      const newName = call.args.newName ? String(call.args.newName) : undefined;
      const phone = call.args.phone ? String(call.args.phone) : undefined;
      const note = call.args.note ? String(call.args.note) : undefined;
      const { supplier } = await resolveSupplier(id, name);
      if (supplier) {
        const updated = await supplierService.update(
          supplier.id,
          { name: newName ?? supplier.name, phone: phone ?? supplier.phone, note: note ?? supplier.note },
          'ai'
        );
        return { status: 'done', reply: `Yetkazib beruvchi yangilandi: ${updated.name}.` };
      }
      const targetName = newName ?? name;
      if (!targetName?.trim()) return { status: 'error', reply: 'Firma nomini kiriting.' };
      const created = await supplierService.create({ name: targetName.trim(), phone, note }, 'ai');
      return { status: 'done', reply: `Yangi yetkazib beruvchi qo'shildi: ${created.name}.` };
    }

    case 'add_supplier_transaction': {
      const args = supplierTxSchema.parse(call.args);
      const { supplier } = await resolveSupplier(args.supplierId, args.supplierName);
      if (!supplier) return { status: 'error', reply: `Firma topilmadi: ${args.supplierName ?? ''}` };
      if (args.type === 'debt') {
        await ledgerService.addDebt(
          {
            entityType: 'supplier',
            entityId: supplier.id,
            amount: args.amount,
            currency: args.currency,
            note: args.note,
            sourceType: 'ai',
          },
          'ai'
        );
        return { status: 'done', reply: `${supplier.name} dan ${formatCurrency(args.amount, args.currency)} qarz yozildi.` };
      }
      await ledgerService.recordPayment(
        {
          entityType: 'supplier',
          entityId: supplier.id,
          amount: args.amount,
          currency: args.currency,
          note: args.note,
          sourceType: 'ai',
        },
        'ai'
      );
      return { status: 'done', reply: `${supplier.name} ga ${formatCurrency(args.amount, args.currency)} to'lov yozildi.` };
    }

    case 'delete_supplier': {
      const id = call.args.supplierId ? String(call.args.supplierId) : undefined;
      const name = call.args.supplierName ? String(call.args.supplierName) : undefined;
      const { supplier } = await resolveSupplier(id, name);
      if (!supplier) return { status: 'error', reply: `Firma topilmadi: ${name ?? ''}` };
      if (!confirmed) {
        return {
          status: 'needs_confirmation',
          reply: `${supplier.name} ni o'chirishni tasdiqlang.`,
          confirmation: {
            title: "Yetkazib beruvchini o'chirish",
            message: `"${supplier.name}" ro'yxatdan o'chirilsinmi?`,
            tone: 'danger',
            call: { name: 'delete_supplier', args: { supplierId: supplier.id } },
          },
        };
      }
      await supplierService.softDelete(supplier.id, 'ai');
      return { status: 'done', reply: `Yetkazib beruvchi o'chirildi: ${supplier.name}.` };
    }

    case 'prepare_reminder': {
      const id = call.args.customerId ? String(call.args.customerId) : undefined;
      const name = call.args.customerName ? String(call.args.customerName) : undefined;
      const { customer, candidates } = await resolveCustomer(id, name);
      if (!customer) {
        if (candidates.length > 1) {
          return disambiguateCustomer(call, name, 'Qaysi mijozga eslatma tayyorlansin?', candidates);
        }
        return { status: 'error', reply: `Mijoz topilmadi: ${name ?? ''}` };
      }
      const b = await ledgerService.getEntityBalances('customer', customer.id);
      const useUsd = b.UZS <= 0 && b.USD > 0;
      const msg = remindersService.buildMessage({
        customerName: customer.name,
        shopName: options.shopName,
        amount: Math.max(0, useUsd ? b.USD : b.UZS),
        currency: useUsd ? 'USD' : 'UZS',
        dueDate: b.nextDueDate,
        tone: 'soft',
      });
      return { status: 'done', reply: msg };
    }

    default:
      return { status: 'error', reply: "Bu buyruq hozircha qo'llab-quvvatlanmaydi." };
  }
}

export async function runAgentPrompt(
  prompt: string,
  options: { shopName: string; aiProxyUrl: string }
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
