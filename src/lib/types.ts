export type Category = "pen-stands" | "stationery" | "furniture" | "decor";

export interface Product {
  slug: string;
  name: string;
  category: Category;
  price: number; // in INR
  shortDescription: string;
  description: string;
  image: string; // path under /public/products
  impact?: string; // e.g. "≈ 40 cups of chaipatti per stand"
  inStock: boolean;
  /** Units on hand; null = untracked (inStock flag alone decides). */
  stockCount: number | null;
  featured?: boolean;
  related?: string[];
}

export interface CartItem {
  slug: string;
  qty: number;
}

export interface CustomerDetails {
  name: string;
  email: string;
  phone: string;
  address: string;
  city: string;
  state: string;
  pincode: string;
}

export type PaymentMethod = "cod" | "card";

export type OrderStatus = "pending" | "approved" | "in_transit" | "delivered" | "cancelled";

export interface Order {
  id: string;
  userId?: string; // owning account's unique ID (when logged in)
  items: CartItem[];
  /** Total charged (merchandise + shipping) — the column every reader
   *  already treats as the order total. Breakdown below, when recorded. */
  subtotal: number;
  merchandiseSubtotal?: number;
  shippingFee?: number;
  customer: CustomerDetails;
  createdAt: string;
  status: OrderStatus; // lifecycle, managed from the admin panel
  deliveryDate?: string | null; // ISO date set by admin when approved/shipped
  paymentMethod?: PaymentMethod;
}

export interface ContactMessage {
  id: string;
  userId?: string | null;
  name: string;
  email: string;
  message: string;
  reply?: string;
  repliedAt?: string | null;
  createdAt: string;
}

export interface ProcessStep {
  n: number;
  title: string;
  body: string;
}

/** Private TeaRX Vendors submissions — admin API only, never public. */
export interface VendorSignup {
  id: string; reference: string; fullName: string; stallName: string;
  phone: string; area: string; city: string; dailyQuantity: string;
  collectionTime: string | null; status: string; createdAt: string;
}
export interface CollectionRequest {
  id: string; reference: string; fullName: string; phone: string;
  area: string; readyQuantity: string; preferredDate: string | null;
  preferredTime: string | null; notes: string | null; status: string; createdAt: string;
}
export interface RetailerEnquiry {
  id: string; reference: string; fullName: string; businessName: string;
  businessType: string; phone: string; email: string | null; area: string;
  interest: string | null; status: string; createdAt: string;
}
export interface VendorSubmissions {
  signups: VendorSignup[]; collections: CollectionRequest[]; retailers: RetailerEnquiry[];
  counts: { signups: number; collections: number; retailers: number };
}
