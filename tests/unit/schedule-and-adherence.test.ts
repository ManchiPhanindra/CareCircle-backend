import { describe, expect, it } from "vitest";
import { calculateAdherenceFromDoses } from "../../src/services/report.service.js";
import { computeScheduleOccurrences } from "../../src/services/schedule.service.js";
import {
  getLocalDateString,
  localDateTimeToUtc,
} from "../../src/utils/timezone.js";

describe("Timezone and Schedule Engine", () => {
  it("converts Asia/Kolkata local time to exact UTC", () => {
    const utc = localDateTimeToUtc("2026-12-13", "08:00", "Asia/Kolkata");
    // Asia/Kolkata is UTC+05:30 -> 08:00 IST = 02:30 UTC
    expect(utc.toISOString()).toBe("2026-12-13T02:30:00.000Z");
    expect(getLocalDateString(utc, "Asia/Kolkata")).toBe("2026-12-13");
  });

  it("handles America/New_York standard time vs daylight saving time", () => {
    // Winter (EST = UTC-5)
    const winter = localDateTimeToUtc("2026-01-15", "08:00", "America/New_York");
    expect(winter.toISOString()).toBe("2026-01-15T13:00:00.000Z");

    // Summer (EDT = UTC-4)
    const summer = localDateTimeToUtc("2026-07-15", "08:00", "America/New_York");
    expect(summer.toISOString()).toBe("2026-07-15T12:00:00.000Z");
  });

  it("generates deduplicated daily occurrences within startDate and endDate", () => {
    const occ = computeScheduleOccurrences({
      times: ["20:00", "08:00", "08:00"],
      recurrenceType: "DAILY",
      daysOfWeek: [],
      startDate: "2026-12-13",
      endDate: "2026-12-15",
      timeZone: "UTC",
      windowStartDate: "2026-12-13",
      windowEndDate: "2026-12-20",
      graceMinutes: 30,
    });

    expect(occ).toHaveLength(6);
    expect(occ[0]?.scheduledLocalDate).toBe("2026-12-13");
    expect(occ[0]?.scheduledLocalTime).toBe("08:00");
    expect(occ[0]?.confirmationDeadlineAt.toISOString()).toBe(
      "2026-12-13T08:30:00.000Z",
    );
    expect(occ[5]?.scheduledLocalDate).toBe("2026-12-15");
    expect(occ[5]?.scheduledLocalTime).toBe("20:00");
  });

  it("respects WEEKDAYS and CUSTOM_DAYS recurrence rules", () => {
    // 2026-12-13 is Sunday (0), 2026-12-14 is Monday (1)
    const weekdays = computeScheduleOccurrences({
      times: ["09:00"],
      recurrenceType: "WEEKDAYS",
      daysOfWeek: [],
      startDate: "2026-12-12",
      endDate: "2026-12-15",
      timeZone: "UTC",
      windowStartDate: "2026-12-12",
      windowEndDate: "2026-12-15",
      graceMinutes: 30,
    });
    expect(weekdays.map((o) => o.scheduledLocalDate)).toEqual(["2026-12-14", "2026-12-15"]);

    const custom = computeScheduleOccurrences({
      times: ["09:00"],
      recurrenceType: "CUSTOM_DAYS",
      daysOfWeek: [0, 3], // Sunday & Wednesday
      startDate: "2026-12-13",
      endDate: "2026-12-19",
      timeZone: "UTC",
      windowStartDate: "2026-12-13",
      windowEndDate: "2026-12-19",
      graceMinutes: 30,
    });
    expect(custom.map((o) => o.scheduledLocalDate)).toEqual(["2026-12-13", "2026-12-16"]);
  });
});

describe("Adherence Calculation Rules", () => {
  it("excludes CANCELLED and not-yet-due UPCOMING doses while preserving UNCONFIRMED vs SKIPPED vs MISSED", () => {
    const now = new Date("2026-12-13T12:00:00.000Z");

    const summary = calculateAdherenceFromDoses(
      [
        {
          medicineId: "m1",
          medicineNameSnapshot: "Metformin",
          status: "TAKEN",
          scheduledAt: new Date("2026-12-13T08:00:00.000Z"),
          confirmationDeadlineAt: new Date("2026-12-13T08:30:00.000Z"),
          scheduledLocalDate: "2026-12-13",
        },
        {
          medicineId: "m1",
          medicineNameSnapshot: "Metformin",
          status: "SKIPPED",
          scheduledAt: new Date("2026-12-12T08:00:00.000Z"),
          confirmationDeadlineAt: new Date("2026-12-12T08:30:00.000Z"),
          scheduledLocalDate: "2026-12-12",
        },
        {
          medicineId: "m2",
          medicineNameSnapshot: "Atorvastatin",
          status: "UNCONFIRMED",
          scheduledAt: new Date("2026-12-13T09:00:00.000Z"),
          confirmationDeadlineAt: new Date("2026-12-13T09:30:00.000Z"),
          scheduledLocalDate: "2026-12-13",
        },
        {
          medicineId: "m2",
          medicineNameSnapshot: "Atorvastatin",
          status: "MISSED",
          scheduledAt: new Date("2026-12-11T09:00:00.000Z"),
          confirmationDeadlineAt: new Date("2026-12-11T09:30:00.000Z"),
          scheduledLocalDate: "2026-12-11",
        },
        // Future UPCOMING dose -> must be excluded
        {
          medicineId: "m1",
          medicineNameSnapshot: "Metformin",
          status: "UPCOMING",
          scheduledAt: new Date("2026-12-13T20:00:00.000Z"),
          confirmationDeadlineAt: new Date("2026-12-13T20:30:00.000Z"),
          scheduledLocalDate: "2026-12-13",
        },
        // Cancelled dose -> must be excluded
        {
          medicineId: "m2",
          medicineNameSnapshot: "Atorvastatin",
          status: "CANCELLED",
          scheduledAt: new Date("2026-12-12T20:00:00.000Z"),
          confirmationDeadlineAt: new Date("2026-12-12T20:30:00.000Z"),
          scheduledLocalDate: "2026-12-12",
        },
      ],
      now,
    );

    expect(summary.totalActionableDue).toBe(4);
    expect(summary.takenCount).toBe(1);
    expect(summary.skippedCount).toBe(1);
    expect(summary.unconfirmedCount).toBe(1);
    expect(summary.missedCount).toBe(1);
    expect(summary.excludedUpcomingCount).toBe(1);
    expect(summary.excludedCancelledCount).toBe(1);
    expect(summary.adherencePercentage).toBe(25);
    expect(summary.hasDueDoses).toBe(true);
  });

  it("returns 0% and hasDueDoses=false when no actionable doses exist", () => {
    const now = new Date("2026-12-13T12:00:00.000Z");
    const summary = calculateAdherenceFromDoses([], now);
    expect(summary.totalActionableDue).toBe(0);
    expect(summary.adherencePercentage).toBe(0);
    expect(summary.hasDueDoses).toBe(false);
  });
});

