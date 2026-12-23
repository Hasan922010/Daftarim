import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createLiveSession,
  executeToolCall,
  handleLiveServerMessage,
  prepareAiContextAndTools,
  resolveLiveWsUrl,
  type AgentOutcome,
} from '@/modules/ai-agent';
import { customerService } from '@/modules/customers';
import { ledgerService } from '@/modules/ledger';
import { supplierService } from '@/modules/suppliers';
import {
  computeRms,
  createNoiseGateState,
  evaluateDynamicThreshold,
  float32ToPcm16Base64,
  LiveAudioEngine,
  pcm16Base64ToFloat32,
} from '@/modules/speech';
import { db } from '@/shared/db/database';

beforeEach(async () => {
  await Promise.all([
    db.customers.clear(),
    db.transactions.clear(),
    db.auditLogs.clear(),
    db.syncQueue.clear(),
  ]);
});

describe('PCM Codec & Dynamic Noise Threshold', () => {
  it('calibrates noise floor dynamically, applies hangover, and round-trips 16-bit PCM', () => {
    const state = createNoiseGateState();
    for (let i = 0; i < 10; i += 1) {
      expect(evaluateDynamicThreshold(state, 0.005).active).toBe(false);
    }
    expect(evaluateDynamicThreshold(state, 0.05).active).toBe(true);
    // Still active within 400ms hangover window even on quiet frame
    expect(evaluateDynamicThreshold(state, 0.004, 200).active).toBe(true);
    expect(evaluateDynamicThreshold(state, 0.004, 250).active).toBe(false);

    const input = new Float32Array([0, 0.5, -0.5, 0.25]);
    expect(computeRms(input)).toBeCloseTo(0.375, 2);
    const encoded = float32ToPcm16Base64(input);
    const decoded = pcm16Base64ToFloat32(encoded);
    expect(decoded.length).toBe(4);
    expect(decoded[1]).toBeCloseTo(0.5, 3);
    expect(decoded[2]).toBeCloseTo(-0.5, 3);
  });
});

