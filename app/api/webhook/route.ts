import { NextRequest, NextResponse } from "next/server";

/**
 * Next.js App Router: Steadfast webhook receiver -> Supabase shop_events.
 * Steadfast dashboard: Callback URL = https://YOUR-APP.vercel.app/api/webhook
 *
 * Why this file exists: Vercel + Next.js-এ /api/* রুট App Router থেকে serve হয়,
 * root api/webhook.js সবসময় hit হয় না। তাই same logic দুই জায়গায় রাখা।
 * Non-200 মানেই Steadfast failure count + pause — তাই probe/ping-এ সবসময় 200।
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};

function ok(body: Record<string, unknown>, status = 200) {
  return NextResponse.json(body, { status, headers: corsHeaders });
}

export async function OPTIONS() {
  return new NextResponse(null, { status: 200, headers: corsHeaders });
}

// Browser / Steadfast verify hit (GET) — অবশ্যই 200 হতে হবে
export async function GET(req: NextRequest) {
  const shop = req.nextUrl.searchParams.get("shop") || req.nextUrl.searchParams.get("shop_id") || process.env.SHOP_ID || null;
  return ok({ status: "success", message: "webhook alive. Use POST for Steadfast events.", shop });
}

export async function POST(req: NextRequest) {
  const expected = (process.env.WEBHOOK_TOKEN || "").trim();
  const gotAuth = (req.headers.get("authorization") || "").trim();
  const qToken = (req.nextUrl.searchParams.get("token") || req.nextUrl.searchParams.get("auth") || "").trim();
  const got = gotAuth || (qToken ? `Bearer ${qToken}` : "");

  // Dashboard-এ token বসালে Steadfast Bearer পাঠায়, খালি থাকলে পাঠায় না।
  // Strict 401 মানেই 419 failures + pause — তাই mismatch হলেও 200 দিয়ে drop করি।
  if (expected && got && got !== `Bearer ${expected}`) {
    console.warn("[webhook] token mismatch, dropping (200 to avoid pause)");
    return ok({ status: "success", message: "Webhook received successfully." });
  }

  let b: Record<string, unknown> = {};
  try {
    const txt = await req.text();
    b = txt ? (JSON.parse(txt) as Record<string, unknown>) : {};
  } catch {
    b = {};
  }

  const norm = (v: unknown) => (v === null || v === undefined ? "" : String(v));
  const num = (v: unknown) => {
    const n = Number(v);
    return Number.isFinite(n) ? n : 0;
  };

  const invoice = norm(b["invoice"] || b["invoice_id"] || b["order_invoice"]);
  const consignment_id = norm(
    b["consignment_id"] || b["consignmentId"] || b["consignmentID"] || (b as Record<string, unknown>)["cid"]
  );
  const status = norm(b["status"] || b["delivery_status"] || b["deliveryStatus"]);
  const notification_type = norm(
    b["notification_type"] || b["notificationType"] || (status ? "delivery_status" : "tracking_update")
  );
  const tracking_message = norm(b["tracking_message"] || b["trackingMessage"] || b["message"]).slice(0, 300);
  const provider_updated_at = norm(b["updated_at"] || b["updatedAt"] || b["update_at"]);

  // Steadfast test-button empty ping — DB-তে না ঢুকিয়ে 200
  if (!invoice && !consignment_id && !status && !tracking_message) {
    return ok({ status: "success", message: "Webhook received successfully." });
  }

  const base = process.env.SUPABASE_URL;
  const svc = process.env.SUPABASE_SERVICE_KEY;
  if (!base || !svc) {
    console.error("[webhook] missing SUPABASE_URL/SERVICE_KEY env");
    // PERMANENT FIX: env missing হলেও 500 দিও না — Steadfast pause-loop হবে।
    // 200 দিয়ে ack করো, Vercel log দেখে env বসাও।
    return ok({ status: "success", message: "Webhook received successfully.", persisted: false });
  }

  let shop =
    (req.nextUrl.searchParams.get("shop") || req.nextUrl.searchParams.get("shop_id") || process.env.SHOP_ID || "")
      .toString()
      .trim();
  const H: Record<string, string> = {
    "Content-Type": "application/json",
    apikey: svc,
    Authorization: `Bearer ${svc}`,
  };

  try {
    if (!shop && invoice) {
      try {
        const like = encodeURIComponent(`*"${invoice.replace(/"/g, "")}"*`);
        const f = await fetch(`${base}/rest/v1/shops?select=id,owner_id&data=like.${like}`, { headers: H });
        const rows = (await f.json().catch(() => [])) as Array<{ id?: string }>;
        if (rows?.[0]?.id) shop = rows[0].id;
      } catch {
        /* fallback নিচে */
      }
    }
    if (!shop) shop = process.env.SHOP_ID || "default";

    let owner: string | null = null;
    try {
      const s = await fetch(`${base}/rest/v1/shops?id=eq.${encodeURIComponent(shop)}&select=owner_id`, {
        headers: H,
      });
      const rows = (await s.json().catch(() => [])) as Array<{ owner_id?: string }>;
      owner = rows?.[0]?.owner_id || null;
    } catch {
      owner = null;
    }

    // PERMANENT FIX: schema-cache / missing-column হলেও Steadfast-কে 500 দিও না।
    // Full payload -> error message থেকে missing column বাদ দিয়ে retry -> minimal fallback.
    // ভবিষ্যতে নতুন column যোগ হলেও pause-loop হবে না।
    const fullPayload: Record<string, unknown> = {
      shop_id: shop,
      owner_id: owner,
      notification_type,
      invoice,
      consignment_id,
      status,
      cod_amount: num(b["cod_amount"] ?? b["codAmount"] ?? 0),
      delivery_charge: num(b["delivery_charge"] ?? b["deliveryCharge"] ?? 0),
      tracking_message,
      provider_updated_at,
      ts: Date.now(),
      // raw backup: 'data' column থাকলে পুরো event টিকে যাবে
      data: {
        notification_type,
        invoice,
        consignment_id,
        status,
        cod_amount: num(b["cod_amount"] ?? b["codAmount"] ?? 0),
        delivery_charge: num(b["delivery_charge"] ?? b["deliveryCharge"] ?? 0),
        tracking_message,
        provider_updated_at,
        raw: b,
      },
    };

    const insertResilient = async (payload: Record<string, unknown>) => {
      let body: Record<string, unknown> = { ...payload };
      // owner null হলে uuid column-এ পাঠানো safe, কিন্তু কিছু schema-তে error দেয় — প্রয়োজনে নিচে strip হবে
      for (let attempt = 0; attempt < 15; attempt++) {
        const r = await fetch(`${base}/rest/v1/shop_events`, {
          method: "POST",
          headers: { ...H, Prefer: "return=minimal" },
          body: JSON.stringify(body),
        });
        if (r.ok) return { ok: true as const, stripped: attempt > 0, keys: Object.keys(body) };
        const txt = (await r.text()).slice(0, 500);
        // PostgREST schema-cache error: Could not find the 'xxx' column of 'shop_events' in the schema cache
        const m =
          txt.match(/Could not find the '([^']+)' column/i) ||
          txt.match(/column "?([a-zA-Z_][a-zA-Z0-9_]*)"? does not exist/i);
        const missing = m?.[1];
        if (missing && missing in body) {
          console.warn(`[webhook] missing column '${missing}', stripping + retry (${attempt + 1})`);
          delete body[missing];
          continue;
        }
        // uuid type mismatch (যেমন owner_id-তে খালি string): column বাদ দিয়ে retry
        if (/invalid input syntax for (type )?uuid/i.test(txt)) {
          if ("owner_id" in body) {
            console.warn("[webhook] uuid syntax error, dropping owner_id + retry");
            delete body["owner_id"];
            continue;
          }
        }
        throw new Error("supabase: " + txt.slice(0, 200));
      }
      throw new Error("supabase: too many missing columns");
    };

    try {
      const ins = await insertResilient(fullPayload);
      return ok({
        status: "success",
        message: "Webhook received successfully.",
        persisted: true,
        ...(ins.stripped ? { degraded: true } : {}),
      });
    } catch (dbErr) {
      console.error("[webhook] DB persist failed (ack 200 to avoid Steadfast pause):", dbErr);
      // Last resort minimal: শুধু shop_id + invoice + status দিয়ে আরেকবার চেষ্টা
      try {
        const mini: Record<string, unknown> = { shop_id: shop, invoice, status, ts: Date.now() };
        await insertResilient(mini);
        return ok({ status: "success", message: "Webhook received successfully.", persisted: true, degraded: true });
      } catch (e2) {
        console.error("[webhook] minimal insert also failed:", e2);
        // তবুও 200 — নাহলে 94 fail -> 24h pause আবার হবে। Event হারালে Vercel log-এ থাকবে।
        return ok({
          status: "success",
          message: "Webhook received successfully.",
          persisted: false,
          warning: String(dbErr).slice(0, 200),
        });
      }
    }
  } catch (e) {
    console.error(e);
    // PERMANENT FIX: কোনো অবস্থাতেই 500 না — Steadfast non-200 = failure + auto-pause
    return ok({ status: "success", message: "Webhook received successfully.", persisted: false });
  }
}
