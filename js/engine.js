// Colonia Aurelia – Simulation. Rein rechnend, kein DOM.
//
// Nutzung
//   const reports = advance(state, dt)   je Frame, dt in Sekunden; beachtet state.speed
//   const info = analyze(city)           nach jedem Umbau und jedem Bericht neu abrufen
//   houseStatus(info, house)             { next, missing } für die Anzeige
//   coverageRect(type, x, y)             Wirkungsbereich, z. B. beim Platzieren
//   createIndex(city)                    Feld -> Gebäude, statt buildingAt() je Feld
//
// Regeln
// - Gerechnet wird am Monatsende: Verbrauch, Steuern und Unterhalt, Häuser,
//   dann Produktion. analyze() zeigt genau das, was der nächste Monat verwendet.
// - Anschluss = eine Straße grenzt an eine Kante des Gebäudes. Zusammenhängende
//   Straßen bilden ein Netz; Dienste mit Straßenpflicht erreichen nur Häuser am
//   selben Netz. Betriebe brauchen ein bewohntes Haus am selben Netz.
// - Umkreis: Felder in jede Richtung ab dem Rand des Gebäudes (Quadrat).
// - Arbeiter und Lager gelten für die ganze Stadt.
// - Das Gelände spielt hier keine Rolle; es wird nur beim Bauen geprüft.

import { ECONOMY, TIME, BUILDINGS, HOUSE_LEVELS, GOODS, PRODUCTION, RULES } from './config.js';

/** Längste angerechnete Pause je Aufruf in Sekunden (Tab-Wechsel, Ruckler). */
export const MAX_FRAME_DT = 1;

const EPS = 1e-9;
const SIDES = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const TOP_LEVEL = HOUSE_LEVELS.length - 1;

const isKnown = (b) => Object.hasOwn(BUILDINGS, b?.type ?? '');
const finite = (v, fallback = 0) => (Number.isFinite(v) ? v : fallback);
const clamp = (v, min, max) => Math.min(max, Math.max(min, v));
const clampMoney = (v) => clamp(finite(v), -ECONOMY.maxValue, ECONOMY.maxValue);

// ---------------------------------------------------------------------------
// Karte auswerten

/** Array mit size² Einträgen: Gebäude auf dem Feld (Index y × size + x) oder null. */
export function createIndex(city) {
  const { size } = city.map;
  const index = new Array(size * size).fill(null);
  for (const b of city.buildings) {
    if (!isKnown(b)) continue;
    const span = BUILDINGS[b.type].size;
    for (let y = Math.max(0, b.y); y < Math.min(size, b.y + span); y++) {
      for (let x = Math.max(0, b.x); x < Math.min(size, b.x + span); x++) index[y * size + x] = b;
    }
  }
  return index;
}

/** Nummeriert zusammenhängende Straßen: Feld -> Netznummer, 0 = keine Straße. */
function findNetworks(index, size) {
  const networks = new Uint16Array(size * size);
  let count = 0;
  for (let start = 0; start < index.length; start++) {
    if (index[start]?.type !== 'road' || networks[start]) continue;
    networks[start] = ++count;
    const queue = [start];
    while (queue.length) {
      const cell = queue.pop();
      const x = cell % size;
      const y = Math.floor(cell / size);
      for (const [dx, dy] of SIDES) {
        if (x + dx < 0 || y + dy < 0 || x + dx >= size || y + dy >= size) continue;
        const next = (y + dy) * size + x + dx;
        if (index[next]?.type !== 'road' || networks[next]) continue;
        networks[next] = count;
        queue.push(next);
      }
    }
  }
  return networks;
}

/** Netze, die an eine Kante des Gebäudes grenzen. */
function networksAt(b, networks, size) {
  const span = BUILDINGS[b.type].size;
  const found = new Set();
  const look = (x, y) => {
    if (x >= 0 && y >= 0 && x < size && y < size && networks[y * size + x]) found.add(networks[y * size + x]);
  };
  for (let i = 0; i < span; i++) {
    look(b.x + i, b.y - 1);
    look(b.x + i, b.y + span);
    look(b.x - 1, b.y + i);
    look(b.x + span, b.y + i);
  }
  return found;
}

