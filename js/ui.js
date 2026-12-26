// Colonia Aurelia – Bedienung: Anzeige, Dialoge und Gesten auf der Karte.
//
// Ein Finger verschiebt (mit dem Werkzeug Straße: zeichnet), zwei Finger zoomen
// und verschieben. „Ansehen“ und „Abriss“ treffen auch Dächer (view.pick),
// gebaut wird auf dem Bodenfeld (view.cellAt). Ab 44 px je Feld bauen Straße und Wohnplatz sofort; sonst
// zeigt ein Tipp erst eine Vorschau mit „Bauen“ / „Abbrechen“.

import { BUILDINGS } from './config.js';
import {
  buildProblem, placeBuilding, demolish, buildingAt, terrainAt, refundValue,
} from './state.js';
import { coverageRect } from './engine.js';
import { LEVELS, isUnlocked } from './levels.js';
import { describeBuilding, moneyWarning, buildProblemText } from './texts.js';

const TAP_CELL = 44;       // ab dieser Feldgröße trifft der Finger sicher
const DRAW_CELL = 32;      // Ziehen folgt dem Finger, das verzeiht kleinere Felder
const DRAG_START = 8;      // Pixel, ab denen ein Tipp zum Ziehen wird
const MIN_PINCH = 12;      // Fingerabstand, unter dem nicht gezoomt wird
const QUICK_BUILD = ['road', 'house'];

const $ = (id) => document.getElementById(id);
const setText = (el, text) => { if (el.textContent !== String(text)) el.textContent = text; };
const number = new Intl.NumberFormat('de-DE', { maximumFractionDigits: 0 });
function create(tag, className, text) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text !== undefined) el.textContent = text;
  return el;
}

