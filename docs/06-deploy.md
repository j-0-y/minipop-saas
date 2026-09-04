# 06 — Deploy (Vercel)

1. GitHub repo (`minipop-saas`) → Vercel Import → Framework: **Next.js** (auto) → Deploy.
2. Settings → Environment Variables (agertai + 2 notun):
   STEADFAST_API_KEY, STEADFAST_SECRET_KEY, WEBHOOK_TOKEN, SHOP_ID,
   SUPABASE_URL, SUPABASE_SERVICE_KEY, SUPABASE_ANON_KEY,
   **NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY** (same value).
3. Redeploy → test `/` + `/admin.html`.
4. Domain: Settings → Domains → Add (.com kinte ~৳1300/yr) → DNS → auto HTTPS.
5. Webhook: Steadfast dashboard Callback = `https://domain/api/webhook` + token.

**Rollback:** Deployments → ager deployment → Promote. **Legacy app:** `/legacy/index.html`.
**Note:** `api/*.js` + Next.js ek deploy e co-exist kore (verify: build log + `/api/admin/shops` 401 probe).
