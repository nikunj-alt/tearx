"use client";

/**
 * TeaRX admin panel — analytics, orders, products, users, reviews,
 * contacts, editable site content and store settings in one premium
 * dark-green/gold dashboard. The UI is only a view: every read and write
 * goes through server routes guarded by the database admin role
 * (adminGuard), so a guest or customer gets 401/403 whatever they render.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import Image from "next/image";
import { useAuth } from "@/components/auth/AuthProvider";
import BrandLogo from "@/components/ui/BrandLogo";
import { categories, categoryLabels } from "@/lib/data/products";
import { CONTENT_FIELDS, type SiteContent } from "@/lib/site-content";
import { formatINR, formatShortDate, ORDER_STATUS_LABELS } from "@/lib/utils";
import type { Category, ContactMessage, Order, OrderStatus, Product } from "@/lib/types";

type Tab = "overview" | "orders" | "products" | "users" | "reviews" | "contacts" | "content" | "settings";
interface AdminUser { userId: string; name: string; email: string; phone: string; city: string; state: string; pincode: string; role: string; googleLinked: boolean; createdAt: string }
interface AdminReview { id: string; userId: string; name: string; productSlug: string | null; rating: number; body: string; approved: boolean; createdAt: string }
interface Data { orders: Order[]; products: Product[]; contacts: ContactMessage[]; users: AdminUser[]; reviews: AdminReview[]; content: SiteContent | null; me: string | null }

const TABS: Array<{ id: Tab; label: string; icon: string }> = [
  { id: "overview", label: "Overview", icon: "◈" }, { id: "orders", label: "Orders", icon: "▤" },
  { id: "products", label: "Products", icon: "❧" }, { id: "users", label: "Users", icon: "♟" },
  { id: "reviews", label: "Reviews", icon: "★" }, { id: "contacts", label: "Inbox", icon: "✉" },
  { id: "content", label: "Site content", icon: "✎" }, { id: "settings", label: "Settings", icon: "⚙" },
];
const STATUSES = Object.keys(ORDER_STATUS_LABELS) as OrderStatus[];
const card = "rounded-3xl border border-amber-200/12 bg-white/[0.045] p-5 shadow-[0_18px_50px_rgba(0,0,0,.35)] backdrop-blur";
const input = "w-full rounded-xl border border-white/12 bg-black/30 px-3.5 py-2.5 text-sm text-emerald-50 outline-none placeholder:text-emerald-100/30 focus:border-amber-300/60";
const gold = "rounded-full bg-gradient-to-r from-amber-300 to-yellow-500 px-5 py-2.5 text-sm font-bold text-emerald-950 transition hover:brightness-110 disabled:opacity-50";
const ghost = "rounded-full border border-white/15 px-4 py-2 text-xs font-semibold text-emerald-50 transition hover:border-amber-300/60 hover:text-amber-200 disabled:opacity-40";

async function api(path: string, init?: RequestInit) {
  const res = await fetch(path, { ...init, headers: init?.body instanceof FormData ? undefined : { "Content-Type": "application/json" } });
  return { res, data: (await res.json().catch(() => ({}))) as Record<string, unknown> & { error?: string; ok?: boolean } };
}
const post = (path: string, body: unknown) => api(path, { method: "POST", body: JSON.stringify(body) });

export default function AdminPage() {
  const { user, signIn, signOut } = useAuth();
  const [authed, setAuthed] = useState<boolean | null>(null);
  useEffect(() => { api("/api/admin/auth").then(({ data }) => setAuthed(Boolean(data.authed))).catch(() => setAuthed(false)); }, []);
  if (authed === null) return <Shell><p className="p-16 text-center text-emerald-100/70">Loading the TeaRX control room…</p></Shell>;
  if (!authed) return (
    <Shell><div className="mx-auto max-w-md px-4 py-20 text-center">
      <BrandLogo className="mx-auto h-20 w-20 ring-2 ring-amber-300/50" sizes="80px" />
      <h1 className="mt-6 font-display text-3xl font-bold text-white">TeaRX <span className="text-amber-300">Admin</span></h1>
      <p className="mt-3 text-sm leading-relaxed text-emerald-100/70">
        {user ? "This account is not an admin. Admin access is granted by database role, not a shared password." : "Sign in with an admin Google account to run the store."}
      </p>
      {!user && <button className={`${gold} mt-6`} onClick={() => signIn("/admin")}>Sign in with Google</button>}
    </div></Shell>
  );
  return <Dashboard onLogout={async () => { await signOut(); setAuthed(false); }} />;
}

function Shell({ children }: { children: React.ReactNode }) {
  return <div className="min-h-screen bg-[radial-gradient(ellipse_at_top,#14532d_0%,#071a10_55%,#030b06_100%)] text-emerald-50">{children}</div>;
}

function Dashboard({ onLogout }: { onLogout: () => void }) {
  const [tab, setTab] = useState<Tab>("overview");
  const [d, setD] = useState<Data>({ orders: [], products: [], contacts: [], users: [], reviews: [], content: null, me: null });
  const [msg, setMsg] = useState("");
  const [loading, setLoading] = useState(true);
  const reload = useCallback(async () => {
    const [o, p, c, panel] = await Promise.all([api("/api/admin/orders"), api("/api/admin/products"), api("/api/admin/contacts"), api("/api/admin/panel")]);
    setD({
      orders: (o.data.orders as Order[]) ?? [], products: (p.data.products as Product[]) ?? [],
      contacts: (c.data.contacts as ContactMessage[]) ?? [], users: (panel.data.users as AdminUser[]) ?? [],
      reviews: (panel.data.reviews as AdminReview[]) ?? [], content: (panel.data.content as SiteContent) ?? null,
      me: (panel.data.me as string) ?? null,
    });
    setLoading(false);
  }, []);
  useEffect(() => { Promise.resolve().then(reload); }, [reload]);
  /** Run a mutation, surface its real result, then refetch truth. */
  const act = useCallback(async (run: () => Promise<{ res: Response; data: { error?: string } }>, done = "Saved.") => {
    const { res, data } = await run();
    setMsg(res.ok ? done : data.error || "Something failed.");
    if (res.ok) await reload();
    return res.ok;
  }, [reload]);
  const pending = d.orders.filter((o) => o.status === "pending").length;
  const unread = d.contacts.filter((c) => !c.reply).length;

  return (
    <Shell><div className="mx-auto flex max-w-[1500px] flex-col lg:flex-row">
      <aside className="shrink-0 border-b border-amber-200/10 p-5 lg:sticky lg:top-0 lg:h-screen lg:w-72 lg:border-b-0 lg:border-r">
        <div className="flex items-center gap-3">
          <BrandLogo className="h-12 w-12 ring-2 ring-amber-300/50" sizes="48px" />
          <div><p className="font-display text-xl font-black tracking-wide text-white">TeaRX</p>
          <p className="text-[10px] font-bold uppercase tracking-[0.3em] text-amber-300">Control Room</p></div>
        </div>
        <nav className="mt-7 flex gap-2 overflow-x-auto pb-1 lg:flex-col lg:overflow-visible">
          {TABS.map((t) => (
            <button key={t.id} onClick={() => setTab(t.id)}
              className={`flex shrink-0 items-center gap-3 rounded-2xl px-4 py-3 text-left text-sm font-semibold transition ${tab === t.id ? "bg-gradient-to-r from-amber-300/25 to-emerald-400/10 text-amber-200 ring-1 ring-amber-300/40" : "text-emerald-100/65 hover:bg-white/5 hover:text-white"}`}>
              <span className="text-amber-300">{t.icon}</span>{t.label}
              {t.id === "orders" && pending > 0 && <Badge n={pending} />}
              {t.id === "contacts" && unread > 0 && <Badge n={unread} />}
            </button>
          ))}
        </nav>
        <div className="mt-7 hidden rounded-3xl border border-amber-200/15 bg-black/25 p-4 lg:block">
          <p className="text-[10px] uppercase tracking-[0.25em] text-emerald-100/50">Lifetime revenue</p>
          <p className="mt-1 font-display text-2xl font-black text-amber-300">{formatINR(revenue(d.orders))}</p>
          <p className="text-xs text-emerald-100/55">{d.orders.length} orders · chai waste, turned to worth</p>
        </div>
        <button onClick={onLogout} className={`${ghost} mt-5`}>Sign out</button>
      </aside>
      <main className="min-w-0 flex-1 p-4 sm:p-8">
        {msg && <button onClick={() => setMsg("")} className="mb-5 block w-full rounded-2xl border border-amber-300/30 bg-amber-300/10 px-4 py-3 text-left text-sm text-amber-100">{msg} <span className="float-right opacity-60">✕</span></button>}
        {loading ? <p className="p-10 text-emerald-100/70">Loading store data…</p> : <>
          {tab === "overview" && <Overview d={d} go={setTab} />}
          {tab === "orders" && <Orders d={d} act={act} />}
          {tab === "products" && <Products d={d} act={act} />}
          {tab === "users" && <Users d={d} act={act} />}
          {tab === "reviews" && <Reviews d={d} act={act} />}
          {tab === "contacts" && <Contacts d={d} act={act} />}
          {tab === "content" && d.content && <ContentEditor key={Object.values(d.content).join("|")} content={d.content} act={act} groups={["Home hero", "About", "Process", "Help", "Footer"]} title="Site content" blurb="Edit the live site's words. Blank-safe: anything unset falls back to the shipped text." />}
          {tab === "settings" && d.content && <Settings key={Object.values(d.content).join("|")} d={d} act={act} />}
        </>}
      </main>
    </div></Shell>
  );
}

