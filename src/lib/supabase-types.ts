import type { CartItem, Category, CustomerDetails, OrderStatus } from "./types";

/** Row shape of `ecobrew_users`. */
export interface UserRow {
  user_id: string;
  password: string;
  name: string;
  email: string;
  phone: string;
  address: string;
  city: string;
  state: string;
  pincode: string;
  role?: string;
  supabase_auth_id?: string | null;
  created_at: string;
}

/** Row shape of `ecobrew_orders`. */
export interface OrderRow {
  id: string;
  user_id: string | null;
  items: CartItem[];
  subtotal: number;
  customer: CustomerDetails & {
    paymentMethod?: "cod" | "card";
    /** Phase 2 breakdown; `subtotal` column = total charged. */
    merchandiseSubtotal?: number;
    shippingFee?: number;
  };
  payment_method?: "cod" | "card" | null;
  status: OrderStatus;
  delivery_date: string | null;
  idempotency_key?: string | null;
  created_at: string;
}

/** Row shape of `ecobrew_products`. */
export interface ProductRow {
  slug: string;
  name: string;
  category: Category;
  price: number;
  short_description: string;
  description: string;
  image: string;
  impact: string;
  in_stock: boolean;
  /** Null/absent = untracked (absent before the Phase 2 migration). */
  stock_count?: number | null;
  featured: boolean;
  related: unknown[];
  created_at: string;
}

/** Row shape of `ecobrew_contacts`. */
export interface ContactRow {
  id: string;
  user_id: string | null;
  name: string;
  email: string;
  message: string;
  reply: string;
  replied_at: string | null;
  created_at: string;
}
