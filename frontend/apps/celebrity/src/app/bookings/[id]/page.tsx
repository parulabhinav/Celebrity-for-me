'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CelebrityShell } from '@/components/CelebrityShell';
import { GlassCard } from '@cfm/ui/GlassCard';
import {
  BookingStatusBadge,
  BookingStatusTimeline,
} from '@cfm/ui/BookingStatusTimeline';
import { useAuth } from '@cfm/api/AuthContext';
import { hasAdminRole } from '@cfm/api/ProtectedRoute';
import { getBookingById } from '@cfm/api/bookings';
import {
  acceptTalentBooking,
  completeTalentBooking,
  deliverTalentBooking,
  getOwnTalentAccount,
  listAccessibleTalentProfiles,
  rejectTalentBooking,
} from '@cfm/api/portal';
import { formatInr } from '@cfm/api/mockTalents';
import { evaluateSessionWindow, getBookingScheduledAt } from '@cfm/api/sessionWindow';

const DELIVERABLE_BY_SERVICE: Record<
  string,
  'video_shoutout' | 'social_post_evidence' | 'endorsement_asset' | 'event_attendance_confirmation'
> = {
  personal_video_shoutout: 'video_shoutout',
  social_media_promotion: 'social_post_evidence',
  brand_endorsement: 'endorsement_asset',
  live_appearance_event: 'event_attendance_confirmation',
};

