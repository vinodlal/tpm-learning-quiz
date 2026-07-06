// App state: curriculum-driven course with part gating + SM-2 review engine.
// Progression is self-paced: part N+1 unlocks when part N's quiz >= threshold.
import inventory from './data/concept_inventory.json';
import bank from './data/question_bank.json';
import curriculumData from './data/curriculum.json';
import scenarioData from './data/scenario_bank.json';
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
export const curriculum = curriculumData.parts; // ordered, part 1..N
export const scenarios = scenarioData.scenarios;
export const TOTAL_PARTS = curriculum.length;

export const conceptById = new Map(concepts.map((c) => [c.concept_id, c]));
export const questionById = new Map(questions.map((q) => [q.id, q]));
export const questionsByConcept = new Map();
for (const q of questions) {
  if (!questionsByConcept.has(q.concept_id)) questionsByConcept.set(q.concept_id, []);
  questionsByConcept.get(q.concept_id).push(q);
}
export const partByNumber = new Map(curriculum.map((p) => [p.part, p]));

export const state = {
  progress: new Map(),
  settings: {
    key: 'settings',
    unlockedUpTo: 1, // highest part currently open for study
    passThreshold: curriculumData.pass_threshold_default || 80
  },
  answerLog: { key: 'answerLog', entries: [] },
  partResults: { key: 'partResults', results: {} }, // part -> {best, passed, attempts:[]}
  scenarioLog: { key: 'scenarioLog', entries: [] }, // {scenario_id, correct, ts, context}
  finalTests: { key: 'finalTests', attempts: [] }
};

export async function init() {
  await db.requestPersistence();
  const [progressRows, settings, answerLog, partResults, scenarioLog, finalTests] =
    await Promise.all([
      db.getAll('progress'),
      db.get('meta', 'settings'),
      db.get('meta', 'answerLog'),
      db.get('meta', 'partResults'),
      db.get('meta', 'scenarioLog'),
      db.get('meta', 'finalTests')
    ]);
  for (const c of concepts) state.progress.set(c.concept_id, newProgress(c.concept_id));
  for (const row of progressRows) {
    if (state.progress.has(row.concept_id)) state.progress.set(row.concept_id, row);
  }
  if (settings) state.settings = Object.assign(state.settings, settings);
  if (!state.settings.unlockedUpTo) state.settings.unlockedUpTo = 1;
  if (!state.settings.passThreshold) state.settings.passThreshold = 80;
  if (answerLog) state.answerLog = answerLog;
  if (partResults) state.partResults = partResults;
  if (scenarioLog) state.scenarioLog = scenarioLog;
  if (finalTests) state.finalTests = finalTests;
}

export function saveSettings() {
  return db.put('meta', state.settings);
}

// ---- course structure ----------------------------------------------------

export function currentPart() {
  return Math.min(state.settings.unlockedUpTo, TOTAL_PARTS);
}

export function highestPassedPart() {
  let hp = 0;
  for (const p of curriculum) {
    const r = state.partResults.results[p.part];
    if (r && r.passed) hp = Math.max(hp, p.part);
  }
  return hp;
}

export function partStatus(partNo) {
  const r = state.partResults.results[partNo];
  if (partNo > state.settings.unlockedUpTo) return { locked: true, best: null, passed: false };
  return { locked: false, best: r ? r.best : null, passed: !!(r && r.passed) };
}

export function topicsForPart(partNo) {
  const p = partByNumber.get(partNo);
  return p ? p.topics.map((cid) => conceptById.get(cid)) : [];
}

// Day Quiz for a part: exactly its topics, same order, one question per topic.
export function quizForPart(partNo) {
  const p = partByNumber.get(partNo);
  if (!p) return [];
  return p.quiz_questions.map((qid, i) => ({
    concept_id: p.topics[i],
    kind: 'day',
    question: questionById.get(qid)
  }));
}

export async function recordPartQuiz(partNo, correct, total) {
  const score = total ? Math.round((correct / total) * 100) : 0;
  const r = state.partResults.results[partNo] || { best: 0, passed: false, attempts: [] };
  r.attempts.push({ score, ts: Date.now() });
  r.best = Math.max(r.best, score);
  const passed = score >= state.settings.passThreshold;
  r.passed = r.passed || passed;
  state.partResults.results[partNo] = r;
  // unlock strictly in order: only passing the frontier part advances it
  if (passed && partNo === state.settings.unlockedUpTo && state.settings.unlockedUpTo < TOTAL_PARTS) {
    state.settings.unlockedUpTo += 1;
  }
  await Promise.all([db.put('meta', state.partResults), saveSettings()]);
  return { score, passed, threshold: state.settings.passThreshold };
}

// ---- scenarios -----------------------------------------------------------

// A scenario is eligible only when every referenced part has been PASSED.
export function eligibleScenarios() {
  const hp = highestPassedPart();
  return scenarios.filter((s) => s.min_part_required <= hp);
}