type Act = (run: () => Promise<{ res: Response; data: { error?: string } }>, done?: string) => Promise<boolean>;
const Badge = ({ n }: { n: number }) => <span className="ml-auto rounded-full bg-amber-300 px-2 py-0.5 text-[10px] font-black text-emerald-950">{n}</span>;
const H = ({ title, blurb }: { title: string; blurb?: string }) => (
  <header className="mb-6"><h1 className="font-display text-3xl font-black text-white sm:text-4xl">{title}</h1>
  {blurb && <p className="mt-1.5 max-w-2xl text-sm text-emerald-100/60">{blurb}</p>}</header>
);
/** Revenue excludes cancelled orders. */
const revenue = (orders: Order[]) => orders.filter((o) => o.status !== "cancelled").reduce((s, o) => s + Number(o.subtotal || 0), 0);
const payOf = (o: Order) => o.paymentMethod ?? (o.customer as { paymentMethod?: string })?.paymentMethod ?? "card";

function Bars({ rows }: { rows: Array<{ label: string; value: number; note?: string }> }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return <div className="space-y-3">{rows.map((r) => (
    <div key={r.label}><div className="mb-1 flex justify-between text-xs"><span className="text-emerald-100/75">{r.label}</span><span className="font-bold text-amber-200">{r.note ?? r.value}</span></div>
    <div className="h-2.5 overflow-hidden rounded-full bg-white/8"><div className="h-full rounded-full bg-gradient-to-r from-emerald-400 to-amber-300 transition-all" style={{ width: `${(r.value / max) * 100}%` }} /></div></div>
  ))}</div>;
}

