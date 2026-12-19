'use client';

import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { AdminShell } from '@/components/AdminShell';
import { GlassCard } from '@cfm/ui/GlassCard';
import { listAdminAccounts } from '@cfm/api/admin';

export default function AdminAccountsPage() {
  const [page, setPage] = useState(1);

  const { data, isLoading, isError } = useQuery({
    queryKey: ['admin-accounts', page],
    queryFn: () => listAdminAccounts({ page, limit: 20 }),
  });

  const accounts = data?.data ?? [];
  const pagination = data?.meta?.pagination;

  return (
    <AdminShell
      title="Platform Accounts Directory"
      subtitle="Inspect all registered customers, verified celebrities, delegated talent managers, and admin operators."
    >
      <GlassCard className="p-space-lg border border-outline-variant/25 space-y-space-md">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-xl font-bold text-primary">
            User &amp; Role Assignments ({pagination?.totalItems ?? accounts.length})
          </h2>
          {pagination && pagination.totalPages > 1 && (
            <div className="flex items-center gap-2 text-xs">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="px-3 py-1 rounded-full bg-surface-container-high font-bold disabled:opacity-40"
              >
                Prev
              </button>
              <span className="font-semibold">
                Page {pagination.page} of {pagination.totalPages}
              </span>
              <button
                type="button"
                disabled={page >= pagination.totalPages}
                onClick={() => setPage((p) => p + 1)}
                className="px-3 py-1 rounded-full bg-surface-container-high font-bold disabled:opacity-40"
              >
                Next
              </button>
            </div>
          )}
        </div>

        {isLoading ? (
          <p className="text-sm text-on-surface-variant py-4">Loading platform accounts...</p>
        ) : isError ? (
          <p className="text-sm text-error py-4">Unable to load admin accounts list.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-outline-variant/30 text-on-surface-variant uppercase text-[10px]">
                  <th className="py-2.5 px-3">Account</th>
                  <th className="py-2.5 px-3">Roles</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 px-3">Created</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-outline-variant/20">
                {accounts.map((acct) => (
                  <tr key={acct.id} className="hover:bg-surface-container-low/50">
                    <td className="py-3 px-3">
                      <p className="font-bold text-on-surface">{acct.name || 'Unnamed User'}</p>
                      <p className="font-mono text-[11px] text-on-surface-variant">
                        {acct.email || acct.id}
                      </p>
                    </td>
                    <td className="py-3 px-3">
                      <div className="flex flex-wrap gap-1">
                        {acct.roles.map((role) => (
                          <span
                            key={role}
                            className="px-2 py-0.5 rounded-full bg-secondary-fixed text-on-secondary-fixed text-[10px] font-bold uppercase"
                          >
                            {role}
                          </span>
                        ))}
                      </div>
                    </td>
                    <td className="py-3 px-3">
                      <span className="px-2 py-0.5 rounded-full bg-primary-fixed text-on-primary-fixed text-[10px] font-bold uppercase">
                        {acct.accountStatus}
                      </span>
                    </td>
                    <td className="py-3 px-3 text-on-surface-variant">
                      {new Date(acct.createdAt).toLocaleDateString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </GlassCard>
    </AdminShell>
  );
}
