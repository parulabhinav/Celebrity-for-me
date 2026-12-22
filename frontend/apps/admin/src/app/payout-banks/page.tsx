'use client';

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AdminShell } from '@/components/AdminShell';
import { GlassCard } from '@cfm/ui/GlassCard';
import { decideAdminPayoutBank, listAdminPayoutBanks } from '@cfm/api/admin';

const STATUS_TABS = ['pending', 'verified', 'rejected', 'all'] as const;

export default function AdminPayoutBanksPage() {
  const queryClient = useQueryClient();
  const [statusFilter, setStatusFilter] = useState<(typeof STATUS_TABS)[number]>('pending');
  const [notesById, setNotesById] = useState<Record<string, string>>({});
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const { data, isLoading, isError } = useQuery({
    queryKey: ['admin-payout-banks', statusFilter],
    queryFn: () => listAdminPayoutBanks({ page: 1, limit: 50, status: statusFilter }),
  });

  const decideMutation = useMutation({
    mutationFn: ({ id, decision }: { id: string; decision: 'approve' | 'reject' }) =>
      decideAdminPayoutBank(id, { decision, notes: notesById[id]?.trim() || undefined }),
    onSuccess: (updated) => {
      setBanner({
        type: 'success',
        text: `Bank account •••• ${updated.accountNumberLast4} (${updated.ifscCode}) marked ${updated.verificationStatus.toUpperCase()}.`,
      });
      void queryClient.invalidateQueries({ queryKey: ['admin-payout-banks'] });
    },
    onError: (err: unknown) => {
      setBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to update bank verification status.',
      });
    },
  });

  const banks = data?.data ?? [];

  return (
    <AdminShell
      title="Celebrity Payout Bank Verification"
      subtitle="Review, approve, or reject celebrity settlement bank accounts. Verified primary bank accounts unlock payout eligibility."
    >
      <div className="flex flex-wrap gap-2">
        {STATUS_TABS.map((tab) => (
          <button
            key={tab}
            type="button"
            onClick={() => setStatusFilter(tab)}
            className={`px-4 py-2 rounded-full text-xs font-bold uppercase tracking-wider transition-all ${
              statusFilter === tab
                ? 'bg-primary text-on-primary shadow-sm'
                : 'bg-surface-container-lowest/80 text-on-surface-variant hover:text-primary'
            }`}
          >
            {tab}
          </button>
        ))}
      </div>

      {banner && (
        <div
          className={`p-space-md rounded-xl border text-sm font-medium ${
            banner.type === 'success'
              ? 'bg-primary-fixed/80 border-primary/30 text-on-primary-fixed'
              : 'bg-error-container border-error/30 text-on-error-container'
          }`}
        >
          {banner.text}
        </div>
      )}

      {isLoading ? (
        <GlassCard className="p-space-xl text-center text-sm text-on-surface-variant">
          Loading payout bank accounts...
        </GlassCard>
      ) : isError ? (
        <GlassCard className="p-space-xl text-center text-sm text-error">
          Unable to load payout bank accounts.
        </GlassCard>
      ) : banks.length === 0 ? (
        <GlassCard className="p-space-xl text-center space-y-2">
          <span className="material-symbols-outlined text-4xl text-secondary">account_balance</span>
          <p className="font-display text-lg font-bold text-primary">
            No {statusFilter === 'all' ? '' : statusFilter} payout bank accounts
          </p>
          <p className="text-xs text-on-surface-variant">
            Celebrities submit bank accounts from their Payout Bank Settings page.
          </p>
        </GlassCard>
      ) : (
        <div className="space-y-space-md">
          {banks.map((bank) => (
            <GlassCard key={bank.id} className="p-space-lg border border-outline-variant/25 space-y-3">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="font-display text-lg font-bold text-on-surface">
                      {bank.accountHolderName}
                    </h3>
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                        bank.verificationStatus === 'verified'
                          ? 'bg-primary-fixed text-on-primary-fixed'
                          : bank.verificationStatus === 'rejected'
                            ? 'bg-error-container text-on-error-container'
                            : 'bg-secondary-fixed text-on-secondary-fixed'
                      }`}
                    >
                      {bank.verificationStatus}
                    </span>
                    {bank.isPrimary && (
                      <span className="px-2 py-0.5 rounded-full bg-primary text-on-primary text-[10px] font-bold uppercase">
                        Primary
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-on-surface-variant">
                    Talent Entity: <strong>{bank.legalName}</strong> ({bank.userEmail || bank.talentAccountId})
                  </p>
                  <p className="text-xs font-mono text-primary">
                    {bank.bankName ? `${bank.bankName} • ` : ''}A/C •••• {bank.accountNumberLast4} • IFSC:{' '}
                    {bank.ifscCode} • Ref: {bank.providerBeneficiaryId}
                  </p>
                </div>

                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                  <input
                    type="text"
                    placeholder="Optional admin notes"
                    value={notesById[bank.id] ?? ''}
                    onChange={(e) =>
                      setNotesById((prev) => ({ ...prev, [bank.id]: e.target.value }))
                    }
                    className="px-3 py-1.5 rounded-lg bg-surface-container-low border border-outline-variant/40 text-xs"
                  />
                  {bank.verificationStatus !== 'verified' && (
                    <button
                      type="button"
                      disabled={decideMutation.isPending}
                      onClick={() => decideMutation.mutate({ id: bank.id, decision: 'approve' })}
                      className="px-4 py-2 rounded-full bg-primary text-on-primary text-xs font-bold"
                    >
                      Approve
                    </button>
                  )}
                  {bank.verificationStatus !== 'rejected' && (
                    <button
                      type="button"
                      disabled={decideMutation.isPending}
                      onClick={() => decideMutation.mutate({ id: bank.id, decision: 'reject' })}
                      className="px-4 py-2 rounded-full bg-error-container text-on-error-container text-xs font-bold"
                    >
                      Reject
                    </button>
                  )}
                </div>
              </div>
            </GlassCard>
          ))}
        </div>
      )}
    </AdminShell>
  );
}
