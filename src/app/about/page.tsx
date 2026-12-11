import type { Metadata } from "next";
import Container from "@/components/layout/Container";
import { ContentHeading, ContentParagraphs, CText } from "@/components/content/SiteContent";
import { LeafIcon } from "@/components/icons";
import BrandLogo from "@/components/ui/BrandLogo";

export const metadata: Metadata = {
  title: "Our Story — TeaRX",
  description: "Why we started TeaRX — turning chai waste into useful things.",
};

const values = [
  {
    icon: "leaf",
    title: "Reduce",
    body: "Every cup of tea is a handful of waste. We take that waste and keep it in use.",
  },
  {
    icon: "leaf",
    title: "Reuse",
    body: "The same leaves that steeped your chai become the desk, stand, or decor you keep.",
  },
  {
    icon: "leaf",
    title: "Recycle",
    body: "When a piece finally wears out, the materials return to the earth — naturally.",
  },
];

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
        </div>

        <div className="rounded-biophilic bg-leaf-deep p-8 text-oat shadow-natural">
          <h2 className="text-xl font-medium text-sprout">The three Rs</h2>
          <div className="mt-5 space-y-6">
            {values.map((v) => (
              <div key={v.title} className="flex gap-4">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-sprout/20 text-sprout">
                  <LeafIcon className="h-5 w-5" />
                </span>
                <div>
                  <h3 className="font-medium">{v.title}</h3>
                  <p className="mt-1 text-sm leading-relaxed text-oat/70">{v.body}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </Container>
  );
}
