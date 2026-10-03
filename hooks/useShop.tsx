"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { flushSync } from "react-dom";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { getSupabase } from "@/lib/supabase";
import type { ShopData } from "@/lib/types";
import { todayBn, uid, codOf } from "@/lib/utils";
import { restoreInto } from "@/lib/stock";
import { useAuth } from "./useAuth";

const LS_KEY = "baby_stock_v1";

function seed(): ShopData {
  return {
    products: [],
    orders: [],
    moves: [{ id: uid(), date: todayBn(), text: "সিস্টেম চালু হলো 🎉" }],
    ads: [],
    notifs: [],
    settings: {},
    salesDay: null,
    salesDays: [],
    monthAds: [],
  };
}

function normalize(d: Partial<ShopData>): ShopData {
  return {
    products: d.products || [],
    orders: d.orders || [],
    moves: d.moves || [],
    ads: d.ads || [],
    notifs: (d.notifs || []).slice(0, 60),
    settings: d.settings || {},
    salesDay: d.salesDay ?? null,
    salesDays: (d.salesDays || []).slice(0, 365),
    monthAds: d.monthAds || [],
  };
}

function loadLocal(): ShopData {
  try {
    const s = localStorage.getItem(LS_KEY);
    if (s) return normalize(JSON.parse(s));
  } catch {}
  return seed();
}

interface ShopCtx {
  db: ShopData;
  ready: boolean;
  cloudMsg: string;
  mutate: (fn: (d: ShopData) => void) => void;
  /** Durable mutate: local sathe sathe + cloud await — order create/delete/CID te use koro (reload-proof) */
  mutateAndSync: (fn: (d: ShopData) => void) => Promise<void>;
  pushNow: () => Promise<void>;
  notify: (title: string, body: string) => void;
  unread: number;
  markRead: () => void;
}

const Ctx = createContext<ShopCtx | null>(null);
const seenEv = new Set<string>();

