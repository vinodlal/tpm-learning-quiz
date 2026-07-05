// Dashboard, Review Queue, Progress, Settings screens.
import {
  state,
  concepts,
  conceptById,
  currentDay,
  phaseOfDay,
  overallStats,
  statsByPart,
  todayGoal,
  dueReviews,
  saveSettings,
  exportProgress,
  importProgress,
  resetAll,
  masteryPercent
} from './store.js';

function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));
}

const PHASE_NAMES = {
  1: 'Foundations (difficulty 1)',
  2: 'Applied (difficulty 2) + spaced review',
  3: 'Expert & integration (difficulty 3) + cumulative review'
};

export function renderDashboard(root, nav) {
  const day = currentDay();
  const phase = phaseOfDay(day);
  const s = overallStats();
  const goal = todayGoal();
  const goalTotal = goal.due + goal.fresh;
  root.innerHTML = `
    <h1>TPM Engineering Mastery</h1>
    <p class="muted">The Practical Engineering Book · 21-day course · fully offline</p>
    <div class="card">
      <div class="qmeta">
        <strong>Day ${day} of 21</strong>
        <span class="pill">${esc(PHASE_NAMES[phase])}</span>
      </div>
      <div class="bar"><div style="width:${Math.round((day / 21) * 100)}%"></div></div>
      <p class="muted" style="margin-bottom:4px">Today's goal: clear <strong>${goal.due}</strong> due reviews + <strong>${goal.fresh}</strong> new concepts
      (${goal.done} concepts touched today)</p>
      <button class="btn" id="startQuiz">Start Daily Quiz (${goalTotal})</button>
    </div>
    <div class="grid">
      <div class="stat"><div class="num">${s.mastered}</div><div class="lbl">mastered / ${s.total}</div></div>
      <div class="stat"><div class="num">${s.introduced}</div><div class="lbl">concepts started</div></div>
      <div class="stat"><div class="num">${s.due}</div><div class="lbl">reviews due</div></div>
      <div class="stat"><div class="num">${s.avgMastery}%</div><div class="lbl">avg mastery</div></div>
    </div>
    <div class="card">
      <h2 style="margin-top:0">Final Test</h2>
      <p class="muted">30-minute, 3-level timed assessment. Recommended after Day 21 — available anytime.</p>
      <button class="btn secondary" id="finalBtn">Open Final Test</button>
    </div>`;
  root.querySelector('#startQuiz').addEventListener('click', () => nav('quiz'));
  root.querySelector('#finalBtn').addEventListener('click', () => nav('final'));
}

export function renderReviewQueue(root, nav) {
  const due = dueReviews();
  root.innerHTML = `
    <h1>Review Queue</h1>
    <p class="muted">${due.length} concept${due.length === 1 ? '' : 's'} due. Wrong answers come back same-day; correct answers move out on the SM-2 schedule.</p>
    ${due.length ? '<button class="btn" id="startReview">Review all due now</button>' : ''}
    <div class="card">
      ${due.length === 0 ? '<p>No reviews due. 🎉</p>' : due.map((p) => {
        const c = conceptById.get(p.concept_id);
        return `<div class="list-item">
          <span class="name">${esc(c.name)}<br><span class="muted">due ${esc(p.due)} · streak ${p.streakDays}/3</span></span>
          <span class="pill">${masteryPercent(p)}%</span>
        </div>`;
      }).join('')}
    </div>`;
  const b = root.querySelector('#startReview');
  if (b) b.addEventListener('click', () => nav('review-session'));
}

export function renderProgress(root) {
  const s = overallStats();
  const parts = statsByPart();
  root.innerHTML = `
    <h1>Progress & Stats</h1>
    <div class="grid">
      <div class="stat"><div class="num">${s.avgMastery}%</div><div class="lbl">overall mastery</div></div>
      <div class="stat"><div class="num">${s.mastered}/${s.total}</div><div class="lbl">mastered</div></div>
      <div class="stat"><div class="num">${s.answers}</div><div class="lbl">answers given</div></div>
      <div class="stat"><div class="num">${s.accuracy}%</div><div class="lbl">lifetime accuracy</div></div>
    </div>
    <h2>By section</h2>
    ${parts.map((g) => `
      <div class="card" style="padding:12px 16px">
        <div class="list-item" style="border:none;padding:4px 0">
          <span class="name">${esc(g.name)}</span>
          <span class="pill">${g.mastered}/${g.total} · ${g.avg}%</span>
        </div>
        <div class="bar"><div style="width:${g.avg}%"></div></div>
      </div>`).join('')}`;
}

export function renderSettings(root) {
  root.innerHTML = `
    <h1>Settings</h1>
    <div class="card">
      <label class="field">New concepts per day (daily goal)
        <input type="number" id="newPerDay" min="1" max="30" value="${state.settings.newPerDay}">
      </label>
      <p class="muted">Course start date: ${esc(state.settings.startDate)}. 323 concepts over 21 days needs ~16/day; the default 5 gives a gentler pace (the course simply takes longer).</p>
      <button class="btn" id="saveBtn">Save settings</button>
    </div>
    <div class="card">
      <h2 style="margin-top:0">Backup & restore</h2>
      <p class="muted">iOS Safari can evict site data after ~7 days without use. Export a backup regularly — it downloads a JSON file with all your progress.</p>
      <button class="btn" id="exportBtn">Export progress (JSON)</button>
      <label class="field">Import a backup file
        <input type="file" id="importFile" accept="application/json,.json" style="margin-top:6px">
      </label>
      <div id="ioMsg" class="muted"></div>
    </div>
    <div class="card">
      <h2 style="margin-top:0">Danger zone</h2>
      <button class="btn danger" id="resetBtn">Reset all progress</button>
    </div>
    <p class="muted" style="text-align:center">TPM Engineering Mastery v1.0 · offline PWA · no network calls, no analytics</p>`;

  root.querySelector('#saveBtn').addEventListener('click', async () => {
    const v = Math.max(1, Math.min(30, Number(root.querySelector('#newPerDay').value) || 5));
    state.settings.newPerDay = v;
    await saveSettings();
    root.querySelector('#ioMsg').textContent = 'Settings saved.';
  });

  root.querySelector('#exportBtn').addEventListener('click', () => {
    const blob = new Blob([exportProgress()], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `tpm-quiz-backup-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
    root.querySelector('#ioMsg').textContent = 'Backup downloaded.';
  });

  root.querySelector('#importFile').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      const text = await file.text();
      await importProgress(text);
      root.querySelector('#ioMsg').textContent = 'Backup imported — progress restored.';
    } catch (err) {
      root.querySelector('#ioMsg').textContent = 'Import failed: ' + err.message;
    }
  });

  root.querySelector('#resetBtn').addEventListener('click', async () => {
    if (confirm('Really delete ALL progress? Export a backup first if unsure.')) {
      await resetAll();
      root.querySelector('#ioMsg').textContent = 'All progress reset.';
      renderSettings(root);
    }
  });
}
