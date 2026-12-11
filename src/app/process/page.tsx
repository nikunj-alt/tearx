import type { Metadata } from "next";
import Container from "@/components/layout/Container";
import { ContentHeading } from "@/components/content/SiteContent";
import ProcessTimeline from "@/components/process/ProcessTimeline";
import BrandLogo from "@/components/ui/BrandLogo";

export const metadata: Metadata = {
  title: "Our Process — TeaRX",
  description: "How used tea leaves become pen stands, stationery, and decor.",
};

export default function ProcessPage() {
  return (
    <Container className="py-16 sm:py-24">
      <div className="flex flex-col gap-5 sm:flex-row sm:items-start sm:justify-between">
        <ContentHeading tag="process_tag" title="process_title" subtitle="process_subtitle" />
        <BrandLogo className="h-14 w-14 ring-2 ring-leaf-deep/15 shadow-soft" sizes="56px" />
      </div>
      <div className="mt-12 max-w-3xl">
        <ProcessTimeline />
      </div>
    </Container>
  );
}
