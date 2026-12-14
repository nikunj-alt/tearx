"use client";

/**
 * TeaRX admin panel — analytics, orders, products, users, reviews,
 * contacts, editable site content and store settings in one premium
 * dark-green/gold dashboard. The UI is only a view: every read and write
 * goes through server routes guarded by the database admin role
 * (adminGuard), so a guest or customer gets 401/403 whatever they render.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { LayoutGrid, ShoppingBag, Package, Users as UsersIcon, Star, Inbox, Store, FileText, Settings as SettingsIcon, Search, Bell, Plus, RefreshCw } from "lucide-react";
import { useAuth } from "@/components/auth/AuthProvider";
import AccountModal from "@/components/auth/AccountModal";
import BrandLogo from "@/components/ui/BrandLogo";
import { categoryLabels } from "@/lib/data/products";
import { CONTENT_EDITOR_GROUPS, CONTENT_FIELDS, type SiteContent } from "@/lib/site-content";
import { MAX_FREE_SHIPPING_THRESHOLD_INR, MAX_LOW_STOCK_THRESHOLD, MAX_SHIPPING_FEE_INR, MAX_STOCK_COUNT, storeRulesFromContent } from "@/lib/store-rules";
import { formatINR, formatShortDate, ORDER_STATUS_LABELS } from "@/lib/utils";
import type { Category, CollectionStatus, ContactMessage, Order, OrderStatus, Product, VendorApprovalStatus, VendorSubmissions } from "@/lib/types";

type Tab = "overview" | "orders" | "products" | "users" | "reviews" | "contacts" | "vendors" | "content" | "settings";
interface AdminUser { userId: string; name: string; email: string; phone: string; city: string; state: string; pincode: string; role: string; googleLinked: boolean; createdAt: string }
interface AdminReview { id: string; userId: string; name: string; productSlug: string | null; rating: number; body: string; approved: boolean; createdAt: string }
interface Data { orders: Order[]; products: Product[]; contacts: ContactMessage[]; users: AdminUser[]; reviews: AdminReview[]; content: SiteContent | null; me: string | null; vendors: VendorSubmissions | null }

const TABS = [
  { id: "overview", label: "Overview", icon: LayoutGrid, group: "Store" }, { id: "orders", label: "Orders", icon: ShoppingBag, group: "Store" },
  { id: "products", label: "Products", icon: Package, group: "Store" }, { id: "users", label: "Users", icon: UsersIcon, group: "Store" },
  { id: "reviews", label: "Reviews", icon: Star, group: "Engage" }, { id: "contacts", label: "Inbox", icon: Inbox, group: "Engage" },
  { id: "vendors", label: "Vendors", icon: Store, group: "Engage" },
  { id: "content", label: "Site Content", icon: FileText, group: "Website" }, { id: "settings", label: "Settings", icon: SettingsIcon, group: "Website" },
] as const;
const STATUSES = Object.keys(ORDER_STATUS_LABELS) as OrderStatus[];
const card = "rounded-xl border border-[var(--a-border)] bg-[var(--a-card)] p-5";
const input = "min-h-11 w-full rounded-lg border border-[var(--a-border)] bg-[var(--a-card)] px-3.5 py-2.5 text-sm text-[var(--a-text)] outline-none placeholder:text-[var(--a-muted)] focus:border-[#176B52]";
const gold = "inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-lg bg-[#0B3D2E] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[#176B52] disabled:cursor-not-allowed disabled:opacity-50";
const ghost = "inline-flex min-h-11 cursor-pointer items-center justify-center rounded-lg border border-[var(--a-border)] bg-[var(--a-card)] px-4 py-2 text-xs font-semibold text-[var(--a-text)] transition hover:bg-[var(--a-soft)] disabled:cursor-not-allowed disabled:opacity-40";
/** Selected pill/chip: theme vars, so it stays high-contrast in dark too. */
const selectedChip = "inline-flex min-h-11 cursor-pointer items-center justify-center rounded-lg bg-[var(--a-text)] px-4 py-2 text-xs font-semibold text-[var(--a-bg)] transition";
const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
/** Unknown/legacy statuses must render as words, never blank. */
const statusLabel = (s: string) => ORDER_STATUS_LABELS[s as OrderStatus] ?? (s ? s.replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase()) : "Unknown");
/** Drop malformed line items instead of crashing on them. */
const validItems = (o: Order) => (Array.isArray(o.items) ? o.items : []).filter((i) => i && typeof i.slug === "string" && i.slug && Number.isFinite(i.qty));

async function api(path: string, init?: RequestInit) {
  const res = await fetch(path, { ...init, headers: init?.body instanceof FormData ? undefined : { "Content-Type": "application/json" } });
  return { res, data: (await res.json().catch(() => ({}))) as Record<string, unknown> & { error?: string; ok?: boolean } };
}
const post = (path: string, body: unknown) => api(path, { method: "POST", body: JSON.stringify(body) });

export default function AdminPage() {
  const { user, signIn, signOut, refresh } = useAuth();
  const [authed, setAuthed] = useState<boolean | null>(null);
  const [authOpen, setAuthOpen] = useState(false);
  const checkAdmin = useCallback(() => api("/api/admin/auth").then(({ data }) => setAuthed(Boolean(data.authed))).catch(() => setAuthed(false)), []);
  useEffect(() => { checkAdmin(); }, [checkAdmin]);
  if (authed === null) return <Shell><p className="p-16 text-center text-[var(--a-muted)]">Loading the TeaRX control room…</p></Shell>;
  if (!authed) return (
    <Shell><div className="mx-auto max-w-md px-4 py-20 text-center">
      <BrandLogo className="mx-auto h-20 w-20 ring-2 ring-[#D6D3D1]" sizes="80px" />
      <h1 className="mt-6 font-sans text-3xl font-bold text-[var(--a-text)]">TeaRX <span className="text-[var(--a-accent)]">Admin</span></h1>
      <p className="mt-3 text-sm leading-relaxed text-[var(--a-muted)]">
        {user ? "This account is not an admin. Admin access is granted by database role, not a shared password." : "Sign in with an admin account — Google, or your TeaRX User ID and password — to run the store."}
      </p>
      <div className="mt-6 flex flex-wrap items-center justify-center gap-2">
        <button className={gold} onClick={() => signIn("/admin")}>Sign in with Google</button>
        <button className={ghost} onClick={() => setAuthOpen(true)}>User ID &amp; password</button>
        {user && <button className={ghost} onClick={() => signOut()}>Sign out</button>}
      </div>
      <AccountModal isOpen={authOpen} onClose={() => setAuthOpen(false)} onSuccess={() => { setAuthOpen(false); refresh(); checkAdmin(); }} />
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
      className={`min-h-9 cursor-pointer rounded-md px-3 text-xs font-semibold capitalize transition ${choice === t ? "bg-[var(--a-text)] text-[var(--a-bg)]" : "text-[var(--a-muted)] hover:text-[var(--a-text)]"}`}>{t}</button>)}
  </div>;
}

