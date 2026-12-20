// Read-only share links (PS-30): the owner makes a link to one report for up to 30 days, and anyone holding it
// sees that report for the season running today, without signing in. A link that is unknown, revoked or expired
// gets the same 404, so the answer never tells a guesser which links exist.

import type {
  DashboardMachine,
  PageResult,
  ReportShare,
  ShareCreateInput,
  ShareListQuery,
  SharedPart,
  SharedReportInfo,
  SharedReportView,
  VillageDues,
  VillageDuesQuery,
} from '@dharti/shared';
import { createPageResult, getOffset, sharedReportShows } from '@dharti/shared';
import { HttpError } from '../../lib/http-error.ts';
import type { DashboardService } from './dashboard.service.ts';
import type { SharesStore } from './shares.queries.ts';

export interface SharesService {
  create(input: ShareCreateInput, userId: number): Promise<ReportShare>;
  list(query: ShareListQuery): Promise<PageResult<ReportShare>>;
  revoke(token: string, userId: number): Promise<void>;
  view(token: string): Promise<SharedReportView>;
  machines(token: string, query: VillageDuesQuery): Promise<PageResult<DashboardMachine>>;
  dues(token: string, query: VillageDuesQuery): Promise<PageResult<VillageDues>>;
}

export const linkNotFound = () =>
  new HttpError(404, 'This link has expired or does not exist', undefined, 'LINK_NOT_FOUND');
const SEASON = { period: 'season' } as const;

export function createSharesService(store: SharesStore, dashboard: DashboardService): SharesService {
  /** The link, when it still works and its report shows this part. */
  async function open(token: string, part: SharedPart): Promise<SharedReportInfo> {
    const share = await store.findActive(token);
    if (!share || !sharedReportShows(share.report, part)) throw linkNotFound();
    return share;
  }

  return {
    create: (input, userId) => store.create(input.report, input.days, userId),

    async list(query) {
      const [items, total] = await Promise.all([
        store.listActive(query.pageSize, getOffset(query)),
        store.countActive(),
      ]);
      return createPageResult(items, total, query);
    },

    async revoke(token, userId) {
      if (!(await store.revoke(token, userId))) throw new HttpError(404, 'Link not found');
    },

    async view(token) {
      const share = await store.findActive(token);
      if (!share) throw linkNotFound();
      const summary = sharedReportShows(share.report, 'summary') ? await dashboard.summary(SEASON) : null;
      return { ...share, summary };
    },

    async machines(token, query) {
      await open(token, 'machines');
      return dashboard.machines({ ...SEASON, ...query, idleOnly: false });
    },

    async dues(token, query) {
      await open(token, 'dues');
      return dashboard.villageDues(query);
    },
  };
}
