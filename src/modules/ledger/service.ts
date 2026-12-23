import { db } from '@/shared/db/database';
import { enqueueSync } from '@/shared/db/sync-queue';
import {
  createSyncMeta,
  isDueSoon,
  isOverdue,
  newId,
  nowIso,
  touchSyncMeta,
} from '@/shared/lib/format';
import { DEFAULT_SHOP_ID, type ActorType } from '@/shared/types/common';
import { ledgerRepository } from './repository';
import {
  addDebtSchema,
  recordPaymentSchema,
  type AddDebtInput,
  type RecordPaymentInput,
} from './schemas';
import type { EntityBalances, LedgerEntityType, Transaction } from './types';

export interface FifoAllocation {
  debtId: string;
  previousRemaining: number;
  applied: number;
}

export function computeBalances(transactions: Transaction[]): EntityBalances {
  const balances: EntityBalances = {
    UZS: 0,
    USD: 0,
    overdueCount: 0,
    dueSoonCount: 0,
  };

  for (const tx of transactions) {
    if (tx.deletedAt) continue;
    const sign = tx.type === 'debt' ? 1 : -1;
    balances[tx.currency] += sign * tx.amount;

    const openRemaining = tx.remainingAmount ?? tx.amount;
    if (tx.type === 'debt' && openRemaining > 0.001) {
      if (isOverdue(tx.dueDate)) balances.overdueCount += 1;
      else if (isDueSoon(tx.dueDate, 3)) balances.dueSoonCount += 1;

      if (tx.dueDate && (!balances.nextDueDate || tx.dueDate < balances.nextDueDate)) {
        balances.nextDueDate = tx.dueDate;
      }
    }
  }

  balances.UZS = Math.round(balances.UZS * 100) / 100;
  balances.USD = Math.round(balances.USD * 100) / 100;
  return balances;
}

