import type { AvailabilityBlock, AvailabilityRule } from './portal';

export type AvailabilityWindowMode = 'ROLLING_7_DAYS' | 'NEXT_MON_SUN';

export interface NextWeekWindow {
  mode?: AvailabilityWindowMode;
  todayIso: string;
  weekStartDate: string; // Window start (YYYY-MM-DD, >= tomorrow)
  weekEndDate: string; // Window end (YYYY-MM-DD)
  label: string;
  dates: string[]; // 7 YYYY-MM-DD bookable dates
}

export interface ExpandedCalendarSlot {
  ruleId: string;
  dateIso: string; // YYYY-MM-DD
  startTimeLocal: string; // HH:MM
  endTimeLocal: string; // HH:MM
  label: string;
  timezone: string;
  durationMinutes: number;
  appearanceType: 'online' | 'offline';
  location: string | null;
  source: 'date' | 'weekly';
}

export function getDateIsoInTimezone(now: Date = new Date(), timeZone = 'Asia/Kolkata'): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(now);
  } catch {
    return formatIsoDateLocal(now);
  }
}

export function addDaysIso(dateIso: string, days: number): string {
  const d = new Date(`${dateIso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/**
 * Computes the 7-day future availability window:
 * - ROLLING_7_DAYS (default): tomorrow through tomorrow + 6 days (e.g. Tue 22 Dec -> Wed 23 Dec .. Tue 29 Dec).
 * - NEXT_MON_SUN: upcoming Monday through Sunday.
 */
export function getNextWeekWindow(
  now: Date = new Date(),
  timeZone = 'Asia/Kolkata',
  mode: AvailabilityWindowMode = 'ROLLING_7_DAYS',
): NextWeekWindow {
  const todayIso = getDateIsoInTimezone(now, timeZone);
  let weekStartDate: string;
  if (mode === 'NEXT_MON_SUN') {
    const dow = new Date(`${todayIso}T12:00:00Z`).getUTCDay();
    const daysUntilNextMonday = dow === 0 ? 1 : 8 - dow;
    weekStartDate = addDaysIso(todayIso, daysUntilNextMonday);
  } else {
    weekStartDate = addDaysIso(todayIso, 1);
  }
  const weekEndDate = addDaysIso(weekStartDate, 6);

  const dates: string[] = [];
  for (let i = 0; i < 7; i++) {
    dates.push(addDaysIso(weekStartDate, i));
  }

  const fmtShort = new Intl.DateTimeFormat('en-US', {
    timeZone: 'UTC',
    weekday: 'short',
    day: '2-digit',
    month: 'short',
  });
  const monLabel = fmtShort.format(new Date(`${weekStartDate}T12:00:00Z`));
  const sunLabel = fmtShort.format(new Date(`${weekEndDate}T12:00:00Z`));

  return {
    mode,
    todayIso,
    weekStartDate,
    weekEndDate,
    label: `${monLabel} – ${sunLabel}`,
    dates,
  };
}

export function isDateWithinNextWeek(dateIso: string, window: NextWeekWindow): boolean {
  return (
    dateIso > window.todayIso &&
    dateIso >= window.weekStartDate &&
    dateIso <= window.weekEndDate
  );
}

export function formatIsoDateLocal(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function formatTime12h(hhmm: string): string {
  const [hRaw, mRaw] = hhmm.split(':');
  const h = Number(hRaw ?? 0);
  const m = Number(mRaw ?? 0);
  const ampm = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${String(h12).padStart(2, '0')}:${String(m).padStart(2, '0')} ${ampm}`;
}

function toMinutes(hhmm: string): number {
  const [hRaw, mRaw] = hhmm.split(':');
  return Number(hRaw ?? 0) * 60 + Number(mRaw ?? 0);
}

function fromMinutes(total: number): string {
  const h = Math.floor(total / 60);
  const m = total % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function formatDurationLabel(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  const hrs = minutes / 60;
  return Number.isInteger(hrs) ? `${hrs} hr` : `${hrs.toFixed(1)} hr`;
}

export function buildMonthGrid(year: number, monthIndex0: number): Array<string | null> {
  const firstDay = new Date(year, monthIndex0, 1);
  const leadingBlanks = firstDay.getDay();
  const daysInMonth = new Date(year, monthIndex0 + 1, 0).getDate();
  const cells: Array<string | null> = [];

  for (let i = 0; i < leadingBlanks; i++) cells.push(null);
  for (let day = 1; day <= daysInMonth; day++) {
    cells.push(formatIsoDateLocal(new Date(year, monthIndex0, day)));
  }
  while (cells.length % 7 !== 0) cells.push(null);
  return cells;
}

function slotOverlapsBlock(
  dateIso: string,
  startTimeLocal: string,
  endTimeLocal: string,
  blocks: AvailabilityBlock[],
): boolean {
  const slotStartMs = new Date(`${dateIso}T${startTimeLocal}:00+05:30`).getTime();
  const slotEndMs = new Date(`${dateIso}T${endTimeLocal}:00+05:30`).getTime();
  return blocks.some((b) => {
    const bs = new Date(b.startAt).getTime();
    const be = new Date(b.endAt).getTime();
    return slotStartMs < be && slotEndMs > bs;
  });
}

export function isDateBlocked(dateIso: string, blocks: AvailabilityBlock[]): boolean {
  const dayStart = new Date(`${dateIso}T00:00:00+05:30`).getTime();
  const dayEnd = new Date(`${dateIso}T23:59:59+05:30`).getTime();
  return blocks.some((b) => {
    const bs = new Date(b.startAt).getTime();
    const be = new Date(b.endAt).getTime();
    return bs < dayEnd && be > dayStart;
  });
}

export function getSlotsForDate(
  dateIso: string,
  rules: AvailabilityRule[],
  blocks: AvailabilityBlock[],
): ExpandedCalendarSlot[] {
  if (!dateIso) return [];

  const dow = new Date(`${dateIso}T12:00:00Z`).getUTCDay();
  const dateSpecific = rules.filter((r) => r.specificDate === dateIso);
  const weekly = dateSpecific.length > 0 ? [] : rules.filter((r) => !r.specificDate && r.dayOfWeek === dow);
  const matchingRules = [...dateSpecific, ...weekly];

  const slots: ExpandedCalendarSlot[] = [];
  for (const rule of matchingRules) {
    const startMins = toMinutes(rule.startTimeLocal);
    const endMins = toMinutes(rule.endTimeLocal);
    const step = Math.max(15, rule.slotDurationMinutes || 30);

    for (let cursor = startMins; cursor + step <= endMins; cursor += step) {
      const s = fromMinutes(cursor);
      const e = fromMinutes(cursor + step);
      if (slotOverlapsBlock(dateIso, s, e, blocks)) {
        continue;
      }
      slots.push({
        ruleId: rule.id,
        dateIso,
        startTimeLocal: s,
        endTimeLocal: e,
        label: `${formatTime12h(s)} – ${formatTime12h(e)}`,
        timezone: rule.timezone,
        durationMinutes: step,
        appearanceType: rule.appearanceType || 'online',
        location: rule.location ?? null,
        source: rule.specificDate ? 'date' : 'weekly',
      });
    }
  }

  return slots;
}
