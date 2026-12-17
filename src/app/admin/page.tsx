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
import { LayoutGrid, ShoppingBag, Package, Users as UsersIcon, Star, Inbox, Store, FileText, Settings as SettingsIcon, Search, Bell, Plus, RefreshCw, CalendarDays, ClipboardList, Coins, Download, Layers, Leaf, MapPin, PackageCheck, Phone, Printer, Route, TriangleAlert, Truck } from "lucide-react";
import { useAuth } from "@/components/auth/AuthProvider";
import AccountModal from "@/components/auth/AccountModal";
import BrandLogo from "@/components/ui/BrandLogo";
import TeaLoading from "@/components/ui/TeaLoading";
import VendorNextPack, { VendorBadges, type NextPackView } from "@/components/admin/VendorNextPack";
import DeliveryAdmin from "@/components/admin/DeliveryAdmin";
import type { AdminDeliveryData } from "@/app/api/admin/delivery/route";
import { categoryLabels } from "@/lib/data/products";
import { CONTENT_EDITOR_GROUPS, CONTENT_FIELDS, type SiteContent } from "@/lib/site-content";
import { MAX_FREE_SHIPPING_THRESHOLD_INR, MAX_LOW_STOCK_THRESHOLD, MAX_SHIPPING_FEE_INR, MAX_STOCK_COUNT, storeRulesFromContent } from "@/lib/store-rules";
import { formatINR, formatShortDate, ORDER_STATUS_LABELS } from "@/lib/utils";
import { allocateCoins, coinBalance, coinsToInr, poolCoinsForOrderTotal, REDEMPTION_BLOCK_COINS } from "@/lib/coins";
import type { Category, CollectionStatus, ContactMessage, Order, OrderStatus, Product, VendorApprovalStatus, VendorSubmissions } from "@/lib/types";

type Tab = "overview" | "orders" | "products" | "users" | "reviews" | "contacts" | "vendors" | "delivery" | "content" | "settings";
interface AdminUser { userId: string; name: string; email: string; phone: string; city: string; state: string; pincode: string; role: string; googleLinked: boolean; createdAt: string }
interface AdminReview { id: string; userId: string; name: string; productSlug: string | null; rating: number; body: string; approved: boolean; createdAt: string }
interface Data { orders: Order[]; products: Product[]; contacts: ContactMessage[]; users: AdminUser[]; reviews: AdminReview[]; content: SiteContent | null; me: string | null; vendors: VendorSubmissions | null; delivery: AdminDeliveryData | null }

const TABS = [
  { id: "overview", label: "Overview", icon: LayoutGrid, group: "Store" }, { id: "orders", label: "Orders", icon: ShoppingBag, group: "Store" },
  { id: "products", label: "Products", icon: Package, group: "Store" }, { id: "users", label: "Users", icon: UsersIcon, group: "Store" },
  { id: "reviews", label: "Reviews", icon: Star, group: "Engage" }, { id: "contacts", label: "Inbox", icon: Inbox, group: "Engage" },
  { id: "vendors", label: "Vendors", icon: Store, group: "Engage" }, { id: "delivery", label: "Delivery", icon: Truck, group: "Engage" },
  { id: "content", label: "Site Content", icon: FileText, group: "Website" }, { id: "settings", label: "Settings", icon: SettingsIcon, group: "Website" },
] as const;
const STATUSES = Object.keys(ORDER_STATUS_LABELS) as OrderStatus[];
const card = "rounded-xl border border-[var(--a-border)] bg-[var(--a-card)] p-5 shadow-[0_1px_2px_rgb(16_29_23/0.04)]";
const input = "min-h-11 w-full rounded-lg border border-[var(--a-border)] bg-[var(--a-card)] px-3.5 py-2.5 text-sm text-[var(--a-text)] outline-none placeholder:text-[var(--a-muted)] focus:border-[#176B52]";
const gold = "inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-lg bg-[#145C46] px-5 py-2.5 text-sm font-semibold text-white shadow-[inset_0_1px_0_rgb(255_255_255/0.16)] hover:bg-[#176B52] disabled:cursor-not-allowed disabled:opacity-50";
const ghost = "inline-flex min-h-11 cursor-pointer items-center justify-center rounded-lg border border-[var(--a-border)] bg-[var(--a-card)] px-4 py-2 text-[13px] font-medium text-[var(--a-text)] hover:bg-[var(--a-soft)] disabled:cursor-not-allowed disabled:opacity-40";
/** Selected pill/chip: theme vars, so it stays high-contrast in dark too. */
const selectedChip = "inline-flex min-h-11 cursor-pointer items-center justify-center rounded-lg bg-[#145C46] px-4 py-2 text-[13px] font-medium text-white";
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
  if (authed === null) return <Shell><TeaLoading label="Loading the TeaRX control room…" className="min-h-screen" /></Shell>;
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
      className={`min-h-9 cursor-pointer rounded-md px-3 text-xs font-semibold capitalize transition ${choice === t ? "bg-[#145C46] text-white" : "text-[var(--a-muted)] hover:text-[var(--a-text)]"}`}>{t}</button>)}
  </div>;
}

function Dashboard({ onLogout }: { onLogout: () => void }) {
  const [tab, setTab] = useState<Tab>("overview");
  const [d, setD] = useState<Data>({ orders: [], products: [], contacts: [], users: [], reviews: [], content: null, me: null, vendors: null, delivery: null });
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
        ["Vendors", "/api/admin/vendors"], ["Delivery", "/api/admin/delivery"],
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
      const [o, pr, c, panel, v, del] = ok;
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
        delivery: del ? ((del.delivery as AdminDeliveryData) ?? null) : prev.delivery,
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
            <p className="mb-1 mt-4 hidden px-3 text-[11px] font-semibold uppercase tracking-widest text-emerald-100/65 lg:block">{group}</p>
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
        <div className="sticky top-0 z-20 flex min-h-16 flex-wrap items-center gap-3 border-b border-[var(--a-border)] bg-[var(--a-card)]/85 px-4 py-2 backdrop-blur-md sm:px-8">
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
        {loading ? <TeaLoading label="Loading store data…" className="min-h-[50vh] rounded-3xl" /> : <>
          {tab === "overview" && <Overview d={d} go={setTab}
            onAddProduct={() => { setStartNewProduct(true); setTab("products"); }}
            onManageOrder={(id) => { setOrderQ(id); setOrderStatus("all"); setOpenOrder(id); setTab("orders"); }} />}
          {tab === "orders" && <Orders d={d} act={act} q={orderQ} setQ={setOrderQ} status={orderStatus} setStatus={setOrderStatus} open={openOrder} setOpen={setOpenOrder} />}
          {tab === "products" && <Products d={d} act={act} notify={setMsg} startNew={startNewProduct} onStartNewConsumed={() => setStartNewProduct(false)} />}
          {tab === "users" && <Users d={d} act={act} />}
          {tab === "reviews" && <Reviews d={d} act={act} />}
          {tab === "contacts" && <Contacts d={d} act={act} />}
          {tab === "vendors" && <Vendors d={d} act={act} notify={setMsg} retry={reload} refreshing={refreshing} />}
          {tab === "delivery" && <DeliveryAdmin delivery={d.delivery} act={act} />}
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

/* ================= TeaRX vendor operations centre =================
 * Real rows only, all through the admin-guarded /api/admin/vendors route:
 * portal accounts, signups, collection requests, shop enquiries, batches,
 * admin-entered payout records, the TeaRX Coins ledger and the admin
 * audit trail. No GPS or live tracking, no invented yields/CO2 — a
 * planned date is a plan,
 * an actual quantity is what an admin recorded, and private notes stay
 * labelled private. */
type VSignup = VendorSubmissions["signups"][number];
type VCollection = VendorSubmissions["collections"][number];
type VRetailer = VendorSubmissions["retailers"][number];
type VAccount = NonNullable<VendorSubmissions["accounts"]>[number];
type VBatch = NonNullable<VendorSubmissions["batches"]>[number];
type VendorView = "overview" | "collections" | "route" | "agenda" | "accounts" | "coins" | "signups" | "shops" | "batches" | "activity" | NextPackView;
type Quick = "all" | "new" | "today" | "tomorrow" | "overdue" | "unassigned" | "unscheduled" | "high" | "week" | "collected";

const COLLECTION_LABELS: Record<CollectionStatus, string> = {
  new: "Requested", scheduled: "Confirmed", collected: "Collected", closed: "Closed",
};
const COLLECTION_STATUSES = Object.keys(COLLECTION_LABELS) as CollectionStatus[];
const SIGNUP_STATUSES = ["new", "contacted", "active", "paused", "closed"];
const SHOP_STATUSES = ["new", "contacted", "stocking", "closed"];
const BATCH_STATUSES = ["planned", "in_production", "drying", "ready", "closed"];
const PRIORITIES = ["low", "normal", "high", "urgent"];
const ACTUAL_UNITS = ["kg", "g", "bag", "bucket"];
const vCard = "rounded-xl border border-[var(--a-border)] bg-[var(--a-card)] p-5 shadow-[0_1px_2px_rgb(16_29_23/0.04)]";
const vLabel = "block text-xs font-medium text-[var(--a-muted)]";
const vEyebrow = "font-mono text-[11px] font-medium uppercase tracking-[0.08em] text-[var(--a-muted)]";
const titleCase = (s: string) => (s ? s.replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase()) : "Unknown");
const collectionLabel = (s: string) => COLLECTION_LABELS[s as CollectionStatus] ?? titleCase(s);
const isActive = (c: VCollection) => c.status !== "collected" && c.status !== "closed";
/** Payout amounts keep their paise (formatINR rounds to whole rupees). */
const formatPayout = (n: number) =>
  new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 }).format(n);
