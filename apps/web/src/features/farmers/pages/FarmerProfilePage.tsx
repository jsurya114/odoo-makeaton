// One farmer: contact details, khata, recent bookings, tools out and fields.
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useParams } from 'react-router-dom';
import { ChevronLeft, Languages, MapPin, Pencil, Phone, UsersRound } from 'lucide-react';
import { Drawer } from '../../../components/common/Drawer';
import { PageHeader } from '../../../components/common/PageHeader';
import { ApiError } from '../../../lib/api-client';
import { localizedName } from '../../../lib/localized';
import { initials, ui } from '../../../lib/ui';
import { FarmerAccessCard } from '../components/FarmerAccessCard';
import { FarmerEditForm } from '../components/FarmerEditForm';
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
  const [editing, setEditing] = useState(false);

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
              className="min-h-11 rounded-xl border border-danger bg-surface px-4 font-medium"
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
      <div className="grid animate-rise gap-3">
        <Link
          className="inline-flex min-h-11 w-fit items-center gap-1 text-sm font-medium text-brand-700 hover:text-brand-800"
          to={back.to}
        >
          <ChevronLeft className="size-4" aria-hidden />
          {back.label}
        </Link>
        <header className={`${ui.card} relative overflow-hidden`}>
          <div aria-hidden="true" className="h-20 bg-gradient-to-r from-brand-700 via-brand-600 to-gold/80" />
          <div className="flex flex-wrap items-end gap-5 px-6 pb-6">
            <span className="-mt-10 grid size-24 shrink-0 place-items-center rounded-full bg-gradient-to-br from-brand-50 to-brand-100 text-3xl font-bold text-brand-700 ring-[6px] ring-surface">
              {initials(profile.fullName)}
            </span>
            <div className="grid gap-2 pt-3">
              <h1 className="text-2xl font-bold sm:text-3xl">{profile.fullName}</h1>
              <ul className="flex flex-wrap gap-2 text-sm">
                <li className="inline-flex items-center gap-1.5 rounded-full bg-canvas px-3 py-1">
                  <MapPin className="size-4 text-brand-600" aria-hidden />
                  {localizedName(profile.villageName, profile.villageNameHi, i18n.resolvedLanguage)}
                </li>
                <li>
                  <a
                    href={`tel:${profile.phone}`}
                    className="inline-flex items-center gap-1.5 rounded-full bg-canvas px-3 py-1 tabular-nums hover:bg-brand-50"
                  >
                    <Phone className="size-4 text-brand-600" aria-hidden />
                    {profile.phone}
                  </a>
                </li>
                <li className="inline-flex items-center gap-1.5 rounded-full bg-canvas px-3 py-1">
                  <Languages className="size-4 text-brand-600" aria-hidden />
                  {profile.preferredLanguage === 'hi' ? 'हिंदी' : 'English'}
                </li>
                {profile.groupName && (
                  <li className="inline-flex items-center gap-1.5 rounded-full bg-gold-50 px-3 py-1 font-medium text-gold-700">
                    <UsersRound className="size-4" aria-hidden />
                    {profile.groupName}
                  </li>
                )}
              </ul>
            </div>
            <button type="button" className={`${ui.secondary} ml-auto`} onClick={() => setEditing(true)}>
              <Pencil className="size-4" aria-hidden />
              {t('farmers.edit')}
            </button>
          </div>
        </header>
      </div>
      <KhataCard khata={profile.khata} />
      <FarmerActivity profile={profile} />
      <FieldsSection profile={profile} />
      <FarmerAccessCard farmerId={profile.id} />
      <Drawer open={editing} title={t('farmers.editTitle')} onClose={() => setEditing(false)}>
        <FarmerEditForm key={profile.id} profile={profile} onDone={() => setEditing(false)} />
      </Drawer>
    </section>
  );
}
