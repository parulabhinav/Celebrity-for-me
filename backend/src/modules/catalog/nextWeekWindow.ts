export type AvailabilityWindowMode = 'ROLLING_7_DAYS' | 'NEXT_MON_SUN';

export interface NextWeekWindow {
  mode: AvailabilityWindowMode;
  todayIso: string;
  weekStartDate: string; // Window start (YYYY-MM-DD, >= tomorrow)
  weekEndDate: string; // Window end (YYYY-MM-DD, 7th bookable day)
  label: string;
  dates: string[]; // 7 YYYY-MM-DD strings
}

export interface AvailabilityRuleRecord {
  id: string;
  dayOfWeek: number;
  specificDate: string | null;
  startTimeLocal: string;
  endTimeLocal: string;
  timezone: string;
  slotDurationMinutes: number;
  appearanceType: 'online' | 'offline';
  location: string | null;
  isPublished?: boolean;
}

export interface AvailabilityBlockRecord {
  id: string;
  blockType: string;
  startAt: Date | string;
  endAt: Date | string;
}

export interface PublicTimeSlot {
  ruleId: string;
  dateIso: string;
  startTimeLocal: string; // HH:MM
  endTimeLocal: string; // HH:MM
  label: string;
  timezone: string;
  durationMinutes: number;
  appearanceType: 'online' | 'offline';
  location: string | null;
}

export interface PublicDateAvailability {
  dateIso: string;
  isBlocked: boolean;
  reason: string | null;
  slots: PublicTimeSlot[];
}

export function getActiveAvailabilityWindowMode(): AvailabilityWindowMode {
  const raw = (process.env.AVAILABILITY_WINDOW_MODE ?? 'ROLLING_7_DAYS').trim().toUpperCase();
  return raw === 'NEXT_MON_SUN' ? 'NEXT_MON_SUN' : 'ROLLING_7_DAYS';
}

export function getDateIsoInTimezone(now: Date = new Date(), timeZone = 'Asia/Kolkata'): string {
  try {
    const fmt = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });
    return fmt.format(now);
  } catch {
    return now.toISOString().slice(0, 10);
  }
}

