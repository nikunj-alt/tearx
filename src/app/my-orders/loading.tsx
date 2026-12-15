import TeaLoading from "@/components/ui/TeaLoading";

/** Route-level streaming fallback for order tracking only. */
export default function Loading() {
  return <TeaLoading label="Loading your orders…" />;
}
