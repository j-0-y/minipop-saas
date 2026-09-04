// Admin API: users — list / create / delete.
// Rules: admin = sob; owner = sudhu nijer shop er staff; staff = na.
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

  if (req.method === 'GET') {
    if (me.role !== 'admin' && me.role !== 'owner')
      return res.status(403).json({ error: 'Permission nai' });
    let url = `${base}/rest/v1/profiles?select=id,email,role,shop_id,created_at&order=created_at.desc&limit=200`;
    if (me.role === 'owner') url += `&shop_id=eq.${encodeURIComponent(me.shop_id || '')}`;
    const r = await fetch(url, { headers: H });
    return res.status(r.status).json(await r.json());
  }

  if (req.method === 'POST') {
    const { email, password, role, shop_id } = req.body || {};
    if (!email || !password || password.length < 6)
      return res.status(400).json({ error: 'Email + kompokkhe 6 okkhorer password din' });
    let targetRole = role || 'staff';
    let targetShop = shop_id;
    if (me.role === 'owner') {
      if (targetRole !== 'staff')
        return res.status(403).json({ error: 'Malik sudhu staff banate pare' });
      targetShop = me.shop_id;
    } else if (me.role !== 'admin') {
      return res.status(403).json({ error: 'Permission nai' });
    }
    if (me.role === 'admin' && !['owner', 'staff', 'admin'].includes(targetRole))
      return res.status(400).json({ error: 'Role hobe: owner / staff / admin' });
    if (!targetShop && targetRole !== 'admin')
      return res.status(400).json({ error: 'Shop code lagbe' });
    // 1) auth user
    const cu = await fetch(`${base}/auth/v1/admin/users`, {
      method: 'POST',
      headers: H,
      body: JSON.stringify({ email, password, email_confirm: true }),
    });
    const cud = await cu.json().catch(() => ({}));
    if (!cu.ok)
      return res.status(cu.status).json({ error: cud.msg || cud.message || 'User toiri hoyni' });
    const uid = cud.id || (cud.user && cud.user.id);
    if (!uid) return res.status(500).json({ error: 'UID paini' });
    // 2) profile
    const pr = await fetch(`${base}/rest/v1/profiles`, {
      method: 'POST',
      headers: { ...H, Prefer: 'return=representation' },
      body: JSON.stringify({ id: uid, email, role: targetRole, shop_id: targetShop || null }),
    });
    if (!pr.ok) {
      await fetch(`${base}/auth/v1/admin/users/${uid}`, { method: 'DELETE', headers: H });
      return res.status(500).json({ error: 'Profile hoyni: ' + (await pr.text()).slice(0, 150) });
    }
    return res.status(200).json({ ok: true, email, role: targetRole });
  }

  if (req.method === 'PUT') {
    const { uid, role, shop_id } = req.body || {};
    if (!uid) return res.status(400).json({ error: 'uid lagbe' });
    if (uid === me.id) return res.status(400).json({ error: 'Nijer role bodlano jabe na' });
    if (me.role !== 'admin') return res.status(403).json({ error: 'Sudhu admin role bodlate pare' });
    if (!['admin', 'owner', 'staff'].includes(role))
      return res.status(400).json({ error: 'Role hobe: admin / owner / staff' });
    if (role !== 'admin' && !shop_id)
      return res.status(400).json({ error: 'Owner/Staff er dokan code lagbe' });
    const r = await fetch(`${base}/rest/v1/profiles?id=eq.${uid}`, {
      method: 'PATCH',
      headers: H,
      body: JSON.stringify({ role, shop_id: role === 'admin' ? null : shop_id }),
    });
    if (!r.ok) return res.status(500).json({ error: 'Update hoyni: ' + (await r.text()).slice(0, 150) });
    return res.status(200).json({ ok: true });
  }

  if (req.method === 'DELETE') {
    const uid = (req.query && req.query.uid) || ((req.body || {}).uid);
    if (!uid) return res.status(400).json({ error: 'uid lagbe' });
    if (uid === me.id) return res.status(400).json({ error: 'Nijeke bad dewa jabe na' });
    const t = await fetch(`${base}/rest/v1/profiles?id=eq.${uid}&select=id,role,shop_id`, { headers: H });
    const tr = ((await t.json().catch(() => [])) || [])[0];
    if (!tr) return res.status(404).json({ error: 'User nai' });
    if (me.role === 'owner') {
      if (tr.shop_id !== me.shop_id || tr.role !== 'staff')
        return res.status(403).json({ error: 'Nijer staff chara bad dewa jabe na' });
    } else if (me.role !== 'admin') {
      return res.status(403).json({ error: 'Permission nai' });
    }
    await fetch(`${base}/rest/v1/profiles?id=eq.${uid}`, { method: 'DELETE', headers: H });
    await fetch(`${base}/auth/v1/admin/users/${uid}`, { method: 'DELETE', headers: H });
    return res.status(200).json({ ok: true });
  }

  return res.status(405).json({ error: 'Method na' });
}