/** YYYY-MM-DD as a calendar date, never shifted by the viewer's timezone. */
const formatDateOnly = (iso: string) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || "");
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]))
    .toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "—";
};
const isoOf = (n: Date) => `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, "0")}-${String(n.getDate()).padStart(2, "0")}`;
const localToday = () => isoOf(new Date());
const addDaysIso = (iso: string, days: number) => {
  const [y, m, d] = iso.split("-").map(Number);
  return isoOf(new Date(y, m - 1, d + days));
};
/** Monday–Sunday week containing today, for "collected this week". */
const weekRange = (today: string) => {
  const [y, m, d] = today.split("-").map(Number);
  const dow = (new Date(y, m - 1, d).getDay() + 6) % 7; // Mon = 0
  const start = addDaysIso(today, -dow);
  return { start, end: addDaysIso(start, 6) };
};
/** Digits only, last 10 — so +91 / 0 prefixes still match the same phone. */
const normPhone = (p: string) => { const d = (p || "").replace(/\D/g, ""); return d.length > 10 ? d.slice(-10) : d; };
const htmlEsc = (v: unknown) => String(v ?? "").replace(/[&<>"']/g, (c) =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c] as string));
/** Actual recorded quantities grouped by their own unit — never converted,
 *  because a bag or bucket has no honest fixed weight here. */
const unitTotals = (rows: VCollection[]) => {
  const m = new Map<string, number>();
  for (const c of rows) if (c.actualQuantity !== null && c.actualQuantity !== undefined && c.actualUnit)
    m.set(c.actualUnit, (m.get(c.actualUnit) ?? 0) + Number(c.actualQuantity));
  return [...m.entries()].sort((a, b) => ACTUAL_UNITS.indexOf(a[0]) - ACTUAL_UNITS.indexOf(b[0]));
};
const fmtQty = (n: number) => new Intl.NumberFormat("en-IN", { maximumFractionDigits: 3 }).format(n);
/** Client-side CSV of rows the admin already holds; formula injection safe. */
function downloadCsv(name: string, rows: unknown[][]) {
  const esc = (v: unknown) => {
    let t = String(v ?? "");
    if (/^[=+\-@\t\r]/.test(t)) t = `'${t}`;
    return `"${t.replace(/"/g, '""')}"`;
  };
  const url = URL.createObjectURL(new Blob(["\uFEFF" + rows.map((r) => r.map(esc).join(",")).join("\r\n")], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a"); a.href = url; a.download = name; a.click();
  URL.revokeObjectURL(url);
}
const vPill = (s: string) =>
  ["approved", "collected", "active", "stocking", "ready", "paid"].includes(s) ? "bg-[var(--a-ok-bg)] text-[var(--a-ok)]"
  : ["rejected", "urgent"].includes(s) ? "bg-[var(--a-bad-bg)] text-[var(--a-bad)]"
  : ["pending", "new", "high"].includes(s) ? "bg-[var(--a-warn-bg)] text-[var(--a-warn)]"
  : ["scheduled", "contacted", "in_production", "drying", "planned"].includes(s) ? "bg-[var(--a-info-bg)] text-[var(--a-info)]"
  : "bg-[var(--a-soft)] text-[var(--a-muted)]";
const Pill = ({ s, label }: { s: string; label?: string }) => (
  <span className={`inline-flex shrink-0 items-center gap-1.5 rounded-md px-2 py-0.5 text-[11px] font-medium ${vPill(s)}`}><span aria-hidden className="h-1.5 w-1.5 rounded-full bg-current" />{label ?? titleCase(s)}</span>
);
const telHref = (p: string) => `tel:${p.replace(/[^+\d]/g, "")}`;
/** Area text only ever goes to Maps — never a phone, note or name. */
const mapHref = (area: string) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(area)}`;
const groupBy = <T,>(rows: T[], key: (r: T) => string) => {
  const m = new Map<string, T[]>();
  for (const r of rows) { const k = key(r); m.set(k, [...(m.get(k) ?? []), r]); }
  return [...m.entries()];
};

function Vendors({ d, act, notify, retry, refreshing }: {
  d: Data; act: Act; notify: (m: string) => void; retry: () => void; refreshing: boolean;
}) {
  const [view, setView] = useState<VendorView>("overview");
  const [q, setQ] = useState("");
  const [quick, setQuick] = useState<Quick>("all");
  const [sort, setSort] = useState("planned");
  const [layout, setLayout] = useState<"pipeline" | "list">("pipeline");
  const [accountFilter, setAccountFilter] = useState("all");
  const [busy, setBusy] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [openId, setOpenId] = useState("");
  const [cDrafts, setCDrafts] = useState<Record<string, Record<string, string>>>({});
  const [eDrafts, setEDrafts] = useState<Record<string, Record<string, string>>>({});
  const [payoutDrafts, setPayoutDrafts] = useState<Record<string, { amount: string; payoutDate: string; period: string; note: string }>>({});
  const [bulk, setBulk] = useState<Record<string, string>>({});
  const [newBatch, setNewBatch] = useState<Record<string, string>>({ code: "", batchDate: localToday(), status: "planned", note: "" });
  const [batchDrafts, setBatchDrafts] = useState<Record<string, Record<string, string>>>({});
  const [adjustDraft, setAdjustDraft] = useState({ accountId: "", direction: "add", coins: "", reason: "" });
  const v = d.vendors;
  if (!v) return <>
    <H title="Vendors" blurb="Vendor portal accounts and submissions from the TeaRX Vendors site." />
    <div className={vCard}>
      <p className="text-sm text-[var(--a-muted)]">Vendor data could not be loaded, so this is not an empty list — retry, and if it keeps failing sign out and sign in again.</p>
      <button className={`${gold} mt-4`} disabled={refreshing} onClick={retry}>{refreshing ? "Retrying…" : "Retry"}</button>
    </div></>;

  const accounts = v.accounts ?? [], payouts = v.payouts ?? [], batches = v.batches ?? [], audit = v.audit ?? [];
  const today = localToday(), tomorrow = addDaysIso(today, 1), week = weekRange(today);
  const needle = q.trim().toLowerCase();
  const hit = (...parts: Array<string | null | undefined>) => !needle || parts.filter(Boolean).join(" ").toLowerCase().includes(needle);
  const accountOf = (id: string | null) => (id ? accounts.find((a) => a.id === id) : undefined);
  const batchOf = (id: string | null | undefined) => (id ? batches.find((b) => b.id === id) : undefined);
  const adminNames = [...new Set(d.users.filter((u) => u.role === "admin").map((u) => u.name).filter(Boolean))];

  const run = async (key: string, body: unknown, done: string) => {
    setBusy(key);
    try { return await act(() => post("/api/admin/vendors", body), done); }
    finally { setBusy(""); }
  };

  /* ---- real command counts (loaded rows; truncation is called out) ---- */
  const cols = v.collections;
  const quickTest: Record<Quick, (c: VCollection) => boolean> = {
    all: () => true,
    new: (c) => c.status === "new",
    today: (c) => isActive(c) && c.plannedDate === today,
    tomorrow: (c) => isActive(c) && c.plannedDate === tomorrow,
    overdue: (c) => isActive(c) && Boolean(c.plannedDate) && (c.plannedDate as string) < today,
    unassigned: (c) => isActive(c) && !c.assignee,
    unscheduled: (c) => isActive(c) && !c.plannedDate,
    high: (c) => isActive(c) && (c.priority === "high" || c.priority === "urgent"),
    week: (c) => c.status === "collected" && Boolean(c.collectedDate) && (c.collectedDate as string) >= week.start && (c.collectedDate as string) <= week.end,
    collected: (c) => c.status === "collected",
  };
  const countQ = (k: Quick) => cols.filter(quickTest[k]).length;
  const followUps = [
    ...accounts.filter((a) => a.approvalStatus !== "rejected").map((a) => ({ id: a.id, date: a.followUpDate, label: `${a.stallName} (${a.fullName})`, kind: "Portal account", view: "accounts" as VendorView })),
    ...v.signups.filter((s) => s.status !== "closed").map((s) => ({ id: s.id, date: s.followUpDate, label: `${s.stallName} (${s.fullName})`, kind: "Signup", view: "signups" as VendorView })),
    ...v.retailers.filter((r) => r.status !== "closed").map((r) => ({ id: r.id, date: r.followUpDate, label: r.businessName, kind: "Shop", view: "shops" as VendorView })),
  ].filter((f) => f.date) as Array<{ id: string; date: string; label: string; kind: string; view: VendorView }>;
  const overdueFollowUps = followUps.filter((f) => f.date < today).length;
  const payoutTotal = payouts.reduce((s, p) => s + Number(p.amount || 0), 0);
  const actual = unitTotals(cols.filter((c) => c.status === "collected"));
  const pendingAccounts = accounts.filter((a) => a.approvalStatus === "pending").length;

  /* ---- filtered / sorted rows ---- */
  const colHit = (c: VCollection) => hit(c.fullName, c.phone, c.reference, c.area, c.routeLabel, c.assignee, accountOf(c.vendorAccountId)?.stallName);
  const prioRank = (c: VCollection) => PRIORITIES.indexOf(c.priority || "normal");
  const sortCols = (rows: VCollection[]) => [...rows].sort((a, b) =>
    sort === "newest" ? b.createdAt.localeCompare(a.createdAt)
    : sort === "oldest" ? a.createdAt.localeCompare(b.createdAt)
    : sort === "area" ? (a.area || "").localeCompare(b.area || "") || (a.plannedDate ?? "9999").localeCompare(b.plannedDate ?? "9999")
    : sort === "priority" ? prioRank(b) - prioRank(a) || (a.plannedDate ?? "9999").localeCompare(b.plannedDate ?? "9999")
    : (a.plannedDate ?? "9999-99-99").localeCompare(b.plannedDate ?? "9999-99-99")
      || (a.plannedTime ?? "99").localeCompare(b.plannedTime ?? "99") || prioRank(b) - prioRank(a));
  const filteredCols = sortCols(cols.filter((c) => colHit(c) && quickTest[quick](c)));
  const searchedCols = sortCols(cols.filter(colHit));
  const filteredAccounts = accounts.filter((a) => (accountFilter === "all" || a.approvalStatus === accountFilter)
    && hit(a.fullName, a.stallName, a.phone, a.area, a.city, a.email));
  const filteredSignups = v.signups.filter((s) => hit(s.fullName, s.stallName, s.phone, s.reference, s.area, s.city));
  const filteredShops = v.retailers.filter((r) => hit(r.fullName, r.businessName, r.phone, r.reference, r.area, r.email));
  const filteredBatches = batches.filter((b) => hit(b.code, b.status));
  const filteredAudit = audit.filter((a) => hit(a.summary, a.action, a.entityType));

  /* Duplicate phones across every vendor surface (digits, last 10). */
  const phoneMap = new Map<string, string[]>();
  const notePhone = (phone: string, label: string) => {
    const k = normPhone(phone); if (k.length >= 7) phoneMap.set(k, [...(phoneMap.get(k) ?? []), label]);
  };
  accounts.forEach((a) => notePhone(a.phone, `Portal account · ${a.stallName}`));
  v.signups.forEach((s) => notePhone(s.phone, `Signup · ${s.stallName} (${s.reference})`));
  cols.forEach((c) => notePhone(c.phone, `Collection · ${c.fullName} (${c.reference})`));
  v.retailers.forEach((r) => notePhone(r.phone, `Shop · ${r.businessName} (${r.reference})`));
  const dupesOf = (phone: string) => { const l = phoneMap.get(normPhone(phone)) ?? []; return l.length > 1 ? l : []; };

  const go = (next: VendorView, k: Quick = "all") => { setView(next); setQuick(k); };
  const goCollection = (id: string) => { setQ(""); setQuick("all"); setLayout("list"); setOpenId(id); setView("collections"); };
  const truncated = ([
    ["collections", v.counts.collections, cols.length], ["accounts", v.counts.accounts, accounts.length],
    ["signups", v.counts.signups, v.signups.length], ["shops", v.counts.retailers, v.retailers.length],
    ["payout records", v.counts.payouts, payouts.length], ["batches", v.counts.batches ?? batches.length, batches.length],
    ["activity entries", v.counts.audit ?? audit.length, audit.length],
  ] as Array<[string, number, number]>).filter(([, total, shown]) => total > shown);

  /* ---- collection editor ---- */
  const cDraftOf = (c: VCollection): Record<string, string> => cDrafts[c.id] ?? {
    status: c.status, plannedDate: c.plannedDate ?? "", plannedTime: (c.plannedTime ?? "").slice(0, 5),
    assignee: c.assignee ?? "", routeLabel: c.routeLabel ?? "", priority: c.priority || "normal",
    adminNote: c.adminNote ?? "", conditionNote: c.conditionNote ?? "",
    actualQuantity: c.actualQuantity === null || c.actualQuantity === undefined ? "" : String(c.actualQuantity),
    actualUnit: c.actualUnit ?? "", collectedDate: c.collectedDate ?? "", batchId: c.batchId ?? "",
  };
  const saveCollection = async (c: VCollection) => {
    const t = cDraftOf(c);
    const qty = t.actualQuantity.trim();
    if (qty && (!/^\d+(\.\d{1,3})?$/.test(qty) || Number(qty) <= 0)) { notify("Actual quantity must be a number above 0, or left blank."); return; }
    if (qty && !t.actualUnit) { notify("Pick the unit for the actual quantity — kg, g, bag or bucket."); return; }
    if (t.status === "collected" && !t.collectedDate) { notify("Add the collected date before marking this collected."); return; }
    if (await run(`col:${c.id}`, {
      action: "collection:route", collectionId: c.id, status: t.status,
      plannedDate: t.plannedDate || null, plannedTime: t.plannedTime || null,
      assignee: t.assignee.trim() || null, routeLabel: t.routeLabel.trim() || null,
      priority: t.priority, adminNote: t.adminNote.trim() || null,
      conditionNote: t.conditionNote.trim() || null,
      actualQuantity: qty ? Number(qty) : null, actualUnit: qty ? t.actualUnit : null,
      collectedDate: t.collectedDate || null,
      batchId: t.status === "collected" ? t.batchId || null : null,
    }, "Collection saved.")) setCDrafts((m) => { const n = { ...m }; delete n[c.id]; return n; });
  };
  const quickMove = (c: VCollection, status: string) =>
    run(`col:${c.id}`, { action: "collection:status", collectionId: c.id, status }, `Collection marked ${collectionLabel(status)}.`);

  const collectionEditor = (c: VCollection) => {
    const t = cDraftOf(c);
    const set = (patch: Record<string, string>) => setCDrafts((m) => ({ ...m, [c.id]: { ...cDraftOf(c), ...patch } }));
    const linked = accountOf(c.vendorAccountId);
    return <form className="mt-4 rounded-xl border border-[var(--a-border)] bg-[var(--a-soft)]/60 p-4"
      aria-label={`Edit collection ${c.reference}`}
      onSubmit={(e) => { e.preventDefault(); saveCollection(c); }}>
      <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--a-muted)]">
        <span>{c.vendorAccountId ? `Portal request${linked ? ` · ${linked.stallName}` : ""}` : "Public form request"} · asked {formatShortDate(c.createdAt)}</span>
        {c.preferredDate && <span>· vendor preferred {formatDateOnly(c.preferredDate)}{c.preferredTime ? ` ${c.preferredTime}` : ""}</span>}
        <span className="ml-auto flex flex-wrap gap-2">
          <a className={ghost} href={telHref(c.phone)} aria-label={`Call ${c.fullName}`}><Phone size={14} aria-hidden />&nbsp;Call {c.phone}</a>
          <a className={ghost} href={mapHref(c.area)} target="_blank" rel="noreferrer" aria-label={`Search Maps for the area ${c.area} only`}><MapPin size={14} aria-hidden />&nbsp;Map: area search</a>
        </span>
      </div>
      {c.notes && <p className="mt-3 whitespace-pre-wrap rounded-lg bg-[var(--a-card)] p-3 text-sm">{c.notes}</p>}
      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <label className={vLabel}>Status<select className={`${input} mt-1`} value={t.status} onChange={(e) => set({ status: e.target.value })}>
          {!COLLECTION_STATUSES.includes(t.status as CollectionStatus) && <option value={t.status}>{collectionLabel(t.status)}</option>}
          {COLLECTION_STATUSES.map((s) => <option key={s} value={s}>{COLLECTION_LABELS[s]}</option>)}</select></label>
        <label className={vLabel}>Planned date<input type="date" className={`${input} mt-1`} value={t.plannedDate} onChange={(e) => set({ plannedDate: e.target.value })} /></label>
        <label className={vLabel}>Planned time<input type="time" className={`${input} mt-1`} value={t.plannedTime} onChange={(e) => set({ plannedTime: e.target.value })} /></label>
        <label className={vLabel}>Assignee (free text)<input className={`${input} mt-1`} list="tearx-admin-names" maxLength={80} placeholder="Who is collecting?" value={t.assignee} onChange={(e) => set({ assignee: e.target.value })} /></label>
        <label className={vLabel}>Route label<input className={`${input} mt-1`} maxLength={80} placeholder="e.g. North loop" value={t.routeLabel} onChange={(e) => set({ routeLabel: e.target.value })} /></label>
        <label className={vLabel}>Priority<select className={`${input} mt-1`} value={t.priority} onChange={(e) => set({ priority: e.target.value })}>
          {PRIORITIES.map((p) => <option key={p} value={p}>{titleCase(p)}</option>)}</select></label>
        <label className={vLabel}>Actual quantity recorded<input className={`${input} mt-1`} inputMode="decimal" placeholder="Only what was really collected" value={t.actualQuantity} onChange={(e) => set({ actualQuantity: e.target.value })} /></label>
        <label className={vLabel}>Actual unit<select className={`${input} mt-1`} value={t.actualUnit} onChange={(e) => set({ actualUnit: e.target.value })}>
          <option value="">—</option>{ACTUAL_UNITS.map((u) => <option key={u} value={u}>{u}</option>)}</select></label>
        <label className={vLabel}>Collected date<input type="date" className={`${input} mt-1`} value={t.collectedDate} onChange={(e) => set({ collectedDate: e.target.value })} /></label>
        <label className={vLabel}>Batch {t.status !== "collected" && "(collected only)"}
          <select className={`${input} mt-1`} disabled={t.status !== "collected"} value={t.status === "collected" ? t.batchId : ""} onChange={(e) => set({ batchId: e.target.value })}>
            <option value="">No batch</option>
            {batches.map((b) => <option key={b.id} value={b.id}>{b.code} · {formatDateOnly(b.batchDate)} · {titleCase(b.status)}</option>)}
          </select>{t.status === "collected" && !batches.length && <span className="mt-1 block">No batches yet — create one in Batches.</span>}</label>
        <label className={`${vLabel} sm:col-span-2`}>Condition note<input className={`${input} mt-1`} maxLength={500} placeholder="e.g. damp, mixed with cups" value={t.conditionNote} onChange={(e) => set({ conditionNote: e.target.value })} /></label>
        <label className={`${vLabel} sm:col-span-2 lg:col-span-3`}>Private admin note (never shown to the vendor)
          <textarea rows={2} className={`${input} mt-1`} maxLength={1000} value={t.adminNote} onChange={(e) => set({ adminNote: e.target.value })} /></label>
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        <button type="submit" className={gold} disabled={busy === `col:${c.id}`}>{busy === `col:${c.id}` ? "Saving…" : "Save collection"}</button>
        <button type="button" className={ghost} onClick={() => { setCDrafts((m) => { const n = { ...m }; delete n[c.id]; return n; }); setOpenId(""); }}>Close</button>
      </div>
    </form>;
  };

  const collectionCard = (c: VCollection, compact = false) => {
    const overdue = quickTest.overdue(c);
    const next = c.status === "new" ? "scheduled" : c.status === "scheduled" ? "collected" : "";
    return <article key={c.id} className={`${vCard} !p-4 ${overdue ? "!border-[#DC2626]/50" : ""}`}>
      <div className="flex items-start gap-2.5">
        <input type="checkbox" className="mt-1 h-4 w-4 shrink-0 accent-[#0B3D2E]"
          aria-label={`Select collection ${c.reference} for bulk actions`}
          checked={selected.includes(c.id)}
          onChange={(e) => setSelected((s) => e.target.checked ? [...s, c.id] : s.filter((x) => x !== c.id))} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <p className="font-semibold">{c.fullName}</p>
            {(c.priority === "high" || c.priority === "urgent") && <Pill s={c.priority} />}
            {overdue && <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--a-bad)]">Overdue</span>}
            <span className="ml-auto"><Pill s={c.status} label={collectionLabel(c.status)} /></span>
          </div>
          <p className="mt-0.5 text-xs text-[var(--a-muted)]">
            <span className="font-semibold text-[var(--a-accent)]">{c.reference}</span> · {c.area} · ready: {c.readyQuantity}
            {accountOf(c.vendorAccountId) ? ` · ${accountOf(c.vendorAccountId)?.stallName}` : ""}
          </p>
          <p className="mt-1.5 text-xs text-[var(--a-muted)]">
            {c.plannedDate ? <>Planned <b className="text-[var(--a-text)]">{c.plannedDate === today ? "today" : c.plannedDate === tomorrow ? "tomorrow" : formatDateOnly(c.plannedDate)}</b>{c.plannedTime ? ` ${c.plannedTime.slice(0, 5)}` : ""}</> : isActive(c) ? "Unscheduled" : ""}
            {c.routeLabel ? ` · ${c.routeLabel}` : ""}{isActive(c) ? ` · ${c.assignee || "unassigned"}` : ""}
            {c.status === "collected" && c.collectedDate ? `${c.plannedDate ? " · " : ""}Collected ${formatDateOnly(c.collectedDate)}` : ""}
            {c.actualQuantity !== null && c.actualQuantity !== undefined && c.actualUnit ? ` · actual ${fmtQty(Number(c.actualQuantity))} ${c.actualUnit}` : ""}
            {batchOf(c.batchId) ? ` · batch ${batchOf(c.batchId)?.code}` : ""}
          </p>
          {!compact && c.adminNote && <p className="mt-2 line-clamp-2 rounded-lg bg-[var(--a-soft)] px-3 py-2 text-xs text-[var(--a-muted)]"><b>Private:</b> {c.adminNote}</p>}
          <div className="mt-3 flex flex-wrap gap-2">
            <button className={ghost} aria-expanded={openId === c.id} onClick={() => { if (openId === c.id) setOpenId(""); else { setLayout("list"); setOpenId(c.id); } }}>
              {openId === c.id ? "Hide editor" : "Plan / edit"}</button>
            {next && <button className={ghost} disabled={busy === `col:${c.id}`}
              onClick={() => next === "collected" ? (setLayout("list"), setOpenId(c.id), setCDrafts((m) => ({ ...m, [c.id]: { ...cDraftOf(c), status: "collected", collectedDate: c.collectedDate ?? today } }))) : quickMove(c, next)}>
              {next === "collected" ? "Mark collected…" : `→ ${collectionLabel(next)}`}</button>}
            <a className={ghost} href={telHref(c.phone)} aria-label={`Call ${c.fullName}`}><Phone size={14} aria-hidden /></a>
          </div>
          {openId === c.id && collectionEditor(c)}
        </div>
      </div>
    </article>;
  };

  /* ---- bulk, CSV, printable route sheet ---- */
  const applyBulk = async () => {
    const patch: Record<string, string> = {};
    for (const k of ["status", "plannedDate", "plannedTime", "assignee", "routeLabel", "priority"])
      if ((bulk[k] ?? "").trim()) patch[k] = bulk[k].trim();
    if (selected.length > 100) { notify("Bulk actions cover at most 100 collections at a time — clear some of the selection first."); return; }
    if (!Object.keys(patch).length) { notify("Set at least one bulk field first — blank fields are left unchanged."); return; }
    if (!confirm(`Apply ${Object.keys(patch).join(", ")} to ${selected.length} selected collection(s)? Blank fields stay as they are.`)) return;
    if (await run("bulk", { action: "collection:bulk", ids: selected, ...patch }, `${selected.length} collection(s) updated.`)) {
      setSelected([]); setBulk({});
    }
  };
  const exportCollections = () => downloadCsv("tearx-collections.csv", [
    ["Reference", "Name", "Phone", "Area", "Ready quantity", "Status", "Priority", "Planned date", "Planned time", "Assignee", "Route", "Collected date", "Actual quantity", "Actual unit", "Condition note", "Batch", "Vendor note", "Private admin note", "Requested"],
    ...filteredCols.map((c) => [c.reference, c.fullName, c.phone, c.area, c.readyQuantity, collectionLabel(c.status), c.priority, c.plannedDate, c.plannedTime, c.assignee, c.routeLabel, c.collectedDate, c.actualQuantity, c.actualUnit, c.conditionNote, batchOf(c.batchId)?.code ?? "", c.notes, c.adminNote, c.createdAt]),
  ]);
  const printRoute = () => {
    const rows = filteredCols.filter(isActive);
    if (!rows.length) { notify("No active collections in the current filter to print."); return; }
    const w = window.open("", "_blank");
    if (!w) { notify("The print window was blocked by the browser — allow pop-ups for this site and try again. Nothing was printed."); return; }
    const body = groupBy(rows, (c) => c.plannedDate ?? "Unscheduled")
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([date, list]) => `<h2>${htmlEsc(date === "Unscheduled" ? date : formatDateOnly(date))}</h2>
        <table><thead><tr><th>Time</th><th>Vendor</th><th>Phone</th><th>Area</th><th>Ready</th><th>Route</th><th>Assignee</th><th>Priority</th><th>Vendor note</th><th>Actual ✓</th></tr></thead>
        <tbody>${list.map((c) => `<tr><td>${htmlEsc((c.plannedTime ?? "").slice(0, 5))}</td><td><b>${htmlEsc(c.fullName)}</b><br><small>${htmlEsc(c.reference)}</small></td><td>${htmlEsc(c.phone)}</td><td>${htmlEsc(c.area)}</td><td>${htmlEsc(c.readyQuantity)}</td><td>${htmlEsc(c.routeLabel)}</td><td>${htmlEsc(c.assignee)}</td><td>${htmlEsc(titleCase(c.priority || "normal"))}</td><td>${htmlEsc(c.notes)}</td><td class="tick"></td></tr>`).join("")}</tbody></table>`).join("");
    w.document.write(`<!doctype html><html><head><title>TeaRX route sheet</title><style>
      body{font-family:system-ui,sans-serif;color:#0C0A09;margin:28px}h1{color:#0B3D2E;margin:0}h2{margin:22px 0 8px;font-size:16px}
      p{color:#475569;font-size:12px}table{width:100%;border-collapse:collapse;font-size:12px}th,td{border:1px solid #D6D3D1;padding:7px;text-align:left;vertical-align:top}
      th{background:#0B3D2E;color:#fff}.tick{min-width:70px}@media print{body{margin:10mm}}</style></head><body>
      <h1>TeaRX route sheet</h1><p>Admin copy · printed ${htmlEsc(formatDateOnly(today))} · ${rows.length} active collection(s) in the current filter · private admin notes are deliberately left off this sheet.</p>
      ${body}</body></html>`);
    w.document.close(); w.focus(); w.print();
  };

  /* ---- accounts, signups, shops ---- */
  const setApproval = (a: VAccount, status: VendorApprovalStatus) => {
    const ask = status === "approved" ? `Approve ${a.stallName} (${a.fullName}) for the vendor portal?`
      : status === "rejected" ? `Reject ${a.stallName} (${a.fullName})? Their portal account will be marked rejected.`
      : `Set ${a.stallName} (${a.fullName}) back to pending?`;
    if (confirm(ask)) run(`approval:${a.id}`, { action: "account:approval", accountId: a.id, status },
      status === "approved" ? "Vendor approved." : status === "rejected" ? "Vendor rejected." : "Vendor set back to pending.");
  };
  const payoutDraftOf = (id: string) => payoutDrafts[id] ?? { amount: "", payoutDate: localToday(), period: "", note: "" };
  const submitPayout = async (a: VAccount) => {
    const t = payoutDraftOf(a.id), amount = t.amount.trim();
    if (!/^\d+(\.\d{1,2})?$/.test(amount) || Number(amount) <= 0) { notify("Enter the amount already paid — more than ₹0, at most two decimals."); return; }
    if (!t.payoutDate) { notify("Enter the date the payout was made."); return; }
    if (!confirm(`Record ${formatPayout(Number(amount))} as already paid to ${a.stallName} (${a.fullName}) on ${formatDateOnly(t.payoutDate)}? This only saves a record — it does not send any money — and there is no edit or delete here.`)) return;
    if (await run(`payout:${a.id}`, { action: "payout:create", accountId: a.id, amount, payoutDate: t.payoutDate, period: t.period.trim() || null, note: t.note.trim() || null }, "Payout record saved."))
      setPayoutDrafts((m) => { const n = { ...m }; delete n[a.id]; return n; });
  };
  const eDraftOf = (id: string, seed: Record<string, string>) => eDrafts[id] ?? seed;
  const noteFields = (id: string, t: Record<string, string>, seed: Record<string, string>) => {
    const set = (patch: Record<string, string>) => setEDrafts((m) => ({ ...m, [id]: { ...eDraftOf(id, seed), ...patch } }));
    return <>
      <label className={vLabel}>Follow-up date<input type="date" className={`${input} mt-1`} value={t.followUpDate ?? ""} onChange={(e) => set({ followUpDate: e.target.value })} /></label>
      <label className={`${vLabel} sm:col-span-2`}>Private admin note (never shown to them)
        <textarea rows={2} className={`${input} mt-1`} maxLength={1000} value={t.adminNote ?? ""} onChange={(e) => set({ adminNote: e.target.value })} /></label>
    </>;
  };
  const dupeWarning = (phone: string) => {
    const l = dupesOf(phone);
    return l.length ? <div className="mt-3 rounded-xl border border-[#A16207]/40 bg-[var(--a-warn-bg)] p-3 text-xs" role="note">
      <p className="flex items-center gap-1.5 font-bold"><TriangleAlert size={14} aria-hidden /> Same phone on {l.length} records — check before calling twice</p>
      <ul className="mt-1 list-disc pl-5 text-[var(--a-muted)]">{l.map((x, i) => <li key={i}>{x}</li>)}</ul></div> : null;
  };
  const detailList = (rows: Array<[string, string | null | undefined]>) => (
    <dl className="mt-3 grid gap-x-6 gap-y-1.5 text-sm sm:grid-cols-2">
      {rows.filter(([, val]) => val).map(([label, val]) => (
        <div key={label} className="flex gap-2"><dt className="shrink-0 text-[var(--a-muted)]">{label}</dt><dd className="min-w-0">{val}</dd></div>))}
    </dl>
  );

  const accountCard = (a: VAccount) => {
    const history = payouts.filter((x) => x.vendorAccountId === a.id);
    const own = cols.filter((c) => c.vendorAccountId === a.id);
    const t = payoutDraftOf(a.id);
    const setT = (patch: Partial<typeof t>) => setPayoutDrafts((m) => ({ ...m, [a.id]: { ...payoutDraftOf(a.id), ...patch } }));
    const seed = { adminNote: a.adminNote ?? "", followUpDate: a.followUpDate ?? "" };
    const note = eDraftOf(a.id, seed);
    const open = openId === a.id;
    return <article key={a.id} className={vCard}>
      <div className="flex flex-wrap items-center gap-2.5">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#0B3D2E] text-sm font-semibold text-[#D9A441]" aria-hidden>{(a.stallName || "T").slice(0, 1).toUpperCase()}</span>
        <div className="min-w-0"><p className="font-semibold">{a.stallName}</p>
          <p className="text-xs text-[var(--a-muted)]">{a.fullName} · {[a.area, a.city].filter(Boolean).join(", ")} · joined {formatShortDate(a.createdAt)}</p></div>
        {a.followUpDate && a.followUpDate < today && <span className="text-[11px] font-semibold uppercase text-[var(--a-bad)]">Follow-up overdue</span>}
        <span className="ml-auto"><Pill s={a.approvalStatus} /></span>
      </div>
      <p className="mt-2 text-xs text-[var(--a-muted)]">{own.length} collection(s) · {history.length} payout record(s){history.length ? ` · ${formatPayout(history.reduce((s, x) => s + Number(x.amount), 0))} recorded as paid` : ""}</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <button className={ghost} aria-expanded={open} onClick={() => setOpenId(open ? "" : a.id)}>{open ? "Hide vendor" : "Open vendor"}</button>
        <a className={ghost} href={telHref(a.phone)} aria-label={`Call ${a.fullName}`}><Phone size={14} aria-hidden />&nbsp;{a.phone}</a>
        {a.approvalStatus !== "approved" && <button className={gold} disabled={busy === `approval:${a.id}`} onClick={() => setApproval(a, "approved")}>Approve</button>}
        {a.approvalStatus !== "rejected" && <button className={`${ghost} !text-[var(--a-bad)]`} disabled={busy === `approval:${a.id}`} onClick={() => setApproval(a, "rejected")}>Reject</button>}
        {a.approvalStatus !== "pending" && <button className={ghost} disabled={busy === `approval:${a.id}`} onClick={() => setApproval(a, "pending")}>Set pending</button>}
      </div>
      {open && <div className="mt-4 border-t border-[var(--a-border)] pt-4">
        {detailList([["Email", a.email], ["Used patti", a.dailyQuantity], ["Collection time", a.collectionTime], ["Follow-up", a.followUpDate ? formatDateOnly(a.followUpDate) : null]])}
        <a className="mt-2 inline-block text-xs font-semibold text-[var(--a-accent)] underline" href={`mailto:${encodeURIComponent(a.email)}`}>Email {a.email}</a>
        {dupeWarning(a.phone)}
        <VendorBadges grams={v.nextPack?.vendorGrams.find((g) => g.vendorAccountId === a.id)?.grams ?? 0} />
        <h3 className={`${vEyebrow} mt-5`}>Their collections</h3>
        {own.length ? <ul className="mt-2 space-y-1.5 text-sm">{own.map((c) => (
          <li key={c.id} className="flex flex-wrap items-center gap-2">
            <button className="font-semibold text-[var(--a-accent)] underline" onClick={() => goCollection(c.id)}>{c.reference}</button>
            <Pill s={c.status} label={collectionLabel(c.status)} />
            <span className="text-xs text-[var(--a-muted)]">{c.area} · {c.readyQuantity}
              {c.plannedDate ? ` · planned ${formatDateOnly(c.plannedDate)}` : ""}
              {c.actualQuantity !== null && c.actualQuantity !== undefined && c.actualUnit ? ` · actual ${fmtQty(Number(c.actualQuantity))} ${c.actualUnit}` : ""}</span>
          </li>))}</ul>
          : <p className="mt-2 text-sm text-[var(--a-muted)]">No portal collections from this vendor yet.</p>}
        <form className="mt-5 grid gap-3 sm:grid-cols-3" aria-label={`Private note for ${a.stallName}`}
          onSubmit={async (e) => { e.preventDefault();
            if (await run(`note:${a.id}`, { action: "account:note", accountId: a.id, adminNote: (note.adminNote ?? "").trim() || null, followUpDate: note.followUpDate || null }, "Private note saved."))
              setEDrafts((m) => { const n = { ...m }; delete n[a.id]; return n; }); }}>
          {noteFields(a.id, note, seed)}
          <div className="sm:col-span-3"><button type="submit" className={ghost} disabled={busy === `note:${a.id}`}>{busy === `note:${a.id}` ? "Saving…" : "Save private note & follow-up"}</button></div>
        </form>
        {(a.approvalStatus === "approved" || history.length > 0) && <div className="mt-5 border-t border-[var(--a-border)] pt-4">
          <h3 className={vEyebrow}>Payout records — admin-entered, already paid only</h3>
          {history.length ? <ul className="mt-2 space-y-1.5 text-sm">{history.map((x) => (
            <li key={x.id} className="flex flex-wrap gap-x-3"><b>{formatPayout(x.amount)}</b>
              <span className="text-[var(--a-muted)]">{formatDateOnly(x.payoutDate)}</span>
              {x.period && <span className="text-[var(--a-muted)]">{x.period}</span>}
              {x.note && <span className="text-[var(--a-muted)]">— {x.note}</span>}</li>))}</ul>
            : <p className="mt-2 text-sm text-[var(--a-muted)]">No payout recorded for this vendor yet.</p>}
          {a.approvalStatus === "approved" && <form className="mt-4 grid gap-3 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); submitPayout(a); }}>
            <label className={vLabel}>Amount already paid (₹)<input className={`${input} mt-1`} inputMode="decimal" placeholder="e.g. 250" value={t.amount} onChange={(e) => setT({ amount: e.target.value })} /></label>
            <label className={vLabel}>Date paid<input type="date" className={`${input} mt-1`} value={t.payoutDate} onChange={(e) => setT({ payoutDate: e.target.value })} /></label>
            <label className={vLabel}>Period (optional)<input className={`${input} mt-1`} maxLength={80} placeholder="e.g. December 2026" value={t.period} onChange={(e) => setT({ period: e.target.value })} /></label>
            <label className={vLabel}>Note (optional)<input className={`${input} mt-1`} maxLength={500} value={t.note} onChange={(e) => setT({ note: e.target.value })} /></label>
            <div><button type="submit" className={gold} disabled={busy === `payout:${a.id}`}>{busy === `payout:${a.id}` ? "Saving…" : "Record payout already paid"}</button></div>
          </form>}
        </div>}
      </div>}
    </article>;
  };

  const entityCard = (kind: "signup" | "retailer", r: VSignup | VRetailer) => {
    const isShop = kind === "retailer";
    const s = r as VSignup, shop = r as VRetailer;
    const statuses = isShop ? SHOP_STATUSES : SIGNUP_STATUSES;
    const seed = { status: r.status, adminNote: r.adminNote ?? "", followUpDate: r.followUpDate ?? "" };
    const t = eDraftOf(r.id, seed);
    const set = (patch: Record<string, string>) => setEDrafts((m) => ({ ...m, [r.id]: { ...eDraftOf(r.id, seed), ...patch } }));
    return <article key={r.id} className={vCard}>
      <div className="flex flex-wrap items-center gap-2">
        <p className="font-semibold">{isShop ? shop.businessName : s.stallName}</p>
        <span className="text-xs font-semibold text-[var(--a-accent)]">{r.reference}</span>
        <span className="text-xs text-[var(--a-muted)]">{formatShortDate(r.createdAt)}</span>
        {r.followUpDate && r.followUpDate < today && r.status !== "closed" && <span className="text-[11px] font-semibold uppercase text-[var(--a-bad)]">Follow-up overdue</span>}
        <span className="ml-auto"><Pill s={r.status} /></span>
      </div>
      {detailList(isShop
        ? [["Contact", shop.fullName], ["Type", shop.businessType], ["Area", shop.area], ["Email", shop.email]]
        : [["Vendor", s.fullName], ["Area", [s.area, s.city].filter(Boolean).join(", ")], ["Used patti", s.dailyQuantity], ["Collection time", s.collectionTime]])}
      {isShop && shop.interest && <p className="mt-3 whitespace-pre-wrap rounded-lg bg-[var(--a-soft)] p-3 text-sm">{shop.interest}</p>}
      <div className="mt-3 flex flex-wrap gap-2">
        <a className={ghost} href={telHref(r.phone)} aria-label={`Call ${r.fullName}`}><Phone size={14} aria-hidden />&nbsp;{r.phone}</a>
        <a className={ghost} href={mapHref(r.area)} target="_blank" rel="noreferrer" aria-label={`Search Maps for the area ${r.area} only`}><MapPin size={14} aria-hidden />&nbsp;Map: area search</a>
      </div>
      {dupeWarning(r.phone)}
      <form className="mt-4 grid gap-3 border-t border-[var(--a-border)] pt-4 sm:grid-cols-3"
        aria-label={`Controls for ${r.reference}`}
        onSubmit={async (e) => { e.preventDefault();
          if (await run(`entity:${r.id}`, { action: "entity:control", kind, id: r.id, status: t.status, adminNote: (t.adminNote ?? "").trim() || null, followUpDate: t.followUpDate || null }, isShop ? "Shop saved." : "Signup saved."))
            setEDrafts((m) => { const n = { ...m }; delete n[r.id]; return n; }); }}>
        <label className={vLabel}>Status<select className={`${input} mt-1`} value={t.status} onChange={(e) => set({ status: e.target.value })}>
          {!statuses.includes(t.status) && <option value={t.status}>{titleCase(t.status)}</option>}
          {statuses.map((x) => <option key={x} value={x}>{titleCase(x)}</option>)}</select></label>
        {noteFields(r.id, t, seed)}
        <div className="sm:col-span-3"><button type="submit" className={ghost} disabled={busy === `entity:${r.id}`}>{busy === `entity:${r.id}` ? "Saving…" : "Save status, note & follow-up"}</button></div>
      </form>
    </article>;
  };

  /* ---- chrome + views ---- */
  const VIEWS: Array<{ id: VendorView; label: string; n?: number }> = [
    { id: "overview", label: "Overview" }, { id: "collections", label: "Collections", n: v.counts.collections },
    { id: "route", label: "Route board" }, { id: "agenda", label: "Agenda" },
    { id: "accounts", label: "Accounts", n: v.counts.accounts }, { id: "coins", label: "Coins" },
    { id: "signups", label: "Signups", n: v.counts.signups },
    { id: "shops", label: "Shops", n: v.counts.retailers }, { id: "batches", label: "Batches", n: v.counts.batches ?? batches.length },
    { id: "proofs", label: "Proofs", n: v.nextPack?.photos.length },
    { id: "qr", label: "QR cards" }, { id: "stock", label: "Stock planner" },
    { id: "shopOrders", label: "Shop orders", n: v.nextPack?.shopOrders.length },
    { id: "analytics", label: "Analytics" },
    { id: "activity", label: "Activity", n: v.counts.audit ?? audit.length },
  ];
  const QUICKS: Array<{ id: Quick; label: string }> = [
    { id: "all", label: "All" }, { id: "new", label: "New" }, { id: "today", label: "Today" },
    { id: "tomorrow", label: "Tomorrow" }, { id: "overdue", label: "Overdue" },
    { id: "unassigned", label: "Unassigned" }, { id: "unscheduled", label: "Unscheduled" },
    { id: "high", label: "High priority" }, { id: "week", label: "Collected this week" }, { id: "collected", label: "Collected" },
  ];
  const kpi = (label: string, value: string, sub: string, onClick: () => void, hot = false) => (
    <button key={label} onClick={onClick} aria-label={`${label}: ${value}. ${sub}`}
      className="cursor-pointer p-4 text-left hover:bg-[var(--a-soft)]">
      <p className={vEyebrow}>{label}</p>
      <p className={`mt-1 font-mono text-[22px] font-medium leading-7 tracking-tight ${hot ? "text-[var(--a-bad)]" : ""}`}>{value}</p>
      <p className="mt-0.5 text-xs leading-relaxed text-[var(--a-muted)]">{sub}</p>
    </button>
  );
  const empty = (text: string) => <div className={`${vCard} text-center`}><Leaf size={22} className="mx-auto text-[#176B52]" aria-hidden />
    <p className="mt-2 text-sm text-[var(--a-muted)]">{needle || quick !== "all" ? "Nothing matches the current search and filter." : text}</p></div>;
  const csvButton = (n: number, fn: () => void) => (
    <button className={ghost} disabled={!n} onClick={fn}><Download size={14} aria-hidden />&nbsp;CSV ({n})</button>
  );

  /* ---- TeaRX Coins: pools, balances, redemptions, ledger ----
   * Previews use src/lib/coins.ts; the SQL RPC recalculates everything
   * at the moment of the write and is the only authority. */
  const coinData = v.coins ?? {
    available: false, startsAt: null, historicalDeliveredCount: 0, pendingOrders: [],
    settlements: [], ledger: [], redemptions: [], vendors: [], weights: [],
  };
  const fmtCoins = (n: number) => `${new Intl.NumberFormat("en-IN").format(n)} coins`;
  const coinInr = (n: number) => formatPayout(coinsToInr(n));
  const fmtKg = (grams: number) =>
    `${new Intl.NumberFormat("en-IN", { maximumFractionDigits: 3 }).format(grams / 1000)} kg`;
  const coinVendorOf = (id: string) => coinData.vendors.find((x) => x.id === id);
  const coinName = (id: string) => {
    const x = coinVendorOf(id);
    return x ? `${x.stallName} (${x.fullName})` : "Vendor account";
  };
  const coinWeightOf = (id: string) => coinData.weights.find((w) => w.vendorAccountId === id)?.grams ?? 0;
  const coinBalances = coinData.vendors.map((x) => ({
    vendor: x, grams: coinWeightOf(x.id),
    ...coinBalance(
      coinData.ledger.filter((e) => e.vendorAccountId === x.id),
      coinData.redemptions.filter((r) => r.vendorAccountId === x.id)),
  })).filter((b) => b.vendor.approvalStatus === "approved" || b.ledgerCoins !== 0 || b.heldCoins !== 0 || b.grams > 0)
    .sort((a, b) => b.availableCoins - a.availableCoins || b.grams - a.grams);
  const coinLiability = coinData.ledger.reduce((s, e) => s + e.coins, 0);
  const coinHeld = coinData.redemptions
    .filter((r) => r.status === "pending" || r.status === "approved")
    .reduce((s, r) => s + r.coins, 0);
  const coinQueue = coinData.redemptions.filter((r) => r.status === "pending" || r.status === "approved");
  const coinHistory = coinData.redemptions.filter((r) => r.status !== "pending" && r.status !== "approved");
  const coinsActionCount = coinData.pendingOrders.length
    + coinData.redemptions.filter((r) => r.status === "pending").length;
  const coinStat = (label: string, value: string, sub: string) => (
    <div key={label} className="p-4">
      <p className={vEyebrow}>{label}</p>
      <p className="mt-1 font-mono text-[22px] font-medium leading-7 tracking-tight">{value}</p>
      <p className="mt-0.5 text-xs leading-relaxed text-[var(--a-muted)]">{sub}</p>
    </div>
  );
  const distributePool = (orderId: string, pool: number, vendorCount: number) => {
    if (confirm(`Distribute ${fmtCoins(pool)} (${coinInr(pool)}) for order ${orderId} among ${vendorCount} eligible vendor(s), by cumulative collected kg/g patti?\n\nThe server recalculates weights at this moment, an order can only ever be distributed once, and there is no undo — a mistake is fixed with a manual adjustment and its reason.`))
      run(`coins:distribute:${orderId}`, { action: "coins:distribute", orderId }, "Coins distributed.");
  };
  const decideRedemption = (r: (typeof coinData.redemptions)[number], decision: "approve" | "reject" | "pay") => {
    const ask = decision === "approve"
      ? `Approve ${fmtCoins(r.coins)} (${coinInr(r.coins)}) for ${coinName(r.vendorAccountId)}? The coins stay held until you mark them paid.`
      : decision === "reject"
        ? `Reject this redemption from ${coinName(r.vendorAccountId)}? The held coins go straight back to their available balance.`
        : `Mark ${fmtCoins(r.coins)} (${coinInr(r.coins)}) as paid to ${coinName(r.vendorAccountId)}?\n\nOnly do this once the money has actually been paid outside TeaRX — this saves the payout record and the ledger debit together, and sends no money itself.`;
    if (confirm(ask)) run(`coins:redemption:${r.id}`,
      { action: "coins:redemption", redemptionId: r.id, decision },
      decision === "approve" ? "Redemption approved." : decision === "reject" ? "Redemption rejected." : "Redemption marked paid.");
  };
  const coinsView = () => {
    if (!coinData.available || !coinData.startsAt) return (
      <div className={`${vCard} text-center`}>
        <Coins size={24} className="mx-auto text-[#176B52]" aria-hidden />
        <h2 className="mt-2 font-semibold">TeaRX Coins is not running yet</h2>
        <p className="mx-auto mt-1 max-w-md text-sm leading-relaxed text-[var(--a-muted)]">
          {coinData.available
            ? "The coins tables exist, but there is no program start point, so no order can earn a pool yet."
            : "The coins database could not be read — the migration may not be applied yet. Everything else in Vendors still works; retry once it is applied."}
        </p>
        <button className={`${gold} mt-4`} disabled={refreshing} onClick={retry}>{refreshing ? "Retrying…" : "Retry"}</button>
      </div>
    );
    const startsAt = coinData.startsAt;
    return <>
      <section className={`${vCard} mb-4`} aria-label="TeaRX Coins rules">
        <h2 className="flex flex-wrap items-center gap-2 font-semibold">
          <Coins size={18} className="text-[#D9A441]" aria-hidden /> TeaRX Coins
          <span className="text-xs font-semibold text-[var(--a-muted)]">
            started {formatShortDate(startsAt)} {new Date(startsAt).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" })}
          </span>
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-[var(--a-muted)]">
          10% of each delivered order&rsquo;s total charged, shipping included, is <b className="text-[var(--a-text)]">one pool</b> divided
          among supplying vendors — never 10% each. 1 coin = 10 paise, so 10 coins = ₹1 and vendors redeem in blocks of
          {" "}{REDEMPTION_BLOCK_COINS} coins ({coinInr(REDEMPTION_BLOCK_COINS)}). Weight is cumulative collected patti in <b className="text-[var(--a-text)]">kg or g</b> on
          collections linked to an approved portal account, up to the moment you distribute — bags, buckets and unlinked
          public-form collections never count, because they have no honest weight or owner. A sub-coin remainder is not
          credited to anyone, each order distributes once only, and
          {" "}{coinData.historicalDeliveredCount} delivered order(s) from before the start point are excluded for good.
        </p>
      </section>

      <div className="a-sheet mb-5 sm:grid-cols-2 xl:grid-cols-4">
        {coinStat("Pools waiting", String(coinData.pendingOrders.length),
          "Delivered, in-program orders not yet distributed")}
        {coinStat("Outstanding coins", fmtCoins(coinLiability),
          `${coinInr(coinLiability)} owed in total — available plus held, from the full ledger`)}
        {coinStat("Held in redemptions", fmtCoins(coinHeld),
          `${coinInr(coinHeld)} · ${coinQueue.length} active request(s)`)}
        {coinStat("Eligible weight now", fmtKg(coinData.weights.reduce((s, w) => s + w.grams, 0)),
          `${coinData.weights.length} approved vendor(s) with collected kg/g patti`)}
      </div>

      <h2 className="mb-3 font-semibold">Pending pools</h2>
      <div className="mb-6 space-y-3">
        {coinData.pendingOrders.map((o) => {
          const pool = poolCoinsForOrderTotal(o.total);
          const preview = allocateCoins(pool, coinData.weights);
          const credited = preview.filter((a) => a.coins > 0);
          return <article key={o.id} className={vCard}>
            <div className="flex flex-wrap items-center gap-2.5">
              <p className="font-semibold">{o.id}</p>
              <span className="text-xs text-[var(--a-muted)]">ordered {formatShortDate(o.createdAt)} · delivered · total charged {formatPayout(o.total)}</span>
              <span className="ml-auto rounded-md bg-[var(--a-info-bg)] px-2.5 py-1 font-mono text-xs font-medium text-[var(--a-info)]">
                pool {fmtCoins(pool)} · {coinInr(pool)}
              </span>
            </div>
            {pool <= 0
              ? <p className="mt-3 text-sm text-[var(--a-muted)]">This total is too small to make even one whole coin, so there is nothing to distribute.</p>
              : !preview.length
                ? <p className="mt-3 text-sm text-[var(--a-muted)]">
                    Nobody is eligible yet. A vendor counts only once they are approved and a collection linked to their
                    portal account is marked collected with an actual quantity in kg or g — the pool waits here until then.
                  </p>
                : <>
                    <ul className="mt-3 divide-y divide-[var(--a-border)]">
                      {[...preview].sort((a, b) => b.coins - a.coins || b.grams - a.grams).map((a) => (
                        <li key={a.vendorAccountId} className="flex flex-wrap items-center gap-2 py-2.5 text-sm">
                          <b>{coinName(a.vendorAccountId)}</b>
                          <span className="text-xs text-[var(--a-muted)]">{fmtKg(a.grams)} collected · {a.sharePercent.toFixed(1)}% of the weight</span>
                          <span className="ml-auto font-bold">{a.coins > 0 ? `${fmtCoins(a.coins)} · ${coinInr(a.coins)}` : "under one coin — no credit"}</span>
                        </li>))}
                    </ul>
                    <p className="mt-2 text-xs text-[var(--a-muted)]">
                      Preview from the weights loaded now; the server recalculates at distribution and the credited coins add up to the pool exactly.
                    </p>
                  </>}
            <button className={`${gold} mt-3`} disabled={pool <= 0 || !preview.length || busy === `coins:distribute:${o.id}`}
              onClick={() => distributePool(o.id, pool, credited.length)}>
              {busy === `coins:distribute:${o.id}` ? "Distributing…" : "Distribute this pool"}
            </button>
          </article>;
        })}
        {!coinData.pendingOrders.length && (
          <div className={`${vCard} text-center`}><Leaf size={22} className="mx-auto text-[#176B52]" aria-hidden />
            <p className="mt-2 text-sm text-[var(--a-muted)]">No pools waiting — the next delivered in-program order will appear here.</p></div>
        )}
      </div>

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <h2 className="font-semibold">Redemption queue</h2>
        <span className="text-xs text-[var(--a-muted)]">Approve first, pay outside TeaRX, then mark paid. One active request per vendor.</span>
      </div>
      <div className="mb-6 space-y-3">
        {[...coinQueue, ...coinHistory].map((r) => (
          <article key={r.id} className={vCard}>
            <div className="flex flex-wrap items-center gap-2.5">
              <p className="font-semibold">{coinName(r.vendorAccountId)}</p>
              <span className="text-sm font-semibold">{fmtCoins(r.coins)} · {coinInr(r.coins)}</span>
              <span className="text-xs text-[var(--a-muted)]">
                asked {formatShortDate(r.createdAt)}
                {r.decidedAt ? ` · decided ${formatShortDate(r.decidedAt)}` : ""}
                {r.paidAt ? ` · paid ${formatShortDate(r.paidAt)}` : ""}
              </span>
              <span className="ml-auto"><Pill s={r.status} /></span>
            </div>
            {(r.status === "pending" || r.status === "approved") && (
              <div className="mt-3 flex flex-wrap gap-2">
                {r.status === "pending" && (
                  <button className={gold} disabled={busy === `coins:redemption:${r.id}`}
                    onClick={() => decideRedemption(r, "approve")}>Approve</button>)}
                {r.status === "approved" && (
                  <button className={gold} disabled={busy === `coins:redemption:${r.id}`}
                    onClick={() => decideRedemption(r, "pay")}>Mark paid ({coinInr(r.coins)})</button>)}
                <button className={`${ghost} !text-[var(--a-bad)]`} disabled={busy === `coins:redemption:${r.id}`}
                  onClick={() => decideRedemption(r, "reject")}>Reject</button>
              </div>
            )}
            {r.status === "paid" && (
              <p className="mt-2 text-xs text-[var(--a-muted)]">Payout record and ledger debit saved together — this is a coin redemption, not a manual cash record.</p>
            )}
          </article>
        ))}
        {!coinData.redemptions.length && <p className="text-sm text-[var(--a-muted)]">No redemption requests yet.</p>}
      </div>

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <h2 className="font-semibold">Balances</h2>
        <span className="text-xs text-[var(--a-muted)]">Available = ledger minus held. Liability above is every coin still owed.</span>
        <span className="ml-auto">{csvButton(coinBalances.length, () => downloadCsv("tearx-coin-balances.csv", [
          ["Stall", "Name", "Approval", "Collected kg", "Ledger coins", "Held coins", "Available coins", "Available INR"],
          ...coinBalances.map((b) => [b.vendor.stallName, b.vendor.fullName, b.vendor.approvalStatus,
            b.grams / 1000, b.ledgerCoins, b.heldCoins, b.availableCoins, coinsToInr(b.availableCoins)]),
        ]))}</span>
      </div>
      <div className={`${vCard} mb-6 overflow-x-auto`}>
        {coinBalances.length ? (
          <table className="w-full min-w-[560px] text-sm">
            <thead><tr className="text-left text-[11px] font-semibold uppercase tracking-widest text-[var(--a-muted)]">
              <th className="pb-2 pr-3">Vendor</th><th className="pb-2 pr-3">Weight</th>
              <th className="pb-2 pr-3">Ledger</th><th className="pb-2 pr-3">Held</th><th className="pb-2">Available</th>
            </tr></thead>
            <tbody className="divide-y divide-[var(--a-border)]">
              {coinBalances.map((b) => (
                <tr key={b.vendor.id}>
                  <td className="py-2.5 pr-3"><b>{b.vendor.stallName}</b>{" "}
                    <span className="text-xs text-[var(--a-muted)]">{b.vendor.fullName}{b.vendor.approvalStatus !== "approved" ? ` · ${b.vendor.approvalStatus}` : ""}</span></td>
                  <td className="py-2.5 pr-3">{b.grams ? fmtKg(b.grams) : "—"}</td>
                  <td className="py-2.5 pr-3">{fmtCoins(b.ledgerCoins)}</td>
                  <td className="py-2.5 pr-3">{b.heldCoins ? fmtCoins(b.heldCoins) : "—"}</td>
                  <td className="py-2.5 font-semibold">{fmtCoins(b.availableCoins)} <span className="text-xs font-semibold text-[var(--a-muted)]">· {coinInr(b.availableCoins)}</span></td>
                </tr>))}
            </tbody>
          </table>
        ) : <p className="text-sm text-[var(--a-muted)]">No approved vendors or coin balances yet.</p>}
      </div>

      <form className={`${vCard} mb-6`} aria-label="Manual TeaRX Coins adjustment"
        onSubmit={async (e) => { e.preventDefault();
          const amount = Number(adjustDraft.coins);
          if (!adjustDraft.accountId) { notify("Pick the vendor first."); return; }
          if (!Number.isInteger(amount) || amount <= 0) { notify("Enter a whole number of coins above zero."); return; }
          if (!adjustDraft.reason.trim()) { notify("A manual adjustment always needs a reason."); return; }
          const signed = adjustDraft.direction === "remove" ? -amount : amount;
          if (!confirm(`${signed > 0 ? "Add" : "Remove"} ${fmtCoins(amount)} (${coinInr(amount)}) ${signed > 0 ? "to" : "from"} ${coinName(adjustDraft.accountId)}?\n\nReason: ${adjustDraft.reason.trim()}\nThis is a permanent ledger entry — available coins can never go below zero.`)) return;
          if (await run("coins:adjust", { action: "coins:adjust", accountId: adjustDraft.accountId, coins: signed, reason: adjustDraft.reason.trim() }, "Adjustment recorded."))
            setAdjustDraft({ accountId: "", direction: "add", coins: "", reason: "" }); }}>
        <h2 className="font-semibold">Manual adjustment</h2>
        <p className="mt-1 text-xs leading-relaxed text-[var(--a-muted)]">
          For corrections only — order coins should come from distributing pools. The reason is saved on the ledger row the vendor can see.
        </p>
        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className={vLabel}>Vendor
            <select className={`${input} mt-1`} value={adjustDraft.accountId}
              onChange={(e) => setAdjustDraft((m) => ({ ...m, accountId: e.target.value }))}>
              <option value="">Pick a vendor…</option>
              {coinData.vendors.map((x) => (
                <option key={x.id} value={x.id}>{x.stallName} ({x.fullName}){x.approvalStatus !== "approved" ? ` — ${x.approvalStatus}` : ""}</option>))}
            </select></label>
          <label className={vLabel}>Direction
            <select className={`${input} mt-1`} value={adjustDraft.direction}
              onChange={(e) => setAdjustDraft((m) => ({ ...m, direction: e.target.value }))}>
              <option value="add">Add coins</option><option value="remove">Remove coins</option>
            </select></label>
          <label className={vLabel}>Coins
            <input className={`${input} mt-1`} inputMode="numeric" placeholder="e.g. 200" value={adjustDraft.coins}
              onChange={(e) => setAdjustDraft((m) => ({ ...m, coins: e.target.value }))} /></label>
          <label className={vLabel}>Reason (always)
            <input className={`${input} mt-1`} maxLength={500} placeholder="Why is this correction needed?" value={adjustDraft.reason}
              onChange={(e) => setAdjustDraft((m) => ({ ...m, reason: e.target.value }))} /></label>
        </div>
        <button type="submit" className={`${gold} mt-3`} disabled={busy === "coins:adjust"}>
          {busy === "coins:adjust" ? "Recording…" : "Record adjustment"}
        </button>
      </form>

      {coinData.settlements.length > 0 && <>
        <h2 className="mb-3 font-semibold">Distributed orders</h2>
        <div className={`${vCard} mb-6`}>
          <ul className="divide-y divide-[var(--a-border)]">
            {coinData.settlements.map((x) => (
              <li key={x.id} className="flex flex-wrap items-center gap-2 py-2.5 text-sm">
                <b>{x.orderId}</b>
                <span className="text-xs text-[var(--a-muted)]">
                  total {formatPayout(x.orderTotalPaise / 100)} · basis {fmtKg(x.basisTotalGrams)} · {formatShortDate(x.createdAt)}
                </span>
                <span className="ml-auto font-bold">{fmtCoins(x.poolCoins)} · {coinInr(x.poolCoins)}</span>
              </li>))}
          </ul>
        </div>
      </>}

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <h2 className="font-semibold">Ledger</h2>
        <span className="text-xs text-[var(--a-muted)]">
          Append-only{coinData.ledger.length > 100 ? ` · latest 100 of ${coinData.ledger.length} here, CSV has all` : ""}
        </span>
        <span className="ml-auto">{csvButton(coinData.ledger.length, () => downloadCsv("tearx-coin-ledger.csv", [
          ["Date", "Vendor", "Type", "Coins", "INR", "Order", "Vendor kg", "Basis kg", "Reason", "By"],
          ...coinData.ledger.map((e) => [e.createdAt, coinName(e.vendorAccountId), e.entryType, e.coins,
            coinsToInr(e.coins), e.orderReference, e.vendorGrams === null ? null : e.vendorGrams / 1000,
            e.basisTotalGrams === null ? null : e.basisTotalGrams / 1000, e.reason, e.createdBy]),
        ]))}</span>
      </div>
      <div className={vCard}>
        {coinData.ledger.length ? (
          <ul className="divide-y divide-[var(--a-border)]">
            {coinData.ledger.slice(0, 100).map((e) => (
              <li key={e.id} className="flex flex-wrap items-center gap-2 py-2.5 text-sm">
                <span className={`font-semibold ${e.coins > 0 ? "text-[#176B52]" : "text-[var(--a-bad)]"}`}>
                  {e.coins > 0 ? "+" : "−"}{fmtCoins(Math.abs(e.coins))}
                </span>
                <b>{coinName(e.vendorAccountId)}</b>
                <span className="text-xs text-[var(--a-muted)]">
                  {e.entryType === "order_credit"
                    ? `order ${e.orderReference ?? ""}${e.vendorGrams !== null && e.basisTotalGrams !== null ? ` · ${fmtKg(e.vendorGrams)} of ${fmtKg(e.basisTotalGrams)}` : ""}`
                    : e.entryType === "redemption_debit" ? "redemption paid"
                    : `manual adjustment${e.reason ? ` · ${e.reason}` : ""}`}
                  {" · "}{formatShortDate(e.createdAt)}
                </span>
                <span className="ml-auto text-xs font-semibold text-[var(--a-muted)]">{coinInr(Math.abs(e.coins))}</span>
              </li>))}
          </ul>
        ) : <p className="text-sm text-[var(--a-muted)]">No coin entries yet — distribute a delivered order&rsquo;s pool and it lands here.</p>}
      </div>
    </>;
  };

  return <div>
    <datalist id="tearx-admin-names">{adminNames.map((n) => <option key={n} value={n} />)}</datalist>
    <header className="mb-5 rounded-xl border border-white/10 bg-[#0B3D2E] bg-[radial-gradient(560px_220px_at_88%_-40%,rgb(23_107_82/0.55),transparent_70%)] px-5 py-5 text-white sm:px-6">
      <div className="flex flex-wrap items-end gap-x-8 gap-y-4">
        <div className="min-w-56 flex-1">
          <p className="font-mono text-[11px] font-medium uppercase tracking-[0.12em] text-[#D9A441]">TeaRX · vendor operations</p>
          <h1 className="mt-1 text-[26px] font-semibold leading-[1.1] tracking-[-0.03em]">Chai patti, planned properly.</h1>
          <p className="mt-1.5 max-w-[65ch] text-sm leading-relaxed text-emerald-50/80">
            Approvals, collections, routes, batches and follow-ups. Every number is a
            real loaded row — no tracking, no estimates dressed as facts.
          </p>
        </div>
        <dl className="flex divide-x divide-white/15" aria-label={`Today, ${formatDateOnly(today)}`}>
          {([[countQ("today"), "planned today"], [countQ("overdue"), "overdue"], [pendingAccounts, "to approve"]] as const).map(([n, l]) => (
            <div key={l} className="px-4 first:pl-0 last:pr-0">
              <dd className="font-mono text-xl font-medium leading-6">{n}</dd>
              <dt className="mt-0.5 text-[11px] text-emerald-100/75">{l}</dt>
            </div>))}
        </dl>
      </div>
    </header>

    <div className="mb-4 flex flex-wrap items-center gap-2">
      <label className="relative min-w-52 flex-1 sm:max-w-sm">
        <span className="sr-only">Search vendors by name, stall, phone, reference, area, route or assignee</span>
        <Search size={16} className="absolute left-3 top-3.5 text-[var(--a-muted)]" aria-hidden />
        <input className={`${input} pl-9`} placeholder="Name, stall, phone, reference, area…" value={q} onChange={(e) => { setQ(e.target.value); if (e.target.value && view === "overview") setView("collections"); }} />
      </label>
      {(q || quick !== "all") && <button className={ghost} onClick={() => { setQ(""); setQuick("all"); setAccountFilter("all"); }}>Clear</button>}
      <button className={`${ghost} ml-auto`} disabled={refreshing} onClick={retry} aria-label="Refresh vendor data">
        <RefreshCw size={14} className={refreshing ? "animate-spin motion-reduce:animate-none" : ""} aria-hidden />&nbsp;{refreshing ? "Refreshing…" : "Refresh"}</button>
    </div>
    <nav className="mb-5 flex overflow-x-auto border-b border-[var(--a-border)]" aria-label="Vendor operations views">
      {VIEWS.map((t) => <button key={t.id} aria-pressed={view === t.id} onClick={() => setView(t.id)}
        className={`a-tab min-h-11 shrink-0 cursor-pointer whitespace-nowrap px-3 text-[13px] ${view === t.id ? "font-semibold text-[var(--a-text)]" : "font-medium text-[var(--a-muted)] hover:text-[var(--a-text)]"}`}>
        {t.label}{t.n !== undefined && <span className="ml-1.5 font-mono text-[11px] text-[var(--a-muted)]">{t.n}</span>}
        {t.id === "accounts" && pendingAccounts > 0 && <span className="ml-1.5 rounded-full bg-[#D9A441] px-1.5 py-0.5 font-mono text-[11px] font-semibold text-[#0B3D2E]">{pendingAccounts}</span>}
        {t.id === "coins" && coinsActionCount > 0 && <span className="ml-1.5 rounded-full bg-[#D9A441] px-1.5 py-0.5 font-mono text-[11px] font-semibold text-[#0B3D2E]">{coinsActionCount}</span>}
      </button>)}
    </nav>
    {truncated.length > 0 && <p className="mb-4 rounded-xl border border-[#A16207]/40 bg-[var(--a-warn-bg)] px-4 py-2.5 text-xs">
      Counts below cover the loaded rows only — {truncated.map(([l, total, shown]) => `${l}: latest ${shown} of ${total}`).join(" · ")}.</p>}

    {view === "overview" && <>
      <div className="a-sheet sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {kpi("Pending approvals", String(pendingAccounts), "Portal accounts waiting on you", () => { setAccountFilter("pending"); go("accounts"); }, pendingAccounts > 0)}
        {kpi("New collections", String(countQ("new")), "Requested, not yet confirmed", () => go("collections", "new"))}
        {kpi("Planned today", String(countQ("today")), `Tomorrow: ${countQ("tomorrow")} · active plans only`, () => go("route", "today"))}
        {kpi("Overdue plans", String(countQ("overdue")), "Planned before today, still active", () => go("collections", "overdue"), countQ("overdue") > 0)}
        {kpi("Unassigned", String(countQ("unassigned")), "Active, nobody named to collect", () => go("collections", "unassigned"))}
        {kpi("Unscheduled", String(countQ("unscheduled")), "Active, no planned date yet", () => go("collections", "unscheduled"))}
        {kpi("Collected this week", String(countQ("week")), `By collected date · ${formatDateOnly(week.start)} – ${formatDateOnly(week.end)}`, () => go("collections", "week"))}
        {kpi("New shops", String(v.retailers.filter((r) => r.status === "new").length), "Shop enquiries not yet contacted", () => go("shops"))}
        {kpi("Overdue follow-ups", String(overdueFollowUps), "Accounts, signups and shops past their date", () => go("agenda"), overdueFollowUps > 0)}
        {kpi("Payouts recorded", formatPayout(payoutTotal), "Money already paid only — manual cash records and paid coin redemptions", () => go("accounts"))}
        {kpi("Actual collected", actual.length ? actual.map(([u, n]) => `${fmtQty(n)} ${u}`).join(" · ") : "—",
          "Recorded actuals by their own unit, never converted", () => go("collections", "collected"))}
        {kpi("Batches", String(batches.length), batches.length ? `${batches.filter((b) => b.status !== "closed").length} not closed` : "No production batches yet", () => go("batches"))}
      </div>
      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <section className={vCard} aria-label="Needs attention">
          <h2 className="font-bold">Needs attention</h2>
          <p className="mb-3 text-xs text-[var(--a-muted)]">Overdue and high-priority active collections, soonest first.</p>
          <div className="space-y-2">
            {sortCols(cols.filter((c) => quickTest.overdue(c) || quickTest.high(c))).slice(0, 6).map((c) => (
              <button key={c.id} onClick={() => goCollection(c.id)} className="flex w-full flex-wrap items-center gap-2 rounded-xl border border-[var(--a-border)] px-3.5 py-3 text-left text-sm transition hover:bg-[var(--a-soft)] motion-reduce:transition-none">
                <b>{c.fullName}</b><span className="text-xs text-[var(--a-muted)]">{c.area} · {c.plannedDate ? formatDateOnly(c.plannedDate) : "unscheduled"} · {c.assignee || "unassigned"}</span>
                <span className="ml-auto flex gap-1.5">{quickTest.overdue(c) && <span className="text-[11px] font-semibold uppercase text-[var(--a-bad)]">Overdue</span>}<Pill s={c.priority || "normal"} /></span>
              </button>))}
            {!cols.some((c) => quickTest.overdue(c) || quickTest.high(c)) && <p className="text-sm text-[var(--a-muted)]">Nothing overdue or high priority. Calm chai.</p>}
          </div>
        </section>
        <section className={vCard} aria-label="Today and tomorrow">
          <h2 className="font-bold">Today &amp; tomorrow</h2>
          <p className="mb-3 text-xs text-[var(--a-muted)]">Active planned collections. Plans are plans — nothing here is live tracking.</p>
          <div className="space-y-2">
            {sortCols(cols.filter((c) => quickTest.today(c) || quickTest.tomorrow(c))).slice(0, 6).map((c) => (
              <button key={c.id} onClick={() => goCollection(c.id)} className="flex w-full flex-wrap items-center gap-2 rounded-xl border border-[var(--a-border)] px-3.5 py-3 text-left text-sm transition hover:bg-[var(--a-soft)] motion-reduce:transition-none">
                <CalendarDays size={15} className="text-[#176B52]" aria-hidden /><b>{c.fullName}</b>
                <span className="text-xs text-[var(--a-muted)]">{c.plannedDate === today ? "Today" : "Tomorrow"}{c.plannedTime ? ` ${c.plannedTime.slice(0, 5)}` : ""} · {c.routeLabel || c.area} · {c.assignee || "unassigned"}</span>
              </button>))}
            {!cols.some((c) => quickTest.today(c) || quickTest.tomorrow(c)) && <p className="text-sm text-[var(--a-muted)]">Nothing planned for today or tomorrow yet.</p>}
          </div>
          <p className="mt-4 border-t border-[var(--a-border)] pt-3 text-xs leading-relaxed text-[var(--a-muted)]">
            TeaRX&rsquo;s 10% is one total pool divided among supplying vendors, not 10% each — per delivered order,
            as TeaRX Coins, and not a guaranteed amount. Payout entries only record money already paid.
          </p>
        </section>
      </div>
    </>}

    {(view === "collections" || view === "route") && (
      <div className="mb-4 flex flex-wrap items-center gap-1.5" role="group" aria-label="Collection quick filters">
        {QUICKS.map((t) => <button key={t.id} aria-pressed={quick === t.id} onClick={() => setQuick(t.id)}
          className={quick === t.id ? `${selectedChip}` : `${ghost}`}>
          {t.label}{t.id !== "all" ? ` (${countQ(t.id)})` : ""}</button>)}
      </div>
    )}

    {view === "collections" && <>
      <div className="mb-4 flex flex-wrap items-end gap-2">
        <div className="flex rounded-xl border border-[var(--a-border)] bg-[var(--a-soft)] p-1" role="group" aria-label="Collections layout">
          {(["pipeline", "list"] as const).map((l) => <button key={l} aria-pressed={layout === l} onClick={() => setLayout(l)}
            className={`min-h-9 cursor-pointer rounded-lg px-3.5 text-xs font-bold capitalize ${layout === l ? "bg-[#0B3D2E] text-white" : "text-[var(--a-muted)]"}`}>{l}</button>)}
        </div>
        <label className={vLabel}>Sort<select className={`${input} mt-1 w-44`} value={sort} onChange={(e) => setSort(e.target.value)}>
          <option value="planned">Planned date &amp; time</option><option value="priority">Priority</option>
          <option value="area">Area</option><option value="newest">Newest request</option><option value="oldest">Oldest request</option>
        </select></label>
        <span className="ml-auto flex flex-wrap gap-2">
          {csvButton(filteredCols.length, exportCollections)}
          <button className={ghost} onClick={printRoute}><Printer size={14} aria-hidden />&nbsp;Print route sheet</button>
        </span>
      </div>
      {selected.length > 0 && <section className="mb-4 rounded-xl border border-[#176B52]/40 bg-[#0B3D2E] p-4 text-white" aria-label="Bulk actions">
        <div className="flex flex-wrap items-center gap-2">
          <b className="text-sm">{selected.length} selected</b>
          <span className="text-xs text-emerald-100/70">Only fields you set are changed; blank means leave as is (bulk cannot clear a field).</span>
          <button className="ml-auto min-h-9 cursor-pointer rounded-lg border border-white/25 px-3 text-xs font-bold" onClick={() => { setSelected([]); setBulk({}); }}>Clear selection</button>
        </div>
        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {([["status", "Status"], ["priority", "Priority"]] as const).map(([k, label]) => (
            <label key={k} className="text-xs text-emerald-100/80">{label}
              <select className={`${input} mt-1`} value={bulk[k] ?? ""} onChange={(e) => setBulk((m) => ({ ...m, [k]: e.target.value }))}>
                <option value="">Leave unchanged</option>
                {k === "status" ? COLLECTION_STATUSES.map((s) => <option key={s} value={s}>{COLLECTION_LABELS[s]}</option>)
                  : PRIORITIES.map((p) => <option key={p} value={p}>{titleCase(p)}</option>)}
              </select></label>))}
          <label className="text-xs text-emerald-100/80">Planned date<input type="date" className={`${input} mt-1`} value={bulk.plannedDate ?? ""} onChange={(e) => setBulk((m) => ({ ...m, plannedDate: e.target.value }))} /></label>
          <label className="text-xs text-emerald-100/80">Planned time<input type="time" className={`${input} mt-1`} value={bulk.plannedTime ?? ""} onChange={(e) => setBulk((m) => ({ ...m, plannedTime: e.target.value }))} /></label>
          <label className="text-xs text-emerald-100/80">Assignee<input className={`${input} mt-1`} list="tearx-admin-names" maxLength={80} value={bulk.assignee ?? ""} onChange={(e) => setBulk((m) => ({ ...m, assignee: e.target.value }))} /></label>
          <label className="text-xs text-emerald-100/80">Route label<input className={`${input} mt-1`} maxLength={80} value={bulk.routeLabel ?? ""} onChange={(e) => setBulk((m) => ({ ...m, routeLabel: e.target.value }))} /></label>
        </div>
        <button className="mt-3 inline-flex min-h-11 cursor-pointer items-center rounded-lg bg-[#D9A441] px-5 text-sm font-semibold text-[#0B3D2E] disabled:opacity-50"
          disabled={busy === "bulk"} onClick={applyBulk}>{busy === "bulk" ? "Applying…" : `Apply to ${selected.length}`}</button>
      </section>}
      {!filteredCols.length ? empty("No collection requests yet.")
        : layout === "list" ? <div className="space-y-3">{filteredCols.map((c) => collectionCard(c))}</div>
        : <div className="grid items-start gap-4 md:grid-cols-2 xl:grid-cols-4">
            {COLLECTION_STATUSES.map((s) => {
              const list = filteredCols.filter((c) => c.status === s);
              return <section key={s} aria-label={`${COLLECTION_LABELS[s]} collections`}
                className="rounded-xl border border-[var(--a-border)] bg-[var(--a-soft)]/70 p-3">
                <h2 className="flex items-center gap-2 px-1 pb-3 text-sm font-semibold">
                  <span className={`h-2 w-2 rounded-full ${s === "collected" ? "bg-[#176B52]" : s === "new" ? "bg-[#D9A441]" : s === "scheduled" ? "bg-[#0B3D2E]" : "bg-[var(--a-muted)]"}`} aria-hidden />
                  {COLLECTION_LABELS[s]}<span className="ml-auto rounded-full bg-[var(--a-card)] px-2 py-0.5 text-[11px]">{list.length}</span></h2>
                <div className="space-y-2.5">{list.map((c) => collectionCard(c, true))}
                  {!list.length && <p className="px-1 pb-2 text-xs text-[var(--a-muted)]">None here.</p>}</div>
              </section>;
            })}
            {filteredCols.some((c) => !COLLECTION_STATUSES.includes(c.status as CollectionStatus)) && (
              <section aria-label="Other status collections" className="rounded-xl border border-[var(--a-border)] bg-[var(--a-soft)]/70 p-3">
                <h2 className="px-1 pb-3 text-sm font-semibold">Other status</h2>
                <div className="space-y-2.5">{filteredCols.filter((c) => !COLLECTION_STATUSES.includes(c.status as CollectionStatus)).map((c) => collectionCard(c, true))}</div>
              </section>)}
          </div>}
    </>}

    {view === "route" && <>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <p className="text-sm text-[var(--a-muted)]"><Route size={15} className="mr-1 inline text-[#176B52]" aria-hidden />
          Active collections by planned date, then route or area, then assignee. A plan board — not GPS.</p>
        <span className="ml-auto flex gap-2">{csvButton(filteredCols.length, exportCollections)}
          <button className={ghost} onClick={printRoute}><Printer size={14} aria-hidden />&nbsp;Print route sheet</button></span>
      </div>
      {!filteredCols.filter(isActive).length ? empty("No active collections to route yet.")
        : <div className="space-y-4">
          {groupBy(filteredCols.filter(isActive), (c) => c.plannedDate ?? "")
            .sort((a, b) => (a[0] || "9999").localeCompare(b[0] || "9999"))
            .map(([date, dayRows]) => (
              <section key={date || "unscheduled"} className={vCard} aria-label={date ? `Route for ${formatDateOnly(date)}` : "Unscheduled collections"}>
                <h2 className="flex flex-wrap items-center gap-2 font-semibold">
                  {date ? (date === today ? "Today" : date === tomorrow ? "Tomorrow" : formatDateOnly(date)) : "Unscheduled"}
                  {date && date < today && <span className="text-[11px] font-semibold uppercase text-[var(--a-bad)]">Overdue</span>}
                  <span className="text-xs font-semibold text-[var(--a-muted)]">{dayRows.length} stop(s) · {dayRows.filter((c) => !c.assignee).length} unassigned</span>
                </h2>
                {groupBy(dayRows, (c) => c.routeLabel || c.area || "No area").map(([route, routeRows]) => (
                  <div key={route} className="mt-4">
                    <h3 className="text-sm font-bold text-[#176B52]">{route}</h3>
                    {groupBy(routeRows, (c) => c.assignee || "Unassigned").map(([who, rows]) => (
                      <div key={who} className="mt-2">
                        <p className={`${vEyebrow} ${who === "Unassigned" ? "!text-[#A16207]" : ""}`}>{who}</p>
                        <ul className="mt-1.5 divide-y divide-[var(--a-border)]">
                          {rows.map((c) => <li key={c.id} className="flex flex-wrap items-center gap-2 py-2.5 text-sm">
                            <span className="w-12 shrink-0 font-mono text-xs text-[var(--a-muted)]">{(c.plannedTime ?? "").slice(0, 5) || "—"}</span>
                            <b>{c.fullName}</b>
                            <span className="text-xs text-[var(--a-muted)]">{c.area} · {c.readyQuantity} · {c.reference}</span>
                            {(c.priority === "high" || c.priority === "urgent") && <Pill s={c.priority} />}
                            <span className="ml-auto flex gap-1.5">
                              <a className={ghost} href={telHref(c.phone)} aria-label={`Call ${c.fullName}`}><Phone size={14} aria-hidden /></a>
                              <a className={ghost} href={mapHref(c.area)} target="_blank" rel="noreferrer" aria-label={`Search Maps for the area ${c.area} only`}><MapPin size={14} aria-hidden /></a>
                              <button className={ghost} onClick={() => goCollection(c.id)}>Edit</button>
                            </span>
                          </li>)}
                        </ul>
                      </div>))}
                  </div>))}
              </section>))}
        </div>}
    </>}

    {view === "agenda" && (() => {
      const shownFollowUps = followUps.filter((f) => hit(f.label, f.kind));
      const dates = [...new Set([
        ...searchedCols.filter((c) => isActive(c) && c.plannedDate).map((c) => c.plannedDate as string),
        ...shownFollowUps.map((f) => f.date),
      ])].sort();
      return !dates.length ? empty("Nothing planned and no follow-ups set yet.")
        : <div className="space-y-3">{dates.map((date) => (
          <section key={date} className={`${vCard} flex gap-4 ${date === today ? "!border-[#176B52]/60" : ""}`} aria-label={`Agenda ${formatDateOnly(date)}`}>
            <div className="w-16 shrink-0 text-center">
              <p className={`rounded-xl px-2 py-2.5 ${date === today ? "bg-[#0B3D2E] text-white" : "bg-[var(--a-soft)]"}`}>
                <span className="block text-xl font-semibold leading-none">{Number(date.slice(8, 10))}</span>
                <span className="mt-1 block text-[11px] font-bold uppercase tracking-widest">{formatDateOnly(date).split(" ")[1]}</span>
              </p>
              <p className="mt-1.5 text-[11px] font-bold uppercase text-[var(--a-muted)]">
                {date === today ? "Today" : date === tomorrow ? "Tomorrow" : date < today ? "Past" : formatDateOnly(date).split(" ")[2]}</p>
            </div>
            <div className="min-w-0 flex-1 space-y-2">
              {searchedCols.filter((c) => isActive(c) && c.plannedDate === date).map((c) => (
                <button key={c.id} onClick={() => goCollection(c.id)} className="flex w-full flex-wrap items-center gap-2 rounded-xl border border-[var(--a-border)] px-3.5 py-2.5 text-left text-sm hover:bg-[var(--a-soft)]">
                  <Truck size={15} className="text-[#176B52]" aria-hidden /><b>{c.fullName}</b>
                  <span className="text-xs text-[var(--a-muted)]">{(c.plannedTime ?? "").slice(0, 5)} {c.routeLabel || c.area} · {c.assignee || "unassigned"}</span>
                  {date < today && <span className="ml-auto text-[11px] font-semibold uppercase text-[var(--a-bad)]">Overdue</span>}
                </button>))}
              {shownFollowUps.filter((f) => f.date === date).map((f) => (
                <button key={`${f.kind}-${f.id}`} onClick={() => { setOpenId(f.id); setView(f.view); }}
                  className="flex w-full flex-wrap items-center gap-2 rounded-xl border border-dashed border-[#A16207]/50 px-3.5 py-2.5 text-left text-sm hover:bg-[var(--a-soft)]">
                  <ClipboardList size={15} className="text-[#A16207]" aria-hidden /><span>Follow up · <b>{f.label}</b></span>
                  <span className="text-xs text-[var(--a-muted)]">{f.kind}</span>
                  {date < today && <span className="ml-auto text-[11px] font-semibold uppercase text-[var(--a-bad)]">Overdue</span>}
                </button>))}
            </div>
          </section>))}</div>;
    })()}

    {view === "accounts" && <>
      <div className="mb-4 flex flex-wrap items-center gap-1.5" role="group" aria-label="Account approval filter">
        {["all", "pending", "approved", "rejected"].map((s) => (
          <button key={s} aria-pressed={accountFilter === s} onClick={() => setAccountFilter(s)}
            className={accountFilter === s ? `${selectedChip}` : `${ghost}`}>
            {titleCase(s)} ({s === "all" ? accounts.length : accounts.filter((a) => a.approvalStatus === s).length})</button>))}
        <span className="ml-auto">{csvButton(filteredAccounts.length, () => downloadCsv("tearx-vendor-accounts.csv", [
          ["Stall", "Name", "Phone", "Email", "Area", "City", "Used patti", "Collection time", "Approval", "Follow-up", "Private admin note", "Joined"],
          ...filteredAccounts.map((a) => [a.stallName, a.fullName, a.phone, a.email, a.area, a.city, a.dailyQuantity, a.collectionTime, a.approvalStatus, a.followUpDate, a.adminNote, a.createdAt]),
        ]))}</span>
      </div>
      <p className={`${vCard} mb-4 text-sm leading-relaxed text-[var(--a-muted)]`}>
        Payouts here are manual records of cash <b className="text-[var(--a-text)]">already paid</b> — recording one does not send money,
        and there is no balance or formula behind a manual record. TeaRX&rsquo;s 10% pool lives in the Coins view, where a paid redemption writes its own payout record.
      </p>
      <div className="space-y-3">{filteredAccounts.map(accountCard)}
        {!filteredAccounts.length && empty("No vendor portal accounts yet.")}</div>
    </>}

    {view === "coins" && coinsView()}

    {view === "signups" && <>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <p className="text-sm text-[var(--a-muted)]">{SIGNUP_STATUSES.map((s) => `${titleCase(s)} ${v.signups.filter((x) => x.status === s).length}`).join(" · ")}</p>
        <span className="ml-auto">{csvButton(filteredSignups.length, () => downloadCsv("tearx-vendor-signups.csv", [
          ["Reference", "Stall", "Name", "Phone", "Area", "City", "Used patti", "Collection time", "Status", "Follow-up", "Private admin note", "Joined"],
          ...filteredSignups.map((s) => [s.reference, s.stallName, s.fullName, s.phone, s.area, s.city, s.dailyQuantity, s.collectionTime, s.status, s.followUpDate, s.adminNote, s.createdAt]),
        ]))}</span>
      </div>
      <div className="space-y-3">{filteredSignups.map((s) => entityCard("signup", s))}
        {!filteredSignups.length && empty("No chai vendors have joined yet.")}</div>
    </>}

    {view === "shops" && <>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <p className="text-sm text-[var(--a-muted)]">Shop pipeline, stage by stage — move a shop with its status control.</p>
        <span className="ml-auto">{csvButton(filteredShops.length, () => downloadCsv("tearx-shops.csv", [
          ["Reference", "Business", "Contact", "Type", "Phone", "Email", "Area", "Interest", "Status", "Follow-up", "Private admin note", "Enquired"],
          ...filteredShops.map((r) => [r.reference, r.businessName, r.fullName, r.businessType, r.phone, r.email, r.area, r.interest, r.status, r.followUpDate, r.adminNote, r.createdAt]),
        ]))}</span>
      </div>
      {!filteredShops.length ? empty("No shops or cafes have enquired yet.")
        : <div className="space-y-6">
          {[...SHOP_STATUSES, ...new Set(filteredShops.map((r) => r.status).filter((s) => !SHOP_STATUSES.includes(s)))].map((s) => {
            const list = filteredShops.filter((r) => r.status === s);
            return <section key={s} aria-label={`${titleCase(s)} shops`}>
              <h2 className="mb-3 flex items-center gap-2 font-semibold"><Store size={16} className="text-[#176B52]" aria-hidden />
                {titleCase(s)}<span className="rounded-full bg-[var(--a-soft)] px-2 py-0.5 text-[11px]">{list.length}</span></h2>
              <div className="space-y-3">{list.map((r) => entityCard("retailer", r))}
                {!list.length && <p className="text-xs text-[var(--a-muted)]">No shops at this stage.</p>}</div>
            </section>;
          })}
        </div>}
    </>}

    {view === "batches" && <>
      <form className={`${vCard} mb-4`} aria-label="Create a production batch"
        onSubmit={async (e) => { e.preventDefault();
          if (!newBatch.code.trim()) { notify("Give the batch a code first."); return; }
          if (!newBatch.batchDate) { notify("Pick the batch date."); return; }
          if (await run("batch:new", { action: "batch:create", code: newBatch.code.trim(), batchDate: newBatch.batchDate, status: newBatch.status, note: newBatch.note.trim() || null }, "Batch created."))
            setNewBatch({ code: "", batchDate: localToday(), status: "planned", note: "" }); }}>
        <h2 className="flex items-center gap-2 font-semibold"><Layers size={17} className="text-[#176B52]" aria-hidden /> New batch</h2>
        <p className="mt-1 text-xs text-[var(--a-muted)]">Link collected patti to it from each collection&rsquo;s editor — that link is the traceability, nothing is estimated.</p>
        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className={vLabel}>Code<input className={`${input} mt-1`} maxLength={40} placeholder="e.g. TRX-2026-12-A" value={newBatch.code} onChange={(e) => setNewBatch((m) => ({ ...m, code: e.target.value }))} /></label>
          <label className={vLabel}>Batch date<input type="date" className={`${input} mt-1`} value={newBatch.batchDate} onChange={(e) => setNewBatch((m) => ({ ...m, batchDate: e.target.value }))} /></label>
          <label className={vLabel}>Status<select className={`${input} mt-1`} value={newBatch.status} onChange={(e) => setNewBatch((m) => ({ ...m, status: e.target.value }))}>
            {BATCH_STATUSES.map((s) => <option key={s} value={s}>{titleCase(s)}</option>)}</select></label>
          <label className={vLabel}>Note<input className={`${input} mt-1`} maxLength={500} value={newBatch.note} onChange={(e) => setNewBatch((m) => ({ ...m, note: e.target.value }))} /></label>
        </div>
        <button type="submit" className={`${gold} mt-3`} disabled={busy === "batch:new"}>{busy === "batch:new" ? "Creating…" : "Create batch"}</button>
      </form>
      <div className="space-y-3">
        {filteredBatches.map((b: VBatch) => {
          const linked = cols.filter((c) => c.batchId === b.id);
          const totals = unitTotals(linked);
          const seed = { code: b.code, batchDate: b.batchDate, status: b.status, note: b.note ?? "" };
          const t = batchDrafts[b.id] ?? seed;
          const set = (patch: Record<string, string>) => setBatchDrafts((m) => ({ ...m, [b.id]: { ...(m[b.id] ?? seed), ...patch } }));
          return <article key={b.id} className={vCard}>
            <div className="flex flex-wrap items-center gap-2.5">
              <PackageCheck size={18} className="text-[#176B52]" aria-hidden />
              <p className="font-semibold">{b.code}</p>
              <span className="text-xs text-[var(--a-muted)]">{formatDateOnly(b.batchDate)} · {linked.length} linked collection(s)
                {totals.length ? ` · actual ${totals.map(([u, n]) => `${fmtQty(n)} ${u}`).join(" · ")} (by unit, not converted)` : ""}</span>
              <span className="ml-auto"><Pill s={b.status} /></span>
            </div>
            {linked.length ? <ul className="mt-3 space-y-1.5 text-sm">{linked.map((c) => (
              <li key={c.id} className="flex flex-wrap items-center gap-2">
                <button className="font-semibold text-[var(--a-accent)] underline" onClick={() => goCollection(c.id)}>{c.reference}</button>
                <span>{c.fullName}</span>
                <span className="text-xs text-[var(--a-muted)]">{c.area}
                  {c.collectedDate ? ` · collected ${formatDateOnly(c.collectedDate)}` : ""}
                  {c.actualQuantity !== null && c.actualQuantity !== undefined && c.actualUnit ? ` · ${fmtQty(Number(c.actualQuantity))} ${c.actualUnit}` : " · no actual recorded"}
                  {c.conditionNote ? ` · ${c.conditionNote}` : ""}</span>
              </li>))}</ul>
              : <p className="mt-3 text-sm text-[var(--a-muted)]">No collections linked yet — open a collected request and pick this batch.</p>}
            <form className="mt-4 grid gap-3 border-t border-[var(--a-border)] pt-4 sm:grid-cols-2 lg:grid-cols-4" aria-label={`Edit batch ${b.code}`}
              onSubmit={async (e) => { e.preventDefault();
                if (!t.code.trim() || !t.batchDate) { notify("A batch needs a code and a date."); return; }
                if (await run(`batch:${b.id}`, { action: "batch:update", batchId: b.id, code: t.code.trim(), batchDate: t.batchDate, status: t.status, note: t.note.trim() || null }, "Batch saved."))
                  setBatchDrafts((m) => { const n = { ...m }; delete n[b.id]; return n; }); }}>
              <label className={vLabel}>Code<input className={`${input} mt-1`} maxLength={40} value={t.code} onChange={(e) => set({ code: e.target.value })} /></label>
              <label className={vLabel}>Batch date<input type="date" className={`${input} mt-1`} value={t.batchDate} onChange={(e) => set({ batchDate: e.target.value })} /></label>
              <label className={vLabel}>Status<select className={`${input} mt-1`} value={t.status} onChange={(e) => set({ status: e.target.value })}>
                {!BATCH_STATUSES.includes(t.status) && <option value={t.status}>{titleCase(t.status)}</option>}
                {BATCH_STATUSES.map((s) => <option key={s} value={s}>{titleCase(s)}</option>)}</select></label>
              <label className={vLabel}>Note<input className={`${input} mt-1`} maxLength={500} value={t.note} onChange={(e) => set({ note: e.target.value })} /></label>
              <div><button type="submit" className={ghost} disabled={busy === `batch:${b.id}`}>{busy === `batch:${b.id}` ? "Saving…" : "Save batch"}</button></div>
            </form>
          </article>;
        })}
        {!filteredBatches.length && empty("No production batches yet.")}
      </div>
    </>}

    {(view === "proofs" || view === "qr" || view === "stock" || view === "shopOrders" || view === "analytics") && (
      <VendorNextPack view={view} v={v} run={run} notify={notify} retry={retry} />
    )}

    {view === "activity" && (
      !filteredAudit.length ? empty("No admin activity recorded yet — approvals, plans, batches and notes will appear here.")
      : <ol className={`${vCard} relative space-y-0`} aria-label="Admin activity">
          {filteredAudit.map((a) => (
            <li key={a.id} className="relative flex gap-3.5 border-b border-[var(--a-border)] py-3.5 last:border-0">
              <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--a-soft)]" aria-hidden>
                <ClipboardList size={14} className="text-[#176B52]" /></span>
              <div className="min-w-0">
                <p className="text-sm">{a.summary}</p>
                <p className="mt-0.5 text-xs text-[var(--a-muted)]">
                  {d.users.find((u) => u.userId === a.adminUserId)?.name || "Admin"} · {titleCase(a.entityType)} · {a.action} · {formatShortDate(a.createdAt)}
                  {" "}{new Date(a.createdAt).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" })}
                </p>
              </div>
            </li>))}
        </ol>
    )}
  </div>;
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
