import Link from "next/link";

/**
 * Public sales landing (/) — F-Commerce sellers.
 * Kono app link nai ekhane, sudhu /login CTA.
 */
const PAINS = [
  { icon: "🏪", text: "Store room e bose stock gunchen?" },
  { icon: "📓", text: "Khata te hisab, mone rakhte hoche sob?" },
  { icon: "😰", text: "Stock na jenei customer ke 'ache' bole dicchen?" },
];

const FEATURES = [
  { icon: "👗", t: "Chobi-soho stock", d: "Dress er chobi dekhei chinun — size/color wise koto pcs live." },
  { icon: "⚡", t: "10-sec reply", d: "Customer jiggesh korlei ready Bangla reply, copy-paste." },
  { icon: "📦", t: "Auto parcel", d: "Order save korlei Steadfast parcel — invoice/COD auto." },
  { icon: "🔔", t: "Live update", d: "Delivery, cancel, return — notification + stock auto." },
  { icon: "📊", t: "Profit clear", d: "COD − kena − delivery − ad = asol lav, daily/weekly." },
  { icon: "👥", t: "Staff control", d: "Staff sudhu kaj korbe — hisab/setup sudhu malik." },
];

const STEPS = [
  { n: "১", t: "Account nin", d: "System admin apnar login baniye dibe." },
  { n: "২", t: "Login korun", d: "Phone/laptop — jekhan theke khusi." },
  { n: "৩", t: "Business chalান", d: "Stock, order, courier, profit — ek jaygay." },
];

export default function Landing() {
  return (
    <main className="mx-auto max-w-xl pb-16">
      {/* top bar */}
      <div className="sticky top-0 z-10 flex items-center justify-between bg-cream/95 px-4 py-3 backdrop-blur">
        <span className="font-extrabold">🧸 MiniPop</span>
        <Link
          href="/login"
          className="rounded-full bg-brand px-5 py-2 text-sm font-bold text-white active:scale-95"
        >
          🔑 Login
        </Link>
      </div>

      {/* hero */}
      <section className="bg-gradient-to-br from-brand to-brand-dark px-5 pb-10 pt-8 text-white">
        <p className="text-sm font-bold opacity-90">F-Commerce koren? 👗</p>
        <h1 className="mt-1 text-3xl font-extrabold leading-tight">
          Dokan chalান<br />
          hassle-free.
        </h1>
        <p className="mt-2 text-[15px] opacity-95">
          Stock, Facebook order, Steadfast delivery, profit-hisab — sob ek app e. Store room e
          bose thakte hobe na.
        </p>
        <Link
          href="/login"
          className="mt-5 block rounded-xl bg-white p-3.5 text-center text-lg font-extrabold text-brand-dark active:scale-[0.99]"
        >
          🚀 App e Login korun
        </Link>
        <p className="mt-2 text-center text-xs opacity-90">
          Account nai? System admin ke inform korun — apnake account khule dewa hobe.
        </p>
      </section>

      {/* pains */}
      <section className="px-4 pt-5">
        {PAINS.map((p) => (
          <div key={p.text} className="mb-2 flex items-center gap-3 rounded-2xl bg-white p-3 shadow-sm">
            <span className="text-2xl">{p.icon}</span>
            <span className="text-sm font-bold">{p.text}</span>
          </div>
        ))}
        <p className="py-2 text-center text-sm font-bold text-brand-dark">
          👇 Egulo MiniPop solve kore
        </p>
      </section>

      {/* features */}
      <section className="grid grid-cols-2 gap-2.5 px-4">
        {FEATURES.map((f) => (
          <div key={f.t} className="rounded-2xl bg-white p-3 shadow-sm">
            <div className="text-2xl">{f.icon}</div>
            <div className="mt-1 text-sm font-extrabold">{f.t}</div>
            <div className="text-xs text-gray-500">{f.d}</div>
          </div>
        ))}
      </section>

      {/* steps */}
      <section className="mx-4 mt-4 rounded-2xl bg-black p-4 text-white">
        <h2 className="font-extrabold">Shuru korben kivabe? (3 step)</h2>
        {STEPS.map((s) => (
          <div key={s.n} className="mt-2 flex gap-3">
            <span className="flex h-8 w-8 flex-none items-center justify-center rounded-full bg-brand font-extrabold">
              {s.n}
            </span>
            <span>
              <b>{s.t}</b> — <span className="text-sm opacity-80">{s.d}</span>
            </span>
          </div>
        ))}
        <Link
          href="/login"
          className="mt-4 block rounded-xl bg-brand p-3 text-center font-extrabold active:scale-[0.99]"
        >
          🔑 Login →
        </Link>
      </section>

      <footer className="px-4 pt-6 text-center text-xs text-gray-400">
        © MiniPop SaaS • Account lagle system admin ke inform korun
      </footer>
    </main>
  );
}
