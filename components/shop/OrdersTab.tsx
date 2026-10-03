"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useShop } from "@/hooks/useShop";
import { useAuth } from "@/hooks/useAuth";
import { steadApi, createParcel, bulkParcels, returnParcel, steadLastError, fraudCheck, type FraudReport } from "@/lib/api";
import {
  uid,
  todayBn,
  codOf,
  totalQty,
  guessZone,
  zoneName,
  DEFAULT_SHIP,
  toEnDigits,
  parseCustomerBlock,
  isActive,
  type Zone,
} from "@/lib/utils";
import { restoreInto } from "@/lib/stock";
import type { Order, OrderItem, OrderStatus, Product } from "@/lib/types";
import { Btn, Card, Modal, Empty, Spinner, inputCls } from "@/components/ui";
import ErrorBoundary from "@/components/ErrorBoundary";
import ProductImg from "@/components/shared/ProductImg";

const STATUS_COLORS: Record<string, string> = {
  Pending: "bg-orange-500",
  Packed: "bg-blue-700",
  Shipped: "bg-purple-700",
  Delivered: "bg-green-700",
  Cancelled: "bg-gray-400",
  Returned: "bg-red-700",
};
const BN: Record<string, string> = {
  Pending: "পেন্ডিং",
  Packed: "প্যাকড",
  Shipped: "স্টেডফাস্টে 🚚",
  Delivered: "ডেলিভারড ✅",
  Cancelled: "ক্যানসেল",
  Returned: "রিটার্ন",
};
const ALL_STATUS: OrderStatus[] = ["Pending", "Packed", "Shipped", "Delivered", "Cancelled", "Returned"];

const dayKeyOf = (ts?: number) => {
  const d = ts ? new Date(ts) : new Date(0);
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
};

function PImg({ pid, size = 40 }: { pid: string; size?: number }) {
  const { db } = useShop();
  const p = db.products.find((x) => x.id === pid);
  return <ProductImg src={p?.img} size={size} />;
}

/* ---------------- Quick reply (Messenger 10-sec) ---------------- */
function QuickReply() {
  const { db } = useShop();
  const [q, setQ] = useState("");
  const hits = useMemo(() => {
    const query = q.trim().toLowerCase();
    if (query.length < 2) return [];
    const words = query.split(/\s+/);
    return (db.products || [])
      .filter(Boolean)
      .filter(isActive)
      .map((p) => {
        const hay = (
          p.name +
          " " +
          p.code +
          " " +
          p.cat +
          " " +
          p.variants.map((v) => v.size + " " + v.color).join(" ")
        ).toLowerCase();
        const score = words.filter((w) => w.length > 1 && hay.includes(w)).length;
        return { p, score };
      })
      .filter((x) => x.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 3);
  }, [db.products, q]);

  const reply = (p: Product) => {
    // customer-ke kokhono qty sankha dibo na — sudhu ache/nai + kon size
    const lines = (p.variants || []).map(
      (v) => `• ${(v.size + " " + (v.color || "")).trim()}: ${v.qty > 0 ? "✅ আছে" : "❌ শেষ"}`.trim()
    );
    const avail = (p.variants || []).some((v) => v.qty > 0);
    return `${avail ? `Ji apu, ${p.name} ✅ available ache` : `Sorry apu, ${p.name} ekhon stock out ❌`}\n${lines.join(
      "\n"
    )}\nদাম: ৳${p.sell}\nOrder korte apnar nam, address + phone number din 📩`;
  };

  const copy = async (t: string) => {
    try {
      await navigator.clipboard.writeText(t);
      alert("✅ কপি হয়েছে! Messenger এ পেস্ট করুন");
    } catch {
      prompt("কপি করুন:", t);
    }
  };

  return (
    <Card className="mb-3">
      <h3 className="font-bold">💬 Messenger Quick Reply</h3>
      <p className="text-xs text-gray-500">Customer ja jiggesh kore likhun, reply copy kore paste korun.</p>
      <input
        className={inputCls}
        placeholder="যেমন: ফ্রক গোলাপি..."
        value={q}
        onChange={(e) => setQ(e.target.value)}
      />
      {hits.map(({ p }) => (
        <div key={p.id} className="mt-2 rounded-[10px] bg-pink-50 p-2 text-sm">
          <b>{p.name}</b> ({p.code}) — মোট {totalQty(p)} pcs
          <br />
          <Btn small color="green" className="mt-1" onClick={() => copy(reply(p))}>
            📋 রিপ্লাই কপি
          </Btn>
        </div>
      ))}
    </Card>
  );
}

/* ---------------- Order modal (create + edit) ---------------- */
interface DraftItem extends OrderItem {}

// phone normalize (local history match): +880/space soho jai hok, 11-digit
function normPh(p: string): string {
  try {
    const d = toEnDigits(p || "").replace(/[^0-9]/g, "");
    if (d.length > 11 && d.startsWith("880")) return "0" + d.slice(3);
    if (d.length > 11) return d.slice(-11);
    return d;
  } catch {
    return "";
  }
}

// Added item-er unit price inline edit (khali/revert-safe)
function ItemPriceInput({ value, onCommit }: { value: number; onCommit: (n: number) => void }) {
  const [txt, setTxt] = useState(String(value));
  return (
    <input
      type="text"
      inputMode="numeric"
      pattern="[0-9]*"
      title="দাম বদলান"
      className="w-[84px] flex-none rounded-lg border border-pink-200 p-1 text-center"
      value={txt}
      onChange={(e) => setTxt(e.target.value.replace(/[^0-9]/g, "").slice(0, 6))}
      onBlur={() => {
        const n = parseInt(txt) || 0;
        if (n > 0) onCommit(n);
        else setTxt(String(value));
      }}
    />
  );
}

// খসড়া: create incomplete thakle (back/modal-close/reload) sob fire asbe
const DRAFT_KEY = "order_draft_v1";
const CUSTOM_PID = "__custom__";
interface DraftState {
  ts: number;
  name: string;
  phone: string;
  addr: string;
  pay: string;
  stead: string;
  note: string;
  zone: Zone;
  zoneTouched: boolean;
  items: DraftItem[];
  cod: string;
  codManual: boolean;
  autoSend: boolean;
  pid: string;
  vid: string;
  qty: string;
}
function loadDraft(): DraftState | null {
  try {
    const raw = localStorage.getItem(DRAFT_KEY);
    if (!raw) return null;
    const d = JSON.parse(raw) as Partial<DraftState>;
    if (!d || typeof d !== "object") return null;
    if (Date.now() - (+d.ts! || 0) > 7 * 864e5) return null; // 7 diner purano khosra bad
    if (!Array.isArray(d.items)) d.items = [];
    return d as DraftState;
  } catch {
    return null;
  }
}

