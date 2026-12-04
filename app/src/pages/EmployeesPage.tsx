import { useMemo, useState } from 'react';
import { PageHeader } from '@/components/PageHeader';
import { Button, Icon, Drawer, Input, Switch, Textarea, Avatar, Badge, Popover, EmptyState, Select } from '@/components/ui';
import { useApp } from '@/state/AppContext';
import { useDerived, employeeDaysInMonth, employeeAnnualSummary } from '@/domain/selectors';
import { useLeaveEditor } from '@/state/LeaveEditor';
import { NAME_MAX, NOTE_MAX, AVATAR_COLOR_COUNT } from '@/domain/constants';
import { formatDays } from '@/domain/duration';
import { useHashRoute } from '@/router/useHashRoute';
import { cn } from '@/lib/cn';
import type { Employee } from '@/domain/types';

type EditorState = { mode: 'new' } | { mode: 'edit'; employee: Employee } | null;

export function EmployeesPage() {
  const {
    data,
    readOnly,
    addEmployee,
    updateEmployee,
    purgeEmployee,
    today,
    getAnnualQuota,
    setEmployeeAnnualQuota,
    quotaDefaults,
  } = useApp();
  const derived = useDerived(data, today);
  const editor = useLeaveEditor();
  const { navigate } = useHashRoute();

  const [state, setState] = useState<EditorState>(null);
  const [name, setName] = useState('');
  const [team, setTeam] = useState('');
  const [active, setActive] = useState(true);
  const [note, setNote] = useState('');
  const [quotaInput, setQuotaInput] = useState('');
  const [error, setError] = useState<string | undefined>(undefined);

  const [search, setSearch] = useState('');
  const [teamFilter, setTeamFilter] = useState('all');

  const ym = today.slice(0, 7);
  const curYear = Number(today.slice(0, 4));

  const teams = useMemo(() => {
    const set = new Set<string>();
    for (const e of derived.employees) {
      if (e.team) set.add(e.team);
    }
    return [...set].sort((a, b) => a.localeCompare(b, 'zh-Hant-HK'));
  }, [derived.employees]);

  const employeesWithStats = useMemo(() => {
    const q = search.trim().toLowerCase();
    return derived.employees
      .filter((e) => {
        if (teamFilter !== 'all' && (e.team ?? '') !== teamFilter) return false;
        if (q && !e.name.toLowerCase().includes(q) && !(e.team ?? '').toLowerCase().includes(q)) return false;
        return true;
      })
      .map((e) => {
        const monthDays = employeeDaysInMonth(derived.leaves, e.id, ym, data.settings, derived.holidayMap);
        const annual = employeeAnnualSummary(
          derived.leaves,
          e.id,
          curYear,
          data.settings,
          derived.holidayMap,
          today,
          derived.conflicts,
        );
        const quota = getAnnualQuota(e.id, curYear);
        const remaining = Math.round((quota - annual.annualTotal) * 2) / 2;
        const hasLeaves = derived.leaves.some((r) => r.employeeId === e.id);
        return { employee: e, monthDays, annual, quota, remaining, hasLeaves };
      });
  }, [
    derived.employees,
    derived.leaves,
    derived.holidayMap,
    derived.conflicts,
    ym,
    curYear,
    today,
    data.settings,
    getAnnualQuota,
    search,
    teamFilter,
  ]);

  function openNew() {
    setState({ mode: 'new' });
    setName('');
    setTeam('');
    setActive(true);
    setNote('');
    setQuotaInput(String(quotaDefaults.annual));
    setError(undefined);
  }

  function openEdit(e: Employee) {
    setState({ mode: 'edit', employee: e });
    setName(e.name);
    setTeam(e.team ?? '');
    setActive(e.active);
    setNote(e.note ?? '');
    setQuotaInput(String(getAnnualQuota(e.id, curYear)));
    setError(undefined);
  }

  async function save() {
    if (!name.trim()) {
      setError('請填寫姓名');
      return;
    }
    const base = {
      name: name.trim().slice(0, NAME_MAX),
      team: team.trim() || null,
      active,
      note: note.trim() || null,
    };
    const parsedQuota = Number(quotaInput);
    if (state?.mode === 'new') {
      const res = await addEmployee({
        ...base,
        colorSeed: derived.employees.length % AVATAR_COLOR_COUNT,
        sortOrder: derived.employees.length,
      });
      if (res.ok && Number.isFinite(parsedQuota) && parsedQuota !== quotaDefaults.annual) {
        setEmployeeAnnualQuota(res.value.id, curYear, parsedQuota);
      }
    } else if (state?.mode === 'edit' && state.employee) {
      await updateEmployee({ ...state.employee, ...base });
      if (Number.isFinite(parsedQuota) && parsedQuota !== getAnnualQuota(state.employee.id, curYear)) {
        setEmployeeAnnualQuota(state.employee.id, curYear, parsedQuota);
      }
    }
    setState(null);
  }

  async function toggleActive(e: Employee) {
    await updateEmployee({ ...e, active: !e.active });
  }

  return (
    <div className="page">
      <PageHeader
        title="同事名單"
        description={`共 ${derived.employees.length} 位 · 點擊「年度總覽」查看個人全年假期管理`}
        actions={
          !readOnly ? (
            <Button variant="primary" iconLeft="plus" onClick={openNew}>
              新增同事
            </Button>
          ) : null
        }
      />

      {derived.employees.length > 0 ? (
        <div className="leaves-toolbar">
          <Input
            value={search}
            onChange={setSearch}
            placeholder="搜尋同事姓名或部門…"
            prefix={<Icon name="search" size={15} />}
          />
          {teams.length > 0 ? (
            <Select
              label=""
              value={teamFilter}
              onChange={setTeamFilter}
              options={[{ value: 'all', label: '全部部門' }, ...teams.map((t) => ({ value: t, label: t }))]}
            />
          ) : null}
        </div>
      ) : null}

      {employeesWithStats.length === 0 ? (
        <EmptyState
          icon="employees"
          title={derived.employees.length === 0 ? '尚未建立同事名單' : '找不到符合的同事'}
          description={
            derived.employees.length === 0
              ? '先建立名單，登假時就能直接從下拉選人。'
              : '試著調整搜尋關鍵字或部門篩選。'
          }
          actions={
            !readOnly && derived.employees.length === 0 ? (
              <Button variant="primary" iconLeft="plus" onClick={openNew}>
                建立同事名單
              </Button>
            ) : null
          }
        />
      ) : (
        <div className="emp-grid">
          {employeesWithStats.map(({ employee, monthDays, annual, quota, remaining, hasLeaves }) => {
            const pct = quota > 0 ? Math.min(100, Math.round((annual.annualTotal / quota) * 100)) : 0;
            return (
              <div key={employee.id} className="emp-card">
                <div className="emp-card__top">
                  <Avatar name={employee.name} seed={employee.colorSeed} size={44} />
                  <div className="emp-card__id">
                    <div className="emp-card__name truncate">{employee.name}</div>
                    <div className="emp-card__team truncate">{employee.team ?? '未分組'}</div>
                  </div>
                  {!employee.active ? <Badge tone="warn">已離職</Badge> : null}
                </div>

                <div className="emp-card__metrics">
                  <div className="emp-card__metric">
                    <span className="emp-card__metric-num tnum">{formatDays(monthDays)}</span>
                    <span className="emp-card__metric-lbl">本月天數</span>
                  </div>
                  <div className="emp-card__metric">
                    <span className="emp-card__metric-num tnum">{formatDays(annual.totalDays)}</span>
                    <span className="emp-card__metric-lbl">{curYear} 全年總計</span>
                  </div>
                  <div className={cn('emp-card__metric', remaining < 0 && 'is-danger')}>
                    <span className="emp-card__metric-num tnum">{formatDays(remaining)}</span>
                    <span className="emp-card__metric-lbl">剩餘年假</span>
                  </div>
                </div>

                <div className="emp-card__quota">
                  <div className="emp-card__quota-head">
                    <span>年假進度</span>
                    <span className="tnum">
                      {formatDays(annual.annualTotal)} / {formatDays(quota)} 天
                    </span>
                  </div>
                  <div className="emp-card__quota-bar">
                    <div
                      className={cn(
                        'emp-card__quota-fill',
                        remaining < 0 && 'is-danger',
                        remaining >= 0 && remaining <= 2 && 'is-warn',
                      )}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>

                <div className="emp-card__actions">
                  <Button
                    size="sm"
                    variant="secondary"
                    iconLeft="annual"
                    onClick={() => navigate('annual', { emp: employee.id, year: String(curYear) })}
                  >
                    年度總覽
                  </Button>
                  {!readOnly ? (
                    <>
                      <Button
                        size="sm"
                        variant="ghost"
                        iconLeft="plus"
                        onClick={() => editor.open({ defaultEmployeeId: employee.id })}
                      >
                        登假
                      </Button>
                      <Popover
                        align="right"
                        trigger={({ toggle }) => (
                          <button type="button" className="icon-btn" aria-label="更多" onClick={toggle}>
                            <Icon name="more" size={18} />
                          </button>
                        )}
                      >
                        {(close) => (
                          <div className="menu">
                            <button
                              type="button"
                              className="menu__item"
                              onClick={() => {
                                openEdit(employee);
                                close();
                              }}
                            >
                              <Icon name="edit" size={16} />
                              編輯資料與配額
                            </button>
                            <button
                              type="button"
                              className="menu__item"
                              onClick={() => {
                                toggleActive(employee);
                                close();
                              }}
                            >
                              <Icon name={employee.active ? 'user' : 'check'} size={16} />
                              {employee.active ? '標記離職' : '復職'}
                            </button>
                            {!hasLeaves ? (
                              <button
                                type="button"
                                className="menu__item menu__item--danger"
                                onClick={() => {
                                  purgeEmployee(employee.id);
                                  close();
                                }}
                              >
                                <Icon name="trash" size={16} />
                                永久刪除
                              </button>
                            ) : (
                              <div className="menu__hint">有休假紀錄，僅可標記離職</div>
                            )}
                          </div>
                        )}
                      </Popover>
                    </>
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <Drawer
        open={state !== null}
        onClose={() => setState(null)}
        title={state?.mode === 'edit' ? '編輯同事' : '新增同事'}
        width={420}
        label="同事編輯"
      >
        <div className="emp-form">
          <Input label="姓名" value={name} onChange={setName} required maxLength={NAME_MAX} error={error} />
          <Input label="部門 / 組別" value={team} onChange={setTeam} maxLength={40} placeholder="選填" />
          <Input
            label={`${curYear} 年年假配額（天）`}
            type="number"
            value={quotaInput}
            onChange={setQuotaInput}
            hint={`全域預設為 ${quotaDefaults.annual} 天，可為個人單獨調整`}
          />
          <Switch label="在職中" description="離職同事的紀錄會保留，但不再計入統計" checked={active} onChange={setActive} />
          <Textarea
            label="備註"
            value={note}
            onChange={setNote}
            maxLength={NOTE_MAX}
            rows={3}
            placeholder="選填"
            hint={`${note.length}/${NOTE_MAX}`}
          />
          <div className="emp-form__foot">
            <Button variant="ghost" onClick={() => setState(null)}>
              取消
            </Button>
            <Button variant="primary" iconLeft="check" onClick={save}>
              儲存
            </Button>
          </div>
        </div>
      </Drawer>
    </div>
  );
}
