// Data integrity + manifest + offline-purity checks.
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const inv = JSON.parse(readFileSync(join(root, 'src/data/concept_inventory.json'), 'utf8'));
const bank = JSON.parse(readFileSync(join(root, 'src/data/question_bank.json'), 'utf8'));

let pass = 0, fail = 0;
function check(name, cond, detail = '') {
  if (cond) { pass++; console.log('  PASS', name); }
  else { fail++; console.log('  FAIL', name, detail); }
}

const concepts = inv.concepts;
const questions = bank.questions;

// 1. every concept has >= 1 mapped question
const covered = new Set(questions.map((q) => q.concept_id));
const missing = concepts.filter((c) => !covered.has(c.concept_id));
check(`every concept (${concepts.length}) has >=1 question`, missing.length === 0,
  missing.map((c) => c.concept_id).join(','));

// no orphan questions
const cids = new Set(concepts.map((c) => c.concept_id));
const orphans = questions.filter((q) => !cids.has(q.concept_id));
check('no questions reference unknown concepts', orphans.length === 0);

// 2. every question well-formed
const bad4 = questions.filter((q) => !Array.isArray(q.options) || q.options.length !== 4);
check('every question has exactly 4 options', bad4.length === 0, bad4.map((q) => q.id).join(','));
const badIdx = questions.filter((q) => !(Number.isInteger(q.correct_index) && q.correct_index >= 0 && q.correct_index <= 3));
check('every question has valid correct_index 0-3', badIdx.length === 0);
const badExpl = questions.filter((q) => !q.explanation || !q.explanation.trim());
check('every question has non-empty explanation', badExpl.length === 0);
const badFields = questions.filter((q) => !q.id || !q.question_text || ![1, 2, 3].includes(q.difficulty) || !(q.day_assigned >= 1 && q.day_assigned <= 21) || !['source', 'enhancement'].includes(q.source_type));
check('every question has id/text/difficulty/day/source_type', badFields.length === 0);
const dupOptions = questions.filter((q) => new Set(q.options.map((o) => o.trim().toLowerCase())).size !== 4);
check('no question has duplicate options', dupOptions.length === 0, dupOptions.map((q) => q.id).join(','));

// 3. no duplicate questions
const texts = new Map();
let dups = 0;
for (const q of questions) {
  const k = q.question_text.trim().toLowerCase();
  if (texts.has(k)) dups++;
  texts.set(k, q.id);
}
check('no duplicate question texts', dups === 0);
const ids = new Set(questions.map((q) => q.id));
check('no duplicate question ids', ids.size === questions.length);

// 4. curriculum: days 1-21 each have concepts and questions
for (let d = 1; d <= 21; d++) {
  const cs = concepts.filter((c) => c.day_assigned === d).length;
  const qs = questions.filter((q) => q.day_assigned === d).length;
  if (!(cs > 0 && qs > 0)) check(`day ${d} has content`, false, `${cs} concepts, ${qs} questions`);
}
check('all days 1-21 have concepts and questions', true);

// difficulty phases match day ranges
const phaseBad = questions.filter((q) => {
  const ph = q.day_assigned <= 7 ? 1 : q.day_assigned <= 14 ? 2 : 3;
  return q.difficulty !== ph;
});
check('difficulty matches day phase (1-7:d1, 8-14:d2, 15-21:d3)', phaseBad.length === 0,
  `${phaseBad.length} mismatches`);

// enhancement content present and tagged
const enh = questions.filter((q) => q.source_type === 'enhancement');
check('enhancement questions exist and are tagged', enh.length >= 30, `${enh.length}`);
const enhL3 = enh.filter((q) => q.difficulty === 3);
check('enhancement content available for Level 3 final test', enhL3.length >= 5, `${enhL3.length}`);

// final test pools deep enough (10 per level)
for (const d of [1, 2, 3]) {
  const pool = questions.filter((q) => q.difficulty === d).length;
  check(`final-test pool difficulty ${d} has >=10 questions`, pool >= 10, `${pool}`);
}

// 5. manifest validation (built output)
const distManifest = join(root, 'dist/manifest.webmanifest');
check('manifest.webmanifest exists in build', existsSync(distManifest));
if (existsSync(distManifest)) {
  const m = JSON.parse(readFileSync(distManifest, 'utf8'));
  check('manifest: standalone display', m.display === 'standalone');
  check('manifest: has name and short_name', !!m.name && !!m.short_name);
  check('manifest: 192px and 512px icons', m.icons.some((i) => i.sizes === '192x192') && m.icons.some((i) => i.sizes === '512x512'));
  check('manifest: start_url and scope set', !!m.start_url && !!m.scope);
}
check('service worker generated', existsSync(join(root, 'dist/sw.js')));
const swSrc = existsSync(join(root, 'dist/sw.js')) ? readFileSync(join(root, 'dist/sw.js'), 'utf8') : '';
check('sw precaches app shell (index.html + assets)', /index\.html/.test(swSrc) && /assets\//.test(swSrc));
check('apple-touch-icon present', existsSync(join(root, 'public/icons/apple-touch-icon.png')));
const html = readFileSync(join(root, 'index.html'), 'utf8');
check('index.html: viewport-fit=cover for safe areas', html.includes('viewport-fit=cover'));
check('index.html: apple-mobile-web-app-capable', html.includes('apple-mobile-web-app-capable'));

// 6. no runtime network calls / analytics in app source
const srcFiles = readdirSync(join(root, 'src')).filter((f) => f.endsWith('.js'));
let netHits = [];
for (const f of srcFiles) {
  const s = readFileSync(join(root, 'src', f), 'utf8');
  if (/\bfetch\s*\(|XMLHttpRequest|axios\.|navigator\.sendBeacon|gtag\(|ga\(|new\s+WebSocket/.test(s)) netHits.push(f);
}
check('no fetch/XHR/analytics in app source (fully offline)', netHits.length === 0, netHits.join(','));

// safe-area + tap targets in CSS
const css = readFileSync(join(root, 'src/styles.css'), 'utf8');
check('CSS uses env(safe-area-inset-*)', css.includes('safe-area-inset-top') && css.includes('safe-area-inset-bottom'));
check('CSS enforces >=44px tap targets', /min-height:\s*4[4-9]px/.test(css) && /min-width:\s*44px/.test(css));

console.log(`\nData tests: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
