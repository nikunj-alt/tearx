"use client";

/**
 * TeaRX admin panel — analytics, orders, products, users, reviews,
 * contacts, editable site content and store settings in one premium
 * dark-green/gold dashboard. The UI is only a view: every read and write
 * goes through server routes guarded by the database admin role
 * (adminGuard), so a guest or customer gets 401/403 whatever they render.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import Image from "next/image";
import { LayoutGrid, ShoppingBag, Package, Users as UsersIcon, Star, Inbox, FileText, Settings as SettingsIcon, Search, Bell, Plus } from "lucide-react";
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

const TABS = [
  { id: "overview", label: "Overview", icon: LayoutGrid, group: "Store" }, { id: "orders", label: "Orders", icon: ShoppingBag, group: "Store" },
  { id: "products", label: "Products", icon: Package, group: "Store" }, { id: "users", label: "Users", icon: UsersIcon, group: "Store" },
  { id: "reviews", label: "Reviews", icon: Star, group: "Engage" }, { id: "contacts", label: "Inbox", icon: Inbox, group: "Engage" },
  { id: "content", label: "Site Content", icon: FileText, group: "Website" }, { id: "settings", label: "Settings", icon: SettingsIcon, group: "Website" },
] as const;
const STATUSES = Object.keys(ORDER_STATUS_LABELS) as OrderStatus[];
const card = "rounded-xl border border-[var(--a-border)] bg-[var(--a-card)] p-5";
const input = "min-h-11 w-full rounded-lg border border-[var(--a-border)] bg-[var(--a-card)] px-3.5 py-2.5 text-sm text-[var(--a-text)] outline-none placeholder:text-[var(--a-muted)] focus:border-[#176B52]";
const gold = "inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-lg bg-[#0B3D2E] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[#176B52] disabled:cursor-not-allowed disabled:opacity-50";
const ghost = "inline-flex min-h-11 cursor-pointer items-center justify-center rounded-lg border border-[var(--a-border)] bg-[var(--a-card)] px-4 py-2 text-xs font-semibold text-[var(--a-text)] transition hover:bg-[var(--a-soft)] disabled:cursor-not-allowed disabled:opacity-40";

async function api(path: string, init?: RequestInit) {
  const res = await fetch(path, { ...init, headers: init?.body instanceof FormData ? undefined : { "Content-Type": "application/json" } });
  return { res, data: (await res.json().catch(() => ({}))) as Record<string, unknown> & { error?: string; ok?: boolean } };
}
const post = (path: string, body: unknown) => api(path, { method: "POST", body: JSON.stringify(body) });

export default function AdminPage() {
  const { user, signIn, signOut } = useAuth();
  const [authed, setAuthed] = useState<boolean | null>(null);
  useEffect(() => { api("/api/admin/auth").then(({ data }) => setAuthed(Boolean(data.authed))).catch(() => setAuthed(false)); }, []);
  if (authed === null) return <Shell><p className="p-16 text-center text-[var(--a-muted)]">Loading the TeaRX control room…</p></Shell>;
  if (!authed) return (
    <Shell><div className="mx-auto max-w-md px-4 py-20 text-center">
      <BrandLogo className="mx-auto h-20 w-20 ring-2 ring-[#D6D3D1]" sizes="80px" />
      <h1 className="mt-6 font-sans text-3xl font-bold text-[var(--a-text)]">TeaRX <span className="text-[var(--a-accent)]">Admin</span></h1>
      <p className="mt-3 text-sm leading-relaxed text-[var(--a-muted)]">
        {user ? "This account is not an admin. Admin access is granted by database role, not a shared password." : "Sign in with an admin Google account to run the store."}
      </p>
      {!user && <button className={`${gold} mt-6`} onClick={() => signIn("/admin")}>Sign in with Google</button>}
    </div></Shell>
  );
  return <Dashboard onLogout={async () => { await signOut(); setAuthed(false); }} />;
}

type ThemeChoice = "light" | "system" | "dark";
const ThemeCtx = createContext<{ choice: ThemeChoice; setChoice: (t: ThemeChoice) => void }>({ choice: "system", setChoice: () => {} });
function Shell({ children }: { children: React.ReactNode }) {
  const [choice, setChoiceState] = useState<ThemeChoice>("system");
  const [systemDark, setSystemDark] = useState(false);
  useEffect(() => {
    const saved = localStorage.getItem("tearx_admin_theme");
    if (saved === "light" || saved === "dark" || saved === "system") Promise.resolve().then(() => setChoiceState(saved));
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const update = () => setSystemDark(mq.matches); Promise.resolve().then(update);
    mq.addEventListener("change", update); return () => mq.removeEventListener("change", update);
  }, []);
  const setChoice = (t: ThemeChoice) => { setChoiceState(t); localStorage.setItem("tearx_admin_theme", t); };
  const dark = choice === "dark" || (choice === "system" && systemDark);
  return <ThemeCtx.Provider value={{ choice, setChoice }}><div data-admin-theme={dark ? "dark" : "light"} className="admin-shell min-h-screen bg-[var(--a-bg)] font-sans text-[var(--a-text)] tabular-nums">{children}</div></ThemeCtx.Provider>;
}
function ThemeToggle() {
  const { choice, setChoice } = useContext(ThemeCtx);
  return <div className="flex rounded-lg border border-[var(--a-border)] bg-[var(--a-soft)] p-1" role="group" aria-label="Colour theme">
    {(["light", "system", "dark"] as ThemeChoice[]).map((t) => <button key={t} aria-pressed={choice === t} onClick={() => setChoice(t)}
      className={`min-h-9 cursor-pointer rounded-md px-3 text-xs font-semibold capitalize transition ${choice === t ? "bg-[#1C1917] text-white" : "text-[var(--a-muted)] hover:text-[var(--a-text)]"}`}>{t}</button>)}
  </div>;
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
    <Shell><div className="flex min-h-screen flex-col lg:flex-row">
      <aside className="shrink-0 bg-[#0B3D2E] p-4 text-white lg:sticky lg:top-0 lg:flex lg:h-screen lg:w-[244px] lg:flex-col">
        <div className="flex items-center gap-3">
          <BrandLogo className="h-12 w-12 ring-2 ring-[#D6D3D1]" sizes="48px" />
          <div><p className="text-lg font-bold text-white">TeaRX</p>
          <p className="text-xs text-emerald-100/70">Admin</p></div>
        </div>
        <nav aria-label="Admin" className="mt-6 flex gap-1 overflow-x-auto pb-1 lg:flex-col lg:overflow-visible">
          {["Store", "Engage", "Website"].map((group) => <div key={group} className="contents lg:block">
            <p className="mb-1 mt-4 hidden px-3 text-[11px] font-semibold uppercase tracking-widest text-emerald-100/50 lg:block">{group}</p>
            {TABS.filter((t) => t.group === group).map((t) => { const Icon = t.icon; return (
              <button key={t.id} onClick={() => setTab(t.id)} aria-current={tab === t.id ? "page" : undefined}
                className={`relative flex min-h-11 w-full shrink-0 cursor-pointer items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm transition ${tab === t.id ? "bg-white/10 font-semibold text-white before:absolute before:left-0 before:h-5 before:w-0.5 before:bg-[#D9A441]" : "text-emerald-50/75 hover:bg-white/5 hover:text-white"}`}>
                <Icon size={17} aria-hidden />{t.label}
                {t.id === "orders" && pending > 0 && <Badge n={pending} />}
                {t.id === "contacts" && unread > 0 && <Badge n={unread} />}
              </button>); })}
          </div>)}
        </nav>
        <div className="mt-auto hidden rounded-xl border border-white/15 bg-white/5 p-4 lg:block">
          <p className="text-xs font-semibold text-emerald-100/70">● Store is live · Lifetime revenue</p>
          <p className="mt-1 text-2xl font-bold text-white">{formatINR(revenue(d.orders))}</p>
          <p className="text-xs text-emerald-100/60">{d.orders.length} orders · tearx.vercel.app</p>
        </div>
        <button onClick={onLogout} className="mt-4 min-h-11 cursor-pointer rounded-lg border border-white/20 px-4 text-xs font-semibold text-white hover:bg-white/10">Sign out</button>
      </aside>
      <div className="min-w-0 flex-1">
        <div className="sticky top-0 z-20 flex min-h-16 flex-wrap items-center gap-3 border-b border-[var(--a-border)] bg-[var(--a-card)] px-4 py-2 sm:px-8">
          <p className="text-sm text-[var(--a-muted)]">TeaRX <span aria-hidden>/</span> <b className="text-[var(--a-text)]">{TABS.find((t) => t.id === tab)?.label}</b></p>
          <button onClick={() => setTab("orders")} className="hidden min-h-11 min-w-56 cursor-pointer items-center gap-2 rounded-lg border border-[var(--a-border)] px-3 text-sm text-[var(--a-muted)] md:flex"><Search size={16} aria-hidden /> Search orders, products…</button>
          <span className="ml-auto flex items-center gap-3"><ThemeToggle /><span className="relative" aria-label={`${pending + unread} items need attention`}><Bell size={18} />{(pending + unread) > 0 && <i className="absolute -right-1 -top-1 h-2 w-2 rounded-full bg-[#A16207]" />}</span></span>
        </div>
      <main className="mx-auto max-w-[1280px] p-4 sm:p-8">
        {msg && <button onClick={() => setMsg("")} className="mb-5 block w-full rounded-lg border border-[var(--a-border)] bg-[var(--a-soft)] px-4 py-3 text-left text-sm text-[var(--a-text)]">{msg} <span className="float-right opacity-60">✕</span></button>}
        {loading ? <p className="p-10 text-[var(--a-muted)]">Loading store data…</p> : <>
          {tab === "overview" && <Overview d={d} go={setTab} />}
          {tab === "orders" && <Orders d={d} act={act} />}
          {tab === "products" && <Products d={d} act={act} />}
          {tab === "users" && <Users d={d} act={act} />}
          {tab === "reviews" && <Reviews d={d} act={act} />}
          {tab === "contacts" && <Contacts d={d} act={act} />}
          {tab === "content" && d.content && <ContentEditor key={Object.values(d.content).join("|")} content={d.content} act={act} groups={["Home hero", "About", "Process", "Help", "Footer"]} title="Site content" blurb="Edit the live site's words. Blank-safe: anything unset falls back to the shipped text." />}
          {tab === "settings" && d.content && <Settings key={Object.values(d.content).join("|")} d={d} act={act} />}
        </>}
      </main></div>
    </div></Shell>
  );
}

type Act = (run: () => Promise<{ res: Response; data: { error?: string } }>, done?: string) => Promise<boolean>;
const Badge = ({ n }: { n: number }) => <span className="ml-auto rounded-full bg-[#A16207] px-2 py-0.5 text-[10px] font-black text-white">{n}</span>;
const H = ({ title, blurb }: { title: string; blurb?: string }) => (
  <header className="mb-6"><h1 className="text-2xl font-bold tracking-tight text-[var(--a-text)]">{title}</h1>
  {blurb && <p className="mt-1.5 max-w-2xl text-sm text-[var(--a-muted)]">{blurb}</p>}</header>
);
/** Revenue excludes cancelled orders. */
const revenue = (orders: Order[]) => orders.filter((o) => o.status !== "cancelled").reduce((s, o) => s + Number(o.subtotal || 0), 0);
const payOf = (o: Order) => o.paymentMethod ?? (o.customer as { paymentMethod?: string })?.paymentMethod ?? "card";

