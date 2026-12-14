import type { Metadata } from "next";
import { Suspense } from "react";
import { connection } from "next/server";
import Link from "next/link";
import { notFound } from "next/navigation";
import BrandLogo from "@/components/ui/BrandLogo";
import { formatKg } from "@/lib/next-pack";
import { loadPublicVendor } from "@/lib/server/public-trace";

/** A vendor's printed QR card. Safe minimum only: stall, city, badge and
 *  real collected weight. Revoked, unapproved and unknown tokens are 404. */
export const metadata: Metadata = {
  title: "TeaRX chai vendor",
  robots: { index: false, follow: false },
};

async function VendorQrPageContent({ params }: { params: Promise<{ token: string }> }) {
  await connection(); // per-request: a revoked or disabled token dies at once
  const { token } = await params;
  const vendor = await loadPublicVendor(token);
  if (!vendor) notFound();
  return (
    <section className="mx-auto w-full max-w-md px-4 py-14 sm:py-20">
      <div className="overflow-hidden rounded-[2rem] bg-[#0B3D2E] text-white shadow-[0_32px_64px_-32px_rgba(11,61,46,0.8)]">
        <div className="p-7 sm:p-8">
          <div className="flex items-center gap-3">
            <BrandLogo className="h-12 w-12 ring-2 ring-white/25" sizes="48px" />
            <div>
              <p className="text-[10px] font-black uppercase tracking-[0.22em] text-[#D9A441]">TeaRX</p>
              <p className="text-sm text-emerald-50/80">Approved chai vendor</p>
            </div>
          </div>
          <h1 className="mt-7 text-3xl font-black tracking-tight">{vendor.stallName}</h1>
          {vendor.city && <p className="mt-1 text-sm text-emerald-50/80">{vendor.city}</p>}
          {vendor.badge && (
            <p className="mt-5 inline-flex rounded-full bg-[#D9A441] px-3.5 py-1.5 text-xs font-black uppercase tracking-wide text-[#0B3D2E]">
              {vendor.badge}
            </p>
          )}
          <dl className="mt-7 grid grid-cols-2 gap-3">
            <div className="rounded-2xl border border-white/15 bg-white/10 p-4">
              <dt className="text-[10px] font-bold uppercase tracking-widest text-emerald-100/70">Chai patti collected</dt>
              <dd className="mt-1 text-xl font-black">{vendor.grams > 0 ? formatKg(vendor.grams) : "Just starting"}</dd>
            </div>
            <div className="rounded-2xl border border-white/15 bg-white/10 p-4">
              <dt className="text-[10px] font-bold uppercase tracking-widest text-emerald-100/70">Collections</dt>
              <dd className="mt-1 text-xl font-black">{vendor.collectedCount}</dd>
            </div>
          </dl>
          {vendor.badges.length > 1 && (
            <p className="mt-4 text-xs text-emerald-50/75">Badges: {vendor.badges.join(" · ")}</p>
          )}
          <p className="mt-6 text-sm leading-relaxed text-emerald-50/85">
            This stall gives its used chai patti to TeaRX instead of throwing it away.
            TeaRX turns it into useful things — and shares the value back with supplying vendors.
          </p>
        </div>
        <div className="border-t border-white/15 bg-black/15 px-7 py-4 text-sm sm:px-8">
          <Link href="/products" className="font-bold text-[#D9A441] underline-offset-4 hover:underline">
            See what chai patti becomes →
          </Link>
        </div>
      </div>
      <p className="mt-4 text-center text-xs text-moss">
        Weight is the real kg/g TeaRX recorded at collection. Badges are recognition only.
      </p>
    </section>
  );
}

export default function VendorQrPage({ params }: { params: Promise<{ token: string }> }) {
  return (
    <Suspense fallback={<p className="px-4 py-20 text-center text-sm text-moss">Loading…</p>}>
      <VendorQrPageContent params={params} />
    </Suspense>
  );
}
