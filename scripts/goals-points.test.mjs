import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { test } from 'node:test';
import ts from 'typescript';

const goalsComponentSource = readFileSync(fileURLToPath(new URL('../components/goals/sg-goals-app.tsx', import.meta.url)), 'utf8');

// Exercise the existing private functions without importing route modules,
// initializing Prisma, or mounting the component (which triggers cloud writes).
function loadFunctions(file, names, globals = {}) {
  const filename = fileURLToPath(new URL(`../${file}`, import.meta.url));
  const source = ts.createSourceFile(filename, readFileSync(filename, 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const declarations = names.map((name) => {
    const declaration = source.statements.find((node) =>
      (ts.isFunctionDeclaration(node) && node.name?.text === name) ||
      (ts.isVariableStatement(node) && node.declarationList.declarations.some((item) => item.name.getText(source) === name))
    );
    assert.ok(declaration, `Missing production declaration: ${name}`);
    return declaration.getText(source);
  });
  const context = vm.createContext({ Buffer, exports: {}, ...globals });
  const code = ts.transpileModule(declarations.join('\n'), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS }
  }).outputText;
  vm.runInContext(code, context, { filename });
  // `const` declarations do not become properties of a VM context by default.
  // Expose every requested production declaration for assertions.
  for (const name of names) {
    const key = `__test_${name}`;
    vm.runInContext(`globalThis[${JSON.stringify(key)}] = ${name};`, context, { filename });
    context[name] = context[key];
  }
  return context;
}

const activityApi = loadFunctions('app/api/goals/activities/route.ts', [
  'activityMetaNotePattern', 'normalizeActivityPoints', 'normalizeFocusMinutes',
  'composeActivityNote', 'splitActivityNote', 'toActivity'
]);
const taskApi = loadFunctions('app/api/goals/route.ts', [
  'taskMetaNotePattern', 'subtaskNotePattern', 'normalizeTaskWeight', 'parseTaskMeta',
  'parseSubtasks', 'composeStoredTaskNote', 'splitStoredTaskNote'
]);
const focus = loadFunctions('lib/must-focus-targets.ts', ['istFocusDateKey']);
const bookSpeaking = loadFunctions('lib/goals/book-speaking.ts', ['isBookSpeakingText']);
const habitDedupe = loadFunctions('lib/goals/habit-dedupe.ts', ['compactHabitKey', 'NIGHT_SKIN_KEYS', 'MORNING_SKIN_KEYS', 'ICE_SKIN_KEYS', 'NO_MASTURBATION_KEYS', 'mappedDuplicateHabitCode']);
const bookSpeakingGlobals = {
  LEGACY_BOOK_LABEL: 'Book read and communication practice',
  BOOK_SPEAKING_GENERIC_LABEL: 'Book reading / Speaking practice',
  COMMUNICATION_PRACTICE_LABEL: 'Communication practice',
  isBookSpeakingText: bookSpeaking.isBookSpeakingText,
  mappedDuplicateHabitCode: habitDedupe.mappedDuplicateHabitCode
};
const rollover = loadFunctions('app/api/goals/rollover/route.ts', [
  'taskMetaNotePattern', 'activityMetaNotePattern', 'AUTO_HABIT_MISS_NOTE',
  'ACTIVE_HABIT_CODES', 'habitLabels', 'habitDefaultWeights', 'normalizeHabitCode', 'normalizeTaskWeight',
  'taskWeightFromNote', 'composeAutoMissNote', 'activityPointsFromNote', 'toISODate', 'istDateKeyToUtcDate', 'shiftDateKey', 'completedWeekWindow'
], { istFocusDateKey: focus.istFocusDateKey, ...bookSpeakingGlobals });
const pointsLogic = loadFunctions('lib/goal-points.ts', ['dailyHabitPointEvents'], { istFocusDateKey: focus.istFocusDateKey });
const history = loadFunctions('components/goals/sg-goals-app.tsx', [
  'HABIT_TASKS', 'REMOVED_HABIT_TASKS', 'MUST_FOLLOW_RULE_CODES', 'habitDefaultWeights', 'AUTO_HABIT_MISS_NOTE', 'normalizeTaskWeight', 'taskWeight',
  'buildScopeCompletion', 'normalizeStrikeCode', 'habitBlock', 'HEALTH_HABIT_CODES', 'CAREER_HABIT_CODES', 'COMMUNICATION_HABIT_CODES', 'habitPriority', 'isMustFollowRule', 'isHabitTask', 'defaultHabitWeight',
  'defaultTaskWeightFromText', 'activityPoints', 'toISODate', 'emptyMustTaskFocusMinutes',
  'isAutoHabitMiss', 'completedFocusMinutes', 'buildPointHistory', 'MONTHLY_SUMMARY_NOTE_PREFIX', 'parseMonthlySummary'
], {
  dailyHabitPointEvents: pointsLogic.dailyHabitPointEvents,
  istFocusDateKey: focus.istFocusDateKey,
  ...bookSpeakingGlobals,
  // Target-time presentation is unrelated to weighted points.
  buildMustFocusDayProgress: () => ({})
});

