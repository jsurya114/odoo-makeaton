// Responsive, role-aware navigation shared by owner, staff and operator screens.
import { useEffect, useState } from 'react';
import { Link, Navigate, NavLink, Outlet } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useCurrentUser, type UserRole } from '../../features/auth/auth.api';
type MenuItem = { path: string; key: string; roles: UserRole[] };

const MENU_ITEMS: MenuItem[] = [
  { path: '/', key: 'home', roles: ['owner', 'staff', 'operator'] },
  { path: '/requests', key: 'requests', roles: ['owner', 'staff'] },
  { path: '/farmers', key: 'farmers', roles: ['owner', 'staff'] },
  { path: '/bookings', key: 'bookings', roles: ['owner', 'staff', 'operator'] },
  { path: '/tools', key: 'tools', roles: ['owner', 'staff'] },
  { path: '/workshop', key: 'workshop', roles: ['owner', 'staff'] },
  { path: '/billing', key: 'billing', roles: ['owner', 'staff'] },
  { path: '/outbox', key: 'outbox', roles: ['owner', 'staff'] },
];

export function AppShell() {
  const { t, i18n } = useTranslation();
  const { data: session, isPending, error, refetch } = useCurrentUser();
  const [isMenuOpen, setMenuOpen] = useState(false);
  useEffect(() => {
    document.title = t('app.name');
  }, [t, i18n.resolvedLanguage]);

  if (isPending)
    return (
      <main role="status" className="p-6 text-sm text-muted">
        {t('common.loading')}
      </main>
    );
  if (error && 'status' in error && error.status === 401) return <Navigate to="/login" replace />;
  if (error || !session?.user)
    return (
      <main className="mx-auto grid max-w-2xl gap-4 p-6" role="alert">
        <p className="text-danger">{t('common.error')}</p>
        <button className="min-h-11 w-fit rounded-lg border border-line px-4" onClick={() => void refetch()}>
          {t('common.retry')}
        </button>
      </main>
    );
  const role = session.user.role;
  if (role === 'partner') {
    return <main className="mx-auto max-w-2xl p-6 text-sm text-muted">{t('auth.partnerPendingAccess')}</main>;
  }
  const menuItems = MENU_ITEMS.filter((item) => item.roles.includes(role));

  function handleLanguageChange(language: string) {
    void i18n.changeLanguage(language);
  }

  return (
    <div className="min-h-screen bg-canvas md:grid md:grid-cols-[16rem_1fr]">
      <aside className="hidden border-r border-line bg-surface p-5 md:flex md:flex-col">
        <Brand />
        <p className="mb-3 mt-9 px-3 text-xs font-semibold uppercase tracking-wide text-muted">
          {t('shell.workspace')}
        </p>
        <Navigation items={menuItems} onNavigate={() => setMenuOpen(false)} />
        <LanguageSelect
          language={i18n.resolvedLanguage ?? 'en'}
          onChange={handleLanguageChange}
          label={t('common.language')}
        />
      </aside>
      <div className="min-w-0">
        <header className="sticky top-0 z-10 flex min-h-16 items-center justify-between border-b border-line bg-surface px-4 md:px-8">
          <button
            className="min-h-11 rounded-lg px-3 text-sm font-medium md:hidden"
            aria-expanded={isMenuOpen}
            aria-controls="mobile-navigation"
            aria-label={t(isMenuOpen ? 'common.closeMenu' : 'common.menu')}
            onClick={() => setMenuOpen(!isMenuOpen)}
          >
            {isMenuOpen ? '×' : '☰'}
          </button>
          <div className="md:hidden">
            <Brand />
          </div>
          <div className="ml-auto flex items-center gap-3">
            <LanguageSelect
              language={i18n.resolvedLanguage ?? 'en'}
              onChange={handleLanguageChange}
              label={t('common.language')}
            />
            <span className="hidden text-sm text-muted sm:inline">{t(`auth.roles.${role}`)}</span>
          </div>
        </header>
        {isMenuOpen && (
          <nav id="mobile-navigation" className="border-b border-line bg-surface p-4 md:hidden">
            <Navigation items={menuItems} onNavigate={() => setMenuOpen(false)} />
          </nav>
        )}
        <main className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 md:px-8 md:py-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}

function Brand() {
  const { t } = useTranslation();
  return (
    <Link to="/" className="flex items-center gap-3 rounded-lg text-ink no-underline">
      <span
        aria-hidden="true"
        className="grid size-10 place-items-center rounded-xl bg-brand-600 text-lg font-semibold text-white"
      >
        ध
      </span>
      <span className="grid">
        <span className="text-sm font-semibold">{t('app.name')}</span>
        <span className="text-xs text-muted">{t('app.tagline')}</span>
      </span>
    </Link>
  );
}

function Navigation({ items, onNavigate }: { items: MenuItem[]; onNavigate: () => void }) {
  const { t } = useTranslation();
  return (
    <ul className="grid list-none gap-1 p-0">
      {items.map((item) => (
        <li key={item.path}>
          <NavLink
            to={item.path}
            end={item.path === '/'}
            onClick={onNavigate}
            className={({ isActive }) =>
              `flex min-h-11 items-center rounded-lg px-3 text-sm font-medium no-underline ${isActive ? 'bg-brand-50 text-brand-700' : 'text-ink hover:bg-canvas'}`
            }
          >
            {t(`navigation.${item.key}`)}
          </NavLink>
        </li>
      ))}
    </ul>
  );
}

function LanguageSelect({
  language,
  onChange,
  label,
}: {
  language: string;
  onChange: (language: string) => void;
  label: string;
}) {
  const { t } = useTranslation();
  return (
    <label className="flex items-center gap-2 text-sm text-muted">
      {label}
      <select
        value={language}
        onChange={(event) => onChange(event.target.value)}
        className="min-h-11 rounded-lg border border-line bg-surface px-3 text-sm text-ink"
      >
        <option value="en">{t('common.english')}</option>
        <option value="hi">{t('common.hindi')}</option>
      </select>
    </label>
  );
}
