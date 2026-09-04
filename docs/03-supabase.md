# 03 — Supabase (freeze — notun DB nai)

**Project:** Singapore region. Tables (SQL v2, app er copy button / chat history te full SQL):

- `shops(id, owner_id, data jsonb, updated_at, by_whom)` — 1 row/shop.
  `data` = {products, orders, moves, ads, notifs, settings{ship}}
- `shop_events(...)` — webhook queue (drain kore delete).
- `profiles(id=auth.uid, email, role[admin|owner|staff], shop_id)` + `join_shop()` RPC (legacy, ekhon admin API use hoy).

**RLS (service_role bypass):** member-read (owner ba same-shop), team-update, owner-insert/delete;
events owner-read + team-del; profiles self/team/owner rules. Helper: `my_shop()`, `my_role()`.

**Auth:** email+password. Confirm-email OFF, public signup OFF (user banay admin/malik).
Session = localStorage (30 din remember-me). Realtime: shops UPDATE + shop_events INSERT.

**Bootstrap admin:** Auth → Add user → UID diye `profiles` insert role=admin (`.env.example` e SQL).
