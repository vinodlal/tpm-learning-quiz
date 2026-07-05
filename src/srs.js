// Simplified SM-2 spaced repetition.
// Per concept we track:
//  ef            ease factor (1.3 .. 2.8)
//  intervalDays  current interval
//  due           ISO date string when next review is due
//  streakDays    consecutive correct answers on DIFFERENT days
//  lastCorrectDay / lastAnswerDay
//  introducedDay curriculum day the concept was first shown
//  totalAnswers / totalCorrect
export const MASTERY_STREAK = 3;

export function todayStr(d = new Date()) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function addDays(dateStr, n) {
  const d = new Date(dateStr + 'T12:00:00');
  d.setDate(d.getDate() + n);
  return todayStr(d);
}

export function newProgress(conceptId) {
  return {
    concept_id: conceptId,
    ef: 2.5,
    intervalDays: 0,
    due: todayStr(),
    streakDays: 0,
    lastCorrectDay: null,
    lastAnswerDay: null,
    introduced: false,
    introducedDay: null,
    totalAnswers: 0,
    totalCorrect: 0
  };
}

// Apply one answer. Returns the mutated record.
export function applyAnswer(p, correct, today = todayStr()) {
  p.totalAnswers += 1;
  if (correct) {
    p.totalCorrect += 1;
    // streak counts correct answers on different days
    if (p.lastCorrectDay !== today) {
      p.streakDays += 1;
      p.lastCorrectDay = today;
    }
    if (p.intervalDays === 0) p.intervalDays = 1;
    else if (p.intervalDays === 1) p.intervalDays = 3;
    else p.intervalDays = Math.round(p.intervalDays * p.ef);
    p.intervalDays = Math.min(p.intervalDays, 60);
    p.ef = Math.min(2.8, p.ef + 0.05);
    p.due = addDays(today, p.intervalDays);
  } else {
    // wrong: reset streak, shrink ease, re-queue sooner (due again today)
    p.streakDays = 0;
    p.lastCorrectDay = null;
    p.ef = Math.max(1.3, p.ef - 0.2);
    p.intervalDays = 0;
    p.due = today; // shows up again in today's review queue
  }
  p.lastAnswerDay = today;
  return p;
}

export function isMastered(p) {
  return p.streakDays >= MASTERY_STREAK;
}

// Per-concept mastery percent (streak progress toward mastery,
// blended with lifetime accuracy so it is meaningful early).
export function masteryPercent(p) {
  if (!p || p.totalAnswers === 0) return 0;
  const streakPart = Math.min(1, p.streakDays / MASTERY_STREAK) * 70;
  const accuracyPart = (p.totalCorrect / p.totalAnswers) * 30;
  return Math.round(streakPart + accuracyPart);
}

export function isDue(p, today = todayStr()) {
  return p.introduced && !isMastered(p) && p.due <= today;
}
