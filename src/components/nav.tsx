"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { BarChart3, Bell, CalendarRange, Clock, Folder, History, Home, ScrollText, Settings, UserRound, Users } from "lucide-react";
import type { Role } from "@/lib/types";

export type NavLabels = {
  home: string;
  submit: string;
  history: string;
  profile: string;
  notifications: string;
  users: string;
  groups: string;
  monthly: string;
  yearly: string;
  settings: string;
  audit: string;
};

const icons = {
  home: Home,
  submit: Clock,
  history: History,
  profile: UserRound,
  notifications: Bell,
  users: Users,
  groups: Folder,
  monthly: CalendarRange,
  yearly: BarChart3,
  settings: Settings,
  audit: ScrollText,
};

function items(role: Role) {
  const base: Array<keyof NavLabels> = ["home", "submit", "history", "notifications", "profile"];
  if (role === "admin") {
    return ["home", "submit", "history", "users", "groups", "monthly", "yearly", "notifications", "settings", "audit", "profile"] as Array<keyof NavLabels>;
  }
  return base;
}

const hrefs: Record<keyof NavLabels, string> = {
  home: "/",
  submit: "/submit",
  history: "/history",
  profile: "/profile",
  notifications: "/notifications",
  users: "/admin/users",
  groups: "/admin/groups",
  monthly: "/admin/reports",
  yearly: "/admin/yearly",
  settings: "/admin/settings",
  audit: "/admin/audit",
};

export function SideNav({ role, labels }: { role: Role; labels: NavLabels }) {
  const pathname = usePathname();
  return (
    <nav className="flex flex-1 flex-col gap-1" aria-label="Main">
      {items(role).map((key) => {
        const Icon = icons[key];
        const href = hrefs[key];
        const active = pathname === href;
        return (
          <Link
            key={key}
            href={href}
            aria-current={active ? "page" : undefined}
            className={`flex min-h-12 items-center gap-3 rounded-2xl px-3 text-base font-medium ${active ? "bg-navy text-navy-ink" : "text-ink hover:bg-black/5 dark:hover:bg-white/10"}`}
          >
            <Icon aria-hidden="true" size={20} strokeWidth={1.75} />
            {labels[key]}
          </Link>
        );
      })}
    </nav>
  );
}

const mobile: Array<keyof NavLabels> = ["home", "submit", "history", "profile"];

export function BottomNav({ labels }: { labels: NavLabels }) {
  const pathname = usePathname();
  return (
    <nav
      className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-card/95 px-2 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden"
      aria-label="Main"
    >
      <ul className="grid grid-cols-4">
        {mobile.map((key) => {
          const Icon = icons[key];
          const href = hrefs[key];
          const active = pathname === href;
          return (
            <li key={key}>
              <Link
                href={href}
                aria-current={active ? "page" : undefined}
                className={`flex min-h-16 flex-col items-center justify-center gap-1 text-xs font-semibold ${active ? "text-navy" : "text-muted"}`}
              >
                <Icon aria-hidden="true" size={22} strokeWidth={1.75} />
                {labels[key]}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
