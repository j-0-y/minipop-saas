"use client";

import { useShop } from "@/hooks/useShop";
import { totalQty, isLow } from "@/lib/utils";
import { Btn, Card, Stat, Empty } from "@/components/ui";

export default function HomeTab({ go }: { go: (t: string) => void }) {
  const { db } = useShop();
  const designs = db.products.length;
  const pcs = db.products.reduce((a, p) => a + totalQty(p), 0);
  const lows = db.products.filter(isLow);
  const lowCount = lows.reduce(
    (a, p) => a + p.variants.filter((v) => v.qty <= p.low).length,
    0
  );
  const pending = db.orders.filter((o) => o.status === "Pending" || o.status === "Packed").length;

  return (
    <div>
      <div className="grid grid-cols-2 gap-2.5">
        <Stat num={designs} label="মোট ডিজাইন" />
        <Stat num={pcs} label="মোট পিস স্টকে" />
        <Stat num={lowCount} label="⚠️ লো স্টক" alert={lowCount > 0} />
        <Stat num={pending} label="📦 পেন্ডিং অর্ডার" />
      </div>

      <Card className="mt-3">
        <h3 className="font-bold">⚡ দ্রুত কাজ (১ চাপে)</h3>
        <div className="mt-2 grid grid-cols-3 gap-2">
          <Btn onClick={() => go("orders")}>
            🧾<br />
            <small>নতুন অর্ডার</small>
          </Btn>
          <Btn color="green" onClick={() => go("stock")}>
            👗<br />
            <small>স্টক দেখুন</small>
          </Btn>
          <Btn color="blue" onClick={() => go("reports")}>
            📊<br />
            <small>আজকের হিসাব</small>
          </Btn>
        </div>
      </Card>

      <Card className="mt-3">
        <h3 className="font-bold">⚠️ কম স্টক আছে</h3>
        {lows.length === 0 ? (
          <Empty text="সব ঠিক আছে ✅" />
        ) : (
          lows.map((p) => (
            <div key={p.id} className="mt-2 rounded-[10px] bg-pink-50 p-2 text-sm">
              🧸 <b>{p.name}</b>
              <br />
              {p.variants
                .filter((v) => v.qty <= p.low)
                .map((v) => (
                  <span key={v.id} className="mr-2 font-bold text-red-700">
                    {v.size} {v.color}: {v.qty}
                  </span>
                ))}
            </div>
          ))
        )}
      </Card>
    </div>
  );
}
