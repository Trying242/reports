import { redirect } from "next/navigation";
import { formatStamp } from "@/lib/domain";
import { dictionary } from "@/lib/i18n";
import { PageTitle } from "@/components/ui";
import { auditLog } from "@/server/queries";
import { getViewer, withViewer } from "@/server/session";

export default async function AuditPage() {
  const viewer = await getViewer();
  if (viewer.state !== "ready") return null;
  if (!viewer.profile) redirect("/welcome");
  if (viewer.profile.role !== "admin") redirect("/");
  const dict = dictionary(viewer.locale);
  const rows = await withViewer((query) => auditLog(query));
  return (
    <div className="space-y-6">
      <PageTitle title={dict.auditTitle} detail={dict.correctHelp} />
      <ul className="space-y-2">
        {rows.map((row, index) => (
          <li key={`${row.createdAt}-${index}`} className="rounded-2xl bg-card px-4 py-3 ring-1 ring-black/5 dark:ring-white/10">
            <p className="font-semibold">{label(row.action, viewer.locale)}</p>
            <p className="text-sm text-muted">
              {row.name} · {row.createdAt ? formatStamp(row.createdAt, viewer.settings.timezone, viewer.locale) : ""}
            </p>
            <p className="mt-1 text-sm">{summarize(row.detail)}</p>
          </li>
        ))}
      </ul>
    </div>
  );
}

function label(action: string, locale: "en" | "es") {
  const en: Record<string, string> = {
    "admin.bootstrap": "First administrator",
    "profile.create": "Profile created",
    "profile.update": "Person updated",
    "group.create": "Group created",
    "group.update": "Group updated",
    "report.submit": "Hours submitted",
    "report.enter": "Hours entered for a member",
    "report.approve": "Report approved",
    "report.correction": "Correction requested",
    "report.correct": "Hours corrected",
    "report.update": "Report updated",
    "settings.update": "Settings updated",
    "member.join": "Member joined a group",
  };
  const es: Record<string, string> = {
    "admin.bootstrap": "Primera persona administradora",
    "profile.create": "Perfil creado",
    "profile.update": "Persona actualizada",
    "group.create": "Grupo creado",
    "group.update": "Grupo actualizado",
    "report.submit": "Horas enviadas",
    "report.enter": "Horas anotadas",
    "report.approve": "Informe aprobado",
    "report.correction": "Corrección pedida",
    "report.correct": "Horas corregidas",
    "report.update": "Informe actualizado",
    "settings.update": "Ajustes actualizados",
    "member.join": "Alguien se unió a un grupo",
  };
  return (locale === "es" ? es : en)[action] ?? action;
}

function summarize(detail: unknown) {
  if (!detail || typeof detail !== "object") return "";
  const record = detail as Record<string, unknown>;
  const after = record.after as { hours?: unknown; status?: unknown } | undefined;
  const before = record.before as { hours?: unknown; status?: unknown } | null | undefined;
  if (after?.hours != null) {
    const from = before?.hours != null ? `${before.hours} → ` : "";
    return `${from}${after.hours}${after.status ? ` · ${after.status}` : ""}`;
  }
  if (typeof record.key === "string") return `${record.key}: ${String(record.from ?? "")} → ${String(record.to ?? "")}`;
  if (typeof record.name === "string") return record.name;
  return "";
}
