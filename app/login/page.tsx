"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import Providers from "@/components/Providers";
import { useAuth } from "@/hooks/useAuth";
import Login from "@/components/Login";
import { Spinner } from "@/components/ui";

function Gate() {
  const { ready, authed, role, shopId } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (!ready || !authed) return;
    // dokan-chara admin soja /admin e jabe, baki sobai /app e
    router.replace(role === "admin" && !shopId ? "/admin" : "/app");
  }, [ready, authed, role, shopId, router]);

  if (!ready) return <Spinner />;
  if (authed) return <Spinner text="ঢুকছি..." />;

  return (
    <main className="mx-auto max-w-xl px-4 pb-16 pt-10">
      <Login />
      <p className="mt-4 text-center text-xs text-gray-400">
        অ্যাকাউন্ট নাই? দোকানের মালিককে বলুন — উনি খুলে দেবেন।
      </p>
    </main>
  );
}

export default function LoginPage() {
  return (
    <Providers>
      <Gate />
    </Providers>
  );
}
