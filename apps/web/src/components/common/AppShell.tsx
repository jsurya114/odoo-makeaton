// Responsive, role-aware navigation shared by the screens of every role.
import { useEffect, useState } from 'react';
import { Link, Navigate, NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  Briefcase,
  BadgeIndianRupee,
  CalendarDays,
  ChartColumn,
  ClipboardCheck,
  ClipboardList,
  Handshake,
  IndianRupee,
  LayoutDashboard,
  LogOut,
  Mail,
  MapPinned,
  SprayCan,
  Menu,
  Tractor,
  UserPlus,
  UsersRound,
  Wallet,
  Wrench,
  X,
  type LucideIcon,
} from 'lucide-react';
import { ApiError } from '../../lib/api-client';
import { keepSessionAlive } from '../../lib/session-keep-alive';
import { useLiveUpdates } from '../../lib/sse';
import { useDrafts, useOfflineSync } from '../../features/jobs/offline/use-offline';
import { ConfirmDialog } from './ConfirmDialog';
import { initials, longDate, ui } from '../../lib/ui';
import { canOpenScreen, type Screen } from '@dharti/shared';
import { useCurrentUser, useLogout, type AuthUser } from '../../features/auth/auth.api';
import { Logo, LogoMark } from '../brand/Logo';
import { LanguageToggle } from './LanguageToggle';
import { SCREEN_PATHS } from './RequireScreen';

type MenuItem = { screen: Screen; icon: LucideIcon };

// Each item shows only to the roles that may open its screen (SCREEN_ROLES in @dharti/shared).
const MENU_ITEMS: MenuItem[] = [
  { screen: 'home', icon: LayoutDashboard },
  { screen: 'dashboard', icon: ChartColumn },
  { screen: 'bookings', icon: CalendarDays },
  { screen: 'farmers', icon: UsersRound },
  { screen: 'requests', icon: ClipboardList },
  { screen: 'machines', icon: Tractor },
  { screen: 'workshop', icon: Wrench },
  { screen: 'tools', icon: SprayCan },
  { screen: 'review', icon: ClipboardCheck },
  { screen: 'billing', icon: IndianRupee },
  { screen: 'payments', icon: BadgeIndianRupee },
  { screen: 'partners', icon: Handshake },
  { screen: 'signups', icon: UserPlus },
  { screen: 'jobs', icon: Briefcase },
  { screen: 'outbox', icon: Mail },
  { screen: 'equipment', icon: Tractor },
  { screen: 'wallet', icon: Wallet },
  { screen: 'myBookings', icon: CalendarDays },
  { screen: 'myFields', icon: MapPinned },
  { screen: 'myPayments', icon: BadgeIndianRupee },
];