function event(kind, hour, points = 5) {
  return { id: `${kind}-${hour}`, kind, points, scope: 'today', priority: 'health',
    taskText: 'Gym', createdAt: `2026-09-07T${hour}:00:00Z` };
}
function day(events) {
  return history.buildPointHistory(events, [new Date('2026-09-07T12:00:00Z')])[0];
}
function reload(activity, note) {
  return activityApi.toActivity({ ...activity, note, reason: null, minutes: null,
    startedAt: null, completedAt: null, createdAt: new Date(activity.createdAt) });
}

test('5-point complete then undo = 0, including newest-first and unsorted input', () => {
  const complete = event('completion', '10');
  const undo = event('undo', '11');
  const events = Object.freeze([undo, complete]);
  assert.equal(day(events).completedPoints, 0);
  assert.equal(day([complete, undo]).completedPoints, 0);
  assert.equal(events[0], undo, 'History must not reorder the activity feed');
});

test('0-point completed task and activity remain 0 after save/reload', () => {
  const taskNote = taskApi.composeStoredTaskNote('Keep this note', undefined, 0);
  const task = taskApi.splitStoredTaskNote(taskNote);
  assert.equal(task.weight, 0);
  assert.equal(task.note, 'Keep this note');
  const complete = event('completion', '10', task.weight);
  const note = activityApi.composeActivityNote('Keep this note', complete.points, undefined);
  const restored = reload(complete, note);
  assert.equal(restored.points, 0);
  assert.equal(restored.note, 'Keep this note');
  assert.equal(day([restored]).completedPoints, 0);
  assert.equal(history.buildScopeCompletion([{ weight: task.weight, done: true }]).donePoints, 0);
});

test('0-point rollover remains 0 in auto-miss storage, reload, and archive calculation', () => {
  const taskNote = taskApi.composeStoredTaskNote(undefined, undefined, 0);
  const points = rollover.taskWeightFromNote(taskNote, 4);
  assert.equal(points, 0);
  const note = rollover.composeAutoMissNote('2026-09-07', points);
  assert.equal(rollover.activityPointsFromNote(note, 'Gym'), 0);
  const restored = reload(event('failure', '11', 0), note);
  assert.equal(restored.points, 0);
  assert.equal(day([restored]).failedPoints, 0);
});

test('repeated complete/undo sequences produce the correct final points', () => {
  const events = [event('completion', '09'), event('undo', '10'),
    event('completion', '11'), event('undo', '12')];
  assert.equal(day([...events].reverse()).completedPoints, 0);
  const last = event('completion', '13');
  assert.equal(day([last, ...events].reverse()).completedPoints, 5);
  assert.equal(day([events[2], last, events[0], events[3], events[1]]).completedPoints, 5);
});

test('missing and invalid points still use defaults, positive points are preserved', () => {
  for (const value of [undefined, null, '', -1, 'invalid']) {
    assert.equal(activityApi.normalizeActivityPoints(value), undefined);
    assert.equal(rollover.normalizeTaskWeight(value, 4), 4);
  }
  assert.equal(rollover.activityPointsFromNote(null, 'Gym'), 4);
  assert.equal(history.activityPoints({ taskText: 'Gym' }), 4);
  const note = activityApi.composeActivityNote(undefined, 5, undefined);
  assert.equal(activityApi.splitActivityNote(note).points, 5);
  assert.equal(rollover.activityPointsFromNote(note, 'Gym'), 5);
});

