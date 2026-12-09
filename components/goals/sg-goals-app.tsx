'use client';

import { chessTaskText } from '@/lib/goals/chess-migration';
import { dedupeHabitStore, isRemovedDuplicateHabitText, mappedDuplicateHabitCode } from '@/lib/goals/habit-dedupe';
import { chessSubtasksComplete, isChessHabitText, withChessDayState } from '@/lib/goals/chess-subtasks';

import { DailySteps } from './daily-chess-metrics';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ReviewConnectionStatus } from './connection-status';
import { HistoryPointBreakdown } from './point-breakdown';
import { buildPeriodTimeTargets } from '@/lib/must-focus-targets';
import { dailyHabitPointEvents } from '@/lib/goal-points';
import { extraFocusMinutes } from '@/lib/extra-focus';
import { applyFocusCorrections } from '@/lib/focus-corrections';
import { scoreGoalCategory } from '@/lib/goals/category-score';
import { mergeGoalStores, newerUpdatedValue } from '@/lib/goals/store-sync';
import { useBuildGuard } from '@/hooks/use-build-guard';
import { buildWeeklyPersonalBests } from '@/lib/goals/motivation';
import {
  amountToPaise,
  buildDailyExpenseTotals,
  formatRupees,
  isReceived,
  isSpent,
  latestSalary,
  netAndRate,
  normalizeMoneyEntries,
  RECEIVED_CATEGORIES,
  SPENT_CATEGORIES,
  summarizeMoney,
  type ExpenseEntry,
  type MoneyKind
} from '@/lib/goals/expenses';
import { sortMonthlyTotals, type MonthlyExpenseTotal } from '@/lib/goals/expense-purge';
import { expenseCycleKey, expenseCycleLabel, expenseCycleRuleText, isSameExpenseCycle } from '@/lib/goals/expense-cycle';
import {
  BUDGET_WARNING_PERCENT,
  budgetLimitFromRupees,
  budgetMessage,
  budgetNotificationText,
  budgetNotificationToSend,
  budgetStatus,
  defaultExpenseBudget,
  formatBudgetRupees,
  markBudgetNotified,
  parseExpenseBudgetNote,
  type BudgetAlertLevel,
  type ExpenseBudget
} from '@/lib/goals/expense-budget';
import { buildRecentSummary, formatIstTime, formatTrackedMinutes, type RecentWindowMode } from '@/lib/goals/recent-activity';
import { BOOK_SPEAKING_GENERIC_LABEL, LEGACY_BOOK_LABEL, bookSpeakingLabel, bookSpeakingTaskText, isBookReadingDay, isBookReadingWeeklyEra, isBookSpeakingText } from '@/lib/goals/book-speaking';
import { COMMUNICATION_PRACTICE_LABEL, COMMUNICATION_PRACTICE_START_DATE, communicationWeekStart, communicationWeekStatus, isCommunicationPracticeActive, isCommunicationPracticeText, type CommunicationEvent } from '@/lib/goals/communication-schedule';
import { buildMainTargetPeriodSummary, buildMainTargetProgress, type MainTargetCompletionCode } from '@/lib/goals/main-target-completion';
import { OFFICE_SUBTASK_EMPTY_PROMPT, OFFICE_SUBTASK_PLACEHOLDER, carryUnfinishedOfficeSubtasks, isOfficeWorkText, officeWorkSubtasksComplete, unfinishedOfficeSubtasksFrom, withOfficeWorkDayState } from '@/lib/goals/office-subtasks';
import type { NextActionRecommendation } from '@/lib/ai/schema';
import type { StoredDailyReview } from '@/lib/ai/daily-review-schema';
import { calculateBedtimeRemaining, calculateWakeTimer, formatWakeCountdown, istCalendarDateKey, istTimeInput, type WakeLog } from '@/lib/wake-timer';
import { AlertTriangle, ArrowDown, ArrowUp, BarChart3, CalendarDays, Check, Clock, Copy, Download, Edit3, Flame, Pause, Play, RotateCcw, Save, Sparkles, Star, Trash2, TrendingUp, Upload } from 'lucide-react';
import { buildMustFocusDayProgress, buildMustFocusTargetProgress, istFocusDateKey, shiftReportingDateKey, MUST_FOCUS_TARGET_CODES, MUST_FOCUS_WEEKDAY_MINUTES, MUST_FOCUS_WEEKEND_MINUTES, type MustFocusTargetCode } from '@/lib/must-focus-targets';

type Scope = 'today' | 'weekly' | 'weekend' | 'monthly' | 'yearly' | 'tomorrow';
type Priority = 'health' | 'career' | 'communication' | 'looks' | 'other';
type Block = 'morning' | 'afternoon' | 'evening' | 'habit';

type GoalSubtask = {
  id: string;
  text: string;
  done: boolean;
  updatedAt: string;
  completedAt?: string;
};

type GoalTask = {
  id: string;
  text: string;
  note?: string;
  priority: Priority;
  block?: Block;
  weight?: number;
  done: boolean;
  startedAt?: string;
  completedAt?: string;
  investedMinutes?: number;
  subtasks?: GoalSubtask[];
  allowSubtasks?: boolean;
  updatedAt: string;
};

type ActivityKind = 'completion' | 'failure' | 'undo' | 'rest' | 'strike-reset' | 'monthly-summary' | 'weekly-summary' | 'focus-session' | 'focus-correction';
type StrikeCode = 'O' | 'O1' | 'O2' | 'O3' | 'L1' | 'L2' | 'L3' | 'M' | 'B' | 'PRACTISEB' | 'MEDITATION' | 'LANGUAGE' | 'GYM' | 'HEALTHYDRINKMORNING' | 'HEALTHYDRINKEVENING' | 'SKINCAREMORNING' | 'SKINCAREEVENING' | 'ICESKINCARE' | 'YOUTUBEVIDEO' | 'CHESSPRACTICE' | 'CHESSTARGET' | 'CHESSENDGAME' | 'CHESSSTUDY' | 'DBTSQL' | 'NOMB' | 'NOSEX' | 'BOOK' | 'STUDY2' | 'STUDY4H' | 'STUDY1H' | 'OFFICEWORK2' | 'SLEEP' | 'NOJUNK' | 'NOSUGAR' | 'MANIFEST' | 'NOSOCIAL' | 'NOE' | 'EYECARE' | 'SALTGARGLE' | 'NIGHTBRUSH' | 'FINANCIALCALCULATION' | 'COMMUNICATIONPRACTICE';
type StrikeFamily = 'O' | 'L' | 'M' | 'B' | 'PRACTISEB' | 'MEDITATION' | 'LANGUAGE' | 'GYM' | 'HEALTHYDRINKMORNING' | 'HEALTHYDRINKEVENING' | 'SKINCAREMORNING' | 'SKINCAREEVENING' | 'ICESKINCARE' | 'YOUTUBEVIDEO' | 'CHESSPRACTICE' | 'CHESSTARGET' | 'CHESSENDGAME' | 'CHESSSTUDY' | 'DBTSQL' | 'NOMB' | 'NOSEX' | 'BOOK' | 'STUDY2' | 'STUDY4H' | 'STUDY1H' | 'OFFICEWORK2' | 'SLEEP' | 'NOJUNK' | 'NOSUGAR' | 'MANIFEST' | 'NOSOCIAL' | 'NOE' | 'EYECARE' | 'SALTGARGLE' | 'NIGHTBRUSH' | 'FINANCIALCALCULATION' | 'COMMUNICATIONPRACTICE';

type GoalActivity = {
  id: string;
  scope: Scope;
  priority: Priority;
  taskText: string;
  kind: ActivityKind;
  reason?: string;
  note?: string;
  points?: number;
  minutes?: number;
  focusMinutes?: number;
  startedAt?: string;
  completedAt?: string;
  createdAt: string;
};
type MustTaskFocusMinutes = {
  OFFICEWORK2: number;
  STUDY2: number;
  BOOK: number;
  GYM: number;
};
type MustTaskStopwatch = {
  running: boolean;
  startedAt: string;
  elapsedMs: number;
  updatedAt: string;
};
type MustTaskStopwatchState = Partial<Record<keyof MustTaskFocusMinutes, MustTaskStopwatch>>;
type MonthlySummary = {
  monthKey: string;
  completedPoints: number;
  failedPoints: number;
  focusMinutes: number;
  days: Array<{ dateKey: string; completedPoints: number; failedPoints: number; focusMinutes: number; mustTaskFocusMinutes?: MustTaskFocusMinutes }>;
  emailedAt?: string;
  createdAt: string;
};

type GoalsStore = Record<Scope, GoalTask[]>;
type WeeklyPlan = {
  mainGoal: string;
  studyPlan: string;
  workPlan: string;
  healthPlan: string;
  notes: string;
  reward: string;
  rewardTargetPoints: string;
  updatedAt: string;
};
type YearlyNotes = {
  completedBooks: string;
  punishment: string;
  goalBreakdowns: Record<string, { monthlyMilestone: string; weeklyAction: string; dailyHabit: string }>;
  updatedAt: string;
};
type TargetState = {
  taskIds: string[];
  taskMinutes?: Record<string, number>;
  mode?: 'timer' | 'stopwatch';
  stopwatchStartedAt?: string;
  stopwatchElapsedMs?: number;
  endAt: string;
  running: boolean;
  remainingMs: number;
  durationMs?: number;
  durationMinutes?: number;
  dailyGoalMinutes?: number;
  focusLogged?: boolean;
  mustTaskStopwatches?: MustTaskStopwatchState;
  updatedAt: string;
};

const STORAGE_KEY = 'sg-goals-store-v1';
const ACTIVITY_KEY = 'sg-goals-activities-v1';
const WEEKLY_PLAN_KEY = 'sg-goals-weekly-plan-v1';
const YEARLY_NOTES_KEY = 'sg-goals-yearly-notes-v1';
const EXPENSES_KEY = 'sg-goals-expenses-v1';
const EXPENSE_MONTH_TOTALS_KEY = 'sg-goals-expense-month-totals-v1';
const EXPENSE_BUDGET_KEY = 'sg-goals-expense-budget-v1';
const BUDGET_ALERTS_KEY = 'sg-goals-budget-alerts-v1';
const MAIN_GOAL_KEY = 'sg-goals-main-goal-v1';
const NOTIFICATION_LAST_KEY = 'sg-goals-last-notification-v1';
const TARGET_TASKS_KEY = 'sg-goals-target-tasks-v1';
const TARGET_TASK_MINUTES_KEY = 'sg-goals-target-task-minutes-v1';
const TARGET_MODE_KEY = 'sg-goals-target-mode-v1';
const STOPWATCH_STARTED_KEY = 'sg-goals-stopwatch-started-v1';
const STOPWATCH_ELAPSED_KEY = 'sg-goals-stopwatch-elapsed-v1';
const TARGET_TIMER_KEY = 'sg-goals-target-timer-v3';
const TARGET_REMAINING_KEY = 'sg-goals-target-remaining-v3';
const TARGET_RUNNING_KEY = 'sg-goals-target-running-v3';
const TARGET_DURATION_MINUTES_KEY = 'sg-goals-target-duration-minutes-v1';
const FOCUS_DAILY_GOAL_KEY = 'sg-goals-focus-daily-goal-v1';
const TARGET_FOCUS_LOGGED_KEY = 'sg-goals-target-focus-logged-v1';
const TARGET_UPDATED_KEY = 'sg-goals-target-updated-v1';
const TARGET_NOTIFICATION_KEY = 'sg-goals-target-notified-v1';
const MUST_TASK_STOPWATCHES_KEY = 'sg-goals-must-task-stopwatches-v1';
const WAKE_LOG_KEY_PREFIX = 'sg-goals-wake-time-v1:';
const SAVE_DEBOUNCE_MS = 600;
const APP_VERSION = 'cloud-sync-v88';
const MONTHLY_SUMMARY_NOTE_PREFIX = 'monthly-summary:';
const DEFAULT_TARGET_DURATION_MINUTES = 120;
const TARGET_DURATION_MS = DEFAULT_TARGET_DURATION_MINUTES * 60 * 1000;
const PREVIOUS_TARGET_DURATION_MS = 90 * 60 * 1000;
const DAY_COUNTER_START_DATE = '2026-09-01';
const COUNTER_FORCE_RESET_AT = '2026-08-07T11:32:03+05:30';
const COUNTER_RESET_DAY = 1;
const HABIT_TARGET_COUNT = 21;
const DUE_NOTE_PATTERN = /^\[due:(\d{2}:\d{2})\]\n?/;
const FAILURE_REASONS = ['Tired', 'Busy', 'Distracted', 'Forgot', 'No energy', 'Other'] as const;
const WEEKDAY_LABELS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
const MONTH_LABELS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

function urlBase64ToUint8Array(base64String: string) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = `${base64String}${padding}`.replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  return Uint8Array.from([...rawData].map((char) => char.charCodeAt(0)));
}

type AnalyticsWindow = {
  scorecard: Array<{
    priority: Priority;
    score: number;
    completions: number;
    failures: number;
    undos: number;
    minutes: number;
    series: number[];
  }>;
  failures: GoalActivity[];
  totals: { completions: number; failures: number; undos: number; minutes: number };
};

const priorities: Record<Priority, { label: string; color: string; soft: string }> = {
  health: { label: 'Health', color: '#00d97e', soft: 'rgba(0,217,126,.12)' },
  career: { label: 'Career', color: '#4f8ef7', soft: 'rgba(79,142,247,.12)' },
  communication: { label: 'Communication', color: '#f7a04f', soft: 'rgba(247,160,79,.12)' },
  looks: { label: 'Looks', color: '#c084fc', soft: 'rgba(192,132,252,.12)' },
  other: { label: 'Other', color: '#8b8bb3', soft: 'rgba(139,139,179,.12)' }
};

const blocks: Record<Block, { label: string; time: string }> = {
  habit: { label: 'Habit', time: 'Daily count checklist' },
  morning: { label: 'Morning', time: '6:00 AM - 12:00 PM' },
  afternoon: { label: 'Afternoon', time: '12:00 PM - 6:00 PM' },
  evening: { label: 'Night', time: '6:00 PM - 11:00 PM' }
};
const SCHEDULE_BLOCKS = ['morning', 'afternoon', 'evening'] as const;

// Daily checklist order follows SK priorities: Health → Chess & career → Communication → Money/other.
// Targets/weights stay the same; only display order and section grouping change.
// Must-follow rules stay Health habits, but are listed first and shown in their own Today group.
const MUST_FOLLOW_RULE_CODES: StrikeCode[] = ['NOSUGAR', 'NOJUNK', 'NOSOCIAL'];
const HABIT_TASKS = [
  // 1) Health — must-follow rules first, then the rest of the Health habits
  'No sugar',
  'No junk food',
  'No Social Media',
  'Gym',
  'Meditation',
  'Eye care',
  'Wake up before 8',
  'Healthy drink morning',
  'Healthy drink evening',
  'Night skin care',
  'Night brush',
  'Manifestation',
  // 2) Chess & career
  'Chess',
  'Office work',
  'O',
  // 3) Communication
  LEGACY_BOOK_LABEL,
  COMMUNICATION_PRACTICE_LABEL,
  // 4) Money
  'Financial calculation',
  // Remaining legacy short codes kept, unchanged, at the end.
  'L1',
  'L2',
  'L3',
  'M',
];
/** Habit list for a day. hideCommunication drops Communication practice (its week was already completed on an earlier day). */
function habitTasksFor(dateKey: string, hideCommunication = false) {
  return HABIT_TASKS.flatMap((text) => {
    if (text === LEGACY_BOOK_LABEL) {
      if (!isBookReadingDay(dateKey)) return [];
      return [bookSpeakingTaskText(dateKey)];
    }
    if (text === COMMUNICATION_PRACTICE_LABEL && (!isCommunicationPracticeActive(dateKey) || hideCommunication)) return [];
    return [text];
  });
}

const REMOVED_HABIT_TASKS = [
  'O1',
  'O2',
  'O3',
  'Chess improvement',
  'Office course',
  'B',
  'Salt water gargle',
  'No E',
  'Morning skin care',
  'Ice skin care',
  'Study',
  'Study for 4 hours',
  'Study for 1 hour',
  'Study 2 hour',
  'Study Databricks/Spark - 5 hours total',
  'Study DSA / Databricks / Spark',
  "dbt/SQL study 4 hours (today's topic)",
  'No masturbation (this week)',
  'No sex (this week)',
  'Practise B',
  'Practice B',
  'Chess practice',
  'Chess: 30 puzzles (85%+ accuracy) + 3 rapid 15+10 + review losses',
  'Chess endgame 15 min',
];
const NO_SUBTASK_STRIKE_CODES: StrikeCode[] = ['O', 'O1', 'O2', 'O3', 'L1', 'L2', 'L3', 'M', 'MEDITATION', 'LANGUAGE', 'GYM', 'HEALTHYDRINKMORNING', 'HEALTHYDRINKEVENING', 'SKINCAREMORNING', 'SKINCAREEVENING', 'ICESKINCARE', 'YOUTUBEVIDEO', 'CHESSPRACTICE', 'CHESSTARGET', 'CHESSENDGAME', 'CHESSSTUDY', 'DBTSQL', 'NOMB', 'NOSEX', 'EYECARE', 'NOSOCIAL', 'MANIFEST', 'NIGHTBRUSH', 'FINANCIALCALCULATION', 'COMMUNICATIONPRACTICE'];
const AUTO_HABIT_MISS_NOTE = 'auto-habit-miss';
const HABIT_MISS_ROLLOVER_KEY = 'sg-goals-habit-miss-rollover-v1';

const habitLabels: Partial<Record<StrikeCode, string>> = {
  O: 'O',
  O1: 'O1',
  O2: 'O2',
  O3: 'O3',
  L1: 'L1',
  L2: 'L2',
  L3: 'L3',
  M: 'M',
  B: 'B',
  PRACTISEB: 'Practise B',
  MEDITATION: 'Meditation',
  LANGUAGE: 'Language learn',
  GYM: 'Gym',
  HEALTHYDRINKMORNING: 'Healthy drink morning',
  HEALTHYDRINKEVENING: 'Healthy drink evening',
  SKINCAREMORNING: 'Morning skin care',
  SKINCAREEVENING: 'Night skin care',
  ICESKINCARE: 'Ice skin care',
  YOUTUBEVIDEO: 'YouTube video creation',
  CHESSPRACTICE: 'Chess practice',
  CHESSTARGET: "Chess: 30 puzzles (85%+ accuracy) + 3 rapid 15+10 + review losses",
  CHESSENDGAME: "Chess endgame 15 min",
  CHESSSTUDY: "Chess study: 4 hours (puzzles, games review, openings, endgames)",
  DBTSQL: "dbt/SQL study 4 hours (today's topic)",
  NOMB: "No masturbation (this week)",
  NOSEX: "No sex (this week)",
  BOOK: BOOK_SPEAKING_GENERIC_LABEL,
  STUDY2: 'Chess',
  STUDY4H: 'Study for 4 hours',
  STUDY1H: 'Study for 1 hour',
  OFFICEWORK2: 'Office work',
  SLEEP: 'Wake up before 8',
  NOJUNK: 'No junk food',
  NOSUGAR: 'No sugar',
  MANIFEST: 'Manifestation',
  NOSOCIAL: 'No Social Media',
  NOE: 'No E',
  EYECARE: 'Eye care',
  SALTGARGLE: 'Salt water gargle',
  NIGHTBRUSH: 'Night brush',
  FINANCIALCALCULATION: 'Financial calculation',
  COMMUNICATIONPRACTICE: COMMUNICATION_PRACTICE_LABEL
};
const habitDefaultWeights: Partial<Record<StrikeCode, number>> = {
  O: 1,
  O1: 1,
  O2: 1,
  O3: 1,
  L1: 2,
  L2: 2,
  L3: 2,
  M: 1,
  B: 1,
  PRACTISEB: 1,
  MEDITATION: 1,
  LANGUAGE: 1,
  GYM: 4,
  HEALTHYDRINKMORNING: 2,
  HEALTHYDRINKEVENING: 2,
  SKINCAREMORNING: 1,
  SKINCAREEVENING: 1,
  ICESKINCARE: 1,
  YOUTUBEVIDEO: 1,
  CHESSPRACTICE: 1,
  CHESSTARGET: 1,
  CHESSENDGAME: 1,
  CHESSSTUDY: 4,
  DBTSQL: 1,
  NOMB: 1,
  NOSEX: 1,
  EYECARE: 2,
  SALTGARGLE: 2,
  BOOK: 4,
  STUDY2: 5,
  STUDY4H: 4,
  STUDY1H: 1,
  NOJUNK: 1,
  NOSUGAR: 1,
  OFFICEWORK2: 8,
  NOSOCIAL: 1,
  NOE: 1,
  MANIFEST: 1,
  SLEEP: 2,
  NIGHTBRUSH: 1,
  FINANCIALCALCULATION: 1,
  COMMUNICATIONPRACTICE: 1
};
const DAILY_PRIORITY_STRIKE_KEYS = ['OFFICEWORK2', 'STUDY2', 'BOOK', 'GYM'] as const;
// Chess and Book reading no longer track time; they are left out of focus-time cards and totals.
const UNTIMED_FOCUS_CODES: readonly string[] = ['STUDY2', 'BOOK'];
function mainTargetLabel(code: MainTargetCompletionCode) {
  return code === 'STUDY2' ? 'Chess' : 'Communication practice';
}
const DAILY_PRIORITY_FOCUS_COLORS: Record<(typeof DAILY_PRIORITY_STRIKE_KEYS)[number], string> = {
  OFFICEWORK2: '#4f8ef7',
  STUDY2: '#ff6b6b',
  BOOK: '#ffd166',
  GYM: '#00d97e'
};

function emptyMustTaskFocusMinutes(): MustTaskFocusMinutes {
  return { OFFICEWORK2: 0, STUDY2: 0, BOOK: 0, GYM: 0 };
}

function dailyPriorityStrikeCode(code: StrikeCode | null): keyof MustTaskFocusMinutes | null {
  if (code === 'STUDY4H' || code === 'STUDY1H') return 'STUDY2';
  return code && (DAILY_PRIORITY_STRIKE_KEYS as readonly StrikeCode[]).includes(code) ? code as keyof MustTaskFocusMinutes : null;
}

function normalizeMustTaskStopwatches(value: unknown): MustTaskStopwatchState {
  if (!value || typeof value !== 'object') return {};
  const candidate = value as Record<string, unknown>;
  return Object.fromEntries(
    DAILY_PRIORITY_STRIKE_KEYS.flatMap((code) => {
      const stopwatch = candidate[code] as Partial<MustTaskStopwatch> | undefined;
      if (
        !stopwatch ||
        typeof stopwatch !== 'object' ||
        typeof stopwatch.running !== 'boolean' ||
        typeof stopwatch.startedAt !== 'string' ||
        typeof stopwatch.elapsedMs !== 'number' ||
        typeof stopwatch.updatedAt !== 'string'
      ) return [];
      return [[code, {
        running: stopwatch.running,
        startedAt: stopwatch.startedAt,
        elapsedMs: Math.max(0, stopwatch.elapsedMs),
        updatedAt: stopwatch.updatedAt
      }]];
    })
  ) as MustTaskStopwatchState;
}

const starterStore: GoalsStore = {
  today: [
    makeTask('Pray', 'Morning ritual', 'health', 'morning'),
    makeTask('Gym workout', '45 min', 'health', 'morning'),
    makeTask('Office work - zero escalation', 'Focus block', 'career', 'afternoon', true),
    makeTask('Chess', '1 hour Chess.com puzzles, 1 hour Lichess puzzles, Opening study, Endgame study, Read chess books', 'career', 'evening', true),
    makeTask('Book read + communication practice', '30 min weekdays, 45 weekends', 'communication', 'evening')
  ],
  weekly: [
    makeTask('Gym minimum 4 times this week', undefined, 'health'),
    makeTask('Book read + communication practice daily - 7/7', undefined, 'communication'),
    makeTask('Skin care routine daily - 7/7', undefined, 'looks')
  ],
  weekend: [
    makeTask('Weekly review and next week planning', undefined, 'career'),
    makeTask('Deep cleaning / personal admin', undefined, 'other'),
    makeTask('Long workout or outdoor walk', undefined, 'health'),
    makeTask('Family / relationship time', undefined, 'communication')
  ],
  monthly: [
    makeTask('Reach weight 68 kg', undefined, 'health'),
    makeTask('Book read + communication practice - 30 days', undefined, 'communication'),
    makeTask('Consistent skin care - 28+ days', undefined, 'looks')
  ],
  yearly: [
    makeTask('Have gym body - visible muscle definition', undefined, 'health'),
    makeTask('Change job - 40 LPA package', undefined, 'career'),
    makeTask('Improve personality and communication significantly', undefined, 'communication'),
    makeTask('Learn Kannada fluently', undefined, 'looks')
  ],
  tomorrow: []
};

const emptyWeeklyPlan: WeeklyPlan = {
  mainGoal: '',
  studyPlan: '',
  workPlan: '',
  healthPlan: '',
  notes: '',
  reward: '',
  rewardTargetPoints: '',
  updatedAt: '1970-01-01T00:00:00.000Z'
};

const emptyYearlyNotes: YearlyNotes = {
  completedBooks: '',
  punishment: '',
  goalBreakdowns: {},
  updatedAt: '1970-01-01T00:00:00.000Z'
};

function makeTask(text: string, note: string | undefined, priority: Priority, block?: Block, allowSubtasks?: boolean, weight = 1): GoalTask {
  return {
    id: cryptoSafeId(),
    text,
    note,
    priority,
    block,
    weight: normalizeTaskWeight(weight),
    done: false,
    allowSubtasks,
    updatedAt: new Date().toISOString()
  };
}

function splitTaskNote(note?: string) {
  const match = note?.match(DUE_NOTE_PATTERN);
  if (!match) return { note, dueTime: '' };
  const visibleNote = note?.replace(DUE_NOTE_PATTERN, '').trim() || undefined;
  return { note: visibleNote, dueTime: match[1] };
}

function composeTaskNote(note: string | undefined, dueTime?: string) {
  const cleanNote = note?.trim();
  if (!dueTime) return cleanNote || undefined;
  return `[due:${dueTime}]${cleanNote ? `\n${cleanNote}` : ''}`;
}

function formatMinutes(mins?: number) {
  if (mins == null || Number.isNaN(mins)) return '';
  if (mins < 60) return `${mins}m`;
  const hours = Math.floor(mins / 60);
  const rem = mins % 60;
  if (!rem) return `${hours}h`;
  return `${hours}h ${rem}m`;
}

function formatCountdown(ms: number) {
  const totalSeconds = Math.max(0, Math.ceil(ms / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

function formatElapsed(ms: number) {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  if (hours) return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

function normalizeTimerMinutes(value: unknown, fallback = DEFAULT_TARGET_DURATION_MINUTES) {
  const minutes = Number(value);
  if (!Number.isFinite(minutes) || minutes <= 0) return fallback;
  return Math.min(1440, Math.max(1, Math.round(minutes)));
}

function normalizeTaskWeight(value: unknown, fallback = 1) {
  if (value === '' || value === null || value === undefined) return fallback;
  const weight = Number(value);
  if (!Number.isFinite(weight) || weight < 0) return fallback;
  return Math.min(100, Math.max(0, Math.round(weight)));
}

function taskWeight(task: Pick<GoalTask, 'weight'>) {
  return normalizeTaskWeight(task.weight, 1);
}

function buildScopeCompletion(tasks: GoalTask[]) {
  const total = tasks.length;
  const done = tasks.filter((task) => task.done).length;
  const totalPoints = tasks.reduce((sum, task) => sum + taskWeight(task), 0);
  const donePoints = tasks.filter((task) => task.done).reduce((sum, task) => sum + taskWeight(task), 0);
  return { total, done, totalPoints, donePoints, pct: totalPoints ? Math.round((donePoints / totalPoints) * 100) : 0 };
}

function buildPointHistory(activities: GoalActivity[], dates: Date[]) {
  activities = dailyHabitPointEvents(activities, normalizeStrikeCode);
  const byDate = new Map<
    string,
    {
      dateKey: string;
      completedPoints: number;
      failedPoints: number;
      focusMinutes: number;
      mustTaskFocusMinutes: MustTaskFocusMinutes;
      completedTasks: Array<{ text: string; points: number }>;
      failedTasks: Array<{ text: string; points: number }>;
    }
  >();
  dates.forEach((date) => {
    const dateKey = toISODate(date);
    byDate.set(dateKey, { dateKey, completedPoints: 0, failedPoints: 0, focusMinutes: 0, mustTaskFocusMinutes: emptyMustTaskFocusMinutes(), completedTasks: [], failedTasks: [] });
  });
  const completedHabitKeys = new Set<string>();
  activities.forEach((activity) => {
    if (activity.kind !== 'completion') return;
    const code = normalizeStrikeCode(activity.taskText);
    if (code) completedHabitKeys.add(`${istFocusDateKey(activity.createdAt)}:${code}`);
  });
  const chronologicalActivities = [...activities].sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
  chronologicalActivities.forEach((activity) => {
    const dateKey = istFocusDateKey(activity.createdAt);
    const day = byDate.get(dateKey);
    if (!day) return;
    if (activity.kind === 'focus-session') {
      const focusMinutes = Math.max(0, Math.round(activity.focusMinutes || 0));
      const code = normalizeStrikeCode(activity.taskText);
      const focusCode = dailyPriorityStrikeCode(code);
      if (focusCode) day.mustTaskFocusMinutes[focusCode] += focusMinutes;
      return;
    }
    const points = activityPoints(activity);
    if (activity.kind === 'completion') {
      day.completedPoints += points;
      day.completedTasks.push({ text: activity.taskText, points });
    }
    if (activity.kind === 'undo') {
      day.completedPoints = Math.max(0, day.completedPoints - points);
      const completedIndex = day.completedTasks.map((task) => task.text).lastIndexOf(activity.taskText);
      if (completedIndex >= 0) day.completedTasks.splice(completedIndex, 1);
    }
    if (activity.kind === 'failure') {
      const habitCode = normalizeStrikeCode(activity.taskText);
      if (isAutoHabitMiss(activity) && habitCode && completedHabitKeys.has(`${dateKey}:${habitCode}`)) return;
      day.failedPoints += points;
      day.failedTasks.push({ text: activity.taskText, points });
    }
  });
  byDate.forEach((day) => {
    day.focusMinutes = completedFocusMinutes(activities.filter((activity) => istFocusDateKey(activity.createdAt) === day.dateKey));
  });
  return Array.from(byDate.values()).map((day) => ({ ...day, targetProgress: buildMustFocusDayProgress(day.dateKey, day.mustTaskFocusMinutes) })).reverse();
}

function parseMonthlySummary(activity: GoalActivity, sourceActivities?: GoalActivity[]): MonthlySummary | null {
  if (activity.kind !== 'monthly-summary' || !activity.note?.startsWith(MONTHLY_SUMMARY_NOTE_PREFIX)) return null;
  try {
    const parsed = JSON.parse(activity.note.slice(MONTHLY_SUMMARY_NOTE_PREFIX.length)) as Partial<MonthlySummary>;
    if (
      typeof parsed.monthKey !== 'string' ||
      typeof parsed.completedPoints !== 'number' ||
      typeof parsed.failedPoints !== 'number' ||
      !Array.isArray(parsed.days)
    ) {
      return null;
    }
    // Recompute displayed points from retained events; never rewrite archives.
    if (sourceActivities?.some((event) => (event.kind === 'completion' || event.kind === 'undo' || event.kind === 'focus-session') && istFocusDateKey(event.createdAt).startsWith(parsed.monthKey!))) {
      const dates = parsed.days.map((day) => new Date(`${day.dateKey}T12:00:00Z`));
      const corrected = buildPointHistory(sourceActivities, dates);
      const byDate = new Map(corrected.map((day) => [day.dateKey, day]));
      parsed.days = parsed.days.map((day) => ({ ...day,
        completedPoints: byDate.get(day.dateKey)?.completedPoints ?? day.completedPoints,
        focusMinutes: byDate.get(day.dateKey)?.focusMinutes ?? day.focusMinutes,
        mustTaskFocusMinutes: byDate.get(day.dateKey)?.mustTaskFocusMinutes ?? day.mustTaskFocusMinutes
      }));
      parsed.completedPoints = parsed.days.reduce((sum, day) => sum + day.completedPoints, 0);
      parsed.focusMinutes = parsed.days.reduce((sum, day) => sum + (day.focusMinutes || 0), 0);
    }
    return {
      monthKey: parsed.monthKey,
      completedPoints: parsed.completedPoints,
      failedPoints: parsed.failedPoints,
      focusMinutes:
        typeof parsed.focusMinutes === 'number'
          ? parsed.focusMinutes
          : parsed.days.reduce(
              (total, day) => total + (typeof (day as { focusMinutes?: unknown }).focusMinutes === 'number' ? Number((day as { focusMinutes: number }).focusMinutes) : 0),
              0
            ),
      days: parsed.days.filter(
        (day): day is { dateKey: string; completedPoints: number; failedPoints: number; focusMinutes: number } =>
          Boolean(day) &&
          typeof day === 'object' &&
          typeof (day as { dateKey?: unknown }).dateKey === 'string' &&
          typeof (day as { completedPoints?: unknown }).completedPoints === 'number' &&
          typeof (day as { failedPoints?: unknown }).failedPoints === 'number'
      ).map((day) => {
        const mustTaskFocusMinutes = (day as { mustTaskFocusMinutes?: Partial<MustTaskFocusMinutes> }).mustTaskFocusMinutes;
        return {
          ...day,
          focusMinutes: typeof day.focusMinutes === 'number' ? day.focusMinutes : 0,
          mustTaskFocusMinutes: mustTaskFocusMinutes && typeof mustTaskFocusMinutes === 'object'
            ? { ...emptyMustTaskFocusMinutes(), ...mustTaskFocusMinutes }
            : emptyMustTaskFocusMinutes()
        };
      }),
      emailedAt: typeof parsed.emailedAt === 'string' ? parsed.emailedAt : undefined,
      createdAt: activity.createdAt
    };
  } catch {
    return null;
  }
}

function parseStartDate(timeValue: string, now = new Date()) {
  if (!timeValue) return null;
  const [hours, minutes] = timeValue.split(':').map(Number);
  if (!Number.isFinite(hours) || !Number.isFinite(minutes)) return null;
  // Typed times belong to the current reporting day (03:00 IST -> 02:59 IST next day),
  // so 01:30 typed after midnight stays on today's report instead of jumping to yesterday.
  const reportingKey = istFocusDateKey(now.getTime());
  const [y, m, d] = reportingKey.split('-').map(Number);
  const dayOffset = hours < 3 ? 1 : 0;
  const start = new Date(Date.UTC(y, m - 1, d + dayOffset, hours, minutes, 0, 0) - 330 * 60000);
  return Number.isNaN(start.getTime()) ? null : start;
}

function cryptoSafeId() {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  return `task-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function loadStore(): GoalsStore {
  if (typeof window === 'undefined') return starterStore;
  const raw = window.localStorage.getItem(STORAGE_KEY);
  if (!raw) return starterStore;
  try {
    const parsed = JSON.parse(raw) as Partial<GoalsStore>;
    return {
      today: Array.isArray(parsed.today) ? parsed.today : starterStore.today,
      weekly: Array.isArray(parsed.weekly) ? parsed.weekly : starterStore.weekly,
      weekend: Array.isArray(parsed.weekend) ? parsed.weekend : starterStore.weekend,
      monthly: Array.isArray(parsed.monthly) ? parsed.monthly : starterStore.monthly,
      yearly: Array.isArray(parsed.yearly) ? parsed.yearly : starterStore.yearly,
      tomorrow: Array.isArray(parsed.tomorrow) ? parsed.tomorrow : starterStore.tomorrow
    };
  } catch {
    return starterStore;
  }
}

function loadActivities(): GoalActivity[] {
  if (typeof window === 'undefined') return [];
  const raw = window.localStorage.getItem(ACTIVITY_KEY);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as GoalActivity[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function isWeeklyPlan(value: unknown): value is WeeklyPlan {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Partial<WeeklyPlan>;
  return (
    typeof candidate.mainGoal === 'string' &&
    typeof candidate.studyPlan === 'string' &&
    typeof candidate.workPlan === 'string' &&
    typeof candidate.healthPlan === 'string' &&
    typeof candidate.notes === 'string' &&
    (candidate.reward === undefined || typeof candidate.reward === 'string') &&
    (candidate.rewardTargetPoints === undefined || typeof candidate.rewardTargetPoints === 'string') &&
    typeof candidate.updatedAt === 'string'
  );
}

function loadWeeklyPlan(): WeeklyPlan {
  if (typeof window === 'undefined') return emptyWeeklyPlan;
  const raw = window.localStorage.getItem(WEEKLY_PLAN_KEY);
  if (!raw) return emptyWeeklyPlan;
  try {
    const parsed = JSON.parse(raw) as unknown;
    return isWeeklyPlan(parsed) ? { ...emptyWeeklyPlan, ...parsed } : emptyWeeklyPlan;
  } catch {
    return emptyWeeklyPlan;
  }
}

function isYearlyNotes(value: unknown): value is YearlyNotes {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Partial<YearlyNotes>;
  const breakdownsAreValid =
    candidate.goalBreakdowns === undefined ||
    (typeof candidate.goalBreakdowns === 'object' &&
      candidate.goalBreakdowns !== null &&
      Object.values(candidate.goalBreakdowns).every(
        (breakdown) =>
          Boolean(breakdown) &&
          typeof breakdown === 'object' &&
          typeof (breakdown as Partial<{ monthlyMilestone: string; weeklyAction: string; dailyHabit: string }>).monthlyMilestone === 'string' &&
          typeof (breakdown as Partial<{ monthlyMilestone: string; weeklyAction: string; dailyHabit: string }>).weeklyAction === 'string' &&
          typeof (breakdown as Partial<{ monthlyMilestone: string; weeklyAction: string; dailyHabit: string }>).dailyHabit === 'string'
      ));
  return (
    typeof candidate.completedBooks === 'string' &&
    (candidate.punishment === undefined || typeof candidate.punishment === 'string') &&
    breakdownsAreValid &&
    typeof candidate.updatedAt === 'string'
  );
}

function normalizeYearlyNotes(value: YearlyNotes): YearlyNotes {
  return {
    completedBooks: value.completedBooks,
    punishment: value.punishment || '',
    goalBreakdowns: value.goalBreakdowns || {},
    updatedAt: value.updatedAt
  };
}

function loadYearlyNotes(): YearlyNotes {
  if (typeof window === 'undefined') return emptyYearlyNotes;
  const raw = window.localStorage.getItem(YEARLY_NOTES_KEY);
  if (!raw) return emptyYearlyNotes;
  try {
    const parsed = JSON.parse(raw) as unknown;
    return isYearlyNotes(parsed) ? normalizeYearlyNotes(parsed) : emptyYearlyNotes;
  } catch {
    return emptyYearlyNotes;
  }
}

function isTargetState(value: unknown): value is TargetState {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Partial<TargetState>;
  return (
    Array.isArray(candidate.taskIds) &&
    candidate.taskIds.every((taskId) => typeof taskId === 'string') &&
    (candidate.taskMinutes === undefined ||
      (typeof candidate.taskMinutes === 'object' &&
        candidate.taskMinutes !== null &&
        Object.entries(candidate.taskMinutes).every(([taskId, minutes]) => typeof taskId === 'string' && typeof minutes === 'number'))) &&
    (candidate.mode === undefined || candidate.mode === 'timer' || candidate.mode === 'stopwatch') &&
    (candidate.stopwatchStartedAt === undefined || typeof candidate.stopwatchStartedAt === 'string') &&
    (candidate.stopwatchElapsedMs === undefined || typeof candidate.stopwatchElapsedMs === 'number') &&
    typeof candidate.endAt === 'string' &&
    typeof candidate.running === 'boolean' &&
    typeof candidate.remainingMs === 'number' &&
    (candidate.durationMs === undefined || typeof candidate.durationMs === 'number') &&
    (candidate.durationMinutes === undefined || typeof candidate.durationMinutes === 'number') &&
    (candidate.dailyGoalMinutes === undefined || typeof candidate.dailyGoalMinutes === 'number') &&
    (candidate.focusLogged === undefined || typeof candidate.focusLogged === 'boolean') &&
    (candidate.mustTaskStopwatches === undefined ||
      Object.keys(normalizeMustTaskStopwatches(candidate.mustTaskStopwatches)).length === Object.keys(candidate.mustTaskStopwatches || {}).length) &&
    typeof candidate.updatedAt === 'string'
  );
}

function targetMinutesSignature(minutes: Record<string, number> | undefined) {
  return JSON.stringify(
    Object.entries(minutes || {})
      .filter(([, value]) => typeof value === 'number' && value > 0)
      .sort(([a], [b]) => a.localeCompare(b))
  );
}

function mustTaskStopwatchesSignature(stopwatches: MustTaskStopwatchState | undefined) {
  return JSON.stringify(normalizeMustTaskStopwatches(stopwatches));
}

function toISODate(date: Date) {
  return date.toISOString().slice(0, 10);
}

function toIstDateKey(date = new Date()) {
  return istFocusDateKey(date.getTime());
}

function istHour(date = new Date()) {
  return new Date(date.getTime() + 330 * 60000).getUTCHours();
}

function buildIstDateWindow(start: Date, end: Date) {
  const days: Date[] = [];
  const cursor = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), start.getUTCDate()));
  const last = new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth(), end.getUTCDate()));
  while (cursor <= last) {
    days.push(new Date(cursor));
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return days;
}

function buildWeeklyHabitMissWindow(now = new Date()) {
  const istNow = new Date(`${toIstDateKey(now)}T00:00:00Z`);
  const start = new Date(Date.UTC(istNow.getUTCFullYear(), istNow.getUTCMonth(), istNow.getUTCDate()));
  start.setUTCDate(start.getUTCDate() - start.getUTCDay());
  return buildIstDateWindow(start, istNow);
}

function buildPreviousWeeklyHabitMissWindow(now = new Date()) {
  const current = buildWeeklyHabitMissWindow(now);
  const currentStart = current[0] || new Date();
  const previousStart = new Date(currentStart);
  previousStart.setUTCDate(previousStart.getUTCDate() - 7);
  const previousEnd = new Date(currentStart);
  previousEnd.setUTCDate(previousEnd.getUTCDate() - 1);
  return buildIstDateWindow(previousStart, previousEnd);
}

function parseTodayTime(timeValue: string) {
  return parseStartDate(timeValue);
}

function dateKeyFromValue(dateValue: string) {
  return istFocusDateKey(dateValue);
}

function shouldKeepTodayTask(task: GoalTask, todayKey: string) {
  if (!task.done) return true;
  if (!task.completedAt) return true;
  return dateKeyFromValue(task.completedAt) >= todayKey;
}

function activityId() {
  return cryptoSafeId();
}

function formatDateShort(dateValue: string) {
  return new Date(dateValue).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

function formatMonthKey(monthKey: string) {
  return new Date(`${monthKey}-01T00:00:00`).toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
}

function formatTimeShort(dateValue?: string) {
  if (!dateValue) return '';
  return new Date(dateValue).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function formatRelativeTime(dateValue?: string, now = Date.now()) {
  if (!dateValue) return 'Not saved yet';
  const diffSeconds = Math.max(0, Math.round((now - new Date(dateValue).getTime()) / 1000));
  if (diffSeconds < 5) return 'Just now';
  if (diffSeconds < 60) return `${diffSeconds} sec ago`;
  const diffMinutes = Math.round(diffSeconds / 60);
  if (diffMinutes < 60) return `${diffMinutes} min ago`;
  const diffHours = Math.round(diffMinutes / 60);
  return `${diffHours} hr ago`;
}

function formatClock(date: Date) {
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}

function formatIstClock(timestamp: number) {
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true
  }).format(new Date(timestamp));
}

function normalizeStrikeCode(text: string): StrikeCode | null {
  if (isBookSpeakingText(text)) return 'BOOK';
  const compact = text.trim().toUpperCase().replace(/\s+/g, '');
  if (compact === 'O') return 'O';
  if (/^O[123]$/.test(compact)) return compact as Extract<StrikeCode, 'O1' | 'O2' | 'O3'>;
  if (/^L[123]$/.test(compact)) return compact as Extract<StrikeCode, 'L1' | 'L2' | 'L3'>;
  if (compact === 'M') return 'M';
  if (compact === 'B') return 'B';
  if (compact === 'PRACTISEB' || compact === 'PRACTICEB') return 'PRACTISEB';
  if (compact === 'MEDITATION') return 'MEDITATION';
  if (compact === 'LANGUAGELEARN' || compact === 'LANGUAGELEARNING') return 'LANGUAGE';
  if (compact === 'GYM') return 'GYM';
  if (compact === 'HEALTHYDRINKMORNING') return 'HEALTHYDRINKMORNING';
  if (compact === 'HEALTHYDRINKEVENING') return 'HEALTHYDRINKEVENING';
  const duplicateCode = mappedDuplicateHabitCode(text);
  if (duplicateCode) return duplicateCode;
  if (compact === 'YOUTUBEVIDEOCREATION' || compact === 'YOUTUBEVIDEO') return 'YOUTUBEVIDEO';
  if (compact === 'CHESSPRACTICE') return 'CHESSPRACTICE';
  if (compact === "CHESS:30PUZZLES(85%+ACCURACY)+3RAPID15+10+REVIEWLOSSES") return 'CHESSTARGET';
  if (compact === "CHESSENDGAME15MIN") return 'CHESSENDGAME';
  if (compact === "CHESSSTUDY4HOURS(PUZZLES,GAMESREVIEW,OPENINGS,ENDGAMES)" || compact === "CHESSSTUDY:4HOURS(PUZZLES,GAMESREVIEW,OPENINGS,ENDGAMES)") return 'STUDY2';
  if (compact === "DBT/SQLSTUDY4HOURS(TODAY'STOPIC)") return 'DBTSQL';
  if (compact === 'BOOKREAD' || compact === 'BOOKREADANDCOMMUNICATIONPRACTICE') return 'BOOK';
  if (compact === 'CHESS' || compact === 'STUDY' || compact === 'STUDY2HOUR') return 'STUDY2';
  if (compact === 'STUDYFOR4HOURS' || compact === 'STUDY4HOURS') return 'STUDY4H';
  if (compact === 'STUDYFOR1HOUR' || compact === 'STUDY1HOUR') return 'STUDY1H';
  if (compact === 'OFFICEWORK' || compact === 'OFFICEWORK2HOUR') return 'OFFICEWORK2';
  if (compact === 'SLEEP11TO6' || compact === 'WAKEUPBEFORE8') return 'SLEEP';
  if (compact === 'NOJUNKFOOD') return 'NOJUNK';
  if (compact === 'NOSUGAR') return 'NOSUGAR';
  if (compact === 'NOSOCIALMEDIA') return 'NOSOCIAL';
  if (compact === 'NOE') return 'NOE';
  if (compact === 'EYECARE') return 'EYECARE';
  if (compact === 'SALTWATERGARGLE' || compact === 'SALTGARGLE') return 'SALTGARGLE';
  if (compact === 'MANIFESTATION' || compact === 'MANIFESTNATION') return 'MANIFEST';
  if (compact === 'NIGHTBRUSH') return 'NIGHTBRUSH';
  if (compact === 'FINANCIALCALCULATION') return 'FINANCIALCALCULATION';
  if (compact === 'COMMUNICATIONPRACTICE') return 'COMMUNICATIONPRACTICE';
  return null;
}

function habitLabelForDay(code: StrikeCode, dateKey: string) {
  return code === 'BOOK' ? bookSpeakingLabel(dateKey) : habitLabels[code] || code;
}

function habitBlock(text: string): Exclude<Block, 'habit'> {
  const code = normalizeStrikeCode(text);
  if (['L2', 'LANGUAGE', 'STUDY1H', 'OFFICEWORK2', 'HEALTHYDRINKEVENING', 'COMMUNICATIONPRACTICE'].includes(code ?? '')) return 'afternoon';
  if (['GYM', 'SKINCAREEVENING', 'NIGHTBRUSH', 'NOJUNK', 'NOSUGAR', 'NOSOCIAL', 'L3', 'M', 'PRACTISEB', 'FINANCIALCALCULATION'].includes(code ?? '')) return 'evening';
  return 'morning';
}

const HEALTH_HABIT_CODES: StrikeCode[] = ['GYM', 'MEDITATION', 'EYECARE', 'SLEEP', 'NOMB', 'NOSEX', 'HEALTHYDRINKMORNING', 'HEALTHYDRINKEVENING', 'SKINCAREMORNING', 'SKINCAREEVENING', 'ICESKINCARE', 'NIGHTBRUSH', 'NOJUNK', 'NOSUGAR', 'NOSOCIAL', 'MANIFEST'];
const CAREER_HABIT_CODES: StrikeCode[] = ['CHESSSTUDY', 'CHESSPRACTICE', 'CHESSTARGET', 'CHESSENDGAME', 'OFFICEWORK2', 'O', 'O1', 'O2', 'O3', 'DBTSQL', 'STUDY2', 'STUDY4H', 'STUDY1H'];
const COMMUNICATION_HABIT_CODES: StrikeCode[] = ['BOOK', 'PRACTISEB', 'B', 'LANGUAGE', 'COMMUNICATIONPRACTICE'];
const TODAY_PRIORITY_ORDER: Priority[] = ['health', 'career', 'communication', 'looks', 'other'];

function habitPriority(text: string): Priority {
  const code = normalizeStrikeCode(text);
  if (!code) return 'other';
  if (HEALTH_HABIT_CODES.includes(code)) return 'health';
  if (CAREER_HABIT_CODES.includes(code)) return 'career';
  if (COMMUNICATION_HABIT_CODES.includes(code)) return 'communication';
  return 'other';
}

function isMustFollowRule(text: string) {
  const code = normalizeStrikeCode(text);
  return Boolean(code && (MUST_FOLLOW_RULE_CODES as readonly StrikeCode[]).includes(code));
}

function habitOrderIndex(text: string, dayHabitTasks: string[]) {
  const code = normalizeStrikeCode(text);
  if (!code) return Number.MAX_SAFE_INTEGER;
  const index = dayHabitTasks.findIndex((task) => normalizeStrikeCode(task) === code);
  return index === -1 ? Number.MAX_SAFE_INTEGER : index;
}

function isHabitTask(text: string) {
  return normalizeStrikeCode(text) !== null;
}

function defaultHabitWeight(text: string) {
  const code = normalizeStrikeCode(text);
  return code ? habitDefaultWeights[code] ?? 1 : 1;
}

function defaultTaskWeightFromText(text: string) {
  return isHabitTask(text) ? defaultHabitWeight(text) : 1;
}

function activityPoints(activity: Pick<GoalActivity, 'points' | 'taskText'>) {
  return normalizeTaskWeight(activity.points, defaultTaskWeightFromText(activity.taskText));
}

function completedFocusMinutes(activities: GoalActivity[]) {
  const intervals: Array<{ start: number; end: number }> = [];
  let fallbackMinutes = 0;
  activities.forEach((activity) => {
    if (activity.kind !== 'focus-session') return;
    const start = activity.startedAt ? new Date(activity.startedAt).getTime() : Number.NaN;
    const end = activity.completedAt ? new Date(activity.completedAt).getTime() : Number.NaN;
    if (Number.isFinite(start) && Number.isFinite(end) && end > start) intervals.push({ start, end });
    else fallbackMinutes += Math.max(0, Math.round(activity.focusMinutes || 0));
  });
  intervals.sort((a, b) => a.start - b.start);
  const merged: Array<{ start: number; end: number }> = [];
  intervals.forEach((interval) => {
    const previous = merged[merged.length - 1];
    if (previous && interval.start <= previous.end) previous.end = Math.max(previous.end, interval.end);
    else merged.push({ ...interval });
  });
  const intervalMinutes = merged.reduce((total, interval) => total + Math.max(1, Math.round((interval.end - interval.start) / 60000)), 0);
  return fallbackMinutes + intervalMinutes;
}

function allowsSubtasks(task: GoalTask) {
  if (isOfficeWorkText(task.text) || isChessHabitText(task.text)) return true;
  const code = normalizeStrikeCode(task.text);
  if (code && NO_SUBTASK_STRIKE_CODES.includes(code)) return false;
  return task.allowSubtasks === true || Boolean(task.subtasks?.length);
}

function isAutoHabitMiss(activity: GoalActivity) {
  return activity.kind === 'failure' && activity.note?.startsWith(AUTO_HABIT_MISS_NOTE);
}

function buildCounterCycleStart(todayKey: string) {
  const today = new Date(`${todayKey}T00:00:00Z`);
  const monthOffset = today.getUTCDate() < COUNTER_RESET_DAY ? -1 : 0;
  const start = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() + monthOffset, COUNTER_RESET_DAY));
  return toISODate(start);
}

function buildNextCounterReset(todayKey: string) {
  const today = new Date(`${todayKey}T00:00:00Z`);
  const monthOffset = today.getUTCDate() >= COUNTER_RESET_DAY ? 1 : 0;
  const next = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() + monthOffset, COUNTER_RESET_DAY));
  return toISODate(next);
}

function buildCounterResetRemaining(todayKey: string) {
  const today = new Date(`${todayKey}T00:00:00Z`);
  const nextResetKey = buildNextCounterReset(todayKey);
  const nextReset = new Date(`${nextResetKey}T00:00:00Z`);
  const days = Math.max(0, Math.ceil((nextReset.getTime() - today.getTime()) / 86400000));
  return { nextReset: nextResetKey, days };
}

function isAfterCounterReset(dateValue: string) {
  return dateKeyFromValue(dateValue) >= buildCounterCycleStart(toIstDateKey());
}

function buildHabitMissCounts(activities: GoalActivity[], days: Date[]) {
  const keySet = new Set(days.map(toISODate));
  const counts = new Map<string, { label: string; count: number; lastMissedAt: string }>();
  activities.forEach((activity) => {
    if (!isAutoHabitMiss(activity)) return;
    if (!isAfterCounterReset(activity.createdAt)) return;
    if (!keySet.has(dateKeyFromValue(activity.createdAt))) return;
    const code = normalizeStrikeCode(activity.taskText);
    const label = code ? habitLabels[code] || activity.taskText : activity.taskText;
    const current = counts.get(label);
    counts.set(label, {
      label,
      count: (current?.count || 0) + 1,
      lastMissedAt:
        !current || new Date(activity.createdAt).getTime() > new Date(current.lastMissedAt).getTime()
          ? activity.createdAt
          : current.lastMissedAt
    });
  });
  return Array.from(counts.values()).sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
}

function buildHabitCompletionCounts(activities: GoalActivity[], days: Date[]) {
  const keySet = new Set(days.map(toISODate));
  const counts = new Map<string, number>();
  activities.forEach((activity) => {
    if (activity.kind !== 'completion') return;
    if (!isAfterCounterReset(activity.createdAt)) return;
    if (!keySet.has(dateKeyFromValue(activity.createdAt))) return;
    const code = normalizeStrikeCode(activity.taskText);
    if (!code) return;
    const label = habitLabels[code] || activity.taskText;
    counts.set(label, (counts.get(label) || 0) + 1);
  });
  return counts;
}

function buildThreeDayHabitMissWarnings(activities: GoalActivity[], todayKey: string) {
  const missedByCode = new Map<StrikeCode, Set<string>>();
  const completedByCode = new Map<StrikeCode, Set<string>>();

  activities.forEach((activity) => {
    const code = normalizeStrikeCode(activity.taskText);
    if (!code) return;
    const dayKey = dateKeyFromValue(activity.createdAt);
    if (activity.kind === 'completion') {
      if (!completedByCode.has(code)) completedByCode.set(code, new Set<string>());
      completedByCode.get(code)?.add(dayKey);
    }
    if (isAutoHabitMiss(activity)) {
      if (!missedByCode.has(code)) missedByCode.set(code, new Set<string>());
      missedByCode.get(code)?.add(dayKey);
    }
  });

  const warnings = new Set<StrikeCode>();
  Object.keys(habitLabels).forEach((rawCode) => {
    const code = rawCode as StrikeCode;
    const missedDays = missedByCode.get(code);
    if (!missedDays || completedByCode.get(code)?.has(todayKey)) return;

    let streak = 0;
    const cursor = new Date(`${todayKey}T00:00:00`);
    cursor.setDate(cursor.getDate() - 1);
    for (let index = 0; index < 3; index += 1) {
      const dayKey = toISODate(cursor);
      if (completedByCode.get(code)?.has(dayKey)) break;
      if (!missedDays.has(dayKey)) break;
      streak += 1;
      cursor.setDate(cursor.getDate() - 1);
    }
    if (streak >= 3) warnings.add(code);
  });

  return warnings;
}

function buildHabitInsights(activities: GoalActivity[], currentDays: Date[], previousDays: Date[]) {
  const currentMisses = buildHabitMissCounts(activities, currentDays);
  const previousMisses = buildHabitMissCounts(activities, previousDays);
  const completions = buildHabitCompletionCounts(activities, currentDays);
  const currentMissMap = new Map(currentMisses.map((item) => [item.label, item.count]));
  const previousMissMap = new Map(previousMisses.map((item) => [item.label, item.count]));
  const labels = Array.from(
    new Set([...Object.values(habitLabels), ...currentMissMap.keys(), ...previousMissMap.keys(), ...completions.keys()])
  ).sort((a, b) => a.localeCompare(b));

  const trend = labels
    .map((label) => ({
      label,
      current: currentMissMap.get(label) || 0,
      previous: previousMissMap.get(label) || 0
    }))
    .filter((item) => item.current || item.previous)
    .sort((a, b) => b.current - a.current || b.previous - a.previous || a.label.localeCompare(b.label));

  const health = labels
    .map((label) => {
      const done = completions.get(label) || 0;
      const missed = currentMissMap.get(label) || 0;
      const total = done + missed;
      return {
        label,
        done,
        missed,
        score: total ? Math.round((done / total) * 100) : null
      };
    })
    .filter((item) => item.score !== null || item.missed > 0 || item.done > 0)
    .sort((a, b) => (a.score ?? -1) - (b.score ?? -1) || b.missed - a.missed || a.label.localeCompare(b.label));

  const previousTotal = previousMisses.reduce((total, item) => total + item.count, 0);
  const topMissed = previousMisses.slice(0, 3);
  const previousHealth = labels
    .map((label) => ({
      label,
      missed: previousMissMap.get(label) || 0
    }))
    .sort((a, b) => a.missed - b.missed || a.label.localeCompare(b.label));
  const bestHabit = previousHealth.find((item) => item.missed === 0) || previousHealth[0] || null;
  const weakestHabit = [...previousHealth].sort((a, b) => b.missed - a.missed || a.label.localeCompare(b.label))[0] || null;

  return {
    currentMisses,
    trend,
    health,
    summary: {
      total: previousTotal,
      topMissed,
      bestHabit,
      weakestHabit
    }
  };
}

function isRemovedHabitTask(text: string) {
  if (isRemovedDuplicateHabitText(text)) return true;
  const normalized = text.replace(/[^a-z0-9]/gi, '').toUpperCase();
  return REMOVED_HABIT_TASKS.some((task) => task.replace(/[^a-z0-9]/gi, '').toUpperCase() === normalized);
}

const DROPPED_STUDY_TASK_REWRITES: Record<string, { text: string; note?: string }> = {
  'Study DSA / Databricks / Spark': {
    text: 'Chess study: 4 hours (puzzles, games review, openings, endgames)',
    note: 'Replace study slot'
  },
  'Communication practice daily - 7/7': {
    text: 'Book read + communication practice daily - 7/7'
  },
  'Daily communication practice - 30 days': {
    text: 'Book read + communication practice - 30 days'
  }
};

/** Old study-hour goals to delete on load (not rewritten). Chess study 4h stays. */
const DROPPED_STUDY_TASK_REMOVALS = [
  'Study Databricks/Spark - 5 hours total',
  'Study for 4 hours',
  'Study for 1 hour',
  'Study 2 hour',
  'Study',
  "dbt/SQL study 4 hours (today's topic)"
];

function isDroppedStudyRemoval(text: string) {
  const normalized = text.replace(/[^a-z0-9]/gi, '').toUpperCase();
  return DROPPED_STUDY_TASK_REMOVALS.some((task) => task.replace(/[^a-z0-9]/gi, '').toUpperCase() === normalized);
}

function rewriteDroppedStudyTasks(store: GoalsStore): GoalsStore {
  let changed = false;
  const rewriteScope = (tasks: GoalTask[]) => {
    const nextTasks: GoalTask[] = [];
    for (const original of tasks) {
      const task = { ...original, text: chessTaskText(original.text) };
      if (task.text !== original.text) changed = true;
      if (isDroppedStudyRemoval(task.text)) {
        changed = true;
        nextTasks.push({ ...task, text: 'Chess' });
        continue;
      }
      const next = DROPPED_STUDY_TASK_REWRITES[task.text];
      if (!next) {
        nextTasks.push(task);
        continue;
      }
      changed = true;
      nextTasks.push({
        ...task,
        text: next.text,
        note: next.note !== undefined ? next.note : task.note,
        updatedAt: new Date().toISOString()
      });
    }
    return nextTasks;
  };
  const nextStore: GoalsStore = {
    ...store,
    today: rewriteScope(store.today),
    weekly: rewriteScope(store.weekly),
    weekend: rewriteScope(store.weekend),
    monthly: rewriteScope(store.monthly),
    yearly: rewriteScope(store.yearly),
    tomorrow: rewriteScope(store.tomorrow)
  };
  return changed ? nextStore : store;
}

function mergeCloudActivities(cloud: GoalActivity[], local: GoalActivity[]) {
  // Keep recent local activities that the cloud has not stored yet (POST still in flight),
  // otherwise a just-saved failure disappears and its habit gets re-added.
  const cloudIds = new Set(cloud.map((activity) => activity.id));
  const cutoff = Date.now() - 15 * 60000;
  const pending = local.filter((activity) => !cloudIds.has(activity.id) && new Date(activity.createdAt).getTime() >= cutoff);
  return pending.length ? [...pending, ...cloud] : cloud;
}

function ensureHabitTemplates(store: GoalsStore, activities: GoalActivity[] = [], todayKey = toIstDateKey()): GoalsStore {
  store = dedupeHabitStore(rewriteDroppedStudyTasks(store));
  // Communication practice: daily until done for the Monday-Sunday week, then hidden until next Monday.
  const communicationStatus = communicationWeekStatus(
    activities.filter((activity) => activity.scope === 'today'),
    todayKey
  );
  const dayHabitTasks = habitTasksFor(todayKey, communicationStatus.doneEarlierThisWeek);
  const canonicalHabitText = new Map(dayHabitTasks.map((text) => [normalizeStrikeCode(text), text]));
  const failedHabitCodesToday = new Set(
    activities
      .filter((activity) => activity.scope === 'today' && activity.kind === 'failure' && dateKeyFromValue(activity.createdAt) === todayKey)
      .map((activity) => normalizeStrikeCode(activity.taskText))
      .filter((code): code is StrikeCode => Boolean(code))
  );
  let changed = false;
  const seenHabitIndexes = new Map<string, number>();
  const today: GoalTask[] = [];
  store.today.forEach((task) => {
    if (isRemovedHabitTask(task.text)) {
      changed = true;
      return;
    }
    if (isBookSpeakingText(task.text) && !isBookReadingDay(todayKey)) {
      changed = true;
      return;
    }
    if (
      isCommunicationPracticeText(task.text) &&
      (!isCommunicationPracticeActive(todayKey) || (communicationStatus.doneEarlierThisWeek && !(task.done && task.completedAt && dateKeyFromValue(task.completedAt) >= todayKey)))
    ) {
      changed = true;
      return;
    }
    const code = normalizeStrikeCode(task.text);
    if (code && failedHabitCodesToday.has(code)) {
      changed = true;
      return;
    }
    const canonicalText = code ? canonicalHabitText.get(code) : undefined;
    if (!code || !canonicalText) {
      today.push(task);
      return;
    }
    const defaultWeight = defaultHabitWeight(canonicalText);
    const assignedBlock = habitBlock(canonicalText);
    const assignedPriority = habitPriority(canonicalText);
    const normalizedTask =
      task.text === canonicalText &&
      task.weight !== undefined &&
      task.block === assignedBlock &&
      task.priority === assignedPriority
        ? task
        : { ...task, text: canonicalText, block: assignedBlock, priority: assignedPriority, weight: task.weight ?? defaultWeight };
    if (normalizedTask !== task) changed = true;
    const existingIndex = seenHabitIndexes.get(code);
    if (existingIndex === undefined) {
      seenHabitIndexes.set(code, today.length);
      today.push(normalizedTask);
      return;
    }
    changed = true;
    const existing = today[existingIndex];
    if (normalizedTask.done && !existing.done) {
      today[existingIndex] = normalizedTask;
    }
  });
  const existingHabits = new Set(
    today
      .filter((task) => isHabitTask(task.text))
      .map((task) => normalizeStrikeCode(task.text))
  );
  const missingHabits = dayHabitTasks.filter((text) => {
    const code = normalizeStrikeCode(text);
    return code && !existingHabits.has(code) && !failedHabitCodesToday.has(code);
  });
  const nowIso = new Date().toISOString();
  const withMissing = missingHabits.length
    ? [
        ...today,
        ...missingHabits.map((text) => {
          const allowOffice = isOfficeWorkText(text);
          const allowChess = isChessHabitText(text);
          const task = makeTask(text, undefined, habitPriority(text), habitBlock(text), allowOffice || allowChess, defaultHabitWeight(text));
          if (allowChess) return withChessDayState(task, todayKey, nowIso, cryptoSafeId);
          if (!allowOffice) return task;
          return {
            ...task,
            allowSubtasks: true,
            subtasks: unfinishedOfficeSubtasksFrom([...today, ...store.tomorrow], nowIso, cryptoSafeId)
          };
        })
      ]
    : today;
  if (missingHabits.length) changed = true;
  const sortedToday = [...withMissing].sort((a, b) => {
    const aHabit = isHabitTask(a.text);
    const bHabit = isHabitTask(b.text);
    if (aHabit && bHabit) return habitOrderIndex(a.text, dayHabitTasks) - habitOrderIndex(b.text, dayHabitTasks);
    if (aHabit && !bHabit) return -1;
    if (!aHabit && bHabit) return 1;
    return 0;
  });
  const orderChanged = sortedToday.some((task, index) => task.id !== withMissing[index]?.id);
  if (orderChanged) changed = true;
  const officeAdjusted = sortedToday.map((task) => withOfficeWorkDayState(task, todayKey, nowIso));
  const chessAdjusted = officeAdjusted.map((task) => withChessDayState(task, todayKey, nowIso, cryptoSafeId));
  const dayStateChanged = chessAdjusted.some((task, index) => task !== sortedToday[index]);
  if (dayStateChanged) changed = true;
  // Stored Chess tasks planned for tomorrow or other scopes also get the fixed five subtasks.
  const plannedScopes = {} as Partial<GoalsStore>;
  for (const plannedScope of ['weekly', 'weekend', 'monthly', 'yearly', 'tomorrow'] as Scope[]) {
    const tasks = store[plannedScope];
    const adjusted = tasks.map((task) => withChessDayState(task, todayKey, nowIso, cryptoSafeId, { resetDaily: false }));
    if (adjusted.some((task, index) => task !== tasks[index])) {
      changed = true;
      plannedScopes[plannedScope] = adjusted;
    }
  }
  if (!changed) return store;
  return {
    ...store,
    ...plannedScopes,
    today: chessAdjusted
  };
}

function buildDayCounter(todayKey: string) {
  const start = new Date(`${DAY_COUNTER_START_DATE}T00:00:00`);
  const today = new Date(`${todayKey}T00:00:00`);
  const diffDays = Math.floor((today.getTime() - start.getTime()) / 86400000);
  return Math.max(0, diffDays);
}

function formatStartedDate(dateKey: string) {
  const date = new Date(`${dateKey}T00:00:00`);
  return date.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
}

function buildStrikeCounts(activities: GoalActivity[], todayTasks: GoalTask[], todayKey: string) {
  const byDay = new Map<string, Set<string>>();
  const ensureDay = (day: string) => {
    if (!byDay.has(day)) byDay.set(day, new Set<string>());
    return byDay.get(day) as Set<string>;
  };
  const counterCycleStart = buildCounterCycleStart(todayKey);
  const counterResetAt = Math.max(new Date(`${counterCycleStart}T03:00:00+05:30`).getTime(), new Date(COUNTER_FORCE_RESET_AT).getTime());
  const resetAt: Record<StrikeFamily, number> = { O: counterResetAt, L: counterResetAt, M: counterResetAt, B: counterResetAt, PRACTISEB: counterResetAt, MEDITATION: counterResetAt, LANGUAGE: counterResetAt, GYM: counterResetAt, HEALTHYDRINKMORNING: counterResetAt, HEALTHYDRINKEVENING: counterResetAt, SKINCAREMORNING: counterResetAt, SKINCAREEVENING: counterResetAt, ICESKINCARE: counterResetAt, YOUTUBEVIDEO: counterResetAt, CHESSPRACTICE: counterResetAt, CHESSTARGET: counterResetAt, CHESSENDGAME: counterResetAt, CHESSSTUDY: counterResetAt, DBTSQL: counterResetAt, NOMB: counterResetAt, NOSEX: counterResetAt, BOOK: counterResetAt, STUDY2: counterResetAt, STUDY4H: counterResetAt, STUDY1H: counterResetAt, OFFICEWORK2: counterResetAt, SLEEP: counterResetAt, NOJUNK: counterResetAt, NOSUGAR: counterResetAt, MANIFEST: counterResetAt, NOSOCIAL: counterResetAt, NOE: counterResetAt, EYECARE: counterResetAt, SALTGARGLE: counterResetAt, NIGHTBRUSH: counterResetAt, FINANCIALCALCULATION: counterResetAt, COMMUNICATIONPRACTICE: counterResetAt };
  const familyForCode = (code: StrikeCode): StrikeFamily => {
    if (code.startsWith('O')) return 'O';
    if (code.startsWith('L')) return 'L';
    return code as StrikeFamily;
  };

  activities
    .filter((activity) => activity.kind === 'strike-reset')
    .forEach((activity) => {
      const family =
        activity.note === 'O' ||
        activity.note === 'L' ||
        activity.note === 'M' ||
        activity.note === 'B' ||
        activity.note === 'MEDITATION' ||
        activity.note === 'LANGUAGE' ||
        activity.note === 'GYM' ||
        activity.note === 'HEALTHYDRINKMORNING' ||
        activity.note === 'HEALTHYDRINKEVENING' ||
        activity.note === 'SKINCAREMORNING' ||
        activity.note === 'SKINCAREEVENING' ||
        activity.note === 'ICESKINCARE' ||
        activity.note === 'YOUTUBEVIDEO' ||
        activity.note === 'CHESSPRACTICE' ||
        activity.note === 'CHESSTARGET' ||
        activity.note === 'CHESSENDGAME' ||
        activity.note === 'CHESSSTUDY' ||
        activity.note === 'DBTSQL' ||
        activity.note === 'NOMB' ||
        activity.note === 'NOSEX' ||
        activity.note === 'BOOK' ||
        activity.note === 'STUDY2' ||
        activity.note === 'OFFICEWORK2' ||
        activity.note === 'SLEEP' ||
        activity.note === 'NOJUNK' ||
        activity.note === 'MANIFEST' ||
        activity.note === 'NOSOCIAL' ||
        activity.note === 'NOE' ||
        activity.note === 'EYECARE' ||
        activity.note === 'SALTGARGLE' ||
        activity.note === 'NIGHTBRUSH' ||
        activity.note === 'FINANCIALCALCULATION' ||
        activity.note === 'COMMUNICATIONPRACTICE'
          ? activity.note
          : null;
      if (!family) return;
      resetAt[family] = Math.max(resetAt[family], new Date(activity.createdAt).getTime());
    });

  activities
    .filter((activity) => activity.scope === 'today')
    .forEach((activity) => {
      if (dateKeyFromValue(activity.createdAt) < counterCycleStart) return;
      const code = normalizeStrikeCode(activity.taskText);
      if (!code) return;
      const family = familyForCode(code);
      if (new Date(activity.createdAt).getTime() <= resetAt[family]) return;
      const day = dateKeyFromValue(activity.createdAt);
      const codes = ensureDay(day);
      if (activity.kind === 'completion') codes.add(code);
      if (activity.kind === 'undo') codes.delete(code);
    });

  todayTasks.forEach((task) => {
    const code = normalizeStrikeCode(task.text);
    if (!code || !task.done) return;
    const family = familyForCode(code);
    const completedAt = task.completedAt ? new Date(task.completedAt).getTime() : Date.now();
    if (completedAt <= resetAt[family]) return;
    ensureDay(todayKey).add(code);
  });

  const dayResults = Array.from(byDay.entries()).map(([day, codes]) => ({
    day,
    o: codes.has('O') || ['O1', 'O2', 'O3'].every((code) => codes.has(code)),
    l: ['L1', 'L2', 'L3'].every((code) => codes.has(code)),
    m: codes.has('M'),
    b: codes.has('B'),
    meditation: codes.has('MEDITATION'),
    language: codes.has('LANGUAGE'),
    gym: codes.has('GYM'),
    healthyDrinkMorning: codes.has('HEALTHYDRINKMORNING'),
    healthyDrinkEvening: codes.has('HEALTHYDRINKEVENING'),
    skinCareMorning: codes.has('SKINCAREMORNING'),
    skinCareEvening: codes.has('SKINCAREEVENING'),
    book: codes.has('BOOK'),
    study2: codes.has('STUDY2') || (codes.has('STUDY4H') && codes.has('STUDY1H')),
    officeWork2: codes.has('OFFICEWORK2'),
    sleep: codes.has('SLEEP'),
    noJunk: codes.has('NOJUNK'),
    manifest: codes.has('MANIFEST'),
    noSocial: codes.has('NOSOCIAL'),
    noE: codes.has('NOE'),
    eyeCare: codes.has('EYECARE'),
    saltGargle: codes.has('SALTGARGLE'),
    nightBrush: codes.has('NIGHTBRUSH'),
    financialCalculation: codes.has('FINANCIALCALCULATION'),
    communicationPractice: codes.has('COMMUNICATIONPRACTICE')
  }));
  const dayResultMap = new Map(dayResults.map((day) => [day.day, day]));
  const emptyDay = { day: todayKey, o: false, l: false, m: false, b: false, meditation: false, language: false, gym: false, healthyDrinkMorning: false, healthyDrinkEvening: false, skinCareMorning: false, skinCareEvening: false, book: false, study2: false, officeWork2: false, sleep: false, noJunk: false, manifest: false, noSocial: false, noE: false, eyeCare: false, saltGargle: false, nightBrush: false, financialCalculation: false, communicationPractice: false };
  const dayCompleteForFamily = (day: typeof emptyDay, family: StrikeFamily) => {
    if (family === 'O') return day.o;
    if (family === 'L') return day.l;
    if (family === 'M') return day.m;
    if (family === 'B') return day.b;
    if (family === 'MEDITATION') return day.meditation;
    if (family === 'LANGUAGE') return day.language;
    if (family === 'GYM') return day.gym;
    if (family === 'HEALTHYDRINKMORNING') return day.healthyDrinkMorning;
    if (family === 'HEALTHYDRINKEVENING') return day.healthyDrinkEvening;
    if (family === 'SKINCAREMORNING') return day.skinCareMorning;
    if (family === 'SKINCAREEVENING') return day.skinCareEvening;
    if (family === 'BOOK') return day.book;
    if (family === 'STUDY2') return day.study2;
    if (family === 'OFFICEWORK2') return day.officeWork2;
    if (family === 'SLEEP') return day.sleep;
    if (family === 'NOJUNK') return day.noJunk;
    if (family === 'MANIFEST') return day.manifest;
    if (family === 'NOSOCIAL') return day.noSocial;
    if (family === 'NOE') return day.noE;
    if (family === 'EYECARE') return day.eyeCare;
    if (family === 'NIGHTBRUSH') return day.nightBrush;
    if (family === 'FINANCIALCALCULATION') return day.financialCalculation;
    if (family === 'COMMUNICATIONPRACTICE') return day.communicationPractice;
    return day.saltGargle;
  };
  // Communication practice: once per Monday-Sunday week, done on any day of the week.
  const communicationDoneWeeks = new Set(
    dayResults.filter((day) => day.communicationPractice && isCommunicationPracticeActive(day.day)).map((day) => communicationWeekStart(day.day))
  );
  const buildCommunicationWeekStreak = () => {
    let week = communicationWeekStart(todayKey);
    // An unfinished current week does not break the streak earned in earlier weeks.
    if (!communicationDoneWeeks.has(week)) week = shiftReportingDateKey(week, -7);
    let streak = 0;
    while (shiftReportingDateKey(week, 6) >= counterCycleStart && shiftReportingDateKey(week, 6) >= COMMUNICATION_PRACTICE_START_DATE) {
      if (!communicationDoneWeeks.has(week)) break;
      streak += 1;
      week = shiftReportingDateKey(week, -7);
    }
    return streak;
  };
  const buildFamilyStreak = (family: StrikeFamily) => {
    if (family === 'COMMUNICATIONPRACTICE') return buildCommunicationWeekStreak();
    const cursor = new Date(`${todayKey}T00:00:00`);
    const cycleStart = new Date(`${counterCycleStart}T00:00:00`);
    const todayResult = dayResultMap.get(todayKey) || emptyDay;
    if (!dayCompleteForFamily(todayResult, family) && !(family === 'BOOK' && !isBookReadingDay(todayKey))) {
      cursor.setDate(cursor.getDate() - 1);
    }
    let streak = 0;
    while (cursor >= cycleStart) {
      const key = toISODate(cursor);
      if (family === 'BOOK' && !isBookReadingDay(key)) {
        cursor.setDate(cursor.getDate() - 1);
        continue;
      }
      const day = dayResultMap.get(key) || { ...emptyDay, day: key };
      if (!dayCompleteForFamily(day, family)) break;
      streak += 1;
      cursor.setDate(cursor.getDate() - 1);
    }
    return streak;
  };

  return {
    o: dayResults.filter((day) => day.o).length,
    l: dayResults.filter((day) => day.l).length,
    m: dayResults.filter((day) => day.m).length,
    b: dayResults.filter((day) => day.b).length,
    meditation: dayResults.filter((day) => day.meditation).length,
    language: dayResults.filter((day) => day.language).length,
    gym: dayResults.filter((day) => day.gym).length,
    healthyDrinkMorning: dayResults.filter((day) => day.healthyDrinkMorning).length,
    healthyDrinkEvening: dayResults.filter((day) => day.healthyDrinkEvening).length,
    skinCareMorning: dayResults.filter((day) => day.skinCareMorning).length,
    skinCareEvening: dayResults.filter((day) => day.skinCareEvening).length,
    book: dayResults.filter((day) => day.book).length,
    study2: dayResults.filter((day) => day.study2).length,
    officeWork2: dayResults.filter((day) => day.officeWork2).length,
    sleep: dayResults.filter((day) => day.sleep).length,
    noJunk: dayResults.filter((day) => day.noJunk).length,
    manifest: dayResults.filter((day) => day.manifest).length,
    noSocial: dayResults.filter((day) => day.noSocial).length,
    noE: dayResults.filter((day) => day.noE).length,
    eyeCare: dayResults.filter((day) => day.eyeCare).length,
    saltGargle: dayResults.filter((day) => day.saltGargle).length,
    nightBrush: dayResults.filter((day) => day.nightBrush).length,
    financialCalculation: dayResults.filter((day) => day.financialCalculation).length,
    communicationPractice: communicationDoneWeeks.size,
    streaks: {
      O: buildFamilyStreak('O'),
      L: buildFamilyStreak('L'),
      M: buildFamilyStreak('M'),
      B: buildFamilyStreak('B'),
      MEDITATION: buildFamilyStreak('MEDITATION'),
      LANGUAGE: buildFamilyStreak('LANGUAGE'),
      GYM: buildFamilyStreak('GYM'),
      HEALTHYDRINKMORNING: buildFamilyStreak('HEALTHYDRINKMORNING'),
      HEALTHYDRINKEVENING: buildFamilyStreak('HEALTHYDRINKEVENING'),
      SKINCAREMORNING: buildFamilyStreak('SKINCAREMORNING'),
      SKINCAREEVENING: buildFamilyStreak('SKINCAREEVENING'),
      BOOK: buildFamilyStreak('BOOK'),
      STUDY2: buildFamilyStreak('STUDY2'),
      OFFICEWORK2: buildFamilyStreak('OFFICEWORK2'),
      SLEEP: buildFamilyStreak('SLEEP'),
      NOJUNK: buildFamilyStreak('NOJUNK'),
      MANIFEST: buildFamilyStreak('MANIFEST'),
      NOSOCIAL: buildFamilyStreak('NOSOCIAL'),
      NOE: buildFamilyStreak('NOE'),
      EYECARE: buildFamilyStreak('EYECARE'),
      SALTGARGLE: buildFamilyStreak('SALTGARGLE'),
      NIGHTBRUSH: buildFamilyStreak('NIGHTBRUSH'),
      FINANCIALCALCULATION: buildFamilyStreak('FINANCIALCALCULATION'),
      COMMUNICATIONPRACTICE: buildFamilyStreak('COMMUNICATIONPRACTICE')
    },
    counterCycleStart,
    resetAt,
    today: dayResults.find((day) => day.day === todayKey) || emptyDay
  };
}

function buildAnalytics(activities: GoalActivity[], days: Date[], maxFailures = 6): AnalyticsWindow {
  const byPriority = Object.fromEntries(
    (Object.keys(priorities) as Priority[]).map((priority) => [priority, { completions: 0, failures: 0, undos: 0, minutes: 0, daysHit: new Set<string>(), series: Array(days.length).fill(0) }])
  ) as Record<Priority, { completions: number; failures: number; undos: number; minutes: number; daysHit: Set<string>; series: number[] }>;

  const keys = days.map(toISODate);
  const keySet = new Set(keys);
  const recent = activities.filter((activity) => {
    const activityKey = dateKeyFromValue(activity.createdAt);
    return activityKey >= DAY_COUNTER_START_DATE && keySet.has(activityKey) && !isAutoHabitMiss(activity);
  });

  recent.forEach((activity) => {
    if (activity.kind === 'strike-reset') return;
    const bucket = byPriority[activity.priority];
    const key = dateKeyFromValue(activity.createdAt);
    const dayIndex = keys.indexOf(key);
    const signedValue = activity.kind === 'failure' || activity.kind === 'undo' ? -1 : 1;
    if (dayIndex >= 0) bucket.series[dayIndex] += signedValue;
    if (activity.kind === 'completion') {
      bucket.completions += 1;
      bucket.minutes += activity.minutes || 0;
      bucket.daysHit.add(key);
    } else if (activity.kind === 'failure') {
      bucket.failures += 1;
    } else if (activity.kind === 'undo') {
      bucket.undos += 1;
    }
  });

  const scorecard = (Object.keys(priorities) as Priority[]).map((priority) => {
    const data = byPriority[priority];
    return {
      priority,
      score: scoreGoalCategory({
        priority,
        completions: data.completions,
        failures: data.failures,
        undos: data.undos,
        minutes: data.minutes,
        daysHit: data.daysHit.size,
        windowDays: days.length
      }),
      completions: data.completions,
      failures: data.failures,
      undos: data.undos,
      minutes: data.minutes,
      series: data.series
    };
  });

  return {
    scorecard,
    failures: recent
      .filter((activity) => activity.kind === 'failure')
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .slice(0, maxFailures),
    totals: recent.reduce(
      (acc, activity) => {
        if (activity.kind === 'completion') acc.completions += 1;
        if (activity.kind === 'failure') acc.failures += 1;
        if (activity.kind === 'undo') acc.undos += 1;
        if (activity.kind === 'completion') acc.minutes += activity.minutes || 0;
        return acc;
      },
      { completions: 0, failures: 0, undos: 0, minutes: 0 }
    )
  };
}

// Weekly highlight card on the main page. Update each week.
const WEEK_TARGETS = {
  title: "This week's targets (Nov 9-15)",
  items: [
    { label: 'Health', text: '10,000 steps daily, bed by 11 PM nightly, Sunday weigh-in (goal 68 kg)' },
    { label: 'Office', text: 'Finish top-priority Deloitte task daily before chess' },
    { label: 'Mind', text: '30 min reading + communication weekdays (45 weekends), 10 min meditation daily' },
  ],
};

export function SgGoalsApp() {
  const [store, setStore] = useState<GoalsStore>(starterStore);
  const [activityRecords, setActivities] = useState<GoalActivity[]>([]);
  const activities = useMemo(() => applyFocusCorrections(activityRecords, normalizeStrikeCode), [activityRecords]);
  const [weeklyPlan, setWeeklyPlan] = useState<WeeklyPlan>(emptyWeeklyPlan);
  const [yearlyNotes, setYearlyNotes] = useState<YearlyNotes>(emptyYearlyNotes);
  const [expenses, setExpenses] = useState<ExpenseEntry[]>([]);
  const [monthlyExpenseTotals, setMonthlyExpenseTotals] = useState<MonthlyExpenseTotal[]>([]);
  const [expenseBudget, setExpenseBudget] = useState<ExpenseBudget>(() => defaultExpenseBudget());
  const [expensesSynced, setExpensesSynced] = useState(false);
  const [budgetDraft, setBudgetDraft] = useState('');
  const [budgetSaving, setBudgetSaving] = useState(false);
  const [budgetEditMessage, setBudgetEditMessage] = useState('');
  const [expenseDraft, setExpenseDraft] = useState<{ id: string; dateKey: string; amount: string; category: string; note: string; kind: MoneyKind }>({ id: '', dateKey: istCalendarDateKey(), amount: '', category: 'Food', note: '', kind: 'spent' });
  const [expenseSaving, setExpenseSaving] = useState(false);
  const [expenseMessage, setExpenseMessage] = useState('');
  const [ready, setReady] = useState(false);
  const [cloudReady, setCloudReady] = useState(false);
  const [syncState, setSyncState] = useState<'loading' | 'local' | 'saving' | 'saved' | 'error'>('loading');
  const [timerSyncState, setTimerSyncState] = useState<'loading' | 'local' | 'saving' | 'saved' | 'conflict' | 'error'>('loading');
  const [lastSavedAt, setLastSavedAt] = useState('');
  const [targetConflict, setTargetConflict] = useState<TargetState | null>(null);
  const [scope, setScope] = useState<Scope>('today');
  const [recentMode, setRecentMode] = useState<RecentWindowMode>('1h');
  const [editing, setEditing] = useState<GoalTask | null>(null);
  const [timingTask, setTimingTask] = useState<GoalTask | null>(null);
  const [timingScope, setTimingScope] = useState<Scope>('today');
  const [timingStart, setTimingStart] = useState('');
  const [timingEnd, setTimingEnd] = useState('');
  const [timingPreview, setTimingPreview] = useState('-');
  const [failureTask, setFailureTask] = useState<GoalTask | null>(null);
  const [failureScope, setFailureScope] = useState<Scope>('today');
  const [failureReason, setFailureReason] = useState<(typeof FAILURE_REASONS)[number]>('Tired');
  const [failureNote, setFailureNote] = useState('');
  const [mainGoalId, setMainGoalId] = useState('');
  const [targetTaskIds, setTargetTaskIds] = useState<string[]>([]);
  const [targetTaskMinutes, setTargetTaskMinutes] = useState<Record<string, number>>({});
  const [focusMode, setFocusMode] = useState<'timer' | 'stopwatch'>('timer');
  const [stopwatchStartedAt, setStopwatchStartedAt] = useState('');
  const [stopwatchElapsedMs, setStopwatchElapsedMs] = useState(0);
  const [mustTaskStopwatches, setMustTaskStopwatches] = useState<MustTaskStopwatchState>({});
  const [targetEndAt, setTargetEndAt] = useState('');
  const [targetRunning, setTargetRunning] = useState(false);
  const [targetDurationMinutes, setTargetDurationMinutes] = useState(DEFAULT_TARGET_DURATION_MINUTES);
  const [targetDurationDraft, setTargetDurationDraft] = useState(String(DEFAULT_TARGET_DURATION_MINUTES));
  const [targetDurationEditing, setTargetDurationEditing] = useState(false);
  const [focusDailyGoalMinutes, setFocusDailyGoalMinutes] = useState(DEFAULT_TARGET_DURATION_MINUTES);
  const [focusDailyGoalDraft, setFocusDailyGoalDraft] = useState(String(DEFAULT_TARGET_DURATION_MINUTES));
  const [focusDailyGoalEditing, setFocusDailyGoalEditing] = useState(false);
  const [targetFocusLogged, setTargetFocusLogged] = useState(false);
  const [targetRemainingMs, setTargetRemainingMs] = useState(TARGET_DURATION_MS);
  const [targetUpdatedAt, setTargetUpdatedAt] = useState(() => '1970-01-01T00:00:00.000Z');
  const [timerNow, setTimerNow] = useState(0);
  const [reportCopied, setReportCopied] = useState(false);
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [scoreOpen, setScoreOpen] = useState(false);
  const [pushAlarmStatus, setPushAlarmStatus] = useState<'unknown' | 'unsupported' | 'off' | 'saving' | 'on' | 'error'>('unknown');
  const [calendarCursor, setCalendarCursor] = useState(() => new Date());
  useBuildGuard();
  const [currentDateKey, setCurrentDateKey] = useState(() => toIstDateKey());
  const [draft, setDraft] = useState({ text: '', note: '', dueTime: '', priority: 'career' as Priority, block: 'morning' as Block, allowSubtasks: false, weight: '1' });
  const [tomorrowDraft, setTomorrowDraft] = useState({ text: '', note: '', dueTime: '' });
  const [subtaskDrafts, setSubtaskDrafts] = useState<Record<string, string>>({});
  const [editingSubtask, setEditingSubtask] = useState<{ taskId: string; subtaskId: string; text: string } | null>(null);
  const [habitCheckState, setHabitCheckState] = useState<'idle' | 'running' | 'done' | 'error'>('idle');
  const [extraFocusCode, setExtraFocusCode] = useState<keyof MustTaskFocusMinutes | null>(null);
  const [extraMinutesDraft, setExtraMinutesDraft] = useState('');
  const [extraFocusSaving, setExtraFocusSaving] = useState(false);
  const [extraFocusMessage, setExtraFocusMessage] = useState('');
  const extraFocusPendingRef = useRef<GoalActivity | null>(null);
  const extraFocusSavingRef = useRef(false);
  const [focusResetCode, setFocusResetCode] = useState<keyof MustTaskFocusMinutes | null>(null);
  const [focusResetSaving, setFocusResetSaving] = useState(false);
  const [availableMinutes, setAvailableMinutes] = useState(30);
  const [nextAction, setNextAction] = useState<NextActionRecommendation | null>(null);
  const [nextActionState, setNextActionState] = useState<'idle' | 'loading' | 'error'>('idle');
  const [dailyReview, setDailyReview] = useState<StoredDailyReview | null>(null);
  const [wakeLog, setWakeLog] = useState<WakeLog | null>(null);
  const [wakeTimeDraft, setWakeTimeDraft] = useState('07:00');
  const [wakeLogState, setWakeLogState] = useState<'idle' | 'loading' | 'saving' | 'saved' | 'error'>('idle');
  const focusResetPendingRef = useRef<GoalActivity | null>(null);
  const focusResetSavingRef = useRef(false);
  const targetPlanSignatureRef = useRef('');
  const cloudStoreRef = useRef<GoalsStore>(starterStore);
  const storeRevisionRef = useRef<string | null>(null);
  const skipNextCloudSaveRef = useRef(false);

  const requestNextAction = useCallback(async () => {
    setNextActionState('loading');
    try {
      const response = await fetch('/api/goals/next-action', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ availableMinutes })
      });
      const data = (await response.json()) as { recommendation?: NextActionRecommendation; error?: string };
      if (!response.ok || !data.recommendation) throw new Error(data.error || 'Recommendation failed');
      setNextAction(data.recommendation);
      setNextActionState('idle');
    } catch {
      setNextActionState('error');
    }
  }, [availableMinutes]);

  const loadDailyReview = useCallback(async () => {
    try {
      const response = await fetch('/api/goals/daily-review', { cache: 'no-store' });
      if (!response.ok) return;
      const data = (await response.json()) as { review?: StoredDailyReview | null };
      if (data.review) setDailyReview(data.review);
    } catch {
      // The rest of SG Goals remains usable if the stored review cannot load.
    }
  }, []);

  useEffect(() => {
    void loadDailyReview();
  }, [loadDailyReview]);

  const wakeDateKey = istCalendarDateKey(timerNow || Date.now());

  useEffect(() => {
    if (!wakeDateKey) return;
    let cancelled = false;
    setWakeLogState('loading');
    const localKey = `${WAKE_LOG_KEY_PREFIX}${wakeDateKey}`;
    try {
      const local = JSON.parse(window.localStorage.getItem(localKey) || 'null') as WakeLog | null;
      if (local?.dateKey === wakeDateKey) {
        setWakeLog(local);
        setWakeTimeDraft(local.wakeTime);
      }
    } catch {
      // Cloud state below remains the source of truth when local data is invalid.
    }
    void fetch(`/api/goals/wake-time?dateKey=${encodeURIComponent(wakeDateKey)}`, { cache: 'no-store' })
      .then(async (response) => {
        if (!response.ok) throw new Error('Wake time load failed');
        const data = (await response.json()) as { wakeLog?: WakeLog | null };
        if (cancelled) return;
        if (data.wakeLog) {
          setWakeLog(data.wakeLog);
          setWakeTimeDraft(data.wakeLog.wakeTime);
          window.localStorage.setItem(localKey, JSON.stringify(data.wakeLog));
        }
        setWakeLogState('idle');
      })
      .catch(() => {
        if (!cancelled) setWakeLogState('idle');
      });
    return () => { cancelled = true; };
  }, [wakeDateKey]);

  const wakeTimer = useMemo(
    () => (wakeLog ? calculateWakeTimer(wakeLog, timerNow || Date.now()) : null),
    [timerNow, wakeLog]
  );
  const bedtimeTimer = useMemo(
    () => calculateBedtimeRemaining(wakeDateKey, timerNow || Date.now()),
    [timerNow, wakeDateKey]
  );

  const saveWakeTime = useCallback(async () => {
    if (!wakeDateKey || !wakeTimeDraft) return;
    setWakeLogState('saving');
    try {
      const response = await fetch('/api/goals/wake-time', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ dateKey: wakeDateKey, wakeTime: wakeTimeDraft })
      });
      const data = (await response.json()) as { wakeLog?: WakeLog; error?: string };
      if (!response.ok || !data.wakeLog) throw new Error(data.error || 'Wake time save failed');
      setWakeLog(data.wakeLog);
      window.localStorage.setItem(`${WAKE_LOG_KEY_PREFIX}${wakeDateKey}`, JSON.stringify(data.wakeLog));
      setWakeLogState('saved');
    } catch {
      setWakeLogState('error');
    }
  }, [wakeDateKey, wakeTimeDraft]);

  const showGoalNotification = useCallback((title: string, body: string, tag: string) => {
    if (!('Notification' in window) || Notification.permission !== 'granted') return;
    if ('serviceWorker' in navigator) {
      void navigator.serviceWorker.ready
        .then((registration) =>
          registration.showNotification(title, {
            body,
            icon: '/sg-goals-icon.svg',
            badge: '/sg-goals-icon.svg',
            tag
          })
        )
        .catch(() => new Notification(title, { body, icon: '/sg-goals-icon.svg', tag }));
      return;
    }
    new Notification(title, { body, icon: '/sg-goals-icon.svg', tag });
  }, []);

  const markTargetChanged = useCallback(() => {
    setTargetUpdatedAt(new Date().toISOString());
  }, []);

  const applyTargetState = useCallback((targetState: TargetState) => {
    const nextDurationMinutes = normalizeTimerMinutes(targetState.durationMinutes ?? (targetState.durationMs ? targetState.durationMs / 60000 : undefined));
    const nextDurationMs = nextDurationMinutes * 60000;
    const needsDurationUpgrade = targetState.durationMs !== undefined && targetState.durationMs !== nextDurationMs;
    const durationIncrease = Math.max(0, nextDurationMs - (targetState.durationMs || PREVIOUS_TARGET_DURATION_MS));
    const upgradedRemaining = needsDurationUpgrade
      ? Math.min(nextDurationMs, Math.max(0, targetState.remainingMs) + durationIncrease)
      : targetState.remainingMs;
    const upgradedEndAt =
      needsDurationUpgrade && targetState.running && targetState.endAt
        ? new Date(new Date(targetState.endAt).getTime() + durationIncrease).toISOString()
        : targetState.endAt;
    setTargetTaskIds(targetState.taskIds);
    setTargetTaskMinutes(targetState.taskMinutes || {});
    setFocusMode(targetState.mode === 'stopwatch' ? 'stopwatch' : 'timer');
    setStopwatchStartedAt(targetState.stopwatchStartedAt || '');
    setStopwatchElapsedMs(Math.max(0, targetState.stopwatchElapsedMs || 0));
    setMustTaskStopwatches(normalizeMustTaskStopwatches(targetState.mustTaskStopwatches));
    setTargetEndAt(upgradedEndAt);
    setTargetRunning(targetState.running);
    setTargetDurationMinutes(nextDurationMinutes);
    setFocusDailyGoalMinutes(normalizeTimerMinutes(targetState.dailyGoalMinutes));
    setTargetFocusLogged(Boolean(targetState.focusLogged));
    setTargetRemainingMs(Number.isFinite(upgradedRemaining) && upgradedRemaining >= 0 ? Math.min(nextDurationMs, upgradedRemaining) : nextDurationMs);
    setTargetUpdatedAt(needsDurationUpgrade ? new Date().toISOString() : targetState.updatedAt);
  }, []);

  useEffect(() => {
    let cancelled = false;
    const localActivities = loadActivities();
    const localStore = ensureHabitTemplates(loadStore(), localActivities, toIstDateKey());
    const localWeeklyPlan = loadWeeklyPlan();
    const localYearlyNotes = loadYearlyNotes();
    const legacyTargetId = window.localStorage.getItem(MAIN_GOAL_KEY) || '';
    let savedTargetIds: string[] = [];
    try {
      const parsedTargets = JSON.parse(window.localStorage.getItem(TARGET_TASKS_KEY) || '[]') as string[];
      savedTargetIds = Array.isArray(parsedTargets) ? parsedTargets.filter(Boolean) : [];
    } catch {
      savedTargetIds = [];
    }
    let savedTargetMinutes: Record<string, number> = {};
    try {
      const parsedMinutes = JSON.parse(window.localStorage.getItem(TARGET_TASK_MINUTES_KEY) || '{}') as Record<string, number>;
      savedTargetMinutes =
        parsedMinutes && typeof parsedMinutes === 'object'
          ? Object.fromEntries(Object.entries(parsedMinutes).filter(([taskId, minutes]) => taskId && typeof minutes === 'number' && minutes > 0))
          : {};
    } catch {
      savedTargetMinutes = {};
    }
    const savedEndAt = window.localStorage.getItem(TARGET_TIMER_KEY) || '';
    const savedFocusMode = window.localStorage.getItem(TARGET_MODE_KEY) === 'stopwatch' ? 'stopwatch' : 'timer';
    const savedStopwatchStartedAt = window.localStorage.getItem(STOPWATCH_STARTED_KEY) || '';
    const savedStopwatchElapsed = Number(window.localStorage.getItem(STOPWATCH_ELAPSED_KEY));
    const savedRemaining = Number(window.localStorage.getItem(TARGET_REMAINING_KEY));
    const savedTargetDurationMinutes = normalizeTimerMinutes(window.localStorage.getItem(TARGET_DURATION_MINUTES_KEY));
    const savedFocusDailyGoalMinutes = normalizeTimerMinutes(window.localStorage.getItem(FOCUS_DAILY_GOAL_KEY));
    const savedTargetFocusLogged = window.localStorage.getItem(TARGET_FOCUS_LOGGED_KEY) === 'true';
    let savedMustTaskStopwatches: MustTaskStopwatchState = {};
    try {
      savedMustTaskStopwatches = normalizeMustTaskStopwatches(JSON.parse(window.localStorage.getItem(MUST_TASK_STOPWATCHES_KEY) || '{}'));
    } catch {
      savedMustTaskStopwatches = {};
    }
    const savedTargetDurationMs = savedTargetDurationMinutes * 60000;
    const savedTargetUpdatedAt = window.localStorage.getItem(TARGET_UPDATED_KEY) || '1970-01-01T00:00:00.000Z';
    setStore(localStore);
    setActivities(localActivities);
    setWeeklyPlan(localWeeklyPlan);
    setYearlyNotes(localYearlyNotes);
    setMainGoalId(legacyTargetId);
    setTargetTaskIds(savedTargetIds.length ? savedTargetIds : legacyTargetId ? [legacyTargetId] : []);
    setTargetTaskMinutes(savedTargetMinutes);
    setFocusMode(savedFocusMode);
    setStopwatchStartedAt(savedStopwatchStartedAt);
    setStopwatchElapsedMs(Number.isFinite(savedStopwatchElapsed) && savedStopwatchElapsed >= 0 ? savedStopwatchElapsed : 0);
    setTargetEndAt(savedEndAt);
    setTargetDurationMinutes(savedTargetDurationMinutes);
    setFocusDailyGoalMinutes(savedFocusDailyGoalMinutes);
    setTargetFocusLogged(savedTargetFocusLogged);
    setMustTaskStopwatches(savedMustTaskStopwatches);
    setTargetRemainingMs(Number.isFinite(savedRemaining) && savedRemaining >= 0 ? Math.min(savedTargetDurationMs, savedRemaining) : savedTargetDurationMs);
    setTargetRunning(
      window.localStorage.getItem(TARGET_RUNNING_KEY) === 'true' &&
        (savedFocusMode === 'stopwatch' ? Boolean(savedStopwatchStartedAt) : Boolean(savedEndAt))
    );
    setTargetUpdatedAt(savedTargetUpdatedAt);

    async function loadCloudStore() {
      try {
        const response = await fetch('/api/goals', { cache: 'no-store' });
        if (!response.ok) throw new Error('Cloud database is not ready.');
        const data = (await response.json()) as { store?: GoalsStore; targetState?: unknown; weeklyPlan?: unknown; yearlyNotes?: unknown; storeRevision?: string | null; hasCloudData?: boolean };
        if (cancelled) return;
        storeRevisionRef.current = data.storeRevision ?? null;
        if (data.hasCloudData && data.store) {
          const cloudStore = ensureHabitTemplates(data.store, localActivities, toIstDateKey());
          cloudStoreRef.current = cloudStore;
          skipNextCloudSaveRef.current = JSON.stringify(cloudStore) === JSON.stringify(data.store);
          setStore(cloudStore);
          if (isWeeklyPlan(data.weeklyPlan)) {
            setWeeklyPlan({ ...emptyWeeklyPlan, ...data.weeklyPlan });
            window.localStorage.setItem(WEEKLY_PLAN_KEY, JSON.stringify(data.weeklyPlan));
          }
          if (isYearlyNotes(data.yearlyNotes)) {
            const nextYearlyNotes = normalizeYearlyNotes(data.yearlyNotes);
            setYearlyNotes(nextYearlyNotes);
            window.localStorage.setItem(YEARLY_NOTES_KEY, JSON.stringify(nextYearlyNotes));
          }
          if (isTargetState(data.targetState)) {
            const cloudTime = new Date(data.targetState.updatedAt).getTime();
            const localTime = new Date(savedTargetUpdatedAt).getTime();
            const localTaskIds = savedTargetIds.length ? savedTargetIds : legacyTargetId ? [legacyTargetId] : [];
            if (cloudTime >= localTime && (data.targetState.taskIds.length >= localTaskIds.length || localTime > 0)) {
              applyTargetState(data.targetState);
            } else if (localTaskIds.length) {
              setTargetUpdatedAt(new Date().toISOString());
            }
          }
        } else {
          const saveResponse = await fetch('/api/goals', {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              expectedRevision: data.storeRevision ?? null,
              store: localStore,
              targetState: {
                taskIds: savedTargetIds.length ? savedTargetIds : legacyTargetId ? [legacyTargetId] : [],
                taskMinutes: savedTargetMinutes,
                mode: savedFocusMode,
                stopwatchStartedAt: savedStopwatchStartedAt,
                stopwatchElapsedMs: Number.isFinite(savedStopwatchElapsed) && savedStopwatchElapsed >= 0 ? savedStopwatchElapsed : 0,
                endAt: savedEndAt,
                running:
                  window.localStorage.getItem(TARGET_RUNNING_KEY) === 'true' &&
                  (savedFocusMode === 'stopwatch' ? Boolean(savedStopwatchStartedAt) : Boolean(savedEndAt)),
                remainingMs: Number.isFinite(savedRemaining) && savedRemaining >= 0 ? Math.min(savedTargetDurationMs, savedRemaining) : savedTargetDurationMs,
                durationMs: savedTargetDurationMs,
                durationMinutes: savedTargetDurationMinutes,
                dailyGoalMinutes: savedFocusDailyGoalMinutes,
                focusLogged: savedTargetFocusLogged,
                mustTaskStopwatches: savedMustTaskStopwatches,
                updatedAt: savedTargetUpdatedAt
              },
              weeklyPlan: localWeeklyPlan,
              yearlyNotes: localYearlyNotes
            })
          });
          if (!saveResponse.ok) throw new Error('Initial cloud save failed.');
          const saved = (await saveResponse.json()) as { storeRevision?: string };
          storeRevisionRef.current = saved.storeRevision ?? null;
          cloudStoreRef.current = localStore;
        }
        setCloudReady(true);
        setSyncState('saved');
        setTimerSyncState('saved');
        setLastSavedAt(new Date().toISOString());
      } catch {
        if (!cancelled) {
          setCloudReady(false);
          setSyncState('local');
          setTimerSyncState('local');
        }
      } finally {
        if (!cancelled) setReady(true);
      }
    }

    async function loadCloudActivities() {
      try {
        const response = await fetch('/api/goals/activities', { cache: 'no-store' });
        if (!response.ok) throw new Error('Cloud activity database is not ready.');
        const data = (await response.json()) as { activities?: GoalActivity[] };
        if (cancelled) return;
        if (Array.isArray(data.activities) && data.activities.length) {
          setActivities(data.activities);
          window.localStorage.setItem(ACTIVITY_KEY, JSON.stringify(data.activities));
        } else if (localActivities.length) {
          await Promise.all(
            localActivities.map((activity) =>
              fetch('/api/goals/activities', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ activity })
              })
            )
          );
        }
      } catch {
        if (!cancelled) {
          // keep local fallback
        }
      }
    }

    loadCloudStore();
    loadCloudActivities();
    return () => {
      cancelled = true;
    };
  }, [applyTargetState]);

  useEffect(() => {
    if ('serviceWorker' in navigator) {
      const hadController = Boolean(navigator.serviceWorker.controller);
      let refreshing = false;
      const handleControllerChange = () => {
        if (!hadController || refreshing) return;
        refreshing = true;
        window.location.reload();
      };
      navigator.serviceWorker.addEventListener('controllerchange', handleControllerChange);
      navigator.serviceWorker
        .register('/sw.js', { updateViaCache: 'none' })
        .then(async (registration) => {
          await registration.update();
          if (!('PushManager' in window) || !('Notification' in window)) {
            setPushAlarmStatus('unsupported');
            return;
          }
          const existing = await registration.pushManager.getSubscription();
          setPushAlarmStatus(existing ? 'on' : 'off');
        })
        .catch(() => {
          setPushAlarmStatus('unsupported');
        });
      return () => navigator.serviceWorker.removeEventListener('controllerchange', handleControllerChange);
    } else {
      setPushAlarmStatus('unsupported');
    }
    return undefined;
  }, []);

  useEffect(() => {
    const interval = window.setInterval(() => {
      setCurrentDateKey(toIstDateKey());
    }, 1000);
    return () => window.clearInterval(interval);
  }, []);

  useEffect(() => {
    if (ready) window.localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
  }, [ready, store]);

  useEffect(() => {
    if (ready) window.localStorage.setItem(ACTIVITY_KEY, JSON.stringify(activityRecords));
  }, [activityRecords, ready]);

  useEffect(() => {
    if (ready) window.localStorage.setItem(WEEKLY_PLAN_KEY, JSON.stringify(weeklyPlan));
  }, [ready, weeklyPlan]);

  useEffect(() => {
    if (ready) window.localStorage.setItem(YEARLY_NOTES_KEY, JSON.stringify(yearlyNotes));
  }, [ready, yearlyNotes]);

  useEffect(() => {
    if (!ready) return;
    const cached = window.localStorage.getItem(EXPENSES_KEY);
    if (cached) {
      try {
        const parsed: unknown = JSON.parse(cached);
        if (Array.isArray(parsed)) setExpenses(normalizeMoneyEntries(parsed)); // old caches have no kind: spending
      } catch {
        // Ignore damaged browser cache; the cloud response below replaces it.
      }
    }
    const cachedBudget = window.localStorage.getItem(EXPENSE_BUDGET_KEY);
    if (cachedBudget) setExpenseBudget(parseExpenseBudgetNote(cachedBudget));
    const cachedTotals = window.localStorage.getItem(EXPENSE_MONTH_TOTALS_KEY);
    if (cachedTotals) {
      try {
        const parsed = JSON.parse(cachedTotals) as MonthlyExpenseTotal[];
        if (Array.isArray(parsed)) setMonthlyExpenseTotals(sortMonthlyTotals(parsed));
      } catch {
        // Ignore damaged browser cache.
      }
    }
    void fetch('/api/goals/expenses', { cache: 'no-store' })
      .then(async (response) => {
        if (!response.ok) throw new Error('Could not load spending entries.');
        const data = (await response.json()) as { expenses?: ExpenseEntry[]; monthlyTotals?: MonthlyExpenseTotal[]; budget?: ExpenseBudget };
        if (Array.isArray(data.expenses)) setExpenses(normalizeMoneyEntries(data.expenses));
        if (Array.isArray(data.monthlyTotals)) setMonthlyExpenseTotals(sortMonthlyTotals(data.monthlyTotals));
        if (data.budget) setExpenseBudget(parseExpenseBudgetNote(JSON.stringify(data.budget)));
        setExpensesSynced(true);
      })
      .catch(() => setExpenseMessage('Cloud spending history is temporarily unavailable.'));
  }, [ready]);

  useEffect(() => {
    if (!ready) return;
    // Keep only this spending cycle's entries in the browser cache; older cycles live on as totals.
    window.localStorage.setItem(EXPENSES_KEY, JSON.stringify(expenses.filter((expense) => isSameExpenseCycle(expense.dateKey, wakeDateKey))));
  }, [expenses, ready, wakeDateKey]);

  useEffect(() => {
    if (ready) window.localStorage.setItem(EXPENSE_BUDGET_KEY, JSON.stringify(expenseBudget));
  }, [expenseBudget, ready]);

  useEffect(() => {
    if (ready) window.localStorage.setItem(EXPENSE_MONTH_TOTALS_KEY, JSON.stringify(monthlyExpenseTotals));
  }, [monthlyExpenseTotals, ready]);

  useEffect(() => {
    if (ready) window.localStorage.setItem(MAIN_GOAL_KEY, mainGoalId);
  }, [mainGoalId, ready]);

  useEffect(() => {
    if (!ready) return;
    window.localStorage.setItem(TARGET_TASKS_KEY, JSON.stringify(targetTaskIds));
    setMainGoalId(targetTaskIds[0] || '');
  }, [ready, targetTaskIds]);

  useEffect(() => {
    if (!ready) return;
    window.localStorage.setItem(TARGET_TASK_MINUTES_KEY, JSON.stringify(targetTaskMinutes));
  }, [ready, targetTaskMinutes]);

  useEffect(() => {
    if (!ready) return;
    if (targetEndAt) window.localStorage.setItem(TARGET_TIMER_KEY, targetEndAt);
    else window.localStorage.removeItem(TARGET_TIMER_KEY);
    window.localStorage.setItem(TARGET_MODE_KEY, focusMode);
    if (stopwatchStartedAt) window.localStorage.setItem(STOPWATCH_STARTED_KEY, stopwatchStartedAt);
    else window.localStorage.removeItem(STOPWATCH_STARTED_KEY);
    window.localStorage.setItem(STOPWATCH_ELAPSED_KEY, String(Math.max(0, Math.round(stopwatchElapsedMs))));
    window.localStorage.setItem(TARGET_REMAINING_KEY, String(Math.max(0, Math.round(targetRemainingMs))));
    window.localStorage.setItem(TARGET_RUNNING_KEY, targetRunning ? 'true' : 'false');
    window.localStorage.setItem(TARGET_DURATION_MINUTES_KEY, String(targetDurationMinutes));
    window.localStorage.setItem(FOCUS_DAILY_GOAL_KEY, String(focusDailyGoalMinutes));
    window.localStorage.setItem(TARGET_FOCUS_LOGGED_KEY, targetFocusLogged ? 'true' : 'false');
    window.localStorage.setItem(TARGET_UPDATED_KEY, targetUpdatedAt);
  }, [focusDailyGoalMinutes, focusMode, ready, stopwatchElapsedMs, stopwatchStartedAt, targetDurationMinutes, targetEndAt, targetFocusLogged, targetRemainingMs, targetRunning, targetUpdatedAt]);

  useEffect(() => {
    if (ready) window.localStorage.setItem(MUST_TASK_STOPWATCHES_KEY, JSON.stringify(mustTaskStopwatches));
  }, [mustTaskStopwatches, ready]);

  useEffect(() => {
    if (!targetDurationEditing) setTargetDurationDraft(String(targetDurationMinutes));
  }, [targetDurationEditing, targetDurationMinutes]);

  useEffect(() => {
    if (!focusDailyGoalEditing) setFocusDailyGoalDraft(String(focusDailyGoalMinutes));
  }, [focusDailyGoalEditing, focusDailyGoalMinutes]);

  useEffect(() => {
    if (editing) return;
    if (scope !== 'today') return;
    const text = draft.text.trim();
    if (!text) return;
    if (!isHabitTask(text)) return;
    const defaultWeight = String(defaultHabitWeight(text));
    setDraft((current) => (current.weight === defaultWeight ? current : { ...current, weight: defaultWeight }));
  }, [draft.block, draft.text, editing, scope]);

  useEffect(() => {
    setTimerNow(Date.now());
    const interval = window.setInterval(() => {
      setTimerNow(Date.now());
    }, 1000);
    return () => window.clearInterval(interval);
  }, []);

  useEffect(() => {
    if (!ready) return;
    setStore((current) => {
      const nextToday = current.today.filter((task) => shouldKeepTodayTask(task, currentDateKey));
      if (nextToday.length === current.today.length) return current;
      return { ...current, today: nextToday };
    });
  }, [currentDateKey, ready]);

  useEffect(() => {
    if (!ready) return;
    setStore((current) => ensureHabitTemplates(current, activities, currentDateKey));
  }, [activities, currentDateKey, ready]);

  useEffect(() => {
    if (!ready || !targetTaskIds.length) return;
    const validIds = targetTaskIds.filter((taskId) => store.today.some((task) => task.id === taskId && !task.done));
    if (validIds.length !== targetTaskIds.length) {
      setTargetTaskIds(validIds);
      setTargetTaskMinutes((current) => Object.fromEntries(Object.entries(current).filter(([taskId]) => validIds.includes(taskId))));
      markTargetChanged();
    }
    if (!validIds.length) {
      setTargetEndAt('');
      setTargetRunning(false);
      setStopwatchStartedAt('');
      setStopwatchElapsedMs(0);
      setTargetFocusLogged(false);
      setTargetRemainingMs(targetDurationMinutes * 60000);
      markTargetChanged();
    }
  }, [markTargetChanged, ready, store.today, targetDurationMinutes, targetTaskIds]);

  useEffect(() => {
    if (!ready || !cloudReady) return;
    if (skipNextCloudSaveRef.current) {
      skipNextCloudSaveRef.current = false;
      setSyncState('saved');
      return;
    }
    setSyncState('saving');
    setTimerSyncState('saving');
    const timeout = window.setTimeout(async () => {
      try {
        const response = await fetch('/api/goals', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            expectedRevision: storeRevisionRef.current,
            store,
            targetState: {
              taskIds: targetTaskIds,
              taskMinutes: targetTaskMinutes,
              mode: focusMode,
              stopwatchStartedAt,
              stopwatchElapsedMs,
              endAt: targetEndAt,
              running: targetRunning,
              remainingMs: targetRunning && targetEndAt ? Math.max(0, new Date(targetEndAt).getTime() - Date.now()) : targetRemainingMs,
              durationMs: targetDurationMinutes * 60000,
              durationMinutes: targetDurationMinutes,
              dailyGoalMinutes: focusDailyGoalMinutes,
              focusLogged: targetFocusLogged,
              mustTaskStopwatches,
              updatedAt: targetUpdatedAt
            },
            weeklyPlan,
            yearlyNotes
          })
        });
        if (response.status === 409) {
          const refresh = await fetch('/api/goals', { cache: 'no-store' });
          if (!refresh.ok) throw new Error('Conflict refresh failed.');
          const cloud = (await refresh.json()) as { store?: GoalsStore; weeklyPlan?: unknown; yearlyNotes?: unknown; storeRevision?: string | null };
          if (!cloud.store) throw new Error('Conflict refresh returned no store.');
          const remoteStore = ensureHabitTemplates(cloud.store, activityRecords, currentDateKey);
          const mergedStore = ensureHabitTemplates(mergeGoalStores(cloudStoreRef.current, store, remoteStore) as GoalsStore, activityRecords, currentDateKey);
          const needsRetry = JSON.stringify(mergedStore) !== JSON.stringify(remoteStore);
          cloudStoreRef.current = remoteStore;
          storeRevisionRef.current = cloud.storeRevision ?? null;
          skipNextCloudSaveRef.current = !needsRetry;
          setStore(mergedStore);
          if (isWeeklyPlan(cloud.weeklyPlan)) setWeeklyPlan(newerUpdatedValue(weeklyPlan, { ...emptyWeeklyPlan, ...cloud.weeklyPlan }));
          if (isYearlyNotes(cloud.yearlyNotes)) setYearlyNotes(newerUpdatedValue(yearlyNotes, normalizeYearlyNotes(cloud.yearlyNotes)));
          setSyncState(needsRetry ? 'saving' : 'saved');
          setTimerSyncState('saved');
          return;
        }
        if (!response.ok) throw new Error('Save failed.');
        const saved = (await response.json()) as { storeRevision?: string };
        storeRevisionRef.current = saved.storeRevision ?? storeRevisionRef.current;
        cloudStoreRef.current = store;
        setSyncState('saved');
        setTimerSyncState('saved');
        setLastSavedAt(new Date().toISOString());
      } catch {
        setSyncState('error');
        setTimerSyncState('error');
      }
    }, SAVE_DEBOUNCE_MS);
    return () => window.clearTimeout(timeout);
  }, [activityRecords, cloudReady, currentDateKey, focusDailyGoalMinutes, focusMode, mustTaskStopwatches, ready, stopwatchElapsedMs, stopwatchStartedAt, store, targetDurationMinutes, targetEndAt, targetFocusLogged, targetRemainingMs, targetRunning, targetTaskIds, targetTaskMinutes, targetUpdatedAt, weeklyPlan, yearlyNotes]);

  useEffect(() => {
    if (!ready || !cloudReady) return;
    const todayIst = toIstDateKey();
    if (istHour() < 3) return;
    if (window.localStorage.getItem(HABIT_MISS_ROLLOVER_KEY) === todayIst) return;
    window.localStorage.setItem(HABIT_MISS_ROLLOVER_KEY, todayIst);
    void fetch('/api/goals/rollover', { method: 'POST' })
      .then((response) => (response.ok ? fetch('/api/goals/activities', { cache: 'no-store' }) : null))
      .then(async (response) => {
        if (!response) return;
        const data = (await response.json()) as { activities?: GoalActivity[] };
        if (Array.isArray(data.activities)) {
          setActivities((current) => {
            const merged = mergeCloudActivities(data.activities as GoalActivity[], current);
            window.localStorage.setItem(ACTIVITY_KEY, JSON.stringify(merged));
            return merged;
          });
        }
        void loadDailyReview();
      })
      .catch(() => {
        window.localStorage.removeItem(HABIT_MISS_ROLLOVER_KEY);
      });
  }, [cloudReady, ready, currentDateKey, loadDailyReview]);

  useEffect(() => {
    if (!ready || !cloudReady) return;
    const refreshCloudState = async () => {
      let latestActivities = activityRecords;
      try {
        const [response, activitiesResponse] = await Promise.all([
          fetch('/api/goals', { cache: 'no-store' }),
          fetch('/api/goals/activities', { cache: 'no-store' })
        ]);
        if (activitiesResponse.ok) {
          const activityData = (await activitiesResponse.json()) as { activities?: GoalActivity[] };
          if (Array.isArray(activityData.activities)) {
            const cloudActivities = mergeCloudActivities(activityData.activities, activityRecords);
            latestActivities = cloudActivities;
            setActivities((current) => {
              const merged = mergeCloudActivities(activityData.activities as GoalActivity[], current);
              if (JSON.stringify(current) === JSON.stringify(merged)) return current;
              window.localStorage.setItem(ACTIVITY_KEY, JSON.stringify(merged));
              return merged;
            });
          }
        }
        if (!response.ok) return;
        const data = (await response.json()) as {
          store?: GoalsStore;
          storeRevision?: string | null;
          targetState?: unknown;
          weeklyPlan?: unknown;
          yearlyNotes?: unknown;
        };
        if (data.store && (data.storeRevision ?? null) !== storeRevisionRef.current) {
          const remoteStore = ensureHabitTemplates(data.store, latestActivities, currentDateKey);
          const mergedStore = ensureHabitTemplates(mergeGoalStores(cloudStoreRef.current, store, remoteStore) as GoalsStore, latestActivities, currentDateKey);
          const needsSave = JSON.stringify(mergedStore) !== JSON.stringify(remoteStore);
          cloudStoreRef.current = remoteStore;
          storeRevisionRef.current = data.storeRevision ?? null;
          skipNextCloudSaveRef.current = !needsSave;
          setStore(mergedStore);
          if (isWeeklyPlan(data.weeklyPlan)) setWeeklyPlan(newerUpdatedValue(weeklyPlan, { ...emptyWeeklyPlan, ...data.weeklyPlan }));
          if (isYearlyNotes(data.yearlyNotes)) setYearlyNotes(newerUpdatedValue(yearlyNotes, normalizeYearlyNotes(data.yearlyNotes)));
          setSyncState(needsSave ? 'saving' : 'saved');
          setLastSavedAt(new Date().toISOString());
        }
        if (!isTargetState(data.targetState)) return;
        if (new Date(data.targetState.updatedAt).getTime() > new Date(targetUpdatedAt).getTime()) {
          const cloudIds = data.targetState.taskIds.join('|');
          const localIds = targetTaskIds.join('|');
          const cloudMinutes = targetMinutesSignature(data.targetState.taskMinutes);
          const localMinutes = targetMinutesSignature(targetTaskMinutes);
          const cloudDurationMinutes = normalizeTimerMinutes(data.targetState.durationMinutes ?? (data.targetState.durationMs ? data.targetState.durationMs / 60000 : undefined));
          const cloudDailyGoalMinutes = normalizeTimerMinutes(data.targetState.dailyGoalMinutes);
          const cloudMode = data.targetState.mode === 'stopwatch' ? 'stopwatch' : 'timer';
          const cloudStopwatchElapsed = Math.round(Math.max(0, data.targetState.stopwatchElapsedMs || 0) / 1000);
          const localStopwatchElapsed = Math.round(Math.max(0, stopwatchElapsedMs) / 1000);
          const cloudMustTaskStopwatches = mustTaskStopwatchesSignature(data.targetState.mustTaskStopwatches);
          const localMustTaskStopwatches = mustTaskStopwatchesSignature(mustTaskStopwatches);
          const cloudRemaining = Math.round(data.targetState.remainingMs / 1000);
          const localRemainingMs = targetRunning && targetEndAt ? Math.max(0, new Date(targetEndAt).getTime() - Date.now()) : targetRemainingMs;
          const localRemaining = Math.round(localRemainingMs / 1000);
          if (
            cloudIds !== localIds ||
            cloudMinutes !== localMinutes ||
            cloudDurationMinutes !== targetDurationMinutes ||
            cloudDailyGoalMinutes !== focusDailyGoalMinutes ||
            cloudMode !== focusMode ||
            cloudStopwatchElapsed !== localStopwatchElapsed ||
            cloudMustTaskStopwatches !== localMustTaskStopwatches ||
            (data.targetState.stopwatchStartedAt || '') !== stopwatchStartedAt ||
            Boolean(data.targetState.focusLogged) !== targetFocusLogged ||
            data.targetState.running !== targetRunning ||
            Math.abs(cloudRemaining - localRemaining) > 5
          ) {
            setTargetConflict(data.targetState);
            setTimerSyncState('conflict');
          } else {
            applyTargetState(data.targetState);
            setTimerSyncState('saved');
          }
        }
      } catch {
        // Keep the local timer running when background refresh is unavailable.
      }
    };
    const refreshWhenVisible = () => {
      if (document.visibilityState === 'visible') void refreshCloudState();
    };
    const interval = window.setInterval(() => void refreshCloudState(), 10000);
    window.addEventListener('focus', refreshWhenVisible);
    document.addEventListener('visibilitychange', refreshWhenVisible);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener('focus', refreshWhenVisible);
      document.removeEventListener('visibilitychange', refreshWhenVisible);
    };
  }, [activityRecords, applyTargetState, cloudReady, currentDateKey, focusDailyGoalMinutes, focusMode, mustTaskStopwatches, ready, stopwatchElapsedMs, stopwatchStartedAt, store, targetDurationMinutes, targetEndAt, targetFocusLogged, targetRemainingMs, targetRunning, targetTaskIds, targetTaskMinutes, targetUpdatedAt, weeklyPlan, yearlyNotes]);

  const activeTasks = store[scope];
  const completion = useMemo(() => buildScopeCompletion(activeTasks), [activeTasks]);
  const sectionCompletion = useMemo(
    () => ({
      weekly: buildScopeCompletion(store.weekly),
      monthly: buildScopeCompletion(store.monthly),
      yearly: buildScopeCompletion(store.yearly)
    }),
    [store.monthly, store.weekly, store.yearly]
  );
  const yearlyPointsTracker = useMemo(
    () =>
      ([
        ['Today', 'today'],
        ['Weekly', 'weekly'],
        ['Weekend', 'weekend'],
        ['Monthly', 'monthly'],
        ['Yearly', 'yearly']
      ] as Array<[string, Scope]>).map(([label, itemScope]) => ({
        label,
        scope: itemScope,
        completion: buildScopeCompletion(store[itemScope]),
        completedTasks: store[itemScope].filter((task) => task.done)
      })),
    [store]
  );

  const trendWindow = useMemo(() => {
    const days: Date[] = [];
    for (let i = 6; i >= 0; i -= 1) {
      const d = new Date(`${currentDateKey}T00:00:00Z`);
      d.setDate(d.getDate() - i);
      days.push(d);
    }
    return days;
  }, [currentDateKey]);

  const monthWindow = useMemo(() => {
    const today = new Date(`${currentDateKey}T00:00:00Z`);
    const cycleStart = new Date(`${buildCounterCycleStart(currentDateKey)}T00:00:00Z`);
    const days: Date[] = [];
    const cursor = new Date(cycleStart);
    while (cursor <= today) {
      days.push(new Date(cursor));
      cursor.setDate(cursor.getDate() + 1);
    }
    return days;
  }, [currentDateKey]);

  const weeklyHabitMissWindow = useMemo(() => buildWeeklyHabitMissWindow(new Date(timerNow)), [timerNow]);
  const previousWeeklyHabitMissWindow = useMemo(() => buildPreviousWeeklyHabitMissWindow(new Date(timerNow)), [timerNow]);

  const analytics = useMemo(() => buildAnalytics(activities, trendWindow), [activities, trendWindow]);
  const weeklyHabitInsights = useMemo(() => buildHabitInsights(activities, weeklyHabitMissWindow, previousWeeklyHabitMissWindow), [activities, previousWeeklyHabitMissWindow, weeklyHabitMissWindow]);

  const overallScore = useMemo(() => {
    if (!analytics.scorecard.length) return 0;
    return Math.round(analytics.scorecard.reduce((sum, item) => sum + item.score, 0) / analytics.scorecard.length);
  }, [analytics.scorecard]);

  const todayKey = currentDateKey;
  const threeDayHabitMissWarnings = useMemo(() => buildThreeDayHabitMissWarnings(activities, todayKey), [activities, todayKey]);
  const yesterdayKey = useMemo(() => {
    const date = new Date(`${currentDateKey}T00:00:00Z`);
    date.setDate(date.getDate() - 1);
    return toISODate(date);
  }, [currentDateKey]);

  const todayFocus = useMemo(() => {
    const todayActivities = activities.filter((activity) => activity.scope === 'today' && dateKeyFromValue(activity.createdAt) === todayKey && !isAutoHabitMiss(activity));
    const misses = todayActivities.filter((activity) => activity.kind === 'failure');
    const failedPoints = misses.reduce((total, activity) => total + activityPoints(activity), 0);
    const minutes = todayActivities.reduce((total, activity) => (activity.kind === 'completion' ? total + (activity.minutes || 0) : total), 0);
    const focusMinutes = completedFocusMinutes(todayActivities);
    return { misses, minutes, focusMinutes, failedPoints };
  }, [activities, todayKey]);

  const monthlyPointHistory = useMemo(() => buildPointHistory(activities, monthWindow), [activities, monthWindow]);
  const currentMonthExpenses = useMemo(
    () => expenses.filter((expense) => isSameExpenseCycle(expense.dateKey, wakeDateKey)).sort((a, b) => b.dateKey.localeCompare(a.dateKey) || b.updatedAt.localeCompare(a.updatedAt)),
    [expenses, wakeDateKey]
  );
  // Spending "month" = cycle from the 30th (IST) to the 29th; see lib/goals/expense-cycle.ts.
  const expenseCycleStart = useMemo(() => expenseCycleKey(wakeDateKey), [wakeDateKey]);
  const expenseCycleName = useMemo(() => expenseCycleLabel(expenseCycleStart), [expenseCycleStart]);
  // currentMonthExpenses holds both spending and income ("Received") for this cycle.
  const currentMonthMoney = useMemo(() => summarizeMoney(currentMonthExpenses), [currentMonthExpenses]);
  const currentMonthSalary = useMemo(() => latestSalary(currentMonthExpenses), [currentMonthExpenses]);
  // Spending only: drives the header total, daily graph and the budget % / alerts.
  const currentMonthExpenseTotal = currentMonthMoney.spentPaise;
  const dailyExpenseTotals = useMemo(() => buildDailyExpenseTotals(currentMonthExpenses, wakeDateKey), [currentMonthExpenses, wakeDateKey]);
  // Recomputed every 30s from data already in memory (activities are refreshed by the existing cloud polling).
  const recentTick = Math.floor((timerNow || 0) / 30000);
  const recentSummary = useMemo(() => {
    const nowMs = recentTick ? recentTick * 30000 : Date.now();
    const dayKey = istFocusDateKey(nowMs);
    const group = (taskText: string) => {
      const code = normalizeStrikeCode(taskText);
      return code ? { key: code, label: habitLabelForDay(code, dayKey) } : { key: taskText.trim().toLowerCase(), label: taskText.trim() };
    };
    const subtasks = (['today', 'weekly', 'weekend', 'monthly', 'yearly', 'tomorrow'] as Scope[]).flatMap((itemScope) =>
      store[itemScope].flatMap((task) =>
        (task.subtasks || []).map((subtask) => ({ taskText: task.text, scope: itemScope, text: subtask.text, done: subtask.done, completedAt: subtask.completedAt, updatedAt: subtask.updatedAt }))
      )
    );
    const running = (Object.entries(mustTaskStopwatches) as Array<[keyof MustTaskFocusMinutes, MustTaskStopwatch | undefined]>)
      .filter(([, stopwatch]) => stopwatch?.running && stopwatch.startedAt)
      .map(([code, stopwatch]) => ({ taskText: habitLabelForDay(code, dayKey), startedAt: stopwatch!.startedAt }));
    return buildRecentSummary({
      mode: recentMode,
      nowMs,
      activities: activityRecords,
      subtasks,
      expenses,
      wakeLog: wakeLog ? { wakeTime: wakeLog.wakeTime, loggedAt: wakeLog.loggedAt } : null,
      running,
      group
    });
  }, [activityRecords, expenses, mustTaskStopwatches, recentMode, recentTick, store, wakeLog]);

  const monthlyBudgetStatus = useMemo(
    () => budgetStatus(currentMonthExpenseTotal, expenseBudget.limitPaise, expenseBudget.warningPercent),
    [currentMonthExpenseTotal, expenseBudget.limitPaise, expenseBudget.warningPercent]
  );
  const budgetTone =
    monthlyBudgetStatus.level === 'over'
      ? { text: 'text-[#ff6b6b]', border: 'border-[#ff6b6b60]', bg: 'bg-[#ff6b6b15]', bar: 'bg-[#ff6b6b]' }
      : monthlyBudgetStatus.level === 'warning'
        ? { text: 'text-[#ffb547]', border: 'border-[#ffb54760]', bg: 'bg-[#ffb54715]', bar: 'bg-[#ffb547]' }
        : { text: 'text-[#00d97e]', border: 'border-[#00d97e40]', bg: 'bg-[#00d97e15]', bar: 'bg-[#00d97e]' };

  // One browser notification per threshold per month (80%, then 100%), only when permission was
  // already granted. Dedup is kept on the server (shared across devices) and in this browser.
  useEffect(() => {
    if (!ready || !expensesSynced) return;
    if (!('Notification' in window) || Notification.permission !== 'granted') return;
    const monthKey = expenseCycleKey(wakeDateKey); // one 80% and one 100% alert per spending cycle
    let localAlerts: Record<string, BudgetAlertLevel> = {};
    try {
      localAlerts = parseExpenseBudgetNote(JSON.stringify({ notified: JSON.parse(window.localStorage.getItem(BUDGET_ALERTS_KEY) || '{}') })).notified;
    } catch {
      localAlerts = {};
    }
    const known = localAlerts[monthKey] ? markBudgetNotified(expenseBudget.notified, monthKey, localAlerts[monthKey]) : expenseBudget.notified;
    const level = budgetNotificationToSend(monthlyBudgetStatus, monthKey, known);
    if (!level) return;
    const text = budgetNotificationText(level, monthlyBudgetStatus);
    showGoalNotification(text.title, text.body, `sg-goals-budget-${monthKey}-${level}`);
    window.localStorage.setItem(BUDGET_ALERTS_KEY, JSON.stringify(markBudgetNotified(localAlerts, monthKey, level)));
    setExpenseBudget((current) => ({ ...current, notified: markBudgetNotified(current.notified, monthKey, level) }));
    void fetch('/api/goals/expenses/budget', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ notified: { monthKey, level } })
    }).catch(() => undefined);
  }, [expenseBudget.notified, expensesSynced, monthlyBudgetStatus, ready, showGoalNotification, wakeDateKey]);
  const selectedDateExpenseTotal = useMemo(
    () => currentMonthExpenses.filter((expense) => isSpent(expense) && expense.dateKey === expenseDraft.dateKey).reduce((total, expense) => total + expense.amountPaise, 0),
    [currentMonthExpenses, expenseDraft.dateKey]
  );
  const maximumDailyExpense = useMemo(() => Math.max(1, ...dailyExpenseTotals.map((day) => day.amountPaise)), [dailyExpenseTotals]);
  const personalBestWindow = useMemo(() => {
    const days: Date[] = [];
    const cursor = new Date(`${currentDateKey}T12:00:00Z`);
    for (let index = 0; index < 371; index += 1) {
      days.push(new Date(cursor));
      cursor.setUTCDate(cursor.getUTCDate() - 1);
    }
    return days;
  }, [currentDateKey]);
  const weeklyPersonalBests = useMemo(
    () => buildWeeklyPersonalBests(buildPointHistory(activities, personalBestWindow), currentDateKey),
    [activities, currentDateKey, personalBestWindow]
  );
  const monthlySummaries = useMemo(
    () => activities.map((activity) => parseMonthlySummary(activity, activities)).filter((summary): summary is MonthlySummary => Boolean(summary)).sort((a, b) => b.monthKey.localeCompare(a.monthKey)),
    [activities]
  );

  const yesterdaySummary = useMemo(() => {
    const yesterdayActivities = activities.filter((activity) => activity.scope === 'today' && dateKeyFromValue(activity.createdAt) === yesterdayKey && !isAutoHabitMiss(activity));
    const completed = yesterdayActivities.reduce((total, activity) => {
      if (activity.kind === 'completion') return total + 1;
      if (activity.kind === 'undo') return Math.max(0, total - 1);
      return total;
    }, 0);
    const failures = yesterdayActivities.filter((activity) => activity.kind === 'failure').length;
    const minutes = yesterdayActivities.reduce((total, activity) => (activity.kind === 'completion' ? total + (activity.minutes || 0) : total), 0);
    const focusMinutes = completedFocusMinutes(yesterdayActivities);
    return { completed, failures, minutes, focusMinutes, hadActivity: yesterdayActivities.length > 0 };
  }, [activities, yesterdayKey]);

  const focusProgress = Math.min(100, Math.max(0, Math.round((todayFocus.focusMinutes / focusDailyGoalMinutes) * 100)));
  const focusStreak = useMemo(() => {
    const minutesByDay = new Map<string, number>();
    activities.forEach((activity) => {
      if (activity.scope !== 'today' || activity.kind !== 'focus-session') return;
      const dayKey = dateKeyFromValue(activity.createdAt);
      minutesByDay.set(dayKey, (minutesByDay.get(dayKey) || 0) + (activity.focusMinutes || 0));
    });
    const cursor = new Date(`${todayKey}T00:00:00Z`);
    if (Math.max(0, minutesByDay.get(todayKey) || 0) < focusDailyGoalMinutes) cursor.setUTCDate(cursor.getUTCDate() - 1);
    let streak = 0;
    for (let index = 0; index < 365; index += 1) {
      const dayKey = toISODate(cursor);
      if (Math.max(0, minutesByDay.get(dayKey) || 0) < focusDailyGoalMinutes) break;
      streak += 1;
      cursor.setUTCDate(cursor.getUTCDate() - 1);
    }
    return streak;
  }, [activities, focusDailyGoalMinutes, todayKey]);

  const strikeCounts = useMemo(() => buildStrikeCounts(activities, store.today, todayKey), [activities, store.today, todayKey]);
  const dayCounter = useMemo(() => buildDayCounter(todayKey), [todayKey]);
  const counterResetRemaining = useMemo(() => buildCounterResetRemaining(todayKey), [todayKey]);

  const failurePatterns = useMemo(() => {
    const counts = new Map<string, number>();
    analytics.failures.forEach((activity) => {
      const key = activity.reason || 'Missed';
      counts.set(key, (counts.get(key) || 0) + 1);
    });
    return Array.from(counts.entries())
      .map(([reason, count]) => ({ reason, count }))
      .sort((a, b) => b.count - a.count);
  }, [analytics.failures]);

  const periodTimeTargets = useMemo(() => {
    const sessions = activities.filter((activity) => activity.scope === 'today' && activity.kind === 'focus-session')
      .map((activity) => ({ code: dailyPriorityStrikeCode(normalizeStrikeCode(activity.taskText)) || '', createdAt: activity.createdAt, minutes: activity.focusMinutes || 0 }));
    return {
      weekly: buildPeriodTimeTargets(sessions, currentDateKey, 'weekly'),
      monthly: buildPeriodTimeTargets(sessions, currentDateKey, 'monthly'),
      yearly: buildPeriodTimeTargets(sessions, currentDateKey, 'yearly')
    };
  }, [activities, currentDateKey]);

  function renderPeriodTimeTargets(period: 'weekly' | 'monthly' | 'yearly') {
    const progress = periodTimeTargets[period];
    return (
      progress.items.length ? (
      <section className="mx-auto max-w-4xl px-5 pb-4">
        <h2 className="text-sm font-bold capitalize text-[#e8e8f5]">{period} time targets</h2>
        <p className="mt-1 text-xs text-[#8b8bb3]">{progress.start} to {progress.end} · 3 AM IST</p>
        <div className="mt-3 grid gap-3 sm:grid-cols-3">
          {progress.items.map((item) => (
            <div key={item.code} className="min-w-0 rounded-lg border border-[#1a1a30] bg-[#0f0f1d] p-3">
              <h3 className="text-sm font-bold" style={{ color: DAILY_PRIORITY_FOCUS_COLORS[item.code] }}>{habitLabels[item.code]}</h3>
              <dl className="mt-3 space-y-2 text-xs text-[#8b8bb3]">
                <div className="flex justify-between gap-2"><dt>Target</dt><dd>{formatMinutes(item.target)}</dd></div>
                <div className="flex justify-between gap-2"><dt>Completed</dt><dd className="text-[#00d97e]">{formatMinutes(item.completed)}</dd></div>
                <div className="flex justify-between gap-2"><dt>{item.ahead ? 'Ahead by' : 'Remaining'}</dt><dd className="font-bold text-[#e8e8f5]">{formatMinutes(item.ahead || item.remaining)}</dd></div>
              </dl>
              <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-[#1a1a30]" role="progressbar" aria-label={`${habitLabels[item.code]} ${period} progress`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={item.target ? Math.min(100, Math.round(item.completed / item.target * 100)) : 0}>
                <div className="h-full bg-[#00d97e]" style={{ width: `${item.target ? Math.min(100, item.completed / item.target * 100) : 0}%` }} />
              </div>
            </div>
          ))}
        </div>
      </section>
      ) : null
    );
  }

  function renderMainTargetPeriodSummary(period: 'weekly' | 'monthly' | 'yearly') {
    const summary = mainTargetPeriods[period];
    if (!summary.items.length) return null;
    return (
      <section className="mx-auto max-w-4xl px-5 pb-4">
        <h2 className="text-sm font-bold capitalize text-[#e8e8f5]">{period} main targets</h2>
        <p className="mt-1 text-xs text-[#8b8bb3]">{summary.start} to {summary.end} · counted by completion up to today · 3 AM IST</p>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          {summary.items.map((item) => {
            const pct = item.scheduled ? Math.min(100, Math.round((item.completed / item.scheduled) * 100)) : 0;
            return (
              <div key={item.code} className="min-w-0 rounded-lg border border-[#1a1a30] bg-[#0f0f1d] p-3">
                <h3 className="text-sm font-bold" style={{ color: item.code === 'STUDY2' ? '#ff6b6b' : '#c084fc' }}>{mainTargetLabel(item.code)}</h3>
                <dl className="mt-3 space-y-2 text-xs text-[#8b8bb3]">
                  <div className="flex justify-between gap-2"><dt>{item.code === 'STUDY2' ? 'Scheduled days' : 'Scheduled weeks (Mon-Sun)'}</dt><dd>{item.scheduled}</dd></div>
                  <div className="flex justify-between gap-2"><dt>Completed</dt><dd className="text-[#00d97e]">{item.completed}</dd></div>
                  <div className="flex justify-between gap-2"><dt>Not done (incl. today if pending)</dt><dd className="font-bold text-[#e8e8f5]">{item.remaining}</dd></div>
                </dl>
                <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-[#1a1a30]" role="progressbar" aria-label={`${mainTargetLabel(item.code)} ${period} completion`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
                  <div className="h-full bg-[#00d97e]" style={{ width: `${pct}%` }} />
                </div>
              </div>
            );
          })}
        </div>
      </section>
    );
  }

  const targetTasks = useMemo(() => {
    return targetTaskIds.map((taskId) => store.today.find((task) => task.id === taskId)).filter((task): task is GoalTask => Boolean(task));
  }, [store.today, targetTaskIds]);

  const targetPlannedMinutes = useMemo(
    () => targetTasks.reduce((total, task) => total + (targetTaskMinutes[task.id] || 0), 0),
    [targetTaskMinutes, targetTasks]
  );

  const targetSequence = useMemo(() => {
    let cursorMs = 0;
    return targetTasks
      .map((task) => {
        const minutes = targetTaskMinutes[task.id] || 0;
        if (!minutes) return null;
        const startMs = cursorMs;
        const durationMs = minutes * 60000;
        cursorMs += durationMs;
        return { task, minutes, startMs, endMs: cursorMs, durationMs };
      })
      .filter((item): item is { task: GoalTask; minutes: number; startMs: number; endMs: number; durationMs: number } => Boolean(item));
  }, [targetTaskMinutes, targetTasks]);

  const targetPlannedDurationMs = targetDurationMinutes * 60000;
  const targetPlanSignature = `${targetTaskIds.join('|')}::${targetMinutesSignature(targetTaskMinutes)}::${targetPlannedDurationMs}`;
  const istClockLabel = useMemo(() => (timerNow ? formatIstClock(timerNow) : '--:--:--'), [timerNow]);

  const mainGoal = targetTasks[0] || null;
  const restedTaskTexts = useMemo(
    () => new Set(activities.filter((activity) => activity.kind === 'rest' && istFocusDateKey(activity.createdAt) === todayKey).map((activity) => activity.taskText)),
    [activities, todayKey]
  );

  const targetTimer = useMemo(() => {
    const endTime = targetEndAt ? new Date(targetEndAt).getTime() : 0;
    const runningRemainingMs = endTime ? Math.max(0, endTime - timerNow) : targetRemainingMs;
    const remainingMs = Math.min(targetPlannedDurationMs, targetRunning ? runningRemainingMs : targetRemainingMs);
    const elapsedMs = Math.max(0, targetPlannedDurationMs - remainingMs);
    const activeSegmentIndex = targetSequence.findIndex((segment) => elapsedMs < segment.endMs);
    const activeSegment =
      activeSegmentIndex >= 0 ? targetSequence[activeSegmentIndex] : targetSequence[targetSequence.length - 1] || null;
    const activeDisplayIndex = activeSegmentIndex >= 0 ? activeSegmentIndex : activeSegment ? targetSequence.length - 1 : -1;
    const activeTaskRemainingMs = activeSegment ? Math.max(0, activeSegment.endMs - elapsedMs) : remainingMs;
    const progress = targetTasks.length ? Math.min(100, Math.max(0, Math.round(((targetPlannedDurationMs - remainingMs) / targetPlannedDurationMs) * 100))) : 0;
    return {
      active: Boolean(targetTasks.length),
      running: Boolean(targetTasks.length && targetRunning && endTime && remainingMs > 0),
      complete: Boolean(targetTasks.length && remainingMs <= 0),
      remainingMs,
      activeTask: activeSegment?.task || null,
      activeTaskIndex: activeDisplayIndex,
      activeTaskMinutes: activeSegment?.minutes || 0,
      activeTaskRemainingMs,
      progress,
      label: formatCountdown(activeSegment ? activeTaskRemainingMs : remainingMs)
    };
  }, [targetEndAt, targetPlannedDurationMs, targetRemainingMs, targetRunning, targetSequence, targetTasks.length, timerNow]);

  const effectiveStopwatchElapsedMs = Math.max(
    0,
    stopwatchElapsedMs +
      (focusMode === 'stopwatch' && targetRunning && stopwatchStartedAt ? Math.max(0, timerNow - new Date(stopwatchStartedAt).getTime()) : 0)
  );
  const stopwatchSegmentIndex = targetSequence.findIndex((segment) => effectiveStopwatchElapsedMs < segment.endMs);
  const stopwatchSegment =
    stopwatchSegmentIndex >= 0 ? targetSequence[stopwatchSegmentIndex] : targetSequence[targetSequence.length - 1] || null;
  const focusActiveTask = focusMode === 'stopwatch' ? stopwatchSegment?.task || targetTasks[0] || null : targetTimer.activeTask;
  const focusActiveTaskIndex =
    focusMode === 'stopwatch'
      ? stopwatchSegmentIndex >= 0
        ? stopwatchSegmentIndex
        : stopwatchSegment
          ? targetSequence.length - 1
          : -1
      : targetTimer.activeTaskIndex;
  const focusElapsedMs = focusMode === 'stopwatch' ? effectiveStopwatchElapsedMs : Math.max(0, targetPlannedDurationMs - targetTimer.remainingMs);
  const focusRunning = focusMode === 'stopwatch' ? Boolean(targetTasks.length && targetRunning && stopwatchStartedAt) : targetTimer.running;
  const focusComplete = focusMode === 'timer' && targetTimer.complete;
  const focusPeriodProgress =
    focusMode === 'stopwatch'
      ? Math.min(100, Math.max(0, Math.round((effectiveStopwatchElapsedMs / targetPlannedDurationMs) * 100)))
      : targetTimer.activeTaskMinutes
        ? Math.min(100, Math.max(0, Math.round(((targetTimer.activeTaskMinutes * 60000 - targetTimer.activeTaskRemainingMs) / (targetTimer.activeTaskMinutes * 60000)) * 100)))
        : targetTimer.progress;
  const focusPeriodLabel = focusMode === 'stopwatch' ? formatElapsed(effectiveStopwatchElapsedMs) : focusComplete ? '00:00' : targetTimer.label;
  const focusTargetDateKey = timerNow ? istFocusDateKey(timerNow) : todayKey;
  const mustFocusProgress = useMemo(() => buildMustFocusTargetProgress(
    activities.filter((activity) => activity.scope === 'today' && activity.kind === 'focus-session').map((activity) => ({
      code: dailyPriorityStrikeCode(normalizeStrikeCode(activity.taskText)) || '',
      createdAt: activity.createdAt,
      minutes: activity.focusMinutes || 0
    })),
    focusTargetDateKey
  ), [activities, focusTargetDateKey]);
  const communicationEvents = useMemo<CommunicationEvent[]>(() => activities
    .filter((activity) => activity.scope === 'today' && (activity.kind === 'completion' || activity.kind === 'undo'))
    .map((activity) => ({ code: normalizeStrikeCode(activity.taskText), kind: activity.kind, createdAt: activity.createdAt })),
    [activities]);
  const mainTargetEvents = useMemo(() => activities
    .filter((activity) => activity.scope === 'today' && (activity.kind === 'completion' || activity.kind === 'undo'))
    .map((activity) => ({ code: normalizeStrikeCode(activity.taskText) || '', kind: activity.kind, createdAt: activity.createdAt })),
    [activities]);
  const mainTargetTodayDone = useMemo(() => {
    const done: MainTargetCompletionCode[] = [];
    const chess = store.today.find((task) => isChessHabitText(task.text));
    if (chess && (chess.done || chessSubtasksComplete(chess.subtasks))) done.push('STUDY2');
    const communication = store.today.find((task) => isCommunicationPracticeText(task.text));
    if (communication?.done) done.push('COMMUNICATIONPRACTICE');
    return done;
  }, [store.today]);
  const mainTargetProgress = useMemo(
    () => buildMainTargetProgress(mainTargetEvents, focusTargetDateKey, mainTargetTodayDone),
    [mainTargetEvents, focusTargetDateKey, mainTargetTodayDone]
  );
  const mainTargetPeriods = useMemo(() => ({
    weekly: buildMainTargetPeriodSummary(mainTargetEvents, currentDateKey, 'weekly', mainTargetTodayDone),
    monthly: buildMainTargetPeriodSummary(mainTargetEvents, currentDateKey, 'monthly', mainTargetTodayDone),
    yearly: buildMainTargetPeriodSummary(mainTargetEvents, currentDateKey, 'yearly', mainTargetTodayDone)
  }), [mainTargetEvents, currentDateKey, mainTargetTodayDone]);

  const mainTargetToday = mainTargetProgress.today;
  const communicationFocus = useMemo(() => {
    const liveDoneToday = mainTargetTodayDone.includes('COMMUNICATIONPRACTICE')
      ? [{ code: 'COMMUNICATIONPRACTICE', kind: 'completion', createdAt: `${focusTargetDateKey}T23:59:59+05:30` }]
      : [];
    return communicationWeekStatus([...communicationEvents, ...liveDoneToday], focusTargetDateKey);
  }, [communicationEvents, focusTargetDateKey, mainTargetTodayDone]);

  const dailyPriorityFocus = DAILY_PRIORITY_STRIKE_KEYS.map((code) => {
    const task = store.today.find((item) => dailyPriorityStrikeCode(normalizeStrikeCode(item.text)) === code) || null;
    const minutes = activities.reduce((total, activity) => {
      if (
        activity.scope === 'today' &&
        activity.kind === 'focus-session' &&
        istFocusDateKey(activity.createdAt) === focusTargetDateKey &&
        dailyPriorityStrikeCode(normalizeStrikeCode(activity.taskText)) === code
      ) {
        return total + Math.max(0, Math.round(activity.focusMinutes || 0));
      }
      return total;
    }, 0);
    const stopwatch = mustTaskStopwatches[code];
    const isActive = Boolean(stopwatch?.running && stopwatch.startedAt);
    const liveElapsedMs = Math.max(
      0,
      (stopwatch?.elapsedMs || 0) + (isActive ? Math.max(0, timerNow - new Date(stopwatch?.startedAt || '').getTime()) : 0)
    );
    return {
      code,
      task,
      label: habitLabelForDay(code, currentDateKey),
      color: DAILY_PRIORITY_FOCUS_COLORS[code],
      minutes,
      isActive,
      liveElapsedMs
    };
  });
  const activeMustTaskFocus = dailyPriorityFocus.filter((item) => item.isActive && !UNTIMED_FOCUS_CODES.includes(item.code));
  const mustTaskCombinedLiveMs = activeMustTaskFocus.reduce((total, item) => total + item.liveElapsedMs, 0);
  const mustTaskRealLiveMs = activeMustTaskFocus.length
    ? Math.max(0, timerNow - Math.min(...activeMustTaskFocus.map((item) => new Date(mustTaskStopwatches[item.code]?.startedAt || '').getTime())))
    : 0;
  const currentMustTaskFocus = activeMustTaskFocus.reduce<(typeof activeMustTaskFocus)[number] | null>((latest, item) => {
    if (!latest) return item;
    const latestStartedAt = new Date(mustTaskStopwatches[latest.code]?.startedAt || '').getTime();
    const itemStartedAt = new Date(mustTaskStopwatches[item.code]?.startedAt || '').getTime();
    return itemStartedAt > latestStartedAt ? item : latest;
  }, null);
  const browserTabTitle = currentMustTaskFocus
    ? `${formatElapsed(currentMustTaskFocus.liveElapsedMs)} - ${currentMustTaskFocus.label}`
    : focusRunning && focusActiveTask
      ? `${focusPeriodLabel} - ${focusActiveTask.text}`
      : 'SG Goals';

  useEffect(() => {
    document.title = browserTabTitle;
    return () => {
      document.title = 'SG Goals';
    };
  }, [browserTabTitle]);

  useEffect(() => {
    if (!ready) return;
    if (!targetPlanSignatureRef.current) {
      targetPlanSignatureRef.current = targetPlanSignature;
      return;
    }
    if (targetPlanSignatureRef.current !== targetPlanSignature && !targetRunning) {
      targetPlanSignatureRef.current = targetPlanSignature;
      setTargetRemainingMs(targetPlannedDurationMs);
      setTargetFocusLogged(false);
      return;
    }
    targetPlanSignatureRef.current = targetPlanSignature;
  }, [ready, targetPlanSignature, targetPlannedDurationMs, targetRunning]);

  useEffect(() => {
    if (!ready || !('Notification' in window) || Notification.permission !== 'granted') return;

    function maybeNotify() {
      const now = new Date();
      const hour = now.getHours();
      if (hour < 6 || hour > 23 || hour % 2 !== 0) return;
      const key = `${toISODate(now)}-${hour}`;
      if (window.localStorage.getItem(NOTIFICATION_LAST_KEY) === key) return;
      const body = targetTasks.length ? `Next target: ${targetTasks.map((task) => task.text).join(', ')}` : 'Choose your next target for today.';
      window.localStorage.setItem(NOTIFICATION_LAST_KEY, key);
      showGoalNotification('SG Goals check-in', body, `sg-goals-${key}`);
    }

    maybeNotify();
    const interval = window.setInterval(maybeNotify, 60000);
    return () => window.clearInterval(interval);
  }, [ready, showGoalNotification, targetTasks]);

  useEffect(() => {
    if (!ready || focusMode !== 'timer' || !targetTasks.length || !targetTimer.complete) return;
    const key = `${targetTaskIds.join(',')}-${targetEndAt || 'paused'}-${toISODate(new Date())}`;
    if (window.localStorage.getItem(TARGET_NOTIFICATION_KEY) === key) return;
    window.localStorage.setItem(TARGET_NOTIFICATION_KEY, key);
    setTargetRunning(false);
    setTargetEndAt('');
    setTargetRemainingMs(0);
    markTargetChanged();
    if ('vibrate' in navigator) navigator.vibrate([500, 200, 500, 200, 500]);
    showGoalNotification('Target queue complete', `Time is up for: ${targetTasks.map((task) => task.text).join(', ')}`, 'sg-goals-target-complete');
  }, [focusMode, markTargetChanged, ready, showGoalNotification, targetEndAt, targetTaskIds, targetTasks, targetTimer.complete]);

  const dailyStatus = useMemo(() => {
    const status: Record<string, { completed: number; failures: number; total: number; state: 'green' | 'red' | 'none' }> = {};
    const todayTotal = store.today.length;
    const todayDone = store.today.filter((task) => task.done).length;
    if (todayTotal) {
      status[todayKey] = {
        completed: todayDone,
        failures: activities.filter((activity) => activity.scope === 'today' && activity.kind === 'failure' && dateKeyFromValue(activity.createdAt) === todayKey).length,
        total: todayTotal,
        state: todayDone === todayTotal ? 'green' : todayDone > 0 ? 'red' : 'none'
      };
    }

    activities
      .filter((activity) => activity.scope === 'today')
      .forEach((activity) => {
        const key = dateKeyFromValue(activity.createdAt);
        if (!status[key]) status[key] = { completed: 0, failures: 0, total: todayTotal, state: 'none' };
        if (activity.kind === 'completion') status[key].completed += 1;
        if (activity.kind === 'undo') status[key].completed = Math.max(0, status[key].completed - 1);
        if (activity.kind === 'failure') status[key].failures += 1;
      });

    Object.keys(status).forEach((key) => {
      const day = status[key];
      const total = Math.max(day.total, todayTotal);
      day.total = total;
      day.state = total > 0 && day.completed >= total && day.failures === 0 ? 'green' : day.completed > 0 || day.failures > 0 ? 'red' : 'none';
    });

    return status;
  }, [activities, store.today, todayKey]);

  const calendarDays = useMemo(() => {
    const year = calendarCursor.getFullYear();
    const month = calendarCursor.getMonth();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const firstDay = new Date(year, month, 1).getDay();
    return [
      ...Array.from({ length: firstDay }, (_, index) => ({ key: `empty-${index}`, day: 0, date: null as Date | null, status: 'none' as const })),
      ...Array.from({ length: daysInMonth }, (_, index) => {
        const date = new Date(year, month, index + 1);
        const key = toISODate(date);
        return { key, day: index + 1, date, status: dailyStatus[key]?.state || ('none' as const) };
      })
    ];
  }, [calendarCursor, dailyStatus]);

  const streaks = useMemo(() => {
    let current = 0;
    const cursor = new Date();
    cursor.setHours(0, 0, 0, 0);
    for (let i = 0; i < 365; i += 1) {
      const key = toISODate(cursor);
      if (dailyStatus[key]?.state !== 'green') break;
      current += 1;
      cursor.setDate(cursor.getDate() - 1);
    }

    let best = 0;
    let running = 0;
    const sortedKeys = Object.keys(dailyStatus).sort();
    sortedKeys.forEach((key) => {
      if (dailyStatus[key].state === 'green') {
        running += 1;
        best = Math.max(best, running);
      } else if (dailyStatus[key].state === 'red') {
        running = 0;
      }
    });

    return { current, best };
  }, [dailyStatus]);

  function persist(mutator: (current: GoalsStore) => GoalsStore) {
    setStore((current) => mutator(current));
  }

  function appendActivity(activity: GoalActivity, syncToCloud = true) {
    setActivities((current) => {
      const next = [activity, ...current];
      if (ready) window.localStorage.setItem(ACTIVITY_KEY, JSON.stringify(next));
      return next;
    });

    if (syncToCloud && cloudReady) {
      void fetch('/api/goals/activities', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ activity })
      }).catch(() => {
        setSyncState('error');
      });
    }
  }

  async function refreshActivitiesFromCloud() {
    const response = await fetch('/api/goals/activities', { cache: 'no-store' });
    if (!response.ok) throw new Error('Could not refresh activities.');
    const data = (await response.json()) as { activities?: GoalActivity[] };
    if (Array.isArray(data.activities)) {
      setActivities((current) => {
            const merged = mergeCloudActivities(data.activities as GoalActivity[], current);
            window.localStorage.setItem(ACTIVITY_KEY, JSON.stringify(merged));
            return merged;
          });
    }
  }

  async function runHabitMissCheckNow() {
    setHabitCheckState('running');
    try {
      const response = await fetch('/api/goals/rollover', { method: 'POST' });
      if (!response.ok) throw new Error('Habit check failed.');
      await refreshActivitiesFromCloud();
      setHabitCheckState('done');
      window.setTimeout(() => setHabitCheckState('idle'), 2500);
    } catch {
      setHabitCheckState('error');
    }
  }

  function resetDraft() {
    setEditing(null);
    setDraft({ text: '', note: '', dueTime: '', priority: 'career', block: 'morning', allowSubtasks: false, weight: '1' });
  }

  function updateWeeklyPlan(field: keyof Omit<WeeklyPlan, 'updatedAt'>, value: string) {
    setWeeklyPlan((current) => ({
      ...current,
      [field]: value,
      updatedAt: new Date().toISOString()
    }));
  }

  function clearWeeklyPlan() {
    setWeeklyPlan({
      ...emptyWeeklyPlan,
      updatedAt: new Date().toISOString()
    });
  }

  function updateYearlyBooks(value: string) {
    setYearlyNotes((current) => ({
      ...current,
      completedBooks: value,
      updatedAt: new Date().toISOString()
    }));
  }

  function updateYearlyPunishment(value: string) {
    setYearlyNotes((current) => ({
      ...current,
      punishment: value,
      updatedAt: new Date().toISOString()
    }));
  }

  function updateYearlyGoalBreakdown(taskId: string, field: 'monthlyMilestone' | 'weeklyAction' | 'dailyHabit', value: string) {
    setYearlyNotes((current) => {
      const existing = current.goalBreakdowns[taskId] || { monthlyMilestone: '', weeklyAction: '', dailyHabit: '' };
      return {
        ...current,
        goalBreakdowns: {
          ...current.goalBreakdowns,
          [taskId]: {
            ...existing,
            [field]: value
          }
        },
        updatedAt: new Date().toISOString()
      };
    });
  }

  function saveTask() {
    const text = draft.text.trim();
    if (!text) return;
    const note = composeTaskNote(draft.note.trim() || undefined, scope === 'today' ? draft.dueTime : '');
    const priority = scope === 'today' || scope === 'weekend' ? 'other' : draft.priority;
    const taskBlock = scope === 'today' ? (isHabitTask(text) ? 'habit' : draft.block) : undefined;
    const weight = normalizeTaskWeight(draft.weight, taskBlock === 'habit' ? defaultHabitWeight(text) : 1);
    persist((current) => {
      const next = { ...current };
      if (editing) {
        next[scope] = current[scope].map((task) =>
          task.id === editing.id
            ? { ...task, text, note, priority, block: taskBlock, weight, allowSubtasks: isOfficeWorkText(text) ? true : draft.allowSubtasks, updatedAt: new Date().toISOString() }
            : task
        );
      } else {
        next[scope] = [...current[scope], makeTask(text, note, priority, taskBlock, isOfficeWorkText(text) ? true : draft.allowSubtasks, weight)];
      }
      return next;
    });
    resetDraft();
  }

  function addTomorrowTask() {
    const text = tomorrowDraft.text.trim();
    if (!text) return;
    const note = composeTaskNote(tomorrowDraft.note.trim() || undefined, tomorrowDraft.dueTime);
    persist((current) => ({
      ...current,
      tomorrow: [...current.tomorrow, makeTask(text, note, 'other')]
    }));
    setTomorrowDraft({ text: '', note: '', dueTime: '' });
  }

  function deleteTomorrowTask(taskId: string) {
    persist((current) => ({
      ...current,
      tomorrow: current.tomorrow.filter((task) => task.id !== taskId)
    }));
  }

  function requestMainGoalNotificationPermission() {
    if ('Notification' in window && Notification.permission === 'default') {
      void Notification.requestPermission();
    }
  }

  async function enableReliableAlarm() {
    if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
      setPushAlarmStatus('unsupported');
      return;
    }
    setPushAlarmStatus('saving');
    try {
      const permission = await Notification.requestPermission();
      if (permission !== 'granted') {
        setPushAlarmStatus('off');
        return;
      }
      const keyResponse = await fetch('/api/goals/push-key', { cache: 'no-store' });
      const keyData = (await keyResponse.json()) as { publicKey?: string; enabled?: boolean };
      if (!keyResponse.ok || !keyData.enabled || !keyData.publicKey) {
        throw new Error('Push key is not configured.');
      }
      const registration = await navigator.serviceWorker.ready;
      const existing = await registration.pushManager.getSubscription();
      const subscription =
        existing ||
        (await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(keyData.publicKey)
        }));
      const saveResponse = await fetch('/api/goals/push-subscription', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ subscription })
      });
      if (!saveResponse.ok) throw new Error('Subscription save failed.');
      setPushAlarmStatus('on');
    } catch {
      setPushAlarmStatus('error');
    }
  }

  function toggleTargetTask(taskId: string) {
    setTargetTaskIds((current) => {
      if (current.includes(taskId)) {
        setTargetTaskMinutes((minutes) => {
          const next = { ...minutes };
          delete next[taskId];
          return next;
        });
        return current.filter((id) => id !== taskId);
      }
      return [...current, taskId];
    });
    if (!targetRunning) {
      setTargetEndAt('');
      setTargetRemainingMs(targetPlannedDurationMs);
    } else {
      setTargetRemainingMs((current) => (current <= 0 ? targetPlannedDurationMs : current));
    }
    window.localStorage.removeItem(TARGET_NOTIFICATION_KEY);
    markTargetChanged();
    requestMainGoalNotificationPermission();
  }

  function moveTargetTask(taskId: string, direction: -1 | 1) {
    setTargetTaskIds((current) => {
      const index = current.indexOf(taskId);
      const nextIndex = index + direction;
      if (index < 0 || nextIndex < 0 || nextIndex >= current.length) return current;
      const next = [...current];
      [next[index], next[nextIndex]] = [next[nextIndex], next[index]];
      return next;
    });
    if (!targetRunning) {
      setTargetEndAt('');
      setTargetRemainingMs(targetPlannedDurationMs);
      window.localStorage.removeItem(TARGET_NOTIFICATION_KEY);
    }
    markTargetChanged();
  }

  function updateTargetTaskMinutes(taskId: string, value: string) {
    const minutes = Number(value);
    setTargetTaskMinutes((current) => {
      const next = { ...current };
      if (!value || !Number.isFinite(minutes) || minutes <= 0) delete next[taskId];
      else next[taskId] = normalizeTimerMinutes(minutes);
      return next;
    });
    markTargetChanged();
  }

  function adjustTargetTaskMinutes(taskId: string, delta: number) {
    setTargetTaskMinutes((current) => {
      const currentMinutes = current[taskId] || 0;
      const nextMinutes = Math.min(1440, Math.max(0, currentMinutes + delta));
      const next = { ...current };
      if (!nextMinutes) delete next[taskId];
      else next[taskId] = nextMinutes;
      return next;
    });
    markTargetChanged();
  }

  function updateTargetDurationMinutes(value: string) {
    const cleanValue = value.replace(/[^\d]/g, '');
    setTargetDurationDraft(cleanValue);
    if (!cleanValue) return;
    const nextMinutes = normalizeTimerMinutes(cleanValue);
    const nextDurationMs = nextMinutes * 60000;
    setTargetDurationMinutes(nextMinutes);
    if (!targetRunning) {
      setTargetEndAt('');
      setTargetRemainingMs(nextDurationMs);
      setTargetFocusLogged(false);
    } else {
      const elapsedMs = Math.max(0, targetPlannedDurationMs - targetTimer.remainingMs);
      const nextRemainingMs = Math.max(0, nextDurationMs - elapsedMs);
      setTargetRemainingMs(nextRemainingMs);
      setTargetEndAt(new Date(Date.now() + nextRemainingMs).toISOString());
    }
    window.localStorage.removeItem(TARGET_NOTIFICATION_KEY);
    markTargetChanged();
  }

  function finishTargetDurationEdit() {
    setTargetDurationEditing(false);
    const nextMinutes = normalizeTimerMinutes(targetDurationDraft, targetDurationMinutes);
    setTargetDurationDraft(String(nextMinutes));
    if (nextMinutes !== targetDurationMinutes) updateTargetDurationMinutes(String(nextMinutes));
  }

  function updateFocusDailyGoal(value: string) {
    const cleanValue = value.replace(/[^\d]/g, '');
    setFocusDailyGoalDraft(cleanValue);
    if (!cleanValue) return;
    const nextMinutes = normalizeTimerMinutes(cleanValue);
    setFocusDailyGoalMinutes(nextMinutes);
    markTargetChanged();
  }

  function finishFocusDailyGoalEdit() {
    setFocusDailyGoalEditing(false);
    const nextMinutes = normalizeTimerMinutes(focusDailyGoalDraft, focusDailyGoalMinutes);
    setFocusDailyGoalDraft(String(nextMinutes));
    if (nextMinutes !== focusDailyGoalMinutes) updateFocusDailyGoal(String(nextMinutes));
  }

  function changeFocusMode(nextMode: 'timer' | 'stopwatch') {
    if (nextMode === focusMode) return;
    if (targetRunning) {
      if (focusMode === 'stopwatch' && stopwatchStartedAt) {
        setStopwatchElapsedMs((current) => current + Math.max(0, Date.now() - new Date(stopwatchStartedAt).getTime()));
        setStopwatchStartedAt('');
      } else if (focusMode === 'timer') {
        const endTime = targetEndAt ? new Date(targetEndAt).getTime() : 0;
        setTargetRemainingMs(endTime ? Math.max(0, endTime - Date.now()) : targetRemainingMs);
        setTargetEndAt('');
      }
      setTargetRunning(false);
    }
    setFocusMode(nextMode);
    setTargetFocusLogged(false);
    window.localStorage.removeItem(TARGET_NOTIFICATION_KEY);
    markTargetChanged();
  }

  function startMustTaskStopwatch(code: keyof MustTaskFocusMinutes) {
    if (mustTaskStopwatches[code]?.running) return;
    const now = new Date().toISOString();
    setMustTaskStopwatches((current) => ({
      ...current,
      [code]: { running: true, startedAt: now, elapsedMs: 0, updatedAt: now }
    }));
    markTargetChanged();
  }

  function finishMustTaskStopwatch(code: keyof MustTaskFocusMinutes, task: GoalTask) {
    const stopwatch = mustTaskStopwatches[code];
    if (!stopwatch?.running || !stopwatch.startedAt) return;
    const completedAt = new Date();
    const startedAt = new Date(stopwatch.startedAt);
    const elapsedMs = Math.max(0, stopwatch.elapsedMs + completedAt.getTime() - startedAt.getTime());
    if (elapsedMs < 1000) return;
    const focusMinutes = Math.max(1, Math.round(elapsedMs / 60000));
    const completedAtIso = completedAt.toISOString();
    appendActivity({
      id: activityId(),
      scope: 'today',
      priority: task.priority,
      taskText: habitLabelForDay(code, toIstDateKey(completedAt)),
      kind: 'focus-session',
      note: 'Completed must-task stopwatch session',
      minutes: focusMinutes,
      focusMinutes,
      startedAt: stopwatch.startedAt,
      completedAt: completedAtIso,
      createdAt: completedAtIso
    });
    setMustTaskStopwatches((current) => ({
      ...current,
      [code]: { running: false, startedAt: '', elapsedMs: 0, updatedAt: completedAtIso }
    }));
    markTargetChanged();
  }

  async function saveExtraFocus() {
    if (!extraFocusCode || extraFocusSavingRef.current) return;
    const minutes = extraFocusMinutes(extraMinutesDraft);
    if (minutes === null) {
      setExtraFocusMessage('Enter whole minutes from 1 to 1440.');
      return;
    }
    if (!cloudReady) {
      setExtraFocusMessage('Wait for your saved data to load before adding time.');
      return;
    }
    const activity = extraFocusPendingRef.current ?? {
      id: activityId(), scope: 'today', priority: 'other',
      taskText: habitLabelForDay(extraFocusCode, toIstDateKey()),
      kind: 'focus-session', note: 'Additional focus time entered manually',
      points: 0, minutes, focusMinutes: minutes, createdAt: new Date().toISOString()
    } as GoalActivity;
    extraFocusPendingRef.current = activity;
    extraFocusSavingRef.current = true;
    setExtraFocusSaving(true);
    setExtraFocusMessage('');
    try {
      // Retain the ID on retry so an uncertain response cannot double-count time.
      const response = await fetch('/api/goals/activities', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ activity })
      });
      if (!response.ok) throw new Error('Could not save');
      appendActivity(activity, false);
      extraFocusPendingRef.current = null;
      setExtraMinutesDraft('');
      setExtraFocusCode(null);
      setExtraFocusMessage(`${minutes} minutes saved for ${activity.taskText}.`);
    } catch {
      setExtraFocusMessage('Save could not be confirmed. Retry to save this same session safely.');
    } finally {
      extraFocusSavingRef.current = false;
      setExtraFocusSaving(false);
    }
  }

  async function resetMustTaskTime(code: keyof MustTaskFocusMinutes) {
    if (focusResetSavingRef.current) return;
    if (!cloudReady) {
      setExtraFocusMessage('Wait for your saved data to load before resetting time.');
      return;
    }
    const now = new Date().toISOString();
    const activity: GoalActivity = focusResetPendingRef.current ?? {
      id: activityId(), scope: 'today', priority: 'other', taskText: habitLabelForDay(code, toIstDateKey(new Date(now))),
      kind: 'focus-correction', createdAt: now,
      note: JSON.stringify({ dateKey: istFocusDateKey(now), through: now, minutes: 0, reason: 'Daily task time reset by user' })
    };
    focusResetPendingRef.current = activity;
    focusResetSavingRef.current = true;
    setFocusResetSaving(true);
    setExtraFocusMessage('');
    try {
      const response = await fetch('/api/goals/activities', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ activity })
      });
      if (!response.ok) throw new Error('Reset could not be confirmed');
      appendActivity(activity, false);
      setMustTaskStopwatches((current) => ({ ...current,
        [code]: { running: false, startedAt: '', elapsedMs: 0, updatedAt: new Date().toISOString() }
      }));
      if (focusActiveTask && dailyPriorityStrikeCode(normalizeStrikeCode(focusActiveTask.text)) === code) resetTargetTimer();
      markTargetChanged();
      focusResetPendingRef.current = null;
      setFocusResetCode(null);
      setExtraFocusMessage(`${activity.taskText} time reset to 0 for ${JSON.parse(activity.note!).dateKey}. New sessions will count normally.`);
    } catch {
      setExtraFocusMessage('Reset could not be confirmed. Retry this reset safely.');
    } finally {
      focusResetSavingRef.current = false;
      setFocusResetSaving(false);
    }
  }

  function toggleTargetTimer() {
    if (!targetTaskIds.length) return;
    if (focusMode === 'stopwatch') {
      if (targetRunning) {
        const startedAt = stopwatchStartedAt ? new Date(stopwatchStartedAt).getTime() : Date.now();
        setStopwatchElapsedMs((current) => current + Math.max(0, Date.now() - startedAt));
        setStopwatchStartedAt('');
        setTargetRunning(false);
        markTargetChanged();
        return;
      }
      if (targetFocusLogged) {
        setStopwatchElapsedMs(0);
        setTargetFocusLogged(false);
      }
      setStopwatchStartedAt(new Date().toISOString());
      setTargetEndAt('');
      setTargetRunning(true);
      markTargetChanged();
      return;
    }
    const plannedDurationMs = targetPlannedDurationMs;
    if (targetRunning) {
      const endTime = targetEndAt ? new Date(targetEndAt).getTime() : 0;
      setTargetRemainingMs(endTime ? Math.max(0, endTime - Date.now()) : targetRemainingMs);
      setTargetEndAt('');
      setTargetRunning(false);
      markTargetChanged();
      return;
    }
    const nextRemaining = targetRemainingMs <= 0 || targetRemainingMs > plannedDurationMs ? plannedDurationMs : targetRemainingMs;
    if (targetRemainingMs <= 0) setTargetFocusLogged(false);
    setTargetRemainingMs(nextRemaining);
    setTargetEndAt(new Date(Date.now() + nextRemaining).toISOString());
    setTargetRunning(true);
    window.localStorage.removeItem(TARGET_NOTIFICATION_KEY);
    markTargetChanged();
    requestMainGoalNotificationPermission();
  }

  function resetTargetTimer() {
    if (focusMode === 'stopwatch') {
      setStopwatchElapsedMs(0);
      setStopwatchStartedAt(targetRunning ? new Date().toISOString() : '');
      setTargetFocusLogged(false);
      markTargetChanged();
      return;
    }
    const plannedDurationMs = targetPlannedDurationMs;
    setTargetRemainingMs(plannedDurationMs);
    setTargetEndAt(targetRunning ? new Date(Date.now() + plannedDurationMs).toISOString() : '');
    setTargetFocusLogged(false);
    window.localStorage.removeItem(TARGET_NOTIFICATION_KEY);
    markTargetChanged();
  }

  function completeFocusPeriod() {
    if (!targetTaskIds.length || targetFocusLogged) return;
    const elapsedMs = focusElapsedMs;
    if (elapsedMs < 1000) return;
    const elapsedMinutes = Math.max(1, Math.round(elapsedMs / 60000));
    const now = new Date().toISOString();
    appendActivity({
      id: activityId(),
      scope: 'today',
      priority: focusActiveTask?.priority || mainGoal?.priority || 'other',
      taskText: focusActiveTask?.text || mainGoal?.text || 'Focus period',
      kind: 'focus-session',
      note: focusMode === 'stopwatch' ? 'Completed stopwatch focus period' : 'Completed timer focus period',
      minutes: elapsedMinutes,
      focusMinutes: elapsedMinutes,
      completedAt: now,
      createdAt: now
    });
    setTargetRunning(false);
    setTargetEndAt('');
    setStopwatchStartedAt('');
    if (focusMode === 'stopwatch') setStopwatchElapsedMs(0);
    else setTargetRemainingMs(0);
    setTargetFocusLogged(true);
    window.localStorage.removeItem(TARGET_NOTIFICATION_KEY);
    markTargetChanged();
  }

  function resetStrikeCount(family: StrikeFamily) {
    const now = new Date().toISOString();
    appendActivity({
      id: activityId(),
      scope: 'today',
      priority: 'other',
      taskText: `${family} count reset`,
      kind: 'strike-reset',
      note: family,
      createdAt: now
    });
  }

  function useCloudTargetConflict() {
    if (!targetConflict) return;
    applyTargetState(targetConflict);
    setTargetConflict(null);
    setTimerSyncState('saved');
  }

  function keepLocalTargetConflict() {
    setTargetConflict(null);
    setTimerSyncState('saving');
    markTargetChanged();
  }

  function beginEdit(task: GoalTask) {
    const noteInfo = splitTaskNote(task.note);
    setEditing(task);
    setDraft({ text: task.text, note: noteInfo.note || '', dueTime: noteInfo.dueTime, priority: task.priority, block: task.block || 'morning', allowSubtasks: isOfficeWorkText(task.text) || task.allowSubtasks !== false, weight: String(taskWeight(task)) });
  }

  function toggleTask(taskId: string) {
    const currentTask = store[scope].find((task) => task.id === taskId);
    if (!currentTask) return;
    if (currentTask.done) {
      persist((current) => ({
        ...current,
        [scope]: current[scope].map((task) =>
          task.id === taskId
            ? { ...task, done: false, startedAt: undefined, completedAt: undefined, investedMinutes: undefined, updatedAt: new Date().toISOString() }
            : task
        )
      }));
      appendActivity({
        id: activityId(),
        scope,
        priority: currentTask.priority,
      taskText: currentTask.text,
      kind: 'undo',
      note: splitTaskNote(currentTask.note).note,
      points: taskWeight(currentTask),
      createdAt: new Date().toISOString()
    });
      return;
    }

    if (isOfficeWorkText(currentTask.text) && !officeWorkSubtasksComplete(currentTask.subtasks)) {
      window.alert("Add and tick today's office subtasks first. Office work is done when every subtask is ticked.");
      return;
    }
    if (isChessHabitText(currentTask.text) && !chessSubtasksComplete(currentTask.subtasks)) {
      window.alert('Tick all five Chess subtasks first: 1 hour Chess.com puzzles, 1 hour Lichess puzzles, Opening study, Endgame study, and Read chess books.');
      return;
    }
    if (isBookSpeakingText(currentTask.text) && isBookReadingWeeklyEra(currentDateKey)) {
      // Book reading is a plain weekly tick: no start/end time prompt and no invested minutes.
      completePlainTask(currentTask, scope);
      return;
    }
    if (isCommunicationPracticeText(currentTask.text)) {
      // Communication practice is a plain weekly tick (any day of the Monday-Sunday week): no time prompt.
      completePlainTask(currentTask, scope);
      return;
    }
    const measuredCode = dailyPriorityStrikeCode(normalizeStrikeCode(currentTask.text));
    if (scope === 'today' && (measuredCode === 'GYM' || measuredCode === 'STUDY2')) {
      completeMeasuredTask(currentTask, measuredCode);
      return;
    }
    setTimingTask(currentTask);
    setTimingScope(scope);
    const now = new Date();
    const nowValue = formatClock(now);
    const todayKeyForTiming = toIstDateKey(now);
    const previousCompletion = store[scope]
      .filter(
        (task) =>
          task.id !== taskId &&
          task.done &&
          task.completedAt &&
          dateKeyFromValue(task.completedAt) === todayKeyForTiming
      )
      .map((task) => new Date(task.completedAt as string))
      .filter((date) => !Number.isNaN(date.getTime()) && date.getTime() <= now.getTime())
      .sort((a, b) => b.getTime() - a.getTime())[0];
    const guessed = new Date(Date.now() - 30 * 60 * 1000);
    const guessedValue = previousCompletion ? formatClock(previousCompletion) : formatClock(guessed);
    setTimingStart(guessedValue);
    setTimingEnd(nowValue);
    updateTimingPreview(guessedValue, nowValue);
  }

  function completePlainTask(task: GoalTask, taskScope: Scope) {
    if (task.done) return;
    const now = new Date().toISOString();
    persist((current) => ({
      ...current,
      [taskScope]: current[taskScope].map((t) =>
        t.id === task.id ? { ...t, done: true, startedAt: undefined, completedAt: now, investedMinutes: undefined, updatedAt: now } : t
      )
    }));
    appendActivity({
      id: activityId(),
      scope: taskScope,
      priority: task.priority,
      taskText: task.text,
      kind: 'completion',
      note: splitTaskNote(task.note).note,
      points: taskWeight(task),
      completedAt: now,
      createdAt: now
    });
  }

  function completeMeasuredTask(task: GoalTask, code: 'GYM' | 'STUDY2') {
    let metrics: { steps?: number; puzzles?: number } = {};
    try { metrics = JSON.parse(window.localStorage.getItem(`sg-daily-metrics:${focusTargetDateKey}`) || '{}'); } catch {}
    if (code === 'GYM' && (metrics.steps || 0) < 10000) {
      window.alert('Reach 10,000 steps first.'); return;
    }
    if (code === 'STUDY2' && !chessSubtasksComplete(task.subtasks)) {
      window.alert('Tick all five Chess subtasks first: 1 hour Chess.com puzzles, 1 hour Lichess puzzles, Opening study, Endgame study, and Read chess books.'); return;
    }
    if (task.done) return;
    const now = new Date().toISOString();
    persist(current => ({ ...current, today: current.today.map(t => t.id === task.id ? { ...t, done: true, completedAt: now, updatedAt: now } : t) }));
    appendActivity({ id: activityId(), scope: 'today', priority: task.priority, taskText: task.text, kind: 'completion', points: taskWeight(task), createdAt: now });
  }

  function openMustTaskCompletion(task: GoalTask) {
    const code = dailyPriorityStrikeCode(normalizeStrikeCode(task.text));
    if (code === 'STUDY2' || code === 'GYM') { completeMeasuredTask(task, code); return; }
    if (task.done) return;
    if (isOfficeWorkText(task.text) && !officeWorkSubtasksComplete(task.subtasks)) {
      window.alert("Add and tick today's office subtasks first. Office work is done when every subtask is ticked.");
      return;
    }
    if (isChessHabitText(task.text) && !chessSubtasksComplete(task.subtasks)) {
      window.alert('Tick all five Chess subtasks first: 1 hour Chess.com puzzles, 1 hour Lichess puzzles, Opening study, Endgame study, and Read chess books.');
      return;
    }
    const now = new Date();
    const nowValue = formatClock(now);
    setTimingTask(task);
    setTimingScope('today');
    // Reuse the standard confirmation path so the completion event and points
    // exactly match completing the task in the Today checklist.
    setTimingStart(nowValue);
    setTimingEnd(nowValue);
    updateTimingPreview(nowValue, nowValue);
  }

  function updateTimingPreview(nextStart = timingStart, nextEnd = timingEnd) {
    if (!nextStart || !nextEnd) {
      setTimingPreview('-');
      return;
    }
    const start = parseTodayTime(nextStart);
    const end = parseTodayTime(nextEnd);
    if (!start || !end) {
      setTimingPreview('Invalid time');
      return;
    }
    const diffMs = end.getTime() - start.getTime();
    if (diffMs < 0) {
      setTimingPreview('End time must be after start time');
      return;
    }
    setTimingPreview(`Start ${nextStart} - End ${nextEnd} - Invested ${formatMinutes(Math.max(1, Math.round(diffMs / 60000)))}`);
  }

  function clearCompletedDailyTasks() {
    persist((current) => ({
      ...current,
      today: current.today.filter((task) => !task.done)
    }));
  }

  function resetHabitTasks() {
    persist((current) => {
      const remainingTasks = current.today.filter((task) => !isHabitTask(task.text) && !isRemovedHabitTask(task.text));
      const existingHabits = new Map(
        current.today
          .filter((task) => isHabitTask(task.text))
          .map((task) => [normalizeStrikeCode(task.text), task])
      );
      const nowIso = new Date().toISOString();
      const freshHabits = habitTasksFor(currentDateKey, communicationWeekStatus(activities.filter((activity) => activity.scope === "today"), currentDateKey).doneEarlierThisWeek).map((text) => {
        const existing = existingHabits.get(normalizeStrikeCode(text));
        const allowOffice = isOfficeWorkText(text);
        const allowChess = isChessHabitText(text);
        if (existing) {
          const next = {
            ...existing,
            text,
            block: habitBlock(text),
            priority: habitPriority(text),
            weight: existing.weight ?? defaultHabitWeight(text),
            allowSubtasks: allowOffice || allowChess ? true : existing.allowSubtasks,
            subtasks: allowOffice ? carryUnfinishedOfficeSubtasks(existing.subtasks, nowIso, cryptoSafeId) : existing.subtasks,
            done: false,
            startedAt: undefined,
            completedAt: undefined,
            investedMinutes: undefined,
            updatedAt: nowIso
          };
          return allowChess ? withChessDayState(next, currentDateKey, nowIso, cryptoSafeId) : next;
        }
        const task = makeTask(text, undefined, habitPriority(text), habitBlock(text), allowOffice || allowChess, defaultHabitWeight(text));
        if (allowChess) return withChessDayState(task, currentDateKey, nowIso, cryptoSafeId);
        if (!allowOffice) return task;
        return {
          ...task,
          allowSubtasks: true,
          subtasks: unfinishedOfficeSubtasksFrom([...current.today, ...current.tomorrow], nowIso, cryptoSafeId)
        };
      });
      return { ...current, today: [...remainingTasks, ...freshHabits] };
    });
  }

  function confirmTiming() {
    if (!timingTask) return;
    const startedAt = parseTodayTime(timingStart);
    const completedAt = parseTodayTime(timingEnd) || new Date();
    if (startedAt && completedAt.getTime() < startedAt.getTime()) {
      setTimingPreview('End time must be after start time');
      return;
    }
    const investedMinutes = startedAt ? Math.max(1, Math.round((completedAt.getTime() - startedAt.getTime()) / 60000)) : undefined;
    persist((current) => ({
      ...current,
      [timingScope]: current[timingScope].map((task) =>
        task.id === timingTask.id
          ? {
              ...task,
              done: true,
              startedAt: startedAt ? startedAt.toISOString() : undefined,
              completedAt: completedAt.toISOString(),
              investedMinutes,
              updatedAt: new Date().toISOString()
            }
          : task
      )
    }));
    appendActivity({
      id: activityId(),
      scope: timingScope,
      priority: timingTask.priority,
      taskText: timingTask.text,
      kind: 'completion',
      note: splitTaskNote(timingTask.note).note,
      points: taskWeight(timingTask),
      minutes: investedMinutes,
      startedAt: startedAt ? startedAt.toISOString() : undefined,
      completedAt: completedAt.toISOString(),
      createdAt: completedAt.toISOString()
    });
    if (timingScope === 'today' && targetTaskIds.includes(timingTask.id)) {
      setTargetTaskIds((current) => {
        const remaining = current.filter((taskId) => taskId !== timingTask.id);
        setTargetTaskMinutes((minutes) => {
          const remainingMinutes = { ...minutes };
          delete remainingMinutes[timingTask.id];
          return remainingMinutes;
        });
        if (!remaining.length) {
          setTargetEndAt('');
          setTargetRunning(false);
          setTargetRemainingMs(targetPlannedDurationMs);
          window.localStorage.removeItem(TARGET_NOTIFICATION_KEY);
        }
        markTargetChanged();
        return remaining;
      });
    }
    setTimingTask(null);
    setTimingScope('today');
    setTimingStart('');
    setTimingEnd('');
    setTimingPreview('-');
  }

  function openFailure(task: GoalTask) {
    setFailureTask(task);
    setFailureScope(scope);
    setFailureReason('Tired');
    setFailureNote('');
  }

  function saveFailure() {
    if (!failureTask) return;
    const now = new Date().toISOString();
    const noteInfo = splitTaskNote(failureTask.note);
    const failureDetails = [`Missed today: ${failureReason}`, failureNote.trim()].filter(Boolean).join(' - ');
    const tomorrowNote = [noteInfo.note, failureDetails].filter(Boolean).join(' | ');
    appendActivity({
      id: activityId(),
      scope: failureScope,
      priority: failureTask.priority,
      taskText: failureTask.text,
      kind: 'failure',
      reason: failureReason,
      note: failureNote.trim() || undefined,
      points: taskWeight(failureTask),
      createdAt: now
    });
    if (failureScope === 'today') {
      persist((current) => {
        const alreadyPlanned = current.tomorrow.some((task) => task.text.trim().toLowerCase() === failureTask.text.trim().toLowerCase());
        return {
          ...current,
          today: current.today.filter((task) => task.id !== failureTask.id),
          tomorrow: alreadyPlanned
            ? current.tomorrow
            : [
                ...current.tomorrow,
                {
                  ...makeTask(failureTask.text, composeTaskNote(tomorrowNote || undefined, noteInfo.dueTime), failureTask.priority),
                  subtasks: failureTask.subtasks,
                  allowSubtasks: failureTask.allowSubtasks
                }
              ]
        };
      });
      if (editing?.id === failureTask.id) resetDraft();
    }
    setFailureTask(null);
    setFailureScope('today');
    setFailureReason('Tired');
    setFailureNote('');
  }

  function deleteTask(taskId: string) {
    persist((current) => ({ ...current, [scope]: current[scope].filter((task) => task.id !== taskId) }));
    if (editing?.id === taskId) resetDraft();
  }

  function syncOfficeWorkAfterSubtasks(previous: GoalTask, updated: GoalTask) {
    // Chess is complete once all five subtasks are ticked; no hours are counted.
    if (isChessHabitText(updated.text)) {
      const complete = chessSubtasksComplete(updated.subtasks);
      const now = new Date().toISOString();
      if (complete && !previous.done) {
        return { task: { ...updated, done: true, completedAt: now, updatedAt: now }, flip: 'completion' as const };
      }
      if (!complete && previous.done && chessSubtasksComplete(previous.subtasks)) {
        return {
          task: { ...updated, done: false, startedAt: undefined, completedAt: undefined, investedMinutes: undefined, updatedAt: now },
          flip: 'undo' as const
        };
      }
      return { task: updated, flip: null as 'completion' | 'undo' | null };
    }
    if (!isOfficeWorkText(updated.text)) return { task: updated, flip: null as 'completion' | 'undo' | null };
    const complete = officeWorkSubtasksComplete(updated.subtasks);
    const now = new Date().toISOString();
    if (complete && !previous.done) {
      return { task: { ...updated, done: true, completedAt: now, updatedAt: now }, flip: 'completion' as const };
    }
    if (!complete && previous.done) {
      return {
        task: { ...updated, done: false, startedAt: undefined, completedAt: undefined, investedMinutes: undefined, updatedAt: now },
        flip: 'undo' as const
      };
    }
    return { task: updated, flip: null as 'completion' | 'undo' | null };
  }

  function mutateSubtasks(taskId: string, mutator: (task: GoalTask) => GoalTask) {
    const parentTask = store[scope].find((task) => task.id === taskId);
    if (!parentTask || !allowsSubtasks(parentTask)) return;
    const synced = syncOfficeWorkAfterSubtasks(parentTask, mutator(parentTask));
    persist((current) => ({
      ...current,
      [scope]: current[scope].map((task) => (task.id === taskId ? syncOfficeWorkAfterSubtasks(task, mutator(task)).task : task))
    }));
    if (!synced.flip) return;
    appendActivity({
      id: activityId(),
      scope,
      priority: synced.task.priority,
      taskText: synced.task.text,
      kind: synced.flip,
      note: splitTaskNote(synced.task.note).note,
      points: taskWeight(synced.task),
      completedAt: synced.flip === 'completion' ? synced.task.completedAt : undefined,
      createdAt: new Date().toISOString()
    });
  }

  function addSubtask(taskId: string) {
    const current = store.today.find((task) => task.id === taskId) || store.tomorrow.find((task) => task.id === taskId);
    if (current && isChessHabitText(current.text)) return;
    const text = subtaskDrafts[taskId]?.trim();
    if (!text) return;
    const now = new Date().toISOString();
    mutateSubtasks(taskId, (task) => ({
      ...task,
      subtasks: [...(task.subtasks || []), { id: cryptoSafeId(), text, done: false, updatedAt: now }],
      updatedAt: now
    }));
    setSubtaskDrafts((current) => ({ ...current, [taskId]: '' }));
  }

  // Same path as the Chess habit's own subtask ticks, but always on today's list.
  function toggleTodaySubtask(taskId: string, subtaskId: string) {
    const parentTask = store.today.find((task) => task.id === taskId);
    if (!parentTask || !allowsSubtasks(parentTask)) return;
    const toggle = (task: GoalTask): GoalTask => {
      const changedAt = new Date().toISOString();
      return {
        ...task,
        subtasks: (task.subtasks || []).map((subtask) =>
          subtask.id === subtaskId
            ? subtask.done
              ? { ...subtask, done: false, completedAt: undefined, updatedAt: changedAt }
              : { ...subtask, done: true, completedAt: changedAt, updatedAt: changedAt }
            : subtask
        ),
        updatedAt: changedAt
      };
    };
    const synced = syncOfficeWorkAfterSubtasks(parentTask, toggle(parentTask));
    persist((current) => ({
      ...current,
      today: current.today.map((task) => (task.id === taskId ? syncOfficeWorkAfterSubtasks(task, toggle(task)).task : task))
    }));
    if (!synced.flip) return;
    appendActivity({
      id: activityId(),
      scope: 'today',
      priority: synced.task.priority,
      taskText: synced.task.text,
      kind: synced.flip,
      note: splitTaskNote(synced.task.note).note,
      points: taskWeight(synced.task),
      completedAt: synced.flip === 'completion' ? synced.task.completedAt : undefined,
      createdAt: new Date().toISOString()
    });
  }

  function toggleSubtask(taskId: string, subtaskId: string) {
    mutateSubtasks(taskId, (task) => {
      const changedAt = new Date().toISOString();
      return {
        ...task,
        subtasks: (task.subtasks || []).map((subtask) =>
          subtask.id === subtaskId
            ? subtask.done
              ? { ...subtask, done: false, completedAt: undefined, updatedAt: changedAt }
              : { ...subtask, done: true, completedAt: changedAt, updatedAt: changedAt }
            : subtask
        ),
        updatedAt: changedAt
      };
    });
  }

  function deleteSubtask(taskId: string, subtaskId: string) {
    const current = store.today.find((task) => task.id === taskId) || store.tomorrow.find((task) => task.id === taskId);
    if (current && isChessHabitText(current.text)) return;
    const now = new Date().toISOString();
    mutateSubtasks(taskId, (task) => ({
      ...task,
      subtasks: (task.subtasks || []).filter((subtask) => subtask.id !== subtaskId),
      updatedAt: now
    }));
    setEditingSubtask((current) => (current?.taskId === taskId && current.subtaskId === subtaskId ? null : current));
  }

  function saveSubtaskText(taskId: string, subtaskId: string, rawText: string) {
    const current = store.today.find((task) => task.id === taskId) || store.tomorrow.find((task) => task.id === taskId);
    if (current && isChessHabitText(current.text)) {
      setEditingSubtask(null);
      return;
    }
    const text = rawText.trim();
    if (!text) {
      setEditingSubtask(null);
      return;
    }
    const now = new Date().toISOString();
    mutateSubtasks(taskId, (task) => ({
      ...task,
      subtasks: (task.subtasks || []).map((subtask) =>
        subtask.id === subtaskId && subtask.text !== text ? { ...subtask, text, updatedAt: now } : subtask
      ),
      updatedAt: now
    }));
    setEditingSubtask(null);
  }

  function resetAll() {
    if (!window.confirm('Reset SG Goals back to the starter tasks?')) return;
    setStore(starterStore);
    resetDraft();
  }

  async function copyBackup() {
    await navigator.clipboard.writeText(JSON.stringify(store, null, 2));
  }

  function downloadBackup() {
    const blob = new Blob([JSON.stringify(store, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `sg-goals-backup-${new Date().toISOString().slice(0, 10)}.json`;
    link.click();
    URL.revokeObjectURL(url);
  }

  function importBackup(file: File | undefined) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result)) as GoalsStore;
        setStore({
          today: parsed.today || [],
          weekly: parsed.weekly || [],
          weekend: parsed.weekend || [],
          monthly: parsed.monthly || [],
          yearly: parsed.yearly || [],
          tomorrow: parsed.tomorrow || []
        });
      } catch {
        alert('That backup file could not be imported.');
      }
    };
    reader.readAsText(file);
  }

  async function copyCoachingReport() {
  const todayTasks = store.today.map((task) => {
    const noteInfo = splitTaskNote(task.note);
    const subtaskText = allowsSubtasks(task) && task.subtasks?.length
      ? ` | Subtasks: ${task.subtasks.map((subtask) => `${subtask.done ? 'done' : 'pending'} ${subtask.text}`).join('; ')}`
      : '';
    return `${task.done ? 'Done' : 'Pending'} - ${task.text} (${taskWeight(task)} pts)${noteInfo.dueTime ? ` by ${noteInfo.dueTime}` : ''}${task.investedMinutes ? ` (${formatMinutes(task.investedMinutes)})` : ''}${subtaskText}`;
  });
    const scoreLines = analytics.scorecard.map((item) => {
      const meta = priorities[item.priority];
      return `${meta.label}: score ${item.score}, ${item.completions} done, ${item.failures} failed, ${formatMinutes(item.minutes) || '0m'} invested`;
    });
    const failureLines = analytics.failures.length
      ? analytics.failures.map((activity) => `${formatDateShort(activity.createdAt)} - ${activity.taskText} - ${activity.reason || 'Missed'}${activity.note ? ` - ${activity.note}` : ''}`)
      : ['No recent failures logged'];

    const report = [
      'SG Goals Coaching Report',
      `Date: ${new Date().toLocaleDateString()}`,
      '',
      `Overall score: ${overallScore}`,
      `Today completion: ${completion.done}/${completion.total} tasks, ${completion.donePoints}/${completion.totalPoints} points (${completion.pct}%)`,
      `Today misses: ${todayFocus.misses.length}`,
      `Today time invested: ${formatMinutes(todayFocus.minutes) || '0m'}`,
      yesterdaySummary.hadActivity
        ? `Yesterday: ${yesterdaySummary.completed} completed, ${yesterdaySummary.failures} missed, ${formatMinutes(yesterdaySummary.minutes) || '0m'} invested`
        : 'Yesterday: no activity recorded',
      `Current streak: ${streaks.current} day(s)`,
      `Best streak: ${streaks.best} day(s)`,
      `Day counter: ${dayCounter}`,
      `Weekly plan: Main=${weeklyPlan.mainGoal || 'Not set'}; Study=${weeklyPlan.studyPlan || 'Not set'}; Work=${weeklyPlan.workPlan || 'Not set'}; Health=${weeklyPlan.healthPlan || 'Not set'}; Notes=${weeklyPlan.notes || 'None'}`,
      `Strike counts: O=${strikeCounts.o}, L=${strikeCounts.l}, M=${strikeCounts.m}, Meditation=${strikeCounts.meditation}, Language learn=${strikeCounts.language}, Gym=${strikeCounts.gym}, Book reading (once a week on Saturday${isBookReadingDay(currentDateKey) ? '; scheduled today' : '; off today'})=${strikeCounts.book}, Communication practice (once a week, any day Mon-Sun)${communicationWeekStatus(activities.filter((a) => a.scope === 'today'), currentDateKey).doneThisWeek ? '; done this week' : '; pending this week'})=${strikeCounts.communicationPractice}, Chess=${strikeCounts.study2}, Office work=${strikeCounts.officeWork2}, Wake up before 8=${strikeCounts.sleep}, No Social Media=${strikeCounts.noSocial}, Manifestation=${strikeCounts.manifest}`,
      `Next target (${formatMinutes(targetDurationMinutes)} timer): ${
        targetTasks.length
          ? targetTasks.map((task) => `${task.text}${targetTaskMinutes[task.id] ? ` (${targetTaskMinutes[task.id]}m)` : ''}`).join(', ')
          : 'Not selected'
      }`,
      '',
      'Scorecard',
      ...scoreLines,
      '',
      'Today tasks',
      ...todayTasks,
      '',
      'Recent failures',
      ...failureLines,
      '',
      '7-day failure patterns',
      ...(failurePatterns.length ? failurePatterns.map((item) => `${item.reason}: ${item.count}`) : ['No failure patterns yet']),
      '',
      'Please coach me: identify my pattern, biggest bottleneck, and the next 3 actions for tomorrow.'
    ].join('\n');

    await navigator.clipboard.writeText(report);
    setReportCopied(true);
    window.setTimeout(() => setReportCopied(false), 1800);
  }

  function resetExpenseDraft(kind: MoneyKind = expenseDraft.kind) {
    setExpenseDraft({ id: '', dateKey: wakeDateKey, amount: '', category: kind === 'received' ? 'Salary' : 'Food', note: '', kind });
    setExpenseMessage('');
  }

  function editExpense(expense: ExpenseEntry) {
    setExpenseDraft({
      id: expense.id,
      dateKey: expense.dateKey,
      amount: String(expense.amountPaise / 100),
      category: expense.category,
      note: expense.note,
      kind: expense.kind === 'received' ? 'received' : 'spent'
    });
    setExpenseMessage(isReceived(expense) ? 'Editing saved income entry.' : 'Editing saved entry.');
  }

  async function saveBudgetLimit() {
    const limitPaise = budgetLimitFromRupees(budgetDraft);
    if (limitPaise === null) {
      setBudgetEditMessage('Enter a budget between ₹1,000 and ₹1,00,00,000.');
      return;
    }
    setBudgetSaving(true);
    setBudgetEditMessage('');
    try {
      const response = await fetch('/api/goals/expenses/budget', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ limitRupees: limitPaise / 100 })
      });
      const data = (await response.json()) as { budget?: ExpenseBudget; error?: string };
      if (!response.ok || !data.budget) throw new Error(data.error || 'Could not save the budget.');
      setExpenseBudget(parseExpenseBudgetNote(JSON.stringify(data.budget)));
      setBudgetDraft('');
      setBudgetEditMessage(`Budget set to ${formatBudgetRupees(limitPaise)}.`);
    } catch (error) {
      setBudgetEditMessage(error instanceof Error ? error.message : 'Could not save the budget.');
    } finally {
      setBudgetSaving(false);
    }
  }

  async function saveExpense() {
    const amountPaise = amountToPaise(expenseDraft.amount);
    const monthStart = expenseCycleKey(wakeDateKey);
    if (amountPaise === null || expenseDraft.dateKey < monthStart || expenseDraft.dateKey > wakeDateKey) {
      setExpenseMessage(`Choose today or an earlier date in this spending month (${expenseCycleLabel(monthStart)}) and enter an amount above zero.`);
      return;
    }
    setExpenseSaving(true);
    setExpenseMessage('');
    const id = expenseDraft.id || `__expense__:${cryptoSafeId()}`;
    try {
      const response = await fetch('/api/goals/expenses', {
        method: expenseDraft.id ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ expense: { ...expenseDraft, id } })
      });
      const data = (await response.json()) as { expense?: ExpenseEntry; error?: string };
      if (!response.ok || !data.expense) throw new Error(data.error || 'Could not save spending entry.');
      setExpenses((current) => [data.expense!, ...current.filter((expense) => expense.id !== data.expense!.id)]);
      resetExpenseDraft();
      const label = expenseDraft.kind === 'received' ? 'Income entry' : 'Spending entry';
      setExpenseMessage(expenseDraft.id ? `${label} updated.` : `${label} saved.`);
    } catch (error) {
      setExpenseMessage(error instanceof Error ? error.message : 'Could not save spending entry.');
    } finally {
      setExpenseSaving(false);
    }
  }

  async function deleteExpense(expense: ExpenseEntry) {
    if (!window.confirm(`Delete ${isReceived(expense) ? 'received ' : ''}${formatRupees(expense.amountPaise)} from ${expense.dateKey}?`)) return;
    setExpenseSaving(true);
    try {
      const response = await fetch(`/api/goals/expenses?id=${encodeURIComponent(expense.id)}`, { method: 'DELETE' });
      if (!response.ok) {
        const data = (await response.json()) as { error?: string };
        throw new Error(data.error || 'Could not delete spending entry.');
      }
      setExpenses((current) => current.filter((item) => item.id !== expense.id));
      if (expenseDraft.id === expense.id) resetExpenseDraft();
      setExpenseMessage(isReceived(expense) ? 'Income entry deleted.' : 'Spending entry deleted.');
    } catch (error) {
      setExpenseMessage(error instanceof Error ? error.message : 'Could not delete spending entry.');
    } finally {
      setExpenseSaving(false);
    }
  }

  function logIntentionalRest(task: GoalTask) {
    if (restedTaskTexts.has(task.text)) return;
    const now = new Date().toISOString();
    appendActivity({
      id: cryptoSafeId(),
      scope: 'today',
      priority: task.priority,
      taskText: task.text,
      kind: 'rest',
      reason: 'Intentional rest',
      note: 'Planned recovery; task remains available to complete.',
      points: 0,
      createdAt: now
    });
  }

  function chatGptPriorityReviewUrl(period: 'day' | 'week' | 'month') {
    const prompt = `Use the SG Goals get_priority_review tool for my ${period}. Read the complete task context, activity history, notes, missed reasons, and weekly/yearly planning context returned by the tool. Analyze my progress, missed priorities, consistency risks, and the highest-value improvements while keeping my yearly, monthly, weekly, and daily priorities aligned.`;
    return `https://chatgpt.com/?q=${encodeURIComponent(prompt)}`;
  }

  const completedInCurrentScope = scope === 'today' || scope === 'weekend' ? activeTasks.filter((task) => task.done) : [];

  const groupedToday = TODAY_PRIORITY_ORDER.map((priority) => {
    const sectionTasks = activeTasks
      .filter((task) => {
        const effectivePriority = isHabitTask(task.text) ? habitPriority(task.text) : task.priority;
        return effectivePriority === priority && !restedTaskTexts.has(task.text) && !isMustFollowRule(task.text);
      })
      .sort((a, b) => habitOrderIndex(a.text, habitTasksFor(currentDateKey)) - habitOrderIndex(b.text, habitTasksFor(currentDateKey)));
    return {
      id: priority,
      title: priorities[priority].label,
      sub: priority === 'health'
        ? 'Priority 1 · gym, meditation, eye care, sleep, habits'
        : priority === 'career'
          ? 'Priority 2 · chess study + office work'
          : priority === 'communication'
            ? 'Priority 3 · book read + speaking practice'
            : priority === 'other'
              ? 'Priority 4 · money tracker is on Monthly; leftover codes'
              : 'Looks routines',
      color: priorities[priority].color,
      tasks: sectionTasks.filter((task) => !task.done),
      done: sectionTasks.filter((task) => task.done).length,
      total: sectionTasks.length
    };
  }).filter((group) => group.total > 0 || group.id === 'health' || group.id === 'career' || group.id === 'communication');

  const restedTasks = activeTasks.filter((task) => !task.done && restedTaskTexts.has(task.text));
  const mustFollowRuleTasks = activeTasks
    .filter((task) => isMustFollowRule(task.text) && !restedTaskTexts.has(task.text))
    .sort((a, b) => habitOrderIndex(a.text, habitTasksFor(currentDateKey)) - habitOrderIndex(b.text, habitTasksFor(currentDateKey)));
  const mustFollowRulesGroup = {
    id: 'must-follow-rules',
    title: 'Must-follow rules',
    sub: 'Tick these every day · missed if left unticked',
    color: '#f97316',
    tasks: mustFollowRuleTasks.filter((task) => !task.done),
    done: mustFollowRuleTasks.filter((task) => task.done).length,
    total: mustFollowRuleTasks.length
  };
  const todayDisplayGroups = [
    mustFollowRulesGroup,
    ...groupedToday,
    ...(restedTasks.length
      ? [{
          id: 'intentional-rest',
          title: 'Intentional Rest',
          sub: 'Zero points · still available to complete today',
          color: '#4f8ef7',
          tasks: restedTasks,
          done: 0,
          total: restedTasks.length
        }]
      : [])
  ];

  const tomorrowTasks = store.tomorrow
    .map((task) => ({ task, noteInfo: splitTaskNote(task.note) }))
    .sort((a, b) => (a.noteInfo.dueTime || '99:99').localeCompare(b.noteInfo.dueTime || '99:99'));

  const groupedPriority = (Object.keys(priorities) as Priority[]).map((priority) => ({
    id: priority,
    title: priorities[priority].label,
    sub: 'Priority group',
    color: priorities[priority].color,
    tasks: activeTasks.filter((task) => task.priority === priority),
    done: activeTasks.filter((task) => task.priority === priority && task.done).length,
    total: activeTasks.filter((task) => task.priority === priority).length
  }));

  const weekendGroups = [
    {
      id: 'weekend-work',
      title: 'Weekend work',
      sub: 'Write down all your weekend work',
      color: '#4f8ef7',
      tasks: activeTasks.filter((task) => !task.done),
      done: activeTasks.filter((task) => task.done).length,
      total: activeTasks.length
    }
  ];

  const taskGroups = scope === 'today' ? todayDisplayGroups : scope === 'weekend' ? weekendGroups : groupedPriority;

  const sideMissLog = (scope === 'today' ? todayFocus.misses : analytics.failures).filter((activity) => !isAutoHabitMiss(activity));
  const sideMissLogTitle = scope === 'today' ? 'Today miss log' : '7-day miss log';
  const taskSyncLabel = syncState === 'saved' ? 'Tasks synced' : syncState === 'saving' ? 'Tasks saving' : syncState === 'loading' ? 'Tasks loading' : syncState === 'error' ? 'Tasks save failed' : 'Tasks local';
  const timerSyncLabel =
    timerSyncState === 'saved'
      ? 'Timer synced'
      : timerSyncState === 'saving'
        ? 'Timer saving'
        : timerSyncState === 'conflict'
          ? 'Timer conflict'
          : timerSyncState === 'loading'
            ? 'Timer loading'
            : timerSyncState === 'error'
              ? 'Timer save failed'
              : 'Timer local';
  const syncSummary =
    syncState === 'error' || timerSyncState === 'error'
      ? 'Cloud save failed. Browser backup is still active.'
      : timerSyncState === 'conflict'
        ? 'Newer timer data found in another browser.'
        : syncState === 'saved' && timerSyncState === 'saved'
          ? `Tasks and timer synced. Last saved ${formatRelativeTime(lastSavedAt, timerNow)}.`
          : syncState === 'saving' || timerSyncState === 'saving'
            ? 'Saving tasks and timer to Supabase...'
            : syncState === 'local' || timerSyncState === 'local'
              ? 'Browser backup active. Supabase sync is not available.'
              : 'Loading your saved goals...';

  function renderFailurePatternsSection(title: string, subtitle: string, data: AnalyticsWindow, patterns: Array<{ reason: string; count: number }>) {
    const visibleFailures = data.failures.filter((activity) => !isAutoHabitMiss(activity));

    return (
      <section className="mx-auto max-w-4xl px-5 pb-2">
        <div className="rounded-xl border border-[#1a1a30] bg-[#0f0f1d] p-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-[10px] font-bold uppercase tracking-[.22em] text-[#52527a]">{title}</p>
              <h2 className="mt-1 text-sm font-bold text-[#e8e8f5]">{subtitle}</h2>
            </div>
            <div className="rounded-lg bg-[#ff6b6b18] p-2 text-[#ff6b6b]">
              <AlertTriangle className="h-5 w-5" />
            </div>
          </div>
          <div className="mt-4 grid gap-3 md:grid-cols-[.8fr,1.2fr]">
            <div className="rounded-xl border border-[#1a1a30] bg-[#13132a] p-3">
              <p className="text-[10px] font-bold uppercase tracking-[.2em] text-[#52527a]">Reasons</p>
              <div className="mt-3 space-y-2">
                {patterns.length ? (
                  patterns.map((item) => (
                    <div key={item.reason} className="flex items-center justify-between rounded-lg border border-[#1a1a30] bg-[#0f0f1d] px-3 py-2 text-xs">
                      <span className="text-[#8b8bb3]">{item.reason}</span>
                      <span className="font-bold text-[#ff6b6b]">{item.count}</span>
                    </div>
                  ))
                ) : (
                  <div className="rounded-lg border border-dashed border-[#1a1a30] px-3 py-4 text-center text-[11px] text-[#52527a]">
                    No misses in this period.
                  </div>
                )}
              </div>
            </div>
            <div className="rounded-xl border border-[#1a1a30] bg-[#13132a] p-3">
              <p className="text-[10px] font-bold uppercase tracking-[.2em] text-[#52527a]">Pattern log</p>
              <div className="mt-3 space-y-2">
                {visibleFailures.length ? (
                  visibleFailures.map((activity) => (
                    <div key={activity.id} className="rounded-lg border border-[#1a1a30] bg-[#0f0f1d] px-3 py-2">
                      <p className="text-sm text-[#e8e8f5]">{activity.taskText}</p>
                      <p className="mt-1 text-[11px] text-[#8b8bb3]">
                        {activity.reason || 'Missed'}
                        {activity.note ? ` - ${activity.note}` : ''}
                        {' - '}
                        {formatDateShort(activity.createdAt)}
                      </p>
                    </div>
                  ))
                ) : (
                  <div className="rounded-lg border border-dashed border-[#1a1a30] px-3 py-4 text-center text-[11px] text-[#52527a]">
                    Nothing to review yet.
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </section>
    );
  }

  function renderHabitMissCountsSection(
    title: string,
    subtitle: string,
    insights: ReturnType<typeof buildHabitInsights>,
    options?: { showManualCheck?: boolean; summaryLabel?: string }
  ) {
    const counts = insights.currentMisses;
    const totalMisses = counts.reduce((total, item) => total + item.count, 0);
    const summaryTop = insights.summary.topMissed.map((item) => item.label).join(', ') || 'None';
    return (
      <section className="mx-auto max-w-4xl px-5 pb-2">
        <div className="rounded-xl border border-[#1a1a30] bg-[#0f0f1d] p-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-[10px] font-bold uppercase tracking-[.22em] text-[#52527a]">{title}</p>
              <h2 className="mt-1 text-sm font-bold text-[#e8e8f5]">{subtitle}</h2>
            </div>
            <div className="rounded-lg bg-[#f7a04f15] px-3 py-2 text-sm font-bold text-[#f7a04f]">{totalMisses}</div>
          </div>
          {options?.showManualCheck ? (
            <button
              onClick={runHabitMissCheckNow}
              disabled={habitCheckState === 'running'}
              className="mt-4 w-full rounded-lg border border-[#4f8ef740] px-3 py-2 text-xs font-bold text-[#4f8ef7] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {habitCheckState === 'running'
                ? 'Running 3 AM check...'
                : habitCheckState === 'done'
                  ? '3 AM check complete'
                  : habitCheckState === 'error'
                    ? 'Check failed - tap to retry'
                    : 'Run 3 AM check now'}
            </button>
          ) : null}
          <div className="mt-4 rounded-xl border border-[#1a1a30] bg-[#13132a] p-3">
            <p className="text-[10px] font-bold uppercase tracking-[.2em] text-[#52527a]">{options?.summaryLabel || 'Previous reset summary'}</p>
            <div className="mt-3 grid gap-2 md:grid-cols-3">
              <div className="rounded-lg border border-[#1a1a30] bg-[#0f0f1d] px-3 py-2">
                <p className="text-[10px] text-[#52527a]">Total misses</p>
                <p className="mt-1 text-lg font-bold text-[#ff6b6b]">{insights.summary.total}</p>
              </div>
              <div className="rounded-lg border border-[#1a1a30] bg-[#0f0f1d] px-3 py-2">
                <p className="text-[10px] text-[#52527a]">Top missed</p>
                <p className="mt-1 text-xs font-bold text-[#f7a04f]">{summaryTop}</p>
              </div>
              <div className="rounded-lg border border-[#1a1a30] bg-[#0f0f1d] px-3 py-2">
                <p className="text-[10px] text-[#52527a]">Best / weakest</p>
                <p className="mt-1 text-xs font-bold text-[#8b8bb3]">
                  {(insights.summary.bestHabit?.label || 'None')} / {(insights.summary.weakestHabit?.label || 'None')}
                </p>
              </div>
            </div>
          </div>
          <div className="mt-4 grid gap-2 md:grid-cols-2">
            {counts.length ? (
              counts.map((item) => (
                <div key={item.label} className="flex items-center justify-between gap-3 rounded-lg border border-[#1a1a30] bg-[#13132a] px-3 py-2">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-[#e8e8f5]">{item.label}</p>
                    <p className="mt-1 text-[11px] text-[#8b8bb3]">Last missed {formatDateShort(item.lastMissedAt)}</p>
                  </div>
                  <span className="shrink-0 rounded-full bg-[#ff6b6b18] px-2 py-1 text-xs font-bold text-[#ff6b6b]">{item.count}</span>
                </div>
              ))
            ) : (
              <div className="rounded-lg border border-dashed border-[#1a1a30] px-3 py-5 text-center text-xs text-[#52527a] md:col-span-2">
                No auto-counted habit misses in this period.
              </div>
            )}
          </div>
          {insights.trend.length ? (
            <div className="mt-4 rounded-xl border border-[#1a1a30] bg-[#13132a] p-3">
              <p className="text-[10px] font-bold uppercase tracking-[.2em] text-[#52527a]">Habit missed trend</p>
              <div className="mt-3 grid gap-2 md:grid-cols-2">
                {insights.trend.slice(0, 8).map((item) => {
                  const delta = item.current - item.previous;
                  const tone = delta < 0 ? 'text-[#00d97e]' : delta > 0 ? 'text-[#ff6b6b]' : 'text-[#8b8bb3]';
                  const label = delta < 0 ? 'Improving' : delta > 0 ? 'Needs attention' : 'Same';
                  return (
                    <div key={item.label} className="rounded-lg border border-[#1a1a30] bg-[#0f0f1d] px-3 py-2">
                      <div className="flex items-center justify-between gap-2">
                        <p className="truncate text-sm font-bold text-[#e8e8f5]">{item.label}</p>
                        <span className={`text-[11px] font-bold ${tone}`}>{label}</span>
                      </div>
                      <p className="mt-1 text-[11px] text-[#8b8bb3]">Missed {item.previous} previous, {item.current} now</p>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : null}
          {insights.health.length ? (
            <div className="mt-4 rounded-xl border border-[#1a1a30] bg-[#13132a] p-3">
              <p className="text-[10px] font-bold uppercase tracking-[.2em] text-[#52527a]">Habit health score</p>
              <div className="mt-3 grid gap-2 md:grid-cols-2">
                {insights.health.slice(0, 8).map((item) => (
                  <div key={item.label} className="rounded-lg border border-[#1a1a30] bg-[#0f0f1d] px-3 py-2">
                    <div className="flex items-center justify-between gap-2">
                      <p className="truncate text-sm font-bold text-[#e8e8f5]">{item.label}</p>
                      <span className={`text-sm font-bold ${(item.score || 0) >= 80 ? 'text-[#00d97e]' : (item.score || 0) >= 50 ? 'text-[#f7a04f]' : 'text-[#ff6b6b]'}`}>
                        {item.score ?? 0}%
                      </span>
                    </div>
                    <div className="mt-2 h-2 overflow-hidden rounded-full bg-[#1a1a30]">
                      <div className="h-full rounded-full bg-[#00d97e]" style={{ width: `${item.score ?? 0}%` }} />
                    </div>
                    <p className="mt-1 text-[11px] text-[#8b8bb3]">{item.done} completed / {item.missed} missed</p>
                  </div>
                ))}
              </div>
            </div>
          ) : null}
          <p className="mt-3 text-[11px] text-[#52527a]">Auto counted at 3:00 AM IST from the previous day&apos;s incomplete Habit tasks.</p>
        </div>
      </section>
    );
  }

  function renderScopeCompletionCard(title: string, subtitle: string, data: ReturnType<typeof buildScopeCompletion>) {
    return (
      <section className="mx-auto max-w-4xl px-5 pb-4">
        <div className="rounded-xl border border-[#1a1a30] bg-[#0f0f1d] p-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-[10px] font-bold uppercase tracking-[.22em] text-[#52527a]">{title}</p>
              <h2 className="mt-1 text-sm font-bold text-[#e8e8f5]">{subtitle}</h2>
            </div>
            <div className="rounded-lg bg-[#00d97e15] px-3 py-2 text-sm font-bold text-[#00d97e]">{data.pct}%</div>
          </div>
          <div className="mt-4 grid gap-2 md:grid-cols-3">
            <div className="rounded-lg border border-[#1a1a30] bg-[#13132a] px-3 py-2">
              <p className="text-[10px] text-[#52527a]">Completed points</p>
              <p className="mt-1 text-xl font-bold text-[#00d97e]">{data.donePoints}/{data.totalPoints}</p>
            </div>
            <div className="rounded-lg border border-[#1a1a30] bg-[#13132a] px-3 py-2">
              <p className="text-[10px] text-[#52527a]">Completed tasks</p>
              <p className="mt-1 text-xl font-bold text-[#e8e8f5]">{data.done}/{data.total}</p>
            </div>
            <div className="rounded-lg border border-[#1a1a30] bg-[#13132a] px-3 py-2">
              <p className="text-[10px] text-[#52527a]">Remaining points</p>
              <p className="mt-1 text-xl font-bold text-[#f7a04f]">{Math.max(0, data.totalPoints - data.donePoints)}</p>
            </div>
          </div>
          <div className="mt-3 h-2 overflow-hidden rounded-full bg-[#1a1a30]">
            <div className="h-full rounded-full bg-[#00d97e] transition-all" style={{ width: `${data.pct}%` }} />
          </div>
        </div>
      </section>
    );
  }

  function renderMustTaskFocusTracker() {
    const targetDay = mustFocusProgress.today;
    return (
      <section className="mt-3 rounded-xl border border-[#1a1a30] bg-[#0f0f1d] p-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-[.18em] text-[#52527a]">Must-task focus time</p>
            <p className="mt-1 text-xs text-[#8b8bb3]">Run one or several stopwatches together. Overlapping time counts once in Real focus.</p>
          </div>
          <Clock className="h-4 w-4 text-[#4f8ef7]" />
        </div>
        <div className="mt-3 flex flex-wrap gap-2 text-[10px] font-bold">
          <span className="rounded-full border border-[#4f8ef740] bg-[#4f8ef712] px-2 py-1 text-[#4f8ef7]">
            Real focus {formatMinutes(todayFocus.focusMinutes) || '0m'}
          </span>
          <span className="rounded-full border border-[#ffd16640] bg-[#ffd16612] px-2 py-1 text-[#ffd166]">
            Combined tasks {formatMinutes(dailyPriorityFocus.filter((item) => !UNTIMED_FOCUS_CODES.includes(item.code)).reduce((total, item) => total + item.minutes, 0)) || '0m'}
          </span>
          {activeMustTaskFocus.length ? (
            <span className="rounded-full border border-[#00d97e40] bg-[#00d97e12] px-2 py-1 text-[#00d97e]">
              {activeMustTaskFocus.length} active · real {formatElapsed(mustTaskRealLiveMs)} · combined {formatElapsed(mustTaskCombinedLiveMs)}
            </span>
          ) : null}
        </div>
        <div className="mt-4 border-y border-[#24243e] py-4" aria-label="Main target streak by completion">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full border-4" style={{ borderColor: mainTargetToday.complete ? '#00d97e' : '#f7a04f', color: mainTargetToday.complete ? '#00d97e' : '#f7a04f' }}>
                <Flame className="h-7 w-7" aria-hidden="true" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-[#e8e8f5]">Main target streak</h3>
                <p className="text-2xl font-bold text-[#e8e8f5]">{mainTargetProgress.current} <span className="text-xs font-normal text-[#8b8bb3]">{mainTargetProgress.current === 1 ? 'day' : 'days'}</span></p>
                <p className="text-[10px] text-[#8b8bb3]">Best: {mainTargetProgress.best} {mainTargetProgress.best === 1 ? 'day' : 'days'}</p>
              </div>
            </div>
            <div className="text-left sm:text-right">
              <p className="text-xs font-bold" style={{ color: mainTargetToday.complete ? '#00d97e' : '#f7a04f' }}>{mainTargetToday.met}/{mainTargetToday.total} main targets done today</p>
              <p className="mt-1 text-[10px] text-[#8b8bb3]">{mainTargetToday.complete ? 'Day achieved' : mainTargetProgress.current ? 'Streak pending today' : 'In progress'}</p>
            </div>
          </div>
          <div className="mt-4 grid grid-cols-2 gap-2">
            <div className="border-l-2 border-[#c084fc] pl-3">
              <p className="text-[10px] font-bold uppercase tracking-[.12em] text-[#8b8bb3]">Days achieved</p>
              <p className="mt-1 text-lg font-bold text-[#c084fc]">{mainTargetProgress.achievedDays}/{mainTargetProgress.trackedDays} · {mainTargetProgress.achievedDaysPercent}%</p>
            </div>
            <div className="border-l-2 border-[#4f8ef7] pl-3">
              <p className="text-[10px] font-bold uppercase tracking-[.12em] text-[#8b8bb3]">Today</p>
              <p className="mt-1 text-lg font-bold text-[#4f8ef7]">{mainTargetToday.met} / {mainTargetToday.total}</p>
              <p className="text-[10px] font-bold text-[#8b8bb3]">{mainTargetToday.total ? Math.floor((mainTargetToday.met / mainTargetToday.total) * 100) : 0}% complete</p>
            </div>
          </div>
          <p className="mt-3 text-[10px] text-[#8b8bb3]">Chess (all 5 subtasks) daily · Communication practice on Sundays · counted by completion, no time</p>
          <div className="mt-3 grid grid-cols-[repeat(14,minmax(0,1fr))] gap-1" role="img" aria-label="Last 14 days of main-target completion">
            {mainTargetProgress.history.map((day) => {
              const dayPct = day.total ? Math.floor((day.met / day.total) * 100) : 0;
              const summary = `${day.dateKey}: ${day.tracked ? `${day.met}/${day.total} main targets done. ${day.scheduled.map((code) => `${mainTargetLabel(code)}: ${day.done.includes(code) ? 'done' : 'not done'}`).join('; ')}` : 'Before target tracking began'}`;
              return (
                <div key={day.dateKey} title={summary} aria-label={summary} className="min-w-0">
                  <div className={`relative h-20 overflow-hidden rounded-sm border ${day.dateKey === focusTargetDateKey ? 'border-[#8b8bb3]' : 'border-[#24243e]'} ${day.tracked ? 'bg-[#1a1a30]' : 'bg-transparent'}`}>
                    <div className="absolute inset-x-0 bottom-0 transition-[height]" style={{ height: `${dayPct}%`, background: day.complete ? '#00d97e' : '#4f8ef7' }} />
                    {day.tracked ? <span className={`absolute inset-x-0 top-2 z-10 text-center text-[7px] font-bold sm:text-[9px] ${day.complete ? 'text-[#07070f]' : 'text-[#e8e8f5]'}`}>{day.met}/{day.total}</span> : null}
                  </div>
                  <p className="mt-1 text-center text-[9px] text-[#8b8bb3]">{Number(day.dateKey.slice(-2))}</p>
                </div>
              );
            })}
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] text-[#8b8bb3]">
            <span className="flex items-center gap-1"><span className="h-2 w-2 bg-[#00d97e]" />All main targets done</span>
            <span className="flex items-center gap-1"><span className="h-2 w-2 bg-[#4f8ef7]" />Partial</span>
            <span>Since Sep 4, 2026</span>
          </div>
        </div>
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          {dailyPriorityFocus.filter((item) => !UNTIMED_FOCUS_CODES.includes(item.code)).map((item) => {
            if (item.code === 'GYM') return <DailySteps key={item.code} dateKey={focusTargetDateKey} done={Boolean(item.task?.done)} onComplete={() => { if (item.task) completeMeasuredTask(item.task, 'GYM'); }} />;
            const sharePct = todayFocus.focusMinutes ? Math.min(100, Math.round((item.minutes / todayFocus.focusMinutes) * 100)) : 0;
            const targetCode = (MUST_FOCUS_TARGET_CODES as readonly string[]).includes(item.code) ? item.code as MustFocusTargetCode : null;
            const targetMinutes = targetCode ? targetDay.targets[targetCode] : null;
            const targetMet = targetMinutes !== null && item.minutes >= targetMinutes;
            const progressPct = targetMinutes ? Math.min(100, Math.floor(item.minutes / targetMinutes * 100)) : sharePct;
            const unavailable = !item.task;
            return (
              <div key={item.code} className="rounded-lg border border-[#24243e] bg-[#13132a] p-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="break-words text-xs font-bold text-[#e8e8f5]">{item.label}</p>
                    <p className="mt-1 text-lg font-bold" style={{ color: item.color }}>{formatMinutes(item.minutes) || '0m'}{targetMinutes ? <span className="text-xs font-normal text-[#8b8bb3]"> / {formatMinutes(targetMinutes)}</span> : null}</p>
                    {item.isActive ? <p className="mt-0.5 font-mono text-[10px] text-[#00d97e]">+ {formatElapsed(item.liveElapsedMs)} live</p> : null}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      if (item.isActive && item.task) finishMustTaskStopwatch(item.code, item.task);
                      else if (item.task) startMustTaskStopwatch(item.code);
                    }}
                    disabled={focusResetCode === item.code || (item.isActive ? item.liveElapsedMs < 1000 : unavailable)}
                    className={`shrink-0 rounded-lg border px-2.5 py-2 text-[10px] font-bold ${
                      item.isActive
                        ? 'border-[#00d97e40] bg-[#00d97e18] text-[#00d97e] disabled:opacity-40'
                        : unavailable
                          ? 'cursor-not-allowed border-[#1a1a30] text-[#38385a]'
                          : 'border-[#4f8ef740] bg-[#4f8ef715] text-[#4f8ef7]'
                    }`}
                  >
                    {item.isActive ? 'Finish focus' : item.task?.done ? 'Start extra focus' : item.task ? 'Start' : 'Unavailable'}
                  </button>
                </div>
                <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-[#1a1a30]">
                  <div className="h-full rounded-full transition-[width]" style={{ width: `${progressPct}%`, background: targetMet ? '#00d97e' : item.color }} />
                </div>
                {targetMinutes && targetCode ? (
                  <>
                    <p className="mt-1 text-[10px] font-bold" style={{ color: targetMet ? '#00d97e' : '#8b8bb3' }}>{targetMet ? 'Target met' : `${formatMinutes(Math.max(0, targetMinutes - item.minutes))} remaining`} · {progressPct}%</p>
                    <p className="mt-1 text-[9px] text-[#8b8bb3]">Weekdays {formatMinutes(MUST_FOCUS_WEEKDAY_MINUTES[targetCode])} · Weekends {formatMinutes(MUST_FOCUS_WEEKEND_MINUTES[targetCode])}</p>
                  </>
                ) : <p className="mt-1 text-[9px] text-[#8b8bb3]">{sharePct}% of real completed focus · no daily time target</p>}
                <button type="button" disabled={focusResetCode !== null || extraFocusSaving || Boolean(extraFocusPendingRef.current)} onClick={() => {
                  setExtraFocusCode(item.code); setExtraMinutesDraft(''); setExtraFocusMessage('');
                }} className="mt-3 rounded-lg border border-[#4f8ef740] px-3 py-2 text-xs font-bold text-[#4f8ef7] disabled:opacity-40">
                  Add time to {item.label}
                </button>
                <button type="button" disabled={focusResetSaving || Boolean(focusResetPendingRef.current) || extraFocusSaving || Boolean(extraFocusPendingRef.current)}
                  onClick={() => { setFocusResetCode(item.code); setExtraFocusCode(null); setExtraFocusMessage(''); }}
                  className="ml-2 mt-3 rounded-lg border border-[#ff6b6b44] px-3 py-2 text-xs font-bold text-[#ff6b6b] disabled:opacity-40">
                  Reset time
                </button>
                <button type="button" disabled={!item.task || item.task.done || item.isActive || focusResetSaving || Boolean(focusResetPendingRef.current)}
                  onClick={() => { if (item.task) openMustTaskCompletion(item.task); }}
                  className="ml-2 mt-3 rounded-lg border border-[#00d97e40] px-3 py-2 text-xs font-bold text-[#00d97e] disabled:opacity-40">
                  {item.task?.done ? 'Task complete' : 'Complete task'}
                </button>
                {focusResetCode === item.code ? (
                  <div className="mt-3 space-y-2 rounded-lg border border-[#ff6b6b44] p-3">
                    <p className="text-xs text-[#e8e8f5]">Reset {item.label} to 0 for today and stop its timer? Weekly, monthly and yearly time totals will update. Points and earlier days stay unchanged.</p>
                    <button type="button" disabled={focusResetSaving} onClick={() => void resetMustTaskTime(item.code)}
                      className="rounded-lg bg-[#ff6b6b] px-3 py-2 text-xs font-bold text-[#07070f] disabled:opacity-40">
                      {focusResetSaving ? 'Resetting…' : focusResetPendingRef.current ? 'Retry reset' : 'Reset to 0'}
                    </button>
                    <button type="button" disabled={focusResetSaving || Boolean(focusResetPendingRef.current)} onClick={() => setFocusResetCode(null)}
                      className="ml-2 px-3 py-2 text-xs text-[#8b8bb3] disabled:opacity-40">Cancel</button>
                  </div>
                ) : null}
                {extraFocusCode === item.code ? (
                  <form className="mt-3 space-y-2" onSubmit={(event) => { event.preventDefault(); void saveExtraFocus(); }}>
                    <label className="block text-xs text-[#e8e8f5]">
                      Extra minutes worked
                      <input type="number" min="1" max="1440" step="1" required value={extraMinutesDraft}
                        disabled={extraFocusSaving || Boolean(extraFocusPendingRef.current)}
                        onChange={(event) => setExtraMinutesDraft(event.target.value)}
                        className="mt-1 block w-full rounded-lg border border-[#24243e] bg-[#0f0f1d] px-3 py-2 text-sm" />
                    </label>
                    <p className="text-[11px] text-[#8b8bb3]">Added to today ({focusTargetDateKey}). Enter only time you have not already recorded. Task points stay unchanged.</p>
                    <button type="submit" disabled={extraFocusSaving} className="rounded-lg bg-[#4f8ef7] px-3 py-2 text-xs font-bold text-white disabled:opacity-40">
                      {extraFocusSaving ? 'Saving…' : extraFocusPendingRef.current ? 'Retry save' : 'Save time'}
                    </button>
                  </form>
                ) : null}
              </div>
            );
          })}
        </div>
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          {(() => {
            const chessTask = store.today.find((task) => isChessHabitText(task.text)) || null;
            const chessDone = Boolean(chessTask && (chessTask.done || chessSubtasksComplete(chessTask.subtasks)));
            const subtasks = chessTask?.subtasks || [];
            const doneCount = subtasks.filter((subtask) => subtask.done).length;
            return (
              <div className="rounded-lg border border-[#24243e] bg-[#13132a] p-3 text-xs text-[#e8e8f5]">
                <div className="flex items-start justify-between gap-2">
                  <p className="font-bold">Chess</p>
                  <span className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${chessDone ? 'border-[#00d97e40] bg-[#00d97e12] text-[#00d97e]' : 'border-[#f7a04f40] bg-[#f7a04f12] text-[#f7a04f]'}`}>
                    {chessDone ? 'Met ✓' : `${doneCount}/${subtasks.length || 5} subtasks`}
                  </span>
                </div>
                <div className="mt-2 space-y-1.5">
                  {subtasks.map((subtask) => (
                    <button
                      key={subtask.id}
                      type="button"
                      disabled={!chessTask}
                      onClick={() => { if (chessTask) toggleTodaySubtask(chessTask.id, subtask.id); }}
                      aria-pressed={subtask.done}
                      className="flex w-full items-center gap-2 rounded-lg border border-[#1a1a30] bg-[#0f0f1d] px-2 py-2 text-left"
                    >
                      <span className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border ${subtask.done ? 'border-[#00d97e] bg-[#00d97e] text-[#07070f]' : 'border-[#4f8ef740] text-[#4f8ef7]'}`}>
                        {subtask.done ? <Check className="h-3.5 w-3.5" /> : null}
                      </span>
                      <span className={`min-w-0 flex-1 ${subtask.done ? 'text-[#52527a] line-through' : 'text-[#c8c8ee]'}`}>{subtask.text}</span>
                    </button>
                  ))}
                </div>
                <p className="mt-2 text-[10px] text-[#8b8bb3]">Tick all 5 to complete Chess · same subtasks as the Chess habit · no time tracking</p>
              </div>
            );
          })()}
          {communicationFocus.show && !communicationFocus.doneToday ? (() => {
            const task = store.today.find((item) => isCommunicationPracticeText(item.text)) || null;
            const done = Boolean(task?.done);
            return (
              <div className="rounded-lg border border-[#24243e] bg-[#13132a] p-3 text-xs text-[#e8e8f5]">
                <div className="flex items-start justify-between gap-2">
                  <p className="font-bold">{COMMUNICATION_PRACTICE_LABEL}</p>
                  <span className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${done ? 'border-[#00d97e40] bg-[#00d97e12] text-[#00d97e]' : 'border-[#f7a04f40] bg-[#f7a04f12] text-[#f7a04f]'}`}>
                    {done ? 'Met ✓' : 'Pending'}
                  </span>
                </div>
                <p className="mt-2 text-[10px] text-[#8b8bb3]">Once a week, any day (Mon-Sun) · hides after you complete it until next Monday · no time tracking</p>
                <button
                  type="button"
                  disabled={!task || done}
                  onClick={() => { if (task) completePlainTask(task, 'today'); }}
                  className="mt-3 rounded-lg border border-[#00d97e40] px-3 py-2 text-xs font-bold text-[#00d97e] disabled:opacity-40"
                >
                  {done ? 'Task complete' : task ? 'Complete task' : 'Unavailable'}
                </button>
              </div>
            );
          })() : null}
        </div>
        {extraFocusMessage ? <p role="status" className="mt-3 text-xs text-[#8b8bb3]">{extraFocusMessage}</p> : null}
      </section>
    );
  }

  function renderDailyFocusProgress() {
    return (
      <section className="rounded-xl border border-[#1a1a30] bg-[#13132a] p-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-[.18em] text-[#52527a]">Daily focus progress</p>
            <p className="mt-1 text-xs text-[#8b8bb3]">Elapsed time recorded from completed focus periods</p>
          </div>
          <button
            type="button"
            onClick={() => setFocusDailyGoalEditing((current) => !current)}
            title="Edit daily focus goal"
            aria-label="Edit daily focus goal"
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#24243e] text-[#8b8bb3]"
          >
            <Edit3 className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-5 grid grid-cols-[1fr_1.4fr_1fr] items-center gap-2 text-center">
          <div>
            <p className="text-[10px] uppercase tracking-[.14em] text-[#8b8bb3]">Yesterday</p>
            <p className="mt-1 text-2xl font-bold text-[#e8e8f5]">{yesterdaySummary.focusMinutes}</p>
            <p className="text-[10px] text-[#52527a]">minutes</p>
          </div>

          <div className="mx-auto flex h-36 w-36 items-center justify-center rounded-full p-3" style={{ background: `conic-gradient(#00d97e ${focusProgress * 3.6}deg, #1a1a30 0deg)` }}>
            <div className="flex h-full w-full flex-col items-center justify-center rounded-full border border-[#24243e] bg-[#0f0f1d]">
              <p className="text-[10px] uppercase tracking-[.14em] text-[#8b8bb3]">Daily goal</p>
              {focusDailyGoalEditing ? (
                <label className="mt-2 flex items-center gap-1">
                  <input
                    autoFocus
                    type="number"
                    min="1"
                    max="1440"
                    inputMode="numeric"
                    value={focusDailyGoalDraft}
                    onChange={(event) => updateFocusDailyGoal(event.target.value)}
                    onBlur={finishFocusDailyGoalEdit}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') event.currentTarget.blur();
                    }}
                    className="h-8 w-16 rounded-md border border-[#24243e] bg-[#07070f] px-2 text-right font-mono text-base font-bold text-[#e8e8f5] outline-none focus:border-[#00d97e]"
                    aria-label="Daily focus goal minutes"
                  />
                  <span className="text-[10px] text-[#8b8bb3]">min</span>
                </label>
              ) : (
                <p className="mt-1 text-xl font-bold text-[#e8e8f5]">{formatMinutes(focusDailyGoalMinutes)}</p>
              )}
            </div>
          </div>

          <div>
            <p className="text-[10px] uppercase tracking-[.14em] text-[#8b8bb3]">Streak</p>
            <p className="mt-1 text-2xl font-bold text-[#ffd166]">{focusStreak}</p>
            <p className="text-[10px] text-[#52527a]">days</p>
          </div>
        </div>

        <div className="mt-5 text-center">
          <p className="text-xs font-bold text-[#e8e8f5]">Completed focus time: {formatMinutes(todayFocus.focusMinutes) || '0m'}</p>
          <p className="mt-1 text-[10px] text-[#8b8bb3]">{focusProgress}% of today&apos;s focus goal</p>
        </div>
      </section>
    );
  }

  function renderPointHistorySection(title: string, subtitle: string, history: ReturnType<typeof buildPointHistory>) {
    const chartDays = [...history].reverse();
    const maxPointValue = Math.max(1, ...chartDays.flatMap((day) => [day.completedPoints, day.failedPoints]));
    const maxFocusMinutes = Math.max(1, ...chartDays.map((day) => day.focusMinutes));
    const lineX = (index: number) => 36 + (index / Math.max(1, chartDays.length - 1)) * 668;
    const lineY = (value: number, maxValue: number) => 118 - (value / maxValue) * 98;
    const completedLine = chartDays.map((day, index) => `${lineX(index)},${lineY(day.completedPoints, maxPointValue)}`).join(' ');
    const failedLine = chartDays.map((day, index) => `${lineX(index)},${lineY(day.failedPoints, maxPointValue)}`).join(' ');
    const focusLine = chartDays.map((day, index) => `${lineX(index)},${lineY(day.focusMinutes, maxFocusMinutes)}`).join(' ');
    const maxMustTaskFocusMinutes = Math.max(
      1,
      ...chartDays.flatMap((day) => DAILY_PRIORITY_STRIKE_KEYS.filter((code) => !UNTIMED_FOCUS_CODES.includes(code)).map((code) => day.mustTaskFocusMinutes[code]))
    );
    const mustTaskFocusLines = DAILY_PRIORITY_STRIKE_KEYS.filter((code) => !UNTIMED_FOCUS_CODES.includes(code)).map((code) => ({
      code,
      label: habitLabels[code] || code,
      color: DAILY_PRIORITY_FOCUS_COLORS[code],
      points: chartDays.map((day, index) => `${lineX(index)},${lineY(day.mustTaskFocusMinutes[code], maxMustTaskFocusMinutes)}`).join(' ')
    }));

    return (
      <section className="mx-auto max-w-4xl px-5 pb-4">
        <div className="rounded-xl border border-[#1a1a30] bg-[#0f0f1d] p-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-[10px] font-bold uppercase tracking-[.22em] text-[#52527a]">{title}</p>
              <h2 className="mt-1 text-sm font-bold text-[#e8e8f5]">{subtitle}</h2>
            </div>
            <div className="rounded-lg bg-[#4f8ef715] p-2 text-[#4f8ef7]">
              <BarChart3 className="h-5 w-5" />
            </div>
          </div>
          <div className="mt-4 rounded-xl border border-[#1a1a30] bg-[#13132a] p-3">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-[.18em] text-[#8b8bb3]">Monthly progress graph</p>
                <div className="mt-2 flex flex-wrap gap-3 text-[10px] font-bold">
                  <span className="flex items-center gap-1.5 text-[#00d97e]"><span className="h-2 w-2 rounded-sm bg-[#00d97e]" />Completed</span>
                  <span className="flex items-center gap-1.5 text-[#ff6b6b]"><span className="h-2 w-2 rounded-sm bg-[#ff6b6b]" />Failed</span>
                  <span className="flex items-center gap-1.5 text-[#4f8ef7]"><span className="h-2 w-2 rounded-sm bg-[#4f8ef7]" />Focus</span>
                  {MUST_FOCUS_TARGET_CODES.length ? <span className="flex items-center gap-1.5 text-[#c084fc]"><span className="h-2 w-2 rounded-sm bg-[#c084fc]" />Target %</span> : null}
                </div>
              </div>
              <div className="text-right text-[10px] leading-5 text-[#52527a]">
                <p>Points max {maxPointValue}</p>
                <p>Focus max {formatMinutes(maxFocusMinutes)}</p>
              </div>
            </div>
            <div className="mt-4 overflow-x-auto pb-1">
              <div className="flex h-36 min-w-max items-end gap-2 border-b border-[#24243e] px-1">
                {chartDays.map((day) => {
                  const completedHeight = day.completedPoints ? Math.max(3, Math.round((day.completedPoints / maxPointValue) * 104)) : 0;
                  const failedHeight = day.failedPoints ? Math.max(3, Math.round((day.failedPoints / maxPointValue) * 104)) : 0;
                  const focusHeight = day.focusMinutes ? Math.max(3, Math.round((day.focusMinutes / maxFocusMinutes) * 104)) : 0;
                  const targetHeight = day.targetProgress.tracked && day.targetProgress.percent ? Math.max(3, Math.round((day.targetProgress.percent / 100) * 104)) : 0;
                  const dayNumber = Number(day.dateKey.slice(-2));
                  return (
                    <div
                      key={`${day.dateKey}-chart`}
                      className="flex w-9 shrink-0 flex-col items-center justify-end"
                      title={`${formatStartedDate(day.dateKey)}: ${day.completedPoints} completed points, ${day.failedPoints} failed points, ${formatMinutes(day.focusMinutes) || '0m'} focus${day.targetProgress.tracked ? `, ${day.targetProgress.percent}% must-target time` : ''}`}
                      aria-label={`${formatStartedDate(day.dateKey)}: ${day.completedPoints} completed points, ${day.failedPoints} failed points, ${formatMinutes(day.focusMinutes) || '0m'} focus${day.targetProgress.tracked ? `, ${day.targetProgress.percent}% must-target time` : ''}`}
                    >
                      <div className="flex h-[108px] items-end gap-0.5">
                        <span className="w-2 rounded-t-sm bg-[#00d97e]" style={{ height: `${completedHeight}px` }} />
                        <span className="w-2 rounded-t-sm bg-[#ff6b6b]" style={{ height: `${failedHeight}px` }} />
                        <span className="w-2 rounded-t-sm bg-[#4f8ef7]" style={{ height: `${focusHeight}px` }} />
                        {MUST_FOCUS_TARGET_CODES.length ? <span className="w-2 rounded-t-sm bg-[#c084fc]" style={{ height: `${targetHeight}px` }} /> : null}
                      </div>
                      <span className="mt-1 h-4 text-[9px] text-[#52527a]">{dayNumber}</span>
                    </div>
                  );
                })}
              </div>
            </div>
            <div className="mt-4 grid gap-3 border-t border-[#24243e] pt-4">
              <div className="min-w-0 overflow-hidden rounded-lg border border-[#1a1a30] bg-[#0f0f1d] p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-[10px] font-bold uppercase tracking-[.16em] text-[#8b8bb3]">Points line trend</p>
                  <div className="flex gap-3 text-[10px] font-bold">
                    <span className="text-[#00d97e]">Completed</span>
                    <span className="text-[#ff6b6b]">Failed</span>
                  </div>
                </div>
                <div className="mt-2 w-full max-w-full overflow-x-auto">
                  <svg viewBox="0 0 740 150" className="h-40 w-[620px] max-w-none" role="img" aria-label="Completed and failed points line graph by day">
                    <title>Completed and failed points by day</title>
                    {[20, 69, 118].map((y) => (
                      <line key={`points-grid-${y}`} x1="36" x2="704" y1={y} y2={y} stroke="#24243e" strokeWidth="1" />
                    ))}
                    <polyline points={completedLine} fill="none" stroke="#00d97e" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
                    <polyline points={failedLine} fill="none" stroke="#ff6b6b" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
                    {chartDays.map((day, index) => (
                      <g key={`${day.dateKey}-point-lines`}>
                        <circle cx={lineX(index)} cy={lineY(day.completedPoints, maxPointValue)} r="2.5" fill="#00d97e"><title>{`${day.dateKey}: ${day.completedPoints} completed points`}</title></circle>
                        <circle cx={lineX(index)} cy={lineY(day.failedPoints, maxPointValue)} r="2.5" fill="#ff6b6b"><title>{`${day.dateKey}: ${day.failedPoints} failed points`}</title></circle>
                        {(index % 3 === 0 || index === chartDays.length - 1) ? <text x={lineX(index)} y="142" textAnchor="middle" fill="#52527a" fontSize="8">{Number(day.dateKey.slice(-2))}</text> : null}
                      </g>
                    ))}
                  </svg>
                </div>
              </div>

              <div className="min-w-0 overflow-hidden rounded-lg border border-[#1a1a30] bg-[#0f0f1d] p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-[10px] font-bold uppercase tracking-[.16em] text-[#8b8bb3]">Focus line trend</p>
                  <span className="text-[10px] font-bold text-[#4f8ef7]">Completed focus time</span>
                </div>
                <div className="mt-2 w-full max-w-full overflow-x-auto">
                  <svg viewBox="0 0 740 150" className="h-40 w-[620px] max-w-none" role="img" aria-label="Completed focus time line graph by day">
                    <title>Completed focus time by day</title>
                    {[20, 69, 118].map((y) => (
                      <line key={`focus-grid-${y}`} x1="36" x2="704" y1={y} y2={y} stroke="#24243e" strokeWidth="1" />
                    ))}
                    <polyline points={focusLine} fill="none" stroke="#4f8ef7" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
                    {chartDays.map((day, index) => (
                      <g key={`${day.dateKey}-focus-line`}>
                        <circle cx={lineX(index)} cy={lineY(day.focusMinutes, maxFocusMinutes)} r="2.5" fill="#4f8ef7"><title>{`${day.dateKey}: ${formatMinutes(day.focusMinutes) || '0m'} focus`}</title></circle>
                        {(index % 3 === 0 || index === chartDays.length - 1) ? <text x={lineX(index)} y="142" textAnchor="middle" fill="#52527a" fontSize="8">{Number(day.dateKey.slice(-2))}</text> : null}
                      </g>
                    ))}
                  </svg>
                </div>
              </div>

              <div className="min-w-0 overflow-hidden rounded-lg border border-[#1a1a30] bg-[#0f0f1d] p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-[10px] font-bold uppercase tracking-[.16em] text-[#8b8bb3]">Must-task focus trend</p>
                  <div className="flex flex-wrap gap-x-3 gap-y-1 text-[10px] font-bold">
                    {mustTaskFocusLines.map((series) => (
                      <span key={`${series.code}-legend`} className="flex items-center gap-1.5" style={{ color: series.color }}>
                        <span className="h-2 w-2 rounded-full" style={{ background: series.color }} />
                        {series.label}
                      </span>
                    ))}
                  </div>
                </div>
                <div className="mt-2 w-full max-w-full overflow-x-auto">
                  <svg viewBox="0 0 740 150" className="h-40 w-[620px] max-w-none" role="img" aria-label="Must-task completed focus time line graph by day">
                    <title>Office work and historical gym focus time by day</title>
                    {[20, 69, 118].map((y) => (
                      <line key={`must-focus-grid-${y}`} x1="36" x2="704" y1={y} y2={y} stroke="#24243e" strokeWidth="1" />
                    ))}
                    {mustTaskFocusLines.map((series) => (
                      <polyline key={`${series.code}-line`} points={series.points} fill="none" stroke={series.color} strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
                    ))}
                    {chartDays.map((day, index) => (
                      <g key={`${day.dateKey}-must-focus-lines`}>
                        {mustTaskFocusLines.map((series) => (
                          <circle key={`${day.dateKey}-${series.code}`} cx={lineX(index)} cy={lineY(day.mustTaskFocusMinutes[series.code], maxMustTaskFocusMinutes)} r="2.5" fill={series.color}>
                            <title>{`${day.dateKey}: ${series.label} ${formatMinutes(day.mustTaskFocusMinutes[series.code]) || '0m'}`}</title>
                          </circle>
                        ))}
                        {(index % 3 === 0 || index === chartDays.length - 1) ? <text x={lineX(index)} y="142" textAnchor="middle" fill="#52527a" fontSize="8">{Number(day.dateKey.slice(-2))}</text> : null}
                      </g>
                    ))}
                  </svg>
                </div>
              </div>
            </div>
          </div>
          <div className="mt-4 space-y-2">
            {history.map((day) => {
              const total = day.completedPoints + day.failedPoints;
              const completedPct = total ? Math.round((day.completedPoints / total) * 100) : 0;
              return (
                <div key={day.dateKey} className="rounded-xl border border-[#1a1a30] bg-[#13132a] p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-sm font-bold text-[#e8e8f5]">{formatStartedDate(day.dateKey)}</p>
                    <div className="flex flex-wrap items-center justify-end gap-2 text-xs font-bold">
                      <span className="text-[#00d97e]">Historical earned {day.completedPoints} pts</span>
                      <span className="text-[#ff6b6b]">Failed {day.failedPoints} pts</span>
                      <span className="text-[#4f8ef7]">Focus {formatMinutes(day.focusMinutes) || '0m'}</span>
                    </div>
                  </div>
                  <HistoryPointBreakdown events={activities} date={day.dateKey} habitCode={normalizeStrikeCode} points={activityPoints} />
                  <div className="mt-2 flex h-2 overflow-hidden rounded-full bg-[#1a1a30]">
                    <div className="bg-[#00d97e]" style={{ width: `${completedPct}%` }} />
                    <div className="bg-[#ff6b6b]" style={{ width: `${total ? 100 - completedPct : 0}%` }} />
                  </div>
                  {day.targetProgress.tracked && MUST_FOCUS_TARGET_CODES.length ? (
                    <div className="mt-2 border-l-2 border-[#c084fc] pl-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-1 text-[11px] font-bold">
                        <span className="text-[#c084fc]">Must-target progress {day.targetProgress.percent}%</span>
                        <span className="text-[#8b8bb3]">{formatMinutes(day.targetProgress.completedMinutes) || '0m'} / {formatMinutes(day.targetProgress.targetMinutes)} · {day.targetProgress.met}/3 met</span>
                      </div>
                      <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-[#1a1a30]">
                        <div className="h-full rounded-full bg-[#c084fc]" style={{ width: `${day.targetProgress.percent}%` }} />
                      </div>
                    </div>
                  ) : null}
                  <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 rounded-lg border border-[#1a1a30] bg-[#0f0f1d] px-2.5 py-2 text-[10px] font-bold">
                    {DAILY_PRIORITY_STRIKE_KEYS.filter((code) => !UNTIMED_FOCUS_CODES.includes(code)).map((code) => (
                      <span key={`${day.dateKey}-${code}-focus`} style={{ color: DAILY_PRIORITY_FOCUS_COLORS[code] }}>
                        {habitLabelForDay(code, day.dateKey)} {formatMinutes(day.mustTaskFocusMinutes[code]) || '0m'}{(MUST_FOCUS_TARGET_CODES as readonly string[]).includes(code) && day.targetProgress.tracked ? ` / ${formatMinutes(day.targetProgress.targets[code as MustFocusTargetCode])}` : ''}
                      </span>
                    ))}
                  </div>
                  <div className="mt-2 grid gap-2 md:grid-cols-2">
                    <div className="space-y-1">
                      <p className="text-[10px] font-bold uppercase tracking-[.16em] text-[#00d97e]">Completed</p>
                      {day.completedTasks.length ? (
                        day.completedTasks.slice(0, 4).map((task, index) => (
                          <p key={`${day.dateKey}-done-${index}`} className="truncate text-[11px] text-[#8b8bb3]">
                            {task.text} - {task.points} pts
                          </p>
                        ))
                      ) : (
                        <p className="text-[11px] text-[#52527a]">No completed points.</p>
                      )}
                    </div>
                    <div className="space-y-1">
                      <p className="text-[10px] font-bold uppercase tracking-[.16em] text-[#ff6b6b]">Failed</p>
                      {day.failedTasks.length ? (
                        day.failedTasks.slice(0, 4).map((task, index) => (
                          <p key={`${day.dateKey}-fail-${index}`} className="truncate text-[11px] text-[#8b8bb3]">
                            {task.text} - {task.points} pts
                          </p>
                        ))
                      ) : (
                        <p className="text-[11px] text-[#52527a]">No failed points.</p>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>
    );
  }

  return (
    <main className="min-h-screen bg-[#07070f] pb-24 text-[#e8e8f5]">
      <section className="border-b border-[#1a1a30] bg-[#0b0b1c] px-5 pb-5 pt-10">
        <div className="mx-auto flex max-w-4xl flex-col gap-4">
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="text-[10px] font-bold uppercase tracking-[.3em] text-[#52527a]">SG Goals</p>
              <h1 className="mt-2 text-3xl font-bold tracking-tight">Daily dashboard</h1>
              <p className="mt-1 text-sm text-[#8b8bb3]">{syncSummary}</p>
            </div>
            <div className="flex flex-col items-end gap-2">
              <div className="flex gap-2">
                <button
                  onClick={() => setScoreOpen(true)}
                  className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#4f8ef740] bg-[#4f8ef712] text-[#4f8ef7]"
                  aria-label="Open score details"
                  title="Open score details"
                >
                  <BarChart3 className="h-5 w-5" />
                </button>
                <button
                  onClick={() => setCalendarOpen(true)}
                  className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#00d97e40] bg-[#00d97e12] text-[#00d97e]"
                  aria-label="Open calendar heatmap"
                  title="Open calendar heatmap"
                >
                  <CalendarDays className="h-5 w-5" />
                </button>
              </div>
              <div className="flex flex-col items-end gap-1 text-[10px]">
                <span
                  className={`rounded-full border px-2 py-1 font-bold uppercase tracking-wider ${
                    syncState === 'saved'
                      ? 'border-[#00d97e40] text-[#00d97e]'
                      : syncState === 'saving' || syncState === 'loading'
                        ? 'border-[#4f8ef740] text-[#4f8ef7]'
                        : 'border-[#ff6b6b44] text-[#ff6b6b]'
                  }`}
                >
                  {taskSyncLabel}
                </span>
                <span
                  className={`rounded-full border px-2 py-1 font-bold uppercase tracking-wider ${
                    timerSyncState === 'saved'
                      ? 'border-[#00d97e40] text-[#00d97e]'
                      : timerSyncState === 'saving' || timerSyncState === 'loading'
                        ? 'border-[#4f8ef740] text-[#4f8ef7]'
                        : timerSyncState === 'conflict'
                          ? 'border-[#f7a04f40] text-[#f7a04f]'
                          : 'border-[#ff6b6b44] text-[#ff6b6b]'
                  }`}
                >
                  {timerSyncLabel}
                </span>
                <span className="text-[#52527a]">Last saved {formatRelativeTime(lastSavedAt, timerNow)}</span>
              </div>
              <span className="text-[10px] text-[#52527a]">{APP_VERSION}</span>
            </div>
          </div>

          <div>
            <div className="mb-2 flex items-center justify-between text-xs text-[#8b8bb3]">
              <span>{completion.done}/{completion.total} complete · {completion.donePoints}/{completion.totalPoints} pts</span>
              <span className="font-bold text-[#00d97e]">{completion.pct}%</span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-[#1a1a30]">
              <div className="h-full rounded-full bg-[#00d97e] transition-all" style={{ width: `${completion.pct}%` }} />
            </div>
          </div>

          <div>
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-[10px] text-[#8b8bb3]">
              <span>Habit counter cycle starts {strikeCounts.counterCycleStart}</span>
              <span className="font-bold text-[#ffd166]">21+ gets highlighted</span>
            </div>
            <div className="grid grid-cols-3 gap-2">
            {[
              { key: 'OFFICEWORK2' as const, label: 'Office work count', rule: 'Daily priority - Office work complete', color: '#22c55e', todayDone: strikeCounts.today.officeWork2, value: strikeCounts.officeWork2 },
              { key: 'STUDY2' as const, label: 'Chess count', rule: 'Daily priority - Chess complete', color: '#ff6b6b', todayDone: strikeCounts.today.study2, value: strikeCounts.study2 },
              { key: 'BOOK' as const, label: 'Book reading count', rule: isBookReadingDay(currentDateKey) ? 'Once a week (Saturday) - Book reading complete' : 'Once a week (Saturday) - Book reading is off today', color: '#ffd166', todayDone: strikeCounts.today.book, value: strikeCounts.book },
              { key: 'GYM' as const, label: 'Gym count', rule: 'Daily priority - Gym complete', color: '#00d97e', todayDone: strikeCounts.today.gym, value: strikeCounts.gym },
              { key: 'O' as const, label: 'O count', rule: 'O complete', color: '#4f8ef7', todayDone: strikeCounts.today.o, value: strikeCounts.o },
              { key: 'L' as const, label: 'L count', rule: 'L1 + L2 + L3', color: '#c084fc', todayDone: strikeCounts.today.l, value: strikeCounts.l },
              { key: 'M' as const, label: 'M count', rule: 'M complete', color: '#f7a04f', todayDone: strikeCounts.today.m, value: strikeCounts.m },
              { key: 'MEDITATION' as const, label: 'Meditation count', rule: 'Meditation complete', color: '#34d399', todayDone: strikeCounts.today.meditation, value: strikeCounts.meditation },
              { key: 'LANGUAGE' as const, label: 'Language count', rule: 'Language learn complete', color: '#60a5fa', todayDone: strikeCounts.today.language, value: strikeCounts.language },
              { key: 'SLEEP' as const, label: 'Wake count', rule: 'Wake up before 8 complete', color: '#a78bfa', todayDone: strikeCounts.today.sleep, value: strikeCounts.sleep },
              { key: 'NOSOCIAL' as const, label: 'No social count', rule: 'No Social Media complete', color: '#38bdf8', todayDone: strikeCounts.today.noSocial, value: strikeCounts.noSocial },
              { key: 'EYECARE' as const, label: 'Eye care count', rule: 'Eye care complete', color: '#2dd4bf', todayDone: strikeCounts.today.eyeCare, value: strikeCounts.eyeCare },
              { key: 'MANIFEST' as const, label: 'Manifest count', rule: 'Manifestation complete', color: '#fb7185', todayDone: strikeCounts.today.manifest, value: strikeCounts.manifest }
            ].map((item) => {
              const reachedTarget = item.value >= HABIT_TARGET_COUNT;
              const isDailyPriority = DAILY_PRIORITY_STRIKE_KEYS.includes(item.key as (typeof DAILY_PRIORITY_STRIKE_KEYS)[number]);
              const streak = strikeCounts.streaks[item.key];
              const activeStreak = streak > 0 && item.todayDone;
              const streakAtRisk = streak > 0 && !item.todayDone;
              return (
              <div
                key={item.key}
                className={`rounded-xl border px-3 py-2 ${
                  item.todayDone
                    ? 'border-[#00d97e66] bg-[#00d97e10] shadow-[0_0_18px_rgba(0,217,126,.12)]'
                    : 'border-[#f9731699] bg-[#f9731614] shadow-[0_0_18px_rgba(249,115,22,.12)]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <p className={`text-[10px] font-bold uppercase tracking-[.16em] ${reachedTarget ? 'text-[#ffd166]' : 'text-[#52527a]'}`}>{item.label}</p>
                  <span className="text-[10px] font-bold" style={{ color: reachedTarget ? '#ffd166' : item.todayDone ? '#00d97e' : isDailyPriority ? '#ff6b6b' : '#52527a' }}>
                    {reachedTarget ? '21 reached' : item.todayDone ? 'Today +1' : isDailyPriority ? 'Must today' : 'Pending'}
                  </span>
                </div>
                <div className="mt-1 flex items-end justify-between gap-2">
                  <p className="text-2xl font-bold" style={{ color: item.color }}>{item.value}</p>
                  {streak > 0 ? (
                    <span
                      className={`rounded-full border px-2 py-1 text-[10px] font-bold ${
                        activeStreak
                          ? 'border-[#00d97e44] bg-[#00d97e14] text-[#00d97e]'
                          : 'border-[#f9731644] bg-[#f9731618] text-[#f97316]'
                      }`}
                    >
                      {activeStreak ? <Flame className="mr-1 inline h-3 w-3" /> : streakAtRisk ? 'At risk ' : ''} {streak}d
                    </span>
                  ) : null}
                </div>
                <div className="mt-1 flex items-center justify-between gap-2">
                  <p className="text-[10px] text-[#8b8bb3]">{item.rule}</p>
                  <button onClick={() => resetStrikeCount(item.key)} className="rounded-md border border-[#ff6b6b44] px-2 py-1 text-[10px] font-bold text-[#ff6b6b]">
                    Reset
                  </button>
                </div>
              </div>
              );
            })}
            <div className="rounded-xl border border-[#1a1a30] bg-[#0f0f1d] px-3 py-2">
              <div className="flex items-center justify-between gap-2">
                <p className="text-[10px] font-bold uppercase tracking-[.16em] text-[#52527a]">Day counter</p>
                <span className="text-[10px] font-bold text-[#00d97e]">Auto +1</span>
              </div>
              <p className="mt-1 text-2xl font-bold text-[#e8e8f5]">{dayCounter}</p>
              <p className="mt-1 text-[10px] text-[#8b8bb3]">Started {formatStartedDate(DAY_COUNTER_START_DATE)}</p>
            </div>
            <div className="rounded-xl border border-[#4f8ef740] bg-[#4f8ef712] px-3 py-2">
              <div className="flex items-center justify-between gap-2">
                <p className="text-[10px] font-bold uppercase tracking-[.16em] text-[#8b8bb3]">Next reset</p>
                <span className="text-[10px] font-bold text-[#4f8ef7]">Monthly</span>
              </div>
              <p className="mt-1 text-2xl font-bold text-[#4f8ef7]">
                {counterResetRemaining.days} day{counterResetRemaining.days === 1 ? '' : 's'}
              </p>
              <p className="mt-1 text-[10px] text-[#8b8bb3]">Resets on {formatStartedDate(counterResetRemaining.nextReset)}</p>
            </div>
            </div>
          </div>
        </div>
      </section>
      <section className="px-5 pt-5">
        <div className="mx-auto max-w-4xl rounded-2xl border-2 border-[#f5b94280] bg-gradient-to-br from-[#f5b9421c] to-[#4f8ef712] p-5 shadow-[0_0_24px_#f5b94222]">
          <p className="text-[10px] font-bold uppercase tracking-[.3em] text-[#f5b942]">Highlight</p>
          <h2 className="mt-1 text-xl font-bold tracking-tight">{WEEK_TARGETS.title}</h2>
          <ol className="mt-3 flex flex-col gap-2">
            {WEEK_TARGETS.items.map((t, i) => (
              <li key={i} className="flex gap-3 rounded-xl border border-[#1a1a30] bg-[#0b0b1c] px-3 py-2 text-sm">
                <span className="font-bold text-[#f5b942]">{i + 1}.</span>
                <span><b className="text-[#e8e8f5]">{t.label}:</b> <span className="text-[#b8b8d8]">{t.text}</span></span>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="mx-auto max-w-4xl px-5 pt-4">
        <div className="rounded-xl border border-[#a78bfa55] bg-gradient-to-br from-[#17132a] to-[#0f0f1d] p-4">
          <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
            <div>
              <div className="flex items-center gap-2">
                <Clock className="h-4 w-4 text-[#a78bfa]" />
                <p className="text-[10px] font-bold uppercase tracking-[.22em] text-[#a78bfa]">Wake and bedtime timer</p>
              </div>
              <h2 className="mt-2 text-lg font-bold text-[#e8e8f5]">Bedtime is fixed at 11:00 PM IST</h2>
              <p className="mt-1 text-xs leading-5 text-[#8b8bb3]">Log when you woke up. SG Goals calculates sleep from the previous 11:00 PM and keeps the bedtime countdown running.</p>
            </div>
            <div className="flex flex-wrap items-end gap-2">
              <label className="text-[10px] font-bold uppercase tracking-[.14em] text-[#8b8bb3]">
                Wake-up time
                <input
                  type="time"
                  max="22:59"
                  value={wakeTimeDraft}
                  onChange={(event) => setWakeTimeDraft(event.target.value)}
                  className="mt-1 block rounded-lg border border-[#292947] bg-[#07070f] px-3 py-2 text-sm font-bold text-[#e8e8f5]"
                />
              </label>
              <button type="button" onClick={() => setWakeTimeDraft(istTimeInput(timerNow || Date.now()))} className="rounded-lg border border-[#292947] px-3 py-2 text-xs font-bold text-[#a8a8c7]">Use now</button>
              <button type="button" onClick={() => void saveWakeTime()} disabled={wakeLogState === 'saving' || !wakeTimeDraft} className="rounded-lg bg-[#a78bfa] px-3 py-2 text-xs font-bold text-black disabled:opacity-60">
                {wakeLogState === 'saving' ? 'Saving…' : wakeLog ? 'Update' : 'Log wake time'}
              </button>
            </div>
          </div>
          {wakeLog && wakeTimer ? (
            <div className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-lg border border-[#292947] bg-[#0b0b17] p-3">
                <p className="text-[10px] uppercase tracking-[.14em] text-[#52527a]">Woke up</p>
                <p className="mt-1 text-xl font-bold text-[#e8e8f5]">{wakeLog.wakeTime}</p>
                <p className={`mt-1 text-[10px] font-bold ${wakeTimer.wokeBeforeEight ? 'text-[#00d97e]' : 'text-[#f7a04f]'}`}>{wakeTimer.wokeBeforeEight ? 'Before 8 AM goal met' : 'After 8 AM'}</p>
              </div>
              <div className="rounded-lg border border-[#292947] bg-[#0b0b17] p-3">
                <p className="text-[10px] uppercase tracking-[.14em] text-[#52527a]">Sleep from 11 PM</p>
                <p className="mt-1 text-xl font-bold text-[#4f8ef7]">{formatMinutes(wakeTimer.sleepMinutes)}</p>
                <p className="mt-1 text-[10px] text-[#8b8bb3]">Previous bedtime to wake-up</p>
              </div>
              <div className="rounded-lg border border-[#292947] bg-[#0b0b17] p-3">
                <p className="text-[10px] uppercase tracking-[.14em] text-[#52527a]">Awake window</p>
                <p className="mt-1 text-xl font-bold text-[#ffd166]">{formatMinutes(wakeTimer.awakeWindowMinutes)}</p>
                <p className="mt-1 text-[10px] text-[#8b8bb3]">Wake-up to tonight&apos;s bedtime</p>
              </div>
              <div className="rounded-lg border border-[#a78bfa55] bg-[#a78bfa10] p-3">
                <p className="text-[10px] uppercase tracking-[.14em] text-[#a78bfa]">Time left until 11 PM</p>
                <p className="mt-1 font-mono text-xl font-bold text-[#e8e8f5]">{formatWakeCountdown(wakeTimer.remainingMs)}</p>
                <p className="mt-1 text-[10px] text-[#8b8bb3]">{wakeTimer.bedtimeReached ? 'Bedtime reached' : 'Live IST countdown'}</p>
              </div>
            </div>
          ) : (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#a78bfa55] bg-[#a78bfa10] p-3">
              <div>
                <p className="text-[10px] uppercase tracking-[.14em] text-[#a78bfa]">Time left until 11 PM</p>
                <p className="mt-1 text-xs text-[#8b8bb3]">Log today&apos;s wake-up time to add sleep and awake-window totals.</p>
              </div>
              <div className="text-right">
                <p className="font-mono text-xl font-bold text-[#e8e8f5]">{formatWakeCountdown(bedtimeTimer.remainingMs)}</p>
                <p className="mt-1 text-[10px] text-[#8b8bb3]">{bedtimeTimer.bedtimeReached ? 'Bedtime reached' : 'Live IST countdown'}</p>
              </div>
            </div>
          )}
          {wakeLogState === 'error' ? <p className="mt-2 text-xs text-[#ff6b6b]">Wake-up time could not be saved. Check the time and try again.</p> : null}
        </div>
      </section>

      <section className="mx-auto max-w-4xl px-5 py-4">
        {monthlyBudgetStatus.level !== 'ok' && scope !== 'monthly' ? (
          <button
            type="button"
            onClick={() => {
              setScope('monthly');
              resetDraft();
            }}
            className={`mb-3 flex w-full items-center justify-between gap-3 rounded-lg border px-3 py-2 text-left text-xs font-bold ${budgetTone.border} ${budgetTone.bg} ${budgetTone.text}`}
          >
            <span>{monthlyBudgetStatus.level === 'over' ? '🔴' : '⚠️'} {budgetMessage(monthlyBudgetStatus)}</span>
            <span className="shrink-0 underline">View spending</span>
          </button>
        ) : null}
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
          {(['today', 'weekly', 'weekend', 'monthly', 'yearly'] as Scope[]).map((item) => (
            <button
              key={item}
              onClick={() => {
                setScope(item);
                resetDraft();
              }}
              className={`rounded-lg border px-2 py-3 text-xs font-bold capitalize transition ${
                scope === item ? 'border-[#00d97e] bg-[#00d97e] text-black' : 'border-[#1a1a30] bg-[#0f0f1d] text-[#8b8bb3]'
              }`}
            >
              {item}
              {item === 'monthly' && monthlyBudgetStatus.level !== 'ok' ? (
                <span
                  title={budgetMessage(monthlyBudgetStatus)}
                  className={`ml-1 rounded-full px-1.5 py-0.5 text-[9px] text-white ${monthlyBudgetStatus.level === 'over' ? 'bg-[#ff6b6b]' : 'bg-[#e08a00]'}`}
                >
                  {monthlyBudgetStatus.percent}%
                </span>
              ) : null}
            </button>
          ))}
        </div>
      </section>

      {scope === 'weekend' ? (
      <section className="mx-auto max-w-4xl px-5 pb-2">
        <div className="mb-3 overflow-hidden rounded-xl border border-[#4f8ef755] bg-gradient-to-br from-[#12142a] to-[#0f0f1d] p-4">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-[#4f8ef7]" />
                <p className="text-[10px] font-bold uppercase tracking-[.22em] text-[#4f8ef7]">SG Goals guide</p>
              </div>
              <h2 className="mt-2 text-lg font-bold text-[#e8e8f5]">What should I do now?</h2>
              <p className="mt-1 max-w-2xl text-xs leading-5 text-[#8b8bb3]">
                Uses your pending work, points, recent misses, category scores, and consistency to choose one action. It runs on SG Goals data with no paid AI service.
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <label htmlFor="next-action-minutes" className="text-[10px] font-bold uppercase tracking-[.14em] text-[#8b8bb3]">Time</label>
              <select
                id="next-action-minutes"
                value={availableMinutes}
                onChange={(event) => setAvailableMinutes(Number(event.target.value))}
                className="rounded-lg border border-[#292947] bg-[#07070f] px-2 py-2 text-xs font-bold text-[#e8e8f5]"
              >
                {[15, 30, 45, 60, 90, 120].map((minutes) => <option key={minutes} value={minutes}>{minutes} min</option>)}
              </select>
              <button
                type="button"
                onClick={() => void requestNextAction()}
                disabled={nextActionState === 'loading'}
                className="rounded-lg bg-[#4f8ef7] px-3 py-2 text-xs font-bold text-white disabled:cursor-wait disabled:opacity-60"
              >
                {nextActionState === 'loading' ? 'Analyzing…' : 'Recommend'}
              </button>
            </div>
          </div>
          {nextAction ? (
            <div className="mt-4 rounded-xl border border-[#4f8ef740] bg-[#4f8ef710] p-3">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[10px] font-bold uppercase tracking-[.16em] text-[#8b8bb3]">Do this next</p>
                  <p className="mt-1 text-base font-bold text-[#e8e8f5]">{nextAction.title}</p>
                  <p className="mt-1 text-xs leading-5 text-[#a8a8c7]">{nextAction.reason}</p>
                </div>
                <div className="shrink-0 rounded-lg border border-[#00d97e40] bg-[#00d97e12] px-3 py-2 text-center">
                  <p className="text-lg font-bold text-[#00d97e]">{nextAction.suggestedMinutes} min</p>
                  <p className="text-[9px] font-bold uppercase tracking-[.14em] text-[#8b8bb3]">{nextAction.category}</p>
                </div>
              </div>
            </div>
          ) : nextActionState === 'error' ? (
            <p className="mt-3 text-xs text-[#ff6b6b]">SG Goals could not analyze the data right now. Please try again.</p>
          ) : (
            <p className="mt-3 text-xs text-[#52527a]">Choose how much time you have, then ask for one clear next action.</p>
          )}
        </div>
        <div className="mb-3 rounded-xl border border-[#4f8ef745] bg-[#4f8ef70b] p-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-[10px] font-bold uppercase tracking-[.22em] text-[#4f8ef7]">Priority coaching</p>
              <h2 className="mt-1 text-sm font-bold text-[#e8e8f5]">Review and improve at any time</h2>
              <ReviewConnectionStatus />
              <p className="mt-2 max-w-2xl text-xs leading-5 text-[#a8a8c7]">ChatGPT will read the complete activity history, task notes, missed reasons, and planning notes for the selected period, compare it with the previous period, and keep suggestions aligned with your yearly, monthly, weekly, and daily priorities.</p>
            </div>
            <span className="rounded-full border border-[#4f8ef735] px-2 py-1 text-[9px] font-bold uppercase tracking-[.14em] text-[#4f8ef7]">Read only</span>
          </div>
          <div className="mt-3 grid grid-cols-3 gap-2">
            {(['day', 'week', 'month'] as const).map((period) => (
              <a
                key={period}
                href={chatGptPriorityReviewUrl(period)}
                target="_blank"
                rel="noreferrer"
                className="rounded-lg border border-[#4f8ef740] px-3 py-2 text-center text-xs font-bold capitalize text-[#8db7ff] transition hover:bg-[#4f8ef715]"
              >
                Review {period}
              </a>
            ))}
          </div>
        </div>
        {dailyReview ? (
          <div className="mb-3 rounded-xl border border-[#ffd16645] bg-[#ffd1660b] p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-[.22em] text-[#ffd166]">Previous day snapshot</p>
                <h2 className="mt-1 text-sm font-bold text-[#e8e8f5]">Review for {formatStartedDate(dailyReview.dateKey)}</h2>
              </div>
              <span className="rounded-full border border-[#ffd16635] px-2 py-1 text-[9px] font-bold uppercase tracking-[.14em] text-[#ffd166]">Generated at 3:00 AM IST</span>
            </div>
            <p className="mt-3 text-sm leading-6 text-[#d5d5e8]">{dailyReview.dailyReview}</p>
            <div className="mt-3 grid gap-3 md:grid-cols-2">
              <div className="rounded-lg border border-[#1a1a30] bg-[#0f0f1d] p-3">
                <p className="text-[10px] font-bold uppercase tracking-[.16em] text-[#8b8bb3]">Progress insight</p>
                <p className="mt-2 text-xs leading-5 text-[#b8b8d0]">{dailyReview.progressInsight}</p>
              </div>
              <div className="rounded-lg border border-[#1a1a30] bg-[#0f0f1d] p-3">
                <p className="text-[10px] font-bold uppercase tracking-[.16em] text-[#8b8bb3]">Tomorrow&apos;s focus</p>
                <div className="mt-2 space-y-1">
                  {dailyReview.tomorrowFocus.map((focus, index) => (
                    <p key={`${focus.taskId || focus.title}-${index}`} className="text-xs text-[#e8e8f5]">{index + 1}. {focus.title} <span className="text-[#52527a]">· {focus.category}</span></p>
                  ))}
                </div>
              </div>
            </div>
            {dailyReview.missedPriorities.length ? (
              <div className="mt-3">
                <p className="text-[10px] font-bold uppercase tracking-[.16em] text-[#ff6b6b]">Missed priorities</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {dailyReview.missedPriorities.map((item, index) => (
                    <span key={`${item.title}-${index}`} className="rounded-full border border-[#ff6b6b35] bg-[#ff6b6b0d] px-2 py-1 text-[10px] text-[#ff9a9a]">{item.title}: {item.reason}</span>
                  ))}
                </div>
              </div>
            ) : null}
            {dailyReview.flags.length ? (
              <div className="mt-3 flex flex-wrap gap-2">
                {dailyReview.flags.map((flag) => <span key={flag} className="rounded-full border border-[#292947] px-2 py-1 text-[10px] text-[#8b8bb3]">{flag}</span>)}
              </div>
            ) : null}
          </div>
        ) : null}
      </section>
      ) : null}

      {scope === 'today' ? (
      <section className="mx-auto max-w-4xl px-5 pb-2">
        <div className="mb-3 rounded-xl border border-[#4f8ef740] bg-[#0f0f1d] p-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-[10px] font-bold uppercase tracking-[.22em] text-[#4f8ef7]">
                {recentMode === '1h' ? 'Last 1 hour' : recentMode === '3h' ? 'Last 3 hours' : 'Today so far'}
              </p>
              <h2 className="mt-1 text-sm font-bold text-[#e8e8f5]">{recentSummary.headline}</h2>
              <p className="mt-1 text-[11px] text-[#52527a]">
                {formatIstTime(new Date(recentSummary.startMs).toISOString())} – {formatIstTime(new Date(recentSummary.endMs).toISOString())} IST · from your logs
              </p>
            </div>
            <div className="flex shrink-0 gap-1" role="group" aria-label="Summary window">
              {([['1h', '1h'], ['3h', '3h'], ['today', 'Today']] as Array<[RecentWindowMode, string]>).map(([mode, label]) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setRecentMode(mode)}
                  aria-pressed={recentMode === mode}
                  className={`rounded-md border px-2 py-1 text-[11px] font-bold ${recentMode === mode ? 'border-[#4f8ef7] bg-[#4f8ef7] text-black' : 'border-[#1a1a30] text-[#8b8bb3]'}`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
          {recentSummary.empty ? (
            <p className="mt-3 rounded-lg border border-dashed border-[#1a1a30] px-3 py-4 text-center text-xs text-[#52527a]">
              {recentSummary.headline}. Check off a task or start a stopwatch and it will show up here.
            </p>
          ) : (
            <>
              {recentSummary.tracked.length ? (
                <div className="mt-3 flex flex-wrap gap-2">
                  {recentSummary.tracked.map((entry) => (
                    <span key={entry.key} className="rounded-full bg-[#4f8ef715] px-2.5 py-1 text-[11px] font-bold text-[#4f8ef7]">
                      {entry.label} · {formatTrackedMinutes(entry.minutes)}{entry.running ? ' · running' : ''}
                    </span>
                  ))}
                </div>
              ) : null}
              {recentSummary.items.length ? (
                <ul className="mt-3 space-y-1">
                  {recentSummary.items.slice(0, 12).map((item) => (
                    <li key={item.id} className="flex items-baseline gap-2 rounded-lg bg-[#13132a] px-3 py-1.5 text-xs">
                      <span className="w-16 shrink-0 text-[11px] text-[#52527a]">{formatIstTime(item.at)}</span>
                      <span className="min-w-0 flex-1 text-[#e8e8f5]">{item.icon} {item.text}</span>
                      {item.detail ? <span className="shrink-0 text-[11px] text-[#8b8bb3]">{item.detail}</span> : null}
                    </li>
                  ))}
                  {recentSummary.items.length > 12 ? <li className="px-3 text-[11px] text-[#52527a]">+{recentSummary.items.length - 12} more</li> : null}
                </ul>
              ) : null}
            </>
          )}
        </div>
        <div className="mb-3 rounded-xl border border-[#1a1a30] bg-[#0f0f1d] p-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-[10px] font-bold uppercase tracking-[.22em] text-[#52527a]">Today points</p>
              <h2 className="mt-1 text-sm font-bold text-[#e8e8f5]">Checklist points and recorded history</h2>
            </div>
            <div className="rounded-lg bg-[#00d97e15] px-3 py-2 text-sm font-bold text-[#00d97e]">{completion.pct}%</div>
          </div>
          <div className="mt-4 grid gap-2 md:grid-cols-3">
            <div className="rounded-lg border border-[#1a1a30] bg-[#13132a] px-3 py-2">
              <p className="text-[10px] text-[#52527a]">Current checklist · {scope}</p>
              <p className="mt-1 text-xl font-bold text-[#00d97e]">{completion.donePoints} pts</p>
            </div>
            <div className="rounded-lg border border-[#1a1a30] bg-[#13132a] px-3 py-2">
              <p className="text-[10px] text-[#52527a]">Failed</p>
              <p className="mt-1 text-xl font-bold text-[#ff6b6b]">{todayFocus.failedPoints} pts</p>
            </div>
            <div className="rounded-lg border border-[#1a1a30] bg-[#13132a] px-3 py-2">
              <p className="text-[10px] text-[#52527a]">Total available</p>
              <p className="mt-1 text-xl font-bold text-[#e8e8f5]">{completion.totalPoints} pts</p>
            </div>
          </div>
          <p className="mt-3 text-xs text-[#b8b8d0]">Checklist points sum the weights of tasks currently marked complete in {scope}. Historical points use recorded completion and undo events, with daily habit deduplication. Editing, renaming, removing, or rolling over a task can make these totals differ. Extra focus time earns no points.</p>
          <details className="mt-2 text-xs text-[#b8b8d0]">
            <summary className="cursor-pointer">Inspect current checklist · {completion.donePoints} pts</summary>
            <ul className="mt-2 max-h-64 overflow-auto space-y-1">
              {activeTasks.map(task => <li key={task.id}>{task.text} — {task.done ? 'Complete' : 'Pending'} · {task.done ? taskWeight(task) : 0} pts contributed (weight {taskWeight(task)})</li>)}
            </ul>
          </details>
          <HistoryPointBreakdown events={activities} date={currentDateKey} habitCode={normalizeStrikeCode} points={activityPoints} />
        </div>
        {renderMustTaskFocusTracker()}
        <div className="grid gap-3 md:grid-cols-[1.2fr,.8fr]">
          <div className="min-w-0 rounded-xl border border-[#1a1a30] bg-[#0f0f1d] p-4">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[10px] font-bold uppercase tracking-[.22em] text-[#52527a]">Next target</p>
                <h2 className="mt-2 text-lg font-bold text-[#e8e8f5]">{targetTasks.length ? `${targetTasks.length} task${targetTasks.length === 1 ? '' : 's'} selected` : 'Select tasks from Health, Career, or Communication'}</h2>
                {mainGoal ? (
                  <p className="mt-1 text-xs text-[#8b8bb3]">
                    Current focus starts with {mainGoal.text} ({taskWeight(mainGoal)} pts)
                  </p>
                ) : (
                  <p className="mt-1 text-xs text-[#8b8bb3]">Tap the star beside Today tasks to add them here.</p>
                )}
              </div>
              <div className="shrink-0 rounded-lg bg-[#ffd16615] px-3 py-2 text-right text-[#ffd166]">
                <div className="flex items-center justify-end gap-1">
                  <Clock className="h-4 w-4" />
                  <span className="font-mono text-sm font-bold">{istClockLabel}</span>
                </div>
                <p className="mt-1 text-[9px] font-bold uppercase tracking-[.18em] text-[#8b8bb3]">IST</p>
              </div>
            </div>
            {targetTasks.length ? (
              <div className="mt-4">
                <div className="mb-3 space-y-2">
                  {targetTasks.map((task, index) => {
                    const noteInfo = splitTaskNote(task.note);
                    const targetSubtasks = allowsSubtasks(task) ? task.subtasks || [] : [];
                    const targetDoneSubtasks = targetSubtasks.filter((subtask) => subtask.done).length;
                    return (
                      <div key={task.id} className="rounded-xl border border-[#1a1a30] bg-[#13132a] px-3 py-2">
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="flex h-6 w-6 items-center justify-center rounded-full border border-[#4f8ef740] bg-[#4f8ef715] text-[11px] font-bold text-[#4f8ef7]">
                                {index + 1}
                              </span>
                              <p className={`flex flex-wrap items-center gap-2 text-sm font-bold ${task.done ? 'text-[#52527a] line-through' : 'text-[#e8e8f5]'}`}>
                                <span>{task.text}</span>
                                <span className="rounded-full border border-[#ffd16640] bg-[#ffd16612] px-2 py-0.5 text-[10px] font-bold text-[#ffd166] no-underline">
                                  {taskWeight(task)} pts
                                </span>
                              </p>
                              {targetTimer.running && targetTimer.activeTask?.id === task.id ? (
                                <span className="rounded-full bg-[#00d97e22] px-2 py-0.5 text-[10px] font-bold uppercase tracking-[.14em] text-[#00d97e]">Now</span>
                              ) : null}
                            </div>
                            <p className="mt-1 text-[11px] text-[#8b8bb3]">
                              {task.block ? blocks[task.block].label : priorities[task.priority].label}
                              {noteInfo.dueTime ? ` - By ${noteInfo.dueTime}` : ''}
                              {noteInfo.note ? ` - ${noteInfo.note}` : ''}
                              {targetSubtasks.length ? ` - ${targetDoneSubtasks}/${targetSubtasks.length} subtasks` : ''}
                            </p>
                            <div className="mt-2 flex w-fit items-center gap-1 rounded-lg border border-[#1a1a30] bg-[#0f0f1d] p-1 text-[11px] text-[#8b8bb3]">
                              <span className="px-1">Plan</span>
                              <button
                                type="button"
                                onClick={() => adjustTargetTaskMinutes(task.id, -5)}
                                className="flex h-7 w-7 items-center justify-center rounded-md border border-[#1a1a30] text-[#8b8bb3]"
                                aria-label={`Reduce planned time for ${task.text}`}
                              >
                                -
                              </button>
                              <div className="flex h-7 items-center rounded-md border border-[#1a1a30] bg-[#07070f] px-2">
                                <input
                                  type="number"
                                  min="1"
                                  max="1440"
                                  inputMode="numeric"
                                  value={targetTaskMinutes[task.id] ?? ''}
                                  onChange={(event) => updateTargetTaskMinutes(task.id, event.target.value)}
                                  placeholder="00"
                                  className="w-9 bg-transparent text-right font-mono text-sm font-bold text-[#e8e8f5] outline-none"
                                  aria-label={`Planned minutes for ${task.text}`}
                                />
                                <span className="font-mono text-sm font-bold text-[#52527a]">:00</span>
                              </div>
                              <button
                                type="button"
                                onClick={() => adjustTargetTaskMinutes(task.id, 5)}
                                className="flex h-7 w-7 items-center justify-center rounded-md border border-[#1a1a30] text-[#8b8bb3]"
                                aria-label={`Increase planned time for ${task.text}`}
                              >
                                +
                              </button>
                              <span className="px-1">min</span>
                            </div>
                          </div>
                          <div className="flex shrink-0 items-center gap-1">
                            <button
                              type="button"
                              onClick={() => moveTargetTask(task.id, -1)}
                              disabled={index === 0}
                              className={`flex h-8 w-8 items-center justify-center rounded-lg border border-[#1a1a30] ${
                                index === 0 ? 'cursor-not-allowed text-[#38385a]' : 'text-[#8b8bb3]'
                              }`}
                              aria-label={`Move ${task.text} up`}
                            >
                              <ArrowUp className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => moveTargetTask(task.id, 1)}
                              disabled={index === targetTasks.length - 1}
                              className={`flex h-8 w-8 items-center justify-center rounded-lg border border-[#1a1a30] ${
                                index === targetTasks.length - 1 ? 'cursor-not-allowed text-[#38385a]' : 'text-[#8b8bb3]'
                              }`}
                              aria-label={`Move ${task.text} down`}
                            >
                              <ArrowDown className="h-3.5 w-3.5" />
                            </button>
                            <button onClick={() => toggleTargetTask(task.id)} className="rounded-lg border border-[#1a1a30] px-2 py-1 text-[11px] font-bold text-[#8b8bb3]">
                              Remove
                            </button>
                          </div>
                        </div>
                        {isOfficeWorkText(task.text) && !targetSubtasks.length ? (
                          <p className="mt-3 text-[11px] text-[#8b8bb3]">{OFFICE_SUBTASK_EMPTY_PROMPT}</p>
                        ) : null}
                        {targetSubtasks.length ? (
                          <div className="mt-3 space-y-1.5 rounded-lg border border-[#1a1a30] bg-[#0b0b18] p-2">
                            {targetSubtasks.map((subtask) => (
                              <button
                                key={subtask.id}
                                type="button"
                                onClick={() => toggleSubtask(task.id, subtask.id)}
                                className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs text-[#c8c8ee] hover:bg-[#13132a]"
                              >
                                <span
                                  className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full border ${
                                    subtask.done ? 'border-[#00d97e] bg-[#00d97e15] text-[#00d97e]' : 'border-[#4f8ef740] text-[#4f8ef7]'
                                  }`}
                                >
                                  {subtask.done ? <Check className="h-3 w-3" /> : null}
                                </span>
                                <span className={`min-w-0 flex-1 ${subtask.done ? 'text-[#52527a] line-through' : ''}`}>{subtask.text}</span>
                              </button>
                            ))}
                          </div>
                        ) : null}
                        <div className="mt-2 flex flex-wrap gap-2">
                          <button
                            onClick={() => toggleTask(task.id)}
                            className={`rounded-lg px-3 py-2 text-xs font-bold ${
                              task.done ? 'border border-[#1a1a30] text-[#8b8bb3]' : 'bg-[#00d97e] text-black'
                            }`}
                          >
                            {task.done ? 'Mark pending' : 'Complete'}
                          </button>
                          <button onClick={() => openFailure(task)} className="rounded-lg border border-[#f7a04f40] px-3 py-2 text-xs font-bold text-[#f7a04f]">
                            Log failure
                          </button>
                          <button
                            onClick={() => logIntentionalRest(task)}
                            disabled={restedTaskTexts.has(task.text)}
                            className="rounded-lg border border-[#4f8ef740] px-3 py-2 text-xs font-bold text-[#4f8ef7] disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            {restedTaskTexts.has(task.text) ? 'Rested' : 'Rest'}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
                <div className="grid gap-3">
                  <section className="rounded-xl border border-[#1a1a30] bg-[#13132a] p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="text-[10px] font-bold uppercase tracking-[.18em] text-[#52527a]">
                          Focus period {targetSequence.length ? `(${Math.max(1, focusActiveTaskIndex + 1)} of ${targetSequence.length})` : ''}
                        </p>
                        <p className="mt-1 truncate text-xs font-bold text-[#e8e8f5]">{focusActiveTask?.text || 'Assign time to a selected task'}</p>
                      </div>
                      <span className={`rounded-full px-2 py-1 text-[9px] font-bold uppercase tracking-[.14em] ${focusRunning ? 'bg-[#00d97e18] text-[#00d97e]' : 'bg-[#1a1a30] text-[#8b8bb3]'}`}>
                        {targetFocusLogged ? 'Recorded' : focusComplete ? 'Time up' : focusRunning ? 'Running' : 'Paused'}
                      </span>
                    </div>

                    <div className="mx-auto mt-4 grid w-full max-w-[220px] grid-cols-2 rounded-lg border border-[#24243e] bg-[#0f0f1d] p-1">
                      {(['timer', 'stopwatch'] as const).map((mode) => (
                        <button
                          key={mode}
                          type="button"
                          onClick={() => changeFocusMode(mode)}
                          className={`h-8 rounded-md text-[11px] font-bold capitalize ${focusMode === mode ? 'bg-[#4f8ef7] text-white' : 'text-[#8b8bb3]'}`}
                        >
                          {mode}
                        </button>
                      ))}
                    </div>

                    <div className="mx-auto mt-4 flex h-48 w-48 items-center justify-center rounded-full p-3" style={{ background: `conic-gradient(#4f8ef7 ${focusPeriodProgress * 3.6}deg, #1a1a30 0deg)` }}>
                      <div className="flex h-full w-full flex-col items-center justify-center rounded-full border border-[#24243e] bg-[#0f0f1d] text-center">
                        <p className={`font-mono text-3xl font-bold ${focusComplete ? 'text-[#f7a04f]' : 'text-[#e8e8f5]'}`}>{focusPeriodLabel}</p>
                        <p className="mt-1 text-[10px] uppercase tracking-[.16em] text-[#8b8bb3]">{focusMode === 'stopwatch' ? 'elapsed' : 'remaining'}</p>
                      </div>
                    </div>

                    <div className="mt-4 flex items-center justify-center gap-2">
                      <button
                        type="button"
                        onClick={toggleTargetTimer}
                        title={focusRunning ? `Pause focus ${focusMode}` : `Start focus ${focusMode}`}
                        aria-label={focusRunning ? `Pause focus ${focusMode}` : `Start focus ${focusMode}`}
                        className="flex h-10 w-10 items-center justify-center rounded-full bg-[#4f8ef7] text-white"
                      >
                        {focusRunning ? <Pause className="h-4 w-4" /> : <Play className="ml-0.5 h-4 w-4" />}
                      </button>
                      <button
                        type="button"
                        onClick={resetTargetTimer}
                        title="Reset focus timer"
                        aria-label="Reset focus timer"
                        className="flex h-10 w-10 items-center justify-center rounded-full border border-[#24243e] text-[#8b8bb3]"
                      >
                        <RotateCcw className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={completeFocusPeriod}
                        disabled={targetFocusLogged || focusElapsedMs < 1000}
                        title={targetFocusLogged ? 'Focus period recorded' : 'Complete focus period'}
                        aria-label={targetFocusLogged ? 'Focus period recorded' : 'Complete focus period'}
                        className={`flex h-10 items-center justify-center gap-1.5 rounded-lg border px-3 text-xs font-bold ${
                          targetFocusLogged || focusElapsedMs < 1000
                            ? 'cursor-not-allowed border-[#1a1a30] text-[#38385a]'
                            : 'border-[#00d97e40] bg-[#00d97e18] text-[#00d97e]'
                        }`}
                      >
                        <Check className="h-4 w-4" />
                        <span>{targetFocusLogged ? 'Recorded' : 'Complete'}</span>
                      </button>
                    </div>

                    <div className="mt-4 flex flex-wrap items-center justify-center gap-2 text-[11px] text-[#8b8bb3]">
                      <span>Total</span>
                      <input
                        type="number"
                        min="1"
                        max="1440"
                        inputMode="numeric"
                        value={targetDurationDraft}
                        onFocus={() => setTargetDurationEditing(true)}
                        onChange={(event) => updateTargetDurationMinutes(event.target.value)}
                        onBlur={finishTargetDurationEdit}
                        onKeyDown={(event) => {
                          if (event.key === 'Enter') event.currentTarget.blur();
                        }}
                        className="h-8 w-20 rounded-lg border border-[#24243e] bg-[#07070f] px-2 text-right font-mono text-sm font-bold text-[#e8e8f5] outline-none focus:border-[#4f8ef7]"
                        aria-label="Target timer total minutes"
                      />
                      <span>min</span>
                      <span className="text-[#52527a]">
                        {focusMode === 'stopwatch' ? 'Stopwatch keeps running after the app closes' : targetPlannedMinutes ? `${formatMinutes(targetPlannedMinutes)} assigned` : 'No task times assigned'}
                      </span>
                    </div>
                  </section>

                </div>
                <div className="mt-3 flex flex-wrap gap-2">
                  <button
                    onClick={() => {
                      setTargetTaskIds([]);
                      setTargetTaskMinutes({});
                      setTargetEndAt('');
                      setTargetRunning(false);
                      setStopwatchStartedAt('');
                      setStopwatchElapsedMs(0);
                      setTargetFocusLogged(false);
                      setTargetRemainingMs(targetPlannedDurationMs);
                      markTargetChanged();
                    }}
                    className="rounded-lg border border-[#ff6b6b44] px-3 py-2 text-xs font-bold text-[#ff6b6b]"
                  >
                    Clear target
                  </button>
                  <button
                    onClick={enableReliableAlarm}
                    disabled={pushAlarmStatus === 'saving' || pushAlarmStatus === 'unsupported'}
                    className={`rounded-lg border px-3 py-2 text-xs font-bold ${
                      pushAlarmStatus === 'on'
                        ? 'border-[#00d97e40] text-[#00d97e]'
                        : pushAlarmStatus === 'unsupported'
                          ? 'cursor-not-allowed border-[#1a1a30] text-[#52527a]'
                          : pushAlarmStatus === 'error'
                            ? 'border-[#ff6b6b44] text-[#ff6b6b]'
                            : 'border-[#ffd16640] text-[#ffd166]'
                    }`}
                  >
                    {pushAlarmStatus === 'on'
                      ? 'Reliable alarm on'
                      : pushAlarmStatus === 'saving'
                        ? 'Enabling alarm...'
                        : pushAlarmStatus === 'unsupported'
                          ? 'Alarm not supported'
                          : pushAlarmStatus === 'error'
                            ? 'Alarm setup failed'
                            : 'Enable reliable alarm'}
                  </button>
                </div>
              </div>
            ) : null}
          </div>

          <div className="rounded-xl border border-[#1a1a30] bg-[#0f0f1d] p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-[.22em] text-[#52527a]">Coaching report</p>
                <p className="mt-2 text-sm font-bold text-[#e8e8f5]">Copy today&apos;s progress</p>
                <p className="mt-1 text-xs text-[#8b8bb3]">Paste it into ChatGPT or Claude for feedback.</p>
              </div>
              <div className="rounded-lg bg-[#4f8ef715] p-2 text-[#4f8ef7]">
                <Sparkles className="h-5 w-5" />
              </div>
            </div>
            <button onClick={copyCoachingReport} className="mt-3 flex w-full items-center justify-center gap-2 rounded-lg border border-[#4f8ef740] px-3 py-2 text-xs font-bold text-[#4f8ef7]">
              <Sparkles className="h-3.5 w-3.5" />
              {reportCopied ? 'Report copied' : 'Copy coaching report'}
            </button>
          </div>
        </div>
      </section>
      ) : null}

      {scope === 'weekly' ? (
        <>
          {renderScopeCompletionCard('Weekly completion', 'Weighted progress for this week.', sectionCompletion.weekly)}
          <section className="mx-auto max-w-4xl px-5 pb-4">
            <div className="rounded-xl border border-[#ffd16640] bg-[#0f0f1d] p-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-[.22em] text-[#ffd166]">Weekly personal bests</p>
                  <h2 className="mt-1 text-sm font-bold text-[#e8e8f5]">Compete with your own previous weeks</h2>
                </div>
                <TrendingUp className="h-5 w-5 text-[#ffd166]" />
              </div>
              <div className="mt-3 grid gap-2 md:grid-cols-3">
                {([
                  ['Points', weeklyPersonalBests.current.points, weeklyPersonalBests.bestBeforeCurrent.points, weeklyPersonalBests.isBest.points],
                  ['Focus', formatMinutes(weeklyPersonalBests.current.focusMinutes) || '0m', formatMinutes(weeklyPersonalBests.bestBeforeCurrent.focusMinutes) || '0m', weeklyPersonalBests.isBest.focusMinutes],
                  ['Tasks', weeklyPersonalBests.current.completedTasks, weeklyPersonalBests.bestBeforeCurrent.completedTasks, weeklyPersonalBests.isBest.completedTasks]
                ] as Array<[string, string | number, string | number, boolean]>).map(([label, current, best, isBest]) => (
                  <div key={label} className="rounded-lg border border-[#1a1a30] bg-[#13132a] px-3 py-2">
                    <div className="flex items-center justify-between gap-2"><p className="text-[10px] text-[#52527a]">{label}</p>{isBest ? <span className="text-[9px] font-bold uppercase text-[#00d97e]">New best</span> : null}</div>
                    <p className="mt-1 text-lg font-bold text-[#e8e8f5]">{current}</p>
                    <p className="text-[10px] text-[#8b8bb3]">Previous best {best}</p>
                  </div>
                ))}
              </div>
            </div>
          </section>
          {renderPeriodTimeTargets('weekly')}
          {renderMainTargetPeriodSummary('weekly')}
          <section className="mx-auto max-w-4xl px-5 pb-2">
            {renderDailyFocusProgress()}
          </section>
          <section className="mx-auto max-w-4xl px-5 pb-2">
            <div className="mb-4 rounded-xl border border-[#1a1a30] bg-[#0f0f1d] p-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-[.22em] text-[#52527a]">Weekly planning</p>
                  <h2 className="mt-1 text-sm font-bold text-[#e8e8f5]">Plan this week before the days get noisy</h2>
                  <p className="mt-1 text-xs text-[#8b8bb3]">Write the main direction, then break it into study, work, and health focus.</p>
                </div>
                <button onClick={clearWeeklyPlan} className="shrink-0 rounded-lg border border-[#ff6b6b44] px-3 py-2 text-xs font-bold text-[#ff6b6b]">
                  Clear
                </button>
              </div>
              <div className="mt-4 grid gap-3 md:grid-cols-2">
                <label className="block">
                  <span className="text-[10px] font-bold uppercase tracking-[.16em] text-[#8b8bb3]">Main goal</span>
                  <textarea
                    value={weeklyPlan.mainGoal}
                    onChange={(event) => updateWeeklyPlan('mainGoal', event.target.value)}
                    placeholder="Example: Finish Spark module and stay consistent with gym."
                    rows={3}
                    className="mt-2 w-full resize-none rounded-lg border border-[#1a1a30] bg-[#13132a] px-3 py-2 text-sm text-[#e8e8f5] outline-none focus:border-[#00d97e]"
                  />
                </label>
                <label className="block">
                  <span className="text-[10px] font-bold uppercase tracking-[.16em] text-[#8b8bb3]">Study plan</span>
                  <textarea
                    value={weeklyPlan.studyPlan}
                    onChange={(event) => updateWeeklyPlan('studyPlan', event.target.value)}
                    placeholder="Topics, hours, course modules, practice problems..."
                    rows={3}
                    className="mt-2 w-full resize-none rounded-lg border border-[#1a1a30] bg-[#13132a] px-3 py-2 text-sm text-[#e8e8f5] outline-none focus:border-[#00d97e]"
                  />
                </label>
                <label className="block">
                  <span className="text-[10px] font-bold uppercase tracking-[.16em] text-[#8b8bb3]">Work plan</span>
                  <textarea
                    value={weeklyPlan.workPlan}
                    onChange={(event) => updateWeeklyPlan('workPlan', event.target.value)}
                    placeholder="Office work, course work, deep-work blocks..."
                    rows={3}
                    className="mt-2 w-full resize-none rounded-lg border border-[#1a1a30] bg-[#13132a] px-3 py-2 text-sm text-[#e8e8f5] outline-none focus:border-[#00d97e]"
                  />
                </label>
                <label className="block">
                  <span className="text-[10px] font-bold uppercase tracking-[.16em] text-[#8b8bb3]">Health plan</span>
                  <textarea
                    value={weeklyPlan.healthPlan}
                    onChange={(event) => updateWeeklyPlan('healthPlan', event.target.value)}
                    placeholder="Gym days, food rules, sleep, water, recovery..."
                    rows={3}
                    className="mt-2 w-full resize-none rounded-lg border border-[#1a1a30] bg-[#13132a] px-3 py-2 text-sm text-[#e8e8f5] outline-none focus:border-[#00d97e]"
                  />
                </label>
                <label className="block md:col-span-2">
                  <span className="text-[10px] font-bold uppercase tracking-[.16em] text-[#8b8bb3]">Notes / risk</span>
                  <textarea
                    value={weeklyPlan.notes}
                    onChange={(event) => updateWeeklyPlan('notes', event.target.value)}
                    placeholder="What can block this week? What is the backup plan?"
                    rows={3}
                    className="mt-2 w-full resize-none rounded-lg border border-[#1a1a30] bg-[#13132a] px-3 py-2 text-sm text-[#e8e8f5] outline-none focus:border-[#00d97e]"
                  />
                </label>
                <label className="block">
                  <span className="text-[10px] font-bold uppercase tracking-[.16em] text-[#8b8bb3]">Weekly reward</span>
                  <input value={weeklyPlan.reward || ''} onChange={(event) => updateWeeklyPlan('reward', event.target.value)} placeholder="Example: Movie night" className="mt-2 w-full rounded-lg border border-[#1a1a30] bg-[#13132a] px-3 py-2 text-sm text-[#e8e8f5] outline-none focus:border-[#ffd166]" />
                </label>
                <label className="block">
                  <span className="text-[10px] font-bold uppercase tracking-[.16em] text-[#8b8bb3]">Points to unlock</span>
                  <input type="number" min="0" value={weeklyPlan.rewardTargetPoints || ''} onChange={(event) => updateWeeklyPlan('rewardTargetPoints', event.target.value)} placeholder="Example: 50" className="mt-2 w-full rounded-lg border border-[#1a1a30] bg-[#13132a] px-3 py-2 text-sm text-[#e8e8f5] outline-none focus:border-[#ffd166]" />
                </label>
                {weeklyPlan.reward && Number(weeklyPlan.rewardTargetPoints) > 0 ? (
                  <div className="rounded-lg border border-[#ffd16640] bg-[#ffd1660d] p-3 md:col-span-2">
                    <div className="flex items-center justify-between gap-3"><p className="text-sm font-bold text-[#ffd166]">{weeklyPlan.reward}</p><span className="text-xs font-bold text-[#e8e8f5]">{weeklyPersonalBests.current.points}/{Number(weeklyPlan.rewardTargetPoints)} pts</span></div>
                    <div className="mt-2 h-2 overflow-hidden rounded-full bg-[#1a1a30]"><div className="h-full rounded-full bg-[#ffd166]" style={{ width: `${Math.min(100, Math.round(weeklyPersonalBests.current.points / Number(weeklyPlan.rewardTargetPoints) * 100))}%` }} /></div>
                    <p className="mt-2 text-[11px] text-[#a8a8c7]">{weeklyPersonalBests.current.points >= Number(weeklyPlan.rewardTargetPoints) ? 'Reward unlocked. Enjoy it without guilt.' : `${Math.max(0, Number(weeklyPlan.rewardTargetPoints) - weeklyPersonalBests.current.points)} points left to unlock.`}</p>
                  </div>
                ) : null}
              </div>
            </div>
            <div className="rounded-xl border border-[#1a1a30] bg-[#0f0f1d] p-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-[.22em] text-[#52527a]">Tomorrow work</p>
                  <h2 className="mt-1 text-sm font-bold text-[#e8e8f5]">Manual work for the upcoming day</h2>
                  <p className="mt-1 text-xs text-[#8b8bb3]">Add this yourself. It does not pull from today&apos;s tasks.</p>
                </div>
                <div className="rounded-lg bg-[#4f8ef715] px-3 py-2 text-sm font-bold text-[#4f8ef7]">{tomorrowTasks.length}</div>
              </div>
              <div className="mt-4 space-y-2">
                {tomorrowTasks.length ? (
                  tomorrowTasks.map(({ task, noteInfo }) => (
                    <div key={task.id} className="rounded-lg border border-[#1a1a30] bg-[#13132a] px-3 py-2">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="flex flex-wrap items-center gap-2 text-sm font-semibold text-[#e8e8f5]">
                            <span>{task.text}</span>
                            <span className="rounded-full border border-[#ffd16640] bg-[#ffd16612] px-2 py-0.5 text-[10px] font-bold text-[#ffd166]">
                              {taskWeight(task)} pts
                            </span>
                          </p>
                          <p className="mt-1 text-[11px] text-[#8b8bb3]">
                            <span style={{ color: priorities[task.priority].color }}>{priorities[task.priority].label}</span>
                            {task.block ? ` - ${blocks[task.block].label}` : ''}
                            {noteInfo.note ? ` - ${noteInfo.note}` : ''}
                          </p>
                        </div>
                        {noteInfo.dueTime ? (
                          <span className="shrink-0 rounded-full border border-[#00d97e40] px-2 py-1 text-[11px] font-bold text-[#00d97e]">
                            By {noteInfo.dueTime}
                          </span>
                        ) : null}
                        <button onClick={() => deleteTomorrowTask(task.id)} className="shrink-0 rounded-lg border border-[#ff6b6b44] px-2 py-1 text-[11px] font-bold text-[#ff6b6b]">
                          Remove
                        </button>
                      </div>
                    </div>
                  ))
                ) : (
                  <div className="rounded-lg border border-dashed border-[#1a1a30] px-3 py-5 text-center text-xs text-[#52527a]">
                    No tomorrow work yet.
                  </div>
                )}
              </div>
              <div className="mt-4 grid gap-2 border-t border-[#1a1a30] pt-4 md:grid-cols-[1fr,140px]">
                <input
                  value={tomorrowDraft.text}
                  onChange={(event) => setTomorrowDraft((current) => ({ ...current, text: event.target.value }))}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') addTomorrowTask();
                  }}
                  placeholder="Add tomorrow work..."
                  className="rounded-lg border border-[#1a1a30] bg-[#13132a] px-3 py-2 text-sm outline-none focus:border-[#00d97e]"
                />
                <input
                  type="time"
                  value={tomorrowDraft.dueTime}
                  onChange={(event) => setTomorrowDraft((current) => ({ ...current, dueTime: event.target.value }))}
                  className="rounded-lg border border-[#1a1a30] bg-[#13132a] px-3 py-2 text-sm outline-none focus:border-[#00d97e]"
                />
                <input
                  value={tomorrowDraft.note}
                  onChange={(event) => setTomorrowDraft((current) => ({ ...current, note: event.target.value }))}
                  placeholder="Note (optional)"
                  className="rounded-lg border border-[#1a1a30] bg-[#13132a] px-3 py-2 text-sm outline-none focus:border-[#00d97e] md:col-span-2"
                />
                <button onClick={addTomorrowTask} className="rounded-lg bg-[#00d97e] px-3 py-2 text-sm font-bold text-black md:col-span-2">
                  Add tomorrow work
                </button>
              </div>
            </div>
          </section>
          {renderHabitMissCountsSection('Habit missed count', 'Weekly counter resets every Sunday at 3:00 AM IST.', weeklyHabitInsights, {
            showManualCheck: true,
            summaryLabel: 'Last week summary'
          })}
          {renderFailurePatternsSection('7-day failure patterns', 'Learn from misses without carrying them into today.', analytics, failurePatterns)}
        </>
      ) : null}

      {scope === 'monthly' ? (
        <>
          {renderScopeCompletionCard('Monthly completion', 'Weighted progress for this month.', sectionCompletion.monthly)}
          {renderPeriodTimeTargets('monthly')}
          {renderMainTargetPeriodSummary('monthly')}
          <section className="mx-auto max-w-4xl px-5 pb-4">
            <div className="rounded-xl border border-[#00d97e40] bg-[#0f0f1d] p-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-[.22em] text-[#00d97e]">Monthly spending</p>
                  <h2 className="mt-1 text-sm font-bold text-[#e8e8f5]">Record spending and money received for any completed date this month</h2>
                  <p className="mt-1 text-[11px] font-bold text-[#00d97e]">{expenseCycleName}</p>
                  <p className="mt-1 text-xs text-[#8b8bb3]">Your spending month runs from {expenseCycleRuleText()}. Add past dates, then edit the amount, category, or note whenever needed.</p>
                </div>
                <div className="shrink-0 rounded-lg bg-[#00d97e15] px-3 py-2 text-sm font-bold text-[#00d97e]">{formatRupees(currentMonthExpenseTotal)}</div>
              </div>

              <div className="mt-4 grid grid-cols-2 gap-2 md:grid-cols-4" aria-label="This month: received, spent and saved">
                <div className="rounded-lg border border-[#00d97e40] bg-[#13132a] p-3">
                  <p className="text-[10px] font-bold uppercase tracking-[.16em] text-[#8b8bb3]">💰 Received</p>
                  <p className="mt-1 text-lg font-bold text-[#00d97e]">{formatBudgetRupees(currentMonthMoney.receivedPaise)}</p>
                  <p className="text-[10px] text-[#52527a]">{currentMonthMoney.receivedCount} {currentMonthMoney.receivedCount === 1 ? 'entry' : 'entries'}</p>
                </div>
                <div className="rounded-lg border border-[#4f8ef740] bg-[#13132a] p-3">
                  <p className="text-[10px] font-bold uppercase tracking-[.16em] text-[#8b8bb3]">💸 Spent</p>
                  <p className="mt-1 text-lg font-bold text-[#e8e8f5]">{formatBudgetRupees(currentMonthMoney.spentPaise)}</p>
                  <p className="text-[10px] text-[#52527a]">{currentMonthMoney.spentCount} {currentMonthMoney.spentCount === 1 ? 'entry' : 'entries'}</p>
                </div>
                <div className={`rounded-lg border bg-[#13132a] p-3 ${currentMonthMoney.netPaise >= 0 ? 'border-[#00d97e40]' : 'border-[#ff6b6b60]'}`}>
                  <p className="text-[10px] font-bold uppercase tracking-[.16em] text-[#8b8bb3]">{currentMonthMoney.netPaise >= 0 ? 'Left / Saved' : 'Overspent'}</p>
                  <p className={`mt-1 text-lg font-bold ${currentMonthMoney.netPaise >= 0 ? 'text-[#00d97e]' : 'text-[#ff6b6b]'}`}>{currentMonthMoney.netPaise < 0 ? '−' : ''}{formatBudgetRupees(Math.abs(currentMonthMoney.netPaise))}</p>
                  <p className="text-[10px] text-[#52527a]">Received − spent</p>
                </div>
                <div className="rounded-lg border border-[#1a1a30] bg-[#13132a] p-3">
                  <p className="text-[10px] font-bold uppercase tracking-[.16em] text-[#8b8bb3]">Savings rate</p>
                  <p className={`mt-1 text-lg font-bold ${currentMonthMoney.savingsRatePercent === null ? 'text-[#52527a]' : currentMonthMoney.savingsRatePercent >= 0 ? 'text-[#00d97e]' : 'text-[#ff6b6b]'}`}>{currentMonthMoney.savingsRatePercent === null ? '—' : `${currentMonthMoney.savingsRatePercent}%`}</p>
                  <p className="text-[10px] text-[#52527a]">{currentMonthMoney.savingsRatePercent === null ? 'Add money received to see this' : 'of money received kept'}</p>
                </div>
              </div>
              {currentMonthSalary ? (
                <p className="mt-2 text-[11px] font-bold text-[#00d97e]">💼 Salary received on {new Date(`${currentMonthSalary.dateKey}T12:00:00Z`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })} · {formatRupees(currentMonthSalary.amountPaise)}</p>
              ) : null}

              <div className={`mt-4 rounded-lg border p-3 ${budgetTone.border} ${budgetTone.bg}`}>
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <p className="text-[10px] font-bold uppercase tracking-[.22em] text-[#8b8bb3]">Monthly budget</p>
                  <p className={`text-sm font-bold ${budgetTone.text}`}>
                    {formatBudgetRupees(monthlyBudgetStatus.spentPaise)} / {formatBudgetRupees(monthlyBudgetStatus.limitPaise)} · {monthlyBudgetStatus.percent}%
                  </p>
                </div>
                <div className="relative mt-2 h-2.5 overflow-hidden rounded-full bg-[#1a1a30]" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={monthlyBudgetStatus.barPercent} aria-label="Monthly budget used">
                  <div className={`h-full rounded-full ${budgetTone.bar}`} style={{ width: `${monthlyBudgetStatus.barPercent}%` }} />
                  <div className="absolute top-0 h-full w-0.5 bg-[#e8e8f5aa]" style={{ left: `${BUDGET_WARNING_PERCENT}%` }} title={`Warning at ${formatBudgetRupees(monthlyBudgetStatus.warningAtPaise)}`} />
                </div>
                <div className="mt-2 flex flex-wrap justify-between gap-2 text-[11px] text-[#8b8bb3]">
                  <span>{monthlyBudgetStatus.level === 'over' ? `Over by ${formatBudgetRupees(monthlyBudgetStatus.overPaise)}` : `${formatBudgetRupees(monthlyBudgetStatus.remainingPaise)} remaining`}</span>
                  <span>Warning at {BUDGET_WARNING_PERCENT}% ({formatBudgetRupees(monthlyBudgetStatus.warningAtPaise)})</span>
                </div>
                {monthlyBudgetStatus.level !== 'ok' ? (
                  <p className={`mt-3 rounded-md px-3 py-2 text-xs font-bold ${budgetTone.text} ${monthlyBudgetStatus.level === 'over' ? 'bg-[#ff6b6b20]' : 'bg-[#ffb54720]'}`}>
                    {monthlyBudgetStatus.level === 'over' ? '🔴' : '⚠️'} {budgetMessage(monthlyBudgetStatus)}
                  </p>
                ) : null}
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <label className="text-[11px] text-[#8b8bb3]" htmlFor="monthly-budget-limit">Budget limit (₹)</label>
                  <input
                    id="monthly-budget-limit"
                    type="number"
                    min="1000"
                    step="1000"
                    inputMode="numeric"
                    value={budgetDraft}
                    onChange={(event) => setBudgetDraft(event.target.value)}
                    placeholder={String(expenseBudget.limitPaise / 100)}
                    className="w-32 rounded-lg border border-[#1a1a30] bg-[#13132a] px-2 py-1 text-xs text-[#e8e8f5] outline-none focus:border-[#00d97e]"
                  />
                  <button type="button" disabled={budgetSaving || !budgetDraft} onClick={() => void saveBudgetLimit()} className="rounded-lg bg-[#00d97e] px-3 py-1 text-xs font-bold text-black disabled:opacity-40">
                    {budgetSaving ? 'Saving...' : 'Save budget'}
                  </button>
                  {budgetEditMessage ? <span className="text-[11px] text-[#8b8bb3]">{budgetEditMessage}</span> : null}
                </div>
              </div>

              <div className="mt-4 flex gap-2" role="group" aria-label="Entry type">
                {(['spent', 'received'] as MoneyKind[]).map((kind) => (
                  <button
                    key={kind}
                    type="button"
                    aria-pressed={expenseDraft.kind === kind}
                    disabled={Boolean(expenseDraft.id) && expenseDraft.kind !== kind}
                    onClick={() => expenseDraft.kind !== kind && setExpenseDraft((current) => ({ ...current, kind, category: kind === 'received' ? 'Salary' : 'Food' }))}
                    className={`rounded-lg border px-4 py-2 text-xs font-bold disabled:opacity-40 ${expenseDraft.kind === kind ? 'border-[#00d97e] bg-[#00d97e15] text-[#00d97e]' : 'border-[#1a1a30] text-[#8b8bb3]'}`}
                  >
                    {kind === 'spent' ? '💸 Spent' : '💰 Received'}
                  </button>
                ))}
              </div>
              <div className="mt-3 grid gap-3 md:grid-cols-2">
                <label className="block">
                  <span className="text-[10px] font-bold uppercase tracking-[.16em] text-[#8b8bb3]">Date</span>
                  <input type="date" min={expenseCycleStart} max={wakeDateKey} value={expenseDraft.dateKey} onChange={(event) => setExpenseDraft((current) => ({ ...current, dateKey: event.target.value }))} className="mt-2 w-full rounded-lg border border-[#1a1a30] bg-[#13132a] px-3 py-2 text-sm text-[#e8e8f5] outline-none focus:border-[#00d97e]" />
                </label>
                <label className="block">
                  <span className="text-[10px] font-bold uppercase tracking-[.16em] text-[#8b8bb3]">Amount (₹)</span>
                  <input type="number" min="0.01" step="0.01" inputMode="decimal" value={expenseDraft.amount} onChange={(event) => setExpenseDraft((current) => ({ ...current, amount: event.target.value }))} placeholder="0.00" className="mt-2 w-full rounded-lg border border-[#1a1a30] bg-[#13132a] px-3 py-2 text-sm text-[#e8e8f5] outline-none focus:border-[#00d97e]" />
                </label>
                <label className="block">
                  <span className="text-[10px] font-bold uppercase tracking-[.16em] text-[#8b8bb3]">{expenseDraft.kind === 'received' ? 'Source' : 'Category'}</span>
                  <select value={expenseDraft.category} onChange={(event) => setExpenseDraft((current) => ({ ...current, category: event.target.value }))} className="mt-2 w-full rounded-lg border border-[#1a1a30] bg-[#13132a] px-3 py-2 text-sm text-[#e8e8f5] outline-none focus:border-[#00d97e]">
                    {(expenseDraft.kind === 'received' ? RECEIVED_CATEGORIES : SPENT_CATEGORIES).map((category) => <option key={category} value={category}>{category}</option>)}
                  </select>
                </label>
                <label className="block">
                  <span className="text-[10px] font-bold uppercase tracking-[.16em] text-[#8b8bb3]">Note</span>
                  <input value={expenseDraft.note} maxLength={300} onChange={(event) => setExpenseDraft((current) => ({ ...current, note: event.target.value }))} placeholder={expenseDraft.kind === 'received' ? 'Where did it come from? (optional)' : 'What did you spend on?'} className="mt-2 w-full rounded-lg border border-[#1a1a30] bg-[#13132a] px-3 py-2 text-sm text-[#e8e8f5] outline-none focus:border-[#00d97e]" />
                </label>
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <button type="button" disabled={expenseSaving} onClick={() => void saveExpense()} className="rounded-lg bg-[#00d97e] px-4 py-2 text-xs font-bold text-black disabled:opacity-50">{expenseSaving ? 'Saving…' : expenseDraft.kind === 'received' ? (expenseDraft.id ? 'Update received' : 'Save received') : expenseDraft.id ? 'Update spending' : 'Save spending'}</button>
                {expenseDraft.id ? <button type="button" onClick={() => resetExpenseDraft()} className="rounded-lg border border-[#1a1a30] px-4 py-2 text-xs font-bold text-[#8b8bb3]">Cancel edit</button> : null}
                {expenseMessage ? <span className="text-xs text-[#8b8bb3]">{expenseMessage}</span> : null}
              </div>

              <div className="mt-5 grid gap-3 md:grid-cols-[180px,1fr]">
                <div className="rounded-xl border border-[#4f8ef740] bg-[#13132a] p-3">
                  <p className="text-[10px] font-bold uppercase tracking-[.16em] text-[#8b8bb3]">Selected date total</p>
                  <p className="mt-2 text-xl font-bold text-[#4f8ef7]">{formatRupees(selectedDateExpenseTotal)}</p>
                  <p className="mt-1 text-[11px] text-[#52527a]">{new Date(`${expenseDraft.dateKey}T12:00:00Z`).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' })}</p>
                </div>
                <div className="min-w-0 rounded-xl border border-[#1a1a30] bg-[#13132a] p-3">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <p className="text-[10px] font-bold uppercase tracking-[.16em] text-[#8b8bb3]">Daily spending graph</p>
                      <p className="mt-1 text-[11px] text-[#52527a]">All saved expenses combined by date</p>
                    </div>
                    <BarChart3 className="h-4 w-4 text-[#00d97e]" />
                  </div>
                  <div className="mt-4 overflow-x-auto pb-1">
                    <div className="flex h-40 min-w-max items-end gap-2 border-b border-[#292947] px-1" role="img" aria-label="Daily spending totals for the current month">
                      {dailyExpenseTotals.map((day) => {
                        const height = day.amountPaise ? Math.max(8, Math.round(day.amountPaise / maximumDailyExpense * 112)) : 2;
                        const selected = day.dateKey === expenseDraft.dateKey;
                        return (
                          <button key={day.dateKey} type="button" onClick={() => setExpenseDraft((current) => ({ ...current, dateKey: day.dateKey }))} className="group flex w-9 shrink-0 flex-col items-center justify-end" title={`${day.dateKey}: ${formatRupees(day.amountPaise)}`}>
                            <span className="mb-1 hidden max-w-20 whitespace-nowrap text-[9px] font-bold text-[#e8e8f5] group-hover:block">{formatRupees(day.amountPaise)}</span>
                            <span className={`w-5 rounded-t transition-all ${selected ? 'bg-[#4f8ef7]' : day.amountPaise ? 'bg-[#00d97e]' : 'bg-[#292947]'}`} style={{ height: `${height}px` }} />
                            <span className={`mt-1 text-[9px] font-bold ${selected ? 'text-[#4f8ef7]' : 'text-[#52527a]'}`}>{Number(day.dateKey.slice(-2))}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </div>

              <div className="mt-5 space-y-2">
                {currentMonthExpenses.length ? currentMonthExpenses.map((expense) => (
                  <div key={expense.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#1a1a30] bg-[#13132a] px-3 py-3">
                    <div className="min-w-0">
                      <p className="flex flex-wrap items-center gap-2 text-sm font-bold text-[#e8e8f5]">{isReceived(expense) ? <span className="text-[#00d97e]">+{formatRupees(expense.amountPaise)}</span> : <span>{formatRupees(expense.amountPaise)}</span>}<span className={`rounded-full px-2 py-0.5 text-[10px] ${isReceived(expense) ? 'bg-[#00d97e15] text-[#00d97e]' : 'bg-[#4f8ef715] text-[#4f8ef7]'}`}>{isReceived(expense) ? `Received · ${expense.category}` : expense.category}</span></p>
                      <p className="mt-1 text-[11px] text-[#8b8bb3]">{new Date(`${expense.dateKey}T12:00:00Z`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}{expense.note ? ` · ${expense.note}` : ''}</p>
                    </div>
                    <div className="flex gap-2">
                      <button type="button" onClick={() => editExpense(expense)} className="rounded-lg border border-[#4f8ef740] px-3 py-2 text-xs font-bold text-[#4f8ef7]">Edit</button>
                      <button type="button" onClick={() => void deleteExpense(expense)} className="rounded-lg border border-[#ff6b6b44] px-3 py-2 text-xs font-bold text-[#ff6b6b]">Delete</button>
                    </div>
                  </div>
                )) : <div className="rounded-lg border border-dashed border-[#1a1a30] px-3 py-5 text-center text-xs text-[#52527a]">No spending or money received recorded for this month.</div>}
              </div>

              {monthlyExpenseTotals.length ? (
                <div className="mt-5 border-t border-[#1a1a30] pt-4">
                  <p className="text-[10px] font-bold uppercase tracking-[.22em] text-[#8b8bb3]">Past months</p>
                  <p className="mt-1 text-[11px] text-[#52527a]">Entries are cleared after each month ends; only the received and spent totals are kept.</p>
                  <div className="mt-3 space-y-1">
                    {monthlyExpenseTotals.map((total) => {
                      const receivedPaise = total.receivedPaise ?? 0; // older records were spending-only
                      const { netPaise } = netAndRate(receivedPaise, total.totalPaise);
                      return (
                        <div key={total.monthKey} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[#13132a] px-3 py-2 text-xs">
                          <span className="text-[#e8e8f5]">{expenseCycleLabel(total.monthKey)}</span>
                          <span className="flex flex-wrap items-center gap-3">
                            <span className="text-[#8b8bb3]">Received <span className="font-bold text-[#00d97e]">{formatBudgetRupees(receivedPaise)}</span></span>
                            <span className="text-[#8b8bb3]">Spent <span className="font-bold text-[#e8e8f5]">{formatBudgetRupees(total.totalPaise)}</span> <span className={total.totalPaise > expenseBudget.limitPaise ? 'text-[#ff6b6b]' : 'text-[#52527a]'}>({budgetStatus(total.totalPaise, expenseBudget.limitPaise).percent}% of budget)</span></span>
                            <span className="text-[#8b8bb3]">{netPaise >= 0 ? 'Saved' : 'Overspent'} <span className={`font-bold ${netPaise >= 0 ? 'text-[#00d97e]' : 'text-[#ff6b6b]'}`}>{formatBudgetRupees(Math.abs(netPaise))}</span></span>
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ) : null}
            </div>
          </section>
          {renderPointHistorySection('Date-wise progress history', 'Completed points, failed points, focus time, and daily must-target progress for the current month.', monthlyPointHistory)}
        </>
      ) : null}

      {scope === 'yearly' ? (
        <>
        {renderScopeCompletionCard('Yearly completion', 'Weighted progress for your big goals.', sectionCompletion.yearly)}
        {renderPeriodTimeTargets('yearly')}
        {renderMainTargetPeriodSummary('yearly')}
        <section className="mx-auto max-w-4xl px-5 pb-4">
          <div className="rounded-xl border border-[#1a1a30] bg-[#0f0f1d] p-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-[.22em] text-[#52527a]">Points completed tracker</p>
                <h2 className="mt-1 text-sm font-bold text-[#e8e8f5]">How many weighted points are completed in each section</h2>
              </div>
              <div className="rounded-lg bg-[#ffd16615] p-2 text-[#ffd166]">
                <Star className="h-5 w-5" />
              </div>
            </div>
            <div className="mt-4 grid gap-3 md:grid-cols-2">
              {yearlyPointsTracker.map((item) => (
                <div key={item.scope} className="rounded-xl border border-[#1a1a30] bg-[#13132a] p-3">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <p className="text-[10px] font-bold uppercase tracking-[.18em] text-[#8b8bb3]">{item.label}</p>
                      <p className="mt-1 text-xl font-bold text-[#e8e8f5]">
                        {item.completion.donePoints}/{item.completion.totalPoints} pts
                      </p>
                    </div>
                    <span className="rounded-full bg-[#00d97e15] px-2 py-1 text-xs font-bold text-[#00d97e]">{item.completion.pct}%</span>
                  </div>
                  <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-[#1a1a30]">
                    <div className="h-full rounded-full bg-[#00d97e] transition-all" style={{ width: `${item.completion.pct}%` }} />
                  </div>
                  <div className="mt-3 space-y-1.5">
                    {item.completedTasks.length ? (
                      item.completedTasks.slice(0, 6).map((task) => (
                        <div key={task.id} className="flex items-center justify-between gap-2 rounded-lg border border-[#1a1a30] bg-[#0f0f1d] px-2 py-1.5 text-xs">
                          <span className="min-w-0 truncate text-[#c8c8ee]">{task.text}</span>
                          <span className="shrink-0 font-bold text-[#ffd166]">{taskWeight(task)} pts</span>
                        </div>
                      ))
                    ) : (
                      <div className="rounded-lg border border-dashed border-[#1a1a30] px-3 py-3 text-center text-[11px] text-[#52527a]">
                        No completed tasks yet.
                      </div>
                    )}
                    {item.completedTasks.length > 6 ? (
                      <p className="text-[11px] text-[#52527a]">+{item.completedTasks.length - 6} more completed task(s)</p>
                    ) : null}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>
        <section className="mx-auto max-w-4xl px-5 pb-4">
          <div className="rounded-xl border border-[#4f8ef740] bg-[#0f0f1d] p-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-[.22em] text-[#8b8bb3]">Archived monthly summaries</p>
                <h2 className="mt-1 text-sm font-bold text-[#e8e8f5]">Each month is saved here after the 3 AM reset</h2>
              </div>
              <div className="rounded-lg bg-[#4f8ef715] p-2 text-[#4f8ef7]">
                <CalendarDays className="h-5 w-5" />
              </div>
            </div>
            <div className="mt-4 grid gap-2 md:grid-cols-2">
              {monthlySummaries.length ? (
                monthlySummaries.map((summary) => (
                  <div key={summary.monthKey} className="rounded-lg border border-[#1a1a30] bg-[#13132a] px-3 py-3">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-sm font-bold text-[#e8e8f5]">{formatMonthKey(summary.monthKey)}</p>
                      <span className="text-[10px] text-[#00d97e]">Archived</span>
                    </div>
                    <p className="mt-2 text-xs text-[#8b8bb3]">
                      Done <span className="font-bold text-[#00d97e]">{summary.completedPoints} pts</span>
                      {' · '}
                      Failed <span className="font-bold text-[#ff6b6b]">{summary.failedPoints} pts</span>
                      {' · '}
                      Focus <span className="font-bold text-[#4f8ef7]">{formatMinutes(summary.focusMinutes) || '0m'}</span>
                    </p>
                    <p className="mt-1 text-[11px] text-[#52527a]">{summary.days.filter((day) => day.completedPoints || day.failedPoints || day.focusMinutes).length} active day(s)</p>
                  </div>
                ))
              ) : (
                <div className="rounded-lg border border-dashed border-[#1a1a30] px-3 py-5 text-center text-xs text-[#52527a] md:col-span-2">
                  Your first monthly summary will appear here after the next reset.
                </div>
              )}
            </div>
          </div>
        </section>
        <section className="mx-auto grid max-w-4xl gap-4 px-5 pb-4 md:grid-cols-2">
          <div className="rounded-xl border border-[#1a1a30] bg-[#0f0f1d] p-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-[.22em] text-[#8b8bb3]">Books completed this year</p>
                <h2 className="mt-1 text-sm font-bold text-[#e8e8f5]">Reading notes</h2>
              </div>
              <div className="rounded-lg bg-[#4f8ef715] p-2 text-[#4f8ef7]">
                <Edit3 className="h-5 w-5" />
              </div>
            </div>
            <textarea
              value={yearlyNotes.completedBooks}
              onChange={(event) => updateYearlyBooks(event.target.value)}
              placeholder={'Add completed books here...\nExample:\nAtomic Habits - Jan\nDeep Work - Feb'}
              className="mt-4 min-h-36 w-full resize-y rounded-xl border border-[#1a1a30] bg-[#13132a] px-3 py-3 text-sm leading-6 text-[#e8e8f5] outline-none placeholder:text-[#52527a] focus:border-[#4f8ef7]"
            />
            <p className="mt-2 text-[11px] text-[#52527a]">
              Saved with your yearly goals. Use one line per book so it stays easy to review.
            </p>
          </div>
          <div className="rounded-xl border border-[#ff6b6b44] bg-[#0f0f1d] p-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-[.22em] text-[#ff8a8a]">Punishment</p>
                <h2 className="mt-1 text-sm font-bold text-[#e8e8f5]">Accountability rules</h2>
              </div>
              <div className="rounded-lg bg-[#ff6b6b18] p-2 text-[#ff6b6b]">
                <AlertTriangle className="h-5 w-5" />
              </div>
            </div>
            <textarea
              value={yearlyNotes.punishment}
              onChange={(event) => updateYearlyPunishment(event.target.value)}
              placeholder={'Write your punishment rules here...\nExample:\nIf I miss study 2 days in a row - no YouTube next day\nIf I miss gym 3 times in a week - extra Sunday workout'}
              className="mt-4 min-h-36 w-full resize-y rounded-xl border border-[#ff6b6b44] bg-[#13132a] px-3 py-3 text-sm leading-6 text-[#e8e8f5] outline-none placeholder:text-[#52527a] focus:border-[#ff6b6b]"
            />
            <p className="mt-2 text-[11px] text-[#52527a]">
              Keep this realistic and specific. It syncs with your yearly goals.
            </p>
          </div>
          <div className="rounded-xl border border-[#4f8ef740] bg-[#0f0f1d] p-4 md:col-span-2">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-[.22em] text-[#8b8bb3]">Goal breakdown</p>
                <h2 className="mt-1 text-sm font-bold text-[#e8e8f5]">Turn each yearly goal into monthly, weekly, and daily action</h2>
              </div>
              <div className="rounded-lg bg-[#00d97e15] p-2 text-[#00d97e]">
                <TrendingUp className="h-5 w-5" />
              </div>
            </div>
            <div className="mt-4 space-y-3">
              {store.yearly.length ? (
                store.yearly.map((task) => {
                  const breakdown = yearlyNotes.goalBreakdowns[task.id] || { monthlyMilestone: '', weeklyAction: '', dailyHabit: '' };
                  return (
                    <div key={task.id} className="rounded-xl border border-[#1a1a30] bg-[#13132a] p-3">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="flex flex-wrap items-center gap-2 text-sm font-bold text-[#e8e8f5]">
                            <span>{task.text}</span>
                            <span className="rounded-full border border-[#ffd16640] bg-[#ffd16612] px-2 py-0.5 text-[10px] font-bold text-[#ffd166]">
                              {taskWeight(task)} pts
                            </span>
                          </p>
                          <p className="mt-1 text-[11px]" style={{ color: priorities[task.priority].color }}>
                            {priorities[task.priority].label}
                          </p>
                        </div>
                        <span className={`shrink-0 rounded-full px-2 py-1 text-[11px] font-bold ${task.done ? 'bg-[#00d97e15] text-[#00d97e]' : 'bg-[#4f8ef715] text-[#4f8ef7]'}`}>
                          {task.done ? 'Done' : 'Active'}
                        </span>
                      </div>
                      <div className="mt-3 grid gap-2 md:grid-cols-3">
                        <label className="block">
                          <span className="text-[10px] font-bold uppercase tracking-[.16em] text-[#8b8bb3]">Monthly milestone</span>
                          <textarea
                            value={breakdown.monthlyMilestone}
                            onChange={(event) => updateYearlyGoalBreakdown(task.id, 'monthlyMilestone', event.target.value)}
                            placeholder="What should be true this month?"
                            rows={3}
                            className="mt-2 w-full resize-none rounded-lg border border-[#1a1a30] bg-[#0f0f1d] px-3 py-2 text-xs leading-5 text-[#e8e8f5] outline-none placeholder:text-[#52527a] focus:border-[#4f8ef7]"
                          />
                        </label>
                        <label className="block">
                          <span className="text-[10px] font-bold uppercase tracking-[.16em] text-[#8b8bb3]">Weekly action</span>
                          <textarea
                            value={breakdown.weeklyAction}
                            onChange={(event) => updateYearlyGoalBreakdown(task.id, 'weeklyAction', event.target.value)}
                            placeholder="What will I do every week?"
                            rows={3}
                            className="mt-2 w-full resize-none rounded-lg border border-[#1a1a30] bg-[#0f0f1d] px-3 py-2 text-xs leading-5 text-[#e8e8f5] outline-none placeholder:text-[#52527a] focus:border-[#00d97e]"
                          />
                        </label>
                        <label className="block">
                          <span className="text-[10px] font-bold uppercase tracking-[.16em] text-[#8b8bb3]">Daily habit</span>
                          <textarea
                            value={breakdown.dailyHabit}
                            onChange={(event) => updateYearlyGoalBreakdown(task.id, 'dailyHabit', event.target.value)}
                            placeholder="What small action repeats daily?"
                            rows={3}
                            className="mt-2 w-full resize-none rounded-lg border border-[#1a1a30] bg-[#0f0f1d] px-3 py-2 text-xs leading-5 text-[#e8e8f5] outline-none placeholder:text-[#52527a] focus:border-[#f7a04f]"
                          />
                        </label>
                      </div>
                    </div>
                  );
                })
              ) : (
                <div className="rounded-lg border border-dashed border-[#1a1a30] px-3 py-5 text-center text-xs text-[#52527a]">
                  Add yearly goals below, then break them into monthly, weekly, and daily actions here.
                </div>
              )}
            </div>
          </div>
        </section>
        </>
      ) : null}

      <section className="mx-auto grid max-w-4xl gap-4 px-5 md:grid-cols-[1fr,320px]">
        <div className="space-y-4">
          {taskGroups.map((group) => {
            return (
              <div key={group.id} className="overflow-hidden rounded-xl border border-[#1a1a30] bg-[#0f0f1d]">
                <div className="flex items-center justify-between border-b border-[#1a1a30] px-4 py-3">
                  <div>
                    <h2 className="text-sm font-bold" style={{ color: group.color }}>{group.title}</h2>
                    <p className="text-[11px] text-[#52527a]">{group.sub}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    {scope === 'today' && group.id === 'health' ? (
                      <button onClick={resetHabitTasks} className="rounded-lg border border-[#00d97e40] px-2 py-1 text-[11px] font-bold text-[#00d97e]">
                        Reset habits
                      </button>
                    ) : null}
                    <span className="text-xs font-bold" style={{ color: group.color }}>
                      {group.id === 'intentional-rest' ? `${group.total} resting` : `${group.done}/${group.total}`}
                    </span>
                  </div>
                </div>

                {group.tasks.length ? (
                  group.tasks.map((task) => (
                    <article key={task.id} className="border-b border-[#1a1a30] last:border-b-0">
                      {(() => {
                        const noteInfo = splitTaskNote(task.note);
                        const canUseSubtasks = allowsSubtasks(task);
                        const subtasks = canUseSubtasks ? task.subtasks || [] : [];
                        const doneSubtasks = subtasks.filter((subtask) => subtask.done).length;
                        const taskColor = scope === 'weekend' ? group.color : priorities[task.priority].color;
                        const taskSoft = scope === 'weekend' ? 'rgba(79,142,247,.12)' : priorities[task.priority].soft;
                        const habitMissWarning = scope === 'today' && isHabitTask(task.text) && !task.done && threeDayHabitMissWarnings.has(normalizeStrikeCode(task.text) as StrikeCode);
                        return (
                          <>
                            <div className={`flex items-stretch ${habitMissWarning ? 'bg-[#ff6b6b10] shadow-[inset_3px_0_0_#ff6b6b]' : ''}`}>
                              <button onClick={() => toggleTask(task.id)} className="flex flex-1 items-start gap-3 px-4 py-3 text-left">
                                <span
                                  className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border"
                                  style={{ borderColor: habitMissWarning ? '#ff6b6b' : taskColor, background: task.done ? taskSoft : 'transparent' }}
                                >
                                  {task.done ? <Check className="h-3.5 w-3.5" style={{ color: taskColor }} /> : null}
                                </span>
                                <span className="min-w-0">
                                  <span className="flex flex-wrap items-center gap-2">
                                    <span className={`text-sm ${task.done ? 'text-[#52527a] line-through' : 'text-[#e8e8f5]'}`}>{task.text}</span>
                                    <span className="rounded-full border border-[#ffd16640] bg-[#ffd16612] px-2 py-0.5 text-[10px] font-bold text-[#ffd166]">
                                      {taskWeight(task)} pts
                                    </span>
                                    {scope === 'today' && isMustFollowRule(task.text) ? (
                                      <span className="rounded-full border border-[#f9731640] bg-[#f9731612] px-2 py-0.5 text-[10px] font-bold text-[#f97316]">
                                        Must follow
                                      </span>
                                    ) : null}
                                  </span>
                                  <span className="mt-1 flex flex-wrap gap-2 text-[11px] text-[#52527a]">
                                    {scope !== 'weekend' ? <span style={{ color: priorities[task.priority].color }}>{priorities[task.priority].label}</span> : null}
                                    {noteInfo.dueTime ? <span style={{ color: '#00d97e' }}>By {noteInfo.dueTime}</span> : null}
                                    {noteInfo.note ? <span>{noteInfo.note}</span> : null}
                                    {habitMissWarning ? <span style={{ color: '#ff6b6b' }}>3-day miss streak</span> : null}
                                    {scope === 'today' && restedTaskTexts.has(task.text) ? <span style={{ color: '#4f8ef7' }}>Intentional rest</span> : null}
                                    {subtasks.length ? (
                                      <span style={{ color: doneSubtasks === subtasks.length ? '#00d97e' : '#8b8bb3' }}>
                                        {doneSubtasks}/{subtasks.length} subtasks
                                      </span>
                                    ) : null}
                                    {task.done && task.investedMinutes != null ? (
                                      <span style={{ color: taskColor }}>{formatMinutes(task.investedMinutes)} invested</span>
                                    ) : null}
                                    {task.done && task.startedAt && task.completedAt ? (
                                      <span>
                                        {formatTimeShort(task.startedAt)} - {formatTimeShort(task.completedAt)}
                                      </span>
                                    ) : null}
                                  </span>
                                </span>
                              </button>
                              <button aria-label="Edit task" onClick={() => beginEdit(task)} className="w-11 border-l border-[#1a1a30] text-[#4f8ef7]">
                                <Edit3 className="mx-auto h-4 w-4" />
                              </button>
                              {scope === 'today' ? (
                                <button
                                  aria-label="Set next target"
                                  onClick={() => toggleTargetTask(task.id)}
                                  className={`w-11 border-l border-[#1a1a30] ${targetTaskIds.includes(task.id) ? 'text-[#ffd166]' : 'text-[#52527a]'}`}
                                >
                                  <Star className="mx-auto h-4 w-4" />
                                </button>
                              ) : null}
                              {scope === 'today' ? (
                                <button aria-label={restedTaskTexts.has(task.text) ? 'Intentional rest logged' : 'Log intentional rest'} disabled={restedTaskTexts.has(task.text)} onClick={() => logIntentionalRest(task)} className="w-11 border-l border-[#1a1a30] text-[#4f8ef7] disabled:cursor-not-allowed disabled:opacity-40">
                                  <Pause className="mx-auto h-4 w-4" />
                                </button>
                              ) : null}
                              <button aria-label="Log failure" onClick={() => openFailure(task)} className="w-11 border-l border-[#1a1a30] text-[#f7a04f]">
                                <AlertTriangle className="mx-auto h-4 w-4" />
                              </button>
                              <button aria-label="Delete task" onClick={() => deleteTask(task.id)} className="w-11 border-l border-[#1a1a30] text-[#ff6b6b]">
                                <Trash2 className="mx-auto h-4 w-4" />
                              </button>
                            </div>
                            {canUseSubtasks ? (
                              <div className="space-y-2 border-t border-[#1a1a30] bg-[#0b0b18] px-4 py-3">
                                {subtasks.length ? (
                                  <div className="space-y-1.5">
                                    {subtasks.map((subtask) => {
                                      const editDraft = editingSubtask?.taskId === task.id && editingSubtask.subtaskId === subtask.id ? editingSubtask : null;
                                      return (
                                      <div key={subtask.id} className="flex items-center gap-2 rounded-lg border border-[#1a1a30] bg-[#0f0f1d] px-2 py-2">
                                        <button
                                          type="button"
                                          onClick={() => toggleSubtask(task.id, subtask.id)}
                                          className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-[#4f8ef740] text-[#4f8ef7]"
                                          aria-label={subtask.done ? 'Mark subtask pending' : 'Mark subtask done'}
                                        >
                                          {subtask.done ? <Check className="h-3.5 w-3.5" /> : null}
                                        </button>
                                        {editDraft && !isChessHabitText(task.text) ? (
                                          <input
                                            autoFocus
                                            value={editDraft.text}
                                            onChange={(event) => setEditingSubtask({ taskId: task.id, subtaskId: subtask.id, text: event.target.value })}
                                            onBlur={() => saveSubtaskText(task.id, subtask.id, editDraft.text)}
                                            onKeyDown={(event) => {
                                              if (event.key === 'Enter') {
                                                event.preventDefault();
                                                saveSubtaskText(task.id, subtask.id, editDraft.text);
                                              }
                                              if (event.key === 'Escape') setEditingSubtask(null);
                                            }}
                                            className="min-w-0 flex-1 rounded-md border border-[#4f8ef7] bg-[#07070f] px-2 py-1 text-xs text-[#c8c8ee] outline-none"
                                            aria-label="Edit subtask"
                                          />
                                        ) : (
                                          isChessHabitText(task.text) ? (
                                            <span className={`min-w-0 flex-1 text-left text-xs ${subtask.done ? 'text-[#52527a] line-through' : 'text-[#c8c8ee]'}`}>{subtask.text}</span>
                                          ) : (
                                          <button
                                            type="button"
                                            onClick={() => setEditingSubtask({ taskId: task.id, subtaskId: subtask.id, text: subtask.text })}
                                            className={`min-w-0 flex-1 text-left text-xs ${subtask.done ? 'text-[#52527a] line-through' : 'text-[#c8c8ee]'}`}
                                            aria-label={`Edit subtask ${subtask.text}`}
                                          >
                                            {subtask.text}
                                          </button>
                                          )
                                        )}
                                        {isChessHabitText(task.text) ? null : (
                                        <button type="button" onClick={() => deleteSubtask(task.id, subtask.id)} className="rounded-md px-2 py-1 text-[#ff6b6b]" aria-label="Delete subtask">
                                          <Trash2 className="h-3.5 w-3.5" />
                                        </button>
                                        )}
                                      </div>
                                      );
                                    })}
                                  </div>
                                ) : isOfficeWorkText(task.text) ? (
                                  <p className="text-[11px] text-[#8b8bb3]">{OFFICE_SUBTASK_EMPTY_PROMPT}</p>
                                ) : null}
                                {isChessHabitText(task.text) ? null : (
                                <div className="flex gap-2">
                                  <input
                                    value={subtaskDrafts[task.id] || ''}
                                    onChange={(event) => setSubtaskDrafts((current) => ({ ...current, [task.id]: event.target.value }))}
                                    onKeyDown={(event) => {
                                      if (event.key === 'Enter') addSubtask(task.id);
                                    }}
                                    placeholder={isOfficeWorkText(task.text) ? OFFICE_SUBTASK_PLACEHOLDER : '+ Add subtask'}
                                    className="min-w-0 flex-1 rounded-lg border border-[#1a1a30] bg-[#07070f] px-3 py-2 text-xs outline-none placeholder:text-[#52527a] focus:border-[#4f8ef7]"
                                  />
                                  <button type="button" onClick={() => addSubtask(task.id)} className="rounded-lg border border-[#4f8ef740] px-3 py-2 text-xs font-bold text-[#4f8ef7]">
                                    Add
                                  </button>
                                </div>
                                )}
                              </div>
                            ) : null}
                          </>
                        );
                      })()}
                    </article>
                  ))
                ) : (
                  <div className="px-4 py-6 text-center text-sm text-[#52527a]">No tasks here yet.</div>
                )}
              </div>
            );
          })}
        </div>

        <aside className="h-fit rounded-xl border border-[#1a1a30] bg-[#13132a] p-4">
          <h2 className="text-sm font-bold">{editing ? 'Edit task' : 'Add task'}</h2>
          <div className="mt-3 space-y-3">
            <input
              value={draft.text}
              onChange={(event) => setDraft((current) => ({ ...current, text: event.target.value }))}
              onKeyDown={(event) => {
                if (event.key === 'Enter') saveTask();
              }}
              placeholder="Task name"
              className="w-full rounded-lg border border-[#1a1a30] bg-[#0f0f1d] px-3 py-2 text-sm outline-none focus:border-[#00d97e]"
            />
            <input
              value={draft.note}
              onChange={(event) => setDraft((current) => ({ ...current, note: event.target.value }))}
              placeholder="Note (optional)"
              className="w-full rounded-lg border border-[#1a1a30] bg-[#0f0f1d] px-3 py-2 text-sm outline-none focus:border-[#00d97e]"
            />
            <label className="block">
              <span className="mb-2 block text-[10px] font-bold uppercase tracking-[.18em] text-[#52527a]">Weight points</span>
              <input
                type="number"
                min="0"
                max="100"
                inputMode="numeric"
                value={draft.weight}
                onChange={(event) => setDraft((current) => ({ ...current, weight: event.target.value.replace(/[^\d]/g, '') }))}
                onBlur={() => setDraft((current) => ({ ...current, weight: String(normalizeTaskWeight(current.weight, 1)) }))}
                className="w-full rounded-lg border border-[#1a1a30] bg-[#0f0f1d] px-3 py-2 text-sm outline-none focus:border-[#00d97e]"
              />
              <p className="mt-1 text-[11px] text-[#52527a]">Use 5 for most important tasks, 3 for important habits, 1 for small work.</p>
            </label>
            <div>
              <p className="mb-2 text-[10px] font-bold uppercase tracking-[.18em] text-[#52527a]">Subtasks</p>
              {isOfficeWorkText(draft.text) ? (
                <p className="rounded-lg border border-[#4f8ef740] bg-[#4f8ef715] px-3 py-2 text-xs text-[#8b8bb3]">Office work always has a daily subtask list.</p>
              ) : isChessHabitText(draft.text) ? (
                <p className="rounded-lg border border-[#4f8ef740] bg-[#4f8ef715] px-3 py-2 text-xs text-[#8b8bb3]">Chess always has five daily subtasks: 1 hour Chess.com puzzles, 1 hour Lichess puzzles, Opening study, Endgame study, and Read chess books. Tick all five to complete Chess.</p>
              ) : (
              <div className="grid grid-cols-2 gap-2">
                {[
                  { value: true, label: 'Need subtasks' },
                  { value: false, label: 'No subtasks' }
                ].map((option) => {
                  const isActive = draft.allowSubtasks === option.value;
                  return (
                    <button
                      key={option.label}
                      type="button"
                      onClick={() => setDraft((current) => ({ ...current, allowSubtasks: option.value }))}
                      className={`rounded-lg border px-3 py-2 text-xs font-bold transition ${
                        isActive ? 'border-[#00d97e] bg-[#00d97e15] text-[#00d97e]' : 'border-[#1a1a30] bg-[#0f0f1d] text-[#8b8bb3]'
                      }`}
                    >
                      {option.label}
                    </button>
                  );
                })}
              </div>
              )}
            </div>
            {scope !== 'today' && scope !== 'weekend' ? (
              <div>
                <p className="mb-2 text-[10px] font-bold uppercase tracking-[.18em] text-[#52527a]">Priority</p>
                <div className="grid grid-cols-2 gap-2">
                  {Object.entries(priorities).map(([key, value]) => {
                    const isActive = draft.priority === key;
                    return (
                      <button
                        key={key}
                        type="button"
                        onClick={() => setDraft((current) => ({ ...current, priority: key as Priority }))}
                        className="rounded-lg border px-3 py-2 text-xs font-bold transition"
                        style={{
                          borderColor: isActive ? value.color : '#1a1a30',
                          background: isActive ? value.soft : '#0f0f1d',
                          color: isActive ? value.color : '#8b8bb3'
                        }}
                      >
                        {value.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : null}
            {scope === 'today' ? (
              <div>
                <p className="mb-2 text-[10px] font-bold uppercase tracking-[.18em] text-[#52527a]">Time block</p>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {SCHEDULE_BLOCKS.map((key) => {
                    const value = blocks[key];
                    const isActive = draft.block === key;
                    return (
                      <button
                        key={key}
                        type="button"
                        onClick={() => setDraft((current) => ({ ...current, block: key as Block }))}
                        className={`rounded-lg border px-2 py-2 text-xs font-bold transition ${
                          isActive ? 'border-[#4f8ef7] bg-[#4f8ef715] text-[#4f8ef7]' : 'border-[#1a1a30] bg-[#0f0f1d] text-[#8b8bb3]'
                        }`}
                      >
                        {value.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : null}
            {scope === 'today' ? (
              <label className="block">
                <span className="mb-2 block text-[10px] font-bold uppercase tracking-[.18em] text-[#52527a]">Complete by</span>
                <input
                  type="time"
                  value={draft.dueTime}
                  onChange={(event) => setDraft((current) => ({ ...current, dueTime: event.target.value }))}
                  className="w-full rounded-lg border border-[#1a1a30] bg-[#0f0f1d] px-3 py-2 text-sm outline-none focus:border-[#00d97e]"
                />
              </label>
            ) : null}
            <button onClick={saveTask} className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#00d97e] px-3 py-3 text-sm font-bold text-black">
              <Save className="h-4 w-4" />
              {editing ? 'Save changes' : 'Add task'}
            </button>
            {editing ? (
              <button onClick={resetDraft} className="w-full rounded-lg border border-[#1a1a30] px-3 py-2 text-sm text-[#8b8bb3]">Cancel edit</button>
            ) : null}
            {scope === 'today' && store.today.some((task) => task.done) ? (
              <button onClick={clearCompletedDailyTasks} className="w-full rounded-lg border border-[#ff6b6b44] px-3 py-2 text-sm font-bold text-[#ff6b6b]">
                Clear completed daily tasks
              </button>
            ) : null}
          </div>

          <div className="mt-5 border-t border-[#1a1a30] pt-4">
            <h3 className="text-xs font-bold uppercase tracking-[.2em] text-[#52527a]">Backup</h3>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <button onClick={copyBackup} className="flex items-center justify-center gap-2 rounded-lg border border-[#1a1a30] px-2 py-2 text-xs text-[#8b8bb3]">
                <Copy className="h-3.5 w-3.5" /> Copy
              </button>
              <button onClick={downloadBackup} className="flex items-center justify-center gap-2 rounded-lg border border-[#1a1a30] px-2 py-2 text-xs text-[#8b8bb3]">
                <Download className="h-3.5 w-3.5" /> Export
              </button>
              <label className="flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-[#1a1a30] px-2 py-2 text-xs text-[#8b8bb3]">
                <Upload className="h-3.5 w-3.5" /> Import
                <input type="file" accept="application/json" className="hidden" onChange={(event) => importBackup(event.target.files?.[0])} />
              </label>
              <button onClick={resetAll} className="flex items-center justify-center gap-2 rounded-lg border border-[#ff6b6b44] px-2 py-2 text-xs text-[#ff6b6b]">
                <RotateCcw className="h-3.5 w-3.5" /> Reset
              </button>
            </div>
          </div>

          {scope !== 'monthly' ? (
            <div className="mt-5 border-t border-[#1a1a30] pt-4">
              <h3 className="text-xs font-bold uppercase tracking-[.2em] text-[#52527a]">{sideMissLogTitle}</h3>
              <div className="mt-3 space-y-2">
                {sideMissLog.length ? (
                  sideMissLog.map((activity) => (
                    <div key={activity.id} className="rounded-lg border border-[#1a1a30] bg-[#0f0f1d] px-3 py-2">
                      <p className="text-sm text-[#e8e8f5]">{activity.taskText}</p>
                      <p className="mt-1 text-[11px] text-[#8b8bb3]">
                        {activity.reason || 'Missed'}
                        {activity.note ? ` - ${activity.note}` : ''}
                        {' - '}
                        {formatDateShort(activity.createdAt)}
                      </p>
                    </div>
                  ))
                ) : (
                  <div className="rounded-lg border border-dashed border-[#1a1a30] px-3 py-4 text-center text-[11px] text-[#52527a]">
                    Nothing logged yet.
                  </div>
                )}
              </div>
            </div>
          ) : null}

          {(scope === 'today' || scope === 'weekend') && completedInCurrentScope.length ? (
            <div className="mt-5 border-t border-[#1a1a30] pt-4">
              <h3 className="text-xs font-bold uppercase tracking-[.2em] text-[#52527a]">
                {scope === 'weekend' ? 'Completed weekend tasks' : 'Completed tasks'}
              </h3>
              <div className="mt-3 space-y-2">
                {completedInCurrentScope.map((task) => {
                  const noteInfo = splitTaskNote(task.note);
                  return (
                    <div key={task.id} className="rounded-lg border border-[#1a1a30] bg-[#0f0f1d] px-3 py-2">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="flex flex-wrap items-center gap-2 text-sm text-[#e8e8f5]">
                            <span>{task.text}</span>
                            <span className="rounded-full border border-[#ffd16640] bg-[#ffd16612] px-2 py-0.5 text-[10px] font-bold text-[#ffd166]">
                              {taskWeight(task)} pts
                            </span>
                          </p>
                          <p className="mt-1 flex flex-wrap gap-2 text-[11px] text-[#8b8bb3]">
                            <span style={{ color: priorities[task.priority].color }}>{priorities[task.priority].label}</span>
                            {noteInfo.dueTime ? <span className="text-[#00d97e]">By {noteInfo.dueTime}</span> : null}
                            {task.investedMinutes != null ? <span>{formatMinutes(task.investedMinutes)} invested</span> : null}
                            {allowsSubtasks(task) && task.subtasks?.length ? (
                              <span>
                                {task.subtasks.filter((subtask) => subtask.done).length}/{task.subtasks.length} subtasks
                              </span>
                            ) : null}
                          </p>
                        </div>
                        <button onClick={() => toggleTask(task.id)} className="shrink-0 rounded-lg border border-[#1a1a30] px-2 py-1 text-[11px] font-bold text-[#8b8bb3]">
                          Undo
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : null}
        </aside>
      </section>

      <div className={`fixed inset-0 z-[99996] flex items-end justify-center bg-black/70 px-4 transition ${scoreOpen ? 'visible opacity-100' : 'pointer-events-none invisible opacity-0'}`}>
        <div className="w-full max-w-md rounded-t-3xl border border-[#1a1a30] bg-[#12122a] p-5 pb-[calc(env(safe-area-inset-bottom,0px)+20px)]">
          <div className="mx-auto mb-4 h-1.5 w-12 rounded-full bg-[#1a1a30]" />
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-[10px] font-bold uppercase tracking-[.22em] text-[#52527a]">Score details</p>
              <h2 className="mt-1 text-base font-bold text-[#e8e8f5]">Today and week snapshot</h2>
            </div>
            <div className="rounded-lg bg-[#4f8ef715] p-2 text-[#4f8ef7]">
              <BarChart3 className="h-5 w-5" />
            </div>
          </div>
          <div className="mt-4 rounded-xl border border-[#1a1a30] bg-[#0f0f1d] p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-[.22em] text-[#52527a]">Overall score</p>
                <p className="mt-1 text-3xl font-bold text-[#e8e8f5]">{overallScore}</p>
              </div>
              <div className="rounded-lg bg-[#00d97e15] p-2 text-[#00d97e]">
                <BarChart3 className="h-5 w-5" />
              </div>
            </div>
            <div className="mt-3 h-2 overflow-hidden rounded-full bg-[#1a1a30]">
              <div className="h-full rounded-full bg-[#00d97e]" style={{ width: `${overallScore}%` }} />
            </div>
            <p className="mt-2 text-[11px] text-[#8b8bb3]">A mix of completions, consistency, time invested, and logged failures.</p>
          </div>
          <div className="mt-3 rounded-xl border border-[#1a1a30] bg-[#0f0f1d] p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-[.22em] text-[#52527a]">This week</p>
                <p className="mt-1 text-3xl font-bold text-[#e8e8f5]">{analytics.totals.completions}</p>
              </div>
              <div className="rounded-lg bg-[#4f8ef715] p-2 text-[#4f8ef7]">
                <TrendingUp className="h-5 w-5" />
              </div>
            </div>
            <div className="mt-3 grid grid-cols-3 gap-2 text-[11px] text-[#8b8bb3]">
              <div className="rounded-lg border border-[#1a1a30] bg-[#13132a] px-2 py-2">
                <p className="text-[10px] text-[#52527a]">Done</p>
                <p className="mt-1 text-sm font-bold text-[#00d97e]">{analytics.totals.completions}</p>
              </div>
              <div className="rounded-lg border border-[#1a1a30] bg-[#13132a] px-2 py-2">
                <p className="text-[10px] text-[#52527a]">Fails</p>
                <p className="mt-1 text-sm font-bold text-[#ff6b6b]">{analytics.totals.failures}</p>
              </div>
              <div className="rounded-lg border border-[#1a1a30] bg-[#13132a] px-2 py-2">
                <p className="text-[10px] text-[#52527a]">Time</p>
                <p className="mt-1 text-sm font-bold text-[#f7a04f]">{formatMinutes(analytics.totals.minutes) || '0m'}</p>
              </div>
            </div>
          </div>
          <button onClick={() => setScoreOpen(false)} className="mt-4 w-full rounded-xl border border-[#1a1a30] px-3 py-3 text-sm text-[#8b8bb3]">
            Close
          </button>
        </div>
      </div>

      <div className={`fixed inset-0 z-[99997] flex items-end justify-center bg-black/70 px-4 transition ${calendarOpen ? 'visible opacity-100' : 'pointer-events-none invisible opacity-0'}`}>
        <div className="w-full max-w-md rounded-t-3xl border border-[#1a1a30] bg-[#12122a] p-5 pb-[calc(env(safe-area-inset-bottom,0px)+20px)]">
          <div className="mx-auto mb-4 h-1.5 w-12 rounded-full bg-[#1a1a30]" />
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-[10px] font-bold uppercase tracking-[.22em] text-[#52527a]">Calendar heatmap</p>
              <h2 className="mt-1 text-base font-bold text-[#e8e8f5]">{MONTH_LABELS[calendarCursor.getMonth()]} {calendarCursor.getFullYear()}</h2>
            </div>
            <div className="flex gap-2">
              <button
                onClick={() => setCalendarCursor((current) => new Date(current.getFullYear(), current.getMonth() - 1, 1))}
                className="h-8 w-8 rounded-lg border border-[#1a1a30] text-sm text-[#8b8bb3]"
                aria-label="Previous month"
              >
                &lt;
              </button>
              <button
                onClick={() => setCalendarCursor((current) => new Date(current.getFullYear(), current.getMonth() + 1, 1))}
                className="h-8 w-8 rounded-lg border border-[#1a1a30] text-sm text-[#8b8bb3]"
                aria-label="Next month"
              >
                &gt;
              </button>
            </div>
          </div>
          <div className="mt-4 grid grid-cols-7 gap-1">
            {WEEKDAY_LABELS.map((label, index) => (
              <div key={`${label}-${index}`} className="py-1 text-center text-[10px] font-bold text-[#52527a]">
                {label}
              </div>
            ))}
            {calendarDays.map((day) => {
              const isToday = day.date ? toISODate(day.date) === toISODate(new Date()) : false;
              const stateClass =
                day.status === 'green'
                  ? 'border-[#00d97e40] bg-[#00d97e] text-black'
                  : day.status === 'red'
                    ? 'border-[#ff6b6b44] bg-[#ff6b6b22] text-[#ff6b6b]'
                    : 'border-[#1a1a30] bg-[#13132a] text-[#52527a]';
              return (
                <div
                  key={day.key}
                  className={`flex aspect-square min-h-10 items-center justify-center rounded-lg border text-xs font-bold ${day.day ? stateClass : 'border-transparent bg-transparent'} ${
                    isToday ? 'ring-1 ring-white/80' : ''
                  }`}
                  title={day.date ? `${formatDateShort(day.date.toISOString())}: ${day.status}` : undefined}
                >
                  {day.day || ''}
                </div>
              );
            })}
          </div>
          <div className="mt-3 flex flex-wrap gap-3 text-[11px] text-[#8b8bb3]">
            <span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded bg-[#00d97e]" />All done</span>
            <span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded bg-[#ff6b6b55]" />Incomplete</span>
          </div>
          <button onClick={() => setCalendarOpen(false)} className="mt-4 w-full rounded-xl border border-[#1a1a30] px-3 py-3 text-sm text-[#8b8bb3]">
            Close
          </button>
        </div>
      </div>

      <div className={`fixed inset-0 z-[99999] flex items-end justify-center bg-black/60 px-4 transition ${timingTask ? 'visible opacity-100' : 'pointer-events-none invisible opacity-0'}`}>
        <div className="w-full max-w-md rounded-t-3xl border border-[#1a1a30] bg-[#12122a] p-5 pb-[calc(env(safe-area-inset-bottom,0px)+20px)]">
          <div className="mx-auto mb-4 h-1.5 w-12 rounded-full bg-[#1a1a30]" />
          <div className="text-[10px] font-bold uppercase tracking-[.28em] text-[#8b8bb3]">Task completed</div>
          <div className="mt-2 text-base font-bold text-[#e8e8f5]">{timingTask?.text}</div>
          <div className="mt-4 text-[11px] text-[#8b8bb3]">When did you start this task?</div>
          <div className="mt-2 grid grid-cols-2 gap-2 text-[11px]">
            <div className="rounded-xl border border-[#1a1a30] bg-[#0f0f1d] px-3 py-2">
              <p className="text-[#52527a]">Start</p>
              <p className="mt-1 font-bold text-[#e8e8f5]">{timingStart || '-'}</p>
            </div>
            <div className="rounded-xl border border-[#1a1a30] bg-[#0f0f1d] px-3 py-2">
              <p className="text-[#52527a]">End</p>
              <p className="mt-1 font-bold text-[#00d97e]">{timingEnd || '-'}</p>
            </div>
          </div>
          <div className="mt-2 grid grid-cols-2 gap-2">
            <label className="block">
              <span className="text-[10px] font-bold uppercase tracking-[.18em] text-[#52527a]">Start time</span>
              <input
                type="time"
                value={timingStart}
                onChange={(event) => {
                  setTimingStart(event.target.value);
                  updateTimingPreview(event.target.value, timingEnd);
                }}
                className="mt-1 w-full rounded-xl border border-[#1a1a30] bg-[#0f0f1d] px-3 py-3 text-center text-base text-[#e8e8f5] outline-none focus:border-[#00d97e]"
              />
            </label>
            <label className="block">
              <span className="text-[10px] font-bold uppercase tracking-[.18em] text-[#52527a]">End time</span>
              <input
                type="time"
                value={timingEnd}
                onChange={(event) => {
                  setTimingEnd(event.target.value);
                  updateTimingPreview(timingStart, event.target.value);
                }}
                className="mt-1 w-full rounded-xl border border-[#1a1a30] bg-[#0f0f1d] px-3 py-3 text-center text-base text-[#e8e8f5] outline-none focus:border-[#00d97e]"
              />
            </label>
          </div>
          <div className="mt-3 rounded-xl border border-[#1a1a30] bg-[#0f0f1d] px-4 py-3 text-sm text-[#8b8bb3]">{timingPreview}</div>
          <div className="mt-4 flex gap-2">
            <button
              onClick={() => {
                const now = new Date();
                const value = formatClock(now);
                setTimingStart(value);
                setTimingEnd(value);
                updateTimingPreview(value, value);
              }}
              className="flex-1 rounded-xl border border-[#1a1a30] bg-[#0f0f1d] px-3 py-3 text-sm text-[#8b8bb3]"
            >
              Just now
            </button>
            <button onClick={confirmTiming} className="flex-1 rounded-xl bg-[#00d97e] px-3 py-3 text-sm font-bold text-black">
              Save & Complete
            </button>
          </div>
          <button
            onClick={() => {
              setTimingTask(null);
              setTimingScope('today');
              setTimingStart('');
              setTimingEnd('');
              setTimingPreview('-');
            }}
            className="mt-2 w-full rounded-xl px-3 py-3 text-sm text-[#52527a]"
          >
            Cancel
          </button>
        </div>
      </div>


      <div className={`fixed inset-0 z-[99998] flex items-end justify-center bg-black/60 px-4 transition ${failureTask ? 'visible opacity-100' : 'pointer-events-none invisible opacity-0'}`}>
        <div className="w-full max-w-md rounded-t-3xl border border-[#1a1a30] bg-[#12122a] p-5 pb-[calc(env(safe-area-inset-bottom,0px)+20px)]">
          <div className="mx-auto mb-4 h-1.5 w-12 rounded-full bg-[#1a1a30]" />
          <div className="text-[10px] font-bold uppercase tracking-[.28em] text-[#8b8bb3]">Log failure</div>
          <div className="mt-2 text-base font-bold text-[#e8e8f5]">{failureTask?.text}</div>
          <div className="mt-4 grid gap-2">
            <label className="text-[11px] text-[#8b8bb3]">Why did it slip?</label>
            <select
              value={failureReason}
              onChange={(event) => setFailureReason(event.target.value as (typeof FAILURE_REASONS)[number])}
              className="w-full rounded-xl border border-[#1a1a30] bg-[#0f0f1d] px-4 py-3 text-sm text-[#e8e8f5] outline-none focus:border-[#ff6b6b]"
            >
              {FAILURE_REASONS.map((reason) => (
                <option key={reason} value={reason}>
                  {reason}
                </option>
              ))}
            </select>
            <textarea
              value={failureNote}
              onChange={(event) => setFailureNote(event.target.value)}
              placeholder="Optional note"
              className="min-h-24 w-full rounded-xl border border-[#1a1a30] bg-[#0f0f1d] px-4 py-3 text-sm text-[#e8e8f5] outline-none focus:border-[#ff6b6b]"
            />
            <div className="rounded-xl border border-[#1a1a30] bg-[#0f0f1d] px-4 py-3 text-[11px] text-[#8b8bb3]">
              Today failures move into tomorrow work and stay visible in your failure log.
            </div>
          </div>
          <div className="mt-4 flex gap-2">
            <button
              onClick={() => {
                setFailureTask(null);
                setFailureScope('today');
                setFailureReason('Tired');
                setFailureNote('');
              }}
              className="flex-1 rounded-xl border border-[#1a1a30] bg-[#0f0f1d] px-3 py-3 text-sm text-[#8b8bb3]"
            >
              Cancel
            </button>
            <button onClick={saveFailure} className="flex-1 rounded-xl bg-[#ff6b6b] px-3 py-3 text-sm font-bold text-black">
              Save failure
            </button>
          </div>
        </div>
      </div>

      <div className={`fixed inset-0 z-[100000] flex items-end justify-center bg-black/70 px-4 transition ${targetConflict ? 'visible opacity-100' : 'pointer-events-none invisible opacity-0'}`}>
        <div className="w-full max-w-md rounded-t-3xl border border-[#1a1a30] bg-[#12122a] p-5 pb-[calc(env(safe-area-inset-bottom,0px)+20px)]">
          <div className="mx-auto mb-4 h-1.5 w-12 rounded-full bg-[#1a1a30]" />
          <div className="text-[10px] font-bold uppercase tracking-[.28em] text-[#f7a04f]">Newer data found</div>
          <h2 className="mt-2 text-base font-bold text-[#e8e8f5]">Another browser has a newer timer target.</h2>
          <p className="mt-2 text-sm leading-6 text-[#8b8bb3]">
            Keep your current target list, or use the cloud version from the other browser.
          </p>
          {targetConflict ? (
            <div className="mt-4 rounded-xl border border-[#1a1a30] bg-[#0f0f1d] p-3 text-xs text-[#8b8bb3]">
              <div className="flex justify-between gap-3">
                <span>Cloud target tasks</span>
                <span className="font-bold text-[#e8e8f5]">{targetConflict.taskIds.length}</span>
              </div>
              <div className="mt-2 flex justify-between gap-3">
                <span>Cloud timer</span>
                <span className="font-bold text-[#e8e8f5]">{targetConflict.running ? 'Running' : 'Paused'} · {formatCountdown(targetConflict.remainingMs)}</span>
              </div>
            </div>
          ) : null}
          <div className="mt-4 grid grid-cols-2 gap-2">
            <button onClick={keepLocalTargetConflict} className="rounded-xl border border-[#1a1a30] bg-[#0f0f1d] px-3 py-3 text-sm font-bold text-[#8b8bb3]">
              Keep mine
            </button>
            <button onClick={useCloudTargetConflict} className="rounded-xl bg-[#00d97e] px-3 py-3 text-sm font-bold text-black">
              Use cloud
            </button>
          </div>
        </div>
      </div>
    </main>
  );
}