function Bars({ rows }: { rows: Array<{ label: string; value: number; note?: string }> }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return <div className="space-y-3">{rows.map((r) => (
    <div key={r.label}><div className="mb-1 flex justify-between text-xs"><span className="text-[var(--a-muted)]">{r.label}</span><span className="font-bold text-[var(--a-accent)]">{r.note ?? r.value}</span></div>
    <div className="h-2.5 overflow-hidden rounded-full bg-[var(--a-soft)]"><div className="h-full rounded-full bg-[#176B52] transition-all" style={{ width: `${(r.value / max) * 100}%` }} /></div></div>
  ))}</div>;
}

function Overview({ d, go }: { d: Data; go: (t: Tab) => void }) {
  const [days, setDays] = useState(0); // 0 = all time
  const [now] = useState(() => Date.now());
  const [filter, setFilter] = useState("all"); const [selectedId, setSelectedId] = useState(""); const [q, setQ] = useState("");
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
  const pendingCount = orders.filter((o) => o.status === "pending").length;
  const kpis = [
    ["Revenue", formatINR(revenue(orders)), "cancelled excluded"], ["Orders", String(orders.length), `${pendingCount} pending`],
    ["Avg. order", live.length ? formatINR(revenue(orders) / live.length) : "—", "per live order"],
    ["Pending orders", String(pendingCount), pendingCount ? "Action needed" : "All clear"],
  ];
  const shown = orders.filter((o) => (filter === "all" || (filter === "cod" ? payOf(o) === "cod" : o.status === filter)) && `${o.id} ${o.customer?.name ?? ""}`.toLowerCase().includes(q.toLowerCase())).slice(0, 6);
  const selected = shown.find((o) => o.id === selectedId) ?? shown[0];
  const points = series.map((x, i) => `${30 + i * 49},${150 - (x.total / max) * 120}`).join(" ");
  return <>
    <div className="flex flex-wrap items-start justify-between gap-4">
      <H title="Overview" blurb="Your store at a glance — real orders, real rupees." />
      <div className="flex flex-wrap gap-1.5"><button className={gold} onClick={() => go("products")}><Plus size={16} aria-hidden /> Add product</button>{[[0, "All time"], [7, "7d"], [30, "30d"], [90, "90d"]].map(([n, l]) => (
        <button key={l} onClick={() => setDays(Number(n))} className={days === n ? gold : ghost}>{l}</button>))}</div>
    </div>
    <div className={`${card} mb-4 flex flex-wrap items-center gap-2 !p-3`}>
      <label className="relative min-w-52 flex-1"><span className="sr-only">Filter orders</span><Search size={16} className="absolute left-3 top-3.5 text-[var(--a-muted)]" aria-hidden /><input className={`${input} pl-9`} placeholder="Filter orders…" value={q} onChange={(e) => setQ(e.target.value)} /></label>
      {["all", ...STATUSES, "cod"].map((f) => <button key={f} aria-pressed={filter === f} onClick={() => setFilter(f)} className={filter === f ? "min-h-11 cursor-pointer rounded-full bg-[#1C1917] px-4 text-xs font-semibold text-white" : `${ghost} !rounded-full`}>{f === "all" ? "All" : f === "cod" ? "COD" : ORDER_STATUS_LABELS[f as OrderStatus]}</button>)}
    </div>
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      {kpis.map(([l, v, s]) => <div key={l} className={card}>
        <p className="text-sm font-medium text-[var(--a-muted)]">{l}</p>
        <p className="mt-2 text-3xl font-bold tracking-tight text-[var(--a-text)]">{v}</p><p className="mt-1 text-xs text-[var(--a-muted)]">{s}</p></div>)}
    </div>
    <p className="mt-3 text-sm text-[var(--a-muted)]">{d.users.length} customers · {d.users.filter((u) => u.role === "admin").length} admins · {d.reviews.length} reviews ({avgRating} average) · {d.products.length} products{out.length ? ` · ${out.length} out of stock` : " · all in stock"}</p>
    <div className={`${card} mt-4`}>
      <h2 className="font-sans text-lg font-bold text-[var(--a-text)]">Revenue</h2><p className="mb-4 text-xs text-[var(--a-muted)]">Last 14 days</p>
      <svg viewBox="0 0 700 180" className="w-full" role="img" aria-label={`Daily revenue, last 14 days, total ${formatINR(series.reduce((a, x) => a + x.total, 0))}`}>
        {[30, 70, 110, 150].map((y) => <line key={y} x1="24" x2="680" y1={y} y2={y} stroke="var(--a-border)" strokeWidth="1" />)}
        <polyline points={points} fill="none" stroke="#176B52" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
        {series.map((x, i) => <g key={i}><title>{formatShortDate(x.day.toISOString())}: {formatINR(x.total)}</title>
          {i === 13 && <circle cx={30 + i * 49} cy={150 - (x.total / max) * 120} r="4" fill="var(--a-card)" stroke="#A16207" strokeWidth="2" />}
          {i % 3 === 0 && <text x={30 + i * 49} y="172" textAnchor="middle" fontSize="10" fill="var(--a-muted)">{formatShortDate(x.day.toISOString())}</text>}</g>)}
      </svg>
    </div>
    <div className="mt-4 grid gap-4 lg:grid-cols-3">
      <div className={card}><h2 className="mb-4 font-sans font-bold text-[var(--a-text)]">Orders by status</h2>
        <Bars rows={STATUSES.map((s) => ({ label: ORDER_STATUS_LABELS[s], value: orders.filter((o) => o.status === s).length }))} /></div>
      <div className={card}><h2 className="mb-4 font-sans font-bold text-[var(--a-text)]">Payment</h2>
        <Bars rows={["cod", "card"].map((m) => { const list = live.filter((o) => payOf(o) === m);
          return { label: m === "cod" ? "Cash on Delivery" : "Card", value: revenue(list), note: `${list.length} · ${formatINR(revenue(list))}` }; })} />
        <h2 className="mb-3 mt-6 font-sans font-bold text-[var(--a-text)]">Stock alerts</h2>
        {out.length ? out.map((p) => <p key={p.slug} className="text-sm text-[#DC2626]">● {p.name} — out of stock</p>)
          : <p className="text-sm text-[var(--a-muted)]">Everything is in stock. (Stock is in/out only — no unit counts in the database.)</p>}</div>
      <div className={card}><h2 className="mb-4 font-sans font-bold text-[var(--a-text)]">Top products</h2>
        {top.length ? <Bars rows={top.map(([slug, u]) => ({ label: nameOf(slug), value: u.qty, note: `${u.qty} sold · ${formatINR(u.amount)}` }))} />
          : <p className="text-sm text-[var(--a-muted)]">No sales in this range yet.</p>}</div>
    </div>
    <div className="mt-4 grid gap-4 xl:grid-cols-[1fr_300px]">
      <div className={`${card} overflow-x-auto`}>
        <div className="mb-3 flex items-center justify-between"><div><h2 className="font-bold">Orders</h2><p className="text-xs text-[var(--a-muted)]">{pendingCount} waiting · click a row for details</p></div>
        <button className={ghost} onClick={() => go("orders")}>View all orders</button></div>
        <table className="w-full min-w-[560px] text-left text-sm"><thead><tr className="border-y border-[var(--a-border)] text-[11px] uppercase tracking-wider text-[var(--a-muted)]"><th className="py-3">Order</th><th>Customer</th><th>Status</th><th>Payment</th><th className="text-right">Amount</th></tr></thead>
        <tbody>{shown.map((o) => <tr key={o.id} onClick={() => setSelectedId(o.id)} className={`cursor-pointer border-b border-[var(--a-border)] hover:bg-[var(--a-soft)] ${selected?.id === o.id ? "bg-[var(--a-soft)] shadow-[inset_2px_0_#A16207]" : ""}`}>
          <td className="py-3 pr-3"><b className="font-mono text-xs">{o.id}</b><br /><span className="text-xs text-[var(--a-muted)]">{formatShortDate(o.createdAt)}</span></td>
          <td>{o.customer?.name || "—"}</td><td><span className="rounded-full bg-[var(--a-soft)] px-2.5 py-1 text-xs font-semibold">● {ORDER_STATUS_LABELS[o.status]}</span></td>
          <td>{payOf(o) === "cod" ? "COD" : "Card"}</td><td className="text-right font-bold">{formatINR(o.subtotal)}</td></tr>)}</tbody></table>
        {!shown.length && <p className="py-4 text-sm text-[var(--a-muted)]">No orders match this filter.</p>}
      </div>
      <aside className={card} aria-label="Selected order details">
        {selected ? <><p className="font-mono text-sm font-bold">{selected.id}</p>
          <p className="mt-1 text-xs text-[var(--a-muted)]">{formatShortDate(selected.createdAt)} · {ORDER_STATUS_LABELS[selected.status]}</p>
          <dl className="mt-4 space-y-3 text-sm">
            {[["Customer", selected.customer?.name || "—"], ["Items", (selected.items ?? []).map((i) => `${nameOf(i.slug)} × ${i.qty}`).join(", ") || "—"],
              ["Payment", payOf(selected) === "cod" ? "Cash on delivery" : "Card"], ["City", [selected.customer?.city, selected.customer?.state].filter(Boolean).join(", ") || "—"]].map(([k, v]) =>
              <div key={k} className="flex justify-between gap-4 border-b border-[var(--a-border)] pb-3"><dt className="text-[var(--a-muted)]">{k}</dt><dd className="text-right font-semibold">{v}</dd></div>)}
          </dl>
          <p className="mt-4 flex justify-between"><span className="text-sm text-[var(--a-muted)]">Total</span><b className="text-lg">{formatINR(selected.subtotal)}</b></p>
          <button className={`${gold} mt-4 w-full`} onClick={() => go("orders")}>Manage order</button></>
        : <p className="text-sm text-[var(--a-muted)]">Select an order to see details.</p>}
      </aside>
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
          <span className="font-mono text-xs text-[var(--a-accent)]">{o.id}</span>
          <span className="font-semibold text-[var(--a-text)]">{o.customer?.name || "Customer"}</span>
          <span className="text-xs text-[var(--a-muted)]">{formatShortDate(o.createdAt)} · {payOf(o).toUpperCase()} · {(o.items ?? []).reduce((s, i) => s + i.qty, 0)} items</span>
          <span className="ml-auto rounded-full bg-[#FEF3C7] px-3 py-1 text-xs font-bold text-[var(--a-accent)]">{ORDER_STATUS_LABELS[o.status]}</span>
          <span className="font-sans text-lg font-black text-[var(--a-text)]">{formatINR(o.subtotal)}</span>
        </button>
        {open === o.id && <div className="mt-4 grid gap-5 border-t border-[var(--a-border)] pt-4 text-sm md:grid-cols-3">
          <div><p className="mb-2 text-[10px] uppercase tracking-widest text-[var(--a-muted)]">Items</p>
            {(o.items ?? []).map((i) => { const p = d.products.find((x) => x.slug === i.slug); return (
              <p key={i.slug} className="py-1 text-[var(--a-muted)]">{i.qty} × {p?.name ?? i.slug}{p ? <span className="text-[var(--a-muted)]"> · {formatINR(p.price * i.qty)}</span> : ""}</p>); })}
            <p className="mt-2 font-bold text-[var(--a-accent)]">Total {formatINR(o.subtotal)} · {payOf(o) === "cod" ? "Cash on Delivery" : "Card"}</p></div>
          <div className="text-[var(--a-muted)]"><p className="mb-2 text-[10px] uppercase tracking-widest text-[var(--a-muted)]">Customer</p>
            <p className="font-semibold text-[var(--a-text)]">{o.customer?.name}</p><p>{o.customer?.email}</p><p>{o.customer?.phone}</p>
            <p className="mt-1">{o.customer?.address}, {o.customer?.city}, {o.customer?.state} {o.customer?.pincode}</p>
            {o.userId && <p className="mt-1 text-xs text-[var(--a-muted)]">Account {o.userId}</p>}</div>
          <div><p className="mb-2 text-[10px] uppercase tracking-widest text-[var(--a-muted)]">Fulfilment</p>
            <select className={input} value={o.status} onChange={(e) => act(() => post("/api/admin", { action: "order:status", id: o.id, status: e.target.value }), "Order status updated.")}>
              {STATUSES.map((s) => <option key={s} value={s} >{ORDER_STATUS_LABELS[s]}</option>)}</select>
            <label className="mt-3 block text-xs text-[var(--a-muted)]">Delivery date (setting it marks In Transit)
              <input type="date" className={`${input} mt-1`} defaultValue={o.deliveryDate?.slice(0, 10) ?? ""}
                onChange={(e) => e.target.value && act(() => post("/api/admin", { action: "order:delivery-date", id: o.id, date: e.target.value }), "Delivery date set.")} /></label>
          </div>
        </div>}
      </div>))}
      {!list.length && <p className="text-[var(--a-muted)]">No orders match.</p>}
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
    {form && <div className={`${card} mb-5 border-[var(--a-border)]`}>
      <h2 className="mb-4 font-sans text-lg font-bold text-[var(--a-text)]">{editing ? `Edit ${editing}` : "New product"}</h2>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <label className="text-xs text-[var(--a-muted)]">Slug<input className={`${input} mt-1`} disabled={Boolean(editing)} value={form.slug} onChange={(e) => set("slug", e.target.value)} placeholder="chai-coaster" /></label>
        <label className="text-xs text-[var(--a-muted)]">Name<input className={`${input} mt-1`} value={form.name} onChange={(e) => set("name", e.target.value)} /></label>
        <label className="text-xs text-[var(--a-muted)]">Category<select className={`${input} mt-1`} value={form.category} onChange={(e) => set("category", e.target.value)}>
          {categories.map((c) => <option key={c} value={c} >{categoryLabels[c]}</option>)}</select></label>
        <label className="text-xs text-[var(--a-muted)]">Price (₹)<input type="number" min="1" className={`${input} mt-1`} value={form.price} onChange={(e) => set("price", e.target.value)} /></label>
        <label className="text-xs text-[var(--a-muted)]">Impact line<input className={`${input} mt-1`} value={form.impact} onChange={(e) => set("impact", e.target.value)} /></label>
        <label className="text-xs text-[var(--a-muted)]">Related slugs (comma separated)<input className={`${input} mt-1`} value={form.related} onChange={(e) => set("related", e.target.value)} /></label>
        <label className="text-xs text-[var(--a-muted)] sm:col-span-2">Image path / uploaded URL<input className={`${input} mt-1`} value={form.image} onChange={(e) => set("image", e.target.value)} placeholder="/products/…" /></label>
        <label className="text-xs text-[var(--a-muted)]">Or upload<input type="file" accept="image/png,image/jpeg,image/webp" className={`${input} mt-1`} onChange={(e) => upload(e.target.files?.[0])} /></label>
        <label className="text-xs text-[var(--a-muted)] sm:col-span-2 lg:col-span-3">Short description<input className={`${input} mt-1`} value={form.shortDescription} onChange={(e) => set("shortDescription", e.target.value)} /></label>
        <label className="text-xs text-[var(--a-muted)] sm:col-span-2 lg:col-span-3">Description<textarea rows={4} className={`${input} mt-1`} value={form.description} onChange={(e) => set("description", e.target.value)} /></label>
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-5 text-sm">
        <label className="flex gap-2"><input type="checkbox" checked={form.inStock} onChange={(e) => set("inStock", e.target.checked)} /> In stock</label>
        <label className="flex gap-2"><input type="checkbox" checked={form.featured} onChange={(e) => set("featured", e.target.checked)} /> Featured</label>
        <span className="ml-auto flex gap-2"><button className={ghost} onClick={() => setForm(null)}>Cancel</button>
        <button className={gold} disabled={busy} onClick={save}>{busy ? "Saving…" : "Save product"}</button></span>
      </div></div>}
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{d.products.map((p) => (
      <div key={p.slug} className={`${card} overflow-hidden !p-0`}>
        <div className="relative h-40 bg-[var(--a-soft)]">{p.image && <Image src={p.image} alt={p.name} fill className="object-cover" sizes="400px" />}
          <span className={`absolute left-3 top-3 rounded-full px-3 py-1 text-[10px] font-black ${p.inStock ? "bg-emerald-400 text-white" : "bg-red-400 text-red-950"}`}>{p.inStock ? "IN STOCK" : "OUT"}</span></div>
        <div className="p-4"><div className="flex items-start justify-between gap-2">
          <div><p className="font-sans font-bold text-[var(--a-text)]">{p.name}</p>
          <p className="text-xs text-[var(--a-muted)]">{categoryLabels[p.category] ?? p.category} · {p.slug}{p.featured ? " · ★ featured" : ""}</p></div>
          <p className="font-sans text-xl font-black text-[var(--a-accent)]">{formatINR(p.price)}</p></div>
          <div className="mt-4 flex flex-wrap gap-2">
            <button className={ghost} onClick={() => edit(p)}>Edit</button>
            <button className={ghost} onClick={() => act(() => post("/api/admin", { action: "product:toggle-stock", slug: p.slug, inStock: !p.inStock }), "Stock updated.")}>{p.inStock ? "Mark out" : "Mark in stock"}</button>
            <button className={`${ghost} !text-[#DC2626]`} onClick={() => confirm(`Delete ${p.name} permanently?`) && act(() => post("/api/admin", { action: "product:delete", slug: p.slug }), "Product deleted.")}>Delete</button>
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
        <span className="flex h-11 w-11 items-center justify-center rounded-full bg-[#DCE8DF] font-sans font-black text-white">{(u.name || u.email || "?")[0]?.toUpperCase()}</span>
        <div className="min-w-0"><p className="font-semibold text-[var(--a-text)]">{u.name || u.userId} {d.me === u.userId && <span className="text-xs text-[var(--a-accent)]">(you)</span>}</p>
          <p className="truncate text-xs text-[var(--a-muted)]">{u.email} · {u.userId} · {u.googleLinked ? "Google" : "password account"} · joined {formatShortDate(u.createdAt)}</p>
          <p className="text-xs text-[var(--a-muted)]">{[u.phone, u.city, u.state, u.pincode].filter(Boolean).join(" · ") || "No address saved"} · {mine.length} orders · {formatINR(revenue(mine))}</p></div>
        <span className={`ml-auto rounded-full px-3 py-1 text-xs font-black ${u.role === "admin" ? "bg-[#FEF3C7] text-[#92400E]" : "bg-[var(--a-soft)] text-[var(--a-muted)]"}`}>{u.role.toUpperCase()}</span>
        {u.role === "admin"
          ? <button className={ghost} disabled={d.me === u.userId} onClick={() => confirm(`Demote ${u.email}?`) && act(() => post("/api/admin/panel", { action: "user:role", userId: u.userId, role: "customer" }), "Admin demoted.")}>Demote</button>
          : <button className={ghost} disabled={!u.googleLinked} title={u.googleLinked ? "" : "Google-linked accounts only"} onClick={() => confirm(`Make ${u.email} an admin?`) && act(() => post("/api/admin/panel", { action: "user:role", userId: u.userId, role: "admin" }), "Admin promoted.")}>Make admin</button>}
      </div>); })}{!list.length && <p className="text-[var(--a-muted)]">No users match.</p>}</div>
  </>;
}

