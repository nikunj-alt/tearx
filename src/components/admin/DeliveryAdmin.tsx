"use client";

import { useEffect, useState } from "react";
import type { AdminDeliveryData } from "@/app/api/admin/delivery/route";

type Act = (run: () => Promise<{ res: Response; data: { error?: string } }>, done?: string) => Promise<boolean>;

const post = async (path: string, body: unknown) => {
  const res = await fetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  return { res, data: (await res.json().catch(() => ({}))) as { error?: string; ok?: boolean } };
};

const card = "rounded-xl border border-[var(--a-border)] bg-[var(--a-card)] p-5 shadow-[0_1px_2px_rgb(16_29_23/0.04)]";
const input = "min-h-11 w-full rounded-lg border border-[var(--a-border)] bg-[var(--a-card)] px-3.5 py-2 text-sm text-[var(--a-text)] outline-none focus:border-[#176B52]";
const primaryBtn = "inline-flex min-h-10 cursor-pointer items-center justify-center rounded-lg bg-[#145C46] px-4 py-2 text-sm font-semibold text-white hover:bg-[#176B52] disabled:opacity-50";
const ghostBtn = "inline-flex min-h-10 cursor-pointer items-center justify-center rounded-lg border border-[var(--a-border)] bg-[var(--a-card)] px-3.5 py-2 text-xs font-medium text-[var(--a-text)] hover:bg-[var(--a-soft)] disabled:opacity-40";

