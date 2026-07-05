import './styles.css';
import * as store from './store.js';
import { init } from './store.js';
import { renderDashboard, renderReviewQueue, renderProgress, renderSettings } from './views.js';
import { renderDailyQuiz, renderReviewSession } from './quiz.js';
import { renderFinalTest } from './finaltest.js';

const app = document.getElementById('app');
const tabbar = document.getElementById('tabbar');

const TABS = [
  { id: 'home', label: 'Home', ico: '🏠' },
  { id: 'quiz', label: 'Quiz', ico: '📝' },
  { id: 'review', label: 'Review', ico: '🔁' },
  { id: 'progress', label: 'Progress', ico: '📊' },
  { id: 'settings', label: 'Settings', ico: '⚙️' }
];

let cancelTimer = null; // final-test timer cleanup on navigation

function nav(route) {
  location.hash = '#/' + route;
}

function render() {
  if (cancelTimer) { cancelTimer(); cancelTimer = null; }
  const route = (location.hash || '#/home').slice(2) || 'home';
  const tabId = ['review-session'].includes(route) ? 'review'
    : ['final'].includes(route) ? 'home'
    : route;
  [...tabbar.querySelectorAll('button')].forEach((b) =>
    b.classList.toggle('active', b.dataset.id === tabId)
  );
  app.scrollTop = 0;
  window.scrollTo(0, 0);
  switch (route) {
    case 'quiz': return renderDailyQuiz(app, () => nav('home'));
    case 'review': return renderReviewQueue(app, nav);
    case 'review-session': return renderReviewSession(app, () => nav('review'));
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
  if (b) nav(b.dataset.id === 'home' ? 'home' : b.dataset.id);
});

window.addEventListener('hashchange', render);

// debug/test hook (single-user personal app; harmless in prod)
window.__tpm = store;

init().then(render);
