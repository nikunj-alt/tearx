"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import { useLocalStorage } from "@/hooks/useLocalStorage";
import BrandLogo from "@/components/ui/BrandLogo";
import { useSiteContent } from "@/hooks/useSiteContent";

type Consent = "accepted" | "declined" | null;

/**
 * Cookie consent banner. Does not set any tracking cookies — the site only
 * uses the server-side auth session cookie and local storage for the cart and
 * preferences. This banner records the visitor's explicit choice.
 */
export default function CookieConsent() {
  const [consent, setConsent] = useLocalStorage<Consent>(
    "tearx_cookie_consent",
    null,
  );

  const visible = consent === null;
  const c = useSiteContent();
  // On the 404 the full banner sat over the chai pool and the pour's
  // landing point. There it shrinks to a slim card bottom-left; consent
  // choices and the policy link stay exactly the same.
  const pathname = usePathname();
  const [compact, setCompact] = useState(false);
  useEffect(() => {
    const raf = requestAnimationFrame(() =>
      setCompact(Boolean(document.getElementById("tearx-404"))));
    return () => cancelAnimationFrame(raf);
  }, [pathname]);

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          initial={{ opacity: 0, y: 24, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 24, scale: 0.98 }}
          transition={{ duration: 0.25, ease: "easeOut" }}
          role="dialog"
          aria-label="Cookie consent"
          className={`glass-strong fixed bottom-4 z-50 ${compact ? "left-4 right-auto w-[min(16.5rem,calc(100vw-2rem))] p-3.5" : "inset-x-4 mx-auto max-w-xl p-5"}`}
        >
          <div className="flex items-start gap-3">
            {!compact && <BrandLogo className="mt-0.5 h-10 w-10 ring-1 ring-leaf-deep/15 shadow-sm" sizes="40px" />}
            <div className="min-w-0">
              <p className="text-sm font-medium text-leaf-deep">{c.cookie_banner_title}</p>
              {!compact && (
                <p className="mt-1 text-sm leading-relaxed text-moss">
                  {c.cookie_banner_body}
                </p>
              )}
            </div>
          </div>

          <div className={`flex flex-wrap items-center justify-end gap-2 ${compact ? "mt-2.5" : "mt-4"}`}>
            <Link
              href="/cookie-policy"
              className="rounded-full px-4 py-2 text-sm font-medium text-moss transition-colors hover:bg-white/60 dark:hover:bg-white/10"
            >
              {c.cookie_banner_policy}
            </Link>
            <button
              type="button"
              onClick={() => setConsent("declined")}
              className="rounded-full border border-moss/30 px-4 py-2 text-sm font-medium text-moss transition-colors hover:border-moss dark:border-white/25 dark:hover:border-white/50"
            >
              {c.cookie_banner_decline}
            </button>
            <button
              type="button"
              onClick={() => setConsent("accepted")}
              className="rounded-full bg-sprout px-5 py-2 text-sm font-medium text-leaf-deep transition-colors hover:bg-sprout-dark"
            >
              {c.cookie_banner_accept}
            </button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
