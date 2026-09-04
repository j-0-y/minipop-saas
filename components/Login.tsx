"use client";

import { useState } from "react";
import { useAuth } from "@/hooks/useAuth";
import { Btn, inputCls } from "@/components/ui";

export default function Login() {
  const { login, loginError, configMissing } = useAuth();
  const [email, setEmail] = useState("");
  const [pass, setPass] = useState("");
  const [busy, setBusy] = useState(false);

  if (configMissing) {
    return (
      <p className="rounded-xl bg-yellow-50 p-4 text-center text-sm text-yellow-800">
        Admin setup baki: Vercel e NEXT_PUBLIC_SUPABASE_URL / ANON_KEY bosate hobe.
      </p>
    );
  }

  return (
    <div className="rounded-2xl bg-white p-6 text-center shadow">
      <div className="text-4xl">🧸</div>
      <h2 className="mt-1 text-lg font-extrabold">বেবি শপ SaaS</h2>
      <p className="text-sm text-gray-500">Login করে ঢুকুন</p>
      <input
        className={inputCls}
        type="email"
        placeholder="Email"
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        autoComplete="email"
      />
      <input
        className={inputCls}
        type="password"
        placeholder="Password"
        value={pass}
        onChange={(e) => setPass(e.target.value)}
        autoComplete="current-password"
      />
      <label className="mt-1 block text-left text-sm">
        <input type="checkbox" id="rememberMe" defaultChecked className="mr-1 h-4 w-4 align-middle" />
        ✅ মনে রাখো (৩০ দিন login থাকবে)
      </label>
      <div className="mt-2">
        <Btn
          onClick={async () => {
            setBusy(true);
            await login(email, pass);
            setBusy(false);
          }}
        >
          {busy ? "⏳ ঢুকছি..." : "🔑 Login"}
        </Btn>
      </div>
      {loginError ? <p className="mt-2 text-sm text-red-600">{loginError}</p> : null}
      <p className="mt-2 text-[11px] text-gray-400">
        Account নাই? মালিক/admin বানিয়ে দিবে — নিজে Signup করা যায় না।
      </p>
    </div>
  );
}
