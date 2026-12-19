// The business day is India's: a phone set to another zone must still ask for the Indian "today".

/** Today's date in India as "2026-12-19". */
export function todayInIndia(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}
