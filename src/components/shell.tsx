import type { ReactNode } from "react";
import Link from "next/link";
import { Bell, Clock, Moon, Sun } from "lucide-react";
import { setLocale, setTheme } from "@/server/actions";
import type { Dictionary } from "@/lib/i18n";
import type { Viewer } from "@/server/session";
import { BottomNav, SideNav, type NavLabels } from "@/components/nav";

export function Shell({
  viewer,
  dict,
  children,
}: {
  viewer: Extract<Viewer, { state: "ready" }>;
  dict: Dictionary;
  children: ReactNode;
}) {
  const labels: NavLabels = dict.nav;
  const profile = viewer.profile;
  if (!profile) return <main className="mx-auto max-w-3xl px-4 py-8">{children}</main>;
  return (
    <div className="min-h-screen md:grid md:grid-cols-[16rem_1fr]">
      <aside className="hidden border-r border-line bg-card md:flex md:min-h-screen md:flex-col md:px-4 md:py-6">
        <Link href="/" className="mb-8 flex items-center gap-3 px-2">
          <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-navy text-navy-ink">
            <Clock aria-hidden="true" size={22} />
          </span>
          <span>
            <span className="block text-base font-semibold leading-tight">{viewer.settings.orgName}</span>
            <span className="block text-sm text-muted">{dict.appName}</span>
          </span>
        </Link>
        <SideNav role={profile.role} labels={labels} />
      </aside>
      <div className="min-w-0">
        <header className="sticky top-0 z-10 flex items-center gap-2 border-b border-line bg-canvas/90 px-3 py-2 backdrop-blur">
          <Link href="/" className="flex min-w-0 items-center gap-2 font-semibold md:hidden">
            <Clock aria-hidden="true" size={20} className="shrink-0" />
            <span className="truncate">{dict.appName}</span>
          </Link>
          <p className="hidden text-sm text-muted md:block">{profile.firstName}</p>
          <div className="ml-auto flex shrink-0 items-center gap-1">
            <form action={setLocale} className="flex rounded-full bg-card p-1 ring-1 ring-line">
              <button name="locale" value="en" className={`min-h-10 rounded-full px-2.5 text-sm font-semibold ${viewer.locale === "en" ? "bg-navy text-navy-ink" : ""}`}>
                EN
              </button>
              <button name="locale" value="es" className={`min-h-10 rounded-full px-2.5 text-sm font-semibold ${viewer.locale === "es" ? "bg-navy text-navy-ink" : ""}`}>
                ES
              </button>
            </form>
            <form action={setTheme}>
              <button name="theme" value="light" aria-label={dict.light} className="inline-flex h-11 w-11 items-center justify-center rounded-full ring-1 ring-line">
                <Sun aria-hidden="true" size={18} />
              </button>
            </form>
            <form action={setTheme}>
              <button name="theme" value="dark" aria-label={dict.dark} className="inline-flex h-11 w-11 items-center justify-center rounded-full ring-1 ring-line">
                <Moon aria-hidden="true" size={18} />
              </button>
            </form>
            <Link href="/notifications" className="relative inline-flex h-11 w-11 items-center justify-center rounded-full ring-1 ring-line" aria-label={dict.nav.notifications}>
              <Bell aria-hidden="true" size={20} />
              {viewer.unread > 0 ? (
                <span className="absolute right-0 top-0 inline-flex min-h-5 min-w-5 items-center justify-center rounded-full bg-navy px-1 text-xs font-bold text-navy-ink">
                  {viewer.unread}
                </span>
              ) : null}
            </Link>
          </div>
        </header>
        <div className="mx-auto max-w-6xl space-y-4 px-4 py-6 pb-28 md:pb-10">
          {viewer.stage === "preview" ? <p className="rounded-2xl bg-amber-50 px-4 py-3 text-sm text-amber-950 dark:bg-amber-950 dark:text-amber-50">{dict.preview}</p> : null}
          {viewer.sample ? <p className="rounded-2xl bg-sky-50 px-4 py-3 text-sm text-sky-950 dark:bg-sky-950 dark:text-sky-50">{dict.sample}</p> : null}
          {children}
        </div>
        <BottomNav labels={labels} />
      </div>
    </div>
  );
}
