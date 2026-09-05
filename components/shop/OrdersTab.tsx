"use client";

import { useEffect, useMemo, useState } from "react";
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
    const lines = p.variants.map(
      (v) => `• ${v.size} ${v.color || ""}: ${v.qty > 0 ? `✅ আছে (${v.qty} pcs)` : "❌ শেষ"}`.trim()
    );
    const avail = p.variants.some((v) => v.qty > 0);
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

function OrderModal({ editing, onClose }: { editing: Order | null; onClose: () => void }) {
  const { db, mutateAndSync, notify } = useShop();
  const [name, setName] = useState(editing?.customer || "");
  const [phone, setPhone] = useState(editing?.phone || "");
  const [addr, setAddr] = useState(editing?.address || "");
  const [pay, setPay] = useState(editing?.payment || "COD");
  const [stead, setStead] = useState(editing?.steadfastId || "");
  const [note, setNote] = useState(editing?.note || "");
  const [zone, setZone] = useState<Zone>((editing?.zone as Zone) || "outside");
  const [zoneTouched, setZoneTouched] = useState(!!editing);
  const [items, setItems] = useState<DraftItem[]>(
    editing ? JSON.parse(JSON.stringify(editing.items || [])) : []
  );
  const [cod, setCod] = useState(editing ? String(codOf(editing)) : "");
  const [codManual, setCodManual] = useState(!!editing);
  const [autoSend, setAutoSend] = useState(!editing);
  const [busy, setBusy] = useState(false);
  const [pid, setPid] = useState(db.products[0]?.id || "");
  const [vid, setVid] = useState("");
  const [qty, setQty] = useState("1");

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

  /* ---------------- Fraud check (Steadfast-style) ----------------
     1) Nijer dokaner history (instant, offline eo chole)
     2) Courier history (server proxy diye, fail hole sudhu 1 dekhabo) */
  const phoneOk = /^01\d{9}$/.test(phone.trim());
  // purano order-e +8801... / space thakte pare — last 11 digit miliye dekho
  const normPh = (p: string) => {
    const d = (p || "").replace(/[^0-9]/g, "");
    if (d.length > 11 && d.startsWith("880")) return "0" + d.slice(3);
    if (d.length > 11) return d.slice(-11);
    return d;
  };
  const localFraud = useMemo(() => {
    if (!phoneOk) return null;
    const target = normPh(phone);
    const prev = (db.orders || []).filter((o) => o && normPh(o.phone) === target && (!editing || o.id !== editing.id));
    const totalP = prev.length;
    const delivered = prev.filter((o) => o.status === "Delivered").length;
    const bad = prev.filter((o) => o.status === "Cancelled" || o.status === "Returned").length;
    const pending = totalP - delivered - bad;
    return { total: totalP, delivered, bad, pending };
  }, [db.orders, phone, phoneOk, editing]);
  const [courierFraud, setCourierFraud] = useState<{ loading: boolean; report?: FraudReport; error?: string } | null>(null);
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
        // version mismatch holeo crash noy — graceful fallback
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
  const fraudRisk = (): "high" | "mid" | "low" | "new" => {
    const lb = localFraud?.bad || 0;
    if (lb >= 2) return "high";
    const cr = courierFraud?.report;
    // merchant fraud report thakle HIGH
    if ((cr?.reports?.length || 0) > 0) return "high";
    // merchant rating-e fraud/bad/block thakle HIGH (report hisebe dekhabe)
    if (cr?.couriers?.some((c) => /fraud|bad|block|risk/i.test(c.rating || "") && !/low/i.test(c.rating || "")))
      return "high";
    if (cr && cr.total >= 3 && cr.rate < 40) return "high";
    if (lb === 1) return "mid";
    if (cr && cr.total >= 3 && cr.rate < 70) return "mid";
    if ((localFraud?.total || 0) === 0 && (!cr || cr.total === 0)) return "new";
    return "low";
  };

  const addItem = () => {
    const p = db.products.find((x) => x.id === pid);
    const v = p?.variants.find((x) => x.id === (vid || p?.variants[0]?.id || ""));
    const n = parseInt(qty) || 1;
    if (!p || !v) {
      alert("Dress select korun");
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
    // Fraud HIGH hole confirm chara save hobe na
    if (!editing && fraudRisk() === "high") {
      const lf = localFraud;
      const cr = courierFraud?.report;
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
    setBusy(true);
    try {
      if (editing) {
        // restore old, validate, deduct new
        const orig: OrderItem[] = JSON.parse(JSON.stringify(editing.items || []));
        let ok = true;
        let msg = "";
        for (const t of items) {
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
        // Steadfast parcel-e ki ki bodlalo — CID thakle dashboard theke bodlate hobe (API te edit nei)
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
              `✅ Local update হয়েছে!\n\n⚠️ Steadfast parcel (CID: ${cidAfter}) AUTO-বদলাবে NA — oder API te edit option nei.\nবদলালেন: ${changed.join(", ")}\n\nDashboard খুলবো? (okhane CID search → edit করুন)`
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
              `✅ অর্ডার ${id} সেভ!\n⚠️ Parcel auto যায়নি — সবুজ বাটনে পাঠান।\n\nকারণ: ${why || "key/balance/phone চেক করুন"}\n👉 সেটআপ → Steadfast API Setup / 💰 ব্যালেন্স চাপুন।`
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
        <input className={inputCls} placeholder="কাস্টমার নাম *" value={name} onChange={(e) => setName(e.target.value)} />
        <div className="flex gap-2">
          <input className={inputCls} placeholder="ফোন * 01XXXXXXXXX" value={phone} onChange={(e) => setPhone(e.target.value.replace(/[^0-9]/g, "").slice(0, 11))} />
          <select className={inputCls} value={pay} onChange={(e) => setPay(e.target.value)}>
            {["COD", "bKash", "Nagad", "Rocket", "Bank", "Advance+DUE"].map((p) => (
              <option key={p}>{p}</option>
            ))}
          </select>
        </div>
        {phone.trim() !== "" && (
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
            <b>🛡️ Fraud check: {phone.trim() || "-"}</b>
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
                  {!courierFraud || courierFraud.loading ? (
                    "⏳ চেক হচ্ছে..."
                  ) : courierFraud.report && courierFraud.report.total > 0 ? (
                    <>
                      <b>{courierFraud.report.total}টা</b> — ✅ {courierFraud.report.delivered} • ❌{" "}
                      {courierFraud.report.cancelled} ({courierFraud.report.rate}%)
                    </>
                  ) : courierFraud.report ? (
                    "কোনো রেকর্ড নাই (নতুন হতে পারে)"
                  ) : (
                    <>
                      পাওয়া যায়নি{courierFraud.error ? `: ${courierFraud.error}` : ""}{" "}
                      <button
                        className="font-bold text-blue-700 underline"
                        onClick={() => setFraudRetry((n) => n + 1)}
                      >
                        আবার চেক
                      </button>
                    </>
                  )}
                </div>
                {(courierFraud.report?.couriers?.length || 0) > 0 && (
                  <div className="mt-1 space-y-0.5 text-xs">
                    {courierFraud.report!.couriers!.map((c, i) => {
                      const bad = /fraud|bad|block|risk/i.test(c.rating || "") && !/low/i.test(c.rating || "");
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
                {courierFraud.report?.source ? (
                  <div className="mt-1 text-[11px] text-gray-400">
                    via {courierFraud.report.source === "steadfast" ? "Steadfast dashboard" : courierFraud.report.source === "fraudbd" ? "courier record (paid)" : "free courier record"}
                    {courierFraud.report.portalNote ? ` • portal: ${courierFraud.report.portalNote}` : ""}
                  </div>
                ) : null}
                {(courierFraud.report?.reports?.length || 0) > 0 && (
                  <div className="mt-1 rounded-lg border border-red-300 bg-white p-1.5 text-xs">
                    <b className="text-red-700">📝 Merchant fraud report:</b>
                    {courierFraud.report!.reports!.map((x, i) => (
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
        )}
        <textarea className={inputCls} rows={2} placeholder="ঠিকানা *" value={addr} onChange={(e) => onAddr(e.target.value)} />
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
          <select className={inputCls} value={pid} onChange={(e) => { setPid(e.target.value); setVid(""); }}>
            {db.products.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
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
          <div className="flex gap-2">
            <input
              className={inputCls}
              type="text"
              inputMode="numeric"
              pattern="[0-9]*"
              min={1}
              placeholder="Qty"
              value={qty}
              onChange={(e) => setQty(e.target.value.replace(/[^0-9]/g, "") || "1")}
            />
            <Btn small color="blue" onClick={addItem}>
              + যোগ
            </Btn>
          </div>
          <div>
            {items.map((t, i) => (
              <div key={i} className="mt-1.5 rounded-[10px] bg-white p-2 text-[13px]">
                {t.productName} [{t.variantLabel}] x {t.qty} = ৳{t.qty * t.price}{" "}
                <button onClick={() => removeItem(i)}>✕</button>
              </div>
            ))}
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
  const { db, mutate, mutateAndSync, notify, ready, cloudMsg } = useShop();
  const { role } = useAuth();
  const staff = role === "staff";
  const [q, setQ] = useState("");
  const [f, setF] = useState<string>("");
  const [modal, setModal] = useState(false);
  const [editing, setEditing] = useState<Order | null>(null);

  const syncing = !ready || cloudMsg.includes("⏳") || cloudMsg.includes("সংযোগ নেই");

  const list = (db.orders || []).filter((o) => {
    if (!o) return false;
    const hay = ((o.customer || "") + (o.phone || "") + (o.id || "") + (o.steadfastId || "") + (o.trackingCode || "")).toLowerCase();
    if (q.trim() && !hay.includes(q.trim().toLowerCase())) return false;
    if (f && o.status !== f) return false;
    return true;
  });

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
          d.moves.unshift({ id: `${Date.now()}c`, date: new Date().toLocaleString("bn-BD"), text: `↩️ ক্যানসেল ${x.id} — স্টক ফেরত` });
        } else {
          x.incoming = JSON.parse(JSON.stringify(x.items || []));
          x.status = "Cancelled";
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
      if (x) x.status = st;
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
        d.moves.unshift({ id: `${Date.now()}r`, date: new Date().toLocaleString("bn-BD"), text: `📥 রিটার্ন হাতে পেলেন ${id} (+${n} pcs)` });
        setTimeout(() => notify("📥 রিটার্ন হাতে পেয়েছেন", `${id}: +${n} pcs stock এ`), 0);
      } else {
        // Cancelled theke asle stock already ferot eseche — abar restore korle DOUBLE hobe
        if (!o.steadfastId && o.status !== "Cancelled" && o.status !== "Returned") restoreInto(d, o.items);
        o.status = "Returned";
      }
    });
  };

  const del = async (o: Order) => {
    const cid = (o.steadfastId || "").trim();
    if (cid) {
      // CID thakle Steadfast parcel AUTO-cancel hobe NA (oder API te cancel endpoint nei) — age samlao, tarpor local delete
      if (
        !confirm(
          `🗑️ ${o.id} delete + stock ফেরত হবে।\n\n⚠️ Steadfast parcel (CID: ${cid}) AUTO-cancel হবে NA — oder API te delete/cancel option nei!\n\nOK = local delete চালিয়ে যান`
        )
      )
        return;
      if (
        confirm(
          `↩️ CID ${cid} এর return request ও পাঠাবেন?\n(rider নিয়ে গেলে / মাল ফেরত আনার জন্য — dashboard approve করলে complete হবে)`
        )
      ) {
        const j = await returnParcel(cid, (o.note || "").trim() || "Customer return");
        if (j) {
          notify("↩️ Return request গেছে", `${o.id} • ${o.customer}`);
          alert(`✅ Return request গেছে!\nDashboard → Return section e pending dekhabe।`);
        } else {
          alert(`❌ Return request যায়নি: ${steadLastError() || "error"}\n(Dashboard → Return section থেকে পাঠান)`);
        }
      }
      if (confirm(`Steadfast dashboard খুলবো? (CID ${cid} cancel/track করার জন্য)`)) {
        try {
          window.open(`https://steadfast.com.bd/t/${o.trackingCode || cid}`, "_blank");
        } catch {}
      }
    } else {
      if (!confirm("ডিলিট করলে স্টক ফেরত আসবে। Sure?")) return;
    }
    await mutateAndSync((d) => {
      const x = d.orders.find((y) => y.id === o.id);
      if (x && x.status !== "Cancelled" && x.status !== "Returned") {
        restoreInto(d, x.items);
        restoreInto(d, x.incoming || []);
      }
      d.orders = d.orders.filter((y) => y.id !== o.id);
    });
    if (cid) alert(`✅ Local order ${o.id} delete + stock ফেরত।\n⚠️ Steadfast parcel dashboard থেকে সামলে নিন।`);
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
      if (v.trim() && x.status === "Pending") x.status = "Packed";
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
      const s = String(d).toLowerCase();
      if (s.includes("deliver") && x.status !== "Delivered") x.status = "Delivered";
      else if ((s.includes("cancel") || s.includes("return")) && x.status !== "Cancelled" && x.status !== "Returned") {
        if (x.steadfastId) x.incoming = JSON.parse(JSON.stringify(x.items || []));
        else restoreInto(dd, x.items);
        x.status = "Cancelled";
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
      <div className="mt-2 flex flex-wrap gap-1.5">
        {["", ...ALL_STATUS].map((s) => (
          <Btn key={s || "all"} small color={f === s ? "pink" : "gray"} onClick={() => setF(s)}>
            {s === "" ? "সব" : s === "Shipped" ? "Steadfast 🚚" : BN[s]}
          </Btn>
        ))}
      </div>

      <div className="mt-2">
        {syncing && db.orders.length === 0 ? (
          <Spinner text="☁️ Cloud থেকে order আসছে... (Incognito হলে আগে login করুন — same shop)" />
        ) : (
          <>
            {!syncing && cloudMsg.startsWith("❌") ? (
              <Card className="mb-3 border-2 border-red-200">
                <div className="text-sm">
                  <b>⚠️ Cloud sync হয়নি — reload দিলে notun/mucha change ফিরে আসতে পারে</b>
                  <br />
                  {cloudMsg}
                  <br />
                  <small className="text-gray-500">
                    Reload/close er age Setup → 🔄 এখনই Sync চাপুন + “synced ✅” dekhe nin. Incognito / নতুন browser হলে same email + same দোকানে login করুন।
                  </small>
                </div>
              </Card>
            ) : null}
            {cloudMsg.includes("saving") ? (
              <p className="pb-1 text-center text-xs text-gray-400">
                ⏳ saving... — synced ✅ না দেখে reload/close করবেন না
              </p>
            ) : null}
            {list.length === 0 && !syncing && <Empty text="কোনো অর্ডার নেই। Facebook মেসেজ পেলেই যোগ করুন।" />}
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
                        • {i.productName} [{i.variantLabel}] x {i.qty}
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
              {inc > 0 && (
                <div className="mt-1.5 rounded-lg bg-purple-50 p-2 text-xs">
                  📦 ফেরত আসছে: +{inc} pcs{" "}
                  {o.status === "Cancelled" && (
                    <Btn small color="green" onClick={() => void receive(o.id)}>
                      📥 Return পেয়েছি
                    </Btn>
                  )}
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
                  📦 API দিয়ে পাঠান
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