function Overview({ d, go }: { d: Data; go: (t: Tab) => void }) {
  const [days, setDays] = useState(0); // 0 = all time
  const [now] = useState(() => Date.now());
  const orders = useMemo(() => days ? d.orders.filter((o) => now - new Date(o.createdAt).getTime() <= days * 864e5) : d.orders, [d.orders, days, now]);
  const live = orders.filter((o) => o.status !== "cancelled");
  const units = new Map<string, { qty: number; amount: number }>();
  for (const o of live) for (const i of o.items ?? []) {
    const price = d.products.find((p) => p.slug === i.slug)?.price ?? 0;
    const u = units.get(i.slug) ?? { qty: 0, amount: 0 };
    u.qty += i.qty; u.amount += i.qty * price; units.set(i.slug, u);
  }
  const top = [...units].sort((a, b) => b[1].qty - a[1].qty).slice(0, 5);
  const nameOf = (slug: string) => d.products.find((p) => p.slug === slug)?.name ?? slug;
  const out = d.products.filter((p) => !p.inStock);
  const avgRating = d.reviews.length ? (d.reviews.reduce((s, r) => s + r.rating, 0) / d.reviews.length).toFixed(1) : "—";
  // Last 14 days revenue, hand-drawn SVG.
  const series = Array.from({ length: 14 }, (_, i) => {
    const day = new Date(); day.setHours(0, 0, 0, 0); day.setDate(day.getDate() - (13 - i));
    const total = d.orders.filter((o) => o.status !== "cancelled" && new Date(o.createdAt).toDateString() === day.toDateString())
      .reduce((s, o) => s + Number(o.subtotal || 0), 0);
    return { day, total };
  });
  const max = Math.max(1, ...series.map((s) => s.total));
  const kpis = [
    ["Revenue", formatINR(revenue(orders)), "cancelled excluded"], ["Orders", String(orders.length), `${orders.filter((o) => o.status === "pending").length} pending`],
    ["Avg order", live.length ? formatINR(revenue(orders) / live.length) : "—", "per live order"], ["Customers", String(d.users.length), `${d.users.filter((u) => u.role === "admin").length} admins`],
    ["Reviews", String(d.reviews.length), `${avgRating} ★ average`], ["Products", String(d.products.length), out.length ? `${out.length} out of stock` : "all in stock"],
  ];
  return <>
    <div className="flex flex-wrap items-start justify-between gap-4">
      <H title="Overview" blurb="The whole empire at a glance — real orders, real rupees, no vanity numbers." />
      <div className="flex gap-1.5">{[[0, "All time"], [7, "7d"], [30, "30d"], [90, "90d"]].map(([n, l]) => (
        <button key={l} onClick={() => setDays(Number(n))} className={days === n ? gold : ghost}>{l}</button>))}</div>
    </div>
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
      {kpis.map(([l, v, s]) => <div key={l} className={card}>
        <p className="text-[10px] font-bold uppercase tracking-[0.25em] text-emerald-100/50">{l}</p>
        <p className="mt-2 font-display text-4xl font-black text-white">{v}</p><p className="mt-1 text-xs text-amber-200/80">{s}</p></div>)}
    </div>
    <div className={`${card} mt-4`}>
      <h2 className="mb-4 font-display text-lg font-bold text-white">Revenue · last 14 days</h2>
      <svg viewBox="0 0 700 180" className="w-full" role="img" aria-label="Daily revenue chart">
        {series.map((s, i) => { const h = Math.max(3, (s.total / max) * 130); return (
          <g key={i}><title>{formatShortDate(s.day.toISOString())}: {formatINR(s.total)}</title>
          <rect x={i * 50 + 8} y={150 - h} width="30" height={h} rx="7" fill={s.total ? "#f5c451" : "rgba(255,255,255,.12)"} />
          <text x={i * 50 + 23} y="172" textAnchor="middle" fontSize="10" fill="rgba(209,250,229,.55)">{s.day.getDate()}</text></g>); })}
      </svg>
    </div>
    <div className="mt-4 grid gap-4 lg:grid-cols-3">
      <div className={card}><h2 className="mb-4 font-display font-bold text-white">Orders by status</h2>
        <Bars rows={STATUSES.map((s) => ({ label: ORDER_STATUS_LABELS[s], value: orders.filter((o) => o.status === s).length }))} /></div>
      <div className={card}><h2 className="mb-4 font-display font-bold text-white">Payment</h2>
        <Bars rows={["cod", "card"].map((m) => { const list = live.filter((o) => payOf(o) === m);
          return { label: m === "cod" ? "Cash on Delivery" : "Card", value: revenue(list), note: `${list.length} · ${formatINR(revenue(list))}` }; })} />
        <h2 className="mb-3 mt-6 font-display font-bold text-white">Stock alerts</h2>
        {out.length ? out.map((p) => <p key={p.slug} className="text-sm text-red-300">● {p.name} — out of stock</p>)
          : <p className="text-sm text-emerald-100/60">Everything is in stock. (Stock is in/out only — no unit counts in the database.)</p>}</div>
      <div className={card}><h2 className="mb-4 font-display font-bold text-white">Top products</h2>
        {top.length ? <Bars rows={top.map(([slug, u]) => ({ label: nameOf(slug), value: u.qty, note: `${u.qty} sold · ${formatINR(u.amount)}` }))} />
          : <p className="text-sm text-emerald-100/60">No sales in this range yet.</p>}</div>
    </div>
    <div className={`${card} mt-4`}>
      <div className="mb-3 flex items-center justify-between"><h2 className="font-display font-bold text-white">Recent orders</h2>
      <button className={ghost} onClick={() => go("orders")}>All orders →</button></div>
      {d.orders.slice(0, 6).map((o) => <div key={o.id} className="flex flex-wrap items-center gap-3 border-t border-white/8 py-3 text-sm">
        <span className="font-mono text-xs text-amber-200">{o.id}</span><span className="text-emerald-100/80">{o.customer?.name || "—"}</span>
        <span className="text-emerald-100/45">{formatShortDate(o.createdAt)}</span>
        <span className="ml-auto rounded-full bg-white/8 px-3 py-1 text-xs">{ORDER_STATUS_LABELS[o.status]}</span>
        <span className="font-bold text-white">{formatINR(o.subtotal)}</span></div>)}
      {!d.orders.length && <p className="text-sm text-emerald-100/60">No orders yet — the first one will land here.</p>}
    </div>
  </>;
}

