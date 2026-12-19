// Records that staff called the farmer back. A caller we do not know yet becomes a farmer here: name and village.
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import type { RequestItem, VillageItem } from '@dharti/shared';
import { FormField } from '../../../components/common/FormField';
import { ApiError } from '../../../lib/api-client';
import { ui } from '../../../lib/ui';
import { VillagePicker } from '../../farmers/components/VillagePicker';
import { bookRequestPath, useCallBack } from '../requests.api';

type CallBackDialogProps = { request: RequestItem; onClose: () => void };

export function CallBackDialog({ request, onClose }: CallBackDialogProps) {
  const { t } = useTranslation();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const callBack = useCallBack(request.id);
  // The server links a caller to the farmer who owns the number. Only when it finds none do we ask for details.
  const [needsFarmer, setNeedsFarmer] = useState(false);
  const [fullName, setFullName] = useState('');
  const [village, setVillage] = useState<VillageItem | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [farmerId, setFarmerId] = useState<number | null>(null);

  useEffect(() => {
    dialogRef.current?.showModal();
  }, []);

  async function submit() {
    setError(null);
    if (needsFarmer && (!fullName.trim() || !village)) return setError(t('requests.needFarmer'));
    try {
      const done = await callBack.mutateAsync(
        needsFarmer && village ? { fullName: fullName.trim(), villageId: village.id } : {},
      );
      setFarmerId(done.farmerId);
    } catch (failure: unknown) {
      if (failure instanceof ApiError && failure.code === 'FARMER_NEEDED') return setNeedsFarmer(true);
      setError(failure instanceof ApiError ? failure.message : t('common.error'));
    }
  }

  return (
    <dialog
      ref={dialogRef}
      onCancel={onClose}
      onClose={onClose}
      className="m-auto w-11/12 max-w-md overflow-visible rounded-card bg-surface p-6 text-ink shadow-xl backdrop:bg-ink/40"
    >
      <h2 className="text-lg font-bold">{t('requests.callBackTitle')}</h2>
      <p className="mt-1 text-sm text-muted">
        <span className="tabular-nums">{request.callerPhone}</span>
        {request.farmerName && ` · ${request.farmerName}`}
      </p>
      {farmerId === null ? (
        <div className="mt-4 grid gap-4">
          {!needsFarmer ? (
            <p className="text-sm">{t('requests.callBackKnown')}</p>
          ) : (
            <>
              <p className="text-sm">{t('requests.callBackNew')}</p>
              <FormField
                label={t('farmers.fullName')}
                autoComplete="off"
                value={fullName}
                onChange={(event) => setFullName(event.target.value)}
              />
              <VillagePicker label={t('farmers.village')} value={village} onChange={setVillage} />
            </>
          )}
          {error && (
            <p role="alert" className="text-sm text-danger">
              {error}
            </p>
          )}
          <div className="flex flex-wrap justify-end gap-3">
            <button
              type="button"
              className="min-h-11 rounded-xl border border-line bg-surface transition hover:bg-brand-50 px-4 text-sm font-medium"
              onClick={onClose}
            >
              {t('common.cancel')}
            </button>
            <button
              type="button"
              disabled={callBack.isPending}
              className="min-h-11 rounded-xl bg-brand-600 shadow-button transition hover:bg-brand-700 px-4 text-sm font-semibold text-white disabled:opacity-60"
              onClick={() => void submit()}
            >
              {callBack.isPending ? t('common.saving') : t('requests.markCalledBack')}
            </button>
          </div>
        </div>
      ) : (
        <div className="mt-4 grid gap-4">
          <p role="status" className="text-sm text-brand-700">
            {t('requests.calledBack')}
          </p>
          <div className="flex flex-wrap justify-end gap-3">
            <Link
              className="inline-flex min-h-11 items-center rounded-xl border border-line bg-surface px-4 transition hover:bg-brand-50 text-sm font-medium"
              to={`/farmers/${farmerId}`}
            >
              {t('requests.openFarmer')}
            </Link>
            <button type="button" className={ui.secondary} onClick={onClose}>
              {t('requests.done')}
            </button>
            <Link className={ui.primary} to={bookRequestPath(farmerId, request.id)}>
              {t('requests.bookNow')}
            </Link>
          </div>
        </div>
      )}
    </dialog>
  );
}
