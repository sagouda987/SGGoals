/** Book reading schedule, independent of focus-target minutes.
 *
 * 2026-10-26 .. 2026-12-08: every other reporting day (26 Oct 2026 is a reading day).
 * From 2026-12-09: once a week, on Saturdays (first weekly Saturday: 12 Dec 2026).
 */

export const BOOK_SPEAKING_START_DATE = '2026-10-26';
/** From this reporting day (3 AM IST), Book reading is weekly on Saturday. */
export const BOOK_READING_WEEKLY_START_DATE = '2026-12-09';
export const BOOK_READING_WEEKDAY = 6; // Saturday
export type BookSpeakingMode = 'book' | 'speaking' | 'combined';

const DAY_MS = 86400000;

export function bookSpeakingMode(dateKey: string): BookSpeakingMode {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) return 'combined';
  if (dateKey < BOOK_SPEAKING_START_DATE) return 'combined';
  if (dateKey >= BOOK_READING_WEEKLY_START_DATE) {
    return new Date(`${dateKey}T00:00:00Z`).getUTCDay() === BOOK_READING_WEEKDAY ? 'book' : 'speaking';
  }
  const diff = Math.round((Date.parse(`${dateKey}T00:00:00Z`) - Date.parse(`${BOOK_SPEAKING_START_DATE}T00:00:00Z`)) / DAY_MS);
  return diff % 2 === 0 ? 'book' : 'speaking';
}

/** True on days the Book reading habit should appear and can be missed. */
export function isBookReadingDay(dateKey: string) {
  const mode = bookSpeakingMode(dateKey);
  return mode === 'book' || mode === 'combined';
}

/** True once Book reading follows the weekly Saturday schedule (no time tracking). */
export function isBookReadingWeeklyEra(dateKey: string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(dateKey) && dateKey >= BOOK_READING_WEEKLY_START_DATE;
}
