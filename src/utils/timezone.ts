/**
 * Utilities for IANA timezone validation and accurate local-date/time <-> UTC conversions
 * without mutating local medical schedule rules.
 */

export function isValidIanaTimezone(timeZone: string): boolean {
  try {
    Intl.DateTimeFormat("en-US", { timeZone }).format(new Date());
    return true;
  } catch {
    return false;
  }
}

interface LocalParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
}

function getPartsInTimezone(date: Date, timeZone: string): LocalParts {
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  });

  const parts = formatter.formatToParts(date);
  const map: Record<string, number> = {};
  for (const part of parts) {
    if (part.type !== "literal") {
      map[part.type] = Number(part.value);
    }
  }

  return {
    year: map["year"] ?? 1970,
    month: map["month"] ?? 1,
    day: map["day"] ?? 1,
    hour: (map["hour"] ?? 0) === 24 ? 0 : (map["hour"] ?? 0),
    minute: map["minute"] ?? 0,
    second: map["second"] ?? 0,
  };
}

/**
 * Converts a local calendar date ("YYYY-MM-DD") and time ("HH:mm") in an IANA timezone
 * into the corresponding UTC Date instant, running a two-pass offset adjustment for DST accuracy.
 */
export function localDateTimeToUtc(
  localDate: string,
  localTime: string,
  timeZone: string,
): Date {
  const dateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(localDate);
  const timeMatch = /^(\d{2}):(\d{2})$/.exec(localTime);
  if (!dateMatch || !timeMatch) {
    throw new Error(`Invalid local date/time: ${localDate} ${localTime}`);
  }

  const year = Number(dateMatch[1]);
  const month = Number(dateMatch[2]);
  const day = Number(dateMatch[3]);
  const hour = Number(timeMatch[1]);
  const minute = Number(timeMatch[2]);

  const targetAsUtcMs = Date.UTC(year, month - 1, day, hour, minute, 0, 0);

  // First pass: estimate timezone offset at target wall-clock time
  const parts1 = getPartsInTimezone(new Date(targetAsUtcMs), timeZone);
  const represented1 = Date.UTC(
    parts1.year,
    parts1.month - 1,
    parts1.day,
    parts1.hour,
    parts1.minute,
    parts1.second,
    0,
  );
  const candidate1 = targetAsUtcMs - (represented1 - targetAsUtcMs);

  // Second pass: refine offset at the candidate UTC timestamp (handles DST transitions)
  const parts2 = getPartsInTimezone(new Date(candidate1), timeZone);
  const represented2 = Date.UTC(
    parts2.year,
    parts2.month - 1,
    parts2.day,
    parts2.hour,
    parts2.minute,
    parts2.second,
    0,
  );
  const candidate2 = candidate1 - (represented2 - targetAsUtcMs);

  return new Date(candidate2);
}

export function getLocalDateString(date: Date, timeZone: string): string {
  const parts = getPartsInTimezone(date, timeZone);
  const y = String(parts.year).padStart(4, "0");
  const m = String(parts.month).padStart(2, "0");
  const d = String(parts.day).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function getLocalDayOfWeek(localDate: string): number {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(localDate);
  if (!match) {
    throw new Error(`Invalid localDate: ${localDate}`);
  }
  const d = new Date(
    Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])),
  );
  return d.getUTCDay(); // 0 (Sunday) .. 6 (Saturday)
}

export function addDaysToLocalDate(localDate: string, days: number): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(localDate);
  if (!match) {
    throw new Error(`Invalid localDate: ${localDate}`);
  }
  const d = new Date(
    Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]) + days),
  );
  const y = String(d.getUTCFullYear()).padStart(4, "0");
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function dateOnlyToLocalString(date: Date): string {
  const y = String(date.getUTCFullYear()).padStart(4, "0");
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  const d = String(date.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function localDateStringToDateOnly(localDate: string): Date {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(localDate);
  if (!match) {
    throw new Error(`Invalid localDate: ${localDate}`);
  }
  return new Date(
    Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 0, 0, 0, 0),
  );
}

export function getLocalDayUtcRange(
  localDate: string,
  timeZone: string,
): { startUtc: Date; endUtc: Date } {
  const startUtc = localDateTimeToUtc(localDate, "00:00", timeZone);
  const nextDay = addDaysToLocalDate(localDate, 1);
  const nextStartUtc = localDateTimeToUtc(nextDay, "00:00", timeZone);
  const endUtc = new Date(nextStartUtc.getTime() - 1);
  return { startUtc, endUtc };
}

