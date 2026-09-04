// Shared helper for /api/admin/* — verifies caller via Supabase Auth + profiles.
// Env: SUPABASE_URL, SUPABASE_SERVICE_KEY (+ SUPABASE_ANON_KEY optional)
export function cors(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
}
export function svcHeaders() {
  const svc = process.env.SUPABASE_SERVICE_KEY;
  return { 'Content-Type': 'application/json', apikey: svc, Authorization: `Bearer ${svc}` };
}
// Returns {user, profile} or null. profile = {id,email,role,shop_id}
export async function verifyCaller(req) {
  try {
    const h = req.headers.authorization || '';
    const tok = h.startsWith('Bearer ') ? h.slice(7) : '';
    if (!tok) return null;
    const base = process.env.SUPABASE_URL;
    const svc = process.env.SUPABASE_SERVICE_KEY;
    const anon = process.env.SUPABASE_ANON_KEY || svc;
    const u = await fetch(`${base}/auth/v1/user`, {
      headers: { apikey: anon, Authorization: `Bearer ${tok}` },
    });
    if (!u.ok) return null;
    const user = await u.json();
    const p = await fetch(
      `${base}/rest/v1/profiles?id=eq.${user.id}&select=id,email,role,shop_id`,
      { headers: svcHeaders() }
    );
    const rows = await p.json().catch(() => []);
    if (!rows || !rows[0]) return null;
    return { user, profile: rows[0] };
  } catch (e) {
    return null;
  }
}
