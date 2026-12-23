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

  const base = apiBaseUrl.trim().replace(/\/+$/, '');
  const endpoint = base ? `${base}/api/sync` : '/api/sync';
  const secret = (import.meta.env.VITE_API_SECRET || '').trim();
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (secret) headers['X-Api-Secret'] = secret;

  let totalSynced = 0;
  for (let batch = 0; batch < 20; batch += 1) {
    const pending = await db.syncQueue.where('status').equals('pending').limit(50).toArray();
    if (pending.length === 0) break;

    const res = await fetch(endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify({ items: pending }),
    });
    if (!res.ok) break;

    const data = (await res.json()) as { syncedIds?: string[] };
    const ids = data.syncedIds ?? [];
    if (ids.length === 0) break;
    // Delete acknowledged items so local syncQueue stays bounded.
    await db.syncQueue.bulkDelete(ids);
    totalSynced += ids.length;
    if (pending.length < 50) break;
  }
  return totalSynced;
}
