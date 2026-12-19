'use client';

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CelebrityShell } from '@/components/CelebrityShell';
import { GlassCard } from '@cfm/ui/GlassCard';
import { useAuth } from '@cfm/api/AuthContext';
import {
  addAvailabilityBlock,
  addAvailabilityRule,
  getPublicTalentAvailability,
  listAccessibleTalentProfiles,
} from '@cfm/api/portal';

const DAYS_OF_WEEK = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
];

export default function PortalAvailabilityPage() {
  const { isAuthenticated } = useAuth();
  const queryClient = useQueryClient();

  const { data: profiles = [], isLoading: loadingProfiles } = useQuery({
    queryKey: ['portal-profiles'],
    queryFn: listAccessibleTalentProfiles,
    enabled: isAuthenticated,
    retry: false,
  });

  const primaryProfile = profiles.find((p) => p.isPrimary) ?? profiles[0];

  const {
    data: availability,
    isError: availabilityUnavailable,
    isLoading: loadingAvailability,
  } = useQuery({
    queryKey: ['portal-availability', primaryProfile?.id],
    queryFn: () => getPublicTalentAvailability(primaryProfile!.id),
    enabled: Boolean(primaryProfile?.id),
    retry: false,
  });

  const [dayOfWeek, setDayOfWeek] = useState(1);
  const [startTimeLocal, setStartTimeLocal] = useState('17:00');
  const [endTimeLocal, setEndTimeLocal] = useState('21:00');
  const [timezone, setTimezone] = useState('Asia/Kolkata');

  const [blockStart, setBlockStart] = useState('');
  const [blockEnd, setBlockEnd] = useState('');
  const [blockReason, setBlockReason] = useState('Film Shoot / Travel Block');

  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const addRuleMutation = useMutation({
    mutationFn: async () => {
      if (!primaryProfile) throw new Error('No talent profile found');
      return addAvailabilityRule(primaryProfile.id, {
        dayOfWeek,
        startTimeLocal,
        endTimeLocal,
        timezone,
        isActive: true,
      });
    },
    onSuccess: () => {
      setNotice({
        type: 'success',
        text: `Added weekly ${DAYS_OF_WEEK[dayOfWeek]} slot (${startTimeLocal}–${endTimeLocal} ${timezone}).`,
      });
      queryClient.invalidateQueries({ queryKey: ['portal-availability', primaryProfile?.id] });
    },
    onError: (err: unknown) => {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to save weekly rule.',
      });
    },
  });

  const addBlockMutation = useMutation({
    mutationFn: async () => {
      if (!primaryProfile) throw new Error('No talent profile found');
      if (!blockStart || !blockEnd) {
        throw new Error('Select both start and end date/time for blackout.');
      }
      return addAvailabilityBlock(primaryProfile.id, {
        startAt: new Date(blockStart).toISOString(),
        endAt: new Date(blockEnd).toISOString(),
        reason: blockReason.trim() || undefined,
      });
    },
    onSuccess: () => {
      setNotice({ type: 'success', text: 'Blackout window recorded on your schedule.' });
      setBlockStart('');
      setBlockEnd('');
      queryClient.invalidateQueries({ queryKey: ['portal-availability', primaryProfile?.id] });
    },
    onError: (err: unknown) => {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to add blackout range.',
      });
    },
  });

  return (
    <CelebrityShell
      title="Weekly Availability & Blackout Windows"
      subtitle="Define recurring concierge windows and block shoot dates or travel periods."
    >
      {notice && (
        <div
          className={`p-space-md rounded-xl border text-sm font-medium ${
            notice.type === 'success'
              ? 'bg-primary-fixed/80 border-primary/30 text-on-primary-fixed'
              : 'bg-error-container border-error/30 text-on-error-container'
          }`}
        >
          {notice.text}
        </div>
      )}

      {loadingProfiles ? (
        <GlassCard className="p-space-xl text-center font-body-sm text-on-surface-variant">
          Loading studio availability...
        </GlassCard>
      ) : !primaryProfile ? (
        <GlassCard className="p-space-xl text-center font-body-sm text-on-surface-variant">
          No talent profile attached to manage availability.
        </GlassCard>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-space-lg">
          {/* Forms */}
          <div className="lg:col-span-6 space-y-space-lg">
            <GlassCard className="p-space-lg border border-outline-variant/25 space-y-space-md">
              <h2 className="font-display text-xl font-bold text-on-surface">
                Add Weekly Availability Window
              </h2>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  setNotice(null);
                  addRuleMutation.mutate();
                }}
                className="space-y-3"
              >
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold uppercase text-on-surface-variant mb-1">
                      Day of Week
                    </label>
                    <select
                      value={dayOfWeek}
                      onChange={(e) => setDayOfWeek(Number(e.target.value))}
                      className="w-full px-3 py-2 rounded-lg bg-surface-container-low border border-outline-variant/40 text-sm"
                    >
                      {DAYS_OF_WEEK.map((day, idx) => (
                        <option key={day} value={idx}>
                          {day}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold uppercase text-on-surface-variant mb-1">
                      Timezone
                    </label>
                    <select
                      value={timezone}
                      onChange={(e) => setTimezone(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg bg-surface-container-low border border-outline-variant/40 text-sm"
                    >
                      <option value="Asia/Kolkata">Asia/Kolkata (IST)</option>
                      <option value="Asia/Dubai">Asia/Dubai (GST)</option>
                      <option value="Europe/London">Europe/London</option>
                      <option value="America/New_York">America/New_York</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold uppercase text-on-surface-variant mb-1">
                      Start Time (24h)
                    </label>
                    <input
                      type="time"
                      required
                      value={startTimeLocal}
                      onChange={(e) => setStartTimeLocal(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg bg-surface-container-low border border-outline-variant/40 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold uppercase text-on-surface-variant mb-1">
                      End Time (24h)
                    </label>
                    <input
                      type="time"
                      required
                      value={endTimeLocal}
                      onChange={(e) => setEndTimeLocal(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg bg-surface-container-low border border-outline-variant/40 text-sm"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={addRuleMutation.isPending}
                  className="px-5 py-2.5 rounded-full bg-secondary text-on-secondary text-xs font-bold"
                >
                  {addRuleMutation.isPending ? 'Saving...' : 'Add Weekly Slot'}
                </button>
              </form>
            </GlassCard>

            <GlassCard className="p-space-lg border border-outline-variant/25 space-y-space-md">
              <h2 className="font-display text-xl font-bold text-on-surface">
                Add Blackout / Blocked Range
              </h2>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  setNotice(null);
                  addBlockMutation.mutate();
                }}
                className="space-y-3"
              >
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold uppercase text-on-surface-variant mb-1">
                      Block Start
                    </label>
                    <input
                      type="datetime-local"
                      required
                      value={blockStart}
                      onChange={(e) => setBlockStart(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg bg-surface-container-low border border-outline-variant/40 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold uppercase text-on-surface-variant mb-1">
                      Block End
                    </label>
                    <input
                      type="datetime-local"
                      required
                      value={blockEnd}
                      onChange={(e) => setBlockEnd(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg bg-surface-container-low border border-outline-variant/40 text-xs"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-[11px] font-bold uppercase text-on-surface-variant mb-1">
                    Internal Reason
                  </label>
                  <input
                    type="text"
                    value={blockReason}
                    onChange={(e) => setBlockReason(e.target.value)}
                    placeholder="International schedule / Film outdoor shoot"
                    className="w-full px-3 py-2 rounded-lg bg-surface-container-low border border-outline-variant/40 text-sm"
                  />
                </div>
                <button
                  type="submit"
                  disabled={addBlockMutation.isPending}
                  className="px-5 py-2.5 rounded-full bg-surface-container-high text-on-surface hover:bg-secondary hover:text-on-secondary text-xs font-bold transition-colors"
                >
                  {addBlockMutation.isPending ? 'Blocking...' : 'Block Dates'}
                </button>
              </form>
            </GlassCard>
          </div>

          {/* Current Schedule Display */}
          <div className="lg:col-span-6 space-y-space-lg">
            <GlassCard className="p-space-lg border border-outline-variant/25 space-y-space-md">
              <h2 className="font-display text-xl font-bold text-on-surface">
                Published Schedule Preview
              </h2>

              {loadingAvailability ? (
                <p className="text-sm text-on-surface-variant">Loading schedule rules...</p>
              ) : availabilityUnavailable ? (
                <div className="p-4 rounded-lg bg-secondary-container/40 border border-secondary/30 text-xs text-on-surface-variant">
                  Public availability preview becomes visible after Trust & Safety approves your KYC dossier. Any weekly rules or blackout ranges you add above are stored immediately on your profile.
                </div>
              ) : (
                <>
                  <div className="space-y-2">
                    <h3 className="font-label-caps text-xs uppercase tracking-wider font-bold text-secondary">
                      Active Weekly Rules ({availability?.rules.length ?? 0})
                    </h3>
                    {availability?.rules.length === 0 ? (
                      <p className="text-xs text-on-surface-variant">No weekly rules published yet.</p>
                    ) : (
                      <div className="space-y-2">
                        {availability?.rules.map((rule) => (
                          <div
                            key={rule.id}
                            className="p-3 rounded-lg bg-surface-container-low/70 border border-outline-variant/25 flex items-center justify-between text-xs"
                          >
                            <span className="font-bold text-on-surface">
                              {DAYS_OF_WEEK[rule.dayOfWeek] ?? `Day ${rule.dayOfWeek}`}
                            </span>
                            <span className="font-mono text-secondary font-semibold">
                              {rule.startTimeLocal.slice(0, 5)} – {rule.endTimeLocal.slice(0, 5)} ({rule.timezone})
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="space-y-2 pt-3 border-t border-outline-variant/25">
                    <h3 className="font-label-caps text-xs uppercase tracking-wider font-bold text-secondary">
                      Upcoming Blackouts ({availability?.blocks.length ?? 0})
                    </h3>
                    {availability?.blocks.length === 0 ? (
                      <p className="text-xs text-on-surface-variant">No blackout dates configured.</p>
                    ) : (
                      <div className="space-y-2">
                        {availability?.blocks.map((block) => (
                          <div
                            key={block.id}
                            className="p-3 rounded-lg bg-error-container/30 border border-error/20 text-xs space-y-0.5"
                          >
                            <p className="font-bold text-on-surface uppercase tracking-wider text-[10px]">
                              {block.blockType.replace(/_/g, ' ')}
                            </p>
                            <p className="text-on-surface-variant">
                              {new Date(block.startAt).toLocaleString()} →{' '}
                              {new Date(block.endAt).toLocaleString()}
                            </p>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </>
              )}
            </GlassCard>
          </div>
        </div>
      )}
    </CelebrityShell>
  );
}
