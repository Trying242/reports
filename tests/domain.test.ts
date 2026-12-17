import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  completionPercent,
  defaultReportingMonth,
  invitationCode,
  parseHours,
  previousMonth,
  reminderWindow,
  safeInternalPath,
  searchPattern,
} from "../src/lib/domain";

describe("monthly period", () => {
  it("uses the previous month until the deadline day", () => {
    assert.deepEqual(defaultReportingMonth({ year: 2026, month: 12, day: 5 }, 5), { year: 2026, month: 11 });
    assert.deepEqual(defaultReportingMonth({ year: 2026, month: 1, day: 1 }, 5), { year: 2025, month: 12 });
    assert.deepEqual(defaultReportingMonth({ year: 2026, month: 12, day: 16 }, 5), { year: 2026, month: 12 });
  });

  it("opens the reminder window only between the reminder and the deadline", () => {
    assert.deepEqual(reminderWindow({ year: 2026, month: 12, day: 3 }, 1, 5), { year: 2026, month: 11 });
    assert.equal(reminderWindow({ year: 2026, month: 12, day: 16 }, 1, 5), null);
    assert.equal(reminderWindow({ year: 2026, month: 12, day: 6 }, 1, 5), null);
  });

  it("steps across the year", () => {
    assert.deepEqual(previousMonth({ year: 2026, month: 1 }), { year: 2025, month: 12 });
  });
});

describe("hours", () => {
  it("accepts zero and two decimal places", () => {
    assert.equal(parseHours("0"), 0);
    assert.equal(parseHours("10.5"), 10.5);
    assert.equal(parseHours("15.75"), 15.75);
    assert.equal(parseHours("744"), 744);
  });

  it("rejects blank, negative, extra precision, and impossible totals", () => {
    assert.equal(parseHours(""), null);
    assert.equal(parseHours("-1"), null);
    assert.equal(parseHours("10.555"), null);
    assert.equal(parseHours("745"), null);
    assert.equal(parseHours("1e2"), null);
    assert.equal(parseHours("10,5"), null);
  });
});

describe("completion", () => {
  it("rounds the share of received reports", () => {
    assert.equal(completionPercent(1, 3), 33);
    assert.equal(completionPercent(0, 4), 0);
    assert.equal(completionPercent(0, 0), null);
  });
});

describe("invitation codes", () => {
  it("builds an 8 character code without ambiguous letters", () => {
    const code = invitationCode((max) => max - 1);
    assert.equal(code.length, 8);
    assert.match(code, /^[A-Z2-9]{8}$/);
    assert.equal(code.includes("0"), false);
    assert.equal(code.includes("1"), false);
    assert.equal(code.includes("I"), false);
    assert.equal(code.includes("O"), false);
  });
});

describe("guards", () => {
  it("keeps redirects inside the app", () => {
    assert.equal(safeInternalPath("/history"), "/history");
    assert.equal(safeInternalPath("https://evil.example"), "/");
    assert.equal(safeInternalPath("//evil.example"), "/");
  });

  it("escapes search wildcards", () => {
    assert.equal(searchPattern("100%_done"), "%100\\%\\_done%");
  });
});
