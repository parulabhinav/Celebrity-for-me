'use client';

import React, { useMemo } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { CelebrityShell } from '@/components/CelebrityShell';
import { GlassCard } from '@cfm/ui/GlassCard';
import { BookingStatusBadge } from '@cfm/ui/BookingStatusTimeline';
import { useAuth } from '@cfm/api/AuthContext';
import { hasAdminRole } from '@cfm/api/ProtectedRoute';
import { apiClient } from '@cfm/api/apiClient';
import { listMyBookings, type BookingRecord } from '@cfm/api/bookings';
import {
  getOwnTalentAccount,
  listAccessibleTalentProfiles,
  listTalentManagers,
} from '@cfm/api/portal';
import { formatInr, type PublicTalentApiResponse } from '@cfm/api/mockTalents';
import { evaluateSessionWindow, getBookingScheduledAt } from '@cfm/api/sessionWindow';

function formatMinorInr(minor: number): string {
  return formatInr(Math.round(minor / 100));
}

const CANONICAL_SERVICE_LABELS: Array<{ code: string; label: string }> = [
  { code: 'personal_video_shoutout', label: 'Personal Video Shoutout' },
  { code: 'social_media_promotion', label: 'Social Media Promotion' },
  { code: 'brand_endorsement', label: 'Brand Endorsement' },
  { code: 'live_appearance_event', label: 'Live Appearance & Event' },
];

