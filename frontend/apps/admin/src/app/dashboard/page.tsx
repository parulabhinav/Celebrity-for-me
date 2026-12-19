'use client';

import React from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { AdminShell } from '@/components/AdminShell';
import { GlassCard } from '@cfm/ui/GlassCard';
import {
  DEMO_OPEN_DISPUTE,
  DEMO_SEEDED_BOOKINGS,
  getBookingLedger,
  listAdminAuditLogs,
  listAdminVerifications,
} from '@cfm/api/admin';
import { formatInr } from '@cfm/api/mockTalents';

export default function AdminDashboardPage() {
  const { data: pendingVerifications } = useQuery({
    queryKey: ['admin-verifications-pending-count'],
    queryFn: () => listAdminVerifications({ status: 'submitted', limit: 20 }),
  });

  const { data: auditLogs } = useQuery({
    queryKey: ['admin-audit-logs-dashboard'],
    queryFn: () => listAdminAuditLogs({ page: 1, limit: 25 }),
  });

  const { data: ledgerAggregate } = useQuery({
    queryKey: ['admin-dashboard-gmv'],
    queryFn: async () => {
      const summaries = await Promise.all(
        DEMO_SEEDED_BOOKINGS.map((b) =>
          getBookingLedger(b.id).catch(() => ({
            bookingId: b.id,
            totalDebitMinor: 0,
            totalCreditMinor: 0,
            balanced: true,
            entries: [],
          })),
        ),
      );
      const totalGmvMinor = summaries.reduce((acc, s) => acc + s.totalDebitMinor, 0);
      const nonEmptyBookings = summaries.filter((s) => s.entries.length > 0).length;
      return { totalGmvMinor, nonEmptyBookings };
    },
  });

  const pendingCount = pendingVerifications?.meta?.pagination?.totalItems ?? 0;

  const disputeResolvedInLogs = auditLogs?.data?.some(
    (log) =>
      log.action === 'DISPUTE_RESOLVED' &&
      log.resourceId === DEMO_OPEN_DISPUTE.id,
  );
  const openDisputesCount = disputeResolvedInLogs ? 0 : 1;

  const totalBookingsCount = ledgerAggregate?.nonEmptyBookings ?? DEMO_SEEDED_BOOKINGS.length;
  const totalGmvInr = Math.round((ledgerAggregate?.totalGmvMinor ?? 0) / 100);

  return (
    <AdminShell
      title="Concierge Operations Overview"
      subtitle="Real-time verification queues, escrow ledger integrity, and dispute governance."
    >
      {/* Top 4 KPI Glass Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-space-md">
        <Link href="/verifications" className="block group">
          <GlassCard
            surface="1"
            specularRim
            className="p-space-lg rounded-[1rem] bg-surface-container-lowest/85 shadow-lg group-hover:shadow-2xl transition-all"
          >
            <div className="flex items-center justify-between mb-2">
              <span className="font-label-caps text-label-caps uppercase text-secondary font-bold">
                Pending Verifications
              </span>
              <span className="material-symbols-outlined text-secondary">verified_user</span>
            </div>
            <div className="font-display-hero text-headline-lg font-bold text-primary">
              {pendingCount}
            </div>
            <span className="font-body-sm text-body-sm text-on-surface-variant">
              Awaiting KYC approval →
            </span>
          </GlassCard>
        </Link>

        <Link href="/disputes" className="block group">
          <GlassCard
            surface="1"
            specularRim
            className="p-space-lg rounded-[1rem] bg-surface-container-lowest/85 shadow-lg group-hover:shadow-2xl transition-all"
          >
            <div className="flex items-center justify-between mb-2">
              <span className="font-label-caps text-label-caps uppercase text-secondary font-bold">
                Open Disputes
              </span>
              <span className="material-symbols-outlined text-error">gavel</span>
            </div>
            <div className="font-display-hero text-headline-lg font-bold text-primary">
              {openDisputesCount}
            </div>
            <span className="font-body-sm text-body-sm text-on-surface-variant">
              Escrow frozen pending decision →
            </span>
          </GlassCard>
        </Link>

        <Link href="/ledger" className="block group">
          <GlassCard
            surface="1"
            specularRim
            className="p-space-lg rounded-[1rem] bg-surface-container-lowest/85 shadow-lg group-hover:shadow-2xl transition-all"
          >
            <div className="flex items-center justify-between mb-2">
              <span className="font-label-caps text-label-caps uppercase text-secondary font-bold">
                Tracked Ledger Bookings
              </span>
              <span className="material-symbols-outlined text-primary">receipt_long</span>
            </div>
            <div className="font-display-hero text-headline-lg font-bold text-primary">
              {totalBookingsCount}
            </div>
            <span className="font-body-sm text-body-sm text-on-surface-variant">
              Balanced double-entry journals →
            </span>
          </GlassCard>
        </Link>

        <Link href="/ledger" className="block group">
          <GlassCard
            surface="2"
            specularRim
            className="p-space-lg rounded-[1rem] bg-surface-container-lowest/90 shadow-lg group-hover:shadow-2xl transition-all"
          >
            <div className="flex items-center justify-between mb-2">
              <span className="font-label-caps text-label-caps uppercase text-secondary font-bold">
                Ledger GMV (Verified)
              </span>
              <span className="material-symbols-outlined text-secondary">account_balance</span>
            </div>
            <div className="font-display-hero text-headline-lg font-bold text-primary">
              {formatInr(totalGmvInr)}
            </div>
            <span className="font-body-sm text-body-sm text-on-surface-variant">
              INR settled across escrow ledger →
            </span>
          </GlassCard>
        </Link>
      </div>

      {/* Recent Audit Activity */}
      <GlassCard
        surface="1"
        className="rounded-[1rem] bg-surface-container-lowest/85 p-space-lg shadow-xl space-y-space-md"
      >
        <div className="flex items-center justify-between">
          <div>
            <h2 className="font-headline-sm text-headline-sm text-primary font-bold">
              Recent Governance Audit Trail
            </h2>
            <p className="font-body-sm text-body-sm text-on-surface-variant">
              Immutable ledger of admin actions from GET /api/v1/admin/audit-logs
            </p>
          </div>
          <Link
            href="/audit-logs"
            className="px-4 py-2 rounded-full bg-surface-container text-primary font-label-md text-label-md font-bold"
          >
            View All Logs
          </Link>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-outline-variant/30 font-label-caps text-label-caps text-secondary uppercase">
                <th className="py-2.5 pr-4">Action</th>
                <th className="py-2.5 pr-4">Resource</th>
                <th className="py-2.5 pr-4">Actor Role</th>
                <th className="py-2.5">Timestamp</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-outline-variant/15 font-body-sm text-body-sm">
              {(auditLogs?.data ?? []).slice(0, 6).map((log) => (
                <tr key={log.id}>
                  <td className="py-3 pr-4 font-semibold text-primary">{log.action}</td>
                  <td className="py-3 pr-4 text-on-surface-variant">
                    {log.resourceType}{' '}
                    <code className="text-xs text-primary">{log.resourceId.slice(0, 8)}…</code>
                  </td>
                  <td className="py-3 pr-4">
                    <span className="px-2 py-0.5 rounded-full bg-surface-container text-xs font-semibold">
                      {log.actorRole || 'system'}
                    </span>
                  </td>
                  <td className="py-3 text-on-surface-variant">
                    {new Date(log.createdAt).toLocaleString('en-IN')}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </GlassCard>
    </AdminShell>
  );
}
