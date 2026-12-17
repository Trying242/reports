export type YearMonth = { year: number; month: number };

export function previousMonth(period: YearMonth): YearMonth {
  if (period.month <= 1) return { year: period.year - 1, month: 12 };
  return { year: period.year, month: period.month - 1 };
}

export function nextMonth(period: YearMonth): YearMonth {
  if (period.month >= 12) return { year: period.year + 1, month: 1 };
  return { year: period.year, month: period.month + 1 };
}

export function zonedParts(date: Date, timeZone: string): { year: number; month: number; day: number } {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "numeric",
    day: "numeric",
  }).formatToParts(date);
  const map = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return { year: Number(map.year), month: Number(map.month), day: Number(map.day) };
}

export function defaultReportingMonth(
  now: { year: number; month: number; day: number },
  deadlineDay: number,
): YearMonth {
  const current = { year: now.year, month: now.month };
  if (now.day <= deadlineDay) return previousMonth(current);
  return current;
}

export function reminderWindow(
  now: { year: number; month: number; day: number },
  reminderDay: number,
  deadlineDay: number,
): YearMonth | null {
  if (now.day < reminderDay || now.day > deadlineDay) return null;
  return previousMonth({ year: now.year, month: now.month });
}

export function completionPercent(received: number, expected: number): number | null {
  if (expected <= 0) return null;
  return Math.round((received / expected) * 100);
}

export function parseHours(input: string): number | null {
  const value = input.trim();
  if (!/^\d{1,3}(\.\d{1,2})?$/.test(value)) return null;
  const hours = Number(value);
  if (!Number.isFinite(hours) || hours < 0 || hours > 744) return null;
  return hours;
}

export function formatHours(value: number | string, locale: "en" | "es"): string {
  const hours = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(hours)) return "—";
  return new Intl.NumberFormat(locale === "es" ? "es" : "en", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(hours);
}

export function splitName(name: string): { first: string; last: string } {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return { first: "", last: "" };
  if (parts.length === 1) return { first: parts[0] ?? "", last: "" };
  return { first: parts[0] ?? "", last: parts.slice(1).join(" ") };
}

const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export function invitationCode(randomInt: (max: number) => number): string {
  let code = "";
  for (let i = 0; i < 8; i += 1) code += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)] ?? "A";
  return code;
}

export function searchPattern(query: string): string {
  return `%${query.trim().slice(0, 80).replace(/[\\%_]/g, "\\$&")}%`;
}

export function safeInternalPath(value: unknown): string {
  if (typeof value !== "string" || !value.startsWith("/") || value.startsWith("//") || value.includes("\\")) {
    return "/";
  }
  if (value.includes("://") || value.includes("\n") || value.includes("\r")) return "/";
  return value.slice(0, 200);
}

export function selectedPeriod(
  input: { year?: string; month?: string },
  fallback: YearMonth,
): YearMonth {
  const year = Number(input.year);
  const month = Number(input.month);
  if (Number.isInteger(year) && Number.isInteger(month) && month >= 1 && month <= 12 && year >= 2000 && year <= 2100) {
    return { year, month };
  }
  return fallback;
}

export function pathFromUrl(value: string | null): string {
  if (!value) return "/";
  try {
    const url = new URL(value);
    return safeInternalPath(`${url.pathname}${url.search}`);
  } catch {
    return safeInternalPath(value);
  }
}

export function formatStamp(value: unknown, timeZone: string, locale: "en" | "es"): string {
  const date = value instanceof Date ? value : typeof value === "string" || typeof value === "number" ? new Date(value) : null;
  if (!date || Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat(locale === "es" ? "es" : "en", {
    timeZone,
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(date);
}

export function monthChoices(anchor: YearMonth, count = 18): YearMonth[] {
  const choices: YearMonth[] = [];
  let cursor = anchor;
  for (let i = 0; i < count; i += 1) {
    choices.push(cursor);
    cursor = previousMonth(cursor);
  }
  return choices;
}

export function asNumber(value: unknown): number {
  if (typeof value === "number") return Number.isFinite(value) ? value : 0;
  if (typeof value === "string") {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : 0;
  }
  return 0;
}

export function asIso(value: unknown): string | null {
  if (value instanceof Date) return value.toISOString();
  if (typeof value === "string" && value.trim() !== "") return value;
  return null;
}

const TIME_ZONES = [
  "America/Denver",
  "America/Chicago",
  "America/Los_Angeles",
  "America/New_York",
  "America/Phoenix",
  "America/Mexico_City",
  "America/Bogota",
  "America/Sao_Paulo",
  "Europe/Madrid",
  "Europe/London",
  "UTC",
] as const;

export function timeZones(): readonly string[] {
  return TIME_ZONES;
}

export function isTimeZone(value: string): boolean {
  try {
    Intl.DateTimeFormat("en-US", { timeZone: value });
    return true;
  } catch {
    return false;
  }
}
