// Vercel Serverless: Steadfast proxy — /api/steadfast/* -> portal.packzy.com/api/v1/*
// Env: STEADFAST_API_KEY, STEADFAST_SECRET_KEY
// Frontend already calls /api/steadfast/... first, so on Vercel this just works.
const BASE = process.env.STEADFAST_BASE_URL || 'https://portal.packzy.com/api/v1';

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  if (req.method === 'OPTIONS') return res.status(200).end();

  const key = process.env.STEADFAST_API_KEY;
  const secret = process.env.STEADFAST_SECRET_KEY;
  if (!key || !secret) return res.status(500).json({ error: 'STEADFAST_API_KEY/SECRET_KEY missing in Vercel env' });

  const parts = req.query.path || [];
  const sub = '/' + (Array.isArray(parts) ? parts.join('/') : parts);
  const url = BASE + sub + (req.url.includes('?') ? '' : '');

  try {
    const r = await fetch(url, {
      method: req.method,
      headers: { 'Content-Type': 'application/json', 'Api-Key': key, 'Secret-Key': secret },
      body: req.method === 'GET' || req.method === 'HEAD' ? undefined : JSON.stringify(req.body || {}),
    });
    const text = await r.text();
    res.status(r.status).setHeader('Content-Type', 'application/json').send(text);
  } catch (e) {
    res.status(502).json({ error: 'Steadfast unreachable: ' + String(e).slice(0, 200) });
  }
}