function Dashboard({ onLogout }: { onLogout: () => void }) {
  const [tab, setTab] = useState<Tab>("overview");
  const [d, setD] = useState<Data>({ orders: [], products: [], contacts: [], users: [], reviews: [], content: null, me: null, vendors: null });
  const [msg, setMsg] = useState("");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadErrors, setLoadErrors] = useState<string[]>([]);
  const [warnings, setWarnings] = useState<string[]>([]);
  // Orders search/filter/open row live here so the topbar search, bell and
  // Overview "Manage order" can drive the Orders tab for real.
  const [orderQ, setOrderQ] = useState("");
  const [orderStatus, setOrderStatus] = useState("all");
  const [openOrder, setOpenOrder] = useState("");
  const [startNewProduct, setStartNewProduct] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); searchRef.current?.focus(); searchRef.current?.select(); }
    };
    window.addEventListener("keydown", onKey); return () => window.removeEventListener("keydown", onKey);
  }, []);
  const reload = useCallback(async () => {
    setRefreshing(true);
    try {
      const sources = [
        ["Orders", "/api/admin/orders"], ["Products", "/api/admin/products"],
        ["Inbox", "/api/admin/contacts"], ["Panel (users, reviews, content)", "/api/admin/panel"],
        ["Vendors", "/api/admin/vendors"],
      ] as const;
      const settled = await Promise.allSettled(sources.map(([, path]) => api(path)));
      const errors: string[] = [];
      const ok: Array<Record<string, unknown> & { error?: string } | null> = settled.map((r, i) => {
        const label = sources[i][0];
        if (r.status === "rejected") { errors.push(`${label} could not be loaded — network error. Check your connection and retry.`); return null; }
        const { res, data } = r.value;
        if (res.status === 401 || res.status === 403) {
          errors.push(`${label}: your session is no longer authorised (${res.status}). Sign out and sign in again with an admin account.`);
          return null;
        }
        if (!res.ok) { errors.push(`${label} failed to load (${res.status})${data.error ? `: ${data.error}` : ""}.`); return null; }
        return data;
      });
      const [o, pr, c, panel, v] = ok;
      // Merge only what succeeded — a failed source keeps its previous data
      // instead of silently blanking the panel.
      setD((prev) => ({
        orders: o ? ((o.orders as Order[]) ?? []) : prev.orders,
        products: pr ? ((pr.products as Product[]) ?? []) : prev.products,
        contacts: c ? ((c.contacts as ContactMessage[]) ?? []) : prev.contacts,
        users: panel ? ((panel.users as AdminUser[]) ?? []) : prev.users,
        reviews: panel ? ((panel.reviews as AdminReview[]) ?? []) : prev.reviews,
        content: panel ? ((panel.content as SiteContent) ?? null) : prev.content,
        me: panel ? ((panel.me as string) ?? null) : prev.me,
        vendors: v ? ((v.vendors as VendorSubmissions) ?? null) : prev.vendors,
      }));
      if (panel) setWarnings(Array.isArray(panel.warnings) ? panel.warnings.filter((w): w is string => typeof w === "string" && Boolean(w)) : []);
      setLoadErrors(errors);
    } catch {
      setLoadErrors(["Store data could not be loaded — network error. Check your connection and retry."]);
    } finally { setLoading(false); setRefreshing(false); }
  }, []);
  useEffect(() => { Promise.resolve().then(reload); }, [reload]);
  /** Run a mutation, surface its real result, then refetch truth. */
  const act = useCallback(async (run: () => Promise<{ res: Response; data: { error?: string } }>, done = "Saved.") => {
    try {
      const { res, data } = await run();
      setMsg(res.ok ? done
        : res.status === 401 || res.status === 403
          ? `Not authorised (${res.status}) — sign out and sign in again with an admin account.`
          : data.error || "Something failed.");
      if (res.ok) await reload();
      return res.ok;
    } catch {
      setMsg("Network error — nothing was saved. Check your connection and try again.");
      return false;
    }
  }, [reload]);
  const pending = d.orders.filter((o) => o.status === "pending").length;
  const unread = d.contacts.filter((c) => !c.reply).length;
  const newVendors = d.vendors ? [...d.vendors.signups, ...d.vendors.collections, ...d.vendors.retailers].filter((x) => x.status === "new").length
    + (d.vendors.accounts ?? []).filter((a) => a.approvalStatus === "pending").length : 0;

  return (
    <Shell><div className="flex min-h-screen flex-col lg:flex-row">
      <aside className="shrink-0 bg-[#0B3D2E] p-4 text-white lg:sticky lg:top-0 lg:flex lg:h-screen lg:w-[244px] lg:flex-col lg:overflow-y-auto">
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
                className={`relative flex min-h-11 w-auto shrink-0 cursor-pointer items-center gap-3 whitespace-nowrap lg:w-full rounded-lg px-3 py-2.5 text-left text-sm transition ${tab === t.id ? "bg-white/10 font-semibold text-white before:absolute before:left-0 before:h-5 before:w-0.5 before:bg-[#D9A441]" : "text-emerald-50/75 hover:bg-white/5 hover:text-white"}`}>
                <Icon size={17} aria-hidden />{t.label}
                {t.id === "orders" && pending > 0 && <Badge n={pending} />}
                {t.id === "contacts" && unread > 0 && <Badge n={unread} />}
                {t.id === "vendors" && newVendors > 0 && <Badge n={newVendors} />}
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
          <p className="text-sm text-[var(--a-muted)]"><Link href="/" className="font-semibold hover:text-[var(--a-text)] hover:underline">TeaRX</Link> <span aria-hidden>/</span> <b className="text-[var(--a-text)]">{TABS.find((t) => t.id === tab)?.label}</b></p>
          <label className="relative min-w-44 flex-1 sm:max-w-72">
            <span className="sr-only">Search orders</span>
            <Search size={16} className="absolute left-3 top-3.5 text-[var(--a-muted)]" aria-hidden />
            <input ref={searchRef} className={`${input} pl-9 pr-12`} placeholder="Search orders…" value={orderQ}
              onChange={(e) => { setOrderQ(e.target.value); setTab("orders"); }} />
            <kbd className="absolute right-3 top-3 hidden rounded border border-[var(--a-border)] px-1.5 text-[10px] text-[var(--a-muted)] sm:block" aria-hidden>Ctrl K</kbd>
          </label>
          <span className="ml-auto flex items-center gap-3">
            <button className={ghost} disabled={refreshing} onClick={() => reload()} aria-label="Refresh store data">
              <RefreshCw size={15} className={refreshing ? "animate-spin" : ""} aria-hidden /> <span className="ml-1.5 hidden sm:inline">{refreshing ? "Refreshing…" : "Refresh"}</span></button>
            <ThemeToggle />
            <button className="relative flex min-h-11 min-w-11 cursor-pointer items-center justify-center rounded-lg hover:bg-[var(--a-soft)]"
              aria-label={pending > 0 ? `${pending} pending orders, ${unread} unread messages — view pending orders` : `${unread} unread messages — view inbox`}
              onClick={() => { if (pending > 0) { setOrderQ(""); setOrderStatus("pending"); setTab("orders"); } else setTab("contacts"); }}>
              <Bell size={18} aria-hidden />
              {(pending + unread) > 0 && <span className="absolute -right-0.5 -top-0.5 rounded-full bg-[#A16207] px-1.5 py-0.5 text-[10px] font-black leading-none text-white">{pending + unread}</span>}
            </button>
          </span>
        </div>
      <main className="mx-auto max-w-[1280px] p-4 sm:p-8">
        {msg && <div role="status" className="fixed bottom-5 right-5 z-50 flex max-w-sm items-start gap-3 rounded-xl border border-[var(--a-border)] bg-[var(--a-card)] px-4 py-3 text-sm text-[var(--a-text)] shadow-2xl">
          <span>{msg}</span>
          <button onClick={() => setMsg("")} aria-label="Dismiss message" className="shrink-0 cursor-pointer opacity-60 hover:opacity-100">✕</button></div>}
        {loadErrors.length > 0 && <div role="alert" className="mb-5 rounded-xl border border-[#DC2626]/40 bg-[#DC2626]/10 px-4 py-3 text-sm text-[var(--a-text)]">
          <p className="font-semibold">Some store data did not load — what you see may be incomplete or out of date.</p>
          <ul className="mt-1 list-disc space-y-0.5 pl-5">{loadErrors.map((e) => <li key={e}>{e}</li>)}</ul>
          <button className={`${ghost} mt-3`} disabled={refreshing} onClick={() => reload()}>{refreshing ? "Retrying…" : "Retry"}</button></div>}
        {warnings.length > 0 && <div role="alert" className="mb-5 rounded-xl border border-[#A16207]/40 bg-[#A16207]/10 px-4 py-3 text-sm text-[var(--a-text)]">
          <ul className="list-disc space-y-0.5 pl-5">{warnings.map((w) => <li key={w}>{w}</li>)}</ul></div>}
        {loading ? <p className="p-10 text-[var(--a-muted)]">Loading store data…</p> : <>
          {tab === "overview" && <Overview d={d} go={setTab}
            onAddProduct={() => { setStartNewProduct(true); setTab("products"); }}
            onManageOrder={(id) => { setOrderQ(id); setOrderStatus("all"); setOpenOrder(id); setTab("orders"); }} />}
          {tab === "orders" && <Orders d={d} act={act} q={orderQ} setQ={setOrderQ} status={orderStatus} setStatus={setOrderStatus} open={openOrder} setOpen={setOpenOrder} />}
          {tab === "products" && <Products d={d} act={act} notify={setMsg} startNew={startNewProduct} onStartNewConsumed={() => setStartNewProduct(false)} />}
          {tab === "users" && <Users d={d} act={act} />}
          {tab === "reviews" && <Reviews d={d} act={act} />}
          {tab === "contacts" && <Contacts d={d} act={act} />}
          {tab === "vendors" && <Vendors d={d} act={act} notify={setMsg} retry={reload} refreshing={refreshing} />}
          {tab === "content" && (d.content
            ? <ContentEditor content={d.content} act={act} groups={[...CONTENT_EDITOR_GROUPS]} title="Site content" blurb="Edit the live site's words — every public page, legal text and SEO titles. Pick a section or search. Blank-safe: anything unset falls back to the shipped text." />
            : <ContentUnavailable title="Site content" retry={reload} refreshing={refreshing} />)}
          {tab === "settings" && (d.content
            ? <Settings d={d} act={act} />
            : <ContentUnavailable title="Settings" retry={reload} refreshing={refreshing} />)}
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

function ContentUnavailable({ title, retry, refreshing }: { title: string; retry: () => void; refreshing: boolean }) {
  return <><H title={title} />
    <div className={card}>
      <p className="text-sm text-[var(--a-muted)]">Site content could not be loaded, so there is nothing safe to edit here yet — the live site keeps serving its current text. Retry, and if it keeps failing sign out and sign in again.</p>
      <button className={`${gold} mt-4`} disabled={refreshing} onClick={retry}>{refreshing ? "Retrying…" : "Retry"}</button>
    </div></>;
}

function Overview({ d, go, onAddProduct, onManageOrder }: { d: Data; go: (t: Tab) => void; onAddProduct: () => void; onManageOrder: (id: string) => void }) {
  const [days, setDays] = useState(0); // 0 = all time
  const [now] = useState(() => Date.now());
  const [filter, setFilter] = useState("all"); const [selectedId, setSelectedId] = useState(""); const [q, setQ] = useState("");
  const orders = useMemo(() => days ? d.orders.filter((o) => now - new Date(o.createdAt).getTime() <= days * 864e5) : d.orders, [d.orders, days, now]);
  const live = orders.filter((o) => o.status !== "cancelled");
  const units = new Map<string, { qty: number; amount: number }>();
  for (const o of live) for (const i of validItems(o)) {
    const price = d.products.find((p) => p.slug === i.slug)?.price ?? 0;
    const u = units.get(i.slug) ?? { qty: 0, amount: 0 };
    u.qty += i.qty; u.amount += i.qty * price; units.set(i.slug, u);
  }
  const top = [...units].sort((a, b) => b[1].qty - a[1].qty).slice(0, 5);
  const nameOf = (slug: string) => d.products.find((p) => p.slug === slug)?.name ?? slug;
  const out = d.products.filter((p) => !p.inStock);
  const lowAt = d.content ? storeRulesFromContent(d.content).lowStockThreshold : 5;
  const low = d.products.filter((p) => p.inStock && p.stockCount !== null && p.stockCount > 0 && p.stockCount <= lowAt);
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
      <div className="flex flex-wrap gap-1.5"><button className={gold} onClick={onAddProduct}><Plus size={16} aria-hidden /> Add product</button>{[[0, "All time"], [7, "7d"], [30, "30d"], [90, "90d"]].map(([n, l]) => (
        <button key={l} onClick={() => setDays(Number(n))} className={days === n ? selectedChip : ghost}>{l}</button>))}</div>
    </div>
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      {kpis.map(([l, v, s]) => <div key={l} className={card}>
        <p className="text-sm font-medium text-[var(--a-muted)]">{l}</p>
        <p className="mt-2 text-3xl font-bold tracking-tight text-[var(--a-text)]">{v}</p><p className="mt-1 text-xs text-[var(--a-muted)]">{s}</p></div>)}
    </div>
    <p className="mt-3 text-sm text-[var(--a-muted)]">{d.users.filter((u) => u.role !== "admin").length} customers · {d.users.filter((u) => u.role === "admin").length} admins · {d.reviews.length} reviews ({avgRating} average) · {d.products.length} products{out.length ? ` · ${out.length} out of stock` : " · all in stock"}</p>
    <div className={`${card} mt-4`}>
      <h2 className="font-sans text-lg font-bold text-[var(--a-text)]">Revenue</h2><p className="mb-4 text-xs text-[var(--a-muted)]">Last 14 days — always the last 14 days, whatever date range is selected above</p>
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
        {out.map((p) => <p key={p.slug} className="text-sm text-[#DC2626]">● {p.name} — out of stock{p.stockCount !== null ? ` (${p.stockCount} units)` : ""}</p>)}
        {low.map((p) => <p key={p.slug} className="text-sm text-[#A16207]">● {p.name} — low stock ({p.stockCount} left, alert at {lowAt})</p>)}
        {!out.length && !low.length && <p className="text-sm text-[var(--a-muted)]">Everything is in stock. Products with no unit count are untracked and never alert.</p>}</div>
      <div className={card}><h2 className="mb-4 font-sans font-bold text-[var(--a-text)]">Top products</h2>
        {top.length ? <Bars rows={top.map(([slug, u]) => ({ label: nameOf(slug), value: u.qty, note: `${u.qty} sold · ${formatINR(u.amount)}` }))} />
          : <p className="text-sm text-[var(--a-muted)]">No sales in this range yet.</p>}</div>
    </div>
    <div className="mt-4 grid gap-4 xl:grid-cols-[1fr_300px]">
      <div className={`${card} overflow-x-auto`}>
        <div className="mb-3 flex items-center justify-between"><div><h2 className="font-bold">Orders</h2><p className="text-xs text-[var(--a-muted)]">{pendingCount} waiting · click a row for details</p></div>
        <button className={ghost} onClick={() => go("orders")}>View all orders</button></div>
        <p className="mb-2 text-xs text-[var(--a-muted)]">Search and chips filter this table only — the KPIs and charts above follow the date range.</p>
    <div className={"mb-3 flex flex-wrap items-center gap-2"}>
      <label className="relative min-w-52 flex-1"><span className="sr-only">Filter this orders table only</span><Search size={16} className="absolute left-3 top-3.5 text-[var(--a-muted)]" aria-hidden /><input className={`${input} pl-9`} placeholder="Filter this orders table…" value={q} onChange={(e) => setQ(e.target.value)} /></label>
      {["all", ...STATUSES, "cod"].map((f) => <button key={f} aria-pressed={filter === f} onClick={() => setFilter(f)} className={filter === f ? `${selectedChip} !rounded-full` : `${ghost} !rounded-full`}>{f === "all" ? "All" : f === "cod" ? "COD" : ORDER_STATUS_LABELS[f as OrderStatus]}</button>)}
    </div>
        <table className="w-full min-w-[560px] text-left text-sm"><thead><tr className="border-y border-[var(--a-border)] text-[11px] uppercase tracking-wider text-[var(--a-muted)]"><th className="py-3">Order</th><th>Customer</th><th>Status</th><th>Payment</th><th className="text-right">Amount</th></tr></thead>
        <tbody>{shown.map((o) => <tr key={o.id} onClick={() => setSelectedId(o.id)} className={`cursor-pointer border-b border-[var(--a-border)] hover:bg-[var(--a-soft)] ${selected?.id === o.id ? "bg-[var(--a-soft)] shadow-[inset_2px_0_#A16207]" : ""}`}>
          <td className="py-3 pr-3"><b className="font-mono text-xs">{o.id}</b><br /><span className="text-xs text-[var(--a-muted)]">{formatShortDate(o.createdAt)}</span></td>
          <td>{o.customer?.name || "—"}</td><td><span className="rounded-full bg-[var(--a-soft)] px-2.5 py-1 text-xs font-semibold">● {statusLabel(o.status)}</span></td>
          <td>{payOf(o) === "cod" ? "COD" : "Card"}</td><td className="text-right font-bold">{formatINR(o.subtotal)}</td></tr>)}</tbody></table>
        {!shown.length && <p className="py-4 text-sm text-[var(--a-muted)]">No orders match this filter.</p>}
      </div>
      <aside className={card} aria-label="Selected order details">
        {selected ? <><p className="font-mono text-sm font-bold">{selected.id}</p>
          <p className="mt-1 text-xs text-[var(--a-muted)]">{formatShortDate(selected.createdAt)} · {statusLabel(selected.status)}</p>
          <dl className="mt-4 space-y-3 text-sm">
            {[["Customer", selected.customer?.name || "—"], ["Items", validItems(selected).map((i) => `${nameOf(i.slug)} × ${i.qty}`).join(", ") || "—"],
              ["Payment", payOf(selected) === "cod" ? "Cash on delivery" : "Card"], ["City", [selected.customer?.city, selected.customer?.state].filter(Boolean).join(", ") || "—"]].map(([k, v]) =>
              <div key={k} className="flex justify-between gap-4 border-b border-[var(--a-border)] pb-3"><dt className="text-[var(--a-muted)]">{k}</dt><dd className="text-right font-semibold">{v}</dd></div>)}
          </dl>
          <p className="mt-4 flex justify-between"><span className="text-sm text-[var(--a-muted)]">Total</span><b className="text-lg">{formatINR(selected.subtotal)}</b></p>
          <button className={`${gold} mt-4 w-full`} onClick={() => onManageOrder(selected.id)}>Manage order</button></>
        : <p className="text-sm text-[var(--a-muted)]">Select an order to see details.</p>}
      </aside>
    </div>
  </>;
}

function Orders({ d, act, q, setQ, status, setStatus, open, setOpen }: {
  d: Data; act: Act; q: string; setQ: (v: string) => void;
  status: string; setStatus: (v: string) => void; open: string; setOpen: (v: string) => void;
}) {
  // Optimistic, per-order edits: the control shows what you picked while it
  // saves (disabled), then settles on the refetched truth — or reverts with
  // the error toast. No silent snap-back.
  const [pendingStatus, setPendingStatus] = useState<Record<string, string>>({});
  const [dateEdits, setDateEdits] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState("");
  const list = d.orders.filter((o) => (status === "all" || o.status === status) &&
    `${o.id} ${o.customer?.name} ${o.customer?.email} ${o.customer?.phone} ${o.customer?.city}`.toLowerCase().includes(q.toLowerCase()));
  const clearKey = (set: typeof setPendingStatus, id: string) =>
    set((m) => { const next = { ...m }; delete next[id]; return next; });
  const changeStatus = async (o: Order, next: string) => {
    setPendingStatus((m) => ({ ...m, [o.id]: next })); setSaving(o.id);
    const wouldVanish = status !== "all" && status !== next;
    try {
      const ok = await act(() => post("/api/admin", { action: "order:status", id: o.id, status: next }),
        wouldVanish ? `Order moved to ${statusLabel(next)} — filter cleared so it stays in view.` : "Order status updated.");
      // Keep the open order visible instead of letting the row vanish.
      if (ok && wouldVanish) setStatus("all");
    } finally { clearKey(setPendingStatus, o.id); setSaving(""); }
  };
  const saveDate = async (o: Order, date: string | null) => {
    setDateEdits((m) => ({ ...m, [o.id]: date ?? "" })); setSaving(o.id);
    const wouldVanish = Boolean(date) && status !== "all" && status !== "in_transit";
    try {
      const ok = await act(() => post("/api/admin", { action: "order:delivery-date", id: o.id, date }),
        date ? (wouldVanish ? "Delivery date set — order moved to In Transit, filter cleared so it stays in view." : "Delivery date set.")
             : "Delivery date cleared.");
      if (ok && wouldVanish) setStatus("all");
    } finally { clearKey(setDateEdits, o.id); setSaving(""); }
  };
  const exportCsv = () => {
    const esc = (v: unknown) => {
      let t = String(v ?? "");
      if (/^[=+\-@\t\r]/.test(t)) t = `'${t}`; // no spreadsheet formula injection
      return `"${t.replace(/"/g, '""')}"`;
    };
    const rows = [["Order", "Date", "Customer", "Email", "Phone", "Address", "City", "State", "Pincode", "Status", "Payment", "Items", "Total (INR)", "Delivery date"],
      ...list.map((o) => [o.id, o.createdAt, o.customer?.name, o.customer?.email, o.customer?.phone, o.customer?.address,
        o.customer?.city, o.customer?.state, o.customer?.pincode, statusLabel(o.status), payOf(o) === "cod" ? "COD" : "Card",
        validItems(o).map((i) => `${d.products.find((x) => x.slug === i.slug)?.name ?? i.slug} x ${i.qty}`).join("; "),
        o.subtotal, o.deliveryDate?.slice(0, 10) ?? ""])];
    const url = URL.createObjectURL(new Blob([rows.map((r) => r.map(esc).join(",")).join("\r\n")], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a"); a.href = url; a.download = "tearx-orders.csv"; a.click();
    URL.revokeObjectURL(url);
  };
  return <>
    <H title="Orders" blurb="Search, inspect, approve, ship. Status and delivery date write straight to the database." />
    <div className="mb-4 flex flex-wrap gap-2">
      <input className={`${input} max-w-sm`} placeholder="Search id, name, email, phone, city…" value={q} onChange={(e) => setQ(e.target.value)} />
      {["all", ...STATUSES].map((s) => <button key={s} onClick={() => setStatus(s)} className={status === s ? selectedChip : ghost}>
        {s === "all" ? `All (${d.orders.length})` : ORDER_STATUS_LABELS[s as OrderStatus]}</button>)}
      <button className={`${ghost} ml-auto`} disabled={!list.length} onClick={exportCsv}>Export CSV ({list.length})</button>
    </div>
    <div className="space-y-3">{list.map((o) => (
      <div key={o.id} className={card}>
        <button className="flex w-full flex-wrap items-center gap-3 text-left" onClick={() => setOpen(open === o.id ? "" : o.id)}>
          <span className="font-mono text-xs text-[var(--a-accent)]">{o.id}</span>
          <span className="font-semibold text-[var(--a-text)]">{o.customer?.name || "Customer"}</span>
          <span className="text-xs text-[var(--a-muted)]">{formatShortDate(o.createdAt)} · {payOf(o).toUpperCase()} · {validItems(o).reduce((s, i) => s + i.qty, 0)} items</span>
          <span className="ml-auto rounded-full bg-[#FEF3C7] px-3 py-1 text-xs font-bold text-[#92400E]">{statusLabel(pendingStatus[o.id] ?? o.status)}</span>
          <span className="font-sans text-lg font-black text-[var(--a-text)]">{formatINR(o.subtotal)}</span>
        </button>
        {open === o.id && <div className="mt-4 grid gap-5 border-t border-[var(--a-border)] pt-4 text-sm md:grid-cols-3">
          <div><p className="mb-2 text-[10px] uppercase tracking-widest text-[var(--a-muted)]">Items</p>
            {validItems(o).map((i, n) => { const p = d.products.find((x) => x.slug === i.slug); return (
              <p key={`${i.slug}-${n}`} className="py-1 text-[var(--a-muted)]">{i.qty} × {p?.name ?? i.slug}{p ? <span className="text-[var(--a-muted)]"> · {formatINR(p.price * i.qty)}</span> : ""}</p>); })}
            <p className="mt-2 font-bold text-[var(--a-accent)]">Total {formatINR(o.subtotal)} · {payOf(o) === "cod" ? "Cash on Delivery" : "Card"}</p></div>
          <div className="text-[var(--a-muted)]"><p className="mb-2 text-[10px] uppercase tracking-widest text-[var(--a-muted)]">Customer</p>
            <p className="font-semibold text-[var(--a-text)]">{o.customer?.name}</p><p>{o.customer?.email}</p><p>{o.customer?.phone}</p>
            <p className="mt-1">{[o.customer?.address, o.customer?.city, [o.customer?.state, o.customer?.pincode].filter(Boolean).join(" ")].filter(Boolean).join(", ")}</p>
            {o.userId && <p className="mt-1 text-xs text-[var(--a-muted)]">Account {o.userId}</p>}</div>
          <div><p className="mb-2 text-[10px] uppercase tracking-widest text-[var(--a-muted)]">Fulfilment</p>
            <select className={input} value={pendingStatus[o.id] ?? o.status} disabled={saving === o.id}
              onChange={(e) => changeStatus(o, e.target.value)}>
              {!STATUSES.includes(o.status) && <option value={o.status}>{statusLabel(o.status)}</option>}
              {STATUSES.map((s) => <option key={s} value={s}>{ORDER_STATUS_LABELS[s]}</option>)}</select>
            {saving === o.id && <p className="mt-1.5 text-xs text-[var(--a-muted)]">Saving…</p>}
            <label className="mt-3 block text-xs text-[var(--a-muted)]">Delivery date (setting it marks In Transit)
              <input type="date" className={`${input} mt-1`} disabled={saving === o.id}
                value={dateEdits[o.id] ?? o.deliveryDate?.slice(0, 10) ?? ""}
                onChange={(e) => { if (e.target.value) saveDate(o, e.target.value); }} /></label>
            {(dateEdits[o.id] ?? o.deliveryDate) && <button className={`${ghost} mt-2`} disabled={saving === o.id} onClick={() => saveDate(o, null)}>Clear date</button>}
          </div>
        </div>}
      </div>))}
      {!list.length && <p className="text-[var(--a-muted)]">No orders match.</p>}
    </div>
  </>;
}

const EMPTY = { slug: "", name: "", category: "decor" as Category, price: "", shortDescription: "", description: "", image: "", impact: "", inStock: true, stockCount: "", featured: false, related: "" };

function Products({ d, act, notify, startNew, onStartNewConsumed }: {
  d: Data; act: Act; notify: (m: string) => void; startNew: boolean; onStartNewConsumed: () => void;
}) {
  const [form, setForm] = useState<typeof EMPTY | null>(startNew ? { ...EMPTY } : null);
  const [editing, setEditing] = useState("");
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [q, setQ] = useState("");
  const [formNonce, setFormNonce] = useState(startNew ? 1 : 0);
  const formRef = useRef<HTMLFormElement>(null);
  const slugRef = useRef("");
  useEffect(() => { slugRef.current = form?.slug.trim().toLowerCase() ?? ""; }, [form?.slug]);
  useEffect(() => { if (startNew) onStartNewConsumed(); }, [startNew, onStartNewConsumed]);
  // Edit/New (wherever clicked from) brings the form to you and focuses it.
  useEffect(() => {
    if (!formNonce) return;
    formRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    formRef.current?.querySelector<HTMLElement>("input:not([disabled]), select, textarea")?.focus({ preventScroll: true });
  }, [formNonce]);
  const set = (k: keyof typeof EMPTY, v: string | boolean) => setForm((f) => f && { ...f, [k]: v });
  const edit = (p?: Product) => { setEditing(p?.slug ?? ""); setForm(p ? {
    slug: p.slug, name: p.name, category: p.category, price: String(p.price), shortDescription: p.shortDescription ?? "",
    description: p.description ?? "", image: p.image ?? "", impact: p.impact ?? "", inStock: p.inStock, stockCount: p.stockCount === null ? "" : String(p.stockCount),
    featured: Boolean(p.featured), related: (p.related ?? []).join(", ") } : { ...EMPTY }); setFormNonce((n) => n + 1); };
  const slug = form?.slug.trim().toLowerCase() ?? "";
  const slugValid = SLUG_RE.test(slug);
  const duplicate = Boolean(form && !editing && slug && d.products.some((p) => p.slug === slug));
  const tracked = Boolean(form && form.stockCount.trim() !== "");
  const stockValid = !tracked || (/^\d+$/.test(form!.stockCount.trim()) && Number(form!.stockCount) <= MAX_STOCK_COUNT);
  const lowAt = d.content ? storeRulesFromContent(d.content).lowStockThreshold : 5;
  const upload = async (inputEl: HTMLInputElement) => {
    const file = inputEl.files?.[0];
    if (!file || !form || !slugValid) { inputEl.value = ""; return; }
    const forSlug = slug;
    setUploading(true);
    try {
      const fd = new FormData(); fd.append("file", file); fd.append("slug", forSlug);
      const { res, data } = await api("/api/admin/upload-image", { method: "POST", body: fd });
      if (slugRef.current !== forSlug) { notify("Upload finished for a slug you have since changed — ignored, nothing was attached."); return; }
      if (res.ok && data.url) { set("image", String(data.url)); notify("Image uploaded — save the product to publish it."); }
      else notify(data.error || "Upload failed.");
    } catch {
      notify("Upload failed — network error. Check your connection and try again.");
    } finally { setUploading(false); inputEl.value = ""; } // same file can be re-selected
  };
  const save = async () => {
    if (!form) return;
    if (duplicate) { notify(`Slug "${slug}" already exists — edit that product instead, or pick a different slug. Nothing was overwritten.`); return; }
    setBusy(true);
    try {
      const ok = await act(() => post("/api/admin", { action: "product:upsert", ...(editing ? {} : { create: true }), product: {
        ...form, slug, price: Number(form.price),
        // Empty = untracked (null); a count is the source of truth on save.
        stockCount: form.stockCount.trim() === "" ? null : Number(form.stockCount),
        related: [...new Set(form.related.split(",").map((x) => x.trim().toLowerCase()).filter(Boolean))] } }), "Product saved.");
      if (ok) setForm(null);
    } finally { setBusy(false); }
  };
  const list = d.products.filter((p) =>
    `${p.name} ${p.slug} ${p.category} ${categoryLabels[p.category] ?? ""}`.toLowerCase().includes(q.toLowerCase()));
  return <>
    <div className="flex flex-wrap items-start justify-between gap-3">
      <H title="Products" blurb="Full catalogue control — price, stock, image, category, story. Validated server-side." />
      <button className={gold} onClick={() => edit()}>+ New product</button></div>
    <input className={`${input} mb-4 max-w-sm`} placeholder="Search name, slug, category…" value={q} onChange={(e) => setQ(e.target.value)} />
    {form && <form ref={formRef} className={`${card} mb-5 scroll-mt-20 border-[var(--a-border)]`} onSubmit={(e) => { e.preventDefault(); save(); }}>
      <h2 className="mb-4 font-sans text-lg font-bold text-[var(--a-text)]">{editing ? `Edit ${editing}` : "New product"}</h2>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <label className="text-xs text-[var(--a-muted)]">Slug<input className={`${input} mt-1`} disabled={Boolean(editing)} value={form.slug} onChange={(e) => set("slug", e.target.value)} placeholder="chai-coaster" />
          {!editing && form.slug && !slugValid && <span className="mt-1 block text-[#DC2626]">Lowercase letters, numbers and hyphens only.</span>}
          {duplicate && <span className="mt-1 block text-[#DC2626]">This slug already exists — edit that product instead.</span>}</label>
        <label className="text-xs text-[var(--a-muted)]">Name<input className={`${input} mt-1`} value={form.name} onChange={(e) => set("name", e.target.value)} /></label>
        <label className="text-xs text-[var(--a-muted)]">Category<select className={`${input} mt-1`} value={form.category} onChange={(e) => set("category", e.target.value)}>
          {(Object.keys(categoryLabels) as Category[]).map((c) => <option key={c} value={c}>{categoryLabels[c]}</option>)}</select></label>
        <label className="text-xs text-[var(--a-muted)]">Price (₹)<input type="number" min="1" className={`${input} mt-1`} value={form.price} onChange={(e) => set("price", e.target.value)} /></label>
        <label className="text-xs text-[var(--a-muted)]">Stock count (empty = untracked)<input type="number" min="0" max={MAX_STOCK_COUNT} step="1" className={`${input} mt-1`} value={form.stockCount} onChange={(e) => set("stockCount", e.target.value)} placeholder="Untracked" />
          {!stockValid && <span className="mt-1 block text-[#DC2626]">Whole units, 0–{MAX_STOCK_COUNT}, or empty.</span>}
          {tracked && stockValid && <span className="mt-1 block">Tracked: checkout enforces this count and saving sets stock from it (0 = out). To pause without losing units, use Mark out on the card.</span>}</label>
        <label className="text-xs text-[var(--a-muted)]">Impact line<input className={`${input} mt-1`} value={form.impact} onChange={(e) => set("impact", e.target.value)} /></label>
        <label className="text-xs text-[var(--a-muted)]">Related slugs (comma separated)<input className={`${input} mt-1`} value={form.related} onChange={(e) => set("related", e.target.value)} /></label>
        <label className="text-xs text-[var(--a-muted)] sm:col-span-2">Image path / uploaded URL<input className={`${input} mt-1`} value={form.image} onChange={(e) => set("image", e.target.value)} placeholder="/products/…" /></label>
        <label className="text-xs text-[var(--a-muted)]">Or upload{uploading ? " (uploading…)" : ""}
          <input type="file" accept="image/png,image/jpeg,image/webp,image/gif" className={`${input} mt-1`}
            disabled={!slugValid || uploading} onChange={(e) => upload(e.target)} />
          {!slugValid && <span className="mt-1 block">Enter a valid slug first to enable upload.</span>}</label>
        {(form.image.startsWith("/") || form.image.startsWith("https://")) && <div className="sm:col-span-2 lg:col-span-3">
          <p className="mb-1.5 text-xs text-[var(--a-muted)]">Image preview</p>
          <Image src={form.image} alt="Product image preview" width={240} height={160} unoptimized className="h-36 w-56 rounded-lg border border-[var(--a-border)] object-cover" /></div>}
        <label className="text-xs text-[var(--a-muted)] sm:col-span-2 lg:col-span-3">Short description<input className={`${input} mt-1`} value={form.shortDescription} onChange={(e) => set("shortDescription", e.target.value)} /></label>
        <label className="text-xs text-[var(--a-muted)] sm:col-span-2 lg:col-span-3">Description<textarea rows={4} className={`${input} mt-1`} value={form.description} onChange={(e) => set("description", e.target.value)} /></label>
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-5 text-sm">
        <label className="flex gap-2"><input type="checkbox" disabled={tracked} checked={tracked ? Number(form.stockCount) > 0 : form.inStock} onChange={(e) => set("inStock", e.target.checked)} /> In stock{tracked ? " (from count)" : ""}</label>
        <label className="flex gap-2"><input type="checkbox" checked={form.featured} onChange={(e) => set("featured", e.target.checked)} /> Featured</label>
        <span className="ml-auto flex gap-2"><button type="button" className={ghost} onClick={() => setForm(null)}>Cancel</button>
        <button type="submit" className={gold} disabled={busy || uploading || duplicate || !stockValid}>{busy ? "Saving…" : "Save product"}</button></span>
      </div></form>}
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{list.map((p) => (
      <div key={p.slug} className={`${card} overflow-hidden !p-0`}>
        <div className="relative h-40 bg-[var(--a-soft)]">{p.image && <Image src={p.image} alt={p.name} fill className="object-cover" sizes="400px" />}
          <span className={`absolute left-3 top-3 rounded-full px-3 py-1 text-[10px] font-black ${p.inStock ? "bg-emerald-400 text-white" : "bg-red-400 text-red-950"}`}>{p.inStock ? (p.stockCount !== null && p.stockCount <= lowAt ? `LOW · ${p.stockCount}` : "IN STOCK") : "OUT"}</span></div>
        <div className="p-4"><div className="flex items-start justify-between gap-2">
          <div><p className="font-sans font-bold text-[var(--a-text)]">{p.name}</p>
          <p className="text-xs text-[var(--a-muted)]">{categoryLabels[p.category] ?? p.category} · {p.slug}{p.featured ? " · ★ featured" : ""}</p>
          <p className="text-xs text-[var(--a-muted)]">{p.stockCount === null ? "Stock untracked" : `${p.stockCount} units${p.inStock && p.stockCount <= lowAt ? ` · low (alert at ${lowAt})` : ""}${!p.inStock && p.stockCount > 0 ? " · paused" : ""}`}</p></div>
          <p className="font-sans text-xl font-black text-[var(--a-accent)]">{formatINR(p.price)}</p></div>
          <div className="mt-4 flex flex-wrap gap-2">
            <button className={ghost} onClick={() => edit(p)}>Edit</button>
            <button className={ghost} onClick={() => act(() => post("/api/admin", { action: "product:toggle-stock", slug: p.slug, inStock: !p.inStock }), "Stock updated.")}>{p.inStock ? "Mark out" : "Mark in stock"}</button>
            <button className={`${ghost} !text-[#DC2626]`} onClick={() => confirm(`Delete ${p.name} permanently?`) && act(() => post("/api/admin", { action: "product:delete", slug: p.slug }), "Product deleted.")}>Delete</button>
          </div></div>
      </div>))}</div>
    {!list.length && <p className="text-[var(--a-muted)]">{d.products.length ? "No products match this search." : "No products yet — add your first one with New product."}</p>}
  </>;
}

function Users({ d, act }: { d: Data; act: Act }) {
  const [q, setQ] = useState("");
  const list = d.users.filter((u) => `${u.name} ${u.email} ${u.userId} ${u.city}`.toLowerCase().includes(q.toLowerCase()));
  return <>
    <H title="Users" blurb="Roles are enforced in the database. You cannot demote yourself or the last admin; Google and password accounts can both be admins. Password hashes never leave the server." />
    <input className={`${input} mb-4 max-w-sm`} placeholder="Search users…" value={q} onChange={(e) => setQ(e.target.value)} />
    <div className="space-y-3">{list.map((u) => { const mine = d.orders.filter((o) => o.userId === u.userId); return (
      <div key={u.userId} className={`${card} flex flex-wrap items-center gap-4`}>
        <span className="flex h-11 w-11 items-center justify-center rounded-full bg-[#DCE8DF] font-sans font-black text-[#0B3D2E]">{(u.name || u.email || "?")[0]?.toUpperCase()}</span>
        <div className="min-w-0"><p className="font-semibold text-[var(--a-text)]">{u.name || u.userId} {d.me === u.userId && <span className="text-xs text-[var(--a-accent)]">(you)</span>}</p>
          <p className="truncate text-xs text-[var(--a-muted)]">{u.email} · {u.userId} · {u.googleLinked ? "Google" : "password account"} · joined {formatShortDate(u.createdAt)}</p>
          <p className="text-xs text-[var(--a-muted)]">{[u.phone, u.city, u.state, u.pincode].filter(Boolean).join(" · ") || "No address saved"} · {mine.length} orders · {formatINR(revenue(mine))}</p></div>
        <span className={`ml-auto rounded-full px-3 py-1 text-xs font-black ${u.role === "admin" ? "bg-[#FEF3C7] text-[#92400E]" : "bg-[var(--a-soft)] text-[var(--a-muted)]"}`}>{u.role.toUpperCase()}</span>
        <span className="flex flex-col items-end gap-1">
          {u.role === "admin"
            ? <button className={ghost} disabled={d.me === u.userId} onClick={() => confirm(`Demote ${u.email}?`) && act(() => post("/api/admin/panel", { action: "user:role", userId: u.userId, role: "customer" }), "Admin demoted.")}>Demote</button>
            : <button className={ghost} onClick={() => confirm(`Make ${u.email} an admin?`) && act(() => post("/api/admin/panel", { action: "user:role", userId: u.userId, role: "admin" }), "Admin promoted.")}>Make admin</button>}
          {u.role === "admin" && d.me === u.userId && <span className="text-[11px] text-[var(--a-muted)]">You can&apos;t demote yourself</span>}
        </span>
      </div>); })}{!list.length && <p className="text-[var(--a-muted)]">No users match.</p>}</div>
  </>;
}

function Reviews({ d, act }: { d: Data; act: Act }) {
  return <>
    <H title="Reviews" blurb="New reviews publish immediately; hide anything off-brand here, or delete it for good." />
    <div className="grid gap-4 md:grid-cols-2">{d.reviews.map((r) => (
      <div key={r.id} className={`${card} ${r.approved ? "" : "opacity-60"}`}>
        <p className="text-[var(--a-accent)]">{"★".repeat(Math.min(5, Math.max(0, r.rating || 0)))}<span className="text-[var(--a-text)]/20">{"★".repeat(5 - Math.min(5, Math.max(0, r.rating || 0)))}</span>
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
          <a className="text-xs text-[var(--a-accent)] underline" href={`mailto:${encodeURIComponent(c.email ?? "")}`}>{c.email}</a>
          <span className="text-xs text-[var(--a-muted)]">{formatShortDate(c.createdAt)}</span>
          <span className={`ml-auto rounded-full px-3 py-1 text-[10px] font-black ${c.reply ? "bg-[#DCFCE7] text-[#166534]" : "bg-[#FEF3C7] text-[#92400E]"}`}>{c.reply ? "REPLIED" : "NEW"}</span></div>
        <p className="mt-3 whitespace-pre-wrap text-sm text-[var(--a-text)]">{c.message}</p>
        {c.reply && <p className="mt-3 rounded-lg bg-[var(--a-soft)] p-3 text-sm text-[var(--a-muted)]"><span className="text-[var(--a-accent)]">Your reply: </span>{c.reply}</p>}
        <form className="mt-3 flex flex-wrap gap-2" onSubmit={async (e) => {
            e.preventDefault();
            if (!draft[c.id]?.trim()) return;
            if (await act(() => post("/api/admin", { action: "contact:reply", id: c.id, reply: draft[c.id] }), "Reply saved."))
              setDraft((m) => { const next = { ...m }; delete next[c.id]; return next; });
          }}>
          <input className={`${input} min-w-52 flex-1`} placeholder={c.reply ? "Replace reply…" : "Write a reply…"} value={draft[c.id] ?? ""} onChange={(e) => setDraft({ ...draft, [c.id]: e.target.value })} />
          <button type="submit" className={gold} disabled={!draft[c.id]?.trim()}>Reply</button>
          <button type="button" className={`${ghost} !text-[#DC2626]`} onClick={() => confirm("Delete this message?") && act(() => post("/api/admin/panel", { action: "contact:delete", id: c.id }), "Message deleted.")}>Delete</button>
        </form></div>))}
      {!d.contacts.length && <p className="text-[var(--a-muted)]">Inbox zero.</p>}</div>
  </>;
}

type VendorKind = "accounts" | "signups" | "collections" | "retailers";
const VENDOR_KINDS: Array<{ id: VendorKind; label: string; empty: string }> = [
  { id: "accounts", label: "Portal accounts", empty: "No vendor portal accounts yet." },
  { id: "signups", label: "Vendor signups", empty: "No chai vendors have joined yet." },
  { id: "collections", label: "Collection requests", empty: "No collection requests yet." },
  { id: "retailers", label: "Shops & cafes", empty: "No shops or cafes have enquired yet." },
];
const COLLECTION_LABELS: Record<CollectionStatus, string> = {
  new: "Requested", scheduled: "Confirmed", collected: "Collected", closed: "Closed",
};
const collectionLabel = (s: string) =>
  COLLECTION_LABELS[s as CollectionStatus] ?? (s ? s.replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase()) : "Unknown");
/** Payout amounts keep their paise (formatINR rounds to whole rupees). */
const formatPayout = (n: number) =>
  new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 }).format(n);
/** YYYY-MM-DD as a calendar date, never shifted by the viewer's timezone. */
const formatDateOnly = (iso: string) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || "");
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]))
    .toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "—";
};
const localToday = () => {
  const n = new Date();
  return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, "0")}-${String(n.getDate()).padStart(2, "0")}`;
};

/** Portal accounts, submissions and payout records from
 *  tearx-vendors.vercel.app. Private details and every write go only
 *  through the admin-guarded /api/admin/vendors route. */
function Vendors({ d, act, notify, retry, refreshing }: {
  d: Data; act: Act; notify: (m: string) => void; retry: () => void; refreshing: boolean;
}) {
  const [kind, setKind] = useState<VendorKind>("accounts");
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState("");
  const [drafts, setDrafts] = useState<Record<string, { amount: string; payoutDate: string; period: string; note: string }>>({});
  const v = d.vendors;
  if (!v) return <>
    <H title="Vendors" blurb="Vendor portal accounts and submissions from the TeaRX Vendors site." />
    <div className={card}>
      <p className="text-sm text-[var(--a-muted)]">Vendor data could not be loaded, so this is not an empty list — retry, and if it keeps failing sign out and sign in again.</p>
      <button className={`${gold} mt-4`} disabled={refreshing} onClick={retry}>{refreshing ? "Retrying…" : "Retry"}</button>
    </div></>;
  const accounts = v.accounts ?? [];
  const payouts = v.payouts ?? [];
  const pendingAccounts = accounts.filter((a) => a.approvalStatus === "pending").length;
  const matches = (x: unknown) => JSON.stringify(x).toLowerCase().includes(q.trim().toLowerCase());
  const accountRows = accounts.filter(matches);
  const rows = kind === "accounts" ? [] : v[kind].map((x) => {
    if (kind === "signups") { const r = x as VendorSubmissions["signups"][number]; return { ...r, vendorAccountId: null as string | null, title: r.stallName, details: [["Vendor", r.fullName], ["Area", [r.area, r.city].filter(Boolean).join(", ")], ["Used patti", r.dailyQuantity], ["Collection time", r.collectionTime]] as Array<[string, string | null]>, note: null as string | null, email: null as string | null }; }
    if (kind === "collections") { const r = x as VendorSubmissions["collections"][number]; return { ...r, title: r.fullName, details: [["Area", r.area], ["Ready", r.readyQuantity], ["Preferred date", r.preferredDate ? formatShortDate(r.preferredDate) : null], ["Preferred time", r.preferredTime]] as Array<[string, string | null]>, note: r.notes, email: null as string | null }; }
    const r = x as VendorSubmissions["retailers"][number]; return { ...r, vendorAccountId: null as string | null, title: r.businessName, details: [["Contact", r.fullName], ["Type", r.businessType], ["Area", r.area]] as Array<[string, string | null]>, note: r.interest, email: r.email };
  }).filter(matches);
  const total = v.counts[kind] ?? 0;
  const shownCount = kind === "accounts" ? accounts.length : v[kind].length;
  const run = async (key: string, body: unknown, done: string) => {
    setBusy(key);
    try { return await act(() => post("/api/admin/vendors", body), done); }
    finally { setBusy(""); }
  };
  const setApproval = (a: (typeof accounts)[number], status: VendorApprovalStatus) => {
    const ask = status === "approved"
      ? `Approve ${a.stallName} (${a.fullName}) for the vendor portal?`
      : status === "rejected"
        ? `Reject ${a.stallName} (${a.fullName})? Their portal account will be marked rejected.`
        : `Set ${a.stallName} (${a.fullName}) back to pending?`;
    if (confirm(ask)) run(`approval:${a.id}`, { action: "account:approval", accountId: a.id, status },
      status === "approved" ? "Vendor approved." : status === "rejected" ? "Vendor rejected." : "Vendor set back to pending.");
  };
  const draftOf = (id: string) => drafts[id] ?? { amount: "", payoutDate: localToday(), period: "", note: "" };
  const submitPayout = async (a: (typeof accounts)[number]) => {
    const draft = draftOf(a.id);
    const amount = draft.amount.trim();
    if (!/^\d+(\.\d{1,2})?$/.test(amount) || Number(amount) <= 0) {
      notify("Enter the amount already paid — more than ₹0, at most two decimals."); return;
    }
    if (!draft.payoutDate) { notify("Enter the date the payout was made."); return; }
    if (!confirm(`Record ${formatPayout(Number(amount))} as already paid to ${a.stallName} (${a.fullName}) on ${formatDateOnly(draft.payoutDate)}? This only saves a record — it does not send any money — and there is no edit or delete here.`)) return;
    if (await run(`payout:${a.id}`, {
      action: "payout:create", accountId: a.id, amount, payoutDate: draft.payoutDate,
      period: draft.period.trim() || null, note: draft.note.trim() || null,
    }, "Payout record saved."))
      setDrafts((m) => { const next = { ...m }; delete next[a.id]; return next; });
  };
  const pill = (s: string) => s === "approved" ? "bg-[#DCFCE7] text-[#166534]"
    : s === "rejected" ? "bg-[#FEE2E2] text-[#991B1B]"
    : s === "pending" || s === "new" ? "bg-[#FEF3C7] text-[#92400E]" : "bg-[var(--a-soft)] text-[var(--a-muted)]";
  return <>
    <H title="Vendors" blurb="Vendor portal accounts, chai vendor signups, collection requests and shop enquiries from tearx-vendors.vercel.app, newest first. Phone numbers are never public." />
    <div className="mb-4 flex flex-wrap gap-2" role="group" aria-label="Vendor section">
      {VENDOR_KINDS.map((k) => <button key={k.id} aria-pressed={kind === k.id} onClick={() => { setKind(k.id); setQ(""); }}
        className={kind === k.id ? selectedChip : ghost}>{k.label} ({v.counts[k.id] ?? 0})
        {k.id === "accounts" && pendingAccounts > 0 && <span className="ml-2 rounded-full bg-[#A16207] px-2 py-0.5 text-[10px] font-black text-white">{pendingAccounts} pending</span>}
      </button>)}
    </div>
    <input className={`${input} mb-4 max-w-sm`} placeholder="Search name, phone, area or reference…" value={q} onChange={(e) => setQ(e.target.value)} />
    {total > shownCount && <p className="mb-4 text-xs text-[var(--a-muted)]">Showing the latest {shownCount} of {total}.</p>}
    {kind === "accounts" ? <>
      <div className={`${card} mb-4`}>
        <p className="text-sm text-[var(--a-muted)]">Payouts here are admin-entered records of money <b className="text-[var(--a-text)]">already paid</b> only — recording one does not send money, and there is no balance or formula behind it. TeaRX&rsquo;s 10% is one total pool divided among supplying vendors, not 10% each and not a guaranteed amount for any vendor.</p>
        {(v.counts.payouts ?? 0) > payouts.length && <p className="mt-2 text-xs text-[var(--a-muted)]">Showing the latest {payouts.length} of {v.counts.payouts} payout records.</p>}
      </div>
      <div className="space-y-3">{accountRows.map((a) => {
        const history = payouts.filter((x) => x.vendorAccountId === a.id);
        const draft = draftOf(a.id);
        const setDraft = (patch: Partial<typeof draft>) => setDrafts((m) => ({ ...m, [a.id]: { ...draftOf(a.id), ...patch } }));
        return <div key={a.id} className={card}>
          <div className="flex flex-wrap items-center gap-3">
            <p className="font-semibold text-[var(--a-text)]">{a.stallName}</p>
            <span className="text-xs text-[var(--a-muted)]">{formatShortDate(a.createdAt)}</span>
            <span className={`ml-auto rounded-full px-3 py-1 text-[10px] font-black uppercase ${pill(a.approvalStatus)}`}>{a.approvalStatus}</span>
          </div>
          <dl className="mt-3 grid gap-x-6 gap-y-1.5 text-sm sm:grid-cols-2">
            <div className="flex gap-2"><dt className="shrink-0 text-[var(--a-muted)]">Phone</dt>
              <dd><a className="font-semibold text-[var(--a-accent)] underline" href={`tel:${a.phone.replace(/[^+\d]/g, "")}`}>{a.phone}</a></dd></div>
            <div className="flex gap-2"><dt className="shrink-0 text-[var(--a-muted)]">Email</dt>
              <dd className="min-w-0 truncate"><a className="text-[var(--a-accent)] underline" href={`mailto:${encodeURIComponent(a.email)}`}>{a.email}</a></dd></div>
            {([["Vendor", a.fullName], ["Area", [a.area, a.city].filter(Boolean).join(", ")], ["Used patti", a.dailyQuantity], ["Collection time", a.collectionTime]] as Array<[string, string | null]>)
              .filter(([, val]) => val).map(([label, val]) => (
                <div key={label} className="flex gap-2"><dt className="shrink-0 text-[var(--a-muted)]">{label}</dt><dd className="text-[var(--a-text)]">{val}</dd></div>))}
          </dl>
          <div className="mt-4 flex flex-wrap gap-2">
            {a.approvalStatus !== "approved" && <button className={gold} disabled={busy === `approval:${a.id}`} onClick={() => setApproval(a, "approved")}>Approve</button>}
            {a.approvalStatus !== "rejected" && <button className={`${ghost} !text-[#DC2626]`} disabled={busy === `approval:${a.id}`} onClick={() => setApproval(a, "rejected")}>Reject</button>}
            {a.approvalStatus !== "pending" && <button className={ghost} disabled={busy === `approval:${a.id}`} onClick={() => setApproval(a, "pending")}>Set pending</button>}
            {busy === `approval:${a.id}` && <span className="self-center text-xs text-[var(--a-muted)]">Saving…</span>}
          </div>
          {(a.approvalStatus === "approved" || history.length > 0) && <div className="mt-4 border-t border-[var(--a-border)] pt-4">
            <p className="text-[10px] uppercase tracking-widest text-[var(--a-muted)]">Payout records</p>
            {history.length ? <ul className="mt-2 space-y-1.5 text-sm">{history.map((x) => (
              <li key={x.id} className="flex flex-wrap gap-x-3">
                <b className="text-[var(--a-text)]">{formatPayout(x.amount)}</b>
                <span className="text-[var(--a-muted)]">{formatDateOnly(x.payoutDate)}</span>
                {x.period && <span className="text-[var(--a-muted)]">{x.period}</span>}
                {x.note && <span className="text-[var(--a-muted)]">— {x.note}</span>}
              </li>))}</ul>
              : <p className="mt-2 text-sm text-[var(--a-muted)]">No payout recorded for this vendor yet.</p>}
            {a.approvalStatus === "approved" && <form className="mt-4 grid gap-3 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); submitPayout(a); }}>
              <label className="text-xs text-[var(--a-muted)]">Amount already paid (₹)
                <input className={`${input} mt-1`} inputMode="decimal" placeholder="e.g. 250" value={draft.amount}
                  onChange={(e) => setDraft({ amount: e.target.value })} /></label>
              <label className="text-xs text-[var(--a-muted)]">Date paid
                <input type="date" className={`${input} mt-1`} value={draft.payoutDate}
                  onChange={(e) => setDraft({ payoutDate: e.target.value })} /></label>
              <label className="text-xs text-[var(--a-muted)]">Period (optional)
                <input className={`${input} mt-1`} maxLength={80} placeholder="e.g. December 2026" value={draft.period}
                  onChange={(e) => setDraft({ period: e.target.value })} /></label>
              <label className="text-xs text-[var(--a-muted)]">Note (optional)
                <input className={`${input} mt-1`} maxLength={500} value={draft.note}
                  onChange={(e) => setDraft({ note: e.target.value })} /></label>
              <div><button type="submit" className={gold} disabled={busy === `payout:${a.id}`}>
                {busy === `payout:${a.id}` ? "Saving…" : "Record payout already paid"}</button></div>
            </form>}
          </div>}
        </div>;
      })}
        {!accountRows.length && <p className="text-[var(--a-muted)]">{q.trim() ? "Nothing matches that search." : VENDOR_KINDS[0].empty}</p>}
      </div>
    </> : <div className="space-y-3">{rows.map((r) => {
      const linked = r.vendorAccountId ? accounts.find((a) => a.id === r.vendorAccountId) : undefined;
      return <div key={r.id} className={card}>
        <div className="flex flex-wrap items-center gap-3">
          <p className="font-semibold text-[var(--a-text)]">{r.title}</p>
          <span className="text-xs font-semibold text-[var(--a-accent)]">{r.reference}</span>
          <span className="text-xs text-[var(--a-muted)]">{formatShortDate(r.createdAt)}</span>
          <span className={`ml-auto rounded-full px-3 py-1 text-[10px] font-black uppercase ${pill(r.status)}`}>{kind === "collections" ? collectionLabel(r.status) : r.status}</span>
        </div>
        <dl className="mt-3 grid gap-x-6 gap-y-1.5 text-sm sm:grid-cols-2">
          <div className="flex gap-2"><dt className="shrink-0 text-[var(--a-muted)]">Phone</dt>
            <dd><a className="font-semibold text-[var(--a-accent)] underline" href={`tel:${r.phone.replace(/[^+\d]/g, "")}`}>{r.phone}</a></dd></div>
          {r.email && <div className="flex gap-2"><dt className="shrink-0 text-[var(--a-muted)]">Email</dt>
            <dd className="min-w-0 truncate"><a className="text-[var(--a-accent)] underline" href={`mailto:${encodeURIComponent(r.email)}`}>{r.email}</a></dd></div>}
          {r.details.filter(([, val]) => val).map(([label, val]) => (
            <div key={label} className="flex gap-2"><dt className="shrink-0 text-[var(--a-muted)]">{label}</dt><dd className="text-[var(--a-text)]">{val}</dd></div>))}
        </dl>
        {r.note && <p className="mt-3 whitespace-pre-wrap rounded-lg bg-[var(--a-soft)] p-3 text-sm text-[var(--a-text)]">{r.note}</p>}
        {kind === "collections" && <div className="mt-4 flex flex-wrap items-end gap-3 border-t border-[var(--a-border)] pt-4">
          <label className="text-xs text-[var(--a-muted)]">Collection status
            <select className={`${input} mt-1 w-48`} value={r.status} disabled={busy === `collection:${r.id}`}
              onChange={(e) => { if (e.target.value !== r.status)
                run(`collection:${r.id}`, { action: "collection:status", collectionId: r.id, status: e.target.value },
                  `Collection marked ${collectionLabel(e.target.value)}.`); }}>
              {!(r.status in COLLECTION_LABELS) && <option value={r.status}>{collectionLabel(r.status)}</option>}
              {(Object.keys(COLLECTION_LABELS) as CollectionStatus[]).map((x) => <option key={x} value={x}>{COLLECTION_LABELS[x]}</option>)}
            </select></label>
          <p className="pb-2.5 text-xs text-[var(--a-muted)]">
            {busy === `collection:${r.id}` ? "Saving…"
              : r.vendorAccountId ? `Portal request${linked ? ` · ${linked.stallName}` : ""}` : "Public form request"}
          </p>
        </div>}
      </div>;
    })}
      {!rows.length && <p className="text-[var(--a-muted)]">{q.trim() ? "Nothing matches that search." : VENDOR_KINDS.find((k) => k.id === kind)?.empty}</p>}
    </div>}
  </>;
}

