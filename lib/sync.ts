/**
 * Pull changes from the server into the signed-in user's local cache.
 * Incremental: only rows changed since the last sync (including deletions).
 */
import type { Company } from "@/types/company";
import { api } from "@/lib/api";
import { activeDb, wasRecentlyDeleted } from "@/lib/db";

interface SyncPage {
  companies: Company[];
  deleted: string[];
  cursor: string | null;
  hasMore: boolean;
}

// Re-read a little before the last cursor so writes that committed slightly out
// of order are never missed (applying a row twice is harmless).
const OVERLAP_MS = 10_000;
const MAX_PAGES = 200;

let running: Promise<void> | null = null;

/** Sync now; concurrent calls share the same run. */
export function pullChanges(): Promise<void> {
  if (!running) running = doPull().finally(() => (running = null));
  return running;
}

export async function hasSynced(): Promise<boolean> {
  const db = activeDb();
  return Boolean(db && (await db.meta.get("cursor")));
}

async function doPull(): Promise<void> {
  const db = activeDb();
  if (!db) return;
  const saved = (await db.meta.get("cursor"))?.value ?? null;
  let since: string | null = saved ? new Date(Date.parse(saved) - OVERLAP_MS).toISOString() : null;
  let newest = saved;

  for (let page = 0; page < MAX_PAGES; page += 1) {
    const res = await api<SyncPage>(`/api/companies${since ? `?since=${encodeURIComponent(since)}` : ""}`);
    if (activeDb() !== db) return; // signed out or switched user mid-sync

    await db.transaction("rw", db.companies, db.meta, async () => {
      if (res.companies.length) {
        const current = await db.companies.bulkGet(res.companies.map((c) => c.id));
        // Never replace a newer local copy (a save that finished while this page was in flight).
        const fresh = res.companies.filter((c, i) => !wasRecentlyDeleted(c.id) && (!current[i] || current[i]!.updatedAt <= c.updatedAt));
        if (fresh.length) await db.companies.bulkPut(fresh);
      }
      if (res.deleted.length) await db.companies.bulkDelete(res.deleted);
      if (res.cursor && (!newest || Date.parse(res.cursor) > Date.parse(newest))) {
        newest = res.cursor;
        await db.meta.put({ key: "cursor", value: res.cursor });
      } else if (!newest) {
        // First sync of an empty account: remember that it happened.
        newest = new Date(0).toISOString();
        await db.meta.put({ key: "cursor", value: newest });
      }
    });

    if (!res.hasMore || !res.cursor) break;
    since = res.cursor;
  }
}
