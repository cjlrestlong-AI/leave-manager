import { useEffect, useMemo, useRef, useState } from 'react';
import { PageHeader } from '@/components/PageHeader';
import { TimelineRow } from '@/components/domain/TimelineRow';
import { Button, SegmentedControl, DateField, EmptyState, Select } from '@/components/ui';
import { useApp } from '@/state/AppContext';
import { useDerived } from '@/domain/selectors';
import { useLeaveEditor } from '@/state/LeaveEditor';
import {
  eachDay,
  addMonths,
  startOfMonth,
  endOfMonth,
  isWeekend,
  formatDisplay,
  isValidISODate,
  type ISODate,
} from '@/lib/date';
import { useHashRoute } from '@/router/useHashRoute';
import { cn } from '@/lib/cn';

const NAME_W = 192;

type RangeMode = 'month' | 'quarter' | 'half' | 'year' | 'custom';

export function TimelinePage() {
  const { data, today, readOnly } = useApp();
  const derived = useDerived(data, today);
  const editor = useLeaveEditor();
  const { query, navigate } = useHashRoute();
  const scrollRef = useRef<HTMLDivElement>(null);

  const focusParam = query.get('focus');
  const validFocus = focusParam && isValidISODate(focusParam) ? (focusParam as ISODate) : null;

  const [mode, setMode] = useState<RangeMode>('quarter');
  const [teamFilter, setTeamFilter] = useState<string>('all');
  const [customStart, setCustomStart] = useState<ISODate>(startOfMonth(today));
  const [customEnd, setCustomEnd] = useState<ISODate>(endOfMonth(addMonths(today, 3)));

  const curYear = Number(today.slice(0, 4));
  const dayWidth = mode === 'year' ? 22 : mode === 'half' ? 30 : 42;

  const rangeStart: ISODate =
    mode === 'month'
      ? startOfMonth(today)
      : mode === 'quarter'
        ? startOfMonth(today)
        : mode === 'half'
          ? startOfMonth(today)
          : mode === 'year'
            ? (`${curYear}-01-01` as ISODate)
            : customStart;

  const rangeEnd: ISODate =
    mode === 'month'
      ? endOfMonth(today)
      : mode === 'quarter'
        ? endOfMonth(addMonths(today, 2))
        : mode === 'half'
          ? endOfMonth(addMonths(today, 5))
          : mode === 'year'
            ? (`${curYear}-12-31` as ISODate)
            : customEnd;

  const days = useMemo(() => eachDay(rangeStart, rangeEnd), [rangeStart, rangeEnd]);
  const total = days.length;

  const teams = useMemo(() => {
    const set = new Set<string>();
    for (const e of derived.employees) {
      if (e.team) set.add(e.team);
    }
    return [...set].sort((a, b) => a.localeCompare(b, 'zh-Hant-HK'));
  }, [derived.employees]);

  const visibleEmployees = useMemo(() => {
    if (teamFilter === 'all') return derived.employees;
    return derived.employees.filter((e) => (e.team ?? '') === teamFilter);
  }, [derived.employees, teamFilter]);

  const conflictDates = useMemo(() => {
    const s = new Set<string>();
    for (const seg of derived.conflicts) for (const d of seg.dates) s.add(d);
    return s;
  }, [derived.conflicts]);

  const atLimitDates = useMemo(() => {
    const s = new Set<string>();
    for (const seg of derived.allFlagged) {
      if (seg.severity === 'at') for (const d of seg.dates) s.add(d);
    }
    return s;
  }, [derived.allFlagged]);

  const todayIdx = days.findIndex((d) => d === today);

  function scrollToDate(target: ISODate) {
    const idx = days.findIndex((d) => d === target);
    if (idx >= 0 && scrollRef.current) {
      const left = Math.max(0, idx * dayWidth - 160);
      scrollRef.current.scrollTo({ left, behavior: 'smooth' });
    }
  }

  useEffect(() => {
    if (validFocus) {
      if (validFocus < rangeStart || validFocus > rangeEnd) {
        setMode('year');
      } else {
        scrollToDate(validFocus);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [validFocus, rangeStart, rangeEnd]);

  function onOpen(id: string) {
    const rec = derived.leaves.find((r) => r.id === id);
    if (rec) editor.open({ draft: rec });
  }

  return (
    <div className="page">
      <PageHeader
        title="時間軸甘特圖"
        description="橫向檢視團隊休假重疊與每日人數熱度 · 點擊同事姓名可直達全年個人管理"
        actions={
          !readOnly ? (
            <Button variant="primary" iconLeft="plus" onClick={() => editor.open()}>
              登錄假單
            </Button>
          ) : null
        }
      />

      <div className="cal-toolbar">
        <div className="tl-toolbar-left">
          <SegmentedControl
            value={mode}
            onChange={(v) => setMode(v as RangeMode)}
            options={[
              { value: 'month', label: '本月' },
              { value: 'quarter', label: '未來 3 月' },
              { value: 'half', label: '半年' },
              { value: 'year', label: `${curYear} 全年` },
              { value: 'custom', label: '自訂' },
            ]}
          />
          {todayIdx >= 0 ? (
            <Button variant="ghost" size="sm" onClick={() => scrollToDate(today)}>
              定位今天
            </Button>
          ) : null}
        </div>

        <div className="tl-toolbar-right">
          {teams.length > 0 ? (
            <Select
              label=""
              value={teamFilter}
              onChange={setTeamFilter}
              options={[{ value: 'all', label: '全部部門' }, ...teams.map((t) => ({ value: t, label: t }))]}
            />
          ) : null}
          {mode === 'custom' ? (
            <div className="tl-custom">
              <DateField label="" value={customStart} onChange={setCustomStart} />
              <span className="tl-custom__sep">至</span>
              <DateField label="" value={customEnd} onChange={setCustomEnd} />
            </div>
          ) : null}
        </div>
      </div>

      <div className="tl">
        <div className="tl__scroll" ref={scrollRef}>
          <div className="tl__inner" style={{ width: NAME_W + total * dayWidth }}>
            {/* ── 日期標頭 ── */}
            <div className="tl__head" style={{ left: 0 }}>
              <div className="tl__head-name" style={{ width: NAME_W }}>
                同事（{visibleEmployees.length}）
              </div>
              <div className="tl__head-track" style={{ width: total * dayWidth }}>
                {days.map((d, i) => {
                  const weekend = isWeekend(d);
                  const isMonthStart = d.slice(8, 10) === '01' || i === 0;
                  const holiday = derived.holidayMap.get(d);
                  return (
                    <div
                      key={d}
                      className={cn(
                        'tl__day',
                        weekend && 'tl__day--we',
                        d === today && 'tl__day--today',
                        holiday && 'tl__day--holiday',
                        i > 0 && days[i - 1].slice(0, 7) !== d.slice(0, 7) && 'tl__day--monthstart',
                      )}
                      style={{ width: dayWidth }}
                      title={holiday ? `${formatDisplay(d, 'md')} · ${holiday.name}` : formatDisplay(d, 'md')}
                    >
                      {isMonthStart ? <span className="tl__month">{Number(d.slice(5, 7))}月</span> : null}
                      <span className="tl__daynum tnum">{Number(d.slice(8, 10))}</span>
                      {holiday ? <span className="tl__holi" /> : null}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* ── 每日請假人數熱度列 ── */}
            <div className="tl__heat">
              <div className="tl__heat-label" style={{ width: NAME_W }}>
                當日休假人數
              </div>
              <div className="tl__heat-track" style={{ width: total * dayWidth }}>
                {days.map((d) => {
                  const count = derived.index.get(d)?.distinct ?? 0;
                  const isOver = conflictDates.has(d);
                  const isAt = !isOver && atLimitDates.has(d);
                  return (
                    <div
                      key={d}
                      className={cn(
                        'tl__heat-cell tnum',
                        count > 0 && 'has-count',
                        isAt && 'is-at',
                        isOver && 'is-over',
                      )}
                      style={{ width: dayWidth }}
                      title={`${formatDisplay(d, 'md')}：${count} 人休假（上限 ${data.settings.overlapThreshold} 人）`}
                    >
                      {count > 0 ? count : ''}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* ── 背景直條 ── */}
            <div className="tl__bg" style={{ left: NAME_W, width: total * dayWidth }}>
              {days.map((d) => (
                <div
                  key={d}
                  className={cn(
                    'tl__col',
                    isWeekend(d) && 'tl__col--we',
                    derived.holidayMap.get(d) && 'tl__col--holiday',
                    conflictDates.has(d) && 'tl__col--conflict',
                    !conflictDates.has(d) && atLimitDates.has(d) && 'tl__col--atlimit',
                    d === today && 'tl__col--today',
                  )}
                  style={{ width: dayWidth }}
                />
              ))}
              {todayIdx >= 0 ? (
                <div className="tl__today-line" style={{ left: todayIdx * dayWidth + dayWidth / 2 }} />
              ) : null}
            </div>

            {/* ── 同事列 ── */}
            <div className="tl__rows">
              {visibleEmployees.length === 0 ? (
                <div className="tl__empty">
                  <EmptyState icon="employees" title="沒有符合條件的同事" description="請先新增同事或調整部門篩選。" />
                </div>
              ) : (
                visibleEmployees.map((e) => (
                  <TimelineRow
                    key={e.id}
                    employee={e}
                    records={derived.leaves.filter((r) => r.employeeId === e.id)}
                    rangeStart={rangeStart}
                    rangeEnd={rangeEnd}
                    dayWidth={dayWidth}
                    settings={data.settings}
                    holidayMap={derived.holidayMap}
                    onOpenRecord={onOpen}
                    onClickEmployee={(empId) => navigate('annual', { emp: empId, year: String(curYear) })}
                  />
                ))
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
