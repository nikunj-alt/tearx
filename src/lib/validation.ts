import type { CartItem, Category, CustomerDetails } from "./types";

/** Pure validation helpers shared by API routes, the client, and tests. */

export const MIN_PASSWORD_LENGTH = 10;
export const MAX_PASSWORD_LENGTH = 128;
export const MAX_CART_TOTAL_QTY = 100;
export const MAX_CART_SUBTOTAL_INR = 1_000_000;
export const PRODUCT_CATEGORIES: readonly Category[] = [
  "pen-stands",
  "stationery",
  "furniture",
  "decor",
];
export const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function isValidEmail(email: unknown): email is string {
  return (
    typeof email === "string" &&
    email.length <= 254 &&
    EMAIL_RE.test(email.trim())
  );
}

export function isValidPassword(password: unknown): password is string {
  return (
    typeof password === "string" &&
    password.length >= MIN_PASSWORD_LENGTH &&
    password.length <= MAX_PASSWORD_LENGTH
  );
}

export function isValidPincode(pincode: unknown): pincode is string {
  return typeof pincode === "string" && /^[1-9][0-9]{5}$/.test(pincode.trim());
}

export function isValidPhone(phone: unknown): phone is string {
  if (typeof phone !== "string") return false;
  const digits = phone.replace(/[\s()-]/g, "");
  return /^(\+91)?[6-9][0-9]{9}$/.test(digits);
}

/** Merge duplicate slugs, validating each line and the aggregate quantity. */
export function mergeCartItems(raw: unknown): CartItem[] | null {
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > 100) return null;
  const bySlug = new Map<string, number>();
  for (const item of raw) {
    if (!item || typeof item !== "object") return null;
    const { slug, qty } = item as { slug?: unknown; qty?: unknown };
    if (typeof slug !== "string" || !SLUG_RE.test(slug)) return null;
    if (!Number.isInteger(qty) || (qty as number) <= 0) return null;
    bySlug.set(slug, (bySlug.get(slug) ?? 0) + (qty as number));
  }
  const items = [...bySlug.entries()].map(([slug, qty]) => ({ slug, qty }));
  const totalQty = items.reduce((sum, i) => sum + i.qty, 0);
  if (totalQty > MAX_CART_TOTAL_QTY) return null;
  return items;
}

function cleanString(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 && trimmed.length <= max ? trimmed : null;
}

/** Validate + normalize checkout customer details; null when invalid. */
export function validateCustomer(
  raw: Partial<CustomerDetails> | null | undefined,
): CustomerDetails | null {
  if (!raw || typeof raw !== "object") return null;
  const name = cleanString(raw.name, 120);
  const email = cleanString(raw.email, 254);
  const phone = cleanString(raw.phone, 20);
  const address = cleanString(raw.address, 500);
  const city = cleanString(raw.city, 100);
  const state = cleanString(raw.state, 100);
  const pincode = cleanString(raw.pincode, 6);
  if (!name || !email || !phone || !address || !city || !state || !pincode) {
    return null;
  }
  if (!isValidEmail(email) || !isValidPhone(phone) || !isValidPincode(pincode)) {
    return null;
  }
  return { name, email: email.toLowerCase(), phone, address, city, state, pincode };
}

export interface ValidatedProduct {
  slug: string;
  name: string;
  category: Category;
  price: number;
  shortDescription: string;
  description: string;
  image: string;
  impact: string;
  inStock: boolean;
  featured: boolean;
  related: string[];
}

/**
 * Image references may be a site-relative path or an https URL on the
 * Supabase storage host (admin uploads). Anything else (javascript:, data:,
 * protocol-relative, other hosts) is rejected.
 */
export function isValidProductImage(image: unknown): image is string {
  if (typeof image !== "string") return false;
  const value = image.trim();
  if (!value || value.length > 2048) return false;
  if (/^\/(?!\/)[A-Za-z0-9\-._~!$&'()*+,;=:@%/]+$/.test(value)) {
    return !value.includes("..");
  }
  try {
    const url = new URL(value);
    return (
      url.protocol === "https:" &&
      url.hostname.endsWith(".supabase.co") &&
      url.pathname.startsWith("/storage/v1/object/public/product-images/")
    );
  } catch {
    return false;
  }
}

/** Validate an admin product upsert payload; returns an error string or the product. */
export function validateProductInput(
  raw: Record<string, unknown>,
): { product: ValidatedProduct } | { error: string } {
  const slug =
    typeof raw.slug === "string"
      ? raw.slug.trim().toLowerCase().replace(/\s+/g, "-")
      : "";
  if (!SLUG_RE.test(slug) || slug.length > 80) {
    return { error: "Slug must be lowercase letters, numbers and single hyphens." };
  }
  const name = cleanString(raw.name, 200);
  if (!name) return { error: "Product name is required (max 200 chars)." };
  if (!PRODUCT_CATEGORIES.includes(raw.category as Category)) {
    return { error: `Category must be one of: ${PRODUCT_CATEGORIES.join(", ")}.` };
  }
  const price = typeof raw.price === "number" ? raw.price : Number(raw.price);
  if (!Number.isFinite(price) || price <= 0 || price > MAX_CART_SUBTOTAL_INR) {
    return { error: "Price must be a finite number greater than 0." };
  }
  const relatedRaw = raw.related ?? [];
  if (
    !Array.isArray(relatedRaw) ||
    relatedRaw.length > 20 ||
    !relatedRaw.every((r) => typeof r === "string" && SLUG_RE.test(r) && r !== slug)
  ) {
    return { error: "Related products must be an array of valid product slugs." };
  }
  const image = typeof raw.image === "string" ? raw.image.trim() : "";
  if (image && !isValidProductImage(image)) {
    return { error: "Image must be a site path or an uploaded product-image URL." };
  }
  const text = (value: unknown, max: number): string | null =>
    value === undefined || value === null
      ? ""
      : typeof value === "string" && value.length <= max
        ? value
        : null;
  const shortDescription = text(raw.shortDescription, 500);
  const description = text(raw.description, 5000);
  const impact = text(raw.impact, 500);
  if (shortDescription === null || description === null || impact === null) {
    return { error: "Product text fields are too long." };
  }
  return {
    product: {
      slug,
      name,
      category: raw.category as Category,
      price: Math.round(price * 100) / 100,
      shortDescription,
      description,
      image,
      impact,
      inStock: raw.inStock !== false,
      featured: raw.featured === true,
      related: [...new Set(relatedRaw as string[])],
    },
  };
}

export type SniffedImage = { contentType: string; extension: string };

/** Identify an image by magic bytes; SVG and everything else return null. */
export function sniffImageType(bytes: Uint8Array): SniffedImage | null {
  const startsWith = (sig: number[], offset = 0) =>
    sig.every((b, i) => bytes[offset + i] === b);
  if (startsWith([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) {
    return { contentType: "image/png", extension: "png" };
  }
  if (startsWith([0xff, 0xd8, 0xff])) {
    return { contentType: "image/jpeg", extension: "jpg" };
  }
  if (
    startsWith([0x47, 0x49, 0x46, 0x38, 0x37, 0x61]) ||
    startsWith([0x47, 0x49, 0x46, 0x38, 0x39, 0x61])
  ) {
    return { contentType: "image/gif", extension: "gif" };
  }
  if (
    startsWith([0x52, 0x49, 0x46, 0x46]) &&
    startsWith([0x57, 0x45, 0x42, 0x50], 8)
  ) {
    return { contentType: "image/webp", extension: "webp" };
  }
  return null;
}
