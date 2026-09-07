"use client";

import React, { createContext, useContext, useEffect, useState } from "react";
import { getSupabase, isSupabaseConfigured } from "@/lib/supabase";
import type { Profile, Role } from "@/lib/types";

interface AuthCtx {
  ready: boolean;
  authed: boolean;
  userEmail: string;
  role: Role;
  shopId: string;
  userId: string;
  configMissing: boolean;
  loginError: string;
  login: (email: string, password: string) => Promise<boolean>;
  logout: () => Promise<void>;
  setProfile: (role: Role, shopId: string) => void;
}

const Ctx = createContext<AuthCtx | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [userEmail, setUserEmail] = useState("");
  const [userId, setUserId] = useState("");
  const [role, setRoleState] = useState<Role>("staff");
  const [shopId, setShopId] = useState("");
  const [loginError, setLoginError] = useState("");
  const configMissing = !isSupabaseConfigured();

  const setProfile = (r: Role, s: string) => {
    setRoleState(r);
    setShopId(s);
  };

  // Boot + auth listener: slow-net/refresh-race eo auto-login thakbe.
  // Manual logout chara session kokhono nosto kora hoy na.
  useEffect(() => {
    const sb = getSupabase();
    if (!sb) {
      setReady(true);
      return;
    }
    let dead = false;

    const applyProfile = async (user: { id: string; email?: string | null }) => {
      // network blip hole 3 bar try — shudhu sotti account nai/dokan-nai hole signOut
      for (let i = 0; i < 3; i++) {
        try {
          const pr = await sb
            .from("profiles")
            .select("role,shop_id")
            .eq("id", user.id)
            .maybeSingle();
          if (pr.error) throw new Error(pr.error.message);
          if (!pr.data) {
            await sb.auth.signOut();
            if (!dead) setReady(true);
            return;
          }
          // Shop-chara admin (bootstrap support) login korte parbe — /admin use korbe
          if (!pr.data.shop_id && (pr.data.role as Role) !== "admin") {
            await sb.auth.signOut();
            if (!dead) setReady(true);
            return;
          }
          if (dead) return;
          setUserEmail(user.email || "");
          setUserId(user.id);
          setRoleState((pr.data.role as Role) || "staff");
          setShopId(pr.data.shop_id || "");
          setReady(true);
          return;
        } catch (e) {
          if (i === 2) {
            // session rekhe dilam — user abar try korle dhuke jabe, logout hobe na
            if (!dead) {
              setLoginError("⏳ নেট সমস্যা — একটু পরে আবার ঢুকুন (logout হননি)");
              setReady(true);
            }
            return;
          }
          await new Promise((r) => setTimeout(r, 1200));
        }
      }
    };

    (async () => {
      try {
        const session = (await sb.auth.getSession()).data.session;
        if (dead) return;
        if (session?.user) {
          await applyProfile(session.user);
          return;
        }
      } catch {}
      if (!dead) setReady(true);
    })();

    // Token refresh / late session eleo state follow korbe (multi-tab safe)
    const { data: sub } = sb.auth.onAuthStateChange((ev, session) => {
      if (dead) return;
      if (ev === "SIGNED_OUT") {
        setUserEmail("");
        setUserId("");
        setRoleState("staff");
        setShopId("");
        setReady(true);
        return;
      }
      if (session?.user) {
        void applyProfile(session.user);
      }
    });
    return () => {
      dead = true;
      try {
        sub.subscription.unsubscribe();
      } catch {}
    };
  }, []);

  const login = async (email: string, password: string): Promise<boolean> => {
    setLoginError("");
    try {
      const sb = getSupabase();
      if (!sb) {
        setLoginError("⚙️ সেটআপ বাকি — দোকানের মালিককে বলুন");
        return false;
      }
      try {
        localStorage.setItem(
          "remember_me",
          (document.getElementById("rememberMe") as HTMLInputElement)?.checked ? "1" : "0"
        );
      } catch {}
      const r = await sb.auth.signInWithPassword({ email: email.trim(), password });
      if (r.error) throw new Error(r.error.message);
      const user = r.data.user;
      // owner claim: dokan na thakle banan / owner_id khali thakle claim
      const chk = await sb.from("profiles").select("role,shop_id").eq("id", user.id).maybeSingle();
      if (chk.error || !chk.data) {
        await sb.auth.signOut();
        setLoginError("❌ অ্যাকাউন্ট পাওয়া যায়নি — দোকানের মালিককে বলুন");
        return false;
      }
      if (!chk.data.shop_id && (chk.data.role as Role) !== "admin") {
        await sb.auth.signOut();
        setLoginError("❌ দোকান লিংক নাই — দোকানের মালিককে বলুন");
        return false;
      }
      const myRole = (chk.data.role as Role) || "staff";
      if (myRole === "owner") {
        try {
          const s = await sb.from("shops").select("id,owner_id").eq("id", chk.data.shop_id).maybeSingle();
          if (!s.error) {
            if (!s.data) {
              await sb.from("shops").insert({
                id: chk.data.shop_id,
                owner_id: user.id,
                data: { products: [], orders: [], moves: [], ads: [] },
                updated_at: 0,
              });
            } else if (!s.data.owner_id) {
              await sb.from("shops").update({ owner_id: user.id }).eq("id", chk.data.shop_id);
            }
          }
        } catch {}
      }
      setUserEmail(user.email || "");
      setUserId(user.id);
      setRoleState(myRole);
      setShopId(chk.data.shop_id || "");
      try {
        sessionStorage.removeItem("mp_lastPage");
      } catch {}
      return true;
    } catch (e: unknown) {
      setLoginError("❌ " + (e instanceof Error ? e.message : "login hoyni") + " (অ্যাকাউন্ট দোকানের মালিক বানিয়ে দেবেন)");
      return false;
    }
  };

  const logout = async () => {
    try {
      await getSupabase()?.auth.signOut();
    } catch {}
    setUserEmail("");
    setUserId("");
    setRoleState("staff");
    setShopId("");
  };

  // remember OFF (explicit untick) thakle sudhu tab bondhe logout.
  // Default/old-login (flag missing) = login thakbe — kokhono auto-logout na.
  useEffect(() => {
    const h = () => {
      try {
        if (localStorage.getItem("remember_me") === "0") getSupabase()?.auth.signOut();
      } catch {}
    };
    window.addEventListener("pagehide", h);
    return () => window.removeEventListener("pagehide", h);
  }, []);

  return (
    <Ctx.Provider
      value={{
        ready,
        // shop-chara admin (/admin user) dhukte parbe
        authed: !!userId && (!!shopId || role === "admin"),
        userEmail,
        role,
        shopId,
        userId,
        configMissing,
        loginError,
        login,
        logout,
        setProfile,
      }}
    >
      {children}
    </Ctx.Provider>
  );
}

export function useAuth(): AuthCtx {
  const v = useContext(Ctx);
  if (!v) throw new Error("useAuth must be inside AuthProvider");
  return v;
}
