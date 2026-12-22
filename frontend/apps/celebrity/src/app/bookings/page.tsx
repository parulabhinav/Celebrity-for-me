'use client';

import React, { Suspense, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CelebrityShell } from '@/components/CelebrityShell';
import { GlassCard } from '@cfm/ui/GlassCard';
import { BookingStatusBadge } from '@cfm/ui/BookingStatusTimeline';
import { useAuth } from '@cfm/api/AuthContext';
import { hasAdminRole } from '@cfm/api/ProtectedRoute';
import { listMyBookings, type BookingRecord } from '@cfm/api/bookings';
import {
  acceptTalentBooking,
  completeTalentBooking,
  getOwnTalentAccount,
  listAccessibleTalentProfiles,
  rejectTalentBooking,
} from '@cfm/api/portal';
import { formatInr } from '@cfm/api/mockTalents';
import { getBookingScheduledAt } from '@cfm/api/sessionWindow';

type PortalBookingTab =
  | 'all'
  | 'pending'
  | 'awaiting_payment'
  | 'accepted'
  | 'in_progress'
  | 'delivered'
  | 'completed'
  | 'rejected_expired';

const TABS: Array<{ key: PortalBookingTab; label: string }> = [
  { key: 'pending', label: 'Pending (48h)' },
  { key: 'awaiting_payment', label: 'Awaiting Payment' },
  { key: 'accepted', label: 'Accepted' },
  { key: 'in_progress', label: 'In Progress' },
  { key: 'delivered', label: 'Delivered' },
  { key: 'completed', label: 'Completed' },
  { key: 'rejected_expired', label: 'Cancelled / Rejected / Expired' },
  { key: 'all', label: 'All Bookings' },
];

function classifyBooking(
  b: BookingRecord,
  nowMs: number,
): Exclude<PortalBookingTab, 'all'> {
  if (b.bookingStatus === 'awaiting_talent_response') {
    if (
      b.talentResponseDeadlineAt &&
      nowMs >= new Date(b.talentResponseDeadlineAt).getTime()
    ) {
      return 'rejected_expired';
    }
    return 'pending';
  }
  if (b.bookingStatus === 'pending_payment') return 'awaiting_payment';
  if (b.bookingStatus === 'accepted') return 'accepted';
  if (['in_progress', 'revision_requested'].includes(b.bookingStatus)) return 'in_progress';
  if (['delivered', 'under_inspection'].includes(b.bookingStatus)) return 'delivered';
  if (['rejected', 'expired', 'cancelled', 'partially_refunded'].includes(b.bookingStatus)) {
    return 'rejected_expired';
  }
  return 'completed';
}

function formatLiveCountdown(msRemaining: number): string {
  const totalSec = Math.max(0, Math.floor(msRemaining / 1000));
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  return `${String(hrs).padStart(2, '0')}h ${String(mins).padStart(2, '0')}m ${String(secs).padStart(2, '0')}s remaining`;
}

