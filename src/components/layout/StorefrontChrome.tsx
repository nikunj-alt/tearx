"use client";

import { Suspense, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import Header from "./Header";
import Footer from "./Footer";
import CartDrawer from "@/components/cart/CartDrawer";
import CookieConsent from "@/components/cookie/CookieConsent";

function Chrome({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  if (pathname?.startsWith("/admin")) return <main className="flex-1">{children}</main>;
  return (
    <>
      <Header />
      <main className="flex-1">{children}</main>
      <Footer />
      <CartDrawer />
      <CookieConsent />
    </>
  );
}

/** Storefront header/footer/cart — the admin app shell stands alone. */
export default function StorefrontChrome({ children }: { children: ReactNode }) {
  return (
    <Suspense fallback={<main className="flex-1">{children}</main>}>
      <Chrome>{children}</Chrome>
    </Suspense>
  );
}
