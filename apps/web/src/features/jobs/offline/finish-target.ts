// Which job card a finish goes to, and from which start reading. The card itself is read online, but the day
// saved on the phone carries the card id and the start reading too, so a job that was started online can be
// finished without signal even when its detail was never opened.
import type { JobCardItem, OperatorJob } from '@dharti/shared';

export type FinishTarget = { cardId: number; hourMeterStart: string };

export function finishTarget(
  job: Pick<OperatorJob, 'jobCardId' | 'hourMeterStart'>,
  card: Pick<JobCardItem, 'id' | 'hourMeterStart'> | undefined,
): FinishTarget | null {
  const cardId = card?.id ?? job.jobCardId;
  const hourMeterStart = card?.hourMeterStart ?? job.hourMeterStart;
  return cardId === null || hourMeterStart === null ? null : { cardId, hourMeterStart };
}
