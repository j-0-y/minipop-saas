# 02 — Migration (Vanilla → Next.js)

**Strategy:** root e Next.js, old app `/legacy/` te live, page-by-page rebuild, rollback = 1 click (Vercel ager deployment).

| Phase | Kaj | Status |
|---|---|---|
| 0 | Analysis + plan | ✅ done |
| 1 | Scaffold (config/lib/types/docs) + hub pages | ✅ done + live |
| 2 | Auth shell + Home stats (/app) + landing (/) + /login | ✅ done |
| Routes | `/`=landing, `/login`=login, `/app`=SaaS, `/admin`=secret (unlinked), `/legacy/`=classic | ✅ |
| 3 | Pages: Stock ✅ Orders ✅ Reports ✅ Setup ✅ | ✅ done — full shop app React e |
| 4 | Admin (/admin) React | ⏳ next (classic cholche) |
| 4 | Admin (/admin) + notif/image parity | ⏳ |
| 5 | Cutover `/` → new app, `/legacy` backup, docs final | ⏳ |

**Stack:** Next 14.2 + React 18 + TS (lenient) + Tailwind 3. Build-fail shield ON
(`ignoreBuildErrors`, lint off) — verify Vercel build log diye.

**Backend freeze:** `api/*`, Supabase schema/auth, env names, domain — change nai.
Sudhu **ADD**: `NEXT_PUBLIC_SUPABASE_URL` + `NEXT_PUBLIC_SUPABASE_ANON_KEY` (browser er jonno).
