import { BusinessRuleError, ConflictError, ErrorCodes, ForbiddenError } from '../../shared/errors/index.js';

export const BookingState = {
  DRAFT: 'DRAFT',
  ENQUIRY: 'ENQUIRY',
  QUOTED: 'QUOTED',
  AWAITING_PAYMENT: 'AWAITING_PAYMENT',
  PAYMENT_CAPTURED: 'PAYMENT_CAPTURED',
  PENDING_TALENT_DECISION: 'PENDING_TALENT_DECISION',
  ACCEPTED: 'ACCEPTED',
  IN_FULFILMENT: 'IN_FULFILMENT',
  DELIVERED: 'DELIVERED',
  INSPECTION: 'INSPECTION',
  REVISION_REQUESTED: 'REVISION_REQUESTED',
  COMPLETED: 'COMPLETED',
  DISPUTED: 'DISPUTED',
  CANCELLED: 'CANCELLED',
  REJECTED: 'REJECTED',
  EXPIRED: 'EXPIRED',
  REFUNDED: 'REFUNDED',
  PARTIALLY_REFUNDED: 'PARTIALLY_REFUNDED',
} as const;

export type BookingState = (typeof BookingState)[keyof typeof BookingState];

export type DbBookingStatus =
  | 'pending_payment'
  | 'awaiting_talent_response'
  | 'accepted'
  | 'in_progress'
  | 'delivered'
  | 'under_inspection'
  | 'revision_requested'
  | 'disputed'
  | 'completed'
  | 'cancelled'
  | 'rejected'
  | 'expired'
  | 'partially_refunded';

export type BookingActorRole = 'customer' | 'talent' | 'manager' | 'admin' | 'system';

const TO_DB_STATUS: Partial<Record<BookingState, DbBookingStatus>> = {
  [BookingState.AWAITING_PAYMENT]: 'pending_payment',
  [BookingState.PAYMENT_CAPTURED]: 'awaiting_talent_response',
  [BookingState.PENDING_TALENT_DECISION]: 'awaiting_talent_response',
  [BookingState.ACCEPTED]: 'accepted',
  [BookingState.IN_FULFILMENT]: 'in_progress',
  [BookingState.DELIVERED]: 'delivered',
  [BookingState.INSPECTION]: 'under_inspection',
  [BookingState.REVISION_REQUESTED]: 'revision_requested',
  [BookingState.DISPUTED]: 'disputed',
  [BookingState.COMPLETED]: 'completed',
  [BookingState.CANCELLED]: 'cancelled',
  [BookingState.REJECTED]: 'rejected',
  [BookingState.EXPIRED]: 'expired',
  [BookingState.REFUNDED]: 'cancelled',
  [BookingState.PARTIALLY_REFUNDED]: 'partially_refunded',
};

const FROM_DB_STATUS: Record<DbBookingStatus, BookingState> = {
  pending_payment: BookingState.AWAITING_PAYMENT,
  awaiting_talent_response: BookingState.PENDING_TALENT_DECISION,
  accepted: BookingState.ACCEPTED,
  in_progress: BookingState.IN_FULFILMENT,
  delivered: BookingState.DELIVERED,
  under_inspection: BookingState.INSPECTION,
  revision_requested: BookingState.REVISION_REQUESTED,
  disputed: BookingState.DISPUTED,
  completed: BookingState.COMPLETED,
  cancelled: BookingState.CANCELLED,
  rejected: BookingState.REJECTED,
  expired: BookingState.EXPIRED,
  partially_refunded: BookingState.PARTIALLY_REFUNDED,
};

export function toDbBookingStatus(state: BookingState): DbBookingStatus {
  const mapped = TO_DB_STATUS[state];
  if (!mapped) {
    throw new ConflictError(
      `Booking state '${state}' does not map to a persisted bookings.booking_status`,
      ErrorCodes.BOOKING_INVALID_TRANSITION,
    );
  }
  return mapped;
}

export function fromDbBookingStatus(dbStatus: string): BookingState {
  if (dbStatus in FROM_DB_STATUS) {
    return FROM_DB_STATUS[dbStatus as DbBookingStatus];
  }
  throw new ConflictError(
    `Unknown database booking_status '${dbStatus}'`,
    ErrorCodes.BOOKING_INVALID_TRANSITION,
  );
}

interface TransitionPolicy {
  allowedActors: readonly BookingActorRole[];
}

