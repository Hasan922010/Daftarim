import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { authService, useAuthStore } from '@/modules/auth';
import { customerService } from '@/modules/customers';
import { inventoryService } from '@/modules/inventory';
import { ledgerService, undoManager } from '@/modules/ledger';
import { analyticsService, backupService } from '@/modules/reports';
import { salesService } from '@/modules/sales';
import { supplierService } from '@/modules/suppliers';
import { db } from '@/shared/db/database';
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
    await useAuthStore.getState().setStaffPin('654321');
    expect((await useAuthStore.getState().unlock('654321'))).toBe(true);
    expect(useAuthStore.getState().profile?.role).toBe('staff');
    expect(await useAuthStore.getState().switchRole('owner', '654321')).toBe(false);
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

    await undoManager.undoLastAction();
    expect((await db.products.get(product.id))?.stockQty).toBe(10);

    const p2 = await inventoryService.createProduct({
      name: 'Choy',
      unit: 'dona',
      costPrice: 3000,
      salePrice: 4500,
      stockQty: 10,
      minStockQty: 2,
      currency: 'UZS',
    });
    const creditSale = await salesService.completeSale({
      customerId: customer.id,
      items: [{ productId: p2.id, quantity: 2 }],
      discount: 0,
      currency: 'UZS',
      paymentMethod: 'debt',
      paidCash: 0,
      paidCard: 0,
      debtAmount: 9000,
    });
    await ledgerService.recordPayment({
      entityType: 'customer',
      entityId: customer.id,
      amount: 5000,
      currency: 'UZS',
      sourceType: 'manual',
    });
    await salesService.refundSale(creditSale.id);
    expect((await ledgerService.getEntityBalances('customer', customer.id)).UZS).toBe(0);
  });

  it('exports/restores backup cleanly, rejects malformed rows, and formats local dates', async () => {
    await customerService.create({ name: 'Test Mijoz' });
    await expect(
      backupService.importJson(
        JSON.stringify({
          version: 1,
          exportedAt: '2026-12-23T00:00:00Z',
          customers: [],
          suppliers: [],
          products: [],
          stockIns: [],
          sales: [],
          transactions: [{ id: 'bad', amount: 1000 }],
        })
      )
    ).rejects.toThrow();
    expect(await db.customers.count()).toBe(1);

    const { json } = await backupService.exportJson();
    await backupService.importJson(json);
    expect(await db.auditLogs.count()).toBe(0);
    expect(localDateKey(new Date(2026, 11, 23, 0, 30, 0))).toBe('2026-12-23');
  });

  it('tracks supplier prepayment (advance) and deducts subsequent stock-in from it', async () => {
    const supplier = await supplierService.create({ name: 'Avans Firma' });
    const product = await inventoryService.createProduct({
      name: 'Un',
      unit: 'qop',
      costPrice: 200000,
      salePrice: 240000,
      stockQty: 0,
      minStockQty: 2,
      currency: 'UZS',
    });

    await ledgerService.recordPayment({
      entityType: 'supplier',
      entityId: supplier.id,
      amount: 1000000,
      currency: 'UZS',
      sourceType: 'manual',
      note: 'Oldindan avans',
    });
    expect((await ledgerService.getEntityBalances('supplier', supplier.id)).UZS).toBe(-1000000);

    await inventoryService.stockIn({
      supplierId: supplier.id,
      items: [{ productId: product.id, quantity: 3, unitCost: 200000 }],
      currency: 'UZS',
      paymentMethod: 'debt',
    });
    expect((await ledgerService.getEntityBalances('supplier', supplier.id)).UZS).toBe(-400000);

    const summary = await analyticsService.getDashboardSummary();
    expect(summary.supplierAdvanceUZS).toBe(400000);
    expect(summary.supplierDebtUZS).toBe(0);
  });
});
