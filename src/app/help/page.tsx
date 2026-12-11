import Link from "next/link";
import Container from "@/components/layout/Container";
import { ContentEmail, ContentHeading, ContentParagraphs, CText } from "@/components/content/SiteContent";
import { contentMetadata } from "@/lib/server/seo";

export const generateMetadata = () => contentMetadata("seo_help_title", "seo_help_description");

export default function HelpPage() {
  return (
    <Container className="py-16 sm:py-24">
      <ContentHeading title="help_title" subtitle="help_subtitle" />
      <div className="mt-10 space-y-4 text-sm text-moss">
        <p><CText k="help_track_prefix" /> <Link href="/my-orders" className="font-semibold text-leaf-deep underline"><CText k="help_track_link" /></Link> <CText k="help_track_suffix" /></p>
        <p><CText k="help_questions_prefix" /> <Link href="/guides" className="font-semibold text-leaf-deep underline"><CText k="help_guides_link" /></Link> <CText k="help_questions_middle" /> <Link href="/contact" className="font-semibold text-leaf-deep underline"><CText k="help_contact_link" /></Link>.</p>
        <p><CText k="help_email_label" /> <ContentEmail className="font-semibold text-leaf-deep underline" /></p>
        <ContentParagraphs k="help_note" className="space-y-4" />
      </div>
    </Container>
  );
}
