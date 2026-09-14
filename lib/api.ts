import { getSupabase } from "./supabase";
import { buildParcelBody } from "./utils";
import type { Order, Profile, SteadEvent } from "./types";

/**
 * Client API helpers — existing /api/* contracts 1:1.
 * Backend (api/*.js) te kono change nai.
 */

async function authToken(): Promise<string> {
  try {
    const sb = getSupabase();
    if (!sb) return "";
    const s = (await sb.auth.getSession()).data.session;
    return s?.access_token || "";
  } catch {
    return "";
  }
}

interface SteadResp {
  status?: number;
  consignment?: { consignment_id?: number | string; tracking_code?: string; status?: string };
  data?: Array<{
    invoice?: string;
    consignment_id?: number | string;
    consignmentId?: number | string;
    tracking_code?: string;
    trackingCode?: string;
  }>;
  consignments?: SteadResp["data"];
  [k: string]: unknown;
}

/** Steadfast proxy — Vercel env key use kore, browser key lage na. quiet=true hole alert nai. */
let lastSteadErr = "";
export function steadLastError(): string {
  return lastSteadErr;
}
export async function steadApi(
  path: string,
  method: "GET" | "POST" = "GET",
  body?: unknown,
  quiet = false
): Promise<SteadResp | null> {
  lastSteadErr = "";
  try {
    const r = await fetch(`/api/steadfast${path}`, {
      method,
      headers: { "Content-Type": "application/json" },
      body: body ? JSON.stringify(body) : undefined,
      cache: "no-store",
    });
    const j = (await r.json().catch(() => ({}))) as SteadResp;
    if (r.ok || j.status === 200) return j;
    // proxy fail → browser backup key diye direct (file/legacy ba env-missing case)
    // proxy-r error ta mone rakho, jate UI te karon dekhano jay (env missing / balance / phone / COD)
    const proxyMsg =
      (j as { error?: string }).error || JSON.stringify(j).slice(0, 250) || `HTTP ${r.status}`;
    lastSteadErr = proxyMsg;
    const direct = await directCall(path, method, body);
    if (direct) {
      lastSteadErr = "";
      return direct;
    }
    if (!lastSteadErr) lastSteadErr = proxyMsg;
    if (!quiet) throw new Error(lastSteadErr.slice(0, 250));
    return null;
  } catch (e) {
    const direct = await directCall(path, method, body);
    if (direct) {
      lastSteadErr = "";
      return direct;
    }
    if (!lastSteadErr) lastSteadErr = e instanceof Error ? e.message.slice(0, 250) : "network error";
    if (!quiet) throw e;
    return null;
  }
}

function localCreds(): { key: string; secret: string; base: string } | null {
  try {
    const c = JSON.parse(localStorage.getItem("steadfast_creds") || "{}");
    if (c.key && c.secret) return { key: c.key, secret: c.secret, base: c.base || "https://portal.packzy.com/api/v1" };
  } catch {}
  return null;
}

async function directCall(path: string, method: string, body?: unknown): Promise<SteadResp | null> {
  try {
    const c = localCreds();
    if (!c) return null;
    const r = await fetch(`${c.base}${path}`, {
      method,
      headers: { "Content-Type": "application/json", "Api-Key": c.key, "Secret-Key": c.secret },
      body: body ? JSON.stringify(body) : undefined,
      cache: "no-store",
    });
    const j = (await r.json().catch(() => ({}))) as SteadResp;
    if (r.ok || j.status === 200) return j;
    // Steadfast validation msg (phone/COD/duplicate) ta UI te dekhanor jonno
    lastSteadErr = JSON.stringify(j).slice(0, 250) || `HTTP ${r.status}`;
    return null;
  } catch {
    return null;
  }
}

