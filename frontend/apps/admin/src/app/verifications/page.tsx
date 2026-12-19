'use client';

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AdminShell } from '@/components/AdminShell';
import { GlassCard } from '@cfm/ui/GlassCard';
import {
  decideVerification,
  listAdminVerifications,
  type AdminVerificationItem,
} from '@cfm/api/admin';

const STATUS_TABS = [
  { key: 'submitted', label: 'Submitted (Pending)' },
  { key: 'under_review', label: 'Under Review' },
  { key: 'approved', label: 'Approved' },
  { key: 'rejected', label: 'Rejected' },
  { key: 'all', label: 'All Submissions' },
] as const;

export default function AdminVerificationsPage() {
  const queryClient = useQueryClient();
  const [statusFilter, setStatusFilter] = useState<string>('submitted');
  const [notesById, setNotesById] = useState<Record<string, string>>({});
  const [feedback, setFeedback] = useState<string | null>(null);

  const { data, isLoading, isError, error } = useQuery({
    queryKey: ['admin-verifications', statusFilter],
    queryFn: () => listAdminVerifications({ status: statusFilter, limit: 50 }),
  });

  const decisionMutation = useMutation({
    mutationFn: async (input: {
      id: string;
      decision: 'approve' | 'reject';
      notes?: string;
    }) => {
      return decideVerification(input.id, {
        decision: input.decision,
        notes: input.notes,
        ...(input.decision === 'reject'
          ? { rejectionReason: input.notes || 'Insufficient verification documentation' }
          : {}),
      });
    },
    onSuccess: async (res) => {
      setFeedback(
        `Verification ${res.id} marked '${res.status}' (account status: ${res.accountVerificationStatus}).`,
      );
      await queryClient.invalidateQueries({ queryKey: ['admin-verifications'] });
      await queryClient.invalidateQueries({ queryKey: ['admin-verifications-pending-count'] });
      await queryClient.invalidateQueries({ queryKey: ['discovery-talents'] });
    },
  });

  const items: AdminVerificationItem[] = data?.data ?? [];

  return (
    <AdminShell
      title="Talent KYC Verification Queue"
      subtitle="Review submitted talent mandates and approve or reject public marketplace discovery."
    >
      {/* Status Tabs */}
      <div className="flex flex-wrap items-center gap-2">
        {STATUS_TABS.map((tab) => (
          <button
            key={tab.key}
            type="button"
            onClick={() => setStatusFilter(tab.key)}
            className={`px-4 py-2 rounded-full font-label-md text-label-md transition-all ${
              statusFilter === tab.key
                ? 'bg-primary text-on-primary font-bold shadow-sm'
                : 'bg-surface-container-lowest/80 text-on-surface-variant hover:bg-surface-container'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {feedback && (
        <GlassCard
          surface="2"
          className="p-space-md rounded-[0.75rem] bg-primary-fixed/40 text-on-primary-fixed flex items-center justify-between"
        >
          <span className="font-label-md text-label-md font-semibold">{feedback}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-xs font-bold uppercase"
          >
            Dismiss
          </button>
        </GlassCard>
      )}

      {decisionMutation.isError && (
        <div className="p-space-md rounded-[0.75rem] bg-error-container text-on-error-container font-body-sm">
          {decisionMutation.error instanceof Error
            ? decisionMutation.error.message
            : 'Verification decision failed'}
        </div>
      )}

      {isLoading ? (
        <GlassCard surface="1" className="p-space-xl rounded-[1rem] text-center">
          Loading verification queue...
        </GlassCard>
      ) : isError ? (
        <GlassCard surface="2" className="p-space-xl rounded-[1rem] text-center text-error">
          {error instanceof Error ? error.message : 'Failed to load verifications'}
        </GlassCard>
      ) : items.length === 0 ? (
        <GlassCard surface="1" className="p-space-xl rounded-[1rem] text-center space-y-2">
          <span className="material-symbols-outlined text-4xl text-secondary">task_alt</span>
          <h2 className="font-headline-sm text-headline-sm text-primary font-bold">
            Queue Clear
          </h2>
          <p className="font-body-md text-body-md text-on-surface-variant">
            No talent verification submissions in status &ldquo;{statusFilter}&rdquo;.
          </p>
        </GlassCard>
      ) : (
        <div className="space-y-space-md">
          {items.map((item) => {
            const isActionable = ['submitted', 'under_review'].includes(item.status);
            return (
              <GlassCard
                key={item.id}
                surface="1"
                specularRim
                className="rounded-[1rem] bg-surface-container-lowest/85 p-space-lg shadow-lg space-y-space-md"
              >
                <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-space-md">
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-label-caps text-label-caps uppercase text-secondary font-bold">
                        {item.id}
                      </span>
                      <span
                        className={`px-2.5 py-0.5 rounded-full font-label-caps text-[10px] uppercase font-bold ${
                          item.status === 'approved'
                            ? 'bg-primary-fixed text-on-primary-fixed-variant'
                            : item.status === 'rejected'
                              ? 'bg-error-container text-on-error-container'
                              : 'bg-secondary-fixed text-on-secondary-fixed'
                        }`}
                      >
                        {item.status}
                      </span>
                    </div>
                    <h2 className="font-headline-sm text-headline-sm text-primary font-bold">
                      {item.legalName}
                    </h2>
                    <p className="font-body-sm text-body-sm text-on-surface-variant">
                      Account Email: <strong className="text-on-surface">{item.userEmail || 'N/A'}</strong>{' '}
                      • Submitted {new Date(item.submittedAt).toLocaleString('en-IN')}
                    </p>
                    <pre className="mt-2 p-3 rounded-[0.5rem] bg-surface-container-low text-xs text-on-surface-variant overflow-x-auto">
                      {JSON.stringify(item.submittedPayload, null, 2)}
                    </pre>
                  </div>

                  {isActionable && (
                    <div className="w-full lg:w-80 space-y-2 shrink-0">
                      <label className="font-label-caps text-label-caps text-secondary uppercase font-bold block">
                        Review Notes / Reason
                      </label>
                      <textarea
                        rows={2}
                        value={notesById[item.id] ?? ''}
                        onChange={(e) =>
                          setNotesById((prev) => ({ ...prev, [item.id]: e.target.value }))
                        }
                        placeholder="KYC & agency mandate verified..."
                        className="w-full p-2.5 rounded-[0.5rem] bg-surface-container-lowest border border-outline-variant/40 text-body-sm focus:outline-none focus:ring-2 focus:ring-gold-amber/30"
                      />
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={decisionMutation.isPending}
                          onClick={() =>
                            decisionMutation.mutate({
                              id: item.id,
                              decision: 'approve',
                              notes: notesById[item.id] || 'Approved by admin console',
                            })
                          }
                          className="flex-1 py-2.5 px-4 rounded-full bg-primary hover:bg-primary-container text-white font-label-md text-label-md font-bold shadow-sm transition-colors disabled:opacity-60"
                        >
                          Approve
                        </button>
                        <button
                          type="button"
                          disabled={decisionMutation.isPending}
                          onClick={() =>
                            decisionMutation.mutate({
                              id: item.id,
                              decision: 'reject',
                              notes: notesById[item.id] || 'Rejected by admin console',
                            })
                          }
                          className="flex-1 py-2.5 px-4 rounded-full bg-error-container hover:bg-error hover:text-white text-on-error-container font-label-md text-label-md font-bold transition-colors disabled:opacity-60"
                        >
                          Reject
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </GlassCard>
            );
          })}
        </div>
      )}
    </AdminShell>
  );
}
