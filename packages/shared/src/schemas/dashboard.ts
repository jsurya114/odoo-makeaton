// Input rules and response shapes for the owner dashboard (issue #6): today, the last 7 days or a season;
// profit and use per machine; dues by village. Amounts and hours are decimal strings, as PostgreSQL numeric arrives.

import { z } from 'zod';
import { listQuerySchema } from '../pagination.ts';
import { idSchema } from './common.ts';

export const DASHBOARD_PERIODS = ['today', 'week', 'season'] as const;
export type DashboardPeriod = (typeof DASHBOARD_PERIODS)[number];

/** Which days the numbers cover. A season without seasonId means the season running today, or the last one. */
export const dashboardPeriodSchema = z.object({
  period: z.enum(DASHBOARD_PERIODS, { error: 'Choose today, week or season' }).default('today'),
  seasonId: idSchema.optional(),
});

export const dashboardMachinesQuerySchema = listQuerySchema.omit({ q: true }).extend({
  ...dashboardPeriodSchema.shape,
  /** true: only machines with no job booked and no meter hours in the period. */
  idleOnly: z
    .enum(['true', 'false'], { error: 'Use true or false' })
    .default('false')
    .transform((value) => value === 'true'),
});

export const villageDuesQuerySchema = listQuerySchema.omit({ q: true });

export type DashboardPeriodQuery = z.infer<typeof dashboardPeriodSchema>;
export type DashboardMachinesQuery = z.infer<typeof dashboardMachinesQuerySchema>;
export type VillageDuesQuery = z.infer<typeof villageDuesQuerySchema>;

export interface SeasonOption {
  id: number;
  name: string;
  startsOn: string;
  endsOn: string;
}

/** The days the numbers cover, both included, as calendar dates in India. */
export interface DashboardRange {
  period: DashboardPeriod;
  from: string;
  until: string;
  /** The season shown, when the period is a season. */
  season: SeasonOption | null;
}

export interface DashboardSummary {
  range: DashboardRange;
  /** The latest seasons that have started, newest first, for the season picker. */
  seasons: SeasonOption[];
  income: string;
  runningCost: string;
  profit: string;
  bookedHours: string;
  jobs: number;
  machines: number;
  idleMachines: number;
  /** Khata today, whatever the period: what farmers owe, from dues_by_village. */
  amountOwed: string;
  farmersOwing: number;
  villagesOwing: number;
}

export interface DashboardMachine {
  id: number;
  code: string;
  machineType: string;
  status: string;
  income: string;
  dieselCost: string;
  repairCost: string;
  otherCost: string;
  profit: string;
  /** Engine meter hours from finished job cards. 0 for an implement, which has no meter. */
  hoursWorked: string;
  /** Job hours on the calendar, travel left out. */
  bookedHours: string;
  jobs: number;
}

export interface VillageDues {
  id: number;
  name: string;
  nameHi: string | null;
  farmersOwing: number;
  amountOwed: string;
}

// ---------- Read-only share links (PS-30) ----------

/** The reports a link can show; the same values report_share.report allows. */
export const SHARED_REPORTS = ['owner_summary', 'machine_profit', 'dues_by_village'] as const;
export type SharedReport = (typeof SHARED_REPORTS)[number];

export const MAX_SHARE_DAYS = 30;

export const shareCreateSchema = z.object({
  report: z.enum(SHARED_REPORTS, { error: 'Choose a report' }).default('owner_summary'),
  days: z.preprocess(
    (value) => (typeof value === 'string' && /^\d+$/.test(value.trim()) ? Number(value.trim()) : value),
    z
      .number({ error: 'Enter how many days the link works' })
      .int({ error: 'Enter whole days' })
      .min(1, { error: 'At least 1 day' })
      .max(MAX_SHARE_DAYS, { error: `At most ${MAX_SHARE_DAYS} days` }),
  ),
});

export const shareTokenParamSchema = z.object({
  token: z.uuid({ error: 'Link not found' }),
});

export const shareListQuerySchema = listQuerySchema.omit({ q: true });

export type ShareCreateInput = z.infer<typeof shareCreateSchema>;
export type ShareTokenParam = z.infer<typeof shareTokenParamSchema>;
export type ShareListQuery = z.infer<typeof shareListQuerySchema>;

/** A link the owner made. The token is the whole secret: whoever has it sees the report until it expires. */
export interface ReportShare {
  token: string;
  report: SharedReport;
  createdAt: string;
  expiresAt: string;
}

/** What a shared link shows, for the public page. */
export interface SharedReportInfo {
  report: SharedReport;
  expiresAt: string;
}

/** The parts of the dashboard each report shows. A shared link always covers the season running today. */
export type SharedPart = 'summary' | 'machines' | 'dues';
const SHARED_PARTS: Record<SharedReport, readonly SharedPart[]> = {
  owner_summary: ['summary', 'machines', 'dues'],
  machine_profit: ['machines'],
  dues_by_village: ['dues'],
};

export function sharedReportShows(report: SharedReport, part: SharedPart): boolean {
  return SHARED_PARTS[report].includes(part);
}

/** The first answer for a shared link: which report, until when, and the season's totals when it shows them. */
export interface SharedReportView extends SharedReportInfo {
  summary: DashboardSummary | null;
}
