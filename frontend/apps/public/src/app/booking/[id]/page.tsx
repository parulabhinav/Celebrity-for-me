'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ProtectedRoute } from '@cfm/api/ProtectedRoute';
import { GlassCard } from '@cfm/ui/GlassCard';
import {
  BookingStatusBadge,
  BookingStatusTimeline,
} from '@cfm/ui/BookingStatusTimeline';
import {
  cancelMyBooking,
  getBookingById,
  initiatePayment,
  triggerMockPaymentCapturedWebhook,
} from '@cfm/api/bookings';
import { formatInr } from '@cfm/api/mockTalents';

function formatCountdownClock(ms: number): string {
  const sec = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  return `${String(h).padStart(2, '0')}h ${String(m).padStart(2, '0')}m ${String(s).padStart(2, '0')}s`;
}

function BookingDetailContent() {
  const params = useParams<{ id: string }>();
  const bookingId = params.id;
  const queryClient = useQueryClient();
  const [paying, setPaying] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [payError, setPayError] = useState<string | null>(null);
  const [cancelMessage, setCancelMessage] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  const {
    data: booking,
    isLoading,
    isError,
    error,
    refetch,
  } = useQuery({
    queryKey: ['booking-detail', bookingId],
    queryFn: () => getBookingById(bookingId),
    enabled: Boolean(bookingId),
  });

  const handleCompleteMockPayment = async () => {
    if (!booking) return;
    setPayError(null);
    setPaying(true);
    try {
      const order = await initiatePayment(booking.id);
      await triggerMockPaymentCapturedWebhook({
        orderId: order.providerOrderId,
        amountMinor: order.amountMinor,
        currency: order.currency,
      });
      await refetch();
      await queryClient.invalidateQueries({ queryKey: ['my-bookings'] });
      await queryClient.invalidateQueries({ queryKey: ['public-talent-availability'] });
    } catch (err) {
      setPayError(err instanceof Error ? err.message : 'Mock payment failed');
    } finally {
      setPaying(false);
    }
  };

  const canCancelBooking = Boolean(
    booking &&
      ['awaiting_talent_response', 'pending_payment', 'awaiting_payment', 'accepted'].includes(
        booking.bookingStatus,
      ),
  );

  const handleCancelBooking = async () => {
    if (!booking) return;
    if (
      typeof window !== 'undefined' &&
      !window.confirm(
        `Cancel booking ${booking.bookingReference}? If you already paid, a refund will be initiated automatically.`,
      )
    ) {
      return;
    }
    setPayError(null);
    setCancelling(true);
    try {
      await cancelMyBooking(booking.id, 'Cancelled by customer');
      setCancelMessage(
        booking.paymentConfirmedAt
          ? 'Booking cancelled and refund initiated.'
          : 'Booking cancelled and slot released.',
      );
      await refetch();
      await queryClient.invalidateQueries({ queryKey: ['my-bookings'] });
      await queryClient.invalidateQueries({ queryKey: ['public-talent-availability'] });
    } catch (err) {
      setPayError(err instanceof Error ? err.message : 'Unable to cancel booking.');
    } finally {
      setCancelling(false);
    }
  };

  if (isLoading) {
    return (
      <div className="max-w-[1360px] mx-auto px-margin md:px-margin-tablet lg:px-margin-desktop py-space-2xl flex justify-center">
        <GlassCard surface="1" className="px-space-xl py-space-lg flex items-center gap-3">
          <span className="w-2.5 h-2.5 rounded-full bg-secondary animate-ping" />
          <span className="font-label-md text-label-md text-primary">
            Loading live booking status...
          </span>
        </GlassCard>
      </div>
    );
  }

  if (isError || !booking) {
    return (
      <div className="max-w-[1360px] mx-auto px-margin md:px-margin-tablet lg:px-margin-desktop py-space-2xl">
        <GlassCard surface="2" className="p-space-xl max-w-lg mx-auto text-center space-y-3">
          <span className="material-symbols-outlined text-4xl text-error">error_outline</span>
          <h2 className="font-headline-sm text-headline-sm text-primary font-bold">
            Booking Not Found
          </h2>
          <p className="font-body-md text-body-md text-on-surface-variant">
            {error instanceof Error ? error.message : 'Unable to retrieve booking details.'}
          </p>
          <Link
            href="/my-bookings"
            className="inline-flex px-6 py-2.5 rounded-full bg-primary text-on-primary font-label-md text-label-md font-bold"
          >
            Back to My Bookings
          </Link>
        </GlassCard>
      </div>
    );
  }

  const isAwaitingTalent = booking.bookingStatus === 'awaiting_talent_response';
  const isAwaitingPayment =
    booking.bookingStatus === 'pending_payment' || booking.bookingStatus === 'awaiting_payment';
  const isAccepted = booking.bookingStatus === 'accepted';
  const isCompleted = booking.bookingStatus === 'completed';

  const deadlineRemainingMs = booking.talentResponseDeadlineAt
    ? Math.max(0, new Date(booking.talentResponseDeadlineAt).getTime() - nowMs)
    : 0;

  const grossMinor = booking.totalAmountMinor;
  const commRate = booking.commissionPercent ?? 10;
  const gstRate = booking.gstPercentOnCommission ?? 18;
  const commissionMinor =
    booking.platformFeeMinor > 0
      ? booking.platformFeeMinor
      : Math.round((grossMinor * commRate) / 100);
  const gstMinor =
    booking.taxAmountMinor > 0
      ? booking.taxAmountMinor
      : Math.round((commissionMinor * gstRate) / 100);
  const netToCelebrityMinor =
    booking.netPayoutMinor && booking.netPayoutMinor > 0
      ? booking.netPayoutMinor
      : Math.max(0, grossMinor - commissionMinor - gstMinor);

  return (
    <div className="max-w-[1360px] mx-auto px-margin md:px-margin-tablet lg:px-margin-desktop py-space-xl space-y-space-xl">
      {/* Top Context & Reservation Header */}
      <GlassCard
        surface="1"
        specularRim
        className="rounded-[1rem] bg-surface-container-lowest/80 p-space-lg md:p-space-xl shadow-xl"
      >
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-space-lg">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-label-caps text-label-caps uppercase tracking-widest text-secondary font-bold">
                REF: {booking.bookingReference}
              </span>
              <BookingStatusBadge status={booking.bookingStatus} />
              {booking.paymentStatus && (
                <span className="px-2.5 py-0.5 rounded-full bg-surface-container text-on-surface-variant font-label-caps text-[10px] font-bold uppercase">
                  Payment: {booking.paymentStatus.replace(/_/g, ' ')}
                </span>
              )}
            </div>
            <h1 className="font-headline-lg text-headline-lg text-primary font-semibold tracking-tight">
              {booking.serviceCode.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())}
            </h1>
            <div className="flex flex-wrap items-center gap-x-space-md gap-y-1 text-on-surface-variant font-body-sm text-body-sm">
              <span>
                Booking ID: <code className="text-primary">{booking.id}</code>
              </span>
              {booking.requestedDate && (
                <span>
                  • Scheduled Slot: {booking.requestedDate}{' '}
                  {booking.requestedSlotStart ?? ''}
                </span>
              )}
              {booking.paymentConfirmedAt && (
                <span>
                  • Payment Confirmed:{' '}
                  {new Date(booking.paymentConfirmedAt).toLocaleString('en-IN')}
                </span>
              )}
            </div>
          </div>

          <div className="flex flex-col items-start lg:items-end gap-2 bg-surface-container/60 p-space-md rounded-[0.75rem]">
            <span className="font-label-caps text-label-caps text-secondary font-bold uppercase tracking-wider">
              {isAwaitingTalent ? 'Estimated Session Fee' : 'Escrow Settlement'}
            </span>
            <span className="font-headline-md text-headline-md text-primary font-bold">
              {formatInr(Math.round(booking.totalAmountMinor / 100))}{' '}
              <span className="font-label-caps text-label-caps text-on-surface-variant font-normal">
                {booking.currency}
              </span>
            </span>
            <div className="flex items-center gap-2 pt-1">
              <Link
                href={`/booking/${booking.id}/session`}
                className="px-4 py-2 rounded-full bg-primary text-on-primary font-label-md text-label-md font-bold"
              >
                Open Live Session
              </Link>
              <Link
                href="/my-bookings"
                className="px-4 py-2 rounded-full bg-surface-container-lowest text-on-surface font-label-md text-label-md font-semibold"
              >
                All Bookings
              </Link>
            </div>
          </div>
        </div>
      </GlassCard>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-space-lg items-start">
        {/* Left: Payment & Payout Ledger Card */}
        <GlassCard
          surface="2"
          className="lg:col-span-5 rounded-[1rem] bg-surface-container-lowest/85 p-space-lg md:p-space-xl shadow-xl space-y-space-lg"
        >
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-headline-sm text-headline-sm text-primary font-bold">
                {isCompleted ? 'Completion Payout Ledger' : 'Escrow & Payment Status'}
              </h2>
              <span className="font-label-caps text-label-caps text-secondary font-bold uppercase">
                256-Bit Ledger Protection
              </span>
            </div>
            <span className="px-3 py-1 rounded-full bg-primary-fixed/50 text-primary font-label-caps text-label-caps font-bold">
              {isAwaitingPayment
                ? 'Awaiting Payment'
                : isAwaitingTalent && !booking.paymentConfirmedAt
                  ? 'Waiting for Celebrity'
                  : booking.paymentConfirmedAt
                    ? 'Paid'
                    : booking.bookingStatus.replace(/_/g, ' ')}
            </span>
          </div>

          <div className="space-y-3 font-body-sm text-body-sm">
            <div className="flex justify-between">
              <span className="text-on-surface-variant">Gross Booking Amount</span>
              <span className="font-semibold text-on-surface">
                {formatInr(Math.round(grossMinor / 100))} {booking.currency}
              </span>
            </div>

            {isCompleted ? (
              <>
                <div className="flex justify-between">
                  <span className="text-on-surface-variant">
                    Platform Commission ({commRate}%)
                  </span>
                  <span className="font-semibold text-error">
                    − {formatInr(Math.round(commissionMinor / 100))} {booking.currency}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-on-surface-variant">
                    GST on Commission ({gstRate}%)
                  </span>
                  <span className="font-semibold text-error">
                    − {formatInr(Math.round(gstMinor / 100))} {booking.currency}
                  </span>
                </div>
                <div className="pt-3 border-t border-outline-variant/25 flex justify-between items-baseline">
                  <span className="font-headline-sm text-headline-sm text-primary font-bold">
                    Net to Celebrity
                  </span>
                  <span className="font-headline-md text-headline-md text-primary font-bold">
                    {formatInr(Math.round(netToCelebrityMinor / 100))} {booking.currency}
                  </span>
                </div>
              </>
            ) : (
              <div className="pt-3 border-t border-outline-variant/25 flex justify-between items-baseline">
                <span className="font-headline-sm text-headline-sm text-primary font-bold">
                  Total Payable
                </span>
                <span className="font-headline-md text-headline-md text-primary font-bold">
                  {formatInr(Math.round(grossMinor / 100))} {booking.currency}
                </span>
              </div>
            )}
          </div>

          {payError && (
            <div className="p-space-sm rounded-[0.5rem] bg-error-container text-on-error-container font-body-sm text-body-sm">
              {payError}
            </div>
          )}

          {cancelMessage && (
            <div className="p-space-sm rounded-[0.5rem] bg-primary-fixed/60 text-on-primary-fixed font-body-sm text-body-sm font-semibold">
              {cancelMessage}
            </div>
          )}

          {isAwaitingTalent && !booking.paymentConfirmedAt ? (
            <div className="p-space-md rounded-[0.75rem] bg-secondary-fixed/50 text-on-secondary-fixed font-body-sm text-body-sm space-y-1.5">
              <div className="flex items-center gap-2 font-bold">
                <span className="material-symbols-outlined text-secondary">schedule</span>
                <span>Waiting for celebrity response (48h)</span>
              </div>
              {booking.talentResponseDeadlineAt && (
                <p className="text-xs font-mono">
                  Time remaining: {formatCountdownClock(deadlineRemainingMs)}
                </p>
              )}
              <p className="text-xs opacity-90">
                No payment is charged yet. Pay Now unlocks automatically once the celebrity accepts.
              </p>
            </div>
          ) : isAwaitingPayment ? (
            <div className="space-y-3">
              <div className="p-space-sm rounded-[0.75rem] bg-primary-fixed/50 text-on-primary-fixed text-xs font-semibold">
                Celebrity accepted. Please complete payment to confirm.
              </div>
              <button
                type="button"
                disabled={paying}
                onClick={() => void handleCompleteMockPayment()}
                className="w-full py-3.5 px-6 rounded-full bg-primary hover:bg-primary-container text-white font-label-lg text-label-lg font-bold shadow-lg transition-all disabled:opacity-60"
              >
                {paying ? 'Processing Payment...' : 'Pay Now'}
              </button>
            </div>
          ) : isAccepted ? (
            <div className="p-space-sm rounded-[0.75rem] bg-primary-fixed/50 text-on-primary-fixed font-body-sm text-body-sm flex items-center gap-2 font-semibold">
              <span className="material-symbols-outlined text-primary">verified_user</span>
              <span>Paid — Booking confirmed</span>
            </div>
          ) : (
            <div className="p-space-sm rounded-[0.75rem] bg-surface-container text-on-surface font-body-sm text-body-sm flex items-center gap-2">
              <span className="material-symbols-outlined text-primary">verified_user</span>
              <span>
                Booking state: <strong>{booking.bookingStatus.replace(/_/g, ' ')}</strong>.
                {isCompleted && (
                  <>
                    {' '}
                    Payout status:{' '}
                    <strong>{booking.payoutEligibilityStatus.replace(/_/g, ' ')}</strong>.
                  </>
                )}
              </span>
            </div>
          )}

          {canCancelBooking && (
            <button
              type="button"
              disabled={cancelling || paying}
              onClick={() => void handleCancelBooking()}
              className="w-full py-2.5 px-5 rounded-full bg-error-container hover:bg-error hover:text-white text-on-error-container font-label-md text-xs font-bold transition-colors disabled:opacity-50"
            >
              {cancelling ? 'Cancelling Booking...' : 'Cancel Booking'}
            </button>
          )}
        </GlassCard>

        {/* Right: Live Lifecycle Timeline */}
        <GlassCard
          surface="2"
          className="lg:col-span-7 rounded-[1rem] bg-surface-container-lowest/85 p-space-lg md:p-space-xl shadow-xl space-y-space-lg"
        >
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-headline-sm text-headline-sm text-primary font-bold">
                Booking Lifecycle Tracker
              </h2>
              <p className="font-body-sm text-body-sm text-on-surface-variant">
                Live state transitions recorded in PostgreSQL booking_status_history
              </p>
            </div>
            <button
              type="button"
              onClick={() => void refetch()}
              className="px-3.5 py-1.5 rounded-full bg-surface-container text-primary font-label-caps text-label-caps font-bold uppercase"
            >
              Refresh State
            </button>
          </div>

          <BookingStatusTimeline history={booking.statusHistory ?? []} />
        </GlassCard>
      </div>
    </div>
  );
}

export default function BookingDetailPage() {
  return (
    <ProtectedRoute>
      <BookingDetailContent />
    </ProtectedRoute>
  );
}