function Orders({ d, act }: { d: Data; act: Act }) {
  const [q, setQ] = useState(""); const [status, setStatus] = useState("all"); const [open, setOpen] = useState("");
  const list = d.orders.filter((o) => (status === "all" || o.status === status) &&
    `${o.id} ${o.customer?.name} ${o.customer?.email} ${o.customer?.phone} ${o.customer?.city}`.toLowerCase().includes(q.toLowerCase()));
  return <>
    <H title="Orders" blurb="Search, inspect, approve, ship. Status and delivery date write straight to the database." />
    <div className="mb-4 flex flex-wrap gap-2">
      <input className={`${input} max-w-sm`} placeholder="Search id, name, email, phone, city…" value={q} onChange={(e) => setQ(e.target.value)} />
      {["all", ...STATUSES].map((s) => <button key={s} onClick={() => setStatus(s)} className={status === s ? gold : ghost}>
        {s === "all" ? `All (${d.orders.length})` : ORDER_STATUS_LABELS[s as OrderStatus]}</button>)}
    </div>
    <div className="space-y-3">{list.map((o) => (
      <div key={o.id} className={card}>
        <button className="flex w-full flex-wrap items-center gap-3 text-left" onClick={() => setOpen(open === o.id ? "" : o.id)}>
          <span className="font-mono text-xs text-amber-200">{o.id}</span>
          <span className="font-semibold text-white">{o.customer?.name || "Customer"}</span>
          <span className="text-xs text-emerald-100/50">{formatShortDate(o.createdAt)} · {payOf(o).toUpperCase()} · {(o.items ?? []).reduce((s, i) => s + i.qty, 0)} items</span>
          <span className="ml-auto rounded-full bg-amber-300/15 px-3 py-1 text-xs font-bold text-amber-200">{ORDER_STATUS_LABELS[o.status]}</span>
          <span className="font-display text-lg font-black text-white">{formatINR(o.subtotal)}</span>
        </button>
        {open === o.id && <div className="mt-4 grid gap-5 border-t border-white/10 pt-4 text-sm md:grid-cols-3">
          <div><p className="mb-2 text-[10px] uppercase tracking-widest text-emerald-100/45">Items</p>
            {(o.items ?? []).map((i) => { const p = d.products.find((x) => x.slug === i.slug); return (
              <p key={i.slug} className="py-1 text-emerald-100/85">{i.qty} × {p?.name ?? i.slug}{p ? <span className="text-emerald-100/45"> · {formatINR(p.price * i.qty)}</span> : ""}</p>); })}
            <p className="mt-2 font-bold text-amber-200">Total {formatINR(o.subtotal)} · {payOf(o) === "cod" ? "Cash on Delivery" : "Card"}</p></div>
          <div className="text-emerald-100/80"><p className="mb-2 text-[10px] uppercase tracking-widest text-emerald-100/45">Customer</p>
            <p className="font-semibold text-white">{o.customer?.name}</p><p>{o.customer?.email}</p><p>{o.customer?.phone}</p>
            <p className="mt-1">{o.customer?.address}, {o.customer?.city}, {o.customer?.state} {o.customer?.pincode}</p>
            {o.userId && <p className="mt-1 text-xs text-emerald-100/45">Account {o.userId}</p>}</div>
          <div><p className="mb-2 text-[10px] uppercase tracking-widest text-emerald-100/45">Fulfilment</p>
            <select className={input} value={o.status} onChange={(e) => act(() => post("/api/admin", { action: "order:status", id: o.id, status: e.target.value }), "Order status updated.")}>
              {STATUSES.map((s) => <option key={s} value={s} className="bg-emerald-950">{ORDER_STATUS_LABELS[s]}</option>)}</select>
            <label className="mt-3 block text-xs text-emerald-100/60">Delivery date (setting it marks In Transit)
              <input type="date" className={`${input} mt-1`} defaultValue={o.deliveryDate?.slice(0, 10) ?? ""}
                onChange={(e) => e.target.value && act(() => post("/api/admin", { action: "order:delivery-date", id: o.id, date: e.target.value }), "Delivery date set.")} /></label>
          </div>
        </div>}
      </div>))}
      {!list.length && <p className="text-emerald-100/60">No orders match.</p>}
    </div>
  </>;
}

