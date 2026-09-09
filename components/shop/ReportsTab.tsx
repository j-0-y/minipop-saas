"use client";

import { useMemo, useState } from "react";
import { useShop } from "@/hooks/useShop";
import { buyOf, codOf, uid, todayBn } from "@/lib/utils";
import type { MonthAd, Order, Product } from "@/lib/types";
import { Btn, Card, Empty, Stat, inputCls } from "@/components/ui";

type Range = "day" | "week" | "month" | "all";
type Sub = "day" | "monthly" | "old";

/* ---------- shared ---------- */
const GOOD = (o: Order) => !!o && o.status !== "Cancelled" && o.status !== "Returned";
const ots = (o: Order) => +(o.ts || 0);

function dayTotals(orders: Order[], products: Product[]) {
  let ordersN = 0,
    sales = 0,
    cogs = 0,
    delivery = 0;
  for (const o of orders) {
    ordersN++;
    sales += Math.max(0, codOf(o));
    delivery += (o.charge != null ? o.charge : o.dcost) || 0;
    for (const it of o.items || []) cogs += buyOf(it, products) * (+it.qty || 0);
  }
  return { orders: ordersN, sales, cogs, delivery, profit: sales - cogs - delivery };
}

/** order kon day-te: [start, end). Cancel/Return bad. */
const inDay = (o: Order, start: number, end: number) => GOOD(o) && ots(o) >= start && ots(o) < end;

