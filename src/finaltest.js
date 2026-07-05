// 30-minute final assessment: 3 progressive levels, 10 minutes each.
// L1 recall (difficulty 1, pass >= 90%), L2 applied (difficulty 2, pass >= 85%),
// L3 expert/integration incl. enhancement content (difficulty 3, pass >= 80%).
import * as db from './db.js';
import {
  state,
  questions,
  conceptById,
  masteryPercent
} from './store.js';
import { shuffleOptions } from './quiz.js';

const LEVELS = [
  { n: 1, name: 'Level 1 — Recall', difficulty: 1, pass: 90, minutes: 10 },
  { n: 2, name: 'Level 2 — Applied', difficulty: 2, pass: 85, minutes: 10 },
  { n: 3, name: 'Level 3 — Expert & Integration', difficulty: 3, pass: 80, minutes: 10 }
];
const PER_LEVEL = 10;

function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));
}

function sample(arr, n) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a.slice(0, n);
}

function pickLevelQuestions(level) {
  const pool = questions.filter((q) => q.difficulty === level.difficulty);
  if (level.n === 3) {
    // guarantee enhancement content in the expert level
    const enh = sample(pool.filter((q) => q.source_type === 'enhancement'), 3);
    const rest = sample(
      pool.filter((q) => !enh.includes(q)),
      PER_LEVEL - enh.length
    );
    return sample([...enh, ...rest], PER_LEVEL);
  }
  return sample(pool, PER_LEVEL);
}

