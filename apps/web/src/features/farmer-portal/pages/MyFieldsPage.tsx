// The farmer's own fields, with the same table and form the office uses for a farmer.
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { PageHeader } from '../../../components/common/PageHeader';
import { ui } from '../../../lib/ui';
import { FieldsSection } from '../../farmers/components/FieldsSection';
import { useFarmer } from '../../farmers/farmers.api';

export function MyFieldsPage() {
  const { t, i18n } = useTranslation();
  const profile = useFarmer('me');

  useEffect(() => {
    document.title = `${t('navigation.myFields')} · ${t('app.name')}`;
  }, [t, i18n.resolvedLanguage]);

  return (
    <section>
      <PageHeader
        title={t('navigation.myFields')}
        backTo={{ to: '/my', label: t('navigation.myBookings') }}
      />
      {profile.isPending && (
        <p role="status" className="text-sm text-muted">
          {t('common.loading')}
        </p>
      )}
      {profile.isError && (
        <div role="alert" className="grid justify-items-start gap-3 text-sm text-danger">
          <p>{t('common.error')}</p>
          <button type="button" className={ui.secondary} onClick={() => void profile.refetch()}>
            {t('common.retry')}
          </button>
        </div>
      )}
      {profile.data && <FieldsSection profile={profile.data} scope="me" />}
    </section>
  );
}
