// Node unit tests for the SM-2 engine (no DOM/IndexedDB dependencies).
import {
  newProgress,
  applyAnswer,
  isMastered,
  masteryPercent,
  isDue,
  addDays,
  MASTERY_STREAK
} from '../src/srs.js';

let pass = 0;
let fail = 0;
function check(name, cond) {
  if (cond) { pass++; console.log('  PASS', name); }
  else { fail++; console.log('  FAIL', name); }
}

const T0 = '2026-07-05';

// --- wrong answer re-queues sooner (same day), correct later ---
{
  const p = newProgress('c001');
  p.introduced = true;
  applyAnswer(p, false, T0);
  check('wrong answer -> due again today (re-queue sooner)', p.due === T0);
  check('wrong answer -> streak reset to 0', p.streakDays === 0);
  check('wrong answer -> ease factor decreased', p.ef < 2.5 && p.ef >= 1.3);

  applyAnswer(p, true, T0);
  check('correct answer -> due tomorrow (interval 1)', p.due === addDays(T0, 1) && p.intervalDays === 1);

  const T1 = addDays(T0, 1);
  applyAnswer(p, true, T1);
  check('2nd correct -> interval 3', p.intervalDays === 3 && p.due === addDays(T1, 3));

  const T2 = addDays(T1, 3);
  applyAnswer(p, true, T2);
  check('3rd correct -> interval grows by EF (later re-queue)', p.intervalDays > 3);
}

// --- mastery: 3 consecutive correct on DIFFERENT days ---
{
  const p = newProgress('c002');
  p.introduced = true;
  applyAnswer(p, true, T0);
  applyAnswer(p, true, T0);
  applyAnswer(p, true, T0);
  check('3 corrects on SAME day do NOT master', !isMastered(p) && p.streakDays === 1);

  applyAnswer(p, true, addDays(T0, 1));
  check('2 different days -> streak 2, not mastered', p.streakDays === 2 && !isMastered(p));
  applyAnswer(p, true, addDays(T0, 2));
  check('3 different days -> mastered', isMastered(p) && p.streakDays === MASTERY_STREAK);
  check('mastered concept not due anymore', !isDue(p, addDays(T0, 60)));

  const p2 = newProgress('c003');
  p2.introduced = true;
  applyAnswer(p2, true, T0);
  applyAnswer(p2, true, addDays(T0, 1));
  applyAnswer(p2, false, addDays(T0, 1));
  check('a wrong answer breaks the consecutive streak', p2.streakDays === 0 && !isMastered(p2));
}

// --- due logic ---
{
  const p = newProgress('c004');
  check('never-introduced concept is not due', !isDue(p, T0));
  p.introduced = true;
  p.due = T0;
  check('introduced concept with due<=today is due', isDue(p, T0));
  applyAnswer(p, true, T0);
  check('after correct answer, not due today anymore', !isDue(p, T0));
  check('but due again at its scheduled date', isDue(p, p.due));
}

// --- mastery percent bounds ---
{
  const p = newProgress('c005');
  check('mastery 0% before any answers', masteryPercent(p) === 0);
  p.introduced = true;
  applyAnswer(p, true, T0);
  applyAnswer(p, true, addDays(T0, 1));
  applyAnswer(p, true, addDays(T0, 2));
  check('mastery 100% when mastered with perfect accuracy', masteryPercent(p) === 100);
}

// --- EF bounds ---
{
  const p = newProgress('c006');
  p.introduced = true;
  for (let i = 0; i < 20; i++) applyAnswer(p, false, T0);
  check('ease factor floor 1.3', p.ef >= 1.3);
  let d = T0;
  for (let i = 0; i < 40; i++) { applyAnswer(p, true, d); d = addDays(d, 1); }
  check('ease factor ceiling 2.8', p.ef <= 2.8);
  check('interval capped at 60 days', p.intervalDays <= 60);
}

console.log(`\nSRS tests: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
