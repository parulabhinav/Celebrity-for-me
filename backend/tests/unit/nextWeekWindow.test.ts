import { describe, expect, it } from 'vitest';
import {
  evaluateDateAvailability,
  getNextWeekWindow,
} from '../../src/modules/catalog/nextWeekWindow.js';

describe('Phase 16/18 Unit: Rolling 7-day & Mon-Sun window calculation + blackout evaluation', () => {
  it('computes ROLLING_7_DAYS starting tomorrow (Tue 22 Dec -> Wed 23 Dec .. Tue 29 Dec)', () => {
    const tue = new Date('2026-12-22T10:00:00+05:30');
    const win = getNextWeekWindow(tue, 'Asia/Kolkata', 'ROLLING_7_DAYS');
    expect(win.mode).toBe('ROLLING_7_DAYS');
    expect(win.todayIso).toBe('2026-12-22');
    expect(win.weekStartDate).toBe('2026-12-23');
    expect(win.weekEndDate).toBe('2026-12-29');
    expect(win.dates).toEqual([
      '2026-12-23',
      '2026-12-24',
      '2026-12-25',
      '2026-12-26',
      '2026-12-27',
      '2026-12-28',
      '2026-12-29',
    ]);
    expect(win.dates.every((d) => d > win.todayIso)).toBe(true);
  });

  it('NEXT_MON_SUN mode starts next week on Monday 7 days away when today is Monday', () => {
    const monday = new Date('2026-12-21T10:00:00+05:30');
    const win = getNextWeekWindow(monday, 'Asia/Kolkata', 'NEXT_MON_SUN');
    expect(win.todayIso).toBe('2026-12-21');
    expect(win.weekStartDate).toBe('2026-12-28');
    expect(win.weekEndDate).toBe('2027-01-03');
    expect(win.dates).toHaveLength(7);
    expect(win.dates.every((d) => d > win.todayIso)).toBe(true);
  });

  it('NEXT_MON_SUN mode starts next week tomorrow (Monday) when today is Sunday', () => {
    const sunday = new Date('2026-12-20T15:00:00+05:30');
    const win = getNextWeekWindow(sunday, 'Asia/Kolkata', 'NEXT_MON_SUN');
    expect(win.todayIso).toBe('2026-12-20');
    expect(win.weekStartDate).toBe('2026-12-21');
    expect(win.weekEndDate).toBe('2026-12-27');
  });

  it('filters out blocked slots and returns explicit reasons for blackouts, today, yesterday, and unpublished dates', () => {
    const win = getNextWeekWindow(new Date('2026-12-22T10:00:00+05:30'), 'Asia/Kolkata', 'ROLLING_7_DAYS');
    const ruleId = '00000000-0000-4000-8000-000000000001';

    const rules = [
      {
        id: ruleId,
        dayOfWeek: 3,
        specificDate: '2026-12-23',
        startTimeLocal: '18:00:00',
        endTimeLocal: '20:00:00',
        timezone: 'Asia/Kolkata',
        slotDurationMinutes: 60,
        appearanceType: 'online' as const,
        location: null,
        isPublished: true,
      },
    ];

    const blocks = [
      {
        id: '00000000-0000-4000-8000-000000000002',
        blockType: 'manual_blackout',
        startAt: '2026-12-23T17:30:00+05:30',
        endAt: '2026-12-23T20:30:00+05:30',
      },
    ];

    const blockedRes = evaluateDateAvailability({
      dateIso: '2026-12-23',
      window: win,
      rules,
      blocks,
      weekExplicitlyPublished: true,
    });
    expect(blockedRes.isBlocked).toBe(true);
    expect(blockedRes.slots).toEqual([]);
    expect(blockedRes.reason).toBe('Date is blocked by celebrity');

    const unpublishedRes = evaluateDateAvailability({
      dateIso: '2026-12-24',
      window: win,
      rules,
      blocks: [],
      weekExplicitlyPublished: true,
    });
    expect(unpublishedRes.isBlocked).toBe(false);
    expect(unpublishedRes.slots).toEqual([]);
    expect(unpublishedRes.reason).toBe('No availability published for this date');

    const todayRes = evaluateDateAvailability({
      dateIso: '2026-12-22',
      window: win,
      rules,
      blocks: [],
      weekExplicitlyPublished: true,
    });
    expect(todayRes.slots).toEqual([]);
    expect(todayRes.reason).toBe('Past dates and today cannot be booked');

    const yesterdayRes = evaluateDateAvailability({
      dateIso: '2026-12-21',
      window: win,
      rules,
      blocks: [],
      weekExplicitlyPublished: true,
    });
    expect(yesterdayRes.slots).toEqual([]);
    expect(yesterdayRes.reason).toBe('Past dates and today cannot be booked');
  });
});