function ContentEditor({ content, act, groups, title, blurb }: {
  content: SiteContent; act: Act; groups: string[]; title: string; blurb: string;
}) {
  // Local state + baseline (no content-derived key): a COD toggle or refresh
  // re-render can never discard unsaved edits, and a successful publish
  // resets both to the saved normalised values so it stops looking dirty.
  const [v, setV] = useState<SiteContent>(content);
  const [baseline, setBaseline] = useState<SiteContent>(content);
  const [busy, setBusy] = useState(false);
  const fields = CONTENT_FIELDS.filter((f) => groups.includes(f.group));
  const [group, setGroup] = useState("all");
  const [q, setQ] = useState("");
  // Mirror the server: short fields trim + collapse whitespace; long fields
  // trim only, keeping their line breaks.
  const norm = (f: (typeof fields)[number], value: string) =>
    f.long ? (value ?? "").replace(/\r\n?/g, "\n").trim() : (value ?? "").trim().replace(/\s+/g, " ");
  const dirty = fields.filter((f) => norm(f, v[f.key]) !== norm(f, baseline[f.key]));
  // Fresh server content (refresh / COD toggle) is adopted only when there
  // is nothing unsaved to lose.
  const [seen, setSeen] = useState(content);
  if (content !== seen) { setSeen(content); if (!dirty.length) { setV(content); setBaseline(content); } }
  const save = async () => {
    if (!dirty.length) return;
    const saved = Object.fromEntries(dirty.map((f) => [f.key, norm(f, v[f.key])]));
    setBusy(true);
    try {
      const ok = await act(() => post("/api/admin/panel", { action: "content:save", values: saved }),
        "Live on the site (pages within ~30s; search titles within about a minute).");
      if (ok) { setV((m) => ({ ...m, ...saved })); setBaseline((m) => ({ ...m, ...saved })); }
    } finally { setBusy(false); }
  };
  return <>
    <div className="flex flex-wrap items-start justify-between gap-3"><H title={title} blurb={blurb} />
      <button className={gold} disabled={!dirty.length || busy} onClick={save}>{busy ? "Publishing…" : dirty.length ? `Publish ${dirty.length} change${dirty.length > 1 ? "s" : ""}` : "No changes"}</button></div>
    {groups.length > 1 && <div className="mb-4 flex flex-wrap items-end gap-3">
      <label className="text-xs font-semibold text-[var(--a-muted)]">Section
        <select className={`${input} mt-1.5 w-56 font-normal`} value={group} onChange={(e) => setGroup(e.target.value)}>
          <option value="all">All sections ({fields.length} fields)</option>
          {groups.map((g) => <option key={g} value={g}>{g}{dirty.some((f) => f.group === g) ? " • unsaved" : ""}</option>)}
        </select></label>
      <label className="min-w-56 flex-1 text-xs font-semibold text-[var(--a-muted)]">Search fields
        <input className={`${input} mt-1.5 font-normal`} placeholder="Search labels or current text — e.g. chai, SEO, step 3…" value={q} onChange={(e) => setQ(e.target.value)} /></label>
      {(q || group !== "all") && <button className={ghost} onClick={() => { setQ(""); setGroup("all"); }}>Clear</button>}
    </div>}
    {(() => {
      const needle = q.trim().toLowerCase();
      const shown = fields.filter((f) => (group === "all" || f.group === group)
        && (!needle || `${f.group} ${f.label} ${f.key} ${baseline[f.key]}`.toLowerCase().includes(needle)));
      if (!shown.length) return <p className="text-sm text-[var(--a-muted)]">No fields match{dirty.length ? ` — your ${dirty.length} unsaved change${dirty.length > 1 ? "s are" : " is"} still kept, clear the filter to see ${dirty.length > 1 ? "them" : "it"}` : ""}.</p>;
      return groups.filter((g) => shown.some((f) => f.group === g)).map((g) => (
      <div key={g} className={`${card} mb-4`}>
        <h2 className="mb-4 font-sans text-lg font-bold text-[var(--a-accent)]">{g}</h2>
        <div className="grid gap-4 md:grid-cols-2">{shown.filter((f) => f.group === g).map((f) => (
          <label key={f.key} className={`text-xs font-semibold text-[var(--a-muted)] ${f.long ? "md:col-span-2" : ""}`}>{f.label}
            {f.long
              ? <textarea rows={f.key === "about_body" ? 8 : /_body$|_items$/.test(f.key) ? 6 : 3} className={`${input} mt-1.5 font-normal`} value={v[f.key]} onChange={(e) => setV({ ...v, [f.key]: e.target.value })} />
              : <input className={`${input} mt-1.5 font-normal`} value={v[f.key]} onChange={(e) => setV({ ...v, [f.key]: e.target.value })} />}
          </label>))}</div>
      </div>));
    })()}
  </>;
}