/** Wirkungsbereich eines Dienstes als Feldgrenzen (inklusive), oder null ohne Umkreis. */
export function coverageRect(type, x, y) {
  const def = Object.hasOwn(BUILDINGS, type) ? BUILDINGS[type] : null;
  if (!def?.radius) return null;
  return {
    x0: x - def.radius, y0: y - def.radius,
    x1: x + def.size - 1 + def.radius, y1: y + def.size - 1 + def.radius,
  };
}

const overlaps = (rect, b) => {
  const last = BUILDINGS[b.type].size - 1;
  return b.x <= rect.x1 && b.x + last >= rect.x0 && b.y <= rect.y1 && b.y + last >= rect.y0;
};

const sharesNetwork = (a, b) => {
  for (const n of a) if (b.has(n)) return true;
  return false;
};

/** Was ein Haus verlangt: alles für die nächste Stufe (auf der höchsten: für diese). */
const wantsOf = (house) => HOUSE_LEVELS[Math.min(TOP_LEVEL, house.level + 1)].needs;

const residentsOf = (house) => Math.max(0, Math.floor(finite(house.residents)));

/**
 * Wertet die Stadt aus, ohne sie zu ändern.
 * {
 *   population, workforce, jobs, employed,
 *   houses: [Anzahl je Stufe],
 *   grainCapacity,
 *   consumption: { grain, pottery },   // im nächsten Monat
 *   taxes, upkeep,                     // im nächsten Monat
 *   buildings: Map id -> { connected, staff, efficiency, active, problem, supplies, taxed }
 * }
 * problem: null | 'road' (kein Straßenanschluss) | 'residents' (kein bewohntes Haus am
 *   Straßennetz) | 'workers' (zu wenig Arbeiter) | 'input' (Material fehlt) | 'full' (Lager voll
 *   bzw. kein besetzter Speicher). supplies: Set der Versorgungen, nur bei Häusern.
 */
