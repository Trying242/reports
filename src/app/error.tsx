"use client";

export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return (
    <div className="mx-auto max-w-xl space-y-4 py-10">
      <h1 className="text-3xl font-semibold">Something went wrong</h1>
      <p className="text-lg">Algo salió mal. Please try again.</p>
      <button type="button" onClick={() => reset()} className="inline-flex min-h-12 items-center rounded-2xl bg-navy px-5 font-semibold text-navy-ink">
        Try again
      </button>
    </div>
  );
}
