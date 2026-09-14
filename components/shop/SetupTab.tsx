"use client";

import { useEffect, useState } from "react";
import { useShop } from "@/hooks/useShop";
import { useAuth } from "@/hooks/useAuth";
import { getSupabase } from "@/lib/supabase";
import { adminApi, steadApi } from "@/lib/api";
import { DEFAULT_SHIP, type Zone } from "@/lib/utils";
import type { Profile } from "@/lib/types";
import { Btn, Card, Empty, inputCls } from "@/components/ui";

function useLocalCreds() {
  const { db, mutate, pushNow } = useShop();
  const [creds, setCreds] = useState({ key: "", secret: "", base: "https://portal.packzy.com/api/v1" });
  // Cloud first (malik 1 bar bosale sob device e), nahole browser backup
  useEffect(() => {
    const c = db.settings?.steadfast;
    if (c?.key) {
      setCreds({ key: c.key, secret: c.secret || "", base: c.base || "https://portal.packzy.com/api/v1" });
      try {
        localStorage.setItem("steadfast_creds", JSON.stringify(c));
      } catch {}
      return;
    }
    try {
      const l = JSON.parse(localStorage.getItem("steadfast_creds") || "{}");
      if (l.key) setCreds({ key: l.key, secret: l.secret || "", base: l.base || "https://portal.packzy.com/api/v1" });
    } catch {}
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [db.settings?.steadfast?.key]);
  const save = () => {
    if (!creds.key.trim() || !creds.secret.trim()) {
      alert("Api-Key + Secret-Key দুটোই দিন");
      return;
    }
    const c = { key: creds.key.trim(), secret: creds.secret.trim(), base: creds.base.replace(/\/$/, "") };
    try {
      localStorage.setItem("steadfast_creds", JSON.stringify(c));
    } catch {}
    mutate((d) => {
      d.settings = d.settings || {};
      d.settings.steadfast = c;
    });
    setTimeout(() => pushNow(), 300);
    alert("✅ সেভ হয়েছে — cloud e, sob device e auto asbe!");
  };
  return { creds, setCreds, save };
}

function TeamCard() {
  const { shopId } = useAuth();
  const [team, setTeam] = useState<Profile[]>([]);
  const [em, setEm] = useState("");
  const [pw, setPw] = useState("");

  const load = async () => {
    try {
      const sb = getSupabase();
      if (!sb || !shopId) return;
      const r = await sb.from("profiles").select("id,email,role,shop_id").eq("shop_id", shopId).order("created_at");
      if (!r.error) setTeam((r.data as Profile[]) || []);
    } catch {}
  };
  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shopId]);

  const create = async () => {
    if (!em.trim() || pw.length < 6) {
      alert("Staff email + ৬+ অক্ষরের password দিন");
      return;
    }
    if (!confirm(`${em.trim()} কে staff বানাবেন?`)) return;
    try {
      await adminApi.createUser({ email: em.trim(), password: pw, role: "staff", shop_id: shopId });
      setEm("");
      setPw("");
      load();
      alert("✅ Staff account তৈরি!");
    } catch (e) {
      alert("❌ " + (e instanceof Error ? e.message : "hoyni") + " (পরে আবার চেষ্টা করুন)");
    }
  };

  const setRole = async (id: string, role: string) => {
    try {
      const sb = getSupabase();
      if (!sb) return;
      const r = await sb.from("profiles").update({ role }).eq("id", id).eq("shop_id", shopId);
      if (r.error) throw new Error(r.error.message);
      load();
    } catch (e) {
      alert("হয়নি: " + (e instanceof Error ? e.message : ""));
    }
  };

  const remove = async (id: string) => {
    if (!confirm("Access বাদ দিবেন?")) return;
    try {
      const sb = getSupabase();
      if (!sb) return;
      const r = await sb.from("profiles").delete().eq("id", id).eq("shop_id", shopId);
      if (r.error) throw new Error(r.error.message);
      load();
    } catch (e) {
      alert("হয়নি: " + (e instanceof Error ? e.message : ""));
    }
  };

  return (
    <Card className="mt-3">
      <h3 className="font-bold">👥 Team (শুধু মালিক)</h3>
      <div className="flex gap-2">
        <input className={inputCls} type="email" placeholder="Staff email" value={em} onChange={(e) => setEm(e.target.value)} />
        <input className={inputCls} placeholder="Password ৬+" value={pw} onChange={(e) => setPw(e.target.value)} />
      </div>
      <Btn small color="green" onClick={create}>
        ➕ Staff account বানান
      </Btn>
      <div className="mt-2 text-sm">
        {team.map((m) => (
          <div key={m.id} className="mt-1.5 rounded-[10px] bg-pink-50 p-2">
            👤 {m.email} — <b>{m.role}</b>{" "}
            <button onClick={() => setRole(m.id, m.role === "owner" ? "staff" : "owner")}>
              {m.role === "owner" ? "staff করো" : "owner করো"}
            </button>{" "}
            <button onClick={() => remove(m.id)}>✕</button>
          </div>
        ))}
        {team.length === 0 && <Empty text="Team khali" />}
      </div>
    </Card>
  );
}

