import Container from "@/components/layout/Container";
import { ContentHeading, ContentParagraphs, CText } from "@/components/content/SiteContent";
import { LeafIcon } from "@/components/icons";
import BrandLogo from "@/components/ui/BrandLogo";

import { contentMetadata } from "@/lib/server/seo";

export const generateMetadata = () => contentMetadata("seo_about_title", "seo_about_description");

const values = ([1, 2, 3] as const).map((n) => ({
  title: `about_value_${n}_title` as const,
  body: `about_value_${n}_body` as const,
}));

export default function AboutPage() {
  return (
    <Container className="py-16 sm:py-24">
      <ContentHeading tag="about_tag" title="about_title" subtitle="about_subtitle" />

      <div className="mt-12 grid gap-10 lg:grid-cols-3">
        <div className="rounded-biophilic shadow-soft ring-1 ring-leaf-deep/8 bg-white/70 p-8 lg:col-span-2">
          <div className="flex items-center gap-3">
            <BrandLogo className="h-11 w-11 ring-2 ring-leaf-deep/15 shadow-soft" sizes="44px" />
            <h2 className="text-2xl font-medium text-leaf-deep"><CText k="about_heading" /></h2>
          </div>
          <ContentParagraphs k="about_body" className="mt-4 space-y-4 text-base leading-relaxed text-moss" />
          <p className="mt-8 border-t border-leaf-deep/10 pt-5 text-sm text-moss">
            <a
              href="https://www.linkedin.com/in/nikunj-kumar-tearx/"
              target="_blank"
              rel="noopener"
              className="font-medium text-leaf-deep underline decoration-tea/50 underline-offset-4 transition-colors hover:text-tea"
            >
              Nikunj Kumar
            </a>{" "}
            — Co-founder of TeaRX
          </p>
        </div>

        <div className="rounded-biophilic bg-leaf-deep p-8 text-[#EDF1EC] shadow-natural">
          <h2 className="text-xl font-medium text-[#f3e2bd]"><CText k="about_values_title" /></h2>
          <div className="mt-5 space-y-6">
            {values.map((v) => (
              <div key={v.title} className="flex gap-4">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-sprout/20 text-sprout">
                  <LeafIcon className="h-5 w-5" />
                </span>
                <div>
                  <h3 className="font-medium"><CText k={v.title} /></h3>
                  <p className="mt-1 text-sm leading-relaxed text-[#EDF1EC]/80"><CText k={v.body} /></p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </Container>
  );
}
