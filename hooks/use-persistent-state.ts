"use client";

import { useCallback, useEffect, useState, type SetStateAction } from "react";

/**
 * Small UI preference persisted to localStorage (group-by, sidebar open).
 * Reads happen after mount to avoid hydration mismatches; failures are ignored.
 */
export function usePersistentState<T>(
  key: string,
  initial: T,
  validate: (value: unknown) => boolean,
): [T, (value: SetStateAction<T>) => void] {
  const [value, setValue] = useState<T>(initial);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(key);
      if (raw === null) return;
      const parsed: unknown = JSON.parse(raw);
      if (validate(parsed)) setValue(parsed as T);
    } catch {
      // storage unavailable or corrupt — keep the default
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const update = useCallback(
    (next: SetStateAction<T>) => {
      setValue((prev) => {
        const resolved = typeof next === "function" ? (next as (p: T) => T)(prev) : next;
        try {
          window.localStorage.setItem(key, JSON.stringify(resolved));
        } catch {
          // ignore quota / privacy-mode errors
        }
        return resolved;
      });
    },
    [key],
  );

  return [value, update];
}
