"use client";

/**
 * TeaRX next-pack admin views: collection proof photos, printable vendor /
 * batch QR cards, the batch stock planner, shop orders and analytics.
 * Every number is a loaded database row or an SQL aggregate; untracked
 * stock reads "not counted", never zero, and a shop order is a request an
 * admin reviews — no invoice, GST or payment is promised anywhere here.
 * QR codes are generated in the browser by the bundled qrcode package; no
 * token ever goes to an external QR service.
 */
import { useCallback, useEffect, useState } from "react";
import Image from "next/image";
import QRCode from "qrcode";
import {
  analyticsIsEmpty, badgesForGrams, batchQrUrl, canTransitionShopOrder,
  formatKg, SHOP_ORDER_STATUSES, SHOP_ORDER_TRANSITIONS, stockReading,
  unappliedReady, vendorQrUrl,
} from "@/lib/next-pack";
import type { VendorSubmissions } from "@/lib/types";

export type NextPackView = "proofs" | "qr" | "stock" | "shopOrders" | "analytics";
type Run = (key: string, body: unknown, done: string) => Promise<boolean>;
interface Props { v: VendorSubmissions; run: Run; notify: (m: string) => void; retry: () => void }

const card = "rounded-xl border border-[var(--a-border)] bg-[var(--a-card)] p-5 shadow-[0_1px_2px_rgb(16_29_23/0.04)]";
const input = "min-h-11 w-full rounded-lg border border-[var(--a-border)] bg-[var(--a-card)] px-3.5 py-2.5 text-sm text-[var(--a-text)] outline-none placeholder:text-[var(--a-muted)] focus:border-[#176B52]";
const gold = "inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-lg bg-[#145C46] px-5 py-2.5 text-sm font-semibold text-white shadow-[inset_0_1px_0_rgb(255_255_255/0.16)] hover:bg-[#176B52] disabled:cursor-not-allowed disabled:opacity-50";
const ghost = "inline-flex min-h-11 cursor-pointer items-center justify-center rounded-lg border border-[var(--a-border)] bg-[var(--a-card)] px-4 py-2 text-[13px] font-medium text-[var(--a-text)] hover:bg-[var(--a-soft)] disabled:cursor-not-allowed disabled:opacity-40";
const label = "block text-xs font-medium text-[var(--a-muted)]";
const eyebrow = "font-mono text-[11px] font-medium uppercase tracking-[0.08em] text-[var(--a-muted)]";
const titleCase = (s: string) => (s ? s.replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase()) : "Unknown");
const inr = (n: number) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 }).format(n);
const esc = (t: unknown) => String(t ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c] as string));
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

function Bars({ rows }: { rows: Array<{ label: string; value: number; note?: string }> }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  /* Every value is printed next to its label — the bar is only a visual
     aid, never the only way to read the number. */
  return <div className="space-y-2.5">{rows.map((r) => (
    <div key={r.label} className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-3">
      <span className="text-[13px] text-[var(--a-muted)]">{r.label}</span>
      <span className="font-mono text-[13px] font-medium">{r.note ?? r.value}</span>
      <div aria-hidden className="col-span-2 mt-1 h-1.5 overflow-hidden rounded-sm bg-[var(--a-soft)]">
        <div className="h-full rounded-sm bg-[#176B52]" style={{ width: `${Math.max(0, (r.value / max) * 100)}%` }} />
      </div>
    </div>))}</div>;
}

const qrDataUrl = (url: string) => QRCode.toDataURL(url, {
  width: 640, margin: 2, errorCorrectionLevel: "M",
  color: { dark: "#0B3D2E", light: "#FFFFFF" },
});

function QrImage({ url, alt }: { url: string; alt: string }) {
  const [src, setSrc] = useState("");
  useEffect(() => {
    let live = true;
    qrDataUrl(url).then((d) => { if (live) setSrc(d); }).catch(() => {});
    return () => { live = false; };
  }, [url]);
  return src
    ? <Image src={src} alt={alt} width={176} height={176} unoptimized className="h-44 w-44 rounded-xl bg-white p-1" />
    : <div className="flex h-44 w-44 items-center justify-center rounded-xl bg-[var(--a-soft)] text-xs text-[var(--a-muted)]">Making QR…</div>;
}

