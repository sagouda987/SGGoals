/** Weekly Communication practice schedule, independent of Book reading.
 *
 * From 6 Dec 2026, Communication practice is a once-a-week habit that can be done on ANY day of
 * its week. Weeks run Monday to Sunday (reporting days, which start at 3 AM IST).
 * It shows in Today and in Must-task focus every day until it is completed for the current week;
 * once completed it stays hidden until the next Monday. It is missed only if the week ends
 * (Sunday) without a completion.
 */

import { istFocusDateKey, shiftReportingDateKey } from '../must-focus-targets';

export const COMMUNICATION_PRACTICE_START_DATE = '2026-12-06';
export const COMMUNICATION_PRACTICE_LABEL = 'Communication practice';

/** True for the Communication practice habit itself, not Book reading's old combined label. */
export function isCommunicationPracticeText(text: string) {
  return text.trim().toUpperCase().replace(/[^A-Z0-9]/g, '') === 'COMMUNICATIONPRACTICE';
}

function isDateKey(dateKey: string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(dateKey);
}

function weekday(dateKey: string) {
  return new Date(`${dateKey}T00:00:00Z`).getUTCDay(); // 0 = Sunday
}

/** Monday of the Monday-Sunday week containing dateKey. */
export function communicationWeekStart(dateKey: string) {
  if (!isDateKey(dateKey)) return '';
  const day = weekday(dateKey);
  return shiftReportingDateKey(dateKey, day === 0 ? -6 : 1 - day);
}

/** True on days the habit exists at all (from 6 Dec 2026). It can be done on any of these days. */
export function isCommunicationPracticeActive(dateKey: string) {
  return isDateKey(dateKey) && dateKey >= COMMUNICATION_PRACTICE_START_DATE;
}

/**
 * True on Sundays on or after 6 Dec 2026: the last day (deadline) of each Communication practice week.
 */
export function isCommunicationPracticeDay(dateKey: string) {
  if (!isCommunicationPracticeActive(dateKey)) return false;
  return weekday(dateKey) === 0;
}

export type CommunicationEvent = {
  kind: string;
  createdAt: string;
  code?: string | null;
  taskText?: string | null;
};

function isCommunicationEvent(event: CommunicationEvent) {
  if (event.code === 'COMMUNICATIONPRACTICE') return true;
  return Boolean(event.taskText && isCommunicationPracticeText(event.taskText));
}

/**
 * Week start (Monday) -> reporting day on which Communication practice was completed for that week.
 * A completion marks its week done on that day; a later undo on a day of the same week reopens it.
 * If completed twice in a week, the first completion day is kept.
 */
export function communicationWeekCompletions(events: CommunicationEvent[]) {
  const result = new Map<string, string>();
  const ordered = [...events]
    .filter((event) => (event.kind === 'completion' || event.kind === 'undo') && isCommunicationEvent(event))
    .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
  for (const event of ordered) {
    const day = istFocusDateKey(event.createdAt);
    if (!day) continue;
    const week = communicationWeekStart(day);
    if (event.kind === 'undo') result.delete(week);
    else if (!result.has(week)) result.set(week, day);
  }
  return result;
}

export type CommunicationWeekStatus = {
  active: boolean; // habit exists on this day
  weekStart: string;
  completionDay: string | null; // day this week's completion was recorded, if any
  doneThisWeek: boolean;
  doneEarlierThisWeek: boolean; // completed on an earlier day of this week
  doneToday: boolean;
  show: boolean; // show in Today / Must-task focus: active and not completed on an earlier day this week
  deadlineDay: boolean; // Sunday: missing the week counts against this day
};

export function communicationWeekStatus(events: CommunicationEvent[], dateKey: string): CommunicationWeekStatus {
  const active = isCommunicationPracticeActive(dateKey);
  const weekStart = communicationWeekStart(dateKey);
  const recorded = (weekStart && communicationWeekCompletions(events).get(weekStart)) || null;
  const completionDay = recorded && recorded <= dateKey ? recorded : null;
  const doneThisWeek = Boolean(completionDay);
  const doneToday = completionDay === dateKey;
  const doneEarlierThisWeek = doneThisWeek && !doneToday;
  return {
    active,
    weekStart,
    completionDay,
    doneThisWeek,
    doneEarlierThisWeek,
    doneToday,
    show: active && !doneEarlierThisWeek,
    deadlineDay: active && weekday(dateKey) === 0
  };
}

/**
 * Whether Communication practice is part of a day's main targets:
 * on the day it was completed for the week, or on the week's Sunday deadline if the week is still open.
 */
export function isCommunicationMainTargetDay(events: CommunicationEvent[], dateKey: string) {
  const status = communicationWeekStatus(events, dateKey);
  if (!status.active) return false;
  if (status.doneToday) return true;
  return status.deadlineDay && !status.doneThisWeek;
}
