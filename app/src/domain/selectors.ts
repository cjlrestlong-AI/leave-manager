import { useMemo } from 'react';
import { buildHolidayMap, type HolidayMap } from '@/domain/holidays';
import { buildOccupancyIndex, makeWorkdayPredicate, type OccupancyIndex } from '@/domain/occupancy';
import { detectConflicts, type ConflictSegment } from '@/domain/conflict';
import { buildReminders, type Reminder } from '@/domain/reminders';
import { calculateDuration, calculateDurationInRange, roundHalf } from '@/domain/duration';
import { expandRecordToDays } from '@/domain/occupancy';
import { liveEmployees, liveRecords } from '@/domain/leave';
import type { AppData, AppSettings, Employee, HalfDay, LeaveRecord, LeaveTypeId } from '@/domain/types';

export interface DerivedData {
  employees: Employee[];
  leaves: LeaveRecord[];
  employeeById: Map<string, Employee>;
  holidayMap: HolidayMap;
  index: OccupancyIndex;
  /** 超過門檻的衝突段 */
  conflicts: ConflictSegment[];
  /** 含「剛好等於門檻」的段（用於「已達上限」提示） */
  allFlagged: ConflictSegment[];
  reminders: Reminder[];
  isWorkday: (date: string) => boolean;
  today: string;
}

/**
 * 從原始資料衍生出所有視圖需要的結果。
 * 全部走 useMemo，資料量小，欄位一改即可即時反映到月曆／時間軸／看板。
 */
export function useDerived(data: AppData, today: string): DerivedData {
  return useMemo(() => {
    const employees = liveEmployees(data.employees);
    const leaves = liveRecords(data.leaves);
    const employeeById = new Map(employees.map((e) => [e.id, e]));

    const years = new Set<number>();
    const curYear = Number(today.slice(0, 4));
    years.add(curYear - 1);
    years.add(curYear);
    years.add(curYear + 1);
    for (const r of leaves) {
      years.add(Number(r.startDate.slice(0, 4)));
      years.add(Number(r.endDate.slice(0, 4)));
    }
    const holidayMap = buildHolidayMap(years, data.holidays);

    const occOpts = {
      excludeWeekends: data.settings.excludeWeekends,
      excludeHolidays: data.settings.excludeHolidays,
    };
    const index = buildOccupancyIndex(leaves, holidayMap, occOpts);
    const isWorkday = makeWorkdayPredicate(holidayMap, occOpts);

    const baseOpts = {
      workdaysOnly: data.settings.conflictWorkdaysOnly,
      includeAtThreshold: false,
      isWorkday,
    };
    const conflicts = detectConflicts(index, data.settings.overlapThreshold, baseOpts);
    const allFlagged = detectConflicts(index, data.settings.overlapThreshold, {
      ...baseOpts,
      includeAtThreshold: true,
    });

    const reminders = buildReminders({
      records: leaves,
      employees,
      holidays: holidayMap,
      settings: data.settings,
      conflicts,
      today,
    });

    return {
      employees,
      leaves,
      employeeById,
      holidayMap,
      index,
      conflicts,
      allFlagged,
      reminders,
      isWorkday,
      today,
    };
  }, [data, today]);
}

/** 某人在某日期區間內的請假總天數（精確按區間切分，跨月跨年不重複計算） */
export function employeeDaysInRange(
  records: readonly LeaveRecord[],
  employeeId: string,
  start: string,
  end: string,
  settings: AppSettings,
  holidays: HolidayMap,
): number {
  let total = 0;
  for (const r of records) {
    if (r.employeeId !== employeeId) continue;
    if (r.endDate < start || r.startDate > end) continue;
    total += calculateDurationInRange(r, start, end, settings, holidays);
  }
  return roundHalf(total);
}

/** 某人在指定年月的請假天數（跨月假單只計該月部分） */
export function employeeDaysInMonth(
  records: readonly LeaveRecord[],
  employeeId: string,
  yearMonth: string,
  settings: AppSettings,
  holidays: HolidayMap,
): number {
  const [y, m] = yearMonth.split('-').map(Number);
  const monthStart = `${yearMonth}-01`;
  const monthEnd = lastDayOfMonth(y, m);
  return employeeDaysInRange(records, employeeId, monthStart, monthEnd, settings, holidays);
}

