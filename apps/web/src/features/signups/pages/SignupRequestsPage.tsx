// The owner's sign-up requests: staff and operators who asked for an account on the sign-in page. Waiting requests
// come first, the oldest at the top. Nobody can sign in until the owner approves.
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Check, UserPlus, X } from 'lucide-react';
import { SIGNUP_STATUSES, type SignupRequestItem, type SignupStatus } from '@dharti/shared';
import { DataTable, type DataColumn } from '../../../components/common/DataTable';
import { Drawer } from '../../../components/common/Drawer';
import { InstantDateText } from '../../../components/common/FormattedValue';
import { PageHeader } from '../../../components/common/PageHeader';
import { Pagination } from '../../../components/common/Pagination';
import { SelectField } from '../../../components/common/SelectField';
import { StatusBadge, type StatusTone } from '../../../components/common/StatusBadge';
import { ApiError } from '../../../lib/api-client';
import { ui } from '../../../lib/ui';
import { ApproveForm, RejectForm } from '../components/DecideForms';
import { useSignupRequests } from '../signups.api';

type Panel = { kind: 'approve' | 'reject'; item: SignupRequestItem };
const TONES: Record<SignupStatus, StatusTone> = {
  pending: 'warning',
  approved: 'success',
  rejected: 'danger',
};

export function SignupRequestsPage() {
  const { t, i18n } = useTranslation();
  const [status, setStatus] = useState<SignupStatus | ''>('pending');
  const [page, setPage] = useState(1);
  const [panel, setPanel] = useState<Panel | null>(null);
  const requests = useSignupRequests({ ...(status ? { status } : {}), page });

  useEffect(() => {
    document.title = `${t('navigation.signups')} · ${t('app.name')}`;
  }, [t, i18n.resolvedLanguage]);

  const columns: DataColumn<SignupRequestItem>[] = [
    {
      key: 'name',
      header: t('signups.name'),
      render: (row) => (
        <span className="grid gap-1">
          <span className="font-medium">{row.fullName}</span>
          <span className="text-xs text-muted">
            {row.phone} · <InstantDateText at={row.createdAt} />
          </span>
        </span>
      ),
    },
    { key: 'role', header: t('signups.asks'), render: (row) => t(`signups.roles.${row.role}`) },
    {
      key: 'status',
      header: t('signups.status'),
      render: (row) =>
        row.status === 'pending' ? (
          <span className="flex flex-wrap gap-2">
            <button
              type="button"
              className={ui.primary}
              aria-label={t('signups.approveOf', { name: row.fullName })}
              onClick={() => setPanel({ kind: 'approve', item: row })}
            >
              <Check className="size-4" aria-hidden />
              {t('signups.approve')}
            </button>
            <button
              type="button"
              className={ui.secondary}
              aria-label={t('signups.rejectOf', { name: row.fullName })}
              onClick={() => setPanel({ kind: 'reject', item: row })}
            >
              <X className="size-4" aria-hidden />
              {t('signups.reject')}
            </button>
          </span>
        ) : (
          <span className="grid gap-1">
            <StatusBadge label={t(`signups.statuses.${row.status}`)} tone={TONES[row.status]} dot />
            {row.rejectReason && <span className="text-xs text-muted">{row.rejectReason}</span>}
          </span>
        ),
    },
  ];

  const close = () => setPanel(null);
  const error = requests.error;

  return (
    <section className="grid gap-6">
      <PageHeader title={t('navigation.signups')} icon={UserPlus} description={t('signups.help')} />
      <div className="grid gap-3">
        <div className="w-full sm:w-56">
          <SelectField
            label={t('signups.status')}
            value={status}
            options={[
              { value: '', label: t('signups.allStatuses') },
              ...SIGNUP_STATUSES.map((value) => ({ value, label: t(`signups.statuses.${value}`) })),
            ]}
            onChange={(event) => {
              setStatus(event.target.value as SignupStatus | '');
              setPage(1);
            }}
          />
        </div>
        <DataTable
          columns={columns}
          rows={requests.data?.items ?? []}
          isLoading={requests.isPending}
          error={error ? (error instanceof ApiError ? error.message : t('table.error')) : undefined}
          onRetry={() => void requests.refetch()}
          retryLabel={t('common.retry')}
          loadingLabel={t('table.loading')}
          emptyLabel={status === 'pending' ? t('signups.nothingWaiting') : t('signups.none')}
        />
        {requests.data && (
          <Pagination
            page={requests.data.page}
            pages={requests.data.pages}
            onPageChange={setPage}
            previousLabel={t('common.previous')}
            nextLabel={t('common.next')}
            pageLabel={t('common.page', { current: requests.data.page, total: requests.data.pages })}
            navigationLabel={t('navigation.signups')}
          />
        )}
      </div>
      <Drawer
        open={panel !== null}
        title={panel?.kind === 'approve' ? t('signups.approveTitle') : t('signups.rejectTitle')}
        onClose={close}
      >
        {panel?.kind === 'approve' && <ApproveForm item={panel.item} onSaved={close} />}
        {panel?.kind === 'reject' && <RejectForm item={panel.item} onSaved={close} />}
      </Drawer>
    </section>
  );
}