const EMPTY = { slug: "", name: "", category: "decor" as Category, price: "", shortDescription: "", description: "", image: "", impact: "", inStock: true, featured: false, related: "" };

function Products({ d, act }: { d: Data; act: Act }) {
  const [form, setForm] = useState<typeof EMPTY | null>(null);
  const [editing, setEditing] = useState("");
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof EMPTY, v: string | boolean) => setForm((f) => f && { ...f, [k]: v });
  const edit = (p?: Product) => { setEditing(p?.slug ?? ""); setForm(p ? {
    slug: p.slug, name: p.name, category: p.category, price: String(p.price), shortDescription: p.shortDescription ?? "",
    description: p.description ?? "", image: p.image ?? "", impact: p.impact ?? "", inStock: p.inStock,
    featured: Boolean(p.featured), related: (p.related ?? []).join(", ") } : { ...EMPTY }); };
  const upload = async (file?: File) => {
    if (!file || !form) return;
    const fd = new FormData(); fd.append("file", file); fd.append("slug", form.slug);
    const { res, data } = await api("/api/admin/upload-image", { method: "POST", body: fd });
    if (res.ok && data.url) set("image", String(data.url)); else alert(data.error || "Upload failed — slug is required first.");
  };
  const save = async () => {
    if (!form) return; setBusy(true);
    const ok = await act(() => post("/api/admin", { action: "product:upsert", product: {
      ...form, price: Number(form.price), related: form.related.split(",").map((s) => s.trim()).filter(Boolean) } }), "Product saved.");
    setBusy(false); if (ok) setForm(null);
  };
  return <>
    <div className="flex flex-wrap items-start justify-between gap-3">
      <H title="Products" blurb="Full catalogue control — price, stock, image, category, story. Validated server-side." />
      <button className={gold} onClick={() => edit()}>+ New product</button></div>
    {form && <div className={`${card} mb-5 border-amber-300/30`}>
      <h2 className="mb-4 font-display text-lg font-bold text-white">{editing ? `Edit ${editing}` : "New product"}</h2>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <label className="text-xs text-emerald-100/60">Slug<input className={`${input} mt-1`} disabled={Boolean(editing)} value={form.slug} onChange={(e) => set("slug", e.target.value)} placeholder="chai-coaster" /></label>
        <label className="text-xs text-emerald-100/60">Name<input className={`${input} mt-1`} value={form.name} onChange={(e) => set("name", e.target.value)} /></label>
        <label className="text-xs text-emerald-100/60">Category<select className={`${input} mt-1`} value={form.category} onChange={(e) => set("category", e.target.value)}>
          {categories.map((c) => <option key={c} value={c} className="bg-emerald-950">{categoryLabels[c]}</option>)}</select></label>
        <label className="text-xs text-emerald-100/60">Price (₹)<input type="number" min="1" className={`${input} mt-1`} value={form.price} onChange={(e) => set("price", e.target.value)} /></label>
        <label className="text-xs text-emerald-100/60">Impact line<input className={`${input} mt-1`} value={form.impact} onChange={(e) => set("impact", e.target.value)} /></label>
        <label className="text-xs text-emerald-100/60">Related slugs (comma separated)<input className={`${input} mt-1`} value={form.related} onChange={(e) => set("related", e.target.value)} /></label>
        <label className="text-xs text-emerald-100/60 sm:col-span-2">Image path / uploaded URL<input className={`${input} mt-1`} value={form.image} onChange={(e) => set("image", e.target.value)} placeholder="/products/…" /></label>
        <label className="text-xs text-emerald-100/60">Or upload<input type="file" accept="image/png,image/jpeg,image/webp" className={`${input} mt-1`} onChange={(e) => upload(e.target.files?.[0])} /></label>
        <label className="text-xs text-emerald-100/60 sm:col-span-2 lg:col-span-3">Short description<input className={`${input} mt-1`} value={form.shortDescription} onChange={(e) => set("shortDescription", e.target.value)} /></label>
        <label className="text-xs text-emerald-100/60 sm:col-span-2 lg:col-span-3">Description<textarea rows={4} className={`${input} mt-1`} value={form.description} onChange={(e) => set("description", e.target.value)} /></label>
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-5 text-sm">
        <label className="flex gap-2"><input type="checkbox" checked={form.inStock} onChange={(e) => set("inStock", e.target.checked)} /> In stock</label>
        <label className="flex gap-2"><input type="checkbox" checked={form.featured} onChange={(e) => set("featured", e.target.checked)} /> Featured</label>
        <span className="ml-auto flex gap-2"><button className={ghost} onClick={() => setForm(null)}>Cancel</button>
        <button className={gold} disabled={busy} onClick={save}>{busy ? "Saving…" : "Save product"}</button></span>
      </div></div>}
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{d.products.map((p) => (
      <div key={p.slug} className={`${card} overflow-hidden !p-0`}>
        <div className="relative h-40 bg-black/40">{p.image && <Image src={p.image} alt={p.name} fill className="object-cover" sizes="400px" />}
          <span className={`absolute left-3 top-3 rounded-full px-3 py-1 text-[10px] font-black ${p.inStock ? "bg-emerald-400 text-emerald-950" : "bg-red-400 text-red-950"}`}>{p.inStock ? "IN STOCK" : "OUT"}</span></div>
        <div className="p-4"><div className="flex items-start justify-between gap-2">
          <div><p className="font-display font-bold text-white">{p.name}</p>
          <p className="text-xs text-emerald-100/50">{categoryLabels[p.category] ?? p.category} · {p.slug}{p.featured ? " · ★ featured" : ""}</p></div>
          <p className="font-display text-xl font-black text-amber-300">{formatINR(p.price)}</p></div>
          <div className="mt-4 flex flex-wrap gap-2">
            <button className={ghost} onClick={() => edit(p)}>Edit</button>
            <button className={ghost} onClick={() => act(() => post("/api/admin", { action: "product:toggle-stock", slug: p.slug, inStock: !p.inStock }), "Stock updated.")}>{p.inStock ? "Mark out" : "Mark in stock"}</button>
            <button className={`${ghost} !text-red-300`} onClick={() => confirm(`Delete ${p.name} permanently?`) && act(() => post("/api/admin", { action: "product:delete", slug: p.slug }), "Product deleted.")}>Delete</button>
          </div></div>
      </div>))}</div>
  </>;
}

