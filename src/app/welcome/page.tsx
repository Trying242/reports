import { redirect } from "next/navigation";
import { splitName } from "@/lib/domain";
import { dictionary } from "@/lib/i18n";
import { inputClass } from "@/components/ui";
import { setLocale, submitWelcome } from "@/server/actions";
import { getViewer } from "@/server/session";

export default async function WelcomePage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const viewer = await getViewer();
  if (viewer.state !== "ready") return null;
  if (viewer.profile) redirect("/");
  const params = await searchParams;
  const dict = dictionary(viewer.locale);
  const guessed = splitName(viewer.accountName);
  const problem = params.error && params.error in dict.errors ? dict.errors[params.error as keyof typeof dict.errors] : "";
  return (
    <div className="space-y-6">
      <form action={setLocale} className="flex justify-end gap-2">
        <button name="locale" value="en" className="min-h-10 rounded-full px-3 font-semibold ring-1 ring-line">EN</button>
        <button name="locale" value="es" className="min-h-10 rounded-full px-3 font-semibold ring-1 ring-line">ES</button>
      </form>
      <div>
        <p className="text-sm font-semibold text-navy">{dict.appName}</p>
        <h1 className="mt-2 text-4xl font-semibold tracking-tight">{dict.welcomeTitle}</h1>
        <p className="mt-3 text-lg text-muted">{dict.welcomeBody}</p>
      </div>
      <form action={submitWelcome} className="space-y-4">
        {problem ? <p role="alert" className="rounded-2xl bg-red-50 px-4 py-3 text-red-950 dark:bg-red-950 dark:text-red-50">{problem}</p> : null}
        <input type="hidden" name="locale" value={viewer.locale} />
        <label className="block text-base font-semibold" htmlFor="firstName">
          {dict.firstName}
          <input id="firstName" name="firstName" required maxLength={80} defaultValue={guessed.first} autoComplete="given-name" className={`${inputClass} mt-2`} />
        </label>
        <label className="block text-base font-semibold" htmlFor="lastName">
          {dict.lastName}
          <input id="lastName" name="lastName" required maxLength={80} defaultValue={guessed.last} autoComplete="family-name" className={`${inputClass} mt-2`} />
        </label>
        <p className="text-base text-muted">{dict.email}: {viewer.email || "—"}</p>
        <button className="inline-flex min-h-12 w-full items-center justify-center rounded-2xl bg-navy px-5 text-lg font-semibold text-navy-ink">{dict.continue}</button>
      </form>
    </div>
  );
}