function BdCourierCard() {
  const { db, mutate, pushNow } = useShop();
  const [key, setKey] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const c = (db.settings as { bdcourier?: { key: string } } | undefined)?.bdcourier?.key;
    if (c) {
      setKey(c);
      try {
        localStorage.setItem("bdcourier_key", c);
      } catch {}
      return;
    }
    try {
      const l = localStorage.getItem("bdcourier_key") || "";
      if (l) setKey(l);
    } catch {}
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [(db.settings as { bdcourier?: { key: string } } | undefined)?.bdcourier?.key]);
  const save = () => {
    const k = key.trim();
    if (!k) {
      alert("BD Courier API Key দিন (dashboard → API Documentation থেকে copy)");
      return;
    }
    try {
      localStorage.setItem("bdcourier_key", k);
    } catch {}
    mutate((d) => {
      d.settings = d.settings || {};
      (d.settings as { bdcourier?: { key: string } }).bdcourier = { key: k };
    });
    setTimeout(() => pushNow(), 300);
    setMsg("✅ সেভ হয়েছে — সব device-e auto যাবে!");
  };
  const test = async () => {
    const k = key.trim();
    if (!k) {
      alert("আগে API Key বসান");
      return;
    }
    const ph = prompt("Test phone (11 digit, 01XXXXXXXXX):", "01705028098") || "";
    if (!/^01\d{9}$/.test(ph.trim())) {
      alert("11 digit নম্বর দিন");
      return;
    }
    setBusy(true);
    setMsg("⏳ চেক হচ্ছে...");
    try {
      const r = await fetch("/api/fraud-check", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone: ph.trim(), bdcourierKey: k }),
        cache: "no-store",
      });
      const j = (await r.json().catch(() => ({}))) as Record<string, unknown>;
      try {
        console.log("[fraud-test]", r.status, j);
      } catch {}
      if (r.ok && (j as { ok?: boolean }).ok) {
        const jj = j as { total?: number; rate?: number; source?: string };
        setMsg(`✅ Connected! মোট ${jj.total} • সফল ${jj.rate}% (via ${jj.source})`);
      } else if (j && (j as { service?: string }).service === "fraud-check") {
        setMsg(`✅ Backend live, kintu POST fail (HTTP ${r.status}). Phone/key আবার দিন।`);
      } else if (j && typeof j.message === "string" && /webhook/i.test(j.message as string)) {
        // webhook-er reply fraud-check-e asha manei purano backend live (notun route deploy hoyni)
        setMsg(
          `❌ পুরনো backend live আছে! GitHub push + Vercel Redeploy করুন (HTTP ${r.status}), তারপর আবার Test চাপুন।`
        );
      } else {
        setMsg(`❌ হয়নি (HTTP ${r.status}): ${String((j as { error?: string; message?: string }).error || (j as { message?: string }).message || "unknown").slice(0, 120)}`);
      }
    } catch (e) {
      setMsg(`❌ network: ${String(e).slice(0, 100)}`);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card className="mt-3 border-2 border-green-200">
      <h3 className="font-bold">🛡️ Fraud Check (BD Courier)</h3>
      <p className="text-xs text-gray-500">
        BD Courier dashboard → API Documentation থেকে API Key copy করে বসান। অর্ডারে 11-digit নম্বর দিলেই auto report আসবে।
      </p>
      <input
        className={inputCls}
        placeholder="API Key (Bearer ...)"
        type="password"
        value={key}
        onChange={(e) => setKey(e.target.value.trim())}
      />
      <div className="flex gap-1.5">
        <Btn small color="blue" onClick={save}>
          💾 সেভ
        </Btn>
        <Btn small color="green" onClick={test}>
          {busy ? "⏳..." : "🔍 Test"}
        </Btn>
      </div>
      {msg && <div className="mt-1 text-sm">{msg}</div>}
    </Card>
  );
}

