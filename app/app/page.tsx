"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Providers from "@/components/Providers";
import { useAuth } from "@/hooks/useAuth";
import { useShop } from "@/hooks/useShop";
import HomeTab from "@/components/shop/HomeTab";
import StockTab from "@/components/shop/StockTab";
import { Card, Modal, Btn, Empty, Spinner } from "@/components/ui";

type Tab = "home" | "stock" | "orders" | "reports" | "more";

const TABS: Array<{ id: Tab; icon: string; label: string }> = [
  { id: "home", icon: "🏠", label: "হোম" },
  { id: "stock", icon: "👗", label: "স্টক" },
  { id: "orders", icon: "🧾", label: "অর্ডার" },
  { id: "reports", icon: "📊", label: "হিসাব" },
  { id: "more", icon: "⚙️", label: "সেটআপ" },
];

function ComingSoon({ name }: { name: string }) {
  return (
    <Card>
      <h3 className="font-bold">🚧 {name} — React version asche</h3>
      <p className="mt-1 text-sm text-gray-500">Ekhoni dorkar hole classic app use korun:</p>
      <a href="/legacy/index.html" className="mt-2 block text-center font-bold text-brand">
        🧸 Classic app khulun →
      </a>
    </Card>
  );
}

function Shell() {
  const { role, userEmail, shopId, logout } = useAuth();
  const { unread, db, markRead } = useShop();
  const [tab, setTab] = useState<Tab>("home");
  const [showNotif, setShowNotif] = useState(false);
  const [showProfile, setShowProfile] = useState(false);

  useEffect(() => {
    try {
      const lp = sessionStorage.getItem("mp_lastPage") as Tab | null;
      if (lp && TABS.some((t) => t.id === lp)) {
        if ((lp === "reports" || lp === "more") && role === "staff") return;
        setTab(lp);
      }
    } catch {}
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const go = (t: string) => {
    const id = t as Tab;
    if ((id === "reports" || id === "more") && role === "staff") {
      alert("🔒 শুধু মালিক দেখতে পারে");
      return;
    }
    setTab(id);
    try {
      sessionStorage.setItem("mp_lastPage", id);
    } catch {}
    window.scrollTo(0, 0);
  };

  const staff = role === "staff";
  const visible = TABS.filter((t) => !staff || (t.id !== "reports" && t.id !== "more"));

  return (
    <div className="pb-24">
      <header className="sticky top-0 z-10 bg-gradient-to-br from-brand to-brand-dark p-3.5 text-white shadow">
        <h1 className="text-[19px] font-extrabold">🧸 বেবি শপ স্টক ম্যানেজার</h1>
        <div className="mt-1.5 flex gap-2">
          <button
            onClick={() => setShowNotif(true)}
            className="rounded-full bg-white/20 px-3 py-1.5 text-[13px] font-bold"
          >
            🔔{" "}
            {unread > 0 ? (
              <span className="rounded-xl bg-yellow-300 px-1.5 text-xs text-gray-800">{unread}</span>
            ) : null}{" "}
            নোটিফিকেশন
          </button>
          <button
            onClick={() => setShowProfile(true)}
            className="rounded-full bg-white/20 px-3 py-1.5 text-[13px] font-bold"
          >
            👤 প্রোফাইল
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-xl p-3">
        {tab === "home" && <HomeTab go={go} />}
        {tab === "stock" && <StockTab />}
        {tab === "orders" && <ComingSoon name="Orders" />}
        {tab === "reports" && !staff && <ComingSoon name="হিসাব" />}
        {tab === "more" && !staff && <ComingSoon name="সেটআপ" />}
      </main>

      <nav className="fixed inset-x-0 bottom-0 z-20 flex border-t border-pink-100 bg-white">
        {visible.map((t) => (
          <button
            key={t.id}
            onClick={() => go(t.id)}
            className={`flex-1 py-2.5 text-[11px] ${tab === t.id ? "font-extrabold text-brand" : "text-gray-400"}`}
          >
            <span className="block text-[22px]">{t.icon}</span>
            {t.label}
          </button>
        ))}
      </nav>

      {showNotif && (
        <Modal title="🔔 নোটিফিকেশন" onClose={() => setShowNotif(false)}>
          {(db.notifs || []).map((n) => (
            <div key={n.id} className="mb-1.5 rounded-[10px] bg-cream p-2 text-sm">
              <b>{n.title}</b>
              <br />
              {n.body}
              <br />
              <small className="text-gray-400">{new Date(n.ts).toLocaleString("bn-BD")}</small>
            </div>
          ))}
          {(db.notifs || []).length === 0 && <Empty text="কোনো নোটিফিকেশন নেই" />}
          <Btn
            color="gray"
            onClick={() => {
              markRead();
              setShowNotif(false);
            }}
          >
            ✅ সব পড়েছি
          </Btn>
        </Modal>
      )}

      {showProfile && (
        <Modal title="👤 প্রোফাইল" onClose={() => setShowProfile(false)}>
          <Card>
            <div className="text-[15px]">
              <b>{userEmail || "-"}</b>
            </div>
            <div className="text-sm text-gray-500">
              ভূমিকা:{" "}
              <b>{role === "owner" ? "মালিক" : role === "admin" ? "System Admin" : "স্টাফ"}</b> •
              দোকান: <b>{shopId || "-"}</b>
            </div>
          </Card>
          <div className="mt-2">
            <Btn color="red" onClick={() => logout()}>
              Logout
            </Btn>
          </div>
        </Modal>
      )}
    </div>
  );
}

function Gate() {
  const { ready, authed } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (ready && !authed) router.replace("/login");
  }, [ready, authed, router]);

  if (!ready || !authed) return <Spinner />;
  return <Shell />;
}

export default function AppPage() {
  return (
    <Providers>
      <Gate />
    </Providers>
  );
}