async function printCard(title: string, sub: string, url: string, foot: string) {
  const src = await qrDataUrl(url);
  const win = window.open("", "_blank", "width=520,height=720");
  if (!win) return;
  win.document.write(`<!doctype html><title>${esc(title)} — TeaRX</title>
    <style>body{font-family:system-ui,sans-serif;display:flex;justify-content:center;padding:32px}
    .c{width:340px;border-radius:16px;background:#0B3D2E;color:#fff;padding:28px;text-align:center}
    .e{letter-spacing:.22em;font-size:10px;font-weight:600;color:#D9A441;text-transform:uppercase}
    h1{font-size:26px;margin:10px 0 4px}.s{color:#cfe5da;font-size:13px}
    img{background:#fff;border-radius:10px;padding:6px;margin:20px 0 12px}
    .f{font-size:12px;color:#cfe5da;line-height:1.5}.u{font-size:10px;color:#9fc3b2;word-break:break-all}</style>
    <div class="c"><div class="e">TeaRX</div><h1>${esc(title)}</h1><div class="s">${esc(sub)}</div>
    <img src="${src}" width="240" height="240" alt="QR code">
    <div class="f">${esc(foot)}</div><div class="u">${esc(url)}</div></div>
    <script>window.onload=()=>window.print()</script>`);
  win.document.close();
}

export function VendorBadges({ grams }: { grams: number }) {
  const badges = badgesForGrams(grams);
  return <p className="mt-2 flex flex-wrap items-center gap-1.5 text-xs">
    <span className="font-semibold text-[var(--a-muted)]">
      {grams > 0 ? `${formatKg(grams)} collected (kg/g)` : "No kg/g weight recorded yet"}
    </span>
    {badges.map((b) => (
      <span key={b.id} className="rounded-md bg-[var(--a-warn-bg)] px-2 py-0.5 text-[11px] font-medium text-[var(--a-warn)]">{b.label}</span>
    ))}
    {badges.length > 0 && <span className="text-[var(--a-muted)]">recognition only, no money benefit</span>}
  </p>;
}

function Unavailable() {
  return <div className={card}><p className="text-sm text-[var(--a-muted)]">
    This part could not be loaded — the next-pack migration may not be applied yet, so this is not an empty list. The rest of Vendors still works.
  </p></div>;
}
const Empty = ({ children }: { children: React.ReactNode }) => (
  <div className={card}><p className="text-sm text-[var(--a-muted)]">{children}</p></div>
);

/* ------------------------------------------------------------------ proofs */
function Proofs({ v, notify, retry }: Props) {
  const pack = v.nextPack;
  const [open, setOpen] = useState("");
  const [urls, setUrls] = useState<Record<string, Array<{ id: string; url: string | null; caption: string | null; createdAt: string }>>>({});
  const [busy, setBusy] = useState("");
  const [caption, setCaption] = useState<Record<string, string>>({});
  if (!pack?.available) return <Unavailable />;
  if (!v.collections.length) return <Empty>No collection requests yet — proof photos attach to a real collection.</Empty>;

  const show = async (id: string) => {
    setOpen(open === id ? "" : id);
    if (open === id) return;
    const res = await fetch(`/api/admin/vendors/photos?collectionId=${encodeURIComponent(id)}`);
    const data = await res.json().catch(() => ({}));
    if (!res.ok) { notify(data.error || "Could not load proof photos."); return; }
    setUrls((m) => ({ ...m, [id]: data.photos || [] }));
  };
  const upload = async (id: string, file: File | undefined) => {
    if (!file) return;
    setBusy(id);
    try {
      const form = new FormData();
      form.set("collectionId", id); form.set("file", file);
      form.set("caption", caption[id] ?? "");
      const res = await fetch("/api/admin/vendors/photos", { method: "POST", body: form });
      const data = await res.json().catch(() => ({}));
      notify(res.ok ? "Proof photo saved privately." : data.error || "Upload failed.");
      if (res.ok) { setCaption((m) => ({ ...m, [id]: "" })); setUrls((m) => { const n = { ...m }; delete n[id]; return n; }); retry(); }
    } catch { notify("Network error — nothing was uploaded."); }
    finally { setBusy(""); }
  };
  return <div className="space-y-3">
    <p className={`${card} text-sm leading-relaxed text-[var(--a-muted)]`}>
      Private evidence only — JPEG, PNG or WebP up to 5 MB, in a private bucket. Viewing links live five minutes, the linked vendor can see their own, and nothing here is public.
    </p>
    {v.collections.map((c) => {
      const mine = pack.photos.filter((p) => p.collectionId === c.id);
      return <article key={c.id} className={card}>
        <div className="flex flex-wrap items-center gap-2.5">
          <p className="font-semibold">{c.reference}</p>
          <span className="text-xs text-[var(--a-muted)]">{c.fullName} · {c.area} · {titleCase(c.status)} · {mine.length} photo(s)</span>
          <span className="ml-auto flex gap-2">
            <button className={ghost} onClick={() => show(c.id)}>{open === c.id ? "Hide" : "View photos"}</button>
          </span>
        </div>
        <div className="mt-3 grid gap-3 sm:grid-cols-[1fr_auto]">
          <label className={label}>Caption (optional)
            <input className={`${input} mt-1`} maxLength={300} value={caption[c.id] ?? ""}
              onChange={(e) => setCaption((m) => ({ ...m, [c.id]: e.target.value }))} /></label>
          <label className={`${gold} self-end ${busy === c.id ? "opacity-50" : ""}`}>
            {busy === c.id ? "Uploading…" : "Add proof photo"}
            <input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only"
              disabled={busy === c.id}
              onChange={(e) => { upload(c.id, e.target.files?.[0]); e.target.value = ""; }} />
          </label>
        </div>
        {open === c.id && <div className="mt-4">
          {urls[c.id]?.length ? <div className="grid gap-3 sm:grid-cols-3">
            {urls[c.id].map((p) => <figure key={p.id}>
              {p.url
                ? <Image src={p.url} alt={p.caption || `Proof photo for ${c.reference}`} width={480} height={360} unoptimized className="aspect-[4/3] w-full rounded-xl object-cover" />
                : <div className="flex aspect-[4/3] items-center justify-center rounded-xl bg-[var(--a-soft)] text-xs">Link unavailable</div>}
              <figcaption className="mt-1 text-xs text-[var(--a-muted)]">{p.caption || "No caption"} · {p.createdAt.slice(0, 10)}</figcaption>
            </figure>)}
          </div> : <p className="text-sm text-[var(--a-muted)]">No proof photo for this collection yet.</p>}
        </div>}
      </article>;
    })}
  </div>;
}

