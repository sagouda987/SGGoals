import assert from 'node:assert/strict';
import { extraFocusMinutes } from '../lib/extra-focus';
import { buildPeriodTimeTargets } from '../lib/must-focus-targets';

assert.equal(extraFocusMinutes('45'), 45);
assert.equal(extraFocusMinutes('0'), null);
for (const invalid of ['', '-1', '1.5', '1441', 'abc', '1e2']) assert.equal(extraFocusMinutes(invalid), null);
// Chess and Book reading are no longer part of weekly/monthly/yearly time targets.
const original = [{ code: 'STUDY2', minutes: 300, createdAt: '2026-09-07T12:00:00Z' }];
const extra = { code: 'STUDY2', minutes: 45, createdAt: '2026-09-07T17:00:00Z' };
for (const period of ['weekly', 'monthly', 'yearly'] as const) {
  assert.deepEqual(buildPeriodTimeTargets(original, '2026-09-07', period).items, []);
  assert.deepEqual(buildPeriodTimeTargets([...original, extra], '2026-09-07', period).items, []);
}
console.log('Extra focus: validation and no Chess/Book period time targets passed.');
