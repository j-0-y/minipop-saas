// Vercel Serverless: Courier fraud lookup proxy (extra env lage na —
// FRAUDBD_API_KEY thakle aro valo data ase, na thakleo free lookup chole).
// Client: POST /api/fraud-check {phone:"01XXXXXXXXX"}
//   -> 200 {ok:true, source, total, delivered, cancelled, rate, couriers:[{name,orders,delivered,cancelled,rate,rating}]}
//   -> 502 {ok:false, error} (client tokhon sudhu nijer dokaner history dekhabe)
export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') return res.status(405).json({ ok: false, error: 'POST only' });

  const phone = String(((req.body || {}).phone || '')).replace(/[^0-9]/g, '');
  if (!/^01\d{9}$/.test(phone)) return res.status(400).json({ ok: false, error: 'bad phone' });

  const num = (v) => {
    const n = parseInt(String(v ?? '').replace(/[^0-9]/g, ''), 10);
    return isNaN(n) ? 0 : n;
  };
  const rateOf = (raw, delivered, total) => {
    const m = String(raw ?? '').match(/[\d.]+/);
    if (m) return Math.round(parseFloat(m[0]) * 10) / 10;
    return total > 0 ? Math.round((delivered / total) * 1000) / 10 : 0;
  };

  // 0) fraudbd (Vercel env FRAUDBD_API_KEY thakle — real multi-courier + merchant rating)
  try {
    const fbKey = process.env.FRAUDBD_API_KEY;
    if (fbKey) {
      const fr = await fetch('https://fraudbd.com/api/check-courier-info', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', api_key: fbKey },
        body: JSON.stringify({ phone_number: phone }),
      });
      const fj = await fr.json().catch(() => ({}));
      const data = (fj && (fj.data || {})) || {};
      const sums = data.Summaries || data.summaries || {};
      const couriers = [];
      let t = 0, d = 0, c = 0;
      for (const k of Object.keys(sums)) {
        const s = sums[k] || {};
        const o = {
          name: k,
          orders: num(s.total),
          delivered: num(s.success ?? s.delivered),
          cancelled: num(s.cancel ?? s.cancelled),
          rate: 0,
          rating: String(s.customer_rating || s.risk_level || s.message || ''),
        };
        o.rate = rateOf(s.success_rate ?? s.successRate, o.delivered, o.orders);
        if (o.orders || o.rating) {
          couriers.push(o);
          t += o.orders;
          d += o.delivered;
          c += o.cancelled;
        }
      }
      if (!couriers.length) {
        const ts = data.totalSummary || {};
        t = num(ts.total);
        d = num(ts.success);
        c = num(ts.cancel);
      }
      if (couriers.length || t) {
        return res.status(200).json({ ok: true, source: 'fraudbd', total: t, delivered: d, cancelled: c, rate: rateOf('', d, t), couriers });
      }
    }
  } catch {}

  // 1) Free lookup (key lage na)
  const UA = { 'Content-Type': 'application/json', 'User-Agent': 'Mozilla/5.0 MiniPop-SaaS', Accept: 'application/json' };
  async function lookup(body) {
    const ctrl = new AbortController();
    const to = setTimeout(() => ctrl.abort(), 9000);
    try {
      const r = await fetch('https://elitemart.com.bd/fraud-check/lookup', {
        method: 'POST',
        headers: UA,
        body: JSON.stringify(body),
        signal: ctrl.signal,
      });
      const j = await r.json().catch(() => ({}));
      return { http: r.status, j };
    } finally {
      clearTimeout(to);
    }
  }

  try {
    let { http, j } = await lookup({ phone });
    const succeeded = (x) => x && (x.success === true || x.status === 200 || x.ok === true);
    if (!succeeded(j)) {
      const r2 = await lookup({ phone_number: phone });
      if (succeeded(r2.j)) {
        http = r2.http;
        j = r2.j;
      }
    }
    if (!succeeded(j)) {
      const msg = String((j && (j.message || j.error)) || '').slice(0, 120) || ('upstream ' + http);
      return res.status(502).json({ ok: false, error: 'courier server: ' + msg });
    }
    const d = (j && (j.data || j.result || {})) || {};
    let total = num(d.total_orders ?? d.total ?? d.totalOrders);
    let delivered = num(d.total_delivered ?? d.delivered ?? d.success ?? d.total_success);
    let cancelled = num(d.total_cancelled ?? d.cancelled ?? d.cancel ?? d.total_cancel);
    const ts = d.totalSummary || d.summary || {};
    if (!total && (ts.total || ts.success || ts.cancel)) {
      total = num(ts.total);
      delivered = num(ts.success ?? ts.delivered);
      cancelled = num(ts.cancel ?? ts.cancelled);
    }
    const couriers = [];
    const list = d.couriers || d.courier || d.details || [];
    if (Array.isArray(list) && list.length) {
      for (const cc of list) {
        const o = {
          name: String(cc.courier_name || cc.name || 'Courier'),
          orders: num(cc.orders ?? cc.total),
          delivered: num(cc.delivered ?? cc.success),
          cancelled: num(cc.cancelled ?? cc.cancel),
          rate: 0,
          rating: String(cc.customer_rating || cc.risk_level || ''),
        };
        o.rate = rateOf(cc.delivery_rate, o.delivered, o.orders);
        if (o.orders || o.rating) couriers.push(o);
        if (!total) {
          total += o.orders;
          delivered += o.delivered;
          cancelled += o.cancelled;
        }
      }
    }
    const rate = rateOf(d.delivery_rate ?? d.success_rate, delivered, total);
    return res.status(200).json({ ok: true, source: 'free', total, delivered, cancelled, rate, couriers });
  } catch (e) {
    return res.status(502).json({ ok: false, error: 'lookup failed: ' + String(e).slice(0, 120) });
  }
}
