// Which role may open which web screen. Each list mirrors the requireRole() guard on the API routes that
// screen calls, so a role never lands on a page whose data the server will refuse with 403.
import type { UserRole } from './enums.ts';

/** Office screens call owner and staff routes, the dashboard owner routes, the job screens operator routes and
 * the portal screens partner and farmer routes. */
export const SCREEN_ROLES = {
  home: ['owner', 'staff'],
  dashboard: ['owner'],
  bookings: ['owner', 'staff'],
  farmers: ['owner', 'staff'],
  requests: ['owner', 'staff'],
  outbox: ['owner', 'staff'],
  // Adding a machine, setting its service interval and recording a service are owner and staff routes.
  machines: ['owner', 'staff'],
  workshop: ['owner', 'staff'],
  // Confirming for the farmer, billing and payments are owner and staff routes.
  review: ['owner', 'staff'],
  // Balances, bills, receipts and reminders are owner and staff routes.
  billing: ['owner', 'staff'],
  // Accepting or rejecting a payment a farmer reported.
  payments: ['owner', 'staff'],
  // Lending tools, taking them back and settling the deposit.
  tools: ['owner', 'staff'],
  // Approving or rejecting a staff or operator sign-up gives access to the business, so only the owner does it.
  signups: ['owner'],
  jobs: ['operator'],
  // Approving partner equipment and recording payouts are owner and staff routes.
  partners: ['owner', 'staff'],
  // A partner lists their own equipment and sees their own wallet.
  equipment: ['partner'],
  wallet: ['partner'],
  // The farmer's portal: their own bookings, fields and payments, never another farmer's.
  myBookings: ['farmer'],
  myFields: ['farmer'],
  myPayments: ['farmer'],
} as const satisfies Record<string, readonly UserRole[]>;

export type Screen = keyof typeof SCREEN_ROLES;

export function canOpenScreen(role: UserRole, screen: Screen): boolean {
  return (SCREEN_ROLES[screen] as readonly UserRole[]).includes(role);
}

/** The first screen a role opens, and where it is sent back to from a screen it may not open. */
export function homeScreen(role: UserRole): Screen | null {
  if (canOpenScreen(role, 'home')) return 'home';
  if (canOpenScreen(role, 'jobs')) return 'jobs';
  if (canOpenScreen(role, 'equipment')) return 'equipment';
  if (canOpenScreen(role, 'myBookings')) return 'myBookings';
  return null;
}
