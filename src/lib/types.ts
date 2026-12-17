export type Role = "member" | "group_leader" | "admin";
export type ReportStatus = "submitted" | "approved" | "correction_requested";
export type Locale = "en" | "es";
export type Stage = "production" | "preview";

export type Settings = {
  orgName: string;
  deadlineDay: number;
  reminderDay: number;
  timezone: string;
};

export type Profile = {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  role: Role;
  groupId: string | null;
  groupName: string | null;
  leaderName: string | null;
  leaderEmail: string | null;
  groupArchived: boolean;
  disabled: boolean;
  locale: Locale;
};