/* ---------------------------------------------------------------------- QR */
function QrCards({ v, run }: Props) {
  const pack = v.nextPack;
  const [q, setQ] = useState("");
  if (!pack?.available) return <Unavailable />;
  const needle = q.trim().toLowerCase();
  const gramsOf = (id: string) => pack.vendorGrams.find((g) => g.vendorAccountId === id)?.grams ?? 0;
  const accounts = (v.accounts ?? []).filter((a) => {
    const c = pack.qrCards.find((x) => x.vendorAccountId === a.id);
    return !needle || [a.stallName, a.fullName, a.city, c?.token ?? ""].join(" ").toLowerCase().includes(needle);
  });
  const batches = (v.batches ?? []).filter((b) => {
    const p = pack.batchPublic.find((x) => x.batchId === b.id);
    return !needle || [b.code, p?.publicToken ?? ""].join(" ").toLowerCase().includes(needle);
  });
  return <div className="space-y-6">
    <div className={card}>
      <label className={label}>Find a card by stall, batch code or token
        <input className={`${input} mt-1`} value={q} onChange={(e) => setQ(e.target.value)}
          placeholder="Paste a token or type a code…" /></label>
      <p className="mt-2 text-xs text-[var(--a-muted)]">
        QR codes are made in this browser. A vendor card shows stall, city, badge and collected weight only. A batch page is off until you enable it.
      </p>
    </div>
    <section aria-label="Vendor QR cards">
      <h2 className="mb-3 font-semibold">Vendor cards</h2>
      <div className="grid gap-3 lg:grid-cols-2">
        {accounts.map((a) => {
          const c = pack.qrCards.find((x) => x.vendorAccountId === a.id);
          const live = c && !c.revokedAt;
          return <article key={a.id} className={card}>
            <div className="flex flex-wrap gap-4">
              {live && <QrImage url={vendorQrUrl(c.token)} alt={`QR card for ${a.stallName}`} />}
              <div className="min-w-52 flex-1">
                <p className="font-semibold">{a.stallName}</p>
                <p className="text-xs text-[var(--a-muted)]">{a.fullName} · {a.city} · {titleCase(a.approvalStatus)}
                  {c ? c.revokedAt ? " · card revoked" : " · card live" : " · no card yet"}</p>
                <VendorBadges grams={gramsOf(a.id)} />
                {live && <p className="mt-2 break-all text-[11px] text-[var(--a-muted)]">{vendorQrUrl(c.token)}</p>}
                <div className="mt-3 flex flex-wrap gap-2">
                  {a.approvalStatus === "approved" && !live && (
                    <button className={gold} onClick={() => run(`qr:${a.id}`, { action: "qr:issue", accountId: a.id }, c ? "Fresh QR card issued — old prints stay dead." : "QR card issued.")}>
                      {c ? "Reissue fresh card" : "Issue card"}</button>)}
                  {live && <>
                    <button className={gold} onClick={() => printCard(a.stallName, `Approved TeaRX chai vendor · ${a.city}`, vendorQrUrl(c.token), "Scan to see this stall's TeaRX vendor card.")}>Print card</button>
                    <a className={ghost} href={vendorQrUrl(c.token)} target="_blank" rel="noreferrer">Open page</a>
                    <button className={`${ghost} !text-[var(--a-bad)]`} onClick={() => run(`qr:${a.id}`, { action: "qr:revoke", accountId: a.id }, "QR card revoked.")}>Revoke</button>
                  </>}
                  {a.approvalStatus !== "approved" && <p className="text-xs text-[var(--a-muted)]">Approve this vendor first.</p>}
                </div>
              </div>
            </div>
          </article>;
        })}
      </div>
      {!accounts.length && <Empty>No vendor accounts match.</Empty>}
    </section>
    <section aria-label="Batch QR cards">
      <h2 className="mb-3 font-semibold">Batch cards</h2>
      <div className="grid gap-3 lg:grid-cols-2">
        {batches.map((b) => {
          const p = pack.batchPublic.find((x) => x.batchId === b.id);
          if (!p) return null;
          const url = batchQrUrl(p.publicToken);
          return <article key={b.id} className={card}>
            <div className="flex flex-wrap gap-4">
              <QrImage url={url} alt={`QR code for batch ${b.code}`} />
              <div className="min-w-52 flex-1">
                <p className="font-semibold">{b.code}</p>
                <p className="text-xs text-[var(--a-muted)]">{b.batchDate} · {titleCase(b.status)} · public page {p.publicEnabled ? "on" : "off"}</p>
                <p className="mt-2 text-xs leading-relaxed text-[var(--a-muted)]">
                  Shows code, date, status, products entered as ready, and the areas and recorded weight of linked collected patti. No people or notes.
                </p>
                <p className="mt-2 break-all text-[11px] text-[var(--a-muted)]">{url}</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <button className={p.publicEnabled ? ghost : gold}
                    onClick={() => run(`batch-public:${b.id}`, { action: "batch:public", batchId: b.id, enabled: !p.publicEnabled }, p.publicEnabled ? "Public batch page disabled." : "Public batch page enabled.")}>
                    {p.publicEnabled ? "Disable public page" : "Enable public page"}</button>
                  <button className={ghost} onClick={() => printCard(b.code, `TeaRX batch · ${b.batchDate}`, url, "Scan to see where this batch's chai patti came from.")}>Print card</button>
                  {p.publicEnabled && <a className={ghost} href={url} target="_blank" rel="noreferrer">Open page</a>}
                </div>
              </div>
            </div>
          </article>;
        })}
      </div>
      {!batches.length && <Empty>No production batches yet.</Empty>}
    </section>
  </div>;
}

