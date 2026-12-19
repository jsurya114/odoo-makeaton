// The office's partner screen (owner and staff): approve or reject the equipment partners list, the oldest first,
// and pay partners what their machines earned.
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Check, Handshake, IndianRupee, X } from 'lucide-react';
import {
  EQUIPMENT_STATUSES,
  type EquipmentItem,
  type EquipmentStatus,
  type PartnerSummary,
} from '@dharti/shared';
import { DataTable, type DataColumn } from '../../../components/common/DataTable';
import { Drawer } from '../../../components/common/Drawer';
import { DateText, InstantDateText, MoneyText } from '../../../components/common/FormattedValue';
import { PageHeader } from '../../../components/common/PageHeader';
import { Pagination } from '../../../components/common/Pagination';
import { SearchInput } from '../../../components/common/SearchInput';
import { SelectField } from '../../../components/common/SelectField';
import { ApiError } from '../../../lib/api-client';
import { ui } from '../../../lib/ui';
import { useDebouncedValue } from '../../../lib/use-debounced-value';
import { EquipmentMeter, EquipmentName, EquipmentStatusCell } from '../components/EquipmentCells';
import { PayoutForm } from '../components/PayoutForm';
import { ApproveForm, RejectForm } from '../components/ReviewForm';
import { useEquipmentToReview, usePartners } from '../partners.api';

const MIN_SEARCH = 2;

type Panel =
  | { kind: 'approve'; item: EquipmentItem }
  | { kind: 'reject'; item: EquipmentItem }
  | { kind: 'payout'; partner: PartnerSummary };