// Weave 1-2 scenarios into review sessions once 3+ parts are unlocked.
export function scenariosForReview() {
  if (state.settings.unlockedUpTo < 3) return [];
  const pool = eligibleScenarios();
  if (pool.length === 0) return [];
  const seen = new Map();
  for (const e of state.scenarioLog.entries) {
    seen.set(e.scenario_id, (seen.get(e.scenario_id) || 0) + 1);
  }
  // least-practiced first, then random tiebreak
  const sorted = [...pool].sort(
    (a, b) => (seen.get(a.id) || 0) - (seen.get(b.id) || 0) || Math.random() - 0.5
  );
  return sorted.slice(0, Math.random() < 0.5 ? 1 : 2);
}

export async function recordScenarioAnswer(scenarioId, correct, context) {
  state.scenarioLog.entries.push({ scenario_id: scenarioId, correct, ts: Date.now(), context });
  await db.put('meta', state.scenarioLog);
}

// ---- SRS reviews (true mastery — unchanged engine) ------------------------

export function dueReviews(today = todayStr()) {
  const out = [];
  for (const p of state.progress.values()) {
    if (isDue(p, today)) out.push(p);
  }
  out.sort((a, b) => (a.due < b.due ? -1 : a.due > b.due ? 1 : 0));
  return out;
}

export function pickQuestion(conceptId) {
  const qs = questionsByConcept.get(conceptId) || [];
  if (qs.length === 0) return null;
  const p = state.progress.get(conceptId);
  return qs[(p ? p.totalAnswers : 0) % qs.length];
}

export async function recordAnswer(conceptId, questionId, correct) {
  const p = state.progress.get(conceptId);
  if (!p.introduced) {
    p.introduced = true;
    p.introducedDay = currentPart();
  }
  applyAnswer(p, correct);
  state.answerLog.entries.push({
    part: currentPart(),
    concept_id: conceptId,
    question_id: questionId,
    correct,
    ts: Date.now()
  });
  await Promise.all([db.put('progress', p), db.put('meta', state.answerLog)]);
  return p;
}

// ---- stats ----------------------------------------------------------------

export function overallStats() {
  let introduced = 0, mastered = 0, masterySum = 0;
  for (const c of concepts) {
    const p = state.progress.get(c.concept_id);
    if (p.introduced) introduced++;
    if (isMastered(p)) mastered++;
    masterySum += masteryPercent(p);
  }
  const answers = state.answerLog.entries;
  const correct = answers.filter((a) => a.correct).length;
  return {
    total: concepts.length,
    introduced,
    mastered,
    due: dueReviews().length,
    avgMastery: Math.round(masterySum / concepts.length),
    answers: answers.length,
    accuracy: answers.length ? Math.round((correct / answers.length) * 100) : 0,
    partsPassed: highestPassedPart(),
    totalParts: TOTAL_PARTS
  };
}

export function statsByCoursePart() {
  return curriculum.map((p) => {
    let masterySum = 0, mastered = 0;
    for (const cid of p.topics) {
      const pr = state.progress.get(cid);
      masterySum += masteryPercent(pr);
      if (isMastered(pr)) mastered++;
    }
    const st = partStatus(p.part);
    return {
      part: p.part,
      title: p.title,
      total: p.topics.length,
      mastered,
      avg: Math.round(masterySum / p.topics.length),
      locked: st.locked,
      best: st.best,
      passed: st.passed
    };
  });
}

// ---- export / import -------------------------------------------------------

export function exportProgress() {
  return JSON.stringify(
    {
      app: 'tpm-learning-quiz',
      version: 2,
      exported: new Date().toISOString(),
      settings: state.settings,
      progress: [...state.progress.values()],
      answerLog: state.answerLog,
      partResults: state.partResults,
      scenarioLog: state.scenarioLog,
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
  state.settings = Object.assign(
    { key: 'settings', unlockedUpTo: 1, passThreshold: 80 },
    data.settings || {},
    { key: 'settings' }
  );
  if (!state.settings.unlockedUpTo) state.settings.unlockedUpTo = 1;
  state.answerLog = Object.assign({ key: 'answerLog', entries: [] }, data.answerLog || {});
  state.partResults = Object.assign({ key: 'partResults', results: {} }, data.partResults || {});
  state.scenarioLog = Object.assign({ key: 'scenarioLog', entries: [] }, data.scenarioLog || {});
  state.finalTests = Object.assign({ key: 'finalTests', attempts: [] }, data.finalTests || {});
  await Promise.all([
    db.put('meta', state.settings),
    db.put('meta', state.answerLog),
    db.put('meta', state.partResults),
    db.put('meta', state.scenarioLog),
    db.put('meta', state.finalTests)
  ]);
}

export async function resetAll() {
  await Promise.all([db.clearStore('progress'), db.clearStore('meta')]);
  state.progress = new Map();
  for (const c of concepts) state.progress.set(c.concept_id, newProgress(c.concept_id));
  state.settings = { key: 'settings', unlockedUpTo: 1, passThreshold: 80 };
  state.answerLog = { key: 'answerLog', entries: [] };
  state.partResults = { key: 'partResults', results: {} };
  state.scenarioLog = { key: 'scenarioLog', entries: [] };
  state.finalTests = { key: 'finalTests', attempts: [] };
  await saveSettings();
}

export { isMastered, masteryPercent, todayStr };
