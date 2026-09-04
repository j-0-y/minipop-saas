import Link from "next/link";

/**
 * Migration hub (temporary).
 * The classic app keeps working at /legacy/ until every page
 * is rebuilt in React. Nothing is deleted.
 */
const NEW_PAGES = [
  { href: "/legacy/index.html", icon: "🧸", label: "Dokan App (classic)", live: true },
  { href: "/legacy/admin.html", icon: "🛡️", label: "Admin (classic)", live: true },
];

const COMING = ["Home dashboard", "Stock + Images", "Orders + COD", "Profit reports", "Setup + Team"];

export default function Home() {
  return (
    <main className="mx-auto max-w-xl px-4 pb-16 pt-6">
      <header className="rounded-2xl bg-gradient-to-br from-brand to-brand-dark p-5 text-white shadow">
        <h1 className="text-xl font-extrabold">🧸 বেবি শপ SaaS</h1>
        <p className="mt-1 text-sm opacity-90">
          New React app is being built here — classic app cholche, tension nai.
        </p>
      </header>

      <section className="mt-4 grid grid-cols-1 gap-3">
        {NEW_PAGES.map((p) => (
          <Link
            key={p.href}
            href={p.href}
            className="flex items-center gap-3 rounded-2xl border border-pink-100 bg-white p-4 shadow-sm active:scale-[0.99]"
          >
            <span className="text-3xl">{p.icon}</span>
            <span>
              <span className="block font-bold">{p.label}</span>
              <span className="text-xs text-green-700">✅ live — ekhoni use kora jabe</span>
            </span>
          </Link>
        ))}
      </section>

      <section className="mt-4 rounded-2xl border border-pink-100 bg-white p-4 shadow-sm">
        <h2 className="font-bold">🚧 React version — kaj cholche</h2>
        <ul className="mt-2 space-y-1 text-sm text-gray-600">
          {COMING.map((c) => (
            <li key={c}>⏳ {c}</li>
          ))}
        </ul>
      </section>
    </main>
  );
}