function OrderModal({ editing, onClose }: { editing: Order | null; onClose: () => void }) {
  const { db, mutateAndSync, notify } = useShop();
  // notun order hole ager khosra (thakle) firiye ano
  const [draft] = useState<DraftState | null>(() => (!editing ? loadDraft() : null));
  const [restored] = useState(
    () =>
      !!draft &&
      !!(draft.name || draft.phone || draft.addr || draft.note || draft.stead || draft.cod || (draft.items || []).length)
  );
  const [name, setName] = useState(editing?.customer || draft?.name || "");
  const [phone, setPhone] = useState(editing?.phone || draft?.phone || "");
  const [addr, setAddr] = useState(editing?.address || draft?.addr || "");
  const [pay, setPay] = useState(
    editing?.payment ||
      (["COD", "bKash", "Nagad", "Rocket", "Bank", "Advance+DUE"].includes(draft?.pay || "") ? draft!.pay : "COD")
  );
  const [stead, setStead] = useState(editing?.steadfastId || draft?.stead || "");
  const [note, setNote] = useState(editing?.note || draft?.note || "");
  const [zone, setZone] = useState<Zone>(
    (editing?.zone as Zone) || (["inside", "sub", "outside"].includes(draft?.zone || "") ? (draft!.zone as Zone) : "outside")
  );
  const [zoneTouched, setZoneTouched] = useState(!!editing || !!draft?.zoneTouched);
  const [items, setItems] = useState<DraftItem[]>(() => {
    if (editing) return JSON.parse(JSON.stringify(editing.items || []));
    // muche-jawa product-er item bad dao, bakita firao
    return (draft?.items || []).filter(
      (t) => !!t && (t.productId === CUSTOM_PID || db.products.some((p) => p.id === t.productId))
    );
  });
  const [cod, setCod] = useState(editing ? String(codOf(editing)) : draft?.cod || "");
  const [codManual, setCodManual] = useState(!!editing || !!draft?.codManual);
  const [autoSend, setAutoSend] = useState(editing ? false : draft ? !!draft.autoSend : true);
  const [busy, setBusy] = useState(false);
  const activeProducts = useMemo(() => (db.products || []).filter(isActive), [db.products]);
  const [pid, setPid] = useState(() => {
    if (draft?.pid === CUSTOM_PID) return CUSTOM_PID;
    if (draft?.pid && db.products.some((p) => p.id === draft.pid)) return draft.pid;
    return db.products.find(isActive)?.id || db.products[0]?.id || "";
  });
  const [vid, setVid] = useState(draft?.vid || "");
  const [qty, setQty] = useState(draft?.qty || "1");
  // স্টকের বাইরের মাল (অন্যান্য): নাম+কেনা+বিক্রি দিলেই profit ধরে
  const [cname, setCname] = useState("");
  const [cbuy, setCbuy] = useState("");
  const [csell, setCsell] = useState("");
  // chobi-soho picker (native select-e chobi dekhano jay na)
  const [pOpen, setPOpen] = useState(false);
  const [pSearch, setPSearch] = useState("");
  const pickList = useMemo(() => {
    const s = pSearch.trim().toLowerCase();
    return activeProducts.filter((p) => !s || (p.name + " " + p.code).toLowerCase().includes(s));
  }, [activeProducts, pSearch]);

  const prod = db.products.find((p) => p.id === pid);
  const ship = { ...DEFAULT_SHIP, ...(db.settings?.ship || {}) };
  const total = items.reduce((a, x) => a + x.qty * x.price, 0);
  const fee = ship[zone]?.fee || 0;
  // COD: khali thakle auto = total+fee. Negative / ulta-palta likhle auto-tei porbe (screenshot er "-9" bug fix).
  // type="text" + inputMode numeric use kora hoyeche jate mobile spinner (up/down arrow) na ase — legacy-r moto.
  const parsedCod = parseInt((cod || "").replace(/[^0-9]/g, ""), 10);
  const codVal = cod.trim() === "" || !(parsedCod > 0) ? total + fee : parsedCod;
  // Legacy parity: item/zone বদলালে COD box-e auto টাকা ভরে থাকবে (user না ছুঁলে)
  useEffect(() => {
    if (!codManual && items.length > 0) setCod(String(total + fee));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [total, fee, items.length, codManual]);

  /* ---------- Fraud check (v2: crash-proof) ----------
     Box nije alada ErrorBoundary-te + render-e sudhu sanitized snapshot use hoy. */
  const phoneOk = /^01\d{9}$/.test(phone.trim());
  const localFraud = useMemo(() => {
    try {
      if (!phoneOk) return null;
      const target = normPh(phone);
      const prev = (db.orders || []).filter(
        (o) => o && normPh(o.phone) === target && (!editing || o.id !== editing.id)
      );
      const totalP = prev.length;
      const delivered = prev.filter((o) => o.status === "Delivered").length;
      const bad = prev.filter((o) => o.status === "Cancelled" || o.status === "Returned").length;
      return { total: totalP, delivered, bad, pending: totalP - delivered - bad };
    } catch {
      return null;
    }
  }, [db.orders, phone, phoneOk, editing]);
  const [courierFraud, setCourierFraud] = useState<unknown>(null);
  const [fraudRetry, setFraudRetry] = useState(0);
  useEffect(() => {
    if (!phoneOk) {
      setCourierFraud(null);
      return;
    }
    let dead = false;
    setCourierFraud({ loading: true });
    const t = setTimeout(async () => {
      try {
        const rep = typeof fraudCheck === "function" ? await fraudCheck(phone.trim()) : null;
        if (!dead) setCourierFraud(rep ? { loading: false, report: rep } : { loading: false, error: "courier history পাওয়া যায়নি" });
      } catch {
        if (!dead) setCourierFraud({ loading: false, error: "courier history পাওয়া যায়নি" });
      }
    }, 700);
    return () => {
      dead = true;
      clearTimeout(t);
    };
  }, [phone, phoneOk, fraudRetry]);
  // sanitized snapshot — state-e ja-i thakuk, render crash hobe na
  const cfBox = (courierFraud && typeof courierFraud === "object" ? courierFraud : null) as {
    loading?: boolean;
    report?: FraudReport;
    error?: string;
  } | null;
  const cfRep: FraudReport | null =
    cfBox && cfBox.report && typeof cfBox.report === "object" ? cfBox.report : null;
  const cfLoading = !!cfBox && cfBox.loading === true;
  const cfError =
    !cfLoading && cfBox && typeof cfBox.error === "string" ? (cfBox.error as string) : "";
  const fraudRisk = (): "high" | "mid" | "low" | "new" => {
    try {
      const lb = localFraud?.bad || 0;
      if (lb >= 2) return "high";
      const cr = cfRep;
      if ((cr?.reports?.length || 0) > 0) return "high";
      if (
        cr?.couriers?.some(
          (c) => /fraud|bad|block|risk/i.test(c.rating || "") && !/low/i.test(c.rating || "")
        )
      )
        return "high";
      if (cr && cr.total >= 3 && cr.rate < 40) return "high";
      if (lb === 1) return "mid";
      if (cr && cr.total >= 3 && cr.rate < 70) return "mid";
      if ((localFraud?.total || 0) === 0 && (!cr || cr.total === 0)) return "new";
      return "low";
    } catch {
      return "low";
    }
  };

  // খসড়া auto-save: type korlei jome (back/modal-close/reload safe). Edit-e na.
  useEffect(() => {
    if (editing) return;
    try {
      const has =
        name.trim() || phone.trim() || addr.trim() || note.trim() || stead.trim() || cod.trim() || items.length > 0;
      if (!has) {
        localStorage.removeItem(DRAFT_KEY);
        return;
      }
      localStorage.setItem(
        DRAFT_KEY,
        JSON.stringify({ ts: Date.now(), name, phone, addr, pay, stead, note, zone, zoneTouched, items, cod, codManual, autoSend, pid, vid, qty })
      );
    } catch {}
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editing, name, phone, addr, pay, stead, note, zone, zoneTouched, items, cod, codManual, autoSend, pid, vid, qty]);

  const addItem = () => {
    const n = parseInt(qty) || 1;
    // স্টকের বাইরের মাল — stock check নাই, কেনা+বিক্রি দিলেই profit ধরবে (নাম না দিলেও চলবে)
    if (pid === CUSTOM_PID) {
      const sp = parseInt(csell) || 0;
      if (!(sp > 0)) {
        alert("বিক্রি দাম দিন");
        return;
      }
      setItems((rs) => [
        ...rs,
        {
          productId: CUSTOM_PID,
          variantId: `c${Date.now().toString(36)}`,
          productName: cname.trim().slice(0, 60) || "বাইরের মাল",
          variantLabel: "বাইরে",
          qty: n,
          price: sp,
          buy: parseInt(cbuy) || 0,
        },
      ]);
      setCname("");
      setCbuy("");
      setCsell("");
      return;
    }
    const p = db.products.find((x) => x.id === pid);
    const v = p?.variants.find((x) => x.id === (vid || p?.variants[0]?.id || ""));
    if (!p || !v) {
      alert("Dress select korun");
      return;
    }
    if (!isActive(p)) {
      alert("এই ডিজাইন বন্ধ আছে — স্টক ট্যাবে চালু করুন");
      return;
    }
    if (v.qty < n) {
      alert(`স্টকে মাত্র ${v.qty} pcs আছে (${v.size} ${v.color})!`);
      return;
    }
    setItems((rs) => [
      ...rs,
      {
        productId: p.id,
        variantId: v.id,
        productName: p.name,
        variantLabel: `${v.size} ${v.color || ""}`.trim(),
        qty: n,
        price: p.sell,
        buy: p.buy || 0,
      },
    ]);
  };

  const removeItem = (i: number) => setItems((rs) => rs.filter((_, j) => j !== i));

  const clearForm = () => {
    if (!confirm("ফর্ম খালি করবেন? (খসড়াও মুছে যাবে)")) return;
    setName("");
    setPhone("");
    setAddr("");
    setPay("COD");
    setStead("");
    setNote("");
    setZone("outside");
    setZoneTouched(false);
    setItems([]);
    setCod("");
    setCodManual(false);
    setAutoSend(true);
    setPid(db.products.find(isActive)?.id || db.products[0]?.id || "");
    setVid("");
    setQty("1");
    setCname("");
    setCbuy("");
    setCsell("");
    try {
      localStorage.removeItem(DRAFT_KEY);
    } catch {}
  };

  const onAddr = (v: string) => {
    setAddr(v);
    if (!zoneTouched) setZone(guessZone(v));
  };

  const save = async () => {
    if (busy) return;
    if (!name.trim() || !phone.trim() || !addr.trim()) {
      alert("নাম, ফোন, ঠিকানা দিন");
      return;
    }
    if (!/^01\d{9}$/.test(phone.trim())) {
      alert("⚠️ ফোন ভুল! 11 digit দিন (01XXXXXXXXX) — নাহলে Steadfast parcel যাবে না।");
      return;
    }
    if (!items.length) {
      alert("অন্তত ১টা ড্রেস যোগ করুন");
      return;
    }
    if (!(codVal > 0)) {
      alert("⚠️ COD ৳ ঠিক করুন (মোট + ডেলিভারি)। খালি রাখলে auto হিসাব হবে।");
      return;
    }
    // Fraud HIGH hole confirm chara save hobe na (notun order-e)
    if (!editing) {
      try {
        if (fraudRisk() === "high") {
          const lf = localFraud;
          const cr = cfRep;
          const ratings = (cr?.couriers || [])
            .filter((c) => (c.rating || "").trim() !== "")
            .map((c) => `${c.name}: ${c.rating}`)
            .join(" • ");
          const repTitles = (cr?.reports || []).map((x) => x.title).join(" • ");
          if (
            !confirm(
              `⚠️ FRAUD RISK HIGH!\n\n🏠 নিজের দোকানে: ${lf?.total || 0}টা order — ❌ ${lf?.bad || 0} ক্যানসেল/রিটার্ন` +
                (cr ? `\n🚚 Courier history: ${cr.total}টা — ✅ ${cr.delivered} • ❌ ${cr.cancelled} (${cr.rate}%)` : "") +
                (ratings ? `\n📝 Merchant report: ${ratings}` : "") +
                (repTitles ? `\n🚨 Fraud report: ${repTitles}` : "") +
                `\n\nAdvance ছাড়া পাঠাবেন না! তাও সেভ করবেন?`
            )
          )
            return;
        }
      } catch {}
    }
    setBusy(true);
    try {
      if (editing) {
        // restore old, validate, deduct new
        const orig: OrderItem[] = JSON.parse(JSON.stringify(editing.items || []));
        let ok = true;
        let msg = "";
        for (const t of items) {
          if (t.productId === CUSTOM_PID) continue; // বাইরের মাল — stock check নাই
          const p = db.products.find((x) => x.id === t.productId);
          const v = p?.variants.find((x) => x.id === t.variantId);
          const back = orig
            .filter((o) => o.productId === t.productId && o.variantId === t.variantId)
            .reduce((a, o) => a + o.qty, 0);
          if (!v || v.qty + back < t.qty) {
            ok = false;
            msg = `স্টক শেষ: ${t.productName} (${t.variantLabel})`;
            break;
          }
        }
        if (!ok) {
          alert(msg);
          setBusy(false);
          return;
        }
        const z = zone;
        const nt = note.trim();
          // Steadfast parcel-e ki ki bodlalo — CID thakle dashboard theke bodlate hobe
        const changed: string[] = [];
        if (name.trim() !== editing.customer) changed.push("নাম");
        if (phone.trim() !== editing.phone) changed.push("ফোন");
        if (addr.trim() !== editing.address) changed.push("ঠিকানা");
        if (pay !== editing.payment) changed.push("পেমেন্ট");
        if (note !== (editing.note || "")) changed.push("নোট");
        if (codVal !== codOf(editing)) changed.push(`COD ৳${codOf(editing)}→৳${codVal}`);
        if (z !== (editing.zone || "outside")) changed.push("জোন");
        if (
          JSON.stringify(items.map((t) => [t.productId, t.variantId, t.qty])) !==
          JSON.stringify((editing.items || []).map((t) => [t.productId, t.variantId, t.qty]))
        )
          changed.push("আইটেম/মাল");
        await mutateAndSync((d) => {
          const o = d.orders.find((x) => x.id === editing.id);
          if (!o) return;
          restoreInto(d, orig);
          // deduct new
          for (const t of items) {
            const p = d.products.find((x) => x.id === t.productId);
            const v = p?.variants.find((x) => x.id === t.variantId);
            if (v) v.qty -= t.qty;
          }
          o.customer = name.trim();
          o.phone = phone.trim();
          o.address = addr.trim();
          o.payment = pay;
          o.note = note;
          o.steadfastId = stead.trim();
          o.items = JSON.parse(JSON.stringify(items));
          o.total = total;
          o.cod = codVal;
          o.zone = z;
          o.dcost = ship[z].cost;
          o.dcharge = ship[z].fee;
          d.moves.unshift({
            id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
            date: new Date().toLocaleString("bn-BD"),
            text: `✏️ অর্ডার এডিট ${o.id}: ${name.trim()} — মোট ৳${total}, COD ৳${codVal}`,
          });
        });
        onClose();
        const cidAfter = (editing.steadfastId || stead.trim()).trim();
        if (cidAfter && changed.length) {
          if (
            confirm(
              `✅ Local update হয়েছে!\n\n⚠️ Steadfast parcel (CID: ${cidAfter}) AUTO-বদলাবে NA — Steadfast-এ এডিট করা যায় না।\nবদলালেন: ${changed.join(", ")}\n\nDashboard খুলবো? (okhane CID search → edit করুন)`
            )
          ) {
            try {
              window.open(`https://steadfast.com.bd/t/${editing.trackingCode || cidAfter}`, "_blank");
            } catch {}
          }
        } else {
          alert(
            stead.trim()
              ? `✅ আপডেট হয়েছে!\n⚠️ Steadfast parcel (CID: ${stead.trim()}) dashboard থেকে বদলে নিন।`
              : `✅ অর্ডার ${editing.id} আপডেট হয়েছে!`
          );
        }
      } else {
        const id = "OD-" + Date.now().toString().slice(-6);
        const z = zone;
        const nt = note.trim();
        const order: Order = {
          id,
          ts: Date.now(),
          date: new Date().toLocaleString("bn-BD"),
          customer: name.trim(),
          phone: phone.trim(),
          address: addr.trim(),
          items: JSON.parse(JSON.stringify(items)),
          total,
          cod: codVal,
          zone: z,
          dcost: ship[z].cost,
          dcharge: ship[z].fee,
          steadfastId: stead.trim(),
          status: "Pending",
          statusTs: Date.now(),
          payment: pay,
          note,
        };
        void nt;
        await mutateAndSync((d) => {
          for (const t of items) {
            const p = d.products.find((x) => x.id === t.productId);
            const v = p?.variants.find((x) => x.id === t.variantId);
            if (v) v.qty -= t.qty;
          }
          d.orders.unshift(order);
          d.moves.unshift({
            id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
            date: new Date().toLocaleString("bn-BD"),
            text: `🧾 অর্ডার ${id}: ${name.trim()} — ${items.length} আইটেম, ৳${total}`,
          });
        });
        try {
          localStorage.removeItem(DRAFT_KEY); // order complete — khosra ar lagbe na
        } catch {}
        onClose();
        if (autoSend && !stead.trim()) {
          const r = await createParcel({ ...order, note });
          if (r) {
            await mutateAndSync((d) => {
              const o = d.orders.find((x) => x.id === id);
              if (!o) return;
              o.steadfastId = r.cid;
              o.trackingCode = r.tracking;
              o.status = "Shipped";
              o.liveStatus = r.status;
              o.liveUpdate = new Date().toLocaleString("bn-BD");
              d.moves.unshift({
                id: `${Date.now().toString(36)}x`,
                date: new Date().toLocaleString("bn-BD"),
                text: `📦 Auto parcel ${id} → CID ${r.cid}`,
              });
            });
            notify("📦 Parcel তৈরি ✅", `${id} → Steadfast CID ${r.cid}`);
            alert(`✅ অর্ডার ${id} সেভ + parcel পাঠানো! (CID: ${r.cid})`);
          } else {
            const why = steadLastError();
            notify("⚠️ Parcel যায়নি", `${id} — সবুজ বাটনে পাঠান`);
            alert(
              `✅ অর্ডার ${id} সেভ!\n⚠️ Parcel auto যায়নি — সবুজ বাটনে পাঠান।\n\nকারণ: ${why || "Steadfast key/balance/phone চেক করুন"}\n👉 সেটআপ → Steadfast সংযোগ / 💰 ব্যালেন্স চাপুন।`
            );
          }
        } else {
          alert(`✅ অর্ডার ${id} সেভ! স্টক কমে গেছে।`);
        }
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-30 flex items-end justify-center bg-black/50 sm:items-center">
      <div className="max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-t-[18px] bg-white p-4 pb-8">
        <div className="mb-2 flex items-center justify-between">
          <h2 className="text-lg font-extrabold">{editing ? `✏️ অর্ডার এডিট: ${editing.id}` : "🧾 নতুন অর্ডার (Facebook)"}</h2>
          <button onClick={onClose} className="flex h-8 w-8 items-center justify-center rounded-full bg-gray-100">
            ✕
          </button>
        </div>
        {editing?.steadfastId && (
          <p className="mb-2 rounded-lg bg-yellow-50 p-2 text-xs text-yellow-800">
            ⚠️ Parcel পাঠানো হয়ে গেছে (CID: {editing.steadfastId}) — এখানে বদলালে Steadfast dashboard থেকেও বদলে নিন।
          </p>
        )}
        {!editing && (
          <div className="mb-2 flex items-center justify-between gap-2">
            {restored ? (
              <small className="font-bold text-green-700">💾 আগের খসড়া ফিরিয়ে আনা হয়েছে</small>
            ) : (
              <span />
            )}
            <button className="text-xs text-gray-400 underline" onClick={clearForm}>
              ↺ ফর্ম খালি করুন
            </button>
          </div>
        )}
        <input
          className={inputCls}
          placeholder="কাস্টমার নাম * (full text paste করলেও নাম নিবে)"
          value={name}
          onChange={(e) => setName(e.target.value)}
          onPaste={(e) => {
            const t = e.clipboardData.getData("text");
            if (t && (t.includes("\n") || t.length > 30)) {
              e.preventDefault();
              const p = parseCustomerBlock(t);
              if (p.name) setName(p.name);
              if (p.phone) setPhone(p.phone);
              if (p.address) onAddr(p.address);
            }
          }}
        />
        <div className="flex gap-2">
          <div className="flex w-full gap-1">
            <input
              className={inputCls}
              placeholder="ফোন * 01XXXXXXXXX (বাংলা সংখ্যাও চলবে)"
              value={phone}
              onChange={(e) => setPhone(toEnDigits(e.target.value).replace(/[^0-9]/g, "").slice(0, 11))}
              onPaste={(e) => {
                const t = e.clipboardData.getData("text");
                if (t && (t.includes("\n") || toEnDigits(t).replace(/[^0-9]/g, "").length > 11)) {
                  e.preventDefault();
                  const p = parseCustomerBlock(t);
                  if (p.phone) setPhone(p.phone);
                  if (p.name) setName(p.name);
                  if (p.address) onAddr(p.address);
                }
              }}
            />
            {phone.trim() !== "" && (
              <button
                className="my-1.5 flex-none rounded-[10px] bg-gray-200 px-3 text-lg active:scale-95"
                title="ফোন কপি (Steadfast fraud check এর জন্য)"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(phone.trim());
                    alert("✅ ফোন কপি হয়েছে!");
                  } catch {
                    prompt("কপি করুন:", phone.trim());
                  }
                }}
              >
                📋
              </button>
            )}
          </div>
          <select className={inputCls} value={pay} onChange={(e) => setPay(e.target.value)}>
            {["COD", "bKash", "Nagad", "Rocket", "Bank", "Advance+DUE"].map((p) => (
              <option key={p}>{p}</option>
            ))}
          </select>
        </div>
        {phone.trim() !== "" && (
          <ErrorBoundary label="Fraud check">
            <div
              className={`my-1 rounded-xl border-2 p-2 text-[13px] ${
                !phoneOk
                  ? "border-gray-200 bg-gray-50"
                  : fraudRisk() === "high"
                    ? "border-red-500 bg-red-50"
                    : fraudRisk() === "mid"
                      ? "border-yellow-400 bg-yellow-50"
                      : "border-green-300 bg-green-50"
              }`}
            >
              <b>🛡️ Fraud check: {phone.trim()}</b>
              {!phoneOk ? (
                <div className="text-xs text-gray-500">11 digit পুরো লিখলেই রিপোর্ট আসবে</div>
              ) : (
                <>
                  <div className="mt-1 text-xs">
                    🏠 নিজের দোকানে: <b>{localFraud?.total || 0}টা</b>
                    {(localFraud?.total || 0) > 0 ? (
                      <>
                        {" "}— ✅ {localFraud?.delivered} ডেলিভারড • ❌ {localFraud?.bad} ক্যানসেল/রিটার্ন
                        {(localFraud?.pending || 0) > 0 ? <> • ⏳ {localFraud?.pending} পেন্ডিং</> : null}
                      </>
                    ) : (
                      " — নতুন কাস্টমার"
                    )}
                  </div>
                  <div className="mt-1 text-xs">
                    🚚 Courier history:{" "}
                    {cfLoading ? (
                      "⏳ চেক হচ্ছে..."
                    ) : cfRep && cfRep.total > 0 ? (
                      <>
                        <b>{cfRep.total}টা</b> — ✅ {cfRep.delivered} • ❌ {cfRep.cancelled} ({cfRep.rate}%)
                      </>
                    ) : cfRep ? (
                      "কোনো রেকর্ড নাই (নতুন হতে পারে)"
                    ) : (
                      <>
                        {cfError || "পাওয়া যায়নি"}{" "}
                        <button
                          className="font-bold text-blue-700 underline"
                          onClick={() => setFraudRetry((n) => n + 1)}
                        >
                          আবার চেক
                        </button>
                      </>
                    )}
                  </div>
                  {(cfRep?.couriers?.length || 0) > 0 && (
                    <div className="mt-1 space-y-0.5 text-xs">
                      {(cfRep?.couriers || []).map((c, i) => {
                        const bad =
                          /fraud|bad|block|risk/i.test(c.rating || "") && !/low/i.test(c.rating || "");
                        return (
                          <div key={i} className={bad ? "font-bold text-red-700" : "text-gray-600"}>
                            • {c.name}: {c.orders}টা (✅{c.delivered} ❌{c.cancelled}
                            {c.rate ? ` ${c.rate}%` : ""}){c.rating ? ` — ${c.rating}` : ""}
                            {bad ? " ⚠️" : ""}
                          </div>
                        );
                      })}
                    </div>
                  )}
                  {cfRep?.source ? (
                    <div className="mt-1 text-[11px] text-gray-400">
                      via{" "}
                      {cfRep.source === "steadfast"
                        ? "Steadfast dashboard"
                        : cfRep.source === "fraudbd"
                          ? "courier record (paid)"
                          : "free courier record"}
                      {cfRep.portalNote ? ` • portal: ${cfRep.portalNote}` : ""}
                    </div>
                  ) : null}
                  {(cfRep?.reports?.length || 0) > 0 && (
                    <div className="mt-1 rounded-lg border border-red-300 bg-white p-1.5 text-xs">
                      <b className="text-red-700">📝 Merchant fraud report:</b>
                      {(cfRep?.reports || []).map((x, i) => (
                        <div key={i} className="text-red-700">
                          • <b>{x.title}</b>
                          {x.detail ? <small className="text-gray-600"> — {x.detail}</small> : null}
                        </div>
                      ))}
                    </div>
                  )}
                  <div className="mt-1 text-sm font-extrabold">
                    {fraudRisk() === "high" ? (
                      <span className="text-red-700">🔴 HIGH RISK — Advance ছাড়া পাঠাবেন না!</span>
                    ) : fraudRisk() === "mid" ? (
                      <span className="text-yellow-700">🟡 মাঝারি risk — ফোনে confirm করে নিন</span>
                    ) : fraudRisk() === "new" ? (
                      <span className="text-gray-600">⚪ নতুন নম্বর — সাবধানে পাঠান</span>
                    ) : (
                      <span className="text-green-700">🟢 ঠিক আছে</span>
                    )}
                  </div>
                </>
              )}
            </div>
          </ErrorBoundary>
        )}
        <textarea
          className={inputCls}
          rows={2}
          placeholder="ঠিকানা * (full text paste করলে নাম+ফোন বাদ যাবে)"
          value={addr}
          onChange={(e) => onAddr(e.target.value)}
          onPaste={(e) => {
            const t = e.clipboardData.getData("text");
            if (t && (t.includes("\n") || t.length > 60)) {
              e.preventDefault();
              const p = parseCustomerBlock(t);
              if (p.address) onAddr(p.address);
              else onAddr(t.trim().slice(0, 250));
              if (p.phone && !phone.trim()) setPhone(p.phone);
              // block paste hole (multi-line) name-o boshao; single word hole na
              if (p.multi && p.name && !name.trim()) setName(p.name);
            }
          }}
        />
        <div className="flex gap-2">
          <select
            className={inputCls}
            value={zone}
            onChange={(e) => {
              setZone(e.target.value as Zone);
              setZoneTouched(true);
            }}
          >
            <option value="inside">ঢাকার ভেতর</option>
            <option value="sub">সাব-ঢাকা</option>
            <option value="outside">ঢাকার বাইরে</option>
          </select>
          <div className="flex-1 self-center text-xs text-gray-400">
            ডেলিভারি ফি ৳{fee} (কাস্টমার) • খরচ ৳{ship[zone]?.cost || 0}
          </div>
        </div>
        <input
          className={inputCls}
          placeholder="Steadfast Consignment ID (পরে বসালেও হবে)"
          value={stead}
          onChange={(e) => setStead(e.target.value)}
        />
        <div className="rounded-xl bg-pink-50 p-2">
          <h3 className="text-sm font-bold">কোন ড্রেস নিল?</h3>
          <button
            type="button"
            className={`${inputCls} flex items-center gap-2 text-left`}
            onClick={() => {
              setPSearch("");
              setPOpen(true);
            }}
          >
            {pid === CUSTOM_PID ? (
              <span className="font-bold">➕ অন্যান্য (স্টকে নাই)</span>
            ) : prod ? (
              <>
                <ProductImg src={prod.img} size={44} />
                <span className="min-w-0">
                  <b className="block truncate">{prod.name}</b>
                  <small className="text-gray-500">
                    মোট {(prod.variants || []).reduce((a, v) => a + (v.qty || 0), 0)} pcs • ৳{prod.sell} (বদলাতে চাপুন)
                  </small>
                </span>
              </>
            ) : (
              <span className="text-gray-400">ড্রেস বাছুন... (ছবি দেখে)</span>
            )}
          </button>
          {pOpen && (
            <div
              className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 sm:items-center"
              onClick={() => setPOpen(false)}
            >
              <div
                className="max-h-[85vh] w-full max-w-xl overflow-y-auto rounded-t-[18px] bg-white p-4 pb-8 sm:rounded-[18px]"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="mb-2 flex items-center justify-between">
                  <h2 className="text-lg font-extrabold">🧾 ড্রেস বাছুন</h2>
                  <button onClick={() => setPOpen(false)} className="flex h-8 w-8 items-center justify-center rounded-full bg-gray-100">
                    ✕
                  </button>
                </div>
                <input
                  className={inputCls}
                  placeholder="🔎 খুঁজুন: নাম / কোড..."
                  value={pSearch}
                  onChange={(e) => setPSearch(e.target.value)}
                />
                <button
                  className="mt-1 w-full rounded-[10px] bg-yellow-50 p-2.5 text-left text-[15px] font-bold active:scale-[0.99]"
                  onClick={() => {
                    setPid(CUSTOM_PID);
                    setVid("");
                    setPOpen(false);
                  }}
                >
                  ➕ অন্যান্য (স্টকে নাই)
                </button>
                {pickList.map((p) => {
                  const t = (p.variants || []).reduce((a, v) => a + (v.qty || 0), 0);
                  return (
                    <button
                      key={p.id}
                      className={`mt-1.5 flex w-full items-center gap-2 rounded-[10px] p-2 text-left active:scale-[0.99] ${
                        p.id === pid ? "bg-pink-100 ring-2 ring-brand" : "bg-pink-50"
                      }`}
                      onClick={() => {
                        setPid(p.id);
                        setVid("");
                        setPOpen(false);
                      }}
                    >
                      <ProductImg src={p.img} size={52} />
                      <span className="min-w-0 flex-1">
                        <b className="block truncate">{p.name}</b>
                        <small className="text-gray-500">
                          {p.code} • মোট {t} pcs • ৳{p.sell} {t <= (p.low || 0) ? "⚠️" : ""}
                        </small>
                      </span>
                      {p.id === pid && <span>✅</span>}
                    </button>
                  );
                })}
                {pickList.length === 0 && <p className="py-4 text-center text-sm text-gray-400">কিছু পাওয়া যায়নি</p>}
                {activeProducts.length === 0 && (
                  <small className="text-red-600">সব ডিজাইন বন্ধ আছে — স্টক ট্যাবে চালু করুন।</small>
                )}
              </div>
            </div>
          )}
          {pid === CUSTOM_PID ? (
            <div className="rounded-[10px] bg-yellow-50 p-2">
              <small className="text-xs font-bold">✍️ বাইরের মালের নাম + দাম (profit auto ধরবে)</small>
              <input
                className={inputCls}
                placeholder="প্রোডাক্টের নাম (না দিলে ‘বাইরের মাল’)"
                value={cname}
                onChange={(e) => setCname(e.target.value)}
              />
              <div className="flex gap-2">
                <input
                  className={inputCls}
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  placeholder="কেনা দাম ৳"
                  value={cbuy}
                  onChange={(e) => setCbuy(e.target.value.replace(/[^0-9]/g, ""))}
                />
                <input
                  className={inputCls}
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  placeholder="বিক্রি দাম ৳ *"
                  value={csell}
                  onChange={(e) => setCsell(e.target.value.replace(/[^0-9]/g, ""))}
                />
              </div>
            </div>
          ) : (
            <>
              <select className={inputCls} value={vid} onChange={(e) => setVid(e.target.value)}>
                {(prod?.variants || []).map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.size} {v.color} ({v.qty} pcs)
                  </option>
                ))}
              </select>
              {prod && (
                <div className="my-1 text-sm text-gray-500">
                  <b>{prod.name}</b> — মোট {(prod.variants || []).reduce((a, v) => a + (v.qty || 0), 0)} pcs • ৳{prod.sell}
                </div>
              )}
            </>
          )}
          <div className="flex gap-2">
            <input
              className={inputCls}
              type="text"
              inputMode="numeric"
              pattern="[0-9]*"
              placeholder="Qty (যেমন 2)"
              value={qty}
              onChange={(e) => setQty(e.target.value.replace(/[^0-9]/g, "").slice(0, 3))}
            />
            <Btn small color="blue" onClick={addItem}>
              + যোগ
            </Btn>
          </div>
          <div>
            {items.map((t, i) => {
              const ip = db.products.find((x) => x.id === t.productId);
              return (
                <div key={i} className="mt-1.5 flex items-center gap-1.5 rounded-[10px] bg-white p-2 text-[13px]">
                  <ProductImg src={ip?.img} size={40} />
                  <span className="min-w-0 flex-1">
                    {t.productName} [{t.variantLabel}] x {t.qty} = ৳
                  </span>
                  <ItemPriceInput
                    value={t.price}
                    onCommit={(n) => setItems((rs) => rs.map((x, j) => (j === i ? { ...x, price: n } : x)))}
                  />
                  <button onClick={() => removeItem(i)}>✕</button>
                </div>
              );
            })}
            {items.length === 0 && <small className="text-gray-400">এখনো কিছু যোগ হয়নি</small>}
          </div>
          <div className="mt-1 text-xs text-gray-500">
            Items: ৳{total} + ডেলিভারি ৳{fee}
          </div>
          <div className="mt-1">
            <small className="text-xs font-bold">💰 COD ৳ (customer দিবে — Steadfast এ যাবে)</small>
            <input
              className={inputCls}
              type="text"
              inputMode="numeric"
              pattern="[0-9]*"
              placeholder={`auto = ${total + fee} (খালি রাখলে auto)`}
              value={cod}
              onChange={(e) => {
                // sudhu digit rakhbo — minus/spinner bug jate COD -9 na hoy
                setCod(e.target.value.replace(/[^0-9]/g, ""));
                setCodManual(true);
              }}
            />
          </div>
        </div>
        <textarea
          className={inputCls}
          rows={1}
          placeholder={
            editing
              ? "নোট (Steadfast parcel dashboard থেকে বদলাতে হবে)"
              : "নোট (লিখলেই Steadfast এ যাবে, খালি রাখলে যাবে না)"
          }
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
        {!editing && (
          <label className="mt-1 block text-[13px]">
            <input
              type="checkbox"
              className="mr-1 h-4 w-4 align-middle"
              checked={autoSend}
              onChange={(e) => setAutoSend(e.target.checked)}
            />{" "}
            🚚 সেভ করলেই Steadfast এ auto পাঠান
          </label>
        )}
        <div className="mt-2">
          <Btn onClick={save}>{busy ? "⏳..." : editing ? "💾 আপডেট করুন" : "✅ অর্ডার সেভ (স্টক অটো কমবে)"}</Btn>
        </div>
      </div>
    </div>
  );
}