export const ledgerService = {
  async listByEntity(entityType: LedgerEntityType, entityId: string): Promise<Transaction[]> {
    return ledgerRepository.listByEntity(entityType, entityId);
  },

  async listAllActive(): Promise<Transaction[]> {
    return ledgerRepository.listAllActive();
  },

  async getEntityBalances(
    entityType: LedgerEntityType,
    entityId: string
  ): Promise<EntityBalances> {
    const txs = await ledgerRepository.listByEntity(entityType, entityId);
    return computeBalances(txs);
  },

  async getAllBalancesMap(
    entityType: LedgerEntityType
  ): Promise<Map<string, EntityBalances>> {
    const all = await ledgerRepository.listAllActive();
    const grouped = new Map<string, Transaction[]>();
    for (const tx of all) {
      if (tx.entityType !== entityType) continue;
      const list = grouped.get(tx.entityId) ?? [];
      list.push(tx);
      grouped.set(tx.entityId, list);
    }
    const result = new Map<string, EntityBalances>();
    for (const [id, txs] of grouped.entries()) {
      result.set(id, computeBalances(txs));
    }
    return result;
  },

  async addDebt(raw: AddDebtInput, actor: ActorType = 'owner'): Promise<Transaction> {
    const input = addDebtSchema.parse(raw);
    const tx: Transaction = {
      ...createSyncMeta(),
      id: newId(),
      shopId: DEFAULT_SHOP_ID,
      entityType: input.entityType,
      entityId: input.entityId,
      type: 'debt',
      amount: input.amount,
      remainingAmount: input.amount,
      currency: input.currency,
      sourceType: input.sourceType,
      sourceId: input.sourceId,
      dueDate: input.dueDate,
      note: input.note,
      createdBy: actor,
    };

    await db.transaction('rw', [db.transactions, db.auditLogs, db.syncQueue], async () => {
      await db.transactions.put(tx);
      await db.auditLogs.put({
        id: newId(),
        shopId: DEFAULT_SHOP_ID,
        entityType: 'transaction',
        entityId: tx.id,
        action: 'add_debt',
        actor,
        summary: `Qarz yozildi (${tx.currency})`,
        afterSnapshot: { transaction: tx },
        reversible: true,
        createdAt: nowIso(),
      });
      await enqueueSync(db.syncQueue, 'transactions', tx.id, 'upsert', tx);
    });

    return tx;
  },

  async recordPayment(
    raw: RecordPaymentInput,
    actor: ActorType = 'owner'
  ): Promise<{ transaction: Transaction; allocations: FifoAllocation[] }> {
    const input = recordPaymentSchema.parse(raw);

    return db.transaction('rw', [db.transactions, db.auditLogs, db.syncQueue], async () => {
      const entityTxs = await db.transactions
        .where('entityId')
        .equals(input.entityId)
        .toArray();

      const openDebts = entityTxs
        .filter(
          (t) =>
            !t.deletedAt &&
            t.entityType === input.entityType &&
            t.currency === input.currency &&
            t.type === 'debt' &&
            (t.remainingAmount ?? t.amount) > 0
        )
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt));

      let left = input.amount;
      const allocations: FifoAllocation[] = [];

      // Close oldest debts first (FIFO) within the exact matching currency.
      for (const debt of openDebts) {
        if (left <= 0) break;
        const prev = debt.remainingAmount ?? debt.amount;
        const applied = Math.min(prev, left);
        left -= applied;
        const updatedDebt: Transaction = {
          ...touchSyncMeta(debt),
          remainingAmount: Math.round((prev - applied) * 100) / 100,
        };
        await db.transactions.put(updatedDebt);
        await enqueueSync(db.syncQueue, 'transactions', updatedDebt.id, 'upsert', updatedDebt);
        allocations.push({ debtId: debt.id, previousRemaining: prev, applied });
      }

      const paymentTx: Transaction = {
        ...createSyncMeta(),
        id: newId(),
        shopId: DEFAULT_SHOP_ID,
        entityType: input.entityType,
        entityId: input.entityId,
        type: 'payment',
        amount: input.amount,
        currency: input.currency,
        sourceType: input.sourceType,
        note: input.note,
        createdBy: actor,
      };
      await db.transactions.put(paymentTx);
      await enqueueSync(db.syncQueue, 'transactions', paymentTx.id, 'upsert', paymentTx);

      await db.auditLogs.put({
        id: newId(),
        shopId: DEFAULT_SHOP_ID,
        entityType: 'transaction',
        entityId: paymentTx.id,
        action: 'record_payment',
        actor,
        summary: `To'lov qabul qilindi (${paymentTx.currency})`,
        afterSnapshot: { transaction: paymentTx, allocations },
        reversible: true,
        createdAt: nowIso(),
      });

      return { transaction: paymentTx, allocations };
    });
  },

  async updateDueDate(
    transactionId: string,
    dueDate: string,
    actor: ActorType = 'owner'
  ): Promise<Transaction> {
    return ledgerService.editTransaction(transactionId, { dueDate }, actor);
  },

  async editTransaction(
    transactionId: string,
    patch: { amount?: number; currency?: 'UZS' | 'USD'; dueDate?: string; note?: string },
    actor: ActorType = 'owner'
  ): Promise<Transaction> {
    const tx = await db.transactions.get(transactionId);
    if (!tx || tx.deletedAt) throw new Error('Operatsiya topilmadi');
    const nextAmount = patch.amount ?? tx.amount;
    if (nextAmount <= 0) throw new Error('Summa musbat bo‘lishi kerak');
    const delta = nextAmount - tx.amount;
    const nextRemaining =
      tx.type === 'debt'
        ? Math.max(0, Math.round(((tx.remainingAmount ?? tx.amount) + delta) * 100) / 100)
        : tx.remainingAmount;
    const updated: Transaction = {
      ...touchSyncMeta(tx),
      amount: nextAmount,
      remainingAmount: nextRemaining,
      currency: patch.currency ?? tx.currency,
      dueDate: patch.dueDate ?? tx.dueDate,
      note: patch.note ?? tx.note,
    };

    await db.transaction('rw', [db.transactions, db.auditLogs, db.syncQueue], async () => {
      await db.transactions.put(updated);
      await db.auditLogs.put({
        id: newId(),
        shopId: DEFAULT_SHOP_ID,
        entityType: 'transaction',
        entityId: updated.id,
        action: 'edit_transaction',
        actor,
        summary: `Operatsiya tahrirlandi (${updated.currency})`,
        beforeSnapshot: { transaction: tx },
        afterSnapshot: { transaction: updated },
        reversible: false,
        createdAt: nowIso(),
      });
      await enqueueSync(db.syncQueue, 'transactions', updated.id, 'upsert', updated);
    });

    return updated;
  },

  async softDelete(transactionId: string, actor: ActorType = 'owner'): Promise<void> {
    const tx = await db.transactions.get(transactionId);
    if (!tx || tx.deletedAt) throw new Error('Operatsiya topilmadi');
    const deleted: Transaction = { ...touchSyncMeta(tx), deletedAt: nowIso() };

    await db.transaction('rw', [db.transactions, db.auditLogs, db.syncQueue], async () => {
      await db.transactions.put(deleted);
      await db.auditLogs.put({
        id: newId(),
        shopId: DEFAULT_SHOP_ID,
        entityType: 'transaction',
        entityId: deleted.id,
        action: 'delete_transaction',
        actor,
        summary: `Operatsiya o'chirildi`,
        beforeSnapshot: { transaction: tx },
        reversible: true,
        createdAt: nowIso(),
      });
      await enqueueSync(db.syncQueue, 'transactions', deleted.id, 'delete');
    });
  },
};
