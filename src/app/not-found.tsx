import Link from "next/link";
import Container from "@/components/layout/Container";

export default function NotFound() {
  return (
    <Container className="py-24 text-center">
      <h1 className="font-display text-4xl font-bold text-leaf-deep">Page not found</h1>
      <p className="mt-3 text-sm text-moss">That page does not exist. Your account and cart are unaffected.</p>
      <Link href="/" className="mt-6 inline-block rounded-full bg-leaf-deep px-6 py-3 text-sm font-semibold text-white">Back home</Link>
    </Container>
  );
}
