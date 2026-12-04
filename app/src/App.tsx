import { useMemo } from 'react';
import { useHashRoute, type RouteName } from '@/router/useHashRoute';
import { useApp } from '@/state/AppContext';
import { useDerived } from '@/domain/selectors';
import { Icon, type IconName, ToastHost } from '@/components/ui';
import { DashboardPage } from '@/pages/DashboardPage';
import { AnnualPage } from '@/pages/AnnualPage';
import { CalendarPage } from '@/pages/CalendarPage';
import { TimelinePage } from '@/pages/TimelinePage';
import { LeavesPage } from '@/pages/LeavesPage';
import { EmployeesPage } from '@/pages/EmployeesPage';
import { SettingsPage } from '@/pages/SettingsPage';
import { compareISO } from '@/lib/date';

const NAV: { route: RouteName; label: string; icon: IconName; desc: string }[] = [
  { route: 'dashboard', label: '看板', icon: 'dashboard', desc: '總覽與預警' },
  { route: 'annual', label: '年度管理', icon: 'annual', desc: '個人全年' },
  { route: 'calendar', label: '月曆', icon: 'calendar', desc: '團隊排假' },
  { route: 'timeline', label: '時間軸', icon: 'timeline', desc: '甘特與全年' },
  { route: 'leaves', label: '假單', icon: 'leaves', desc: '明細與匯出' },
  { route: 'employees', label: '同事', icon: 'employees', desc: '名單與配額' },
  { route: 'settings', label: '設定', icon: 'settings', desc: '規則與資料' },
];

function Page({ route }: { route: RouteName }) {
  switch (route) {
    case 'dashboard':
      return <DashboardPage />;
    case 'annual':
      return <AnnualPage />;
    case 'calendar':
      return <CalendarPage />;
    case 'timeline':
      return <TimelinePage />;
    case 'leaves':
      return <LeavesPage />;
    case 'employees':
      return <EmployeesPage />;
    case 'settings':
      return <SettingsPage />;
    default:
      return <DashboardPage />;
  }
}

export function App() {
  const { route, navigate } = useHashRoute();
  const { data, today, readOnly, sync, sourceLabel, syncError, theme, toggleTheme } = useApp();
  const derived = useDerived(data, today);
  const active = NAV.find((n) => n.route === route) ?? NAV[0];

  const upcomingConflictCount = useMemo(
    () => derived.conflicts.filter((c) => compareISO(c.endDate, today) >= 0).length,
    [derived.conflicts, today],
  );

  return (
    <div className="app">
      {readOnly ? (
        <div className="banner banner--info">唯讀分享模式 · 資料僅供檢視，無法新增或修改。</div>
      ) : null}
      {sync === 'offline' ? (
        <div className="banner banner--warn">
          雲端連線失敗，已自動切換到本機模式（資料仍可用）。
          {syncError ? <span className="banner__detail">{syncError}</span> : null}
        </div>
      ) : null}

      <div className="app__body">
        <aside className="sidebar">
          <div className="sidebar__brand">
            <span className="sidebar__logo" aria-hidden>
              <Icon name="leaves" size={20} />
            </span>
            <div className="sidebar__brand-text">
              <span className="sidebar__brand-name">假期管理</span>
              <span className="sidebar__brand-sub">團隊排假 · 預警 · 全年</span>
            </div>
          </div>

          <nav className="nav" aria-label="主導覽">
            {NAV.map((n) => (
              <button
                key={n.route}
                type="button"
                className={n.route === route ? 'nav__item is-active' : 'nav__item'}
                aria-current={n.route === route ? 'page' : undefined}
                onClick={() => navigate(n.route)}
              >
                <Icon name={n.icon} size={18} className="nav__icon" />
                <span className="nav__label">
                  {n.label}
                  {n.route === 'dashboard' && upcomingConflictCount > 0 ? (
                    <span className="nav__badge tnum" title={`${upcomingConflictCount} 個即將超標預警`}>
                      {upcomingConflictCount}
                    </span>
                  ) : null}
                </span>
                <span className="nav__desc">{n.desc}</span>
              </button>
            ))}
          </nav>

          <div className="sidebar__foot">
            <button
              type="button"
              className="theme-toggle"
              onClick={toggleTheme}
              title={theme === 'dark' ? '切換為淺色模式' : '切換為深色模式'}
            >
              <Icon name={theme === 'dark' ? 'sun' : 'moon'} size={15} />
              <span>{theme === 'dark' ? '淺色模式' : '深色模式'}</span>
            </button>
            <span className="sidebar__src">{sourceLabel}</span>
          </div>
        </aside>

        <div className="main">
          <header className="topbar">
            <div className="topbar__title">
              <Icon name={active.icon} size={18} />
              <span>{active.label}</span>
            </div>
            <div className="topbar__right">
              <button
                type="button"
                className="icon-btn"
                onClick={toggleTheme}
                aria-label={theme === 'dark' ? '切換淺色' : '切換深色'}
              >
                <Icon name={theme === 'dark' ? 'sun' : 'moon'} size={18} />
              </button>
              <span className="topbar__src">{sourceLabel}</span>
            </div>
          </header>

          <main className="content" id="main">
            <Page route={route} />
          </main>

          <nav className="tabbar" id="tabbar" aria-label="主導覽（底部）">
            {NAV.map((n) => (
              <button
                key={n.route}
                type="button"
                className={n.route === route ? 'tabbar__item is-active' : 'tabbar__item'}
                aria-current={n.route === route ? 'page' : undefined}
                onClick={() => navigate(n.route)}
              >
                <span className="tabbar__icon-wrap">
                  <Icon name={n.icon} size={19} />
                  {n.route === 'dashboard' && upcomingConflictCount > 0 ? (
                    <span className="tabbar__dot" aria-hidden />
                  ) : null}
                </span>
                <span className="tabbar__label">{n.label}</span>
              </button>
            ))}
          </nav>
        </div>
      </div>

      <ToastHost />
    </div>
  );
}
