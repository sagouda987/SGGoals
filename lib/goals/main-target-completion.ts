/**
 * Main target streak and period summaries by completion (not time), Dec 2026.
 *
 * Chess counts as met on a day when the Chess habit was completed (all five subtasks ticked).
 * Communication practice (once a week, any day, weeks Monday-Sunday from 6 Dec 2026) is part of a
 * day's main targets only on the day it was completed for that week (counts as met) or on the
 * week's Sunday deadline if the week is still open (counts as not done). On the other days of an
 * open week, and on days after the week's completion, it is not scheduled, so it neither helps
 * nor hurts that day.
 */
import { communicationWeekCompletions, communicationWeekStart, isCommunicationMainTargetDay, isCommunicationPracticeActive } from './communication-schedule';
import { istFocusDateKey, shiftReportingDateKey, MUST_FOCUS_TARGET_START } from '../must-focus-targets';

export const MAIN_TARGET_COMPLETION_CODES = ['STUDY2', 'COMMUNICATIONPRACTICE'] as const;
export type MainTargetCompletionCode = (typeof MAIN_TARGET_COMPLETION_CODES)[number];

export type CompletionEvent = {
  code: string;
  kind: string; // 'completion' | 'undo' | ...
  createdAt: string;
};

export function isMainTargetScheduled(code: MainTargetCompletionCode, dateKey: string, events: CompletionEvent[] = []) {
  if (code === 'COMMUNICATIONPRACTICE') return isCommunicationMainTargetDay(events, dateKey);
  return true;
}

/** Day -> set of main-target codes completed that reporting day (completion adds, a later undo removes). */
export function completedMainTargetsByDay(events: CompletionEvent[]) {
  const byDay = new Map<string, Set<MainTargetCompletionCode>>();
  const ordered = [...events]
    .filter((event) => event.kind === 'completion' || event.kind === 'undo')
    .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
  for (const event of ordered) {
    if (!(MAIN_TARGET_COMPLETION_CODES as readonly string[]).includes(event.code)) continue;
    const day = istFocusDateKey(event.createdAt);
    if (!day) continue;
    const set = byDay.get(day) || new Set<MainTargetCompletionCode>();
    if (event.kind === 'undo') set.delete(event.code as MainTargetCompletionCode);
    else set.add(event.code as MainTargetCompletionCode);
    byDay.set(day, set);
  }
  return byDay;
}

export type MainTargetDay = {
  dateKey: string;
  scheduled: MainTargetCompletionCode[];
  done: MainTargetCompletionCode[];
  met: number;
  total: number;
  complete: boolean;
  tracked: boolean;
};

export function buildMainTargetDay(dateKey: string, byDay: Map<string, Set<MainTargetCompletionCode>>, events: CompletionEvent[] = []): MainTargetDay {
  const scheduled = MAIN_TARGET_COMPLETION_CODES.filter((code) => isMainTargetScheduled(code, dateKey, events));
  return buildMainTargetDayFromScheduled(dateKey, scheduled, byDay);
}

function buildMainTargetDayFromScheduled(dateKey: string, scheduled: MainTargetCompletionCode[], byDay: Map<string, Set<MainTargetCompletionCode>>): MainTargetDay {
  const doneSet = byDay.get(dateKey) || new Set<MainTargetCompletionCode>();
  const done = scheduled.filter((code) => doneSet.has(code));
  const tracked = dateKey >= MUST_FOCUS_TARGET_START;
  return {
    dateKey,
    scheduled: [...scheduled],
    done,
    met: tracked ? done.length : 0,
    total: scheduled.length,
    complete: tracked && scheduled.length > 0 && done.length === scheduled.length,
    tracked
  };
}

/** Adds "done today" codes from the live task list as completion events for today. */
function withTodayDone(events: CompletionEvent[], todayKey: string, todayDone: MainTargetCompletionCode[]) {
  if (!todayDone.length) return events;
  return [...events, ...todayDone.map((code) => ({ code, kind: 'completion', createdAt: `${todayKey}T23:59:59+05:30` }))];
}