export function createUI(game) {
  const { state, view } = game;
  const canvas = $('map');
  const tools = [...document.querySelectorAll('[data-tool]')];
  const modals = {
    goals: $('goals-modal'), missions: $('missions-modal'),
    victory: $('victory-modal'), confirm: $('confirm-modal'),
  };

  let tool = 'look';
  let selected = null;       // Gebäude, dessen Infos offen sind
  let pending = null;        // {kind: 'build' | 'demolish', type, x, y}
  let toastTimer = 0;
  let confirmAction = null;

  const blocked = () => Object.values(modals).some((m) => m.open);

  function toast(text, ms = 2600) {
    const el = $('toast');
    el.textContent = text;
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.hidden = true; }, ms);
  }

  // --- Anzeige ----------------------------------------------------------------

  function progress() {
    $('month-progress').value = state.city.monthProgress;
  }

  function renderHud() {
    const { city } = state;
    setText($('money'), number.format(city.money));
    $('money').parentElement.classList.toggle('is-low', city.money < 0);
    setText($('population'), number.format(game.info.population));
    setText($('month'), number.format(city.month));
    const goals = game.goals;
    setText($('goals-count'), `${goals.filter((g) => g.done).length}/${goals.length}`);
    const warning = moneyWarning(city, game.info);
    $('warning').hidden = warning === null;
    setText($('warning-text'), warning ?? '');
    progress();
  }

  function renderTools() {
    for (const el of tools) {
      const type = el.dataset.tool;
      el.setAttribute('aria-pressed', String(type === tool));
      const def = BUILDINGS[type];
      if (!def) continue;
      setText(el.querySelector('.tool-cost'), def.cost);
      el.classList.toggle('is-unaffordable', Boolean(state.city) && state.city.money < def.cost);
    }
    for (const el of document.querySelectorAll('[data-speed]')) {
      el.setAttribute('aria-pressed', String(Number(el.dataset.speed) === state.speed));
    }
  }

  function renderGoals() {
    const { city } = state;
    const { info } = game;
    setText($('goals-title'), game.level.name);
    setText($('goals-text'), game.level.text);
    $('goals-list').replaceChildren(...game.goals.map((g) => {
      const li = create('li', g.done ? 'is-done' : '');
      li.append(create('span', '', g.label),
        create('span', '', `${number.format(g.have)} / ${number.format(g.need)}${g.done ? ' ✓' : ''}`));
      return li;
    }));
    for (const good of ['grain', 'clay', 'pottery']) {
      setText($(`stock-${good}`), number.format(city.stock[good]));
    }
    setText($('stat-workers'), `${info.workforce} / ${info.jobs}`);
    setText($('stat-taxes'), number.format(info.taxes));
    setText($('stat-upkeep'), number.format(info.upkeep));
  }

  function showPanel({ title, text = '', rows = [], problems = [] }, confirmLabel = null, enabled = true) {
    setText($('info-title'), title);
    setText($('info-text'), text);
    $('info-rows').replaceChildren(...rows.flatMap(([term, value]) =>
      [create('dt', '', term), create('dd', '', value)]));
    $('info-problems').replaceChildren(...problems.map((p) => create('li', '', p)));
    $('info-actions').hidden = confirmLabel === null;
    if (confirmLabel !== null) {
      setText($('info-confirm'), confirmLabel);
      $('info-confirm').disabled = !enabled;
    }
    $('info').hidden = false;
  }

  function closePanel() {
    selected = null;
    pending = null;
    $('info').hidden = true;
    game.requestDraw();
  }

  /** Zeichnet das offene Infofeld neu; nach Monatswechsel kann sich alles ändern. */
  function renderPanel() {
    const { city } = state;
    if (selected && !city.buildings.includes(selected)) closePanel();
    if (selected && !pending) {
      showPanel(describeBuilding(city, game.info, selected));
    } else if (pending?.kind === 'build') {
      const { type, x, y } = pending;
      const def = BUILDINGS[type];
      const problem = buildProblem(city, type, x, y);
      showPanel({
        title: `${def.name} bauen?`,
        text: `Kostet ${def.cost} Denare. ${def.description}`,
        problems: problem ? [buildProblemText(problem, type)] : [],
      }, 'Bauen', !problem);
    } else if (pending) {
      const { type, x, y } = pending;
      const clearCost = terrainAt(city, x, y).clearCost;
      if (type) {
        showPanel({ title: `${BUILDINGS[type].name} abreißen?`, text: `Du bekommst ${refundValue(type)} Denare zurück.` }, 'Abreißen');
      } else {
        const poor = city.money < clearCost;
        showPanel({ title: 'Wald roden?', text: `Kostet ${clearCost} Denare.`, problems: poor ? ['Zu wenig Denare.'] : [] }, 'Roden', !poor);
      }
    }
  }

  function refresh() {
    if (!state.city) return;
    renderHud();
    renderTools();
    renderPanel();
    if (modals.goals.open) renderGoals();
  }

  /** Was die Karte zusätzlich zeichnen soll. */
  function overlay() {
    if (pending?.kind === 'build') {
      const { type, x, y } = pending;
      return {
        ghost: { type, x, y, ok: !buildProblem(state.city, type, x, y) },
        coverage: coverageRect(type, x, y),
      };
    }
    return {
      selected,
      coverage: selected ? coverageRect(selected.type, selected.x, selected.y) : null,
    };
  }

  /** Verschiebt die Karte, falls das Infofeld die angetippte Stelle verdeckt. */
  function reveal(x, y, clientY) {
    if (clientY < $('info').getBoundingClientRect().top - view.cellSize) return;
    view.centerOn(x, y);
    view.panBy(0, -canvas.clientHeight / 4);
  }

  // --- Bauen und Ansehen --------------------------------------------------------

  function build(type, x, y) {
    const problem = buildProblem(state.city, type, x, y);
    if (problem) {
      toast(buildProblemText(problem, type));
      return false;
    }
    placeBuilding(state.city, type, x, y);
    game.changed();
    return true;
  }

  function tap({ x, y }, clientY) {
    const { city } = state;
    const building = buildingAt(city, x, y);
    const close = view.cellSize >= TAP_CELL;

    if (tool === 'look') {
      closePanel();
      if (!building) return;
      selected = building;
    } else if (tool === 'demolish') {
      const forest = !building && terrainAt(city, x, y).clearCost !== undefined;
      if (!building && !forest) {
        closePanel();
        toast('Hier gibt es nichts abzureißen.');
        return;
      }
      if (close && building?.type === 'road') {
        closePanel();
        demolish(city, x, y);
        game.changed();
        return;
      }
      selected = building;
      pending = { kind: 'demolish', type: building?.type ?? null, x, y };
    } else {
      // Zweiter Tipp auf die Vorschau bestätigt.
      if (pending?.kind === 'build' && pending.type === tool && pending.x === x && pending.y === y) {
        confirmPending();
        return;
      }
      if (close && QUICK_BUILD.includes(tool)) {
        closePanel();
        build(tool, x, y);
        return;
      }
      selected = null;
      pending = { kind: 'build', type: tool, x, y };
    }
    renderPanel();
    reveal(x, y, clientY);
    game.requestDraw();
  }

  function confirmPending() {
    if (!pending) return;
    const { kind, type, x, y } = pending;
    if (kind === 'build') {
      if (build(type, x, y)) closePanel();
    } else if (demolish(state.city, x, y)) {
      closePanel();
    } else {
      toast('Zu wenig Denare.');
      return;
    }
    game.changed();
  }

  function chooseTool(name) {
    tool = name;
    closePanel();
    renderTools();
    if (name === 'road') toast('Ziehen baut Straßen. Zwei Finger verschieben die Karte.');
  }

  // --- Gesten ---------------------------------------------------------------------

  const pointers = new Map();     // id -> {x, y}
  let gesture = null;             // {startX, startY, moved, multi, mode, cell}

  const midpoint = () => {
    const [a, b] = [...pointers.values()];
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, d: Math.hypot(a.x - b.x, a.y - b.y) };
  };

  /** Straße auf dem Feld, falls möglich. false = Geld reicht nicht (mehr). */
  function paveCell({ x, y }) {
    const problem = buildProblem(state.city, 'road', x, y);
    if (problem === 'money') {
      toast(buildProblemText(problem, 'road'));
      return false;
    }
    if (!problem) {
      placeBuilding(state.city, 'road', x, y);
      game.changed();
    }
    return true;
  }

  /** Legt Straße bis zum Zielfeld, Schritt für Schritt ohne diagonale Lücken. */
  function paveTo(target) {
    const at = { ...gesture.cell };
    while (at.x !== target.x || at.y !== target.y) {
      if (Math.abs(target.x - at.x) >= Math.abs(target.y - at.y)) at.x += Math.sign(target.x - at.x);
      else at.y += Math.sign(target.y - at.y);
      if (!paveCell(at)) {
        gesture.mode = 'done';
        return;
      }
    }
    gesture.cell = at;
  }

  canvas.addEventListener('pointerdown', (event) => {
    if (!state.city || (event.pointerType === 'mouse' && event.button > 2)) return;
    // Ein erster Finger beginnt neu: iOS meldet das Ende einer Berührung nicht immer.
    if (event.isPrimary) {
      pointers.clear();
      gesture = null;
    }
    try { canvas.setPointerCapture(event.pointerId); } catch { /* Zeiger schon weg */ }
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointers.size === 1) {
      gesture = {
        startX: event.clientX, startY: event.clientY, moved: false, multi: false,
        mode: null, button: event.button, cell: view.cellAt(event.clientX, event.clientY),
      };
    } else if (gesture) {
      gesture.multi = true;
    }
  });

  canvas.addEventListener('pointermove', (event) => {
    const point = pointers.get(event.pointerId);
    if (!point || !gesture) return;
    const next = { x: event.clientX, y: event.clientY };
    if (pointers.size >= 2) {
      const before = midpoint();
      pointers.set(event.pointerId, next);
      const after = midpoint();
      view.panBy(after.x - before.x, after.y - before.y);
      // Zwei Finger auf einem Punkt ergäben 0 oder unendlich als Faktor.
      if (before.d >= MIN_PINCH && after.d >= MIN_PINCH) view.zoomAt(after.d / before.d, after.x, after.y);
      game.requestDraw();
      return;
    }
    if (!gesture.moved) {
      if (Math.hypot(next.x - gesture.startX, next.y - gesture.startY) < DRAG_START) return;
      gesture.moved = true;
      const draws = tool === 'road' && !gesture.multi && gesture.button === 0
        && gesture.cell && view.cellSize >= DRAW_CELL;
      gesture.mode = draws ? 'road' : 'pan';
      if (draws) {
        closePanel();
        if (!paveCell(gesture.cell)) gesture.mode = 'done';
      }
    }
    if (gesture.mode === 'road' && !gesture.multi) {
      const cell = view.cellAt(next.x, next.y);
      if (cell) paveTo(cell);
    } else if (gesture.mode === 'pan' || gesture.multi) {
      view.panBy(next.x - point.x, next.y - point.y);
      game.requestDraw();
    }
    pointers.set(event.pointerId, next);
  });

  function release(event, cancelled) {
    if (!pointers.delete(event.pointerId) || pointers.size > 0 || !gesture) return;
    const { moved, multi, button } = gesture;
    gesture = null;
    if (cancelled || moved || multi || button !== 0) return;
    const onThing = tool === 'look' || tool === 'demolish';
    const cell = onThing ? view.pick(event.clientX, event.clientY)
      : view.cellAt(event.clientX, event.clientY);
    if (cell) tap(cell, event.clientY);
  }
  canvas.addEventListener('pointerup', (event) => release(event, false));
  canvas.addEventListener('pointercancel', (event) => release(event, true));
  canvas.addEventListener('contextmenu', (event) => event.preventDefault());
  canvas.addEventListener('wheel', (event) => {
    event.preventDefault();
    if (!state.city || !Number.isFinite(event.deltaY)) return;
    view.zoomAt(Math.exp(-Math.max(-100, Math.min(100, event.deltaY)) / 400), event.clientX, event.clientY);
    game.requestDraw();
  }, { passive: false });

  // --- Dialoge ---------------------------------------------------------------------

  function ask(text, action) {
    confirmAction = action;
    setText($('confirm-text'), text);
    modals.confirm.returnValue = '';
    modals.confirm.showModal();
  }
  modals.confirm.addEventListener('close', () => {
    const action = confirmAction;
    confirmAction = null;
    if (modals.confirm.returnValue === 'ok') action?.();
    else if (!state.city) showMissions();
  });

  function chooseMission(level) {
    const { city } = state;
    if (city?.levelId === level.id) {
      modals.missions.close();
      return;
    }
    const start = () => {
      modals.missions.close();
      game.openMission(level);
      openGoals();
    };
    if (city && city.buildings.length > 0) ask('Deine jetzige Stadt geht dabei verloren. Neue Mission starten?', start);
    else start();
  }

  function showMissions() {
    $('mission-list').replaceChildren(...LEVELS.map((level, i) => {
      const open = isUnlocked(state, i);
      const best = state.completed[level.id];
      const status = state.city?.levelId === level.id ? 'Läuft – antippen zum Weiterspielen'
        : best !== undefined ? `Geschafft in ${best} Monaten`
          : open ? 'Offen' : 'Erst die vorige Mission abschließen';
      const button = create('button', 'mission');
      button.type = 'button';
      button.disabled = !open && state.city?.levelId !== level.id;
      button.append(create('strong', '', `${i + 1}. ${level.name}`), create('span', '', status));
      button.addEventListener('click', () => chooseMission(level));
      const li = create('li');
      li.append(button);
      return li;
    }));
    if (!modals.missions.open) modals.missions.showModal();
  }
  // Ohne offene Stadt muss eine Mission gewählt werden.
  modals.missions.addEventListener('close', () => { if (!state.city) showMissions(); });

  function openGoals() {
    renderGoals();
    modals.goals.showModal();
  }

  function showVictory() {
    setText($('victory-text'), `„${game.level.name}“ in ${state.city.month} Monaten geschafft.`);
    modals.goals.close();
    modals.victory.returnValue = '';
    if (!modals.victory.open) modals.victory.showModal();
  }
  modals.victory.addEventListener('close', () => {
    if (modals.victory.returnValue === 'missions') showMissions();
  });

  $('goals-button').addEventListener('click', () => { if (state.city) openGoals(); });
  $('restart-button').addEventListener('click', () => {
    modals.goals.close();
    ask('Die Stadt dieser Mission wird gelöscht. Neu anfangen?', () => game.openMission(game.level));
  });
  $('missions-button').addEventListener('click', () => {
    modals.goals.close();
    showMissions();
  });
  // Tipp neben ein Fenster schließt es.
  for (const modal of Object.values(modals)) {
    modal.addEventListener('click', (event) => {
      if (event.target !== modal) return;
      const box = modal.getBoundingClientRect();
      const outside = event.clientX < box.left || event.clientX > box.right
        || event.clientY < box.top || event.clientY > box.bottom;
      if (outside && (modal !== modals.missions || state.city)) modal.close();
    });
  }

  // --- Knöpfe -----------------------------------------------------------------------

  for (const el of tools) el.addEventListener('click', () => chooseTool(el.dataset.tool));
  for (const el of document.querySelectorAll('[data-speed]')) {
    el.addEventListener('click', () => {
      state.speed = Number(el.dataset.speed);
      game.persist();
      renderTools();
    });
  }
  $('info-close').addEventListener('click', closePanel);
  $('info-cancel').addEventListener('click', closePanel);
  $('info-confirm').addEventListener('click', confirmPending);
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !blocked() && !$('info').hidden) closePanel();
  });

  renderTools();
  return {
    toast, refresh, progress, overlay, blocked, showMissions, showVictory,
    reset() {
      chooseTool('look');
      $('toast').hidden = true;
    },
  };
}
