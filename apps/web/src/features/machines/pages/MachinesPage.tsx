// The fleet: owner and staff add machines with the hours between services, change them and record a service.
// Machines that are due for a service come first.
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Plus, Settings2, Tractor, Wrench } from 'lucide-react';
import { MACHINE_STATUSES, type MachineItem } from '@dharti/shared';
import { DataTable, type DataColumn } from '../../../components/common/DataTable';
import { Drawer } from '../../../components/common/Drawer';
import { PageHeader } from '../../../components/common/PageHeader';
import { Pagination } from '../../../components/common/Pagination';
import { SearchInput } from '../../../components/common/SearchInput';
import { SelectField } from '../../../components/common/SelectField';
import { StatusBadge, type StatusTone } from '../../../components/common/StatusBadge';
import { ApiError } from '../../../lib/api-client';
import { MachineIcon, machineTypeKey } from '../../../lib/machine-icons';
import { ui } from '../../../lib/ui';
import { useDebouncedValue } from '../../../lib/use-debounced-value';
import { useListParams } from '../../../lib/use-list-params';
import { MachineForm } from '../components/MachineForm';
import { ServiceForm } from '../components/ServiceForm';
import { useMachineTypes, useMachines } from '../machines.api';

const MIN_SEARCH = 2;
/** The service badge: due, running low, fine, or nothing to service. */
const LOW_HOURS = 25;

type Panel =
  { kind: 'add' } | { kind: 'edit'; machine: MachineItem } | { kind: 'service'; machine: MachineItem };

