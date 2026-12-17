// TeaRX unified ecosystem helpers (original). One ECOBREW database serves
// the main store and the vendors portal; these pure helpers are shared by
// the ecosystem API and its tests.
export const ECOSYSTEM_ROLES = ["customer", "vendor", "shop", "manager", "admin"] as const;
export type EcosystemRole = (typeof ECOSYSTEM_ROLES)[number];

export function isEcosystemRole(v: unknown): v is EcosystemRole {
  return typeof v === "string" && (ECOSYSTEM_ROLES as readonly string[]).includes(v);
}

/** Vendors only ever see work assigned to them; customer PII stays masked. */
export function maskWorkItem<T extends Record<string, unknown>>(item: T, viewerId: string): T {
  if (item.vendor_account_id === viewerId) return item;
  return { ...item, area: null, phone: null, email: null, customer: null };
}

export function validateAddress(input: unknown) {
  if (!input || typeof input !== "object") return null;
  const o = input as Record<string, unknown>;
  const s = (k: string, max: number) =>
    typeof o[k] === "string" && o[k].trim().length > 0 && o[k].trim().length <= max
      ? o[k].trim()
      : null;
  const line = s("line", 300);
  const city = s("city", 80);
  if (!line || !city) return null;
  return {
    label: s("label", 40) || "Home",
    line,
    city,
    state: s("state", 80),
    pincode: s("pincode", 12),
    phone: s("phone", 20),
    is_default: o.is_default === true,
  };
}