function Users({ d, act }: { d: Data; act: Act }) {
  const [q, setQ] = useState("");
  const list = d.users.filter((u) => `${u.name} ${u.email} ${u.userId} ${u.city}`.toLowerCase().includes(q.toLowerCase()));
  return <>
    <H title="Users" blurb="Roles are enforced in the database. You cannot demote yourself or the last admin; only Google-linked accounts can become admins. Password hashes never leave the server." />
    <input className={`${input} mb-4 max-w-sm`} placeholder="Search users…" value={q} onChange={(e) => setQ(e.target.value)} />
    <div className="space-y-3">{list.map((u) => { const mine = d.orders.filter((o) => o.userId === u.userId); return (
      <div key={u.userId} className={`${card} flex flex-wrap items-center gap-4`}>
        <span className="flex h-11 w-11 items-center justify-center rounded-full bg-gradient-to-br from-amber-300 to-emerald-500 font-display font-black text-emerald-950">{(u.name || u.email || "?")[0]?.toUpperCase()}</span>
        <div className="min-w-0"><p className="font-semibold text-white">{u.name || u.userId} {d.me === u.userId && <span className="text-xs text-amber-300">(you)</span>}</p>
          <p className="truncate text-xs text-emerald-100/55">{u.email} · {u.userId} · {u.googleLinked ? "Google" : "password account"} · joined {formatShortDate(u.createdAt)}</p>
          <p className="text-xs text-emerald-100/45">{[u.phone, u.city, u.state, u.pincode].filter(Boolean).join(" · ") || "No address saved"} · {mine.length} orders · {formatINR(revenue(mine))}</p></div>
        <span className={`ml-auto rounded-full px-3 py-1 text-xs font-black ${u.role === "admin" ? "bg-amber-300 text-emerald-950" : "bg-white/10 text-emerald-100/70"}`}>{u.role.toUpperCase()}</span>
        {u.role === "admin"
          ? <button className={ghost} disabled={d.me === u.userId} onClick={() => confirm(`Demote ${u.email}?`) && act(() => post("/api/admin/panel", { action: "user:role", userId: u.userId, role: "customer" }), "Admin demoted.")}>Demote</button>
          : <button className={ghost} disabled={!u.googleLinked} title={u.googleLinked ? "" : "Google-linked accounts only"} onClick={() => confirm(`Make ${u.email} an admin?`) && act(() => post("/api/admin/panel", { action: "user:role", userId: u.userId, role: "admin" }), "Admin promoted.")}>Make admin</button>}
      </div>); })}{!list.length && <p className="text-emerald-100/60">No users match.</p>}</div>
  </>;
}

