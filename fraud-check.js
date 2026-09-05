// Vercel Serverless: Courier fraud lookup proxy (extra env lage na).
// Client: POST /api/fraud-check {phone:"01XXXXXXXXX"}
//   -> 200 {ok:true, total, delivered, cancelled, rate}
//   -> 502 {ok:false, error} (client tokhon sudhu nijer dokaner history dekhabe)
export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') return res.status(405).json({ ok: false, error: 'POST only' });

  const phone = String(((req.body || {}).phone || '')).replace(/[^0-9]/g, '');
  if (!/^01\d{9}$/.test(phone)) return res.status(400).json({ ok: false, error: 'bad phone' });

  try {
    const ctrl = new AbortController();
    const to = setTimeout(() => ctrl.abort(), 9000);
    const r = await fetch('https://elitemart.com.bd/fraud-check/lookup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ phone }),
      signal: ctrl.signal,
    });
    clearTimeout(to);
    const j = await r.json().catch(() => ({}));
    // Response shape kokhon kokhon bodlay — sob variant theke number ber koro
    const d = (j && (j.data || j.result || {})) || {};
    const num = (v) => {
      const n = parseInt(String(v ?? '').replace(/[^0-9]/g, ''), 10);
      return isNaN(n) ? 0 : n;
    };
    // Variant A (elitemart flat): total_orders / total_delivered / total_cancelled / delivery_rate
    let total = num(d.total_orders ?? d.total ?? d.totalOrders);
    let delivered = num(d.total_delivered ?? d.delivered ?? d.success ?? d.total_success);
    let cancelled = num(d.total_cancelled ?? d.cancelled ?? d.cancel ?? d.total_cancel);
    // Variant B (summary style): data.totalSummary {total, success, cancel}
    const ts = d.totalSummary || d.summary || {};
    if (!total && (ts.total || ts.success || ts.cancel)) {
      total = num(ts.total);
      delivered = num(ts.success ?? ts.delivered);
      cancelled = num(ts.cancel ?? ts.cancelled);
    }
    // Variant C: couriers[] array jog kore (orders/delivered/cancelled ba success/cancel key)
    const couriers = d.couriers || d.courier || d.details || [];
    if (!total && Array.isArray(couriers) && couriers.length) {
      for (const c of couriers) {
        total += num(c.orders ?? c.total);
        delivered += num(c.delivered ?? c.success);
        cancelled += num(c.cancelled ?? c.cancel);
      }
    }
    let rate = 0;
    const rateRaw = String(d.delivery_rate ?? d.success_rate ?? '');
    const m = rateRaw.match(/[\d.]+/);
    if (m) rate = Math.round(parseFloat(m[0]) * 10) / 10;
    else if (total > 0) rate = Math.round((delivered / total) * 1000) / 10;
    return res.status(200).json({ ok: true, total, delivered, cancelled, rate });
  } catch (e) {
    return res.status(502).json({ ok: false, error: 'lookup failed: ' + String(e).slice(0, 120) });
  }
}
