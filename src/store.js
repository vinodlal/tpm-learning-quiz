// App state: loads bundled data, owns progress records + settings,
// provides curriculum/queue selectors. All persistence via IndexedDB.
import inventory from './data/concept_inventory.json';
import bank from './data/question_bank.json';
import * as db from './db.js';
import {
  newProgress,
  applyAnswer,
  isMastered,
  isDue,
  masteryPercent,
  todayStr
} from './srs.js';

export const concepts = inventory.concepts;
export const questions = bank.questions;
export const conceptById = new Map(concepts.map((c) => [c.concept_id, c]));
export const questionsByConcept = new Map();
for (const q of questions) {
  if (!questionsByConcept.has(q.concept_id)) questionsByConcept.set(q.concept_id, []);
  questionsByConcept.get(q.concept_id).push(q);
}

export const state = {
  progress: new Map(), // concept_id -> record
  settings: {
    key: 'settings',
    newPerDay: 5,
    startDate: null
  },
  answerLog: { key: 'answerLog', entries: [] }, // {day, concept_id, question_id, correct, ts}
  finalTests: { key: 'finalTests', attempts: [] }
};

export async function init() {
  await db.requestPersistence();
  const [progressRows, settings, answerLog, finalTests] = await Promise.all([
    db.getAll('progress'),
    db.get('meta', 'settings'),
    db.get('meta', 'answerLog'),
    db.get('meta', 'finalTests')
  ]);
  for (const c of concepts) {
    state.progress.set(c.concept_id, newProgress(c.concept_id));
  }
  for (const row of progressRows) {
    if (state.progress.has(row.concept_id)) state.progress.set(row.concept_id, row);
  }
  if (settings) state.settings = Object.assign(state.settings, settings);
  if (answerLog) state.answerLog = answerLog;
  if (finalTests) state.finalTests = finalTests;
  if (!state.settings.startDate) {
    state.settings.startDate = todayStr();
    await saveSettings();
  }
}

export function saveSettings() {
  return db.put('meta', state.settings);
}

export function currentDay() {
  const start = new Date(state.settings.startDate + 'T12:00:00');
  const now = new Date(todayStr() + 'T12:00:00');
  const diff = Math.floor((now - start) / 86400000);
  return Math.max(1, Math.min(21, diff + 1));
}

export function phaseOfDay(day) {
  return day <= 7 ? 1 : day <= 14 ? 2 : 3;
}

// ---- queues -------------------------------------------------------------

export function dueReviews(today = todayStr()) {
  const out = [];
  for (const p of state.progress.values()) {
    if (isDue(p, today)) out.push(p);
  }
  out.sort((a, b) => (a.due < b.due ? -1 : a.due > b.due ? 1 : 0));
  return out;
}

// New concepts for today: unlocked by curriculum day, not yet introduced.
export function newConceptsForToday(limit) {
  const day = currentDay();
  const n = limit != null ? limit : state.settings.newPerDay;
  const candidates = concepts.filter((c) => {
    const p = state.progress.get(c.concept_id);
    return !p.introduced && c.day_assigned <= day;
  });
  candidates.sort((a, b) =>
    a.day_assigned - b.day_assigned ||
    a.concept_id.localeCompare(b.concept_id)
  );
  return candidates.slice(0, n);
}

export function pickQuestion(conceptId) {
  const qs = questionsByConcept.get(conceptId) || [];
  if (qs.length === 0) return null;
  // rotate by total answers so repeats vary when a concept has 2+ questions
  const p = state.progress.get(conceptId);
  return qs[(p ? p.totalAnswers : 0) % qs.length];
}

// Build today's daily quiz: due reviews first, then N new concepts.
export function buildDailySession() {
  const due = dueReviews();
  const fresh = newConceptsForToday();
  const items = [
    ...due.map((p) => ({ concept_id: p.concept_id, kind: 'review' })),
    ...fresh.map((c) => ({ concept_id: c.concept_id, kind: 'new' }))
  ];
  return items
    .map((it) => ({ ...it, question: pickQuestion(it.concept_id) }))
    .filter((it) => it.question);
}

// ---- answering ----------------------------------------------------------