export function PartnersPage() {
  const { t, i18n } = useTranslation();
  const [status, setStatus] = useState<EquipmentStatus | ''>('pending');
  const [reviewPage, setReviewPage] = useState(1);
  const [text, setText] = useState('');
  const [partnersPage, setPartnersPage] = useState(1);
  const [panel, setPanel] = useState<Panel | null>(null);
  const typed = useDebouncedValue(text.trim());
  const q = typed.length >= MIN_SEARCH ? typed : '';
  const review = useEquipmentToReview({ ...(status ? { status } : {}), page: reviewPage });
  const partners = usePartners({ ...(q ? { q } : {}), page: partnersPage });

  useEffect(() => {
    document.title = `${t('navigation.partners')} · ${t('app.name')}`;
  }, [t, i18n.resolvedLanguage]);

  const errorText = (error: Error | null) =>
    error ? (error instanceof ApiError ? error.message : t('table.error')) : undefined;

  const reviewColumns: DataColumn<EquipmentItem>[] = [
    { key: 'name', header: t('partners.equipment'), render: (row) => <EquipmentName item={row} /> },
    { key: 'partner', header: t('partners.partner'), render: (row) => row.partnerName },
    {
      key: 'condition',
      header: t('partners.condition'),
      render: (row) => t(`partners.conditions.${row.condition}`),
    },
    { key: 'meter', header: t('workshop.engineHours'), render: (row) => <EquipmentMeter item={row} /> },
    {
      key: 'service',
      header: t('partners.lastServiceOn'),
      render: (row) => (row.lastServiceOn ? <DateText date={row.lastServiceOn} /> : '–'),
    },
    {
      key: 'listed',
      header: t('partners.listedOn'),
      render: (row) => <InstantDateText at={row.createdAt} />,
    },
    { key: 'status', header: t('partners.status'), render: (row) => <EquipmentStatusCell item={row} /> },
    {
      key: 'actions',
      header: '',
      render: (row) =>
        row.status === 'pending' && (
          <span className="flex flex-wrap justify-end gap-2">
            <button
              type="button"
              className={ui.primary}
              aria-label={t('partners.approveOf', { name: row.makeModel })}
              onClick={() => setPanel({ kind: 'approve', item: row })}
            >
              <Check className="size-4" aria-hidden />
              {t('partners.approve')}
            </button>
            <button
              type="button"
              className={ui.secondary}
              aria-label={t('partners.rejectOf', { name: row.makeModel })}
              onClick={() => setPanel({ kind: 'reject', item: row })}
            >
              <X className="size-4" aria-hidden />
              {t('partners.reject')}
            </button>
          </span>
        ),
    },
  ];

  const partnerColumns: DataColumn<PartnerSummary>[] = [
    {
      key: 'name',
      header: t('partners.partner'),
      render: (row) => (
        <span className="grid gap-1">
          <span className="font-medium">{row.fullName}</span>
          <span className="text-xs text-muted">{[row.phone, row.village].filter(Boolean).join(' · ')}</span>
        </span>
      ),
    },
    {
      key: 'earned',
      header: t('partners.earned'),
      align: 'end',
      render: (row) => <MoneyText amount={row.earned} />,
    },
    {
      key: 'paid',
      header: t('partners.paidOut'),
      align: 'end',
      render: (row) => <MoneyText amount={row.paidOut} />,
    },
    {
      key: 'balance',
      header: t('partners.balance'),
      align: 'end',
      render: (row) => (
        <span className="font-semibold">
          <MoneyText amount={row.balance} />
        </span>
      ),
    },
    {
      key: 'actions',
      header: '',
      render: (row) =>
        Number(row.balance) > 0 && (
          <span className="flex justify-end">
            <button
              type="button"
              className={ui.secondary}
              aria-label={t('partners.payOf', { name: row.fullName })}
              onClick={() => setPanel({ kind: 'payout', partner: row })}
            >
              <IndianRupee className="size-4" aria-hidden />
              {t('partners.recordPayout')}
            </button>
          </span>
        ),
    },
  ];

  const close = () => setPanel(null);
  const drawerTitle =
    panel?.kind === 'approve'
      ? t('partners.approveTitle')
      : panel?.kind === 'reject'
        ? t('partners.rejectTitle')
        : t('partners.recordPayout');

  return (
    <section className="grid gap-6">
      <PageHeader title={t('navigation.partners')} icon={Handshake} description={t('partners.officeHelp')} />

      <div className="grid gap-3">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <h2 className="text-lg font-semibold text-ink">{t('partners.toReview')}</h2>
          <div className="w-full sm:w-56">
            <SelectField
              label={t('partners.status')}
              value={status}
              options={[
                { value: '', label: t('partners.allStatuses') },
                ...EQUIPMENT_STATUSES.map((value) => ({ value, label: t(`partners.statuses.${value}`) })),
              ]}
              onChange={(event) => {
                setStatus(event.target.value as EquipmentStatus | '');
                setReviewPage(1);
              }}
            />
          </div>
        </div>
        <DataTable
          columns={reviewColumns}
          rows={review.data?.items ?? []}
          isLoading={review.isPending}
          error={errorText(review.error)}
          onRetry={() => void review.refetch()}
          retryLabel={t('common.retry')}
          loadingLabel={t('table.loading')}
          emptyLabel={status === 'pending' ? t('partners.nothingToReview') : t('partners.noEquipment')}
        />
        {review.data && (
          <Pagination
            page={review.data.page}
            pages={review.data.pages}
            onPageChange={setReviewPage}
            previousLabel={t('common.previous')}
            nextLabel={t('common.next')}
            pageLabel={t('common.page', { current: review.data.page, total: review.data.pages })}
            navigationLabel={t('partners.toReview')}
          />
        )}
      </div>

      <div className="grid gap-3">
        <h2 className="text-lg font-semibold text-ink">{t('partners.balances')}</h2>
        <div className={`${ui.card} p-4`}>
          <SearchInput
            label={t('partners.search')}
            placeholder={t('partners.searchHint')}
            value={text}
            onChange={(value) => {
              // A new search starts on the first page.
              setText(value);
              setPartnersPage(1);
            }}
          />
        </div>
        <DataTable
          columns={partnerColumns}
          rows={partners.data?.items ?? []}
          isLoading={partners.isPending}
          error={errorText(partners.error)}
          onRetry={() => void partners.refetch()}
          retryLabel={t('common.retry')}
          loadingLabel={t('table.loading')}
          emptyLabel={q ? t('partners.noMatch') : t('partners.none')}
        />
        {partners.data && (
          <Pagination
            page={partners.data.page}
            pages={partners.data.pages}
            onPageChange={setPartnersPage}
            previousLabel={t('common.previous')}
            nextLabel={t('common.next')}
            pageLabel={t('common.page', { current: partners.data.page, total: partners.data.pages })}
            navigationLabel={t('partners.balances')}
          />
        )}
      </div>

      <Drawer open={panel !== null} title={drawerTitle} onClose={close}>
        {panel?.kind === 'approve' && <ApproveForm item={panel.item} onSaved={close} />}
        {panel?.kind === 'reject' && <RejectForm item={panel.item} onSaved={close} />}
        {panel?.kind === 'payout' && <PayoutForm partner={panel.partner} onSaved={close} />}
      </Drawer>
    </section>
  );
}
