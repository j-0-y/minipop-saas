# MiniPop SaaS — Product Manual (v2.x)

> **Ei file keno:** puro app er single source of truth — features, data-flow,
> formula, env, troubleshooting. Notun manush ba AI model age EITA porbe,
> tarpor code dhorbe. Code bodlale ei file-o update koro.

---

## 1. Product ki?

Baby-clothing F-commerce (Facebook) seller der **stock + order + Steadfast
courier + profit** — ek app e, mobile-first, Bangla UI. Multi-shop SaaS:
1 row/shop, role-based access.

**Stack:** Next.js 14 (App Router) + React 18 + Tailwind 3 + Supabase
(Auth + Postgres + Realtime) + Vercel (hosting + serverless `api/*`).

**Live routes:**

| Route   | Ki ache |
|---------|---------|
| `/` | Public landing (Banglish), sudhu `/login` CTA |
| `/login` | Email+password login. Signup NAI (account malik/admin banay) |
| `/app` | Main SaaS: tabs `#home #stock #orders #reports #more` (hash = back-button history) |
| `/admin` | System admin panel. Kothao LINK NAI — address bar e likhe dhukte hoy |

---

## 2. Role o permission

| Role | /app tab | Korte pare |
|------|----------|------------|
| `owner` (মালিক) | sob 5 ta | sob: stock/order/edit/delete, setup, team (staff banano) |
| `staff` (স্টাফ) | home/stock/orders | order create/send/track; reports+setup DEKHE NA; edit/delete pare NA |
| `admin` (সাপোর্ট/সিস্টেম) | sob (shop thakle) | `/admin`: dokan+user CRUD. Shop-chara admin sudhu `/admin` (auto-redirect hoy) |

Server (`api/admin/*`) role **abar check kore** — client bypass kore lav nai:
owner sudhu nijer shop er staff banate pare; user/shop create+delete sudhu admin.

---

## 3. Data model (1 row = 1 dokan)

Supabase `shops(id, owner_id, data jsonb, updated_at, by_whom)` + `shop_events`
(webhook queue) + `profiles(id, email, role, shop_id)`.

`data` = `{ products, orders, moves(≤100), ads(legacy), notifs(≤60), settings, salesDay, salesDays(≤365), monthAds }`

**Product:** `{id,name,code,cat,buy,sell,low,variants[{id,size,color,qty}],img?,active?}`
- `active !== false` = bechteche. Purano product-e flag nai = active.
- `img` = compressed JPEG dataURL (~50–220KB, `lib/image.ts` auto-shrink).

**Order:** `{id("OD-xxxxxx"),ts,date,customer,phone,address,items[{productId,variantId,productName,variantLabel,qty,price,buy}],total,cod,zone,dcost,dcharge,charge?,steadfastId?,trackingCode?,liveStatus?,liveUpdate?,lastMsg?,incoming?,status,payment,note}`
- Status: `Pending → Packed → Shipped(স্টেডফাস্টে) → Delivered` + `Cancelled/Returned`.
- `incoming` = ferot-asa mal (cancel er por, stock-e othe nai ekhono).

**AdExpense:** `{id,ts,label,ch,amount(BDT, frozen),usd?,rate?}`.
**Settings:** `{ship{inside,sub,outside:{cost,fee}}, steadfast{key,secret,base}?, fxRate?}`.

Default ship: inside 80/80, sub 100/100, outside 115/fee-130 (kharch/fee).
Default fxRate: 130 ৳/$.

---

## 4. Sync engine (sobcheye guruttopurno — na bujhe haat dio na!)

**Niyom:** localStorage (`baby_stock_v1`) = instant UI. Cloud (Supabase) = truth.
Last-write-wins (pura JSON row upsert).

- `mutate(fn)` — local sync + **900ms debounce** push. Choto/typing-kaaj e.
- `mutateAndSync(fn)` — `flushSync` + timer clear + **`await pushNow()`**.
  **SOB discrete action-e (create/edit/delete/send/status/CID/ad) EITAI use koro.**
  Na korle reload-e data harabe (purano sob bug eitar chilo!).
- `pushNow()` — upsert `{id, data, updated_at: Date.now(), by_whom, owner_id?}`.
  Fail → `cloudMsg = ❌ sync ব্যর্থ: <karon>`.
- Boot (login/app-open): cloud pull → **boot-window merge** (pull chola obosthay
  banano/mucha order+product preserve hoy) → realtime subscribe.
