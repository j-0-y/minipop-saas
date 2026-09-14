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
    return ok({ status: "error", message: "server env missing" }, 500);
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

    const r = await fetch(`${base}/rest/v1/shop_events`, {
      method: "POST",
      headers: { ...H, Prefer: "return=minimal" },
      body: JSON.stringify({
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
      }),
    });
    if (!r.ok) throw new Error("supabase: " + (await r.text()).slice(0, 200));
    return ok({ status: "success", message: "Webhook received successfully." });
  } catch (e) {
    console.error(e);
    return ok({ status: "error", message: String(e).slice(0, 300) }, 500);
  }
}
