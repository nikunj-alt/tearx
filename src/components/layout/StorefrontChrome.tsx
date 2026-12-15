"use client";

import { Suspense, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import Header from "./Header";
import Footer from "./Footer";
import Sidebar from "./Sidebar";
import CartDrawer from "@/components/cart/CartDrawer";
import CookieConsent from "@/components/cookie/CookieConsent";
import { useAppSettings } from "@/context/AppSettingsContext";
import { cn } from "@/lib/utils";

function Chrome({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const { settings } = useAppSettings();
  if (pathname?.startsWith("/admin")) return <main className="flex-1">{children}</main>;
  return (
    <div className="flex min-h-screen flex-col">
      <Sidebar />
      <div
        className={cn(
          "flex flex-1 flex-col transition-[padding] duration-300",
          settings.sidebarCollapsed ? "lg:pl-[80px]" : "lg:pl-[228px]",
        )}
      >
        <Header />
        <main className="flex-1">{children}</main>
        <Footer />
      </div>
      <CartDrawer />
      <CookieConsent />
    </div>
  );
}

/** Storefront header/footer/cart — the admin app shell stands alone.
 * The fallback must NOT render {children}: React streams the fallback and
 * then the resolved tree, so that shipped every page's content twice in
 * the HTML (crawlers/text extraction saw the whole page duplicated). */
export default function StorefrontChrome({ children }: { children: ReactNode }) {
  return (
    <Suspense fallback={<main className="flex-1" aria-busy="true" />}>
      <Chrome>{children}</Chrome>
    </Suspense>
  );
}