function Reviews({ d, act }: { d: Data; act: Act }) {
  return <>
    <H title="Reviews" blurb="New reviews publish immediately; hide anything off-brand here, or delete it for good." />
    <div className="grid gap-4 md:grid-cols-2">{d.reviews.map((r) => (
      <div key={r.id} className={`${card} ${r.approved ? "" : "opacity-60"}`}>
        <p className="text-[var(--a-accent)]">{"★".repeat(r.rating)}<span className="text-[var(--a-text)]/20">{"★".repeat(5 - r.rating)}</span>
          <span className="ml-2 text-xs text-[var(--a-muted)]">{r.productSlug ?? "Store review"} · {formatShortDate(r.createdAt)} · {r.approved ? "live" : "hidden"}</span></p>
        <p className="mt-2 text-sm leading-relaxed text-[var(--a-text)]">“{r.body}”</p>
        <p className="mt-2 text-xs text-[var(--a-muted)]">— {r.name}</p>
        <div className="mt-4 flex gap-2">
          <button className={ghost} onClick={() => act(() => post("/api/admin/panel", { action: "review:approve", id: r.id, approved: !r.approved }), r.approved ? "Review hidden." : "Review approved.")}>{r.approved ? "Hide" : "Approve"}</button>
          <button className={`${ghost} !text-[#DC2626]`} onClick={() => confirm("Delete this review?") && act(() => post("/api/admin/panel", { action: "review:delete", id: r.id }), "Review deleted.")}>Delete</button>
        </div></div>))}
      {!d.reviews.length && <p className="text-[var(--a-muted)]">No reviews yet.</p>}</div>
  </>;
}

