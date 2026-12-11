import Container from "@/components/layout/Container";
import { ContentHeading, ContentLines, CText } from "@/components/content/SiteContent";
import BrandLogo from "@/components/ui/BrandLogo";

import { contentMetadata } from "@/lib/server/seo";

export const generateMetadata = () => contentMetadata("seo_cookie_title", "seo_cookie_description");

export default function CookiePolicyPage() {
  return (
    <Container className="py-12 sm:py-20">
      <div className="flex flex-col gap-5 sm:flex-row sm:items-start sm:justify-between">
        <ContentHeading tag="cookie_tag" title="cookie_title" subtitle="cookie_subtitle" />
        <BrandLogo className="h-14 w-14 ring-2 ring-leaf-deep/15 shadow-soft" sizes="56px" />
      </div>

      <div className="mx-auto mt-10 max-w-3xl space-y-10 text-moss">
        <section className="space-y-3">
          <h2 className="font-display text-2xl font-medium text-leaf-deep"><CText k="cookie_use_title" /></h2>
          <p className="leading-relaxed">
            <CText k="cookie_use_intro" />
          </p>
          <ul className="list-disc space-y-2 pl-5 leading-relaxed">
            <li>
              <span className="font-medium text-leaf-deep"><CText k="cookie_session_label" /></span>{" "}
              <CText k="cookie_session_body" />
            </li>
            <li>
              <span className="font-medium text-leaf-deep"><CText k="cookie_storage_label" /></span>{" "}<CText k="cookie_storage_body" />
            </li>
          </ul>
        </section>

        <section className="space-y-3">
          <h2 className="font-display text-2xl font-medium text-leaf-deep"><CText k="cookie_dont_title" /></h2>
          <ContentLines k="cookie_dont_items" className="list-disc space-y-2 pl-5 leading-relaxed" />
        </section>

        <section className="space-y-3">
          <h2 className="font-display text-2xl font-medium text-leaf-deep"><CText k="cookie_manage_title" /></h2>
          <p className="leading-relaxed">
            <CText k="cookie_manage_body" />
          </p>
        </section>

        <section className="space-y-3">
          <h2 className="font-display text-2xl font-medium text-leaf-deep"><CText k="cookie_questions_title" /></h2>
          <p className="leading-relaxed">
            <CText k="cookie_questions_prefix" />{" "}
            <a href="/contact" className="text-sprout underline underline-offset-2 hover:text-sprout-dark">
              <CText k="cookie_questions_link" />
            </a>.
          </p>
        </section>
      </div>
    </Container>
  );
}
