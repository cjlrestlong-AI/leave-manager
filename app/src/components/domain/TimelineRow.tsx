import { useMemo } from 'react';
import { cn } from '@/lib/cn';
import { Avatar } from '@/components/ui';
import { eachDay, compareISO, formatRange, type ISODate } from '@/lib/date';
import { leaveTypeMeta } from '@/domain/constants';
import { calculateDuration, formatDays } from '@/domain/duration';
import type { HolidayMap } from '@/domain/holidays';
import type { AppSettings, Employee, HalfDay, LeaveRecord } from '@/domain/types';

interface TimelineRowProps {
  employee: Employee;
  records: LeaveRecord[];
  rangeStart: ISODate;
  rangeEnd: ISODate;
  dayWidth: number;
  settings: AppSettings;
  holidayMap: HolidayMap;
  onOpenRecord: (id: string) => void;
  onClickEmployee?: (employeeId: string) => void;
}

interface Seg {
  record: LeaveRecord;
  startIdx: number;
  endIdx: number;
  startHalf: HalfDay;
  endHalf: HalfDay;
}

function halfForDay(r: LeaveRecord, day: ISODate): HalfDay {
  if (r.startDate === r.endDate) return r.startHalf;
  if (compareISO(day, r.startDate) === 0) return r.startHalf;
  if (compareISO(day, r.endDate) === 0) return r.endHalf;
  return 'full';
}

export function TimelineRow({
  employee,
  records,
  rangeStart,
  rangeEnd,
  dayWidth,
  settings,
  holidayMap,
  onOpenRecord,
  onClickEmployee,
}: TimelineRowProps) {
  const days = useMemo(() => eachDay(rangeStart, rangeEnd), [rangeStart, rangeEnd]);
  const total = days.length;

  const segments = useMemo<Seg[]>(() => {
    const out: Seg[] = [];
    let cur: Seg | null = null;
    days.forEach((d, i) => {
      const rec = records.find((r) => compareISO(d, r.startDate) >= 0 && compareISO(d, r.endDate) <= 0);
      const half = rec ? halfForDay(rec, d) : 'full';
      if (!rec) {
        if (cur) {
          out.push(cur);
          cur = null;
        }
        return;
      }
      if (cur && cur.record.id === rec.id) {
        cur.endIdx = i;
        cur.endHalf = half;
      } else {
        if (cur) out.push(cur);
        cur = { record: rec, startIdx: i, endIdx: i, startHalf: half, endHalf: half };
      }
    });
    if (cur) out.push(cur);
    return out;
  }, [days, records]);

  return (
    <div className="tl-row">
      <button
        type="button"
        className="tl-row__name"
        onClick={() => onClickEmployee?.(employee.id)}
        title={`檢視 ${employee.name} 的全年個人管理`}
      >
        <Avatar name={employee.name} seed={employee.colorSeed} size={28} />
        <div className="tl-row__id">
          <span className="tl-row__label truncate">{employee.name}</span>
          {employee.team ? <span className="tl-row__team truncate">{employee.team}</span> : null}
        </div>
      </button>
      <div className="tl-row__track" style={{ width: total * dayWidth }}>
        {segments.map((s) => {
          const meta = leaveTypeMeta(s.record.type);
          const dur = calculateDuration(s.record, settings, holidayMap);
          const leftPad = s.startHalf === 'pm' ? dayWidth / 2 : 0;
          const rightPad = s.endHalf === 'am' ? dayWidth / 2 : 0;
          const left = s.startIdx * dayWidth + leftPad;
          const width = Math.max(8, (s.endIdx - s.startIdx + 1) * dayWidth - leftPad - rightPad - 3);
          const rangeText = formatRange(s.record.startDate, s.record.endDate, 'short');
          const tooltip = `${employee.name} · ${meta.label} · ${rangeText}（${formatDays(dur)} 天）${s.record.note ? ` · ${s.record.note}` : ''}`;

          return (
            <button
              key={s.record.id}
              type="button"
              className={cn('tl-bar', `tl-bar--${s.startHalf}`, `tl-bar--end-${s.endHalf}`)}
              style={{ left, width, background: meta.hex }}
              title={tooltip}
              onClick={() => onOpenRecord(s.record.id)}
            >
              {width > 74 ? (
                <span className="tl-bar__label truncate">
                  {meta.label} · {formatDays(dur)}天
                </span>
              ) : width > 34 ? (
                <span className="tl-bar__label truncate">{meta.label}</span>
              ) : null}
            </button>
          );
        })}
      </div>
    </div>
  );
}
