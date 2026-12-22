'use client';

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CelebrityShell } from '@/components/CelebrityShell';
import { GlassCard } from '@cfm/ui/GlassCard';
import { useAuth } from '@cfm/api/AuthContext';
import { hasAdminRole } from '@cfm/api/ProtectedRoute';
import {
  createPayoutBankAccount,
  getOwnTalentAccount,
  listPayoutBankAccounts,
  setPrimaryPayoutBankAccount,
} from '@cfm/api/portal';

export default function PortalSettingsPage() {
  const { user, isAuthenticated } = useAuth();
  const isOwner = Boolean(user?.roles.includes('talent'));
  const isAdmin = hasAdminRole(user?.roles);
  const queryClient = useQueryClient();

  const { data: account } = useQuery({
    queryKey: ['portal-account'],
    queryFn: getOwnTalentAccount,
    enabled: isAuthenticated && isOwner,
    retry: false,
  });

  const { data: bankAccounts = [], isLoading } = useQuery({
    queryKey: ['portal-bank-accounts'],
    queryFn: listPayoutBankAccounts,
    enabled: isAuthenticated && (isOwner || isAdmin),
    retry: false,
  });

  const [holderName, setHolderName] = useState('');
  const [bankName, setBankName] = useState('');
  const [ifscCode, setIfscCode] = useState('');
  const [accountNumber, setAccountNumber] = useState('');
  const [isPrimary, setIsPrimary] = useState(true);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const hasVerifiedPrimaryBank = bankAccounts.some(
    (b) => b.isPrimary && b.verificationStatus === 'verified',
  );

  const addBankMutation = useMutation({
    mutationFn: () =>
      createPayoutBankAccount({
        accountHolderName: holderName.trim(),
        ...(bankName.trim() ? { bankName: bankName.trim() } : {}),
        ifscCode: ifscCode.trim().toUpperCase(),
        accountNumber: accountNumber.trim(),
        isPrimary,
      }),
    onSuccess: () => {
      setFeedback({
        type: 'success',
        text: 'Settlement bank account added. Pending Admin verification before payout release.',
      });
      setHolderName('');
      setBankName('');
      setIfscCode('');
      setAccountNumber('');
      queryClient.invalidateQueries({ queryKey: ['portal-bank-accounts'] });
    },
    onError: (err: unknown) => {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to add bank account.',
      });
    },
  });

  const setPrimaryMutation = useMutation({
    mutationFn: (id: string) => setPrimaryPayoutBankAccount(id),
    onSuccess: () => {
      setFeedback({ type: 'success', text: 'Primary settlement account updated.' });
      queryClient.invalidateQueries({ queryKey: ['portal-bank-accounts'] });
    },
    onError: (err: unknown) => {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to switch primary account.',
      });
    },
  });

  return (
    <CelebrityShell
      title="Payout Bank Accounts & Studio Settings"
      subtitle="Owner-only settlement accounts and corporate entity details. Talent managers cannot access or alter banking details."
      ownerOnly
    >
      {feedback && (
        <div
          className={`p-space-md rounded-xl border text-sm font-medium ${
            feedback.type === 'success'
              ? 'bg-primary-fixed/80 border-primary/30 text-on-primary-fixed'
              : 'bg-error-container border-error/30 text-on-error-container'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {!isLoading && !hasVerifiedPrimaryBank && (
        <div className="p-space-md rounded-xl bg-secondary-container/60 border border-secondary/35 text-xs text-on-surface flex items-center gap-2 font-medium">
          <span className="material-symbols-outlined text-secondary">warning</span>
          <span>
            Add and verify bank details to receive payout. Once saved, an administrator approves your primary bank account.
          </span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-space-lg">
        {/* Bank Accounts List */}
        <div className="lg:col-span-7 space-y-space-md">
          <GlassCard className="p-space-lg border border-outline-variant/25 space-y-space-md">
            <h2 className="font-display text-xl font-bold text-on-surface">
              Payout Bank Accounts
            </h2>
            {isLoading ? (
              <p className="text-sm text-on-surface-variant">Loading payout bank accounts...</p>
            ) : bankAccounts.length === 0 ? (
              <p className="text-xs text-on-surface-variant">
                No bank accounts configured yet. Add an IFSC-enabled Indian corporate or personal savings account on the right.
              </p>
            ) : (
              <div className="space-y-3">
                {bankAccounts.map((bank) => (
                  <div
                    key={bank.id}
                    className="p-4 rounded-lg bg-surface-container-low/70 border border-outline-variant/25 flex flex-wrap items-center justify-between gap-3"
                  >
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="font-display text-base font-bold text-on-surface">
                          {bank.accountHolderName}
                        </p>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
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
                      <p className="text-xs font-mono text-on-surface-variant mt-0.5">
                        {bank.bankName ? `${bank.bankName} • ` : ''}A/C •••• {bank.accountNumberLast4} • IFSC: {bank.ifscCode}
                      </p>
                    </div>
                    {!bank.isPrimary && (
                      <button
                        type="button"
                        disabled={setPrimaryMutation.isPending}
                        onClick={() => setPrimaryMutation.mutate(bank.id)}
                        className="px-3.5 py-1.5 rounded-full bg-surface-container-high hover:bg-secondary hover:text-on-secondary text-xs font-bold transition-colors"
                      >
                        Set as Primary
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </GlassCard>

          <GlassCard className="p-space-lg border border-outline-variant/25 space-y-2">
            <h3 className="font-display text-lg font-bold text-on-surface">
              Talent Legal Entity
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs pt-2">
              <div className="p-3 rounded-lg bg-surface-container-low/60">
                <p className="text-on-surface-variant">Registered Legal Name</p>
                <p className="font-bold text-on-surface mt-0.5">
                  {account?.legalName ?? user?.name ?? 'Studio Account'}
                </p>
              </div>
              <div className="p-3 rounded-lg bg-surface-container-low/60">
                <p className="text-on-surface-variant">Account Email</p>
                <p className="font-bold text-on-surface mt-0.5">{user?.email}</p>
              </div>
            </div>
          </GlassCard>
        </div>

        {/* Add Bank Account */}
        <div className="lg:col-span-5">
          <GlassCard className="p-space-lg border border-outline-variant/25 space-y-space-md">
            <h2 className="font-display text-xl font-bold text-on-surface">
              Add Payout Bank Account
            </h2>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                setFeedback(null);
                addBankMutation.mutate();
              }}
              className="space-y-3"
            >
              <div>
                <label className="block text-[11px] font-bold uppercase text-on-surface-variant mb-1">
                  Account Holder / Production Entity
                </label>
                <input
                  type="text"
                  required
                  value={holderName}
                  onChange={(e) => setHolderName(e.target.value)}
                  placeholder="GMB Entertainment Pvt Ltd"
                  className="w-full px-3 py-2 rounded-lg bg-surface-container-low border border-outline-variant/40 text-sm"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold uppercase text-on-surface-variant mb-1">
                  Bank Name (Optional)
                </label>
                <input
                  type="text"
                  value={bankName}
                  onChange={(e) => setBankName(e.target.value)}
                  placeholder="HDFC Bank / ICICI Bank"
                  className="w-full px-3 py-2 rounded-lg bg-surface-container-low border border-outline-variant/40 text-sm"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold uppercase text-on-surface-variant mb-1">
                  IFSC Code (e.g., HDFC0001234)
                </label>
                <input
                  type="text"
                  required
                  pattern="[A-Za-z]{4}0[A-Za-z0-9]{6}"
                  value={ifscCode}
                  onChange={(e) => setIfscCode(e.target.value.toUpperCase())}
                  placeholder="HDFC0001234"
                  className="w-full px-3 py-2 rounded-lg bg-surface-container-low border border-outline-variant/40 text-sm font-mono uppercase"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold uppercase text-on-surface-variant mb-1">
                  Account Number (6–20 digits)
                </label>
                <input
                  type="text"
                  required
                  pattern="\d{6,20}"
                  value={accountNumber}
                  onChange={(e) => setAccountNumber(e.target.value)}
                  placeholder="50200012345678"
                  className="w-full px-3 py-2 rounded-lg bg-surface-container-low border border-outline-variant/40 text-sm font-mono"
                />
              </div>
              <label className="flex items-center gap-2 text-xs font-semibold pt-1">
                <input
                  type="checkbox"
                  checked={isPrimary}
                  onChange={(e) => setIsPrimary(e.target.checked)}
                  className="accent-secondary"
                />
                Set as primary settlement account
              </label>
              <button
                type="submit"
                disabled={addBankMutation.isPending}
                className="w-full py-2.5 rounded-full bg-secondary text-on-secondary text-xs font-bold"
              >
                {addBankMutation.isPending ? 'Saving Bank Details...' : 'Save Settlement Account'}
              </button>
            </form>
          </GlassCard>
        </div>
      </div>
    </CelebrityShell>
  );
}