export function addDaysIso(dateIso: string, days: number): string {
  const d = new Date(`${dateIso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/**
 * Computes the publishable/bookable 7-day future availability window:
 * - ROLLING_7_DAYS (default): starts tomorrow (today + 1 day) through today + 7 days.
 *   Example: on Tue 22 Dec -> Wed 23 Dec through Tue 29 Dec.
 * - NEXT_MON_SUN: starts on the upcoming Monday (7 days away if Monday, 1 day away if Sunday).
 * Never includes today or any past date.
 */
export function getNextWeekWindow(
  now: Date = new Date(),
  timeZone = 'Asia/Kolkata',
  modeOverride?: AvailabilityWindowMode,
): NextWeekWindow {
  const mode = modeOverride ?? getActiveAvailabilityWindowMode();
  const todayIso = getDateIsoInTimezone(now, timeZone);

  let weekStartDate: string;
  if (mode === 'NEXT_MON_SUN') {
    const dow = new Date(`${todayIso}T12:00:00Z`).getUTCDay(); // 0=Sun .. 6=Sat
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
  const startLabel = fmtShort.format(new Date(`${weekStartDate}T12:00:00Z`));
  const endLabel = fmtShort.format(new Date(`${weekEndDate}T12:00:00Z`));

  return {
    mode,
    todayIso,
    weekStartDate,
    weekEndDate,
    label: `${startLabel} – ${endLabel}`,
    dates,
  };
}

function getTimezoneOffsetMs(utcGuessMs: number, timeZone: string): number {
  try {
    const d = new Date(utcGuessMs);
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    }).formatToParts(d);

    const getNum = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? '0');
    const year = getNum('year');
    const month = getNum('month');
    const day = getNum('day');
    const hour = getNum('hour') % 24;
    const minute = getNum('minute');
    const second = getNum('second');

    const asUtc = Date.UTC(year, month - 1, day, hour, minute, second);
    return asUtc - utcGuessMs;
  } catch {
    return 0;
  }
}

export function zonedTimeToEpochMs(
  dateIso: string,
  timeLocal: string,
  timeZone = 'Asia/Kolkata',
): number {
  const [hRaw, mRaw, sRaw] = timeLocal.split(':');
  const hour = Number(hRaw ?? 0);
  const minute = Number(mRaw ?? 0);
  const second = Number(sRaw ?? 0);
  const [y, m, d] = dateIso.split('-').map(Number);

  const utcGuess = Date.UTC(y!, m! - 1, d!, hour, minute, second);
  const offset1 = getTimezoneOffsetMs(utcGuess, timeZone);
  const adjusted = utcGuess - offset1;
  const offset2 = getTimezoneOffsetMs(adjusted, timeZone);
  return utcGuess - offset2;
}

function toMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
}

function fromMinutes(total: number): string {
  const h = Math.floor(total / 60);
  const m = total % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function formatTime12h(hhmm: string): string {
  const [hRaw, mRaw] = hhmm.split(':');
  const h = Number(hRaw ?? 0);
  const m = Number(mRaw ?? 0);
  const ampm = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${String(h12).padStart(2, '0')}:${String(m).padStart(2, '0')} ${ampm}`;
}

export function intervalsOverlap(
  aStartMs: number,
  aEndMs: number,
  bStartMs: number,
  bEndMs: number,
): boolean {
  return aStartMs < bEndMs && aEndMs > bStartMs;
}

export function doesAnyBlockOverlapRange(
  startMs: number,
  endMs: number,
  blocks: AvailabilityBlockRecord[],
): boolean {
  return blocks.some((b) => {
    const bs = new Date(b.startAt).getTime();
    const be = new Date(b.endAt).getTime();
    if (Number.isNaN(bs) || Number.isNaN(be)) return false;
    return intervalsOverlap(startMs, endMs, bs, be);
  });
}

export function evaluateDateAvailability(input: {
  dateIso: string;
  window: NextWeekWindow;
  rules: AvailabilityRuleRecord[];
  blocks: AvailabilityBlockRecord[];
  weekExplicitlyPublished: boolean;
  defaultTimezone?: string;
}): PublicDateAvailability {
  const { dateIso, window, rules, blocks, weekExplicitlyPublished, defaultTimezone = 'Asia/Kolkata' } = input;

  if (dateIso <= window.todayIso) {
    return {
      dateIso,
      isBlocked: false,
      reason: 'Past dates and today cannot be booked',
      slots: [],
    };
  }

  if (dateIso < window.weekStartDate || dateIso > window.weekEndDate) {
    return {
      dateIso,
      isBlocked: false,
      reason: 'No availability published for this date',
      slots: [],
    };
  }

  const dayStartMs = zonedTimeToEpochMs(dateIso, '00:00:00', defaultTimezone);
  const dayEndMs = zonedTimeToEpochMs(dateIso, '23:59:59', defaultTimezone) + 1000;
  const dayHasBlockOverlap = doesAnyBlockOverlapRange(dayStartMs, dayEndMs, blocks);

  const publishedRules = rules.filter((r) => r.isPublished !== false);
  const dateSpecificRules = publishedRules.filter((r) => r.specificDate === dateIso);
  const dow = new Date(`${dateIso}T12:00:00Z`).getUTCDay();
  const weeklyPublishedRules =
    weekExplicitlyPublished && dateSpecificRules.length === 0
      ? publishedRules.filter((r) => !r.specificDate && r.dayOfWeek === dow)
      : [];

  const applicableRules = [...dateSpecificRules, ...weeklyPublishedRules];
  if (applicableRules.length === 0) {
    return {
      dateIso,
      isBlocked: dayHasBlockOverlap,
      reason: dayHasBlockOverlap
        ? 'Date is blocked by celebrity'
        : 'No availability published for this date',
      slots: [],
    };
  }

  const openSlots: PublicTimeSlot[] = [];
  let blockedSlotCount = 0;

  for (const rule of applicableRules) {
    const startMins = toMinutes(rule.startTimeLocal);
    const endMins = toMinutes(rule.endTimeLocal);
    const step = Math.max(15, rule.slotDurationMinutes || 30);
    const tz = rule.timezone || defaultTimezone;

    for (let cursor = startMins; cursor + step <= endMins; cursor += step) {
      const s = fromMinutes(cursor);
      const e = fromMinutes(cursor + step);
      const slotStartMs = zonedTimeToEpochMs(dateIso, `${s}:00`, tz);
      const slotEndMs = zonedTimeToEpochMs(dateIso, `${e}:00`, tz);

      if (doesAnyBlockOverlapRange(slotStartMs, slotEndMs, blocks)) {
        blockedSlotCount++;
        continue;
      }

      openSlots.push({
        ruleId: rule.id,
        dateIso,
        startTimeLocal: s,
        endTimeLocal: e,
        label: `${formatTime12h(s)} – ${formatTime12h(e)}`,
        timezone: tz,
        durationMinutes: step,
        appearanceType: rule.appearanceType || 'online',
        location: rule.location ?? null,
      });
    }
  }

  if (openSlots.length === 0) {
    const blockedByCalendar = blockedSlotCount > 0 || dayHasBlockOverlap;
    return {
      dateIso,
      isBlocked: blockedByCalendar,
      reason: blockedByCalendar
        ? 'Date is blocked by celebrity'
        : 'No availability published for this date',
      slots: [],
    };
  }

  return {
    dateIso,
    isBlocked: false,
    reason: null,
    slots: openSlots,
  };
}