/* ------------------------------------------------------------------- stock */
function Stock({ v, run, notify }: Props) {
  const pack = v.nextPack;
  const [drafts, setDrafts] = useState<Record<string, Record<string, string>>>({});
  const [init, setInit] = useState<Record<string, boolean>>({});
  if (!pack?.available) return <Unavailable />;
  const productOf = (slug: string) => pack.products.find((p) => p.slug === slug);
  return <div className="space-y-6">
    <section className={card} aria-label="Store stock">
      <h2 className="font-semibold">Store stock, honestly</h2>
      <p className="mt-1 text-xs text-[var(--a-muted)]">Current tracked count and ready batch units are kept separate until you apply them. “Not counted” means the store does not track that product — it is not zero.</p>
      <div className="mt-2 divide-y divide-[var(--a-border)]">
        {pack.products.map((p) => {
          const r = stockReading(p.stockCount, pack.batchOutputs.filter((o) => o.productSlug === p.slug));
          return <div key={p.slug} className="flex flex-wrap items-baseline gap-x-4 gap-y-1 py-3">
            <p className="min-w-44 flex-1 text-sm font-medium">{p.name}</p>
            <p className="text-xs text-[var(--a-muted)]">
              {r.unappliedReady} ready in batches, unapplied
              {r.stockLeftIfApplied !== null && r.unappliedReady > 0 ? ` · ${r.stockLeftIfApplied} if applied` : ""}
              {" · "}{p.inStock ? "sellable" : "not sellable"}
            </p>
            <p className="ml-auto font-mono text-[15px] font-medium">{r.tracked ? r.storeStock : "Not counted"}</p>
          </div>;
        })}
      </div>
    </section>
    {!(v.batches ?? []).length && <Empty>No production batches yet — create one in Batches, then plan its products here.</Empty>}
    {(v.batches ?? []).map((b) => {
      const outputs = pack.batchOutputs.filter((o) => o.batchId === b.id);
      const unapplied = outputs.filter((o) => unappliedReady(o) > 0);
      const untracked = unapplied.filter((o) => productOf(o.productSlug)?.stockCount === null);
      return <article key={b.id} className={card}>
        <div className="flex flex-wrap items-center gap-2.5">
          <p className="font-semibold">{b.code}</p>
          <span className="text-xs text-[var(--a-muted)]">{b.batchDate} · {titleCase(b.status)}</span>
        </div>
        <div className="mt-4 space-y-3">
          {pack.products.map((p) => {
            const o = outputs.find((x) => x.productSlug === p.slug);
            const key = `${b.id}:${p.slug}`;
            const seed = {
              plannedQty: String(o?.plannedQty ?? 0), readyQty: String(o?.readyQty ?? 0),
              damagedQty: String(o?.damagedQty ?? 0), note: o?.note ?? "",
            };
            const t = drafts[key] ?? seed;
            const set = (patch: Record<string, string>) => setDrafts((m) => ({ ...m, [key]: { ...(m[key] ?? seed), ...patch } }));
            return <form key={p.slug} className="grid items-end gap-2 border-t border-[var(--a-border)] pt-3 sm:grid-cols-[1.4fr_repeat(3,0.7fr)_1fr_auto]"
              onSubmit={async (e) => {
                e.preventDefault();
                const nums = [t.plannedQty, t.readyQty, t.damagedQty].map(Number);
                if (nums.some((n) => !Number.isInteger(n) || n < 0)) { notify("Quantities must be whole numbers of 0 or more."); return; }
                if (await run(`output:${key}`, {
                  action: "batch:output", batchId: b.id, productSlug: p.slug,
                  plannedQty: nums[0], readyQty: nums[1], damagedQty: nums[2],
                  note: t.note.trim() || null,
                }, `${p.name} output saved.`)) setDrafts((m) => { const n = { ...m }; delete n[key]; return n; });
              }}>
              <div><p className="text-sm font-semibold">{p.name}</p>
                <p className="text-[11px] text-[var(--a-muted)]">
                  store {p.stockCount === null ? "not counted" : p.stockCount}
                  {o ? ` · applied ${o.appliedQty} · unapplied ${unappliedReady(o)}` : ""}
                </p></div>
              {(["plannedQty", "readyQty", "damagedQty"] as const).map((f) => (
                <label key={f} className={label}>{titleCase(f.replace("Qty", ""))}
                  <input className={`${input} mt-1`} inputMode="numeric" value={t[f]}
                    onChange={(e) => set({ [f]: e.target.value })} /></label>
              ))}
              <label className={label}>Note<input className={`${input} mt-1`} maxLength={500} value={t.note}
                onChange={(e) => set({ note: e.target.value })} /></label>
              <button type="submit" className={ghost}>Save</button>
            </form>;
          })}
        </div>
        <div className="mt-5 rounded-xl bg-[var(--a-soft)] p-4">
          <p className={eyebrow}>Apply to store</p>
          {unapplied.length ? <>
            <p className="mt-1 text-sm">{unapplied.map((o) => `${unappliedReady(o)} × ${productOf(o.productSlug)?.name ?? o.productSlug}`).join(" · ")} ready and unapplied. Applying also marks each product sellable. A retry applies nothing twice.</p>
            {untracked.map((o) => {
              const key = `${b.id}:${o.productSlug}`;
              return <label key={key} className="mt-3 flex items-start gap-2 text-sm">
                <input type="checkbox" className="mt-1 h-4 w-4" checked={Boolean(init[key])}
                  onChange={(e) => setInit((m) => ({ ...m, [key]: e.target.checked }))} />
                <span><b>{productOf(o.productSlug)?.name}</b> is not counted in the store. Start counting it at exactly {unappliedReady(o)} — the units applied now. Anything already on a shelf will not be in that number.</span>
              </label>;
            })}
            <button className={`${gold} mt-3`} onClick={() => run(`apply:${b.id}`, {
              action: "batch:apply-stock", batchId: b.id,
              initializeSlugs: untracked.filter((o) => init[`${b.id}:${o.productSlug}`]).map((o) => o.productSlug),
            }, "Ready units applied to store stock.")}>Apply ready units to store</button>
          </> : <p className="mt-1 text-sm text-[var(--a-muted)]">Nothing ready and unapplied in this batch.</p>}
        </div>
      </article>;
    })}
    {pack.stockMovements.length > 0 && <section className={card} aria-label="Stock movements">
      <h2 className="font-semibold">Stock movements</h2>
      <ul className="mt-3 space-y-1.5 text-sm">
        {pack.stockMovements.map((m) => <li key={m.id} className="flex flex-wrap gap-x-3">
          <b>{m.delta > 0 ? "+" : ""}{m.delta} {productOf(m.productSlug)?.name ?? m.productSlug}</b>
          <span className="text-[var(--a-muted)]">{titleCase(m.reason)} · {m.stockBefore} → {m.stockAfter} · {m.createdAt.slice(0, 10)}</span>
        </li>)}
      </ul>
    </section>}
  </div>;
}

