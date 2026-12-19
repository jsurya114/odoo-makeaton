// One farmer: contact details, khata, recent bookings, tools out and fields.
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { useParams } from 'react-router-dom';
import { PageHeader } from '../../../components/common/PageHeader';
import { ApiError } from '../../../lib/api-client';
import { localizedName } from '../../../lib/localized';
import { FarmerActivity } from '../components/FarmerActivity';
import { FieldsSection } from '../components/FieldsSection';
import { KhataCard } from '../components/KhataCard';
import { useFarmer } from '../farmers.api';

export function FarmerProfilePage() {
  const { t, i18n } = useTranslation();
  const id = Number(useParams().id);
  const farmer = useFarmer(id);
  // A refused refetch (signed out, or not allowed) must not keep showing the profile that was cached before.
  const refused =
    farmer.error instanceof ApiError && (farmer.error.status === 401 || farmer.error.status === 403);
  const profile = refused ? undefined : farmer.data;

  useEffect(() => {
    document.title = `${profile?.fullName ?? t('farmers.title')} · ${t('app.name')}`;
  }, [profile?.fullName, t, i18n.resolvedLanguage]);

  const back = { to: '/farmers', label: t('farmers.title') };
  if (farmer.isPending)
    return (
      <p role="status" className="text-sm text-muted">
        {t('common.loading')}
      </p>
    );
  if (!profile) {
    const notFound = farmer.error instanceof ApiError && farmer.error.status === 404;
    return (
      <section>
        <PageHeader title={t('farmers.notFound')} backTo={back} />
        <div role="alert" className="grid justify-items-start gap-3 text-sm text-danger">
          <p>{notFound ? t('farmers.notFoundText') : t('common.error')}</p>
          {!notFound && (
            <button
              className="min-h-11 rounded-lg border border-danger px-4 font-medium"
              onClick={() => void farmer.refetch()}
            >
              {t('common.retry')}
            </button>
          )}
        </div>
      </section>
    );
  }

  return (
    <section className="grid gap-6">
      <PageHeader
        title={profile.fullName}
        backTo={back}
        description={`${profile.phone} · ${localizedName(profile.villageName, profile.villageNameHi, i18n.resolvedLanguage)}`}
      />
      <KhataCard khata={profile.khata} />
      <FarmerActivity profile={profile} />
      <FieldsSection profile={profile} />
    </section>
  );
}