const TRANSITION_GRAPH: Record<BookingState, Partial<Record<BookingState, TransitionPolicy>>> = {
  [BookingState.DRAFT]: {
    [BookingState.AWAITING_PAYMENT]: { allowedActors: ['customer', 'system'] },
  },
  [BookingState.ENQUIRY]: {
    [BookingState.QUOTED]: { allowedActors: ['talent', 'manager'] },
    [BookingState.CANCELLED]: { allowedActors: ['customer', 'talent', 'manager'] },
  },
  [BookingState.QUOTED]: {
    [BookingState.AWAITING_PAYMENT]: { allowedActors: ['customer'] },
    [BookingState.CANCELLED]: { allowedActors: ['customer', 'talent', 'manager'] },
  },
  [BookingState.AWAITING_PAYMENT]: {
    [BookingState.PAYMENT_CAPTURED]: { allowedActors: ['system'] },
    [BookingState.PENDING_TALENT_DECISION]: { allowedActors: ['system'] },
    [BookingState.ACCEPTED]: { allowedActors: ['system'] },
    [BookingState.CANCELLED]: { allowedActors: ['customer', 'system'] },
  },
  [BookingState.PAYMENT_CAPTURED]: {
    [BookingState.PENDING_TALENT_DECISION]: { allowedActors: ['system'] },
  },
  [BookingState.PENDING_TALENT_DECISION]: {
    [BookingState.ACCEPTED]: { allowedActors: ['talent', 'manager'] },
    [BookingState.AWAITING_PAYMENT]: { allowedActors: ['talent', 'manager'] },
    [BookingState.REJECTED]: { allowedActors: ['talent', 'manager'] },
    [BookingState.EXPIRED]: { allowedActors: ['system'] },
    [BookingState.CANCELLED]: { allowedActors: ['customer'] },
  },
  [BookingState.ACCEPTED]: {
    [BookingState.IN_FULFILMENT]: { allowedActors: ['talent', 'manager'] },
    [BookingState.DELIVERED]: { allowedActors: ['talent', 'manager'] },
    [BookingState.COMPLETED]: { allowedActors: ['talent', 'manager'] },
    [BookingState.CANCELLED]: { allowedActors: ['customer', 'talent', 'manager', 'admin'] },
    [BookingState.DISPUTED]: { allowedActors: ['customer', 'talent', 'manager', 'admin'] },
  },
  [BookingState.IN_FULFILMENT]: {
    [BookingState.DELIVERED]: { allowedActors: ['talent', 'manager'] },
    [BookingState.COMPLETED]: { allowedActors: ['talent', 'manager'] },
    [BookingState.CANCELLED]: { allowedActors: ['customer', 'talent', 'manager', 'admin'] },
    [BookingState.DISPUTED]: { allowedActors: ['customer', 'talent', 'manager', 'admin'] },
  },
  [BookingState.REVISION_REQUESTED]: {
    [BookingState.DELIVERED]: { allowedActors: ['talent', 'manager'] },
    [BookingState.DISPUTED]: { allowedActors: ['customer', 'talent', 'manager', 'admin'] },
  },
  [BookingState.DELIVERED]: {
    [BookingState.INSPECTION]: { allowedActors: ['system', 'talent', 'manager'] },
    [BookingState.DISPUTED]: { allowedActors: ['customer', 'talent', 'manager', 'admin'] },
  },
  [BookingState.INSPECTION]: {
    [BookingState.COMPLETED]: { allowedActors: ['customer', 'admin', 'system'] },
    [BookingState.REVISION_REQUESTED]: { allowedActors: ['customer'] },
    [BookingState.DISPUTED]: { allowedActors: ['customer', 'talent', 'manager', 'admin'] },
  },
  [BookingState.DISPUTED]: {
    [BookingState.COMPLETED]: { allowedActors: ['admin'] },
    [BookingState.CANCELLED]: { allowedActors: ['admin'] },
    [BookingState.REFUNDED]: { allowedActors: ['admin'] },
    [BookingState.PARTIALLY_REFUNDED]: { allowedActors: ['admin'] },
  },
  [BookingState.COMPLETED]: {},
  [BookingState.CANCELLED]: {
    [BookingState.REFUNDED]: { allowedActors: ['system', 'admin'] },
    [BookingState.PARTIALLY_REFUNDED]: { allowedActors: ['system', 'admin'] },
  },
  [BookingState.REJECTED]: {
    [BookingState.REFUNDED]: { allowedActors: ['system', 'admin'] },
  },
  [BookingState.EXPIRED]: {
    [BookingState.REFUNDED]: { allowedActors: ['system', 'admin'] },
  },
  [BookingState.REFUNDED]: {},
  [BookingState.PARTIALLY_REFUNDED]: {},
};

export interface TransitionGuardContext {
  now?: Date;
  talentResponseDeadlineAt?: Date | null;
}

export function validateBookingTransition(input: {
  fromState: BookingState;
  toState: BookingState;
  actorRole: BookingActorRole;
  context?: TransitionGuardContext;
}): { nextDbStatus: DbBookingStatus } {
  const { fromState, toState, actorRole, context } = input;
  const allowedTargets = TRANSITION_GRAPH[fromState];
  const policy = allowedTargets?.[toState];

  if (!policy) {
    throw new ConflictError(
      `Invalid booking state transition from '${fromState}' to '${toState}'`,
      ErrorCodes.BOOKING_INVALID_TRANSITION,
    );
  }

  if (!policy.allowedActors.includes(actorRole)) {
    throw new ForbiddenError(
      `Actor role '${actorRole}' is not permitted to transition booking from '${fromState}' to '${toState}'`,
    );
  }

  const now = context?.now ?? new Date();
  const deadline = context?.talentResponseDeadlineAt ?? null;

  if (
    fromState === BookingState.PENDING_TALENT_DECISION &&
    (toState === BookingState.ACCEPTED || toState === BookingState.REJECTED) &&
    deadline !== null &&
    now.getTime() > deadline.getTime()
  ) {
    throw new BusinessRuleError(
      'Cannot respond to booking after the 24-hour talent response deadline',
      'BOOKING_EXPIRED',
    );
  }

  return { nextDbStatus: toDbBookingStatus(toState) };
}
