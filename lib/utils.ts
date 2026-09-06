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

/** Bangla/Arabic/fullwidth digit → English (017 o ০১৭ — dui tai cholbe) */
export function toEnDigits(s: string): string {
  const map: Record<string, string> = {
    "০": "0", "১": "1", "২": "2", "৩": "3", "৪": "4",
    "৫": "5", "৬": "6", "৭": "7", "৮": "8", "৯": "9",
    "٠": "0", "١": "1", "٢": "2", "٣": "3", "٤": "4",
    "٥": "5", "٦": "6", "٧": "7", "٨": "8", "٩": "9",
    "۰": "0", "۱": "1", "۲": "2", "۳": "3", "۴": "4",
    "۵": "5", "۶": "6", "۷": "7", "۸": "8", "۹": "9",
    "０": "0", "１": "1", "２": "2", "３": "3", "４": "4",
    "５": "5", "６": "6", "７": "7", "８": "8", "９": "9",
  };
  return (s || "").replace(/[০-৯٠-٩۰-۹０-９]/g, (ch) => map[ch] || ch);
}

/** Text theke prothom BD mobile number (01XXXXXXXXX, space/dash soho) */
export function extractPhone(text: string): string {
  const compact = toEnDigits(text || "").replace(/[\s\-.()]/g, "");
  const m = compact.match(/(?:\+?880|0)1[3-9]\d{8}/);
  if (!m) return "";
  let d = m[0].replace(/^\+/, "");
  if (d.startsWith("880")) d = "0" + d.slice(3);
  return d.length === 11 ? d : "";
}

function stripLabels(s: string): string {
  return (s || "")
    .replace(/^(name|naam|customer|নাম|ক্রেতা|phone|mobile|ফোন|মোবাইল|address|thikana|ঠিকানা)\s*[:：\-–—]+\s*/i, "")
    .trim();
}

// Address keyword (জেলা/থানা/পোস্ট... thakle address-signal)
const ADDR_WORDS =
  /জেলা|থানা|পোষ্ট|পোস্ট|গ্রাম|বাসা|বাড়ি|হোল্ডিং|রোড|রাস্তা|এলাকা|মহল্লা|পাড়া|ডাকঘর|ডাক|upazila|zilla|district|thana|post|village|house|holding|road|area|zip|postal|address|thikana|ঠিকানা/i;

// BD common first-name (EN + BN) — name chinতে
const FIRST_NAMES = new Set(
  (
    "joy rahim karim rakib tanvir hasan hossain ahmed ahmad mohammad md abdullah " +
    "arif asif sakib shakib tamim mahmud shahin sohel rubel sumon kamal jamal " +
    "kamrul nazmul imran fahim fahad nayeem abhi rony rana sajib akash hridoy " +
    "shakil shanto shuvo subho nusrat fatema mim sharmin shirin tania priya " +
    "puja sumaiya jannat ayesha khadija riya mousumi tonmoy nasir kabir " +
    "selim milon bipul jewel raju babul hannan mannan" +
    "জয় রহিম করিম রাকিব তানভীর হাসান হোসেন আহমেদ মোহাম্মদ আব্দুল্লাহ " +
    "আরিফ আসিফ সাকিব শাকিব তামিম মাহমুদ শাহিন সোহেল রুবেল সুমন কামাল জামাল " +
    "কামরুল নাজমুল ইমরান ফাহিম ফাহাদ নাঈম অভি রনি রানা সজীব আকাশ হৃদয় " +
    "শান্ত শুভ নুসরাত ফাতেমা মিম শারমিন শিরিন তানিয়া প্রিয়া পূজা " +
    "সুমাইয়া জান্নাত আয়েশা খাদিজা রিয়া মৌসুমী তন্ময় নাসির কবির সেলিম মিলন"
  ).split(/\s+/)
);

// BD district (EN + BN) — place chinতে
const DISTRICTS = new Set(
  (
    "dhaka chattogram chittagong cumilla comilla sylhet rajshahi khulna barishal barisal " +
    "rangpur mymensingh gazipur narayanganj narsingdi tangail kishoreganj manikganj " +
    "munshiganj netrokona jamalpur sherpur faridpur gopalganj madaripur rajbari " +
    "shariatpur bogura bogra joypurhat naogaon natore pabna sirajganj dinajpur " +
    "gaibandha kurigram lalmonirhat nilphamari panchagarh thakurgaon bagerhat " +
    "chuadanga jashore jessore jhenaidah kushtia magura meherpur narail satkhira " +
    "barguna bhola jhalokati patuakhali pirojpur bandarban brahmanbaria chandpur " +
    "coxsbazar feni lakshmipur noakhali rangamati khagrachari habiganj " +
    "moulvibazar sunamganj " +
    "ঢাকা চট্টগ্রাম কুমিল্লা সিলেট রাজশাহী খুলনা বরিশাল রংপুর ময়মনসিংহ গাজীপুর " +
    "নারায়ণগঞ্জ নরসিংদী টাঙ্গাইল কিশোরগঞ্জ মানিকগঞ্জ মুন্সিগঞ্জ নেত্রকোণা জামালপুর " +
    "শেরপুর ফরিদপুর গোপালগঞ্জ মাদারীপুর রাজবাড়ী শরীয়তপুর বগুড়া জয়পুরহাট নওগাঁ " +
    "নাটোর পাবনা সিরাজগঞ্জ দিনাজপুর গাইবান্ধা কুড়িগ্রাম লালমনিরহাট নীলফামারী " +
    "পঞ্চগড় ঠাকুরগাঁও বাগেরহাট চুয়াডাঙ্গা যশোর ঝিনাইদহ কুষ্টিয়া মাগুরা মেহেরপুর " +
    "নড়াইল সাতক্ষীরা বরগুনা ভোলা ঝালকাঠি পটুয়াখালী পিরোজপুর বান্দরবান " +
    "ব্রাহ্মণবাড়িয়া চাঁদপুর কক্সবাজার ফেনী লক্ষ্মীপুর নোয়াখালী রাঙ্গামাটি " +
    "খাগড়াছড়ি হবিগঞ্জ মৌলভীবাজার সুনামগঞ্জ"
  ).split(/\s+/)
);

