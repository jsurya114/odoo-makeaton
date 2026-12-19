// The farmer book: search by name, phone or village, filter by village, sort, and open a farmer's profile.
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useSearchParams } from 'react-router-dom';
import type { FarmerListItem } from '@dharti/shared';
import { DataTable, type DataColumn } from '../../../components/common/DataTable';
import { PageHeader } from '../../../components/common/PageHeader';
import { Pagination } from '../../../components/common/Pagination';
import { SearchInput } from '../../../components/common/SearchInput';
import { SelectField } from '../../../components/common/SelectField';
import { ApiError } from '../../../lib/api-client';
import { localizedName } from '../../../lib/localized';
import { useDebouncedValue } from '../../../lib/use-debounced-value';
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
  const page = Math.max(1, Number(params.get('page')) || 1);
  const filters: FarmerFilters = {
    sort,
    page,
    ...(q.length >= MIN_SEARCH ? { q } : {}),
    ...(villageId ? { villageId } : {}),
  };
  const farmers = useFarmers(filters);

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
        <Link
          className="font-medium text-brand-700 underline-offset-2 hover:underline"
          to={`/farmers/${row.id}`}
        >
          {row.fullName}
        </Link>
      ),
    },
    {
      key: 'phone',
      header: t('farmers.phone'),
      render: (row) => <span className="tabular-nums">{row.phone}</span>,
    },
    {
      key: 'village',
      header: t('farmers.village'),
      render: (row) => localizedName(row.villageName, row.villageNameHi, i18n.resolvedLanguage),
    },
  ];

  const result = farmers.data;
  return (
    <section>
      <PageHeader
        title={t('farmers.title')}
        description={result ? t('farmers.count', { count: result.total }) : undefined}
        action={
          <Link
            className="inline-flex min-h-12 items-center rounded-lg bg-brand-600 px-5 font-medium text-white"
            to="/farmers/new"
          >
            {t('farmers.new')}
          </Link>
        }
      />
      <div className="mb-4 grid items-start gap-4 md:grid-cols-[2fr_1fr_1fr]">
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
          label={t('farmers.sort')}
          value={sort}
          options={[
            { value: 'name', label: t('farmers.sortName') },
            { value: 'newest', label: t('farmers.sortNewest') },
          ]}
          onChange={(event) => change('sort', event.target.value === 'name' ? null : event.target.value)}
        />
      </div>
      <DataTable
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
    </section>
  );
}
