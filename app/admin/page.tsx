"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Providers from "@/components/Providers";
import { useAuth } from "@/hooks/useAuth";
import { adminApi } from "@/lib/api";
import type { Profile } from "@/lib/types";
import { Btn, Card, Empty, Spinner, inputCls } from "@/components/ui";

/**
 * System admin panel — sudhu admin role dekhte pare (server eo check hoy).
 * Kaje: dokan banano/bad, user (malik/staff/admin) banano/bad.
 * App er kothao link nai — address bar e /admin likhe dhukte hoy.
 */
interface ShopRow {
  id: string;
  owner_id: string | null;
  updated_at?: number;
}

const ROLE_BN: Record<string, string> = { admin: "অ্যাডমিন", owner: "মালিক", staff: "স্টাফ" };

function Panel() {
  const { ready, authed, role } = useAuth();
  const router = useRouter();
  const [users, setUsers] = useState<Profile[]>([]);
  const [shops, setShops] = useState<ShopRow[]>([]);
  const [emails, setEmails] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState("");
  const [em, setEm] = useState("");
  const [pw, setPw] = useState("");
  const [rl, setRl] = useState("staff");
  const [sh, setSh] = useState("");
  const [code, setCode] = useState("");
  const [ownerEm, setOwnerEm] = useState("");

  useEffect(() => {
    if (ready && !authed) router.replace("/login");
  }, [ready, authed, router]);

  const load = useCallback(async () => {
    try {
      setMsg("⏳ আনছি...");
      const [u, s] = await Promise.all([
        adminApi.users(),
        adminApi.shops() as Promise<{ shops: ShopRow[]; emails: Record<string, string> }>,
      ]);
      setUsers((u as Profile[]) || []);
      setShops(s.shops || []);
      setEmails(s.emails || {});
      setMsg("");
    } catch (e) {
      setMsg("❌ " + (e instanceof Error ? e.message : "লোড হয়নি"));
    }
  }, []);

  useEffect(() => {
    if (ready && authed && role === "admin") load();
  }, [ready, authed, role, load]);

  if (!ready) return <Spinner />;
  if (!authed) return <Spinner text="ঢুকছি..." />;
  if (role !== "admin")
    return (
      <main className="mx-auto max-w-xl px-4 pb-16 pt-10">
        <Card>
          <b>⛔ শুধু সিস্টেম অ্যাডমিনের জায়গা</b>
          <p className="mt-1 text-sm text-gray-500">দোকানের কাজ করতে /app এ যান।</p>
        </Card>
      </main>
    );

  const createUser = async () => {
    if (!em.trim() || pw.length < 6) {
      alert("Email + ৬+ অক্ষরের password দিন");
      return;
    }
    if (rl !== "admin" && !sh.trim()) {
      alert("মালিক/স্টাফের জন্য দোকান কোড লাগবে");
      return;
    }
    if (!confirm(`${em.trim()} কে ${ROLE_BN[rl] || rl} বানাবেন?${sh.trim() ? ` (দোকান: ${sh.trim()})` : ""}`)) return;
    try {
      await adminApi.createUser({ email: em.trim(), password: pw, role: rl, shop_id: sh.trim() || null });
      setEm("");
      setPw("");
      setSh("");
      load();
      alert("✅ ইউজার তৈরি!");
    } catch (e) {
      alert("❌ " + (e instanceof Error ? e.message : "hoyni"));
    }
  };

  const removeUser = async (u: Profile) => {
    if (!confirm(`${u.email} কে বাদ দিবেন? (লগইন বন্ধ হবে)`)) return;
    try {
      await adminApi.deleteUser(u.id);
      load();
    } catch (e) {
      alert("❌ " + (e instanceof Error ? e.message : "hoyni"));
    }
  };

  const createShop = async () => {
    if (!code.trim()) {
      alert("দোকান কোড দিন (english, space ছাড়া)");
      return;
    }
    if (!confirm(`দোকান বানাবেন: ${code.trim()}${ownerEm.trim() ? ` (মালিক: ${ownerEm.trim()})` : ""}?`)) return;
    try {
      await adminApi.createShop({ id: code.trim(), owner_email: ownerEm.trim() || null });
      setCode("");
      setOwnerEm("");
      load();
      alert("✅ দোকান তৈরি!");
    } catch (e) {
      alert("❌ " + (e instanceof Error ? e.message : "hoyni"));
    }
  };

  const removeShop = async (id: string) => {
    if (!confirm(`${id} বাদ দিবেন?\n\n⚠️ সব স্টক/অর্ডার DATA MUCHE JABE!`)) return;
    if (!confirm("সত্যি সত্যি বাদ? (শেষ সুযোগ)")) return;
    try {
      await adminApi.deleteShop(id);
      load();
    } catch (e) {
      alert("❌ " + (e instanceof Error ? e.message : "hoyni"));
    }
  };

  return (
    <main className="mx-auto max-w-xl px-4 pb-16 pt-6">
      <header className="rounded-2xl bg-black p-5 text-white shadow">
        <h1 className="text-xl font-extrabold">🛡️ সিস্টেম অ্যাডমিন</h1>
        <p className="mt-1 text-sm opacity-80">দোকান + ইউজার ম্যানেজমেন্ট (শুধু আপনার জন্য)</p>
      </header>
      {msg ? <p className="py-2 text-center text-sm text-gray-500">{msg}</p> : null}

      <Card className="mt-3">
        <h3 className="font-bold">🏪 দোকান ({shops.length}টা)</h3>
        <div className="flex gap-2">
          <input className={inputCls} placeholder="দোকান কোড (english)" value={code} onChange={(e) => setCode(e.target.value)} />
          <input className={inputCls} placeholder="মালিকের email (ঐচ্ছিক)" value={ownerEm} onChange={(e) => setOwnerEm(e.target.value)} />
        </div>
        <Btn small color="green" onClick={createShop}>
          ➕ দোকান বানান
        </Btn>
        <div className="mt-2 text-sm">
          {shops.map((s) => (
            <div key={s.id} className="mt-1.5 rounded-[10px] bg-pink-50 p-2">
              🏪 <b>{s.id}</b> — মালিক: {s.owner_id ? emails[s.owner_id] || "?" : "(খালি)"}{" "}
              <button className="font-bold text-red-700" onClick={() => removeShop(s.id)}>
                বাদ দিন
              </button>
            </div>
          ))}
          {shops.length === 0 && <Empty text="দোকান নেই" />}
        </div>
      </Card>

      <Card className="mt-3">
        <h3 className="font-bold">👥 ইউজার ({users.length} জন)</h3>
        <div className="flex gap-2">
          <input className={inputCls} type="email" placeholder="Email" value={em} onChange={(e) => setEm(e.target.value)} />
          <input className={inputCls} type="password" placeholder="Password ৬+" value={pw} onChange={(e) => setPw(e.target.value)} />
        </div>
        <div className="flex gap-2">
          <select className={inputCls} value={rl} onChange={(e) => setRl(e.target.value)}>
            <option value="staff">স্টাফ</option>
            <option value="owner">মালিক</option>
            <option value="admin">অ্যাডমিন</option>
          </select>
          <input className={inputCls} placeholder="দোকান কোড" value={sh} onChange={(e) => setSh(e.target.value)} />
        </div>
        <Btn small color="green" onClick={createUser}>
          ➕ ইউজার বানান
        </Btn>
        <div className="mt-2 text-sm">
          {users.map((u) => (
            <div key={u.id} className="mt-1.5 rounded-[10px] bg-pink-50 p-2">
              👤 {u.email} — <b>{ROLE_BN[u.role] || u.role}</b> • {u.shop_id || "(দোকান নাই)"}{" "}
              <button className="font-bold text-red-700" onClick={() => removeUser(u)}>
                বাদ দিন
              </button>
            </div>
          ))}
          {users.length === 0 && <Empty text="ইউজার নেই" />}
        </div>
      </Card>
    </main>
  );
}

export default function AdminPage() {
  return (
    <Providers>
      <Panel />
    </Providers>
  );
}