function PortalBookingsContent() {
  const { user, isAuthenticated } = useAuth();
  const searchParams = useSearchParams();
  const requestedTab = searchParams.get('tab') as PortalBookingTab | null;

  const isOwner = Boolean(user?.roles.includes('talent'));
  const isAdmin = hasAdminRole(user?.roles);
  const queryClient = useQueryClient();

  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  const [activeTab, setActiveTab] = useState<PortalBookingTab>(
    requestedTab && TABS.some((t) => t.key === requestedTab) ? requestedTab : 'pending',
  );
  const [actionMsg, setActionMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null,
  );

  useEffect(() => {
    if (requestedTab && TABS.some((t) => t.key === requestedTab)) {
      setActiveTab(requestedTab);
    }
  }, [requestedTab]);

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

  const { data: bookings = [], isLoading } = useQuery({
    queryKey: ['portal-bookings'],
    queryFn: listMyBookings,
    enabled: isAuthenticated,
    retry: false,
    refetchInterval: 30_000,
  });

  const verificationStatus =
    account?.verificationStatus ??
    profiles[0]?.verificationStatus ??
    (isAdmin ? 'verified' : 'unverified');
  const isVerifiedForAccept = isAdmin || verificationStatus === 'verified';

  const talentBookings = useMemo(() => {
    const profileIds = new Set(profiles.map((p) => p.id));
    if (profileIds.size === 0) return bookings;
    const matched = bookings.filter((b) => profileIds.has(b.talentProfileId));
    return matched.length > 0 ? matched : bookings;
  }, [bookings, profiles]);

  // Trigger a refresh if an awaiting_talent_response row crosses its deadline locally
  useEffect(() => {
    const hasNewlyElapsed = talentBookings.some(
      (b) =>
        b.bookingStatus === 'awaiting_talent_response' &&
        b.talentResponseDeadlineAt &&
        nowMs >= new Date(b.talentResponseDeadlineAt).getTime(),
    );
    if (hasNewlyElapsed) {
      void queryClient.invalidateQueries({ queryKey: ['portal-bookings'] });
    }
  }, [nowMs, talentBookings, queryClient]);

  const tabCounts = useMemo(() => {
    const counts: Record<PortalBookingTab, number> = {
      all: talentBookings.length,
      pending: 0,
      awaiting_payment: 0,
      accepted: 0,
      in_progress: 0,
      delivered: 0,
      completed: 0,
      rejected_expired: 0,
    };
    for (const b of talentBookings) {
      counts[classifyBooking(b, nowMs)] += 1;
    }
    return counts;
  }, [talentBookings, nowMs]);

  const filtered = useMemo(() => {
    if (activeTab === 'all') return talentBookings;
    return talentBookings.filter((b) => classifyBooking(b, nowMs) === activeTab);
  }, [talentBookings, activeTab, nowMs]);

  const acceptMutation = useMutation({
    mutationFn: (id: string) => acceptTalentBooking(id),
    onSuccess: (updated) => {
      setActionMsg({
        type: 'success',
        text:
          updated.bookingStatus === 'pending_payment'
            ? `Accepted booking ${updated.bookingReference}. Patron has been notified to complete escrow payment.`
            : `Accepted booking ${updated.bookingReference}. Patron has been notified.`,
      });
      queryClient.invalidateQueries({ queryKey: ['portal-bookings'] });
    },
    onError: (err: unknown) => {
      setActionMsg({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to accept booking.',
      });
    },
  });

  const rejectMutation = useMutation({
    mutationFn: (id: string) => rejectTalentBooking(id, 'Unavailable during requested slot'),
    onSuccess: (updated) => {
      setActionMsg({
        type: 'success',
        text: `Declined booking ${updated.bookingReference}.`,
      });
      queryClient.invalidateQueries({ queryKey: ['portal-bookings'] });
    },
    onError: (err: unknown) => {
      setActionMsg({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to decline booking.',
      });
    },
  });

  const completeMutation = useMutation({
    mutationFn: (id: string) => completeTalentBooking(id, 'Marked completed via Celebrity Portal'),
    onSuccess: (updated) => {
      setActionMsg({
        type: 'success',
        text: `Booking ${updated.bookingReference} marked completed. Net payout calculated (${updated.payoutEligibilityStatus}).`,
      });
      queryClient.invalidateQueries({ queryKey: ['portal-bookings'] });
    },
    onError: (err: unknown) => {
      setActionMsg({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to mark booking completed.',
      });
    },
  });

  const getDeadlineBadge = (booking: BookingRecord) => {
    if (!booking.talentResponseDeadlineAt) return 'Response window active';
    const diff = new Date(booking.talentResponseDeadlineAt).getTime() - nowMs;
    if (diff <= 0) return 'Deadline expired';
    return formatLiveCountdown(diff);
  };

  return (
    <CelebrityShell
      title="Talent Booking Queue"
      subtitle="Respond to pending patron requests before the 48h deadline expires, upload deliverables, and inspect booking timelines."
    >
      {actionMsg && (
        <div
          className={`p-space-md rounded-xl border text-sm font-medium ${
            actionMsg.type === 'success'
              ? 'bg-primary-fixed/80 border-primary/30 text-on-primary-fixed'
              : 'bg-error-container border-error/30 text-on-error-container'
          }`}
        >
          {actionMsg.text}
        </div>
      )}

      {/* Tabs with Live Counts */}
      <div className="flex flex-wrap gap-2">
        {TABS.map((tab) => {
          const isActive = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => setActiveTab(tab.key)}
              className={`px-4 py-2 rounded-full text-xs font-bold transition-all flex items-center gap-1.5 ${
                isActive
                  ? 'bg-secondary text-on-secondary shadow-sm'
                  : 'glass-surface-1 text-on-surface-variant hover:text-on-surface'
              }`}
            >
              <span>{tab.label}</span>
              <span
                className={`px-1.5 py-0.5 rounded-full text-[10px] ${
                  isActive ? 'bg-white/25 text-white' : 'bg-surface-container-high text-primary'
                }`}
              >
                {tabCounts[tab.key]}
              </span>
            </button>
          );
        })}
      </div>

      {isLoading ? (
        <GlassCard className="p-space-xl text-center font-body-sm text-on-surface-variant">
          Loading booking queue...
        </GlassCard>
      ) : filtered.length === 0 ? (
        <GlassCard className="p-space-xl text-center space-y-2">
          <span className="material-symbols-outlined text-4xl text-secondary">event_busy</span>
          <p className="font-display text-lg font-bold text-on-surface">
            No bookings in &ldquo;{TABS.find((t) => t.key === activeTab)?.label}&rdquo;
          </p>
          <p className="font-body-sm text-xs text-on-surface-variant">
            Switch tabs above or check &ldquo;All Bookings&rdquo; to inspect every booking across all statuses.
          </p>
        </GlassCard>
      ) : (
        <div className="space-y-space-md">
          {filtered.map((booking) => {
            const scheduled = getBookingScheduledAt(booking);
            const classified = classifyBooking(booking, nowMs);
            const isActionablePending =
              booking.bookingStatus === 'awaiting_talent_response' && classified === 'pending';

            return (
              <GlassCard key={booking.id} className="p-space-lg border border-outline-variant/25">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-bold text-secondary">
                        {booking.bookingReference}
                      </span>
                      <BookingStatusBadge
                        status={
                          booking.bookingStatus === 'awaiting_talent_response' &&
                          classified === 'rejected_expired'
                            ? 'expired'
                            : booking.bookingStatus
                        }
                      />
                      {booking.bookingStatus === 'pending_payment' && booking.talentRespondedAt && (
                        <span className="text-[10px] px-2.5 py-0.5 rounded-full bg-secondary-fixed text-on-secondary-fixed font-bold uppercase">
                          Accepted · Awaiting Patron Payment
                        </span>
                      )}
                      <span className="text-[11px] px-2.5 py-0.5 rounded-full bg-surface-container-low text-on-surface-variant font-medium">
                        Patron Profile: {booking.customerProfileId.slice(0, 8)}...
                      </span>
                    </div>
                    <h3 className="font-display text-lg font-bold text-on-surface capitalize">
                      {booking.serviceCode.replace(/_/g, ' ')}
                    </h3>
                    <div className="flex flex-wrap gap-x-5 gap-y-1 text-xs text-on-surface-variant">
                      <span>
                        Requested Slot:{' '}
                        {booking.requestedDate
                          ? `${booking.requestedDate} ${booking.requestedSlotStart ?? ''}`
                          : scheduled.toLocaleString()}
                      </span>
                      {booking.cancellationReason && (
                        <span className="font-semibold text-error">
                          Note: {booking.cancellationReason}
                        </span>
                      )}
                      {isActionablePending && (
                        <span className="font-bold text-secondary font-mono">
                          Countdown: {getDeadlineBadge(booking)}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-3">
                    <div className="text-left md:text-right mr-2">
                      <p className="font-display text-xl font-bold text-on-surface">
                        {formatInr(Math.round(booking.totalAmountMinor / 100))}
                      </p>
                      <p className="text-[11px] text-on-surface-variant">
                        Talent Subtotal: {formatInr(Math.round(booking.subtotalAmountMinor / 100))}
                      </p>
                    </div>

                    {isActionablePending && (
                      <>
                        <button
                          type="button"
                          disabled={!isVerifiedForAccept || acceptMutation.isPending}
                          title={
                            isVerifiedForAccept
                              ? 'Accept booking request'
                              : 'KYC must be approved by Admin before accepting bookings'
                          }
                          onClick={() => acceptMutation.mutate(booking.id)}
                          className="px-4 py-2 rounded-full bg-primary text-on-primary text-xs font-bold disabled:opacity-45 disabled:cursor-not-allowed"
                        >
                          Accept Booking
                        </button>
                        <button
                          type="button"
                          disabled={rejectMutation.isPending}
                          onClick={() => rejectMutation.mutate(booking.id)}
                          className="px-4 py-2 rounded-full bg-error-container text-on-error-container text-xs font-bold"
                        >
                          Reject
                        </button>
                      </>
                    )}

                    {['accepted', 'in_progress'].includes(booking.bookingStatus) && (
                      <button
                        type="button"
                        disabled={completeMutation.isPending}
                        onClick={() => completeMutation.mutate(booking.id)}
                        className="px-4 py-2 rounded-full bg-primary text-on-primary text-xs font-bold shadow-sm disabled:opacity-50"
                      >
                        {completeMutation.isPending ? 'Completing...' : 'Mark Completed'}
                      </button>
                    )}

                    <Link
                      href={`/bookings/${booking.id}`}
                      className="px-4 py-2 rounded-full bg-surface-container-high hover:bg-secondary hover:text-on-secondary text-xs font-bold transition-colors"
                    >
                      {['accepted', 'in_progress', 'revision_requested'].includes(
                        booking.bookingStatus,
                      )
                        ? 'Deliver / Details'
                        : 'View Timeline'}
                    </Link>
                  </div>
                </div>
              </GlassCard>
            );
          })}
        </div>
      )}
    </CelebrityShell>
  );
}

export default function PortalBookingsPage() {
  return (
    <Suspense
      fallback={
        <CelebrityShell title="Talent Booking Queue" subtitle="Loading bookings...">
          <GlassCard className="p-space-xl text-center">Loading...</GlassCard>
        </CelebrityShell>
      }
    >
      <PortalBookingsContent />
    </Suspense>
  );
}