/** Single parcel create — returns {cid, tracking, status} or null (fail hole steadLastError() e karon) */
export async function createParcel(o: Order): Promise<{
  cid: string;
  tracking: string;
  status: string;
} | null> {
  const j = await steadApi("/create_order", "POST", buildParcelBody(o), true);
  const c = j?.consignment;
  if (j && c && (c.consignment_id ?? "")) {
    return {
      cid: String(c.consignment_id ?? ""),
      tracking: c.tracking_code || "",
      status: c.status || "in_review",
    };
  }
  // j thakleo consignment na thakle (duplicate invoice / validation fail) karon ta rakho
  if (!lastSteadErr && j) lastSteadErr = JSON.stringify(j).slice(0, 250);
  return null;
}

/** Return request — legacy parity (/create_return_request). returns {id} or null */
export async function returnParcel(
  consignmentId: string,
  reason: string
): Promise<{ id?: string | number } | null> {
  const cidNum = /^\d+$/.test(consignmentId.trim())
    ? parseInt(consignmentId.trim(), 10)
    : consignmentId.trim();
  const j = await steadApi("/create_return_request", "POST", { consignment_id: cidNum, reason }, true);
  if (!j) return null;
  const ok =
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (j as any).id != null || j.status === 200 || String((j as any).message || "").toLowerCase().includes("success");
  if (ok) return j as { id?: string | number };
  if (!lastSteadErr) lastSteadErr = JSON.stringify(j).slice(0, 250);
  return null;
}

/** Courier fraud lookup — server proxy diye (api/fraud-check.js + app/api/fraud-check). Fail hole null (sudhu local history dekhabe). */
export interface FraudCourier {
  name: string;
  orders: number;
  delivered: number;
  cancelled: number;
  rate: number;
  rating?: string;
}
export interface FraudReportItem {
  title: string;
  detail?: string;
}
export interface RiskVerdict {
  level: string;
  label: string;
  action: string;
  color: string;
  reasons: string[];
}
export interface FraudReport {
  total: number;
  delivered: number;
  cancelled: number;
  rate: number;
  couriers?: FraudCourier[];
  reports?: FraudReportItem[];
  risk_verdict?: RiskVerdict | null;
  source?: string;
  portalNote?: string;
}
/** SetupTab-e save kora per-shop BD Courier key (thakle server-ke pathai; na thakle server env key use hoy) */
export function getBdCourierKey(): string {
  try {
    const k = localStorage.getItem("bdcourier_key") || "";
    if (k.trim()) return k.trim();
    const c = JSON.parse(localStorage.getItem("baby_stock_v1") || "{}");
    const s = c?.data?.settings?.bdcourier?.key || c?.settings?.bdcourier?.key || "";
    if (String(s).trim()) return String(s).trim();
  } catch {}
  return "";
}
export async function fraudCheck(phone: string, apiKey?: string): Promise<FraudReport | null> {
  const bdcourierKey = (apiKey || getBdCourierKey() || "").trim();
  // 1) server proxy (key lukano thake) — notun backend deploy hole eitai cholbe
  try {
    const r = await fetch("/api/fraud-check", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(bdcourierKey ? { phone, bdcourierKey } : { phone }),
      cache: "no-store",
    });
    const j = (await r.json().catch(() => null)) as {
      ok?: boolean;
      total?: number;
      delivered?: number;
      cancelled?: number;
      rate?: number;
      couriers?: FraudCourier[];
      reports?: FraudReportItem[];
      risk_verdict?: RiskVerdict | null;
      source?: string;
      portalNote?: string;
    } | null;
    if (r.ok && j && j.ok) {
      const cs = Array.isArray(j.couriers) ? j.couriers : [];
      const rp = Array.isArray(j.reports) ? j.reports : [];
      const rv = (j as { risk_verdict?: RiskVerdict | null }).risk_verdict || null;
      return {
        total: +j.total! || 0,
        delivered: +j.delivered! || 0,
        cancelled: +j.cancelled! || 0,
        rate: +j.rate! || 0,
        couriers: cs
          .filter((c) => c && ((+c.orders || 0) > 0 || (c.rating || "").trim() !== ""))
          .slice(0, 7)
          .map((c) => ({
            name: String(c.name || "Courier"),
            orders: +c.orders || 0,
            delivered: +c.delivered || 0,
            cancelled: +c.cancelled || 0,
            rate: +c.rate || 0,
            rating: String(c.rating || ""),
          })),
        reports: rp
          .filter((x) => x && (x.title || "").trim() !== "")
          .slice(0, 5)
          .map((x) => ({ title: String(x.title || "").slice(0, 80), detail: String(x.detail || "").slice(0, 140) })),
        risk_verdict: rv
          ? {
              level: String(rv.level || ""),
              label: String(rv.label || ""),
              action: String(rv.action || ""),
              color: String(rv.color || ""),
              reasons: Array.isArray(rv.reasons) ? rv.reasons.map((x) => String(x).slice(0, 160)) : [],
            }
          : null,
        source: String(j.source || ""),
        portalNote: String(j.portalNote || ""),
      };
    }
  } catch {
    /* niche direct fallback */
  }
  // 2) direct browser call (backend purano thakleo cholbe — key thakle).
  //    BD Courier CORS allow kore (access-control-allow-origin: *), tai browser thekei POST jay.
  if (bdcourierKey) {
    const direct = await fraudCheckDirect(phone, bdcourierKey);
    if (direct) return direct;
  }
  return null;
}