function Contacts({ d, act }: { d: Data; act: Act }) {
  const [draft, setDraft] = useState<Record<string, string>>({});
  return <>
    <H title="Inbox" blurb="Contact-form messages. Replies are stored on the message, not emailed — use the email link to mail the customer directly." />
    <div className="space-y-3">{d.contacts.map((c) => (
      <div key={c.id} className={card}>
        <div className="flex flex-wrap items-center gap-3"><p className="font-semibold text-[var(--a-text)]">{c.name || "Visitor"}</p>
          <a className="text-xs text-[var(--a-accent)] underline" href={`mailto:${c.email}`}>{c.email}</a>
          <span className="text-xs text-[var(--a-muted)]">{formatShortDate(c.createdAt)}</span>
          <span className={`ml-auto rounded-full px-3 py-1 text-[10px] font-black ${c.reply ? "bg-[#DCFCE7] text-[#166534]" : "bg-[#FEF3C7] text-[#92400E]"}`}>{c.reply ? "REPLIED" : "NEW"}</span></div>
        <p className="mt-3 whitespace-pre-wrap text-sm text-[var(--a-text)]">{c.message}</p>
        {c.reply && <p className="mt-3 rounded-lg bg-[var(--a-soft)] p-3 text-sm text-[var(--a-muted)]"><span className="text-[var(--a-accent)]">Your reply: </span>{c.reply}</p>}
        <div className="mt-3 flex gap-2">
          <input className={input} placeholder={c.reply ? "Replace reply…" : "Write a reply…"} value={draft[c.id] ?? ""} onChange={(e) => setDraft({ ...draft, [c.id]: e.target.value })} />
          <button className={gold} disabled={!draft[c.id]?.trim()} onClick={() => act(() => post("/api/admin", { action: "contact:reply", id: c.id, reply: draft[c.id] }), "Reply saved.")}>Reply</button>
          <button className={`${ghost} !text-[#DC2626]`} onClick={() => confirm("Delete this message?") && act(() => post("/api/admin/panel", { action: "contact:delete", id: c.id }), "Message deleted.")}>Delete</button>
        </div></div>))}
      {!d.contacts.length && <p className="text-[var(--a-muted)]">Inbox zero.</p>}</div>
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
        <h2 className="mb-4 font-sans text-lg font-bold text-[var(--a-accent)]">{g}</h2>
        <div className="grid gap-4 md:grid-cols-2">{fields.filter((f) => f.group === g).map((f) => (
          <label key={f.key} className={`text-xs font-semibold text-[var(--a-muted)] ${f.long ? "md:col-span-2" : ""}`}>{f.label}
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
    <div className={`${card} mb-4 flex flex-wrap items-center gap-4 border-[var(--a-border)]`}>
      <div><h2 className="font-sans text-lg font-bold text-[var(--a-text)]">Cash on Delivery</h2>
        <p className="text-sm text-[var(--a-muted)]">Currently <b className={cod ? "text-[#176B52]" : "text-[#DC2626]"}>{cod ? "ON" : "OFF"}</b> — enforced in checkout UI and on the server.</p></div>
      <button className={`${gold} ml-auto`} onClick={() => act(() => post("/api/admin/panel",
        { action: "content:save", values: { cod_enabled: cod ? "false" : "true" } }), `COD turned ${cod ? "off" : "on"}.`)}>
        Turn {cod ? "off" : "on"}</button>
    </div>
    <ContentEditor content={d.content!} act={act} groups={["Settings"]} title="Store settings"
      blurb="Store name, contact email and Instagram feed the footer, hero and help page. Page titles/SEO and product data stay in code/catalogue." />
    <div className={card}><h2 className="font-sans font-bold text-[var(--a-text)]">Honest limits</h2>
      <p className="mt-2 text-sm leading-relaxed text-[var(--a-muted)]">
        Still in code (ask Muse to change): navigation, home sections below the hero, stats, the 7 process steps,
        guides/journal, legal pages, SEO titles, shipping rules, and the card-payment flow.
        Stock is in/out only. Contact replies are stored, not emailed.</p></div>
  </>;
}
