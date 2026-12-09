import assert from 'node:assert/strict';
import { buildMainTargetPeriodSummary, buildMainTargetProgress, isMainTargetScheduled } from '../lib/goals/main-target-completion';

// Chess every day; Communication practice once a week (any day, Monday-Sunday weeks) from 6 Dec 2026.
assert.equal(isMainTargetScheduled('STUDY2', '2026-12-09'), true);
assert.equal(isMainTargetScheduled('COMMUNICATIONPRACTICE', '2026-12-09'), false); // Wednesday, week still open: not a deadline
assert.equal(isMainTargetScheduled('COMMUNICATIONPRACTICE', '2026-12-06'), true); // Sunday
assert.equal(isMainTargetScheduled('COMMUNICATIONPRACTICE', '2026-11-29'), false); // Sunday before the first week

const chess = (day: string, kind = 'completion') => ({ code: 'STUDY2', kind, createdAt: `${day}T20:00:00+05:30` });
const comm = (day: string, kind = 'completion') => ({ code: 'COMMUNICATIONPRACTICE', kind, createdAt: `${day}T20:00:00+05:30` });

// Wednesday 9 Dec: only Chess is scheduled.
let progress = buildMainTargetProgress([chess('2026-12-09')], '2026-12-09');
assert.equal(progress.today.total, 1);
assert.equal(progress.today.met, 1);
assert.equal(progress.today.complete, true);

// Sunday 6 Dec: Chess + Communication practice.
progress = buildMainTargetProgress([chess('2026-12-06')], '2026-12-06');
assert.equal(progress.today.total, 2);
assert.equal(progress.today.met, 1);
assert.equal(progress.today.complete, false);
progress = buildMainTargetProgress([chess('2026-12-06'), comm('2026-12-06')], '2026-12-06');
assert.equal(progress.today.complete, true);

// Undo removes a completion.
progress = buildMainTargetProgress([chess('2026-12-09'), chess('2026-12-09', 'undo')], '2026-12-09');
assert.equal(progress.today.met, 0);

// Streak: Chess done 7, 8 Dec; today 9 Dec not yet -> yesterday's streak of 2 stays.
progress = buildMainTargetProgress([chess('2026-12-07'), chess('2026-12-08')], '2026-12-09');
assert.equal(progress.current, 2);
// Today's Chess done via the live task list (no activity yet) extends it.
progress = buildMainTargetProgress([chess('2026-12-07'), chess('2026-12-08')], '2026-12-09', ['STUDY2']);
assert.equal(progress.current, 3);

// Weekly summary for the week of Sun 6 Dec, as of Wed 9 Dec: Chess scheduled 4 days, Communication 1 Sunday.
const week = buildMainTargetPeriodSummary([chess('2026-12-06'), chess('2026-12-08'), comm('2026-12-06')], '2026-12-09', 'weekly');
assert.equal(week.start, '2026-12-06');
assert.deepEqual(week.items.map((item) => [item.code, item.scheduled, item.completed, item.remaining]), [
  ['STUDY2', 4, 2, 2],
  ['COMMUNICATIONPRACTICE', 2, 1, 1] // weeks 30 Nov-6 Dec (done 6 Dec) and 7-13 Dec (open)
]);

// Communication practice completed on a weekday (Wed 9 Dec) is that week's completion and is met on that day.
progress = buildMainTargetProgress([chess('2026-12-09'), comm('2026-12-09')], '2026-12-09');
assert.deepEqual(progress.today.scheduled, ['STUDY2', 'COMMUNICATIONPRACTICE']);
assert.equal(progress.today.complete, true);

// Thursday 10 Dec: week already done on Wednesday -> Communication not scheduled, Chess alone completes the day.
progress = buildMainTargetProgress([chess('2026-12-09'), comm('2026-12-09'), chess('2026-12-10')], '2026-12-10');
assert.deepEqual(progress.today.scheduled, ['STUDY2']);
assert.equal(progress.today.complete, true);
assert.equal(progress.current, 2);

// Sunday 13 Dec with the week still open -> Communication is scheduled and not done, so the day is incomplete.
progress = buildMainTargetProgress([chess('2026-12-13')], '2026-12-13');
assert.deepEqual(progress.today.scheduled, ['STUDY2', 'COMMUNICATIONPRACTICE']);
assert.equal(progress.today.complete, false);

// Open week on a weekday: Monday 7 and Tuesday 8 Dec with Chess done stay complete.
progress = buildMainTargetProgress([chess('2026-12-07'), chess('2026-12-08')], '2026-12-08');
assert.equal(progress.today.complete, true);
assert.equal(progress.current, 2);

// Live task list says Communication is done today (no activity yet).
progress = buildMainTargetProgress([chess('2026-12-09')], '2026-12-09', ['COMMUNICATIONPRACTICE']);
assert.equal(progress.today.done.includes('COMMUNICATIONPRACTICE'), true);

// Monthly view for December as of Sun 13 Dec: two Communication weeks (30 Nov-6 Dec, 7-13 Dec).
const month = buildMainTargetPeriodSummary([comm('2026-12-09')], '2026-12-13', 'monthly');
assert.deepEqual(month.items.find((item) => item.code === 'COMMUNICATIONPRACTICE'), { code: 'COMMUNICATIONPRACTICE', scheduled: 2, completed: 1, remaining: 1 });
console.log('Main target completion: schedule, undo, streak and weekly summary passed.');
