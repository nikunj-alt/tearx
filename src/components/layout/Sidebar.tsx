"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import {
  Home,
  ShoppingBag,
  Sparkles,
  BookOpen,
  Compass,
  MapPin,
  Info,
  Package,
  HelpCircle,
  Settings as SettingsIcon,
  ChevronRight,
  ChevronUp,
  ChevronsLeft,
  ChevronsRight,
  LogOut,
  Sun,
  Moon,
  Store,
  UserCheck,
} from "lucide-react";
import { useAppSettings } from "@/context/AppSettingsContext";
import { useAuth } from "@/components/auth/AuthProvider";
import { useCart } from "@/components/cart/CartProvider";
import BrandLogo from "@/components/ui/BrandLogo";
import { cn } from "@/lib/utils";

interface NavItem {
  path: string;
  icon: typeof Home;
  label: { en: string; hi: string };
  external?: boolean;
  badgeKey?: "cart";
  children?: NavItem[];
}

const NAV: NavItem[] = [
  { path: "/", icon: Home, label: { en: "Home", hi: "होम" } },
  { path: "/products", icon: ShoppingBag, label: { en: "Market", hi: "बाज़ार" }, badgeKey: "cart" },
  {
    path: "#craft",
    icon: Sparkles,
    label: { en: "Craft & Story", hi: "प्रक्रिया और गाइड" },
    children: [
      { path: "/process", icon: Compass, label: { en: "7-Step Process", hi: "7-चरणीय प्रक्रिया" } },
      { path: "/guides", icon: BookOpen, label: { en: "Care Guides", hi: "गाइड" } },
      { path: "/journal", icon: BookOpen, label: { en: "Journal", hi: "जर्नल" } },
    ],
  },
  { path: "/find-us", icon: MapPin, label: { en: "Find Us", hi: "हमसे मिलें" } },
  { path: "/about", icon: Info, label: { en: "Our Story", hi: "हमारी कहानी" } },
  { path: "/my-orders", icon: Package, label: { en: "My Orders", hi: "मेरे ऑर्डर" } },
  { path: "/contact", icon: HelpCircle, label: { en: "Help", hi: "मदद" } },
  {
    path: "https://tearx-vendors.vercel.app",
    icon: Store,
    label: { en: "Chai Vendors", hi: "चाय विक्रेता" },
    external: true,
  },
];

