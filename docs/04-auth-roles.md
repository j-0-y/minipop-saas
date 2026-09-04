# 04 — Auth & Roles

| Role | Login | Dekhe | Korte pare |
|---|---|---|---|
| 🛡️ admin | `/admin(.html)` | sob shop+user | user/shop create, role change, delete |
| 👑 owner | `/` | nijer shop | sob (stock/order/hisab/team), staff banay |
| 🧑‍💼 staff | `/` | nijer shop (limited) | order/stock/reply; hisab+setup+delete NA |

**Onboarding:** admin → owner banay (shop code soho) → owner login → dokan auto-claim
(purano local mal thakle migrate hoy) → owner → staff banay → staff login.

**App login flow:** session? → profile (role/shop) → realtime subscribe → last tab restore.
Logout: profile menu. Remember-me default ON (30 din), off korle tab bondhe logout.
