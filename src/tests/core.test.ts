import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  executeToolCall,
  normalizeUzbekNumbers,
  parseOfflineCommand,
  parseUzbekAmount,
  runAgentPrompt,
} from '@/modules/ai-agent';
import { callOnlineLlm } from '@/modules/ai-agent/llm-client';
import { authService, useAuthStore } from '@/modules/auth';
import { customerService } from '@/modules/customers';
import { inventoryService } from '@/modules/inventory';
import { ledgerService, undoManager } from '@/modules/ledger';
import { backupService } from '@/modules/reports';
import { salesService } from '@/modules/sales';
import { speechService } from '@/modules/speech';
import { LocalSttAdapter } from '@/modules/speech/stt/local-stt.adapter';
import { WebSpeechSttFallback } from '@/modules/speech/stt/webspeech-stt.fallback';
import { concatFloat32Chunks, LocalTtsAdapter } from '@/modules/speech/tts/local-tts.adapter';
import { supplierService } from '@/modules/suppliers';
import { db } from '@/shared/db/database';
import { flushSyncQueue } from '@/shared/db/sync-queue';
import { hashPin, sha256Fallback, verifyPin } from '@/shared/lib/crypto';
import { localDateKey } from '@/shared/lib/format';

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
    db.settings.clear(),
  ]);
});

describe('PIN hashing security & role switch', () => {
  it('hashes and verifies 6-digit PIN and requires PIN to restore owner role', async () => {
    expect(sha256Fallback(new TextEncoder().encode('abc'))).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'
    );
    const hash = await hashPin('123456');
    expect(await verifyPin('123456', hash)).toBe(true);
    expect(await verifyPin('654321', hash)).toBe(false);
    await expect(hashPin('123')).rejects.toThrow();

    await useAuthStore.getState().setup('Baraka', '123456');
    await useAuthStore.getState().switchRole('staff');
    expect(useAuthStore.getState().profile?.role).toBe('staff');
    expect(await useAuthStore.getState().switchRole('owner', '000000')).toBe(false);
    expect(await useAuthStore.getState().switchRole('owner', '123456')).toBe(true);
    expect((await authService.getProfile())?.role).toBe('owner');
  });
});

describe('Ledger UZS/USD isolation, FIFO payment & Undo', () => {
  it('keeps UZS and USD separate, closes oldest debt first (FIFO), and undoes cleanly', async () => {
    const customer = await customerService.create({ name: 'Ali aka' });
    const d1 = await ledgerService.addDebt({
      entityType: 'customer',
      entityId: customer.id,
      amount: 10000,
      currency: 'UZS',
      sourceType: 'manual',
    });
    const d2 = await ledgerService.addDebt({
      entityType: 'customer',
      entityId: customer.id,
      amount: 20000,
      currency: 'UZS',
      sourceType: 'manual',
    });
    await ledgerService.addDebt({
      entityType: 'customer',
      entityId: customer.id,
      amount: 50,
      currency: 'USD',
      sourceType: 'manual',
    });

    await ledgerService.recordPayment({
      entityType: 'customer',
      entityId: customer.id,
      amount: 15000,
      currency: 'UZS',
      sourceType: 'manual',
    });

    const bal = await ledgerService.getEntityBalances('customer', customer.id);
    expect(bal.UZS).toBe(15000);
    expect(bal.USD).toBe(50);

    expect((await db.transactions.get(d1.id))?.remainingAmount).toBe(0);
    expect((await db.transactions.get(d2.id))?.remainingAmount).toBe(15000);

    const undoRes = await undoManager.undoLastAction();
    expect(undoRes.undone).toBe(true);
    const restoredBal = await ledgerService.getEntityBalances('customer', customer.id);
    expect(restoredBal.UZS).toBe(30000);
    expect((await db.transactions.get(d1.id))?.remainingAmount).toBe(10000);
  });
});