function Reviews({ d, act }: { d: Data; act: Act }) {
  return <>
    <H title="Reviews" blurb="New reviews publish immediately; hide anything off-brand here, or delete it for good." />
    <div className="grid gap-4 md:grid-cols-2">{d.reviews.map((r) => (
      <div key={r.id} className={`${card} ${r.approved ? "" : "opacity-60"}`}>
        <p className="text-amber-300">{"★".repeat(r.rating)}<span className="text-white/20">{"★".repeat(5 - r.rating)}</span>
          <span className="ml-2 text-xs text-emerald-100/50">{r.productSlug ?? "Store review"} · {formatShortDate(r.createdAt)} · {r.approved ? "live" : "hidden"}</span></p>
        <p className="mt-2 text-sm leading-relaxed text-emerald-50/90">“{r.body}”</p>
        <p className="mt-2 text-xs text-emerald-100/50">— {r.name}</p>
        <div className="mt-4 flex gap-2">
          <button className={ghost} onClick={() => act(() => post("/api/admin/panel", { action: "review:approve", id: r.id, approved: !r.approved }), r.approved ? "Review hidden." : "Review approved.")}>{r.approved ? "Hide" : "Approve"}</button>
          <button className={`${ghost} !text-red-300`} onClick={() => confirm("Delete this review?") && act(() => post("/api/admin/panel", { action: "review:delete", id: r.id }), "Review deleted.")}>Delete</button>
        </div></div>))}
      {!d.reviews.length && <p className="text-emerald-100/60">No reviews yet.</p>}</div>
  </>;
}