test('no-subtask choice remains disabled after API save and reload', () => {
  const stored = taskApi.composeStoredTaskNote('Keep focused', undefined, 3, false);
  const restored = taskApi.splitStoredTaskNote(stored);
  assert.equal(restored.allowSubtasks, false);
  assert.equal(restored.weight, 3);
  assert.equal(restored.note, 'Keep focused');
});

test('Sunday weekly report covers the completed Sunday-to-Saturday week', () => {
  const sunday = rollover.completedWeekWindow(new Date('2026-09-26T21:30:00Z'));
  assert.equal(sunday.shouldCreate, true);
  assert.equal(sunday.startDate, '2026-09-20');
  assert.equal(sunday.endDate, '2026-09-26');
  assert.equal(sunday.weekKey, '2026-09-20-to-2026-09-26');
  const monday = rollover.completedWeekWindow(new Date('2026-09-27T21:30:00Z'));
  assert.equal(monday.shouldCreate, false);
  assert.equal(monday.weekKey, sunday.weekKey);
});

test('requested daily routines are independent active habits', () => {
  const expected = [
    'No sugar', 'No junk food', 'No Social Media',
    'Gym', 'Meditation', 'Eye care', 'Wake up before 8',
    'Healthy drink morning', 'Healthy drink evening', 'Night skin care',
    'Night brush',
    'Manifestation',
    'Chess',
    'Office work', 'O', 'Book read and communication practice',
    'Communication practice',
    'Financial calculation',
    'L1', 'L2', 'L3', 'M'
  ];
  assert.deepEqual(Array.from(history.HABIT_TASKS), expected, 'Daily habits follow Health → Chess/career → Communication → Money order');
  for (const task of expected) {
    assert.equal(history.REMOVED_HABIT_TASKS.includes(task), false, `${task} is not removed`);
    const clientCode = history.normalizeStrikeCode(task);
    const serverCode = rollover.normalizeHabitCode(task);
    assert.ok(clientCode, `${task} has a client code`);
    assert.equal(clientCode, serverCode, `${task} uses the same client and rollover code`);
    assert.equal(rollover.ACTIVE_HABIT_CODES.has(serverCode), true, `${task} is included by overnight rollover`);
    assert.equal(history.defaultHabitWeight(task), rollover.habitDefaultWeights[serverCode]);
  }
  assert.equal(history.normalizeStrikeCode('O'), 'O', 'Single O office habit remains active');
  assert.equal(history.REMOVED_HABIT_TASKS.includes('O'), false, 'Single O stays on the daily list');
  assert.ok(history.REMOVED_HABIT_TASKS.includes('O1') && history.REMOVED_HABIT_TASKS.includes('O2') && history.REMOVED_HABIT_TASKS.includes('O3'));
  assert.match(goalsComponentSource, /label: 'Eye care count'/, 'Eye care has a visible habit counter card');
  assert.equal(history.habitBlock('Healthy drink morning'), 'morning');
  assert.equal(history.habitBlock('Healthy drink evening'), 'afternoon');
  assert.equal(history.habitBlock('No sugar'), 'evening');
  assert.equal(history.habitPriority('Gym'), 'health');
  assert.equal(history.habitPriority('Chess'), 'career');
  assert.equal(history.habitPriority('Book read and communication practice'), 'communication');
  assert.equal(history.habitPriority('O'), 'career');
  assert.equal(history.normalizeStrikeCode('No sex (this week)'), 'NOMB');
  assert.equal(history.normalizeStrikeCode('Evening skin care'), 'SKINCAREEVENING');
  assert.equal(history.normalizeStrikeCode('Skin care - night'), 'SKINCAREEVENING');
  assert.equal(history.normalizeStrikeCode('Night skin care'), 'SKINCAREEVENING');
  assert.equal(rollover.normalizeHabitCode('No sex (this week)'), 'NOMB');
  assert.equal(rollover.normalizeHabitCode('Night skin care'), 'SKINCAREEVENING');
  assert.equal(history.habitBlock('Night skin care'), 'evening');
  assert.ok(history.REMOVED_HABIT_TASKS.includes('Morning skin care'));
  assert.ok(history.REMOVED_HABIT_TASKS.includes('Ice skin care'));
  assert.ok(history.REMOVED_HABIT_TASKS.includes('No masturbation (this week)'));
  assert.ok(history.REMOVED_HABIT_TASKS.includes('No sex (this week)'));
  assert.ok(history.REMOVED_HABIT_TASKS.includes('Practise B'));
  assert.ok(history.REMOVED_HABIT_TASKS.includes('Chess practice'));
  assert.ok(history.REMOVED_HABIT_TASKS.includes('Chess endgame 15 min'));
  assert.equal(rollover.ACTIVE_HABIT_CODES.has('NOSEX'), false);
  assert.equal(rollover.ACTIVE_HABIT_CODES.has('NOMB'), false);
  assert.equal(rollover.ACTIVE_HABIT_CODES.has('PRACTISEB'), false);
  assert.equal(rollover.ACTIVE_HABIT_CODES.has('CHESSPRACTICE'), false);
  assert.equal(rollover.ACTIVE_HABIT_CODES.has('CHESSTARGET'), false);
  assert.equal(rollover.ACTIVE_HABIT_CODES.has('CHESSENDGAME'), false);
  assert.equal(rollover.ACTIVE_HABIT_CODES.has('CHESSSTUDY'), false);
  assert.equal(rollover.ACTIVE_HABIT_CODES.has('SKINCAREMORNING'), false);
  assert.equal(rollover.ACTIVE_HABIT_CODES.has('ICESKINCARE'), false);
  assert.equal(rollover.ACTIVE_HABIT_CODES.has('SKINCAREEVENING'), true);
  assert.equal(rollover.ACTIVE_HABIT_CODES.has('STUDY2'), true);
  assert.equal(history.normalizeStrikeCode('Night brush'), 'NIGHTBRUSH');
  assert.equal(rollover.normalizeHabitCode('Night brush'), 'NIGHTBRUSH');
  assert.equal(history.habitPriority('Night brush'), 'health');
  assert.equal(history.habitBlock('Night brush'), 'evening');
  assert.equal(history.defaultHabitWeight('Night brush'), 1);
  assert.equal(history.normalizeStrikeCode('Financial calculation'), 'FINANCIALCALCULATION');
  assert.equal(rollover.normalizeHabitCode('Financial calculation'), 'FINANCIALCALCULATION');
  assert.equal(history.habitPriority('Financial calculation'), 'other');
  assert.equal(history.habitBlock('Financial calculation'), 'evening');
  assert.equal(history.defaultHabitWeight('Financial calculation'), 1);
  assert.equal(rollover.ACTIVE_HABIT_CODES.has('NIGHTBRUSH'), true);
  assert.equal(rollover.ACTIVE_HABIT_CODES.has('FINANCIALCALCULATION'), true);
  assert.equal(history.normalizeStrikeCode('Communication practice'), 'COMMUNICATIONPRACTICE');
  assert.equal(history.normalizeStrikeCode('Book read and communication practice'), 'BOOK');
  assert.equal(rollover.normalizeHabitCode('Communication practice'), 'COMMUNICATIONPRACTICE');
  assert.equal(history.habitPriority('Communication practice'), 'communication');
  assert.equal(history.habitBlock('Communication practice'), 'afternoon');
  assert.equal(history.defaultHabitWeight('Communication practice'), 1);
  assert.equal(rollover.ACTIVE_HABIT_CODES.has('COMMUNICATIONPRACTICE'), true);
  assert.deepEqual(Array.from(history.MUST_FOLLOW_RULE_CODES), ['NOSUGAR', 'NOJUNK', 'NOSOCIAL']);
  assert.equal(history.isMustFollowRule('No sugar'), true);
  assert.equal(history.isMustFollowRule('No junk food'), true);
  assert.equal(history.isMustFollowRule('No Social Media'), true);
  assert.equal(history.isMustFollowRule('Gym'), false);
  assert.equal(history.HABIT_TASKS[0], 'No sugar');
  assert.equal(history.HABIT_TASKS[1], 'No junk food');
  assert.equal(history.HABIT_TASKS[2], 'No Social Media');
  assert.equal(history.habitPriority('No sugar'), 'health');
  assert.equal(history.habitPriority('No junk food'), 'health');
  assert.equal(history.habitPriority('No Social Media'), 'health');
  assert.equal(history.habitBlock('No sugar'), 'evening');
  assert.equal(history.habitBlock('No junk food'), 'evening');
  assert.equal(history.habitBlock('No Social Media'), 'evening');
  assert.equal(history.defaultHabitWeight('No sugar'), 1);
  assert.equal(history.defaultHabitWeight('No junk food'), 1);
  assert.equal(history.defaultHabitWeight('No Social Media'), 1);
  assert.match(goalsComponentSource, /Must-follow rules/, 'Today list has a Must-follow rules group');
});

