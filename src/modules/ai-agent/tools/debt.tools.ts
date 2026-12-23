import { z } from 'zod';
import { ledgerService } from '@/modules/ledger';
import { formatCurrency } from '@/shared/lib/format';
import { disambiguateCustomer, isLargeAmount, resolveCustomer, resolveSupplier, type ToolHandler } from './shared';

const amountSchema = z.object({
  customerId: z.string().optional(),
  customerName: z.string().optional(),
  amount: z.number().positive(),
  currency: z.enum(['UZS', 'USD']).default('UZS'),
  dueDate: z.string().optional(),
  note: z.string().optional(),
});

const supplierTxSchema = z.object({
  supplierId: z.string().optional(),
  supplierName: z.string().optional(),
  type: z.enum(['debt', 'payment']),
  amount: z.number().positive(),
  currency: z.enum(['UZS', 'USD']).default('UZS'),
  note: z.string().optional(),
});

export const addDebtTool: ToolHandler = async (call, ctx) => {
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

  if (!ctx.confirmed && (exceedsLimit || isLargeAmount(args.amount, args.currency, ctx.usdRate))) {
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
};

export const recordPaymentTool: ToolHandler = async (call, ctx) => {
  const args = amountSchema.parse(call.args);
  const { customer, candidates } = await resolveCustomer(args.customerId, args.customerName);
  if (!customer) {
    if (candidates.length > 1) {
      return disambiguateCustomer(call, args.customerName, "Qaysi mijoz to'lov qildi?", candidates);
    }
    return { status: 'error', reply: `Mijoz topilmadi: ${args.customerName ?? 'noma’lum'}` };
  }

  const bal = await ledgerService.getEntityBalances('customer', customer.id);
  if (!ctx.confirmed && args.amount > bal[args.currency]) {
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
};

export const updateDueDateTool: ToolHandler = async (call) => {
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
};

export const deleteTransactionTool: ToolHandler = async (call, ctx) => {
  let txId = call.args.transactionId ? String(call.args.transactionId) : '';
  if (!txId) {
    const custName = call.args.customerName ? String(call.args.customerName) : undefined;
    if (custName) {
      const { customer } = await resolveCustomer(undefined, custName);
      if (customer) txId = (await ledgerService.listByEntity('customer', customer.id))[0]?.id ?? '';
    } else {
      txId = (await ledgerService.listAllActive())[0]?.id ?? '';
    }
  }
  if (!txId) return { status: 'error', reply: "O'chirish uchun operatsiya topilmadi." };
  if (!ctx.confirmed) {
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
};

export const editTransactionTool: ToolHandler = async (call, ctx) => {
  const txId = call.args.transactionId ? String(call.args.transactionId).trim() : '';
  if (!txId) return { status: 'error', reply: "Tahrirlash uchun operatsiya ID sini ko'rsating (get_history dan oling)." };
  const amount = call.args.amount !== undefined ? Number(call.args.amount) : undefined;
  const currency =
    call.args.currency === 'USD' || call.args.currency === 'UZS' ? call.args.currency : undefined;
  const dueDate = call.args.dueDate ? String(call.args.dueDate) : undefined;
  const note = call.args.note ? String(call.args.note) : undefined;

  if (!ctx.confirmed && amount !== undefined && isLargeAmount(amount, currency ?? 'UZS', ctx.usdRate)) {
    return {
      status: 'needs_confirmation',
      reply: `Katta summa (${formatCurrency(amount, currency ?? 'UZS')}). Tahrirlashni tasdiqlaysizmi?`,
      confirmation: {
        title: 'Operatsiyani tahrirlash',
        message: `Operatsiya summasi ${formatCurrency(amount, currency ?? 'UZS')} ga o'zgartirilsinmi?`,
        tone: 'warning',
        call,
      },
    };
  }
  const updated = await ledgerService.editTransaction(txId, { amount, currency, dueDate, note }, 'ai');
  return {
    status: 'done',
    reply: `Operatsiya yangilandi: ${formatCurrency(updated.amount, updated.currency)}${updated.note ? ` (${updated.note})` : ''}.`,
  };
};

export const addSupplierTransactionTool: ToolHandler = async (call, ctx) => {
  const args = supplierTxSchema.parse(call.args);
  const { supplier } = await resolveSupplier(args.supplierId, args.supplierName);
  if (!supplier) return { status: 'error', reply: `Firma topilmadi: ${args.supplierName ?? ''}` };

  if (!ctx.confirmed && isLargeAmount(args.amount, args.currency, ctx.usdRate)) {
    return {
      status: 'needs_confirmation',
      reply: `Katta summa (${formatCurrency(args.amount, args.currency)}). Tasdiqlaysizmi?`,
      confirmation: {
        title: args.type === 'debt' ? 'Firma qarzini tasdiqlash' : "Firma to'lov / avansini tasdiqlash",
        message: `${supplier.name} bilan ${formatCurrency(args.amount, args.currency)} ${args.type === 'debt' ? 'qarz' : "to'lov / avans"} yozilsinmi?`,
        tone: 'warning',
        call,
      },
    };
  }

  if (args.type === 'debt') {
    await ledgerService.addDebt(
      { entityType: 'supplier', entityId: supplier.id, amount: args.amount, currency: args.currency, note: args.note, sourceType: 'ai' },
      'ai'
    );
    return { status: 'done', reply: `${supplier.name} dan ${formatCurrency(args.amount, args.currency)} qarz yozildi.` };
  }
  await ledgerService.recordPayment(
    { entityType: 'supplier', entityId: supplier.id, amount: args.amount, currency: args.currency, note: args.note ?? "Firmaga to'lov / avans", sourceType: 'ai' },
    'ai'
  );
  const after = await ledgerService.getEntityBalances('supplier', supplier.id);
  const tail =
    after[args.currency] < 0
      ? ` Hozirgi avans: ${formatCurrency(Math.abs(after[args.currency]), args.currency)}.`
      : '';
  return {
    status: 'done',
    reply: `${supplier.name} ga ${formatCurrency(args.amount, args.currency)} to'lov / avans yozildi.${tail}`,
  };
};
