import { describe, expect, it } from 'vitest';
import {
  BookingState,
  fromDbBookingStatus,
  toDbBookingStatus,
  validateBookingTransition,
} from '../../src/modules/bookings/bookingStateMachine.js';
import { BusinessRuleError, ConflictError, ForbiddenError } from '../../src/shared/errors/index.js';

describe('Booking State Machine', () => {
  it('allows PENDING_TALENT_DECISION -> ACCEPTED by talent before 24h deadline', () => {
    const future = new Date(Date.now() + 60 * 60 * 1000);
    const result = validateBookingTransition({
      fromState: BookingState.PENDING_TALENT_DECISION,
      toState: BookingState.ACCEPTED,
      actorRole: 'talent',
      context: { talentResponseDeadlineAt: future },
    });
    expect(result.nextDbStatus).toBe('accepted');
  });

  it('rejects invalid transition IN_FULFILMENT -> PENDING_TALENT_DECISION', () => {
    expect(() =>
      validateBookingTransition({
        fromState: BookingState.IN_FULFILMENT,
        toState: BookingState.PENDING_TALENT_DECISION,
        actorRole: 'talent',
      }),
    ).toThrow(ConflictError);
  });

  it('rejects customer attempting to ACCEPT booking with 403 ForbiddenError', () => {
    expect(() =>
      validateBookingTransition({
        fromState: BookingState.PENDING_TALENT_DECISION,
        toState: BookingState.ACCEPTED,
        actorRole: 'customer',
      }),
    ).toThrow(ForbiddenError);
  });

  it('rejects talent accept after 24h deadline with 422 BusinessRuleError (BOOKING_EXPIRED)', () => {
    const past = new Date(Date.now() - 60 * 1000);
    let caught: unknown;
    try {
      validateBookingTransition({
        fromState: BookingState.PENDING_TALENT_DECISION,
        toState: BookingState.ACCEPTED,
        actorRole: 'talent',
        context: { talentResponseDeadlineAt: past },
      });
    } catch (err) {
      caught = err;
    }
    expect(caught).toBeInstanceOf(BusinessRuleError);
    expect((caught as BusinessRuleError).code).toBe('BOOKING_EXPIRED');
  });

  it('maps canonical states cleanly to and from DB booking_status values', () => {
    expect(toDbBookingStatus(BookingState.AWAITING_PAYMENT)).toBe('pending_payment');
    expect(toDbBookingStatus(BookingState.PENDING_TALENT_DECISION)).toBe('awaiting_talent_response');
    expect(toDbBookingStatus(BookingState.PARTIALLY_REFUNDED)).toBe('partially_refunded');
    expect(fromDbBookingStatus('in_progress')).toBe(BookingState.IN_FULFILMENT);
    expect(fromDbBookingStatus('under_inspection')).toBe(BookingState.INSPECTION);
  });
});
