import Link from "next/link";
import { ArrowRight } from "lucide-react";
import BrandLogo from "@/components/ui/BrandLogo";
import { formatKg } from "@/lib/next-pack";

/** The two public QR cards, presentational only. What may appear here is
 *  decided server-side in public-trace.ts — stall/city/badge/weight for a
 *  vendor, code/date/status/ready products/areas for a batch. No people,
 *  phones, notes or estimated impact numbers reach these props. */
export interface PublicVendor {
  stallName: string; city: string | null; badge: string | null;
  badges: string[]; grams: number; collectedCount: number;
}
export interface PublicBatch {
  code: string; batchDate: string; status: string;
  products: Array<{ name: string; readyQty: number }>;
  patti: { collections: number; areas: string[]; grams: number; bags: number; buckets: number };
}

const eyebrow = "font-mono text-[11px] font-medium uppercase tracking-[0.12em]";
const label = (s: string) => s.replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase());

function Card({ kicker, sub, right, children, foot, note }: {
  kicker: string; sub: string; right?: React.ReactNode;
  children: React.ReactNode; foot: string; note: string;
}) {
  return (
    <section className="mx-auto w-full max-w-md px-4 py-12 sm:py-16">
      <div className="trace-rise overflow-hidden rounded-2xl border border-white/10 bg-[#0B3D2E] bg-[radial-gradient(480px_240px_at_85%_-30%,rgb(23_107_82/0.6),transparent_70%)] font-sans text-white shadow-[0_24px_48px_-32px_rgb(11_61_46/0.7)]">
        <div className="p-6 sm:p-7">
          <div className="flex items-center gap-3">
            <BrandLogo className="h-11 w-11 ring-1 ring-white/25" sizes="44px" />
            <div>
              <p className={`${eyebrow} text-[#D9A441]`}>{kicker}</p>
              <p className="mt-0.5 text-[13px] text-emerald-50/80">{sub}</p>
            </div>
            {right}
          </div>
          {children}
        </div>
        <div className="border-t border-white/10 px-6 py-1.5 sm:px-7">
          <Link href="/products"
            className="group inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-[#E8C078] underline-offset-4 hover:underline">
            {foot}
            <ArrowRight size={15} strokeWidth={1.5} aria-hidden
              className="transition-transform duration-200 [transition-timing-function:cubic-bezier(0.22,1,0.36,1)] group-hover:translate-x-[3px] motion-reduce:transform-none" />
          </Link>
        </div>
      </div>
      <p className="mx-auto mt-4 max-w-[65ch] text-center text-xs leading-relaxed text-moss">{note}</p>
    </section>
  );
}

const Stats = ({ rows }: { rows: Array<[string, string]> }) => (
  <dl className="mt-6 flex divide-x divide-white/15 border-y border-white/15 py-4">
    {rows.map(([k, val]) => (
      <div key={k} className="min-w-0 flex-1 px-4 first:pl-0 last:pr-0">
        <dd className="font-mono text-xl font-medium leading-7 tracking-tight">{val}</dd>
        <dt className="mt-0.5 text-[11px] leading-snug text-emerald-100/75">{k}</dt>
      </div>))}
  </dl>
);

export function VendorTraceCard({ vendor }: { vendor: PublicVendor }) {
  return (
    <Card kicker="TeaRX" sub="Approved chai vendor" foot="See what chai patti becomes"
      note="Weight is the real kg/g TeaRX recorded at collection. Badges are recognition only.">
      <h1 className="mt-6 font-sans text-[30px] font-semibold leading-[1.1] tracking-[-0.03em]">{vendor.stallName}</h1>
      {vendor.city && <p className="mt-1 text-sm text-emerald-50/80">{vendor.city}</p>}
      {vendor.badge && (
        <p className="mt-4 inline-flex items-center gap-2 text-[13px] font-medium text-[#E8C078]">
          <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-[#D9A441]" />{vendor.badge}
        </p>
      )}
      <Stats rows={[
        ["Chai patti collected", vendor.grams > 0 ? formatKg(vendor.grams) : "Just starting"],
        ["Collections", String(vendor.collectedCount)],
      ]} />
      {vendor.badges.length > 1 && (
        <p className="mt-4 text-xs text-emerald-50/75">Badges: {vendor.badges.join(" · ")}</p>
      )}
      <p className="mt-5 max-w-[65ch] text-sm leading-relaxed text-emerald-50/85">
        This stall gives its used chai patti to TeaRX instead of throwing it away.
        TeaRX turns it into useful things — and shares the value back with supplying vendors.
      </p>
    </Card>
  );
}

export function BatchTraceCard({ batch }: { batch: PublicBatch }) {
  const { patti } = batch;
  return (
    <Card kicker="TeaRX batch" sub="From used chai patti" foot="TeaRX products"
      note="Everything here was recorded by TeaRX for this batch — nothing estimated."
      right={<span className="ml-auto inline-flex items-center gap-1.5 rounded-md bg-white/10 px-2.5 py-1 text-[11px] font-medium">
        <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-[#D9A441]" />{label(batch.status)}</span>}>
      <h1 className="mt-6 font-mono text-[28px] font-medium leading-[1.1] tracking-[-0.03em]">{batch.code}</h1>
      <p className="mt-1 text-sm text-emerald-50/80">Batch date {batch.batchDate}</p>

      <h2 className={`${eyebrow} mt-7 text-emerald-100/70`}>Made in this batch</h2>
      {batch.products.length ? (
        <ul className="mt-1 divide-y divide-white/10">
          {batch.products.map((p) => (
            <li key={p.name} className="flex items-baseline justify-between gap-4 py-2.5">
              <span className="text-sm font-medium">{p.name}</span>
              <span className="font-mono text-[13px] text-emerald-50/85">{p.readyQty} ready</span>
            </li>))}
        </ul>
      ) : (
        <p className="mt-2 text-sm text-emerald-50/80">No finished products entered for this batch yet.</p>
      )}

      <h2 className={`${eyebrow} mt-7 text-emerald-100/70`}>Its chai patti</h2>
      {patti.collections ? (
        <>
          <Stats rows={[
            ["Recorded weight", patti.grams > 0 ? formatKg(patti.grams) : "—"],
            ["Collections", String(patti.collections)],
          ]} />
          {(patti.bags > 0 || patti.buckets > 0) && (
            <p className="mt-3 text-xs text-emerald-50/75">
              Plus {[patti.bags ? `${patti.bags} bag(s)` : "", patti.buckets ? `${patti.buckets} bucket(s)` : ""].filter(Boolean).join(" and ")} recorded in their own units.
            </p>
          )}
          {patti.areas.length > 0 && (
            <p className="mt-4 max-w-[65ch] text-sm leading-relaxed text-emerald-50/85">
              Collected around <b className="font-semibold text-white">{patti.areas.join(" · ")}</b>.
            </p>
          )}
        </>
      ) : (
        <p className="mt-2 text-sm text-emerald-50/80">No collections are linked to this batch yet.</p>
      )}
    </Card>
  );
}
