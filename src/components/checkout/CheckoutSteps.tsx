"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import TurnstileWidget, { type TurnstileHandle } from "@/components/security/TurnstileWidget";
import { useTurnstileSiteKey } from "@/components/security/TurnstileProvider";
import { useRouter } from "next/navigation";
import { useCart } from "@/components/cart/CartProvider";
import { useProductCatalog } from "@/components/product/ProductCatalogProvider";
import { formatINR } from "@/lib/utils";
import { buildOrderFromCart, placeOrder } from "@/lib/services/checkout";
import { useAuth } from "@/components/auth/AuthProvider";
import type { CustomerDetails, PaymentMethod } from "@/lib/types";
import Button from "@/components/ui/Button";
import { getSavedLiveLocation } from "@/hooks/useLiveLocation";
import { reverseGeocode } from "@/lib/location";
import LiveLocationButton from "@/components/location/LiveLocationButton";
import StepShipping from "./StepShipping";
import StepPayment from "./StepPayment";
import StepReview from "./StepReview";
import AccountModal from "@/components/auth/AccountModal";
import { useSiteContent } from "@/hooks/useSiteContent";
import { orderTotals, resolvePaymentMethod, storeRulesFromContent } from "@/lib/store-rules";

const STEPS = ["Shipping", "Payment", "Review"];

const initialCustomer: CustomerDetails = {
  name: "",
  email: "",
  phone: "",
  address: "",
  city: "",
  state: "",
  pincode: "",
};