export default function PortalDashboardPage() {
  const { user, isAuthenticated } = useAuth();
  const isOwner = Boolean(user?.roles.includes('talent'));
  const isAdmin = hasAdminRole(user?.roles);

  const { data: account } = useQuery({
    queryKey: ['portal-account'],
    queryFn: getOwnTalentAccount,
    enabled: isAuthenticated && isOwner,
    retry: false,
  });

  const { data: profiles = [], isLoading: loadingProfiles } = useQuery({
    queryKey: ['portal-profiles'],
    queryFn: listAccessibleTalentProfiles,
    enabled: isAuthenticated,
    retry: false,
  });

  const primaryProfile = useMemo(
    () => profiles.find((p) => p.isPrimary) ?? profiles[0] ?? null,
    [profiles],
  );

  const { data: bookings = [], isLoading: loadingBookings } = useQuery({
    queryKey: ['portal-bookings'],
    queryFn: listMyBookings,
    enabled: isAuthenticated,
    retry: false,
  });

  const { data: managers = [] } = useQuery({
    queryKey: ['portal-managers'],
    queryFn: listTalentManagers,
    enabled: isAuthenticated && (isOwner || isAdmin),
    retry: false,
  });

  const { data: publicDetail } = useQuery({
    queryKey: ['portal-dashboard-public-detail', primaryProfile?.slug],
    queryFn: async () => {
      if (!primaryProfile?.slug) return null;
      try {
        const res = await apiClient.get<PublicTalentApiResponse>(
          `/api/v1/discovery/talents/${encodeURIComponent(primaryProfile.slug)}`,
          { skipAuth: true },
        );
        return res.data.profile;
      } catch {
        return null;
      }
    },
    enabled: Boolean(primaryProfile?.slug),
    retry: false,
  });

  const stats = useMemo(() => {
    const profileIds = new Set(profiles.map((p) => p.id));
    const matched =
      profileIds.size > 0
        ? bookings.filter((b) => profileIds.has(b.talentProfileId))
        : bookings;
    const talentBookings = matched.length > 0 ? matched : bookings;

    const pending = talentBookings.filter(
      (b) => b.bookingStatus === 'awaiting_talent_response',
    );
    const awaitingPayment = talentBookings.filter((b) => b.bookingStatus === 'pending_payment');
    const accepted = talentBookings.filter((b) => b.bookingStatus === 'accepted');
    const inProgress = talentBookings.filter((b) =>
      ['in_progress', 'revision_requested'].includes(b.bookingStatus),
    );
    const delivered = talentBookings.filter((b) =>
      ['delivered', 'under_inspection'].includes(b.bookingStatus),
    );
    const completed = talentBookings.filter((b) => b.bookingStatus === 'completed');

    const totalEarningsMinor = [...completed, ...delivered, ...inProgress, ...accepted].reduce(
      (sum, b) => sum + (b.subtotalAmountMinor ?? 0),
      0,
    );
    const payoutEligibleMinor = talentBookings
      .filter((b) => ['eligible', 'settled', 'released'].includes(b.payoutEligibilityStatus))
      .reduce((sum, b) => sum + (b.subtotalAmountMinor ?? 0), 0);

    const sessionCandidates = [...accepted, ...inProgress]
      .map((booking) => ({
        booking,
        windowEval: evaluateSessionWindow({
          bookingStatus: booking.bookingStatus,
          scheduledAt: getBookingScheduledAt(booking),
          completedAt: booking.completedAt,
        }),
      }))
      .sort((a, b) => a.windowEval.scheduledAt.getTime() - b.windowEval.scheduledAt.getTime());

    return {
      talentBookings,
      pending,
      awaitingPayment,
      accepted,
      inProgress,
      delivered,
      completed,
      totalEarningsMinor,
      payoutEligibleMinor,
      sessionCandidates,
      liveUnlockedCount: sessionCandidates.filter((s) => s.windowEval.phase === 'unlocked').length,
    };
  }, [bookings, profiles]);

  const verificationStatus =
    account?.verificationStatus ??
    primaryProfile?.verificationStatus ??
    (isAdmin ? 'admin_preview' : 'unverified');

  const configuredOfferingCodes = new Set(
    (publicDetail?.offerings ?? []).map((o) => o.serviceCode),
  );

  const completenessItems = [
    { label: 'Display Name & Headline', done: Boolean(primaryProfile?.displayName && primaryProfile?.headline) },
    { label: 'Concierge Biography', done: Boolean(primaryProfile?.bio && primaryProfile.bio.length >= 20) },
    {
      label: 'Social Links Attached',
      done: Boolean(primaryProfile?.socialLinks && Object.keys(primaryProfile.socialLinks).length > 0),
    },
    { label: 'KYC Approved', done: verificationStatus === 'verified' },
    { label: 'Service Offerings Live', done: configuredOfferingCodes.size > 0 },
  ];
  const completenessPercent = Math.round(
    (completenessItems.filter((i) => i.done).length / completenessItems.length) * 100,
  );

  return (
    <CelebrityShell
      title="Celebrity Studio Overview"
      subtitle={
        primaryProfile
          ? `${primaryProfile.displayName} (@${primaryProfile.slug}) • Complete overview of earnings, bookings across all 5 states, sessions, and offerings.`
          : 'Complete your profile and offerings to start receiving concierge mandates.'
      }
    >
      {/* Top Financial & KYC KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-space-md">
        <GlassCard className="p-space-md border border-outline-variant/25">
          <div className="flex items-center justify-between text-on-surface-variant mb-1.5">
            <span className="font-label-caps text-[10px] uppercase tracking-wider font-bold">
              KYC Verification
            </span>
            <span className="material-symbols-outlined text-primary text-[20px]">verified_user</span>
          </div>
          <span
            className={`inline-flex px-2.5 py-0.5 rounded-full text-xs font-bold uppercase ${
              verificationStatus === 'verified'
                ? 'bg-primary-fixed text-on-primary-fixed'
                : 'bg-secondary-fixed text-on-secondary-fixed'
            }`}
          >
            {verificationStatus.replace(/_/g, ' ')}
          </span>
          <p className="text-[11px] text-on-surface-variant mt-2">
            {verificationStatus === 'verified'
              ? 'Authorized for live patron bookings'
              : 'Pending admin verification'}
          </p>
        </GlassCard>

        <GlassCard className="p-space-md border border-outline-variant/25">
          <div className="flex items-center justify-between text-on-surface-variant mb-1.5">
            <span className="font-label-caps text-[10px] uppercase tracking-wider font-bold">
              Total Studio Earnings
            </span>
            <span className="material-symbols-outlined text-secondary text-[20px]">payments</span>
          </div>
          <p className="font-display text-2xl font-bold text-on-surface">
            {formatMinorInr(stats.totalEarningsMinor)}
          </p>
          <p className="text-[11px] text-on-surface-variant mt-1">
            Payout Eligible: <strong className="text-primary">{formatMinorInr(stats.payoutEligibleMinor)}</strong>
          </p>
        </GlassCard>

        <GlassCard className="p-space-md border border-outline-variant/25">
          <div className="flex items-center justify-between text-on-surface-variant mb-1.5">
            <span className="font-label-caps text-[10px] uppercase tracking-wider font-bold">
              Active Live Sessions
            </span>
            <span className="material-symbols-outlined text-primary text-[20px]">video_camera_front</span>
          </div>
          <p className="font-display text-2xl font-bold text-on-surface">
            {stats.liveUnlockedCount} Unlocked
          </p>
          <p className="text-[11px] text-on-surface-variant mt-1">
            {stats.sessionCandidates.length} accepted session{stats.sessionCandidates.length === 1 ? '' : 's'} total
          </p>
        </GlassCard>

        <GlassCard className="p-space-md border border-outline-variant/25">
          <div className="flex items-center justify-between text-on-surface-variant mb-1.5">
            <span className="font-label-caps text-[10px] uppercase tracking-wider font-bold">
              Profile Completeness
            </span>
            <span className="material-symbols-outlined text-secondary text-[20px]">task_alt</span>
          </div>
          <p className="font-display text-2xl font-bold text-on-surface">{completenessPercent}%</p>
          <p className="text-[11px] text-on-surface-variant mt-1">
            {managers.filter((m) => m.status === 'active').length} active delegated manager(s)
          </p>
        </GlassCard>
      </div>

      {/* 6-Status Booking Breakdown */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {[
          { label: 'Pending (24h)', count: stats.pending.length, href: '/bookings?tab=pending', highlight: stats.pending.length > 0 },
          { label: 'Awaiting Payment', count: stats.awaitingPayment.length, href: '/bookings?tab=awaiting_payment', highlight: false },
          { label: 'Accepted', count: stats.accepted.length, href: '/bookings?tab=accepted', highlight: false },
          { label: 'In Progress', count: stats.inProgress.length, href: '/bookings?tab=in_progress', highlight: false },
          { label: 'Delivered', count: stats.delivered.length, href: '/bookings?tab=delivered', highlight: false },
          { label: 'Completed', count: stats.completed.length, href: '/bookings?tab=completed', highlight: false },
        ].map((item) => (
          <Link key={item.label} href={item.href}>
            <GlassCard
              className={`p-4 border transition-all hover:shadow-md ${
                item.highlight
                  ? 'border-secondary bg-secondary-fixed/25'
                  : 'border-outline-variant/25'
              }`}
            >
              <p className="font-label-caps text-[10px] uppercase tracking-wider font-bold text-on-surface-variant">
                {item.label}
              </p>
              <p className="font-display text-2xl font-bold text-primary mt-1">
                {loadingBookings ? '—' : item.count}
              </p>
            </GlassCard>
          </Link>
        ))}
      </div>

      {/* Main Content Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-space-lg">
        {/* Left: Recent Bookings & Upcoming Sessions */}
        <div className="lg:col-span-8 space-y-space-lg">
          {/* Active & Upcoming Live Sessions */}
          <GlassCard className="p-space-lg border border-outline-variant/25 space-y-space-md">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-xl font-bold text-on-surface">
                  Active &amp; Upcoming Live Sessions (2-Hour Rule)
                </h2>
                <p className="font-body-sm text-xs text-on-surface-variant">
                  Sessions unlock automatically 2 hours prior to scheduled start time.
                </p>
              </div>
              <Link href="/sessions" className="text-xs font-bold text-secondary hover:underline">
                All Sessions →
              </Link>
            </div>

            {stats.sessionCandidates.length === 0 ? (
              <div className="p-4 rounded-lg bg-surface-container-low/60 border border-outline-variant/20 text-xs text-on-surface-variant">
                No accepted live sessions scheduled right now. Accepted bookings appear here with live countdowns.
              </div>
            ) : (
              <div className="space-y-2.5">
                {stats.sessionCandidates.slice(0, 4).map(({ booking, windowEval }) => (
                  <div
                    key={booking.id}
                    className="p-3.5 rounded-lg bg-surface-container-low/70 border border-outline-variant/25 flex flex-wrap items-center justify-between gap-3"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-bold text-secondary">
                          {booking.bookingReference}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                            windowEval.phase === 'unlocked'
                              ? 'bg-primary text-on-primary'
                              : 'bg-surface-container-high text-on-surface-variant'
                          }`}
                        >
                          {windowEval.phase === 'unlocked' ? 'Unlocked Now' : `Unlocks in ${windowEval.unlockCountdownText}`}
                        </span>
                      </div>
                      <p className="text-xs text-on-surface-variant">
                        Slot: {windowEval.scheduledAt.toLocaleString()}
                      </p>
                    </div>
                    <Link
                      href={`/sessions/${booking.id}`}
                      className="px-4 py-1.5 rounded-full bg-primary text-on-primary text-xs font-bold"
                    >
                      {windowEval.phase === 'unlocked' ? 'Enter Relay' : 'View Countdown'}
                    </Link>
                  </div>
                ))}
              </div>
            )}
          </GlassCard>

          {/* Recent Bookings with Quick Actions */}
          <GlassCard className="p-space-lg border border-outline-variant/25 space-y-space-md">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-xl font-bold text-on-surface">
                  Recent Patron Bookings
                </h2>
                <p className="font-body-sm text-xs text-on-surface-variant">
                  Inspect mandates, respond to pending requests, or upload deliverables.
                </p>
              </div>
              <Link href="/bookings" className="text-xs font-bold text-secondary hover:underline">
                Open Queue →
              </Link>
            </div>

            {loadingBookings || loadingProfiles ? (
              <p className="text-sm text-on-surface-variant py-4">Loading studio bookings...</p>
            ) : stats.talentBookings.length === 0 ? (
              <div className="p-space-lg rounded-lg bg-surface-container-low/60 border border-outline-variant/25 text-center space-y-3">
                <span className="material-symbols-outlined text-3xl text-secondary">inbox</span>
                <p className="font-display text-base font-bold text-on-surface">
                  No bookings received yet
                </p>
                <p className="font-body-sm text-xs text-on-surface-variant max-w-md mx-auto">
                  Complete your celebrity bio and configure at least one service rate card so patrons can submit bookings.
                </p>
                <div className="flex flex-wrap justify-center gap-2">
                  <Link
                    href="/profile"
                    className="px-4 py-2 rounded-full bg-primary text-on-primary text-xs font-bold"
                  >
                    Complete Profile
                  </Link>
                  <Link
                    href="/services"
                    className="px-4 py-2 rounded-full bg-secondary text-on-secondary text-xs font-bold"
                  >
                    Configure Offerings
                  </Link>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                {stats.talentBookings.slice(0, 6).map((booking: BookingRecord) => (
                  <div
                    key={booking.id}
                    className="p-space-md rounded-lg bg-surface-container-low/60 border border-outline-variant/25 flex flex-wrap items-center justify-between gap-3"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-bold text-secondary">
                          {booking.bookingReference}
                        </span>
                        <BookingStatusBadge status={booking.bookingStatus} />
                      </div>
                      <p className="text-sm font-semibold text-on-surface capitalize">
                        {booking.serviceCode.replace(/_/g, ' ')}
                      </p>
                      <p className="text-xs text-on-surface-variant">
                        Slot: {getBookingScheduledAt(booking).toLocaleString()}
                      </p>
                    </div>
                    <div className="flex items-center gap-3">
                      <div className="text-right">
                        <p className="font-display text-base font-bold text-on-surface">
                          {formatMinorInr(booking.totalAmountMinor)}
                        </p>
                        <p className="text-[11px] text-on-surface-variant">Escrow total</p>
                      </div>
                      <Link
                        href={`/bookings/${booking.id}`}
                        className="px-4 py-2 rounded-full bg-primary text-on-primary text-xs font-bold"
                      >
                        Manage
                      </Link>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </GlassCard>
        </div>

        {/* Right: Services Configured + Completeness + Quick Links */}
        <div className="lg:col-span-4 space-y-space-md">
          <GlassCard className="p-space-lg border border-outline-variant/25 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-bold text-on-surface">
                Offerings Configured (4 Services)
              </h2>
              <Link href="/services" className="text-xs font-bold text-secondary hover:underline">
                Edit
              </Link>
            </div>
            <div className="space-y-2">
              {CANONICAL_SERVICE_LABELS.map((svc) => {
                const active = configuredOfferingCodes.has(svc.code);
                return (
                  <div
                    key={svc.code}
                    className="p-2.5 rounded-lg bg-surface-container-low/70 border border-outline-variant/20 flex items-center justify-between text-xs"
                  >
                    <span className="font-semibold text-on-surface">{svc.label}</span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                        active
                          ? 'bg-primary-fixed text-on-primary-fixed'
                          : 'bg-surface-container-high text-on-surface-variant'
                      }`}
                    >
                      {active ? 'Active' : 'Setup'}
                    </span>
                  </div>
                );
              })}
            </div>
          </GlassCard>

          <GlassCard className="p-space-lg border border-outline-variant/25 space-y-3">
            <h2 className="font-display text-lg font-bold text-on-surface">
              Studio Readiness ({completenessPercent}%)
            </h2>
            <div className="space-y-2">
              {completenessItems.map((item) => (
                <div key={item.label} className="flex items-center justify-between text-xs">
                  <span className="text-on-surface-variant">{item.label}</span>
                  <span
                    className={`material-symbols-outlined text-[18px] ${
                      item.done ? 'text-primary' : 'text-on-surface-variant/40'
                    }`}
                  >
                    {item.done ? 'check_circle' : 'radio_button_unchecked'}
                  </span>
                </div>
              ))}
            </div>
          </GlassCard>

          <GlassCard className="p-space-lg border border-outline-variant/25 space-y-2">
            <h2 className="font-display text-lg font-bold text-on-surface mb-2">
              Quick Studio Links
            </h2>
            {[
              { href: '/profile', label: 'Edit Profile & Social Links', icon: 'badge' },
              { href: '/services', label: 'Configure 4 Service Tiers', icon: 'design_services' },
              { href: '/availability', label: 'Weekly Availability & Blackouts', icon: 'calendar_month' },
              { href: '/bookings', label: 'Patron Booking Queue', icon: 'inbox' },
              { href: '/managers', label: 'Add / Revoke Managers', icon: 'group_add' },
            ].map((q) => (
              <Link
                key={q.href}
                href={q.href}
                className="flex items-center justify-between p-2.5 rounded-lg bg-surface-container-low/70 hover:bg-secondary/10 border border-outline-variant/20 text-xs font-bold text-on-surface transition-colors"
              >
                <span className="flex items-center gap-2">
                  <span className="material-symbols-outlined text-[17px] text-secondary">{q.icon}</span>
                  <span>{q.label}</span>
                </span>
                <span className="material-symbols-outlined text-sm text-on-surface-variant">chevron_right</span>
              </Link>
            ))}
          </GlassCard>
        </div>
      </div>
    </CelebrityShell>
  );
}
