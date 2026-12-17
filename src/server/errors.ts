const KNOWN = [
  "invalid_code",
  "rate_limited",
  "already_in_group",
  "forbidden",
  "invalid_hours",
  "invalid_name",
  "last_admin",
  "correction_note_required",
  "group_unavailable",
  "invalid_setting",
  "reminder_after_deadline",
  "invalid_timezone",
  "already_submitted",
  "reminded_recently",
  "leads_other_group",
  "duplicate",
  "needs_group",
  "is_leader",
  "query rejected",
] as const;

export type ErrorCode = (typeof KNOWN)[number] | "generic";

export function errorCode(error: unknown): ErrorCode {
  if (typeof error === "object" && error !== null && "code" in error && (error as { code?: string }).code === "23505") {
    return "duplicate";
  }
  const message = error instanceof Error ? error.message : "";
  for (const code of KNOWN) {
    if (message.includes(code)) return code;
  }
  return "generic";
}