export function AppShell() {
  const { t, i18n } = useTranslation();
  const { data: session, isPending, error, refetch } = useCurrentUser();
  const [isMenuOpen, setMenuOpen] = useState(false);
  // The API refuses the live stream to partners (it carries the business's own activity).
  const role = session?.user.role;
  useLiveUpdates(role === 'owner' || role === 'staff' || role === 'operator');
  // Renews the session while the app is open, so pictures and printable bills, which the browser opens by itself,
  // never meet an ended access token.
  useEffect(() => (role ? keepSessionAlive() : undefined), [role]);
  // Jobs an operator did without signal are sent from here, whichever screen is open.
  useOfflineSync(role === 'operator');
  useEffect(() => {
    document.title = t('app.name');
  }, [t, i18n.resolvedLanguage]);

  if (isPending)
    return (
      <main role="status" className="grid min-h-screen place-items-center bg-canvas text-sm text-muted">
        <span className="flex items-center gap-3">
          <LogoMark className="size-8 animate-pulse" />
          {t('common.loading')}
        </span>
      </main>
    );
  if (error && 'status' in error && error.status === 401) return <Navigate to="/login" replace />;
  if (error || !session?.user)
    return (
      <main className="mx-auto grid max-w-2xl gap-4 p-6" role="alert">
        <p className="text-danger">{t('common.error')}</p>
        <button type="button" className={`${ui.secondary} w-fit`} onClick={() => void refetch()}>
          {t('common.retry')}
        </button>
      </main>
    );
  const user = session.user;
  const menuItems = MENU_ITEMS.filter((item) => canOpenScreen(user.role, item.screen));

  return (
    <div className="min-h-screen bg-canvas md:grid md:grid-cols-[16.5rem_1fr]">
      <aside className="sticky top-0 hidden h-screen flex-col border-r border-line bg-surface px-4 py-6 md:flex">
        <Link to="/" className="rounded-xl px-2 no-underline">
          <Logo />
        </Link>
        <p className="mb-2 mt-9 px-3 text-[0.7rem] font-semibold uppercase tracking-[0.14em] text-muted">
          {t('shell.workspace')}
        </p>
        {/* The menu scrolls on its own when it is long (owner), so the user card and sign out stay in view. */}
        <div className="-mx-1 min-h-0 flex-1 overflow-y-auto px-1">
          <Navigation items={menuItems} onNavigate={() => setMenuOpen(false)} />
        </div>
        <div className="shrink-0 pt-4">
          <UserCard user={user} />
        </div>
      </aside>
      <div className="min-w-0">
        <header className="sticky top-0 z-30 flex min-h-16 items-center gap-2 border-b border-line/70 bg-canvas/85 px-4 backdrop-blur-md sm:px-6 md:px-8">
          <button
            type="button"
            className="grid size-11 place-items-center rounded-xl border border-line bg-surface md:hidden"
            aria-expanded={isMenuOpen}
            aria-controls="mobile-navigation"
            aria-label={t(isMenuOpen ? 'common.closeMenu' : 'common.menu')}
            onClick={() => setMenuOpen(!isMenuOpen)}
          >
            {isMenuOpen ? <X className="size-5" aria-hidden /> : <Menu className="size-5" aria-hidden />}
          </button>
          <Link to="/" className="min-w-0 no-underline md:hidden">
            <Logo compact />
          </Link>
          <div className="ml-auto flex items-center gap-3">
            <span className="hidden items-center gap-2 rounded-full border border-line bg-surface px-3 py-1.5 text-sm text-ink lg:inline-flex">
              <CalendarDays className="size-4 text-brand-600" aria-hidden />
              {longDate(i18n.resolvedLanguage)}
            </span>
            <LanguageToggle />
            <span
              aria-hidden="true"
              className="hidden size-10 place-items-center rounded-full bg-brand-100 text-sm font-semibold text-brand-700 sm:grid md:hidden"
            >
              {initials(user.fullName ?? t(`auth.roles.${user.role}`))}
            </span>
          </div>
        </header>
        {isMenuOpen && (
          <div
            id="mobile-navigation"
            className="animate-fade border-b border-line bg-surface p-4 shadow-lift md:hidden"
          >
            <Navigation items={menuItems} onNavigate={() => setMenuOpen(false)} />
            <div className="mt-4 border-t border-line pt-4">
              <UserCard user={user} />
            </div>
          </div>
        )}
        <main className="mx-auto w-full max-w-[88rem] px-4 py-6 sm:px-6 md:px-8 md:py-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}

function UserCard({ user }: { user: AuthUser }) {
  const { t } = useTranslation();
  const name = user.fullName ?? t(`auth.roles.${user.role}`);
  return (
    <div className="flex items-center gap-3 rounded-2xl border border-line bg-canvas/60 p-3">
      <span
        aria-hidden="true"
        className="grid size-10 shrink-0 place-items-center rounded-full bg-brand-100 text-sm font-semibold text-brand-700"
      >
        {initials(name)}
      </span>
      <span className="grid min-w-0 flex-1 leading-tight">
        <span className="truncate text-sm font-semibold">{name}</span>
        <span className="text-xs text-muted">{t(`auth.roles.${user.role}`)}</span>
      </span>
      <SignOutButton iconOnly />
    </div>
  );
}

function SignOutButton({ iconOnly = false }: { iconOnly?: boolean }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const logout = useLogout();
  const unsent = useDrafts().length;
  const [confirming, setConfirming] = useState(false);
  const signOut = () => {
    setConfirming(false);
    logout.mutate(undefined, { onSuccess: () => navigate('/login', { replace: true }) });
  };
  const label = t(logout.isPending ? 'common.loading' : 'common.signOut');

  return (
    <div className="grid justify-items-end gap-1">
      <ConfirmDialog
        open={confirming}
        title={t('common.signOut')}
        description={t('jobs.signOutUnsent', { count: unsent })}
        confirmLabel={t('jobs.signOutAnyway')}
        cancelLabel={t('common.cancel')}
        onConfirm={signOut}
        onCancel={() => setConfirming(false)}
      />
      <button
        type="button"
        title={label}
        aria-label={iconOnly ? label : undefined}
        className={
          iconOnly
            ? 'grid size-10 place-items-center rounded-xl text-muted transition hover:bg-status-danger-bg hover:text-danger disabled:opacity-60'
            : ui.secondary
        }
        disabled={logout.isPending}
        // Signing out clears what is saved on the phone, so unsent jobs are mentioned first.
        onClick={() => (unsent > 0 ? setConfirming(true) : signOut())}
      >
        <LogOut className="size-5" aria-hidden />
        {!iconOnly && label}
      </button>
      {logout.error && (
        <p role="alert" className="max-w-64 text-right text-xs text-danger">
          {logout.error instanceof ApiError ? logout.error.message : t('common.error')}
        </p>
      )}
    </div>
  );
}

function Navigation({ items, onNavigate }: { items: MenuItem[]; onNavigate: () => void }) {
  const { t } = useTranslation();
  return (
    <nav aria-label={t('shell.workspace')}>
      <ul className="grid list-none gap-1 p-0">
        {items.map((item) => (
          <li key={item.screen}>
            <NavLink
              to={SCREEN_PATHS[item.screen]}
              end={item.screen === 'home' || item.screen === 'myBookings'}
              onClick={onNavigate}
              className={({ isActive }) =>
                `group relative flex min-h-11 items-center gap-3 rounded-xl px-3 text-[0.95rem] font-medium no-underline transition ${
                  isActive ? 'bg-brand-50 text-brand-800' : 'text-ink/80 hover:bg-canvas hover:text-ink'
                }`
              }
            >
              {({ isActive }) => (
                <>
                  <span
                    aria-hidden="true"
                    className={`absolute inset-y-2 left-0 w-1 rounded-full transition ${isActive ? 'bg-brand-600' : 'bg-transparent'}`}
                  />
                  <item.icon
                    className={`size-5 ${isActive ? 'text-brand-600' : 'text-muted group-hover:text-brand-600'}`}
                    aria-hidden
                  />
                  {t(`navigation.${item.screen}`)}
                </>
              )}
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}
