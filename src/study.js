// Study Mode: tap through the part's topic cards in order.
// "Start Quiz" appears only after the last card.
import { partByNumber, topicsForPart, partStatus, state } from './store.js';

function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));
}

export function renderStudy(root, partNo, nav) {
  const part = partByNumber.get(partNo);
  if (!part) { nav('home'); return; }
  const st = partStatus(partNo);
  if (st.locked) {
    root.innerHTML = `
      <h1>Part ${partNo} is locked</h1>
      <div class="card">
        <p class="muted">Pass Part ${state.settings.unlockedUpTo}'s quiz with ${state.settings.passThreshold}%+ to unlock the next part. Parts unlock strictly in order.</p>
        <button class="btn" id="homeBtn">Back to dashboard</button>
      </div>`;
    root.querySelector('#homeBtn').addEventListener('click', () => nav('home'));
    return;
  }

  const topics = topicsForPart(partNo);
  let i = 0;

  function renderCard() {
    const c = topics[i];
    const last = i === topics.length - 1;
    const pct = Math.round(((i + 1) / topics.length) * 100);
    root.innerHTML = `
      <div class="level-banner">Study Mode · Part ${partNo} — ${esc(part.title)}</div>
      <div class="bar"><div style="width:${pct}%"></div></div>
      <div class="qmeta">
        <span class="pill new">TOPIC ${i + 1} / ${topics.length}</span>
        <span class="pill">${c.source_type === 'enhancement' ? 'Enhancement (2025-26)' : esc(c.source_section)}</span>
      </div>
      <div class="card">
        <h2 style="margin-top:0">${esc(c.name)}</h2>
        <p style="line-height:1.6">${esc(c.definition)}</p>
      </div>
      <div class="row">
        <button class="btn secondary" id="prevBtn" ${i === 0 ? 'disabled' : ''}>Back</button>
        ${last
          ? `<button class="btn" id="startQuizBtn">Start Part ${partNo} Quiz</button>`
          : `<button class="btn" id="nextBtn">Next topic</button>`}
      </div>
      <p class="muted" style="text-align:center">Read every card — the quiz asks about exactly these ${topics.length} topics, in this order.</p>`;
    root.querySelector('#prevBtn').addEventListener('click', () => { if (i > 0) { i--; renderCard(); } });
    const nb = root.querySelector('#nextBtn');
    if (nb) nb.addEventListener('click', () => { i++; renderCard(); });
    const sq = root.querySelector('#startQuizBtn');
    if (sq) sq.addEventListener('click', () => nav('quiz/' + partNo));
    window.scrollTo(0, 0);
  }
  renderCard();
}
