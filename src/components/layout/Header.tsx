"use client";

import React, { useState, Suspense } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { NAV_LINKS } from "@/lib/constants";
import { Globe } from "lucide-react";
import { useCart } from "@/components/cart/CartProvider";
import CartCount from "@/components/cart/CartCount";
import { CartIcon } from "@/components/icons";
import BrandLogo from "@/components/ui/BrandLogo";
import AccountModal from "@/components/auth/AccountModal";
import SettingsModal from "@/components/settings/SettingsModal";
import QuickSearchModal from "@/components/search/QuickSearchModal";
import { useAuth } from "@/components/auth/AuthProvider";
import { useAppSettings } from "@/context/AppSettingsContext";
import { useSiteContent } from "@/hooks/useSiteContent";
import { NAV_CONTENT_KEYS, type SiteContent } from "@/lib/site-content";

export default function Header() {
  const { openCart } = useCart();
  const { user, signOut, refresh } = useAuth();
  const { settings, updateSetting, openSettings, openSearch, isAuthOpen, openAuth, closeAuth } = useAppSettings();
  const c = useSiteContent();

  const [notifOpen, setNotifOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const isHindi = settings.language === "hi";

  const handleLogout = async () => {
    await signOut();
    setUserMenuOpen(false);
  };

  return (
    <>
      <header className="sticky top-3 z-40 mx-3 lg:mx-4 xl:mx-6">
        <div
          className="relative mx-auto flex h-[68px] max-w-7xl items-center justify-between gap-2.5 overflow-hidden rounded-[24px] border px-3 backdrop-blur-2xl sm:gap-3 sm:px-4
                     border-black/[0.06] bg-gradient-to-b from-white/85 to-white/70
                     shadow-[0_1px_0_rgba(255,255,255,0.95)_inset,0_2px_6px_rgba(30,40,60,0.05),0_22px_60px_-18px_rgba(30,40,60,0.22)]
                     dark:border-white/[0.12] dark:from-[#0e261d]/85 dark:to-[#081711]/80
                     dark:shadow-[0_1px_0_rgba(255,255,255,0.16)_inset,0_22px_60px_-18px_rgba(0,0,0,0.65)]"
        >
          {/* Specular top edge highlight */}
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-10 top-0 h-px bg-gradient-to-r from-transparent via-white/80 to-transparent dark:via-[#f3e2bd]/35"
          />

          {/* Left: Brand Logo & Title (the desktop dock owns this on lg+) */}
          <div className="flex items-center gap-3 lg:hidden">
            <Link href="/" className="flex items-center gap-2.5 group">
              <BrandLogo
                className="h-10 w-10 ring-2 ring-emerald-500/35 group-hover:ring-emerald-500 transition-all shadow-sm"
                sizes="40px"
                priority
              />
              <div className="flex items-center gap-1.5">
                <span className="font-display text-lg font-bold tracking-tight text-soil dark:text-white">
                  {c.store_name}
                </span>
                <span className="h-2 w-2 rounded-full bg-emerald-500 ml-0.5" title="Online" />
              </div>
            </Link>
          </div>

          {/* Center: Search Pill */}
          <div className="flex-1 max-w-sm lg:max-w-md hidden lg:block">
            <button
              type="button"
              onClick={openSearch}
              className="flex min-w-0 w-full items-center justify-between gap-2 rounded-full bg-white/60 hover:bg-white px-4 py-2 text-xs text-stone border border-black/5 shadow-sm transition-all group dark:border-white/12 dark:bg-white/[0.08] dark:text-white/75 dark:hover:bg-white/[0.14] dark:hover:text-white"
            >
              <div className="flex min-w-0 flex-1 items-center gap-2">
                <svg className="h-4 w-4 shrink-0 text-tea group-hover:text-leaf-deep dark:group-hover:text-[#f3e2bd] transition-colors" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                </svg>
                <span className="truncate">{c.header_search_placeholder}</span>
              </div>
              <kbd className="hidden shrink-0 sm:inline-block rounded-md bg-black/5 px-2 py-0.5 font-mono text-[10px] text-stone group-hover:bg-leaf-deep group-hover:text-white transition-colors dark:bg-white/10 dark:text-white/70">
                ⌘K
              </kbd>
            </button>
          </div>

          {/* Navigation Links for Desk */}
          <nav className="hidden xl:flex items-center gap-5 text-xs font-semibold" aria-label="Main">
            <Suspense fallback={null}>
              <ActiveNavLinks />
            </Suspense>
          </nav>

          {/* Right Action Icons & User Account */}
          <div className="flex items-center gap-1.5 sm:gap-2.5">
            {/* Mobile search trigger */}
            <button
              type="button"
              onClick={openSearch}
              className="flex h-9 w-9 items-center justify-center rounded-full text-stone hover:bg-black/5 hover:text-soil lg:hidden"
              aria-label="Search"
            >
              <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
              </svg>
            </button>

            {/* Language switcher button */}
            <button
              type="button"
              onClick={() => { setNotifOpen(false); updateSetting("language", isHindi ? "en" : "hi"); }}
              className="hidden lg:flex items-center gap-1 rounded-full bg-white/60 hover:bg-white px-3 py-1.5 text-xs font-semibold text-soil border border-black/5 shadow-sm transition-all dark:border-white/15 dark:bg-white/10 dark:text-white/85 dark:hover:bg-white/15"
              title="Change Language"
            >
              <Globe size={14} strokeWidth={1.5} aria-hidden />
              <span>{isHindi ? "हिंदी" : "Eng"}</span>
            </button>

            {/* Notification Bell */}
            <div className="relative hidden sm:block">
              <button
                type="button"
                onClick={() => { setNotifOpen(!notifOpen); setUserMenuOpen(false); setMobileNavOpen(false); }}
                className="relative flex h-9 w-9 items-center justify-center rounded-full text-stone hover:bg-white/80 hover:text-soil transition-all"
                aria-label="Notifications"
              >
                <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9" />
                </svg>
                <span className="absolute top-1.5 right-1.5 h-2 w-2 rounded-full bg-amber-500" />
              </button>

              {notifOpen && (
                <div
                  className="glass-strong absolute right-0 mt-2 w-80 rounded-2xl p-4 shadow-natural border border-white/30 z-50 text-xs animate-in fade-in"
                  onClick={(e) => e.stopPropagation()}
                >
                  <div className="flex items-center justify-between border-b border-leaf-deep/10 pb-2">
                    <span className="font-semibold text-leaf-deep">{c.header_notifications_title}</span>
                    <span className="flex items-center gap-1.5 text-[10px] text-tea font-bold uppercase tracking-wider">
                      <BrandLogo className="h-5 w-5 ring-1 ring-leaf-deep/20" sizes="20px" />
                      {c.store_name}
                    </span>
                  </div>
                  <div className="mt-3 space-y-2.5">
                    <div className="rounded-xl bg-white/70 p-2.5 border border-leaf-deep/5">
                      <p className="font-medium text-soil">{c.header_notif_1_title}</p>
                      <p className="text-[11px] text-stone mt-0.5">{c.header_notif_1_body}</p>
                    </div>
                    <div className="rounded-xl bg-white/70 p-2.5 border border-leaf-deep/5">
                      <p className="font-medium text-soil">{c.header_notif_2_title}</p>
                      <p className="text-[11px] text-stone mt-0.5">{c.header_notif_2_body}</p>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Settings Gear (Video 01:44) */}
            <button
              type="button"
              onClick={() => { setNotifOpen(false); setUserMenuOpen(false); openSettings(); }}
              className="flex h-9 w-9 items-center justify-center rounded-full text-stone hover:bg-white/80 hover:text-soil transition-all"
              aria-label="Settings"
              title="Appearance & Settings"
            >
              <span className="text-base">⚙️</span>
            </button>

            {/* User Account / Sign In */}
            {user ? (
              <div className="relative">
                <button
                  onClick={() => { setUserMenuOpen(!userMenuOpen); setNotifOpen(false); }}
                  className="flex min-w-0 max-w-[9rem] sm:max-w-[12rem] items-center gap-2 rounded-full bg-white/80 px-3.5 py-1.5 text-xs font-semibold text-leaf-deep shadow-sm ring-1 ring-leaf-deep/20 hover:bg-white transition-all"
                >
                  <span className="h-2 w-2 shrink-0 rounded-full bg-emerald-500 animate-pulse" />
                  <span className="truncate">{user.name?.split(" ")[0] || (user.userId.startsWith("g_") ? "Account" : `@${user.userId}`)}</span>
                </button>

                {userMenuOpen && (
                  <div className="glass-strong absolute right-0 mt-2 w-52 rounded-2xl p-2 shadow-natural border border-white/30 z-50 animate-in fade-in">
                    <div className="px-3 py-2 text-xs border-b border-leaf-deep/10">
                      <p className="font-semibold text-leaf-deep">{user.name || user.userId}</p>
                      <p className="truncate text-stone text-[11px]">{user.email || "TeaRX Member"}</p>
                    </div>
                    <Link
                      href="/my-orders"
                      onClick={() => setUserMenuOpen(false)}
                      className="mt-1 flex items-center gap-2 w-full rounded-xl px-3 py-2 text-left text-xs font-medium text-soil hover:bg-white/80 transition-colors"
                    >
                      <span>📦</span>
                      <span>{c.header_my_orders}</span>
                    </Link>
                    <Link
                      href="/admin"
                      onClick={() => setUserMenuOpen(false)}
                      className="flex items-center gap-2 w-full rounded-xl px-3 py-2 text-left text-xs font-medium text-stone hover:bg-white/80 transition-colors"
                    >
                      <span>🔒</span>
                      <span>{c.header_admin_portal}</span>
                    </Link>
                    <button
                      onClick={handleLogout}
                      className="mt-1 flex items-center gap-2 w-full rounded-xl px-3 py-2 text-left text-xs font-semibold text-red-600 hover:bg-red-50 transition-colors"
                    >
                      <span>🚪</span>
                      <span>Sign Out</span>
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <button
                onClick={openAuth}
                className="shrink-0 whitespace-nowrap rounded-full bg-leaf-deep hover:bg-sprout-dark px-4 py-1.5 text-xs font-semibold text-white shadow-soft transition-all"
              >
                {c.header_sign_in}
              </button>
            )}

            {/* Cart Trigger */}
            <button
              onClick={openCart}
              className="relative flex h-9 w-9 items-center justify-center rounded-full text-stone hover:bg-white/80 hover:text-soil transition-all"
              aria-label="Open cart"
            >
              <CartIcon className="h-4 w-4" />
              <CartCount />
            </button>

            {/* Mobile menu toggle */}
            <button
              type="button"
              onClick={() => setMobileNavOpen((o) => !o)}
              className="flex h-9 w-9 items-center justify-center rounded-full text-stone hover:bg-white/80 hover:text-soil transition-all xl:hidden"
              aria-label="Menu"
              aria-expanded={mobileNavOpen}
            >
              <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                {mobileNavOpen ? (
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                ) : (
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
                )}
              </svg>
            </button>
          </div>
        </div>

        {/* Mobile navigation dropdown */}
        {mobileNavOpen && (
          <div className="xl:hidden max-w-7xl mx-auto mt-2 glass-strong rounded-3xl border border-white/40 shadow-natural p-3 z-50">
            <nav className="grid grid-cols-2 gap-1.5" aria-label="Mobile main">
              <Suspense fallback={null}>
                <MobileNavLinks onNavigate={() => setMobileNavOpen(false)} />
              </Suspense>
            </nav>
          </div>
        )}
      </header>

      {/* Modals */}
      <AccountModal
        isOpen={isAuthOpen}
        onClose={closeAuth}
        onSuccess={() => refresh()}
      />
      <SettingsModal />
      <QuickSearchModal />
    </>
  );
}

const NAV_HI: Record<string, string> = {
  "/": "होम", "/products": "बाज़ार", "/guides": "गाइड", "/journal": "जर्नल",
  "/find-us": "हमसे मिलें", "/about": "हमारी कहानी", "/contact": "मदद",
};
/** Editable English labels; Hindi keeps its built-in labels, so the toggle
 *  behaves exactly as before (an edited English label shows in English). */
function navLabel(href: string, label: string, hindi: boolean, c: SiteContent) {
  const english = c[NAV_CONTENT_KEYS[href]] ?? label;
  return hindi ? NAV_HI[href] ?? english : english;
}

function ActiveNavLinks() {
  const pathname = usePathname();
  const { settings } = useAppSettings();
  const hindi = settings.language === "hi";
  const c = useSiteContent();
  return (
    <>
      {NAV_LINKS.map((link) => {
        const isActive =
          link.href === "/" ? pathname === "/" : pathname.startsWith(link.href);
        return (
          <Link
            key={link.href}
            href={link.href}
            data-active={isActive}
            aria-current={isActive ? "page" : undefined}
            className={`nav-underline py-1 transition-colors duration-200 ${
              isActive
                ? "text-leaf-deep font-bold dark:text-[#f3e2bd]"
                : "text-stone hover:text-leaf-deep dark:text-white/70 dark:hover:text-[#f3e2bd]"
            }`}
          >
            {navLabel(link.href, link.label, hindi, c)}
          </Link>
        );
      })}
    </>
  );
}

function MobileNavLinks({ onNavigate }: { onNavigate: () => void }) {
  const pathname = usePathname();
  const { settings } = useAppSettings();
  const hindi = settings.language === "hi";
  const c = useSiteContent();
  return (
    <>
      {NAV_LINKS.map((link) => {
        const isActive =
          link.href === "/" ? pathname === "/" : pathname.startsWith(link.href);
        return (
          <Link
            key={link.href}
            href={link.href}
            onClick={onNavigate}
            className={`rounded-2xl px-4 py-3 text-sm font-semibold transition-colors ${
              isActive
                ? "bg-leaf-deep text-white"
                : "bg-white/50 text-leaf-deep hover:bg-white dark:bg-white/10 dark:text-[#f3e2bd] dark:hover:bg-white/15"
            }`}
          >
            {navLabel(link.href, link.label, hindi, c)}
          </Link>
        );
      })}
    </>
  );
}
