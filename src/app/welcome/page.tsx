import { redirect } from "next/navigation";
import { splitName } from "@/lib/domain";
import { dictionary } from "@/lib/i18n";
import { WelcomeForm } from "@/components/forms";
import { setLocale } from "@/server/actions";
import { getViewer } from "@/server/session";

export default async function WelcomePage() {
  const viewer = await getViewer();
  if (viewer.state !== "ready") return null;
  if (viewer.profile) redirect("/");
  const dict = dictionary(viewer.locale);
  const guessed = splitName(viewer.accountName);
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
      <WelcomeForm
        firstName={guessed.first}
        lastName={guessed.last}
        email={viewer.email}
        locale={viewer.locale}
        errors={dict.errors}
        labels={{ first: dict.firstName, last: dict.lastName, email: dict.email, continue: dict.continue }}
      />
    </div>
  );
}