export interface AnnualDayEntry {
  recordId: string;
  type: LeaveTypeId;
  half: HalfDay;
}

export interface EmployeeAnnualSummary {
  year: number;
  totalDays: number;
  usedDays: number;
  plannedDays: number;
  annualTotal: number;
  annualUsed: number;
  annualPlanned: number;
  byMonth: number[];
  byType: Record<LeaveTypeId, number>;
  records: LeaveRecord[];
  dayMap: Map<string, AnnualDayEntry[]>;
  conflictCount: number;
}

/** 計算某位同事在指定年度的全年統計、12 個月分佈、假別佔比與逐日對照表 */
export function employeeAnnualSummary(
  records: readonly LeaveRecord[],
  employeeId: string,
  year: number,
  settings: AppSettings,
  holidays: HolidayMap,
  today: string,
  conflicts: readonly ConflictSegment[] = [],
): EmployeeAnnualSummary {
  const yStart = `${year}-01-01`;
  const yEnd = `${year}-12-31`;

  const byType: Record<LeaveTypeId, number> = {
    annual: 0,
    sick: 0,
    compensatory: 0,
    maternity: 0,
    paternity: 0,
    bereavement: 0,
    unpaid: 0,
    other: 0,
  };
  const byMonth = Array.from({ length: 12 }, () => 0);
  const dayMap = new Map<string, AnnualDayEntry[]>();

  const empRecords = records
    .filter((r) => r.employeeId === employeeId && r.endDate >= yStart && r.startDate <= yEnd)
    .sort((a, b) => a.startDate.localeCompare(b.startDate));

  let totalDays = 0;
  let usedDays = 0;
  let plannedDays = 0;
  let annualTotal = 0;
  let annualUsed = 0;
  let annualPlanned = 0;

  for (const r of empRecords) {
    const yearDur = calculateDurationInRange(r, yStart, yEnd, settings, holidays);
    totalDays += yearDur;
    byType[r.type] = roundHalf(byType[r.type] + yearDur);

    const usedEnd = today < yEnd ? today : yEnd;
    const usedDur = yStart <= usedEnd ? calculateDurationInRange(r, yStart, usedEnd, settings, holidays) : 0;
    const plannedDur = roundHalf(Math.max(0, yearDur - usedDur));
    usedDays += usedDur;
    plannedDays += plannedDur;

    if (r.type === 'annual') {
      annualTotal += yearDur;
      annualUsed += usedDur;
      annualPlanned += plannedDur;
    }

    // 逐月精確切分
    for (let m = 1; m <= 12; m++) {
      const ym = `${year}-${String(m).padStart(2, '0')}`;
      const mStart = `${ym}-01`;
      const mEnd = lastDayOfMonth(year, m);
      if (r.endDate < mStart || r.startDate > mEnd) continue;
      byMonth[m - 1] = roundHalf(byMonth[m - 1] + calculateDurationInRange(r, mStart, mEnd, settings, holidays));
    }

    // 逐日索引（給 12 個月年曆熱力圖使用）
    const expanded = expandRecordToDays(r);
    for (const d of expanded) {
      if (d.date < yStart || d.date > yEnd) continue;
      const list = dayMap.get(d.date) ?? [];
      list.push({ recordId: r.id, type: r.type, half: d.half });
      dayMap.set(d.date, list);
    }
  }

  const conflictCount = conflicts.filter(
    (c) => c.endDate >= yStart && c.startDate <= yEnd && c.employeeIds.includes(employeeId),
  ).length;

  void calculateDuration;

  return {
    year,
    totalDays: roundHalf(totalDays),
    usedDays: roundHalf(usedDays),
    plannedDays: roundHalf(plannedDays),
    annualTotal: roundHalf(annualTotal),
    annualUsed: roundHalf(annualUsed),
    annualPlanned: roundHalf(annualPlanned),
    byMonth,
    byType,
    records: empRecords,
    dayMap,
    conflictCount,
  };
}

function lastDayOfMonth(y: number, m: number): string {
  const d = new Date(y, m, 0); // m+1 月的前一天 = 當月最後一天（m 為 1-12）
  return `${y}-${String(m).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