export function buildMainTargetProgress(events: CompletionEvent[], todayKey: string, todayDone: MainTargetCompletionCode[] = []) {
  const byDay = completedMainTargetsByDay(events);
  if (todayDone.length) {
    const set = byDay.get(todayKey) || new Set<MainTargetCompletionCode>();
    todayDone.forEach((code) => set.add(code));
    byDay.set(todayKey, set);
  }
  const allEvents = withTodayDone(events, todayKey, todayDone);
  const buildDay = (dateKey: string) => buildMainTargetDay(dateKey, byDay, allEvents);

  let streak = 0;
  let best = 0;
  let current = 0;
  let trackedDays = 0;
  let achievedDays = 0;
  const yesterday = shiftReportingDateKey(todayKey, -1);
  for (let key = MUST_FOCUS_TARGET_START; key <= todayKey; key = shiftReportingDateKey(key, 1)) {
    const day = buildDay(key);
    trackedDays += 1;
    if (day.complete) achievedDays += 1;
    streak = day.complete ? streak + 1 : 0;
    best = Math.max(best, streak);
    // An unfinished today does not break yesterday's earned streak.
    if (key === yesterday || (key === todayKey && day.complete)) current = streak;
  }
  return {
    current,
    best,
    trackedDays,
    achievedDays,
    achievedDaysPercent: trackedDays ? Math.floor((achievedDays / trackedDays) * 100) : 0,
    today: buildDay(todayKey),
    history: Array.from({ length: 14 }, (_, index) => buildDay(shiftReportingDateKey(todayKey, index - 13)))
  };
}

export type MainTargetPeriodItem = {
  code: MainTargetCompletionCode;
  scheduled: number; // scheduled days in the period up to and including today
  completed: number;
  remaining: number;
};

export function buildMainTargetPeriodSummary(events: CompletionEvent[], todayKey: string, period: 'weekly' | 'monthly' | 'yearly', todayDone: MainTargetCompletionCode[] = []) {
  const today = new Date(`${todayKey}T00:00:00Z`);
  const start = period === 'weekly' ? shiftReportingDateKey(todayKey, -today.getUTCDay())
    : period === 'monthly' ? `${todayKey.slice(0, 7)}-01` : `${todayKey.slice(0, 4)}-01-01`;
  const end = period === 'weekly' ? shiftReportingDateKey(start, 6)
    : period === 'monthly' ? new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() + 1, 0)).toISOString().slice(0, 10) : `${todayKey.slice(0, 4)}-12-31`;
  const trackedStart = start < MUST_FOCUS_TARGET_START ? MUST_FOCUS_TARGET_START : start;
  const byDay = completedMainTargetsByDay(events);
  if (todayDone.length) {
    const set = byDay.get(todayKey) || new Set<MainTargetCompletionCode>();
    todayDone.forEach((code) => set.add(code));
    byDay.set(todayKey, set);
  }
  const items: MainTargetPeriodItem[] = MAIN_TARGET_COMPLETION_CODES.map((code) => ({ code, scheduled: 0, completed: 0, remaining: 0 }));
  const lastDay = end < todayKey ? end : todayKey;
  for (let day = trackedStart; day <= lastDay; day = shiftReportingDateKey(day, 1)) {
    const doneSet = byDay.get(day) || new Set<MainTargetCompletionCode>();
    const chess = items.find((item) => item.code === 'STUDY2');
    if (chess) {
      chess.scheduled += 1;
      if (doneSet.has('STUDY2')) chess.completed += 1;
    }
  }
  // Communication practice is counted per Monday-Sunday week that overlaps the period up to today
  // (and starts on/after 6 Dec 2026): a week is completed when it was done on any of its days.
  const communication = items.find((item) => item.code === 'COMMUNICATIONPRACTICE');
  if (communication && lastDay >= trackedStart) {
    const weekCompletions = communicationWeekCompletions(withTodayDone(events, todayKey, todayDone));
    const seenWeeks = new Set<string>();
    for (let day = trackedStart; day <= lastDay; day = shiftReportingDateKey(day, 1)) {
      if (!isCommunicationPracticeActive(day)) continue;
      const week = communicationWeekStart(day);
      if (seenWeeks.has(week)) continue;
      seenWeeks.add(week);
      communication.scheduled += 1;
      const completionDay = weekCompletions.get(week);
      if (completionDay && completionDay <= lastDay) communication.completed += 1;
    }
  }
  items.forEach((item) => { item.remaining = Math.max(0, item.scheduled - item.completed); });
  return { start: trackedStart, end, items: items.filter((item) => item.scheduled > 0) };
}
