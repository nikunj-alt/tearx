import ContactPageClient from "./ContactPageClient";

// Server wrapper so the Turnstile site key keeps the vendors naming
// (TURNSTILE_SITE_KEY, not NEXT_PUBLIC_*): read here and passed down as a
// public prop — a site key is not a secret. Unset means no widget and the
// form works exactly as before. Note this page prerenders, so setting the
// env var takes effect on the next build/redeploy, which is also when
// TURNSTILE_SECRET_KEY should be set on the API route.
export default function ContactPage() {
  const turnstileSiteKey = process.env.TURNSTILE_SITE_KEY?.trim() || null;
  return <ContactPageClient turnstileSiteKey={turnstileSiteKey} />;
}