export default function CheckoutSteps() {
  const router = useRouter();
  const { items, subtotal, clear } = useCart();
  const { getProduct } = useProductCatalog();

  const { user, refresh, signOut } = useAuth();
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);

  const [step, setStep] = useState(0);
  const [placing, setPlacing] = useState(false);
  const [error, setError] = useState("");
  const turnstileSiteKey = useTurnstileSiteKey();
  const [turnstileToken, setTurnstileToken] = useState<string | null>(null);
  const turnstileRef = useRef<TurnstileHandle>(null);

  const [customer, setCustomer] = useState<CustomerDetails>(initialCustomer);
  const [customerErrors, setCustomerErrors] = useState<Partial<Record<keyof CustomerDetails, string>>>({});

  const [chosenMethod, setPaymentMethod] = useState<PaymentMethod>("cod");
  // Same pure rules the server enforces; null = both methods off.
  const rules = storeRulesFromContent(useSiteContent());
  const paymentMethod = resolvePaymentMethod(chosenMethod, rules);
  const totals = orderTotals(subtotal, rules);
  const [card, setCard] = useState({ cardName: "", cardNumber: "", expiry: "", cvv: "" });
  const [cardErrors, setCardErrors] = useState<Record<string, string>>({});

  const [hasSavedLocation, setHasSavedLocation] = useState(() => Boolean(getSavedLiveLocation()));

  useEffect(() => {
    if (!user) return;
    Promise.resolve().then(() => {
      setCustomer((prev) => ({
        name: prev.name || user.name || "",
        email: prev.email || user.email || "",
        phone: prev.phone || user.phone || "",
        address: prev.address || user.address || "",
        city: prev.city || user.city || "",
        state: prev.state || user.state || "",
        pincode: prev.pincode || user.pincode || "",
      }));
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.userId]);

  // Auto-fill empty shipping fields from the saved live location (if any).
  useEffect(() => {
    const saved = getSavedLiveLocation();
    if (!saved) return;
    let cancelled = false;
    (async () => {
      const geo = await reverseGeocode(saved.latitude, saved.longitude);
      if (cancelled) return;
      setCustomer((prev) => ({
        ...prev,
        pincode: prev.pincode || geo.pincode || "",
        address: prev.address || geo.address || "",
        city: prev.city || geo.city || "",
        state: prev.state || geo.state || "",
      }));
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const handleAuthSuccess = async () => {
    await refresh();
  };

  // Persist a captured live location to the signed-in user's server profile so
  // it's remembered across devices/sessions (especially Google OAuth users).
  const saveProfileLocation = useCallback(
    (loc: { address?: string; city?: string; state?: string; pincode?: string }) => {
      if (!user) return;
      fetch("/api/auth/profile", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          address: loc.address || "",
          city: loc.city || "",
          state: loc.state || "",
          pincode: loc.pincode || "",
        }),
      }).catch(() => {
        /* best-effort persistence */
      });
    },
    [user],
  );

  const applyLiveLocation = (loc: {
    address?: string;
    city?: string;
    state?: string;
    pincode?: string;
  }) => {
    if (loc.address) setCustomerField("address", loc.address);
    if (loc.city) setCustomerField("city", loc.city);
    if (loc.state) setCustomerField("state", loc.state);
    if (loc.pincode) setCustomerField("pincode", loc.pincode);
    setHasSavedLocation(true);
    saveProfileLocation(loc);
  };

  const isPhone = (v: string) => /^[0-9+\s-]{10,15}$/.test(v.trim());
  const isEmail = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim());
  const isPincode = (v: string) => /^\d{6}$/.test(v.trim());

  const validateShipping = (): boolean => {
    const e: Partial<Record<keyof CustomerDetails, string>> = {};
    if (!customer.name.trim()) e.name = "Please enter your name.";
    if (!isEmail(customer.email)) e.email = "Enter a valid email.";
    if (!isPhone(customer.phone)) e.phone = "Enter a valid phone number.";
    if (!customer.address.trim()) e.address = "Please enter your address.";
    if (!customer.city.trim()) e.city = "Please enter your city.";
    if (!customer.state) e.state = "Select a state.";
    if (!isPincode(customer.pincode)) e.pincode = "Enter a 6-digit pincode.";
    setCustomerErrors(e);
    return Object.keys(e).length === 0;
  };

  const validatePayment = (): boolean => {
    if (paymentMethod === null) {
      setError("Checkout is currently unavailable — no payment method is enabled.");
      return false;
    }
    if (paymentMethod === "cod") { setCardErrors({}); return true; }
    const e: Record<string, string> = {};
    if (!card.cardName.trim()) e.cardName = "Enter the name on the card.";
    const digits = card.cardNumber.replace(/\D/g, "");
    if (digits.length < 12) e.cardNumber = "Enter a valid card number.";
    if (!/^\d{2}\/\d{2}$/.test(card.expiry.trim())) e.expiry = "Use MM/YY.";
    if (!/^\d{3,4}$/.test(card.cvv.trim())) e.cvv = "3–4 digits.";
    setCardErrors(e);
    return Object.keys(e).length === 0;
  };

  const setCustomerField = (field: keyof CustomerDetails, value: string) =>
    setCustomer((prev) => ({ ...prev, [field]: value }));

  const setCardField = (field: string, value: string) => {
    let v = value;
    if (field === "cardNumber") {
      v = value.replace(/\D/g, "").slice(0, 16).replace(/(.{4})/g, "$1 ").trim();
    }
    setCard((prev) => ({ ...prev, [field]: v }));
  };

  const next = () => {
    if (!user) {
      setIsAuthModalOpen(true);
      return;
    }
    if (step === 0 && !validateShipping()) return;
    if (step === 1 && !validatePayment()) return;
    setError("");
    setStep((s) => Math.min(s + 1, STEPS.length - 1));
  };

  const back = () => setStep((s) => Math.max(s - 1, 0));

  const handlePlaceOrder = async () => {
    if (!user) {
      setIsAuthModalOpen(true);
      return;
    }
    if (turnstileSiteKey && !turnstileToken) { setError("Please complete the verification, then try again."); turnstileRef.current?.reset(); return; }
    setPlacing(true);
    setError("");
    try {
      if (!items.length) throw new Error("Your cart is empty.");
      if (paymentMethod === null) throw new Error("Checkout is currently unavailable — no payment method is enabled.");
      const orderDraft = buildOrderFromCart(items, customer, totals.total, paymentMethod, {
        merchandiseSubtotal: totals.merchandiseSubtotal,
        shippingFee: totals.shippingFee,
      });
      const order = await placeOrder(orderDraft, turnstileSiteKey ? turnstileToken : null);
      window.sessionStorage.setItem("tearx-last-order", JSON.stringify(order));
      clear();
      router.push("/order-confirmation");
    } catch (e) {
      turnstileRef.current?.reset();
      setError(e instanceof Error ? e.message : "Something went wrong placing your order.");
      setPlacing(false);
    }
  };

  return (
    <div>
      {/* Account requirement banner in checkout */}
      {!user ? (
        <div className="mb-8 rounded-biophilic bg-leaf-deep/5 p-6 ring-1 ring-leaf-deep/20 text-center">
          <h3 className="font-display text-lg font-medium text-leaf-deep">
            Sign in to order
          </h3>
          <p className="mt-1 text-sm text-moss">
            Orders need a free TeaRX account — your own unique User ID and password.
          </p>
          <div className="mt-4">
            <Button onClick={() => setIsAuthModalOpen(true)}>
              Sign in or create an account
            </Button>
          </div>
        </div>
      ) : (
        <div className="mb-6 flex items-center justify-between rounded-xl bg-white/60 px-5 py-3 shadow-sm border border-moss/15 text-xs text-moss">
          <div className="flex items-center gap-2">
            <span className="h-2 w-2 rounded-full bg-sprout" />
            <span>Ordering as <strong className="text-leaf-deep font-semibold">{user.name || user.email || "TeaRX member"}</strong></span>
          </div>
          <button
            onClick={() => {
              signOut();
              setIsAuthModalOpen(true);
            }}
            className="text-leaf-deep underline hover:text-moss"
          >
            Switch Account
          </button>
        </div>
      )}

      {/* Order summary — always visible */}
      <div className="mb-8 rounded-biophilic bg-white/60 p-6 shadow-soft ring-1 ring-leaf-deep/8">
        <h3 className="font-display text-base font-semibold text-leaf-deep">Order summary</h3>
        {items.length === 0 ? (
          <p className="mt-2 text-sm text-moss">Your cart is empty.</p>
        ) : (
          <ul className="mt-3 space-y-2 text-sm">
            {items.map((item) => {
              const product = getProduct(item.slug);
              return (
                <li key={item.slug} className="flex items-center justify-between gap-3">
                  <span className="text-moss">{product?.name ?? item.slug} × {item.qty}</span>
                  <span className="font-medium text-leaf-deep">{formatINR((product?.price ?? 0) * item.qty)}</span>
                </li>
              );
            })}
          </ul>
        )}
        <div className="mt-4 space-y-1 border-t border-leaf-deep/10 pt-3 text-sm">
          <p className="flex justify-between"><span className="text-moss">Subtotal</span><span>{formatINR(totals.merchandiseSubtotal)}</span></p>
          <p className="flex justify-between"><span className="text-moss">Shipping</span><span>{totals.shippingFee > 0 ? formatINR(totals.shippingFee) : "Free"}</span></p>
          {totals.shippingFee > 0 && rules.freeShippingThresholdInr > totals.merchandiseSubtotal && (
            <p className="text-xs text-moss">Add {formatINR(rules.freeShippingThresholdInr - totals.merchandiseSubtotal)} more for free shipping.</p>
          )}
          <p className="flex justify-between font-semibold text-leaf-deep"><span>Total (taxes included)</span><span>{formatINR(totals.total)}</span></p>
        </div>
      </div>

      {paymentMethod === null && (
        <p className="mb-8 rounded-biophilic bg-red-50 px-6 py-4 text-sm text-red-600 ring-1 ring-red-200">
          Checkout is currently unavailable — no payment method is enabled right now. Your cart is saved; please try again later.
        </p>
      )}

      {/* Step indicator */}
      <ol className="mb-8 flex items-center">
        {STEPS.map((label, i) => (
          <li key={label} className={`flex items-center ${i < STEPS.length - 1 ? "flex-1" : ""}`}>
            <div className="flex items-center gap-2">
              <span
                className={`flex h-8 w-8 items-center justify-center rounded-full text-sm font-medium ${
                  i < step
                    ? "bg-sprout text-white"
                    : i === step
                      ? "bg-leaf-deep text-white"
                      : "bg-white/60 text-moss dark:bg-white/10"
                }`}
              >
                {i + 1}
              </span>
              <span className={`hidden text-sm font-medium sm:block ${i === step ? "text-leaf-deep" : "text-moss"}`}>
                {label}
              </span>
            </div>
            {i < STEPS.length - 1 && (
              <div className={`mx-3 h-px flex-1 ${i < step ? "bg-sprout" : "bg-moss/25"}`} />
            )}
          </li>
        ))}
      </ol>

      <div className="rounded-biophilic shadow-soft ring-1 ring-leaf-deep/8 bg-white/60 p-6 sm:p-8">
        {step === 0 && (
          <>
            {user && !hasSavedLocation && (
              <div className="mb-6 rounded-xl border border-leaf-deep/15 bg-leaf-deep/5 p-5">
                <p className="text-sm font-semibold text-leaf-deep">Set your delivery location</p>
                <p className="mt-1 text-xs text-moss">
                  One tap fills your pincode, address, city and state — no typing required.
                </p>
                <div className="mt-3">
                  <LiveLocationButton align="left" compact applyTo={applyLiveLocation} />
                </div>
              </div>
            )}
            <StepShipping
              values={customer}
              errors={customerErrors}
              onChange={setCustomerField}
              showInlineLocation={hasSavedLocation}
            />
          </>
        )}
        {step === 1 && (
          <StepPayment
            paymentMethod={paymentMethod}
            onPaymentMethodChange={setPaymentMethod}
            cardName={card.cardName}
            cardNumber={card.cardNumber}
            expiry={card.expiry}
            cvv={card.cvv}
            errors={cardErrors}
            onChange={setCardField}
          />
        )}
        {step === 2 && paymentMethod !== null && <StepReview items={items} subtotal={totals.merchandiseSubtotal} shippingFee={totals.shippingFee} customer={customer} paymentMethod={paymentMethod} />}

        {step === 2 && turnstileSiteKey && (<div className="mt-5"><TurnstileWidget ref={turnstileRef} siteKey={turnstileSiteKey} action="checkout" onTokenChange={setTurnstileToken} /></div>)}
        {error && (
          <p className="mt-5 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-600">{error}</p>
        )}

        <div className="mt-8 flex items-center justify-between gap-3">
          {step > 0 ? (
            <Button variant="ghost" onClick={back}>Back</Button>
          ) : (
            <span />
          )}
          {step < STEPS.length - 1 ? (
            <span className="flex flex-col items-end gap-1">
              <Button onClick={next} disabled={!user || paymentMethod === null}>Continue</Button>
              {!user && <span className="text-xs text-moss">Sign in above to continue — guest checkout is not available.</span>}
            </span>
          ) : (
            <Button onClick={handlePlaceOrder} disabled={placing || !user || paymentMethod === null}>
              {placing ? "Placing order…" : "Place order"}
            </Button>
          )}
        </div>
      </div>

      <AccountModal
        isOpen={isAuthModalOpen}
        onClose={() => setIsAuthModalOpen(false)}
        onSuccess={handleAuthSuccess}
      />
    </div>
  );
}
