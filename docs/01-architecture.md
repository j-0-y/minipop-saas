# 01 — Architecture

```
Phone/PC browser
 ├── Next.js frontend (Vercel) — app/*  [migration cholche]
 ├── Classic frontend (Vercel static) — /legacy/*.html [live, backup]
 │
 ├── Supabase (same project, freeze)
 │    Auth (email/pass) → profiles(role, shop_id)
 │    shops: 1 row/shop {data: products/orders/moves/ads/notifs/settings}
 │    shop_events: Steadfast webhook queue → app drain kore
 │    RLS: jar data se dekhbe (service_role bypass for APIs)
 │
 └── Vercel serverless /api/* (Node, zero-deps — freeze)
      /api/steadfast/* → Steadfast proxy (key server env e)
      /api/webhook     → Steadfast events → shop_events
      /api/admin/*     → user/shop CRUD (JWT verify + service_role)
```

**Data flow (order):** Facebook message → order save (stock minus) → auto parcel
(Steadfast, invoice=order ID) → webhook status → delivered/cancel → stock/profit update.

**Golden rules:** invoice = order ID (kokhono bodlano jabe na — webhook matching key).
COD = customer dibe (Steadfast e jay). Profit = (COD − delivery fee) − kena − courier − ad.
