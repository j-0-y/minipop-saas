// Vercel Serverless: Steadfast webhook receiver -> Supabase shop_events (SaaS).
// Steadfast dashboard: Callback URL = https://YOUR-APP.vercel.app/api/webhook
//                      Bearer token  = WEBHOOK_TOKEN (same value in Vercel env)
// Env: WEBHOOK_TOKEN, SHOP_ID, SUPABASE_URL, SUPABASE_SERVICE_KEY (service_role)
// Zero dependencies. Owner mapping: event carries owner_id so RLS lets the owner read it.
export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ status: 'error', message: 'POST only' });
  const auth = req.headers.authorization || '';
  if (auth !== `Bearer ${process.env.WEBHOOK_TOKEN}`) {
    return res.status(401).json({ status: 'error', message: 'bad token' });
  }
  const b = req.body || {};
  const base = process.env.SUPABASE_URL;
  const svc = process.env.SUPABASE_SERVICE_KEY;
  const shop = process.env.SHOP_ID;
  const H = { 'Content-Type': 'application/json', apikey: svc, Authorization: `Bearer ${svc}` };
  try {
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
        notification_type: String(b.notification_type || ''),
        invoice: String(b.invoice ?? ''),
        consignment_id: String(b.consignment_id ?? ''),
        status: String(b.status ?? ''),
        cod_amount: Number(b.cod_amount ?? 0),
        delivery_charge: Number(b.delivery_charge ?? 0),
        tracking_message: String(b.tracking_message ?? '').slice(0, 300),
        provider_updated_at: String(b.updated_at ?? ''),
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
