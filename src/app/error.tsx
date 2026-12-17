"use client";

export default function ErrorPage({ error }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="mx-auto max-w-xl space-y-4 py-10">
      <h1 className="text-3xl font-semibold">Something went wrong</h1>
      <p className="text-lg">Algo salió mal. Please try again.</p>
      {error.digest ? <p className="text-sm text-muted">Reference {error.digest}</p> : null}
      <a href="/" className="inline-flex min-h-12 items-center rounded-2xl bg-navy px-5 font-semibold text-navy-ink">
        Try again
      </a>
    </div>
  );
}
