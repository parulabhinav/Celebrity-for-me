'use client';

import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { AdminShell } from '@/components/AdminShell';
import { GlassCard } from '@cfm/ui/GlassCard';
import { listAdminAuditLogs } from '@cfm/api/admin';

export default function AdminAuditLogsPage() {
  const [page, setPage] = useState(1);

  const { data, isLoading, isError, error } = useQuery({
    queryKey: ['admin-audit-logs', page],
    queryFn: () => listAdminAuditLogs({ page, limit: 20 }),
  });

  const logs = data?.data ?? [];
  const pagination = data?.meta?.pagination;

  return (
    <AdminShell
      title="Immutable Audit Logs"
      subtitle="Append-only security and governance events from GET /api/v1/admin/audit-logs."
    >
      <GlassCard
        surface="1"
        className="rounded-[1rem] bg-surface-container-lowest/85 p-space-lg shadow-xl space-y-space-md"
      >
        {isLoading ? (
          <p className="py-8 text-center font-body-md text-on-surface-variant">
            Loading audit logs...
          </p>
        ) : isError ? (
          <p className="py-8 text-center text-error font-body-md">
            {error instanceof Error ? error.message : 'Unable to load audit logs'}
          </p>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-outline-variant/30 font-label-caps text-label-caps text-secondary uppercase">
                    <th className="py-2.5 pr-4">Action</th>
                    <th className="py-2.5 pr-4">Resource Type</th>
                    <th className="py-2.5 pr-4">Resource ID</th>
                    <th className="py-2.5 pr-4">Actor Role</th>
                    <th className="py-2.5">Created At</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-outline-variant/15 font-body-sm text-body-sm">
                  {logs.map((log) => (
                    <tr key={log.id}>
                      <td className="py-3 pr-4 font-semibold text-primary">{log.action}</td>
                      <td className="py-3 pr-4">{log.resourceType}</td>
                      <td className="py-3 pr-4 font-mono text-xs text-on-surface-variant">
                        {log.resourceId}
                      </td>
                      <td className="py-3 pr-4">
                        <span className="px-2.5 py-0.5 rounded-full bg-surface-container text-xs font-semibold">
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

            {pagination && (
              <div className="pt-4 border-t border-outline-variant/20 flex items-center justify-between">
                <span className="font-body-sm text-body-sm text-on-surface-variant">
                  Page {pagination.page} of {Math.max(1, pagination.totalPages)} (
                  {pagination.totalItems} total events)
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={page <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    className="px-4 py-1.5 rounded-full bg-surface-container text-primary font-label-md text-label-md font-bold disabled:opacity-40"
                  >
                    Previous
                  </button>
                  <button
                    type="button"
                    disabled={page >= pagination.totalPages}
                    onClick={() => setPage((p) => p + 1)}
                    className="px-4 py-1.5 rounded-full bg-primary text-on-primary font-label-md text-label-md font-bold disabled:opacity-40"
                  >
                    Next
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </GlassCard>
    </AdminShell>
  );
}
