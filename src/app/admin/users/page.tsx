import { redirect } from "next/navigation";
import { dictionary } from "@/lib/i18n";
import { Banner, buttonClass, PageTitle } from "@/components/ui";
import { updateUser } from "@/server/actions";
import { groupOptions, users } from "@/server/queries";
import { getViewer, withViewer } from "@/server/session";

export default async function UsersPage({ searchParams }: { searchParams: Promise<{ q?: string; notice?: string; error?: string }> }) {
  const viewer = await getViewer();
  if (viewer.state !== "ready") return null;
  if (!viewer.profile) redirect("/welcome");
  if (viewer.profile.role !== "admin") redirect("/");
  const params = await searchParams;
  const dict = dictionary(viewer.locale);
  const data = await withViewer(async (query) => ({
    people: await users(query, params.q ?? ""),
    groups: await groupOptions(query),
  }));
  return (
    <div className="space-y-6">
      <Banner notice={params.notice} error={params.error} dict={dict} />
      <PageTitle title={dict.usersTitle} />
      <form className="flex gap-2">
        <label className="sr-only" htmlFor="user-search">{dict.searchUsers}</label>
        <input id="user-search" name="q" defaultValue={params.q ?? ""} placeholder={dict.searchUsers} className="min-h-12 flex-1 rounded-2xl border border-line bg-card px-4" />
        <button className={buttonClass}>{dict.show}</button>
      </form>
      <ul className="space-y-3">
        {data.people.map((person) => (
          <li key={person.id} className="rounded-3xl bg-card p-4 ring-1 ring-black/5 dark:ring-white/10">
            <form action={updateUser} className="grid gap-3 md:grid-cols-5 md:items-end">
              <input type="hidden" name="id" value={person.id} />
              <div className="md:col-span-2">
                <p className="text-lg font-semibold">{person.firstName} {person.lastName}</p>
                <p className="text-sm text-muted">{person.email}</p>
              </div>
              <label className="text-sm font-medium">
                {dict.role}
                <select name="role" defaultValue={person.role} className="mt-1 min-h-12 w-full rounded-2xl border border-line bg-card px-3">
                  <option value="member">{dict.roles.member}</option>
                  {person.role === "group_leader" ? <option value="group_leader">{dict.roles.group_leader}</option> : null}
                  <option value="admin">{dict.roles.admin}</option>
                </select>
              </label>
              <label className="text-sm font-medium">
                {dict.group}
                <select name="groupId" defaultValue={person.groupId ?? ""} className="mt-1 min-h-12 w-full rounded-2xl border border-line bg-card px-3">
                  <option value="">{dict.unassigned}</option>
                  {data.groups.map((group) => (
                    <option key={group.id} value={group.id}>{group.archived ? `${group.name} (${dict.archived})` : group.name}</option>
                  ))}
                </select>
              </label>
              <div className="flex items-center gap-3">
                <label className="flex min-h-12 items-center gap-2 text-sm font-medium">
                  <input type="checkbox" name="disabled" defaultChecked={person.disabled} />
                  {dict.paused}
                </label>
                <button className={buttonClass}>{dict.save}</button>
              </div>
            </form>
          </li>
        ))}
      </ul>
    </div>
  );
}
