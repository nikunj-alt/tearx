import Container from "@/components/layout/Container";
import { ContentHeading } from "@/components/content/SiteContent";
import CheckoutSteps from "@/components/checkout/CheckoutSteps";
import BrandLogo from "@/components/ui/BrandLogo";

import { contentMetadata } from "@/lib/server/seo";

export const generateMetadata = () => contentMetadata("seo_checkout_title", "seo_checkout_description");

export default function CheckoutPage() {
  return (
    <Container className="max-w-3xl py-16 sm:py-24">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <ContentHeading title="checkout_heading_title" subtitle="checkout_heading_subtitle" />
        <BrandLogo className="h-14 w-14 ring-2 ring-leaf-deep/15 shadow-soft" sizes="56px" />
      </div>
      <div className="mt-10">
        <CheckoutSteps />
      </div>
    </Container>
  );
}