- Realtime: `shops UPDATE` (strict-newer + pending thakle skip) + `shop_events
  INSERT` (owner drain kore delete kore).
- Safety net: tab-hide/close-e pending flush, **proti 60s + tab-focus + online-e
  `pullNow()`** (sudhu strict-notun data, pending thakle skip).
- Channel cleanup on unmount — nahole back/login-remount-e
  `cannot add callbacks after subscribe()` crash hoy (fixed bug, mone rekho).
- `cloudMsg` states: `সংযোগ নেই / ⏳ sync হচ্ছে... / ⏳ saving... / ☁️ synced ✅ /
  ☁️ live ✅ / ❌ ...`. **Reload/close er age `synced ✅` dekhte bolo.**

---

## 5. Steadfast courier (API limit soho — sotti kotha)

Proxy: `POST /api/steadfast/*` → `portal.packzy.com/api/v1/*`
(env `STEADFAST_API_KEY/SECRET`, fallback browser `steadfast_creds`).
Official API-te **EDIT / CANCEL / FRAUD endpoint NEI** (docs + SDK + server
probe diye verify kora). Tai:

| Kaj | Kivabe hoy |
|-----|------------|
| Order create + auto parcel | `create_order` (invoice = order ID). Fail hole karon soho alert |
| Bulk Pending | `create_order/bulk-order` |
| CID | Ekbar bosle **lock + tap/📋 copy** (double parcel atkate). Bodlate ✏️ Edit |
| Return request | `create_return_request` (komola button, CID thakle). pending→approved→processing→completed |
| Live Track | `status_by_cid` → Delivered/Cancelled/Shipped map + charge update |
| **Auto status sync** | background-e (open+focus+5min) CID-ola khola order check — webhook charao auto Delivered/Cancelled, bell + history soho. Manual button untouched |
| Balance | `get_balance` (Setup → 💰) |
| Edit/Delete parcel | **API te nei** → app-e guided flow: bodlano field list + dashboard kholar offer; delete-e return-request offer + mone koriye dewa |
| Fraud check | Official API nei. Modal theke sorano ache (crash korto). Backend `api/fraud-check.js` + `lib/api.fraudCheck` ready ache (fraudbd key → portal login → free), UI firate chaile sudhu `OrdersTab` modal-e box bosao |

**Webhook (auto-status):** Steadfast dashboard Callback = `/api/webhook` + Bearer
token (`WEBHOOK_TOKEN`, env `SHOP_ID/SUPABASE_URL/SUPABASE_SERVICE_KEY`).
Event → `shop_events` → owner app khulle drain → `applyEvent`:
- `deliver*` (partial chara) → Delivered (+profit-e dhuke)
- `cancel/return` → Cancelled + `incoming` copy (stock othe NA — `📦 ফেরত আসছে`)
- else Pending/Packed + status → Shipped. `delivery_charge` ele `charge` update.
- Webhook fail counter barle karon: **deploy downtime** (proti upload-e hoy, pore
  auto-retry ese jay), token mismatch, env missing.
- Webhook na thakle `🔄 Live Track` button-e same mapping (manual).

**Return-hate-pawa flow (auto stock-up kokhono NA — hate na pawa porjonto na,
nahole oversell!):** Cancelled + `incoming` (rastay thaka mal) → **↩️ ফেরত (N)**
view-te sob ferot-baki ek jaygay (khonja lagena, tarikh ignore) → item-e **টিক**
diye `📥 পেয়েছি` → SUDHU tick-dewa stock-e + baki incoming-e thake; sob sesh
hole Returned. Partial delivery (`partial` flag: webhook/track/auto-check set
kore) → order-ei checkbox + `receivedBack` record (double-add impossible) +
`আর বাকি নেই` dismiss **(স্থায়ী — `partialDismissed`, auto-check/webhook/track
ar tulbe na; full-deliver confirm holeo auto-clear)**. Double-restore guard +
statusTs ache — soriyo na.

---

## 6. Order tab — field rules

Create modal: name/phone/address (smart paste), payment, zone (address theke
auto-guess, haate bodlano jay), CID (optional), dress-picker (**chobi+search
soho**, na thakle `অন্যান্য` = name+buy+sell), variant+qty, **added item-er unit price
inline edit (COD auto thakle auto-update)**, COD
(khali = auto `total+fee`, negative block, haate bodlale sticky), note (create-e Steadfast-e jay;
**edit-e jay NA** — placeholder e lekha ache), auto-send checkbox (default ON).
Validation: 11-digit `01XXXXXXXXX`, ≥1 item, stock check, COD>0, busy-guard.

