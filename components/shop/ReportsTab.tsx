"use client";

import { useState } from "react";
import { useShop } from "@/hooks/useShop";
import { codOf, buyOf, uid, todayBn } from "@/lib/utils";
import { Btn, Card, Stat, Empty, inputCls } from "@/components/ui";

type Range = "day" | "week" | "month" | "all";
const CHS = ["Facebook Boost", "FB Ad Manager", "TikTok Boost", "Page Admin/Moderator", "অন্যান্য"];

export default function ReportsTab() {
  const { db, mutateAndSync } = useShop();
  const [range, setRange] = useState<Range>("day");
  const [ch, setCh] = useState(CHS[0]);
  const [amt, setAmt] = useState("");
  const [dt, setDt] = useState("");
  const [cur, setCur] = useState<"USD" | "BDT">("USD");
  const [editId, setEditId] = useState<string | null>(null);

  // 1 dollar = koto taka (settings-e save thake, jekono somoy bodlano jay)
  const fxRate = db.settings?.fxRate && db.settings.fxRate > 0 ? db.settings.fxRate : 130;

  const cutoff = () => {
    const n = Date.now();
    if (range === "day") {
      const d = new Date();
      d.setHours(0, 0, 0, 0);
      return d.getTime();
    }
    if (range === "week") return n - 7 * 864e5;
    if (range === "month") return n - 30 * 864e5;
    return 0;
  };
  // ts string/number jai hok — number-e convert kore compare (purano device er data safe)
  const inR = (ts?: number | string) => {
    if (range === "all") return true;
    const t = +(ts || 0);
    return !!t && t >= cutoff();
  };

  const list = db.orders.filter(
    (o) => o && o.status !== "Cancelled" && o.status !== "Returned" && (range === "all" ? true : !!o.ts) && inR(o.ts)
  );
  let rev = 0,
    cogs = 0,
    chg = 0;
  const byDay: Record<string, { n: number; t: number }> = {};
  list.forEach((o) => {
    // বিক্রি = COD (customer ja dey / Steadfast ja tole) — cash-correct
    rev += Math.max(0, codOf(o));
    chg += (o.charge != null ? o.charge : o.dcost) || 0;
    (o.items || []).forEach((it) => {
      cogs += buyOf(it, db.products) * (it.qty || 0);
    });
    const k = o.ts ? new Date(o.ts).toLocaleDateString("bn-BD") : o.date || "?";
    byDay[k] = byDay[k] || { n: 0, t: 0 };
    byDay[k].n++;
    byDay[k].t += codOf(o);
  });
  const ads = (db.ads || []).filter((a) => inR(a.ts));
  const adSum = ads.reduce((s, a) => s + (+a.amount || 0), 0);
  const pf = rev - cogs - chg - adSum;

  const saveAd = async () => {
    const v = parseFloat(amt) || 0;
    if (!(v > 0)) {
      alert(cur === "USD" ? "ডলার কত লিখুন (যেমন 3.31)" : "টাকার পরিমাণ দিন");
      return;
    }
    const dv = dt || new Date().toISOString().slice(0, 10);
    const ts = new Date(dv + "T12:00:00").getTime();
    if (!ts) {
      alert("তারিখ ঠিক নেই");
      return;
    }
    // Dollar hole ekhonkar rate-e taka baniye FREEZE (pore rate bodlale purano hisab bodlabe na)
    const bdt = cur === "USD" ? Math.round(v * fxRate * 100) / 100 : Math.round(v * 100) / 100;
    const autoLabel =
      cur === "USD"
        ? `$${v} × ৳${fxRate} (${new Date(ts).toLocaleDateString("bn-BD")})`
        : new Date(ts).toLocaleDateString("bn-BD");
    await mutateAndSync((d) => {
      if (editId) {
        const a = d.ads.find((x) => x.id === editId);
        if (a) {
          a.ch = ch;
          a.amount = bdt;
          a.ts = ts;
          a.label = autoLabel;
          if (cur === "USD") {
            a.usd = v;
            a.rate = fxRate;
          } else {
            delete a.usd;
            delete a.rate;
          }
        }
        d.moves.unshift({ id: uid(), date: todayBn(), text: `✏️ এড খরচ এডিট: ${ch} ৳${bdt}` });
      } else {
        d.ads.unshift({
          id: uid(),
          ts,
          label: autoLabel,
          ch,
          amount: bdt,
          ...(cur === "USD" ? { usd: v, rate: fxRate } : {}),
        });
        d.moves.unshift({ id: uid(), date: todayBn(), text: `📢 এড খরচ: ${ch} ৳${bdt}` });
      }
    });
    setEditId(null);
    setAmt("");
    alert(editId ? "✅ আপডেট হয়েছে!" : `✅ এড খরচ যোগ হয়েছে (৳${bdt})`);
  };

  const changeRate = async () => {
    const v = prompt("১ ডলার = কত টাকা?", String(fxRate));
    if (v == null) return;
    const n = parseFloat(v.replace(/[^0-9.]/g, ""));
    if (!(n > 0)) {
      alert("সঠিক রেট দিন");
      return;
    }
    await mutateAndSync((d) => {
      d.settings = d.settings || {};
      d.settings.fxRate = Math.round(n * 100) / 100;
    });
    alert(`✅ রেট সেভ: ৳${n}/$ (নতুন এন্ট্রিতে লাগবে, পুরানোটা বদলাবে না)`);
  };

  const startEdit = (id: string) => {
    const a = db.ads.find((x) => x.id === id);
    if (!a) return;
    setEditId(id);
    setCh(a.ch);
    setAmt(a.usd != null ? String(a.usd) : String(a.amount));
    setCur(a.usd != null ? "USD" : "BDT");
    try {
      setDt(new Date(a.ts).toISOString().slice(0, 10));
    } catch {}
    window.scrollTo(0, 0);
  };

  const delAd = async (id: string) => {
    if (!confirm("এড খরচ মুছবেন?")) return;
    await mutateAndSync((d) => {
      d.ads = d.ads.filter((a) => a.id !== id);
    });
  };

  // Ad tarikh sob device e ek rokom dekhao (locale jhamela-mukto DD/MM/YYYY)
  const adLabel = (a: { ts?: number; label?: string }) => {
    const t = +(a.ts || 0);
    if (t) {
      const d = new Date(t);
      if (!isNaN(d.getTime())) {
        const p = (n: number) => String(n).padStart(2, "0");
        return `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()}`;
      }
    }
    return a.label || "-";
  };

  return (
    <div>
      <Card>
        <h3 className="font-bold">📊 লাভ-ক্ষতি রিপোর্ট</h3>
        <div className="mt-1.5 flex flex-wrap gap-1.5">
          {(
            [
              ["day", "আজ"],
              ["week", "৭ দিন"],
              ["month", "৩০ দিন"],
              ["all", "সব"],
            ] as Array<[Range, string]>
          ).map(([r, l]) => (
            <Btn key={r} small color={range === r ? "pink" : "gray"} onClick={() => setRange(r)}>
              {l}
            </Btn>
          ))}
        </div>
        <div className="mt-2 grid grid-cols-2 gap-2.5">
          <Stat num={rev} label="বিক্রি (৳)" />
          <Stat num={list.length} label="অর্ডার" />
          <Stat num={cogs} label="কেনা খরচ (৳)" />
          <Stat num={adSum} label="এড খরচ (৳)" />
        </div>
        <div
          className="mt-2.5 rounded-2xl border-2 bg-white p-3.5 text-center"
          style={{ borderColor: pf < 0 ? "#d32f2f" : "#2e7d32" }}
        >
          <div className="text-2xl font-extrabold" style={{ color: pf < 0 ? "#d32f2f" : "#2e7d32" }}>
            {pf}
          </div>
          <div className="text-xs text-gray-500">নিট প্রফিট (৳) = বিক্রি − কেনা − ডেলিভারি − এড</div>
        </div>
        <small className="text-gray-400">
          ডেলিভারি চার্জ: ৳{chg} (Steadfast থেকে আসলে ওইটাই) • Cancel/Return বাদ
        </small>
        {list.length === 0 && adSum > 0 && (
          <div className="mt-2 rounded-xl bg-yellow-50 p-2 text-xs text-yellow-800">
            💡 বিক্রি ০, কিন্তু ৳{adSum} এড খরচ আছে — তাই নিট {pf}। Entry ভুল হলে নিচে ✕ দিয়ে মুছুন।
          </div>
        )}
        <div className="mt-2 text-[13px]">
          {Object.keys(byDay).map((k) => (
            <div key={k}>
              • {k}: {byDay[k].n}টা অর্ডার = ৳{byDay[k].t}
            </div>
          ))}
          {Object.keys(byDay).length === 0 && <Empty text="এই সময়ে বিক্রি নেই" />}
        </div>
      </Card>

      <Card className="mt-3">
        <h3 className="font-bold">📢 এড খরচ এন্ট্রি (প্রতিদিন)</h3>
        <p className="text-xs text-gray-500">প্রতিদিন রাতে বসান, প্রফিট থেকে auto বাদ যাবে।</p>
        <div className="mt-1 flex items-center gap-2 text-[13px]">
          <span>
            💲 রেট: <b>৳{fxRate}/$</b>
          </span>
          <button className="font-bold text-blue-700 underline" onClick={() => void changeRate()}>
            বদলান
          </button>
        </div>
        <div className="mt-1.5 flex gap-1.5">
          {(["USD", "BDT"] as const).map((c) => (
            <Btn key={c} small color={cur === c ? "pink" : "gray"} onClick={() => { setCur(c); setAmt(""); }} className="flex-1">
              {c === "USD" ? "💵 ডলারে ($)" : "৳ টাকায়"}
            </Btn>
          ))}
        </div>
        <div className="flex gap-2">
          <select className={inputCls} value={ch} onChange={(e) => setCh(e.target.value)}>
            {CHS.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
          <input
            className={inputCls}
            type="number"
            step="any"
            placeholder={cur === "USD" ? "ডলার $ (যেমন 3.31)" : "টাকা ৳"}
            value={amt}
            onChange={(e) => setAmt(e.target.value)}
          />
        </div>
        {cur === "USD" && (parseFloat(amt) || 0) > 0 && (
          <p className="text-xs text-gray-500">
            = ৳{Math.round((parseFloat(amt) || 0) * fxRate * 100) / 100} (প্রফিটে এটাই কাটবে)
          </p>
        )}
        <input className={inputCls} type="date" value={dt} onChange={(e) => setDt(e.target.value)} />
        <Btn color="orange" onClick={saveAd}>
          {editId ? "💾 আপডেট করুন" : "➕ এড খরচ যোগ"}
        </Btn>
        <div className="mt-2 text-[13px]">
          {ads.slice(0, 30).map((a) => (
            <div key={a.id} className="mt-1.5 rounded-[10px] bg-pink-50 p-2">
              📢 {a.ch} — ৳{a.amount} <small className="text-gray-400">({adLabel(a)})</small>{" "}
              <button onClick={() => startEdit(a.id)}>✏️</button>{" "}
              <button onClick={() => void delAd(a.id)}>✕</button>
            </div>
          ))}
          {ads.length === 0 && <Empty text="এই সময়ে এড খরচ নেই" />}
        </div>
      </Card>
    </div>
  );
}