/* ---------------- Orders tab ---------------- */
export default function OrdersTab() {
  const { db, mutate, mutateAndSync, notify, ready, cloudMsg, pushNow } = useShop();
  const { role, shopId } = useAuth();
  const staff = role === "staff";
  const [q, setQ] = useState("");
  const [df, setDf] = useState<string>("today"); // default: aj
  const [customDate, setCustomDate] = useState("");
  const [retOnly, setRetOnly] = useState(false); // ↩️ ফেরত-বাকি view (date ignore)
  const [sel, setSel] = useState<Record<string, number[]>>({}); // orderId -> tick row index
  const [modal, setModal] = useState(false);
  const [editing, setEditing] = useState<Order | null>(null);

  // dokan-chara admin-er jonno "সংযোগ নেই" spinner dhoro na
  const syncing = !ready || cloudMsg.includes("⏳") || (cloudMsg.includes("সংযোগ নেই") && !!shopId);

  const todayK = dayKeyOf(Date.now());
  const yestK = dayKeyOf(Date.now() - 864e5);

  // Date rule: AAJ = cholti sales day-te banano order (status jai hok).
  // Gotokal = sesh-bondho din. Date kokhono status lukay na.
  const nowTs = Date.now();
  const openStart = db.salesDay?.start ?? 0;
  const lastClosed = (db.salesDays || [])[0] || null;
  const passDate = (o: Order) => {
    if (df === "all") return true;
    const t = o.ts || 0;
    if (!t) return false;
    if (df === "today") {
      if (!openStart) return dayKeyOf(t) === todayK; // sales day ekhono kholeni
      return t >= openStart && t <= nowTs;
    }
    if (df === "yday") {
      if (lastClosed) return t >= lastClosed.start && t < lastClosed.end;
      return dayKeyOf(t) === yestK;
    }
    if (df === "custom" && customDate) {
      const [y, m, dd] = customDate.split("-").map(Number);
      if (!y || !m || !dd) return true;
      return dayKeyOf(t) === `${y}-${m - 1}-${dd}`;
    }
    return true;
  };
  const matchQ = (o: Order) => {
    if (!q.trim()) return true;
    const hay = ((o.customer || "") + (o.phone || "") + (o.id || "") + (o.steadfastId || "") + (o.trackingCode || "")).toLowerCase();
    return hay.includes(q.trim().toLowerCase());
  };

  // ফেরত-বাকি: cancel+incoming pending, ba partial flag (dismissed bad — user boleche ar asbe na)
  const isRetPending = (o: Order) =>
    !!o &&
    ((o.status === "Cancelled" && (o.incoming || []).length > 0) ||
      (!!o.partial && !o.partialDismissed && o.status !== "Cancelled" && o.status !== "Returned"));

  const list = (db.orders || []).filter((o) => {
    if (!o) return false;
    if (!matchQ(o)) return false;
    // ফেরত view: sob tarikher pending (date ignore) — khonja-khunji sesh
    if (retOnly) return isRetPending(o);
    if (!passDate(o)) return false;
    return true;
  });

  const retCount = useMemo(() => (db.orders || []).filter(isRetPending).length, [db.orders]);

  const dateCounts = useMemo(() => {
    let today = 0,
      yday = 0;
    for (const o of db.orders || []) {
      if (!o || !matchQ(o)) continue;
      const t = o.ts || 0;
      if (!t) continue;
      const inToday = openStart ? t >= openStart && t <= nowTs : dayKeyOf(t) === todayK;
      const inYday = lastClosed
        ? t >= lastClosed.start && t < lastClosed.end
        : dayKeyOf(t) === yestK;
      if (inToday) today++;
      else if (inYday) yday++;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
    return { today, yday };
  }, [db.orders, q, openStart, lastClosed]);

  const clearFilters = () => {
    setDf("all");
    setQ("");
    setCustomDate("");
    setRetOnly(false);
    setSel({});
  };
  const filtersOn = df !== "all" || q.trim() !== "" || retOnly;

  const openNew = () => {
    setEditing(null);
    setModal(true);
  };
  const openEdit = (o: Order) => {
    setEditing(o);
    setModal(true);
  };

  const setStatus = async (o: Order, st: Order["status"]) => {
    if (st === o.status) return;
    if (st === "Cancelled") {
      await mutateAndSync((d) => {
        const x = d.orders.find((y) => y.id === o.id);
        if (!x || x.status === "Cancelled" || x.status === "Returned") return;
        if (!x.steadfastId) {
          restoreInto(d, x.items);
          x.status = "Cancelled";
          x.statusTs = Date.now();
          d.moves.unshift({ id: `${Date.now()}c`, date: new Date().toLocaleString("bn-BD"), text: `↩️ ক্যানসেল ${x.id} — স্টক ফেরত` });
        } else {
          x.incoming = JSON.parse(JSON.stringify(x.items || []));
          x.status = "Cancelled";
          x.statusTs = Date.now();
          const n = (x.incoming || []).reduce((a, t) => a + t.qty, 0);
          d.moves.unshift({ id: `${Date.now()}c`, date: new Date().toLocaleString("bn-BD"), text: `↩️ ক্যানসেল ${x.id} — ফেরত আসছে (+${n})` });
          setTimeout(() => notify("⚠️ ক্যানসেল", `${x.id}: ${n} pcs ফেরত আসছে`), 0);
        }
      });
      return;
    }
    if (st === "Returned") {
      await receive(o.id);
      return;
    }
    await mutateAndSync((d) => {
      const x = d.orders.find((y) => y.id === o.id);
      if (x) {
        x.status = st;
        x.statusTs = Date.now();
      }
    });
  };

  const receive = async (id: string) => {
    await mutateAndSync((d) => {
      const o = d.orders.find((x) => x.id === id);
      if (!o) return;
      const inc = o.incoming || [];
      if (inc.length) {
        restoreInto(d, inc);
        const n = inc.reduce((a, t) => a + t.qty, 0);
        o.incoming = [];
        o.status = "Returned";
        o.statusTs = Date.now();
        d.moves.unshift({ id: `${Date.now()}r`, date: new Date().toLocaleString("bn-BD"), text: `📥 রিটার্ন হাতে পেলেন ${id} (+${n} pcs)` });
        setTimeout(() => notify("📥 রিটার্ন হাতে পেয়েছেন", `${id}: +${n} pcs stock এ`), 0);
      } else {
        // Cancelled theke asle stock already ferot eseche — abar restore korle DOUBLE hobe
        if (!o.steadfastId && o.status !== "Cancelled" && o.status !== "Returned") restoreInto(d, o.items);
        o.status = "Returned";
        o.statusTs = Date.now();
      }
    });
  };

  const toggleSel = (orderId: string, i: number) =>
    setSel((s) => {
      const cur = s[orderId] ?? [];
      return { ...s, [orderId]: cur.includes(i) ? cur.filter((x) => x !== i) : [...cur, i] };
    });

  /** Partial/manual receive: tick-dewa item SUDHU stock-e tole (double-add impossible).
   *  Cancel + sob tick = ager "Return পেয়েছি" er moto (incoming khali → Returned). */
  const receiveSelected = async (o: Order) => {
    const isCancel = o.status === "Cancelled";
    const pool = isCancel ? o.incoming || [] : o.items || [];
    const defAll = isCancel ? pool.map((_, i) => i) : [];
    const picks = ((sel[o.id] ?? defAll) as number[]).filter((i) => pool[i]);
    if (!picks.length) {
      alert("কোনো আইটেম টিক দিন");
      return;
    }
    const n = picks.reduce((a, i) => a + (+pool[i].qty || 0), 0);
    await mutateAndSync((d) => {
      const x = d.orders.find((y) => y.id === o.id);
      if (!x) return;
      const src = isCancel ? x.incoming || [] : x.items || [];
      const chosen = picks.filter((i) => src[i]).map((i) => src[i]);
      if (!chosen.length) return;
      restoreInto(d, chosen);
      if (isCancel) {
        x.incoming = src.filter((_, i) => !picks.includes(i));
        if (!x.incoming.length) {
          x.status = "Returned";
          x.statusTs = Date.now();
        }
      } else {
        const rb = [...(x.receivedBack || [])];
        for (const t of chosen) {
          const ex = rb.find((r) => r.variantId === t.variantId && r.productId === t.productId);
          if (ex) ex.qty += +t.qty || 0;
          else rb.push(JSON.parse(JSON.stringify(t)));
        }
        x.receivedBack = rb;
        const covered = (x.items || []).every((it) => {
          const got = rb
            .filter((r) => r.variantId === it.variantId && r.productId === it.productId)
            .reduce((a, r) => a + (+r.qty || 0), 0);
          return got >= (+it.qty || 0);
        });
        if (covered) {
          x.partial = false;
          x.partialDismissed = true; // sob tola sesh — ar flag tulbe na
        }
      }
      d.moves.unshift({
        id: `${Date.now()}r${Math.random().toString(36).slice(2, 6)}`,
        date: new Date().toLocaleString("bn-BD"),
        text: `📥 ফেরত পেলেন ${x.id} (+${n} pcs${isCancel ? "" : " partial"})`,
      });
    });
    setSel((s) => {
      const c = { ...s };
      delete c[o.id];
      return c;
    });
    notify("📥 ফেরত পেয়েছেন", `${o.id}: +${n} pcs stock এ`);
  };

  const dismissPartial = async (o: Order) => {
    if (!confirm("আর কিছু ফেরত আসবে না? (list থেকে স্থায়ীভাবে সরবে)")) return;
    await mutateAndSync((d) => {
      const x = d.orders.find((y) => y.id === o.id);
      if (x) {
        x.partial = false;
        x.partialDismissed = true; // auto-check ar tulbe na
      }
    });
  };

  const del = async (o: Order) => {
    const cid = (o.steadfastId || "").trim();
    if (
      !confirm(
        cid
          ? `🗑️ ${o.id} delete + stock ফেরত হবে।\n\n⚠️ Steadfast parcel (CID: ${cid}) auto-delete hobe NA — okhan thekeo delete/cancel korte hobe!`
          : "ডিলিট করলে স্টক ফেরত আসবে। Sure?"
      )
    )
      return;
    await mutateAndSync((d) => {
      const x = d.orders.find((y) => y.id === o.id);
      if (x && x.status !== "Cancelled" && x.status !== "Returned") {
        restoreInto(d, x.items);
        restoreInto(d, x.incoming || []);
      }
      d.orders = d.orders.filter((y) => y.id !== o.id);
    });
  };

  const setCod = (o: Order, v: string) => {
    const n = parseInt(String(v || "").replace(/[^0-9]/g, ""), 10);
    if (!(n > 0)) {
      alert("সঠিক টাকা দিন");
      return;
    }
    mutate((d) => {
      const x = d.orders.find((y) => y.id === o.id);
      if (x) x.cod = n;
    });
  };

  const setStead = (o: Order, v: string) => {
    mutate((d) => {
      const x = d.orders.find((y) => y.id === o.id);
      if (!x) return;
      x.steadfastId = v.trim();
      if (v.trim() && x.status === "Pending") {
        x.status = "Packed";
        x.statusTs = Date.now();
      }
    });
  };

  const track = async (o: Order) => {
    if (!o.steadfastId) {
      alert("আগে Consignment ID বসান");
      return;
    }
    const j = await steadApi(`/status_by_cid/${encodeURIComponent(o.steadfastId)}`, "GET");
    if (!j) {
      alert(`Track ব্যর্থ — key/balance চেক করুন\n\nকারণ: ${steadLastError() || "network"}`);
      return;
    }
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const d = (j as any).delivery_status || (j as any).status || "";
    mutate((dd) => {
      const x = dd.orders.find((y) => y.id === o.id);
      if (!x) return;
      x.liveStatus = String(d);
      x.liveUpdate = new Date().toLocaleString("bn-BD");
      x.statusTs = Date.now();
      const s = String(d).toLowerCase();
      if (s.includes("deliver") && !s.includes("partial")) {
        if (x.status !== "Delivered") x.status = "Delivered";
        x.partial = false; // full deliver confirm — partial flag ar dorkar nai
      }
      else if ((s.includes("cancel") || s.includes("return")) && x.status !== "Cancelled" && x.status !== "Returned") {
        if (x.steadfastId) x.incoming = JSON.parse(JSON.stringify(x.items || []));
        else restoreInto(dd, x.items);
        x.status = "Cancelled";
      } else if (s.includes("partial") && x.status !== "Cancelled" && x.status !== "Returned") {
        // dismissed thakle ar tulbo na (user boleche ar asbe na)
        if (!x.partial && !x.partialDismissed) {
          x.partial = true;
          dd.moves.unshift({ id: `${Date.now()}p`, date: new Date().toLocaleString("bn-BD"), text: `↩️ Partial ${x.id} (${d}) — ফেরত মাল টিক দিয়ে তুলুন` });
        }
      } else if (x.status === "Pending" || x.status === "Packed") x.status = "Shipped";
    });
    alert(`📡 ${o.id}: ${d}`);
  };

  const sendOne = async (o: Order) => {
    if (o.steadfastId && !confirm(`আগেই গেছে (${o.steadfastId})। আবার পাঠাবেন?`)) return;
    if (!confirm(`Steadfast এ পাঠাবেন?\n${o.customer}\nমাল: ${o.items.map((i) => i.productName + " x" + i.qty).join(", ")}\nCOD ৳${codOf(o)}`)) return;
    const r = await createParcel(o);
    if (!r) {
      alert(`পাঠানো যায়নি — key/balance/phone/COD চেক করুন\n\nকারণ: ${steadLastError() || "unknown"}\n👉 সেটআপ → 💰 ব্যালেন্স চাপুন।`);
      return;
    }
    await mutateAndSync((d) => {
      const x = d.orders.find((y) => y.id === o.id);
      if (!x) return;
      x.steadfastId = r.cid;
      x.trackingCode = r.tracking;
      x.status = "Shipped";
      x.statusTs = Date.now();
      x.liveStatus = r.status;
      x.liveUpdate = new Date().toLocaleString("bn-BD");
    });
    notify("📦 Parcel তৈরি ✅", `${o.id} → CID ${r.cid}`);
    alert(`✅ পাঠানো হয়েছে! CID: ${r.cid}`);
  };

  const bulk = async () => {
    const pend = db.orders.filter((o) => !o.steadfastId && (o.status === "Pending" || o.status === "Packed"));
    if (!pend.length) {
      alert("পাঠানোর মতো Pending অর্ডার নেই");
      return;
    }
    if (!confirm(`${pend.length}টা অর্ডার একসাথে পাঠাবেন?`)) return;
    const rows = await bulkParcels(pend);
    let ok = 0;
    await mutateAndSync((d) => {
      rows.forEach((r) => {
        const x = d.orders.find((y) => y.id === r.invoice);
        if (!x) return;
        x.steadfastId = r.cid;
        x.trackingCode = r.tracking;
        x.status = "Shipped";
        x.statusTs = Date.now();
        x.liveStatus = "in_review";
        x.liveUpdate = new Date().toLocaleString("bn-BD");
        ok++;
      });
      d.moves.unshift({
        id: `${Date.now()}b`,
        date: new Date().toLocaleString("bn-BD"),
        text: `📦 Bulk parcel: ${ok}/${pend.length}টা`,
      });
    });
    if (ok) notify("📦 Bulk parcel ✅", `${ok}টা পাঠানো হয়েছে`);
    alert(
      `✅ ${ok}টা parcel তৈরি! (মোট ${pend.length}টা)` +
        (ok < pend.length ? `\n\nবাকিগুলো যায়নি — কারণ: ${steadLastError() || "response এ আসেনি, order list চেক করুন"}` : "")
    );
  };

  const copyCid = async (cid: string) => {
    try {
      await navigator.clipboard.writeText(cid);
      alert("✅ CID copy হয়েছে!");
    } catch {
      prompt("CID কপি করুন:", cid);
    }
  };

  const doReturnRequest = async (o: Order) => {
    if (!o.steadfastId) {
      alert("আগে Consignment ID থাকতে হবে");
      return;
    }
    const reason = prompt("Return reason (Steadfast এ যাবে):", (o.note || "").trim() || "Customer return") || "";
    if (!confirm(`CID ${o.steadfastId} এর return request পাঠাবেন?\n\nNote: parcel এখনো rider নেয়নি (in_review/pending) হলে dashboard থেকে Cancel করুন — return request চলতি/পৌঁছানো মালের জন্য।`))
      return;
    const j = await returnParcel(o.steadfastId, reason);
    if (j) {
      mutate((d) => {
        d.moves.unshift({
          id: `${Date.now()}rr`,
          date: new Date().toLocaleString("bn-BD"),
          text: `↩️ Return request ${o.id} (CID ${o.steadfastId})`,
        });
      });
      notify("↩️ Return request গেছে", `${o.id} • ${o.customer}`);
      alert(
        `✅ Request গেছে!\n\nSteadfast dashboard → Return/Parcel Return section এ 'pending' দেখাবে → approved → processing → completed হলে মাল ফেরত আসবে।\nConsignment সাথে সাথে বদলাবে NA — এটাই নিয়ম।`
      );
    } else {
      alert(`❌ যায়নি — Steadfast বলল: ${steadLastError() || "error"}`);
    }
  };

  const copyReply = async (o: Order) => {
    const t =
      `Ji ${o.customer}, apnar order ${o.id} confirm ✅\n` +
      o.items.map((i) => `• ${i.productName} [${i.variantLabel}] x ${i.qty}`).join("\n") +
      `\nমোট: ৳${codOf(o)} (মাল ৳${Math.max(0, codOf(o) - (o.dcharge || 0))} + ডেলিভারি ৳${o.dcharge || 0}) (${o.payment})` +
      (o.steadfastId
        ? `\nSteadfast tracking: ${o.trackingCode || o.steadfastId} → https://steadfast.com.bd/t/${o.trackingCode || o.steadfastId}`
        : "\nKhub shighroi courier e pathano hobe 🚚");
    try {
      await navigator.clipboard.writeText(t);
      alert("✅ কপি হয়েছে!");
    } catch {
      prompt("কপি করুন:", t);
    }
  };

  /* ---------- Auto status sync (webhook charao auto) ----------
     CID-ola khola order er Steadfast status background-e check kore.
     Manual Live Track-e kono hat dei na. Bodlale bell + history. */
  const ordersRef = useRef(db.orders);
  ordersRef.current = db.orders;
  const autoRun = useRef(false);
  const lastAuto = useRef(0);
  const [autoMsg, setAutoMsg] = useState("");

  const autoTrack = useCallback(async () => {
    if (autoRun.current) return;
    autoRun.current = true;
    try {
      try {
        if (typeof navigator !== "undefined" && !navigator.onLine) return;
        if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
      } catch {
        return;
      }
      const cands = (ordersRef.current || []).filter(
        (o) =>
          o &&
          o.steadfastId &&
          (o.status === "Pending" || o.status === "Packed" || o.status === "Shipped")
      );
      if (!cands.length) return;
      cands.sort(
        (a, b) => (!a.liveStatus ? 0 : 1) - (!b.liveStatus ? 0 : 1) || (a.ts || 0) - (b.ts || 0)
      );
      let changed = 0;
      for (const o of cands.slice(0, 12)) {
        const prev = o.status;
        let d = "";
        try {
          const j = await steadApi(
            `/status_by_cid/${encodeURIComponent(o.steadfastId || "")}`,
            "GET",
            undefined,
            true
          );
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          d = String((j as any)?.delivery_status || (j as any)?.status || "");
        } catch {
          d = "";
        }
        if (!d) continue;
        const s = d.toLowerCase();
        let next: OrderStatus = prev;
        if (s.includes("deliver") && !s.includes("partial") && prev !== "Delivered") {
          next = "Delivered";
        } else if (
          prev !== "Cancelled" &&
          prev !== "Returned" &&
          (s.includes("cancel") || s.includes("return"))
        ) {
          next = "Cancelled";
        } else if (prev === "Pending" || prev === "Packed") {
          next = "Shipped";
        }
        const partialHit =
          s.includes("partial") &&
          prev !== "Cancelled" &&
          prev !== "Returned" &&
          next !== "Delivered" &&
          next !== "Cancelled" &&
          !o.partialDismissed;
        const movedText =
          next === "Delivered" && prev !== "Delivered"
            ? `✅ ডেলিভারড ${o.id} (auto-check) — ৳${codOf(o)}`
            : "";
        mutate((dd) => {
          const x = dd.orders.find((y) => y.id === o.id);
          if (!x) return;
          x.liveStatus = d;
          x.liveUpdate = new Date().toLocaleString("bn-BD");
          x.statusTs = Date.now();
          if (next === "Delivered" && x.status !== "Delivered") {
            x.status = "Delivered";
            x.partial = false; // full deliver confirm — partial flag ar dorkar nai
          } else if (next === "Cancelled" && x.status !== "Cancelled" && x.status !== "Returned") {
            if (x.steadfastId) {
              x.incoming = JSON.parse(JSON.stringify(x.items || []));
            } else {
              restoreInto(dd, x.items);
            }
            x.status = "Cancelled";
          } else if ((x.status === "Pending" || x.status === "Packed") && next === "Shipped") {
            x.status = "Shipped";
          }
          if (partialHit && !x.partial) {
            x.partial = true;
            dd.moves.unshift({
              id: `${Date.now()}p${Math.random().toString(36).slice(2, 6)}`,
              date: new Date().toLocaleString("bn-BD"),
              text: `↩️ Partial ${x.id} (${d}) — ফেরত মাল টিক দিয়ে তুলুন`,
            });
          }
          if (movedText) {
            dd.moves.unshift({
              id: `${Date.now()}a${Math.random().toString(36).slice(2, 6)}`,
              date: new Date().toLocaleString("bn-BD"),
              text: movedText,
            });
          }
        });
        if (next !== prev || (partialHit && !o.partial)) {
          changed++;
          if (next === "Delivered") notify("✅ ডেলিভারড (auto)", `${o.id} • ৳${codOf(o)}`);
          else if (next === "Cancelled") {
            const n = (o.items || []).reduce((a, t) => a + (+t.qty || 0), 0);
            notify("⚠️ ক্যানসেল (auto)", `${o.id}: ${n} pcs ফেরত আসছে`);
          } else if (partialHit && !o.partial) {
            notify("↩️ Partial delivery (auto)", `${o.id}: ফেরত মাল টিক দিয়ে তুলুন`);
          }
        }
        await new Promise((r) => setTimeout(r, 800));
      }
      lastAuto.current = Date.now();
      setAutoMsg(
        changed > 0
          ? `🤖 auto-check: ${changed}টা update ✅`
          : `🤖 auto-check ✅ ${new Date().toLocaleTimeString("bn-BD")}`
      );
    } finally {
      autoRun.current = false;
    }
  }, [mutate, notify]);

  useEffect(() => {
    const t1 = setTimeout(() => {
      void autoTrack();
    }, 15000);
    const t2 = setInterval(() => {
      void autoTrack();
    }, 5 * 60 * 1000);
    const onFocus = () => {
      if (Date.now() - lastAuto.current > 3 * 60 * 1000) void autoTrack();
    };
    window.addEventListener("focus", onFocus);
    return () => {
      clearTimeout(t1);
      clearInterval(t2);
      window.removeEventListener("focus", onFocus);
    };
  }, [autoTrack]);

  return (
    <div>
      <QuickReply />
      <input
        className="w-full rounded-[10px] border-[1.5px] border-pink-200 bg-white p-2.5"
        placeholder="🔎 খুঁজুন: কাস্টমার, ফোন, Tracking ID..."
        value={q}
        onChange={(e) => setQ(e.target.value)}
      />
      <div className="mt-2">
        <Btn onClick={openNew}>➕ নতুন অর্ডার (Facebook মেসেজ থেকে)</Btn>
        <Btn color="green" className="mt-2" onClick={bulk}>
          📦 সব Pending একসাথে Steadfast এ পাঠান
        </Btn>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        {[
          { id: "today", label: `আজ (${dateCounts.today})` },
          { id: "yday", label: `গতকাল (${dateCounts.yday})` },
          { id: "all", label: "সব" },
        ].map((c) => (
          <Btn key={c.id} small color={df === c.id ? "pink" : "gray"} onClick={() => setDf(c.id)}>
            {c.label}
          </Btn>
        ))}
        <input
          type="date"
          value={customDate}
          onChange={(e) => {
            setCustomDate(e.target.value);
            if (e.target.value) setDf("custom");
          }}
          className="rounded-[10px] border-[1.5px] border-pink-200 bg-white p-1.5 text-sm"
          title="নির্দিষ্ট তারিখ"
        />
        {df === "custom" && customDate ? (
          <small className="font-bold text-brand">{customDate}</small>
        ) : null}
        <Btn small color={retOnly ? "pink" : "orange"} onClick={() => setRetOnly((v) => !v)} title="ফেরত-বাকি সব (তারিখ ছাড়া)">
          ↩️ ফেরত ({retCount})
        </Btn>
        {filtersOn ? (
          <Btn small color="red" onClick={clearFilters}>
            ✕ Clear
          </Btn>
        ) : null}
      </div>
      {autoMsg ? (
        <p className="mt-1 text-center text-[11px] text-gray-400">{autoMsg}</p>
      ) : (
        <p className="mt-1 text-center text-[11px] text-gray-400">🤖 status auto-check চালু আছে</p>
      )}

      <div className="mt-2">
        {syncing && db.orders.length === 0 ? (
          <Spinner text="☁️ Cloud থেকে order আসছে... (Incognito হলে আগে login করুন — same shop)" />
        ) : (
          <>
            {!syncing && cloudMsg.startsWith("❌") ? (
              <Card className="mb-3 border-2 border-orange-200">
                <div className="text-sm">
                  <b>⚠️ Sync আটকে গেছে</b>
                  <br />
                  <span className="text-gray-600">
                    সব ঠিক করতে 1 বার reload/refresh দিন ✅ (চিন্তা নেই, data safe থাকবে)
                  </span>
                  <div className="mt-2 flex gap-2">
                    <Btn small color="pink" onClick={() => location.reload()}>
                      🔄 Reload দিন
                    </Btn>
                    <Btn small color="gray" onClick={() => void pushNow()}>
                      ☁️ আবার Sync
                    </Btn>
                  </div>
                  <small className="text-gray-400">
                    কারণ: {cloudMsg.replace(/^❌\s*/, "").slice(0, 160)}
                  </small>
                </div>
              </Card>
            ) : null}
            {cloudMsg.includes("saving") ? (
              <p className="pb-1 text-center text-xs text-gray-400">
                ⏳ saving... — synced ✅ না দেখে reload/close করবেন না
              </p>
            ) : null}
            {(db.orders || []).length === 0 && !syncing && (
              <Empty text="কোনো অর্ডার নেই। Facebook মেসেজ পেলেই যোগ করুন।" />
            )}
            {(db.orders || []).length > 0 && list.length === 0 && !syncing && (
              <div className="text-center">
                <Empty
                  text={
                    retOnly
                      ? "ফেরত-বাকি কিছু নেই ✅ — সব মাল হাতে পেয়েছেন!"
                      : "এই ফিল্টারে কিছু নেই।"
                  }
                />
                <Btn small color="red" onClick={clearFilters}>
                  ✕ Clear (সব দেখুন)
                </Btn>
              </div>
            )}
            {list.map((o) => {
          const inc = (o.incoming || []).reduce((a, t) => a + t.qty, 0);
          return (
            <Card key={o.id} className="mb-3">
              <div className="flex items-start justify-between gap-2">
                <div className="text-sm">
                  <b>{o.id}</b> • {o.date}
                  <br />
                  <b>{o.customer}</b> 📞 {o.phone}
                  <br />
                  <small className="text-gray-400">{o.address}</small>
                </div>
                <span className={`flex-none rounded-full px-2 py-0.5 text-[11px] font-bold text-white ${STATUS_COLORS[o.status]}`}>
                  {BN[o.status]}
                </span>
              </div>
              <div className="mt-1.5">
                {(o.items || []).map((i, j) => {
                  const p = db.products.find((x) => x.id === i.productId);
                  return (
                    <div key={j} className="my-0.5 flex items-center gap-1.5">
                      <ProductImg src={p?.img} size={40} />
                      <div className="text-sm">
                        • {i.productName} [{i.variantLabel}] x {i.qty} = <b>৳{i.qty * i.price}</b>{" "}
                        <small className="text-gray-400">(@৳{i.price})</small>
                      </div>
                    </div>
                  );
                })}
              </div>
              <div className="mt-1 flex items-center justify-between">
                <b>মোট: ৳{o.total}</b>
                <small className="text-gray-400">{o.payment}</small>
              </div>
              <div className="mt-1 text-sm">
                <small>💰 COD ৳: </small>
                <input
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  className="inline-block w-[110px] rounded-lg border border-pink-200 p-1.5"
                  defaultValue={codOf(o)}
                  key={o.id + "-" + codOf(o)}
                  onBlur={(e) => {
                    const v = e.target.value.replace(/[^0-9]/g, "");
                    if (+v !== codOf(o)) setCod(o, v);
                  }}
                />
              </div>
              <div className="text-xs text-gray-400">
                🚚 {o.zone === "inside" ? "ঢাকার ভেতর" : o.zone === "sub" ? "সাব-ঢাকা" : "ঢাকার বাইরে"} •
                ডেলিভারি ফি ৳{o.dcharge || 0}
              </div>
              <div className="text-xs text-gray-400">
                Invoice: <b>{o.id}</b>
              </div>
              {o.steadfastId ? (
                <div className="text-sm">
                  🚚 Consignment: <b>{o.steadfastId}</b>{" "}
                  {o.trackingCode ? (
                    <>
                      • Tracking: <b>{o.trackingCode}</b>
                    </>
                  ) : null}{" "}
                  <a
                    href={`https://steadfast.com.bd/t/${o.trackingCode || o.steadfastId}`}
                    target="_blank"
                    className="text-blue-700 underline"
                  >
                    Track ↗
                  </a>
                </div>
              ) : (
                <small className="text-gray-400">Steadfast এ এখনো পাঠাননি</small>
              )}
              {o.liveStatus && (
                <div className="mt-1.5 rounded-lg bg-purple-50 p-2 text-xs">
                  📡 Live: <b>{o.liveStatus}</b> {o.liveUpdate && <small>({o.liveUpdate})</small>}
                  {o.lastMsg && (
                    <>
                      <br />
                      <small>💬 {o.lastMsg}</small>
                    </>
                  )}
                </div>
              )}
              {inc > 0 && !retOnly && (
                <div className="mt-1.5 rounded-lg bg-purple-50 p-2 text-xs">
                  📦 ফেরত আসছে: +{inc} pcs{" "}
                  {o.status === "Cancelled" && (
                    <Btn small color="green" onClick={() => void receive(o.id)}>
                      📥 Return পেয়েছি
                    </Btn>
                  )}
                </div>
              )}
              {retOnly && o.status === "Cancelled" && (o.incoming || []).length > 0 && (
                <div className="mt-1.5 rounded-lg bg-purple-50 p-2 text-xs">
                  <b>📦 ফেরত আসছে — হাতে পাওয়া মাল টিক দিন:</b>
                  {(o.incoming || []).map((t, i) => {
                    const allIdx = (o.incoming || []).map((_, j) => j);
                    const on = ((sel[o.id] ?? allIdx) as number[]).includes(i);
                    return (
                      <label key={i} className="mt-1 flex items-center gap-2 rounded-lg bg-white p-1.5">
                        <input
                          type="checkbox"
                          className="h-4 w-4 flex-none"
                          checked={on}
                          onChange={() => toggleSel(o.id, i)}
                        />
                        <span className="flex-1">
                          {t.productName} [{t.variantLabel}] x {t.qty}
                        </span>
                      </label>
                    );
                  })}
                  <div className="mt-1.5">
                    <Btn small color="green" onClick={() => void receiveSelected(o)}>
                      📥 পেয়েছি (টিক দেওয়া)
                    </Btn>
                  </div>
                </div>
              )}
              {retOnly && !!o.partial && o.status !== "Cancelled" && o.status !== "Returned" && (
                <div className="mt-1.5 rounded-lg bg-orange-50 p-2 text-xs">
                  <b>↩️ Partial — হাতে পাওয়া মাল টিক দিন:</b>
                  {(o.items || []).map((t, i) => {
                    const got = (o.receivedBack || [])
                      .filter((r) => r.variantId === t.variantId && r.productId === t.productId)
                      .reduce((a, r) => a + (+r.qty || 0), 0);
                    if (got >= (+t.qty || 0)) {
                      return (
                        <div key={i} className="mt-1 rounded-lg bg-white p-1.5 text-gray-500">
                          ✅ {t.productName} [{t.variantLabel}] x {t.qty} — তোলা হয়েছে
                        </div>
                      );
                    }
                    const on = ((sel[o.id] ?? []) as number[]).includes(i);
                    return (
                      <label key={i} className="mt-1 flex items-center gap-2 rounded-lg bg-white p-1.5">
                        <input
                          type="checkbox"
                          className="h-4 w-4 flex-none"
                          checked={on}
                          onChange={() => toggleSel(o.id, i)}
                        />
                        <span className="flex-1">
                          {t.productName} [{t.variantLabel}] x {t.qty}
                        </span>
                      </label>
                    );
                  })}
                  <div className="mt-1.5 flex gap-1.5">
                    <Btn small color="green" onClick={() => void receiveSelected(o)}>
                      📥 পেয়েছি (টিক দেওয়া)
                    </Btn>
                    <Btn small color="gray" onClick={() => void dismissPartial(o)}>
                      আর বাকি নেই
                    </Btn>
                  </div>
                </div>
              )}
              <div className="mt-1.5 flex gap-2">
                <select
                  className="w-full rounded-[10px] border-[1.5px] border-pink-200 bg-white p-2.5"
                  value={o.status}
                  onChange={(e) => void setStatus(o, e.target.value as OrderStatus)}
                >
                  {ALL_STATUS.map((s) => (
                    <option key={s} value={s}>
                      {BN[s]}
                    </option>
                  ))}
                </select>
                {o.steadfastId ? (
                  // legacy parity: CID একবার বসলে non-editable + copy (ভুলে বদলে double parcel আটকাতে)
                  <div className="flex w-full gap-1">
                    <input
                      className="w-full rounded-[10px] border-[1.5px] border-pink-200 bg-gray-100 p-2.5"
                      value={o.steadfastId}
                      readOnly
                      title="tap = copy (বদলাতে চাইলে ✏️ এডিট)"
                      onClick={() => copyCid(o.steadfastId || "")}
                      key={o.id + "-cid-locked"}
                    />
                    <button
                      className="flex-none rounded-[10px] bg-gray-200 px-3 text-lg active:scale-95"
                      title="CID copy করুন"
                      onClick={() => copyCid(o.steadfastId || "")}
                    >
                      📋
                    </button>
                  </div>
                ) : (
                  <input
                    className="w-full rounded-[10px] border-[1.5px] border-pink-200 bg-white p-2.5"
                    placeholder="Consignment ID"
                    defaultValue=""
                    key={o.id + "-cid"}
                    onBlur={(e) => {
                      if (e.target.value.trim() !== "") setStead(o, e.target.value);
                    }}
                  />
                )}
              </div>
              <div className="mt-1.5 flex gap-1.5">
                <Btn small color="blue" onClick={() => track(o)}>
                  🔄 Live Track
                </Btn>
                <Btn small color="green" onClick={() => sendOne(o)}>
                  📦 Steadfast এ পাঠান
                </Btn>
              </div>
              {o.steadfastId ? (
                <div className="mt-1.5">
                  <Btn small color="orange" onClick={() => doReturnRequest(o)}>
                    ↩️ Steadfast এ return request
                  </Btn>{" "}
                  <small className="text-gray-400">(parcel cancel/ফেরতের জন্য)</small>
                </div>
              ) : null}
              <div className="mt-1.5 flex gap-1.5">
                {!staff && (
                  <Btn small color="blue" onClick={() => openEdit(o)}>
                    ✏️ এডিট
                  </Btn>
                )}
                <Btn small color="gray" onClick={() => copyReply(o)}>
                  💬 রিপ্লাই কপি
                </Btn>
                {!staff && (
                  <Btn small color="red" onClick={() => void del(o)}>
                    🗑️
                  </Btn>
                )}
              </div>
            </Card>
          );
        })}
          </>
        )}
      </div>

      {modal && (
        <ErrorBoundary label="Order modal">
          <OrderModal editing={editing} onClose={() => { setModal(false); setEditing(null); }} />
        </ErrorBoundary>
      )}
    </div>
  );
}
