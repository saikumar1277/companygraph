"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { activeDb } from "@/lib/db";
import type { Company } from "@/types/company";

/**
 * Live view of the signed-in user's companies (from the local cache, which
 * syncs with the server). Re-runs whenever the cache changes.
 * Returns `undefined` while the first read is in flight.
 */
export function useCompanies(userId: string): Company[] | undefined {
  return useLiveQuery(() => {
    const db = activeDb();
    return db ? db.companies.orderBy("name").toArray() : [];
  }, [userId]);
}
