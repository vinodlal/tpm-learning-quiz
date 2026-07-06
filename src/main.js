import './styles.css';
import * as store from './store.js';
import { init, currentPart } from './store.js';
import { renderDashboard, renderReviewQueue, renderProgress, renderSettings } from './views.js';
import { renderDayQuiz, renderReviewSession } from './quiz.js';
import { renderStudy } from './study.js';
import { renderFinalTest } from './finaltest.js';

const app = document.getElementById('app');
const tabbar = document.getElementById('tabbar');

const TABS = [
  { id: 'home', label: 'Home', ico: '🏠' },
  { id: 'study', label: 'Study', ico: '📖' },
  { id: 'review', label: 'Review', ico: '🔁' },
  { id: 'progress', label: 'Progress', ico: '📊' },
  { id: 'settings', label: 'Settings', ico: '⚙️' }
];

let cancelTimer = null;

function nav(route) {
  location.hash = '#/' + route;
}

function render() {
  if (cancelTimer) { cancelTimer(); cancelTimer = null; }
  const raw = (location.hash || '#/home').slice(2) || 'home';
  const [route, arg] = raw.split('/');
  const tabId =
    route === 'review-session' ? 'review'
    : route === 'quiz' ? 'study'
    : route === 'final' ? 'home'
    : route;
  [...tabbar.querySelectorAll('button')].forEach((b) =>
    b.classList.toggle('active', b.dataset.id === tabId)
  );
  window.scrollTo(0, 0);
  switch (route) {
    case 'study': return renderStudy(app, Number(arg) || currentPart(), nav);
    case 'quiz': return renderDayQuiz(app, Number(arg) || currentPart(), nav);
    case 'review': return renderReviewQueue(app, nav);
    case 'review-session': return renderReviewSession(app, nav);
    case 'progress': return renderProgress(app);
    case 'final': cancelTimer = renderFinalTest(app, () => nav('home')); return;
    case 'settings': return renderSettings(app);
    default: return renderDashboard(app, nav);
  }
}

tabbar.innerHTML = TABS.map(
  (t) => `<button data-id="${t.id}" aria-label="${t.label}">
    <span class="ico">${t.ico}</span><span>${t.label}</span></button>`
).join('');
tabbar.addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (b) nav(b.dataset.id);
});

window.addEventListener('hashchange', render);

// debug/test hook (single-user personal app; harmless in prod)
window.__tpm = store;

init().then(render);
