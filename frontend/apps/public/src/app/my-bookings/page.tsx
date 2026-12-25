'use client';

import React, { Suspense, useMemo, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ProtectedRoute } from '@cfm/api/ProtectedRoute';
import { GlassCard } from '@cfm/ui/GlassCard';
import {
  BookingStatusBadge,
  BookingStatusTimeline,
} from '@cfm/ui/BookingStatusTimeline';
import {
  cancelMyBooking,
  getBookingById,
  listDiscoveryTalents,
  listMyBookings,
  listMyQuotes,
  type BookingRecord,
  type QuoteRecord,
} from '@cfm/api/bookings';
import { evaluateSessionWindow, getBookingScheduledAt } from '@cfm/api/sessionWindow';
import { CANONICAL_SERVICE_ORDER, formatInr } from '@cfm/api/mockTalents';

type BookingTab = 'all' | 'pending' | 'active' | 'completed';

const PENDING_STATUSES = ['pending_payment', 'awaiting_talent_response'];
const ACTIVE_STATUSES = [
  'accepted',
  'in_progress',
  'delivered',
  'under_inspection',
  'revision_requested',
];

function classifyBookingTab(status: string): Exclude<BookingTab, 'all'> {
  if (PENDING_STATUSES.includes(status)) return 'pending';
  if (ACTIVE_STATUSES.includes(status)) return 'active';
  return 'completed';
}

