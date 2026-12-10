"use client";

import { useCallback, useEffect, useState } from "react";

export function useLocalStorage<T>(key: string, initialValue: T) {
  // Start from initialValue on server and first client render (hydration
  // match), then load the persisted value after mount.
  const [stored, setStored] = useState<T>(initialValue);
  useEffect(() => {
    try {
      const item = window.localStorage.getItem(key);
      if (item) Promise.resolve().then(() => setStored(JSON.parse(item) as T));
    } catch {
      /* ignore */
    }
  }, [key]);

  const setValue = useCallback(
    (value: T | ((prev: T) => T)) => {
      setStored((prev) => {
        const next = typeof value === "function" ? (value as (p: T) => T)(prev) : value;
        try {
          window.localStorage.setItem(key, JSON.stringify(next));
        } catch {
          /* ignore quota/private-mode errors */
        }
        return next;
      });
    },
    [key],
  );

  return [stored, setValue] as const;
}
