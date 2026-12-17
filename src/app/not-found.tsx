import Link from "next/link";

export default function NotFound() {
  return (
    <div className="mx-auto max-w-xl space-y-4 py-10">
      <h1 className="text-3xl font-semibold">Page not found</h1>
      <p className="text-lg">No encontramos esta página.</p>
      <Link href="/" className="inline-flex min-h-12 items-center rounded-2xl bg-navy px-5 font-semibold text-navy-ink">
        Home
      </Link>
    </div>
  );
}
