'use client';

import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { AdminShell } from '@/components/AdminShell';
import { GlassCard } from '@cfm/ui/GlassCard';
import { DEMO_SEEDED_BOOKINGS, getBookingLedger } from '@cfm/api/admin';
import { formatInr } from '@cfm/api/mockTalents';

export default function AdminLedgerPage() {
  const [selectedBookingId, setSelectedBookingId] = useState<string>(
    DEMO_SEEDED_BOOKINGS[0].id,
  );
  const [customInput, setCustomInput] = useState<string>(DEMO_SEEDED_BOOKINGS[0].id);

  const { data: ledger, isLoading, isError, error } = useQuery({
    queryKey: ['admin-ledger', selectedBookingId],
    queryFn: () => getBookingLedger(selectedBookingId),
    enabled: Boolean(selectedBookingId),
  });

  const handleLookup = (e: React.FormEvent) => {
    e.preventDefault();
    if (customInput.trim()) {
      setSelectedBookingId(customInput.trim());
    }
  };

  return (
    <AdminShell
      title="Double-Entry Escrow Ledger"
      subtitle="Verify balanced debit/credit journal postings per booking via GET /api/v1/admin/ledger."
    >
      {/* Booking Selector */}
      <GlassCard
        surface="1"
        className="rounded-[1rem] bg-surface-container-lowest/85 p-space-lg shadow-lg space-y-space-md"
      >
        <div className="flex flex-wrap items-center gap-2">
          {DEMO_SEEDED_BOOKINGS.map((b) => (
            <button
              key={b.id}
              type="button"
              onClick={() => {
                setSelectedBookingId(b.id);
                setCustomInput(b.id);
              }}
              className={`px-3.5 py-1.5 rounded-full font-label-md text-label-md transition-all ${
                selectedBookingId === b.id
                  ? 'bg-primary text-on-primary font-bold shadow-sm'
                  : 'bg-surface-container-low text-on-surface hover:bg-surface-container'
              }`}
            >
              {b.reference} • {b.label}
            </button>
          ))}
        </div>

        <form onSubmit={handleLookup} className="flex flex-col sm:flex-row gap-2">
          <input
            type="text"
            value={customInput}
            onChange={(e) => setCustomInput(e.target.value)}
            placeholder="Enter Booking UUID..."
            className="flex-1 px-4 py-2.5 rounded-[0.5rem] bg-surface-container-low border border-outline-variant/40 text-body-sm font-mono"
          />
          <button
            type="submit"
            className="px-6 py-2.5 rounded-full bg-primary text-on-primary font-label-md text-label-md font-bold"
          >
            Inspect Ledger
          </button>
        </form>
      </GlassCard>

      {isLoading ? (
        <GlassCard surface="1" className="p-space-xl rounded-[1rem] text-center">
          Loading financial ledger entries...
        </GlassCard>
      ) : isError ? (
        <GlassCard surface="2" className="p-space-xl rounded-[1rem] text-center text-error">
          {error instanceof Error ? error.message : 'Unable to fetch booking ledger'}
        </GlassCard>
      ) : ledger ? (
        <>
          {/* Debit/Credit Balance Summary */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-space-md">
            <GlassCard surface="1" className="p-space-lg rounded-[1rem]">
              <span className="font-label-caps text-label-caps text-secondary uppercase font-bold">
                Total Debits
              </span>
              <div className="font-headline-lg text-headline-lg text-primary font-bold mt-1">
                {formatInr(Math.round(ledger.totalDebitMinor / 100))}
              </div>
            </GlassCard>
            <GlassCard surface="1" className="p-space-lg rounded-[1rem]">
              <span className="font-label-caps text-label-caps text-secondary uppercase font-bold">
                Total Credits
              </span>
              <div className="font-headline-lg text-headline-lg text-primary font-bold mt-1">
                {formatInr(Math.round(ledger.totalCreditMinor / 100))}
              </div>
            </GlassCard>
            <GlassCard surface="2" className="p-space-lg rounded-[1rem]">
              <span className="font-label-caps text-label-caps text-secondary uppercase font-bold">
                Invariant Check
              </span>
              <div className="flex items-center gap-2 mt-2">
                <span
                  className={`material-symbols-outlined text-2xl ${
                    ledger.balanced ? 'text-primary' : 'text-error'
                  }`}
                >
                  {ledger.balanced ? 'verified' : 'warning'}
                </span>
                <span className="font-headline-sm text-headline-sm text-primary font-bold">
                  {ledger.balanced ? 'Balanced (SUM(debit) = SUM(credit))' : 'Imbalanced'}
                </span>
              </div>
            </GlassCard>
          </div>

          {/* Entries Table */}
          <GlassCard
            surface="1"
            className="rounded-[1rem] bg-surface-container-lowest/85 p-space-lg shadow-xl overflow-x-auto"
          >
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-outline-variant/30 font-label-caps text-label-caps text-secondary uppercase">
                  <th className="py-2.5 pr-4">Account</th>
                  <th className="py-2.5 pr-4">Entry Type</th>
                  <th className="py-2.5 pr-4 text-right">Debit</th>
                  <th className="py-2.5 pr-4 text-right">Credit</th>
                  <th className="py-2.5 pr-4">Description</th>
                  <th className="py-2.5">Timestamp</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-outline-variant/15 font-body-sm text-body-sm">
                {ledger.entries.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-6 text-center text-on-surface-variant">
                      No financial ledger entries recorded for this booking ID yet.
                    </td>
                  </tr>
                ) : (
                  ledger.entries.map((entry) => (
                    <tr key={entry.id}>
                      <td className="py-3 pr-4 font-mono text-xs text-primary font-semibold">
                        {entry.accountCode}
                      </td>
                      <td className="py-3 pr-4">{entry.entryType}</td>
                      <td className="py-3 pr-4 text-right font-semibold">
                        {entry.debitMinor > 0
                          ? `${formatInr(Math.round(entry.debitMinor / 100))} ${entry.currency}`
                          : '—'}
                      </td>
                      <td className="py-3 pr-4 text-right font-semibold">
                        {entry.creditMinor > 0
                          ? `${formatInr(Math.round(entry.creditMinor / 100))} ${entry.currency}`
                          : '—'}
                      </td>
                      <td className="py-3 pr-4 text-on-surface-variant">{entry.description}</td>
                      <td className="py-3 text-on-surface-variant">
                        {new Date(entry.createdAt).toLocaleString('en-IN')}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </GlassCard>
        </>
      ) : null}
    </AdminShell>
  );
}
