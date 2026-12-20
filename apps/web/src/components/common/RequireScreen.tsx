// Route guard for a group of screens. A role that may not open them goes to its own home screen instead of a
// page whose data the API refuses. The server still refuses the calls; this only keeps the UI honest.
import { Navigate, Outlet } from 'react-router-dom';
import { canOpenScreen, homeScreen, type Screen } from '@dharti/shared';
import { useCurrentUser } from '../../features/auth/auth.api';

/** Where each screen lives, so nav links and redirects agree. */
export const SCREEN_PATHS: Record<Screen, string> = {
  home: '/',
  dashboard: '/dashboard',
  bookings: '/bookings',
  farmers: '/farmers',
  requests: '/requests',
  outbox: '/outbox',
  machines: '/machines',
  workshop: '/workshop',
  review: '/review',
  billing: '/khata',
  jobs: '/jobs',
  myBookings: '/my',
  myFields: '/my/fields',
  myPayments: '/my/payments',
  payments: '/payments',
  tools: '/tools',
  partners: '/partners',
  signups: '/signup-requests',
  equipment: '/my-equipment',
  wallet: '/wallet',
};

export function RequireScreen({ screen }: { screen: Screen }) {
  // AppShell has already loaded the session and handled signed-out users before any screen renders.
  const role = useCurrentUser().data?.user.role;
  if (!role) return null;
  if (canOpenScreen(role, screen)) return <Outlet />;
  const home = homeScreen(role);
  return home ? <Navigate to={SCREEN_PATHS[home]} replace /> : null;
}
