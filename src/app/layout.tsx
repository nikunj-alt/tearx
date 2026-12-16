import type { ReactNode } from "react";
import { Bricolage_Grotesque, Inter, Cormorant_Garamond } from "next/font/google";
import "./globals.css";
import StorefrontChrome from "@/components/layout/StorefrontChrome";
import { CartProvider } from "@/components/cart/CartProvider";
import { ProductCatalogProvider } from "@/components/product/ProductCatalogProvider";
import { AuthProvider } from "@/components/auth/AuthProvider";
import ClickSparks from "@/components/ui/ClickSparks";
import DisableInspect from "@/components/ui/DisableInspect";
import TeaSceneParallax from "@/components/ui/TeaSceneParallax";
import DeviceAdapter from "@/components/layout/DeviceAdapter";
import OfflineSupport from "@/components/offline/OfflineSupport";
import { TurnstileProvider } from "@/components/security/TurnstileProvider";

const bricolage = Bricolage_Grotesque({
  variable: "--font-bricolage",
  subsets: ["latin"],
  display: "swap",
});

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
  display: "swap",
});

const cormorant = Cormorant_Garamond({
  variable: "--font-cormorant",
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  display: "swap",
});

import { AppSettingsProvider } from "@/context/AppSettingsContext";
import { seoContent } from "@/lib/server/seo";
import { getInitialProducts } from "@/lib/server/products";

export async function generateMetadata() {
  const c = await seoContent();
  return {
    title: c.seo_home_title,
    description: c.seo_home_description,
    manifest: "/manifest.webmanifest",
    icons: {
      icon: "/favicon.ico",
      apple: "/assets/aistudio/tearx_logo_4ef86950.webp",
    },
  };
}

export default async function RootLayout({ children }: { children: ReactNode }) {
  const initialProducts = await getInitialProducts();
  return (
    <html lang="en" className={`${bricolage.variable} ${inter.variable} ${cormorant.variable} dark h-full antialiased`}>
      <body className="flex min-h-full flex-col">
        <TurnstileProvider siteKey={process.env.TURNSTILE_SITE_KEY?.trim() || null}>
        <AppSettingsProvider>
          <AuthProvider>
            <ProductCatalogProvider initialProducts={initialProducts}>
              <CartProvider>
                <svg aria-hidden width="0" height="0" style={{position:"absolute"}}><defs><filter id="tea-liquid-refraction"><feTurbulence type="fractalNoise" baseFrequency="0.008 0.012" numOctaves="2" seed="7" result="noise"/><feDisplacementMap in="SourceGraphic" in2="noise" scale="14" xChannelSelector="R" yChannelSelector="G"/></filter></defs></svg>
        <StorefrontChrome>{children}</StorefrontChrome>
                {/* Root mount: storefront and admin share this layout. */}
                <ClickSparks />
                <DisableInspect />
                <TeaSceneParallax />
                <DeviceAdapter />
                <OfflineSupport />
              </CartProvider>
            </ProductCatalogProvider>
          </AuthProvider>
        </AppSettingsProvider>
        </TurnstileProvider>
      </body>
    </html>
  );
}
