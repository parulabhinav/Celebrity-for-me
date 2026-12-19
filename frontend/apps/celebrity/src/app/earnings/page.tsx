'use client';

import React, { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { CelebrityShell } from '@/components/CelebrityShell';
import { GlassCard } from '@cfm/ui/GlassCard';
import { BookingStatusBadge } from '@cfm/ui/BookingStatusTimeline';
import { useAuth } from '@cfm/api/AuthContext';
import { listMyBookings } from '@cfm/api/bookings';
import { getOwnTalentAccount, listAccessibleTalentProfiles } from '@cfm/api/portal';
import { formatInr } from '@cfm/api/mockTalents';

export default function PortalEarningsPage() {
  const { user, isAuthenticated } = useAuth();
  const isOwner = Boolean(user?.roles.includes('talent'));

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

  const summary = useMemo(() => {
    const profileIds = new Set(profiles.map((p) => p.id));
    const mine =
      profileIds.size > 0
        ? bookings.filter((b) => profileIds.has(b.talentProfileId))
        : bookings;

    const eligibleMinor = mine
      .filter((b) => ['eligible', 'settled', 'released'].includes(b.payoutEligibilityStatus))
      .reduce((sum, b) => sum + b.subtotalAmountMinor, 0);

    const escrowHeldMinor = mine
      .filter((b) =>
        ['awaiting_talent_response', 'accepted', 'in_progress', 'delivered'].includes(
          b.bookingStatus,
        ),
      )
      .reduce((sum, b) => sum + b.subtotalAmountMinor, 0);

    const completedMinor = mine
      .filter((b) => b.bookingStatus === 'completed')
      .reduce((sum, b) => sum + b.subtotalAmountMinor, 0);

    return { mine, eligibleMinor, escrowHeldMinor, completedMinor };
  }, [bookings, profiles]);

  return (
    <CelebrityShell
      title="Earnings & Payout Eligibility"
      subtitle="Owner-only read-only ledger summary. Automated Razorpay Route / X settlements will attach in the payment release phase."
      ownerOnly
    >
      <div className="p-4 rounded-xl bg-secondary-container/40 border border-secondary/30 flex items-center gap-3 text-xs text-on-surface">
        <span className="material-symbols-outlined text-secondary">info</span>
        <span>
          <strong>Read-Only Demo Ledger:</strong> Payout eligibility reflects completed bookings cleared by escrow inspection. Live Razorpay bank transfers are paused during pilot setup.
        </span>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-space-md">
        <GlassCard className="p-space-lg border border-outline-variant/25">
          <p className="font-label-caps text-[10px] uppercase tracking-wider font-bold text-on-surface-variant">
            Payout Eligible Balance
          </p>
          <p className="font-display text-3xl font-bold text-primary mt-2">
            {formatInr(Math.round(summary.eligibleMinor / 100))}
          </p>
          <p className="text-xs text-on-surface-variant mt-1">
            Cleared post-inspection
          </p>
        </GlassCard>

        <GlassCard className="p-space-lg border border-outline-variant/25">
          <p className="font-label-caps text-[10px] uppercase tracking-wider font-bold text-on-surface-variant">
            In Active Escrow
          </p>
          <p className="font-display text-3xl font-bold text-secondary mt-2">
            {formatInr(Math.round(summary.escrowHeldMinor / 100))}
          </p>
          <p className="text-xs text-on-surface-variant mt-1">
            Pending completion & inspection
          </p>
        </GlassCard>

        <GlassCard className="p-space-lg border border-outline-variant/25">
          <p className="font-label-caps text-[10px] uppercase tracking-wider font-bold text-on-surface-variant">
            Completed Net Talent Revenue
          </p>
          <p className="font-display text-3xl font-bold text-on-surface mt-2">
            {formatInr(Math.round(summary.completedMinor / 100))}
          </p>
          <p className="text-xs text-on-surface-variant mt-1">
            Payout Account Status: {account?.payoutAccountStatus ?? 'Active'}
          </p>
        </GlassCard>
      </div>

      <GlassCard className="p-space-lg border border-outline-variant/25 space-y-space-md">
        <h2 className="font-display text-xl font-bold text-on-surface">
          Booking Eligibility Breakdown
        </h2>
        {isLoading ? (
          <p className="text-sm text-on-surface-variant">Loading payout eligibility...</p>
        ) : summary.mine.length === 0 ? (
          <p className="text-xs text-on-surface-variant">No booking earnings records yet.</p>
        ) : (
          <div className="space-y-2.5">
            {summary.mine.map((booking) => (
              <div
                key={booking.id}
                className="p-3 rounded-lg bg-surface-container-low/70 border border-outline-variant/20 flex flex-wrap items-center justify-between gap-2 text-xs"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono font-bold text-secondary">
                    {booking.bookingReference}
                  </span>
                  <BookingStatusBadge status={booking.bookingStatus} />
                </div>
                <div className="flex items-center gap-4">
                  <span className="uppercase font-bold text-on-surface-variant">
                    Payout: {booking.payoutEligibilityStatus.replace(/_/g, ' ')}
                  </span>
                  <span className="font-display text-sm font-bold text-on-surface">
                    {formatInr(Math.round(booking.subtotalAmountMinor / 100))}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </GlassCard>
    </CelebrityShell>
  );
}
