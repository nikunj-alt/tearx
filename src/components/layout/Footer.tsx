"use client";

import React from "react";
import Link from "next/link";
import { NAV_LINKS } from "@/lib/constants";
import { useSiteContent } from "@/hooks/useSiteContent";
import { NAV_CONTENT_KEYS } from "@/lib/site-content";
import BrandLogo from "@/components/ui/BrandLogo";
import TeaRippleLogo from "@/components/brand/TeaRippleLogo";
import Container from "./Container";

export default function Footer() {
  const c = useSiteContent();
  return (
    <footer className="relative mt-auto overflow-hidden bg-[#071510] text-[#edf4ee] border-t border-white/10 pt-16 pb-8">
      {/* Background ambient lighting */}
      <div
        className="pointer-events-none absolute inset-0 opacity-20"
        style={{
          backgroundImage:
            "radial-gradient(ellipse at bottom, rgba(30,122,95,0.4) 0%, transparent 70%)",
        }}
      />

      <Container className="relative z-10">
        {/* Top 4-column footer links */}
        <div className="grid gap-10 pb-16 sm:grid-cols-2 lg:grid-cols-4 border-b border-white/10">
          <div>
            <div className="flex items-center gap-2.5">
              <BrandLogo
                className="h-10 w-10 ring-2 ring-emerald-400/40 shadow-soft"
                sizes="40px"
              />
              <span className="font-display text-lg font-bold tracking-tight text-white">
                {c.store_name}
              </span>
            </div>
            <p className="mt-3 text-xs leading-relaxed text-white/75">
              {c.footer_blurb}
            </p>
            <div className="mt-4 flex items-center gap-2 text-[11px] text-emerald-300">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
              <span>{c.footer_badge}</span>
            </div>
          </div>

          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[#f3e2bd]">{c.footer_explore_title}</h3>
            <ul className="mt-3 space-y-2 text-xs">
              {NAV_LINKS.map((link) => (
                <li key={link.href}>
                  <Link href={link.href} className="text-white/70 hover:text-white transition-colors">
                    {c[NAV_CONTENT_KEYS[link.href]] ?? link.label}
                  </Link>
                </li>
              ))}
              <li>
                <Link href="/my-orders" className="text-white/70 hover:text-white transition-colors">
                  {c.header_my_orders}
                </Link>
              </li>
              <li>
                <Link href="/find-us" className="text-white/70 hover:text-white transition-colors">
                  {c.nav_find_us}
                </Link>
              </li>
              <li>
                <a href="https://tearx-vendors.vercel.app" className="text-white/70 hover:text-white transition-colors">
                  For chai vendors &amp; shops
                </a>
              </li>
              <li>
                <a href="https://tearx-vendors.vercel.app/portal" className="text-white/70 hover:text-white transition-colors">
                  Vendor portal login
                </a>
              </li>
            </ul>
          </div>

          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[#f3e2bd]">{c.footer_contact_title}</h3>
            <ul className="mt-3 space-y-2 text-xs text-white/70">
              <li>
                <a href={`mailto:${c.contact_email}`} className="hover:text-white transition-colors">
                  {c.contact_email}
                </a>
              </li>
              <li>
                <a href={c.instagram_url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 hover:text-white transition-colors" aria-label="TeaRX on Instagram">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-4 w-4" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="5" /><circle cx="12" cy="12" r="4" /><circle cx="17.2" cy="6.8" r="0.6" fill="currentColor" stroke="none" /></svg>
                  {c.footer_instagram_label} {c.instagram_handle}
                </a>
              </li>
              <li>{c.footer_customer_care}</li>
              <li>{c.footer_location}</li>
            </ul>
          </div>

          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[#f3e2bd]">{c.footer_promise_title}</h3>
            <p className="mt-3 text-xs leading-relaxed text-white/70">
              {c.footer_promise}
            </p>
            <div className="mt-4 rounded-xl bg-white/[0.06] p-3 border border-white/10">
              <p className="text-[11px] font-medium text-white/90">{c.footer_recipe_title}</p>
              <Link href="/process" className="text-[11px] text-emerald-300 hover:underline mt-0.5 inline-block">
                {c.footer_recipe_cta}
              </Link>
            </div>
          </div>
        </div>

        {/* Giant Typographic Brand Banner (Video Frame 01:35) */}
        <div className="py-12 sm:py-16 text-center select-none overflow-hidden">
          <TeaRippleLogo
            variant="circle"
            className="mx-auto mb-5 h-24 w-24 sm:h-28 sm:w-28 ring-2 ring-[#f3e2bd]/35 shadow-natural"
          />
          <div className="relative inline-block w-full">
            <span
              className="font-display font-black tracking-widest text-[14vw] sm:text-[13vw] leading-none uppercase text-transparent bg-clip-text bg-gradient-to-b from-white/35 via-[#f3e2bd]/20 to-emerald-400/5 transition-all hover:from-white/50 hover:via-[#f3e2bd]/35"
              style={{
                textShadow: "0 0 80px rgba(30,122,95,0.28)",
              }}
            >
              {c.footer_banner}
            </span>
            <div className="mt-[-2vw] sm:mt-[-2.5vw] flex items-center justify-center gap-3">
              <span className="h-px w-12 sm:w-24 bg-[#c99730]/50" />
              <span className="font-display text-xs sm:text-sm font-semibold tracking-[0.35em] text-[#f3e2bd] uppercase">
                {c.tagline}
              </span>
              <span className="h-px w-12 sm:w-24 bg-[#c99730]/50" />
            </div>
          </div>
        </div>

        {/* Bottom copyright row */}
        <div className="border-t border-white/10 pt-6 flex flex-col items-center justify-between gap-3 text-[11px] text-white/60 sm:flex-row">
          <span>{c.footer_copyright}</span>
          <div className="flex items-center gap-4">
            <Link href="/cookie-policy" className="hover:text-white transition-colors">
              {c.footer_cookie_label}
            </Link>
            <span>&bull;</span>
            <span>{c.footer_bottom_line}</span>
          </div>
        </div>
      </Container>
    </footer>
  );
}
