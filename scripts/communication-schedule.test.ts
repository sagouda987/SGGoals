import assert from 'node:assert/strict';
import {
  COMMUNICATION_PRACTICE_LABEL,
  COMMUNICATION_PRACTICE_START_DATE,
  isCommunicationPracticeDay,
  isCommunicationPracticeText
} from '../lib/goals/communication-schedule';
import { isBookSpeakingText } from '../lib/goals/book-speaking';

assert.equal(COMMUNICATION_PRACTICE_START_DATE, '2026-12-06');
assert.equal(COMMUNICATION_PRACTICE_LABEL, 'Communication practice');

assert.equal(isCommunicationPracticeDay('2026-12-06'), true); // first Sunday
assert.equal(isCommunicationPracticeDay('2026-12-13'), true);
assert.equal(isCommunicationPracticeDay('2026-12-07'), false); // Monday
assert.equal(isCommunicationPracticeDay('2026-12-04'), false); // Friday before the first week
assert.equal(isCommunicationPracticeDay('2026-11-29'), false); // earlier Sunday, habit did not exist
assert.equal(isCommunicationPracticeDay('2027-01-03'), true);
assert.equal(isCommunicationPracticeDay('not-a-date'), false);

assert.equal(isCommunicationPracticeText('Communication practice'), true);
assert.equal(isCommunicationPracticeText('communication-practice'), true);
assert.equal(isCommunicationPracticeText('Book read and communication practice'), false);
assert.equal(isCommunicationPracticeText('Book reading'), false);
assert.equal(isBookSpeakingText('Communication practice'), false);

console.log('Communication practice: Sunday-only schedule from 6 Dec 2026, distinct from Book reading, passed.');
