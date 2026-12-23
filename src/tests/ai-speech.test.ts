import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  executeToolCall,
  normalizeUzbekNumbers,
  parseOfflineCommand,
  parseUzbekAmount,
  runAgentPrompt,
} from '@/modules/ai-agent';
import { customerService } from '@/modules/customers';
import { inventoryService } from '@/modules/inventory';
import {
  concatFloat32Chunks,
  LocalSttAdapter,
  LocalTtsAdapter,
  speechService,
  WebSpeechSttFallback,
} from '@/modules/speech';
import { db } from '@/shared/db/database';
import { flushSyncQueue } from '@/shared/db/sync-queue';
import { normalizeUzbekText } from '@/shared/lib/i18n';

beforeEach(async () => {
  await Promise.all([
    db.customers.clear(),
    db.suppliers.clear(),
    db.products.clear(),
    db.stockIns.clear(),
    db.sales.clear(),
    db.transactions.clear(),
    db.auditLogs.clear(),
    db.syncQueue.clear(),
  ]);
});

describe('AI Parser, Dispatcher Gates & Role Guards', () => {
  it('parses Uzbek amounts, disambiguates duplicates, and enforces >1M UZS ConfirmationGate', async () => {
    expect(parseUzbekAmount('50 ming')).toEqual({ amount: 50000, currency: 'UZS' });
    expect(parseUzbekAmount('$25')).toEqual({ amount: 25, currency: 'USD' });
    expect(normalizeUzbekNumbers('ikki ta non ellik ming')).toBe('2 ta non 50 ming');
    expect(parseOfflineCommand("Ali 2 ta non nasiyaga oldi; Vali 50 ming qaytardi")).toHaveLength(2);
    expect(parseOfflineCommand('yangi mahsulot Qora choy sotuv 15 ming')[0].args).toMatchObject({
      productName: 'Qora choy',
      salePrice: 15000,
    });
    expect(parseOfflineCommand('Non narxini 2 dollar qil')[0].args).toMatchObject({
      productName: 'Non',
      salePrice: 2,
      currency: 'USD',
    });

    const ali1 = await customerService.create({ name: 'Ali Toshmatov', creditLimitUZS: 10000 });
    await customerService.create({ name: 'Ali Karimov' });

    const ambig = await executeToolCall(
      { name: 'add_debt', args: { customerName: 'Ali', amount: 5000, currency: 'UZS' } },
      { shopName: 'Baraka' }
    );
    expect(ambig.status).toBe('needs_disambiguation');

    const limitGate = await executeToolCall(
      { name: 'add_debt', args: { customerId: ali1.id, amount: 15000, currency: 'UZS' } },
      { shopName: 'Baraka' }
    );
    expect(limitGate.status).toBe('needs_confirmation');

    const prod = await inventoryService.createProduct({
      name: 'Guruch',
      unit: 'kg',
      costPrice: 15000,
      salePrice: 20000,
      stockQty: 200,
      minStockQty: 5,
      currency: 'UZS',
    });
    const bigSaleGate = await executeToolCall(
      {
        name: 'create_sale',
        args: { paymentMethod: 'cash', items: [{ productId: prod.id, quantity: 60 }] },
      },
      { shopName: 'Baraka' }
    );
    expect(bigSaleGate.status).toBe('needs_confirmation');
  });

  it('supports offline Uzbek CRUD and blocks owner-only tools for staff role', async () => {
    vi.stubGlobal('navigator', { onLine: false });
    const opts = { shopName: 'Baraka', aiProxyUrl: '' };

    expect((await runAgentPrompt('yangi mijoz Sardor +998901234567', opts)).status).toBe('done');
    expect((await runAgentPrompt('yangi mahsulot Shakar sotuv 16 ming kirim 14 ming qoldiq 20', opts)).status).toBe('done');
    expect((await runAgentPrompt('Sardor ikki ta Shakar nasiyaga oldi', opts)).status).toBe('done');
    expect((await runAgentPrompt('Sardor qarzi qancha', opts)).reply).toContain('32');

    const staffDenied = await executeToolCall(
      { name: 'delete_transaction', args: { latest: true } },
      { shopName: 'Baraka', role: 'staff' }
    );
    expect(staffDenied.status).toBe('error');
    expect(staffDenied.reply).toContain("do'kon egasi");

    const staffUndoDenied = await executeToolCall(
      { name: 'undo_last_action', args: {} },
      { shopName: 'Baraka', role: 'staff' }
    );
    expect(staffUndoDenied.status).toBe('error');

    const staffDiscountDenied = await executeToolCall(
      {
        name: 'create_sale',
        args: { paymentMethod: 'cash', discount: 1000, items: [{ productName: 'Shakar', quantity: 1 }] },
      },
      { shopName: 'Baraka', role: 'staff' }
    );
    expect(staffDiscountDenied.status).toBe('error');

    const staffLimitDenied = await executeToolCall(
      {
        name: 'create_or_update_customer',
        args: { customerName: 'Sardor', creditLimitUZS: 500000 },
      },
      { shopName: 'Baraka', role: 'staff' }
    );
    expect(staffLimitDenied.status).toBe('error');

    const badZodOutcome = await executeToolCall(
      { name: 'add_debt', args: { customerName: 'Sardor', amount: -50 } },
      { shopName: 'Baraka' }
    );
    expect(badZodOutcome.status).toBe('error');

    await inventoryService.createProduct({
      name: 'Kofe USD',
      unit: 'dona',
      costPrice: 5,
      salePrice: 10,
      stockQty: 10,
      minStockQty: 1,
      currency: 'USD',
    });
    const mixedCurrency = await executeToolCall(
      {
        name: 'create_sale',
        args: {
          paymentMethod: 'cash',
          items: [
            { productName: 'Shakar', quantity: 1 },
            { productName: 'Kofe USD', quantity: 1 },
          ],
        },
      },
      { shopName: 'Baraka' }
    );
    expect(mixedCurrency.status).toBe('error');

    const nullArgsRes = await executeToolCall(
      { name: 'create_or_update_customer', args: { customerName: 'Karim', phone: null, alias: null } },
      { shopName: 'Baraka' }
    );
    expect(nullArgsRes.status).toBe('done');

    const queuedCount = await db.syncQueue.count();
    expect(queuedCount).toBeGreaterThanOrEqual(1);
    vi.stubGlobal('navigator', { onLine: true });
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation(async (_url, init) => {
        const body = JSON.parse(String(init?.body ?? '{}')) as { items: Array<{ id: string }> };
        return { ok: true, json: async () => ({ syncedIds: body.items.map((i) => i.id) }) };
      })
    );
    expect(await flushSyncQueue('https://example.com')).toBe(queuedCount);
    expect(await db.syncQueue.count()).toBe(0);

    vi.unstubAllGlobals();
  });

  it('calls /api/ai-agent with role-filtered tools, prioritized context, history & multi-step loop', async () => {
    vi.stubGlobal('navigator', { onLine: true });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 401 }));
    const errRes = await runAgentPrompt('salom nima gaplar', { shopName: 'Baraka', aiProxyUrl: '' });
    expect(errRes.status).toBe('error');
    expect(errRes.reply).toContain('401');

    // Create 65 products and ensure #65 ("Zira") is prioritized when named in prompt
    for (let i = 1; i <= 64; i += 1) {
      await inventoryService.createProduct({
        name: `Mahsulot ${String(i).padStart(2, '0')}`,
        unit: 'dona',
        costPrice: 1000,
        salePrice: 2000,
        stockQty: 10,
        minStockQty: 2,
        currency: 'UZS',
      });
    }
    await inventoryService.createProduct({
      name: 'Zira',
      unit: 'kg',
      costPrice: 20000,
      salePrice: 30000,
      stockQty: 1,
      minStockQty: 5,
      currency: 'UZS',
    });

    const fetchSpy = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ calls: [{ name: 'get_low_stock', args: {} }] }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ calls: [], text: 'Zira kam qolgan (1 kg).' }),
      });
    vi.stubGlobal('fetch', fetchSpy);

    const loopRes = await runAgentPrompt('Zira kammi?', {
      shopName: 'Baraka',
      aiProxyUrl: '',
      role: 'staff',
      history: [{ role: 'user', text: 'Salom' }],
    });
    expect(loopRes.status).toBe('done');
    expect(loopRes.reply).toContain('Zira kam qolgan');
    expect(fetchSpy.mock.calls[0]?.[0]).toBe('/api/ai-agent');
    const firstBody = JSON.parse(String(fetchSpy.mock.calls[0]?.[1]?.body ?? '{}')) as {
      context: string;
      tools: Array<{ name: string }>;
      history: Array<{ text: string }>;
    };
    expect(firstBody.context).toContain('Zira');
    expect(firstBody.history[0]?.text).toBe('Salom');
    expect(firstBody.tools.some((t) => t.name === 'delete_product')).toBe(false);

    // Fuzzy + Cyrillic-to-Latin entity resolution
    expect(normalizeUzbekText("Қўқон чойи O'g'il")).toBe('qoqon choyi ogil');
    await inventoryService.createProduct({
      name: 'Snickers',
      unit: 'dona',
      costPrice: 7000,
      salePrice: 9000,
      stockQty: 10,
      minStockQty: 2,
      currency: 'UZS',
    });
    const fuzzySale = await executeToolCall(
      { name: 'create_sale', args: { paymentMethod: 'cash', items: [{ productName: 'Snikers', quantity: 1 }] } },
      { shopName: 'Baraka' }
    );
    expect(fuzzySale.status).toBe('done');
    vi.unstubAllGlobals();
  });
});