function Contacts({ d, act }: { d: Data; act: Act }) {
  const [draft, setDraft] = useState<Record<string, string>>({});
  return <>
    <H title="Inbox" blurb="Contact-form messages. Replies are stored on the message, not emailed — use the email link to mail the customer directly." />
    <div className="space-y-3">{d.contacts.map((c) => (
      <div key={c.id} className={card}>
        <div className="flex flex-wrap items-center gap-3"><p className="font-semibold text-white">{c.name || "Visitor"}</p>
          <a className="text-xs text-amber-200 underline" href={`mailto:${c.email}`}>{c.email}</a>
          <span className="text-xs text-emerald-100/45">{formatShortDate(c.createdAt)}</span>
          <span className={`ml-auto rounded-full px-3 py-1 text-[10px] font-black ${c.reply ? "bg-emerald-400/20 text-emerald-200" : "bg-amber-300 text-emerald-950"}`}>{c.reply ? "REPLIED" : "NEW"}</span></div>
        <p className="mt-3 whitespace-pre-wrap text-sm text-emerald-50/90">{c.message}</p>
        {c.reply && <p className="mt-3 rounded-2xl bg-black/25 p-3 text-sm text-emerald-100/75"><span className="text-amber-200">Your reply: </span>{c.reply}</p>}
        <div className="mt-3 flex gap-2">
          <input className={input} placeholder={c.reply ? "Replace reply…" : "Write a reply…"} value={draft[c.id] ?? ""} onChange={(e) => setDraft({ ...draft, [c.id]: e.target.value })} />
          <button className={gold} disabled={!draft[c.id]?.trim()} onClick={() => act(() => post("/api/admin", { action: "contact:reply", id: c.id, reply: draft[c.id] }), "Reply saved.")}>Reply</button>
          <button className={`${ghost} !text-red-300`} onClick={() => confirm("Delete this message?") && act(() => post("/api/admin/panel", { action: "contact:delete", id: c.id }), "Message deleted.")}>Delete</button>
        </div></div>))}
      {!d.contacts.length && <p className="text-emerald-100/60">Inbox zero.</p>}</div>
  </>;
}

function ContentEditor({ content, act, groups, title, blurb }: {
  content: SiteContent; act: Act; groups: string[]; title: string; blurb: string;
}) {
  const [v, setV] = useState<SiteContent>(content);
  const [busy, setBusy] = useState(false);
  const fields = CONTENT_FIELDS.filter((f) => groups.includes(f.group));
  const dirty = fields.filter((f) => v[f.key] !== content[f.key]);
  const save = async () => {
    setBusy(true);
    await act(() => post("/api/admin/panel", { action: "content:save",
      values: Object.fromEntries(dirty.map((f) => [f.key, v[f.key]])) }), "Live on the site (public pages refresh within ~30s).");
    setBusy(false);
  };
  return <>
    <div className="flex flex-wrap items-start justify-between gap-3"><H title={title} blurb={blurb} />
      <button className={gold} disabled={!dirty.length || busy} onClick={save}>{busy ? "Publishing…" : dirty.length ? `Publish ${dirty.length} change${dirty.length > 1 ? "s" : ""}` : "No changes"}</button></div>
    {groups.map((g) => (
      <div key={g} className={`${card} mb-4`}>
        <h2 className="mb-4 font-display text-lg font-bold text-amber-200">{g}</h2>
        <div className="grid gap-4 md:grid-cols-2">{fields.filter((f) => f.group === g).map((f) => (
          <label key={f.key} className={`text-xs font-semibold text-emerald-100/65 ${f.long ? "md:col-span-2" : ""}`}>{f.label}
            {f.long
              ? <textarea rows={f.key === "about_body" ? 8 : 3} className={`${input} mt-1.5 font-normal`} value={v[f.key]} onChange={(e) => setV({ ...v, [f.key]: e.target.value })} />
              : <input className={`${input} mt-1.5 font-normal`} value={v[f.key]} onChange={(e) => setV({ ...v, [f.key]: e.target.value })} />}
          </label>))}</div>
      </div>))}
  </>;
}

function Settings({ d, act }: { d: Data; act: Act }) {
  const cod = d.content!.cod_enabled === "true";
  return <>
    <div className={`${card} mb-4 flex flex-wrap items-center gap-4 border-amber-300/30`}>
      <div><h2 className="font-display text-lg font-bold text-white">Cash on Delivery</h2>
        <p className="text-sm text-emerald-100/60">Currently <b className={cod ? "text-emerald-300" : "text-red-300"}>{cod ? "ON" : "OFF"}</b> — enforced in checkout UI and on the server.</p></div>
      <button className={`${gold} ml-auto`} onClick={() => act(() => post("/api/admin/panel",
        { action: "content:save", values: { cod_enabled: cod ? "false" : "true" } }), `COD turned ${cod ? "off" : "on"}.`)}>
        Turn {cod ? "off" : "on"}</button>
    </div>
    <ContentEditor content={d.content!} act={act} groups={["Settings"]} title="Store settings"
      blurb="Store name, contact email and Instagram feed the footer, hero and help page. Page titles/SEO and product data stay in code/catalogue." />
    <div className={card}><h2 className="font-display font-bold text-white">Honest limits</h2>
      <p className="mt-2 text-sm leading-relaxed text-emerald-100/65">
        Still in code (ask Muse to change): navigation, home sections below the hero, stats, the 7 process steps,
        guides/journal, legal pages, SEO titles, shipping rules, and the card-payment flow.
        Stock is in/out only. Contact replies are stored, not emailed.</p></div>
  </>;
}