const september7 = [
  ['O', 1], ['No Social Media', 1], ['Manifestation', 1],
  ['Book read and communication practice', 4], ['Office work', 8],
  ['L1', 2], ['Language learn', 1], ['Gym', 4],
  ['Office work', 8], ['Language learn', 1], ['L1', 2], ['Gym', 4]
].map(([taskText, points], index) => ({ ...event('completion', String(index + 8).padStart(2, '0'), points), taskText }));

test('September 7 duplicate habits: 37 recorded points become 22 credited points', () => {
  assert.equal(september7.reduce((sum, item) => sum + item.points, 0), 37);
  const result = day([...september7].reverse());
  assert.equal(result.completedPoints, 22);
  assert.equal(result.completedTasks.length, 8);
  assert.equal(result.completedTasks.reduce((sum, item) => sum + item.points, 0), 22);
  const serverEvents = pointsLogic.dailyHabitPointEvents(september7, rollover.normalizeHabitCode);
  assert.equal(serverEvents.reduce((sum, item) => sum + rollover.activityPointsFromNote(
    activityApi.composeActivityNote(undefined, item.points, undefined), item.taskText), 0), 22);
});

test('duplicate then undo clears the habit only, even when undo weight differs', () => {
  const events = [event('completion', '09', 0), event('completion', '10', 4),
    { ...event('completion', '11', 8), taskText: 'Office work' }, event('undo', '12', 100)];
  assert.equal(day(events).completedPoints, 8);
  assert.equal(day(events).completedTasks.length, 1);
  assert.equal(day([...events, event('completion', '13', 4)]).completedPoints, 12);
  assert.equal(day(events.slice(0, 2)).completedPoints, 0);
});

