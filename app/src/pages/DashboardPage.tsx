import { useMemo, useState } from 'react';
import { PageHeader } from '@/components/PageHeader';
import { ReminderCard } from '@/components/domain/ReminderCard';
import { ConflictCard } from '@/components/domain/ConflictCard';
import { OccupancyBar } from '@/components/domain/OccupancyBar';
import { Button, Avatar, Badge, EmptyState, Icon, SegmentedControl } from '@/components/ui';
import { useApp } from '@/state/AppContext';
import { useDerived, employeeDaysInMonth, employeeDaysInRange } from '@/domain/selectors';
import { useLeaveEditor } from '@/state/LeaveEditor';
import { groupReminders } from '@/domain/reminders';
import { calculateDuration, formatDays } from '@/domain/duration';
import { halfLabel, isSingleDay } from '@/domain/leave';
import {
  startOfMonth,
  endOfMonth,
  startOfWeek,
  eachDay,
  isWeekend,
  formatDisplay,
  formatRange,
  compareISO,
  diffDays,
  addDays,
} from '@/lib/date';
import { LEAVE_TYPES, leaveTypeMeta } from '@/domain/constants';
import { useHashRoute } from '@/router/useHashRoute';
import { cn } from '@/lib/cn';

type AlertTab = 'over' | 'at' | 'past';
type RankScope = 'month' | 'year';

