// The farmer reports a UPI payment they made and follows whether the office accepted it.
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { BadgeIndianRupee } from 'lucide-react';
import { paymentClaimCreateSchema, type PaymentClaimCreateInput } from '@dharti/shared';
import { FormField } from '../../../components/common/FormField';
import { InstantDateText, MoneyText } from '../../../components/common/FormattedValue';
import { PageHeader } from '../../../components/common/PageHeader';
import { Pagination } from '../../../components/common/Pagination';
import { useToast } from '../../../components/common/Toast';
import { ApiError } from '../../../lib/api-client';
import { showServerErrors } from '../../../lib/form-errors';
import { ui } from '../../../lib/ui';
import { ClaimStatusBadge } from '../components/ClaimStatusBadge';
import { DueSummary } from '../components/DueSummary';
import { useMyDue, useMyPayments, useReportPayment } from '../payment-claims.api';

export function MyPaymentsPage() {
  const { t, i18n } = useTranslation();
  const due = useMyDue();

  useEffect(() => {
    document.title = `${t('pay.mine')} · ${t('app.name')}`;
  }, [t, i18n.resolvedLanguage]);

  return (
    <section className="mx-auto grid max-w-2xl gap-6">
      <PageHeader
        title={t('pay.mine')}
        icon={BadgeIndianRupee}
        backTo={{ to: '/my', label: t('navigation.myBookings') }}
      />
      {due.isPending && (
        <p role="status" className="text-sm text-muted">
          {t('common.loading')}
        </p>
      )}
      {due.isError && (
        <div role="alert" className="flex flex-wrap items-center gap-3 text-sm text-danger">
          <p>{t('common.error')}</p>
          <button type="button" className={ui.secondary} onClick={() => void due.refetch()}>
            {t('common.retry')}
          </button>
        </div>
      )}
      {due.data && (
        <div className={`${ui.card} grid gap-5 p-5`}>
          <DueSummary due={due.data} />
          {Number(due.data.payable) > 0 ? (
            // A new amount left to pay starts a fresh form with that amount filled in.
            <ReportForm key={due.data.payable} payable={due.data.payable} />
          ) : (
            <p className="text-sm text-muted">{t('pay.nothing')}</p>
          )}
        </div>
      )}
      <History />
    </section>
  );
}

function ReportForm({ payable }: { payable: string }) {
  const { t } = useTranslation();
  const toast = useToast();
  const report = useReportPayment();
  const [formError, setFormError] = useState<string | null>(null);
  const form = useForm<{ amount: unknown; reference: string }, unknown, PaymentClaimCreateInput>({
    resolver: zodResolver(paymentClaimCreateSchema),
    defaultValues: { amount: payable, reference: '' },
  });
  const { errors } = form.formState;

  async function submit(values: PaymentClaimCreateInput) {
    setFormError(null);
    try {
      await report.mutateAsync(values);
      toast.show('success', t('pay.sent'));
    } catch (error: unknown) {
      if (!showServerErrors(form.setError, error, ['amount', 'reference']))
        setFormError(error instanceof ApiError ? error.message : t('common.error'));
    }
  }

  return (
    <form className="grid gap-4" noValidate onSubmit={form.handleSubmit(submit)}>
      <div className="grid gap-1">
        <h2 className="text-lg font-bold">{t('pay.report')}</h2>
        <p className="text-sm text-muted">{t('pay.how')}</p>
      </div>
      <FormField
        label={t('pay.amount')}
        inputMode="decimal"
        autoComplete="off"
        error={errors.amount?.message}
        {...form.register('amount')}
      />
      <FormField
        label={t('pay.reference')}
        autoComplete="off"
        error={errors.reference?.message}
        {...form.register('reference')}
      />
      {formError && (
        <p role="alert" className="text-sm text-danger">
          {formError}
        </p>
      )}
      <button type="submit" disabled={report.isPending} className={`${ui.primary} min-h-12 text-base`}>
        {t(report.isPending ? 'common.saving' : 'pay.send')}
      </button>
    </form>
  );
}

function History() {
  const { t } = useTranslation();
  const [page, setPage] = useState(1);
  const payments = useMyPayments(page);
  const result = payments.data;
  return (
    <section aria-labelledby="history-title" className={`${ui.card} p-5`}>
      <h2 id="history-title" className="mb-2 text-lg font-bold">
        {t('pay.history')}
      </h2>
      {payments.isPending && (
        <p role="status" className="text-sm text-muted">
          {t('common.loading')}
        </p>
      )}
      {payments.isError && (
        <div role="alert" className="flex flex-wrap items-center gap-3 text-sm text-danger">
          <p>{t('common.error')}</p>
          <button type="button" className={ui.secondary} onClick={() => void payments.refetch()}>
            {t('common.retry')}
          </button>
        </div>
      )}
      {result?.items.length === 0 && <p className="text-sm text-muted">{t('pay.empty')}</p>}
      {result && result.items.length > 0 && (
        <ul className="divide-y divide-line">
          {result.items.map((claim) => (
            <li key={claim.id} className="grid gap-1 py-3 text-sm">
              <div className="flex items-center justify-between gap-3">
                <span className="text-base font-bold">
                  <MoneyText amount={claim.amount} />
                </span>
                <ClaimStatusBadge status={claim.status} />
              </div>
              <p className="break-all text-muted">
                <InstantDateText at={claim.submittedAt} /> · {claim.reference}
              </p>
              {claim.rejectReason && (
                <p className="text-danger">{t('pay.reason', { reason: claim.rejectReason })}</p>
              )}
            </li>
          ))}
        </ul>
      )}
      {result && (
        <Pagination
          page={result.page}
          pages={result.pages}
          onPageChange={setPage}
          previousLabel={t('common.previous')}
          nextLabel={t('common.next')}
          pageLabel={t('common.page', { current: result.page, total: result.pages })}
          navigationLabel={t('common.pagination')}
        />
      )}
    </section>
  );
}
