"use client";

import { useRef, useState } from "react";
import { useShop } from "@/hooks/useShop";
import type { Product, Variant } from "@/lib/types";
import { todayBn, uid, normSize } from "@/lib/utils";
import { compressImage } from "@/lib/image";
import { Btn, Modal, inputCls } from "@/components/ui";
import ProductImg from "@/components/shared/ProductImg";

interface Row {
  vid: string;
  size: string;
  color: string;
  qty: number;
}

const CATS = ["ফ্রক", "পাঞ্জাবি", "রম্পার", "সেট", "শীতের পোশাক", "অন্যান্য"];

export default function ProductModal({
  product,
  onClose,
}: {
  product: Product | null;
  onClose: () => void;
}) {
  const { mutateAndSync } = useShop();
  const isEdit = !!product;
  const [name, setName] = useState(product?.name || "");
  const [code, setCode] = useState(product?.code || "");
  const [cat, setCat] = useState(product?.cat || CATS[0]);
  const [buy, setBuy] = useState(product?.buy?.toString() || "");
  const [sell, setSell] = useState(product?.sell?.toString() || "");
  const [low, setLow] = useState((product?.low ?? 5).toString());
  const [rows, setRows] = useState<Row[]>(
    product && product.variants.length
      ? product.variants.map((v) => ({ vid: v.id, size: v.size, color: v.color, qty: v.qty }))
      : [
          { vid: uid(), size: "", color: "", qty: 10 },
          { vid: uid(), size: "", color: "", qty: 10 },
        ]
  );
  const [img, setImg] = useState(product?.img || "");
  const [active, setActive] = useState(product?.active !== false);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const setRow = (i: number, k: keyof Row, val: string | number) => {
    setRows((rs) => rs.map((r, j) => (j === i ? { ...r, [k]: val } : r)));
  };

  const pick = async (f: File | undefined) => {
    if (!f) return;
    setBusy(true);
    try {
      setImg(await compressImage(f));
    } catch {
      alert("ছবি পড়া যায়নি, আরেকটা দিন");
    }
    setBusy(false);
  };

  const save = async () => {
    if (busy) {
      alert("ছবি ready হচ্ছে, ২ সেকেন্ড পরে সেভ দিন");
      return;
    }
    const nm = name.trim();
    if (!nm) {
      alert("ড্রেসের নাম দিন");
      return;
    }
    if (!rows.length) {
      alert("অন্তত ১টা Size যোগ করুন");
      return;
    }
    const vars: Variant[] = rows.map((r) => ({
      id: r.vid || uid(),
      size: normSize(r.size),
      color: r.color.trim(),
      qty: parseInt(String(r.qty)) || 0,
    }));
    const total = vars.reduce((a, v) => a + v.qty, 0);
    // cloud-confirm na howa porjonto wait — nahole reload-e chobi/edit harabe
    await mutateAndSync((d) => {
      if (isEdit && product) {
        const p = d.products.find((x) => x.id === product.id);
        if (!p) return;
        p.name = nm;
        p.code = code.trim() || "NO-CODE";
        p.cat = cat;
        p.buy = +buy || 0;
        p.sell = +sell || 0;
        p.low = +low || 5;
        p.variants = vars;
        p.img = img;
        p.active = active;
        d.moves.unshift({ id: uid(), date: todayBn(), text: `✏️ আপডেট: ${nm} (এখন ${total} pcs)` });
      } else {
        d.products.unshift({
          id: uid(),
          name: nm,
          code: code.trim() || "NO-CODE",
          cat,
          buy: +buy || 0,
          sell: +sell || 0,
          low: +low || 5,
          variants: vars,
          img,
          active,
        });
        d.moves.unshift({ id: uid(), date: todayBn(), text: `➕ নতুন ডিজাইন: ${nm} (${total} pcs)` });
      }
    });
    onClose();
    alert(isEdit ? "✅ আপডেট হয়েছে!" : "✅ সেভ হয়েছে!");
  };

  return (
    <Modal title={isEdit ? "✏️ ডিজাইন এডিট করুন" : "➕ নতুন ডিজাইন যোগ করুন"} onClose={onClose}>
      <input className={inputCls} placeholder="ড্রেসের নাম * যেমন: বেবি ফ্রক - ফুল" value={name} onChange={(e) => setName(e.target.value)} />
      <input className={inputCls} placeholder="কোড / SKU যেমন: FRK-01" value={code} onChange={(e) => setCode(e.target.value)} />

      <div className="flex items-center gap-2">
        <ProductImg src={img} size={64} />
        <div className="flex-1">
          <Btn small color="blue" onClick={() => fileRef.current?.click()}>
            {busy ? "⏳..." : "📷 ছবি দিন"}
          </Btn>
          {img ? (
            <Btn small color="gray" className="ml-1" onClick={() => setImg("")}>
              ছবি বাদ
            </Btn>
          ) : null}
          <div className="text-xs text-gray-400">ছবি থাকলে নাম মনে রাখতে হবে না!</div>
        </div>
      </div>
      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => pick(e.target.files?.[0])}
      />

      <div className="flex gap-2">
        <select className={inputCls} value={cat} onChange={(e) => setCat(e.target.value)}>
          {CATS.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
        <input
          className={inputCls}
          type="number"
          placeholder="লো লিমিট (5)"
          value={low}
          onChange={(e) => setLow(e.target.value)}
        />
      </div>
      <div className="flex gap-2">
        <input className={inputCls} type="number" placeholder="কেনা দাম ৳" value={buy} onChange={(e) => setBuy(e.target.value)} />
        <input className={inputCls} type="number" placeholder="বিক্রি দাম ৳ *" value={sell} onChange={(e) => setSell(e.target.value)} />
      </div>
      <label className="mt-1 block text-[13px]">
        <input
          type="checkbox"
          className="mr-1 h-4 w-4 align-middle"
          checked={active}
          onChange={(e) => setActive(e.target.checked)}
        />{" "}
        ✅ চালু আছে (বন্ধ করলে স্টক/অর্ডারে দেখাবে না, পরে আবার চালু করা যাবে)
      </label>

      <h3 className="mt-2 text-sm font-bold">Size / Color + Qty</h3>
      {rows.map((r, i) => (
        <div key={r.vid} className="flex items-center gap-1.5">
          <input className={inputCls} placeholder="Size" value={r.size} onChange={(e) => setRow(i, "size", e.target.value)} />
          <input className={inputCls} placeholder="Color" value={r.color} onChange={(e) => setRow(i, "color", e.target.value)} />
          <input
            className={inputCls}
            type="number"
            placeholder="Qty"
            value={r.qty}
            onChange={(e) => setRow(i, "qty", e.target.value === "" ? "" as unknown as number : +e.target.value)}
          />
          <button
            onClick={() => setRows((rs) => rs.filter((_, j) => j !== i))}
            className="h-10 w-8 flex-none rounded-lg bg-red-50 text-[15px] text-red-600"
            aria-label="row bad"
          >
            ✕
          </button>
        </div>
      ))}
      <Btn small color="gray" onClick={() => setRows((rs) => [...rs, { vid: uid(), size: "", color: "", qty: 10 }])}>
        + আরেকটা Size যোগ
      </Btn>
      <div className="mt-2">
        <Btn onClick={save}>{isEdit ? "💾 আপডেট করুন" : "✅ সেভ করুন"}</Btn>
      </div>
    </Modal>
  );
}
