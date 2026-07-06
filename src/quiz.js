// Quiz engines:
//  - Day Quiz: exactly the part's topics, in topic order, gated pass/fail.
//  - Review session: due SRS reviews + 1-2 eligible woven scenarios.
import {
  state,
  conceptById,
  partByNumber,
  recordAnswer,
  recordPartQuiz,
  recordScenarioAnswer,
  quizForPart,
  dueReviews,
  pickQuestion,
  scenariosForReview
} from './store.js';

function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));
}

// Fisher-Yates on option order; returns [shuffledOptions, newCorrectIndex]
export function shuffleOptions(options, correctIndex) {
  const idx = options.map((_, i) => i);
  for (let i = idx.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [idx[i], idx[j]] = [idx[j], idx[i]];
  }
  return [idx.map((i) => options[i]), idx.indexOf(correctIndex)];
}

// ---------------------------------------------------------------- Day Quiz

export function renderDayQuiz(root, partNo, nav) {
  const part = partByNumber.get(partNo);
  if (!part) { nav('home'); return; }
  if (partNo > state.settings.unlockedUpTo) {
    root.innerHTML = `
      <h1>Part ${partNo} is locked</h1>
      <div class="card">
        <p class="muted">Parts unlock strictly in order. Pass Part ${state.settings.unlockedUpTo}'s quiz with ${state.settings.passThreshold}%+ first.</p>
        <button class="btn" id="homeBtn">Back to dashboard</button>
      </div>`;
    root.querySelector('#homeBtn').addEventListener('click', () => nav('home'));
    return;
  }
  const items = quizForPart(partNo); // topic order, never shuffled
  let i = 0;
  let correctCount = 0;

  async function renderResult() {
    const res = await recordPartQuiz(partNo, correctCount, items.length);
    root.innerHTML = `
      <h1>Part ${partNo} quiz — ${res.passed ? 'passed 🎉' : 'not passed yet'}</h1>
      <div class="card" style="text-align:center">
        <div class="stat" style="border:none">
          <div class="num">${res.score}%</div>
          <div class="lbl">${correctCount} / ${items.length} correct · pass mark ${res.threshold}%</div>
        </div>
        ${res.passed
          ? `<p class="pass">Part ${Math.min(partNo + 1, 999)} is now unlocked.</p>
             <button class="btn" id="nextPartBtn">Continue</button>`
          : `<p class="muted">Below ${res.threshold}%. Go back through Study Mode for Part ${partNo}, then retry — wrong topics are also queued for spaced review.</p>
             <button class="btn" id="studyBtn">Review Study Mode</button>
             <button class="btn secondary" id="retryBtn">Retry quiz</button>`}
        <button class="btn secondary" id="homeBtn">Dashboard</button>
      </div>`;
    const nb = root.querySelector('#nextPartBtn');
    if (nb) nb.addEventListener('click', () => nav('home'));
    const sb = root.querySelector('#studyBtn');
    if (sb) sb.addEventListener('click', () => nav('study/' + partNo));
    const rb = root.querySelector('#retryBtn');
    if (rb) rb.addEventListener('click', () => renderDayQuiz(root, partNo, nav));
    const hb = root.querySelector('#homeBtn');
    if (hb) hb.addEventListener('click', () => nav('home'));
  }

  function renderQuestion() {
    if (i >= items.length) { renderResult(); return; }
    const it = items[i];
    const q = it.question;
    const c = conceptById.get(it.concept_id);
    const [opts4, correct] = shuffleOptions(q.options, q.correct_index);
    root.innerHTML = `
      <div class="level-banner">Part ${partNo} — ${esc(part.title)}</div>
      <div class="qmeta">
        <span class="pill new">TOPIC ${i + 1} / ${items.length}</span>
        <span class="pill">Difficulty ${q.difficulty}</span>
      </div>
      <p class="muted">${esc(c.name)}</p>
      <p class="question-text">${esc(q.question_text)}</p>
      <div id="opts">
        ${opts4.map((o, k) => `<button class="opt" data-k="${k}">${esc(o)}</button>`).join('')}
      </div>
      <div id="after"></div>`;
    const buttons = [...root.querySelectorAll('.opt')];
    buttons.forEach((b) =>
      b.addEventListener('click', async () => {
        const ok = Number(b.dataset.k) === correct;
        buttons.forEach((x) => (x.disabled = true));
        buttons[correct].classList.add('correct');
        if (!ok) b.classList.add('wrong');
        if (ok) correctCount++;
        await recordAnswer(it.concept_id, q.id, ok); // SRS true-mastery tracking
        root.querySelector('#after').innerHTML = `
          <div class="explanation">
            <div class="verdict ${ok ? 'good' : 'bad'}">${ok ? 'Correct' : 'Not quite'} — explanation:</div>
            ${esc(q.explanation)}
          </div>
          <button class="btn" id="nextBtn">${i + 1 < items.length ? 'Next topic' : 'See result'}</button>`;
        root.querySelector('#nextBtn').addEventListener('click', () => { i++; renderQuestion(); });
        root.querySelector('#nextBtn').scrollIntoView({ behavior: 'smooth', block: 'end' });
      })
    );
  }
  renderQuestion();
}

