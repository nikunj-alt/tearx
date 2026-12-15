import TeaLoading from "@/components/ui/TeaLoading";

/** Root route-transition fallback shown only while a route segment streams. */
export default function Loading() {
  return <TeaLoading label="Loading… / लोड हो रहा है…" className="min-h-[75vh]" />;
}
