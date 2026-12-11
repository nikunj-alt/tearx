import Link from "next/link";
import Container from "@/components/layout/Container";
import { CText } from "@/components/content/SiteContent";

export default function NotFound() {
  return (
    <Container className="py-24 text-center">
      <h1 className="font-display text-4xl font-bold text-leaf-deep"><CText k="not_found_title" /></h1>
      <p className="mt-3 text-sm text-moss"><CText k="not_found_body" /></p>
      <Link href="/" className="mt-6 inline-block rounded-full bg-leaf-deep px-6 py-3 text-sm font-semibold text-white"><CText k="not_found_cta" /></Link>
    </Container>
  );
}
