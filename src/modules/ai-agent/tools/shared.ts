import { customerService } from '@/modules/customers';
import { inventoryService } from '@/modules/inventory';
import { supplierService } from '@/modules/suppliers';
import { formatCurrency } from '@/shared/lib/format';
import { normalizeUzbekText } from '@/shared/lib/i18n';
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

function editDistance(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (Math.abs(m - n) > 2) return 3;
  const dp = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i += 1) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= n; j += 1) {
      const tmp = dp[j];
      dp[j] = a[i - 1] === b[j - 1] ? prev : 1 + Math.min(prev, dp[j], dp[j - 1]);
      prev = tmp;
    }
  }
  return dp[n];
}

function matchByName<T>(items: T[], query: string, getNames: (item: T) => string[]) {
  const nq = normalizeUzbekText(query);
  if (!nq) return { match: undefined as T | undefined, candidates: [] as T[] };

  const exact = items.find((item) => getNames(item).some((n) => normalizeUzbekText(n) === nq));
  if (exact) return { match: exact, candidates: [exact] };

  const sub = items.filter((item) => getNames(item).some((n) => normalizeUzbekText(n).includes(nq)));
  if (sub.length === 1) return { match: sub[0], candidates: sub };
  if (sub.length > 1) return { match: undefined, candidates: sub };

  const maxDist = nq.length >= 7 ? 2 : 1;
  const fuzzy = items.filter((item) =>
    getNames(item).some((n) => {
      const nn = normalizeUzbekText(n);
      if (nn.length < 3 || nq.length < 3) return false;
      if (editDistance(nn, nq) <= maxDist) return true;
      return nn.split(' ').some((w) => w.length >= 3 && editDistance(w, nq) <= maxDist);
    })
  );
  if (fuzzy.length === 1) return { match: fuzzy[0], candidates: fuzzy };
  return { match: undefined, candidates: fuzzy };
}

export async function resolveCustomer(id?: string, name?: string) {
  if (id) {
    const c = await customerService.getById(id);
    return { customer: c, candidates: c ? [c] : [] };
  }
  if (!name?.trim()) return { customer: undefined, candidates: [] };
  const all = await customerService.list();
  const res = matchByName(all, name, (c) => [c.name, c.alias ?? '', c.phone ?? '']);
  return { customer: res.match, candidates: res.candidates };
}

export async function resolveProduct(id?: string, name?: string) {
  const all = await inventoryService.listProducts();
  if (id) {
    const p = all.find((x) => x.id === id);
    return { product: p, candidates: p ? [p] : [] };
  }
  if (!name?.trim()) return { product: undefined, candidates: [] };
  const res = matchByName(all, name, (p) => [p.name, p.barcode ?? '', p.category ?? '']);
  return { product: res.match, candidates: res.candidates };
}

export async function resolveSupplier(id?: string, name?: string) {
  const all = await supplierService.list();
  if (id) {
    const s = all.find((x) => x.id === id);
    return { supplier: s, candidates: s ? [s] : [] };
  }
  if (!name?.trim()) return { supplier: undefined, candidates: [] };
  const res = matchByName(all, name, (s) => [s.name, s.phone ?? '']);
  return { supplier: res.match, candidates: res.candidates };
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
