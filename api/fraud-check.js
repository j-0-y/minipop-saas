// Vercel Serverless: Courier fraud lookup proxy.
//
// Source priority (prothom jeta pabe oitai):
//  0) bdcourier ............ Vercel env BDCOURIER_API_KEY thakle (official multi-courier + risk_verdict)
//     POST https://api.bdcourier.com/courier-check {phone} + Bearer KEY
//     Per-shop key chaile client body-te {bdcourierKey} pathate pare (SetupTab theke save hoy)
//  1) fraudbd ................ Vercel env FRAUDBD_API_KEY thakle (real multi-courier + rating)
//  2) Steadfast portal ........ Vercel env STEADFAST_PORTAL_EMAIL/PASSWORD thakle
//     (dashboard-er nijer endpoint use kore — nijer account diye login; key kokhono browser e jay na)
//  3) Free lookup ............. key lage na (coverage kom hote pare)
//
// Client: POST /api/fraud-check {phone:"01XXXXXXXXX", bdcourierKey?: "..."}
//   -> 200 {ok:true, source, total, delivered, cancelled, rate, couriers:[...], reports:[...], risk_verdict, portalNote}
// Env: BDCOURIER_API_KEY (notun dashboard theke copy kore Vercel env-e bosan, tarpor Redeploy)
export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  if (req.method === 'OPTIONS') return res.status(200).end();
  // Browser-e khulle deployment check (GET = diagnostic, POST = asol check)
  if (req.method === 'GET') {
    return res.status(200).json({ ok: true, service: 'fraud-check', method: 'POST', hint: 'POST {phone} pathan. Eita dekhle backend live ache.' });
  }
  if (req.method !== 'POST') return res.status(405).json({ ok: false, error: 'POST only' });

  const body = req.body || {};
  const phone = String(body.phone || '').replace(/[^0-9]/g, '');
  if (!/^01\d{9}$/.test(phone)) return res.status(400).json({ ok: false, error: 'bad phone' });

  const UA = 'Mozilla/5.0 MiniPop-SaaS';
  const num = (v) => {
    const n = parseInt(String(v ?? '').replace(/[^0-9]/g, ''), 10);
    return isNaN(n) ? 0 : n;
  };
  const numF = (v) => {
    const n = parseFloat(String(v ?? '').replace(/[^0-9.]/g, ''));
    return isNaN(n) ? 0 : n;
  };
  const rateOf = (raw, delivered, total) => {
    const m = String(raw ?? '').match(/[\d.]+/);
    if (m) return Math.round(parseFloat(m[0]) * 10) / 10;
    return total > 0 ? Math.round((delivered / total) * 1000) / 10 : 0;
  };
  const normCourier = (name, orders, delivered, cancelled, rateRaw, rating) => ({
    name: String(name || 'Courier'),
    orders: num(orders),
    delivered: num(delivered),
    cancelled: num(cancelled),
    rate: rateOf(rateRaw, num(delivered), num(orders)),
    rating: String(rating || ''),
  });

  const fetchTimeout = (url, opts, ms) => {
    const ctrl = new AbortController();
    const to = setTimeout(() => ctrl.abort(), ms || 10000);
    return fetch(url, { ...opts, signal: ctrl.signal }).finally(() => clearTimeout(to));
  };

  let portalNote = '';
  let portalErr = '';
  let bdcourierErr = '';

  // ---------- 0) BD Courier (official) ----------
  try {
    const bdKey = (
      process.env.BDCOURIER_API_KEY ||
      process.env.BD_COURIER_API_KEY ||
      process.env.BDCOURIER_KEY ||
      body.bdcourierKey ||
      body.bdCourierKey ||
      body.apiKey ||
      ''
    ).toString().trim();
    if (bdKey) {
      let r;
      try {
        r = await fetchTimeout(
          'https://api.bdcourier.com/courier-check',
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: 'Bearer ' + bdKey,
              'User-Agent': UA,
              Accept: 'application/json',
            },
            body: JSON.stringify({ phone }),
          },
          10000
        );
      } catch (e) {
        bdcourierErr = 'network: ' + String(e && e.message ? e.message : e).slice(0, 80);
        r = null;
      }
      if (r) {
        const j = await r.json().catch(() => ({}));
        if (r.ok && j && j.status === 'success' && j.data) {
          const d = j.data || {};
          const summary = d.summary || {};
          const total = num(summary.total_parcel);
          const delivered = num(summary.success_parcel);
          const cancelled = num(summary.cancelled_parcel);
          const rate = numF(summary.success_ratio);
          const couriers = [];
          for (const k of Object.keys(d)) {
            if (k === 'summary') continue;
            const v = d[k] || {};
            if (!v || typeof v !== 'object' || v.total_parcel == null) continue;
            const o = normCourier(
              v.name || k,
              v.total_parcel,
              v.success_parcel,
              v.cancelled_parcel,
              v.success_ratio,
              ''
            );
            // short report-e sudhu record-ache emon courier (0 parcel bad)
            if (o.orders > 0) couriers.push(o);
          }
          couriers.sort((a, b) => b.orders - a.orders);
          const rv = j.risk_verdict || null;
          const risk_verdict = rv
            ? {
                level: String(rv.level || ''),
                label: String(rv.label || ''),
                action: String(rv.action || ''),
                color: String(rv.color || ''),
                reasons: Array.isArray(rv.reasons) ? rv.reasons.map((x) => String(x).slice(0, 160)) : [],
              }
            : null;
          const reports = Array.isArray(j.reports)
            ? j.reports
                .filter((x) => x && (x.title || x.detail))
                .slice(0, 5)
                .map((x) => ({
                  title: String(x.title || x.label || 'report').slice(0, 80),
                  detail: String(x.detail || x.message || '').slice(0, 140),
                }))
            : [];
          return res.status(200).json({
            ok: true,
            source: 'bdcourier',
            total,
            delivered,
            cancelled,
            rate,
            couriers: couriers.slice(0, 7),
            reports,
            risk_verdict,
          });
        } else {
          const msg = String((j && (j.message || j.error)) || ('HTTP ' + r.status)).slice(0, 140);
          bdcourierErr = msg;
          // 401 = key vul/expired — niche fallback-e jabe, kintu karon ta mone rakho
          if (/invalid|unauth|token|401|403/i.test(msg)) {
            portalNote = 'BD Courier key: ' + msg.slice(0, 80) + ' (SetupTab-e notun key bosan)';
          }
        }
      }
    }
  } catch (e) {
    bdcourierErr = String((e && e.message) || e).slice(0, 100);
  }

  // ---------- 1) fraudbd (key thakle) ----------
  try {
    const fbKey = process.env.FRAUDBD_API_KEY;
    if (fbKey) {
      const fr = await fetch('https://fraudbd.com/api/check-courier-info', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', api_key: fbKey, 'User-Agent': UA },
        body: JSON.stringify({ phone_number: phone }),
      });
      const fj = await fr.json().catch(() => ({}));
      const data = (fj && (fj.data || {})) || {};
      const sums = data.Summaries || data.summaries || {};
      const couriers = [];
      let t = 0, d = 0, c = 0;
      for (const k of Object.keys(sums)) {
        const s = sums[k] || {};
        const o = normCourier(k, s.total, s.success ?? s.delivered, s.cancel ?? s.cancelled, s.success_rate ?? s.successRate, s.customer_rating || s.risk_level || s.message);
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
        return res.status(200).json({ ok: true, source: 'fraudbd', total: t, delivered: d, cancelled: c, rate: rateOf('', d, t), couriers, reports: [], bdcourierErr: bdcourierErr || undefined, portalNote: portalNote || undefined });
      }
    }
  } catch {}

  // ---------- 2) Steadfast portal (dashboard-er endpoint, env login thakle) ----------
  // Warm instance-e session reuse hoy; na hole proti bar login (2-4 sec lagte pare).
  let portalJar = globalThis.__steadfastPortalJar || null;
  let portalTried = false;
  try {
    const email = process.env.STEADFAST_PORTAL_EMAIL;
    const password = process.env.STEADFAST_PORTAL_PASSWORD;
    if (email && password) {
      portalTried = true;
      const BASE = 'https://merchant.packzy.com';
      const jar = {};
      const grab = (r) => {
        let parts = [];
        try {
          if (typeof r.headers.getSetCookie === 'function') parts = r.headers.getSetCookie() || [];
        } catch {}
        if (!parts.length) {
          const s = r.headers.get('set-cookie');
          if (s) parts = [s];
        }
        for (const p of parts) {
          const kv = String(p).split(';')[0];
          const i = kv.indexOf('=');
          if (i > 0) jar[kv.slice(0, i).trim()] = kv.slice(i + 1).trim();
        }
      };
      const cookies = () => Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; ');
      const fetchPhone = async () => {
        const xsrf = jar['XSRF-TOKEN'] ? decodeURIComponent(jar['XSRF-TOKEN']) : '';
        const gr = await fetch(BASE + '/user/consignment/getbyphone/' + encodeURIComponent(phone), {
          headers: { Cookie: cookies(), 'X-XSRF-TOKEN': xsrf, 'User-Agent': UA, Accept: 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
        });
        return { status: gr.status, body: await gr.json().catch(() => null) };
      };
      const doLogin = async () => {
        const lp = await fetch(BASE + '/login', { headers: { 'User-Agent': UA, Accept: 'text/html' } });
        grab(lp);
        const html = await lp.text();
        const token =
          ((html.match(/name="_token"\s+value="([^"]+)"/) || [])[1] ||
            (html.match(/value="([^"]+)"\s+name="_token"/) || [])[1] ||
            (html.match(/_token\s*[:=]\s*['"]([^'"]+)['"]/) || [])[1] ||
            '');
        if (!token) throw new Error('portal login page token paini');
        const lr = await fetch(BASE + '/login', {
          method: 'POST',
          redirect: 'manual',
          headers: {
            'Content-Type': 'application/x-www-form-urlencoded',
            Cookie: cookies(),
            'User-Agent': UA,
            Accept: 'text/html',
            Referer: BASE + '/login',
          },
          body: new URLSearchParams({ _token: token, email, password }),
        });
        grab(lr);
        if (!jar['steadfast_courier_session']) throw new Error('portal login hoyni (email/password check korun)');
      };
      // cached session thakle age try, na hole login
      if (portalJar) Object.assign(jar, portalJar);
      let got = await fetchPhone().catch(() => null);
      if (!got || got.status === 401 || got.status === 419 || got.body == null || typeof got.body === 'string') {
        for (const k of Object.keys(jar)) delete jar[k];
        await doLogin();
        got = await fetchPhone().catch(() => null);
      }
      if (got && got.status === 200 && got.body && typeof got.body !== 'string') {
        globalThis.__steadfastPortalJar = { ...jar };
        const gj = got.body;
        const list = Array.isArray(gj) ? gj : gj.consignments || gj.data || gj.orders || [];
        if (Array.isArray(list)) {
          let delivered = 0, cancelled = 0, frauds = 0;
          const reports = [];
          for (const cc of list) {
            const s = String(cc.status || cc.delivery_status || '').toLowerCase();
            const isFraud = !!(cc.is_fraud || cc.fraud || /fraud/.test(s));
            if (isFraud) {
              frauds++;
              if (reports.length < 5) {
                reports.push({
                  title: `🚨 ${cc.consignment_id || cc.invoice || 'parcel'}`,
                  detail: String(cc.details || cc.note || cc.tracking_message || s || '').slice(0, 140),
                });
              }
            }
            if (s.includes('deliver')) delivered++;
            else if (s.includes('cancel')) cancelled++;
          }
          const total = list.length;
          // portal-e record thakle eitai final (dashboard-er data); na thakle free lookup try koro
          if (total > 0 || reports.length > 0) {
            return res.status(200).json({
              ok: true,
              source: 'steadfast',
              total,
              delivered,
              cancelled,
              rate: rateOf('', delivered, total),
              couriers: total ? [{ name: 'Steadfast', orders: total, delivered, cancelled, rate: rateOf('', delivered, total), rating: frauds ? `${frauds} fraud flag` : '' }] : [],
              reports,
              bdcourierErr: bdcourierErr || undefined,
            });
          }
          // portal login thik, kintu number-e record nai — free aggregator-e dekho
        }
      }
    }
  } catch (e) {
    globalThis.__steadfastPortalJar = null;
    // niche free lookup-e porbe; karon ta error-e thakbe jodi free-o fail kore
    portalErr = String((e && e.message) || e).slice(0, 100);
    if (portalTried && !portalNote) portalNote = portalErr;
  }

  // ---------- 3) Free lookup ----------
  async function lookup(lookupBody) {
    const ctrl = new AbortController();
    const to = setTimeout(() => ctrl.abort(), 9000);
    try {
      const r = await fetch('https://elitemart.com.bd/fraud-check/lookup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'User-Agent': UA, Accept: 'application/json' },
        body: JSON.stringify(lookupBody),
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
      const extraParts = [];
      if (bdcourierErr) extraParts.push('bdcourier: ' + bdcourierErr);
      if (portalErr) extraParts.push('portal: ' + portalErr);
      const extra = extraParts.length ? ` (${extraParts.join(' | ')})` : '';
      return res.status(502).json({ ok: false, error: 'courier server: ' + msg + extra });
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
        const o = normCourier(cc.courier_name || cc.name, cc.orders ?? cc.total, cc.delivered ?? cc.success, cc.cancelled ?? cc.cancel, cc.delivery_rate, cc.customer_rating || cc.risk_level);
        if (o.orders || o.rating) couriers.push(o);
        if (!total) {
          total += o.orders;
          delivered += o.delivered;
          cancelled += o.cancelled;
        }
      }
    }
    const rate = rateOf(d.delivery_rate ?? d.success_rate, delivered, total);
    return res.status(200).json({ ok: true, source: 'free', total, delivered, cancelled, rate, couriers, reports: [], bdcourierErr: bdcourierErr || undefined, portalNote: portalNote || undefined });
  } catch (e) {
    const extraParts = [];
    if (bdcourierErr) extraParts.push('bdcourier: ' + bdcourierErr);
    if (typeof portalErr !== 'undefined' && portalErr) extraParts.push('portal: ' + portalErr);
    const extra = extraParts.length ? ` (${extraParts.join(' | ')})` : '';
    return res.status(502).json({ ok: false, error: 'lookup failed: ' + String(e).slice(0, 120) + extra });
  }
}
