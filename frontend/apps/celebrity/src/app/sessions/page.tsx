'use client';

import React, { useMemo } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { CelebrityShell } from '@/components/CelebrityShell';
import { GlassCard } from '@cfm/ui/GlassCard';
import { BookingStatusBadge } from '@cfm/ui/BookingStatusTimeline';
import { useAuth } from '@cfm/api/AuthContext';
import { listMyBookings } from '@cfm/api/bookings';
import { listAccessibleTalentProfiles } from '@cfm/api/portal';
import { evaluateSessionWindow, getBookingScheduledAt } from '@cfm/api/sessionWindow';

export default function PortalSessionsPage() {
  const { isAuthenticated } = useAuth();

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

  const sessions = useMemo(() => {
    const profileIds = new Set(profiles.map((p) => p.id));
    const talentBookings =
      profileIds.size > 0
        ? bookings.filter((b) => profileIds.has(b.talentProfileId))
        : bookings;

    const acceptedPool = talentBookings.filter((b) =>
      ['accepted', 'in_progress', 'revision_requested'].includes(b.bookingStatus),
    );

    const activeNow = acceptedPool.filter(
      (b) =>
        evaluateSessionWindow({
          bookingStatus: b.bookingStatus,
          scheduledAt: getBookingScheduledAt(b),
          completedAt: b.completedAt,
        }).phase === 'unlocked',
    );

    const upcomingLocked = acceptedPool.filter(
      (b) =>
        evaluateSessionWindow({
          bookingStatus: b.bookingStatus,
          scheduledAt: getBookingScheduledAt(b),
          completedAt: b.completedAt,
        }).phase === 'locked',
    );

    return { activeNow, upcomingLocked };
  }, [bookings, profiles]);

  return (
    <CelebrityShell
      title="Live Consultation Sessions"
      subtitle="Strict 2-Hour Window Rule: Private Google Meet relays and frosted chat unlock exactly 2 hours before the patron's scheduled time."
    >
      {isLoading ? (
        <GlassCard className="p-space-xl text-center font-body-sm text-on-surface-variant">
          Scanning live consultation windows...
        </GlassCard>
      ) : (
        <div className="space-y-space-lg">
          {/* Active Now */}
          <GlassCard className="p-space-lg border border-primary/25 space-y-space-md">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-primary animate-pulse" />
                <h2 className="font-display text-xl font-bold text-on-surface">
                  Active Within 2-Hour Window ({sessions.activeNow.length})
                </h2>
              </div>
            </div>

            {sessions.activeNow.length === 0 ? (
              <p className="font-body-sm text-xs text-on-surface-variant py-4">
                No sessions are currently inside their 2-hour live relay window.
              </p>
            ) : (
              <div className="space-y-3">
                {sessions.activeNow.map((booking) => {
                  const win = evaluateSessionWindow({
                    bookingStatus: booking.bookingStatus,
                    scheduledAt: getBookingScheduledAt(booking),
                    completedAt: booking.completedAt,
                  });
                  return (
                    <div
                      key={booking.id}
                      className="p-space-md rounded-lg bg-primary-fixed/30 border border-primary/30 flex flex-wrap items-center justify-between gap-3"
                    >
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-xs font-bold text-primary">
                            {booking.bookingReference}
                          </span>
                          <BookingStatusBadge status={booking.bookingStatus} />
                        </div>
                        <p className="text-sm font-bold text-on-surface">
                          Scheduled: {win.scheduledAt.toLocaleString()}
                        </p>
                        <p className="text-xs text-on-surface-variant">{win.reason}</p>
                      </div>
                      <Link
                        href={`/sessions/${booking.id}`}
                        className="px-5 py-2.5 rounded-full bg-primary text-on-primary text-xs font-bold shadow-sm"
                      >
                        Enter Live Relay
                      </Link>
                    </div>
                  );
                })}
              </div>
            )}
          </GlassCard>

          {/* Upcoming (> 2 hours away) */}
          <GlassCard className="p-space-lg border border-outline-variant/25 space-y-space-md">
            <h2 className="font-display text-xl font-bold text-on-surface">
              Upcoming Accepted Sessions ({sessions.upcomingLocked.length})
            </h2>
            {sessions.upcomingLocked.length === 0 ? (
              <p className="font-body-sm text-xs text-on-surface-variant">
                No locked future sessions queued. Accept a booking request to schedule one.
              </p>
            ) : (
              <div className="space-y-3">
                {sessions.upcomingLocked.map((booking) => {
                  const win = evaluateSessionWindow({
                    bookingStatus: booking.bookingStatus,
                    scheduledAt: getBookingScheduledAt(booking),
                    completedAt: booking.completedAt,
                  });
                  return (
                    <div
                      key={booking.id}
                      className="p-space-md rounded-lg bg-surface-container-low/70 border border-outline-variant/25 flex flex-wrap items-center justify-between gap-3"
                    >
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-xs font-bold text-secondary">
                            {booking.bookingReference}
                          </span>
                          <span className="px-2.5 py-0.5 rounded-full bg-surface-container-high text-[10px] font-bold uppercase text-on-surface-variant">
                            Locked until T-2h
                          </span>
                        </div>
                        <p className="text-xs text-on-surface">
                          Scheduled: {win.scheduledAt.toLocaleString()}
                        </p>
                        <p className="text-xs text-on-surface-variant">{win.reason}</p>
                      </div>
                      <Link
                        href={`/sessions/${booking.id}`}
                        className="px-4 py-2 rounded-full bg-surface-container-high text-xs font-bold text-on-surface"
                      >
                        Inspect Lock Timer
                      </Link>
                    </div>
                  );
                })}
              </div>
            )}
          </GlassCard>
        </div>
      )}
    </CelebrityShell>
  );
}
