import { openDB, type IDBPDatabase } from 'idb';
import type { AuditEntry, CohortBenchmarkResponse } from './types';

export interface QueuedCohortJob {
  id: string;
  createdAt: string;
  wirePayload: {
    ageBand: string;
    incomeBand: string;
    cityTier: string;
    dtiBucket: string;
    tenureBand: string;
  };
}

const DB_NAME = 'datashadow-zero-trust';
const DB_VERSION = 1;

let dbPromise: Promise<IDBPDatabase> | null = null;

function getDb(): Promise<IDBPDatabase> | null {
  if (typeof indexedDB === 'undefined') return null;
  if (!dbPromise) {
    dbPromise = openDB(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('cohort_cache')) {
          db.createObjectStore('cohort_cache');
        }
        if (!db.objectStoreNames.contains('sync_queue')) {
          db.createObjectStore('sync_queue', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('audit_log')) {
          db.createObjectStore('audit_log', { autoIncrement: true });
        }
      },
    });
  }
  return dbPromise;
}

export async function saveCachedCohort(cohort: CohortBenchmarkResponse): Promise<void> {
  const db = getDb();
  if (!db) return;
  const conn = await db;
  await conn.put('cohort_cache', cohort, 'latest');
}

export async function getCachedCohort(): Promise<CohortBenchmarkResponse | null> {
  const db = getDb();
  if (!db) return null;
  const conn = await db;
  return (await conn.get('cohort_cache', 'latest')) ?? null;
}

export async function enqueueSyncJob(job: QueuedCohortJob): Promise<void> {
  const db = getDb();
  if (!db) return;
  const conn = await db;
  await conn.put('sync_queue', job);
}

export async function getPendingSyncJobs(): Promise<QueuedCohortJob[]> {
  const db = getDb();
  if (!db) return [];
  const conn = await db;
  return await conn.getAll('sync_queue');
}

export async function removeSyncJob(id: string): Promise<void> {
  const db = getDb();
  if (!db) return;
  const conn = await db;
  await conn.delete('sync_queue', id);
}

export async function saveAuditEntries(entries: AuditEntry[]): Promise<void> {
  const db = getDb();
  if (!db) return;
  const conn = await db;
  const tx = conn.transaction('audit_log', 'readwrite');
  for (const entry of entries) {
    await tx.store.add(entry);
  }
  await tx.done;
}

export async function loadAuditEntries(limit = 40): Promise<AuditEntry[]> {
  const db = getDb();
  if (!db) return [];
  const conn = await db;
  const all = (await conn.getAll('audit_log')) as AuditEntry[];
  return all.slice(-limit).reverse();
}