test('habit aliases share credit; other scopes and ordinary tasks remain independent', () => {
  const book = { ...event('completion', '09', 4), taskText: 'Book read' };
  const alias = { ...event('completion', '10', 4), taskText: 'Book read and communication practice' };
  assert.equal(day([book, alias]).completedPoints, 4);
  assert.equal(day([book, { ...alias, scope: 'weekly' }]).completedPoints, 8);
  assert.equal(day([book, alias].map((item) => ({ ...item, taskText: 'Ordinary task' }))).completedPoints, 8);
});

test('alternating book / speaking labels share the BOOK habit credit with the old combined task', () => {
  for (const text of ['📖 Book reading (30m)', '🗣️ Speaking practice (45m)', 'Book reading', 'Speaking practice', 'Book reading / Speaking practice']) {
    assert.equal(history.normalizeStrikeCode(text), 'BOOK', text);
    assert.equal(rollover.normalizeHabitCode(text), 'BOOK', text);
    assert.equal(history.defaultHabitWeight(text), 4, text);
    assert.equal(history.habitBlock(text), 'morning', text);
  }
  const legacy = { ...event('completion', '09', 4), taskText: 'Book read and communication practice' };
  const reading = { ...event('completion', '10', 4), taskText: '📖 Book reading (30m)' };
  const speaking = { ...event('completion', '11', 4), taskText: '🗣️ Speaking practice (30m)' };
  assert.equal(day([legacy, reading, speaking]).completedPoints, 4);
  assert.equal(day([speaking]).completedPoints, 4);
  assert.equal(history.normalizeStrikeCode('Book club notes'), null);
});