export function DashboardPage() {
  const { data, today, readOnly, getAnnualQuota } = useApp();
  const derived = useDerived(data, today);
  const editor = useLeaveEditor();
  const { navigate } = useHashRoute();

  const [alertTab, setAlertTab] = useState<AlertTab>('over');
  const [rankScope, setRankScope] = useState<RankScope>('month');

  const ym = today.slice(0, 7);
  const curYear = Number(today.slice(0, 4));
  const activeEmployees = useMemo(() => derived.employees.filter((e) => e.active), [derived.employees]);

  // ── 今日在假詳細卡片資料 ──
  const todayLeaveCards = useMemo(() => {
    const recs = derived.leaves.filter(
      (r) => compareISO(r.startDate, today) <= 0 && compareISO(today, r.endDate) <= 0,
    );
    return recs.map((r) => {
      const emp = derived.employeeById.get(r.employeeId);
      const meta = leaveTypeMeta(r.type);
      const dur = calculateDuration(r, data.settings, derived.holidayMap);
      const remaining = diffDays(r.endDate, today);
      const single = isSingleDay(r.startDate, r.endDate);
      const halfText = single
        ? r.startHalf !== 'full'
          ? halfLabel(r.startHalf)
          : null
        : r.startDate === today && r.startHalf !== 'full'
          ? halfLabel(r.startHalf)
          : r.endDate === today && r.endHalf !== 'full'
            ? halfLabel(r.endHalf)
            : null;
      return { record: r, employee: emp, meta, dur, remaining, halfText };
    });
  }, [derived.leaves, derived.employeeById, derived.holidayMap, data.settings, today]);

  const todayCount = derived.index.get(today)?.distinct ?? 0;
  const onDutyRate =
    activeEmployees.length > 0
      ? Math.max(0, Math.round(((activeEmployees.length - todayCount) / activeEmployees.length) * 100))
      : 100;

  // ── 未來 7 天即將休假人次 ──
  const upcoming7Days = useMemo(() => {
    const end7 = addDays(today, 7);
    return derived.leaves.filter((r) => compareISO(r.startDate, today) > 0 && compareISO(r.startDate, end7) <= 0);
  }, [derived.leaves, today]);

  // ── 預警雷達分級（未來超標 / 未來滿額 / 歷史紀錄） ──
  const { upcomingOver, upcomingAt, pastConflicts, urgentBanner } = useMemo(() => {
    const uOver = derived.conflicts.filter((s) => compareISO(s.endDate, today) >= 0);
    const uAt = derived.allFlagged.filter(
      (s) => s.severity === 'at' && compareISO(s.endDate, today) >= 0,
    );
    const past = derived.conflicts.filter((s) => compareISO(s.endDate, today) < 0);
    const limit30 = addDays(today, 30);
    const urgent = uOver.find((s) => compareISO(s.startDate, limit30) <= 0) ?? null;
    return { upcomingOver: uOver, upcomingAt: uAt, pastConflicts: past, urgentBanner: urgent };
  }, [derived.conflicts, derived.allFlagged, today]);

  // ── 本月團隊總假天數 ──
  const monthTeamTotal = useMemo(() => {
    let total = 0;
    let people = 0;
    for (const e of derived.employees) {
      const d = employeeDaysInMonth(derived.leaves, e.id, ym, data.settings, derived.holidayMap);
      if (d > 0) {
        total += d;
        people += 1;
      }
    }
    return { total: Math.round(total * 2) / 2, people };
  }, [derived.employees, derived.leaves, ym, data.settings, derived.holidayMap]);

  const groups = useMemo(() => groupReminders(derived.reminders), [derived.reminders]);

  const ranking = useMemo(() => {
    const rows = derived.employees
      .map((e) => {
        const days =
          rankScope === 'month'
            ? employeeDaysInMonth(derived.leaves, e.id, ym, data.settings, derived.holidayMap)
            : employeeDaysInRange(
                derived.leaves,
                e.id,
                `${curYear}-01-01`,
                `${curYear}-12-31`,
                data.settings,
                derived.holidayMap,
              );
        const quota = getAnnualQuota(e.id, curYear);
        return { employee: e, days, quota };
      })
      .filter((r) => r.days > 0)
      .sort((a, b) => b.days - a.days)
      .slice(0, 8);
    const max = rows.length ? rows[0].days : 1;
    return { rows, max };
  }, [derived.employees, derived.leaves, ym, curYear, rankScope, data.settings, derived.holidayMap, getAnnualQuota]);

  const mini = useMemo(() => {
    const start = startOfWeek(startOfMonth(today));
    const end = endOfMonth(today);
    return eachDay(start, end);
  }, [today]);

  const conflictDateSet = useMemo(() => {
    const s = new Set<string>();
    for (const seg of derived.conflicts) for (const d of seg.dates) s.add(d);
    return s;
  }, [derived.conflicts]);

  const atLimitDateSet = useMemo(() => {
    const s = new Set<string>();
    for (const seg of derived.allFlagged) {
      if (seg.severity === 'at') for (const d of seg.dates) s.add(d);
    }
    return s;
  }, [derived.allFlagged]);

  const activeAlerts =
    alertTab === 'over' ? upcomingOver : alertTab === 'at' ? upcomingAt : pastConflicts;

  return (
    <div className="page">
      <PageHeader
        title="假期總覽看板"
        description={`${formatDisplay(today, 'long')} · 團隊即時出勤與風險預警`}
        actions={
          <>
            <Button variant="secondary" iconLeft="annual" onClick={() => navigate('annual')}>
              年度個人管理
            </Button>
            {!readOnly ? (
              <Button variant="primary" iconLeft="plus" onClick={() => editor.open()}>
                登錄假單
              </Button>
            ) : null}
          </>
        }
      />

      {/* ── 緊急預警置頂橫幅（未來 30 天內有超標衝突） ── */}
      {urgentBanner ? (
        <div className="urgent-alert">
          <div className="urgent-alert__left">
            <span className="urgent-alert__pulse" aria-hidden />
            <div className="urgent-alert__text">
              <div className="urgent-alert__title">
                衝突預警：{formatRange(urgentBanner.startDate, urgentBanner.endDate, 'md')} 將有{' '}
                <strong>{urgentBanner.peak} 人</strong> 同時放假（超過上限 {data.settings.overlapThreshold} 人）
              </div>
              <div className="urgent-alert__sub">
                涉及：
                {urgentBanner.employeeIds
                  .map((id) => derived.employeeById.get(id)?.name ?? '已移除同事')
                  .join('、')}
                {upcomingOver.length > 1 ? ` · 另有 ${upcomingOver.length - 1} 個衝突時段` : ''}
              </div>
            </div>
          </div>
          <div className="urgent-alert__actions">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => navigate('calendar', { focus: urgentBanner.startDate })}
            >
              定位月曆
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => navigate('timeline', { focus: urgentBanner.startDate })}
            >
              看時間軸
            </Button>
          </div>
        </div>
      ) : null}

      {/* ── 4 大放大 KPI 指標卡 ── */}
      <section className="kpi-grid">
        <div className="kpi-card kpi-card--primary">
          <div className="kpi-card__top">
            <span className="kpi-card__label">今日放假中</span>
            <span className="kpi-card__icon">
              <Icon name="user" size={18} />
            </span>
          </div>
          <div className="kpi-card__val tnum">
            {todayCount}
            <span className="kpi-card__unit">人</span>
          </div>
          <div className="kpi-card__sub">
            團隊在崗率 <strong className="tnum">{onDutyRate}%</strong>（在職 {activeEmployees.length} 人）
          </div>
        </div>

        <div className="kpi-card kpi-card--info">
          <div className="kpi-card__top">
            <span className="kpi-card__label">未來 7 天即將休假</span>
            <span className="kpi-card__icon">
              <Icon name="clock" size={18} />
            </span>
          </div>
          <div className="kpi-card__val tnum">
            {upcoming7Days.length}
            <span className="kpi-card__unit">筆</span>
          </div>
          <div className="kpi-card__sub">提前 {data.settings.reminderLeadDays} 天提醒窗口</div>
        </div>

        <div className={cn('kpi-card', upcomingOver.length > 0 ? 'kpi-card--danger' : upcomingAt.length > 0 ? 'kpi-card--warn' : '')}>
          <div className="kpi-card__top">
            <span className="kpi-card__label">預警雷達</span>
            <span className="kpi-card__icon">
              <Icon name="shield" size={18} />
            </span>
          </div>
          <div className="kpi-card__val tnum">
            {upcomingOver.length}
            <span className="kpi-card__unit">超標</span>
          </div>
          <div className="kpi-card__sub">
            另有 <strong className="tnum">{upcomingAt.length}</strong> 個滿額警戒時段（上限 {data.settings.overlapThreshold} 人）
          </div>
        </div>

        <div className="kpi-card">
          <div className="kpi-card__top">
            <span className="kpi-card__label">本月團隊休假</span>
            <span className="kpi-card__icon">
              <Icon name="calendar" size={18} />
            </span>
          </div>
          <div className="kpi-card__val tnum">
            {formatDays(monthTeamTotal.total)}
            <span className="kpi-card__unit">天</span>
          </div>
          <div className="kpi-card__sub">共 {monthTeamTotal.people} 位同事安排休假</div>
        </div>
      </section>

      {/* ── 放大版「今日放假焦點」面板 ── */}
      <section className="today-spotlight">
        <div className="today-spotlight__head">
          <div>
            <h2 className="today-spotlight__title">今日休假焦點</h2>
            <p className="today-spotlight__desc">點擊任意卡片可檢視或修改假單詳情</p>
          </div>
          <Badge tone={todayCount > data.settings.overlapThreshold ? 'danger' : todayCount === data.settings.overlapThreshold ? 'warn' : 'ok'}>
            {todayCount === 0
              ? '全員在崗'
              : todayCount > data.settings.overlapThreshold
                ? `今日超標（${todayCount}/${data.settings.overlapThreshold} 人）`
                : `今日 ${todayCount} 人休假`}
          </Badge>
        </div>

        {todayLeaveCards.length === 0 ? (
          <div className="today-spotlight__empty">
            <Icon name="check" size={20} />
            <span>今天沒有同事請假，團隊全員在崗運作中。</span>
          </div>
        ) : (
          <div className="today-cards">
            {todayLeaveCards.map(({ record, employee, meta, dur, remaining, halfText }) => (
              <button
                key={record.id}
                type="button"
                className="today-card"
                onClick={() => editor.open({ draft: record })}
              >
                <span className="today-card__accent" style={{ background: meta.hex }} />
                <div className="today-card__top">
                  <Avatar name={employee?.name ?? '?'} seed={employee?.colorSeed ?? 0} size={38} />
                  <div className="today-card__person">
                    <span className="today-card__name">{employee?.name ?? '（已移除同事）'}</span>
                    <span className="today-card__team">{employee?.team ?? '未分組'}</span>
                  </div>
                  <span className="type-tag" style={{ ['--chip-color' as string]: meta.hex }}>
                    {meta.label}
                  </span>
                </div>
                <div className="today-card__time">
                  <span className="today-card__range tnum">{formatRange(record.startDate, record.endDate, 'md')}</span>
                  {halfText ? <Badge tone="info">{halfText}</Badge> : null}
                </div>
                <div className="today-card__foot">
                  <span className="today-card__dur tnum">共 {formatDays(dur)} 天</span>
                  <span className="today-card__return">
                    {remaining === 0 ? '明天返崗' : `還有 ${remaining} 天返崗`}
                  </span>
                </div>
              </button>
            ))}
          </div>
        )}
      </section>

      {/* ── 核心營運雙欄：預警雷達 + 未來提醒 ── */}
      <div className="dash-grid">
        <section className="card dash-col-conflicts">
          <div className="card__head">
            <div>
              <h2 className="card__title">衝突與滿額預警雷達</h2>
              <span className="card__sub">同日上限 {data.settings.overlapThreshold} 人</span>
            </div>
            <SegmentedControl
              size="sm"
              value={alertTab}
              onChange={(v) => setAlertTab(v as AlertTab)}
              options={[
                { value: 'over', label: `超標 (${upcomingOver.length})` },
                { value: 'at', label: `滿額 (${upcomingAt.length})` },
                { value: 'past', label: `歷史 (${pastConflicts.length})` },
              ]}
            />
          </div>

          {activeAlerts.length === 0 ? (
            <EmptyState
              icon="check"
              title={
                alertTab === 'over'
                  ? '未來沒有超標衝突'
                  : alertTab === 'at'
                    ? '未來沒有滿額警戒日'
                    : '沒有歷史衝突紀錄'
              }
              description={
                alertTab === 'over'
                  ? '目前所有已排定的假期都在人數上限內。'
                  : alertTab === 'at'
                    ? `還沒有剛好達到 ${data.settings.overlapThreshold} 人的日期。`
                    : '過去的排假都很平穩。'
              }
            />
          ) : (
            <div className="conflict-list">
              {activeAlerts.map((s) => (
                <ConflictCard
                  key={`${s.severity}_${s.startDate}_${s.endDate}`}
                  segment={s}
                  employeeById={derived.employeeById}
                  settings={data.settings}
                  onView={() => navigate('calendar', { focus: s.startDate })}
                  onViewTimeline={() => navigate('timeline', { focus: s.startDate })}
                />
              ))}
            </div>
          )}
        </section>

        <section className="card dash-col-reminders">
          <div className="card__head">
            <h2 className="card__title">未來提醒</h2>
            <span className="card__sub">未來 {data.settings.reminderLeadDays} 天內</span>
          </div>
          {groups.length === 0 ? (
            <EmptyState icon="bell" title="暫無提醒" description="未來一段時間沒有即將開始的假期。" />
          ) : (
            <div className="reminder-list">
              {groups.map((g) => (
                <div key={g.group} className="reminder-group">
                  <div className="reminder-group__label">{g.label}</div>
                  {g.items.map((r) => (
                    <ReminderCard
                      key={r.id}
                      reminder={r}
                      onClick={() => {
                        if (r.recordId) {
                          const rec = derived.leaves.find((lv) => lv.id === r.recordId);
                          if (rec) {
                            editor.open({ draft: rec });
                            return;
                          }
                        }
                        navigate('calendar', { focus: r.date });
                      }}
                    />
                  ))}
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* ── 底部數據雙欄：請假排行 + 本月熱度 ── */}
      <div className="dash-grid dash-grid--two">
        <section className="card">
          <div className="card__head">
            <div>
              <h2 className="card__title">{rankScope === 'month' ? '本月請假排行' : `${curYear} 全年請假排行`}</h2>
              <span className="card__sub">點擊同事直達個人年度管理</span>
            </div>
            <SegmentedControl
              size="sm"
              value={rankScope}
              onChange={(v) => setRankScope(v as RankScope)}
              options={[
                { value: 'month', label: '本月' },
                { value: 'year', label: '全年' },
              ]}
            />
          </div>
          {ranking.rows.length === 0 ? (
            <EmptyState icon="leaves" title={rankScope === 'month' ? '本月尚無休假紀錄' : '本年尚無休假紀錄'} />
          ) : (
            <div className="obar-list">
              {ranking.rows.map((r) => (
                <button
                  key={r.employee.id}
                  type="button"
                  className="obar-click-row"
                  onClick={() => navigate('annual', { emp: r.employee.id, year: String(curYear) })}
                >
                  <OccupancyBar
                    label={
                      <span className="row-gap-2">
                        <Avatar name={r.employee.name} seed={r.employee.colorSeed} size={22} />
                        <span>{r.employee.name}</span>
                      </span>
                    }
                    value={r.days}
                    max={ranking.max}
                    color={LEAVE_TYPES[0].hex}
                    unit={rankScope === 'year' ? ` 天 / 額度${formatDays(r.quota)}` : ' 天'}
                  />
                </button>
              ))}
            </div>
          )}
        </section>

        <section className="card">
          <div className="card__head">
            <div>
              <h2 className="card__title">本月團隊熱度</h2>
              <span className="card__sub">紅框超標 · 橘框滿額 · 點擊日期跳轉月曆</span>
            </div>
          </div>
          <div className="mini-cal">
            <div className="mini-cal__weekdays">
              {['日', '一', '二', '三', '四', '五', '六'].map((w) => (
                <span key={w} className="mini-cal__wd">
                  {w}
                </span>
              ))}
            </div>
            <div className="mini-cal__grid">
              {mini.map((d) => {
                const occ = derived.index.get(d);
                const count = occ?.distinct ?? 0;
                const inMonth = d.slice(0, 7) === ym;
                const weekend = isWeekend(d);
                const isConflict = conflictDateSet.has(d);
                const isAtLimit = !isConflict && atLimitDateSet.has(d);
                const level = count === 0 ? 0 : count >= 3 ? 3 : count;
                return (
                  <button
                    key={d}
                    type="button"
                    className={cn(
                      'mini-cal__cell tnum',
                      !inMonth && 'mini-cal__cell--adj',
                      weekend && 'mini-cal__cell--we',
                      `mini-cal__cell--l${level}`,
                      isConflict && 'mini-cal__cell--conflict',
                      isAtLimit && 'mini-cal__cell--atlimit',
                      d === today && 'mini-cal__cell--today',
                    )}
                    title={count > 0 ? `${formatDisplay(d, 'md')}：${count} 人休假` : formatDisplay(d, 'md')}
                    onClick={() => navigate('calendar', { focus: d })}
                  >
                    {Number(d.slice(8, 10))}
                  </button>
                );
              })}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
