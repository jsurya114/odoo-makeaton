// The tools desk (owner and staff): which tools are out, overdue or back, lending one and settling a return.
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { Plus, SprayCan } from 'lucide-react';
import type { ToolCheckoutItem } from '@dharti/shared';
import { DataTable, type DataColumn } from '../../../components/common/DataTable';
import { Drawer } from '../../../components/common/Drawer';
import { InstantDateTimeText } from '../../../components/common/FormattedValue';
import { PageHeader } from '../../../components/common/PageHeader';
import { Pagination } from '../../../components/common/Pagination';
import { SearchInput } from '../../../components/common/SearchInput';
import { SelectField } from '../../../components/common/SelectField';
import { StatusBadge } from '../../../components/common/StatusBadge';
import { ApiError } from '../../../lib/api-client';
import { ui } from '../../../lib/ui';
import { useDebouncedValue } from '../../../lib/use-debounced-value';
import { useListParams } from '../../../lib/use-list-params';
import { RemindButton } from '../../billing/components/RemindButton';
import { LendToolForm } from '../components/LendToolForm';
import { ReturnToolForm } from '../components/ReturnToolForm';
import { SettlementSlip } from '../components/SettlementSlip';
import { useToolCheckouts } from '../tools.api';

const MIN_SEARCH = 2;
const STATUSES = ['out', 'overdue', 'returned'] as const;

type Panel =
  | { kind: 'lend' }
  | { kind: 'return'; checkout: ToolCheckoutItem }
  | { kind: 'slip'; checkout: ToolCheckoutItem };

export function ToolsPage() {
  const { t, i18n } = useTranslation();
  const { params, page, change, goToPage } = useListParams();
  const [text, setText] = useState(params.get('q') ?? '');
  const [panel, setPanel] = useState<Panel | null>(null);
  const typed = useDebouncedValue(text.trim());
  const wanted = typed.length >= MIN_SEARCH ? typed : '';
  const q = params.get('q') ?? '';
  const status = STATUSES.find((value) => value === params.get('status')) ?? 'out';
  const checkouts = useToolCheckouts({ ...(q ? { q } : {}), status, page });
  const result = checkouts.data;
  const close = () => setPanel(null);

  useEffect(() => {
    document.title = `${t('tools.title')} · ${t('app.name')}`;
  }, [t, i18n.resolvedLanguage]);

  // The address holds the search the list uses; typing replaces it instead of filling the browser history.
  useEffect(() => {
    if (q !== wanted) change('q', wanted, { replace: true });
  }, [q, wanted, change]);

  function stateBadge(row: ToolCheckoutItem) {
    if (row.lateDays > 0)
      return <StatusBadge label={t('tools.daysLate', { count: row.lateDays })} tone="danger" />;
    if (row.returnedAt) return <StatusBadge label={t('tools.back')} tone="success" />;
    return <StatusBadge label={t('tools.dueLater')} tone="neutral" />;
  }

  const columns: DataColumn<ToolCheckoutItem>[] = [
    {
      key: 'tool',
      header: t('tools.tool'),
      render: (row) => (
        <span className="grid gap-1">
          <span className="font-medium">{row.toolCode}</span>
          <span className="text-xs text-muted">
            {t(`tools.kinds.${row.toolKind}`, { defaultValue: row.toolKind })}
          </span>
        </span>
      ),
    },
    {
      key: 'farmer',
      header: t('tools.farmer'),
      render: (row) => (
        <span className="grid gap-1">
          <Link to={`/farmers/${row.farmerId}`} className="font-medium text-brand-700">
            {row.farmerName}
          </Link>
          <a href={`tel:+91${row.farmerPhone}`} className="text-xs tabular-nums text-muted">
            {row.farmerPhone}
          </a>
        </span>
      ),
    },
    {
      key: 'when',
      header: t(status === 'returned' ? 'tools.returnedOn' : 'tools.due'),
      render: (row) => <InstantDateTimeText at={row.returnedAt ?? row.dueBackAt} />,
    },
    { key: 'state', header: t('tools.state'), render: stateBadge },
    {
      key: 'actions',
      header: '',
      render: (row) =>
        row.returnedAt ? (
          <button
            type="button"
            className={ui.secondary}
            aria-label={t('tools.slipOf', { code: row.toolCode })}
            onClick={() => setPanel({ kind: 'slip', checkout: row })}
          >
            {t('tools.slip')}
          </button>
        ) : (
          <span className="flex flex-wrap justify-end gap-2">
            {row.isOverdueNow && (
              <RemindButton
                target={{ kind: 'tool', checkoutId: row.id }}
                label={t('tools.remind')}
                description={t('tools.remindOf', { name: row.farmerName, code: row.toolCode })}
              />
            )}
            <button
              type="button"
              className={ui.secondary}
              aria-label={t('tools.takeBackOf', { code: row.toolCode })}
              onClick={() => setPanel({ kind: 'return', checkout: row })}
            >
              {t('tools.takeBack')}
            </button>
          </span>
        ),
    },
  ];

  const panelTitle =
    panel?.kind === 'lend'
      ? t('tools.checkOut')
      : panel?.kind === 'return'
        ? t('tools.takeBack')
        : t('tools.settlement');

  return (
    <section>
      <PageHeader
        title={t('tools.title')}
        icon={SprayCan}
        description={t('tools.description')}
        action={
          <button type="button" className={ui.primary} onClick={() => setPanel({ kind: 'lend' })}>
            <Plus className="size-4" aria-hidden />
            {t('tools.checkOut')}
          </button>
        }
      />
      <div className={`${ui.card} mb-4 grid items-start gap-4 p-4 md:grid-cols-[2fr_1fr]`}>
        <SearchInput
          label={t('tools.search')}
          placeholder={t('tools.searchHint')}
          value={text}
          onChange={setText}
        />
        <SelectField
          label={t('tools.status')}
          value={status}
          options={STATUSES.map((value) => ({ value, label: t(`tools.statuses.${value}`) }))}
          onChange={(event) => change('status', event.target.value === 'out' ? null : event.target.value)}
        />
      </div>
      <DataTable
        columns={columns}
        rows={result?.items ?? []}
        isLoading={checkouts.isPending}
        error={
          checkouts.error
            ? checkouts.error instanceof ApiError
              ? checkouts.error.message
              : t('table.error')
            : undefined
        }
        onRetry={() => void checkouts.refetch()}
        retryLabel={t('common.retry')}
        loadingLabel={t('table.loading')}
        emptyLabel={t(q ? 'tools.noMatch' : 'tools.none')}
      />
      {result && (
        <Pagination
          page={result.page}
          pages={result.pages}
          onPageChange={goToPage}
          previousLabel={t('common.previous')}
          nextLabel={t('common.next')}
          pageLabel={t('common.page', { current: result.page, total: result.pages })}
          navigationLabel={t('common.pagination')}
        />
      )}
      <Drawer open={panel !== null} title={panelTitle} onClose={close}>
        {panel?.kind === 'lend' && <LendToolForm onDone={close} />}
        {panel?.kind === 'return' && (
          <ReturnToolForm
            checkout={panel.checkout}
            onSettled={(checkout) => setPanel({ kind: 'slip', checkout })}
          />
        )}
        {panel?.kind === 'slip' && (
          <div className="grid gap-5">
            <SettlementSlip checkout={panel.checkout} />
            <button type="button" className={ui.primary} onClick={close}>
              {t('tools.done')}
            </button>
          </div>
        )}
      </Drawer>
    </section>
  );
}
