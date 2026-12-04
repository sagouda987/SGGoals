/** Weekly Communication practice schedule, independent of Book reading. */

export const COMMUNICATION_PRACTICE_START_DATE = '2026-12-06';
export const COMMUNICATION_PRACTICE_LABEL = 'Communication practice';

/** True for the Communication practice habit itself, not Book reading's old combined label. */
export function isCommunicationPracticeText(text: string) {
  return text.trim().toUpperCase().replace(/[^A-Z0-9]/g, '') === 'COMMUNICATIONPRACTICE';
}

/**
 * True on Sundays on or after 6 Dec 2026, the first scheduled week.
 * Before that date the habit did not exist, so it should not appear or count as missed.
 */
export function isCommunicationPracticeDay(dateKey: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) return false;
  if (dateKey < COMMUNICATION_PRACTICE_START_DATE) return false;
  return new Date(`${dateKey}T00:00:00Z`).getUTCDay() === 0;
}
