import { customerService } from '@/modules/customers';
import { inventoryService } from '@/modules/inventory';
import { supplierService } from '@/modules/suppliers';
import { formatCurrency } from '@/shared/lib/format';
import type { Currency, UserRole } from '@/shared/types/common';
import type { AgentOutcome, ToolCall } from '../types';

export interface ToolContext {
  shopName: string;
  confirmed: boolean;
  role: UserRole;
  usdRate: number;
}

export type ToolHandler = (call: ToolCall, ctx: ToolContext) => Promise<AgentOutcome>;

export function stripNulls(value: unknown): unknown {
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

export function isLargeAmount(amount: number, currency: Currency, usdRate = 12_850): boolean {
  const uzsEquivalent = currency === 'USD' ? amount * usdRate : amount;
  return uzsEquivalent > 1_000_000;
}

export async function resolveCustomer(id?: string, name?: string) {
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

export async function resolveProduct(id?: string, name?: string) {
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

export async function resolveSupplier(id?: string, name?: string) {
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

export function disambiguateCustomer(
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

export function disambiguateProduct(
  call: ToolCall,
  queryName: string | undefined,
  question: string,
  candidates: Array<{ id: string; name: string; salePrice: number; currency: Currency }>,
  buildPatch?: (productId: string) => Record<string, unknown>
): AgentOutcome {
  return {
    status: 'needs_disambiguation',
    reply: `"${queryName ?? ''}" bo'yicha bir nechta mahsulot topildi.`,
    disambiguation: {
      question,
      call,
      options: candidates.map((p) => ({
        id: p.id,
        label: `${p.name} (${formatCurrency(p.salePrice, p.currency)})`,
        patchArgs: buildPatch ? buildPatch(p.id) : { productId: p.id },
      })),
    },
  };
}