export function analyze(city) {
  const { size } = city.map;
  const networks = findNetworks(createIndex(city), size);
  const list = city.buildings.filter((b) => isKnown(b) && b.type !== 'road');
  const houses = list.filter((b) => b.type === 'house');
  const info = new Map();
  const reach = new Map();
  const inhabited = new Set();
  const perLevel = HOUSE_LEVELS.map(() => 0);
  let population = 0;

  for (const b of list) {
    const near = networksAt(b, networks, size);
    const connected = !BUILDINGS[b.type].road || near.size > 0;
    reach.set(b.id, near);
    info.set(b.id, {
      connected, staff: 0, efficiency: 0, active: false,
      problem: connected ? null : 'road', supplies: new Set(), taxed: false,
    });
    if (b.type !== 'house') continue;
    perLevel[b.level] += 1;
    population += residentsOf(b);
    if (residentsOf(b) > 0) for (const n of near) inhabited.add(n);
  }

  // Arbeiter nach Rangfolge verteilen, innerhalb eines Typs in Baureihenfolge.
  const workforce = Math.floor(population * RULES.workforceShare);
  const rank = (b) => (RULES.workPriority.includes(b.type)
    ? RULES.workPriority.indexOf(b.type) : RULES.workPriority.length);
  let free = workforce;
  let jobs = 0;
  for (const b of list.filter((v) => v.type !== 'house').sort((a, c) => rank(a) - rank(c))) {
    const { workers } = BUILDINGS[b.type];
    const entry = info.get(b.id);
    jobs += workers;
    if (!entry.connected) continue;
    if (workers > 0 && !sharesNetwork(reach.get(b.id), inhabited)) {
      entry.problem = 'residents';
      continue;
    }
    entry.staff = Math.min(free, workers);
    free -= entry.staff;
    entry.efficiency = workers > 0 ? entry.staff / workers : 1;
    // Betriebe laufen auch schwach besetzt, nur langsamer.
    entry.active = Object.hasOwn(PRODUCTION, b.type)
      ? entry.staff > 0 : entry.efficiency >= RULES.minStaff;
    if (!entry.active) entry.problem = 'workers';
  }

  const grainCapacity = RULES.granaryCapacity
    * list.filter((b) => b.type === 'granary' && info.get(b.id).active).length;
  for (const b of list) {
    const entry = info.get(b.id);
    const recipe = PRODUCTION[b.type];
    if (!recipe || !entry.active) continue;
    if (stockOf(city, recipe.output) >= capacityOf(recipe.output, grainCapacity)) entry.problem = 'full';
    else if (recipe.input && stockOf(city, recipe.input) < recipe.inputAmount) entry.problem = 'input';
  }

  // Umkreis-Dienste. Der Markt bringt Nahrung und Waren; ob genug da ist, folgt danach.
  const markets = new Set();
  for (const b of list) {
    const { service, road } = BUILDINGS[b.type];
    if (!service || !info.get(b.id).active) continue;
    const rect = coverageRect(b.type, b.x, b.y);
    for (const house of houses) {
      if (!overlaps(rect, house)) continue;
      if (road && !sharesNetwork(reach.get(b.id), reach.get(house.id))) continue;
      const entry = info.get(house.id);
      if (service === 'tax') entry.taxed = true;
      else if (service === 'food') markets.add(house.id);
      else entry.supplies.add(service);
    }
  }

  // Vorräte reichen in Baureihenfolge der Häuser, damit nicht alle gleichzeitig hungern.
  const consumption = { grain: 0, pottery: 0 };
  const hand = (house, need, good, perResident) => {
    if (!markets.has(house.id) || !wantsOf(house).includes(need)) return;
    const amount = residentsOf(house) * perResident;
    const left = stockOf(city, good) - consumption[good];
    if (left <= 0 || amount > left + EPS) return;
    consumption[good] += amount;
    info.get(house.id).supplies.add(need);
  };
  let taxes = 0;
  for (const house of houses) {
    hand(house, 'food', 'grain', RULES.grainPerResident);
    hand(house, 'goods', 'pottery', RULES.potteryPerResident);
    if (info.get(house.id).taxed) taxes += residentsOf(house) * HOUSE_LEVELS[house.level].tax;
  }

  return {
    population, workforce, jobs, employed: workforce - free,
    houses: perLevel, grainCapacity, consumption,
    taxes: Math.round(taxes),
    upkeep: city.buildings.reduce((sum, b) => sum + (isKnown(b) ? BUILDINGS[b.type].upkeep : 0), 0),
    buildings: info,
  };
}

const stockOf = (city, good) => Math.max(0, finite(city.stock[good]));
const capacityOf = (good, grainCapacity) => (good === 'grain' ? grainCapacity : RULES.goodsCapacity);

/**
 * Nächste Stufe eines Hauses und was dafür fehlt: { next, missing }.
 * next = Index in HOUSE_LEVELS oder null auf der höchsten Stufe (missing nennt
 * dann, was zum Halten fehlt). missing kann außer Versorgungen 'road' und
 * 'residents' (Haus noch nicht voll) enthalten.
 */
export function houseStatus(info, house) {
  const entry = info.buildings.get(house.id);
  const next = house.level < TOP_LEVEL ? house.level + 1 : null;
  if (!entry) return { next, missing: [] };
  const missing = wantsOf(house).filter((need) => !entry.supplies.has(need));
  if (!entry.connected) missing.unshift('road');
  if (next !== null && residentsOf(house) < HOUSE_LEVELS[house.level].capacity) missing.push('residents');
  return { next, missing };
}

