// The owner makes a read-only link to one report for 1 to 30 days, copies it to send, and revokes it when it
// should stop working. Whoever has the link sees that report for the season, without signing in.
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { Copy, Link2Off } from 'lucide-react';
import {
  MAX_SHARE_DAYS,
  SHARED_REPORTS,
  shareCreateSchema,
  type ReportShare,
  type ShareCreateInput,
} from '@dharti/shared';
import { DataTable, type DataColumn } from '../../../components/common/DataTable';
import { InstantDateText } from '../../../components/common/FormattedValue';
import { FormField } from '../../../components/common/FormField';
import { Pagination } from '../../../components/common/Pagination';
import { SelectField } from '../../../components/common/SelectField';
import { useToast } from '../../../components/common/Toast';
import { ApiError } from '../../../lib/api-client';
import { showServerErrors } from '../../../lib/form-errors';
import { ui } from '../../../lib/ui';
import { useCreateShare, useRevokeShare, useShares } from '../dashboard.api';

const DEFAULT_DAYS = 7;
type Values = { report?: ShareCreateInput['report']; days: unknown };

/** The address to send: the public page for this link on this site. */
const linkOf = (token: string) => `${window.location.origin}/share/${token}`;

export function SharePanel() {
  const { t } = useTranslation();
  const toast = useToast();
  const [page, setPage] = useState(1);
  const shares = useShares(page);
  const create = useCreateShare();
  const revoke = useRevokeShare();
  const [formError, setFormError] = useState<string | null>(null);
  /** The newest link, shown in a box too, for when the clipboard cannot be used. */
  const [made, setMade] = useState<string | null>(null);
  const form = useForm<Values, unknown, ShareCreateInput>({
    resolver: zodResolver(shareCreateSchema),
    defaultValues: { report: 'owner_summary', days: String(DEFAULT_DAYS) },
  });

  async function copy(token: string) {
    try {
      await navigator.clipboard.writeText(linkOf(token));
      toast.show('success', t('dashboard.share.copied'));
    } catch {
      // Without clipboard access (an http address, or permission refused), the box below shows it to copy.
      setMade(linkOf(token));
      toast.show('error', t('dashboard.share.copyFailed'));
    }
  }

  async function submit(values: ShareCreateInput) {
    setFormError(null);
    try {
      const share = await create.mutateAsync(values);
      setMade(linkOf(share.token));
      await copy(share.token);
    } catch (error: unknown) {
      if (!showServerErrors(form.setError, error, ['report', 'days']))
        setFormError(error instanceof ApiError ? error.message : t('common.error'));
    }
  }

  async function stop(token: string) {
    try {
      await revoke.mutateAsync(token);
      toast.show('success', t('dashboard.share.revoked'));
    } catch (error: unknown) {
      toast.show('error', error instanceof ApiError ? error.message : t('common.error'));
    }
  }

  const columns: DataColumn<ReportShare & { id: string }>[] = [
    {
      key: 'report',
      header: t('dashboard.share.report'),
      render: (row) => (
        <span className="grid gap-1">
          <span className="font-medium">{t(`dashboard.share.reports.${row.report}`)}</span>
          <span className="text-xs text-muted">
            {t('dashboard.share.until')} <InstantDateText at={row.expiresAt} />
          </span>
        </span>
      ),
    },
    {
      key: 'actions',
      header: '',
      render: (row) => (
        <span className="flex flex-wrap justify-end gap-2">
          <button type="button" className={ui.secondary} onClick={() => void copy(row.token)}>
            <Copy className="size-4" aria-hidden />
            {t('dashboard.share.copy')}
          </button>
          <button
            type="button"
            className={ui.secondary}
            disabled={revoke.isPending}
            onClick={() => void stop(row.token)}
          >
            <Link2Off className="size-4" aria-hidden />
            {t('dashboard.share.revoke')}
          </button>
        </span>
      ),
    },
  ];

  return (
    <div className="grid gap-6">
      <form className="grid gap-4" noValidate onSubmit={form.handleSubmit(submit)}>
        <p className="text-sm text-muted">{t('dashboard.share.help')}</p>
        {formError && (
          <p role="alert" className="text-sm text-danger">
            {formError}
          </p>
        )}
        <SelectField
          label={t('dashboard.share.report')}
          error={form.formState.errors.report?.message}
          options={SHARED_REPORTS.map((value) => ({ value, label: t(`dashboard.share.reports.${value}`) }))}
          {...form.register('report')}
        />
        <FormField
          label={t('dashboard.share.days')}
          hint={t('dashboard.share.daysHint', { count: MAX_SHARE_DAYS })}
          type="number"
          min={1}
          max={MAX_SHARE_DAYS}
          inputMode="numeric"
          error={form.formState.errors.days?.message}
          {...form.register('days')}
        />
        <button type="submit" disabled={create.isPending} className={ui.primary}>
          {create.isPending ? t('common.saving') : t('dashboard.share.create')}
        </button>
        {made && (
          <FormField
            label={t('dashboard.share.newLink')}
            value={made}
            readOnly
            onFocus={(event) => event.currentTarget.select()}
          />
        )}
      </form>

      <div className="grid gap-3">
        <h3 className="text-base font-semibold text-ink">{t('dashboard.share.active')}</h3>
        <DataTable
          columns={columns}
          rows={(shares.data?.items ?? []).map((share) => ({ ...share, id: share.token }))}
          isLoading={shares.isPending}
          error={
            shares.error
              ? shares.error instanceof ApiError
                ? shares.error.message
                : t('table.error')
              : undefined
          }
          onRetry={() => void shares.refetch()}
          retryLabel={t('common.retry')}
          loadingLabel={t('table.loading')}
          emptyLabel={t('dashboard.share.none')}
        />
        {shares.data && (
          <Pagination
            page={shares.data.page}
            pages={shares.data.pages}
            onPageChange={setPage}
            previousLabel={t('common.previous')}
            nextLabel={t('common.next')}
            pageLabel={t('common.page', { current: shares.data.page, total: shares.data.pages })}
            navigationLabel={t('dashboard.share.active')}
          />
        )}
      </div>
    </div>
  );
}
