"use client";

import { useMemo, useState } from "react";
import { useShop } from "@/hooks/useShop";
import { useAuth } from "@/hooks/useAuth";
import { totalQty, isLow, todayBn, uid, isActive } from "@/lib/utils";
import { incomingOfVariant } from "@/lib/stock";
import { Btn, Card, Modal, Empty, inputCls } from "@/components/ui";
import ProductImg from "@/components/shared/ProductImg";
import ProductModal from "./ProductModal";
import type { Product } from "@/lib/types";

function MoveModal({ mode, onClose }: { mode: "in" | "out"; onClose: () => void }) {
  const { db, mutateAndSync } = useShop();
  const [pid, setPid] = useState(db.products[0]?.id || "");
  const prod = db.products.find((p) => p.id === pid);
  const [vid, setVid] = useState(prod?.variants[0]?.id || "");
  const [qty, setQty] = useState("10");
  const [note, setNote] = useState("");

  const variant = prod?.variants.find((v) => v.id === vid);
  const q = parseInt(qty) || 0;

  const submit = async () => {
    if (!prod || !variant) {
      alert("Dress select korun");
      return;
    }
    if (!(q > 0)) {
      alert("Qty din");
      return;
    }
    if (mode === "out" && variant.qty < q) {
      alert(`স্টকে মাত্র ${variant.qty} pcs আছে!`);
      return;
    }
    await mutateAndSync((d) => {
      const p = d.products.find((x) => x.id === pid);
      const v = p?.variants.find((x) => x.id === vid);
      if (!v) return;
      v.qty = mode === "in" ? v.qty + q : v.qty - q;
      d.moves.unshift({
        id: uid(),
        date: todayBn(),
        text: `${mode === "in" ? "📥 IN" : "📤 OUT"}: ${p?.name} [${v.size} ${v.color}] ${q} pcs — ${note} (এখন ${v.qty})`,
      });
    });
    onClose();
    alert("✅ Done!");
  };

  return (
    <Modal title={mode === "in" ? "📥 স্টক ইন (নতুন মাল এলো)" : "📤 স্টক আউট"} onClose={onClose}>
      {mode === "out" && (
        <p className="text-xs text-gray-500">
          Facebook অর্ডারের জন্য এটা না — অর্ডার ট্যাব থেকে অর্ডার করুন, স্টক অটো কমবে।
        </p>
      )}
      <select
        className={inputCls}
        value={pid}
        onChange={(e) => {
          setPid(e.target.value);
          const p = db.products.find((x) => x.id === e.target.value);
          setVid(p?.variants[0]?.id || "");
        }}
      >
        {db.products.map((p) => (
          <option key={p.id} value={p.id}>
            {p.name} ({totalQty(p)} pcs)
          </option>
        ))}
      </select>
      <select className={inputCls} value={vid} onChange={(e) => setVid(e.target.value)}>
        {(prod?.variants || []).map((v) => (
          <option key={v.id} value={v.id}>
            {v.size} {v.color} — {v.qty} pcs
          </option>
        ))}
      </select>
      <input
        className={inputCls}
        type="number"
        placeholder={mode === "in" ? "কয় পিস এলো?" : "কয় পিস কমাবেন?"}
        value={qty}
        onChange={(e) => setQty(e.target.value)}
      />
      <input
        className={inputCls}
        placeholder={mode === "in" ? "নোট (যেমন: ইসলামপুর থেকে কেনা)" : "কারণ"}
        value={note}
        onChange={(e) => setNote(e.target.value)}
      />
      <Btn color={mode === "in" ? "green" : "orange"} onClick={() => void submit()}>
        {mode === "in" ? "✅ স্টক বাড়ান" : "✅ স্টক কমান"}
      </Btn>
    </Modal>
  );
}

