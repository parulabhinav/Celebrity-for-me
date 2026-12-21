'use client';

import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CelebrityShell } from '@/components/CelebrityShell';
import { GlassCard } from '@cfm/ui/GlassCard';
import { useAuth } from '@cfm/api/AuthContext';
import {
  addAvailabilityBlock,
  addAvailabilityRule,
  deleteAvailabilityBlock,
  deleteAvailabilityRule,
  getPortalTalentAvailability,
  listAccessibleTalentProfiles,
  publishNextWeekAvailability,
} from '@cfm/api/portal';
import {
  addDaysIso,
  buildMonthGrid,
  formatDurationLabel,
  getNextWeekWindow,
  getSlotsForDate,
  isDateBlocked,
  isDateWithinNextWeek,
} from '@cfm/api/availabilityCalendar';

const ONLINE_DURATIONS = [
  { minutes: 15, label: '15 min' },
  { minutes: 30, label: '30 min' },
  { minutes: 60, label: '1 hr' },
  { minutes: 120, label: '2 hr' },
];

const OFFLINE_DURATIONS = [
  { minutes: 120, label: '2 hr' },
  { minutes: 180, label: '3 hr' },
  { minutes: 240, label: '4 hr' },
  { minutes: 300, label: '5 hr' },
];

export default function PortalAvailabilityPage() {
  const { isAuthenticated } = useAuth();
  const queryClient = useQueryClient();

  const nextWeekDefault = useMemo(() => getNextWeekWindow(), []);
  const tomorrowIso = useMemo(
    () => addDaysIso(nextWeekDefault.todayIso, 1),
    [nextWeekDefault.todayIso],
  );

  const defaultMonthParts = useMemo(() => {
    const [y, m] = nextWeekDefault.weekStartDate.split('-').map(Number);
    return { year: y!, month: (m ?? 1) - 1 };
  }, [nextWeekDefault.weekStartDate]);

  const [calendarMonth, setCalendarMonth] = useState<{ year: number; month: number }>(
    defaultMonthParts,
  );
  const [selectedDateIso, setSelectedDateIso] = useState<string>(nextWeekDefault.weekStartDate);

  const [appearanceType, setAppearanceType] = useState<'online' | 'offline'>('online');
  const [slotDurationMinutes, setSlotDurationMinutes] = useState<number>(30);
  const [startTimeLocal, setStartTimeLocal] = useState('17:00');
  const [endTimeLocal, setEndTimeLocal] = useState('21:00');
  const [location, setLocation] = useState('');
  const [timezone, setTimezone] = useState('Asia/Kolkata');

  const [blockStart, setBlockStart] = useState('');
  const [blockEnd, setBlockEnd] = useState('');
  const [blockReason, setBlockReason] = useState('Film Shoot / Travel Block');

  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const { data: profiles = [], isLoading: loadingProfiles } = useQuery({
    queryKey: ['portal-profiles'],
    queryFn: listAccessibleTalentProfiles,
    enabled: isAuthenticated,
    retry: false,
  });

  const primaryProfile = profiles.find((p) => p.isPrimary) ?? profiles[0];

  const {
    data: availability,
    isLoading: loadingAvailability,
    isError: availabilityError,
  } = useQuery({
    queryKey: ['portal-availability', primaryProfile?.id],
    queryFn: () => getPortalTalentAvailability(primaryProfile!.id),
    enabled: Boolean(primaryProfile?.id),
    retry: false,
  });

  const nextWeekWindow = availability?.nextWeekWindow ?? nextWeekDefault;
  const isPublished = Boolean(availability?.published);

  const monthCells = useMemo(
    () => buildMonthGrid(calendarMonth.year, calendarMonth.month),
    [calendarMonth.year, calendarMonth.month],
  );

  const handleAppearanceSwitch = (nextType: 'online' | 'offline') => {
    setAppearanceType(nextType);
    if (nextType === 'offline' && slotDurationMinutes < 120) {
      setSlotDurationMinutes(180);
      setStartTimeLocal('14:00');
      setEndTimeLocal('18:00');
    } else if (nextType === 'online' && slotDurationMinutes > 120) {
      setSlotDurationMinutes(30);
    }
  };

  const addRuleMutation = useMutation({
    mutationFn: async () => {
      if (!primaryProfile) throw new Error('No talent profile found');
      if (!isDateWithinNextWeek(selectedDateIso, nextWeekWindow)) {
        throw new Error(
          `Only dates inside Next Week (${nextWeekWindow.label}) can be scheduled.`,
        );
      }
      if (appearanceType === 'offline' && !location.trim()) {
        throw new Error('City / venue location is required for offline appearance slots.');
      }
      return addAvailabilityRule(primaryProfile.id, {
        specificDate: selectedDateIso,
        startTimeLocal,
        endTimeLocal,
        timezone,
        slotDurationMinutes,
        appearanceType,
        ...(appearanceType === 'offline' ? { location: location.trim() } : {}),
        isActive: true,
        isPublished: isPublished,
      });
    },
    onSuccess: () => {
      setNotice({
        type: 'success',
        text: isPublished
          ? `Added and published ${appearanceType.toUpperCase()} (${formatDurationLabel(slotDurationMinutes)}) slot for ${selectedDateIso}.`
          : `Saved draft ${appearanceType.toUpperCase()} (${formatDurationLabel(slotDurationMinutes)}) slot for ${selectedDateIso}. Click "Publish Next Week" when ready to go live.`,
      });
      if (appearanceType === 'offline') setLocation('');
      queryClient.invalidateQueries({ queryKey: ['portal-availability', primaryProfile?.id] });
      queryClient.invalidateQueries({ queryKey: ['public-talent-availability', primaryProfile?.id] });
    },
    onError: (err: unknown) => {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to save availability slot.',
      });
    },
  });

  const publishWeekMutation = useMutation({
    mutationFn: async () => {
      if (!primaryProfile) throw new Error('No talent profile found');
      return publishNextWeekAvailability(primaryProfile.id, {
        weekStartDate: nextWeekWindow.weekStartDate,
      });
    },
    onSuccess: () => {
      setNotice({
        type: 'success',
        text: `Published availability for Next Week (${nextWeekWindow.label}). Public booking calendar is now synced live.`,
      });
      queryClient.invalidateQueries({ queryKey: ['portal-availability', primaryProfile?.id] });
      queryClient.invalidateQueries({ queryKey: ['public-talent-availability', primaryProfile?.id] });
    },
    onError: (err: unknown) => {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to publish next week schedule.',
      });
    },
  });

  const deleteRuleMutation = useMutation({
    mutationFn: async (ruleId: string) => {
      if (!primaryProfile) throw new Error('No talent profile found');
      await deleteAvailabilityRule(primaryProfile.id, ruleId);
    },
    onSuccess: () => {
      setNotice({ type: 'success', text: 'Availability slot removed.' });
      queryClient.invalidateQueries({ queryKey: ['portal-availability', primaryProfile?.id] });
      queryClient.invalidateQueries({ queryKey: ['public-talent-availability', primaryProfile?.id] });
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
      setNotice({
        type: 'success',
        text: 'Blackout window recorded. Blocked dates/slots are immediately hidden on the public booking calendar.',
      });
      setBlockStart('');
      setBlockEnd('');
      queryClient.invalidateQueries({ queryKey: ['portal-availability', primaryProfile?.id] });
      queryClient.invalidateQueries({ queryKey: ['public-talent-availability', primaryProfile?.id] });
    },
    onError: (err: unknown) => {
      setNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to add blackout range.',
      });
    },
  });

  const deleteBlockMutation = useMutation({
    mutationFn: async (blockId: string) => {
      if (!primaryProfile) throw new Error('No talent profile found');
      await deleteAvailabilityBlock(primaryProfile.id, blockId);
    },
    onSuccess: () => {
      setNotice({ type: 'success', text: 'Blackout window removed and availability re-synced.' });
      queryClient.invalidateQueries({ queryKey: ['portal-availability', primaryProfile?.id] });
      queryClient.invalidateQueries({ queryKey: ['public-talent-availability', primaryProfile?.id] });
    },
  });

  const selectedDateRules = useMemo(() => {
    const allRules = availability?.rules ?? [];
    return allRules.filter((r) => r.specificDate === selectedDateIso);
  }, [availability?.rules, selectedDateIso]);

  const selectedDateSlots = useMemo(() => {
    if (!availability) return [];
    return getSlotsForDate(selectedDateIso, selectedDateRules, availability.blocks);
  }, [availability, selectedDateIso, selectedDateRules]);

  const selectedDateBlocked = useMemo(
    () => (availability ? isDateBlocked(selectedDateIso, availability.blocks) : false),
    [availability, selectedDateIso],
  );

  const nextWeekSpecificRules = useMemo(
    () =>
      (availability?.rules ?? []).filter(
        (r) =>
          r.specificDate &&
          r.specificDate >= nextWeekWindow.weekStartDate &&
          r.specificDate <= nextWeekWindow.weekEndDate,
      ),
    [availability?.rules, nextWeekWindow.weekStartDate, nextWeekWindow.weekEndDate],
  );

  const durationOptions = appearanceType === 'offline' ? OFFLINE_DURATIONS : ONLINE_DURATIONS;

  return (
    <CelebrityShell
      title="Next-Week Availability Calendar"
      subtitle="Publish your upcoming Monday–Sunday schedule. Past dates, today, and tomorrow are locked to preserve concierge SLA prep time."
    >
      {/* Prominent Next Week Publication Banner */}
      <GlassCard className="p-space-lg border border-secondary/35 bg-gradient-to-r from-secondary-fixed/40 via-surface-container-lowest/90 to-primary-fixed/30 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="px-2.5 py-0.5 rounded-full bg-secondary text-on-secondary text-[10px] font-bold uppercase tracking-wider">
              Next Week Publication Window
            </span>
            <span
              className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider ${
                isPublished
                  ? 'bg-primary-fixed text-on-primary-fixed'
                  : 'bg-error-container text-on-error-container'
              }`}
            >
              {isPublished ? 'Published Live' : 'Unpublished Draft'}
            </span>
          </div>
          <h2 className="font-display text-lg font-bold text-on-surface">
            Publishing availability for: Next Week ({nextWeekWindow.label})
          </h2>
          <p className="text-xs text-on-surface-variant">
            {isPublished
              ? 'Patrons can now book available slots in this week. Blackout dates immediately remove slots.'
              : 'Public profile shows "No slots published for next week yet." Add slots below and click Publish Next Week.'}
          </p>
        </div>

        <button
          type="button"
          disabled={!primaryProfile || publishWeekMutation.isPending}
          onClick={() => publishWeekMutation.mutate()}
          className="px-6 py-3 rounded-full bg-primary text-on-primary hover:bg-primary-container text-xs font-bold shadow-md disabled:opacity-50 shrink-0"
        >
          {publishWeekMutation.isPending
            ? 'Publishing...'
            : isPublished
              ? 'Re-Sync & Publish Next Week'
              : 'Publish Next Week'}
        </button>
      </GlassCard>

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
        <GlassCard className="p-space-xl text-center">Loading profile availability...</GlassCard>
      ) : !primaryProfile ? (
        <GlassCard className="p-space-xl text-center text-sm text-on-surface-variant">
          Create a talent profile first to configure your calendar.
        </GlassCard>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-space-lg">
          {/* Left 7 Cols: Next-Week Strip + Calendar Grid + Selected Date Preview */}
          <div className="lg:col-span-7 space-y-space-md">
            {/* Next Week 7-Day Selector */}
            <GlassCard className="p-space-lg border border-outline-variant/25 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-base font-bold text-on-surface">
                  Next Week ({nextWeekWindow.label})
                </h3>
                <span className="text-[11px] font-bold text-secondary">
                  Monday – Sunday Bookable Window
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-7 gap-2">
                {nextWeekWindow.dates.map((dateIso) => {
                  const dt = new Date(`${dateIso}T12:00:00Z`);
                  const dayShort = dt.toLocaleDateString('en-US', {
                    timeZone: 'UTC',
                    weekday: 'short',
                  });
                  const dayNum = dt.toLocaleDateString('en-US', {
                    timeZone: 'UTC',
                    day: '2-digit',
                    month: 'short',
                  });
                  const rulesForDay = nextWeekSpecificRules.filter((r) => r.specificDate === dateIso);
                  const blocked = availability ? isDateBlocked(dateIso, availability.blocks) : false;
                  const openSlots = availability
                    ? getSlotsForDate(dateIso, rulesForDay, availability.blocks)
                    : [];
                  const isSelected = dateIso === selectedDateIso;

                  return (
                    <button
                      key={dateIso}
                      type="button"
                      onClick={() => setSelectedDateIso(dateIso)}
                      className={`p-2.5 rounded-xl border text-left transition-all flex flex-col justify-between min-h-[76px] ${
                        isSelected
                          ? 'bg-primary text-on-primary border-primary shadow-md'
                          : blocked
                            ? 'bg-error-container/35 border-error/30 text-on-error-container'
                            : openSlots.length > 0
                              ? 'bg-primary-fixed/55 border-primary/30 text-on-surface'
                              : 'bg-surface-container-low border-outline-variant/25 text-on-surface hover:bg-surface-container'
                      }`}
                    >
                      <div>
                        <span className="block text-[10px] font-bold uppercase opacity-75">
                          {dayShort}
                        </span>
                        <span className="text-xs font-bold">{dayNum}</span>
                      </div>
                      <span className="text-[10px] font-bold mt-1 block">
                        {blocked
                          ? 'Blocked'
                          : openSlots.length > 0
                            ? `${openSlots.length} slot${openSlots.length === 1 ? '' : 's'}`
                            : 'No slots'}
                      </span>
                    </button>
                  );
                })}
              </div>
            </GlassCard>

            {/* Full Month Calendar (Locked outside Next Week) */}
            <GlassCard className="p-space-lg border border-outline-variant/25 space-y-space-md">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="font-display text-lg font-bold text-on-surface">
                    Month Overview
                  </h2>
                  <p className="text-xs text-on-surface-variant">
                    Past dates, today ({nextWeekWindow.todayIso}), and tomorrow ({tomorrowIso}) are disabled.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setCalendarMonth((prev) =>
                        prev.month === 0
                          ? { year: prev.year - 1, month: 11 }
                          : { year: prev.year, month: prev.month - 1 },
                      )
                    }
                    className="px-3 py-1 rounded-full bg-surface-container-low text-xs font-bold text-primary"
                  >
                    ← Prev
                  </button>
                  <span className="font-display text-sm font-bold text-primary min-w-[130px] text-center">
                    {new Date(calendarMonth.year, calendarMonth.month, 1).toLocaleDateString(
                      'en-IN',
                      { month: 'long', year: 'numeric' },
                    )}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setCalendarMonth((prev) =>
                        prev.month === 11
                          ? { year: prev.year + 1, month: 0 }
                          : { year: prev.year, month: prev.month + 1 },
                      )
                    }
                    className="px-3 py-1 rounded-full bg-surface-container-low text-xs font-bold text-primary"
                  >
                    Next →
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-7 gap-1.5 text-center text-[11px] font-bold text-on-surface-variant uppercase">
                {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
                  <div key={d} className="py-1">
                    {d}
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-7 gap-1.5">
                {monthCells.map((cell, idx) => {
                  if (!cell) return <div key={`empty-${idx}`} className="h-14" />;
                  const dayNum = Number(cell.slice(-2));
                  const inNextWeek = isDateWithinNextWeek(cell, nextWeekWindow);
                  const blocked = availability ? isDateBlocked(cell, availability.blocks) : false;
                  const rulesForDay = nextWeekSpecificRules.filter((r) => r.specificDate === cell);
                  const daySlots = availability
                    ? getSlotsForDate(cell, rulesForDay, availability.blocks)
                    : [];
                  const isSelected = cell === selectedDateIso;

                  return (
                    <button
                      key={cell}
                      type="button"
                      disabled={!inNextWeek}
                      onClick={() => setSelectedDateIso(cell)}
                      className={`h-14 rounded-lg border p-1.5 flex flex-col items-start justify-between transition-all text-left ${
                        !inNextWeek
                          ? 'bg-surface-container/30 border-outline-variant/15 text-on-surface-variant/45 cursor-not-allowed'
                          : isSelected
                            ? 'bg-primary text-on-primary border-primary shadow-md'
                            : blocked
                              ? 'bg-error-container/35 border-error/30 text-on-error-container'
                              : daySlots.length > 0
                                ? 'bg-primary-fixed/45 border-primary/25 text-on-surface hover:bg-primary-fixed/75'
                                : 'bg-surface-container-low/60 border-outline-variant/25 text-on-surface hover:bg-surface-container'
                      }`}
                    >
                      <span className="text-xs font-bold">{dayNum}</span>
                      {inNextWeek && (
                        <span className="text-[9px] font-bold uppercase truncate w-full">
                          {blocked
                            ? 'Blocked'
                            : daySlots.length > 0
                              ? `${daySlots.length} open`
                              : 'Next Wk'}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              {/* Selected Date Preview */}
              <div className="pt-3 border-t border-outline-variant/25 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-label-caps text-xs uppercase font-bold text-secondary">
                    Slots on {selectedDateIso}
                  </span>
                  <span className="text-xs text-on-surface-variant">
                    {selectedDateBlocked
                      ? 'Blocked by blackout range'
                      : `${selectedDateSlots.length} open slot(s)`}
                  </span>
                </div>
                {selectedDateBlocked ? (
                  <p className="text-xs text-error font-medium">
                    This date overlaps a blackout window and returns no bookable slots to patrons.
                  </p>
                ) : selectedDateSlots.length === 0 ? (
                  <p className="text-xs text-on-surface-variant">
                    No active slots configured for {selectedDateIso}. Add an Online or Offline slot on the right.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {selectedDateSlots.map((slot) => (
                      <div
                        key={`${slot.ruleId}-${slot.startTimeLocal}`}
                        className="p-2.5 rounded-lg bg-surface-container-low/80 border border-outline-variant/25 text-xs space-y-1"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-primary">{slot.label}</span>
                          <span className="px-2 py-0.5 rounded-full bg-secondary-fixed text-on-secondary-fixed text-[10px] font-bold uppercase">
                            {slot.appearanceType} · {formatDurationLabel(slot.durationMinutes)}
                          </span>
                        </div>
                        {slot.location && (
                          <p className="text-[11px] text-on-surface-variant">
                            Location: <strong>{slot.location}</strong>
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </GlassCard>

            {/* Saved Rules & Blackouts */}
            <GlassCard className="p-space-lg border border-outline-variant/25 space-y-3">
              <h3 className="font-display text-lg font-bold text-on-surface">
                Next-Week Slot Rules &amp; Blackout Ranges
              </h3>

              {loadingAvailability ? (
                <p className="text-xs text-on-surface-variant">Loading schedule...</p>
              ) : availabilityError ? (
                <p className="text-xs text-error">
                  Unable to load portal availability right now.
                </p>
              ) : (
                <div className="space-y-2">
                  {nextWeekSpecificRules.map((rule) => (
                    <div
                      key={rule.id}
                      className="p-3 rounded-lg bg-surface-container-low/70 border border-outline-variant/25 flex flex-wrap items-center justify-between gap-2 text-xs"
                    >
                      <div className="space-y-0.5">
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-on-surface">
                            Date: {rule.specificDate}
                          </span>
                          <span className="px-2 py-0.5 rounded-full bg-secondary-fixed text-on-secondary-fixed text-[10px] font-bold uppercase">
                            {rule.appearanceType} · {formatDurationLabel(rule.slotDurationMinutes)}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                              rule.isPublished !== false
                                ? 'bg-primary-fixed text-on-primary-fixed'
                                : 'bg-surface-container-high text-on-surface-variant'
                            }`}
                          >
                            {rule.isPublished !== false ? 'Published' : 'Draft'}
                          </span>
                        </div>
                        <p className="text-on-surface-variant">
                          {rule.startTimeLocal.slice(0, 5)} – {rule.endTimeLocal.slice(0, 5)} ({rule.timezone})
                          {rule.location ? ` · Location: ${rule.location}` : ''}
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={deleteRuleMutation.isPending}
                        onClick={() => deleteRuleMutation.mutate(rule.id)}
                        className="px-3 py-1 rounded-full bg-error-container text-on-error-container font-bold text-[11px]"
                      >
                        Remove
                      </button>
                    </div>
                  ))}

                  {(availability?.blocks ?? []).map((block) => (
                    <div
                      key={block.id}
                      className="p-3 rounded-lg bg-error-container/30 border border-error/25 flex flex-wrap items-center justify-between gap-2 text-xs"
                    >
                      <div>
                        <span className="font-bold text-on-error-container uppercase">
                          Blackout ({block.blockType})
                        </span>
                        <p className="text-on-surface-variant">
                          {new Date(block.startAt).toLocaleString()} → {new Date(block.endAt).toLocaleString()}
                        </p>
                        {block.reason && (
                          <p className="text-[11px] text-on-surface-variant">
                            Private Reason: {block.reason}
                          </p>
                        )}
                      </div>
                      {block.blockType === 'manual_blackout' && (
                        <button
                          type="button"
                          disabled={deleteBlockMutation.isPending}
                          onClick={() => deleteBlockMutation.mutate(block.id)}
                          className="px-3 py-1 rounded-full bg-error-container text-on-error-container font-bold text-[11px]"
                        >
                          Remove
                        </button>
                      )}
                    </div>
                  ))}

                  {nextWeekSpecificRules.length === 0 &&
                    (availability?.blocks.length ?? 0) === 0 && (
                      <p className="text-xs text-on-surface-variant">
                        No slots configured for Next Week ({nextWeekWindow.label}) yet. Add slots on the right and publish.
                      </p>
                    )}
                </div>
              )}
            </GlassCard>
          </div>

          {/* Right 5 Cols: Add Slot Form + Blackout Form */}
          <div className="lg:col-span-5 space-y-space-md">
            <GlassCard className="p-space-lg border border-outline-variant/25 space-y-space-md">
              <h2 className="font-display text-lg font-bold text-on-surface">
                Add Next-Week Slot
              </h2>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  addRuleMutation.mutate();
                }}
                className="space-y-3"
              >
                <div>
                  <label className="block text-[11px] font-bold uppercase text-on-surface-variant mb-1">
                    Date (Next Week Only: {nextWeekWindow.weekStartDate} to {nextWeekWindow.weekEndDate})
                  </label>
                  <input
                    type="date"
                    required
                    min={nextWeekWindow.weekStartDate}
                    max={nextWeekWindow.weekEndDate}
                    value={selectedDateIso}
                    onChange={(e) => setSelectedDateIso(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg bg-surface-container-low border border-outline-variant/40 text-sm"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold uppercase text-on-surface-variant mb-1">
                    Appearance Type
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => handleAppearanceSwitch('online')}
                      className={`py-2 rounded-lg text-xs font-bold border ${
                        appearanceType === 'online'
                          ? 'bg-secondary text-on-secondary border-secondary'
                          : 'bg-surface-container-low text-on-surface-variant border-outline-variant/30'
                      }`}
                    >
                      Online (Video / Chat)
                    </button>
                    <button
                      type="button"
                      onClick={() => handleAppearanceSwitch('offline')}
                      className={`py-2 rounded-lg text-xs font-bold border ${
                        appearanceType === 'offline'
                          ? 'bg-secondary text-on-secondary border-secondary'
                          : 'bg-surface-container-low text-on-surface-variant border-outline-variant/30'
                      }`}
                    >
                      Offline (In-Person Event)
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-bold uppercase text-on-surface-variant mb-1">
                    Slot Duration {appearanceType === 'offline' ? '(2–5 Hours Required)' : '(15 min – 2 hr)'}
                  </label>
                  <select
                    value={slotDurationMinutes}
                    onChange={(e) => setSlotDurationMinutes(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-lg bg-surface-container-low border border-outline-variant/40 text-sm"
                  >
                    {durationOptions.map((opt) => (
                      <option key={opt.minutes} value={opt.minutes}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                {appearanceType === 'offline' && (
                  <div>
                    <label className="block text-[11px] font-bold uppercase text-on-surface-variant mb-1">
                      City / Venue Location
                    </label>
                    <input
                      type="text"
                      required
                      value={location}
                      onChange={(e) => setLocation(e.target.value)}
                      placeholder="e.g., HICC Novotel, Hyderabad"
                      className="w-full px-3 py-2 rounded-lg bg-surface-container-low border border-outline-variant/40 text-sm"
                    />
                  </div>
                )}

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold uppercase text-on-surface-variant mb-1">
                      Start Time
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
                      End Time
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

                <div>
                  <label className="block text-[11px] font-bold uppercase text-on-surface-variant mb-1">
                    Timezone (IANA)
                  </label>
                  <input
                    type="text"
                    required
                    value={timezone}
                    onChange={(e) => setTimezone(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg bg-surface-container-low border border-outline-variant/40 text-sm"
                  />
                </div>

                <button
                  type="submit"
                  disabled={addRuleMutation.isPending}
                  className="w-full py-3 rounded-full bg-primary text-on-primary text-xs font-bold shadow-md disabled:opacity-60"
                >
                  {addRuleMutation.isPending
                    ? 'Saving Slot...'
                    : isPublished
                      ? 'Save Slot to Published Week'
                      : 'Add Draft Slot for Next Week'}
                </button>
              </form>
            </GlassCard>

            <GlassCard className="p-space-lg border border-outline-variant/25 space-y-space-md">
              <h2 className="font-display text-lg font-bold text-on-surface">
                Add Blackout Date / Time Range
              </h2>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  addBlockMutation.mutate();
                }}
                className="space-y-3"
              >
                <div className="grid grid-cols-1 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold uppercase text-on-surface-variant mb-1">
                      Start Date &amp; Time
                    </label>
                    <input
                      type="datetime-local"
                      required
                      value={blockStart}
                      onChange={(e) => setBlockStart(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg bg-surface-container-low border border-outline-variant/40 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold uppercase text-on-surface-variant mb-1">
                      End Date &amp; Time
                    </label>
                    <input
                      type="datetime-local"
                      required
                      value={blockEnd}
                      onChange={(e) => setBlockEnd(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg bg-surface-container-low border border-outline-variant/40 text-sm"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-[11px] font-bold uppercase text-on-surface-variant mb-1">
                    Private Reason
                  </label>
                  <input
                    type="text"
                    value={blockReason}
                    onChange={(e) => setBlockReason(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg bg-surface-container-low border border-outline-variant/40 text-sm"
                  />
                </div>
                <button
                  type="submit"
                  disabled={addBlockMutation.isPending}
                  className="w-full py-2.5 rounded-full bg-secondary text-on-secondary text-xs font-bold"
                >
                  {addBlockMutation.isPending ? 'Recording Blackout...' : 'Block Time Range'}
                </button>
              </form>
            </GlassCard>
          </div>
        </div>
      )}
    </CelebrityShell>
  );
}
