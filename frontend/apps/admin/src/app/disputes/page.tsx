'use client';

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AdminShell } from '@/components/AdminShell';
import { GlassCard } from '@cfm/ui/GlassCard';
import {
  DEMO_OPEN_DISPUTE,
  listAdminAuditLogs,
  resolveAdminDispute,
} from '@cfm/api/admin';
import { formatInr } from '@cfm/api/mockTalents';

export default function AdminDisputesPage() {
  const queryClient = useQueryClient();
  const [disputeId, setDisputeId] = useState<string>(DEMO_OPEN_DISPUTE.id);
  const [outcome, setOutcome] = useState<'release_funds' | 'full_refund' | 'partial_refund'>(
    'partial_refund',
  );
  const [refundAmountInr, setRefundAmountInr] = useState<string>('25000');
  const [notes, setNotes] = useState<string>(
    'Partial goodwill refund approved after reviewing patron & talent evidence.',
  );
  const [resolvedResult, setResolvedResult] = useState<string | null>(null);

  const { data: auditLogs } = useQuery({
    queryKey: ['admin-audit-logs-disputes'],
    queryFn: () => listAdminAuditLogs({ page: 1, limit: 30 }),
  });

  const isDemoDisputeResolved = auditLogs?.data?.some(
    (log) => log.action === 'DISPUTE_RESOLVED' && log.resourceId === DEMO_OPEN_DISPUTE.id,
  );

  const resolveMutation = useMutation({
    mutationFn: () =>
      resolveAdminDispute(disputeId.trim(), {
        outcome,
        ...(outcome === 'partial_refund'
          ? { refundAmountMinor: Math.round(Number(refundAmountInr) * 100) }
          : {}),
        notes: notes.trim(),
      }),
    onSuccess: async (res) => {
      setResolvedResult(
        `Dispute ${res.id} resolved → ${res.status} (bookingStatus: ${res.bookingStatus}, payoutEligibility: ${res.payoutEligibilityStatus}).`,
      );
      await queryClient.invalidateQueries({ queryKey: ['admin-audit-logs-disputes'] });
      await queryClient.invalidateQueries({ queryKey: ['admin-audit-logs-dashboard'] });
    },
  });

  return (
    <AdminShell
      title="Dispute Arbitration Desk"
      subtitle="Resolve frozen escrow disputes with release_funds, full_refund, or partial_refund."
    >
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-space-lg items-start">
        {/* Left: Seeded Open Dispute Queue */}
        <GlassCard
          surface="1"
          specularRim
          className="lg:col-span-6 rounded-[1rem] bg-surface-container-lowest/85 p-space-lg shadow-xl space-y-space-md"
        >
          <div className="flex items-center justify-between">
            <h2 className="font-headline-sm text-headline-sm text-primary font-bold">
              Active Dispute Case
            </h2>
            <span
              className={`px-3 py-1 rounded-full font-label-caps text-label-caps uppercase font-bold ${
                isDemoDisputeResolved
                  ? 'bg-primary-fixed text-on-primary-fixed-variant'
                  : 'bg-error-container text-on-error-container'
              }`}
            >
              {isDemoDisputeResolved ? 'Resolved' : 'Open • Payout Frozen'}
            </span>
          </div>

          <div className="p-space-md rounded-[0.75rem] bg-surface-container-low/80 space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-label-caps text-label-caps text-secondary font-bold">
                {DEMO_OPEN_DISPUTE.bookingReference}
              </span>
              <span className="font-headline-sm text-headline-sm text-primary font-bold">
                {formatInr(DEMO_OPEN_DISPUTE.amountMinor / 100)} INR
              </span>
            </div>
            <p className="font-label-md text-label-md text-on-surface font-semibold">
              {DEMO_OPEN_DISPUTE.talentName} ↔ {DEMO_OPEN_DISPUTE.patronName}
            </p>
            <p className="font-body-sm text-body-sm text-on-surface-variant">
              Reason: <strong>{DEMO_OPEN_DISPUTE.reasonCode}</strong> —{' '}
              {DEMO_OPEN_DISPUTE.description}
            </p>
            <p className="font-body-sm text-xs text-outline">
              Dispute ID: <code>{DEMO_OPEN_DISPUTE.id}</code>
            </p>
            <button
              type="button"
              onClick={() => setDisputeId(DEMO_OPEN_DISPUTE.id)}
              className="mt-2 px-4 py-1.5 rounded-full bg-surface-container-lowest text-primary font-label-caps text-label-caps font-bold shadow-sm"
            >
              Load Into Arbitration Form
            </button>
          </div>
        </GlassCard>

        {/* Right: Resolution Form */}
        <GlassCard
          surface="2"
          className="lg:col-span-6 rounded-[1rem] bg-surface-container-lowest/90 p-space-lg shadow-xl space-y-space-md"
        >
          <h2 className="font-headline-sm text-headline-sm text-primary font-bold">
            Execute Resolution Decision
          </h2>

          {resolvedResult && (
            <div className="p-space-sm rounded-[0.5rem] bg-primary-fixed/40 text-on-primary-fixed font-body-sm font-semibold">
              {resolvedResult}
            </div>
          )}

          {resolveMutation.isError && (
            <div className="p-space-sm rounded-[0.5rem] bg-error-container text-on-error-container font-body-sm">
              {resolveMutation.error instanceof Error
                ? resolveMutation.error.message
                : 'Failed to resolve dispute'}
            </div>
          )}

          <div className="space-y-space-md">
            <div className="space-y-1">
              <label className="font-label-md text-label-md text-on-surface font-semibold block">
                Dispute UUID
              </label>
              <input
                type="text"
                value={disputeId}
                onChange={(e) => setDisputeId(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-[0.5rem] bg-surface-container-low border border-outline-variant/40 text-body-sm font-mono"
              />
            </div>

            <div className="space-y-1">
              <label className="font-label-md text-label-md text-on-surface font-semibold block">
                Resolution Outcome
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                {(
                  [
                    { key: 'release_funds', label: 'Release Funds' },
                    { key: 'full_refund', label: 'Full Refund' },
                    { key: 'partial_refund', label: 'Partial Refund' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => setOutcome(opt.key)}
                    className={`py-2.5 px-3 rounded-[0.75rem] font-label-md text-label-md font-bold transition-all ${
                      outcome === opt.key
                        ? 'bg-primary text-on-primary shadow-md'
                        : 'bg-surface-container-low text-on-surface hover:bg-surface-container'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {outcome === 'partial_refund' && (
              <div className="space-y-1">
                <label className="font-label-md text-label-md text-on-surface font-semibold block">
                  Partial Refund Amount (INR)
                </label>
                <input
                  type="number"
                  min={1}
                  value={refundAmountInr}
                  onChange={(e) => setRefundAmountInr(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-[0.5rem] bg-surface-container-low border border-outline-variant/40 text-body-md"
                />
              </div>
            )}

            <div className="space-y-1">
              <label className="font-label-md text-label-md text-on-surface font-semibold block">
                Arbitration Notes
              </label>
              <textarea
                rows={3}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="w-full p-3 rounded-[0.5rem] bg-surface-container-low border border-outline-variant/40 text-body-sm"
              />
            </div>

            <button
              type="button"
              disabled={resolveMutation.isPending}
              onClick={() => resolveMutation.mutate()}
              className="w-full py-3.5 px-6 rounded-full bg-primary hover:bg-primary-container text-white font-label-lg text-label-lg font-bold shadow-lg transition-all disabled:opacity-60"
            >
              {resolveMutation.isPending ? 'Recording Resolution...' : 'Confirm & Resolve Dispute'}
            </button>
          </div>
        </GlassCard>
      </div>
    </AdminShell>
  );
}
