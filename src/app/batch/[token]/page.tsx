import type { Metadata } from "next";
import { Suspense } from "react";
import TeaLoading from "@/components/ui/TeaLoading";
import { connection } from "next/server";
import { notFound } from "next/navigation";
import { BatchTraceCard } from "@/components/trace/TraceCards";
import { loadPublicBatch } from "@/lib/server/public-trace";

/** A batch's printed QR, only while an admin keeps the page enabled: code,
 *  date, status, products entered as ready, and where its chai patti was
 *  really collected (areas and recorded weight). No people, no notes, no
 *  invented impact numbers. */
export const metadata: Metadata = {
  title: "TeaRX batch",
  robots: { index: false, follow: false },
};

async function BatchQrPageContent({ params }: { params: Promise<{ token: string }> }) {
  await connection(); // per-request: a revoked or disabled token dies at once
  const { token } = await params;
  const batch = await loadPublicBatch(token);
  if (!batch) notFound();
  return <BatchTraceCard batch={batch} />;
}

export default function BatchQrPage({ params }: { params: Promise<{ token: string }> }) {
  return (
    <Suspense fallback={<TeaLoading label="Loading…" />}>
      <BatchQrPageContent params={params} />
    </Suspense>
  );
}
