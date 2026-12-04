import { useEffect, useMemo, useState } from 'react';
import { PageHeader } from '@/components/PageHeader';
import { Avatar, Badge, Button, EmptyState, Icon } from '@/components/ui';
import { useApp } from '@/state/AppContext';
import { useDerived, employeeAnnualSummary } from '@/domain/selectors';
import { useLeaveEditor } from '@/state/LeaveEditor';
import { LEAVE_TYPES, leaveTypeMeta } from '@/domain/constants';
import { calculateDuration, formatDays } from '@/domain/duration';
import { halfLabel, isSingleDay } from '@/domain/leave';
import {
  compareISO,
  dayOfWeek,
  diffDays,
  eachDay,
  endOfMonth,
  formatDisplay,
  formatRange,
  isWeekend,
  type ISODate,
} from '@/lib/date';
import { downloadCSV } from '@/lib/download';
import { useHashRoute } from '@/router/useHashRoute';
import { cn } from '@/lib/cn';

const MONTH_LABELS = ['1月', '2月', '3月', '4月', '5月', '6月', '7月', '8月', '9月', '10月', '11月', '12月'];
const WEEKDAY_SHORT = ['日', '一', '二', '三', '四', '五', '六'];

export function AnnualPage() {
  const { data, today, readOnly, getAnnualQuota, setEmployeeAnnualQuota, quotas, quotaDefaults } = useApp();
  const derived = useDerived(data, today);
  const editor = useLeaveEditor();
  const { query, navigate } = useHashRoute();

  const currentYear = Number(today.slice(0, 4));
  const currentMonth = Number(today.slice(5, 7));

  const empParam = query.get('emp');
  const yearParam = Number(query.get('year'));

  const [selectedEmpId, setSelectedEmpId] = useState<string>(() => {
    if (empParam && derived.employeeById.has(empParam)) return empParam;
    return derived.employees[0]?.id ?? '';
  });
  const [year, setYear] = useState<number>(() =>
    Number.isFinite(yearParam) && yearParam >= 2020 && yearParam <= 2035 ? yearParam : currentYear,
  );
  const [editingQuota, setEditingQuota] = useState(false);
  const [quotaDraft, setQuotaDraft] = useState('');

  useEffect(() => {
    if (empParam && derived.employeeById.has(empParam)) {
      setSelectedEmpId(empParam);
    } else if (!selectedEmpId && derived.employees.length > 0) {
      setSelectedEmpId(derived.employees[0].id);
    } else if (selectedEmpId && !derived.employeeById.has(selectedEmpId) && derived.employees.length > 0) {
      setSelectedEmpId(derived.employees[0].id);
    }
  }, [empParam, derived.employeeById, derived.employees, selectedEmpId]);

  useEffect(() => {
    if (Number.isFinite(yearParam) && yearParam >= 2020 && yearParam <= 2035) {
      setYear(yearParam);
    }
  }, [yearParam]);

  const employee = derived.employeeById.get(selectedEmpId) ?? derived.employees[0] ?? null;

  const availableYears = useMemo(() => {
    const set = new Set<number>([currentYear - 1, currentYear, currentYear + 1, year]);
    for (const r of derived.leaves) {
      set.add(Number(r.startDate.slice(0, 4)));
      set.add(Number(r.endDate.slice(0, 4)));
    }
    return [...set].sort((a, b) => a - b);
  }, [currentYear, year, derived.leaves]);

  const summary = useMemo(() => {
    if (!employee) return null;
    return employeeAnnualSummary(
      derived.leaves,
      employee.id,
      year,
      data.settings,
      derived.holidayMap,
      today,
      derived.conflicts,
    );
  }, [employee, derived.leaves, year, data.settings, derived.holidayMap, today, derived.conflicts]);

  const annualQuota = employee ? getAnnualQuota(employee.id, year) : quotaDefaults.annual;
  const hasCustomQuota = employee ? `${employee.id}:${year}` in quotas : false;
  const remainingAnnual = summary ? Math.round((annualQuota - summary.annualTotal) * 2) / 2 : annualQuota;
  const usedRatio = annualQuota > 0 && summary ? Math.min(1, summary.annualTotal / annualQuota) : 0;

  const quotaAlert = useMemo(() => {
    if (!summary) return null;
    if (remainingAnnual < 0) {
      return {
        tone: 'danger' as const,
        text: `年假已超出配額 ${formatDays(Math.abs(remainingAnnual))} 天`,
      };
    }
    if (year === currentYear && currentMonth >= 10 && remainingAnnual >= 3) {
      return {
        tone: 'warn' as const,
        text: `年底將近，尚餘 ${formatDays(remainingAnnual)} 天年假未排休`,
      };
    }
    if (remainingAnnual <= 2 && annualQuota > 0) {
      return {
        tone: 'info' as const,
        text: `年假配額即將用完（剩餘 ${formatDays(remainingAnnual)} 天）`,
      };
    }
    return {
      tone: 'ok' as const,
      text: `年假配額充裕（尚餘 ${formatDays(remainingAnnual)} 天）`,
    };
  }, [summary, remainingAnnual, year, currentYear, currentMonth, annualQuota]);

  const typeBreakdown = useMemo(() => {
    if (!summary) return [];
    return LEAVE_TYPES.map((t) => ({
      ...t,
      days: summary.byType[t.id] ?? 0,
    }))
      .filter((x) => x.days > 0)
      .sort((a, b) => b.days - a.days);
  }, [summary]);

  const maxMonthDays = useMemo(() => {
    if (!summary) return 1;
    return Math.max(1, ...summary.byMonth);
  }, [summary]);

  function selectEmployee(id: string) {
    setSelectedEmpId(id);
    setEditingQuota(false);
    navigate('annual', { emp: id, year: String(year) });
  }

  function changeYear(nextYear: number) {
    setYear(nextYear);
    setEditingQuota(false);
    if (employee) {
      navigate('annual', { emp: employee.id, year: String(nextYear) });
    }
  }

  function startEditQuota() {
    setQuotaDraft(String(annualQuota));
    setEditingQuota(true);
  }

  function commitQuota() {
    if (!employee) return;
    const val = Number(quotaDraft);
    if (Number.isFinite(val) && val >= 0 && val <= 100) {
      setEmployeeAnnualQuota(employee.id, year, val);
    }
    setEditingQuota(false);
  }

  function exportPersonalCSV() {
    if (!employee || !summary) return;
    const headers = ['同事', '部門', '假別', '開始日', '結束日', '時段', '天數', '狀態', '備註'];
    const rows = summary.records.map((r) => {
      const meta = leaveTypeMeta(r.type);
      const dur = calculateDuration(r, data.settings, derived.holidayMap);
      const st =
        compareISO(r.endDate, today) < 0
          ? '已結束'
          : compareISO(r.startDate, today) <= 0
            ? '休假中'
            : '即將休假';
      const halfText = isSingleDay(r.startDate, r.endDate)
        ? halfLabel(r.startHalf)
        : `${halfLabel(r.startHalf)} → ${halfLabel(r.endHalf)}`;
      return [employee.name, employee.team ?? '', meta.label, r.startDate, r.endDate, halfText, dur, st, r.note ?? ''];
    });
    downloadCSV(`${employee.name}-${year}年度假單.csv`, headers, rows);
  }

  if (derived.employees.length === 0) {
    return (
      <div className="page">
        <PageHeader title="年度個人管理" description="檢視每位同事全年的休假節奏、額度使用與假別分佈" />
        <EmptyState
          icon="employees"
          title="尚未建立同事名單"
          description="先在「同事」頁面新增成員，即可在此檢視個人全年的假期熱力圖與額度管理。"
          actions={
            <Button variant="primary" onClick={() => navigate('employees')}>
              前往同事名單
            </Button>
          }
        />
      </div>
    );
  }

  const ringRadius = 46;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringOffset = ringCircumference * (1 - usedRatio);

  return (
    <div className="page annual-page">
      <PageHeader
        title="年度個人管理"
        description="單一同事全年 12 個月視角 · 年假配額追蹤 · 假別佔比與明細"
        actions={
          <>
            <Button variant="secondary" iconLeft="download" onClick={exportPersonalCSV}>
              匯出個人 CSV
            </Button>
            {!readOnly && employee ? (
              <Button
                variant="primary"
                iconLeft="plus"
                onClick={() => editor.open({ defaultEmployeeId: employee.id })}
              >
                幫 {employee.name} 登假
              </Button>
            ) : null}
          </>
        }
      />

      {/* ── 同事與年份選擇列 ── */}
      <section className="annual-selector card">
        <div className="annual-selector__emps">
          {derived.employees.map((e) => {
            const active = employee?.id === e.id;
            return (
              <button
                key={e.id}
                type="button"
                className={cn('annual-emp-pill', active && 'is-active', !e.active && 'is-inactive')}
                onClick={() => selectEmployee(e.id)}
              >
                <Avatar name={e.name} seed={e.colorSeed} size={26} />
                <span className="annual-emp-pill__name">{e.name}</span>
                {e.team ? <span className="annual-emp-pill__team">{e.team}</span> : null}
              </button>
            );
          })}
        </div>
        <div className="annual-selector__years">
          {availableYears.map((y) => (
            <button
              key={y}
              type="button"
              className={cn('annual-year-btn tnum', y === year && 'is-active')}
              onClick={() => changeYear(y)}
            >
              {y} 年
            </button>
          ))}
        </div>
      </section>

      {employee && summary ? (
        <>
          {/* ── 個人年度核心焦點卡（配額環形圖 + 4 大 KPI） ── */}
          <section className="annual-hero">
            <div className="annual-hero__profile card">
              <div className="annual-hero__top">
                <Avatar name={employee.name} seed={employee.colorSeed} size={56} />
                <div className="annual-hero__meta">
                  <div className="annual-hero__name-row">
                    <h2 className="annual-hero__name">{employee.name}</h2>
                    {employee.team ? <Badge tone="neutral">{employee.team}</Badge> : null}
                    {!employee.active ? <Badge tone="warn">已離職</Badge> : null}
                  </div>
                  <div className="annual-hero__sub">
                    {year} 年度個人假期總覽 {employee.note ? `· ${employee.note}` : ''}
                  </div>
                  {quotaAlert ? (
                    <div className={cn('annual-alert-pill', `annual-alert-pill--${quotaAlert.tone}`)}>
                      <Icon name={quotaAlert.tone === 'ok' ? 'check' : 'warning'} size={14} />
                      <span>{quotaAlert.text}</span>
                    </div>
                  ) : null}
                </div>
              </div>

              <div className="annual-quota-box">
                <div className="annual-ring">
                  <svg viewBox="0 0 112 112" className="annual-ring__svg">
                    <circle cx="56" cy="56" r={ringRadius} className="annual-ring__bg" />
                    <circle
                      cx="56"
                      cy="56"
                      r={ringRadius}
                      className={cn(
                        'annual-ring__fg',
                        remainingAnnual < 0 && 'is-danger',
                        remainingAnnual >= 0 && remainingAnnual <= 2 && 'is-warn',
                      )}
                      strokeDasharray={ringCircumference}
                      strokeDashoffset={ringOffset}
                    />
                  </svg>
                  <div className="annual-ring__center">
                    <span className="annual-ring__num tnum">{formatDays(Math.max(0, remainingAnnual))}</span>
                    <span className="annual-ring__label">剩餘年假</span>
                  </div>
                </div>

                <div className="annual-quota-info">
                  <div className="annual-quota-row">
                    <span>年度年假配額</span>
                    {editingQuota ? (
                      <div className="annual-quota-edit">
                        <input
                          type="number"
                          step="0.5"
                          min="0"
                          max="100"
                          className="annual-quota-input tnum"
                          value={quotaDraft}
                          onChange={(e) => setQuotaDraft(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') commitQuota();
                            if (e.key === 'Escape') setEditingQuota(false);
                          }}
                          autoFocus
                        />
                        <Button size="sm" variant="primary" onClick={commitQuota}>
                          儲存
                        </Button>
                      </div>
                    ) : (
                      <span className="annual-quota-val tnum">
                        <strong>{formatDays(annualQuota)}</strong> 天
                        {!readOnly ? (
                          <button type="button" className="annual-quota-btn" onClick={startEditQuota} title="調整此同事年度年假配額">
                            <Icon name="edit" size={14} />
                          </button>
                        ) : null}
                        {hasCustomQuota && !readOnly ? (
                          <button
                            type="button"
                            className="annual-quota-reset"
                            onClick={() => setEmployeeAnnualQuota(employee.id, year, null)}
                            title={`重設為全域預設 (${quotaDefaults.annual} 天)`}
                          >
                            重設
                          </button>
                        ) : null}
                      </span>
                    )}
                  </div>
                  <div className="annual-quota-row">
                    <span>已休年假</span>
                    <span className="tnum">
                      <strong>{formatDays(summary.annualUsed)}</strong> 天
                    </span>
                  </div>
                  <div className="annual-quota-row">
                    <span>已排定（未來年假）</span>
                    <span className="tnum">
                      <strong>{formatDays(summary.annualPlanned)}</strong> 天
                    </span>
                  </div>
                </div>
              </div>
            </div>

            <div className="annual-kpi-grid">
              <div className="kpi-card kpi-card--primary">
                <div className="kpi-card__label">全年總休假</div>
                <div className="kpi-card__val tnum">
                  {formatDays(summary.totalDays)}
                  <span className="kpi-card__unit">天</span>
                </div>
                <div className="kpi-card__sub">共 {summary.records.length} 筆假單</div>
              </div>

              <div className="kpi-card">
                <div className="kpi-card__label">截至今日已休</div>
                <div className="kpi-card__val tnum">
                  {formatDays(summary.usedDays)}
                  <span className="kpi-card__unit">天</span>
                </div>
                <div className="kpi-card__sub">含各假別累計</div>
              </div>

              <div className="kpi-card kpi-card--info">
                <div className="kpi-card__label">未來已排定</div>
                <div className="kpi-card__val tnum">
                  {formatDays(summary.plannedDays)}
                  <span className="kpi-card__unit">天</span>
                </div>
                <div className="kpi-card__sub">尚未開始的假期</div>
              </div>

              <div className={cn('kpi-card', summary.conflictCount > 0 && 'kpi-card--danger')}>
                <div className="kpi-card__label">全年撞期預警</div>
                <div className="kpi-card__val tnum">
                  {summary.conflictCount}
                  <span className="kpi-card__unit">次</span>
                </div>
                <div className="kpi-card__sub">
                  {summary.conflictCount > 0 ? '涉及超標時段' : '全年無超標衝突'}
                </div>
              </div>
            </div>
          </section>

          {/* ── 全年 12 個月年曆熱力圖 ── */}
          <section className="card annual-year-card">
            <div className="card__head">
              <div>
                <h2 className="card__title">{year} 年 12 個月休假全景</h2>
                <span className="card__sub">點擊任意日期可快速查看假單或幫 {employee.name} 登假</span>
              </div>
              <div className="annual-legend">
                {LEAVE_TYPES.slice(0, 4).map((t) => (
                  <span key={t.id} className="annual-legend__item">
                    <span className="annual-legend__dot" style={{ background: t.hex }} />
                    {t.label}
                  </span>
                ))}
                <span className="annual-legend__item">
                  <span className="annual-legend__dot annual-legend__dot--holi" />
                  公眾假期
                </span>
              </div>
            </div>

            <div className="year-cal-grid">
              {MONTH_LABELS.map((mLabel, idx) => {
                const m = idx + 1;
                const ym = `${year}-${String(m).padStart(2, '0')}`;
                const mStart = `${ym}-01` as ISODate;
                const mEnd = endOfMonth(mStart);
                const firstDow = dayOfWeek(mStart);
                const daysInMonth = eachDay(mStart, mEnd);
                const monthTotal = summary.byMonth[idx];

                return (
                  <div key={ym} className={cn('year-month', year === currentYear && m === currentMonth && 'is-current')}>
                    <div className="year-month__head">
                      <span className="year-month__title">{mLabel}</span>
                      {monthTotal > 0 ? (
                        <span className="year-month__badge tnum">{formatDays(monthTotal)} 天</span>
                      ) : (
                        <span className="year-month__zero">0 天</span>
                      )}
                    </div>
                    <div className="year-month__wds">
                      {WEEKDAY_SHORT.map((w) => (
                        <span key={w}>{w}</span>
                      ))}
                    </div>
                    <div className="year-month__days">
                      {Array.from({ length: firstDow }).map((_, padIdx) => (
                        <span key={`pad-${padIdx}`} className="year-day year-day--empty" />
                      ))}
                      {daysInMonth.map((d) => {
                        const entries = summary.dayMap.get(d);
                        const primaryEntry = entries?.[0];
                        const holiday = derived.holidayMap.get(d);
                        const weekend = isWeekend(d);
                        const isTodayCell = d === today;
                        const meta = primaryEntry ? leaveTypeMeta(primaryEntry.type) : null;
                        const tipParts = [formatDisplay(d, 'md')];
                        if (holiday) tipParts.push(holiday.name);
                        if (primaryEntry && meta) {
                          tipParts.push(`${meta.label}（${halfLabel(primaryEntry.half)}）`);
                        }

                        return (
                          <button
                            key={d}
                            type="button"
                            className={cn(
                              'year-day tnum',
                              weekend && 'is-weekend',
                              holiday && 'is-holiday',
                              isTodayCell && 'is-today',
                              primaryEntry && 'has-leave',
                              primaryEntry?.half === 'am' && 'is-am',
                              primaryEntry?.half === 'pm' && 'is-pm',
                            )}
                            style={
                              meta
                                ? { ['--leave-bg' as string]: meta.hex }
                                : undefined
                            }
                            title={tipParts.join(' · ')}
                            onClick={() => {
                              if (primaryEntry) {
                                const rec = derived.leaves.find((r) => r.id === primaryEntry.recordId);
                                if (rec) editor.open({ draft: rec });
                              } else if (!readOnly) {
                                editor.open({ defaultEmployeeId: employee.id, defaultStart: d });
                              }
                            }}
                          >
                            {Number(d.slice(8, 10))}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* ── 月份柱狀圖 + 假別佔比 ── */}
          <div className="dash-grid">
            <section className="card">
              <div className="card__head">
                <h2 className="card__title">1–12 月休假分佈</h2>
                <span className="card__sub">按月精確切分計算</span>
              </div>
              <div className="annual-bars">
                {summary.byMonth.map((val, i) => {
                  const pct = Math.round((val / maxMonthDays) * 100);
                  const isNow = year === currentYear && i + 1 === currentMonth;
                  return (
                    <div key={i} className={cn('annual-bar-col', isNow && 'is-current')}>
                      <span className="annual-bar-col__val tnum">{val > 0 ? formatDays(val) : ''}</span>
                      <div className="annual-bar-col__track">
                        <div className="annual-bar-col__fill" style={{ height: `${val > 0 ? Math.max(8, pct) : 0}%` }} />
                      </div>
                      <span className="annual-bar-col__label">{i + 1}月</span>
                    </div>
                  );
                })}
              </div>
            </section>

            <section className="card">
              <div className="card__head">
                <h2 className="card__title">假別統計</h2>
                <span className="card__sub">共 {formatDays(summary.totalDays)} 天</span>
              </div>
              {typeBreakdown.length === 0 ? (
                <EmptyState icon="chart" title={`${year} 年尚無休假紀錄`} />
              ) : (
                <div className="annual-types">
                  {typeBreakdown.map((t) => {
                    const pct = summary.totalDays > 0 ? Math.round((t.days / summary.totalDays) * 100) : 0;
                    return (
                      <div key={t.id} className="annual-type-row">
                        <div className="annual-type-row__head">
                          <span className="annual-type-row__name">
                            <span className="annual-legend__dot" style={{ background: t.hex }} />
                            {t.label}
                          </span>
                          <span className="annual-type-row__val tnum">
                            <strong>{formatDays(t.days)} 天</strong> ({pct}%)
                          </span>
                        </div>
                        <div className="annual-type-row__track">
                          <div className="annual-type-row__fill" style={{ width: `${pct}%`, background: t.hex }} />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </div>

          {/* ── 個人全年假單明細時間線 ── */}
          <section className="card">
            <div className="card__head">
              <h2 className="card__title">{employee.name} 的 {year} 年假單明細</h2>
              <span className="card__sub">共 {summary.records.length} 筆</span>
            </div>
            {summary.records.length === 0 ? (
              <EmptyState
                icon="leaves"
                title={`${year} 年尚無假單`}
                description="點擊右上角按鈕或上方年曆中的任意日期即可登錄。"
              />
            ) : (
              <div className="annual-timeline">
                {summary.records.map((r) => {
                  const meta = leaveTypeMeta(r.type);
                  const dur = calculateDuration(r, data.settings, derived.holidayMap);
                  const isPast = compareISO(r.endDate, today) < 0;
                  const isNow = compareISO(r.startDate, today) <= 0 && compareISO(today, r.endDate) <= 0;
                  const daysUntil = diffDays(r.startDate, today);

                  return (
                    <div
                      key={r.id}
                      className={cn('annual-rec', isNow && 'is-now', isPast && 'is-past')}
                      onClick={() => editor.open({ draft: r })}
                    >
                      <span className="annual-rec__bar" style={{ background: meta.hex }} />
                      <div className="annual-rec__main">
                        <div className="annual-rec__top">
                          <span className="annual-rec__range tnum">{formatRange(r.startDate, r.endDate, 'md')}</span>
                          <span className="type-tag" style={{ ['--chip-color' as string]: meta.hex }}>
                            {meta.label}
                          </span>
                          {isNow ? (
                            <Badge tone="ok">休假中</Badge>
                          ) : isPast ? (
                            <Badge tone="neutral">已結束</Badge>
                          ) : (
                            <Badge tone="info">{daysUntil} 天後開始</Badge>
                          )}
                        </div>
                        {r.note ? <div className="annual-rec__note">{r.note}</div> : null}
                      </div>
                      <div className="annual-rec__right">
                        <span className="annual-rec__days tnum">{formatDays(dur)} 天</span>
                        {!readOnly ? <Icon name="chevronRight" size={16} /> : null}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </>
      ) : null}
    </div>
  );
}