export default function Sidebar() {
  const pathname = usePathname() || "/";
  const { settings, updateSetting, openSettings, openAuth } = useAppSettings();
  const { user, signOut } = useAuth();
  const { items } = useCart();
  const [openGroup, setOpenGroup] = useState<string | null>("#craft");

  const collapsed = settings.sidebarCollapsed;
  const hindi = settings.language === "hi";
  const isDark = settings.theme === "dark";
  const cartTotal = items.reduce((s, i) => s + i.qty, 0);

  const toggleCollapsed = () => updateSetting("sidebarCollapsed", !collapsed);
  const isActive = (p: string) => (p === "/" ? pathname === "/" : pathname === p || pathname.startsWith(`${p}/`));
  const groupActive = (item: NavItem) => !!item.children?.some((c) => isActive(c.path));

  const displayName = user?.name?.split(" ")[0] || (user?.userId ? `@${user.userId}` : "Guest");
  const initials = (user?.name || user?.email || "TX").slice(0, 2).toUpperCase();

  const Row = ({ item }: { item: NavItem }) => {
    const Icon = item.icon;
    const hasChildren = !!item.children?.length;
    const open = openGroup === item.path;
    const active = !item.external && (hasChildren ? groupActive(item) : isActive(item.path));
    const badge = item.badgeKey === "cart" && cartTotal > 0 ? cartTotal : null;

    const body = (
      <>
        {active && (
          <motion.span
            layoutId="tearx-sidebar-accent"
            className="absolute left-0 top-1/2 h-7 w-[3px] -translate-y-1/2 rounded-full accent-grad-v"
            transition={{ type: "spring", stiffness: 400, damping: 32 }}
          />
        )}
        <span className="relative shrink-0">
          <Icon strokeWidth={1.75} className="h-[18px] w-[18px]" />
          {collapsed && badge && (
            <span className="absolute -right-2 -top-2 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#c99730] px-1 text-[9px] font-bold text-[#0e2b21]">
              {badge}
            </span>
          )}
        </span>
        {!collapsed && (
          <>
            <span className="flex-1 truncate text-left text-sm font-medium">
              {hindi ? item.label.hi : item.label.en}
            </span>
            {badge && (
              <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-[#c99730] px-1.5 text-[10px] font-bold text-[#0e2b21]">
                {badge}
              </span>
            )}
            {hasChildren ? (
              <ChevronUp
                strokeWidth={2}
                className={cn("h-4 w-4 opacity-60 transition-transform duration-300", !open && "rotate-180")}
              />
            ) : (
              active && <ChevronRight strokeWidth={2} className="h-4 w-4 opacity-60" />
            )}
          </>
        )}
      </>
    );

    const rowClass = cn(
      "group/row relative flex items-center rounded-xl transition-colors duration-200",
      collapsed ? "h-11 w-11 justify-center" : "h-11 gap-3 px-3",
      active
        ? "bg-leaf-deep/10 text-leaf-deep dark:bg-white/[0.10] dark:text-[#f3e2bd]"
        : "text-stone hover:bg-black/[0.04] hover:text-soil dark:text-white/65 dark:hover:bg-white/[0.06] dark:hover:text-white",
    );

    const flyout = collapsed && (
      <span className="pointer-events-none absolute left-[calc(100%+14px)] top-1/2 z-50 -translate-y-1/2 whitespace-nowrap rounded-lg accent-grad px-3 py-1.5 text-xs font-semibold text-white opacity-0 shadow-lg transition-all duration-200 group-hover/row:opacity-100">
        {hindi ? item.label.hi : item.label.en}
      </span>
    );

    if (hasChildren) {
      return (
        <button
          type="button"
          onClick={() => (collapsed ? toggleCollapsed() : setOpenGroup(open ? null : item.path))}
          className={cn(rowClass, "w-full")}
        >
          {body}
          {flyout}
        </button>
      );
    }

    if (item.external) {
      return (
        <a href={item.path} target="_blank" rel="noreferrer" className={rowClass}>
          {body}
          {flyout}
        </a>
      );
    }

    return (
      <Link href={item.path} className={rowClass}>
        {body}
        {flyout}
      </Link>
    );
  };

  return (
    <aside
      className={cn(
        "fixed left-3 top-3 bottom-3 z-40 hidden lg:flex flex-col rounded-[26px] border transition-[width] duration-300 backdrop-blur-2xl",
        "border-black/10 bg-white/80 shadow-[0_24px_70px_rgba(30,40,60,0.16)]",
        "dark:border-white/12 dark:bg-[#091812]/85 dark:shadow-[0_24px_70px_rgba(0,0,0,0.6)]",
        collapsed ? "w-[76px]" : "w-[264px]",
      )}
    >
      {/* Collapse handle */}
      <button
        type="button"
        onClick={toggleCollapsed}
        aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
        className="absolute -right-3.5 top-[72px] z-50 flex h-7 w-7 items-center justify-center rounded-lg border shadow-lg transition-colors border-black/10 bg-white text-stone hover:text-soil dark:border-white/15 dark:bg-[#0f261d] dark:text-white/75 dark:hover:text-[#f3e2bd]"
      >
        {collapsed ? (
          <ChevronsRight strokeWidth={2.4} className="h-3.5 w-3.5" />
        ) : (
          <ChevronsLeft strokeWidth={2.4} className="h-3.5 w-3.5" />
        )}
      </button>

      {/* Brand */}
      <Link
        href="/"
        className={cn("flex items-center pt-5 pb-4", collapsed ? "justify-center" : "px-4 gap-2.5")}
      >
        <BrandLogo className="h-9 w-9 ring-1 ring-black/10 dark:ring-[#f3e2bd]/30" sizes="36px" priority />
        {!collapsed && (
          <div className="min-w-0">
            <span className="block truncate font-display text-[17px] font-bold tracking-tight text-soil dark:text-white">
              Tea<span className="text-[#c99730]">RX</span>
            </span>
            <span className="block text-[10px] font-mono uppercase tracking-[0.16em] text-stone dark:text-emerald-300/80">
              Circular Goods
            </span>
          </div>
        )}
      </Link>

      <div className="mx-4 h-px bg-black/10 dark:bg-white/10" />

      {/* Navigation */}
      <nav
        aria-label="Sidebar"
        className={cn(
          "min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 py-4 space-y-1",
          "[scrollbar-width:thin] [&::-webkit-scrollbar]:w-1.5",
          "[&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-black/15",
          "dark:[&::-webkit-scrollbar-thumb]:bg-white/20 [&::-webkit-scrollbar-track]:bg-transparent",
        )}
      >
        {NAV.map((item) => (
          <div key={item.path}>
            <Row item={item} />
            <AnimatePresence initial={false}>
              {!collapsed && item.children && openGroup === item.path && (
                <motion.div
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: "auto", opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
                  className="overflow-hidden"
                >
                  <div className="relative ml-[22px] mt-1 space-y-1 pl-3">
                    <span className="absolute left-0 top-1 bottom-1 w-px bg-black/12 dark:bg-white/15" />
                    {item.children.map((child) => (
                      <Link
                        key={child.path}
                        href={child.path}
                        className={cn(
                          "flex h-9 items-center gap-2.5 rounded-lg px-3 text-sm transition-colors duration-200",
                          isActive(child.path)
                            ? "bg-leaf-deep/10 font-medium text-leaf-deep dark:bg-white/[0.10] dark:text-[#f3e2bd]"
                            : "text-stone hover:bg-black/[0.04] hover:text-soil dark:text-white/60 dark:hover:bg-white/[0.05] dark:hover:text-white",
                        )}
                      >
                        <span className="flex-1 truncate">{hindi ? child.label.hi : child.label.en}</span>
                        <ChevronRight strokeWidth={2} className="h-3.5 w-3.5 opacity-50" />
                      </Link>
                    ))}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        ))}
      </nav>

      {/* Settings */}
      <div className="px-3 pb-2">
        <button
          type="button"
          onClick={openSettings}
          className={cn(
            "group/row relative flex w-full items-center rounded-xl transition-colors duration-200 text-stone hover:bg-black/[0.04] hover:text-soil dark:text-white/65 dark:hover:bg-white/[0.06] dark:hover:text-white",
            collapsed ? "h-11 w-11 justify-center" : "h-11 gap-3 px-3",
          )}
        >
          <SettingsIcon strokeWidth={1.75} className="h-[18px] w-[18px] shrink-0" />
          {!collapsed && <span className="flex-1 text-left text-sm font-medium">{hindi ? "सेटिंग्स" : "Settings"}</span>}
        </button>
      </div>

      <div className="mx-4 h-px bg-black/10 dark:bg-white/10" />

      {/* User + Theme Toggle */}
      <div className={cn("flex items-center gap-2.5 py-3.5", collapsed ? "flex-col px-3" : "px-4")}>
        {user ? (
          <>
            <Link
              href="/my-orders"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl accent-grad text-[11px] font-bold text-white ring-2 ring-black/5 dark:ring-white/15"
              title={displayName}
            >
              {initials}
            </Link>
            {!collapsed && (
              <>
                <span className="flex-1 truncate text-sm font-medium text-soil dark:text-white/85">
                  {displayName}
                </span>
                <button
                  type="button"
                  onClick={() => signOut()}
                  aria-label="Sign out"
                  className="text-stone hover:text-soil dark:text-white/55 dark:hover:text-white"
                >
                  <LogOut strokeWidth={1.75} className="h-4 w-4" />
                </button>
              </>
            )}
          </>
        ) : (
          <button
            type="button"
            onClick={openAuth}
            className={cn(
              "flex items-center justify-center gap-2 rounded-xl accent-grad text-xs font-semibold text-white shadow-sm transition-transform active:scale-95",
              collapsed ? "h-10 w-10" : "h-10 flex-1 px-3",
            )}
            title={hindi ? "साइन इन" : "Sign In"}
          >
            <UserCheck className="h-4 w-4 shrink-0" />
            {!collapsed && <span>{hindi ? "साइन इन" : "Sign In"}</span>}
          </button>
        )}

        <button
          type="button"
          onClick={() => updateSetting("theme", isDark ? "light" : "dark")}
          aria-label={isDark ? "Switch to light theme" : "Switch to dark theme"}
          title={isDark ? "Light mode" : "Dark mode"}
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-black/10 bg-black/[0.03] text-stone transition-colors hover:text-soil dark:border-white/15 dark:bg-white/[0.06] dark:text-[#f3e2bd] dark:hover:bg-white/[0.12]"
        >
          {isDark ? <Sun strokeWidth={2} className="h-4 w-4" /> : <Moon strokeWidth={2} className="h-4 w-4" />}
        </button>
      </div>
    </aside>
  );
}
