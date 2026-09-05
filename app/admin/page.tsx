import Link from "next/link";

/** Admin hub — legacy classic admin removed, sob kaj /app ei hoy. */
export default function AdminHub() {
  return (
    <main className="mx-auto max-w-xl px-4 pb-16 pt-6">
      <header className="rounded-2xl bg-black p-5 text-white shadow">
        <h1 className="text-xl font-extrabold">🛡️ System Admin</h1>
        <p className="mt-1 text-sm opacity-80">Staff / dokan manage korte /app er Setup → Team use korun.</p>
      </header>

      <Link
        href="/app"
        className="mt-4 flex items-center gap-3 rounded-2xl border border-gray-200 bg-white p-4 shadow-sm active:scale-[0.99]"
      >
        <span className="text-3xl">🧸</span>
        <span>
          <span className="block font-bold text-gray-900">App khulun (/app)</span>
          <span className="text-xs text-green-700">✅ etai main version — legacy remove kora hoyeche</span>
        </span>
      </Link>
    </main>
  );
}