/** BD Courier raw response -> FraudReport (server + browser dui jaygatei same mapping) */
function normalizeBdCourier(j: Record<string, unknown>, source: string): FraudReport | null {
  try {
    const data = (j.data as Record<string, unknown>) || {};
    if (!data || typeof data !== "object") return null;
    const summary = (data.summary as Record<string, unknown>) || {};
    const n = (v: unknown) => {
      const x = parseInt(String(v ?? "").replace(/[^0-9]/g, ""), 10);
      return isNaN(x) ? 0 : x;
    };
    const nf = (v: unknown) => {
      const x = parseFloat(String(v ?? "").replace(/[^0-9.]/g, ""));
      return isNaN(x) ? 0 : x;
    };
    const total = n(summary.total_parcel);
    const delivered = n(summary.success_parcel);
    const cancelled = n(summary.cancelled_parcel);
    const rate = nf(summary.success_ratio);
    const couriers: FraudCourier[] = [];
    for (const k of Object.keys(data)) {
      if (k === "summary") continue;
      const v = (data[k] as Record<string, unknown>) || {};
      if (!v || typeof v !== "object" || v.total_parcel == null) continue;
      const orders = n(v.total_parcel);
      if (orders <= 0) continue;
      const dv = n(v.success_parcel);
      couriers.push({
        name: String(v.name || k),
        orders,
        delivered: dv,
        cancelled: n(v.cancelled_parcel),
        rate: nf(v.success_ratio),
        rating: "",
      });
    }
    couriers.sort((a, b) => b.orders - a.orders);
    const rv = (j.risk_verdict as Record<string, unknown>) || null;
    const reports = Array.isArray(j.reports)
      ? (j.reports as Record<string, unknown>[])
          .filter((x) => x && (x.title || x.detail))
          .slice(0, 5)
          .map((x) => ({
            title: String(x.title || x.label || "report").slice(0, 80),
            detail: String(x.detail || x.message || "").slice(0, 140),
          }))
      : [];
    return {
      total,
      delivered,
      cancelled,
      rate,
      couriers: couriers.slice(0, 7),
      reports,
      risk_verdict: rv
        ? {
            level: String(rv.level || ""),
            label: String(rv.label || ""),
            action: String(rv.action || ""),
            color: String(rv.color || ""),
            reasons: Array.isArray(rv.reasons)
              ? (rv.reasons as unknown[]).map((x) => String(x).slice(0, 160))
              : [],
          }
        : null,
      source,
    };
  } catch {
    return null;
  }
}

