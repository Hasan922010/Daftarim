import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { parseOfflineCommand, parseUzbekAmount } from '@/modules/ai-agent';
import { customerService } from '@/modules/customers';
import { inventoryService } from '@/modules/inventory';
import { ledgerService, undoManager } from '@/modules/ledger';
import { salesService } from '@/modules/sales';
import { supplierService } from '@/modules/suppliers';
import { db } from '@/shared/db/database';
import { hashPin, verifyPin } from '@/shared/lib/crypto';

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

describe('PIN hashing security', () => {
  it('hashes and verifies 6-digit PIN with salt', async () => {
    const hash = await hashPin('123456');
    expect(await verifyPin('123456', hash)).toBe(true);
    expect(await verifyPin('654321', hash)).toBe(false);
    await expect(hashPin('123')).rejects.toThrow();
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

    const updatedD1 = await db.transactions.get(d1.id);
    const updatedD2 = await db.transactions.get(d2.id);
    expect(updatedD1?.remainingAmount).toBe(0);
    expect(updatedD2?.remainingAmount).toBe(15000);

    const undoRes = await undoManager.undoLastAction();
    expect(undoRes.undone).toBe(true);
    const restoredBal = await ledgerService.getEntityBalances('customer', customer.id);
    expect(restoredBal.UZS).toBe(30000);
    expect((await db.transactions.get(d1.id))?.remainingAmount).toBe(10000);
  });
});

describe('Inventory Stock-In & Atomic Sales', () => {
  it('tracks stock-in, supplier debt, sale profit, customer debt, and refund', async () => {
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

    const afterStockIn = await db.products.get(product.id);
    expect(afterStockIn?.stockQty).toBe(20);
    const suppBal = await ledgerService.getEntityBalances('supplier', supplier.id);
    expect(suppBal.UZS).toBe(30000);

    const sale = await salesService.completeSale({
      customerId: customer.id,
      items: [{ productId: product.id, quantity: 3 }],
      discount: 0,
      currency: 'UZS',
      paymentMethod: 'mixed',
      paidCash: 5000,
      paidCard: 0,
      debtAmount: 7000,
    });

    expect(sale.totalAmount).toBe(12000);
    expect(sale.grossProfit).toBe(3000);
    expect((await db.products.get(product.id))?.stockQty).toBe(17);
    expect((await ledgerService.getEntityBalances('customer', customer.id)).UZS).toBe(7000);

    await salesService.refundSale(sale.id);
    expect((await db.products.get(product.id))?.stockQty).toBe(20);
    expect((await ledgerService.getEntityBalances('customer', customer.id)).UZS).toBe(0);
  });
});

describe('Uzbek Offline AI Parser', () => {
  it('parses Uzbek amounts and multi-clause commands', () => {
    expect(parseUzbekAmount('50 ming')).toEqual({ amount: 50000, currency: 'UZS' });
    expect(parseUzbekAmount('$25')).toEqual({ amount: 25, currency: 'USD' });

    const calls = parseOfflineCommand("Ali 2 ta non va 1 ta yog' nasiyaga oldi; Vali 50 ming qaytardi");
    expect(calls).toHaveLength(2);
    expect(calls[0].name).toBe('create_sale');
    expect(calls[1].name).toBe('record_payment');
  });
});
