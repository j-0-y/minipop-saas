import type { Order, OrderItem, Product, ShipZone } from "./types";

/** nanoid-er moto choto id (existing app er same logic) */
export function uid(): string {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
}

export function todayBn(): string {
  return new Date().toLocaleString("bn-BD", { dateStyle: "medium", timeStyle: "short" });
}

export function dayLabel(ts: number): string {
  return new Date(ts).toLocaleDateString("bn-BD");
}

/** Order revenue = COD (notun) ba items total (purano order fallback) */
export function codOf(o: Pick<Order, "cod" | "total">): number {
  if (o.cod != null && o.cod !== "") return +o.cod || 0;
  return +o.total || 0;
}

export function buyOf(it: OrderItem, products: Product[]): number {
  if (it.buy) return it.buy;
  const p = products.find((x) => x.id === it.productId);
  return p?.buy || 0;
}

export function totalQty(p: Product): number {
  return (p.variants || []).reduce((a, v) => a + (+v.qty || 0), 0);
}

export function isLow(p: Product): boolean {
  return (p.variants || []).some((v) => (+v.qty || 0) <= (+p.low || 0));
}

export function bnStatus(s: string): string {
  const m: Record<string, string> = {
    Pending: "পেন্ডিং",
    Packed: "প্যাকড",
    Shipped: "স্টেডফাস্টে 🚚",
    Delivered: "ডেলিভারড ✅",
    Cancelled: "ক্যানসেল",
    Returned: "রিটার্ন",
  };
  return m[s] || s;
}

export type Zone = "inside" | "sub" | "outside";

export function zoneName(z?: string): string {
  return z === "inside" ? "ঢাকার ভেতর" : z === "sub" ? "সাব-ঢাকা" : "ঢাকার বাইরে";
}

export const DEFAULT_SHIP: Record<Zone, ShipZone> = {
  inside: { cost: 80, fee: 80 },
  sub: { cost: 100, fee: 100 },
  outside: { cost: 115, fee: 130 },
};

const OUTSIDE_EX = ["bandarban", "বান্দরবান", "coxsbazar", "cox's bazar", "cox bazar", "কক্সবাজার"];

const SUB_KEYS = [
  "savar", "সাভার", "gazipur", "গাজীপুর", "gajipur", "narayanganj", "নারায়ণগঞ্জ",
  "keraniganj", "কেরানীগঞ্জ", "munshiganj", "মুন্সিগঞ্জ", "dhamrai", "ধামরাই",
  "tongi", "টঙ্গী", "fatulla", "ফতুল্লা", "sonargaon", "সোনারগাঁ", "rupganj", "রূপগঞ্জ",
  "ashulia", "আশুলিয়া", "sreepur", "শ্রীপুর", "kaliganj", "কালীগঞ্জ", "kapasia", "কাপাসিয়া",
  "dohar", "দোহার", "nawabganj", "নবাবগঞ্জ", "joypara", "জয়পাড়া", "bandar", "বন্দর",
  "chashara", "চাষাড়া", "siddhirganj", "সিদ্ধিরগঞ্জ", "zinzira", "জিনজিরা",
  "hemayetpur", "হেমায়েতপুর", "konabari", "কোনাবাড়ী", "chowrasta", "চৌরাস্তা",
  "boardbazar", "বোর্ডবাজার", "mawna", "মাওনা", "pubail", "পূবাইল", "kaliakair", "কালিয়াকৈর",
  "araihazar", "আড়াইহাজার", "mawa", "মাওয়া", "sreenagar", "শ্রীনগর", "sirajdikhan", "সিরাজদিখান",
  "tongibari", "টঙ্গীবাড়ী", "birulia", "বিরুলিয়া", "jahangirnagar", "জাহাঙ্গীরনগর",
];