function Settings({ d, act }: { d: Data; act: Act }) {
  const content = d.content!;
  const rules = storeRulesFromContent(content);
  const [busy, setBusy] = useState("");
  const saveRule = async (key: string, value: string, done: string) => {
    setBusy(key);
    try { return await act(() => post("/api/admin/panel", { action: "content:save", values: { [key]: value } }), done); }
    finally { setBusy(""); }
  };
  const toggles = [
    { key: "cod_enabled", name: "Cash on Delivery", on: rules.codEnabled, note: "enforced in checkout UI and on the server" },
    { key: "card_enabled", name: "Card payments", on: rules.cardEnabled, note: "enforced in checkout UI and on the server" },
  ];
  return <>
    <H title="Store rules" blurb="Payment methods, shipping and stock alerts. Every rule is validated and enforced on the server, not just hidden in the UI." />
    {!rules.codEnabled && !rules.cardEnabled && <p role="alert" className="mb-4 rounded-xl border border-[#A16207]/40 bg-[#A16207]/10 px-4 py-3 text-sm">
      Both payment methods are off — checkout is closed and the server rejects new orders until you turn one back on.</p>}
    <div className="mb-4 grid gap-4 lg:grid-cols-2">{toggles.map((t) => (
      <div key={t.key} className={`${card} flex flex-wrap items-center gap-4`}>
        <div><h2 className="font-sans text-lg font-bold text-[var(--a-text)]">{t.name}</h2>
          <p className="text-sm text-[var(--a-muted)]">Currently <b className={t.on ? "text-[#176B52]" : "text-[#DC2626]"}>{t.on ? "ON" : "OFF"}</b> — {t.note}.</p></div>
        <button className={`${gold} ml-auto`} disabled={Boolean(busy)}
          onClick={() => saveRule(t.key, t.on ? "false" : "true", `${t.name} turned ${t.on ? "off" : "on"}.`)}>
          {busy === t.key ? "Saving…" : `Turn ${t.on ? "off" : "on"}`}</button>
      </div>))}
    </div>
    <RuleNumbers content={content} busy={busy} save={async (values) => {
      setBusy("numbers");
      try { return await act(() => post("/api/admin/panel", { action: "content:save", values }), "Shipping and stock rules saved."); }
      finally { setBusy(""); }
    }} />
    <ContentEditor content={content} act={act} groups={["Settings"]} title="Store settings"
      blurb="Store name, contact email and Instagram feed the header, footer, hero, help and contact pages. Page words and SEO live in Site Content." />
    <div className={card}><h2 className="font-sans font-bold text-[var(--a-text)]">Honest limits</h2>
      <p className="mt-2 text-sm leading-relaxed text-[var(--a-muted)]">
        Editable now: navigation, all home sections and stats, the 7 process steps, guides (3 fixed cards),
        journal (4 fixed entries), legal/cookie text, reviews headings, 404, checkout heading, footer and SEO
        titles/descriptions (search titles refresh within about a minute). Still in code (ask Muse to change):
        links and page layout, images, product categories themselves, auth/cart/account and form-error wording,
        the Hindi nav labels (Hindi still overrides your English nav), and the payment flow itself.
        Stock counts are optional per product — empty means untracked. Contact replies are stored, not emailed.</p></div>
  </>;
}

