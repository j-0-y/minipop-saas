// Vercel Serverless: Steadfast webhook receiver -> Supabase shop_events (SaaS).
// Steadfast dashboard: Callback URL = https://YOUR-APP.vercel.app/api/webhook
//   + Auth Token (Bearer) field = WEBHOOK_TOKEN (same value in Vercel env).
//   NOTE: Steadfast counts any non-200 as failure and pauses after many fails.
//   So this handler NEVER 401/405 on probe — it always answers 200 except real DB errors.
// Env: WEBHOOK_TOKEN (optional but recommended), SHOP_ID (fallback),
//      SUPABASE_URL, SUPABASE_SERVICE_KEY (service_role)
// Zero dependencies. Owner mapping: event carries owner_id so RLS lets the owner read it.
export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  if (req.method === 'OPTIONS') return res.status(200).end();

  // Steadfast sometimes hits GET to verify the URL (or browser check).
  // That must be 200, otherwise it counts as failure.
  if (req.method === 'GET') {
    const qShop = (req.query && (req.query.shop || req.query.shop_id)) || '';
    return res.status(200).json({
      status: 'success',
      message: 'webhook alive. Use POST for Steadfast events.',
      shop: qShop || process.env.SHOP_ID || null,
    });
  }
  if (req.method !== 'POST') return res.status(200).json({ status: 'success', message: 'ignored (not POST).' });

  // ---- Auth: optional, never hard-fail into pause loop ----
  // Steadfast sends `Authorization: Bearer <Auth Token>` ONLY if you filled
  // the Auth Token field in their dashboard. If dashboard token empty, they send nothing.
  // Old code did strict `Bearer WEBHOOK_TOKEN` check -> every call 401 -> 419 failures -> paused.
  const expected = (process.env.WEBHOOK_TOKEN || '').trim();
  const gotAuth = req.headers.authorization || req.headers.Authorization || '';
  const qToken = (req.query && (req.query.token || req.query.auth)) || '';
  const got = String(gotAuth).trim() || (qToken ? `Bearer ${String(qToken).trim()}` : '');
  if (expected && got && got !== `Bearer ${expected}`) {
    // Token পাঠাইছে কিন্তু ভুল — 401 দিলে Steadfast pause করে দিবে, তাই 200 দিয়ে drop করি।
    console.warn('[webhook] token mismatch, dropping (200 to avoid pause)');
    return res.status(200).json({ status: 'success', message: 'Webhook received successfully.' });
  }
  // expected থাকুক বা না থাকুক, token না পাঠালে allow (dashboard-এ token খালি থাকলে এটাই normal).

  let b = req.body || {};
  // Vercel sometimes gives string body
  if (typeof b === 'string') {
    try { b = JSON.parse(b); } catch { b = {}; }
  }

  const base = process.env.SUPABASE_URL;
  const svc = process.env.SUPABASE_SERVICE_KEY;
  // shop resolve: ?shop=xxx > SHOP_ID env > invoice দিয়ে খোঁজা (নিচে)
  let shop = ((req.query && (req.query.shop || req.query.shop_id)) || process.env.SHOP_ID || '').toString().trim();
  const H = { 'Content-Type': 'application/json', apikey: svc, Authorization: `Bearer ${svc}` };

  // ---- Steadfast payload normalize (delivery_status + tracking_update) ----
  const norm = (v) => (v === null || v === undefined ? '' : String(v));
  const num = (v) => {
    const n = Number(v);
    return Number.isFinite(n) ? n : 0;
  };
  const invoice = norm(b.invoice || b.invoice_id || b.order_invoice);
  const consignment_id = norm(b.consignment_id || b.consignmentId || b.consignmentID || b.cid);
  const status = norm(b.status || b.delivery_status || b.deliveryStatus);
  const notification_type = norm(b.notification_type || b.notificationType || (status ? 'delivery_status' : 'tracking_update'));
  const tracking_message = norm(b.tracking_message || b.trackingMessage || b.message).slice(0, 300);
  const provider_updated_at = norm(b.updated_at || b.updatedAt || b.update_at);

  // Empty ping (Steadfast test button) — 200 দাও, DB-তে ঢুকিও না, failure count বাড়বে না।
  if (!invoice && !consignment_id && !status && !tracking_message) {
    return res.status(200).json({ status: 'success', message: 'Webhook received successfully.' });
  }

  if (!base || !svc) {
    console.error('[webhook] missing SUPABASE_URL/SERVICE_KEY env');
    // Env missing হলে 500 দিলে Steadfast pause করবে — তবু retry দরকার তাই 500 রাখি,
    // Vercel-এ env বসিয়ে redeploy করলেই ঠিক হবে।
    return res.status(500).json({ status: 'error', message: 'server env missing' });
  }

  try {
    // shop না থাকলে invoice দিয়ে shop খোঁজো (multi-shop SaaS safe)
    if (!shop && invoice) {
      try {
        // orders jsonb-এর ভেতরে invoice match — PostgREST json contains দিয়ে খোঁজা
        const like = encodeURIComponent(`*"${invoice.replace(/"/g, '')}"*`);
        const f = await fetch(`${base}/rest/v1/shops?select=id,owner_id&data=like.${like}`, { headers: H });
        const rows = await f.json().catch(() => []);
        if (rows && rows[0] && rows[0].id) shop = rows[0].id;
      } catch (e) { /* fallback নিচে */ }
    }
    if (!shop) shop = process.env.SHOP_ID || 'default';

    let owner = null;
    try {
      const s = await fetch(`${base}/rest/v1/shops?id=eq.${encodeURIComponent(shop)}&select=owner_id`, { headers: H });
      const rows = await s.json().catch(() => []);
      owner = (rows && rows[0] && rows[0].owner_id) || null;
    } catch (e) { owner = null; }
    const r = await fetch(`${base}/rest/v1/shop_events`, {
      method: 'POST',
      headers: { ...H, Prefer: 'return=minimal' },
      body: JSON.stringify({
        shop_id: shop,
        owner_id: owner,
        notification_type,
        invoice,
        consignment_id,
        status,
        cod_amount: num(b.cod_amount ?? b.codAmount ?? 0),
        delivery_charge: num(b.delivery_charge ?? b.deliveryCharge ?? 0),
        tracking_message,
        provider_updated_at,
        ts: Date.now(),
      }),
    });
    if (!r.ok) throw new Error('supabase: ' + (await r.text()).slice(0, 200));
    return res.status(200).json({ status: 'success', message: 'Webhook received successfully.' });
  } catch (e) {
    console.error(e);
    return res.status(500).json({ status: 'error', message: String(e).slice(0, 300) });
  }
}
