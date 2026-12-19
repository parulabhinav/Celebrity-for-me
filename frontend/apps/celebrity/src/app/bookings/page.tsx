'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CelebrityShell } from '@/components/CelebrityShell';
import { GlassCard } from '@cfm/ui/GlassCard';
import { BookingStatusBadge } from '@cfm/ui/BookingStatusTimeline';
import { useAuth } from '@cfm/api/AuthContext';
import { hasAdminRole } from '@cfm/api/ProtectedRoute';
import { listMyBookings, type BookingRecord } from '@cfm/api/bookings';
import {
  acceptTalentBooking,
  getOwnTalentAccount,
  listAccessibleTalentProfiles,
  rejectTalentBooking,
} from '@cfm/api/portal';
import { formatInr } from '@cfm/api/mockTalents';
import { formatDurationCompact, getBookingScheduledAt } from '@cfm/api/sessionWindow';

type PortalBookingTab = 'pending' | 'accepted' | 'in_progress' | 'delivered' | 'completed';

const TABS: Array<{ key: PortalBookingTab; label: string }> = [
  { key: 'pending', label: 'Pending (24h)' },
  { key: 'accepted', label: 'Accepted' },
  { key: 'in_progress', label: 'In Progress' },
  { key: 'delivered', label: 'Delivered' },
  { key: 'completed', label: 'Completed' },
];

export default function PortalBookingsPage() {
  const { user, isAuthenticated } = useAuth();
  const isOwner = Boolean(user?.roles.includes('talent'));
  const isAdmin = hasAdminRole(user?.roles);
  const queryClient = useQueryClient();

  const [activeTab, setActiveTab] = useState<PortalBookingTab>('pending');
  const [actionMsg, setActionMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null,
  );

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
  });

  const verificationStatus =
    account?.verificationStatus ??
    profiles[0]?.verificationStatus ??
    (isAdmin ? 'verified' : 'unverified');
  const isVerifiedForAccept = isAdmin || verificationStatus === 'verified';

  const talentBookings = useMemo(() => {
    const profileIds = new Set(profiles.map((p) => p.id));
    return profileIds.size > 0
      ? bookings.filter((b) => profileIds.has(b.talentProfileId))
      : bookings;
  }, [bookings, profiles]);

  const filtered = useMemo(() => {
    return talentBookings.filter((b) => {
      if (activeTab === 'pending') return b.bookingStatus === 'awaiting_talent_response';
      if (activeTab === 'accepted') return b.bookingStatus === 'accepted';
      if (activeTab === 'in_progress') {
        return ['in_progress', 'revision_requested'].includes(b.bookingStatus);
      }
      if (activeTab === 'delivered') {
        return ['delivered', 'under_inspection'].includes(b.bookingStatus);
      }
      return ['completed', 'rejected', 'cancelled', 'expired'].includes(b.bookingStatus);
    });
  }, [talentBookings, activeTab]);

  const acceptMutation = useMutation({
    mutationFn: (id: string) => acceptTalentBooking(id),
    onSuccess: (updated) => {
      setActionMsg({
        type: 'success',
        text: `Accepted booking ${updated.bookingReference}. Patron has been notified.`,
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
        text: `Declined booking ${updated.bookingReference}. Escrow refund initiated.`,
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

  const getDeadlineText = (booking: BookingRecord) => {
    if (!booking.talentResponseDeadlineAt) return '24h response SLA';
    const diff = new Date(booking.talentResponseDeadlineAt).getTime() - Date.now();
    if (diff <= 0) return 'SLA deadline elapsed';
    return `${formatDurationCompact(diff)} remaining`;
  };

  return (
    <CelebrityShell
      title="Talent Booking Queue"
      subtitle="Respond to pending patron requests within 24 hours, upload completed deliverables, and inspect timelines."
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

      {/* Tabs */}
      <div className="flex flex-wrap gap-2">
        {TABS.map((tab) => {
          const isActive = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => setActiveTab(tab.key)}
              className={`px-4 py-2 rounded-full text-xs font-bold transition-all ${
                isActive
                  ? 'bg-secondary text-on-secondary shadow-sm'
                  : 'glass-surface-1 text-on-surface-variant hover:text-on-surface'
              }`}
            >
              {tab.label}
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
            Switch tabs above to inspect pending, accepted, delivered, or settled mandates.
          </p>
        </GlassCard>
      ) : (
        <div className="space-y-space-md">
          {filtered.map((booking) => {
            const scheduled = getBookingScheduledAt(booking);
            const isPending = booking.bookingStatus === 'awaiting_talent_response';
            return (
              <GlassCard key={booking.id} className="p-space-lg border border-outline-variant/25">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-bold text-secondary">
                        {booking.bookingReference}
                      </span>
                      <BookingStatusBadge status={booking.bookingStatus} />
                      <span className="text-[11px] px-2.5 py-0.5 rounded-full bg-surface-container-low text-on-surface-variant font-medium">
                        Patron Profile: {booking.customerProfileId.slice(0, 8)}...
                      </span>
                    </div>
                    <h3 className="font-display text-lg font-bold text-on-surface capitalize">
                      {booking.serviceCode.replace(/_/g, ' ')}
                    </h3>
                    <div className="flex flex-wrap gap-x-5 gap-y-1 text-xs text-on-surface-variant">
                      <span>Scheduled Slot: {scheduled.toLocaleString()}</span>
                      {isPending && (
                        <span className="font-semibold text-secondary">
                          Response Window: {getDeadlineText(booking)}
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

                    {isPending && (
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
