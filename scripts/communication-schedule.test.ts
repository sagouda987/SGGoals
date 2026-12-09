import assert from 'node:assert/strict';
import {
  COMMUNICATION_PRACTICE_LABEL,
  COMMUNICATION_PRACTICE_START_DATE,
  communicationWeekCompletions,
  communicationWeekStart,
  communicationWeekStatus,
  isCommunicationMainTargetDay,
  isCommunicationPracticeActive,
  isCommunicationPracticeDay,
  isCommunicationPracticeText
} from '../lib/goals/communication-schedule';
import { isBookSpeakingText } from '../lib/goals/book-speaking';

assert.equal(COMMUNICATION_PRACTICE_START_DATE, '2026-12-06');
assert.equal(COMMUNICATION_PRACTICE_LABEL, 'Communication practice');

assert.equal(isCommunicationPracticeDay('2026-12-06'), true); // first Sunday = week deadline
assert.equal(isCommunicationPracticeDay('2026-12-13'), true);
assert.equal(isCommunicationPracticeDay('2026-12-07'), false); // Monday
assert.equal(isCommunicationPracticeDay('2026-12-04'), false);
assert.equal(isCommunicationPracticeDay('not-a-date'), false);

// Active every day from 6 Dec 2026.
assert.equal(isCommunicationPracticeActive('2026-12-05'), false);
assert.equal(isCommunicationPracticeActive('2026-12-06'), true);
assert.equal(isCommunicationPracticeActive('2026-12-09'), true);

// Weeks run Monday to Sunday.
assert.equal(communicationWeekStart('2026-12-06'), '2026-11-30'); // Sunday belongs to the week starting the Monday before
assert.equal(communicationWeekStart('2026-12-07'), '2026-12-07');
assert.equal(communicationWeekStart('2026-12-09'), '2026-12-07');
assert.equal(communicationWeekStart('2026-12-13'), '2026-12-07');
assert.equal(communicationWeekStart('2026-12-14'), '2026-12-14');

assert.equal(isCommunicationPracticeText('Communication practice'), true);
assert.equal(isCommunicationPracticeText('communication-practice'), true);
assert.equal(isCommunicationPracticeText('Book read and communication practice'), false);
assert.equal(isBookSpeakingText('Communication practice'), false);

const done = (day: string, kind = 'completion') => ({ code: 'COMMUNICATIONPRACTICE', kind, createdAt: `${day}T20:00:00+05:30` });

// Completed on Sunday 6 Dec: that week (30 Nov - 6 Dec) is done; the next week (7-13 Dec) is open.
let events = [done('2026-12-06')];
assert.equal(communicationWeekStatus(events, '2026-12-06').doneToday, true);
assert.equal(communicationWeekStatus(events, '2026-12-06').show, true); // completion day: kept in Today for undo
let status = communicationWeekStatus(events, '2026-12-09');
assert.equal(status.doneThisWeek, false);
assert.equal(status.show, true); // Wednesday: shows because this week is not done yet

// Completed on Wednesday 9 Dec: hidden for the rest of that week, back on Monday 14 Dec.
events = [done('2026-12-06'), done('2026-12-09')];
status = communicationWeekStatus(events, '2026-12-09');
assert.equal(status.doneToday, true);
assert.equal(status.show, true);
for (const day of ['2026-12-10', '2026-12-11', '2026-12-12', '2026-12-13']) {
  status = communicationWeekStatus(events, day);
  assert.equal(status.doneEarlierThisWeek, true, day);
  assert.equal(status.show, false, day);
}
status = communicationWeekStatus(events, '2026-12-14');
assert.equal(status.show, true); // next Monday
assert.equal(status.doneThisWeek, false);

// Before the habit existed it never shows.
assert.equal(communicationWeekStatus(events, '2026-12-05').show, false);

// Undo on a later day of the same week reopens the week.
events = [done('2026-12-09'), { code: 'COMMUNICATIONPRACTICE', kind: 'undo', createdAt: '2026-12-10T09:00:00+05:30' }];
assert.equal(communicationWeekStatus(events, '2026-12-10').doneThisWeek, false);
assert.equal(communicationWeekStatus(events, '2026-12-10').show, true);

// Task text form of the event also counts.
assert.equal(communicationWeekCompletions([{ taskText: 'Communication practice', kind: 'completion', createdAt: '2026-12-08T10:00:00+05:30' }]).get('2026-12-07'), '2026-12-08');

// Main target: only the completion day, or the Sunday deadline if the week is still open.
events = [done('2026-12-09')];
assert.equal(isCommunicationMainTargetDay(events, '2026-12-07'), false);
assert.equal(isCommunicationMainTargetDay(events, '2026-12-08'), false);
assert.equal(isCommunicationMainTargetDay(events, '2026-12-09'), true); // completion day
assert.equal(isCommunicationMainTargetDay(events, '2026-12-13'), false); // Sunday, but week already done
assert.equal(isCommunicationMainTargetDay([], '2026-12-09'), false);
assert.equal(isCommunicationMainTargetDay([], '2026-12-13'), true); // Sunday deadline, week open
assert.equal(isCommunicationMainTargetDay([], '2026-12-06'), true); // first Sunday, historical rule unchanged
assert.equal(isCommunicationMainTargetDay([], '2026-11-29'), false);

console.log('Communication practice: weekly any-day (Mon-Sun) schedule, visibility and main-target days passed.');
