"use client";

import { useState, useEffect, useRef } from "react";
import Container from "@/components/layout/Container";
import SectionHeading from "@/components/ui/SectionHeading";
import Input from "@/components/ui/Input";
import Button from "@/components/ui/Button";
import AccountModal from "@/components/auth/AccountModal";
import { useSiteContent } from "@/hooks/useSiteContent";
import { useAuth } from "@/components/auth/AuthProvider";
import BrandLogo from "@/components/ui/BrandLogo";
import TurnstileWidget, { type TurnstileHandle } from "@/components/security/TurnstileWidget";

export default function ContactPageClient({
  turnstileSiteKey,
}: {
  turnstileSiteKey: string | null;
}) {
  const { user, refresh } = useAuth();
  const c = useSiteContent();
  const [isAuthOpen, setIsAuthOpen] = useState(false);
  const [form, setForm] = useState({ name: "", email: "", message: "" });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [status, setStatus] = useState<"idle" | "sending" | "sent" | "error">("idle");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [turnstileToken, setTurnstileToken] = useState<string | null>(null);
  const turnstileRef = useRef<TurnstileHandle>(null);

  // Tokens are single-use: every submit that does not send (and the one
  // that does — its token is consumed) starts the widget over.
  const resetTurnstile = () => turnstileRef.current?.reset();

  // Prefill from the logged-in account.
  useEffect(() => {
    if (!user) return;
    Promise.resolve().then(() => {
      setForm((prev) => ({
        ...prev,
        name: prev.name || user.name || "",
        email: prev.email || user.email || "",
      }));
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.userId]);

  const setField = (field: string, value: string) =>
    setForm((prev) => ({ ...prev, [field]: value }));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (!form.name.trim()) errs.name = "Please enter your name.";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) errs.email = "Enter a valid email.";
    if (!form.message.trim()) errs.message = "Write a short message.";
    setErrors(errs);
    if (Object.keys(errs).length > 0) {
      resetTurnstile();
      return;
    }

    // Configured but no token yet (still checking, expired, or blocked):
    // say so and never POST without one.
    if (turnstileSiteKey && !turnstileToken) {
      setErrors({ turnstile: "Please complete the verification, then try again." });
      resetTurnstile();
      return;
    }

    // Reply surface is attached to an account; ask to log in first.
    if (!user) {
      resetTurnstile();
      setIsAuthOpen(true);
      return;
    }

    setStatus("sending");
    setErrorMessage(null);
    try {
      const res = await fetch("/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: form.name.trim(),
          email: form.email.trim(),
          message: form.message.trim(),
          ...(turnstileSiteKey ? { turnstileToken } : {}),
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
      };
      if (res.ok && data.ok) {
        setStatus("sent");
        setForm((prev) => ({ ...prev, message: "" }));
      } else {
        setStatus("error");
        setErrorMessage(typeof data.error === "string" ? data.error : null);
      }
    } catch {
      setStatus("error");
      setErrorMessage(null);
    }
    // Sent or not, that token can never be used again.
    resetTurnstile();
  };

  return (
    <Container className="max-w-3xl py-16 sm:py-24">
      <SectionHeading
        tag={c.contact_tag}
        title={c.contact_title}
        subtitle={c.contact_subtitle}
      />

      <div className="mt-10 grid gap-8 lg:grid-cols-[1fr_280px]">
        <form onSubmit={handleSubmit} className="space-y-5">
          {status === "sent" && (
            <div className="rounded-xl border border-sprout/30 bg-sprout/10 p-4 text-sm text-leaf-deep">
              Thanks {user?.name || form.name}! Your message has been sent to the team.
              You&apos;ll see our reply in{" "}
              <a href="/my-orders" className="font-medium text-sprout-dark underline">My Orders → Inquiries</a>.
            </div>
          )}
          {status === "error" && (
            <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-600">
              {errorMessage || "Something went wrong sending your message. Please try again."}
            </div>
          )}
          <Input label={c.contact_name_label} value={form.name} error={errors.name} onChange={(e) => setField("name", e.target.value)} />
          <Input label={c.contact_email_label} type="email" value={form.email} error={errors.email} onChange={(e) => setField("email", e.target.value)} />
          <div className="flex flex-col gap-1.5">
            <label htmlFor="message" className="text-sm font-medium text-moss">{c.contact_message_label}</label>
            <textarea
              id="message"
              rows={5}
              value={form.message}
              onChange={(e) => setField("message", e.target.value)}
              placeholder={c.contact_message_placeholder}
              className={`rounded-2xl border border-leaf-deep/20 bg-white/90 px-5 py-4 text-sm text-[#101D17] placeholder:text-[#4b6255] focus:border-tea focus:outline-2 focus:outline-tea/40 dark:border-white/15 dark:bg-[#0b1c15]/90 dark:text-[#edf4ee] dark:placeholder:text-[#9eb9ab] ${
                errors.message ? "border-red-400" : "border-moss/25"
              }`}
            />
            {errors.message && <span className="text-xs text-red-500">{errors.message}</span>}
          </div>
          {turnstileSiteKey && (
            <div>
              <TurnstileWidget
                ref={turnstileRef}
                siteKey={turnstileSiteKey}
                onTokenChange={(token) => {
                  setTurnstileToken(token);
                  if (token) {
                    setErrors((prev) => {
                      if (!prev.turnstile) return prev;
                      const next = { ...prev };
                      delete next.turnstile;
                      return next;
                    });
                  }
                }}
              />
              {errors.turnstile && (
                <span className="mt-1.5 block text-xs text-red-500">{errors.turnstile}</span>
              )}
            </div>
          )}
          <div className="flex flex-wrap items-center gap-3">
            <Button type="submit" disabled={status === "sending"}>
              {status === "sending" ? "Sending…" : c.contact_send_button}
            </Button>
            {!user && (
              <span className="text-xs text-moss">
                {c.contact_login_note}
              </span>
            )}
          </div>
        </form>

        <aside className="space-y-5">
          <div className="rounded-biophilic shadow-soft ring-1 ring-leaf-deep/8 bg-white/70 p-6">
            <h3 className="font-display text-lg font-medium text-leaf-deep">{c.contact_team_title}</h3>
            <p className="mt-2 text-sm leading-relaxed text-moss">
              {c.contact_team_body}
            </p>
          </div>
          <div className="rounded-biophilic bg-leaf-deep p-6 text-[#EDF1EC] shadow-natural">
            <BrandLogo className="h-11 w-11 ring-2 ring-white/30 shadow-soft" sizes="44px" />
            <h3 className="mt-3 font-display text-lg font-medium">{c.contact_reach_title}</h3>
            <ul className="mt-3 space-y-2 text-sm text-[#EDF1EC]/85">
              <li>
                <a href={`mailto:${c.contact_email}`} className="hover:text-white">{c.contact_email}</a>
              </li>
            </ul>
          </div>
        </aside>
      </div>

      <AccountModal
        isOpen={isAuthOpen}
        onClose={() => setIsAuthOpen(false)}
        onSuccess={() => {
          setIsAuthOpen(false);
          refresh();
        }}
      />
    </Container>
  );
}