const RULE_NUMBERS = [
  { key: "shipping_fee_inr", label: "Shipping fee (₹)", max: MAX_SHIPPING_FEE_INR, hint: "0 = free shipping (the current shipped setting). Whole rupees." },
  { key: "free_shipping_threshold_inr", label: "Free shipping from (₹)", max: MAX_FREE_SHIPPING_THRESHOLD_INR, hint: "0 = no threshold, so a set fee always applies. Otherwise orders at or above this ship free." },
  { key: "low_stock_threshold", label: "Low-stock alert at (units)", max: MAX_LOW_STOCK_THRESHOLD, hint: "Tracked products at or below this show LOW in Products and Overview. 0 turns low alerts off." },
] as const;

function RuleNumbers({ content, busy, save }: {
  content: SiteContent; busy: string; save: (values: Record<string, string>) => Promise<boolean>;
}) {
  const from = (c: SiteContent) => Object.fromEntries(RULE_NUMBERS.map((r) => [r.key, c[r.key]])) as Record<string, string>;
  const [v, setV] = useState(() => from(content));
  const [baseline, setBaseline] = useState(() => from(content));
  const dirty = RULE_NUMBERS.filter((r) => v[r.key].trim() !== baseline[r.key].trim());
  const [seen, setSeen] = useState(content);
  if (content !== seen) { setSeen(content); if (!dirty.length) { setV(from(content)); setBaseline(from(content)); } }
  const invalid = RULE_NUMBERS.filter((r) => !/^\d+$/.test(v[r.key].trim()) || Number(v[r.key]) > r.max);
  const publish = async () => {
    const values = Object.fromEntries(dirty.map((r) => [r.key, String(Number(v[r.key]))]));
    if (await save(values)) { setV((m) => ({ ...m, ...values })); setBaseline((m) => ({ ...m, ...values })); }
  };
  return <div className={`${card} mb-4`}>
    <div className="flex flex-wrap items-start justify-between gap-3">
      <h2 className="font-sans text-lg font-bold text-[var(--a-text)]">Shipping &amp; stock alerts</h2>
      <button className={gold} disabled={!dirty.length || Boolean(invalid.length) || Boolean(busy)} onClick={publish}>
        {busy === "numbers" ? "Saving…" : dirty.length ? "Save rules" : "No changes"}</button>
    </div>
    <div className="mt-4 grid gap-4 md:grid-cols-3">{RULE_NUMBERS.map((r) => (
      <label key={r.key} className="text-xs font-semibold text-[var(--a-muted)]">{r.label}
        <input type="number" min="0" max={r.max} step="1" className={`${input} mt-1.5 font-normal`} value={v[r.key]}
          onChange={(e) => setV({ ...v, [r.key]: e.target.value })} />
        <span className="mt-1 block font-normal">{invalid.includes(r) ? <span className="text-[#DC2626]">Whole number, 0–{r.max}.</span> : r.hint}</span>
      </label>))}
    </div>
  </div>;
}
