// Shared quiz session renderer: one question at a time, explanation
// immediately after each answer, records SRS progress.
import {
  conceptById,
  recordAnswer,
  buildDailySession,
  dueReviews,
  pickQuestion
} from './store.js';

function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));
}

// Fisher-Yates; returns [shuffledOptions, newCorrectIndex]
export function shuffleOptions(options, correctIndex) {
  const idx = options.map((_, i) => i);
  for (let i = idx.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [idx[i], idx[j]] = [idx[j], idx[i]];
  }
  return [idx.map((i) => options[i]), idx.indexOf(correctIndex)];
}

export function startSession(root, items, opts) {
  const { title, onExit } = opts;
  let i = 0;
  let correctCount = 0;
  const results = [];

  function renderSummary() {
    const pct = items.length ? Math.round((correctCount / items.length) * 100) : 0;
    root.innerHTML = `
      <h1>${esc(title)} — done</h1>
      <div class="card" style="text-align:center">
        <div class="stat" style="border:none">
          <div class="num">${correctCount} / ${items.length}</div>
          <div class="lbl">correct (${pct}%)</div>
        </div>
        <p class="muted">Wrong answers are re-queued for review sooner; correct ones move out on the spaced-repetition schedule.</p>
        <button class="btn" id="exitBtn">Back</button>
      </div>`;
    root.querySelector('#exitBtn').addEventListener('click', onExit);
  }

  function renderQuestion() {
    if (i >= items.length) return renderSummary();
    const it = items[i];
    const q = it.question;
    const c = conceptById.get(it.concept_id);
    const [opts4, correct] = shuffleOptions(q.options, q.correct_index);

    root.innerHTML = `
      <div class="qmeta">
        <span class="pill ${it.kind}">${it.kind === 'new' ? 'NEW' : 'REVIEW'}</span>
        <span class="pill">Q ${i + 1} / ${items.length}</span>
        <span class="pill">Difficulty ${q.difficulty}</span>
      </div>
      <p class="muted">${esc(c.name)} · ${esc(c.source_section)}</p>
      <p class="question-text">${esc(q.question_text)}</p>
      <div id="opts">
        ${opts4.map((o, k) => `<button class="opt" data-k="${k}">${esc(o)}</button>`).join('')}
      </div>
      <div id="after"></div>`;

    const buttons = [...root.querySelectorAll('.opt')];
    buttons.forEach((b) =>
      b.addEventListener('click', async () => {
        const k = Number(b.dataset.k);
        const ok = k === correct;
        buttons.forEach((x) => (x.disabled = true));
        buttons[correct].classList.add('correct');
        if (!ok) b.classList.add('wrong');
        if (ok) correctCount++;
        results.push({ concept_id: it.concept_id, question_id: q.id, correct: ok });
        await recordAnswer(it.concept_id, q.id, ok);
        root.querySelector('#after').innerHTML = `
          <div class="explanation">
            <div class="verdict ${ok ? 'good' : 'bad'}">${ok ? 'Correct' : 'Not quite'} — explanation:</div>
            ${esc(q.explanation)}
          </div>
          <button class="btn" id="nextBtn">${i + 1 < items.length ? 'Next question' : 'Finish'}</button>`;
        root.querySelector('#nextBtn').addEventListener('click', () => {
          i++;
          renderQuestion();
        });
        root.querySelector('#nextBtn').scrollIntoView({ behavior: 'smooth', block: 'end' });
      })
    );
  }

  if (items.length === 0) {
    root.innerHTML = `
      <h1>${esc(title)}</h1>
      <div class="card"><p>Nothing to do right now 🎉</p>
      <p class="muted">No due reviews and no new concepts unlocked for today. Come back tomorrow, or raise "new concepts per day" in Settings.</p>
      <button class="btn" id="exitBtn">Back</button></div>`;
    root.querySelector('#exitBtn').addEventListener('click', onExit);
    return;
  }
  renderQuestion();
}

export function renderDailyQuiz(root, goHome) {
  startSession(root, buildDailySession(), { title: 'Daily Quiz', onExit: goHome });
}

export function renderReviewSession(root, goHome) {
  const items = dueReviews()
    .map((p) => ({
      concept_id: p.concept_id,
      kind: 'review',
      question: pickQuestion(p.concept_id)
    }))
    .filter((it) => it.question);
  startSession(root, items, { title: 'Review Session', onExit: goHome });
}