const INSIDE_KEYS = [
  "dhaka", "ঢাকা", "mirpur", "মিরপুর", "uttara", "উত্তরা", "uttora", "gulshan", "গুলশান",
  "banani", "বনানী", "dhanmondi", "ধানমন্ডি", "mohammadpur", "মোহাম্মদপুর", "mohakhali", "মহাখালী",
  "jatrabari", "যাত্রাবাড়ী", "wari", "ওয়ারী", "lalbagh", "লালবাগ", "tejgaon", "তেজগাঁও",
  "motijheel", "মতিঝিল", "khilgaon", "খিলগাঁও", "rampura", "রামপুরা", "badda", "বাড্ডা",
  "banasree", "বনশ্রী", "pallabi", "পল্লবী", "kafrul", "কাফরুল", "shahbagh", "শাহবাগ",
  "shahbag", "ramna", "রমনা", "kotwali", "কোতোয়ালি", "sutrapur", "সূত্রাপুর", "demra", "ডেমরা",
  "shampur", "শ্যামপুর", "jurain", "জুরাইন", "postagola", "পোস্তগোলা", "matuail", "মাতুয়াইল",
  "konapara", "কোনাপাড়া", "kamrangirchar", "কামরাঙ্গীরচর", "adabor", "আদাবর",
  "darussalam", "দারুসসালাম", "gabtoli", "গাবতলী", "aminbazar", "আমিনবাজার", "shyamoli", "শ্যামলী",
  "bosila", "বসিলা", "khilkhet", "খিলক্ষেত", "vatara", "ভাটারা", "kurmitola", "কুর্মিটোলা",
  "nikunja", "নিকুঞ্জ", "cantonment", "ক্যান্টনমেন্ট", "manikdi", "মানিকদী", "matikata", "মাটিকাটা",
  "dohs", "ডিওএইচএস", "baridhara", "বারিধারা", "niketon", "নিকেতন", "gulistan", "গুলিস্তান",
  "paltan", "পল্টন", "sadarghat", "সদরঘাট", "chawkbazar", "চকবাজার", "islampur", "ইসলামপুর",
  "bangshal", "বংশাল", "gendaria", "গেণ্ডারিয়া", "lalmatia", "লালমাটিয়া", "kalabagan", "কলাবাগান",
  "panthapath", "পান্থপথ", "farmgate", "ফার্মগেট", "karwan", "কারওয়ান", "kawran",
  "nakhalpara", "নাখালপাড়া", "malibagh", "মালিবাগ", "shantinagar", "শান্তিনগর", "moghbazar", "মগবাজার",
  "hatirjheel", "হাতিরঝিল", "hatirjhil", "sher-e-bangla", "শেরেবাংলা", "sher e bangla",
  "agargaon", "আগারগাঁও", "kazipara", "কাজীপাড়া", "senpara", "সেনপাড়া", "rupnagar", "রূপনগর",
  "shah ali", "শাহআলী", "bhashantek", "ভাষানটেক", "turag", "তুরাগ", "dakkhin khan", "দক্ষিণখান",
  "uttarkhan", "উত্তরখান", "shahjahanpur", "শাহজাহানপুর", "goran", "গোড়ান", "merul", "মেরুল",
  "elephant", "এলিফ্যান্ট", "kathalbagan", "কাঁঠালবাগান", "green road", "গ্রীনরোড",
  "hazaribagh", "হাজারীবাগ", "kamalapur", "কমলাপুর", "sayedabad", "সায়েদাবাদ",
  "maniknagar", "মানিকনগর", "mugda", "মুগদা", "basabo", "বাসাবো",
];

/** Address theke zone guess (default: outside = safe) */
export function guessZone(addr?: string): Zone {
  const a = (addr || "").toLowerCase();
  if (OUTSIDE_EX.some((k) => a.includes(k))) return "outside";
  if (SUB_KEYS.some((k) => a.includes(k))) return "sub";
  if (INSIDE_KEYS.some((k) => a.includes(k))) return "inside";
  return "outside";
}

/** Steadfast item_description: "Frock [2Y Red] x1, ..." (max ~300 char) */
export function itemDesc(o: Pick<Order, "items">): string {
  return (o.items || [])
    .map((i) => `${i.productName} [${i.variantLabel}] x${i.qty}`)
    .join(", ")
    .slice(0, 300);
}

/** Steadfast create_order body — invoice = order ID (matching key, bodlano jabe na) */
export function buildParcelBody(o: Order) {
  const body: Record<string, unknown> = {
    invoice: o.id,
    recipient_name: o.customer,
    recipient_phone: o.phone,
    recipient_address: o.address,
    cod_amount: codOf(o),
    item_description: itemDesc(o),
    total_lot: (o.items || []).reduce((a, i) => a + (+i.qty || 0), 0),
    delivery_type: 0,
  };
  const note = (o.note || "").trim();
  if (note) body.note = note.slice(0, 480);
  return body;
}

/** validation helpers (non-tech user der jonno Bangla message) */
export function validPhone(p: string): boolean {
  return /^01\d{9}$/.test((p || "").trim());
}