test('habits are credited separately across the 03:00 IST reporting boundary', () => {
  const events = ['2026-09-07T21:29:59Z', '2026-09-07T21:30:00Z'].map((createdAt) => ({ ...event('completion', '10', 4), createdAt }));
  const days = history.buildPointHistory(events, [new Date('2026-09-07T12:00:00Z'), new Date('2026-09-08T12:00:00Z')]);
  assert.equal(days[0].completedPoints, 4);
  assert.equal(days[1].completedPoints, 4);
});

test('stored monthly summaries display corrected points without changing the stored snapshot', () => {
  const summary = { kind: 'monthly-summary', createdAt: '2026-10-01T00:00:00Z', note: 'monthly-summary:' + JSON.stringify({
    monthKey: '2026-09', completedPoints: 37, failedPoints: 0,
    days: [{ dateKey: '2026-09-07', completedPoints: 37, failedPoints: 0 }]
  }) };
  const before = summary.note;
  assert.equal(history.parseMonthlySummary(summary, september7).completedPoints, 22);
  assert.equal(summary.note, before);
  assert.equal(history.parseMonthlySummary(summary, []).completedPoints, 37);
});

test('extra focus adds time without task points, and retrying a save cannot duplicate it', async () => {
  const rows = new Map();
  const api = loadFunctions('app/api/goals/activities/route.ts', [
    'ownerKey', 'scopes', 'priorities', 'activityMetaNotePattern', 'isActivity',
    'normalizeActivityPoints', 'normalizeFocusMinutes', 'composeActivityNote', 'POST'
  ], {
    NextResponse: { json: (body, options) => ({ body, status: options?.status ?? 200 }) },
    prisma: { goalActivity: {
      create: async ({ data }) => {
        if (rows.has(data.id)) throw { code: 'P2002' };
        rows.set(data.id, data);
      },
      findUnique: async ({ where }) => rows.get(where.id)
    } }
  });
  const activity = { ...event('focus-session', '17', 0), taskText: 'Study', minutes: 45, focusMinutes: 45 };
  const request = { json: async () => ({ activity }) };
  assert.equal((await api.POST(request)).status, 200);
  assert.equal((await api.POST(request)).status, 200);
  assert.equal(rows.size, 1);
  assert.equal((await api.POST({ json: async () => ({ activity: { ...activity, minutes: 60 } }) })).status, 409);
  assert.equal(rows.values().next().value.minutes, 45);
  // No tracked stopwatch intervals are needed for a manual minutes entry.
  assert.equal(history.completedFocusMinutes([activity]), 45);
  assert.equal(history.activityPoints(activity), 0);
  const reset = { id: 'reset-study', scope: 'today', priority: 'other', taskText: 'Study', kind: 'focus-correction',
    note: JSON.stringify({ dateKey: '2026-09-08', through: '2026-09-08T10:00:00Z', minutes: 0 }) };
  const resetRequest = { json: async () => ({ activity: reset }) };
  assert.equal((await api.POST(resetRequest)).status, 200);
  assert.equal((await api.POST(resetRequest)).status, 200);
  assert.equal(rows.size, 2);
});

test('subtask completedAt is kept for done subtasks and dropped otherwise (older notes still parse)', () => {
  const parsed = taskApi.parseSubtasks([
    { id: 'a', text: 'Done', done: true, updatedAt: '2026-10-26T10:00:00Z', completedAt: '2026-10-26T10:00:00Z' },
    { id: 'b', text: 'Pending', done: false, updatedAt: '2026-10-26T10:00:00Z', completedAt: '2026-10-26T09:00:00Z' },
    { id: 'c', text: 'Legacy', done: true, updatedAt: '2026-10-20T10:00:00Z' }
  ]);
  assert.equal(parsed[0].completedAt, '2026-10-26T10:00:00Z');
  assert.equal('completedAt' in parsed[1], false);
  assert.equal('completedAt' in parsed[2], false);
});