/* -------------------------------------------------------------- shop orders */
function ShopOrders({ v, run }: Props) {
  const pack = v.nextPack;
  const [drafts, setDrafts] = useState<Record<string, { adminNote: string; followUpDate: string }>>({});
  if (!pack?.available) return <Unavailable />;
  if (!pack.shopOrders.length) return <Empty>No shop orders yet. A shop order is a request at current store prices for you to review — no invoice, GST or payment is promised.</Empty>;
  return <div className="space-y-6">
    <p className={`${card} text-sm leading-relaxed text-[var(--a-muted)]`}>
      Prices are the store prices snapshot at submit time. Approving decrements <b className="text-[var(--a-text)]">tracked</b> stock once, all-or-nothing; untracked lines are labelled and never counted. Cancelling after approval restores exactly what was taken. No invoice, GST or payment promise.
    </p>
    {SHOP_ORDER_STATUSES.map((status) => {
      const list = pack.shopOrders.filter((o) => o.status === status);
      if (!list.length) return null;
      return <section key={status} aria-label={`${titleCase(status)} shop orders`}>
        <h2 className="mb-3 flex items-center gap-2 font-semibold">{titleCase(status)}
          <span className="rounded-full bg-[var(--a-soft)] px-2 py-0.5 text-[11px]">{list.length}</span></h2>
        <div className="space-y-3">{list.map((o) => {
          const seed = { adminNote: o.adminNote ?? "", followUpDate: o.followUpDate ?? "" };
          const t = drafts[o.id] ?? seed;
          return <article key={o.id} className={card}>
            <div className="flex flex-wrap items-center gap-2.5">
              <p className="font-semibold">{o.businessName}</p>
              <span className="text-xs font-semibold text-[var(--a-accent)]">{o.reference}</span>
              <span className="text-xs text-[var(--a-muted)]">{o.fullName} · {o.businessType} · {o.area} · {o.createdAt.slice(0, 10)}</span>
              <span className="ml-auto text-lg font-semibold">{inr(o.totalInr)}</span>
            </div>
            <p className="mt-1 text-xs text-[var(--a-muted)]">
              {o.phone}{o.email ? ` · ${o.email}` : ""}
              {o.stockDecrementedAt ? " · tracked stock decremented" : " · no stock moved yet"}
              {o.stockRestoredAt ? " · stock restored" : ""}
            </p>
            <ul className="mt-3 space-y-1.5 text-sm">
              {o.items.map((i) => {
                const p = pack.products.find((x) => x.slug === i.productSlug);
                return <li key={i.productSlug} className="flex flex-wrap gap-x-3">
                  <b>{i.quantity} × {i.productName}</b>
                  <span className="text-[var(--a-muted)]">{inr(i.unitPriceInr)} each · {inr(i.unitPriceInr * i.quantity)}
                    {" · "}{!p || p.stockCount === null ? "store stock not counted" : `${p.stockCount} tracked in store now`}</span>
                </li>;
              })}
            </ul>
            {o.notes && <p className="mt-3 whitespace-pre-wrap rounded-lg bg-[var(--a-soft)] p-3 text-sm">{o.notes}</p>}
            <div className="mt-4 flex flex-wrap gap-2">
              {(SHOP_ORDER_TRANSITIONS[o.status] ?? []).filter((s) => canTransitionShopOrder(o.status, s)).map((s) => (
                <button key={s} className={s === "cancelled" ? `${ghost} !text-[var(--a-bad)]` : ["approved", "ready", "fulfilled"].includes(s) ? gold : ghost}
                  onClick={() => run(`shop:${o.id}`, { action: "shop-order:status", shopOrderId: o.id, status: s },
                    `Shop order ${o.reference} moved to ${titleCase(s)}.`)}>{titleCase(s)}</button>
              ))}
              {!(SHOP_ORDER_TRANSITIONS[o.status] ?? []).length && <p className="text-xs text-[var(--a-muted)]">Final stage.</p>}
            </div>
            <form className="mt-4 grid gap-3 border-t border-[var(--a-border)] pt-4 sm:grid-cols-[1fr_auto_auto]"
              onSubmit={async (e) => {
                e.preventDefault();
                if (await run(`shop-note:${o.id}`, {
                  action: "shop-order:note", shopOrderId: o.id,
                  adminNote: t.adminNote.trim() || null, followUpDate: t.followUpDate || null,
                }, "Private note saved.")) setDrafts((m) => { const n = { ...m }; delete n[o.id]; return n; });
              }}>
              <label className={label}>Private admin note<input className={`${input} mt-1`} maxLength={1000} value={t.adminNote}
                onChange={(e) => setDrafts((m) => ({ ...m, [o.id]: { ...t, adminNote: e.target.value } }))} /></label>
              <label className={label}>Follow-up<input type="date" className={`${input} mt-1`} value={t.followUpDate}
                onChange={(e) => setDrafts((m) => ({ ...m, [o.id]: { ...t, followUpDate: e.target.value } }))} /></label>
              <button type="submit" className={`${ghost} self-end`}>Save note</button>
            </form>
          </article>;
        })}</div>
      </section>;
    })}
  </div>;
}