export function MachinesPage() {
  const { t, i18n } = useTranslation();
  const { params, page, change, goToPage } = useListParams();
  const [text, setText] = useState(params.get('q') ?? '');
  const [panel, setPanel] = useState<Panel | null>(null);
  const typed = useDebouncedValue(text.trim());
  const wanted = typed.length >= MIN_SEARCH ? typed : '';
  const q = params.get('q') ?? '';
  const machineTypeId = params.get('type') ?? '';
  const status = params.get('status') ?? '';
  const types = useMachineTypes();
  const machines = useMachines({
    ...(q ? { q } : {}),
    ...(machineTypeId ? { machineTypeId } : {}),
    ...(status ? { status } : {}),
    page,
  });

  useEffect(() => {
    document.title = `${t('machines.title')} · ${t('app.name')}`;
  }, [t, i18n.resolvedLanguage]);

  // The address holds the search the list uses; typing replaces it instead of filling the browser history.
  useEffect(() => {
    if (q !== wanted) change('q', wanted, { replace: true });
  }, [q, wanted, change]);

  function serviceBadge(row: MachineItem) {
    if (!row.hasEngine) return <span className="text-muted">{t('machines.noService')}</span>;
    if (row.status === 'retired') return <span className="text-muted">–</span>;
    if (row.isDue) return <StatusBadge label={t('workshop.due')} tone="danger" />;
    const left = Number(row.hoursLeft);
    const tone: StatusTone = left <= LOW_HOURS ? 'warning' : 'success';
    return <StatusBadge label={t('machines.hoursLeft', { hours: Math.max(0, left) })} tone={tone} />;
  }

  const columns: DataColumn<MachineItem>[] = [
    {
      // The type sits under the code, so the table fits a laptop screen without scrolling sideways.
      key: 'machine',
      header: t('workshop.machine'),
      render: (row) => (
        <span className="flex items-center gap-3">
          <span className={`${ui.iconTile} size-10 rounded-xl bg-brand-50 text-brand-600 max-xl:hidden`}>
            <MachineIcon type={machineTypeKey(row.machineType)} className="size-5" />
          </span>
          <span className="grid gap-0.5">
            <span className="font-medium">{row.code}</span>
            <span className="text-xs text-muted">
              {t(`machineTypes.${machineTypeKey(row.machineType)}`, { defaultValue: row.machineType })}
            </span>
            {row.makeModel && <span className="max-w-56 text-xs text-muted">{row.makeModel}</span>}
          </span>
        </span>
      ),
    },
    {
      key: 'status',
      header: t('machines.status'),
      render: (row) => (
        <StatusBadge
          label={t(`machines.statuses.${row.status}`)}
          tone={row.status === 'available' ? 'success' : row.status === 'retired' ? 'neutral' : 'warning'}
        />
      ),
    },
    {
      // Engine hours with the service interval under them: one column instead of two.
      key: 'hours',
      header: t('workshop.engineHours'),
      align: 'end',
      render: (row) => (
        <span className="grid justify-items-end gap-0.5">
          <span>
            {row.engineHours === null ? '–' : t('workshop.hours', { hours: Number(row.engineHours) })}
          </span>
          {row.serviceIntervalHours !== null && (
            <span className="text-xs text-muted">
              {t('machines.serviceEvery', { hours: row.serviceIntervalHours })}
            </span>
          )}
          {row.hasOwnInterval && <span className="text-xs text-muted">{t('machines.ownInterval')}</span>}
        </span>
      ),
    },
    { key: 'service', header: t('workshop.service'), render: serviceBadge },
    {
      key: 'actions',
      header: '',
      render: (row) => (
        <span className="flex justify-end gap-2 whitespace-nowrap">
          {row.hasEngine && row.status !== 'retired' && (
            <button
              type="button"
              className={ui.rowAction}
              aria-label={t('machines.recordServiceOf', { code: row.code })}
              onClick={() => setPanel({ kind: 'service', machine: row })}
            >
              <Wrench className="size-4" aria-hidden />
              {t('machines.recordService')}
            </button>
          )}
          <button
            type="button"
            className={ui.rowAction}
            aria-label={t('machines.editOf', { code: row.code })}
            onClick={() => setPanel({ kind: 'edit', machine: row })}
          >
            <Settings2 className="size-4" aria-hidden />
            {t('machines.edit')}
          </button>
        </span>
      ),
    },
  ];

  const result = machines.data;
  const filtered = Boolean(q || machineTypeId || status);
  const drawerTitle =
    panel?.kind === 'add'
      ? t('machines.addTitle')
      : panel?.kind === 'edit'
        ? t('machines.editTitle')
        : t('machines.serviceTitle');
  const close = () => setPanel(null);

  return (
    <section>
      <PageHeader
        title={t('machines.title')}
        icon={Tractor}
        description={result ? t('machines.count', { count: result.total }) : t('machines.help')}
        action={
          <button type="button" className={ui.primary} onClick={() => setPanel({ kind: 'add' })}>
            <Plus className="size-4" aria-hidden />
            {t('machines.add')}
          </button>
        }
      />
      <div className={`${ui.card} mb-4 grid items-start gap-4 p-4 lg:grid-cols-[2fr_1fr_1fr]`}>
        <SearchInput
          label={t('machines.search')}
          placeholder={t('machines.searchHint')}
          value={text}
          onChange={setText}
        />
        <SelectField
          label={t('machines.type')}
          value={machineTypeId}
          options={[
            { value: '', label: t('machines.allTypes') },
            ...(types.data ?? []).map((type) => ({
              value: String(type.id),
              label: t(`machineTypes.${type.code}`, { defaultValue: type.name }),
            })),
          ]}
          onChange={(event) => change('type', event.target.value || null)}
        />
        <SelectField
          label={t('machines.status')}
          value={status}
          options={[
            { value: '', label: t('machines.allStatuses') },
            ...MACHINE_STATUSES.map((value) => ({ value, label: t(`machines.statuses.${value}`) })),
          ]}
          onChange={(event) => change('status', event.target.value || null)}
        />
      </div>
      <DataTable
        dense
        columns={columns}
        rows={result?.items ?? []}
        isLoading={machines.isPending}
        error={
          machines.error
            ? machines.error instanceof ApiError
              ? machines.error.message
              : t('table.error')
            : undefined
        }
        onRetry={() => void machines.refetch()}
        retryLabel={t('common.retry')}
        loadingLabel={t('table.loading')}
        emptyLabel={filtered ? t('machines.noMatch') : t('machines.none')}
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
      <Drawer open={panel !== null} title={drawerTitle} onClose={close}>
        {panel?.kind === 'add' && <MachineForm types={types.data ?? []} onSaved={close} />}
        {panel?.kind === 'edit' && (
          <MachineForm types={types.data ?? []} machine={panel.machine} onSaved={close} />
        )}
        {panel?.kind === 'service' && <ServiceForm machine={panel.machine} onSaved={close} />}
      </Drawer>
    </section>
  );
}
