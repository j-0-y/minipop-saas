# 02 — Migration (Vanilla → Next.js)

**Strategy:** root e Next.js, old app `/legacy/` te live, page-by-page rebuild, rollback = 1 click (Vercel ager deployment).

| Phase | Kaj | Status |
|---|---|---|
| 0 | Analysis + plan | ✅ done |
| 1 | Scaffold (config/lib/types/docs) + hub pages | ✅ done (ei deploy) |
| 2 | Auth shell (login/session/role gate) | ⏳ next |
| 3 | Pages: Home → Stock → Orders → Reports → Setup | ⏳ |
| 4 | Admin (/admin) + notif/image parity | ⏳ |
| 5 | Cutover `/` → new app, `/legacy` backup, docs final | ⏳ |

**Stack:** Next 14.2 + React 18 + TS (lenient) + Tailwind 3. Build-fail shield ON
(`ignoreBuildErrors`, lint off) — verify Vercel build log diye.

**Backend freeze:** `api/*`, Supabase schema/auth, env names, domain — change nai.
Sudhu **ADD**: `NEXT_PUBLIC_SUPABASE_URL` + `NEXT_PUBLIC_SUPABASE_ANON_KEY` (browser er jonno).
