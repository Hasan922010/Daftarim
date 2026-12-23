import { z } from 'zod';
import { customerService } from '@/modules/customers';
import { ledgerService } from '@/modules/ledger';
import { supplierService } from '@/modules/suppliers';
import { formatCurrency } from '@/shared/lib/format';
import { disambiguateCustomer, resolveCustomer, resolveSupplier, type ToolHandler } from './shared';

const customerUpsertSchema = z.object({
  customerId: z.string().optional(),
  customerName: z.string().optional(),
  newName: z.string().optional(),
  alias: z.string().optional(),
  phone: z.string().optional(),
  creditLimitUZS: z.number().nonnegative().optional(),
  creditLimitUSD: z.number().nonnegative().optional(),
});

export const createOrUpdateCustomerTool: ToolHandler = async (call, ctx) => {
  const args = customerUpsertSchema.parse(call.args);
  if (
    ctx.role === 'staff' &&
    (args.creditLimitUZS !== undefined || args.creditLimitUSD !== undefined)
  ) {
    return {
      status: 'error',
      reply: "Sotuvchi rejimida mijozning kredit limitini o'zgartirish mumkin emas.",
    };
  }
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
    { name: name.trim(), alias: args.alias, phone: args.phone, creditLimitUZS: args.creditLimitUZS, creditLimitUSD: args.creditLimitUSD },
    'ai'
  );
  return { status: 'done', reply: `Yangi mijoz qo'shildi: ${created.name} [${created.id}].` };
};

export const getCustomerInfoTool: ToolHandler = async (call) => {
  const id = call.args.customerId ? String(call.args.customerId) : undefined;
  const name = call.args.customerName ? String(call.args.customerName) : undefined;
  const txLabel = (t: string) => (t === 'debt' ? 'nasiya' : t === 'payment' ? "to'lov" : 'tuzatish');

  if (!id && !name) {
    const [list, balances, allTxs] = await Promise.all([
      customerService.list(),
      ledgerService.getAllBalancesMap('customer'),
      ledgerService.listAllActive(),
    ]);
    const custMap = new Map(list.map((c) => [c.id, c.name]));
    const debtors = list
      .map((c) => ({ c, b: balances.get(c.id) }))
      .filter((x) => x.b && (x.b.UZS > 0 || x.b.USD > 0))
      .sort((a, b) => (b.b?.UZS ?? 0) - (a.b?.UZS ?? 0));
    if (debtors.length === 0) return { status: 'done', reply: "Hozir qarzdor mijozlar yo'q." };

    const recent = allTxs
      .filter((t) => t.entityType === 'customer')
      .slice(0, 6)
      .map((t) => `${t.createdAt.slice(0, 10)}: ${custMap.get(t.entityId) ?? 'Mijoz'} ${txLabel(t.type)} ${formatCurrency(t.amount, t.currency)}`)
      .join('; ');
    const summary = debtors
      .slice(0, 5)
      .map((x) => `${x.c.name} (${formatCurrency(x.b!.UZS, 'UZS')}${x.b!.USD > 0 ? ` + ${formatCurrency(x.b!.USD, 'USD')}` : ''}${x.b!.nextDueDate ? `, muddat: ${x.b!.nextDueDate}` : ''})`)
      .join(', ');
    return {
      status: 'done',
      reply: `Qarzdorlar (${debtors.length} ta): ${summary}.${recent ? ` Oxirgi operatsiyalar: ${recent}.` : ''}`,
    };
  }
  const { customer, candidates } = await resolveCustomer(id, name);
  if (!customer) {
    if (candidates.length > 1) return disambiguateCustomer(call, name, "Qaysi mijoz ma'lumoti kerak?", candidates);
    return { status: 'error', reply: `Mijoz topilmadi: ${name ?? ''}` };
  }
  const [b, txs] = await Promise.all([
    ledgerService.getEntityBalances('customer', customer.id),
    ledgerService.listByEntity('customer', customer.id),
  ]);
  const history = txs
    .slice(0, 8)
    .map((t) => `• ${t.createdAt.slice(0, 10)}: ${txLabel(t.type)} ${formatCurrency(t.amount, t.currency)}${t.dueDate ? ` (muddat: ${t.dueDate})` : ''}${t.note ? ` [${t.note}]` : ''}`)
    .join('\n');
  return {
    status: 'done',
    reply: `${customer.name}: qarzi ${formatCurrency(b.UZS, 'UZS')}${b.USD !== 0 ? `, ${formatCurrency(b.USD, 'USD')}` : ''}${customer.phone ? `, tel: ${customer.phone}` : ''}.${history ? `\nTarix:\n${history}` : ''}`,
  };
};

