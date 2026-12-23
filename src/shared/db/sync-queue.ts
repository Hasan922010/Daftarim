import { newId, nowIso } from '@/shared/lib/format';
import type { SyncQueueItem } from '@/shared/types/common';
import type { Table } from 'dexie';

export async function enqueueSync(
  syncQueue: Table<SyncQueueItem, string>,
  table: string,
  entityId: string,
  operation: 'upsert' | 'delete',
  payload?: unknown
): Promise<void> {
  await syncQueue.put({
    id: newId(),
    table,
    entityId,
    operation,
    payload,
    status: 'pending',
    createdAt: nowIso(),
  });
}