function BookingHistoryCard({
  booking,
  talentName,
}: {
  booking: BookingRecord;
  talentName: string;
}) {
  const [expanded, setExpanded] = useState(false);
  const queryClient = useQueryClient();

  const cancelMutation = useMutation({
    mutationFn: () => cancelMyBooking(booking.id, 'Cancelled by customer'),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['my-bookings'] });
      void queryClient.invalidateQueries({ queryKey: ['booking-detail', booking.id] });
      void queryClient.invalidateQueries({ queryKey: ['public-talent-availability'] });
    },
  });

  const canCancel = [
    'awaiting_talent_response',
    'pending_payment',
    'awaiting_payment',
    'accepted',
  ].includes(booking.bookingStatus);

  const { data: detail, isLoading } = useQuery({
    queryKey: ['booking-detail', booking.id],
    queryFn: () => getBookingById(booking.id),
    enabled: expanded,
  });

  const sessionEval = evaluateSessionWindow({
    bookingStatus: booking.bookingStatus,
    scheduledAt: getBookingScheduledAt(booking),
    completedAt: booking.completedAt,
  });

  return (
    <GlassCard
      surface="1"
      specularRim
      className="rounded-[1rem] bg-surface-container-lowest/85 p-space-lg shadow-lg space-y-space-md"
    >
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-space-md">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-label-caps text-label-caps uppercase tracking-widest text-secondary font-bold">
              {booking.bookingReference}
            </span>
            <BookingStatusBadge status={booking.bookingStatus} />
            <span
              className={`px-2.5 py-0.5 rounded-full font-label-caps text-[10px] uppercase font-bold ${
                sessionEval.phase === 'unlocked'
                  ? 'bg-primary-fixed text-on-primary-fixed-variant'
                  : sessionEval.phase === 'completed'
                    ? 'bg-surface-container-high text-on-surface-variant'
                    : 'bg-secondary-fixed/60 text-on-secondary-fixed'
              }`}
            >
              {sessionEval.phase === 'unlocked'
                ? 'Live Chat Unlocked'
                : sessionEval.phase === 'completed'
                  ? 'Session Completed'
                  : 'Unlocks 2h Before Slot'}
            </span>
          </div>
          <h2 className="font-headline-sm text-headline-sm text-primary font-bold">
            {talentName} •{' '}
            <span className="font-body-lg text-body-lg font-normal text-on-surface-variant">
              {booking.serviceCode.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())}
            </span>
          </h2>
          <p className="font-body-sm text-body-sm text-on-surface-variant">
            Created{' '}
            {new Date(booking.createdAt).toLocaleString('en-IN', {
              dateStyle: 'medium',
              timeStyle: 'short',
            })}
            {booking.talentResponseDeadlineAt && (
              <>
                {' '}
                • Scheduled / SLA Window:{' '}
                <strong className="text-on-surface">
                  {new Date(booking.talentResponseDeadlineAt).toLocaleString('en-IN', {
                    dateStyle: 'medium',
                    timeStyle: 'short',
                  })}
                </strong>
              </>
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-space-sm">
          <div className="px-4 py-2 rounded-[0.75rem] bg-surface-container-low text-right">
            <span className="font-label-caps text-[10px] text-secondary uppercase font-bold block">
              Escrow Total
            </span>
            <span className="font-headline-sm text-headline-sm text-primary font-bold">
              {formatInr(Math.round(booking.totalAmountMinor / 100))} {booking.currency}
            </span>
          </div>

          <Link
            href={`/booking/${booking.id}`}
            className="px-4 py-2.5 rounded-full bg-primary text-on-primary hover:bg-primary-container font-label-md text-label-md font-bold transition-colors"
          >
            Status &amp; Escrow
          </Link>

          <Link
            href={`/booking/${booking.id}/session`}
            className="px-4 py-2.5 rounded-full bg-surface-container hover:bg-surface-container-high text-on-surface font-label-md text-label-md font-semibold transition-colors"
          >
            Session Room
          </Link>

          {canCancel && (
            <button
              type="button"
              disabled={cancelMutation.isPending}
              onClick={() => {
                if (
                  typeof window !== 'undefined' &&
                  !window.confirm(`Cancel booking ${booking.bookingReference}?`)
                ) {
                  return;
                }
                cancelMutation.mutate();
              }}
              className="px-4 py-2.5 rounded-full bg-error-container text-on-error-container hover:bg-error hover:text-white font-label-md text-label-md font-bold transition-colors disabled:opacity-50"
            >
              {cancelMutation.isPending ? 'Cancelling...' : 'Cancel Booking'}
            </button>
          )}

          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            className="px-4 py-2.5 rounded-full bg-surface-container-lowest border border-outline-variant/40 text-primary font-label-caps text-label-caps font-bold uppercase flex items-center gap-1"
          >
            <span>{expanded ? 'Hide Timeline' : 'State History'}</span>
            <span className="material-symbols-outlined text-base">
              {expanded ? 'expand_less' : 'expand_more'}
            </span>
          </button>
        </div>
      </div>

      {expanded && (
        <div className="pt-space-md border-t border-outline-variant/20">
          {isLoading ? (
            <p className="font-body-sm text-body-sm text-on-surface-variant">
              Loading status transition ledger...
            </p>
          ) : (
            <BookingStatusTimeline history={detail?.statusHistory ?? []} />
          )}
        </div>
      )}
    </GlassCard>
  );
}

