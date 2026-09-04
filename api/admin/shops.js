// Admin API: shops — list all shops (admin) / own shop (owner).
// Caller: Authorization: Bearer <user JWT>
import { verifyCaller, svcHeaders, cors } from '../_auth.js';

export default async function handler(req, res) {
  cors(res);
  if (req.method === 'OPTIONS') return res.status(200).end();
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