export default function SetupTab() {
  const { db, mutate, pushNow, cloudMsg } = useShop();
  const { userEmail, role, shopId, logout } = useAuth();
  const { creds, setCreds, save } = useLocalCreds();
  const [bal, setBal] = useState("");
  const ship = { ...DEFAULT_SHIP, ...(db.settings?.ship || {}) };
  const [sv, setSv] = useState<Record<string, string>>({});
  const shipVal = (k: string, f: "cost" | "fee") =>
    sv[k + f] ?? String(ship[k as Zone]?.[f] ?? "");

  const saveShip = () => {
    const g = (k: string, f: "cost" | "fee", fb: number) => {
      const v = parseInt(sv[k + f] ?? "");
      return Math.max(0, isNaN(v) ? fb : v);
    };
    mutate((d) => {
      d.settings = d.settings || {};
      d.settings.ship = {
        inside: { cost: g("inside", "cost", 80), fee: g("inside", "fee", 80) },
        sub: { cost: g("sub", "cost", 100), fee: g("sub", "fee", 100) },
        outside: { cost: g("outside", "cost", 115), fee: g("outside", "fee", 130) },
      };
    });
    setSv({});
    alert("✅ ডেলিভারি চার্জ সেভ!");
  };

  const balance = async () => {
    const j = await steadApi("/get_balance", "GET");
    if (j) {
      const v = (j as { current_balance?: number }).current_balance ?? JSON.stringify(j).slice(0, 100);
      setBal(`💰 ব্যালেন্স: ${v}`);
    } else setBal("ব্যর্থ — key চেক করুন");
  };

  const download = (name: string, text: string, type: string) => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([text], { type }));
    a.download = name;
    a.click();
  };

  const exportAll = () =>
    download(`baby-stock-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(db, null, 2), "application/json");

  const importAll = (f: File | undefined) => {
    if (!f) return;
    const r = new FileReader();
    r.onload = () => {
      try {
        const d = JSON.parse(String(r.result));
        if (!d.products || !d.orders) throw new Error("bad");
        mutate((x) => {
          x.products = d.products;
          x.orders = d.orders;
          x.moves = d.moves || [];
          x.ads = d.ads || [];
          x.notifs = d.notifs || [];
          x.settings = d.settings || {};
        });
        alert("✅ লোড হয়েছে!");
      } catch {
        alert("ফাইল ঠিক নেই");
      }
    };
    r.readAsText(f);
  };

  const shareWA = () => {
    let txt = `🧸 *বেবি শপ স্টক আপডেট* ${new Date().toLocaleDateString("bn-BD")}\n`;
    txt += `মোট ডিজাইন: ${db.products.length}\n\n`;
    db.products.forEach((p) => {
      const t = p.variants.reduce((a, v) => a + v.qty, 0);
      txt += `▪️ ${p.name} - মোট ${t} pcs\n`;
      p.variants.forEach((v) => {
        txt += `   ${v.size} ${v.color}: ${v.qty} pcs${v.qty <= p.low ? " ⚠️শেষ!" : ""}\n`;
      });
    });
    window.open("https://wa.me/?text=" + encodeURIComponent(txt), "_blank");
  };

  const exportCSV = () => {
    let csv = "Product,Code,Size,Color,Qty,Sell\n";
    db.products.forEach((p) =>
      p.variants.forEach((v) => {
        csv += `"${p.name}","${p.code}","${v.size}","${v.color}",${v.qty},${p.sell}\n`;
      })
    );
    download("stock.csv", csv, "text/csv");
  };

  const botJSON = () =>
    download(
      "bot-stock.json",
      JSON.stringify(
        {
          updated: new Date().toISOString(),
          products: db.products.map((p) => ({
            name: p.name,
            code: p.code,
            price: p.sell,
            variants: p.variants.map((v) => ({ size: v.size, color: v.color, qty: v.qty, available: v.qty > 0 })),
          })),
        },
        null,
        2
      ),
      "application/json"
    );

  return (
    <div>
      <Card>
        <h3 className="font-bold">👤 Account + Team</h3>
        <p className="text-[13px]">
          Login: <b>{userEmail || "-"}</b>
          <br />
          ভূমিকা: <b>{role === "owner" ? "👑 মালিক" : role === "admin" ? "🔧 সাপোর্ট" : "🧑‍💼 স্টাফ"}</b>
        </p>
        <Btn small color="red" onClick={() => logout()}>
          Logout
        </Btn>
      </Card>

      <TeamCard />

      <Card className="mt-3 border-2 border-blue-200">
        <h3 className="font-bold">🚚 Steadfast সংযোগ</h3>
        <p className="text-xs text-gray-500">Steadfast অ্যাপের সেটিংস থেকে Api-Key + Secret-Key কপি করে বসান।</p>
        <input className={inputCls} placeholder="Api-Key" value={creds.key} onChange={(e) => setCreds({ ...creds, key: e.target.value })} />
        <input
          className={inputCls}
          placeholder="Secret-Key"
          type="password"
          value={creds.secret}
          onChange={(e) => setCreds({ ...creds, secret: e.target.value })}
        />
        <div className="flex gap-1.5">
          <Btn small color="blue" onClick={save}>
            💾 সেভ
          </Btn>
          <Btn small color="green" onClick={balance}>
            💰 ব্যালেন্স
          </Btn>
        </div>
        {bal && <div className="mt-1 text-sm">{bal}</div>}
      </Card>

      <BdCourierCard />

      <Card className="mt-3 border-2 border-orange-200">
        <h3 className="font-bold">🚚 ডেলিভারি চার্জ সেটিং</h3>
        {(
          [
            ["inside", "ঢাকা-ভেতর"],
            ["sub", "সাব-ঢাকা"],
            ["outside", "বাইরে"],
          ] as Array<[Zone, string]>
        ).map(([z, l]) => (
          <div key={z} className="flex gap-2">
            <div className="flex-1">
              <small>{l} খরচ ৳</small>
              <input
                className={inputCls}
                type="number"
                placeholder={String(ship[z].cost)}
                value={sv[z + "cost"] ?? ""}
                onChange={(e) => setSv((s) => ({ ...s, [z + "cost"]: e.target.value }))}
              />
            </div>
            <div className="flex-1">
              <small>ফি (কাস্টমার) ৳</small>
              <input
                className={inputCls}
                type="number"
                placeholder={String(ship[z].fee)}
                value={sv[z + "fee"] ?? ""}
                onChange={(e) => setSv((s) => ({ ...s, [z + "fee"]: e.target.value }))}
              />
            </div>
          </div>
        ))}
        <Btn color="orange" onClick={saveShip}>
          💾 সেভ
        </Btn>
      </Card>

      <Card className="mt-3">
        <h3 className="font-bold">☁️ Sync</h3>
        <p className="text-sm">{cloudMsg}</p>
        <p className="text-xs text-gray-400">দোকান: {shopId || "-"}</p>
        <Btn small color="blue" onClick={() => pushNow()}>
          🔄 এখনই Sync
        </Btn>
      </Card>

      <Card className="mt-3">
        <h3 className="font-bold">🤖 চ্যাটবট</h3>
        <Btn small color="blue" onClick={botJSON}>
          🤖 চ্যাটবট ফাইল নিন
        </Btn>
      </Card>

      <Card className="mt-3">
        <h3 className="font-bold">💾 ব্যাকআপ</h3>
        <div className="space-y-2">
          <Btn color="blue" onClick={exportAll}>
            📥 Export
          </Btn>
          <label className="block rounded-[10px] bg-gray-200 p-3 text-center text-[15px] font-bold text-gray-800">
            📤 Import
            <input type="file" accept=".json" className="hidden" onChange={(e) => importAll(e.target.files?.[0])} />
          </label>
          <Btn color="green" onClick={shareWA}>
            📲 WhatsApp সামারি
          </Btn>
          <Btn color="gray" onClick={exportCSV}>
            📊 Excel/CSV
          </Btn>
          <Btn onClick={() => window.print()}>🖨️ প্রিন্ট</Btn>
        </div>
      </Card>

      <Card className="mt-3">
        <h3 className="font-bold">📜 হিস্ট্রি</h3>
        <div className="max-h-[300px] overflow-auto text-[13px]">
          {db.moves.slice(0, 100).map((m) => (
            <div key={m.id}>
              • {m.date} — {m.text}
            </div>
          ))}
        </div>
        <Btn
          small
          color="red"
          onClick={() => {
            if (confirm("সব ডাটা মুছে ডেমো আনবেন?") && confirm("Sotti? Cloud eo khali hobe!")) {
              try {
                localStorage.clear();
              } catch {}
              location.reload();
            }
          }}
        >
          Reset / ডেমো
        </Btn>
      </Card>

      <Card className="mt-3">
        <h3 className="font-bold">💬 Messenger Quick Reply</h3>
        <p className="text-xs text-gray-500">Ekhon Orders tab er upore ache — okhane use korun.</p>
        <p className="mt-1 text-xs text-gray-500">
          প্রতিদিন অনেক পার্সেল গেলে Steadfast থেকে auto-update আসবে।
        </p>
      </Card>
    </div>
  );
}