export function renderFinalTest(root, goHome) {
  let timerId = null;
  const attempt = {
    started: new Date().toISOString(),
    levels: [],
    answers: [], // {question_id, concept_id, level, correct}
    passedAll: false
  };

  function cleanup() {
    if (timerId) clearInterval(timerId);
    timerId = null;
  }

  function intro() {
    const last = state.finalTests.attempts[state.finalTests.attempts.length - 1];
    root.innerHTML = `
      <h1>Final Test</h1>
      <div class="card">
        <p><strong>30-minute timed assessment</strong> — three progressive levels, 10 minutes each:</p>
        <div class="list-item"><span class="name">Level 1 · Recall (difficulty 1)</span><span class="pill">pass ≥ 90%</span></div>
        <div class="list-item"><span class="name">Level 2 · Applied (difficulty 2)</span><span class="pill">pass ≥ 85%</span></div>
        <div class="list-item"><span class="name">Level 3 · Expert + enhancement content</span><span class="pill">pass ≥ 80%</span></div>
        <p class="muted">10 questions per level. The timer runs per level; unanswered questions count as wrong when time expires. Failing a level ends the test with a report. You can retake anytime.</p>
        <button class="btn" id="startBtn">Start the test</button>
        ${last ? `<button class="btn secondary" id="lastBtn">View last report (${esc(last.started.slice(0, 10))})</button>` : ''}
      </div>`;
    root.querySelector('#startBtn').addEventListener('click', () => runLevel(0));
    const lastBtn = root.querySelector('#lastBtn');
    if (lastBtn) lastBtn.addEventListener('click', () => report(last, true));
  }

  function runLevel(li) {
    const level = LEVELS[li];
    const qs = pickLevelQuestions(level);
    let i = 0;
    let correct = 0;
    let secondsLeft = level.minutes * 60;
    const levelResult = { level: level.n, name: level.name, total: qs.length, correct: 0, pass: level.pass, passed: false, timedOut: false };

    function finishLevel() {
      cleanup();
      levelResult.correct = correct;
      const pct = Math.round((correct / qs.length) * 100);
      levelResult.percent = pct;
      levelResult.passed = pct >= level.pass;
      attempt.levels.push(levelResult);
      if (!levelResult.passed || li === LEVELS.length - 1) {
        attempt.passedAll = levelResult.passed && li === LEVELS.length - 1;
        return saveAndReport();
      }
      // brief interstitial
      root.innerHTML = `
        <h1>${esc(level.name)} passed ✅</h1>
        <div class="card" style="text-align:center">
          <div class="stat" style="border:none"><div class="num">${pct}%</div><div class="lbl">needed ${level.pass}%</div></div>
          <button class="btn" id="nextLvl">Start ${esc(LEVELS[li + 1].name)}</button>
        </div>`;
      root.querySelector('#nextLvl').addEventListener('click', () => runLevel(li + 1));
    }

    function tick() {
      secondsLeft--;
      const el = root.querySelector('#timer');
      if (el) el.textContent = fmt(secondsLeft);
      if (secondsLeft <= 0) {
        levelResult.timedOut = true;
        // unanswered questions count as wrong: record them
        for (let k = i; k < qs.length; k++) {
          attempt.answers.push({ question_id: qs[k].id, concept_id: qs[k].concept_id, level: level.n, correct: false, unanswered: true });
        }
        finishLevel();
      }
    }

    function fmt(s) {
      const m = Math.floor(s / 60);
      const ss = String(s % 60).padStart(2, '0');
      return `${m}:${ss}`;
    }

    function renderQ() {
      if (i >= qs.length) return finishLevel();
      const q = qs[i];
      const c = conceptById.get(q.concept_id);
      const [opts4, ci] = shuffleOptions(q.options, q.correct_index);
      root.innerHTML = `
        <div class="level-banner">${esc(level.name)} · pass ≥ ${level.pass}%</div>
        <div class="timer" id="timer">${fmt(secondsLeft)}</div>
        <div class="qmeta">
          <span class="pill">Q ${i + 1} / ${qs.length}</span>
          <span class="pill">${esc(c.name)}</span>
        </div>
        <p class="question-text">${esc(q.question_text)}</p>
        <div id="opts">
          ${opts4.map((o, k) => `<button class="opt" data-k="${k}">${esc(o)}</button>`).join('')}
        </div>
        <div id="after"></div>`;
      const buttons = [...root.querySelectorAll('.opt')];
      buttons.forEach((b) =>
        b.addEventListener('click', () => {
          const ok = Number(b.dataset.k) === ci;
          buttons.forEach((x) => (x.disabled = true));
          buttons[ci].classList.add('correct');
          if (!ok) b.classList.add('wrong');
          if (ok) correct++;
          attempt.answers.push({ question_id: q.id, concept_id: q.concept_id, level: level.n, correct: ok });
          root.querySelector('#after').innerHTML = `
            <div class="explanation">
              <div class="verdict ${ok ? 'good' : 'bad'}">${ok ? 'Correct' : 'Wrong'} — explanation:</div>
              ${esc(q.explanation)}
            </div>
            <button class="btn" id="nextBtn">${i + 1 < qs.length ? 'Next' : 'Finish level'}</button>`;
          root.querySelector('#nextBtn').addEventListener('click', () => { i++; renderQ(); });
        })
      );
    }

    cleanup();
    timerId = setInterval(tick, 1000);
    renderQ();
  }

  async function saveAndReport() {
    attempt.finished = new Date().toISOString();
    state.finalTests.attempts.push(attempt);
    await db.put('meta', state.finalTests);
    report(attempt, false);
  }

  function report(a, readonly) {
    cleanup();
    // per-concept proficiency: blend course mastery with this attempt's answers
    const touched = new Map(); // concept_id -> {correct, total}
    for (const ans of a.answers) {
      if (!touched.has(ans.concept_id)) touched.set(ans.concept_id, { correct: 0, total: 0 });
      const t = touched.get(ans.concept_id);
      t.total++;
      if (ans.correct) t.correct++;
    }
    const rows = [...touched.entries()].map(([cid, t]) => {
      const c = conceptById.get(cid);
      const p = state.progress.get(cid);
      const testPct = Math.round((t.correct / t.total) * 100);
      const prof = Math.round(0.6 * testPct + 0.4 * masteryPercent(p));
      return { cid, name: c ? c.name : cid, testPct, prof };
    });
    rows.sort((x, y) => x.prof - y.prof);
    const flagged = rows.filter((r) => r.prof < 80);

    root.innerHTML = `
      <h1>Final report</h1>
      ${a.levels.map((L) => `
        <div class="card">
          <div class="list-item" style="border:none">
            <span class="name"><strong>${esc(L.name)}</strong>${L.timedOut ? ' <span class="pill">time expired</span>' : ''}</span>
            <span class="${L.passed ? 'pass' : 'flag'}">${L.percent}% ${L.passed ? 'PASS' : 'FAIL'} (needed ${L.pass}%)</span>
          </div>
        </div>`).join('')}
      <div class="card">
        <p>${a.passedAll
          ? '<span class="pass">All three levels passed — course objective met. 🏆</span>'
          : '<span class="flag">Test ended before passing all levels.</span> Review the flagged concepts below, keep clearing daily reviews, then retake.'}</p>
      </div>
      <h2>Concepts under 80% proficiency (${flagged.length})</h2>
      <div class="card">
        ${flagged.length === 0 ? '<p class="pass">Nothing flagged — every tested concept is at or above 80%.</p>' :
          flagged.map((r) => `
            <div class="list-item">
              <span class="name">${esc(r.name)}</span>
              <span class="flag">${r.prof}%</span>
            </div>`).join('')}
      </div>
      <h2>All tested concepts</h2>
      <div class="card">
        ${rows.map((r) => `
          <div class="list-item">
            <span class="name">${esc(r.name)}</span>
            <span class="${r.prof < 80 ? 'flag' : 'pass'}">${r.prof}%</span>
          </div>`).join('')}
      </div>
      <button class="btn" id="homeBtn">Back to dashboard</button>
      ${readonly ? '' : '<button class="btn secondary" id="retakeBtn">Retake test</button>'}`;
    root.querySelector('#homeBtn').addEventListener('click', () => { cleanup(); goHome(); });
    const rb = root.querySelector('#retakeBtn');
    if (rb) rb.addEventListener('click', () => renderFinalTest(root, goHome));
  }

  intro();
  return cleanup; // caller can cancel timer on navigation
}