/* --------------------------------------------------------------- analytics */
type Analytics = {
  from: string; to: string; collected_count: number; total_grams: number; total_kg: number;
  bags: number; buckets: number; undated_collected_count: number; undated_collected_grams: number;
  repeat_vendors: number; vendors_collected: number; approved_vendors: number;
  collections_by_day: Array<{ date: string; collections: number; grams: number; kg: number }>;
  funnel: Record<string, number>;
  coins: { credited: number; redeemed_paid: number; manual_net: number; liability_coins: number; held_coins: number;
    by_day: Array<{ date: string; credited: number; redeemed_paid: number }> };
  shops: { enquiries: number; orders: number; orders_per_enquiry: number | null; order_total_inr: number;
    by_status: Record<string, number>; enquiries_by_status: Record<string, number> };
  batches: { count: number; by_status: Record<string, number>; planned_qty: number; ready_qty: number; damaged_qty: number; applied_qty: number };
  stock: Array<{ slug: string; name: string; stock_count: number | null; in_stock: boolean; unapplied_ready: number }>;
};

function AnalyticsView({ notify }: Props) {
  const today = new Date();
  const [from, setFrom] = useState(iso(new Date(today.getFullYear(), today.getMonth() - 2, 1)));
  const [to, setTo] = useState(iso(today));
  const [data, setData] = useState<Analytics | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const load = useCallback(async (f: string, t: string) => {
    setState("loading");
    try {
      const res = await fetch(`/api/admin/vendors/analytics?from=${f}&to=${t}`);
      const body = await res.json().catch(() => ({}));
      if (!res.ok) { setState("error"); notify(body.error || "Analytics could not be loaded."); return; }
      setData(body.analytics); setState("ready");
    } catch { setState("error"); }
  }, [notify]);
  useEffect(() => { Promise.resolve().then(() => load(from, to)); // first load only
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const a = data;
  return <div className="space-y-4">
    <form className={`${card} grid items-end gap-3 sm:grid-cols-[1fr_1fr_auto]`}
      onSubmit={(e) => { e.preventDefault(); load(from, to); }}>
      <label className={label}>From (Asia/Kolkata)<input type="date" className={`${input} mt-1`} value={from} onChange={(e) => setFrom(e.target.value)} /></label>
      <label className={label}>To, inclusive<input type="date" className={`${input} mt-1`} value={to} onChange={(e) => setTo(e.target.value)} /></label>
      <button type="submit" className={gold} disabled={state === "loading"}>{state === "loading" ? "Loading…" : "Show"}</button>
    </form>
    {state === "error" && <Empty>Analytics could not be loaded, so nothing below would be honest. Retry the range.</Empty>}
    {state === "ready" && analyticsIsEmpty(a) && (
      <Empty>Nothing recorded in this range yet — no collections, coins, shop enquiries, orders or batches. Charts appear when real rows do.</Empty>
    )}
    {state === "ready" && a && !analyticsIsEmpty(a) && <>
      <div className="a-sheet sm:grid-cols-2 lg:grid-cols-4">
        {[
          ["Chai patti collected", a.total_grams ? formatKg(Number(a.total_grams)) : "—", `${a.collected_count} dated collection(s)${a.bags ? ` · ${a.bags} bag(s)` : ""}${a.buckets ? ` · ${a.buckets} bucket(s)` : ""}`],
          ["Repeat vendors", String(a.repeat_vendors), `${a.vendors_collected} vendor(s) collected · ${a.approved_vendors} approved`],
          ["Coin liability", `${a.coins.liability_coins} coins`, `${inr(a.coins.liability_coins / 10)} still owed all-time · ${a.coins.held_coins} held`],
          ["Shop orders", String(a.shops.orders), `${a.shops.enquiries} enquiries${a.shops.orders_per_enquiry !== null ? ` · ${a.shops.orders_per_enquiry} orders per enquiry` : ""}`],
        ].map(([t, val, sub]) => (
          <div key={t} className="p-4"><p className={eyebrow}>{t}</p>
            <p className="mt-1 font-mono text-[22px] font-medium leading-7 tracking-tight">{val}</p>
            <p className="mt-1 text-xs text-[var(--a-muted)]">{sub}</p></div>
        ))}
      </div>
      {a.undated_collected_count > 0 && <p className="text-xs text-[var(--a-muted)]">
        {a.undated_collected_count} collected row(s) have no collected date ({formatKg(Number(a.undated_collected_grams))}), so they are not guessed into any day above.
      </p>}
      <div className="grid gap-3 lg:grid-cols-2">
        <section className={card}><h2 className="mb-4 font-semibold">Collected by day</h2>
          {a.collections_by_day.length
            ? <Bars rows={a.collections_by_day.map((d) => ({ label: d.date, value: Number(d.grams), note: `${formatKg(Number(d.grams))} · ${d.collections}` }))} />
            : <p className="text-sm text-[var(--a-muted)]">No dated collections in this range.</p>}</section>
        <section className={card}><h2 className="mb-4 font-semibold">Collection requests, by current stage</h2>
          <Bars rows={["new", "scheduled", "collected", "closed"].map((s) => ({ label: titleCase(s), value: a.funnel[s] ?? 0 }))} />
          <p className="mt-3 text-xs text-[var(--a-muted)]">{a.funnel.requests ?? 0} request(s) created in this range.</p></section>
        <section className={card}><h2 className="mb-4 font-semibold">TeaRX Coins</h2>
          <Bars rows={[
            { label: "Credited", value: a.coins.credited, note: `${a.coins.credited} coins` },
            { label: "Redeemed and paid", value: a.coins.redeemed_paid, note: `${a.coins.redeemed_paid} coins` },
            { label: "Manual adjustments (net)", value: Math.abs(a.coins.manual_net), note: `${a.coins.manual_net} coins` },
          ]} />
          {a.coins.by_day.length > 0 && <div className="mt-5"><p className={eyebrow}>Credited by day</p>
            <div className="mt-2"><Bars rows={a.coins.by_day.map((d) => ({ label: d.date, value: d.credited, note: `${d.credited}` }))} /></div></div>}
        </section>
        <section className={card}><h2 className="mb-4 font-semibold">Shops</h2>
          <Bars rows={[
            { label: "Enquiries", value: a.shops.enquiries },
            { label: "Orders", value: a.shops.orders },
            ...Object.entries(a.shops.by_status).map(([s, n]) => ({ label: `Orders · ${titleCase(s)}`, value: n })),
          ]} />
          <p className="mt-3 text-xs text-[var(--a-muted)]">
            {inr(Number(a.shops.order_total_inr))} of non-cancelled order requests at snapshot prices. Orders per enquiry is a same-range ratio, not a tracked cohort.
          </p></section>
        <section className={card}><h2 className="mb-4 font-semibold">Batches in range</h2>
          <Bars rows={[
            { label: "Planned units", value: a.batches.planned_qty },
            { label: "Ready", value: a.batches.ready_qty },
            { label: "Damaged", value: a.batches.damaged_qty },
            { label: "Applied to store", value: a.batches.applied_qty },
          ]} />
          <p className="mt-3 text-xs text-[var(--a-muted)]">{a.batches.count} batch(es)
            {Object.entries(a.batches.by_status).map(([s, n]) => ` · ${titleCase(s)} ${n}`).join("")}</p></section>
        <section className={card}><h2 className="mb-4 font-semibold">Store stock now</h2>
          <ul className="space-y-2 text-sm">{a.stock.map((p) => (
            <li key={p.slug} className="flex flex-wrap justify-between gap-2">
              <span>{p.name}</span>
              <b>{p.stock_count === null ? "Not counted" : p.stock_count}
                <span className="font-normal text-[var(--a-muted)]"> · {p.unapplied_ready} unapplied ready</span></b>
            </li>))}</ul></section>
      </div>
    </>}
  </div>;
}

export default function VendorNextPack({ view, ...props }: Props & { view: NextPackView }) {
  if (view === "proofs") return <Proofs {...props} />;
  if (view === "qr") return <QrCards {...props} />;
  if (view === "stock") return <Stock {...props} />;
  if (view === "shopOrders") return <ShopOrders {...props} />;
  return <AnalyticsView {...props} />;
}
