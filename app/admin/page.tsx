"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Providers from "@/components/Providers";
import { useAuth } from "@/hooks/useAuth";
import { adminApi } from "@/lib/api";
import type { Profile } from "@/lib/types";
import { Btn, Card, Empty, Spinner, Stat, inputCls } from "@/components/ui";

/**
 * System SaaS admin panel — sudhu admin role (server eo check hoy).
 * App er kothao link nai — address bar e /admin likhe dhukte hoy.
 * Kaj: dashboard summary, dokan (tenant) CRUD, user CRUD + role/dokan change.
 */
interface ShopRow {
  id: string;
  owner_id: string | null;
  updated_at?: number;
}

type Tab = "dash" | "shops" | "users";

const ROLE_BN: Record<string, string> = { admin: "অ্যাডমিন", owner: "মালিক", staff: "স্টাফ" };

function timeBn(ts?: number) {
  if (!ts) return "-";
  try {
    return new Date(ts).toLocaleString("bn-BD", { dateStyle: "medium", timeStyle: "short" });
  } catch {
    return "-";
  }
}

function Panel() {
  const { ready, authed, role, logout } = useAuth();
  const router = useRouter();
  const [tab, setTab] = useState<Tab>("dash");
  const [users, setUsers] = useState<Profile[]>([]);
  const [shops, setShops] = useState<ShopRow[]>([]);
  const [emails, setEmails] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState("");
  const [userErr, setUserErr] = useState("");
  const [shopErr, setShopErr] = useState("");
  const [q, setQ] = useState("");
  const [roleF, setRoleF] = useState("");
  // create user
  const [em, setEm] = useState("");
  const [pw, setPw] = useState("");
  const [rl, setRl] = useState("staff");
  const [sh, setSh] = useState("");
  // create shop
  const [code, setCode] = useState("");
  const [ownerEm, setOwnerEm] = useState("");
  // edit shop (malik bodlano)
  const [shopEdit, setShopEdit] = useState<string | null>(null);
  const [shopOwnerEm, setShopOwnerEm] = useState("");
  // edit user
  const [editId, setEditId] = useState<string | null>(null);
  const [editRole, setEditRole] = useState("staff");
  const [editShop, setEditShop] = useState("");

  useEffect(() => {
    if (ready && !authed) router.replace("/login");
  }, [ready, authed, router]);

  const load = useCallback(async () => {
    // ekta fail holeo arekta dekhabe (Promise.allSettled) + alada karon
    setMsg("⏳ আনছি...");
    setUserErr("");
    setShopErr("");
    const [u, s] = await Promise.allSettled([
      adminApi.users(),
      adminApi.shops() as Promise<{ shops: ShopRow[]; emails: Record<string, string> }>,
    ]);
    if (u.status === "fulfilled") {
      setUsers((u.value as Profile[]) || []);
    } else {
      setUsers([]);
      setUserErr(String((u.reason as Error)?.message || u.reason || "লোড হয়নি"));
    }
    if (s.status === "fulfilled") {
      setShops(s.value.shops || []);
      setEmails(s.value.emails || {});
    } else {
      setShops([]);
      setEmails({});
      setShopErr(String((s.reason as Error)?.message || s.reason || "লোড হয়নি"));
    }
    setMsg("");
  }, []);

  useEffect(() => {
    if (ready && authed && role === "admin") load();
  }, [ready, authed, role, load]);

  const stats = useMemo(() => {
    const owners = users.filter((u) => u.role === "owner").length;
    const staff = users.filter((u) => u.role === "staff").length;
    const admins = users.filter((u) => u.role === "admin").length;
    const teamOf = (shop: string) => users.filter((u) => u.shop_id === shop).length;
    return { owners, staff, admins, teamOf };
  }, [users]);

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

  const filteredShops = shops.filter((s) => {
    const hay = (s.id + " " + (s.owner_id ? emails[s.owner_id] || "" : "")).toLowerCase();
    return !q.trim() || hay.includes(q.trim().toLowerCase());
  });
  const filteredUsers = users.filter((u) => {
    if (roleF && u.role !== roleF) return false;
    const hay = ((u.email || "") + " " + (u.shop_id || "")).toLowerCase();
    return !q.trim() || hay.includes(q.trim().toLowerCase());
  });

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

  const saveUserEdit = async (u: Profile) => {
    if (editRole !== "admin" && !editShop.trim()) {
      alert("মালিক/স্টাফের জন্য দোকান কোড লাগবে");
      return;
    }
    if (!confirm(`${u.email} → ${ROLE_BN[editRole]}${editShop.trim() ? ` (${editShop.trim()})` : ""}?`)) return;
    try {
      await adminApi.updateUser({ uid: u.id, role: editRole, shop_id: editShop.trim() || null });
      setEditId(null);
      load();
      alert("✅ আপডেট হয়েছে!");
    } catch (e) {
      alert("❌ " + (e instanceof Error ? e.message : "hoyni"));
    }
  };

  const removeUser = async (u: Profile) => {
    if (!confirm(`${u.email} কে বাদ দিবেন? (লগইন বন্ধ হবে)`)) return;
    try {
      await adminApi.deleteUser(u.id);
      if (editId === u.id) setEditId(null);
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
      alert("✅ দোকান তৈরি! এবার মালিকের login বানান/লিংক করুন।");
    } catch (e) {
      alert("❌ " + (e instanceof Error ? e.message : "hoyni"));
    }
  };

  const removeShop = async (id: string) => {
    if (!confirm(`${id} বাদ দিবেন?\n\n⚠️ সব স্টক/অর্ডার DATA MUCHE JABE!`)) return;
    if (!confirm("সত্যি সত্যি বাদ? (শেষ সুযোগ)")) return;
    try {
      await adminApi.deleteShop(id);
      if (shopEdit === id) setShopEdit(null);
      load();
    } catch (e) {
      alert("❌ " + (e instanceof Error ? e.message : "hoyni"));
    }
  };

  const saveShopEdit = async (id: string) => {
    if (
      !confirm(
        `${id} এর মালিক বদলে ${shopOwnerEm.trim() || "(খালি)"} করবেন?\n(আগের মালিক স্টাফ হয়ে যাবে)`
      )
    )
      return;
    try {
      await adminApi.updateShop({ id, owner_email: shopOwnerEm.trim() || null });
      setShopEdit(null);
      load();
      alert("✅ মালিক বদলে গেছে!");
    } catch (e) {
      alert("❌ " + (e instanceof Error ? e.message : "hoyni"));
    }
  };

  return (
    <main className="mx-auto max-w-xl px-4 pb-16 pt-6">
      <header className="rounded-2xl bg-black p-5 text-white shadow">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h1 className="text-xl font-extrabold">🛡️ সিস্টেম অ্যাডমিন</h1>
            <p className="mt-1 text-sm opacity-80">দোকান + ইউজার ম্যানেজমেন্ট (শুধু আপনার জন্য)</p>
          </div>
          <button
            onClick={() => logout()}
            className="flex-none rounded-full bg-white/20 px-3 py-1.5 text-[13px] font-bold active:scale-95"
          >
            Logout
          </button>
        </div>
      </header>

      <nav className="mt-3 flex gap-1.5">
        {(
          [
            ["dash", "📊", "সারসংক্ষেপ"],
            ["shops", "🏪", "দোকান"],
            ["users", "👥", "ইউজার"],
          ] as Array<[Tab, string, string]>
        ).map(([t, icon, label]) => (
          <Btn key={t} small color={tab === t ? "pink" : "gray"} onClick={() => { setTab(t); setQ(""); setRoleF(""); }} className="flex-1">
            {icon} {label}
          </Btn>
        ))}
      </nav>

      {msg ? <p className="py-2 text-center text-sm text-gray-500">{msg}</p> : null}

      {tab === "dash" && (
        <div className="mt-3">
          <div className="grid grid-cols-2 gap-2.5">
            <Stat num={shops.length} label="মোট দোকান" />
            <Stat num={users.length} label="মোট ইউজার" />
            <Stat num={stats.owners} label="👑 মালিক" />
            <Stat num={stats.staff} label="🧑‍💼 স্টাফ" />
          </div>
          <Card className="mt-3">
            <h3 className="font-bold">🕒 সাম্প্রতিক দোকান</h3>
            {shops.slice(0, 5).map((s) => (
              <div key={s.id} className="mt-1.5 rounded-[10px] bg-pink-50 p-2 text-sm">
                🏪 <b>{s.id}</b> — {s.owner_id ? emails[s.owner_id] || "?" : "(মালিক নাই)"} • 👥 {stats.teamOf(s.id)} জন
                <br />
                <small className="text-gray-400">সিংক: {timeBn(s.updated_at)}</small>
              </div>
            ))}
            {shops.length === 0 && <Empty text="দোকান নেই — দোকান ট্যাবে বানান" />}
          </Card>
        </div>
      )}

      {tab === "shops" && (
        <Card className="mt-3">
          <h3 className="font-bold">🏪 দোকান ({filteredShops.length}/{shops.length})</h3>
          {shopErr ? <p className="py-1 text-sm text-red-600">❌ দোকান: {shopErr}</p> : null}
          <input className={inputCls} placeholder="🔎 খুঁজুন: কোড / মালিক email..." value={q} onChange={(e) => setQ(e.target.value)} />
          <div className="flex gap-2">
            <input className={inputCls} placeholder="নতুন দোকান কোড (english)" value={code} onChange={(e) => setCode(e.target.value)} />
            <input className={inputCls} placeholder="মালিক email (ঐচ্ছিক)" value={ownerEm} onChange={(e) => setOwnerEm(e.target.value)} />
          </div>
          <Btn small color="green" onClick={createShop}>
            ➕ দোকান বানান
          </Btn>
          <div className="mt-2 text-sm">
            {filteredShops.map((s) => (
              <div key={s.id} className="mt-1.5 rounded-[10px] bg-pink-50 p-2">
                🏪 <b>{s.id}</b>
                <br />
                <small className="text-gray-500">
                  মালিক: {s.owner_id ? emails[s.owner_id] || "?" : "(খালি)"} • টিম: {stats.teamOf(s.id)} জন • সিংক: {timeBn(s.updated_at)}
                </small>
                <br />
                {shopEdit === s.id ? (
                  <div className="mt-1.5 flex gap-2">
                    <input
                      className={inputCls}
                      type="email"
                      placeholder="নতুন মালিকের email (খালি = মালিক ছাড়া)"
                      value={shopOwnerEm}
                      onChange={(e) => setShopOwnerEm(e.target.value)}
                    />
                    <Btn small color="blue" onClick={() => saveShopEdit(s.id)}>
                      💾
                    </Btn>
                    <Btn small color="gray" onClick={() => setShopEdit(null)}>
                      ✕
                    </Btn>
                  </div>
                ) : (
                  <>
                    <button className="text-xs font-bold text-blue-700" onClick={() => { setTab("users"); setQ(s.id); }}>
                      👥 টিম দেখুন
                    </button>{" "}
                    <button
                      className="text-xs font-bold text-blue-700"
                      onClick={() => { setShopEdit(s.id); setShopOwnerEm(s.owner_id ? emails[s.owner_id] || "" : ""); }}
                    >
                      এডিট
                    </button>{" "}
                    <button className="text-xs font-bold text-red-700" onClick={() => removeShop(s.id)}>
                      বাদ দিন
                    </button>
                  </>
                )}
              </div>
            ))}
            {filteredShops.length === 0 && <Empty text="কিছু পাওয়া যায়নি" />}
          </div>
        </Card>
      )}

      {tab === "users" && (
        <Card className="mt-3">
          <h3 className="font-bold">👥 ইউজার ({filteredUsers.length}/{users.length})</h3>
          {userErr ? <p className="py-1 text-sm text-red-600">❌ ইউজার: {userErr}</p> : null}
          <div className="flex gap-2">
            <input className={inputCls} placeholder="🔎 Email / দোকান কোড..." value={q} onChange={(e) => setQ(e.target.value)} />
            <select className={inputCls} value={roleF} onChange={(e) => setRoleF(e.target.value)}>
              <option value="">সব ভূমিকা</option>
              <option value="owner">মালিক</option>
              <option value="staff">স্টাফ</option>
              <option value="admin">অ্যাডমিন</option>
            </select>
          </div>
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
            {filteredUsers.map((u) => (
              <div key={u.id} className="mt-1.5 rounded-[10px] bg-pink-50 p-2">
                👤 {u.email} — <b>{ROLE_BN[u.role] || u.role}</b> • {u.shop_id || "(দোকান নাই)"}
                {editId === u.id ? (
                  <div className="mt-1.5 flex gap-2">
                    <select className={inputCls} value={editRole} onChange={(e) => setEditRole(e.target.value)}>
                      <option value="staff">স্টাফ</option>
                      <option value="owner">মালিক</option>
                      <option value="admin">অ্যাডমিন</option>
                    </select>
                    <input className={inputCls} placeholder="দোকান কোড" value={editShop} onChange={(e) => setEditShop(e.target.value)} />
                    <Btn small color="blue" onClick={() => saveUserEdit(u)}>
                      💾
                    </Btn>
                    <Btn small color="gray" onClick={() => setEditId(null)}>
                      ✕
                    </Btn>
                  </div>
                ) : (
                  <>
                    {" "}
                    <button
                      className="text-xs font-bold text-blue-700"
                      onClick={() => { setEditId(u.id); setEditRole(u.role); setEditShop(u.shop_id || ""); }}
                    >
                      এডিট
                    </button>{" "}
                    <button className="text-xs font-bold text-red-700" onClick={() => removeUser(u)}>
                      বাদ দিন
                    </button>
                  </>
                )}
              </div>
            ))}
            {filteredUsers.length === 0 && <Empty text="কিছু পাওয়া যায়নি" />}
          </div>
        </Card>
      )}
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
