import { z } from 'zod';
import { customerService } from '@/modules/customers';
import { ledgerService } from '@/modules/ledger';
import { salesService } from '@/modules/sales';
import { formatCurrency } from '@/shared/lib/format';
import { disambiguateCustomer, disambiguateProduct, isLargeAmount, resolveCustomer, resolveProduct, type ToolHandler } from './shared';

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

export const createSaleTool: ToolHandler = async (call, ctx) => {
  const args = saleSchema.parse(call.args);
  if (
    ctx.role === 'staff' &&
    (args.discount > 0 || args.items.some((i) => i.unitPrice !== undefined))
  ) {
    return {
      status: 'error',
      reply: "Sotuvchi rejimida narx o'zgartirish yoki chegirma berish mumkin emas.",
    };
  }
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
  let currency: 'UZS' | 'USD' | undefined;
  let estimatedTotal = 0;

  for (const item of args.items) {
    const { product, candidates } = await resolveProduct(item.productId, item.productName);
    if (!product) {
      if (candidates.length > 1) {
        return disambiguateProduct(
          call,
          item.productName,
          'Qaysi mahsulot nazarda tutildi?',
          candidates,
          (productId) => ({
            items: args.items.map((x) =>
              x.productName === item.productName ? { ...x, productId } : x
            ),
          })
        );
      }
      return { status: 'error', reply: `Mahsulot topilmadi: ${item.productName ?? 'noma’lum'}` };
    }
    if (currency && product.currency !== currency) {
      return {
        status: 'error',
        reply: "Bitta sotuvda har xil valyutadagi mahsulotlarni aralashtirib bo'lmaydi.",
      };
    }
    currency = product.currency;
    estimatedTotal += (item.unitPrice ?? product.salePrice) * item.quantity;
    saleItems.push({ productId: product.id, quantity: item.quantity, unitPrice: item.unitPrice });
  }

  const resolvedCurrency = currency ?? 'UZS';
  const netTotal = Math.max(0, estimatedTotal - args.discount);
  const exceedsLarge = isLargeAmount(netTotal, resolvedCurrency, ctx.usdRate);

  if (!ctx.confirmed && args.paymentMethod === 'debt' && resolvedCustomerId) {
    const cust = await customerService.getById(resolvedCustomerId);
    const bal = await ledgerService.getEntityBalances('customer', resolvedCustomerId);
    const limit = resolvedCurrency === 'UZS' ? cust?.creditLimitUZS : cust?.creditLimitUSD;
    if (limit !== undefined && limit > 0 && bal[resolvedCurrency] + netTotal > limit) {
      return {
        status: 'needs_confirmation',
        reply: `${cust?.name} kredit limitidan oshmoqda. Sotuvni tasdiqlaysizmi?`,
        confirmation: {
          title: 'Kredit limiti ogohlantirishi',
          message: `${cust?.name} ga ${formatCurrency(netTotal, resolvedCurrency)} nasiya sotuv yozilsinmi?`,
          tone: 'warning',
          call,
        },
      };
    }
  }

  if (!ctx.confirmed && exceedsLarge) {
    return {
      status: 'needs_confirmation',
      reply: `Katta sotuv summasi (${formatCurrency(netTotal, resolvedCurrency)}). Tasdiqlaysizmi?`,
      confirmation: {
        title: 'Sotuvni tasdiqlash',
        message: `${formatCurrency(netTotal, resolvedCurrency)} lik sotuv yakunlansinmi?`,
        tone: 'warning',
        call,
      },
    };
  }

  const sale = await salesService.completeSale(
    {
      customerId: resolvedCustomerId,
      items: saleItems,
      discount: args.discount,
      currency: resolvedCurrency,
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
};

export const refundSaleTool: ToolHandler = async (call, ctx) => {
  let saleId = call.args.saleId ? String(call.args.saleId) : undefined;
  if (!saleId) {
    const recent = await salesService.listRecent(10);
    const active = recent.find((s) => s.status === 'completed');
    if (!active) return { status: 'error', reply: 'Qaytarish uchun sotuv topilmadi.' };
    saleId = active.id;
  }
  if (!ctx.confirmed) {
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
};
