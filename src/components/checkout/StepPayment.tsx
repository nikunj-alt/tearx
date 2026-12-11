"use client";

import Input from "@/components/ui/Input";
import { ShieldIcon } from "@/components/icons";
import type { PaymentMethod } from "@/lib/types";
import { useSiteContent } from "@/hooks/useSiteContent";
import { availablePaymentMethods, storeRulesFromContent } from "@/lib/store-rules";

export default function StepPayment({
  paymentMethod,
  onPaymentMethodChange,
  cardName,
  cardNumber,
  expiry,
  cvv,
  errors,
  onChange,
}: {
  paymentMethod: PaymentMethod | null;
  onPaymentMethodChange: (method: PaymentMethod) => void;
  cardName: string;
  cardNumber: string;
  expiry: string;
  cvv: string;
  errors: { cardName?: string; cardNumber?: string; expiry?: string; cvv?: string };
  onChange: (field: string, value: string) => void;
}) {
  const available = availablePaymentMethods(storeRulesFromContent(useSiteContent()));
  return (
    <div>
      <div className="mb-5 flex items-start gap-3 rounded-xl border border-sprout/30 bg-sprout/8 p-4">
        <ShieldIcon className="mt-0.5 h-5 w-5 shrink-0 text-sprout-dark" />
        <div>
          <p className="text-sm font-medium text-leaf-deep">Payment</p>
          <p className="text-sm text-moss">
            Payments are processed through our secure checkout. We never see or store your full card number.
          </p>
        </div>
      </div>

      <div className="mb-5 grid grid-cols-1 gap-3 sm:grid-cols-2" role="radiogroup" aria-label="Payment method">
        {([
          { value: "cod" as const, title: "Cash on Delivery (COD)", body: "Pay in cash or UPI when your order arrives. No card needed." },
          { value: "card" as const, title: "Card", body: "Pay now by debit or credit card." },
        ]).filter((o) => available.includes(o.value)).map((option) => (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={paymentMethod === option.value}
            onClick={() => onPaymentMethodChange(option.value)}
            className={`rounded-xl border p-4 text-left transition-colors ${paymentMethod === option.value ? "border-sprout bg-sprout/10 ring-1 ring-sprout" : "border-moss/25 bg-white/50 hover:border-sprout/60"}`}
          >
            <span className="block text-sm font-semibold text-leaf-deep">{option.title}</span>
            <span className="mt-1 block text-xs text-moss">{option.body}</span>
          </button>
        ))}
      </div>

      {paymentMethod === null ? (
        <p className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-600">
          Checkout is currently unavailable — no payment method is enabled. Please try again later.
        </p>
      ) : paymentMethod === "cod" ? (
        <p className="rounded-xl bg-kraft px-4 py-3 text-sm text-leaf-deep">
          You will pay the order total on delivery. Please keep the amount ready.
        </p>
      ) : (
      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <Input
            label="Name on card"
            value={cardName}
            error={errors.cardName}
            onChange={(e) => onChange("cardName", e.target.value)}
            placeholder="Name on card"
          />
        </div>
        <div className="sm:col-span-2">
          <Input
            label="Card number"
            inputMode="numeric"
            value={cardNumber}
            error={errors.cardNumber}
            onChange={(e) => onChange("cardNumber", e.target.value)}
            placeholder="Card number"
            maxLength={19}
          />
        </div>
        <Input
          label="Expiry (MM/YY)"
          value={expiry}
          error={errors.expiry}
          onChange={(e) => onChange("expiry", e.target.value)}
          placeholder="MM/YY"
          maxLength={5}
        />
        <Input
          label="CVV"
          inputMode="numeric"
          type="password"
          value={cvv}
          error={errors.cvv}
          onChange={(e) => onChange("cvv", e.target.value)}
          placeholder="•••"
          maxLength={4}
        />
      </div>
      )}
    </div>
  );
}