export async function recordAnswer(conceptId, questionId, correct) {
  const p = state.progress.get(conceptId);
  if (!p.introduced) {
    p.introduced = true;
    p.introducedDay = currentDay();
  }
  applyAnswer(p, correct);
  state.answerLog.entries.push({
    day: currentDay(),
    concept_id: conceptId,
    question_id: questionId,
    correct,
    ts: Date.now()
  });
  await Promise.all([db.put('progress', p), db.put('meta', state.answerLog)]);
  return p;
}

// ---- stats --------------------------------------------------------------

export function overallStats() {
  let introduced = 0;
  let mastered = 0;
  let masterySum = 0;
  for (const c of concepts) {
    const p = state.progress.get(c.concept_id);
    if (p.introduced) introduced++;
    if (isMastered(p)) mastered++;
    masterySum += masteryPercent(p);
  }
  const total = concepts.length;
  const answers = state.answerLog.entries;
  const correct = answers.filter((a) => a.correct).length;
  return {
    total,
    introduced,
    mastered,
    due: dueReviews().length,
    avgMastery: Math.round(masterySum / total),
    answers: answers.length,
    accuracy: answers.length ? Math.round((correct / answers.length) * 100) : 0
  };
}

export function statsByPart() {
  const parts = new Map();
  for (const c of concepts) {
    const key = c.source_type === 'enhancement' ? 'Enhancements (beyond the book)' : `Part ${c.part} — ${c.part_name}`;
    if (!parts.has(key)) parts.set(key, { name: key, order: c.source_type === 'enhancement' ? 999 : c.part, total: 0, mastered: 0, masterySum: 0 });
    const g = parts.get(key);
    g.total++;
    const p = state.progress.get(c.concept_id);
    if (isMastered(p)) g.mastered++;
    g.masterySum += masteryPercent(p);
  }
  return [...parts.values()]
    .map((g) => ({ ...g, avg: Math.round(g.masterySum / g.total) }))
    .sort((a, b) => a.order - b.order);
}

export function todayGoal() {
  const today = todayStr();
  const due = dueReviews().length;
  const fresh = newConceptsForToday().length;
  const answeredToday = new Set(
    state.answerLog.entries.filter((a) => todayStr(new Date(a.ts)) === today).map((a) => a.concept_id)
  );
  return { due, fresh, done: answeredToday.size };
}

// ---- export / import ----------------------------------------------------

export function exportProgress() {
  return JSON.stringify(
    {
      app: 'tpm-learning-quiz',
      version: 1,
      exported: new Date().toISOString(),
      settings: state.settings,
      progress: [...state.progress.values()],
      answerLog: state.answerLog,
      finalTests: state.finalTests
    },
    null,
    1
  );
}

export async function importProgress(json) {
  const data = JSON.parse(json);
  if (data.app !== 'tpm-learning-quiz') throw new Error('Not a TPM Quiz backup file');
  await db.clearStore('progress');
  const rows = data.progress || [];
  await db.putMany('progress', rows);
  state.progress = new Map();
  for (const c of concepts) state.progress.set(c.concept_id, newProgress(c.concept_id));
  for (const r of rows) if (state.progress.has(r.concept_id)) state.progress.set(r.concept_id, r);
  state.settings = Object.assign(state.settings, data.settings || {}, { key: 'settings' });
  state.answerLog = Object.assign({ key: 'answerLog', entries: [] }, data.answerLog || {});
  state.finalTests = Object.assign({ key: 'finalTests', attempts: [] }, data.finalTests || {});
  await Promise.all([
    db.put('meta', state.settings),
    db.put('meta', state.answerLog),
    db.put('meta', state.finalTests)
  ]);
}

export async function resetAll() {
  await Promise.all([db.clearStore('progress'), db.clearStore('meta')]);
  state.progress = new Map();
  for (const c of concepts) state.progress.set(c.concept_id, newProgress(c.concept_id));
  state.settings = { key: 'settings', newPerDay: 5, startDate: todayStr() };
  state.answerLog = { key: 'answerLog', entries: [] };
  state.finalTests = { key: 'finalTests', attempts: [] };
  await saveSettings();
}

export { isMastered, masteryPercent, todayStr };
