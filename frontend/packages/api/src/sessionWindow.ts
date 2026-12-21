import type { BookingRecord } from './bookings';

export const TWO_HOURS_MS = 2 * 60 * 60 * 1000;
export const SESSION_DURATION_MS = 15 * 60 * 1000;

export type SessionWindowPhase = 'locked' | 'unlocked' | 'completed';

export interface SessionWindowEvaluation {
  phase: SessionWindowPhase;
  scheduledAt: Date;
  unlocksAt: Date;
  endsAt: Date;
  msUntilUnlock: number;
  msUntilStart: number;
  countdownText: string;
  unlockCountdownText: string;
  reason: string;
}

export function formatDurationCompact(ms: number): string {
  const safeMs = Math.max(0, ms);
  const totalMinutes = Math.floor(safeMs / 60_000);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours > 0) {
    return `${hours} hour${hours === 1 ? '' : 's'} ${minutes} minute${minutes === 1 ? '' : 's'}`;
  }
  return `${minutes} minute${minutes === 1 ? '' : 's'}`;
}

export function getBookingScheduledAt(booking: Pick<
  BookingRecord,
  'scheduledAt' | 'requestedDate' | 'requestedSlotStart' | 'talentResponseDeadlineAt' | 'createdAt'
>): Date {
  if (booking.scheduledAt) {
    return new Date(booking.scheduledAt);
  }
  if (booking.requestedDate) {
    const startTime = booking.requestedSlotStart ? booking.requestedSlotStart.slice(0, 5) : '18:00';
    return new Date(`${booking.requestedDate}T${startTime}:00+05:30`);
  }
  if (booking.talentResponseDeadlineAt) {
    return new Date(booking.talentResponseDeadlineAt);
  }
  return new Date(new Date(booking.createdAt).getTime() + 24 * 60 * 60 * 1000);
}

/**
 * 2-Hour Live Session Rule:
 * Live session / chat unlocks ONLY when `now >= scheduledTime - 2 hours`
 * and the booking has been accepted (or is in progress).
 */
export function evaluateSessionWindow(
  input: {
    bookingStatus: string;
    scheduledAt: Date;
    completedAt?: string | null;
  },
  nowMs: number = Date.now(),
): SessionWindowEvaluation {
  const scheduledMs = input.scheduledAt.getTime();
  const unlocksMs = scheduledMs - TWO_HOURS_MS;
  const endsMs = scheduledMs + SESSION_DURATION_MS;
  const msUntilUnlock = Math.max(0, unlocksMs - nowMs);
  const msUntilStart = Math.max(0, scheduledMs - nowMs);

  const unlocksAt = new Date(unlocksMs);
  const endsAt = new Date(endsMs);

  const terminalCompletedStatuses = [
    'completed',
    'delivered',
    'under_inspection',
    'cancelled',
    'rejected',
    'expired',
  ];

  if (input.completedAt || terminalCompletedStatuses.includes(input.bookingStatus)) {
    return {
      phase: 'completed',
      scheduledAt: input.scheduledAt,
      unlocksAt,
      endsAt,
      msUntilUnlock: 0,
      msUntilStart: 0,
      countdownText: '0 minutes',
      unlockCountdownText: '0 minutes',
      reason: 'This consultation session has already concluded.',
    };
  }

  const isAcceptedOrActive = ['accepted', 'in_progress', 'revision_requested'].includes(
    input.bookingStatus,
  );

  if (!isAcceptedOrActive) {
    return {
      phase: 'locked',
      scheduledAt: input.scheduledAt,
      unlocksAt,
      endsAt,
      msUntilUnlock,
      msUntilStart,
      countdownText: formatDurationCompact(msUntilStart),
      unlockCountdownText: formatDurationCompact(msUntilUnlock),
      reason:
        input.bookingStatus === 'pending_payment'
          ? 'Awaiting escrow settlement and celebrity confirmation.'
          : 'Awaiting celebrity management acceptance before session unlock.',
    };
  }

  if (nowMs > endsMs) {
    return {
      phase: 'completed',
      scheduledAt: input.scheduledAt,
      unlocksAt,
      endsAt,
      msUntilUnlock: 0,
      msUntilStart: 0,
      countdownText: '0 minutes',
      unlockCountdownText: '0 minutes',
      reason: 'Scheduled session window has elapsed.',
    };
  }

  if (nowMs >= unlocksMs) {
    return {
      phase: 'unlocked',
      scheduledAt: input.scheduledAt,
      unlocksAt,
      endsAt,
      msUntilUnlock: 0,
      msUntilStart,
      countdownText: formatDurationCompact(msUntilStart),
      unlockCountdownText: 'Unlocked',
      reason: 'Within 2-hour live consultation window.',
    };
  }

  return {
    phase: 'locked',
    scheduledAt: input.scheduledAt,
    unlocksAt,
    endsAt,
    msUntilUnlock,
    msUntilStart,
    countdownText: formatDurationCompact(msUntilStart),
    unlockCountdownText: formatDurationCompact(msUntilUnlock),
    reason: 'Locked until 2 hours before scheduled session start.',
  };
}

export function isBookingLiveActive(
  booking: BookingRecord,
  nowMs: number = Date.now(),
): boolean {
  const scheduledAt = getBookingScheduledAt(booking);
  const evalResult = evaluateSessionWindow(
    {
      bookingStatus: booking.bookingStatus,
      scheduledAt,
      completedAt: booking.completedAt,
    },
    nowMs,
  );
  return evalResult.phase === 'unlocked';
}
