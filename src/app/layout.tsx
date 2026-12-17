import type { ReactNode } from "react";
import type { Metadata, Viewport } from "next";
import { cookies } from "next/headers";
import { dictionary } from "@/lib/i18n";
import { Installer } from "@/components/installer";
import { Shell } from "@/components/shell";
import { databaseCode } from "@/server/db";
import { getViewer } from "@/server/session";
import type { Viewer } from "@/server/session";
import "./globals.css";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: { default: "Group Reports", template: "%s · Group Reports" },
  description: "Submit monthly hours to your group leader.",
  applicationName: "Group Reports",
  manifest: "/manifest.webmanifest",
  robots: { index: false, follow: false },
  appleWebApp: { capable: true, title: "Group Reports", statusBarStyle: "default" },
  icons: { icon: "/icons/icon-192.png", apple: "/icons/apple-touch-icon.png" },
};

export const viewport: Viewport = {
  themeColor: "#1e3a5f",
  width: "device-width",
  initialScale: 1,
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  let viewer: Viewer;
  try {
    viewer = await getViewer();
  } catch (error) {
    const code = databaseCode(error);
    return (
      <html lang="en">
        <body>
          <main className="mx-auto max-w-xl px-4 py-16">
            <h1 className="text-3xl font-semibold">Group Reports could not open your records</h1>
            <p className="mt-3 text-lg text-muted">Please try again in a moment.{code ? ` Reference ${code}.` : ""}</p>
          </main>
        </body>
      </html>
    );
  }
  const locale = viewer.state === "ready" ? viewer.locale : "en";
  const dict = dictionary(locale);
  const theme = (await cookies()).get("gr_theme")?.value === "dark" ? "dark" : undefined;
  return (
    <html lang={locale} className={theme}>
      <body>
        <a className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-2xl focus:bg-navy focus:px-4 focus:py-3 focus:text-navy-ink" href="#main">
          {dict.skip}
        </a>
        <Installer />
        {viewer.state === "signed_out" ? (
          <main id="main" className="mx-auto max-w-xl px-4 py-16">
            <h1 className="text-3xl font-semibold">{dict.signedOutTitle}</h1>
            <p className="mt-3 text-lg text-muted">{dict.signedOutBody}</p>
          </main>
        ) : null}
        {viewer.state === "not_person" ? (
          <main id="main" className="mx-auto max-w-xl px-4 py-16 text-lg">
            {dict.notPerson}
          </main>
        ) : null}
        {viewer.state === "ready" && !viewer.profile ? (
          <main id="main" className="mx-auto max-w-xl px-4 py-10">
            {children}
          </main>
        ) : null}
        {viewer.state === "ready" && viewer.profile ? (
          <Shell viewer={viewer} dict={dict}>
            <div id="main">{children}</div>
          </Shell>
        ) : null}
      </body>
    </html>
  );
}