// ---------------------------------------------------------------------------
// Monatsschritt

/** house.progress zählt bei Häusern die Monate mit Mangel. */
function updateHouse(house, entry, report) {
  const has = (need) => entry.supplies.has(need);
  const { needs, capacity } = HOUSE_LEVELS[house.level];
  const residents = residentsOf(house);
  const content = entry.connected && needs.every(has);
  const lacking = house.level > 0 && !content;
  house.progress = lacking ? Math.max(0, finite(house.progress)) + 1 : 0;

  if (house.progress > RULES.graceMonths) {
    house.level -= 1;
    house.progress = 0;
    report.downgraded.push(house.id);
  } else if (content && house.level < TOP_LEVEL && residents >= capacity && wantsOf(house).every(has)) {
    house.level += 1;
    report.upgraded.push(house.id);
  }

  const moved = entry.connected ? residents + RULES.settlersPerMonth : residents - RULES.leaversPerMonth;
  house.residents = clamp(moved, 0, HOUSE_LEVELS[house.level].capacity);
}

function produce(city, b, entry, grainCapacity, report) {
  const recipe = PRODUCTION[b.type];
  if (!entry.active) return;
  const progress = clamp(finite(b.progress), 0, 1) + entry.efficiency / recipe.months;
  b.progress = Math.min(1, progress);
  if (progress < 1 - EPS) return;

  const room = capacityOf(recipe.output, grainCapacity) - stockOf(city, recipe.output);
  if (room <= 0) return;                       // wartet fertig auf Lagerplatz
  if (recipe.input) {
    if (stockOf(city, recipe.input) < recipe.inputAmount) return;
    city.stock[recipe.input] = stockOf(city, recipe.input) - recipe.inputAmount;
  }
  const amount = Math.min(room, recipe.amount);
  city.stock[recipe.output] = stockOf(city, recipe.output) + amount;
  report.produced[recipe.output] += amount;
  b.progress = clamp(progress - 1, 0, 1);
}

/**
 * Rechnet genau einen Monat. Rückgabe:
 * { month, taxes, upkeep, consumed: {grain, pottery}, produced: {Ware: Menge},
 *   upgraded: [id], downgraded: [id] }
 */
export function stepMonth(city) {
  const info = analyze(city);
  const report = {
    month: city.month + 1,
    taxes: info.taxes,
    upkeep: info.upkeep,
    consumed: info.consumption,
    produced: Object.fromEntries(Object.keys(GOODS).map((good) => [good, 0])),
    upgraded: [],
    downgraded: [],
  };
  for (const [good, amount] of Object.entries(info.consumption)) {
    city.stock[good] = Math.max(0, stockOf(city, good) - amount);
  }
  city.money = clampMoney(finite(city.money) + info.taxes - info.upkeep);
  for (const b of city.buildings) {
    if (b.type === 'house') updateHouse(b, info.buildings.get(b.id), report);
    else if (Object.hasOwn(PRODUCTION, b.type)) {
      produce(city, b, info.buildings.get(b.id), info.grainCapacity, report);
    }
  }
  city.month += 1;
  return report;
}

/**
 * Lässt die Zeit laufen: dt Sekunden × state.speed. Ohne offene Stadt oder bei
 * Pause geschieht nichts. Rückgabe: Berichte der abgeschlossenen Monate.
 */
export function advance(state, dt) {
  const { city } = state;
  const reports = [];
  const speed = Math.max(0, finite(state.speed));
  if (!city || speed === 0 || !(dt > 0)) return reports;
  city.monthProgress = Math.max(0, finite(city.monthProgress))
    + Math.min(MAX_FRAME_DT, dt) * Math.min(speed, Math.max(...TIME.speeds)) / TIME.secondsPerMonth;
  while (city.monthProgress >= 1 - EPS) {
    city.monthProgress = Math.max(0, city.monthProgress - 1);
    reports.push(stepMonth(city));
  }
  return reports;
}
