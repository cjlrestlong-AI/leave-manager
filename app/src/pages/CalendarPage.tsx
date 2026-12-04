import { useEffect, useMemo, useState } from 'react';
import { PageHeader } from '@/components/PageHeader';
import { DayCell } from '@/components/domain/DayCell';
import { Button, Icon, SegmentedControl, Badge, Avatar, EmptyState, Select, Drawer } from '@/components/ui';
import { useApp } from '@/state/AppContext';
import { useDerived } from '@/domain/selectors';
import { useLeaveEditor } from '@/state/LeaveEditor';
import { LEAVE_TYPES, leaveTypeMeta } from '@/domain/constants';
import { calculateDuration, formatDays } from '@/domain/duration';
import { buildOccupancyIndex } from '@/domain/occupancy';
import {
  formatDisplay,
  formatRange,
  startOfMonth,
  endOfMonth,
  startOfWeek,
  eachDay,
  addMonths,
  addDays,
  compareISO,
  isValidISODate,
  type ISODate,
} from '@/lib/date';
import { useHashRoute } from '@/router/useHashRoute';
import type { LeaveTypeId } from '@/domain/types';

const WEEKDAYS = ['日', '一', '二', '三', '四', '五', '六'];

export function CalendarPage() {
  const { data, today, readOnly } = useApp();
  const derived = useDerived(data, today);
  const editor = useLeaveEditor();
  const { query, navigate } = useHashRoute();

  const focusParam = query.get('focus');
  const validFocus = focusParam && isValidISODate(focusParam) ? (focusParam as ISODate) : null;

  const [cursor, setCursor] = useState<ISODate>(() => startOfMonth(validFocus ?? today));
  const [focusedDate, setFocusedDate] = useState<ISODate | null>(validFocus);
  const [selectedDay, setSelectedDay] = useState<ISODate | null>(validFocus);
  const [mobileView, setMobileView] = useState<'grid' | 'list'>('grid');

  // 篩選條件
  const [teamFilter, setTeamFilter] = useState<string>('all');
  const [empFilter, setEmpFilter] = useState<string>('all');
  const [typeFilter, setTypeFilter] = useState<LeaveTypeId | 'all'>('all');
  const [onlyRisk, setOnlyRisk] = useState(false);

  useEffect(() => {
    if (validFocus) {
      setCursor(startOfMonth(validFocus));
      setFocusedDate(validFocus);
      setSelectedDay(validFocus);
    }
  }, [validFocus]);

  const teams = useMemo(() => {
    const set = new Set<string>();
    for (const e of derived.employees) {
      if (e.team) set.add(e.team);
    }
    return [...set].sort((a, b) => a.localeCompare(b, 'zh-Hant-HK'));
  }, [derived.employees]);

  const filteredLeaves = useMemo(() => {
    return derived.leaves.filter((r) => {
      if (typeFilter !== 'all' && r.type !== typeFilter) return false;
      if (empFilter !== 'all' && r.employeeId !== empFilter) return false;
      if (teamFilter !== 'all') {
        const emp = derived.employeeById.get(r.employeeId);
        if ((emp?.team ?? '') !== teamFilter) return false;
      }
      return true;
    });
  }, [derived.leaves, derived.employeeById, teamFilter, empFilter, typeFilter]);

  const filteredIndex = useMemo(() => {
    const hasFilter = teamFilter !== 'all' || empFilter !== 'all' || typeFilter !== 'all';
    if (!hasFilter) return derived.index;
    return buildOccupancyIndex(filteredLeaves, derived.holidayMap, {
      excludeWeekends: data.settings.excludeWeekends,
      excludeHolidays: data.settings.excludeHolidays,
    });
  }, [teamFilter, empFilter, typeFilter, derived.index, filteredLeaves, derived.holidayMap, data.settings]);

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

  const monthStart = startOfMonth(cursor);
  const monthEnd = endOfMonth(cursor);
  const gridStart = startOfWeek(monthStart);
  const cells = useMemo(() => eachDay(gridStart, addDays(gridStart, 41)), [gridStart]);

  const monthLeaves = useMemo(
    () =>
      filteredLeaves
        .filter((r) => compareISO(r.endDate, monthStart) >= 0 && compareISO(r.startDate, monthEnd) <= 0)
        .sort((a, b) => compareISO(a.startDate, b.startDate)),
    [filteredLeaves, monthStart, monthEnd],
  );

  const selectedDayRecords = useMemo(() => {
    if (!selectedDay) return [];
    return filteredLeaves
      .filter((r) => compareISO(r.startDate, selectedDay) <= 0 && compareISO(selectedDay, r.endDate) <= 0)
      .sort((a, b) => compareISO(a.startDate, b.startDate));
  }, [selectedDay, filteredLeaves]);

  const hasActiveFilter = teamFilter !== 'all' || empFilter !== 'all' || typeFilter !== 'all' || onlyRisk;

  function onPick(date: ISODate) {
    setSelectedDay(date);
    setFocusedDate(date);
  }

  function onOpen(id: string) {
    const rec = derived.leaves.find((r) => r.id === id);
    if (rec) editor.open({ draft: rec });
  }

  function clearFilters() {
    setTeamFilter('all');
    setEmpFilter('all');
    setTypeFilter('all');
    setOnlyRisk(false);
  }

  return (
    <div className={`page cal-page cal-page--${mobileView}`}>
      <PageHeader
        title="團隊月曆"
        description={`${cursor.slice(0, 4)} 年 ${Number(cursor.slice(5, 7))} 月 · 共 ${monthLeaves.length} 筆休假`}
        actions={
          !readOnly ? (
            <Button variant="primary" iconLeft="plus" onClick={() => editor.open({ defaultStart: selectedDay ?? undefined })}>
              登錄假單
            </Button>
          ) : null
        }
      />

      <div className="cal-toolbar">
        <div className="cal-nav">
          <button type="button" className="icon-btn" aria-label="上個月" onClick={() => setCursor((c) => addMonths(c, -1))}>
            <Icon name="chevronLeft" size={18} />
          </button>
          <span className="cal-nav__month tnum">
            {cursor.slice(0, 4)} 年 {Number(cursor.slice(5, 7))} 月
          </span>
          <button type="button" className="icon-btn" aria-label="下個月" onClick={() => setCursor((c) => addMonths(c, 1))}>
            <Icon name="chevronRight" size={18} />
          </button>
          <button
            type="button"
            className="btn btn--ghost btn--sm"
            onClick={() => {
              setCursor(startOfMonth(today));
              setFocusedDate(today);
            }}
          >
            回到今天
          </button>
        </div>

        <div className="cal-filters">
          {teams.length > 0 ? (
            <Select
              label=""
              value={teamFilter}
              onChange={setTeamFilter}
              options={[{ value: 'all', label: '全部部門' }, ...teams.map((t) => ({ value: t, label: t }))]}
            />
          ) : null}
          <Select
            label=""
            value={empFilter}
            onChange={setEmpFilter}
            options={[
              { value: 'all', label: '全部同事' },
              ...derived.employees.map((e) => ({ value: e.id, label: e.name })),
            ]}
          />
          <Select
            label=""
            value={typeFilter}
            onChange={(v) => setTypeFilter(v as LeaveTypeId | 'all')}
            options={[
              { value: 'all', label: '全部假別' },
              ...LEAVE_TYPES.map((t) => ({ value: t.id, label: t.label })),
            ]}
          />
          <button
            type="button"
            className={onlyRisk ? 'chip chip--clickable is-active' : 'chip chip--clickable'}
            onClick={() => setOnlyRisk((v) => !v)}
          >
            <Icon name="warning" size={13} />
            只看預警日
          </button>
          {hasActiveFilter ? (
            <Button variant="ghost" size="sm" onClick={clearFilters}>
              重設
            </Button>
          ) : null}
        </div>

        <div className="cal-mobile-toggle">
          <SegmentedControl
            size="sm"
            value={mobileView}
            onChange={(v) => setMobileView(v as 'grid' | 'list')}
            options={[
              { value: 'grid', label: '月曆' },
              { value: 'list', label: '本月清單' },
            ]}
          />
        </div>
      </div>

      <div className="cal-view cal-view--grid">
        <div className="cal-weekdays">
          {WEEKDAYS.map((w) => (
            <span key={w} className="cal-weekday">
              {w}
            </span>
          ))}
        </div>
        <div className="cal-grid">
          {cells.map((d) => {
            const isConflict = conflictDates.has(d);
            const isAtLimit = atLimitDates.has(d);
            const dimmedByRisk = onlyRisk && !isConflict && !isAtLimit;
            return (
              <div key={d} className={dimmedByRisk ? 'cal-cell-dim' : undefined}>
                <DayCell
                  date={d}
                  occupancy={filteredIndex.get(d) ?? null}
                  holiday={derived.holidayMap.get(d) ?? null}
                  isToday={d === today}
                  inMonth={d.slice(0, 7) === cursor.slice(0, 7)}
                  conflict={isConflict}
                  atLimit={isAtLimit}
                  focused={focusedDate === d}
                  threshold={data.settings.overlapThreshold}
                  employeeById={derived.employeeById}
                  onPickDate={onPick}
                  onOpenRecord={onOpen}
                />
              </div>
            );
          })}
        </div>
      </div>

      <div className="cal-view cal-view--list">
        {monthLeaves.length === 0 ? (
          <EmptyState icon="leaves" title="本月沒有休假紀錄" />
        ) : (
          <ul className="month-list">
            {monthLeaves.map((r) => {
              const meta = leaveTypeMeta(r.type);
              const emp = derived.employeeById.get(r.employeeId);
              const days = calculateDuration(r, data.settings, derived.holidayMap);
              return (
                <li key={r.id} className="month-list__item" onClick={() => !readOnly && onOpen(r.id)}>
                  <span className="month-list__bar" style={{ background: meta.hex }} />
                  <Avatar name={emp?.name ?? ''} seed={emp?.colorSeed ?? 0} size={28} />
                  <span className="month-list__name truncate">{emp?.name ?? '（已移除同事）'}</span>
                  <Badge tone="neutral">{meta.label}</Badge>
                  <span className="month-list__range tnum">{formatRange(r.startDate, r.endDate, 'short')}</span>
                  <span className="month-list__days tnum">{formatDays(days)} 天</span>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {/* ── 單日詳情抽屜 ── */}
      <Drawer
        open={selectedDay !== null}
        onClose={() => setSelectedDay(null)}
        title={selectedDay ? formatDisplay(selectedDay, 'long') : ''}
        width={420}
        label="當日休假詳情"
      >
        {selectedDay ? (
          <div className="day-detail">
            <div className="day-detail__status">
              {derived.holidayMap.get(selectedDay) ? (
                <Badge tone="info">公眾假期：{derived.holidayMap.get(selectedDay)?.name}</Badge>
              ) : null}
              {conflictDates.has(selectedDay) ? (
                <Badge tone="danger">
                  超標預警：{(derived.index.get(selectedDay)?.distinct ?? 0)} / {data.settings.overlapThreshold} 人
                </Badge>
              ) : atLimitDates.has(selectedDay) ? (
                <Badge tone="warn">
                  已達上限：{(derived.index.get(selectedDay)?.distinct ?? 0)} / {data.settings.overlapThreshold} 人
                </Badge>
              ) : (
                <Badge tone="ok">當日 {selectedDayRecords.length} 人休假</Badge>
              )}
            </div>

            {selectedDayRecords.length === 0 ? (
              <EmptyState icon="check" title="這天沒有人請假" description="全員正常出勤。" />
            ) : (
              <div className="day-detail__list">
                {selectedDayRecords.map((r) => {
                  const emp = derived.employeeById.get(r.employeeId);
                  const meta = leaveTypeMeta(r.type);
                  const dur = calculateDuration(r, data.settings, derived.holidayMap);
                  return (
                    <div key={r.id} className="day-detail__item">
                      <span className="day-detail__bar" style={{ background: meta.hex }} />
                      <div className="day-detail__body">
                        <div className="day-detail__top">
                          <Avatar name={emp?.name ?? '?'} seed={emp?.colorSeed ?? 0} size={28} />
                          <div className="day-detail__who">
                            <span className="day-detail__name">{emp?.name ?? '（已移除同事）'}</span>
                            <span className="day-detail__team">{emp?.team ?? '未分組'}</span>
                          </div>
                          <span className="type-tag" style={{ ['--chip-color' as string]: meta.hex }}>
                            {meta.label}
                          </span>
                        </div>
                        <div className="day-detail__meta tnum">
                          <span>{formatRange(r.startDate, r.endDate, 'md')}</span>
                          <span>·</span>
                          <strong>{formatDays(dur)} 天</strong>
                        </div>
                        {r.note ? <div className="day-detail__note">{r.note}</div> : null}
                        <div className="day-detail__item-actions">
                          {emp ? (
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => {
                                setSelectedDay(null);
                                navigate('annual', { emp: emp.id, year: selectedDay.slice(0, 4) });
                              }}
                            >
                              全年記錄
                            </Button>
                          ) : null}
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => {
                              setSelectedDay(null);
                              editor.open({ draft: r });
                            }}
                          >
                            {readOnly ? '檢視' : '編輯假單'}
                          </Button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {!readOnly ? (
              <div className="day-detail__foot">
                <Button
                  variant="primary"
                  block
                  iconLeft="plus"
                  onClick={() => {
                    const d = selectedDay;
                    setSelectedDay(null);
                    editor.open({ defaultStart: d });
                  }}
                >
                  在 {formatDisplay(selectedDay, 'md')} 登錄假單
                </Button>
              </div>
            ) : null}
          </div>
        ) : null}
      </Drawer>
    </div>
  );
}