describe('Real-Time Live Client & ConfirmationGate', () => {
  it('resolves WS URL, handles barge-in, 24kHz audio chunks, toolCall & >1M gate cleanly', async () => {
    expect(resolveLiveWsUrl('https://shop.uz/api/ai-agent')).toBe('wss://shop.uz/api/live-agent');

    const ali = await customerService.create({ name: 'Ali' });
    const enqueuePcm24k = vi.fn();
    const interrupt = vi.fn();
    const sendJson = vi.fn();
    const outcomes: AgentOutcome[] = [];

    // 1. Barge-in + 24kHz audio chunk
    await handleLiveServerMessage(
      {
        serverContent: {
          interrupted: true,
          modelTurn: {
            parts: [{ inlineData: { mimeType: 'audio/pcm;rate=24000', data: 'AAAA' } }],
          },
        },
      },
      {
        shopName: 'Baraka',
        role: 'owner',
        usdRate: 12_850,
        engine: { enqueuePcm24k, interrupt },
        sendJson,
        onOutcome: (o) => outcomes.push(o),
      }
    );
    expect(interrupt).toHaveBeenCalledTimes(1);
    expect(enqueuePcm24k).toHaveBeenCalledWith('AAAA');

    // 2. Small debt executes atomically and returns toolResponse
    await handleLiveServerMessage(
      {
        toolCall: {
          functionCalls: [
            { id: 'c1', name: 'add_debt', args: { customerId: ali.id, amount: 50000, currency: 'UZS' } },
          ],
        },
      },
      {
        shopName: 'Baraka',
        role: 'owner',
        usdRate: 12_850,
        engine: { enqueuePcm24k, interrupt },
        sendJson,
        onOutcome: (o) => outcomes.push(o),
      }
    );
    expect((await ledgerService.getEntityBalances('customer', ali.id)).UZS).toBe(50000);
    expect(sendJson).toHaveBeenLastCalledWith({
      toolResponse: {
        functionResponses: [
          expect.objectContaining({ id: 'c1', name: 'add_debt', response: expect.objectContaining({ status: 'done' }) }),
        ],
      },
    });

    // 3. Large debt (>1M UZS) triggers ConfirmationGate without mutating DB
    await handleLiveServerMessage(
      {
        toolCall: {
          functionCalls: [
            { id: 'c2', name: 'add_debt', args: { customerId: ali.id, amount: 2000000, currency: 'UZS' } },
          ],
        },
      },
      {
        shopName: 'Baraka',
        role: 'owner',
        usdRate: 12_850,
        engine: { enqueuePcm24k, interrupt },
        sendJson,
        onOutcome: (o) => outcomes.push(o),
      }
    );
    expect(outcomes.at(-1)?.status).toBe('needs_confirmation');
    expect((await ledgerService.getEntityBalances('customer', ali.id)).UZS).toBe(50000);

    // 4. get_customer_info returns transaction dates/history & turnComplete triggers onTurnEnd
    const onTurnEnd = vi.fn();
    await handleLiveServerMessage(
      {
        serverContent: { turnComplete: true },
        toolCall: {
          functionCalls: [{ id: 'c3', name: 'get_customer_info', args: { customerId: ali.id } }],
        },
      },
      {
        shopName: 'Baraka',
        role: 'owner',
        usdRate: 12_850,
        engine: { enqueuePcm24k, interrupt },
        sendJson,
        onOutcome: (o) => outcomes.push(o),
        onTurnEnd,
      }
    );
    expect(onTurnEnd).toHaveBeenCalledTimes(1);
    expect(outcomes.at(-1)?.reply).toContain('Tarix:');
    expect(outcomes.at(-1)?.reply).toMatch(/\d{4}-\d{2}-\d{2}: nasiya/);

    // 5. Full app access tools: get_supplier_info, get_history & manage_settings
    const supp = await supplierService.create({ name: 'Optom Plus' });
    await ledgerService.recordPayment({
      entityType: 'supplier',
      entityId: supp.id,
      amount: 300000,
      currency: 'UZS',
      sourceType: 'manual',
    });
    const suppInfo = await executeToolCall(
      { name: 'get_supplier_info', args: { supplierId: supp.id } },
      { shopName: 'Baraka', role: 'owner' }
    );
    expect(suppInfo.status).toBe('done');
    expect(suppInfo.reply).toContain('avans');

    const hist = await executeToolCall(
      { name: 'get_history', args: { scope: 'all', limit: 5 } },
      { shopName: 'Baraka', role: 'owner' }
    );
    expect(hist.status).toBe('done');
    expect(hist.reply).toContain('Tranzaksiyalar');
    expect(hist.reply).toContain('Audit log');

    const staffSettings = await executeToolCall(
      { name: 'manage_settings', args: { usdRate: 13000 } },
      { shopName: 'Baraka', role: 'staff' }
    );
    expect(staffSettings.status).toBe('error');

    const ownerSettings = await executeToolCall(
      { name: 'manage_settings', args: { usdRate: 13000 } },
      { shopName: 'Baraka', role: 'owner' }
    );
    expect(ownerSettings.status).toBe('done');
    expect(ownerSettings.reply).toContain('13');

    // 6. Supplier large tx ConfirmationGate & edit_transaction delta update
    const bigSuppGate = await executeToolCall(
      {
        name: 'add_supplier_transaction',
        args: { supplierId: supp.id, type: 'payment', amount: 2000000, currency: 'UZS' },
      },
      { shopName: 'Baraka', role: 'owner' }
    );
    expect(bigSuppGate.status).toBe('needs_confirmation');

    const [aliTx] = await ledgerService.listByEntity('customer', ali.id);
    const edited = await executeToolCall(
      { name: 'edit_transaction', args: { transactionId: aliTx.id, amount: 75000, note: 'Tuzatildi' } },
      { shopName: 'Baraka', role: 'owner' }
    );
    expect(edited.status).toBe('done');
    expect((await ledgerService.getEntityBalances('customer', ali.id)).UZS).toBe(75000);

    // 7. Token-saving tool pruning & conditional context
    const pruned = await prepareAiContextAndTools('Dollar kursini 13 ming qil', 'owner');
    expect(pruned.tools.length).toBeLessThan(10);
    expect(pruned.tools.some((t) => t.name === 'manage_settings')).toBe(true);
    expect(pruned.contextText).not.toContain('Mahsulotlar:');
  });

  it('sends setup + mic chunks and tears down engine + socket on destroy()', async () => {
    const sent: string[] = [];
    const closeSpy = vi.fn();
    let capturedOnMic: ((b64: string) => void) | undefined;

    const fakeEngine = {
      getAnalyser: () => null,
      start: vi.fn(async ({ onMicChunk }: { onMicChunk: (b64: string) => void }) => {
        capturedOnMic = onMicChunk;
      }),
      enqueuePcm24k: vi.fn(),
      interrupt: vi.fn(),
      destroy: vi.fn(),
    } as unknown as LiveAudioEngine;

    const socket = {
      readyState: 1,
      send: (d: string) => sent.push(d),
      close: closeSpy,
      onopen: null as (() => void) | null,
      onmessage: null as ((ev: { data: string }) => void) | null,
      onerror: null,
      onclose: null,
    };

    const session = await createLiveSession({
      shopName: 'Baraka',
      aiProxyUrl: 'https://shop.uz/api/ai-agent',
      onOutcome: () => {},
      onFallback: () => {},
      createSocket: () => {
        queueMicrotask(() => socket.onopen?.());
        return socket;
      },
      engine: fakeEngine,
    });

    expect(JSON.parse(sent[0]).setup.model).toBe('models/gemini-live-1');
    expect(JSON.parse(sent[0]).setup.inputAudioTranscription).toEqual({});
    // Before setupComplete, mic frames are ignored
    capturedOnMic?.('AAAA');
    expect(sent).toHaveLength(1);
    // After setupComplete, mic frames stream continuously
    socket.onmessage?.({ data: JSON.stringify({ setupComplete: {} }) });
    capturedOnMic?.('AQID');
    expect(JSON.parse(sent[1]).realtimeInput.mediaChunks[0].data).toBe('AQID');

    session.destroy();
    expect(closeSpy).toHaveBeenCalledWith(1000);
    expect(fakeEngine.destroy).toHaveBeenCalledTimes(1);
  });
});