export function ShopProvider({ children }: { children: React.ReactNode }) {
  const { shopId, role, userId, authed } = useAuth();
  const [db, setDb] = useState<ShopData>(() =>
    typeof window === "undefined" ? seed() : loadLocal()
  );
  const [ready, setReady] = useState(false);
  const [cloudMsg, setCloudMsg] = useState("☁️ সংযোগ নেই");
  const [unread, setUnread] = useState(0);
  const lastPush = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // push na howa porjonto reload/tab-close hole data harabe — tai pending flag + flush
  const pendingRef = useRef(false);
  const dbRef = useRef(db);
  dbRef.current = db;

  const persistLocal = (d: ShopData) => {
    try {
      localStorage.setItem(LS_KEY, JSON.stringify(d));
    } catch {
      alert("⚠️ ফোন মেমরি full! ছবি কম/ছোট দিন। (Cloud login থাকলে data safe)");
    }
  };

  const pushNow = useCallback(async () => {
    const sb = getSupabase();
    if (!sb || !shopId) return;
    if (timer.current) {
      clearTimeout(timer.current);
      timer.current = null;
    }
    pendingRef.current = false;
    try {
      lastPush.current = Date.now();
      const d = dbRef.current;
      const payload: Record<string, unknown> = {
        id: shopId,
        data: {
          products: d.products,
          orders: d.orders,
          moves: d.moves.slice(0, 100),
          ads: d.ads,
          notifs: (d.notifs || []).slice(0, 60),
          settings: d.settings || {},
          salesDay: d.salesDay ?? null,
          salesDays: (d.salesDays || []).slice(0, 365),
          monthAds: d.monthAds || [],
        },
        updated_at: lastPush.current,
        by_whom: "📱app",
      };
      if (role === "owner") payload.owner_id = userId;
      const r = await sb.from("shops").upsert(payload);
      if (r.error) throw new Error(r.error.message);
      setCloudMsg("☁️ synced ✅ " + new Date().toLocaleTimeString("bn-BD"));
      if (role === "owner") drain(shopId);
    } catch (e) {
      setCloudMsg("❌ sync ব্যর্থ: " + (e instanceof Error ? e.message : "error"));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shopId, role, userId]);

  const schedulePush = () => {
    pendingRef.current = true;
    setCloudMsg("⏳ saving... ☁️");
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => pushNow(), 900);
  };

  // reload/tab-close er age pending push flush — nahole notun order/muছে ফেলা cloud e na uthei hariye jabe
  useEffect(() => {
    const flush = () => {
      if (pendingRef.current) {
        if (timer.current) {
          clearTimeout(timer.current);
          timer.current = null;
        }
        void pushNow();
      }
    };
    const onVis = () => {
      if (document.visibilityState === "hidden") flush();
    };
    window.addEventListener("pagehide", flush);
    document.addEventListener("visibilitychange", onVis);
    return () => {
      window.removeEventListener("pagehide", flush);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [pushNow]);

  const mutate = useCallback(
    (fn: (d: ShopData) => void) => {
      setDb((prev) => {
        const next = structuredClone(prev);
        fn(next);
        next.notifs = (next.notifs || []).slice(0, 60);
        persistLocal(next);
        return next;
      });
      schedulePush();
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );

  /** Reload-proof mutate — save/delete/CID update er por await koro, tahole reload dileo harabe na */
  const mutateAndSync = useCallback(
    async (fn: (d: ShopData) => void) => {
      // flushSync: state ekhoni commit hoy, tai pushNow fresh data pay
      flushSync(() => {
        setDb((prev) => {
          const next = structuredClone(prev);
          fn(next);
          next.notifs = (next.notifs || []).slice(0, 60);
          persistLocal(next);
          return next;
        });
      });
      if (timer.current) {
        clearTimeout(timer.current);
        timer.current = null;
      }
      pendingRef.current = false;
      setCloudMsg("⏳ sync হচ্ছে...");
      await pushNow();
    },
    [pushNow]
  );

  const notify = useCallback(
    (title: string, body: string) => {
      mutate((d) => {
        d.notifs = d.notifs || [];
        d.notifs.unshift({ id: uid(), ts: Date.now(), title, body });
      });
      try {
        if ("Notification" in window && Notification.permission === "granted") {
          new Notification(title, { body });
        }
      } catch {}
    },
    [mutate]
  );

  const markRead = useCallback(() => {
    try {
      localStorage.setItem("notif_seen", String(Date.now()));
    } catch {}
    setUnread(0);
  }, []);

  useEffect(() => {
    try {
      const seen = +(localStorage.getItem("notif_seen") || 0);
      setUnread((db.notifs || []).filter((n) => n.ts > seen).length);
    } catch {}
  }, [db.notifs]);

  // Cloud key → browser backup (cache clear holeo next sync e fire asbe)
  useEffect(() => {
    try {
      const c = db.settings?.steadfast;
      if (c?.key && c?.secret) {
        const cur = JSON.parse(localStorage.getItem("steadfast_creds") || "{}");
        if (cur.key !== c.key || cur.secret !== c.secret) {
          localStorage.setItem("steadfast_creds", JSON.stringify(c));
        }
      }
    } catch {}
  }, [db.settings?.steadfast?.key, db.settings?.steadfast?.secret]);

  /** webhook event apply (drain + realtime shared). Returns true = order matched. */
  const applyEvent = useCallback(
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (e: any): boolean => {
      const cid = String(e.consignment_id || "");
      const inv = String(e.invoice || "");
      const st = String(e.status || "");
      const msg = String(e.tracking_message || e.message || "")
        .replace(/</g, "&lt;")
        .slice(0, 200);
      const key = `${e.ts || e.updated_at || ""}|${cid}|${st}|${msg}`;
      if (seenEv.has(key)) return true; // already handled — safe to delete
      seenEv.add(key);
      // match sync-e check (mutate updater pore chole, tai return-er jonno dbRef)
      const matched = (!!cid || !!inv) && dbRef.current.orders.some(
        (x) => String(x.steadfastId || "") === cid || x.id === inv
      );
      // repeat partial event-e bell/history spam atkate: age flag chilo kina mone rakho
      const wasPartial = !!dbRef.current.orders.find(
        (x) => String(x.steadfastId || "") === cid || x.id === inv
      )?.partial;
      let note: { title: string; body: string } | null = null;
      mutate((d) => {
        const o = d.orders.find((x) => String(x.steadfastId || "") === cid || x.id === inv);
        if (!o) return;
        if (msg) o.lastMsg = msg;
        if (st) o.liveStatus = st;
        o.liveUpdate = todayBn();
        o.statusTs = Date.now();
        if (e.delivery_charge != null) o.charge = +e.delivery_charge || 0;
        const s = st.toLowerCase();
        const already = o.status === "Cancelled" || o.status === "Returned";
        if (s.includes("deliver") && !s.includes("partial") && o.status !== "Delivered") {
          o.status = "Delivered";
          o.partial = false; // full deliver confirm — partial flag ar dorkar nai
          d.moves.unshift({ id: uid(), date: todayBn(), text: `✅ ডেলিভারড ${o.id} (auto) — ৳${codOf(o)}` });
          note = { title: "✅ ডেলিভারড", body: `${o.id} • ৳${codOf(o)}${msg ? " • " + msg : ""}` };
        } else if (!already && (s.includes("cancel") || s.includes("return"))) {
          if (!o.steadfastId) {
            restoreInto(d, o.items);
            o.status = "Cancelled";
          } else {
            o.incoming = JSON.parse(JSON.stringify(o.items || []));
            o.status = "Cancelled";
            const n = (o.incoming || []).reduce((a, t) => a + (+t.qty || 0), 0);
            d.moves.unshift({ id: uid(), date: todayBn(), text: `↩️ ক্যানসেল ${o.id} — ফেরত আসছে (+${n}) (auto)` });
            note = { title: "⚠️ ক্যানসেল", body: `${o.id}: ${n} pcs ফেরত আসছে` };
          }
        } else if (s.includes("partial") && !already && !o.partialDismissed) {
          // partial delivery: kichu mal ferot aste pare — auto stock barano jabe NA (hate pawar age na).
          // ↩️ ফেরত view-te checkbox diye tulte hobe. Prothom bar sudhu bell/history.
          o.partial = true;
          if (!wasPartial) {
            d.moves.unshift({ id: uid(), date: todayBn(), text: `↩️ Partial ${o.id} (${st}) — ফেরত মাল টিক দিয়ে তুলুন` });
            note = { title: "↩️ Partial delivery", body: `${o.id}: কিছু মাল ফেরত আসতে পারে — টিক দিয়ে তুলুন` };
          }
        } else if ((o.status === "Pending" || o.status === "Packed") && st) {
          o.status = "Shipped";
        }
      });
      if (note) notify((note as { title: string }).title, (note as { body: string }).body);
      else if (msg && (!st || (e.notification_type || "") === "tracking_update"))
        notify("💬 Steadfast update", `${inv || cid}: ${msg}`);
      return matched;
    },
    [mutate, notify]
  );

  const drain = useCallback(
    async (shop: string) => {
      try {
        const sb = getSupabase();
        if (!sb) return;
        const r = await sb.from("shop_events").select("*").eq("shop_id", shop).limit(20);
        if (r.error || !r.data || !r.data.length) return;
        for (const ev of r.data) {
          try {
            const ok = applyEvent(ev);
            if (!ok) {
              // event elo kintu order millo na (CID/invoice mismatch) — jomte na diye warning rekhe delete
              // eslint-disable-next-line @typescript-eslint/no-explicit-any
              const eAny = ev as any;
              const tag = String(eAny.consignment_id || eAny.invoice || "?");
              mutate((d) => {
                d.moves.unshift({
                  id: uid(),
                  date: todayBn(),
                  text: `⚠️ Steadfast update elo kintu order millo na (${tag}) — CID/invoice miliye nin`,
                });
              });
            }
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            await sb.from("shop_events").delete().eq("id", (ev as any).id);
          } catch {}
        }
      } catch {}
    },
    [applyEvent]
  );

  /** Auto re-sync: sudhu STRICT-notun cloud data apply hoy.
   *  Pending push thakle / tab lukano thakle skip — tai local kokhono harabe na. */
  const pullNow = useCallback(async () => {
    if (!authed || !shopId || !ready) return;
    if (pendingRef.current) return;
    if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
    try {
      const sb = getSupabase();
      if (!sb) return;
      const r = await sb.from("shops").select("data,updated_at").eq("id", shopId).maybeSingle();
      if (r.error || !r.data?.data) return;
      const remoteTs = r.data.updated_at || 0;
      if (remoteTs <= lastPush.current) return;
      const dd = r.data.data as ShopData;
      if (!dd.products) return;
      const nd = normalize(dd);
      lastPush.current = remoteTs;
      setDb(nd);
      persistLocal(nd);
      setCloudMsg("☁️ live ✅ — update এসেছে");
      if (role === "owner") drain(shopId);
    } catch {}
  }, [authed, shopId, ready, role, drain]);

  /** boot: cloud pull (local migrate if cloud empty + owner has data) */
  useEffect(() => {
    if (!authed || !shopId) {
      setReady(true);
      return;
    }
    let dead = false;
    // Unmount/remount-e (back+login flow) purano channel age sorate hobe —
    // nahole "cannot add callbacks after subscribe()" error ase. Eita chilo asol bug.
    let ch: RealtimeChannel | null = null;
    const dropChannel = () => {
      try {
        const sb = getSupabase();
        if (sb && ch) sb.removeChannel(ch);
      } catch {}
      ch = null;
    };
    (async () => {
      try {
        const sb = getSupabase();
        if (!sb) {
          setReady(true);
          return;
        }
        setCloudMsg("⏳ sync হচ্ছে...");
        const snapLocal = structuredClone(dbRef.current);
        const r = await sb.from("shops").select("data,updated_at,by_whom").eq("id", shopId).maybeSingle();
        if (dead) return;
        if (r.error) throw new Error(r.error.message);
        const hasCloud = !!(r.data?.data && (r.data.data as ShopData).products);
        if (hasCloud) {
          const nd = normalize(r.data.data as ShopData);
          // PERMANENT FIX (reload-e notun order harano): cloud aste aste user ja banalo/muchlo
          // ta jeno overwrite e na hare — boot-er por local-only change gula merge koro.
          const cur = dbRef.current;
          const snapOrderIds = new Set(snapLocal.orders.map((o) => o.id));
          const curOrderIds = new Set(cur.orders.map((o) => o.id));
          const addedOrders = cur.orders.filter((o) => !snapOrderIds.has(o.id));
          const deletedOrderIds = new Set(
            snapLocal.orders.map((o) => o.id).filter((id) => !curOrderIds.has(id))
          );
          const snapProdIds = new Set(snapLocal.products.map((p) => p.id));
          const curProdIds = new Set(cur.products.map((p) => p.id));
          const addedProds = cur.products.filter((p) => !snapProdIds.has(p.id));
          const deletedProdIds = new Set(
            snapLocal.products.map((p) => p.id).filter((id) => !curProdIds.has(id))
          );
          if (addedOrders.length || deletedOrderIds.size || addedProds.length || deletedProdIds.size) {
            const cloudOrderIds = new Set(nd.orders.map((o) => o.id));
            const cloudProdIds = new Set(nd.products.map((p) => p.id));
            const merged: ShopData = {
              ...nd,
              orders: [
                ...addedOrders.filter((o) => !cloudOrderIds.has(o.id)),
                ...nd.orders.filter((o) => !deletedOrderIds.has(o.id)),
              ],
              products: [
                ...addedProds.filter((p) => !cloudProdIds.has(p.id)),
                ...nd.products.filter((p) => !deletedProdIds.has(p.id)),
              ],
            };
            setDb(merged);
            persistLocal(merged);
            lastPush.current = r.data.updated_at || 0;
            // merge kora state ta cloud eo tule dao, nahole porer reload-e abar harabe
            setTimeout(() => pushNow(), 500);
          } else {
            setDb(nd);
            persistLocal(nd);
            lastPush.current = r.data.updated_at || 0;
          }
        } else {
          const localHas = snapLocal.products.length || snapLocal.orders.length;
          if (localHas && role === "owner") {
            setDb(snapLocal);
            persistLocal(snapLocal);
            await pushNow();
          }
        }
        setCloudMsg("☁️ কানেক্ট ✅ — live");
        await drain(shopId);
        if (dead) return;
        dropChannel();
        ch = sb
          .channel("shop-" + shopId)
          .on(
            "postgres_changes",
            { event: "UPDATE", schema: "public", table: "shops", filter: `id=eq.${shopId}` },
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            (p: any) => {
              const dd = p.new || {};
              if ((dd.updated_at || 0) <= lastPush.current) return;
              // nijer unsynced change thakle cloud update diye overwrite koro na —
              // nahole sobe-matra-banano order realtime ese muchে jeto
              if (pendingRef.current) return;
              if (dd.data?.products) {
                const nd = normalize(dd.data as ShopData);
                setDb(nd);
                persistLocal(nd);
                setCloudMsg("☁️ live ✅ — অন্য ফোন আপডেট করেছে");
              }
            }
          )
          .on(
            "postgres_changes",
            { event: "INSERT", schema: "public", table: "shop_events", filter: `shop_id=eq.${shopId}` },
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            async (p: any) => {
              try {
                applyEvent(p.new || {});
                await sb.from("shop_events").delete().eq("id", p.new.id);
              } catch {}
            }
          )
          .subscribe((st: string) => {
            if (dead) return;
            if (st === "SUBSCRIBED") setCloudMsg("☁️ কানেক্ট ✅ — live");
            else if (st === "CHANNEL_ERROR" || st === "TIMED_OUT")
              setCloudMsg("❌ live লাইন কাটা — নিচে 🔄 Reload দিন (1 বার)");
          });
      } catch (e) {
        setCloudMsg("❌ " + (e instanceof Error ? e.message : "sync error"));
      }
      setReady(true);
    })();
    return () => {
      dead = true;
      dropChannel();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authed, shopId]);

  /** Safety net (existing flow untouched): proti 60s + tab focus + net-back-e auto pull.
   *  Realtime miss holeo update ese jabe, hat diye Sync chapতে hobe na. */
  useEffect(() => {
    if (!authed || !shopId) return;
    const t = setInterval(() => {
      void pullNow();
    }, 60000);
    const onFocus = () => {
      void pullNow();
    };
    const onOnline = () => {
      void pullNow();
    };
    window.addEventListener("focus", onFocus);
    window.addEventListener("online", onOnline);
    return () => {
      clearInterval(t);
      window.removeEventListener("focus", onFocus);
      window.removeEventListener("online", onOnline);
    };
  }, [authed, shopId, pullNow]);

  const value = useMemo(
    () => ({ db, ready, cloudMsg, mutate, mutateAndSync, pushNow, notify, unread, markRead }),
    [db, ready, cloudMsg, mutate, mutateAndSync, pushNow, notify, unread, markRead]
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useShop(): ShopCtx {
  const v = useContext(Ctx);
  if (!v) throw new Error("useShop must be inside ShopProvider");
  return v;
}
