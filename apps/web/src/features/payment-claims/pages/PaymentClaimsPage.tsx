// The office checks UPI payments farmers reported: accept one once the money is found, or reject it with a reason.
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useSearchParams } from 'react-router-dom';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { BadgeIndianRupee } from 'lucide-react';
import {
  PAYMENT_CLAIM_STATUSES,
  paymentClaimRejectSchema,
  type PaymentClaim,
  type PaymentClaimRejectInput,
} from '@dharti/shared';
import { ConfirmDialog } from '../../../components/common/ConfirmDialog';
import { DataTable, type DataColumn } from '../../../components/common/DataTable';
import { Drawer } from '../../../components/common/Drawer';
import { FormField } from '../../../components/common/FormField';
import { InstantDateTimeText, MoneyText } from '../../../components/common/FormattedValue';
import { PageHeader } from '../../../components/common/PageHeader';
import { Pagination } from '../../../components/common/Pagination';
import { SelectField } from '../../../components/common/SelectField';
import { useToast } from '../../../components/common/Toast';
import { ApiError } from '../../../lib/api-client';
import { showServerErrors } from '../../../lib/form-errors';
import { ui } from '../../../lib/ui';
import { ClaimStatusBadge } from '../components/ClaimStatusBadge';
import { useAcceptClaim, usePaymentClaims, useRejectClaim } from '../payment-claims.api';

export function PaymentClaimsPage() {
  const { t, i18n } = useTranslation();
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const status = PAYMENT_CLAIM_STATUSES.find((value) => value === params.get('status')) ?? 'pending';
  const page = Math.max(1, Number(params.get('page')) || 1);
  const claims = usePaymentClaims(status, page);
  const accept = useAcceptClaim();
  const [accepting, setAccepting] = useState<PaymentClaim | null>(null);
  const [rejecting, setRejecting] = useState<PaymentClaim | null>(null);
  const result = claims.data;

  useEffect(() => {
    document.title = `${t('pay.title')} · ${t('app.name')}`;
  }, [t, i18n.resolvedLanguage]);

  async function confirmAccept() {
    if (!accepting) return;
    const { id } = accepting;
    setAccepting(null);
    try {
      await accept.mutateAsync(id);
      toast.show('success', t('pay.accepted'));
    } catch (error: unknown) {
      toast.show('error', error instanceof ApiError ? error.message : t('common.error'));
    }
  }

  const columns: DataColumn<PaymentClaim>[] = [
    {
      key: 'submitted',
      header: t('pay.sentAt'),
      render: (row) => <InstantDateTimeText at={row.submittedAt} />,
    },
    {
      key: 'farmer',
      header: t('pay.farmer'),
      render: (row) => (
        <Link to={`/farmers/${row.farmerId}`} className="font-medium text-brand-700">
          {row.farmerName}
        </Link>
      ),
    },
    {
      key: 'amount',
      header: t('review.amount'),
      align: 'end',
      render: (row) => <MoneyText amount={row.amount} />,
    },
    {
      key: 'reference',
      header: t('pay.reference'),
      render: (row) => <span className="break-all tabular-nums">{row.reference}</span>,
    },
    {
      key: 'action',
      header: '',
      render: (row) =>
        row.status === 'pending' ? (
          <span className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={accept.isPending}
              className={ui.primary}
              onClick={() => setAccepting(row)}
            >
              {t('pay.accept')}
            </button>
            <button type="button" className={ui.secondary} onClick={() => setRejecting(row)}>
              {t('pay.reject')}
            </button>
          </span>
        ) : (
          <span className="grid justify-items-start gap-1">
            <ClaimStatusBadge status={row.status} />
            <span className="text-xs text-muted">{row.rejectReason ?? row.reviewedByName}</span>
          </span>
        ),
    },
  ];

  return (
    <section>
      <PageHeader title={t('pay.title')} icon={BadgeIndianRupee} description={t('pay.description')} />
      <div className="mb-4 md:max-w-xs">
        <SelectField
          label={t('pay.status')}
          value={status}
          options={PAYMENT_CLAIM_STATUSES.map((value) => ({ value, label: t(`pay.statuses.${value}`) }))}
          onChange={(event) =>
            setParams(event.target.value === 'pending' ? {} : { status: event.target.value })
          }
        />
      </div>
      <DataTable
        columns={columns}
        rows={result?.items ?? []}
        isLoading={claims.isPending}
        error={
          claims.error
            ? claims.error instanceof ApiError
              ? claims.error.message
              : t('table.error')
            : undefined
        }
        onRetry={() => void claims.refetch()}
        retryLabel={t('common.retry')}
        loadingLabel={t('table.loading')}
        emptyLabel={t('pay.officeEmpty')}
      />
      {result && (
        <Pagination
          page={result.page}
          pages={result.pages}
          onPageChange={(next) =>
            setParams({ ...(status === 'pending' ? {} : { status }), page: String(next) })
          }
          previousLabel={t('common.previous')}
          nextLabel={t('common.next')}
          pageLabel={t('common.page', { current: result.page, total: result.pages })}
          navigationLabel={t('common.pagination')}
        />
      )}
      <ConfirmDialog
        open={accepting !== null}
        title={t('pay.acceptTitle', { amount: accepting?.amount, name: accepting?.farmerName })}
        description={t('pay.acceptText', { reference: accepting?.reference })}
        confirmLabel={t('pay.accept')}
        cancelLabel={t('common.cancel')}
        onConfirm={() => void confirmAccept()}
        onCancel={() => setAccepting(null)}
      />
      <Drawer open={rejecting !== null} title={t('pay.rejectTitle')} onClose={() => setRejecting(null)}>
        {rejecting && <RejectForm claim={rejecting} onDone={() => setRejecting(null)} />}
      </Drawer>
    </section>
  );
}

function RejectForm({ claim, onDone }: { claim: PaymentClaim; onDone: () => void }) {
  const { t } = useTranslation();
  const toast = useToast();
  const reject = useRejectClaim();
  const form = useForm<PaymentClaimRejectInput>({
    resolver: zodResolver(paymentClaimRejectSchema),
    defaultValues: { reason: '' },
  });

  async function submit({ reason }: PaymentClaimRejectInput) {
    try {
      await reject.mutateAsync({ id: claim.id, reason });
      toast.show('success', t('pay.rejected'));
      onDone();
    } catch (error: unknown) {
      if (!showServerErrors(form.setError, error, ['reason'])) {
        toast.show('error', error instanceof ApiError ? error.message : t('common.error'));
        onDone();
      }
    }
  }

  return (
    <form className="grid gap-5" noValidate onSubmit={form.handleSubmit(submit)}>
      <p className="text-sm text-muted">
        {claim.farmerName} · <MoneyText amount={claim.amount} /> · {claim.reference}
      </p>
      <FormField
        label={t('pay.rejectReason')}
        autoComplete="off"
        error={form.formState.errors.reason?.message}
        {...form.register('reason')}
      />
      <button type="submit" disabled={reject.isPending} className={ui.primary}>
        {t(reject.isPending ? 'common.saving' : 'pay.reject')}
      </button>
    </form>
  );
}