// ------------------------------------------------------------ Review session

export function renderReviewSession(root, nav) {
  const reviewItems = dueReviews()
    .map((p) => ({ type: 'review', concept_id: p.concept_id, question: pickQuestion(p.concept_id) }))
    .filter((it) => it.question);
  const woven = scenariosForReview().map((s) => ({ type: 'scenario', scenario: s }));
  const items = [...reviewItems, ...woven];
  let i = 0;
  let correctCount = 0;

  function renderSummary() {
    const pct = items.length ? Math.round((correctCount / items.length) * 100) : 0;
    root.innerHTML = `
      <h1>Review done</h1>
      <div class="card" style="text-align:center">
        <div class="stat" style="border:none">
          <div class="num">${correctCount} / ${items.length}</div>
          <div class="lbl">correct (${pct}%)</div>
        </div>
        <p class="muted">Wrong reviews come back sooner; correct ones move out on the SM-2 schedule. Scenario answers don't change topic mastery.</p>
        <button class="btn" id="exitBtn">Back</button>
      </div>`;
    root.querySelector('#exitBtn').addEventListener('click', () => nav('review'));
  }

  function renderItem() {
    if (i >= items.length) { renderSummary(); return; }
    const it = items[i];
    if (it.type === 'scenario') {
      const s = it.scenario;
      const [opts4, correct] = shuffleOptions(s.options, s.correct_index);
      root.innerHTML = `
        <div class="qmeta">
          <span class="pill review">SCENARIO</span>
          <span class="pill">Q ${i + 1} / ${items.length}</span>
          <span class="pill">Parts ${s.parts_covered.join(', ')}</span>
        </div>
        <p class="muted">Combines: ${s.concept_names.map(esc).join(' · ')}</p>
        <p class="question-text">${esc(s.question_text)}</p>
        <div id="opts">
          ${opts4.map((o, k) => `<button class="opt" data-k="${k}">${esc(o)}</button>`).join('')}
        </div>
        <div id="after"></div>`;
      const buttons = [...root.querySelectorAll('.opt')];
      buttons.forEach((b) =>
        b.addEventListener('click', async () => {
          const ok = Number(b.dataset.k) === correct;
          buttons.forEach((x) => (x.disabled = true));
          buttons[correct].classList.add('correct');
          if (!ok) b.classList.add('wrong');
          if (ok) correctCount++;
          await recordScenarioAnswer(s.id, ok, 'review');
          root.querySelector('#after').innerHTML = `
            <div class="explanation">
              <div class="verdict ${ok ? 'good' : 'bad'}">${ok ? 'Correct' : 'Not quite'} — explanation:</div>
              ${esc(s.explanation)}
            </div>
            <button class="btn" id="nextBtn">${i + 1 < items.length ? 'Next' : 'Finish'}</button>`;
          root.querySelector('#nextBtn').addEventListener('click', () => { i++; renderItem(); });
        })
      );
      return;
    }
    // SRS review item
    const q = it.question;
    const c = conceptById.get(it.concept_id);
    const [opts4, correct] = shuffleOptions(q.options, q.correct_index);
    root.innerHTML = `
      <div class="qmeta">
        <span class="pill review">REVIEW</span>
        <span class="pill">Q ${i + 1} / ${items.length}</span>
        <span class="pill">Difficulty ${q.difficulty}</span>
      </div>
      <p class="muted">${esc(c.name)}</p>
      <p class="question-text">${esc(q.question_text)}</p>
      <div id="opts">
        ${opts4.map((o, k) => `<button class="opt" data-k="${k}">${esc(o)}</button>`).join('')}
      </div>
      <div id="after"></div>`;
    const buttons = [...root.querySelectorAll('.opt')];
    buttons.forEach((b) =>
      b.addEventListener('click', async () => {
        const ok = Number(b.dataset.k) === correct;
        buttons.forEach((x) => (x.disabled = true));
        buttons[correct].classList.add('correct');
        if (!ok) b.classList.add('wrong');
        if (ok) correctCount++;
        await recordAnswer(it.concept_id, q.id, ok);
        root.querySelector('#after').innerHTML = `
          <div class="explanation">
            <div class="verdict ${ok ? 'good' : 'bad'}">${ok ? 'Correct' : 'Not quite'} — explanation:</div>
            ${esc(q.explanation)}
          </div>
          <button class="btn" id="nextBtn">${i + 1 < items.length ? 'Next' : 'Finish'}</button>`;
        root.querySelector('#nextBtn').addEventListener('click', () => { i++; renderItem(); });
      })
    );
  }

  if (items.length === 0) {
    root.innerHTML = `
      <h1>Review</h1>
      <div class="card"><p>Nothing due right now 🎉</p>
      <p class="muted">Reviews appear here on the spaced-repetition schedule as you complete part quizzes.</p>
      <button class="btn" id="exitBtn">Back</button></div>`;
    root.querySelector('#exitBtn').addEventListener('click', () => nav('review'));
    return;
  }
  renderItem();
}
