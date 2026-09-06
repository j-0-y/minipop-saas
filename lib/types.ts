/**
 * Shared types — mirrors the existing Supabase schema + app data model.
 * Tables: shops (1 row/shop, JSONB `data`), shop_events, profiles.
 */

export type Role = "admin" | "owner" | "staff";

export interface Variant {
  id: string;
  size: string;
  color: string;
  qty: number;
}

export interface Product {
  id: string;
  name: string;
  code: string;
  cat: string;
  buy: number;
  sell: number;
  low: number;
  variants: Variant[];
  img?: string;
  /** false = apatoto sell bondho (stock list-e lukano). Na thakle active. */
  active?: boolean;
}

export interface OrderItem {
  productId: string;
  variantId: string;
  productName: string;
  variantLabel: string;
  qty: number;
  price: number;
  buy?: number;
}

export type OrderStatus =
  | "Pending"
  | "Packed"
  | "Shipped"
  | "Delivered"
  | "Cancelled"
  | "Returned";

export interface Order {
  id: string;
  ts?: number;
  date: string;
  customer: string;
  phone: string;
  address: string;
  items: OrderItem[];
  total: number;
  cod?: number | null;
  zone?: "inside" | "sub" | "outside";
  dcost?: number;
  dcharge?: number;
  charge?: number;
  steadfastId?: string;
  trackingCode?: string;
  liveStatus?: string;
  liveUpdate?: string;
  lastMsg?: string;
  incoming?: OrderItem[] | null;
  status: OrderStatus;
  payment: string;
  note?: string;
}

export interface AdExpense {
  id: string;
  ts: number;
  label: string;
  ch: string;
  /** sobsomoy BDT-te (dollar hole entry-rate diye convert kore rakha) */
  amount: number;
  /** dollar-e dile mone rakho (display jonno) */
  usd?: number;
  rate?: number;
}

export interface Move {
  id: string;
  date: string;
  text: string;
}

export interface Notif {
  id: string;
  ts: number;
  title: string;
  body: string;
}

export interface ShipZone {
  cost: number;
  fee: number;
}

export interface Settings {
  pin?: string;
  /** 1 dollar = koto taka (ad entry jonno, jekono somoy bodlano jay) */
  fxRate?: number;
  ship?: {
    inside: ShipZone;
    sub: ShipZone;
    outside: ShipZone;
  };
  steadfast?: { key: string; secret: string; base: string };
}

export interface ShopData {
  products: Product[];
  orders: Order[];
  moves: Move[];
  ads: AdExpense[];
  notifs?: Notif[];
  settings?: Settings;
}

export interface Profile {
  id: string;
  email: string | null;
  role: Role;
  shop_id: string | null;
  created_at?: string;
}

export interface SteadEvent {
  id?: number;
  shop_id: string;
  owner_id?: string | null;
  notification_type?: string;
  invoice?: string;
  consignment_id?: string;
  status?: string;
  cod_amount?: number;
  delivery_charge?: number;
  tracking_message?: string;
  provider_updated_at?: string;
  ts?: number;
}
