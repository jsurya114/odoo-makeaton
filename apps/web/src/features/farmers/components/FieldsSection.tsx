// A farmer's saved fields, with the form to add another one.
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { FarmerProfile, FieldItem } from '@dharti/shared';
import { DataTable, type DataColumn } from '../../../components/common/DataTable';
import { AreaText } from '../../../components/common/FormattedValue';
import { Pagination } from '../../../components/common/Pagination';
import { ApiError } from '../../../lib/api-client';
import { useFarmerFields, type FarmerScope } from '../farmers.api';
import { FieldForm } from './FieldForm';

/** `scope` is 'me' in the farmer's own portal, which reads and saves through their own routes. */
export function FieldsSection({
  profile,
  scope = profile.id,
}: {
  profile: FarmerProfile;
  scope?: FarmerScope;
}) {
  const { t } = useTranslation();
  const [page, setPage] = useState(1);
  const fields = useFarmerFields(scope, page);
  const columns: DataColumn<FieldItem>[] = [
    {
      key: 'label',
      header: t('fields.label'),
      render: (row) => <span className="font-medium">{row.label}</span>,
    },
    {
      key: 'area',
      header: t('fields.area'),
      align: 'end',
      render: (row) => <AreaText acres={row.areaAcres} />,
    },
    {
      key: 'entered',
      header: t('fields.entered'),
      align: 'end',
      render: (row) => `${Number(row.enteredArea)} ${t(`fields.units.${row.enteredUnit}`)}`,
    },
  ];
  const result = fields.data;

  return (
    <section aria-labelledby="fields-title" className="grid gap-6 lg:grid-cols-[3fr_2fr]">
      <div>
        <h2 id="fields-title" className="mb-4 text-lg font-bold">
          {t('fields.title', { count: profile.fieldCount })}
        </h2>
        <DataTable
          columns={columns}
          rows={result?.items ?? []}
          isLoading={fields.isPending}
          error={
            fields.error
              ? fields.error instanceof ApiError
                ? fields.error.message
                : t('table.error')
              : undefined
          }
          onRetry={() => void fields.refetch()}
          retryLabel={t('common.retry')}
          loadingLabel={t('table.loading')}
          emptyLabel={t('fields.empty')}
        />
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
      </div>
      <div className="rounded-card border border-line bg-surface shadow-card p-6">
        <FieldForm
          farmerId={scope}
          defaultVillage={{ id: profile.villageId, name: profile.villageName, nameHi: profile.villageNameHi }}
        />
      </div>
    </section>
  );
}
