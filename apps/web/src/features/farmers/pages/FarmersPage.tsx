// The farmer book: search by name, phone or village, filter by village, sort, and open a farmer's profile.
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useSearchParams } from 'react-router-dom';
import { UserRoundPlus, UsersRound } from 'lucide-react';
import type { FarmerListItem } from '@dharti/shared';
import { DataTable, type DataColumn } from '../../../components/common/DataTable';
import { PageHeader } from '../../../components/common/PageHeader';
import { Pagination } from '../../../components/common/Pagination';
import { SearchInput } from '../../../components/common/SearchInput';
import { SelectField } from '../../../components/common/SelectField';
import { ApiError } from '../../../lib/api-client';
import { localizedName } from '../../../lib/localized';
import { initials, ui } from '../../../lib/ui';
import { useDebouncedValue } from '../../../lib/use-debounced-value';
import { FarmerPreview } from '../components/FarmerPreview';
import { VillagePicker } from '../components/VillagePicker';
import { useFarmers, type FarmerFilters } from '../farmers.api';

const MIN_SEARCH = 2;

export function FarmersPage() {
  const { t, i18n } = useTranslation();
  const [params, setParams] = useSearchParams();
  const [text, setText] = useState(params.get('q') ?? '');
  // The village filter lives in the address too (id for the list, name only to show in the picker).
  const villageId = Number(params.get('villageId')) || undefined;
  const village = villageId ? { id: villageId, name: params.get('village') ?? '', nameHi: null } : null;
  const q = useDebouncedValue(text.trim());
  const sort = params.get('sort') === 'newest' ? 'newest' : 'name';
  const waiting = params.get('login') === 'waiting';
  const page = Math.max(1, Number(params.get('page')) || 1);
  const filters: FarmerFilters = {
    sort,
    page,
    ...(q.length >= MIN_SEARCH ? { q } : {}),
    ...(villageId ? { villageId } : {}),
    ...(waiting ? { login: 'waiting' as const } : {}),
  };
  const farmers = useFarmers(filters);
  const [picked, setPicked] = useState<number | null>(null);

  useEffect(() => {
    document.title = `${t('farmers.title')} · ${t('app.name')}`;
  }, [t, i18n.resolvedLanguage]);

  // The search text lives in the address, so a refresh or a shared link shows the same list.
  useEffect(() => {
    const wanted = q.length >= MIN_SEARCH ? q : '';
    if ((params.get('q') ?? '') === wanted) return;
    setParams(
      (previous) => {
        const next = new URLSearchParams(previous);
        if (wanted) next.set('q', wanted);
        else next.delete('q');
        next.delete('page');
        return next;
      },
      { replace: true },
    );
  }, [q, params, setParams]);

  function change(name: string, value: string | null) {
    setParams((previous) => {
      const next = new URLSearchParams(previous);
      if (value) next.set(name, value);
      else next.delete(name);
      if (name !== 'page') next.delete('page');
      return next;
    });
  }

  const columns: DataColumn<FarmerListItem>[] = [
    {
      key: 'name',
      header: t('farmers.fullName'),
      render: (row) => (
        <span className="flex items-center gap-3">
          <span
            aria-hidden="true"
            className="grid size-9 shrink-0 place-items-center rounded-full bg-brand-50 text-xs font-bold text-brand-700"
          >
            {initials(row.fullName)}
          </span>
          <Link
            className="font-semibold text-ink underline-offset-2 hover:text-brand-700 hover:underline"
            to={`/farmers/${row.id}`}
          >
            {row.fullName}
          </Link>
        </span>
      ),
    },
    {
      key: 'phone',
      header: t('farmers.phone'),
      render: (row) => <span className="tabular-nums text-ink/80">{row.phone}</span>,
    },
    {
      key: 'village',
      header: t('farmers.village'),
      render: (row) => localizedName(row.villageName, row.villageNameHi, i18n.resolvedLanguage),
    },
  ];

  const result = farmers.data;
  // The preview follows the picked row, or the first farmer on the page until one is picked.
  const previewId = result?.items.find((item) => item.id === picked)?.id ?? result?.items[0]?.id ?? null;
  return (
    <section>
      <PageHeader
        title={t('farmers.title')}
        icon={UsersRound}
        description={result ? t('farmers.count', { count: result.total }) : undefined}
        action={
          <Link className={ui.primary} to="/farmers/new">
            <UserRoundPlus className="size-4" aria-hidden />
            {t('farmers.new')}
          </Link>
        }
      />
      <div
        className={`${ui.card} mb-4 grid items-start gap-4 p-4 md:grid-cols-2 xl:grid-cols-[2fr_1fr_1fr_1fr]`}
      >
        <SearchInput
          label={t('farmers.search')}
          placeholder={t('farmers.searchHint')}
          value={text}
          onChange={setText}
        />
        <VillagePicker
          label={t('farmers.village')}
          value={village}
          onChange={(next) => {
            setParams((previous) => {
              const search = new URLSearchParams(previous);
              if (next) {
                search.set('villageId', String(next.id));
                search.set('village', next.name);
              } else {
                search.delete('villageId');
                search.delete('village');
              }
              search.delete('page');
              return search;
            });
          }}
        />
        <SelectField
          label={t('farmers.show')}
          value={waiting ? 'waiting' : 'all'}
          options={[
            { value: 'all', label: t('farmers.showAll') },
            { value: 'waiting', label: t('farmers.showWaiting') },
          ]}
          onChange={(event) => change('login', event.target.value === 'waiting' ? 'waiting' : null)}
        />
        <SelectField
          label={t('farmers.sort')}
          value={sort}
          options={[
            { value: 'name', label: t('farmers.sortName') },
            { value: 'newest', label: t('farmers.sortNewest') },
          ]}
          onChange={(event) => change('sort', event.target.value === 'name' ? null : event.target.value)}
        />
      </div>
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="min-w-0">
          <DataTable
            onRowClick={(row) => setPicked(row.id)}
            {...(previewId !== null ? { selectedId: previewId } : {})}
            columns={columns}
            rows={result?.items ?? []}
            isLoading={farmers.isPending}
            error={
              farmers.error
                ? farmers.error instanceof ApiError
                  ? farmers.error.message
                  : t('table.error')
                : undefined
            }
            onRetry={() => void farmers.refetch()}
            retryLabel={t('common.retry')}
            loadingLabel={t('table.loading')}
            emptyLabel={t('farmers.empty')}
          />
          {result && (
            <Pagination
              page={result.page}
              pages={result.pages}
              onPageChange={(next) => change('page', next > 1 ? String(next) : null)}
              previousLabel={t('common.previous')}
              nextLabel={t('common.next')}
              pageLabel={t('common.page', { current: result.page, total: result.pages })}
              navigationLabel={t('common.pagination')}
            />
          )}
        </div>
        <div className="hidden lg:block">{previewId !== null && <FarmerPreview id={previewId} />}</div>
      </div>
    </section>
  );
}
