import assert from 'node:assert/strict';
import { buildPeriodTimeTargets } from '../lib/must-focus-targets';

// Book reading and Chess no longer track time, so weekly/monthly/yearly time targets have no items.
const week = buildPeriodTimeTargets([], '2026-09-07', 'weekly');
assert.equal(week.start, '2026-09-06');
assert.equal(week.end, '2026-09-12');
assert.deepEqual(week.items, []);
const firstWeek = buildPeriodTimeTargets([], '2026-09-04', 'weekly');
assert.equal(firstWeek.start, '2026-09-04');
assert.deepEqual(firstWeek.items, []);
assert.equal(buildPeriodTimeTargets([], '2026-09-07', 'monthly').start, '2026-09-04');
assert.equal(buildPeriodTimeTargets([], '2026-09-07', 'yearly').start, '2026-09-04');
const sessions = [
  { code: 'BOOK', minutes: 300, createdAt: '2026-09-07T02:59:00+05:30' },
  { code: 'STUDY2', minutes: 300, createdAt: '2026-09-07T12:00:00+05:30' },
  { code: 'BOOK', minutes: 99, createdAt: '2026-09-06T02:59:00+05:30' }
];
for (const period of ['weekly', 'monthly', 'yearly'] as const) {
  assert.deepEqual(buildPeriodTimeTargets(sessions, '2026-09-07', period).items, [], period);
}
assert.equal(buildPeriodTimeTargets([], '2027-01-01', 'yearly').start, '2027-01-01');
console.log('Period targets: period bounds and no Book/Chess time targets passed.');