export const deleteCustomerTool: ToolHandler = async (call, ctx) => {
  const id = call.args.customerId ? String(call.args.customerId) : undefined;
  const name = call.args.customerName ? String(call.args.customerName) : undefined;
  const { customer, candidates } = await resolveCustomer(id, name);
  if (!customer) {
    if (candidates.length > 1) return disambiguateCustomer(call, name, "Qaysi mijoz o'chirilsin?", candidates);
    return { status: 'error', reply: `Mijoz topilmadi: ${name ?? ''}` };
  }
  if (!ctx.confirmed) {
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
};

export const mergeCustomersTool: ToolHandler = async (call, ctx) => {
  let sourceId = String(call.args.sourceId ?? '');
  let targetId = String(call.args.targetId ?? '');
  if (!sourceId && call.args.sourceName) sourceId = (await resolveCustomer(undefined, String(call.args.sourceName))).customer?.id ?? '';
  if (!targetId && call.args.targetName) targetId = (await resolveCustomer(undefined, String(call.args.targetName))).customer?.id ?? '';
  if (!sourceId || !targetId) return { status: 'error', reply: 'Mijozlar topilmadi' };
  if (!ctx.confirmed) {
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
};

export const createOrUpdateSupplierTool: ToolHandler = async (call) => {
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
};

export const getSupplierInfoTool: ToolHandler = async (call) => {
  const id = call.args.supplierId ? String(call.args.supplierId) : undefined;
  const name = call.args.supplierName ? String(call.args.supplierName) : undefined;
  const fmtBal = (amt: number, cur: 'UZS' | 'USD') =>
    amt < 0 ? `avans ${formatCurrency(Math.abs(amt), cur)}` : `qarz ${formatCurrency(amt, cur)}`;

  if (!id && !name) {
    const [list, balances] = await Promise.all([
      supplierService.list(),
      ledgerService.getAllBalancesMap('supplier'),
    ]);
    if (list.length === 0) return { status: 'done', reply: "Hozir yetkazib beruvchilar yo'q." };
    const summary = list
      .slice(0, 15)
      .map((s) => {
        const b = balances.get(s.id);
        const uzs = b?.UZS ?? 0;
        const usd = b?.USD ?? 0;
        const parts = [fmtBal(uzs, 'UZS')];
        if (usd !== 0) parts.push(fmtBal(usd, 'USD'));
        return `${s.name} (${parts.join(', ')})`;
      })
      .join('; ');
    return { status: 'done', reply: `Yetkazib beruvchilar (${list.length} ta): ${summary}.` };
  }

  const { supplier } = await resolveSupplier(id, name);
  if (!supplier) return { status: 'error', reply: `Firma topilmadi: ${name ?? ''}` };
  const [b, txs] = await Promise.all([
    ledgerService.getEntityBalances('supplier', supplier.id),
    ledgerService.listByEntity('supplier', supplier.id),
  ]);
  const history = txs
    .slice(0, 8)
    .map((t) => `${t.createdAt.slice(0, 10)}: ${t.type === 'debt' ? 'qarz' : "to'lov/avans"} ${formatCurrency(t.amount, t.currency)}${t.note ? ` [${t.note}]` : ''}`)
    .join('; ');
  return {
    status: 'done',
    reply: `${supplier.name}: ${fmtBal(b.UZS, 'UZS')}${b.USD !== 0 ? `, ${fmtBal(b.USD, 'USD')}` : ''}${supplier.phone ? `, tel: ${supplier.phone}` : ''}.${history ? ` Tarix: ${history}.` : ''}`,
  };
};

export const deleteSupplierTool: ToolHandler = async (call, ctx) => {
  const id = call.args.supplierId ? String(call.args.supplierId) : undefined;
  const name = call.args.supplierName ? String(call.args.supplierName) : undefined;
  const { supplier } = await resolveSupplier(id, name);
  if (!supplier) return { status: 'error', reply: `Firma topilmadi: ${name ?? ''}` };
  if (!ctx.confirmed) {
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
};