**Smart paste** (`parseCustomerBlock`, `lib/utils.ts`): full Messenger text
jekono field-e paste → vag hoye boshe. Bangla/Arabic digit auto-English.
Name detection = scoring: common BD name list (EN+BN) + 64 district list +
address keyword (জেলা/থানা/পোস্ট...) + comma/digit signal. Sure na hole name
khali rakhe (vul namer cheye khali valo). Phone field-er pase 📋 (fraud-check
copy jonno). Choto/manual paste ager motoi chole.

Card: status dropdown, COD edit (positive only), CID manual (khali thakle),
Live Track, Steadfast-e pathan, return-request (CID thakle), edit (owner),
reply-copy, delete (owner, durable). **Filter sudhu date diye: আজ/গতকাল/নির্দিষ্ট
তারিখ/সব (+search + ✕ Clear)** — date kokhono status lukay na. Card-e per-item
selling price (`@৳`) soho.
**Date rule (orders tab):** আজ = cholti sales day-te banano order (status jai hok); গতকাল = sesh-bondho din; সব = sob. Date kokhono status lukay na. `statusTs` = last status-confirm time (sob path-e set hoy; full-deliver-e partial flag auto-clear).

---

## 7. Stock tab

CRUD **durable** (`mutateAndSync`): add/edit (ProductModal: chobi compress,
busy-guard, active checkbox), delete (confirm), IN/OUT move.
Filter: search + লো-স্টক + **সক্রিয়/বন্ধ/সব (count soho)** + **size chips
(multi, stock-ache-emon size, Clear button)**. Filter thakle table-e sudhu
selected size-er row.
- Inactive (`active:false`) = stock/order/dropdown/quick-reply te lukano;
  edit kore abar chalu kora jay. MoveModal-e sob thake (mal-gona inventory).
- **Serial:** card-e ↑↓ (owner) — array order tai display order; dropdown eo same.
- **Size uniform:** `normSize` (2/2T→2Y, `2 y`→2Y, 18m→18M) save-time auto +
  `🧹 Size ঠিক করুন` tool (preview + same size+color merge, qty jog).
- Zero qty = boro lal `0 ❌`, ache = sobuj, kom = ⚠️. Mobile-e name wrap hoy
  (truncate NA), button niche name.

---

## 8. Hisab (Reports) — Sales Day + Monthly + purano

**🌅 Sales Day (flexible, fixed cutoff NAI):** cholti din (start + live
orders/sales/profit-without-ad) + **🌙 Close Sales Day** button = exact
timestamp-e close + summary `salesDays[]`-te save + sathe sathe notun din.
Boundary = button-press: ager order ager din-e, porer ta notun din-e.
History: Day N (start → end) + orders/sales/profit. Month-e count CLOSE month
onujayi; khola din alada (double-count hoy na).

**📅 Monthly:** month picker + Monthly Ad USD (rate-e BDT freeze, same month =
edit, duplicate hoy na) + 9-field report (orders, sales, COGS, delivery,
profit-before-ad, ad USD, rate, ad BDT, **final net**) + masher bondho din.

**📊 Purano range report** (cash-correct formula upore, jemne chilo):
Daily ad ENTRY UI remove — purano `ads[]` thakle purano report-e dekhabe,
notun system-e asbe na. Rate (`settings.fxRate`, default 130) dui report-ei
same, purano entry freeze thake.

---

## 9. Setup tab + team

Account+Logout, Team (owner: staff create/edit/delete — server role-check),
Steadfast সংযোগ (Api-Key/Secret-Key + 💰 ব্যালেন্স), delivery charge setting,
Sync card (`cloudMsg` + dokan code + এখনই Sync), chatbot file, backup
(Export/Import/WhatsApp/CSV/print), history+moves, Reset/ডেমো.
Messenger Quick Reply ekhon Orders tab-e.

---

## 10. UX niyom (notun kaj-e mano)

- Sob Bangla, human-friendly. Kono `admin/API/Vercel/env/webhook/Signup`
  shobdo UI-te na. Steadfast-er nijer word (CID, Api-Key, ব্যালেন্স) thakbe
  (dashboard-e oi namei thake).
