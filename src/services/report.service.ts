import { prisma } from "../config/database.js";
import type { DoseStatus } from "../generated/prisma/client.js";
import { getLocalDateString, getLocalDayUtcRange } from "../utils/timezone.js";
import { assertPersonAccess } from "./authorization.service.js";
import { ensureUpcomingDosesForPerson } from "./schedule.service.js";

export interface AdherenceDoseSample {
  medicineId: string;
  medicineNameSnapshot: string;
  status: DoseStatus;
  scheduledAt: Date;
  confirmationDeadlineAt: Date;
  scheduledLocalDate: string;
}

export interface AdherenceSummary {
  totalScheduledInWindow: number;
  totalActionableDue: number;
  takenCount: number;
  skippedCount: number;
  unconfirmedCount: number;
  missedCount: number;
  excludedUpcomingCount: number;
  excludedCancelledCount: number;
  adherencePercentage: number;
  hasDueDoses: boolean;
  byMedicine: Array<{
    medicineId: string;
    medicineName: string;
    totalDue: number;
    takenCount: number;
    skippedCount: number;
    unconfirmedCount: number;
    missedCount: number;
    adherencePercentage: number;
  }>;
  byDate: Array<{
    date: string;
    totalDue: number;
    takenCount: number;
    skippedCount: number;
    unconfirmedCount: number;
    missedCount: number;
    adherencePercentage: number;
  }>;
}

/**
 * Computes medication adherence using CareCircle's explicit rules:
 * 1. CANCELLED doses (discontinued/cancelled medicines or superseded schedules) are excluded.
 * 2. UPCOMING doses that are not yet past their confirmationDeadlineAt (or scheduledAt > now)
 *    are excluded so future/in-grace doses do not artificially reduce adherence.
 * 3. Actionable due doses = TAKEN + SKIPPED + UNCONFIRMED + MISSED (+ overdue UPCOMING).
 * 4. adherencePercentage = round((TAKEN / totalActionableDue) * 100, 2 decimals), or 0 when totalActionableDue === 0.
 */
export function calculateAdherenceFromDoses(
  doses: AdherenceDoseSample[],
  now = new Date(),
): AdherenceSummary {
  let takenCount = 0;
  let skippedCount = 0;
  let unconfirmedCount = 0;
  let missedCount = 0;
  let excludedUpcomingCount = 0;
  let excludedCancelledCount = 0;

  const medicineMap = new Map<
    string,
    {
      medicineId: string;
      medicineName: string;
      taken: number;
      skipped: number;
      unconfirmed: number;
      missed: number;
    }
  >();

  const dateMap = new Map<
    string,
    {
      date: string;
      taken: number;
      skipped: number;
      unconfirmed: number;
      missed: number;
    }
  >();

  for (const dose of doses) {
    if (dose.status === "CANCELLED") {
      excludedCancelledCount += 1;
      continue;
    }

    // Exclude doses that are still UPCOMING and not yet past their confirmation deadline.
    if (
      dose.status === "UPCOMING" &&
      (dose.scheduledAt > now || dose.confirmationDeadlineAt > now)
    ) {
      excludedUpcomingCount += 1;
      continue;
    }

    const medEntry = medicineMap.get(dose.medicineId) ?? {
      medicineId: dose.medicineId,
      medicineName: dose.medicineNameSnapshot,
      taken: 0,
      skipped: 0,
      unconfirmed: 0,
      missed: 0,
    };
    const dateEntry = dateMap.get(dose.scheduledLocalDate) ?? {
      date: dose.scheduledLocalDate,
      taken: 0,
      skipped: 0,
      unconfirmed: 0,
      missed: 0,
    };

    if (dose.status === "TAKEN") {
      takenCount += 1;
      medEntry.taken += 1;
      dateEntry.taken += 1;
    } else if (dose.status === "SKIPPED") {
      skippedCount += 1;
      medEntry.skipped += 1;
      dateEntry.skipped += 1;
    } else if (dose.status === "MISSED") {
      missedCount += 1;
      medEntry.missed += 1;
      dateEntry.missed += 1;
    } else {
      // UNCONFIRMED or overdue UPCOMING past deadline
      unconfirmedCount += 1;
      medEntry.unconfirmed += 1;
      dateEntry.unconfirmed += 1;
    }

    medicineMap.set(dose.medicineId, medEntry);
    dateMap.set(dose.scheduledLocalDate, dateEntry);
  }

  const totalActionableDue =
    takenCount + skippedCount + unconfirmedCount + missedCount;
  const pct = (taken: number, total: number) =>
    total === 0 ? 0 : Math.round((taken / total) * 10_000) / 100;

  return {
    totalScheduledInWindow: doses.length,
    totalActionableDue,
    takenCount,
    skippedCount,
    unconfirmedCount,
    missedCount,
    excludedUpcomingCount,
    excludedCancelledCount,
    adherencePercentage: pct(takenCount, totalActionableDue),
    hasDueDoses: totalActionableDue > 0,
    byMedicine: Array.from(medicineMap.values()).map((m) => {
      const totalDue = m.taken + m.skipped + m.unconfirmed + m.missed;
      return {
        medicineId: m.medicineId,
        medicineName: m.medicineName,
        totalDue,
        takenCount: m.taken,
        skippedCount: m.skipped,
        unconfirmedCount: m.unconfirmed,
        missedCount: m.missed,
        adherencePercentage: pct(m.taken, totalDue),
      };
    }),
    byDate: Array.from(dateMap.values())
      .sort((a, b) => a.date.localeCompare(b.date))
      .map((d) => {
        const totalDue = d.taken + d.skipped + d.unconfirmed + d.missed;
        return {
          date: d.date,
          totalDue,
          takenCount: d.taken,
          skippedCount: d.skipped,
          unconfirmedCount: d.unconfirmed,
          missedCount: d.missed,
          adherencePercentage: pct(d.taken, totalDue),
        };
      }),
  };
}