function MyBookingsContent() {
  const searchParams = useSearchParams();
  const initialTabParam = searchParams.get('tab');
  const validTabs: BookingTab[] = ['all', 'pending', 'active', 'completed'];
  const initialTab: BookingTab = validTabs.includes(initialTabParam as BookingTab)
    ? (initialTabParam as BookingTab)
    : 'all';

  const [activeTab, setActiveTab] = useState<BookingTab>(initialTab);

  const { data: bookings, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['my-bookings'],
    queryFn: listMyBookings,
  });

  const { data: quotes } = useQuery({
    queryKey: ['my-quotes'],
    queryFn: listMyQuotes,
    retry: false,
  });

  const { data: talentsData } = useQuery({
    queryKey: ['discovery-talents-lookup'],
    queryFn: () => listDiscoveryTalents({ limit: 50 }),
    staleTime: 60_000,
  });

  const talentNameMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const t of talentsData?.data ?? []) {
      map.set(t.id, t.displayName);
    }
    return map;
  }, [talentsData]);

  const counts = useMemo(() => {
    const all = bookings ?? [];
    return {
      all: all.length,
      pending: all.filter((b) => classifyBookingTab(b.bookingStatus) === 'pending').length,
      active: all.filter((b) => classifyBookingTab(b.bookingStatus) === 'active').length,
      completed: all.filter((b) => classifyBookingTab(b.bookingStatus) === 'completed').length,
    };
  }, [bookings]);

  const filteredBookings = useMemo(() => {
    const all = bookings ?? [];
    if (activeTab === 'all') return all;
    return all.filter((b) => classifyBookingTab(b.bookingStatus) === activeTab);
  }, [bookings, activeTab]);

  const tabs: Array<{ key: BookingTab; label: string; count: number }> = [
    { key: 'all', label: 'All', count: counts.all },
    { key: 'pending', label: 'Pending', count: counts.pending },
    { key: 'active', label: 'Active', count: counts.active },
    { key: 'completed', label: 'Completed', count: counts.completed },
  ];

  return (
    <div className="max-w-[1360px] mx-auto px-margin md:px-margin-tablet lg:px-margin-desktop py-space-xl space-y-space-lg">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-space-sm">
        <div>
          <span className="font-label-caps text-label-caps uppercase tracking-widest text-secondary font-bold">
            Imperial Patron Ledger
          </span>
          <h1 className="font-headline-lg text-headline-lg text-primary font-bold">
            My Bookings
          </h1>
          <p className="font-body-md text-body-md text-on-surface-variant">
            Track pending escrow holds, active accepted slots, and completed sessions.
          </p>
        </div>

        <Link
          href="/discover"
          className="px-6 py-3 rounded-full bg-primary text-on-primary hover:bg-primary-container font-label-md text-label-md font-bold shadow-md transition-all self-start md:self-auto flex items-center gap-2"
        >
          <span className="material-symbols-outlined text-base text-secondary-fixed">add</span>
          <span>Discover Stars</span>
        </Link>
      </div>

      {/* Filter Tabs */}
      <div className="flex flex-wrap items-center gap-2">
        {tabs.map((tab) => (
          <button
            key={tab.key}
            type="button"
            onClick={() => setActiveTab(tab.key)}
            className={`px-4 py-2 rounded-full font-label-md text-label-md transition-all flex items-center gap-2 ${
              activeTab === tab.key
                ? 'bg-primary text-on-primary font-bold shadow-sm'
                : 'bg-surface-container-lowest/80 text-on-surface-variant hover:bg-surface-container'
            }`}
          >
            <span>{tab.label}</span>
            <span
              className={`px-2 py-0.5 rounded-full font-label-caps text-[10px] font-bold ${
                activeTab === tab.key
                  ? 'bg-white/20 text-white'
                  : 'bg-surface-container-high text-on-surface'
              }`}
            >
              {tab.count}
            </span>
          </button>
        ))}
      </div>

      {isLoading ? (
        <GlassCard surface="1" className="p-space-xl rounded-[1rem] text-center">
          <span className="font-label-md text-label-md text-primary">
            Fetching your bookings from PostgreSQL...
          </span>
        </GlassCard>
      ) : isError ? (
        <GlassCard surface="2" className="p-space-xl rounded-[1rem] text-center space-y-3">
          <p className="font-body-md text-body-md text-error">
            {error instanceof Error ? error.message : 'Unable to load bookings.'}
          </p>
          <button
            type="button"
            onClick={() => void refetch()}
            className="px-5 py-2 rounded-full bg-primary text-on-primary font-label-md text-label-md font-bold"
          >
            Retry
          </button>
        </GlassCard>
      ) : (bookings?.length ?? 0) === 0 ? (
        <GlassCard surface="1" className="p-space-2xl rounded-[1rem] text-center space-y-4">
          <div className="w-16 h-16 rounded-full bg-secondary-fixed/50 text-secondary flex items-center justify-center mx-auto">
            <span className="material-symbols-outlined text-3xl">event_note</span>
          </div>
          <h2 className="font-headline-sm text-headline-sm text-primary font-bold">
            You haven&apos;t booked any celebrities yet
          </h2>
          <p className="font-body-md text-body-md text-on-surface-variant max-w-md mx-auto">
            No bookings yet. Discover a star to get started with an escrow-protected 10-minute
            celebrity interaction.
          </p>
          <Link
            href="/discover"
            className="inline-flex items-center gap-2 px-7 py-3 rounded-full bg-primary text-on-primary font-label-lg text-label-lg font-bold shadow-md"
          >
            <span>Discover Stars</span>
            <span className="material-symbols-outlined text-base">arrow_forward</span>
          </Link>
        </GlassCard>
      ) : filteredBookings.length === 0 ? (
        <GlassCard surface="1" className="p-space-xl rounded-[1rem] text-center space-y-3">
          <h2 className="font-headline-sm text-headline-sm text-primary font-bold">
            No {activeTab} bookings
          </h2>
          <p className="font-body-md text-body-md text-on-surface-variant">
            Switch to &ldquo;All&rdquo; to inspect your other reservations.
          </p>
        </GlassCard>
      ) : (
        <div className="space-y-space-md">
          {filteredBookings.map((booking) => (
            <BookingHistoryCard
              key={booking.id}
              booking={booking}
              talentName={talentNameMap.get(booking.talentProfileId) ?? 'Verified Celebrity'}
            />
          ))}
        </div>
      )}

      {(quotes?.length ?? 0) > 0 && (
        <div className="space-y-space-sm pt-space-md">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <div>
              <span className="font-label-caps text-label-caps uppercase tracking-widest text-secondary font-bold">
                Formal Mandate Proposals
              </span>
              <h2 className="font-headline-sm text-headline-sm text-primary font-bold">
                Submitted Quote Requests ({quotes?.length ?? 0})
              </h2>
            </div>
          </div>

          <div className="space-y-space-sm">
            {(quotes ?? []).map((quote: QuoteRecord) => {
              const serviceTitle =
                CANONICAL_SERVICE_ORDER.find((s) => s.code === quote.serviceCode)?.title ??
                quote.serviceCode.replace(/_/g, ' ');
              const guideInr =
                typeof quote.currentAmountMinor === 'number'
                  ? formatInr(Math.round(quote.currentAmountMinor / 100))
                  : 'Custom Guide';
              const talentLabel = talentNameMap.get(quote.talentProfileId) ?? 'Verified Celebrity';
              return (
                <GlassCard
                  key={quote.id}
                  surface="1"
                  className="p-space-md rounded-[1rem] flex flex-col md:flex-row md:items-center justify-between gap-space-sm"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-label-caps text-label-caps uppercase font-bold text-secondary">
                        {quote.quoteReference}
                      </span>
                      <span className="px-2.5 py-0.5 rounded-full bg-primary-fixed text-primary font-label-caps text-[10px] font-bold uppercase">
                        {quote.status.replace(/_/g, ' ')}
                      </span>
                    </div>
                    <h3 className="font-headline-sm text-headline-sm text-primary font-bold">
                      {talentLabel} — {serviceTitle}
                    </h3>
                    <p className="font-body-sm text-body-sm text-on-surface-variant">
                      Proposed Budget: <strong className="text-primary">{guideInr}</strong> · Submitted{' '}
                      {new Date(quote.createdAt).toLocaleDateString('en-IN', {
                        day: '2-digit',
                        month: 'short',
                        year: 'numeric',
                      })}
                    </p>
                  </div>
                </GlassCard>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

export default function MyBookingsPage() {
  return (
    <ProtectedRoute>
      <Suspense
        fallback={
          <div className="max-w-[1360px] mx-auto px-margin md:px-margin-tablet lg:px-margin-desktop py-space-xl">
            <GlassCard surface="1" className="p-space-xl rounded-[1rem] text-center">
              Loading My Bookings...
            </GlassCard>
          </div>
        }
      >
        <MyBookingsContent />
      </Suspense>
    </ProtectedRoute>
  );
}
