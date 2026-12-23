import { z } from 'zod';
import { inventoryService, type ProductUnit } from '@/modules/inventory';
import { formatCurrency } from '@/shared/lib/format';
import { isLargeAmount, resolveProduct, resolveSupplier, type ToolHandler } from './shared';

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

const stockInToolSchema = z.object({
  productId: z.string().optional(),
  productName: z.string().optional(),
  quantity: z.number().positive(),
  unitCost: z.number().nonnegative(),
  currency: z.enum(['UZS', 'USD']).default('UZS'),
  paymentMethod: z.enum(['cash', 'card', 'debt', 'mixed']).default('cash'),
  supplierName: z.string().optional(),
});

export const findProductTool: ToolHandler = async (call) => {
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
};

export const getLowStockTool: ToolHandler = async () => {
  const low = await inventoryService.getLowStockProducts();
  if (low.length === 0) return { status: 'done', reply: 'Barcha mahsulotlar qoldigi yetarli.' };
  return {
    status: 'done',
    reply: `Kam qolgan mahsulotlar: ${low.slice(0, 5).map((p) => `${p.name} (${p.stockQty} ${p.unit})`).join(', ')}.`,
  };
};

export const createOrUpdateProductTool: ToolHandler = async (call) => {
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
};

export const deleteProductTool: ToolHandler = async (call, ctx) => {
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
          options: candidates.map((p) => ({ id: p.id, label: p.name, patchArgs: { productId: p.id } })),
        },
      };
    }
    return { status: 'error', reply: `Mahsulot topilmadi: ${name ?? ''}` };
  }
  if (!ctx.confirmed) {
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
};

export const addStockInTool: ToolHandler = async (call, ctx) => {
  const args = stockInToolSchema.parse(call.args);
  const { product } = await resolveProduct(args.productId, args.productName);
  if (!product) return { status: 'error', reply: `Mahsulot topilmadi: ${args.productName ?? ''}` };

  let supplierId: string | undefined;
  if (args.supplierName) {
    supplierId = (await resolveSupplier(undefined, args.supplierName)).supplier?.id;
  }

  const total = args.quantity * args.unitCost;
  if (!ctx.confirmed && isLargeAmount(total, product.currency, ctx.usdRate)) {
    return {
      status: 'needs_confirmation',
      reply: `Katta kirim summasi (${formatCurrency(total, product.currency)}). Tasdiqlaysizmi?`,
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
};
