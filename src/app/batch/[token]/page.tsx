import type { Metadata } from "next";
import { Suspense } from "react";
import { connection } from "next/server";
import Link from "next/link";
import { notFound } from "next/navigation";
import BrandLogo from "@/components/ui/BrandLogo";
import { formatKg } from "@/lib/next-pack";
import { loadPublicBatch } from "@/lib/server/public-trace";

/** A batch's printed QR, only while an admin keeps the page enabled: code,
 *  date, status, products entered as ready, and where its chai patti was
 *  really collected (areas and recorded weight). No people, no notes, no
 *  invented impact numbers. */
export const metadata: Metadata = {
  title: "TeaRX batch",
  robots: { index: false, follow: false },
};

const label = (s: string) => s.replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase());

async function BatchQrPageContent({ params }: { params: Promise<{ token: string }> }) {
  await connection(); // per-request: a revoked or disabled token dies at once
  const { token } = await params;
  const batch = await loadPublicBatch(token);
  if (!batch) notFound();
  const { patti } = batch;
  return (
    <section className="mx-auto w-full max-w-md px-4 py-14 sm:py-20">
      <div className="overflow-hidden rounded-[2rem] bg-[#0B3D2E] text-white shadow-[0_32px_64px_-32px_rgba(11,61,46,0.8)]">
        <div className="p-7 sm:p-8">
          <div className="flex items-center gap-3">
            <BrandLogo className="h-12 w-12 ring-2 ring-white/25" sizes="48px" />
            <div>
              <p className="text-[10px] font-black uppercase tracking-[0.22em] text-[#D9A441]">TeaRX batch</p>
              <p className="text-sm text-emerald-50/80">From used chai patti</p>
            </div>
            <span className="ml-auto rounded-full bg-white/10 px-3 py-1 text-[11px] font-black uppercase tracking-wide">
              {label(batch.status)}
            </span>
          </div>
          <h1 className="mt-7 text-3xl font-black tracking-tight">{batch.code}</h1>
          <p className="mt-1 text-sm text-emerald-50/80">Batch date {batch.batchDate}</p>

          <h2 className="mt-7 text-[10px] font-bold uppercase tracking-widest text-emerald-100/70">
            Made in this batch
          </h2>
          {batch.products.length ? (
            <ul className="mt-2 space-y-2">
              {batch.products.map((p) => (
                <li key={p.name} className="flex items-center justify-between rounded-2xl border border-white/15 bg-white/10 px-4 py-3">
                  <span className="font-semibold">{p.name}</span>
                  <span className="text-sm text-emerald-50/80">{p.readyQty} ready</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-2 text-sm text-emerald-50/80">No finished products entered for this batch yet.</p>
          )}

          <h2 className="mt-7 text-[10px] font-bold uppercase tracking-widest text-emerald-100/70">
            Its chai patti
          </h2>
          {patti.collections ? (
            <>
              <dl className="mt-2 grid grid-cols-2 gap-3">
                <div className="rounded-2xl border border-white/15 bg-white/10 p-4">
                  <dt className="text-[10px] font-bold uppercase tracking-widest text-emerald-100/70">Recorded weight</dt>
                  <dd className="mt-1 text-xl font-black">{patti.grams > 0 ? formatKg(patti.grams) : "—"}</dd>
                </div>
                <div className="rounded-2xl border border-white/15 bg-white/10 p-4">
                  <dt className="text-[10px] font-bold uppercase tracking-widest text-emerald-100/70">Collections</dt>
                  <dd className="mt-1 text-xl font-black">{patti.collections}</dd>
                </div>
              </dl>
              {(patti.bags > 0 || patti.buckets > 0) && (
                <p className="mt-3 text-xs text-emerald-50/75">
                  Plus {[patti.bags ? `${patti.bags} bag(s)` : "", patti.buckets ? `${patti.buckets} bucket(s)` : ""].filter(Boolean).join(" and ")} recorded in their own units.
                </p>
              )}
              {patti.areas.length > 0 && (
                <p className="mt-4 text-sm leading-relaxed text-emerald-50/85">
                  Collected around <b>{patti.areas.join(" · ")}</b>.
                </p>
              )}
            </>
          ) : (
            <p className="mt-2 text-sm text-emerald-50/80">No collections are linked to this batch yet.</p>
          )}
        </div>
        <div className="border-t border-white/15 bg-black/15 px-7 py-4 text-sm sm:px-8">
          <Link href="/products" className="font-bold text-[#D9A441] underline-offset-4 hover:underline">
            TeaRX products →
          </Link>
        </div>
      </div>
      <p className="mt-4 text-center text-xs text-moss">
        Everything here was recorded by TeaRX for this batch — nothing estimated.
      </p>
    </section>
  );
}

export default function BatchQrPage({ params }: { params: Promise<{ token: string }> }) {
  return (
    <Suspense fallback={<p className="px-4 py-20 text-center text-sm text-moss">Loading…</p>}>
      <BatchQrPageContent params={params} />
    </Suspense>
  );
}