/** Browser theke soja BD Courier-e POST (proxy purano/na thakle backup rasta) */
async function fraudCheckDirect(phone: string, apiKey: string): Promise<FraudReport | null> {
  try {
    const ctrl = new AbortController();
    const to = setTimeout(() => ctrl.abort(), 12000);
    try {
      const r = await fetch("https://api.bdcourier.com/courier-check", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer " + apiKey,
          Accept: "application/json",
        },
        body: JSON.stringify({ phone }),
        signal: ctrl.signal,
      });
      const j = (await r.json().catch(() => null)) as Record<string, unknown> | null;
      if (!r.ok || !j || j.status !== "success" || !j.data) return null;
      return normalizeBdCourier(j, "bdcourier-direct");
    } finally {
      clearTimeout(to);
    }
  } catch {
    return null;
  }
}

/** Bulk parcel create — returns matched results */
export async function bulkParcels(
  orders: Order[]
): Promise<Array<{ invoice: string; cid: string; tracking: string }>> {
  const j = await steadApi(
    "/create_order/bulk-order",
    "POST",
    { data: orders.map(buildParcelBody) },
    true
  );
  if (!j) return [];
  const rows = Array.isArray(j) ? j : j.data || j.consignments || [];
  return rows
    .filter((r) => r && (r.consignment_id || r.consignmentId))
    .map((r) => ({
      invoice: r.invoice || "",
      cid: String(r.consignment_id || r.consignmentId || ""),
      tracking: r.tracking_code || r.trackingCode || "",
    }));
}

/** Admin APIs (service_role diye server check kore) */
async function adminFetch(path: string, init?: RequestInit): Promise<unknown> {
  const t = await authToken();
  const r = await fetch(path, {
    ...init,
    cache: "no-store",
    headers: { "Content-Type": "application/json", ...(init?.headers || {}), Authorization: `Bearer ${t}` },
  });
  const txt = await r.text().catch(() => "");
  let j: { error?: string; message?: string; msg?: string } | null = null;
  try {
    j = txt ? (JSON.parse(txt) as { error?: string; message?: string; msg?: string }) : null;
  } catch {
    j = null;
  }
  if (!r.ok) {
    // asol karon dekhao: server error / Supabase message / 404 (file missing)
    if (!j) {
      if (r.status === 404) throw new Error("HTTP 404 (API file missing?)");
      throw new Error(`HTTP ${r.status} (server error?)`);
    }
    throw new Error(j.error || j.message || j.msg || `HTTP ${r.status}`);
  }
  try {
    return txt ? JSON.parse(txt) : {};
  } catch {
    return {};
  }
}

export const adminApi = {
  users: () => adminFetch("/api/admin/users") as Promise<Profile[]>,
  createUser: (p: { email: string; password: string; role: string; shop_id: string | null }) =>
    adminFetch("/api/admin/users", { method: "POST", body: JSON.stringify(p) }),
  updateUser: (p: { uid: string; role: string; shop_id: string | null }) =>
    adminFetch("/api/admin/users", { method: "PUT", body: JSON.stringify(p) }),
  deleteUser: (uid: string) =>
    adminFetch(`/api/admin/users?uid=${encodeURIComponent(uid)}`, { method: "DELETE" }),
  shops: () => adminFetch("/api/admin/shops"),
  createShop: (p: { id: string; owner_email: string | null }) =>
    adminFetch("/api/admin/shops", { method: "POST", body: JSON.stringify(p) }),
  updateShop: (p: { id: string; owner_email: string | null }) =>
    adminFetch("/api/admin/shops", { method: "PUT", body: JSON.stringify(p) }),
  deleteShop: (shop: string) =>
    adminFetch(`/api/admin/shops?shop=${encodeURIComponent(shop)}`, { method: "DELETE" }),
};

export type { SteadEvent };
