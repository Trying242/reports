import { redirect } from "next/navigation";
import { dictionary } from "@/lib/i18n";
import { JoinForm, ProfileForm } from "@/components/forms";
import { Banner, Card, PageTitle } from "@/components/ui";
import { getViewer } from "@/server/session";

export default async function ProfilePage({ searchParams }: { searchParams: Promise<{ notice?: string; error?: string }> }) {
  const viewer = await getViewer();
  if (viewer.state !== "ready") return null;
  if (!viewer.profile) redirect("/welcome");
  const profile = viewer.profile;
  const dict = dictionary(viewer.locale);
  const params = await searchParams;
  return (
    <div className="mx-auto max-w-xl space-y-6">
      <Banner notice={params.notice} error={params.error} dict={dict} />
      <PageTitle title={dict.nav.profile} detail={`${profile.firstName} ${profile.lastName}`} />
      <Card className="space-y-2">
        <p className="text-sm text-muted">{dict.signedInAs}</p>
        <p className="text-lg font-semibold">{profile.email || viewer.email}</p>
        <p className="text-muted">{dict.roles[profile.role]}</p>
        <p className="text-muted">{profile.groupName ?? dict.noGroupYet}</p>
        {profile.leaderName ? <p>{dict.groupLeader}: {profile.leaderName}</p> : null}
        <p className="pt-2 text-sm text-muted">{dict.systemHelp}</p>
      </Card>
      <Card>
        <ProfileForm
          errors={dict.errors}
          firstName={profile.firstName}
          lastName={profile.lastName}
          labels={{ first: dict.firstName, last: dict.lastName, save: dict.save }}
        />
      </Card>
      {!profile.groupId ? (
        <Card>
          <h2 className="mb-3 text-xl font-semibold">{dict.noGroupTitle}</h2>
          <JoinForm errors={dict.errors} labels={{ code: dict.invitationCode, join: dict.join }} />
        </Card>
      ) : null}
      <Card>
        <h2 className="text-xl font-semibold">{dict.installTitle}</h2>
        <p className="mt-3">{dict.installIos}</p>
        <p className="mt-2">{dict.installAndroid}</p>
      </Card>
    </div>
  );
}