describe('Speech secure-context, permission & playback guards', () => {
  it('blocks insecure HTTP origins and does not fall back on NotAllowedError', async () => {
    const fallbackSpy = vi.spyOn(WebSpeechSttFallback.prototype, 'listen');
    vi.stubGlobal('window', { isSecureContext: false });
    await expect(speechService.listen({ onStart: () => {}, onFinish: () => {} })).rejects.toThrow(/HTTPS/i);
    expect(fallbackSpy).not.toHaveBeenCalled();

    vi.stubGlobal('window', { isSecureContext: true });
    const denied = new Error('Permission denied');
    denied.name = 'NotAllowedError';
    vi.spyOn(LocalSttAdapter.prototype, 'listen').mockRejectedValueOnce(denied);
    await expect(speechService.listen({ onStart: () => {}, onFinish: () => {} })).rejects.toThrow(/ruxsat/i);
    expect(fallbackSpy).not.toHaveBeenCalled();

    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('merges TTS chunks cleanly and cancels active speech before starting new speech', async () => {
    expect(Array.from(concatFloat32Chunks([new Float32Array([1, 2]), new Float32Array([3, 4])]))).toEqual([1, 2, 3, 4]);
    let firstAborted = false;
    vi.spyOn(LocalTtsAdapter.prototype, 'speak')
      .mockImplementationOnce(
        (_text, signal) =>
          new Promise<void>((resolve) => {
            signal.addEventListener('abort', () => {
              firstAborted = true;
              resolve();
            });
          })
      )
      .mockResolvedValueOnce();

    const p1 = speechService.speak('Birinchi');
    await speechService.speak('Ikkinchi');
    await p1;
    expect(firstAborted).toBe(true);
    vi.restoreAllMocks();
  });
});