describe('Inventory Stock-In, Atomic Sales & Undo safety', () => {
  it('tracks stock-in, preserves later price edits on stock-in undo, and blocks double stock after refund', async () => {
    const supplier = await supplierService.create({ name: 'Optom Baza' });
    const customer = await customerService.create({ name: 'Vali' });
    const product = await inventoryService.createProduct({
      name: 'Non',
      unit: 'dona',
      costPrice: 3000,
      salePrice: 4000,
      stockQty: 10,
      minStockQty: 5,
      currency: 'UZS',
    });

    await inventoryService.stockIn({
      supplierId: supplier.id,
      items: [{ productId: product.id, quantity: 10, unitCost: 3000 }],
      currency: 'UZS',
      paymentMethod: 'debt',
    });

    await inventoryService.updateProduct(product.id, { salePrice: 4500 });
    await undoManager.undoLastAction();
    const afterStockUndo = await db.products.get(product.id);
    expect(afterStockUndo?.stockQty).toBe(10);
    expect(afterStockUndo?.salePrice).toBe(4500);

    const sale = await salesService.completeSale({
      customerId: customer.id,
      items: [{ productId: product.id, quantity: 3 }],
      discount: 0,
      currency: 'UZS',
      paymentMethod: 'mixed',
      paidCash: 5000,
      paidCard: 0,
      debtAmount: 8500,
    });

    expect(sale.totalAmount).toBe(13500);
    expect(sale.grossProfit).toBe(4500);
    expect((await db.products.get(product.id))?.stockQty).toBe(7);

    await salesService.refundSale(sale.id);
    expect((await db.products.get(product.id))?.stockQty).toBe(10);
    expect((await ledgerService.getEntityBalances('customer', customer.id)).UZS).toBe(0);

    // Undoing after a refund must not restore stock a second time.
    await undoManager.undoLastAction();
    expect((await db.products.get(product.id))?.stockQty).toBe(10);
  });
});

describe('AI Offline Parser, Dispatcher Gates & Backup/Date helpers', () => {
  it('parses Uzbek amounts, disambiguates duplicate customers, and enforces credit limits', async () => {
    expect(parseUzbekAmount('50 ming')).toEqual({ amount: 50000, currency: 'UZS' });
    expect(parseUzbekAmount('$25')).toEqual({ amount: 25, currency: 'USD' });

    const calls = parseOfflineCommand("Ali 2 ta non va 1 ta yog' nasiyaga oldi; Vali 50 ming qaytardi");
    expect(calls).toHaveLength(2);

    const ali1 = await customerService.create({ name: 'Ali Toshmatov', creditLimitUZS: 10000 });
    await customerService.create({ name: 'Ali Karimov' });

    const ambig = await executeToolCall(
      { name: 'add_debt', args: { customerName: 'Ali', amount: 5000, currency: 'UZS' } },
      { shopName: 'Baraka' }
    );
    expect(ambig.status).toBe('needs_disambiguation');
    expect(ambig.disambiguation?.options).toHaveLength(2);

    const gate = await executeToolCall(
      { name: 'add_debt', args: { customerId: ali1.id, amount: 15000, currency: 'UZS' } },
      { shopName: 'Baraka' }
    );
    expect(gate.status).toBe('needs_confirmation');

    const { json } = await backupService.exportJson();
    await backupService.importJson(json);
    expect(await db.auditLogs.count()).toBe(0);
    expect(localDateKey(new Date(2026, 11, 23, 0, 30, 0))).toBe('2026-12-23');
  });

  it('calls default /api/ai-agent proxy when online and skips when offline', async () => {
    vi.stubGlobal('navigator', { onLine: false });
    expect(await callOnlineLlm('salom', { aiProxyUrl: '' })).toBeNull();

    vi.stubGlobal('navigator', { onLine: true });
    const fetchSpy = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ calls: [{ name: 'get_analytics', args: {} }], text: 'Tayyor' }),
    });
    vi.stubGlobal('fetch', fetchSpy);

    const res = await callOnlineLlm('bugungi savdo', { aiProxyUrl: '' });
    expect(fetchSpy).toHaveBeenCalledWith('/api/ai-agent', expect.objectContaining({ method: 'POST' }));
    expect(res?.calls).toHaveLength(1);

    vi.unstubAllGlobals();
  });
});

