"use client";

import { useEffect, useState } from "react";
import { useAppSettings } from "@/context/AppSettingsContext";
import { readPublicCatalogue } from "@/lib/offline-catalogue";

/**
 * Registers the public-pages service worker after the page has settled,
 * and says so plainly when the shop is being read from the device.
 * Registration never starts from admin, checkout or account pages, and
 * the worker itself refuses to touch them.
 */

const SKIP = ["/admin", "/auth", "/checkout", "/my-orders", "/order-confirmation"];

export default function OfflineSupport() {
  const { settings } = useAppSettings();
  const [offline, setOffline] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [savedAt, setSavedAt] = useState<number | null>(null);
  const hindi = settings.language === "hi";

  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    if (SKIP.some((prefix) => window.location.pathname.startsWith(prefix))) return;
    let cancelled = false;
    const register = async () => {
      try {
        const registration = await navigator.serviceWorker.register("/sw.js", { scope: "/" });
        if (cancelled) return;
        // A returning online visit quietly refreshes the saved shop.
        if (navigator.onLine) {
          (registration.active ?? registration.waiting)?.postMessage("tearx-refresh-public");
        }
      } catch {
        /* no worker, no drama — the online shop is unchanged */
      }
    };
    const idle = window.requestIdleCallback?.(register, { timeout: 4000 });
    const timer = idle === undefined ? window.setTimeout(register, 1500) : undefined;
    return () => {
      cancelled = true;
      if (idle !== undefined) window.cancelIdleCallback(idle);
      if (timer !== undefined) window.clearTimeout(timer);
    };
  }, []);

  useEffect(() => {
    const update = async () => {
      const isOffline = !navigator.onLine;
      setOffline(isOffline);
      if (isOffline) {
        setDismissed(false);
        setSavedAt((await readPublicCatalogue())?.savedAt ?? null);
      }
    };
    update();
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);

  if (!offline || dismissed) return null;

  const when = savedAt
    ? new Date(savedAt).toLocaleString(hindi ? "hi-IN" : "en-IN", {
        day: "numeric",
        month: "short",
        hour: "numeric",
        minute: "2-digit",
      })
    : null;

  return (
    <div
      role="status"
      className="fixed inset-x-4 bottom-4 z-[9998] mx-auto flex max-w-xl items-start gap-3 rounded-2xl border border-[#f3e2bd]/25 bg-[#0e2b21]/95 px-4 py-3 text-sm text-[#f3e2bd] shadow-2xl backdrop-blur"
    >
      <p className="flex-1 leading-relaxed">
        {hindi
          ? "आप ऑफ़लाइन हैं। इस डिवाइस पर सहेजा गया TeaRX दिखा रहे हैं — साइन-इन, चेकआउट और फ़ॉर्म के लिए नेटवर्क चाहिए।"
          : "You are offline. Showing the TeaRX saved on this device — sign-in, checkout and forms need the network."}
        {when && (
          <span className="mt-0.5 block font-mono text-[10px] uppercase tracking-[0.18em] text-[#f3e2bd]/60">
            {hindi ? `अंतिम अपडेट ${when}` : `Last updated ${when}`}
          </span>
        )}
      </p>
      <button
        type="button"
        onClick={() => setDismissed(true)}
        aria-label={hindi ? "बंद करें" : "Close"}
        className="shrink-0 rounded-full px-2 py-1 text-[#f3e2bd]/70 hover:text-[#f3e2bd]"
      >
        ✕
      </button>
    </div>
  );
}
