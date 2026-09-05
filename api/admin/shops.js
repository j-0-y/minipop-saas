// Admin API: shops — list (admin: all, owner: own) + create/delete (admin only).
// Caller: Authorization: Bearer <user JWT>
import { verifyCaller, svcHeaders, cors } from '../_auth.js';

export default async function handler(req, res) {
  cors(res);
  if (req.method === 'OPTIONS') return res.status(200).end();
  const base = process.env.SUPABASE_URL;
  const H = svcHeaders();
  const caller = await verifyCaller(req);
  if (!caller) return res.status(401).json({ error: 'Age login korun' });
  const me = caller.profile;

  if (req.method === 'POST') {
    if (me.role !== 'admin') return res.status(403).json({ error: 'Sudhu admin dokan banate pare' });
    const { id, owner_email } = req.body || {};
    const code = ((id || '').trim().toLowerCase().replace(/[^a-z0-9-]/g, '') || '').slice(0, 40);
    if (!code) return res.status(400).json({ error: 'Dokan code din (english, space chara)' });
    const ex = await fetch(`${base}/rest/v1/shops?id=eq.${code}&select=id`, { headers: H });
    const exj = await ex.json().catch(() => []);
    if (exj && exj.length) return res.status(400).json({ error: 'Ei code e dokan ache' });
    let owner_id = null;
    if (owner_email) {
      const u = await fetch(
        `${base}/rest/v1/profiles?email=eq.${encodeURIComponent(owner_email.trim())}&select=id`,
        { headers: H }
      );
      const uj = await u.json().catch(() => []);
      if (!uj || !uj[0])
        return res.status(400).json({ error: 'Oi email e user nai — age user banan' });
      owner_id = uj[0].id;
      await fetch(`${base}/rest/v1/profiles?id=eq.${owner_id}`, {
        method: 'PATCH',
        headers: H,
        body: JSON.stringify({ shop_id: code, role: 'owner' }),
      });
    }
    const ins = await fetch(`${base}/rest/v1/shops`, {
      method: 'POST',
      headers: { ...H, Prefer: 'return=representation' },
      body: JSON.stringify({
        id: code,
        owner_id,
        data: { products: [], orders: [], moves: [], ads: [] },
        updated_at: 0,
      }),
    });
    if (!ins.ok)
      return res.status(500).json({ error: 'Dokan hoyni: ' + (await ins.text()).slice(0, 150) });
    return res.status(200).json({ ok: true, id: code });
  }

  // Edit: malik bodlano (code rename hoy na — sob jaygay code diye link)
  if (req.method === 'PUT') {
    if (me.role !== 'admin') return res.status(403).json({ error: 'Sudhu admin bodlate pare' });
    const { id, owner_email } = req.body || {};
    const code = ((id || '').trim().toLowerCase() || '').slice(0, 40);
    if (!code) return res.status(400).json({ error: 'shop code lagbe' });
    const cur = await fetch(`${base}/rest/v1/shops?id=eq.${encodeURIComponent(code)}&select=id,owner_id`, { headers: H });
    const curj = await cur.json().catch(() => []);
    if (!curj || !curj.length) return res.status(404).json({ error: 'Dokan nai' });
    const prevOwner = curj[0].owner_id || null;
    let owner_id = null;
    const em = (owner_email || '').trim();
    if (em) {
      const u = await fetch(`${base}/rest/v1/profiles?email=eq.${encodeURIComponent(em)}&select=id`, { headers: H });
      const uj = await u.json().catch(() => []);
      if (!uj || !uj[0]) return res.status(400).json({ error: 'Oi email e user nai — age user banan' });
      owner_id = uj[0].id;
      await fetch(`${base}/rest/v1/profiles?id=eq.${owner_id}`, {
        method: 'PATCH',
        headers: H,
        body: JSON.stringify({ shop_id: code, role: 'owner' }),
      });
      // ager malik thakle staff kore dao (2 malik jhamela hobe na)
      if (prevOwner && prevOwner !== owner_id) {
        await fetch(`${base}/rest/v1/profiles?id=eq.${prevOwner}`, {
          method: 'PATCH',
          headers: H,
          body: JSON.stringify({ role: 'staff' }),
        });
      }
    }
    await fetch(`${base}/rest/v1/shops?id=eq.${encodeURIComponent(code)}`, {
      method: 'PATCH',
      headers: H,
      body: JSON.stringify({ owner_id }),
    });
    return res.status(200).json({ ok: true, id: code });
  }

  if (req.method === 'DELETE') {
    if (me.role !== 'admin') return res.status(403).json({ error: 'Sudhu admin dokan bad dite pare' });
    const code = ((req.query && req.query.shop) || '').trim().toLowerCase();
    if (!code) return res.status(400).json({ error: 'shop code lagbe' });
    await fetch(`${base}/rest/v1/shop_events?shop_id=eq.${encodeURIComponent(code)}`, {
      method: 'DELETE',
      headers: H,
    });
    await fetch(`${base}/rest/v1/shops?id=eq.${encodeURIComponent(code)}`, {
      method: 'DELETE',
      headers: H,
    });
    await fetch(`${base}/rest/v1/profiles?shop_id=eq.${encodeURIComponent(code)}`, {
      method: 'PATCH',
      headers: H,
      body: JSON.stringify({ shop_id: null }),
    });
    return res.status(200).json({ ok: true });
  }

  if (req.method !== 'GET') return res.status(405).json({ error: 'Method na' });
  const base = process.env.SUPABASE_URL;
  const caller = await verifyCaller(req);
  if (!caller) return res.status(401).json({ error: 'Age login korun' });
  const me = caller.profile;
  if (me.role !== 'admin' && me.role !== 'owner')
    return res.status(403).json({ error: 'Permission nai' });
  let url = `${base}/rest/v1/shops?select=id,owner_id,updated_at&order=updated_at.desc&limit=100`;
  if (me.role === 'owner') url += `&id=eq.${encodeURIComponent(me.shop_id || '')}`;
  const r = await fetch(url, { headers: svcHeaders() });
  const shops = await r.json().catch(() => []);
  // owner email map
  let emails = {};
  try {
    const p = await fetch(`${base}/rest/v1/profiles?select=id,email,role,shop_id&limit=500`, {
      headers: svcHeaders(),
    });
    const profs = await p.json().catch(() => []);
    (profs || []).forEach((x) => {
      emails[x.id] = x.email;
    });
    if (me.role === 'owner') {
      return res.status(200).json({ shops, team: (profs || []).filter((x) => x.shop_id === me.shop_id) });
    }
  } catch (e) {}
  return res.status(200).json({ shops, emails });
}
