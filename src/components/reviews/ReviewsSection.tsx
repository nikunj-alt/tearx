"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import TurnstileWidget, { type TurnstileHandle } from "@/components/security/TurnstileWidget";
import { useTurnstileSiteKey } from "@/components/security/TurnstileProvider";
import { useAuth } from "@/components/auth/AuthProvider";
import Button from "@/components/ui/Button";
import { useSiteContent } from "@/hooks/useSiteContent";

interface Review {
  id: string;
  name: string;
  productSlug: string | null;
  rating: number;
  body: string;
  createdAt: string;
}

function Stars({ rating }: { rating: number }) {
  return (
    <span aria-label={`${rating} out of 5 stars`} className="text-amber-500">
      {"★".repeat(rating)}
      <span className="text-moss/40">{"★".repeat(5 - rating)}</span>
    </span>
  );
}

export default function ReviewsSection({ productSlug }: { productSlug?: string }) {
  const { user } = useAuth();
  const c = useSiteContent();
  const [reviews, setReviews] = useState<Review[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [rating, setRating] = useState(5);
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const turnstileSiteKey = useTurnstileSiteKey();
  const [turnstileToken, setTurnstileToken] = useState<string | null>(null);
  const turnstileRef = useRef<TurnstileHandle>(null);

  const load = useCallback(async () => {
    try {
      const qs = productSlug ? `?product=${encodeURIComponent(productSlug)}` : "";
      const res = await fetch(`/api/reviews${qs}`);
      const data = (await res.json().catch(() => ({}))) as { reviews?: Review[] };
      setReviews(Array.isArray(data.reviews) ? data.reviews : []);
    } catch {
      setReviews([]);
    } finally {
      setLoaded(true);
    }
  }, [productSlug]);

  useEffect(() => {
    let cancelled = false;
    Promise.resolve().then(() => { if (!cancelled) void load(); });
    return () => { cancelled = true; };
  }, [load]);

  const submit = async () => {
    if (turnstileSiteKey && !turnstileToken) { setError("Please complete the verification, then try again."); turnstileRef.current?.reset(); return; }
    setSubmitting(true);
    setError("");
    try {
      const res = await fetch("/api/reviews", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rating, body: text, productSlug: productSlug ?? null, ...(turnstileSiteKey ? { turnstileToken } : {}) }),
      });
      const data = (await res.json().catch(() => ({}))) as { review?: Review; error?: string };
      if (!res.ok || !data.review) throw new Error(data.error || "Could not save your review.");
      setReviews((prev) => [data.review as Review, ...prev]);
      setText("");
      turnstileRef.current?.reset();
    } catch (e) {
      turnstileRef.current?.reset();
      setError(e instanceof Error ? e.message : "Could not save your review.");
    } finally {
      setSubmitting(false);
    }
  };

  // Homepage: only show reviews once there are at least 3 real ones — an
  // empty "real reviews" section hurts trust. Posting stays on product
  // pages, which keep their honest empty state.
  if (!productSlug && (!loaded || reviews.length < 3)) return null;

  return (
    <section className="py-16 sm:py-24 bg-oat" aria-label="Customer reviews">
      <div className="mx-auto w-full max-w-6xl px-5 sm:px-8">
        <h2 className="font-display text-3xl font-bold text-soil">{c.reviews_title}</h2>
        <p className="mt-2 text-sm text-moss">{c.reviews_subtitle}</p>

        {loaded && reviews.length === 0 ? (
          <p className="mt-8 rounded-2xl bg-white/60 px-5 py-4 text-sm text-moss ring-1 ring-leaf-deep/8">
            {c.reviews_empty}
          </p>
        ) : (
          <ul className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {reviews.map((review) => (
              <li key={review.id} className="rounded-2xl bg-white/60 p-5 ring-1 ring-leaf-deep/8">
                <Stars rating={review.rating} />
                <p className="mt-2 text-sm leading-relaxed text-leaf-deep">{review.body}</p>
                <p className="mt-3 text-xs text-moss">{review.name}</p>
              </li>
            ))}
          </ul>
        )}

        {user ? (
          <div className="mt-10 rounded-2xl bg-white/60 p-5 ring-1 ring-leaf-deep/8">
            <h3 className="text-sm font-semibold text-leaf-deep">{c.reviews_write_title}</h3>
            <div className="mt-3 flex items-center gap-2" role="radiogroup" aria-label="Your rating">
              {[1, 2, 3, 4, 5].map((value) => (
                <button
                  key={value}
                  type="button"
                  role="radio"
                  aria-checked={rating === value}
                  aria-label={`${value} star${value > 1 ? "s" : ""}`}
                  onClick={() => setRating(value)}
                  className={`text-2xl leading-none ${value <= rating ? "text-amber-500" : "text-moss/40"}`}
                >
                  ★
                </button>
              ))}
            </div>
            <textarea
              value={text}
              onChange={(e) => setText(e.target.value)}
              maxLength={1000}
              rows={3}
              placeholder={c.reviews_placeholder}
              className="mt-3 w-full rounded-xl border border-moss/25 bg-white/90 px-4 py-3 text-sm text-[#101D17] placeholder:text-[#4b6255] outline-none focus:border-sprout dark:border-white/15 dark:bg-[#0b1c15]/90 dark:text-[#edf4ee] dark:placeholder:text-[#9eb9ab]"
            />
            {turnstileSiteKey && (<div className="mt-3"><TurnstileWidget ref={turnstileRef} siteKey={turnstileSiteKey} action="review" onTokenChange={setTurnstileToken} /></div>)}
            {error && <p className="mt-2 text-sm text-red-600">{error}</p>}
            <div className="mt-3">
              <Button onClick={submit} disabled={submitting || text.trim().length < 3}>
                {submitting ? "Posting…" : c.reviews_post_button}
              </Button>
            </div>
          </div>
        ) : (
          <p className="mt-8 text-sm text-moss">{c.reviews_sign_in_prompt}</p>
        )}
      </div>
    </section>
  );
}
