import type { Metadata } from "next";
import { Suspense } from "react";
import TeaLoading from "@/components/ui/TeaLoading";
import { connection } from "next/server";
import { notFound } from "next/navigation";
import { VendorTraceCard } from "@/components/trace/TraceCards";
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
  return <VendorTraceCard vendor={vendor} />;
}

export default function VendorQrPage({ params }: { params: Promise<{ token: string }> }) {
  return (
    <Suspense fallback={<TeaLoading label="Loading…" />}>
      <VendorQrPageContent params={params} />
    </Suspense>
  );
}
