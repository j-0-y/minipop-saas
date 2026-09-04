# 05 — API contracts (freeze)

Base: same domain `/api/*`. Auth: `Authorization: Bearer <user JWT>` (admin APIs).

| Endpoint | Ki kore |
|---|---|
| `POST /api/steadfast/create_order` | Parcel (invoice=order ID, item_description, total_lot, note sudhu likhle) |
| `POST /api/steadfast/create_order/bulk-order` | Bulk (max 500, per-item result) |
| `GET /api/steadfast/status_by_cid|invoice|trackingcode` | Live status |
| `GET /api/steadfast/get_balance` | Balance |
| `POST /api/webhook` | Steadfast events → shop_events (Bearer WEBHOOK_TOKEN) |
| `GET/POST/PUT/DELETE /api/admin/users` | User list/create/role/shop/delete |
| `GET/POST/DELETE /api/admin/shops` | Shop list/create/delete |

**Steadfast statuses:** in_review → pending → hold → delivered / cancelled / partial_delivered (+approval_pending).
**Cancel flow:** cancelled → stock `(+N আসছে)` → "Return পেয়েছি" → stock+. Return API o ache (dashboard use).
**Rider info:** API dey na — tracking message notification e ase.
