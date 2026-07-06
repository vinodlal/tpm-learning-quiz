// Dashboard (course outline + gating), Review Queue, Progress (dual metrics),
// Settings.
import {
  state,
  curriculum,
  TOTAL_PARTS,
  currentPart,
  partStatus,
  partByNumber,
  highestPassedPart,
  overallStats,
  statsByCoursePart,
  dueReviews,
  eligibleScenarios,
  scenarios,
  conceptById,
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

export function renderDashboard(root, nav) {
  const cp = currentPart();
  const part = partByNumber.get(cp);
  const st = partStatus(cp);
  const s = overallStats();
  const allDone = highestPassedPart() >= TOTAL_PARTS;
  root.innerHTML = `
    <h1>TPM Engineering Mastery</h1>
    <p class="muted">${TOTAL_PARTS}-part course · self-paced · pass ${state.settings.passThreshold}% to unlock the next part</p>
    ${allDone ? `
    <div class="card">
      <h2 style="margin-top:0">Course complete 🏆</h2>
      <p class="muted">All ${TOTAL_PARTS} parts passed. Keep clearing reviews to push true mastery to 100%, and take the Final Test.</p>
      <button class="btn" id="finalBtn">Take the Final Test</button>
    </div>` : `
    <div class="card">
      <div class="qmeta">
        <strong>Part ${cp} of ${TOTAL_PARTS}</strong>
        ${st.best !== null ? `<span class="pill">best score ${st.best}%</span>` : '<span class="pill new">NEW</span>'}
      </div>
      <h2 style="margin:6px 0 4px">${esc(part.title)}</h2>
      <p class="muted">${esc(part.description)} · ${part.topics.length} topics</p>
      <button class="btn" id="studyBtn">📖 Study Part ${cp}</button>
      <button class="btn secondary" id="quizBtn">Start Part ${cp} Quiz</button>
    </div>`}
    <div class="grid">
      <div class="stat"><div class="num">${highestPassedPart()}/${TOTAL_PARTS}</div><div class="lbl">parts passed</div></div>
      <div class="stat"><div class="num">${s.due}</div><div class="lbl">reviews due</div></div>
      <div class="stat"><div class="num">${s.avgMastery}%</div><div class="lbl">true mastery</div></div>
      <div class="stat"><div class="num">${eligibleScenarios().length}/${scenarios.length}</div><div class="lbl">scenarios unlocked</div></div>
    </div>
    <h2>Course outline</h2>
    <div class="card">
      ${curriculum.map((p) => {
        const ps = partStatus(p.part);
        const icon = ps.locked ? '🔒' : ps.passed ? '✅' : p.part === cp ? '▶️' : '·';
        const right = ps.locked ? '<span class="muted">locked</span>'
          : ps.best !== null ? `<span class="${ps.passed ? 'pass' : 'flag'}">${ps.best}%</span>`
          : '<span class="pill new">start</span>';
        return `<div class="list-item ${ps.locked ? '' : 'tappable'}" data-part="${p.part}" style="${ps.locked ? 'opacity:.55' : 'cursor:pointer'}">
          <span class="name">${icon} <strong>Part ${p.part}</strong> — ${esc(p.title)}<br>
          <span class="muted">${p.topics.length} topics</span></span>${right}
        </div>`;
      }).join('')}
    </div>
    ${allDone ? '' : `
    <div class="card">
      <h2 style="margin-top:0">Final Test</h2>
      <p class="muted">30-minute, 3-level timed assessment. Level 3 uses cross-concept scenarios. Recommended after all ${TOTAL_PARTS} parts — available anytime.</p>
      <button class="btn secondary" id="finalBtn">Open Final Test</button>
    </div>`}`;
  const sb = root.querySelector('#studyBtn');
  if (sb) sb.addEventListener('click', () => nav('study/' + cp));
  const qb = root.querySelector('#quizBtn');
  if (qb) qb.addEventListener('click', () => nav('quiz/' + cp));
  root.querySelector('#finalBtn').addEventListener('click', () => nav('final'));
  root.querySelectorAll('.tappable').forEach((el) =>
    el.addEventListener('click', () => nav('study/' + el.dataset.part))
  );
}

export function renderReviewQueue(root, nav) {
  const due = dueReviews();
  const woven = state.settings.unlockedUpTo >= 3 ? eligibleScenarios().length : 0;
  root.innerHTML = `
    <h1>Review Queue</h1>
    <p class="muted">${due.length} topic${due.length === 1 ? '' : 's'} due on the spaced-repetition schedule.
    ${woven > 0 ? `Sessions also weave in 1-2 of your ${woven} unlocked scenario questions.` : 'Scenario questions join reviews once you have unlocked 3+ parts.'}</p>
    ${due.length ? '<button class="btn" id="startReview">Start review session</button>' : ''}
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
  const parts = statsByCoursePart();
  root.innerHTML = `
    <h1>Progress & Stats</h1>
    <h2>Course progression (pass gate ${state.settings.passThreshold}%)</h2>
    <div class="grid">
      <div class="stat"><div class="num">${s.partsPassed}/${s.totalParts}</div><div class="lbl">parts passed</div></div>
      <div class="stat"><div class="num">${Math.round((s.partsPassed / s.totalParts) * 100)}%</div><div class="lbl">course complete</div></div>
      <div class="stat"><div class="num">${s.answers}</div><div class="lbl">answers given</div></div>
      <div class="stat"><div class="num">${s.accuracy}%</div><div class="lbl">lifetime accuracy</div></div>
    </div>
    <h2>True mastery (spaced repetition — 3 correct days per topic)</h2>
    <div class="grid">
      <div class="stat"><div class="num">${s.avgMastery}%</div><div class="lbl">overall true mastery</div></div>
      <div class="stat"><div class="num">${s.mastered}/${s.total}</div><div class="lbl">topics mastered</div></div>
      <div class="stat"><div class="num">${s.introduced}</div><div class="lbl">topics started</div></div>
      <div class="stat"><div class="num">${s.due}</div><div class="lbl">reviews due</div></div>
    </div>
    <h2>By course part — gate score vs. true mastery</h2>
    ${parts.map((g) => `
      <div class="card" style="padding:12px 16px">
        <div class="list-item" style="border:none;padding:4px 0">
          <span class="name">${g.locked ? '🔒 ' : g.passed ? '✅ ' : ''}Part ${g.part} — ${esc(g.title)}</span>
          <span class="pill">${g.best !== null ? 'quiz ' + g.best + '%' : '—'} · mastery ${g.avg}%</span>
        </div>
        <div class="bar"><div style="width:${g.avg}%"></div></div>
      </div>`).join('')}`;
}

export function renderSettings(root) {
  root.innerHTML = `
    <h1>Settings</h1>
    <div class="card">
      <label class="field">Part-unlock pass threshold (%)
        <input type="number" id="passThreshold" min="50" max="100" value="${state.settings.passThreshold}">
      </label>
      <p class="muted">A part's quiz must score at least this to unlock the next part. Default 80%. Applies to future quiz attempts.</p>
      <button class="btn" id="saveBtn">Save settings</button>
    </div>
    <div class="card">
      <h2 style="margin-top:0">Backup & restore</h2>
      <p class="muted">iOS Safari can evict site data after ~7 days without use. Export a backup regularly — it includes part unlocks, quiz scores, scenario history and spaced-repetition state.</p>
      <button class="btn" id="exportBtn">Export progress (JSON)</button>
      <label class="field">Import a backup file
        <input type="file" id="importFile" accept="application/json,.json">
      </label>
      <div id="ioMsg" class="muted"></div>
    </div>
    <div class="card">
      <h2 style="margin-top:0">Danger zone</h2>
      <button class="btn danger" id="resetBtn">Reset all progress</button>
    </div>
    <p class="muted" style="text-align:center">TPM Engineering Mastery v2.0 · offline PWA · no network calls, no analytics</p>`;

  root.querySelector('#saveBtn').addEventListener('click', async () => {
    const v = Math.max(50, Math.min(100, Number(root.querySelector('#passThreshold').value) || 80));
    state.settings.passThreshold = v;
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
      renderSettings(root);
    }
  });
}
