'use client';

import React, { useMemo } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { ManagerShell } from '@/components/ManagerShell';
import { GlassCard } from '@cfm/ui/GlassCard';
import { BookingStatusBadge } from '@cfm/ui/BookingStatusTimeline';
import { useAuth } from '@cfm/api/AuthContext';
import { listMyBookings } from '@cfm/api/bookings';
import { listAccessibleTalentProfiles } from '@cfm/api/portal';
import { evaluateSessionWindow, getBookingScheduledAt } from '@cfm/api/sessionWindow';

export default function ManagerDashboardPage() {
  const { isAuthenticated } = useAuth();

  const { data: profiles = [], isLoading: loadingProfiles } = useQuery({
    queryKey: ['portal-profiles'],
    queryFn: listAccessibleTalentProfiles,
    enabled: isAuthenticated,
    retry: false,
  });

  const { data: bookings = [], isLoading: loadingBookings } = useQuery({
    queryKey: ['portal-bookings'],
    queryFn: listMyBookings,
    enabled: isAuthenticated,
    retry: false,
  });

  const scoped = useMemo(() => {
    const profileIds = new Set(profiles.map((p) => p.id));
    const list =
      profileIds.size > 0
        ? bookings.filter((b) => profileIds.has(b.talentProfileId))
        : bookings;

    const pending = list.filter((b) => b.bookingStatus === 'awaiting_talent_response');
    const accepted = list.filter((b) =>
      ['accepted', 'in_progress', 'revision_requested'].includes(b.bookingStatus),
    );
    const live = accepted.filter(
      (b) =>
        evaluateSessionWindow({
          bookingStatus: b.bookingStatus,
          scheduledAt: getBookingScheduledAt(b),
          completedAt: b.completedAt,
        }).phase === 'unlocked',
    );
    return { list, pending, accepted, live };
  }, [bookings, profiles]);

  return (
    <ManagerShell
      title="Talent Manager Workspace"
      subtitle="Scoped operational desk for your assigned celebrities. Payout banking and ownership controls are restricted to the celebrity owner."
    >
      {/* Manager KPIs (Zero financial payout exposure) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-space-md">
        <GlassCard className="p-space-md border border-outline-variant/25">
          <p className="font-label-caps text-[10px] uppercase font-bold text-on-surface-variant">
            Assigned Celebrities
          </p>
          <p className="font-display text-2xl font-bold text-primary mt-1">
            {loadingProfiles ? '—' : profiles.length}
          </p>
          <p className="text-[11px] text-on-surface-variant mt-1">Active talent mandates</p>
        </GlassCard>

        <GlassCard className="p-space-md border border-outline-variant/25">
          <p className="font-label-caps text-[10px] uppercase font-bold text-on-surface-variant">
            Pending Responses
          </p>
          <p className="font-display text-2xl font-bold text-secondary mt-1">
            {loadingBookings ? '—' : scoped.pending.length}
          </p>
          <p className="text-[11px] text-on-surface-variant mt-1">Awaiting 24h SLA decision</p>
        </GlassCard>

        <GlassCard className="p-space-md border border-outline-variant/25">
          <p className="font-label-caps text-[10px] uppercase font-bold text-on-surface-variant">
            Active Mandates
          </p>
          <p className="font-display text-2xl font-bold text-primary mt-1">
            {loadingBookings ? '—' : scoped.accepted.length}
          </p>
          <p className="text-[11px] text-on-surface-variant mt-1">In progress or scheduled</p>
        </GlassCard>

        <GlassCard className="p-space-md border border-outline-variant/25">
          <p className="font-label-caps text-[10px] uppercase font-bold text-on-surface-variant">
            Live Sessions (2h Window)
          </p>
          <p className="font-display text-2xl font-bold text-on-surface mt-1">
            {loadingBookings ? '—' : scoped.live.length}
          </p>
          <p className="text-[11px] text-on-surface-variant mt-1">Unlocked relay rooms</p>
        </GlassCard>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-space-lg">
        {/* Assigned Celebrities */}
        <div className="lg:col-span-5">
          <GlassCard className="p-space-lg border border-outline-variant/25 space-y-space-md">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-xl font-bold text-on-surface">
                Assigned Celebrities
              </h2>
              <Link
                href="/celebrities"
                className="text-xs font-bold text-secondary hover:underline"
              >
                View All →
              </Link>
            </div>
            {loadingProfiles ? (
              <p className="text-xs text-on-surface-variant">Loading assignments...</p>
            ) : profiles.length === 0 ? (
              <p className="text-xs text-on-surface-variant">
                No celebrity profiles are currently delegated to your account.
              </p>
            ) : (
              <div className="space-y-3">
                {profiles.map((p) => (
                  <div
                    key={p.id}
                    className="p-3.5 rounded-lg bg-surface-container-low/70 border border-outline-variant/25 flex items-center justify-between gap-3"
                  >
                    <div>
                      <p className="font-display text-base font-bold text-on-surface">
                        {p.displayName}
                      </p>
                      <p className="text-xs text-on-surface-variant line-clamp-1">
                        {p.headline || `@${p.slug}`}
                      </p>
                    </div>
                    <span className="px-2.5 py-0.5 rounded-full bg-primary-fixed text-on-primary-fixed text-[10px] font-bold uppercase">
                      {p.verificationStatus}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </GlassCard>
        </div>

        {/* Scoped Bookings */}
        <div className="lg:col-span-7">
          <GlassCard className="p-space-lg border border-outline-variant/25 space-y-space-md">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-xl font-bold text-on-surface">
                Scoped Celebrity Bookings
              </h2>
              <Link href="/bookings" className="text-xs font-bold text-secondary hover:underline">
                Manage Queue →
              </Link>
            </div>

            {loadingBookings ? (
              <p className="text-xs text-on-surface-variant">Loading bookings...</p>
            ) : scoped.list.length === 0 ? (
              <p className="text-xs text-on-surface-variant py-4">
                No bookings assigned to your celebrity scope yet.
              </p>
            ) : (
              <div className="space-y-2.5">
                {scoped.list.slice(0, 6).map((booking) => (
                  <div
                    key={booking.id}
                    className="p-3.5 rounded-lg bg-surface-container-low/60 border border-outline-variant/25 flex flex-wrap items-center justify-between gap-3"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-bold text-secondary">
                          {booking.bookingReference}
                        </span>
                        <BookingStatusBadge status={booking.bookingStatus} />
                      </div>
                      <p className="text-xs text-on-surface-variant mt-1 capitalize">
                        {booking.serviceCode.replace(/_/g, ' ')} •{' '}
                        {getBookingScheduledAt(booking).toLocaleString()}
                      </p>
                    </div>
                    <Link
                      href={`/bookings/${booking.id}`}
                      className="px-4 py-1.5 rounded-full bg-primary text-on-primary text-xs font-bold"
                    >
                      Inspect
                    </Link>
                  </div>
                ))}
              </div>
            )}
          </GlassCard>
        </div>
      </div>
    </ManagerShell>
  );
}
