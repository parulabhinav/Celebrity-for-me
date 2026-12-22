'use client';

import React, { useMemo } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { CelebrityShell } from '@/components/CelebrityShell';
import { GlassCard } from '@cfm/ui/GlassCard';
import { BookingStatusBadge } from '@cfm/ui/BookingStatusTimeline';
import { useAuth } from '@cfm/api/AuthContext';
import { listMyBookings, type BookingRecord } from '@cfm/api/bookings';
import {
  getOwnTalentAccount,
  listAccessibleTalentProfiles,
  listPayoutBankAccounts,
} from '@cfm/api/portal';
import { formatInr } from '@cfm/api/mockTalents';

function getPayoutNumbers(b: BookingRecord) {
  const grossMinor = b.totalAmountMinor ?? 0;
  const commRate = b.commissionPercent ?? 10;
  const gstRate = b.gstPercentOnCommission ?? 18;
  const commissionMinor =
    b.platformFeeMinor > 0 ? b.platformFeeMinor : Math.round((grossMinor * commRate) / 100);
  const gstMinor =
    b.taxAmountMinor > 0 ? b.taxAmountMinor : Math.round((commissionMinor * gstRate) / 100);
  const netMinor =
    b.netPayoutMinor && b.netPayoutMinor > 0
      ? b.netPayoutMinor
      : Math.max(0, grossMinor - commissionMinor - gstMinor);
  return { grossMinor, commissionMinor, gstMinor, netMinor, commRate, gstRate };
}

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

  const { data: bankAccounts = [] } = useQuery({
    queryKey: ['portal-bank-accounts'],
    queryFn: listPayoutBankAccounts,
    enabled: isAuthenticated && isOwner,
    retry: false,
  });

  const hasVerifiedPrimaryBank = bankAccounts.some(
    (b) => b.isPrimary && b.verificationStatus === 'verified',
  );

  const summary = useMemo(() => {
    const profileIds = new Set(profiles.map((p) => p.id));
    const mine =
      profileIds.size > 0
        ? bookings.filter((b) => profileIds.has(b.talentProfileId))
        : bookings;

    const completedRows = mine.filter((b) => b.bookingStatus === 'completed');

    let completedGrossMinor = 0;
    let totalCommissionMinor = 0;
    let totalGstMinor = 0;
    let totalNetPayoutMinor = 0;
    let eligibleNetMinor = 0;

    for (const b of completedRows) {
      const nums = getPayoutNumbers(b);
      completedGrossMinor += nums.grossMinor;
      totalCommissionMinor += nums.commissionMinor;
      totalGstMinor += nums.gstMinor;
      totalNetPayoutMinor += nums.netMinor;
      if (['eligible', 'settled', 'released'].includes(b.payoutEligibilityStatus)) {
        eligibleNetMinor += nums.netMinor;
      }
    }

    const escrowHeldMinor = mine
      .filter((b) =>
        ['accepted', 'in_progress', 'delivered', 'under_inspection'].includes(
          b.bookingStatus,
        ),
      )
      .reduce((sum, b) => sum + b.totalAmountMinor, 0);

    return {
      mine,
      completedGrossMinor,
      totalCommissionMinor,
      totalGstMinor,
      totalNetPayoutMinor,
      eligibleNetMinor,
      escrowHeldMinor,
    };
  }, [bookings, profiles]);

  return (
    <CelebrityShell
      title="Earnings, Commission & Payout Eligibility"
      subtitle="Owner-only ledger breakdown showing Gross booking amount, Platform Commission, GST on Commission, and Net Celebrity Payout."
      ownerOnly
    >
      {!hasVerifiedPrimaryBank && (
        <div className="p-4 rounded-xl bg-error-container/70 border border-error/30 flex flex-wrap items-center justify-between gap-3 text-xs text-on-error-container">
          <div className="flex items-center gap-2 font-semibold">
            <span className="material-symbols-outlined">account_balance</span>
            <span>
              Payout blocked — add verified bank account. Add and verify your primary settlement bank details in Settings to unlock payouts.
            </span>
          </div>
          <Link
            href="/settings"
            className="px-4 py-2 rounded-full bg-primary text-on-primary font-bold shrink-0"
          >
            Add &amp; Verify Bank Account →
          </Link>
        </div>
      )}

      <div className="p-4 rounded-xl bg-secondary-container/40 border border-secondary/30 flex items-center gap-3 text-xs text-on-surface">
        <span className="material-symbols-outlined text-secondary">info</span>
        <span>
          <strong>Mock Payout Ledger:</strong> Payouts are calculated automatically upon completion (`Net = Gross - Commission - GST on Commission`). Real Razorpay bank transfers activate when production keys are connected.
        </span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-space-md">
        <GlassCard className="p-space-lg border border-outline-variant/25">
          <p className="font-label-caps text-[10px] uppercase tracking-wider font-bold text-on-surface-variant">
            Gross Completed Volume
          </p>
          <p className="font-display text-2xl font-bold text-on-surface mt-2">
            {formatInr(Math.round(summary.completedGrossMinor / 100))}
          </p>
          <p className="text-xs text-on-surface-variant mt-1">
            Escrow Held Active: {formatInr(Math.round(summary.escrowHeldMinor / 100))}
          </p>
        </GlassCard>

        <GlassCard className="p-space-lg border border-outline-variant/25">
          <p className="font-label-caps text-[10px] uppercase tracking-wider font-bold text-on-surface-variant">
            Commission Deducted
          </p>
          <p className="font-display text-2xl font-bold text-error mt-2">
            − {formatInr(Math.round(summary.totalCommissionMinor / 100))}
          </p>
          <p className="text-xs text-on-surface-variant mt-1">Platform service fee</p>
        </GlassCard>

        <GlassCard className="p-space-lg border border-outline-variant/25">
          <p className="font-label-caps text-[10px] uppercase tracking-wider font-bold text-on-surface-variant">
            GST on Commission
          </p>
          <p className="font-display text-2xl font-bold text-error mt-2">
            − {formatInr(Math.round(summary.totalGstMinor / 100))}
          </p>
          <p className="text-xs text-on-surface-variant mt-1">Statutory GST payable</p>
        </GlassCard>

        <GlassCard className="p-space-lg border border-primary/30 bg-primary-fixed/25">
          <p className="font-label-caps text-[10px] uppercase tracking-wider font-bold text-primary">
            Net Payout Eligible
          </p>
          <p className="font-display text-2xl font-bold text-primary mt-2">
            {formatInr(Math.round(summary.eligibleNetMinor / 100))}
          </p>
          <p className="text-xs text-on-surface-variant mt-1">
            Total Net: {formatInr(Math.round(summary.totalNetPayoutMinor / 100))} • Account:{' '}
            {account?.payoutAccountStatus ?? 'Active'}
          </p>
        </GlassCard>
      </div>

      <GlassCard className="p-space-lg border border-outline-variant/25 space-y-space-md">
        <h2 className="font-display text-xl font-bold text-on-surface">
          Booking Commission, GST &amp; Payout Eligibility Breakdown
        </h2>
        {isLoading ? (
          <p className="text-sm text-on-surface-variant">Loading payout ledger...</p>
        ) : summary.mine.length === 0 ? (
          <p className="text-xs text-on-surface-variant">No booking earnings records yet.</p>
        ) : (
          <div className="space-y-3">
            {summary.mine.map((booking) => {
              const { grossMinor, commissionMinor, gstMinor, netMinor, commRate, gstRate } =
                getPayoutNumbers(booking);
              const isCompleted = booking.bookingStatus === 'completed';

              return (
                <div
                  key={booking.id}
                  className="p-4 rounded-xl bg-surface-container-low/75 border border-outline-variant/25 flex flex-col md:flex-row md:items-center justify-between gap-3 text-xs"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono font-bold text-secondary">
                        {booking.bookingReference}
                      </span>
                      <BookingStatusBadge status={booking.bookingStatus} />
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                          booking.payoutEligibilityStatus === 'eligible'
                            ? 'bg-primary-fixed text-on-primary-fixed'
                            : booking.payoutEligibilityStatus === 'blocked_by_dispute'
                              ? 'bg-error-container text-on-error-container'
                              : 'bg-surface-container-high text-on-surface-variant'
                        }`}
                      >
                        Payout: {booking.payoutEligibilityStatus.replace(/_/g, ' ')}
                      </span>
                    </div>
                    <p className="text-on-surface-variant capitalize">
                      {booking.serviceCode.replace(/_/g, ' ')}
                      {booking.paymentStatus ? ` • Payment: ${booking.paymentStatus}` : ''}
                    </p>
                  </div>

                  {isCompleted ? (
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-left md:text-right">
                      <div>
                        <span className="block text-[10px] uppercase text-on-surface-variant">
                          Gross
                        </span>
                        <span className="font-bold text-on-surface">
                          {formatInr(Math.round(grossMinor / 100))}
                        </span>
                      </div>
                      <div>
                        <span className="block text-[10px] uppercase text-on-surface-variant">
                          Commission ({commRate}%)
                        </span>
                        <span className="font-bold text-error">
                          − {formatInr(Math.round(commissionMinor / 100))}
                        </span>
                      </div>
                      <div>
                        <span className="block text-[10px] uppercase text-on-surface-variant">
                          GST ({gstRate}%)
                        </span>
                        <span className="font-bold text-error">
                          − {formatInr(Math.round(gstMinor / 100))}
                        </span>
                      </div>
                      <div>
                        <span className="block text-[10px] uppercase text-primary font-bold">
                          Net Payout
                        </span>
                        <span className="font-display text-sm font-bold text-primary">
                          {formatInr(Math.round(netMinor / 100))}
                        </span>
                      </div>
                    </div>
                  ) : (
                    <div className="text-left md:text-right">
                      <span className="block text-[10px] uppercase text-on-surface-variant">
                        Booking Gross
                      </span>
                      <span className="font-display text-sm font-bold text-on-surface">
                        {formatInr(Math.round(grossMinor / 100))}
                      </span>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </GlassCard>
    </CelebrityShell>
  );
}
