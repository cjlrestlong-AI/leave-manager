import { describe, it, expect } from 'vitest';
import { calculateDurationInRange } from '../duration';
import { employeeAnnualSummary, employeeDaysInMonth } from '../selectors';
import { DEFAULT_SETTINGS, type LeaveRecord } from '../types';
import { buildHolidayMap } from '../holidays';

function makeLeave(overrides: Partial<LeaveRecord>): LeaveRecord {
  return {
    id: 'lv-1',
    employeeId: 'emp-1',
    startDate: '2026-03-30',
    endDate: '2026-04-02',
    startHalf: 'full',
    endHalf: 'full',
    type: 'annual',
    note: null,
    rev: 1,
    updatedAt: '2026-01-01T00:00:00Z',
    deletedAt: null,
    ...overrides,
  };
}

describe('calculateDurationInRange & employeeAnnualSummary', () => {
  const holidays = buildHolidayMap([2026], []);

  it('splits cross-month leaves accurately without double-counting', () => {
    // 2026-03-30 (Mon), 03-31 (Tue), 04-01 (Wed), 04-02 (Thu) = 4 workdays
    const rec = makeLeave({ startDate: '2026-03-30', endDate: '2026-04-02' });
    expect(calculateDurationInRange(rec, '2026-03-01', '2026-03-31', DEFAULT_SETTINGS, holidays)).toBe(2);
    expect(calculateDurationInRange(rec, '2026-04-01', '2026-04-30', DEFAULT_SETTINGS, holidays)).toBe(2);

    expect(employeeDaysInMonth([rec], 'emp-1', '2026-03', DEFAULT_SETTINGS, holidays)).toBe(2);
    expect(employeeDaysInMonth([rec], 'emp-1', '2026-04', DEFAULT_SETTINGS, holidays)).toBe(2);
  });

  it('computes annual summary by month, by type, used vs planned', () => {
    const records = [
      makeLeave({ id: 'lv-1', startDate: '2026-03-30', endDate: '2026-04-02', type: 'annual' }), // 2 in Mar + 2 in Apr
      makeLeave({ id: 'lv-2', startDate: '2026-06-10', endDate: '2026-06-10', startHalf: 'am', endHalf: 'am', type: 'sick' }), // 0.5 in Jun
    ];
    const summary = employeeAnnualSummary(records, 'emp-1', 2026, DEFAULT_SETTINGS, holidays, '2026-05-01', []);
    expect(summary.totalDays).toBe(4.5);
    expect(summary.usedDays).toBe(4);
    expect(summary.plannedDays).toBe(0.5);
    expect(summary.annualTotal).toBe(4);
    expect(summary.byMonth[2]).toBe(2); // March
    expect(summary.byMonth[3]).toBe(2); // April
    expect(summary.byMonth[5]).toBe(0.5); // June
    expect(summary.byType.annual).toBe(4);
    expect(summary.byType.sick).toBe(0.5);
    expect(summary.dayMap.get('2026-06-10')?.[0]?.half).toBe('am');
  });
});
