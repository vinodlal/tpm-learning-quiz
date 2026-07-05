# TPM Engineering Mastery — offline PWA quiz app

A personal, single-user, offline-first quiz/learning app for **The Practical
Engineering Book v11** (Parts 1–54, 282 source topics + 41 enhancement
concepts, 340 MCQs, 21-day curriculum with simplified SM-2 spaced repetition).

No backend, no login, no analytics, no runtime network calls. All progress
lives in IndexedDB on the device, with JSON export/import as backup.

---

## 1. Run it locally on Windows

```powershell
cd "C:\My TPM Learning APP- SW ENG\tpm-quiz-app"
npm install          # first time only
npm run dev          # starts Vite on http://localhost:5173
```

`npm run dev` is for development. To test the **real PWA** (service worker,
offline mode), use the production preview instead:

```powershell
npm run build
npm run preview      # serves the built app on http://localhost:4173
```

## 2. Preview in Chrome DevTools device mode

1. Open `http://localhost:4173` in Chrome.
2. Press `F12` → click the **device toolbar** icon (or `Ctrl+Shift+M`).
3. In the dimensions dropdown choose **Edit…** → **Add custom device**:
   - Name: `iPhone 17 Pro Max`, size **430 × 932**, DPR 3, Mobile.
   - Add another: `Tablet`, size **820 × 1180**.
4. Use the rotate icon to test landscape.
5. To verify offline: DevTools → **Application** tab → **Service workers** →
   check *Offline*, then reload — the app must still work fully.

## 3. Install on your iPhone 17 Pro Max and tablet

The app must be served over **HTTPS** (or plain localhost) for the service
worker to work on the phone. Two good options:

### Option A (recommended, free, 2 minutes): host on a free static host

The `dist/` folder is a plain static site. Any of these work and give you
HTTPS automatically:

```powershell
npm run build
# then drag-and-drop the dist folder onto https://app.netlify.com/drop
```

(or use Cloudflare Pages / GitHub Pages / Vercel — all free tiers work).
You get a URL like `https://your-app.netlify.app`.

Then on the **iPhone**:
1. Open that URL in **Safari**.
2. Let it load once fully (this precaches everything for offline use).
3. Tap the **Share** button (square with arrow) → **Add to Home Screen** → Add.
4. Launch from the home screen icon — it opens standalone (no browser bars).
5. Test airplane mode: enable Airplane Mode, open the app — it works fully.

On an **Android/iPad tablet**: same flow (Safari on iPad; on Android Chrome
use ⋮ menu → **Add to Home screen** / **Install app**).

### Option B (no hosting): serve from your PC over your Wi-Fi

```powershell
npm run preview      # binds to your LAN IP (find it with ipconfig)
```

Open `http://YOUR-PC-IP:4173` on the phone. **Limitation:** iOS Safari only
enables service workers (offline mode + best install experience) on HTTPS or
localhost — over plain LAN HTTP the app runs but won't work offline. Use
Option A for the true offline install; Option B is fine for quick testing.

## 4. Protecting your progress (iOS 7-day eviction)

iOS Safari may evict site storage after ~7 days of not using the app.
Defenses built in:
- The app requests persistent storage (`navigator.storage.persist()`).
- **Settings → Export progress (JSON)** downloads a full backup. Do this
  weekly; **Import a backup file** restores everything.
- Simply opening the app regularly (it's a daily quiz!) resets the 7-day clock.

## 5. Project layout

```
tpm-quiz-app/
  src/data/concept_inventory.json   323 concepts (282 source + 41 enhancement)
  src/data/question_bank.json       340 MCQs, every concept covered
  src/srs.js                        simplified SM-2 engine
  src/store.js                      curriculum + queues + IndexedDB state
  src/quiz.js, finaltest.js, views.js, main.js   screens
  tests/srs.test.mjs                20 spaced-repetition unit tests
  tests/data.test.mjs               29 data/manifest/offline checks
```

Run all self-tests:

```powershell
node tests/srs.test.mjs
node tests/data.test.mjs
```

## 6. How the course works

- **Days 1–7:** foundations (difficulty 1) — Parts 1–3, 5–7, 11.
- **Days 8–14:** applied (difficulty 2) + spaced review of earlier content.
- **Days 15–21:** expert/integration (difficulty 3) + cumulative review —
  deep dives, distributed theory, GenAI/LLM, plus enhancement concepts.
- Daily goal = clear all due reviews + N new concepts (default 5, Settings).
  At 5/day the 323 concepts take longer than 21 days; set ~16/day to finish
  in exactly 21.
- A concept is **mastered** after 3 consecutive correct answers on 3
  different days. Wrong answers re-queue the same day and reset the streak.
- **Final Test:** 30 minutes, 3 levels × 10 questions × 10 minutes.
  Level 1 recall (pass ≥90%), Level 2 applied (≥85%), Level 3 expert incl.
  enhancement content (≥80%). The report flags every concept under 80%
  proficiency.
