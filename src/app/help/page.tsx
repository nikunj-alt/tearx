import type { Metadata } from "next";
import Link from "next/link";
import Container from "@/components/layout/Container";
import SectionHeading from "@/components/ui/SectionHeading";
import { CONTACT_EMAIL } from "@/lib/constants";

export const metadata: Metadata = { title: "Help — TeaRX" };

export default function HelpPage() {
  return (
    <Container className="py-16 sm:py-24">
      <SectionHeading tag="Help" title="How can we help?" subtitle="Orders, delivery, and product questions." />
      <div className="mt-10 space-y-4 text-sm text-moss">
        <p>Track an order from <Link href="/my-orders" className="font-semibold text-leaf-deep underline">My Orders</Link> after signing in.</p>
        <p>Questions about a piece? See the <Link href="/guides" className="font-semibold text-leaf-deep underline">guides</Link> or <Link href="/contact" className="font-semibold text-leaf-deep underline">contact us</Link>.</p>
        <p>Email: <a href={`mailto:${CONTACT_EMAIL}`} className="font-semibold text-leaf-deep underline">{CONTACT_EMAIL}</a></p>
      </div>
    </Container>
  );
}
