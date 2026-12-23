import { db } from '@/shared/db/database';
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

export async function flushSyncQueue(apiBaseUrl = ''): Promise<number> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return 0;
  const pending = await db.syncQueue.where('status').equals('pending').limit(50).toArray();
  if (pending.length === 0) return 0;

  const base = apiBaseUrl.trim().replace(/\/+$/, '');
  const endpoint = base ? `${base}/api/sync` : '/api/sync';
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ items: pending }),
  });
  if (!res.ok) return 0;

  const data = (await res.json()) as { syncedIds?: string[] };
  const ids = data.syncedIds ?? [];
  if (ids.length > 0) {
    // Delete acknowledged items so local syncQueue stays bounded.
    await db.syncQueue.bulkDelete(ids);
  }
  return ids.length;
}
