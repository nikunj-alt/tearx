import { contentMetadata } from "@/lib/server/seo";

export const generateMetadata = () => contentMetadata("seo_journal_title", "seo_journal_description");

import Container from "@/components/layout/Container";
import { ContentHeading, ContentParagraphs, CText } from "@/components/content/SiteContent";
import { LeafIcon } from "@/components/icons";
import BrandLogo from "@/components/ui/BrandLogo";

export default function JournalPage() {
  return (
    <Container className="py-16 sm:py-24">
      <div className="flex flex-col gap-5 sm:flex-row sm:items-start sm:justify-between">
        <ContentHeading tag="journal_tag" title="journal_title" subtitle="journal_subtitle" />
        <BrandLogo className="h-14 w-14 ring-2 ring-leaf-deep/15 shadow-soft" sizes="56px" />
      </div>

      <div className="mt-14 grid gap-6 md:grid-cols-2">
        {([1, 2, 3, 4] as const).map((n, i) => {
          const post = { tag: `journal_${n}_tag` as const, title: `journal_${n}_title` as const,
            excerpt: `journal_${n}_excerpt` as const, body: `journal_${n}_body` as const };
          return (
          <article
            key={post.title}
            className={`glass rounded-biophilic p-8 ${i === 0 ? "md:col-span-2" : ""}`}
          >
            <div className="flex items-center gap-3">
              <span className="flex h-9 w-9 items-center justify-center rounded-full bg-tea text-white">
                <LeafIcon className="h-4 w-4" />
              </span>
              <span className="text-xs font-semibold uppercase tracking-[0.22em] text-tea">
                <CText k={post.tag} />
              </span>
            </div>
            <h2 className="mt-4 font-display text-2xl font-medium text-leaf-deep"><CText k={post.title} /></h2>
            <p className="mt-2 text-sm font-medium text-stone"><CText k={post.excerpt} /></p>
            <ContentParagraphs k={post.body} className="mt-4 space-y-3 text-sm leading-relaxed text-moss" />
          </article>
          );
        })}
      </div>
    </Container>
  );
}
