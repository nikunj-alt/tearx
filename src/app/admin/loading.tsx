import TeaLoading from "@/components/ui/TeaLoading";

/** Route-level streaming fallback for the admin segment only. */
export default function Loading() {
  return <TeaLoading label="Loading the TeaRX control room…" className="min-h-screen" />;
}
