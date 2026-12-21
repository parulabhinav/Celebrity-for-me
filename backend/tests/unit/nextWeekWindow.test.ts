import { describe, expect, it } from 'vitest';
import {
  evaluateDateAvailability,
  getNextWeekWindow,
} from '../../src/modules/catalog/nextWeekWindow.js';

describe('Phase 16 Unit: nextWeekWindow calculation & blackout evaluation', () => {
  it('starts next week on Monday 7 days away when today is Monday', () => {
    const monday = new Date('2026-12-21T10:00:00+05:30'); // Monday Dec 21, 2026
    const win = getNextWeekWindow(monday, 'Asia/Kolkata');
    expect(win.todayIso).toBe('2026-12-21');
    expect(win.weekStartDate).toBe('2026-12-28');
    expect(win.weekEndDate).toBe('2027-01-03');
    expect(win.dates).toHaveLength(7);
    expect(win.dates.every((d) => d > win.todayIso)).toBe(true);
  });

  it('starts next week tomorrow (Monday) when today is Sunday', () => {
    const sunday = new Date('2026-12-20T15:00:00+05:30'); // Sunday Dec 20, 2026
    const win = getNextWeekWindow(sunday, 'Asia/Kolkata');
    expect(win.todayIso).toBe('2026-12-20');
    expect(win.weekStartDate).toBe('2026-12-21');
    expect(win.weekEndDate).toBe('2026-12-27');
  });

  it('starts next week on upcoming Monday from mid-week (Wednesday / Saturday)', () => {
    const wed = new Date('2026-12-23T11:00:00+05:30'); // Wed Dec 23 -> next Mon Dec 28
    const sat = new Date('2026-12-26T11:00:00+05:30'); // Sat Dec 26 -> next Mon Dec 28
    expect(getNextWeekWindow(wed, 'Asia/Kolkata').weekStartDate).toBe('2026-12-28');
    expect(getNextWeekWindow(sat, 'Asia/Kolkata').weekStartDate).toBe('2026-12-28');
  });

  it('filters out blocked slots and returns explicit reasons for blackouts vs unpublished dates', () => {
    const win = getNextWeekWindow(new Date('2026-12-21T10:00:00+05:30'), 'Asia/Kolkata');
    const ruleId = '00000000-0000-4000-8000-000000000001';

    const rules = [
      {
        id: ruleId,
        dayOfWeek: 1,
        specificDate: '2026-12-28',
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
        startAt: '2026-12-28T17:30:00+05:30',
        endAt: '2026-12-28T20:30:00+05:30',
      },
    ];

    const blockedRes = evaluateDateAvailability({
      dateIso: '2026-12-28',
      window: win,
      rules,
      blocks,
      weekExplicitlyPublished: true,
    });
    expect(blockedRes.isBlocked).toBe(true);
    expect(blockedRes.slots).toEqual([]);
    expect(blockedRes.reason).toBe('Date is blocked by celebrity');

    const unpublishedRes = evaluateDateAvailability({
      dateIso: '2026-12-29',
      window: win,
      rules,
      blocks: [],
      weekExplicitlyPublished: true,
    });
    expect(unpublishedRes.isBlocked).toBe(false);
    expect(unpublishedRes.slots).toEqual([]);
    expect(unpublishedRes.reason).toBe('No availability published for this date');

    const todayRes = evaluateDateAvailability({
      dateIso: '2026-12-21',
      window: win,
      rules,
      blocks: [],
      weekExplicitlyPublished: true,
    });
    expect(todayRes.slots).toEqual([]);
    expect(todayRes.reason).toBe('Past dates and today cannot be booked');
  });
});
