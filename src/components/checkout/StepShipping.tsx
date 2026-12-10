"use client";

import Input from "@/components/ui/Input";
import Select from "@/components/ui/Select";
import LiveLocationButton from "@/components/location/LiveLocationButton";
import type { CustomerDetails } from "@/lib/types";

const STATE_OPTIONS = [
  "Andaman and Nicobar Islands", "Andhra Pradesh", "Arunachal Pradesh",
  "Assam", "Bihar", "Chandigarh", "Chhattisgarh",
  "Dadra and Nagar Haveli and Daman and Diu", "Delhi", "Goa", "Gujarat",
  "Haryana", "Himachal Pradesh", "Jammu and Kashmir", "Jharkhand",
  "Karnataka", "Kerala", "Ladakh", "Lakshadweep", "Madhya Pradesh",
  "Maharashtra", "Manipur", "Meghalaya", "Mizoram", "Nagaland", "Odisha",
  "Puducherry", "Punjab", "Rajasthan", "Sikkim", "Tamil Nadu", "Telangana",
  "Tripura", "Uttar Pradesh", "Uttarakhand", "West Bengal",
].map((s) => ({ value: s, label: s }));

export default function StepShipping({
  values,
  errors,
  onChange,
  showInlineLocation = true,
}: {
  values: CustomerDetails;
  errors: Partial<Record<keyof CustomerDetails, string>>;
  onChange: (field: keyof CustomerDetails, value: string) => void;
  showInlineLocation?: boolean;
}) {
  return (
    <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
      <Input
        label="Full name"
        value={values.name}
        error={errors.name}
        onChange={(e) => onChange("name", e.target.value)}
        placeholder="Your full name"
        autoComplete="name"
      />
      <Input
        label="Email"
        type="email"
        value={values.email}
        error={errors.email}
        onChange={(e) => onChange("email", e.target.value)}
        placeholder="you@example.com"
        autoComplete="email"
      />
      <Input
        label="Phone"
        type="tel"
        value={values.phone}
        error={errors.phone}
        onChange={(e) => onChange("phone", e.target.value)}
        placeholder="10-digit mobile number"
        autoComplete="tel"
      />
      <Input
        label="Pincode"
        value={values.pincode}
        error={errors.pincode}
        onChange={(e) => onChange("pincode", e.target.value)}
        placeholder="110001"
        autoComplete="postal-code"
        inputMode="numeric"
      />
      <div className="sm:col-span-2">
        <Input
          label="Address"
          value={values.address}
          error={errors.address}
          onChange={(e) => onChange("address", e.target.value)}
          placeholder="House / street / area"
          autoComplete="street-address"
        />
      </div>
      <Input
        label="City"
        value={values.city}
        error={errors.city}
        onChange={(e) => onChange("city", e.target.value)}
        placeholder="New Delhi"
        autoComplete="address-level2"
      />
      <Select
        label="State"
        options={STATE_OPTIONS}
        value={values.state}
        error={errors.state}
        onChange={(e) => onChange("state", e.target.value)}
      />

      {showInlineLocation && (
        <div className="sm:col-span-2">
          <LiveLocationButton
            align="left"
            compact
            className="rounded-xl border border-dashed border-leaf-deep/25 bg-white/50 p-3"
            applyTo={(loc) => {
              if (loc.address) onChange("address", loc.address);
              if (loc.city) onChange("city", loc.city);
              if (loc.state) onChange("state", loc.state);
              if (loc.pincode) onChange("pincode", loc.pincode);
            }}
          />
          <p className="mt-1.5 text-xs text-stone">
            Auto-fills your address fields from your current location.
          </p>
        </div>
      )}
    </div>
  );
}