const fmtDT = (ts?: number) =>
  !ts ? "শুরু থেকে" : new Date(ts).toLocaleString("bn-BD", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

const monthKeyOf = (ts: number) => {
  const d = new Date(ts);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
};
const curMonthKey = () => monthKeyOf(Date.now());
const monthLabel = (mk: string) => {
  const [y, m] = mk.split("-").map(Number);
  if (!y || !m) return mk;
  return new Date(y, m - 1, 1).toLocaleDateString("bn-BD", { month: "long", year: "numeric" });
};

export default function ReportsTab() {
  const { db, mutateAndSync, notify } = useShop();
  const [sub, setSub] = useState<Sub>("day");

  /* ---------- Sales Day close ---------- */
  const dayStart = db.salesDay?.start ?? 0;
  const openRows = useMemo(
    () => (db.orders || []).filter((o) => inDay(o, dayStart, Date.now())),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [db.orders, db.salesDay?.start]
  );
  const openSum = useMemo(() => dayTotals(openRows, db.products || []), [openRows, db.products]);

  const dayNo = useMemo(() => {
    const asc = [...(db.salesDays || [])].sort((a, b) => a.end - b.end);
    const m = new Map<string, number>();
    asc.forEach((d, i) => m.set(d.id, i + 1));
    return m;
  }, [db.salesDays]);

  const closeDay = async () => {
    const start = db.salesDay?.start ?? 0;
    const now = Date.now();
    const preview = dayTotals((db.orders || []).filter((o) => inDay(o, start, now)), db.products || []);
    if (
      !confirm(
        `🌅 Sales Day close করবেন?\n\n${fmtDT(start)} → ${fmtDT(now)}\n🧾 অর্ডার: ${preview.orders}\n💰 বিক্রি: ৳${preview.sales}\n📦 লাভ (ad ছাড়া): ৳${preview.profit}\n\nসাথে সাথে নতুন দিন খুলবে।`
      )
    )
      return;
    await mutateAndSync((d) => {
      const end = Date.now();
      const rows = (d.orders || []).filter((o) => inDay(o, start, end));
      const t = dayTotals(rows, d.products || []);
      d.salesDays = d.salesDays || [];
      d.salesDays.unshift({
        id: uid(),
        start,
        end,
        orders: t.orders,
        sales: t.sales,
        cogs: t.cogs,
        delivery: t.delivery,
        profit: t.profit,
      });
      d.salesDay = { start: end };
      d.moves.unshift({
        id: uid(),
        date: todayBn(),
        text: `🌅 Sales Day close: ${t.orders}টা অর্ডার, ৳${t.sales} (লাভ ৳${t.profit})`,
      });
    });
    notify("🌅 Sales Day close ✅", "নতুন দিন খুলেছে 🎉");
    alert("✅ Close হয়েছে! নতুন Sales Day খুলে গেছে 🎉");
  };

  /* ---------- Monthly (ad USD + report) ---------- */
  const [mon, setMon] = useState(curMonthKey());
  const [mUsd, setMUsd] = useState("");
  const fxRate = db.settings?.fxRate && db.settings.fxRate > 0 ? db.settings.fxRate : 130;
  const monthAd: MonthAd | undefined = (db.monthAds || []).find((m) => m.month === mon);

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

  const saveMonthAd = async () => {
    const usd = parseFloat(mUsd) || 0;
    if (!(usd > 0)) {
      alert("USD কত? (যেমন 500)");
      return;
    }
    const bdt = Math.round(usd * fxRate * 100) / 100;
    await mutateAndSync((d) => {
      d.monthAds = d.monthAds || [];
      const ex = d.monthAds.find((m) => m.month === mon);
      if (ex) {
        ex.usd = usd;
        ex.rate = fxRate;
        ex.bdt = bdt;
        ex.ts = Date.now();
      } else {
        d.monthAds.unshift({ id: uid(), month: mon, usd, rate: fxRate, bdt, ts: Date.now() });
      }
      d.moves.unshift({ id: uid(), date: todayBn(), text: `📢 মাসিক এড: ${mon} $${usd} (৳${bdt})` });
    });
    setMUsd("");
    alert(`✅ ${monthLabel(mon)}: $${usd} = ৳${bdt}`);
  };

  const delMonthAd = async (month: string) => {
    if (!confirm(`${monthLabel(month)} এর এড মুছবেন?`)) return;
    await mutateAndSync((d) => {
      d.monthAds = (d.monthAds || []).filter((m) => m.month !== month);
    });
  };

  const daysInMonth = useMemo(
    () =>
      [...(db.salesDays || [])]
        .filter((d) => monthKeyOf(d.end) === mon)
        .sort((a, b) => b.end - a.end),
    [db.salesDays, mon]
  );
  const agg = useMemo(() => {
    let orders = 0,
      sales = 0,
      cogs = 0,
      delivery = 0,
      profit = 0;
    for (const d of daysInMonth) {
      orders += d.orders;
      sales += d.sales;
      cogs += d.cogs;
      delivery += d.delivery;
      profit += d.profit;
    }
    return { orders, sales, cogs, delivery, profit };
  }, [daysInMonth]);
  const finalNet = agg.profit - (monthAd?.bdt || 0);
  const openInMonth = dayStart ? monthKeyOf(dayStart) === mon : mon === curMonthKey();
  const allMonthAds = useMemo(
    () => [...(db.monthAds || [])].sort((a, b) => (a.month < b.month ? 1 : -1)),
    [db.monthAds]
  );

  /* ---------- Old range report (jemne chilo temnei — sudhu ad entry UI gone) ---------- */
  const [range, setRange] = useState<Range>("day");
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
  const inR = (ts?: number | string) => {
    if (range === "all") return true;
    const t = +(ts || 0);
    return !!t && t >= cutoff();
  };
  const list = (db.orders || []).filter(
    (o) => o && o.status !== "Cancelled" && o.status !== "Returned" && (range === "all" ? true : !!o.ts) && inR(o.ts)
  );
  let rev = 0,
    cogs = 0,
    chg = 0;
  const byDay: Record<string, { n: number; t: number }> = {};
  list.forEach((o) => {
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

  return (
    <div>
      <div className="flex gap-1.5">
        <Btn small color={sub === "day" ? "pink" : "gray"} onClick={() => setSub("day")} className="flex-1">
          🌅 Sales Day
        </Btn>
        <Btn small color={sub === "monthly" ? "pink" : "gray"} onClick={() => setSub("monthly")} className="flex-1">
          📅 Monthly
        </Btn>
        <Btn small color={sub === "old" ? "pink" : "gray"} onClick={() => setSub("old")} className="flex-1">
          📊 হিসাব
        </Btn>
      </div>

      {sub === "day" && (
        <div className="mt-2">
          <Card className="border-2 border-orange-200">
            <h3 className="font-bold">🌅 চলতি Sales Day</h3>
            <p className="text-sm text-gray-500">
              শুরু: <b>{fmtDT(dayStart)}</b> → এখন পর্যন্ত
            </p>
            <div className="mt-2 grid grid-cols-3 gap-2 text-center">
              <div className="rounded-xl bg-pink-50 p-2.5">
                <div className="text-xl font-extrabold">{openSum.orders}</div>
                <div className="text-xs text-gray-500">অর্ডার</div>
              </div>
              <div className="rounded-xl bg-pink-50 p-2.5">
                <div className="text-xl font-extrabold">৳{openSum.sales}</div>
                <div className="text-xs text-gray-500">বিক্রি</div>
              </div>
              <div className="rounded-xl bg-pink-50 p-2.5">
                <div className="text-xl font-extrabold">৳{openSum.profit}</div>
                <div className="text-xs text-gray-500">লাভ (ad ছাড়া)</div>
              </div>
            </div>
            <div className="mt-2">
              <Btn color="orange" onClick={() => void closeDay()}>
                🌙 Close Sales Day
              </Btn>
            </div>
            <p className="mt-1 text-xs text-gray-400">
              চাপলেই এই মুহূর্তে close + summary save + নতুন দিন খুলবে। পরের অর্ডার নতুন দিনে।
            </p>
          </Card>

          <Card className="mt-3">
            <h3 className="font-bold">📜 বন্ধ দিনের হিস্ট্রি ({(db.salesDays || []).length}টা)</h3>
            <div className="mt-1 max-h-[320px] overflow-auto text-[13px]">
              {[...(db.salesDays || [])].map((d) => (
                <div key={d.id} className="mt-1.5 rounded-[10px] bg-pink-50 p-2">
                  <b>Day {dayNo.get(d.id) || "?"}:</b> {fmtDT(d.start)} → <b>{fmtDT(d.end)}</b>
                  <br />
                  <small className="text-gray-600">
                    🧾 {d.orders}টা • 💰 ৳{d.sales} • 📦 লাভ ৳{d.profit} (কেনা ৳{d.cogs} + ডেলিভারি ৳{d.delivery})
                  </small>
                </div>
              ))}
              {(db.salesDays || []).length === 0 && <Empty text="এখনো কোনো দিন close হয়নি" />}
            </div>
          </Card>
        </div>
      )}

      {sub === "monthly" && (
        <div className="mt-2">
          <Card>
            <h3 className="font-bold">📅 মাস বাছুন</h3>
            <input
              className={inputCls}
              type="month"
              value={mon}
              onChange={(e) => e.target.value && setMon(e.target.value)}
            />
            <h3 className="mt-2 font-bold">
              💵 মাসিক এড খরচ (USD) — {monthLabel(mon)}
            </h3>
            <p className="text-xs text-gray-500">
              💲 রেট: <b>৳{fxRate}/$</b>{" "}
              <button className="font-bold text-blue-700 underline" onClick={() => void changeRate()}>
                বদলান
              </button>
            </p>
            <div className="flex gap-2">
              <input
                className={inputCls}
                type="number"
                step="any"
                placeholder="যেমন 500"
                value={mUsd}
                onChange={(e) => setMUsd(e.target.value)}
              />
              <Btn small color="orange" onClick={() => void saveMonthAd()}>
                {monthAd ? "💾 আপডেট" : "➕ সেভ"}
              </Btn>
            </div>
            {monthAd && (
              <p className="mt-1 text-sm">
                ✅ ${monthAd.usd} × ৳{monthAd.rate} = <b>৳{monthAd.bdt}</b>{" "}
                <button className="font-bold text-red-700" onClick={() => void delMonthAd(mon)}>
                  ✕ মুছুন
                </button>
              </p>
            )}
            {allMonthAds.length > 0 && (
              <div className="mt-1 text-xs text-gray-500">
                {allMonthAds.map((m) => (
                  <span key={m.month}>
                    • <button className="underline" onClick={() => setMon(m.month)}>{monthLabel(m.month)}</button>: $
                    {m.usd} (৳{m.bdt}){" "}
                  </span>
                ))}
              </div>
            )}
          </Card>

          <Card className="mt-3 border-2 border-green-200">
            <h3 className="font-bold">
              📊 {monthLabel(mon)} — রিপোর্ট ({daysInMonth.length}টা বন্ধ দিন)
            </h3>
            <div className="mt-2 grid grid-cols-2 gap-2.5">
              <Stat num={agg.orders} label="মোট অর্ডার" />
              <Stat num={`৳${agg.sales}`} label="মোট বিক্রি" />
              <Stat num={`৳${agg.cogs}`} label="পণ্য খরচ (COGS)" />
              <Stat num={`৳${agg.delivery}`} label="ডেলিভারি খরচ" />
              <Stat num={`৳${agg.profit}`} label="লাভ (Ad ছাড়া)" />
              <Stat num={`$${monthAd?.usd || 0}`} label="মাসিক এড (USD)" />
              <Stat num={`৳${monthAd?.rate || fxRate}`} label="USD রেট" />
              <Stat num={`৳${monthAd?.bdt || 0}`} label="মাসিক এড (৳)" />
            </div>
            <div
              className="mt-2.5 rounded-2xl border-2 bg-white p-3.5 text-center"
              style={{ borderColor: finalNet < 0 ? "#d32f2f" : "#2e7d32" }}
            >
              <div className="text-2xl font-extrabold" style={{ color: finalNet < 0 ? "#d32f2f" : "#2e7d32" }}>
                ৳{finalNet}
              </div>
              <div className="text-xs text-gray-500">ফাইনাল নিট প্রফিট (Ad বাদে)</div>
            </div>
            {openInMonth && (
              <p className="mt-1 text-xs text-gray-400">⏳ চলতি দিন এখনো খোলা — close হলে এই মাসে যোগ হবে।</p>
            )}
            <div className="mt-2 text-[13px]">
              {daysInMonth.map((d) => (
                <div key={d.id}>
                  • Day {dayNo.get(d.id) || "?"} ({fmtDT(d.end)}): {d.orders}টা = ৳{d.sales} (লাভ ৳{d.profit})
                </div>
              ))}
              {daysInMonth.length === 0 && <Empty text="এই মাসে বন্ধ দিন নেই" />}
            </div>
          </Card>
        </div>
      )}

      {sub === "old" && (
        <div className="mt-2">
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
                💡 বিক্রি ০, কিন্তু ৳{adSum} এড খরচ আছে — তাই নিট {pf}।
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
        </div>
      )}
    </div>
  );
}
