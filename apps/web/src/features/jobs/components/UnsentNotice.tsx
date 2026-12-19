// Tells the operator about work still on the phone: how many jobs are not sent, and any the server refused.
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { useOnline, useDrafts } from '../offline/use-offline';
import { draftStore } from '../offline/offline.db';

export function UnsentNotice() {
  const { t } = useTranslation();
  const online = useOnline();
  const drafts = useDrafts();
  const waiting = drafts.filter((draft) => !draft.failed);
  const refused = drafts.filter((draft) => draft.failed);

  return (
    <div className="mb-4 grid gap-3">
      {!online && (
        <p role="status" className="rounded-lg bg-status-warning-bg p-3 text-sm text-warning">
          {t('jobs.noSignal')}
        </p>
      )}
      {waiting.length > 0 && (
        <p role="status" className="rounded-lg bg-status-warning-bg p-3 text-sm font-medium text-warning">
          {t('jobs.unsent', { count: waiting.length })}
        </p>
      )}
      {refused.map((draft) => (
        <div
          key={draft.bookingId}
          role="alert"
          className="grid gap-2 rounded-lg bg-status-danger-bg p-3 text-sm text-danger"
        >
          <p>{t('jobs.draftRefused', { message: draft.failed })}</p>
          <div className="flex flex-wrap gap-3">
            <Link className="min-h-11 content-center font-medium underline" to={`/jobs/${draft.bookingId}`}>
              {t('jobs.openJob')}
            </Link>
            <button
              type="button"
              className="min-h-11 rounded-lg border border-danger px-4 font-medium"
              onClick={() => void draftStore.remove(draft.bookingId)}
            >
              {t('jobs.discard')}
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}
