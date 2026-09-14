"use client";

import { useMemo, useState } from "react";
import { useShop } from "@/hooks/useShop";
import { buyOf, codOf, uid, todayBn } from "@/lib/utils";
import type { MonthAd, Order, Product } from "@/lib/types";
import { Btn, Card, Empty, Stat, inputCls } from "@/components/ui";

/* ---------- shared ---------- */
const GOOD = (o: Order) => !!o && o.status !== "Cancelled" && o.status !== "Returned";
const ots = (o: Order) => +(o.ts || 0);
// calendar date compare (local): 2026-09-14 <-> ts
const dayKeyOfTs = (ts?: number) => {
  const d = ts ? new Date(ts) : new Date(0);
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
};
const keyOfDateStr = (s: string) => {
  const [y, m, dd] = (s || "").split("-").map(Number);
  if (!y || !m || !dd) return "";
  return `${y}-${m - 1}-${dd}`;
};
const localTodayStr = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const prettyDateStr = (s: string) => {
  const [y, m, dd] = (s || "").split("-").map(Number);
  if (!y || !m || !dd) return s;
  return new Date(y, m - 1, dd).toLocaleDateString("bn-BD", { day: "numeric", month: "long", year: "numeric" });
};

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

  /* ---------- তারিখের হিসাব (full calendar date, Sales Day-এর বাইরে) ---------- */
  const [hisabDate, setHisabDate] = useState(localTodayStr());
  const dateRows = useMemo(() => {
    const k = keyOfDateStr(hisabDate);
    if (!k) return [];
    return (db.orders || []).filter((o) => GOOD(o) && !!o.ts && dayKeyOfTs(o.ts) === k);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [db.orders, hisabDate]);
  const dateSum = useMemo(() => dayTotals(dateRows, db.products || []), [dateRows, db.products]);

  return (
    <div>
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
            <h3 className="text-lg font-extrabold">📜 Sales Day হিস্ট্রি ({(db.salesDays || []).length}টা)</h3>
            <p className="text-xs text-gray-500">গতকাল = সবচেয়ে উপরের বন্ধ Sales Day। সব হিসাব Sales Day অনুযায়ী।</p>
            <div className="mt-1 max-h-[340px] overflow-auto">
              {[...(db.salesDays || [])].map((d, idx) => (
                <div
                  key={d.id}
                  className={`mt-2 rounded-2xl p-3 text-[15px] ${
                    idx === 0 ? "border-2 border-green-500 bg-green-50" : "bg-pink-50"
                  }`}
                >
                  <b className="text-base">
                    {idx === 0 ? "🕘 গতকাল — " : ""}Day {dayNo.get(d.id) || "?"}:
                  </b>{" "}
                  <b>
                    {fmtDT(d.start)} → {fmtDT(d.end)}
                  </b>
                  <br />
                  <span className="font-bold">
                    🧾 {d.orders}টা • 💰 ৳{d.sales} • 📦 লাভ <span className={d.profit < 0 ? "text-red-700" : "text-green-700"}>৳{d.profit}</span>
                  </span>
                  <br />
                  <small className="text-gray-500">
                    কেনা ৳{d.cogs} + ডেলিভারি ৳{d.delivery}
                  </small>
                </div>
              ))}
              {(db.salesDays || []).length === 0 && <Empty text="এখনো কোনো দিন close হয়নি" />}
            </div>
          </Card>
        </div>

        <div className="mt-2">
          <Card className="border-2 border-blue-200">
            <h3 className="font-bold">📅 তারিখের হিসাব (full date)</h3>
            <p className="text-xs text-gray-500">ক্যালেন্ডার থেকে যেকোনো দিন বাছুন — ওই দিনে বানানো অর্ডারের হিসাব (Cancel/Return বাদ)।</p>
            <input
              className={inputCls}
              type="date"
              value={hisabDate}
              onChange={(e) => e.target.value && setHisabDate(e.target.value)}
            />
            <p className="mt-1 text-sm">
              <b>{prettyDateStr(hisabDate)}</b> — 🧾 {dateSum.orders}টা অর্ডার
            </p>
            <div className="mt-2 grid grid-cols-2 gap-2.5">
              <Stat num={`৳${dateSum.sales}`} label="বিক্রি" />
              <Stat num={dateSum.orders} label="অর্ডার" />
              <Stat num={`৳${dateSum.cogs}`} label="কেনা খরচ" />
              <Stat num={`৳${dateSum.delivery}`} label="ডেলিভারি খরচ" />
            </div>
            <div
              className="mt-2.5 rounded-2xl border-2 bg-white p-3.5 text-center"
              style={{ borderColor: dateSum.profit < 0 ? "#d32f2f" : "#2e7d32" }}
            >
              <div className="text-2xl font-extrabold" style={{ color: dateSum.profit < 0 ? "#d32f2f" : "#2e7d32" }}>
                ৳{dateSum.profit}
              </div>
              <div className="text-xs text-gray-500">লাভ (Ad ছাড়া) = বিক্রি − কেনা − ডেলিভারি</div>
            </div>
            {dateRows.length === 0 && <Empty text="এই তারিখে অর্ডার নেই" />}
          </Card>
        </div>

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
    </div>
  );
}
