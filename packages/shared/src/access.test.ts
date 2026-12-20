import { describe, expect, it } from 'vitest';
import { canOpenScreen, homeScreen, SCREEN_ROLES, type Screen } from './access.ts';
import { USER_ROLES } from './enums.ts';

const OFFICE_SCREENS: Screen[] = [
  'home',
  'bookings',
  'farmers',
  'requests',
  'outbox',
  'machines',
  'workshop',
  'review',
  'billing',
  'payments',
  'tools',
];

describe('screen access', () => {
  it('opens the office screens to the owner and staff only, as their API routes allow', () => {
    for (const screen of OFFICE_SCREENS) {
      expect(canOpenScreen('owner', screen)).toBe(true);
      expect(canOpenScreen('staff', screen)).toBe(true);
      expect(canOpenScreen('operator', screen)).toBe(false);
    }
  });

  it('opens the sign-up requests to the owner only, because approving one creates a login', () => {
    expect(canOpenScreen('owner', 'signups')).toBe(true);
    expect(canOpenScreen('staff', 'signups')).toBe(false);
    expect(canOpenScreen('operator', 'signups')).toBe(false);
  });

  it('opens the dashboard to the owner only, as its API routes allow', () => {
    expect(canOpenScreen('owner', 'dashboard')).toBe(true);
    expect(canOpenScreen('staff', 'dashboard')).toBe(false);
    expect(canOpenScreen('operator', 'dashboard')).toBe(false);
  });

  it('opens the job screens to operators only, because starting and finishing a job is operator-only', () => {
    expect(canOpenScreen('operator', 'jobs')).toBe(true);
    expect(canOpenScreen('owner', 'jobs')).toBe(false);
    expect(canOpenScreen('staff', 'jobs')).toBe(false);
  });

  it('opens only the portal to a farmer, and the portal only to a farmer', () => {
    const open = (Object.keys(SCREEN_ROLES) as Screen[]).filter((screen) => canOpenScreen('farmer', screen));
    expect(open).toEqual(['myBookings', 'myFields', 'myPayments']);
    for (const role of USER_ROLES.filter((other) => other !== 'farmer')) {
      expect(canOpenScreen(role, 'myBookings')).toBe(false);
      expect(canOpenScreen(role, 'myFields')).toBe(false);
      expect(canOpenScreen(role, 'myPayments')).toBe(false);
    }
  });

  it('opens only the equipment and wallet screens to a partner, and those to no one else', () => {
    const partnerScreens = (Object.keys(SCREEN_ROLES) as Screen[]).filter((screen) =>
      canOpenScreen('partner', screen),
    );
    expect(partnerScreens).toEqual(['equipment', 'wallet']);
    for (const role of ['owner', 'staff', 'operator', 'farmer'] as const) {
      expect(canOpenScreen(role, 'equipment')).toBe(false);
      expect(canOpenScreen(role, 'wallet')).toBe(false);
    }
    expect(homeScreen('partner')).toBe('equipment');
  });

  it('opens partner approvals and payouts to the owner and staff', () => {
    expect(canOpenScreen('owner', 'partners')).toBe(true);
    expect(canOpenScreen('staff', 'partners')).toBe(true);
    expect(canOpenScreen('operator', 'partners')).toBe(false);
    expect(canOpenScreen('partner', 'partners')).toBe(false);
  });

  it('sends each role to a home screen it may open', () => {
    expect(homeScreen('owner')).toBe('home');
    expect(homeScreen('staff')).toBe('home');
    expect(homeScreen('operator')).toBe('jobs');
    expect(homeScreen('farmer')).toBe('myBookings');
    for (const role of USER_ROLES) {
      const home = homeScreen(role);
      if (home) expect(canOpenScreen(role, home)).toBe(true);
    }
  });
});