- Destructive = confirm. Discrete change = `mutateAndSync`.
- Notun route/tab banale hash-nav (`#...`) + staff-lock + sessionStorage mone rekho.
- Crash-prone render-e guard (`?.`, `|| []`) + `ErrorBoundary` (modal-e ache).
- Mixed-script likho na (Latin + া-কার = dotted-circle ভাঙে)। Scan:
  `[A-Za-z][\u09BE-\u09CC]`.

---

## 11. Security (must)

- Signup bondho; login-only. Role server-e enforce (`api/_auth.js` + checks).
- Anon key public-by-design; asol guard = RLS + service_role sudhu server-e.
- **`.env` / `.env.txt` KOKHONO GitHub-e na** — gele key bodlate hobe
  (Steadfast + Supabase + portal password).
- Portal email/password sudhu Vercel env-e (browser-e jay na).
- `/admin` unlinked + admin-gate + server 403. Staff data RLS+app dui jaygay.
- Order/customer text React escape kore (XSS safe). `eval`/dangerous HTML nai.

---

## 12. Deploy + env

GitHub `main` → Vercel auto-deploy. **Env bodlale Redeploy lage.**
Upload sudhu thik folder-er ভেতরে (root-e na!) — vul path = purano code live.

| Env | Kothay | Kaj |
|-----|--------|-----|
| `STEADFAST_API_KEY/SECRET_KEY` (+`BASE_URL?`) | server | parcel/balance/track/return |
| `WEBHOOK_TOKEN` (= dashboard token) | server | webhook auth |
| `SHOP_ID` | server | event kon dokaner |
| `SUPABASE_URL/SERVICE_KEY/ANON_KEY` | server | DB + auth verify |
| `NEXT_PUBLIC_SUPABASE_URL/ANON_KEY` | browser | login/sync/realtime |
| `FRAUDBD_API_KEY?` / `STEADFAST_PORTAL_EMAIL/PASSWORD?` | server | fraud (optional, ekhon UI off) |

Build: TS/lint error ignore-on (`next.config`), kintu **webpack module error =
fail** (jemon `pages/` stale duplicate chilo — mone rekho, oitar punorabritti
koro na; root-e stray file rekho na).

---

## 13. Troubleshooting (age eikhane dekho)

| Symptom | Karon + fix |
|---------|-------------|
| Reload-e notun/mucha data fire ashe | Push er age reload, ba `❌ sync ব্যর্থ` (Setup→Sync dekho). Discrete action-e `mutateAndSync` use korcho kina dekho |
| `cannot add callbacks after subscribe` | Channel cleanup missing — `useShop` boot cleanup (`dropChannel`) ache kina dekho |
| Order empty (incognito) | Notun browser = notun localStorage — same email+shop-e login + cloud pull wait |
| Fraud 0/new | Aggregator coverage / portal key-redeploy check (`via` label) |
| Webhook failures bare | Deploy downtime (normal, auto-retry) / token mismatch / env missing |
| Client white-screen | Console TypeError dekho; `ErrorBoundary` message; null-guard missing |
| Build fail `Module not found` | Stale/duplicate file (jemon `pages/`) ba vul path upload |
| Ad/profit mismatch | Range tab + ad `ts`/date + `Cancel/Return বাদ` mone rekho |

---

## 14. File map (code koi)

```
app/page.tsx            landing          app/login/page.tsx      login Gate
app/app/page.tsx        Shell+hash tabs  app/admin/page.tsx      admin panel (hidden)
components/Login.tsx    login card       components/Providers.tsx Auth+Shop providers
components/ui.tsx       Btn/Card/Modal/Stat/Empty/Spinner/inputCls
components/ErrorBoundary.tsx            components/shared/ProductImg.tsx
components/shop/HomeTab|StockTab|ProductModal|OrdersTab|ReportsTab|SetupTab.tsx
hooks/useAuth.tsx       session/login/logout/role-gate
hooks/useShop.tsx       SYNC ENGINE (sabdhane!)
lib/types.ts lib/utils.ts lib/stock.ts lib/supabase.ts lib/api.ts lib/image.ts
api/steadfast/[...path].js  proxy       api/webhook.js  receiver
api/admin/users.js api/admin/shops.js   api/fraud-check.js (standby)
```

**AI-der jonno test checklist (prottek change-er por):** create→auto-CID→reload
thake? edit→dashboard offer? delete→gone thake? CID lock+copy? return button?
filter chips? Bangla text? Console error? Vercel Ready + hard refresh-e test.