export default function StockTab() {
  const { db, mutateAndSync } = useShop();
  const { role } = useAuth();
  const staff = role === "staff";
  const [q, setQ] = useState("");
  const [lowOnly, setLowOnly] = useState(false);
  const [show, setShow] = useState<"active" | "inactive" | "all">("active");
  const [editing, setEditing] = useState<Product | null>(null);
  const [adding, setAdding] = useState(false);
  const [move, setMove] = useState<"in" | "out" | null>(null);

  const counts = useMemo(() => {
    const all = db.products;
    return {
      active: all.filter(isActive).length,
      inactive: all.filter((p) => !isActive(p)).length,
      all: all.length,
    };
  }, [db.products]);

  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    let r = db.products.filter((p) =>
      (p.name + " " + p.code + " " + p.cat).toLowerCase().includes(s)
    );
    if (show === "active") r = r.filter(isActive);
    else if (show === "inactive") r = r.filter((p) => !isActive(p));
    if (lowOnly) r = r.filter(isLow);
    return r;
  }, [db.products, q, lowOnly, show]);

  const del = async (p: Product) => {
    if (!confirm(`"${p.name}" ডিলিট করবেন?`)) return;
    await mutateAndSync((d) => {
      d.products = d.products.filter((x) => x.id !== p.id);
      d.moves.unshift({ id: uid(), date: todayBn(), text: `🗑️ ডিলিট: ${p.name}` });
    });
  };

  // Manual serial: array order tai display order (notun sobar upore ase).
  // Up/down chaple pashapashi jon swap hoy + sob device-e same serial jay.
  const moveSerial = async (p: Product, dir: -1 | 1) => {
    const i = db.products.findIndex((x) => x.id === p.id);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= db.products.length) return;
    await mutateAndSync((d) => {
      const a = d.products.findIndex((x) => x.id === p.id);
      const b = a + dir;
      if (a < 0 || b < 0 || b >= d.products.length) return;
      const [it] = d.products.splice(a, 1);
      d.products.splice(b, 0, it);
    });
  };

  return (
    <div>
      <input
        className={inputCls}
        placeholder="🔎 খুঁজুন: ফ্রক, পাঞ্জাবি, কোড..."
        value={q}
        onChange={(e) => setQ(e.target.value)}
      />
      <div className="my-2 flex gap-2">
        <Btn small onClick={() => setAdding(true)}>
          ➕ নতুন ডিজাইন
        </Btn>
        <Btn small color="green" onClick={() => setMove("in")}>
          📥 স্টক ইন
        </Btn>
        <Btn small color="orange" onClick={() => setMove("out")}>
          📤 স্টক আউট
        </Btn>
      </div>
      <label className="text-[13px]">
        <input
          type="checkbox"
          className="mr-1 h-4 w-4 align-middle"
          checked={lowOnly}
          onChange={(e) => setLowOnly(e.target.checked)}
        />
        শুধু লো স্টক দেখান
      </label>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {(
          [
            ["active", `সক্রিয় (${counts.active})`],
            ["inactive", `⏸️ বন্ধ (${counts.inactive})`],
            ["all", `সব (${counts.all})`],
          ] as Array<["active" | "inactive" | "all", string]>
        ).map(([v, l]) => (
          <Btn key={v} small color={show === v ? "pink" : "gray"} onClick={() => setShow(v)}>
            {l}
          </Btn>
        ))}
      </div>
      <p className="my-1 text-xs text-gray-400">
        👆 ছবি দেখে ড্রেস চিনুন • ✏️=নাম/দাম/ছবি বদলান • 📥=নতুন মাল এলে • <b>0 ❌</b> মানে শেষ!
      </p>

      <div className="mt-2">
        {list.length === 0 && <Empty text="কিছু পাওয়া যায়নি" />}
        {list.map((p) => (
          <Card key={p.id} className="mb-3">
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex min-w-0 flex-1 items-center gap-2">
                <ProductImg src={p.img} size={72} />
                <div className="min-w-0 flex-1">
                  <b className="block break-words text-[15px] font-extrabold leading-snug">
                    {p.name} {!isActive(p) && <span className="text-xs font-bold text-gray-400">⏸️ বন্ধ</span>}
                  </b>
                  <small className="block text-gray-400">
                    {p.code} • {p.cat} • বিক্রি ৳{p.sell}
                  </small>
                </div>
              </div>
              {!staff && (
                <div className="ml-auto flex flex-none gap-1">
                  <Btn small color="gray" onClick={() => void moveSerial(p, -1)} title="উপরে তুলুন">
                    ↑
                  </Btn>
                  <Btn small color="gray" onClick={() => void moveSerial(p, 1)} title="নিচে নামান">
                    ↓
                  </Btn>
                  <Btn small color="blue" onClick={() => setEditing(p)}>
                    ✏️
                  </Btn>
                  <Btn small color="red" onClick={() => void del(p)}>
                    🗑️
                  </Btn>
                </div>
              )}
            </div>
            <table className="mt-2 w-full border-collapse text-[13px]">
              <thead>
                <tr className="bg-brand-light">
                  <th className="border border-pink-100 p-1.5">Size</th>
                  <th className="border border-pink-100 p-1.5">Color</th>
                  <th className="border border-pink-100 p-1.5">Stock</th>
                </tr>
              </thead>
              <tbody>
                {p.variants.map((v) => {
                  const inc = incomingOfVariant(db, p.id, v.id);
                  const out = (v.qty || 0) <= 0;
                  return (
                    <tr key={v.id} className="text-center">
                      <td className="border border-pink-100 p-1.5 text-[15px] font-extrabold">{v.size}</td>
                      <td className="border border-pink-100 p-1.5">{v.color}</td>
                      <td
                        className={`border border-pink-100 p-1.5 text-[15px] font-bold ${
                          out ? "bg-red-50 text-red-700" : v.qty <= p.low ? "text-red-700" : "text-green-700"
                        }`}
                      >
                        {out ? (
                          <span className="text-lg font-extrabold">0 ❌</span>
                        ) : (
                          <>
                            {v.qty} pcs
                            {v.qty <= p.low ? " ⚠️" : ""}
                          </>
                        )}
                        {inc > 0 && <small className="text-blue-700"> (+{inc})</small>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <small>
              মোট: <b>{totalQty(p)}</b> pcs
            </small>
          </Card>
        ))}
      </div>

      {adding && <ProductModal product={null} onClose={() => setAdding(false)} />}
      {editing && <ProductModal product={editing} onClose={() => setEditing(null)} />}
      {move && <MoveModal mode={move} onClose={() => setMove(null)} />}
    </div>
  );
}
