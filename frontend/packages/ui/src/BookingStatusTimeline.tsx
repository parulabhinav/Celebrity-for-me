import React from 'react';
import type { BookingStatusHistoryItem } from '@cfm/api/bookings';

const STATUS_META: Record<
  string,
  { label: string; badgeClass: string; icon: string }
> = {
  pending_payment: {
    label: 'Pending Payment',
    badgeClass: 'bg-secondary-container/70 text-on-secondary-container',
    icon: 'hourglass_top',
  },
  awaiting_talent_response: {
    label: 'Awaiting Talent Response',
    badgeClass: 'bg-secondary-fixed text-on-secondary-fixed',
    icon: 'schedule_send',
  },
  accepted: {
    label: 'Accepted by Talent',
    badgeClass: 'bg-primary-fixed text-on-primary-fixed-variant',
    icon: 'verified',
  },
  in_progress: {
    label: 'Session In Progress',
    badgeClass: 'bg-primary-fixed text-on-primary-fixed',
    icon: 'forum',
  },
  delivered: {
    label: 'Delivered • Inspecting',
    badgeClass: 'bg-primary-fixed-dim text-on-primary-fixed',
    icon: 'inventory_2',
  },
  completed: {
    label: 'Completed & Settled',
    badgeClass: 'bg-primary text-on-primary',
    icon: 'check_circle',
  },
  rejected: {
    label: 'Declined • Refunded',
    badgeClass: 'bg-error-container text-on-error-container',
    icon: 'cancel',
  },
  cancelled: {
    label: 'Cancelled',
    badgeClass: 'bg-surface-container-high text-on-surface-variant',
    icon: 'block',
  },
  expired: {
    label: 'Expired • Auto-Refunded',
    badgeClass: 'bg-error-container text-on-error-container',
    icon: 'timer_off',
  },
};

export function BookingStatusBadge({ status }: { status: string }) {
  const meta = STATUS_META[status] ?? {
    label: status.replace(/_/g, ' '),
    badgeClass: 'bg-surface-container-high text-on-surface-variant',
    icon: 'info',
  };

  return (
    <span
      className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full font-label-caps text-label-caps uppercase font-bold ${meta.badgeClass}`}
    >
      <span className="material-symbols-outlined text-[14px]">{meta.icon}</span>
      <span>{meta.label}</span>
    </span>
  );
}

export function formatStatusLabel(status: string | null): string {
  if (!status) return 'Created';
  return STATUS_META[status]?.label ?? status.replace(/_/g, ' ');
}

export function BookingStatusTimeline({
  history,
}: {
  history: BookingStatusHistoryItem[];
}) {
  if (!history || history.length === 0) {
    return (
      <p className="font-body-sm text-body-sm text-on-surface-variant">
        No status transitions recorded yet.
      </p>
    );
  }

  return (
    <div className="space-y-space-md">
      {history.map((entry, idx) => {
        const isLast = idx === history.length - 1;
        return (
          <div key={entry.id} className="flex items-start gap-space-md">
            <div className="flex flex-col items-center">
              <div
                className={`w-8 h-8 rounded-full flex items-center justify-center shadow-sm ${
                  isLast
                    ? 'bg-secondary text-on-secondary'
                    : 'bg-primary text-on-primary'
                }`}
              >
                <span className="material-symbols-outlined text-[16px]">
                  {isLast ? 'radio_button_checked' : 'done'}
                </span>
              </div>
              {!isLast && <div className="w-0.5 h-10 bg-primary/30 my-1" />}
            </div>
            <div className="space-y-0.5 pt-0.5 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-label-md text-label-md font-bold text-on-surface">
                  {entry.from_status
                    ? `${formatStatusLabel(entry.from_status)} → ${formatStatusLabel(entry.to_status)}`
                    : formatStatusLabel(entry.to_status)}
                </span>
                <span className="px-2 py-0.5 rounded-full bg-surface-container-high text-on-surface-variant font-label-caps text-[10px] uppercase font-bold">
                  {entry.to_status}
                </span>
                <span className="font-label-caps text-[10px] text-secondary uppercase font-semibold">
                  by {entry.actor_type}
                </span>
              </div>
              <p className="font-body-sm text-body-sm text-on-surface-variant">
                {new Date(entry.created_at).toLocaleString('en-IN', {
                  dateStyle: 'medium',
                  timeStyle: 'short',
                })}
                {entry.reason ? ` — ${entry.reason}` : ''}
              </p>
            </div>
          </div>
        );
      })}
    </div>
  );
}