describe('Speech secure-context and permission guards', () => {
  it('blocks insecure HTTP origins and does not fall back on NotAllowedError', async () => {
    const fallbackSpy = vi.spyOn(WebSpeechSttFallback.prototype, 'listen');
    vi.stubGlobal('window', { isSecureContext: false });

    await expect(
      speechService.listen({ onStart: () => {}, onFinish: () => {} })
    ).rejects.toThrow(/HTTPS/i);
    expect(fallbackSpy).not.toHaveBeenCalled();

    vi.stubGlobal('window', { isSecureContext: true });
    const denied = new Error('Permission denied');
    denied.name = 'NotAllowedError';
    const localSpy = vi.spyOn(LocalSttAdapter.prototype, 'listen').mockRejectedValueOnce(denied);

    await expect(
      speechService.listen({ onStart: () => {}, onFinish: () => {} })
    ).rejects.toThrow(/ruxsat/i);
    expect(localSpy).toHaveBeenCalledTimes(1);
    expect(fallbackSpy).not.toHaveBeenCalled();

    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('merges TTS chunks cleanly and cancels active speech before starting new speech', async () => {
    const merged = concatFloat32Chunks([new Float32Array([1, 2]), new Float32Array([3, 4])]);
    expect(Array.from(merged)).toEqual([1, 2, 3, 4]);

    let firstAborted = false;
    const speakSpy = vi
      .spyOn(LocalTtsAdapter.prototype, 'speak')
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

    const p1 = speechService.speak('Birinchi javob');
    await speechService.speak('Ikkinchi javob');
    await p1;

    expect(firstAborted).toBe(true);
    expect(speakSpy).toHaveBeenCalledTimes(2);
    vi.restoreAllMocks();
  });

  it('supports full Uzbek CRUD via offline parser and dispatcher', async () => {
    vi.stubGlobal('navigator', { onLine: false });
    expect(normalizeUzbekNumbers('ikki ta non ellik ming')).toBe('2 ta non 50 ming');

    const opts = { shopName: 'Baraka', aiProxyUrl: '' };

    const c1 = await runAgentPrompt('yangi mijoz Sardor +998901234567', opts);
    expect(c1.status).toBe('done');
    const c2 = await runAgentPrompt('Sardor limitini 500 ming qil', opts);
    expect(c2.status).toBe('done');

    const p1 = await runAgentPrompt('yangi mahsulot Shakar sotuv 16 ming kirim 14 ming qoldiq 20', opts);
    expect(p1.status).toBe('done');
    const p2 = await runAgentPrompt('Shakar narxini 18 ming qil', opts);
    expect(p2.status).toBe('done');

    const s1 = await runAgentPrompt('Sardor ikki ta Shakar nasiyaga oldi', opts);
    expect(s1.status).toBe('done');

    const r1 = await runAgentPrompt('Sardor qarzi qancha', opts);
    expect(r1.reply).toContain('36');

    const pay1 = await runAgentPrompt("Sardor o'n ming qaytardi", opts);
    expect(pay1.status).toBe('done');

    const delProd = await runAgentPrompt("Shakar mahsulotini o'chir", opts);
    expect(delProd.status).toBe('needs_confirmation');
    const delProdDone = await executeToolCall(delProd.confirmation!.call, {
      shopName: 'Baraka',
      confirmed: true,
    });
    expect(delProdDone.status).toBe('done');
    expect(await inventoryService.listProducts()).toHaveLength(0);

    const delCust = await runAgentPrompt("Sardor mijozini o'chir", opts);
    expect(delCust.status).toBe('needs_confirmation');
    await executeToolCall(delCust.confirmation!.call, { shopName: 'Baraka', confirmed: true });
    expect(await customerService.list()).toHaveLength(0);

    // LLM responses may include null for omitted optional fields.
    const nullArgsRes = await executeToolCall(
      {
        name: 'create_or_update_customer',
        args: { customerName: 'Karim', phone: null, alias: null, creditLimitUZS: null },
      },
      { shopName: 'Baraka' }
    );
    expect(nullArgsRes.status).toBe('done');

    vi.stubGlobal('navigator', { onLine: true });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 401 }));
    const errRes = await runAgentPrompt('salom nima gaplar', opts);
    expect(errRes.status).toBe('error');
    expect(errRes.reply).toContain('401');

    // Sync queue flushes pending items and removes acknowledged entries.
    await customerService.create({ name: 'Sync Mijoz' });
    const queuedCount = await db.syncQueue.count();
    expect(queuedCount).toBeGreaterThanOrEqual(1);
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation(async (_url, init) => {
        const body = JSON.parse(String(init?.body ?? '{}')) as { items: Array<{ id: string }> };
        return {
          ok: true,
          json: async () => ({ syncedIds: body.items.map((i) => i.id) }),
        };
      })
    );
    const flushed = await flushSyncQueue('https://example.com');
    expect(flushed).toBe(queuedCount);
    expect(await db.syncQueue.count()).toBe(0);

    vi.unstubAllGlobals();
  });
});
