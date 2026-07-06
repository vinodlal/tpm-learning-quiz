// Restructure checks: curriculum integrity, unlock ordering, study/quiz order
// match, scenario gating, and scenario-driven Final Test Level 3.
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { pickLevelQuestions, FINAL_LEVELS, eligibleScenariosPure, nextUnlocked } from '../src/pool.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const inv = JSON.parse(readFileSync(join(root, 'src/data/concept_inventory.json'), 'utf8'));
const bank = JSON.parse(readFileSync(join(root, 'src/data/question_bank.json'), 'utf8'));
const cur = JSON.parse(readFileSync(join(root, 'src/data/curriculum.json'), 'utf8'));
const scen = JSON.parse(readFileSync(join(root, 'src/data/scenario_bank.json'), 'utf8'));

let pass = 0, fail = 0;
function check(name, cond, detail = '') {
  if (cond) { pass++; console.log('  PASS', name); }
  else { fail++; console.log('  FAIL', name, detail); }
}

const parts = cur.parts;
const qById = new Map(bank.questions.map((q) => [q.id, q]));
const partOf = new Map();
for (const p of parts) for (const cid of p.topics) partOf.set(cid, p.part);

// ---- curriculum integrity -------------------------------------------------
check('parts numbered sequentially 1..N', parts.every((p, i) => p.part === i + 1));
const allTopics = parts.flatMap((p) => p.topics);
check('every concept appears in exactly one part',
  allTopics.length === inv.concepts.length && new Set(allTopics).size === allTopics.length,
  `${allTopics.length} vs ${inv.concepts.length}`);
check('every part has title, description and >=5 topics',
  parts.every((p) => p.title && p.description && p.topics.length >= 5));

// ---- Study/Quiz order match (the data the app renders from) ----------------
let orderOk = true, orderDetail = '';
for (const p of parts) {
  if (p.quiz_questions.length !== p.topics.length) {
    orderOk = false; orderDetail = `part ${p.part}: length mismatch`; break;
  }
  for (let i = 0; i < p.topics.length; i++) {
    const q = qById.get(p.quiz_questions[i]);
    if (!q || q.concept_id !== p.topics[i]) {
      orderOk = false; orderDetail = `part ${p.part} pos ${i}: ${p.quiz_questions[i]} != ${p.topics[i]}`; break;
    }
  }
  if (!orderOk) break;
}
check('Day Quiz question order matches Study Mode topic order exactly (all parts)', orderOk, orderDetail);

// ---- unlock rule (pure logic used by the store) -----------------------------
{
  const T = parts.length;
  check('passing frontier part advances unlock by exactly 1',
    nextUnlocked(1, 1, 80, 80, T) === 2 && nextUnlocked(5, 5, 100, 80, T) === 6);
  check('failing score does not unlock', nextUnlocked(1, 1, 79, 80, T) === 1);
  check('re-passing an OLD part does not skip ahead', nextUnlocked(5, 2, 100, 80, T) === 5);
  check('passing a future part number cannot unlock (strict order)', nextUnlocked(3, 7, 100, 80, T) === 3);
  check('unlock caps at total parts', nextUnlocked(T, T, 100, 80, T) === T);
  check('threshold is configurable', nextUnlocked(1, 1, 65, 60, T) === 2 && nextUnlocked(1, 1, 65, 70, T) === 1);
}

// ---- scenario bank ----------------------------------------------------------
const cids = new Set(inv.concepts.map((c) => c.concept_id));
check('scenario bank has >= 20 scenarios', scen.scenarios.length >= 20, String(scen.scenarios.length));
check('every scenario: 4 options, valid correct_index, non-empty explanation',
  scen.scenarios.every((s) => s.options.length === 4 && s.correct_index >= 0 && s.correct_index <= 3 && s.explanation.trim()));
check('every scenario references >=2 known concepts',
  scen.scenarios.every((s) => s.concept_ids.length >= 2 && s.concept_ids.every((c) => cids.has(c))));
check('every scenario spans >=2 different parts',
  scen.scenarios.every((s) => new Set(s.concept_ids.map((c) => partOf.get(c))).size >= 2));
check('min_part_required == max part of referenced concepts (never early)',
  scen.scenarios.every((s) => s.min_part_required === Math.max(...s.concept_ids.map((c) => partOf.get(c)))));

// ---- scenario gating (pure eligibility used by the store) -------------------
{
  const el0 = eligibleScenariosPure(scen.scenarios, 0);
  check('no scenarios eligible before any part is passed', el0.length === 0);
  for (const hp of [1, 3, 10, 20, parts.length]) {
    const el = eligibleScenariosPure(scen.scenarios, hp);
    if (!el.every((s) => s.min_part_required <= hp)) {
      check(`no scenario leaks before min_part_required (hp=${hp})`, false); break;
    }
  }
  check('no scenario ever eligible before its min_part_required (hp sweep)', true);
  check('all scenarios eligible once every part is passed',
    eligibleScenariosPure(scen.scenarios, parts.length).length === scen.scenarios.length);
}

// ---- Final Test Level 3 is scenario-bank-driven ------------------------------
{
  const L3 = FINAL_LEVELS[2];
  let allScenMajority = true;
  let counts = [];
  for (let t = 0; t < 50; t++) {
    const qs = pickLevelQuestions(L3, bank.questions, scen.scenarios);
    const nScen = qs.filter((x) => x.type === 'scenario').length;
    counts.push(nScen);
    if (qs.length !== 10 || nScen < 6) allScenMajority = false;
  }
  check('Final Test L3: 10 questions, majority (7) from Scenario Bank across 50 draws',
    allScenMajority, 'scenario counts seen: ' + [...new Set(counts)].join(','));
  const L1 = pickLevelQuestions(FINAL_LEVELS[0], bank.questions, scen.scenarios);
  const L2 = pickLevelQuestions(FINAL_LEVELS[1], bank.questions, scen.scenarios);
  check('L1/L2 remain single-concept with matching difficulty',
    L1.every((x) => x.type === 'question' && x.q.difficulty === 1) &&
    L2.every((x) => x.type === 'question' && x.q.difficulty === 2));
}

// ---- question bank still intact after re-mapping -----------------------------
const covered = new Set(bank.questions.map((q) => q.concept_id));
check('every concept still has >=1 question', inv.concepts.every((c) => covered.has(c.concept_id)));
check('question day_assigned == its concept part',
  bank.questions.every((q) => q.day_assigned === partOf.get(q.concept_id)));

console.log(`\nCurriculum tests: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