export default function DeliveryAdmin({
  delivery,
  act,
}: {
  delivery: AdminDeliveryData | null;
  act: Act;
}) {
  const [baseInr, setBaseInr] = useState("0.00");
  const [perKmInr, setPerKmInr] = useState("0.00");
  const [drafts, setDrafts] = useState<Record<string, { code: string; dist: string }>>({});

  useEffect(() => {
    if (!delivery) return;
    setBaseInr((delivery.config.basePaise / 100).toFixed(2));
    setPerKmInr((delivery.config.perKmPaise / 100).toFixed(2));
  }, [delivery]);

  if (!delivery) {
    return (
      <div className={card}>
        <h2 className="text-lg font-bold text-[var(--a-text)]">Delivery Partners</h2>
        <p className="mt-2 text-sm text-[var(--a-muted)]">Delivery management data is loading or unavailable.</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-bold tracking-tight text-[var(--a-text)]">Delivery Partners &amp; Dispatch</h1>
        <p className="mt-1.5 text-sm text-[var(--a-muted)]">
          Approve partner applications for <a className="underline" href="https://tearx-partner.vercel.app" target="_blank" rel="noopener">tearx-partner.vercel.app</a>, set real payout rates, and assign 6-digit verify codes.
        </p>
      </header>

      <section className={card}>
        <h2 className="text-base font-bold text-[var(--a-text)]">Partner Payout Formula</h2>
        <p className="mt-1 text-xs text-[var(--a-muted)]">Stored in paise on `tearx_delivery_config`. Current: ₹{(delivery.config.basePaise / 100).toFixed(2)} base + ₹{(delivery.config.perKmPaise / 100).toFixed(2)}/km.</p>
        <div className="mt-3 grid gap-3 sm:grid-cols-3">
          <label className="text-xs font-medium text-[var(--a-muted)]">
            Base pay (₹)
            <input className={`${input} mt-1`} type="number" step="0.5" min="0" value={baseInr} onChange={(e) => setBaseInr(e.target.value)} />
          </label>
          <label className="text-xs font-medium text-[var(--a-muted)]">
            Per km rate (₹)
            <input className={`${input} mt-1`} type="number" step="0.5" min="0" value={perKmInr} onChange={(e) => setPerKmInr(e.target.value)} />
          </label>
          <div className="flex items-end">
            <button
              className={primaryBtn}
              onClick={() => act(
                () => post("/api/admin/delivery", {
                  action: "config:update",
                  basePaise: Math.round(Number(baseInr || 0) * 100),
                  perKmPaise: Math.round(Number(perKmInr || 0) * 100),
                }),
                "Delivery payout formula updated.",
              )}
            >
              Save Rates
            </button>
          </div>
        </div>
      </section>

      <section className={card}>
        <h2 className="text-base font-bold text-[var(--a-text)]">Registered Delivery Partners ({delivery.partners.length})</h2>
        <div className="mt-4 space-y-3">
          {delivery.partners.length === 0 ? (
            <p className="text-sm text-[var(--a-muted)]">No delivery partners applied yet.</p>
          ) : delivery.partners.map((p) => (
            <div key={p.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[var(--a-border)] p-3.5">
              <div>
                <p className="font-semibold text-[var(--a-text)]">
                  {p.fullName} <span className="ml-2 text-xs text-[var(--a-muted)]">{p.vehicle || "No vehicle"}</span>
                </p>
                <p className="text-xs text-[var(--a-muted)]">{p.phone} • {[p.area, p.city].filter(Boolean).join(", ") || "No area"} • {p.isOnline ? "Online" : "Offline"}</p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-full border border-[var(--a-border)] px-2.5 py-0.5 text-xs font-semibold uppercase">{p.approvalStatus}</span>
                {p.approvalStatus !== "approved" && (
                  <button className={primaryBtn} onClick={() => act(() => post("/api/admin/delivery", { action: "partner:approval", id: p.id, status: "approved" }), "Partner approved.")}>Approve</button>
                )}
                {p.approvalStatus !== "rejected" && (
                  <button className={ghostBtn} onClick={() => act(() => post("/api/admin/delivery", { action: "partner:approval", id: p.id, status: "rejected" }), "Partner rejected.")}>Reject</button>
                )}
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className={card}>
        <h2 className="text-base font-bold text-[var(--a-text)]">Customer Deliveries Dispatch ({delivery.deliveries.length})</h2>
        <div className="mt-4 space-y-3">
          {delivery.deliveries.filter((d) => d.kind === "customer_delivery").slice(0, 40).map((del) => {
            const cur = drafts[del.id] ?? {
              code: del.verifyCode || "",
              dist: del.distanceKm !== null ? String(del.distanceKm) : "",
            };
            return (
              <div key={del.id} className="flex flex-wrap items-end justify-between gap-3 rounded-lg border border-[var(--a-border)] p-3.5">
                <div className="min-w-[200px]">
                  <p className="font-mono text-xs font-semibold text-[var(--a-text)]">Order {del.orderId || del.id.slice(0, 8)}</p>
                  <p className="text-xs text-[var(--a-muted)]">Status: {del.status} {del.partnerId ? `• Partner ${del.partnerId.slice(0, 8)}` : "• Unassigned"}</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    className={`${input} !w-28 font-mono`}
                    maxLength={6}
                    placeholder="6-digit code"
                    value={cur.code}
                    onChange={(e) => setDrafts((s) => ({ ...s, [del.id]: { ...cur, code: e.target.value } }))}
                  />
                  <button
                    type="button"
                    className={ghostBtn}
                    onClick={() => setDrafts((s) => ({
                      ...s,
                      [del.id]: { ...cur, code: String(Math.floor(100000 + Math.random() * 900000)) },
                    }))}
                  >
                    Generate
                  </button>
                  <input
                    className={`${input} !w-24`}
                    type="number"
                    step="0.1"
                    min="0"
                    placeholder="km"
                    value={cur.dist}
                    onChange={(e) => setDrafts((s) => ({ ...s, [del.id]: { ...cur, dist: e.target.value } }))}
                  />
                  <button
                    className={ghostBtn}
                    onClick={() => act(() => post("/api/admin/delivery", { action: "delivery:update", id: del.id, verifyCode: cur.code, distanceKm: cur.dist }), "Delivery dispatch updated.")}
                  >
                    Save
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