export default function PortalBookingDetailPage() {
  const params = useParams<{ id: string }>();
  const bookingId = params?.id ?? '';
  const { user, isAuthenticated } = useAuth();
  const isOwner = Boolean(user?.roles.includes('talent'));
  const isAdmin = hasAdminRole(user?.roles);
  const queryClient = useQueryClient();

  const { data: booking, isLoading, isError } = useQuery({
    queryKey: ['portal-booking-detail', bookingId],
    queryFn: () => getBookingById(bookingId),
    enabled: Boolean(bookingId) && isAuthenticated,
    retry: false,
  });

  const { data: account } = useQuery({
    queryKey: ['portal-account'],
    queryFn: getOwnTalentAccount,
    enabled: isAuthenticated && isOwner,
    retry: false,
  });

  const { data: profiles = [] } = useQuery({
    queryKey: ['portal-profiles'],
    queryFn: listAccessibleTalentProfiles,
    enabled: isAuthenticated,
    retry: false,
  });

  const verificationStatus =
    account?.verificationStatus ??
    profiles[0]?.verificationStatus ??
    (isAdmin ? 'verified' : 'unverified');
  const isVerifiedForAccept = isAdmin || verificationStatus === 'verified';

  const [externalUrl, setExternalUrl] = useState('https://cdn.celebrityforme.dev/deliverables/sample-hd.mp4');
  const [notes, setNotes] = useState('Delivered personalized 1080p recording per patron directive.');
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const acceptMutation = useMutation({
    mutationFn: () => acceptTalentBooking(bookingId),
    onSuccess: () => {
      setFeedback({ type: 'success', text: 'Booking accepted. Live chamber schedule locked.' });
      queryClient.invalidateQueries({ queryKey: ['portal-booking-detail', bookingId] });
    },
    onError: (err: unknown) => {
      setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Accept failed' });
    },
  });

  const rejectMutation = useMutation({
    mutationFn: () => rejectTalentBooking(bookingId, 'Schedule conflict reported via Talent Portal'),
    onSuccess: () => {
      setFeedback({ type: 'success', text: 'Booking declined and refund triggered.' });
      queryClient.invalidateQueries({ queryKey: ['portal-booking-detail', bookingId] });
    },
    onError: (err: unknown) => {
      setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Reject failed' });
    },
  });

  const deliverMutation = useMutation({
    mutationFn: async () => {
      if (!booking) throw new Error('Booking missing');
      const deliverableType =
        DELIVERABLE_BY_SERVICE[booking.serviceCode] ?? 'video_shoutout';
      return deliverTalentBooking(booking.id, {
        deliverableType,
        externalUrl: externalUrl.trim() || undefined,
        notes: notes.trim() || undefined,
      });
    },
    onSuccess: () => {
      setFeedback({
        type: 'success',
        text: 'Deliverable submitted! Booking moved to inspection window before escrow settlement.',
      });
      queryClient.invalidateQueries({ queryKey: ['portal-booking-detail', bookingId] });
    },
    onError: (err: unknown) => {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to submit deliverable.',
      });
    },
  });

  const completeMutation = useMutation({
    mutationFn: () => completeTalentBooking(bookingId, 'Completed via Talent Booking Detail'),
    onSuccess: (updated) => {
      setFeedback({
        type: 'success',
        text: `Booking marked completed! Payout calculated and eligibility is ${updated.payoutEligibilityStatus}.`,
      });
      queryClient.invalidateQueries({ queryKey: ['portal-booking-detail', bookingId] });
      queryClient.invalidateQueries({ queryKey: ['portal-bookings'] });
    },
    onError: (err: unknown) => {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to complete booking.',
      });
    },
  });

  const canDeliver =
    booking &&
    ['accepted', 'in_progress', 'revision_requested'].includes(booking.bookingStatus);

  const sessionEval = booking
    ? evaluateSessionWindow({
        bookingStatus: booking.bookingStatus,
        scheduledAt: getBookingScheduledAt(booking),
        completedAt: booking.completedAt,
      })
    : null;

  return (
    <CelebrityShell
      title={booking ? `Mandate ${booking.bookingReference}` : 'Booking Detail'}
      subtitle="Inspect patron escrow details, status transitions, live relay window, and deliverable upload."
    >
      <div className="flex items-center justify-between">
        <Link
          href="/bookings"
          className="inline-flex items-center gap-1.5 text-xs font-bold text-secondary hover:underline"
        >
          <span className="material-symbols-outlined text-[16px]">arrow_back</span>
          <span>Back to Booking Queue</span>
        </Link>
      </div>

      {feedback && (
        <div
          className={`p-space-md rounded-xl border text-sm font-medium ${
            feedback.type === 'success'
              ? 'bg-primary-fixed/80 border-primary/30 text-on-primary-fixed'
              : 'bg-error-container border-error/30 text-on-error-container'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {isLoading ? (
        <GlassCard className="p-space-xl text-center font-body-sm text-on-surface-variant">
          Loading booking mandate...
        </GlassCard>
      ) : isError || !booking ? (
        <GlassCard className="p-space-xl text-center space-y-2">
          <p className="font-display text-lg font-bold text-error">Unable to load booking</p>
          <p className="font-body-sm text-xs text-on-surface-variant">
            Verify this booking belongs to your talent account or delegated manager scope.
          </p>
        </GlassCard>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-space-lg">
          <div className="lg:col-span-7 space-y-space-lg">
            {/* Summary */}
            <GlassCard className="p-space-lg border border-outline-variant/25 space-y-space-md">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="font-mono text-xs font-bold text-secondary">
                    {booking.bookingReference}
                  </span>
                  <h2 className="font-display text-2xl font-bold text-on-surface capitalize">
                    {booking.serviceCode.replace(/_/g, ' ')}
                  </h2>
                </div>
                <BookingStatusBadge status={booking.bookingStatus} />
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 pt-2 border-t border-outline-variant/20 text-xs">
                <div>
                  <p className="text-on-surface-variant">Subtotal (Talent Base)</p>
                  <p className="font-display text-base font-bold text-on-surface">
                    {formatInr(Math.round(booking.subtotalAmountMinor / 100))}
                  </p>
                </div>
                <div>
                  <p className="text-on-surface-variant">Total Escrow</p>
                  <p className="font-display text-base font-bold text-on-surface">
                    {formatInr(Math.round(booking.totalAmountMinor / 100))}
                  </p>
                </div>
                <div>
                  <p className="text-on-surface-variant">Inspection / Payout Status</p>
                  <p className="font-bold uppercase text-primary">
                    {booking.payoutEligibilityStatus.replace(/_/g, ' ')}
                  </p>
                </div>
              </div>

              {booking.bookingStatus === 'awaiting_talent_response' && (
                <div className="pt-3 flex flex-wrap gap-3 border-t border-outline-variant/20">
                  <button
                    type="button"
                    disabled={!isVerifiedForAccept || acceptMutation.isPending}
                    onClick={() => acceptMutation.mutate()}
                    className="px-5 py-2.5 rounded-full bg-primary text-on-primary text-xs font-bold disabled:opacity-45 disabled:cursor-not-allowed"
                  >
                    {acceptMutation.isPending ? 'Accepting...' : 'Accept Booking'}
                  </button>
                  <button
                    type="button"
                    disabled={rejectMutation.isPending}
                    onClick={() => rejectMutation.mutate()}
                    className="px-5 py-2.5 rounded-full bg-error-container text-on-error-container text-xs font-bold"
                  >
                    {rejectMutation.isPending ? 'Declining...' : 'Reject Booking'}
                  </button>
                </div>
              )}

              {['accepted', 'in_progress'].includes(booking.bookingStatus) && (
                <div className="pt-3 flex flex-wrap items-center justify-between gap-3 border-t border-outline-variant/20">
                  <span className="text-xs text-on-surface-variant">
                    Ready to close this engagement and calculate commission + GST payout?
                  </span>
                  <button
                    type="button"
                    disabled={completeMutation.isPending}
                    onClick={() => completeMutation.mutate()}
                    className="px-5 py-2.5 rounded-full bg-primary text-on-primary text-xs font-bold shadow-md disabled:opacity-50"
                  >
                    {completeMutation.isPending ? 'Completing & Calculating Payout...' : 'Mark Completed'}
                  </button>
                </div>
              )}

              {booking.bookingStatus === 'completed' && (
                <div className="p-3.5 rounded-lg bg-primary-fixed/40 border border-primary/20 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                  <div>
                    <p className="text-on-surface-variant">Gross Amount</p>
                    <p className="font-bold text-on-surface">
                      {formatInr(Math.round(booking.totalAmountMinor / 100))}
                    </p>
                  </div>
                  <div>
                    <p className="text-on-surface-variant">
                      Commission ({booking.commissionPercent ?? 10}%)
                    </p>
                    <p className="font-bold text-error">
                      − {formatInr(Math.round(booking.platformFeeMinor / 100))}
                    </p>
                  </div>
                  <div>
                    <p className="text-on-surface-variant">
                      GST ({booking.gstPercentOnCommission ?? 18}%)
                    </p>
                    <p className="font-bold text-error">
                      − {formatInr(Math.round(booking.taxAmountMinor / 100))}
                    </p>
                  </div>
                  <div>
                    <p className="text-on-surface-variant">Net Payout</p>
                    <p className="font-bold text-primary">
                      {formatInr(
                        Math.round(
                          ((booking.netPayoutMinor && booking.netPayoutMinor > 0
                            ? booking.netPayoutMinor
                            : booking.totalAmountMinor - booking.platformFeeMinor - booking.taxAmountMinor) /
                            100),
                        ),
                      )}
                    </p>
                  </div>
                </div>
              )}

              {sessionEval && (
                <div className="p-3.5 rounded-lg bg-surface-container-low/70 border border-outline-variant/25 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div>
                    <p className="font-bold text-on-surface">Live Chamber Access</p>
                    <p className="text-on-surface-variant">{sessionEval.reason}</p>
                  </div>
                  <Link
                    href={`/sessions/${booking.id}`}
                    className="px-3.5 py-2 rounded-full bg-secondary text-on-secondary font-bold"
                  >
                    Open Session Room
                  </Link>
                </div>
              )}
            </GlassCard>

            {/* Deliverables Upload */}
            <GlassCard className="p-space-lg border border-outline-variant/25 space-y-space-md">
              <h3 className="font-display text-xl font-bold text-on-surface">
                Deliverables & Inspection Submission
              </h3>
              {canDeliver ? (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    setFeedback(null);
                    deliverMutation.mutate();
                  }}
                  className="space-y-3"
                >
                  <div>
                    <label className="block text-[11px] font-bold uppercase text-on-surface-variant mb-1">
                      Deliverable Asset URL (Video / Post Proof / Confirmation)
                    </label>
                    <input
                      type="url"
                      required
                      value={externalUrl}
                      onChange={(e) => setExternalUrl(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg bg-surface-container-low border border-outline-variant/40 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold uppercase text-on-surface-variant mb-1">
                      Delivery Concierge Note
                    </label>
                    <textarea
                      rows={3}
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg bg-surface-container-low border border-outline-variant/40 text-xs"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={deliverMutation.isPending}
                    className="px-5 py-2.5 rounded-full bg-secondary text-on-secondary text-xs font-bold"
                  >
                    {deliverMutation.isPending ? 'Submitting Deliverable...' : 'Submit Deliverable'}
                  </button>
                </form>
              ) : (
                <p className="font-body-sm text-xs text-on-surface-variant">
                  Current state is <strong>{booking.bookingStatus.replace(/_/g, ' ')}</strong>. Deliverables upload unlocks once the mandate is accepted and active, and enters Trust & Safety / Patron inspection upon delivery.
                </p>
              )}
            </GlassCard>
          </div>

          <div className="lg:col-span-5">
            <GlassCard className="p-space-lg border border-outline-variant/25 space-y-space-md">
              <h3 className="font-display text-xl font-bold text-on-surface">
                State Transition Audit Timeline
              </h3>
              <BookingStatusTimeline history={booking.statusHistory ?? []} />
            </GlassCard>
          </div>
        </div>
      )}
    </CelebrityShell>
  );
}