const cleanTok = (w: string) => (w || "").toLowerCase().replace(/[.,]/g, "");

/** line-ta name howar score (besi = name-er moto) */
function nameScore(l: string): number {
  const t = (l || "").trim();
  if (!t) return -99;
  let s = 0;
  const words = t.split(/\s+/);
  const first = cleanTok(words[0]);
  if (/^(md|mohammad|mohammed|muhammad|mst|sheikh|syed|chowdhury|khan|মোঃ|মোহাম্মদ|মো|শেখ|সৈয়দ|চৌধুরী|খান)$/.test(first)) s += 3;
  if (FIRST_NAMES.has(first)) s += 3;
  if (words.length <= 3 && t.length <= 28 && /^[A-Za-z\u0980-\u09FF\s.'-]+$/.test(t)) s += 1;
  if (/\d/.test(t)) s -= 3;
  if (ADDR_WORDS.test(t)) s -= 4;
  return s;
}

/** line-ta address howar score (besi = address-er moto) */
function addrScore(l: string): number {
  const t = (l || "").trim();
  if (!t) return -99;
  let s = 0;
  if (ADDR_WORDS.test(t)) s += 3;
  s += Math.min((t.match(/,/g) || []).length, 2);
  if (/\d/.test(t)) s += 2;
  const firstTok = cleanTok((t.split(/[\s,]+/)[0] || ""));
  if (firstTok && DISTRICTS.has(firstTok)) s += 3;
  if (t.length > 45) s += 2;
  return s;
}

/** Facebook Messenger-er full text (name+phone+address) vag kore dey.
 *  Label dekhe chene (জেলা/থানা/ফোন/নাম) — first-line = name dhore na. */
export function parseCustomerBlock(text: string): {
  name: string;
  phone: string;
  address: string;
  multi: boolean;
} {
  const raw = (text || "").replace(/\r/g, "");
  const phone = extractPhone(raw);
  const lines = raw
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  const multi = lines.length > 1;
  // phone-ongsho bad diye baki line (label soho porishkar)
  const noPhone = lines
    .map((l) => {
      let x = toEnDigits(l);
      if (phone) {
        const alt = [phone, "+88" + phone.slice(1), "88" + phone.slice(1), phone.slice(1)];
        for (const a of alt) x = x.split(a).join(" ");
      }
      return stripLabels(x).replace(/\s{2,}/g, " ").replace(/^[:,\-–—\s]+|[:,\-–—\s]+$/g, "").trim();
    })
    .filter((l) => l.length > 0);
  let name = "";
  let addrLines = noPhone;
  if (multi) {
    // score-e je line name-er moto (prothom dike), oitai name — address-line kokhono na
    let idx = -1;
    for (let i = 0; i < noPhone.length; i++) {
      const ns = nameScore(noPhone[i]);
      const as = addrScore(noPhone[i]);
      const need = i === 0 ? 1 : 2;
      if (ns >= need && ns >= as) {
        idx = i;
        break;
      }
    }
    if (idx >= 0) {
      name = noPhone[idx].slice(0, 60);
      addrLines = noPhone.filter((_, i) => i !== idx);
    }
  } else {
    // single line: phone thakle name khali; nahole name-score jetay
    const s = noPhone[0] || "";
    if (!phone && nameScore(s) >= 1 && nameScore(s) > addrScore(s)) name = s.slice(0, 60);
  }
  const address = addrLines.join(", ").slice(0, 250);
  return { name, phone, address, multi };
}

/** Size label uniform koro: 2/2T→2Y, 2 y→2Y, 18m→18M. Khali = Free. */
export function normSize(s?: string): string {
  let t = (s || "").trim();
  if (!t) return "Free";
  if (/^\d{1,2}[Tt]$/.test(t)) return t.slice(0, -1) + "Y";
  if (/^[1-9]$/.test(t)) return t + "Y";
  if (/^\d/i.test(t)) return t.toUpperCase().replace(/\s+/g, "");
  return t;
}

/** Product active check — purano product-e flag nai = active */
export function isActive(p: { active?: boolean }): boolean {
  return p.active !== false;
}
