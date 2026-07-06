// Pure selection logic (no DOM/DB imports) so node tests can verify it.

export function sample(arr, n) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a.slice(0, n);
}

export const FINAL_LEVELS = [
  { n: 1, name: 'Level 1 — Recall', difficulty: 1, pass: 90, minutes: 10, size: 10 },
  { n: 2, name: 'Level 2 — Applied', difficulty: 2, pass: 85, minutes: 10, size: 10 },
  { n: 3, name: 'Level 3 — Expert & Integration', difficulty: 3, pass: 80, minutes: 10, size: 10 }
];

// Level 1/2: single-concept questions of matching difficulty.
// Level 3: scenario-bank-driven — 7 scenarios + 3 hard singles.
export function pickLevelQuestions(level, questions, scenarios) {
  if (level.n < 3) {
    const pool = questions.filter((q) => q.difficulty === level.difficulty);
    return sample(pool, level.size).map((q) => ({ type: 'question', q }));
  }
  const scen = sample(scenarios, 7).map((s) => ({ type: 'scenario', q: s }));
  const singles = sample(
    questions.filter((q) => q.difficulty === 3),
    level.size - scen.length
  ).map((q) => ({ type: 'question', q }));
  return sample([...scen, ...singles], level.size);
}

// Scenario eligibility for practice/review weaving.
export function eligibleScenariosPure(scenarios, highestPassedPart) {
  return scenarios.filter((s) => s.min_part_required <= highestPassedPart);
}

// Unlock rule: only passing the current frontier part advances it, by threshold.
export function nextUnlocked(unlockedUpTo, partNo, score, threshold, totalParts) {
  if (score >= threshold && partNo === unlockedUpTo && unlockedUpTo < totalParts) {
    return unlockedUpTo + 1;
  }
  return unlockedUpTo;
}
