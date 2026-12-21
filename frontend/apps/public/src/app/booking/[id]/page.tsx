'use client';

import React, { useState } from 'react';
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
  getBookingById,
  initiatePayment,
  triggerMockPaymentCapturedWebhook,
} from '@cfm/api/bookings';
import { formatInr } from '@cfm/api/mockTalents';

function BookingDetailContent() {
  const params = useParams<{ id: string }>();
  const bookingId = params.id;
  const queryClient = useQueryClient();
  const [paying, setPaying] = useState(false);
  const [payError, setPayError] = useState<string | null>(null);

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
    } catch (err) {
      setPayError(err instanceof Error ? err.message : 'Mock payment failed');
    } finally {
      setPaying(false);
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
            </div>
            <h1 className="font-headline-lg text-headline-lg text-primary font-semibold tracking-tight">
              {booking.serviceCode.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())}
            </h1>
            <div className="flex flex-wrap items-center gap-x-space-md gap-y-1 text-on-surface-variant font-body-sm text-body-sm">
              <span>
                Booking ID: <code className="text-primary">{booking.id}</code>
              </span>
              {booking.paymentConfirmedAt && (
                <span>
                  • Payment Confirmed:{' '}
                  {new Date(booking.paymentConfirmedAt).toLocaleString('en-IN')}
                </span>
              )}
              {booking.talentResponseDeadlineAt && (
                <span>
                  • 24h SLA Deadline:{' '}
                  {new Date(booking.talentResponseDeadlineAt).toLocaleString('en-IN')}
                </span>
              )}
            </div>
          </div>

          <div className="flex flex-col items-start lg:items-end gap-2 bg-surface-container/60 p-space-md rounded-[0.75rem]">
            <span className="font-label-caps text-label-caps text-secondary font-bold uppercase tracking-wider">
              Escrow Settlement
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
        {/* Left: Escrow Breakdown */}
        <GlassCard
          surface="2"
          className="lg:col-span-5 rounded-[1rem] bg-surface-container-lowest/85 p-space-lg md:p-space-xl shadow-xl space-y-space-lg"
        >
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-headline-sm text-headline-sm text-primary font-bold">
                Mock Escrow Vault
              </h2>
              <span className="font-label-caps text-label-caps text-secondary font-bold uppercase">
                256-Bit Ledger Protection
              </span>
            </div>
            <span className="px-3 py-1 rounded-full bg-primary-fixed/50 text-primary font-label-caps text-label-caps font-bold">
              {booking.bookingStatus === 'pending_payment'
                ? 'Awaiting Payment'
                : booking.bookingStatus === 'awaiting_talent_response' && !booking.paymentConfirmedAt
                  ? 'Pending Star Approval'
                  : booking.paymentConfirmedAt
                    ? 'Captured'
                    : booking.bookingStatus.replace(/_/g, ' ')}
            </span>
          </div>

          <div className="space-y-3 font-body-sm text-body-sm">
            <div className="flex justify-between">
              <span className="text-on-surface-variant">Service Subtotal</span>
              <span className="font-semibold text-on-surface">
                {formatInr(Math.round(booking.subtotalAmountMinor / 100))} {booking.currency}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-on-surface-variant">Platform Fee</span>
              <span className="font-semibold text-on-surface">
                {formatInr(Math.round(booking.platformFeeMinor / 100))} {booking.currency}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-on-surface-variant">Statutory Tax</span>
              <span className="font-semibold text-on-surface">
                {formatInr(Math.round(booking.taxAmountMinor / 100))} {booking.currency}
              </span>
            </div>
            <div className="pt-3 border-t border-outline-variant/25 flex justify-between items-baseline">
              <span className="font-headline-sm text-headline-sm text-primary font-bold">
                Total Escrow
              </span>
              <span className="font-headline-md text-headline-md text-primary font-bold">
                {formatInr(Math.round(booking.totalAmountMinor / 100))} {booking.currency}
              </span>
            </div>
          </div>

          {payError && (
            <div className="p-space-sm rounded-[0.5rem] bg-error-container text-on-error-container font-body-sm text-body-sm">
              {payError}
            </div>
          )}

          {booking.bookingStatus === 'pending_payment' ? (
            <div className="space-y-2">
              {booking.talentRespondedAt && (
                <p className="text-xs font-semibold text-primary">
                  Celebrity accepted your request! Complete escrow payment to lock in the session.
                </p>
              )}
              <button
                type="button"
                disabled={paying}
                onClick={() => void handleCompleteMockPayment()}
                className="w-full py-3.5 px-6 rounded-full bg-primary hover:bg-primary-container text-white font-label-lg text-label-lg font-bold shadow-lg transition-all disabled:opacity-60"
              >
                {paying
                  ? 'Processing Mock Webhook...'
                  : 'Complete Mock Escrow Payment'}
              </button>
            </div>
          ) : booking.bookingStatus === 'awaiting_talent_response' && !booking.paymentConfirmedAt ? (
            <div className="p-space-sm rounded-[0.75rem] bg-secondary-fixed/50 text-on-secondary-fixed font-body-sm text-body-sm flex items-center gap-2">
              <span className="material-symbols-outlined text-secondary">schedule</span>
              <span>
                Request sent. Wait for celebrity acceptance before payment (24h decision window).
              </span>
            </div>
          ) : (
            <div className="p-space-sm rounded-[0.75rem] bg-primary-fixed/40 text-on-primary-fixed font-body-sm text-body-sm flex items-center gap-2">
              <span className="material-symbols-outlined text-primary">verified_user</span>
              <span>
                Escrow payment captured. Booking is currently in{' '}
                <strong>{booking.bookingStatus}</strong>.
              </span>
            </div>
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