export async function getAdherenceReport(
  personId: string,
  options: {
    userId?: string;
    from?: string | undefined;
    to?: string | undefined;
    days?: number | undefined;
  },
) {
  if (options.userId) {
    await assertPersonAccess(options.userId, personId, "READ");
  }

  const now = new Date();
  const days = options.days ?? 7;
  const toDate = options.to ? new Date(options.to) : now;
  const fromDate = options.from
    ? new Date(options.from)
    : new Date(toDate.getTime() - days * 86_400_000);

  const doses = await prisma.doseLog.findMany({
    where: {
      personId,
      scheduledAt: {
        gte: fromDate,
        lte: toDate,
      },
    },
    select: {
      medicineId: true,
      medicineNameSnapshot: true,
      status: true,
      scheduledAt: true,
      confirmationDeadlineAt: true,
      scheduledLocalDate: true,
    },
    orderBy: { scheduledAt: "asc" },
  });

  const summary = calculateAdherenceFromDoses(doses, now);

  return {
    personId,
    period: {
      from: fromDate.toISOString(),
      to: toDate.toISOString(),
      days,
    },
    summary,
  };
}

function escapeCsvCell(value: string | number | null | undefined): string {
  const str = value === null || value === undefined ? "" : String(value);
  // Neutralize CSV formula injection prefixes
  const safe = /^[=+\-@]/.test(str) ? `'${str}` : str;
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replaceAll('"', '""')}"`;
  }
  return safe;
}

