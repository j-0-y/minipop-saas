import { NextRequest, NextResponse } from "next/server";

/**
 * Next.js App Router: POST /api/fraud-check {phone, bdcourierKey?}
 * Same logic as api/fraud-check.js (Vercel serverless fallback).
 * Priority: 0) BD Courier official -> 1) fraudbd -> 2) free lookup.
 * (Steadfast portal login App Router-e skip — serverless file-e ache.)
 *
 * Env: BDCOURIER_API_KEY (Vercel env-e bosan, tarpor Redeploy).
 * Per-shop key chaile body-te bdcourierKey pathan (SetupTab theke).
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "Content-Type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function ok(body: Record<string, unknown>, status = 200) {
  return NextResponse.json(body, { status, headers: corsHeaders });
}

export async function OPTIONS() {
  return new NextResponse(null, { status: 200, headers: corsHeaders });
}

// Browser-e khulle deployment check (GET = diagnostic, POST = asol check)
export async function GET() {
  return ok({
    ok: true,
    service: "fraud-check",
    method: "POST",
    hint: "POST {phone} pathan. Eita dekhle backend live ache.",
  });
}

const num = (v: unknown) => {
  const n = parseInt(String(v ?? "").replace(/[^0-9]/g, ""), 10);
  return isNaN(n) ? 0 : n;
};
const numF = (v: unknown) => {
  const n = parseFloat(String(v ?? "").replace(/[^0-9.]/g, ""));
  return isNaN(n) ? 0 : n;
};
const rateOf = (raw: unknown, delivered: number, total: number) => {
  const m = String(raw ?? "").match(/[\d.]+/);
  if (m) return Math.round(parseFloat(m[0]) * 10) / 10;
  return total > 0 ? Math.round((delivered / total) * 1000) / 10 : 0;
};
const normCourier = (
  name: unknown,
  orders: unknown,
  delivered: unknown,
  cancelled: unknown,
  rateRaw: unknown,
  rating: unknown
) => ({
  name: String(name || "Courier"),
  orders: num(orders),
  delivered: num(delivered),
  cancelled: num(cancelled),
  rate: rateOf(rateRaw, num(delivered), num(orders)),
  rating: String(rating || ""),
});

async function fetchTimeout(url: string, opts: RequestInit, ms = 10000) {
  const ctrl = new AbortController();
  const to = setTimeout(() => ctrl.abort(), ms);
  try {
    return await fetch(url, { ...opts, signal: ctrl.signal });
  } finally {
    clearTimeout(to);
  }
}

export async function POST(req: NextRequest) {
  let body: Record<string, unknown> = {};
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    body = {};
  }
  const phone = String(body.phone || "").replace(/[^0-9]/g, "");
  if (!/^01\d{9}$/.test(phone)) return ok({ ok: false, error: "bad phone" }, 400);

  const UA = "Mozilla/5.0 MiniPop-SaaS";
  let bdcourierErr = "";
  let portalNote = "";

  // ---------- 0) BD Courier (official) ----------
  try {
    const bdKey = (
      process.env.BDCOURIER_API_KEY ||
      process.env.BD_COURIER_API_KEY ||
      process.env.BDCOURIER_KEY ||
      (body.bdcourierKey as string) ||
      (body.bdCourierKey as string) ||
      (body.apiKey as string) ||
      ""
    )
      .toString()
      .trim();
    if (bdKey) {
      let r: Response | null = null;
      try {
        r = await fetchTimeout(
          "https://api.bdcourier.com/courier-check",
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: "Bearer " + bdKey,
              "User-Agent": UA,
              Accept: "application/json",
            },
            body: JSON.stringify({ phone }),
          },
          10000
        );
      } catch (e) {
        bdcourierErr = "network: " + String(e instanceof Error ? e.message : e).slice(0, 80);
        r = null;
      }
      if (r) {
        const j = (await r.json().catch(() => ({}))) as Record<string, unknown>;
        const data = (j.data as Record<string, unknown>) || {};
        if (r.ok && j.status === "success" && data) {
          const summary = (data.summary as Record<string, unknown>) || {};
          const total = num(summary.total_parcel);
          const delivered = num(summary.success_parcel);
          const cancelled = num(summary.cancelled_parcel);
          const rate = numF(summary.success_ratio);
          const couriers: ReturnType<typeof normCourier>[] = [];
          for (const k of Object.keys(data)) {
            if (k === "summary") continue;
            const v = (data[k] as Record<string, unknown>) || {};
            if (!v || typeof v !== "object" || v.total_parcel == null) continue;
            const o = normCourier(
              v.name || k,
              v.total_parcel,
              v.success_parcel,
              v.cancelled_parcel,
              v.success_ratio,
              ""
            );
            if (o.orders > 0) couriers.push(o);
          }
          couriers.sort((a, b) => b.orders - a.orders);
          const rv = (j.risk_verdict as Record<string, unknown>) || null;
          const risk_verdict = rv
            ? {
                level: String(rv.level || ""),
                label: String(rv.label || ""),
                action: String(rv.action || ""),
                color: String(rv.color || ""),
                reasons: Array.isArray(rv.reasons)
                  ? (rv.reasons as unknown[]).map((x) => String(x).slice(0, 160))
                  : [],
              }
            : null;
          const reports = Array.isArray(j.reports)
            ? (j.reports as Record<string, unknown>[])
                .filter((x) => x && (x.title || x.detail))
                .slice(0, 5)
                .map((x) => ({
                  title: String(x.title || x.label || "report").slice(0, 80),
                  detail: String(x.detail || x.message || "").slice(0, 140),
                }))
            : [];
          return ok({
            ok: true,
            source: "bdcourier",
            total,
            delivered,
            cancelled,
            rate,
            couriers: couriers.slice(0, 7),
            reports,
            risk_verdict,
          });
        } else {
          const msg = String(
            (j.message as string) || (j.error as string) || "HTTP " + r.status
          ).slice(0, 140);
          bdcourierErr = msg;
          if (/invalid|unauth|token|401|403/i.test(msg)) {
            portalNote = "BD Courier key: " + msg.slice(0, 80) + " (SetupTab-e notun key bosan)";
          }
        }
      }
    }
  } catch (e) {
    bdcourierErr = String(e instanceof Error ? e.message : e).slice(0, 100);
  }

  // ---------- 1) fraudbd (key thakle) ----------
  try {
    const fbKey = process.env.FRAUDBD_API_KEY;
    if (fbKey) {
      const fr = await fetch("https://fraudbd.com/api/check-courier-info", {
        method: "POST",
        headers: { "Content-Type": "application/json", api_key: fbKey, "User-Agent": UA },
        body: JSON.stringify({ phone_number: phone }),
      });
      const fj = (await fr.json().catch(() => ({}))) as Record<string, unknown>;
      const data = ((fj.data as Record<string, unknown>) || {}) as Record<string, unknown>;
      const sums = ((data.Summaries || data.summaries || {}) as Record<string, Record<string, unknown>>) || {};
      const couriers: ReturnType<typeof normCourier>[] = [];
      let t = 0,
        d = 0,
        c = 0;
      for (const k of Object.keys(sums)) {
        const s = sums[k] || {};
        const o = normCourier(
          k,
          s.total,
          (s.success ?? s.delivered) as unknown,
          (s.cancel ?? s.cancelled) as unknown,
          ((s.success_rate ?? s.successRate) as unknown) as string,
          ((s.customer_rating || s.risk_level || s.message) as unknown) as string
        );
        if (o.orders || o.rating) {
          couriers.push(o);
          t += o.orders;
          d += o.delivered;
          c += o.cancelled;
        }
      }
      if (!couriers.length) {
        const ts = ((data.totalSummary || {}) as Record<string, unknown>) || {};
        t = num(ts.total);
        d = num(ts.success);
        c = num(ts.cancel);
      }
      if (couriers.length || t) {
        return ok({
          ok: true,
          source: "fraudbd",
          total: t,
          delivered: d,
          cancelled: c,
          rate: rateOf("", d, t),
          couriers,
          reports: [],
          bdcourierErr: bdcourierErr || undefined,
          portalNote: portalNote || undefined,
        });
      }
    }
  } catch {
    /* fallback niche */
  }

  // ---------- 2) Free lookup ----------
  async function lookup(lookupBody: Record<string, string>) {
    const ctrl = new AbortController();
    const to = setTimeout(() => ctrl.abort(), 9000);
    try {
      const r = await fetch("https://elitemart.com.bd/fraud-check/lookup", {
        method: "POST",
        headers: { "Content-Type": "application/json", "User-Agent": UA, Accept: "application/json" },
        body: JSON.stringify(lookupBody),
        signal: ctrl.signal,
      });
      const j = (await r.json().catch(() => ({}))) as Record<string, unknown>;
      return { http: r.status, j };
    } finally {
      clearTimeout(to);
    }
  }

  try {
    let { http, j } = await lookup({ phone });
    const succeeded = (x: Record<string, unknown>) =>
      x && (x.success === true || x.status === 200 || x.ok === true);
    if (!succeeded(j)) {
      const r2 = await lookup({ phone_number: phone });
      if (succeeded(r2.j)) {
        http = r2.http;
        j = r2.j;
      }
    }
    if (!succeeded(j)) {
      const msg =
        String((j.message as string) || (j.error as string) || "").slice(0, 120) ||
        "upstream " + http;
      const extra = bdcourierErr ? ` (bdcourier: ${bdcourierErr})` : "";
      return ok({ ok: false, error: "courier server: " + msg + extra }, 502);
    }
    const d = ((j.data || j.result || {}) as Record<string, unknown>) || {};
    let total = num(d.total_orders ?? d.total ?? d.totalOrders);
    let delivered = num(d.total_delivered ?? d.delivered ?? d.success ?? d.total_success);
    let cancelled = num(d.total_cancelled ?? d.cancelled ?? d.cancel ?? d.total_cancel);
    const ts = ((d.totalSummary || d.summary || {}) as Record<string, unknown>) || {};
    if (!total && (ts.total || ts.success || ts.cancel)) {
      total = num(ts.total);
      delivered = num((ts.success ?? ts.delivered) as unknown);
      cancelled = num((ts.cancel ?? ts.cancelled) as unknown);
    }
    const couriers: ReturnType<typeof normCourier>[] = [];
    const list = (d.couriers || d.courier || d.details || []) as Record<string, unknown>[];
    if (Array.isArray(list) && list.length) {
      for (const cc of list) {
        const o = normCourier(
          cc.courier_name || cc.name,
          (cc.orders ?? cc.total) as unknown,
          ((cc.delivered ?? cc.success) as unknown) as string,
          ((cc.cancelled ?? cc.cancel) as unknown) as string,
          cc.delivery_rate as string,
          ((cc.customer_rating || cc.risk_level) as unknown) as string
        );
        if (o.orders || o.rating) couriers.push(o);
        if (!total) {
          total += o.orders;
          delivered += o.delivered;
          cancelled += o.cancelled;
        }
      }
    }
    const rate = rateOf(d.delivery_rate ?? d.success_rate, delivered, total);
    return ok({
      ok: true,
      source: "free",
      total,
      delivered,
      cancelled,
      rate,
      couriers,
      reports: [],
      bdcourierErr: bdcourierErr || undefined,
      portalNote: portalNote || undefined,
    });
  } catch (e) {
    const extra = bdcourierErr ? ` (bdcourier: ${bdcourierErr})` : "";
    return ok({ ok: false, error: "lookup failed: " + String(e).slice(0, 120) + extra }, 502);
  }
}
