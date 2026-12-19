// Pure helpers that place schedule blocks on the day grid. Kept apart from React so they can be tested.
export const DAY_START_HOUR = 6;
export const DAY_END_HOUR = 20;
const DAY_MINUTES = (DAY_END_HOUR - DAY_START_HOUR) * 60;
const IST_OFFSET_MINUTES = 330;

/** Minutes after midnight in Indian Standard Time, whatever the viewer's own time zone is. */
export function minutesInIst(iso: string): number {
  const date = new Date(iso);
  const total = date.getUTCHours() * 60 + date.getUTCMinutes() + IST_OFFSET_MINUTES;
  return total % (24 * 60);
}

export function formatIstTime(iso: string): string {
  const minutes = minutesInIst(iso);
  const hours = Math.floor(minutes / 60);
  const rest = String(minutes % 60).padStart(2, '0');
  const suffix = hours >= 12 ? 'pm' : 'am';
  return `${hours % 12 === 0 ? 12 : hours % 12}:${rest} ${suffix}`;
}

/** Left offset and width as percentages of the working day. Blocks outside the window are clipped. */
export function blockPosition(startsAt: string, endsAt: string): { left: number; width: number } | null {
  const start = Math.max(minutesInIst(startsAt) - DAY_START_HOUR * 60, 0);
  const durationMinutes = (new Date(endsAt).getTime() - new Date(startsAt).getTime()) / 60_000;
  const end = Math.min(minutesInIst(startsAt) - DAY_START_HOUR * 60 + durationMinutes, DAY_MINUTES);
  if (end <= start) return null;
  return { left: (start / DAY_MINUTES) * 100, width: ((end - start) / DAY_MINUTES) * 100 };
}

export const hourMarks = Array.from(
  { length: (DAY_END_HOUR - DAY_START_HOUR) / 2 + 1 },
  (_, i) => DAY_START_HOUR + i * 2,
);

export function todayInIst(now = new Date()): string {
  return new Date(now.getTime() + IST_OFFSET_MINUTES * 60_000).toISOString().slice(0, 10);
}
