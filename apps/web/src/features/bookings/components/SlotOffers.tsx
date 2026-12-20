// Freed slots (a booking was cancelled) with the waiting farmers who should be offered each one, in
// queue order. Nothing is booked until the office presses "Give this slot".
import { useTranslation } from 'react-i18next';
import { Sparkles } from 'lucide-react';
import type { SlotOffer, SlotOfferCandidate } from '@dharti/shared';
import { ui } from '../../../lib/ui';
import { useReschedule, useSlotOffers } from '../bookings.api';

function slotLabel(offer: SlotOffer, language: string | undefined): string {
  const start = new Date(offer.startsAt);
  const end = new Date(start.getTime() + offer.hours * 3_600_000);
  const locale = language === 'hi' ? 'hi-IN' : 'en-IN';
  const day = new Intl.DateTimeFormat(locale, {
    timeZone: 'Asia/Kolkata',
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  }).format(start);
  const time = new Intl.DateTimeFormat(locale, {
    timeZone: 'Asia/Kolkata',
    hour: 'numeric',
    minute: '2-digit',
  });
  return `${day}, ${time.format(start)} – ${time.format(end)}`;
}

function Candidate({ offer, candidate }: { offer: SlotOffer; candidate: SlotOfferCandidate }) {
  const { t } = useTranslation();
  const give = useReschedule(candidate.bookingId);
  return (
    <li className="flex flex-wrap items-center gap-3 rounded-xl bg-canvas px-3 py-2.5">
      <span className="grid size-8 shrink-0 place-items-center rounded-full bg-gold-50 text-sm font-bold text-gold-700">
        {candidate.position}
      </span>
      <div className="min-w-0 flex-1">
        <p className="font-semibold">
          {candidate.farmerName} <span className="font-normal text-muted">· {candidate.villageName}</span>
        </p>
        <p className="text-sm text-muted">
          {t('board.offers.wanted', { date: candidate.preferredDate })}
          {candidate.sameDay && ` · ${t('board.offers.sameDay')}`}
          {candidate.overrideReason && ` · ${t('board.offers.moved', { reason: candidate.overrideReason })}`}
        </p>
        {give.error && (
          <p role="alert" className="text-sm text-danger">
            {give.error instanceof Error ? give.error.message : t('common.error')}
          </p>
        )}
      </div>
      <button
        type="button"
        className={ui.primary}
        disabled={give.isPending}
        onClick={() =>
          give.mutate({
            slot: { startsAt: offer.startsAt, hours: offer.hours },
            reason: t('board.offers.reason'),
          })
        }
      >
        {t('board.offers.give')}
      </button>
    </li>
  );
}

export function SlotOffers() {
  const { t, i18n } = useTranslation();
  const offers = useSlotOffers();
  const items = offers.data?.items ?? [];
  if (items.length === 0) return null;
  return (
    <section className={`${ui.card} grid gap-4 p-5 sm:p-6`} aria-labelledby="slot-offers-title">
      <div className="flex flex-wrap items-center gap-3">
        <span className="grid size-10 place-items-center rounded-xl bg-gold-50 text-gold-700">
          <Sparkles className="size-5" aria-hidden />
        </span>
        <div>
          <h2 id="slot-offers-title" className="text-lg font-bold">
            {t('board.offers.title')}
          </h2>
          <p className="text-sm text-muted">{t('board.offers.hint')}</p>
        </div>
      </div>
      <ul className="grid gap-4">
        {items.map((offer) => (
          <li key={`${offer.machineId}-${offer.startsAt}`} className="grid gap-2">
            <p className="font-semibold">
              {offer.serviceName} · {offer.machineCode}
              <span className="font-normal text-muted"> · {slotLabel(offer, i18n.language)}</span>
            </p>
            <ul className="grid gap-2">
              {offer.candidates.map((candidate) => (
                <Candidate key={candidate.bookingId} offer={offer} candidate={candidate} />
              ))}
            </ul>
          </li>
        ))}
      </ul>
    </section>
  );
}