export async function exportAdherenceReport(
  userId: string,
  personId: string,
  options: {
    from?: string | undefined;
    to?: string | undefined;
    days: number;
    format: "json" | "csv";
  },
) {
  await assertPersonAccess(userId, personId, "READ");
  const now = new Date();
  const toDate = options.to ? new Date(options.to) : now;
  const fromDate = options.from
    ? new Date(options.from)
    : new Date(toDate.getTime() - options.days * 86_400_000);

  const logs = await prisma.doseLog.findMany({
    where: {
      personId,
      scheduledAt: { gte: fromDate, lte: toDate },
      status: { not: "CANCELLED" },
    },
    orderBy: { scheduledAt: "asc" },
  });

  const summary = calculateAdherenceFromDoses(logs, now);

  if (options.format === "json") {
    return {
      contentType: "application/json",
      filename: `carecircle-adherence-${personId}.json`,
      body: JSON.stringify(
        {
          personId,
          period: { from: fromDate.toISOString(), to: toDate.toISOString() },
          summary,
          logs,
        },
        null,
        2,
      ),
    };
  }

  const header = [
    "DoseId",
    "LocalDate",
    "LocalTime",
    "Timezone",
    "ScheduledAtUTC",
    "Medicine",
    "PrescribedDose",
    "Status",
    "ConfirmedAtUTC",
    "SkippedAtUTC",
    "Note",
  ].join(",");

  const rows = logs.map((l) =>
    [
      l.id,
      l.scheduledLocalDate,
      l.scheduledLocalTime,
      l.timezoneSnapshot,
      l.scheduledAt.toISOString(),
      l.medicineNameSnapshot,
      l.prescribedDoseSnapshot,
      l.status,
      l.confirmedAt ? l.confirmedAt.toISOString() : "",
      l.skippedAt ? l.skippedAt.toISOString() : "",
      l.note ?? "",
    ]
      .map(escapeCsvCell)
      .join(","),
  );

  return {
    contentType: "text/csv; charset=utf-8",
    filename: `carecircle-adherence-${personId}.csv`,
    body: [header, ...rows].join("\n"),
  };
}

export async function getPersonDashboard(userId: string, personId: string) {
  const { person } = await assertPersonAccess(userId, personId, "READ");
  await ensureUpcomingDosesForPerson(personId, 7);

  const now = new Date();
  const todayLocal = getLocalDateString(now, person.timezone);
  const { startUtc, endUtc } = getLocalDayUtcRange(todayLocal, person.timezone);

  const [
    todayDoses,
    weeklyReport,
    monthlyReport,
    medicines,
    upcomingAppointments,
    refills,
    recentActivity,
  ] = await Promise.all([
    prisma.doseLog.findMany({
      where: {
        personId,
        scheduledAt: { gte: startUtc, lte: endUtc },
        status: { not: "CANCELLED" },
      },
      orderBy: { scheduledAt: "asc" },
    }),
    getAdherenceReport(personId, { days: 7 }),
    getAdherenceReport(personId, { days: 30 }),
    prisma.medicine.findMany({
      where: { personId, status: { in: ["DRAFT", "ACTIVE", "PAUSED"] } },
      include: { schedules: { where: { isActive: true } } },
      orderBy: { createdAt: "desc" },
    }),
    prisma.appointment.findMany({
      where: {
        personId,
        status: "SCHEDULED",
        scheduledAt: { gte: now },
      },
      orderBy: { scheduledAt: "asc" },
      take: 5,
    }),
    prisma.refillTracking.findMany({
      where: { personId, medicine: { status: "ACTIVE" } },
      include: {
        medicine: { select: { id: true, name: true, prescribedDose: true } },
      },
    }),
    prisma.auditLog.findMany({
      where: { personId },
      orderBy: { createdAt: "desc" },
      take: 15,
      select: {
        id: true,
        actorType: true,
        entityType: true,
        entityId: true,
        action: true,
        createdAt: true,
      },
    }),
  ]);

  const lowStockAlerts = refills.filter(
    (r) => r.quantityRemaining <= r.lowStockThreshold,
  );

  return {
    person: {
      id: person.id,
      fullName: person.fullName,
      preferredName: person.preferredName,
      timezone: person.timezone,
    },
    date: todayLocal,
    today: {
      upcomingDoses: todayDoses.filter((d) => d.status === "UPCOMING"),
      takenDoses: todayDoses.filter((d) => d.status === "TAKEN"),
      skippedDoses: todayDoses.filter((d) => d.status === "SKIPPED"),
      missedAndUnconfirmedDoses: todayDoses.filter(
        (d) => d.status === "UNCONFIRMED" || d.status === "MISSED",
      ),
    },
    adherence: {
      weeklyPercentage: weeklyReport.summary.adherencePercentage,
      monthlyPercentage: monthlyReport.summary.adherencePercentage,
      weeklySummary: weeklyReport.summary,
      monthlySummary: monthlyReport.summary,
    },
    medicines,
    upcomingAppointments,
    lowStockAlerts,
    recentFamilyActivity: recentActivity,
  };
}

