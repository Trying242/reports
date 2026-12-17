import Link from "next/link";
import { redirect } from "next/navigation";
import { dictionary } from "@/lib/i18n";
import { GroupCreateForm } from "@/components/forms";
import { Banner, Card, PageTitle } from "@/components/ui";
import { groups, leaderChoices } from "@/server/queries";
import { getViewer, withViewer } from "@/server/session";

export default async function GroupsPage({ searchParams }: { searchParams: Promise<{ notice?: string; error?: string }> }) {
  const viewer = await getViewer();
  if (viewer.state !== "ready") return null;
  if (!viewer.profile) redirect("/welcome");
  if (viewer.profile.role !== "admin") redirect("/");
  const params = await searchParams;
  const dict = dictionary(viewer.locale);
  const data = await withViewer(async (query) => ({
    groups: await groups(query),
    leaders: await leaderChoices(query),
  }));
  return (
    <div className="space-y-6">
      <Banner notice={params.notice} error={params.error} dict={dict} />
      <PageTitle title={dict.groupsTitle} detail={dict.includeArchived} />
      <Card>
        <h2 className="mb-4 text-xl font-semibold">{dict.createGroup}</h2>
        <GroupCreateForm
          errors={dict.errors}
          leaders={data.leaders.map((leader) => ({ id: leader.id, name: leader.name }))}
          labels={{ name: dict.groupName, description: dict.description, optional: dict.optional, leader: dict.leader, none: dict.none, save: dict.createGroup }}
        />
      </Card>
      <ul className="space-y-3">
        {data.groups.map((group) => (
          <li key={group.id}>
            <Link href={`/admin/groups/${group.id}`} className="block rounded-3xl bg-card p-5 ring-1 ring-black/5 dark:ring-white/10">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-xl font-semibold">{group.name}</h2>
                <span className="text-sm font-semibold text-muted">{group.archived ? dict.archived : dict.active}</span>
              </div>
              <p className="mt-1 text-muted">{group.leaderName || dict.noLeader}</p>
              <p className="mt-2 text-sm">{dict.memberCount}: {group.members}</p>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
