import assert from 'node:assert/strict';
import { buildMustFocusDayProgress, buildMustFocusTargetProgress, istFocusDateKey, mustFocusTargets, MUST_FOCUS_TARGET_CODES } from '../lib/must-focus-targets';

// Book reading and Chess no longer track time, so there are no must-focus time targets.
assert.deepEqual([...MUST_FOCUS_TARGET_CODES], []);
assert.deepEqual(mustFocusTargets('2026-09-04').minutes, { BOOK: 0, GYM: 0, STUDY2: 0 });
assert.deepEqual(mustFocusTargets('2026-09-05').minutes, { BOOK: 0, GYM: 0, STUDY2: 0 });
assert.equal(mustFocusTargets('2026-09-06').weekend, true);
assert.equal(mustFocusTargets('2026-09-07').weekend, false);
assert.equal(istFocusDateKey('2026-09-04T18:30:00Z'), '2026-09-04');
assert.equal(istFocusDateKey('2026-09-04T21:29:59Z'), '2026-09-04');
assert.equal(istFocusDateKey('2026-09-04T21:30:00Z'), '2026-09-05');
assert.equal(istFocusDateKey('2026-10-01T02:59:59+05:30'), '2026-09-30');
assert.equal(istFocusDateKey('2026-10-01T03:00:00+05:30'), '2026-10-01');

// Book/Chess minutes are dropped from the must-focus time totals and "met" counts.
assert.deepEqual(buildMustFocusDayProgress('2026-09-06', { BOOK: 45, STUDY2: 210 }), {
  dateKey: '2026-09-06', weekend: true,
  targets: { BOOK: 0, GYM: 0, STUDY2: 0 },
  minutes: {},
  completedMinutes: 0, creditedMinutes: 0, targetMinutes: 0,
  tracked: true, met: 0, percent: 0, complete: false
});

const sessions = [
  { code: 'BOOK', minutes: 1000, createdAt: '2026-09-04T12:00:00+05:30' },
  { code: 'STUDY2', minutes: 300, createdAt: '2026-09-04T12:00:00+05:30' },
  { code: 'STUDY2', minutes: 420, createdAt: '2026-09-05T12:00:00+05:30' }
];
const result = buildMustFocusTargetProgress(sessions, '2026-09-06');
assert.equal(result.current, 0);
assert.equal(result.best, 0);
assert.equal(result.achievedDays, 0);
assert.equal(result.today.complete, false);
assert.equal(result.today.percent, 0);
assert.equal(result.history.length, 14);
assert.equal(result.history.filter((day) => day.complete).length, 0);
console.log('Must-focus targets: no Book/Chess time targets, IST rollover and empty-target streak checks passed.');
