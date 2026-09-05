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
    const d = (j && (j.data || {})) || {};
    const num = (v) => {
      const n = parseInt(String(v ?? '').replace(/[^0-9]/g, ''), 10);
      return isNaN(n) ? 0 : n;
    };
    const total = num(d.total_orders ?? d.total);
    const delivered = num(d.total_delivered ?? d.delivered ?? d.success);
    const cancelled = num(d.total_cancelled ?? d.cancelled ?? d.cancel);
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
