"use client";

import { useLiveQuery } from "dexie-react-hooks";
import { db } from "@/lib/db";
import type { Company } from "@/types/company";

/**
 * Live view of every company. Dexie re-runs the query whenever the table
 * changes, from this tab or any other.
 * Returns `undefined` while the first read is in flight.
 */
export function useCompanies(): Company[] | undefined {
  return useLiveQuery(() => db.companies.orderBy("name").toArray(), []);
}
