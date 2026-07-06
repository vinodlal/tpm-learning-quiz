// 30-minute final assessment. L1 recall / L2 applied are single-concept;
// L3 (expert/integration) draws primarily from the Scenario Bank.
import * as db from './db.js';
import { state, questions, scenarios, conceptById, masteryPercent } from './store.js';
import { shuffleOptions } from './quiz.js';
import { FINAL_LEVELS, pickLevelQuestions } from './pool.js';

function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));
}

export function renderFinalTest(root, goHome) {
  let timerId = null;
  const attempt = {
    started: new Date().toISOString(),
    levels: [],
    answers: [], // {id, concept_ids[], level, correct, type}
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
        <div class="list-item"><span class="name">Level 3 · Expert — cross-concept scenarios</span><span class="pill">pass ≥ 80%</span></div>
        <p class="muted">10 questions per level; Level 3 is mostly multi-topic scenario questions from the Scenario Bank. Timer runs per level; unanswered questions count as wrong at expiry. Failing a level ends the test with a report. Retake anytime.</p>
        <button class="btn" id="startBtn">Start the test</button>
        ${last ? `<button class="btn secondary" id="lastBtn">View last report (${esc(last.started.slice(0, 10))})</button>` : ''}
      </div>`;
    root.querySelector('#startBtn').addEventListener('click', () => runLevel(0));
    const lastBtn = root.querySelector('#lastBtn');
    if (lastBtn) lastBtn.addEventListener('click', () => report(last, true));
  }

  function runLevel(li) {
    const level = FINAL_LEVELS[li];
    const qs = pickLevelQuestions(level, questions, scenarios);
    let i = 0;
    let correct = 0;
    let secondsLeft = level.minutes * 60;
    const levelResult = { level: level.n, name: level.name, total: qs.length, correct: 0, pass: level.pass, passed: false, timedOut: false };

    function conceptIdsOf(item) {
      return item.type === 'scenario' ? item.q.concept_ids : [item.q.concept_id];
    }

    function finishLevel() {
      cleanup();
      levelResult.correct = correct;
      const pct = Math.round((correct / qs.length) * 100);
      levelResult.percent = pct;
      levelResult.passed = pct >= level.pass;
      attempt.levels.push(levelResult);
      if (!levelResult.passed || li === FINAL_LEVELS.length - 1) {
        attempt.passedAll = levelResult.passed && li === FINAL_LEVELS.length - 1;
        saveAndReport();
        return;
      }
      root.innerHTML = `
        <h1>${esc(level.name)} passed ✅</h1>
        <div class="card" style="text-align:center">
          <div class="stat" style="border:none"><div class="num">${pct}%</div><div class="lbl">needed ${level.pass}%</div></div>
          <button class="btn" id="nextLvl">Start ${esc(FINAL_LEVELS[li + 1].name)}</button>
        </div>`;
      root.querySelector('#nextLvl').addEventListener('click', () => runLevel(li + 1));
    }

    function fmt(s) {
      return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
    }

    function tick() {
      secondsLeft--;
      const el = root.querySelector('#timer');
      if (el) el.textContent = fmt(secondsLeft);
      if (secondsLeft <= 0) {
        levelResult.timedOut = true;
        for (let k = i; k < qs.length; k++) {
          attempt.answers.push({ id: qs[k].q.id, concept_ids: conceptIdsOf(qs[k]), level: level.n, correct: false, type: qs[k].type, unanswered: true });
        }
        finishLevel();
      }
    }

    function renderQ() {
      if (i >= qs.length) { finishLevel(); return; }
      const item = qs[i];
      const q = item.q;
      const [opts4, ci] = shuffleOptions(q.options, q.correct_index);
      const label = item.type === 'scenario'
        ? `SCENARIO · Parts ${q.parts_covered.join(', ')}`
        : esc((conceptById.get(q.concept_id) || {}).name || '');
      root.innerHTML = `
        <div class="level-banner">${esc(level.name)} · pass ≥ ${level.pass}%</div>
        <div class="timer" id="timer">${fmt(secondsLeft)}</div>
        <div class="qmeta">
          <span class="pill ${item.type === 'scenario' ? 'review' : ''}">Q ${i + 1} / ${qs.length}</span>
          <span class="pill">${label}</span>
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
          attempt.answers.push({ id: q.id, concept_ids: conceptIdsOf(item), level: level.n, correct: ok, type: item.type });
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
    const touched = new Map();
    for (const ans of a.answers) {
      const ids = ans.concept_ids || (ans.concept_id ? [ans.concept_id] : []);
      for (const cid of ids) {
        if (!touched.has(cid)) touched.set(cid, { correct: 0, total: 0 });
        const t = touched.get(cid);
        t.total++;
        if (ans.correct) t.correct++;
      }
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
          : '<span class="flag">Test ended before passing all levels.</span> Review flagged concepts, clear your reviews, then retake.'}</p>
      </div>
      <h2>Concepts under 80% proficiency (${flagged.length})</h2>
      <div class="card">
        ${flagged.length === 0 ? '<p class="pass">Nothing flagged — every tested concept is at or above 80%.</p>' :
          flagged.map((r) => `
            <div class="list-item"><span class="name">${esc(r.name)}</span><span class="flag">${r.prof}%</span></div>`).join('')}
      </div>
      <h2>All tested concepts</h2>
      <div class="card">
        ${rows.map((r) => `
          <div class="list-item"><span class="name">${esc(r.name)}</span><span class="${r.prof < 80 ? 'flag' : 'pass'}">${r.prof}%</span></div>`).join('')}
      </div>
      <button class="btn" id="homeBtn">Back to dashboard</button>
      ${readonly ? '' : '<button class="btn secondary" id="retakeBtn">Retake test</button>'}`;
    root.querySelector('#homeBtn').addEventListener('click', () => { cleanup(); goHome(); });
    const rb = root.querySelector('#retakeBtn');
    if (rb) rb.addEventListener('click', () => renderFinalTest(root, goHome));
  }

  intro();
  return cleanup;
}
