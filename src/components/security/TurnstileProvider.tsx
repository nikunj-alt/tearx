"use client";
import { createContext, useContext, type ReactNode } from "react";
const Ctx = createContext<string | null>(null);
export function TurnstileProvider({ siteKey, children }: { siteKey: string | null; children: ReactNode }) {
  return <Ctx.Provider value={siteKey}>{children}</Ctx.Provider>;
}
export function useTurnstileSiteKey() { return useContext(Ctx); }
