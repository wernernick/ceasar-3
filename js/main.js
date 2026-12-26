// Colonia Aurelia – App-Start, Zeitablauf, Speichern und Missionswechsel.

import { loadState, saveState, startLevel, recordVictory, STORAGE_KEY } from './state.js';
import { advance, analyze } from './engine.js';
import { levelById, goalStatus, isWon } from './levels.js';
import { createRenderer } from './render.js';
import { createUI } from './ui.js';

const STATUS_TEXT = {
  corrupt: 'Der Spielstand war beschädigt. Eine Sicherung wurde angelegt.',
  newer: 'Der Spielstand stammt aus einer neueren Version. Eine Sicherung wurde angelegt.',
  unavailable: 'Speichern ist in diesem Browser nicht möglich.',
};

const { state, status } = loadState();
// Eine Stadt ohne bekannte Mission (alter oder fremder Stand) wird nicht geöffnet.
if (state.city && !levelById(state.city.levelId)) state.city = null;

const canvas = document.getElementById('map');
const view = createRenderer(canvas);
let ui = null;
let stale = false;          // ein anderer Tab hat inzwischen gespeichert
let saveFailed = false;
let dirty = true;           // Karte muss neu gezeichnet werden
let last = null;

const game = {
  state,
  view,
  info: null,                // analyze(city), nur nach Umbau oder Monat neu
  get level() { return state.city ? levelById(state.city.levelId) : null; },
  get goals() {
    return state.city ? goalStatus(this.level, state.city, this.info) : [];
  },
  requestDraw() { dirty = true; },
  persist() {
    if (stale) return;
    const ok = saveState(state);
    if (!ok && !saveFailed) ui?.toast(STATUS_TEXT.unavailable);
    saveFailed = !ok;
  },
  /** Nach jedem Umbau und jedem Monat: auswerten, speichern, anzeigen. */
  changed() {
    if (!state.city) return;
    game.info = analyze(state.city);
    const won = !state.city.won && isWon(game.goals) && recordVictory(state);
    game.persist();
    dirty = true;
    ui.refresh();
    if (won) ui.showVictory();
  },
  openMission(level) {
    startLevel(state, level);
    view.setCity(state.city);
    ui.reset();
    game.changed();
  },
};

function frame(now) {
  requestAnimationFrame(frame);
  const dt = last === null ? 0 : (now - last) / 1000;
  last = now;
  // Offene Dialoge halten die Stadt an.
  if (state.city && !ui.blocked()) {
    const before = state.city.monthProgress;
    if (advance(state, dt).length > 0) game.changed();
    if (state.city.monthProgress !== before) ui.progress();
  }
  // Figuren laufen in Spielzeit; bei Pause und offenen Dialogen stehen sie.
  if (state.city && view.tick(ui.blocked() ? 0 : dt * state.speed)) dirty = true;
  if (dirty && state.city) {
    dirty = false;
    view.draw(state.city, { info: game.info, ...ui.overlay() });
  }
}

ui = createUI(game);
if (state.city) {
  view.setCity(state.city);
  game.changed();
} else {
  ui.showMissions();
}
if (STATUS_TEXT[status]) ui.toast(STATUS_TEXT[status], 6000);

new ResizeObserver(() => {
  view.resize();
  dirty = true;
}).observe(canvas);
requestAnimationFrame(frame);

document.addEventListener('visibilitychange', () => {
  if (document.hidden) game.persist();
  else if (stale) location.reload();
  else dirty = true;
});
// Ein verdeckter Tab hat beim Verstecken schon gespeichert.
window.addEventListener('pagehide', () => { if (!document.hidden) game.persist(); });
window.addEventListener('storage', (event) => {
  if (event.key === STORAGE_KEY && document.hidden) stale = true;
});
