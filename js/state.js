// Colonia Aurelia – Spielzustand und Speicherstand.
// Kein DOM. Ohne Offline-Fortschritt: die Stadt ruht, solange das Spiel zu ist.
//
// state = { version, lastSavedAt, speed, completed: {levelId: beste Monate}, city }
// city  = null (keine Mission offen) oder
//   { levelId, money, month, monthProgress (0..1), won, nextId,
//     map: { size, terrain },            // terrain: size² Zeichen, siehe TERRAIN
//     stock: { grain, clay, pottery },
//     buildings: [{ id, type, x, y, level, residents, progress }] }
//   x, y = linke obere Ecke. level/residents gelten für Häuser. progress:
//   bei Betrieben Fortschritt 0..1, bei Häusern Monate mit Mangel. Pflegt die Engine.

import { TERRAIN, MAP, ECONOMY, TIME, BUILDINGS, HOUSE_LEVELS, GOODS } from './config.js';

export const SAVE_VERSION = 1;
export const STORAGE_KEY = 'colonia-aurelia-save';
export const BACKUP_KEY = 'colonia-aurelia-backup';

/** MIGRATIONS[n] hebt Version n auf n+1. Version 1 ist die erste. */
const MIGRATIONS = {};

/** Höhere Gebäude-IDs gelten als beschädigt. */
const MAX_ID = 1e9;

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const has = (obj, key) => typeof key === 'string' && Object.hasOwn(obj, key);
function num(v, fallback, min = 0, max = ECONOMY.maxValue) {
  if (typeof v !== 'number' || !Number.isFinite(v)) return fallback;
  return Math.min(max, Math.max(min, v));
}
const int = (v, fallback, min, max) => Math.floor(num(v, fallback, min, max));

export function createDefaultState(now = Date.now()) {
  return { version: SAVE_VERSION, lastSavedAt: now, speed: 1, completed: {}, city: null };
}

// ---------------------------------------------------------------------------
// Karte

const inside = (size, x, y) =>
  Number.isInteger(x) && Number.isInteger(y) && x >= 0 && y >= 0 && x < size && y < size;

/** Gelände-Definition von Feld x,y oder null außerhalb der Karte. */
export const terrainAt = (city, x, y) =>
  (inside(city.map.size, x, y) ? TERRAIN[city.map.terrain[y * city.map.size + x]] : null);

function setTerrain(city, x, y, char) {
  const i = y * city.map.size + x;
  city.map.terrain = city.map.terrain.slice(0, i) + char + city.map.terrain.slice(i + 1);
}

/** Beliebiger Text wird zu genau size² gültigen Zeichen (Rest: Wiese). */
function cleanTerrain(raw, size) {
  const text = typeof raw === 'string' ? raw : '';
  let out = '';
  for (let i = 0; i < size * size; i++) out += has(TERRAIN, text[i]) ? text[i] : '.';
  return out;
}

const covers = (b, x, y) => {
  const { size } = BUILDINGS[b.type];
  return x >= b.x && y >= b.y && x < b.x + size && y < b.y + size;
};

export const buildingAt = (city, x, y) => city.buildings.find((b) => covers(b, x, y)) ?? null;

/**
 * Kann `type` mit linker oberer Ecke x,y gebaut werden? null = ja, sonst
 * 'unknown' | 'outside' | 'occupied' | 'terrain' | 'water' (nicht am Wasser) | 'money'.
 */
export function buildProblem(city, type, x, y) {
  if (!has(BUILDINGS, type)) return 'unknown';
  const def = BUILDINGS[type];
  const { size } = city.map;
  if (!inside(size, x, y) || !inside(size, x + def.size - 1, y + def.size - 1)) return 'outside';
  let adjacent = !def.nextTo;
  for (let dy = 0; dy < def.size; dy++) {
    for (let dx = 0; dx < def.size; dx++) {
      const cx = x + dx;
      const cy = y + dy;
      if (buildingAt(city, cx, cy)) return 'occupied';
      if (!def.on.includes(terrainAt(city, cx, cy).id)) return 'terrain';
      adjacent ||= [[1, 0], [-1, 0], [0, 1], [0, -1]]
        .some(([ox, oy]) => terrainAt(city, cx + ox, cy + oy)?.id === def.nextTo);
    }
  }
  if (!adjacent) return 'water';
  return city.money < def.cost ? 'money' : null;
}

/** Baut und bezahlt. Rückgabe: das neue Gebäude oder null (Grund: buildProblem). */
export function placeBuilding(city, type, x, y) {
  if (buildProblem(city, type, x, y)) return null;
  city.money -= BUILDINGS[type].cost;
  const building = { id: city.nextId++, type, x, y, level: 0, residents: 0, progress: 0 };
  city.buildings.push(building);
  return building;
}

export const refundValue = (type) => Math.floor(BUILDINGS[type].cost * ECONOMY.refundRatio);

/** Reißt das Gebäude auf x,y ab, oder rodet Wald (kostet Geld). */
export function demolish(city, x, y) {
  const building = buildingAt(city, x, y);
  if (building) {
    city.buildings.splice(city.buildings.indexOf(building), 1);
    city.money = Math.min(ECONOMY.maxValue, city.money + refundValue(building.type));
    return true;
  }
  const cost = terrainAt(city, x, y)?.clearCost;
  if (cost === undefined || city.money < cost) return false;
  city.money -= cost;
  setTerrain(city, x, y, '.');
  return true;
}

// ---------------------------------------------------------------------------
// Missionen

/** level: { id, size, terrain, money? } aus levels.js. Ersetzt die offene Stadt. */
export function startLevel(state, level) {
  const size = int(level?.size, MAP.defaultSize, MAP.minSize, MAP.maxSize);
  state.city = {
    levelId: String(level?.id ?? 'frei'),
    money: num(level?.money, ECONOMY.startMoney),
    month: 0,
    monthProgress: 0,
    won: false,
    nextId: 1,
    map: { size, terrain: cleanTerrain(level?.terrain, size) },
    stock: Object.fromEntries(Object.keys(GOODS).map((k) => [k, 0])),
    buildings: [],
  };
  return state.city;
}

/** Merkt den Sieg und die beste Monatszahl. Die Stadt bleibt zum Weiterbauen. */
export function recordVictory(state) {
  const { city } = state;
  if (!city || city.won) return false;
  city.won = true;
  const best = has(state.completed, city.levelId) ? state.completed[city.levelId] : Infinity;
  state.completed[city.levelId] = Math.min(best, city.month);
  return true;
}

// ---------------------------------------------------------------------------
// Prüfen beim Laden

function sanitizeBuildings(raw, size) {
  const list = [];
  if (!Array.isArray(raw)) return list;
  const taken = new Set();
  const ids = new Set();
  let free = 1;
  for (const b of raw) {
    if (!isObject(b) || !has(BUILDINGS, b.type)) continue;
    const { size: s } = BUILDINGS[b.type];
    if (!inside(size, b.x, b.y) || !inside(size, b.x + s - 1, b.y + s - 1)) continue;
    const cells = [];
    for (let dy = 0; dy < s; dy++) for (let dx = 0; dx < s; dx++) cells.push((b.y + dy) * size + b.x + dx);
    if (cells.some((c) => taken.has(c))) continue;
    cells.forEach((c) => taken.add(c));
    let { id } = b;
    if (!Number.isInteger(id) || id < 1 || id > MAX_ID || ids.has(id)) {
      while (ids.has(free)) free++;
      id = free;
    }
    ids.add(id);
    const level = b.type === 'house' ? int(b.level, 0, 0, HOUSE_LEVELS.length - 1) : 0;
    list.push({
      id, type: b.type, x: b.x, y: b.y, level,
      residents: b.type === 'house' ? int(b.residents, 0, 0, HOUSE_LEVELS[level].capacity) : 0,
      progress: num(b.progress, 0),
    });
  }
  return list;
}

function sanitizeCity(raw) {
  if (!isObject(raw) || !isObject(raw.map) || typeof raw.levelId !== 'string') return null;
  const size = int(raw.map.size, MAP.defaultSize, MAP.minSize, MAP.maxSize);
  const buildings = sanitizeBuildings(raw.buildings, size);
  const stock = isObject(raw.stock) ? raw.stock : {};
  return {
    levelId: raw.levelId,
    money: num(raw.money, 0, -ECONOMY.maxValue),   // Schulden durch Unterhalt erlaubt
    month: int(raw.month, 0, 0),
    monthProgress: num(raw.monthProgress, 0, 0, 1),
    won: raw.won === true,
    nextId: buildings.reduce((max, b) => Math.max(max, b.id + 1),
      Number.isInteger(raw.nextId) && raw.nextId >= 1 && raw.nextId <= MAX_ID ? raw.nextId : 1),
    map: { size, terrain: cleanTerrain(raw.map.terrain, size) },
    stock: Object.fromEntries(Object.keys(GOODS).map((k) => [k, num(stock[k], 0)])),
    buildings,
  };
}

/** Baut aus beliebigen Daten einen gültigen Zustand. Wirft nie. */
export function sanitizeState(raw, now = Date.now()) {
  const state = createDefaultState(now);
  if (!isObject(raw)) return state;
  state.lastSavedAt = num(raw.lastSavedAt, now, 0, Number.MAX_SAFE_INTEGER);
  state.speed = TIME.speeds.includes(raw.speed) ? raw.speed : 1;
  if (isObject(raw.completed)) {
    state.completed = Object.fromEntries(Object.entries(raw.completed)
      .filter(([, m]) => Number.isFinite(m) && m >= 0));
  }
  state.city = sanitizeCity(raw.city);
  return state;
}

// ---------------------------------------------------------------------------
// Persistenz

/** Schon der Zugriff auf localStorage kann werfen (privater Modus). */
function defaultStorage() {
  try { return globalThis.localStorage ?? null; } catch { return null; }
}

function backup(storage, text) {
  try { storage.setItem(BACKUP_KEY, text); } catch { /* Speicher voll */ }
}

/**
 * Lädt den Spielstand. Wirft nie.
 * status: 'new' | 'loaded' | 'corrupt' | 'newer' | 'unavailable'
 * Bei 'corrupt' und 'newer' liegt der Originaltext unter BACKUP_KEY.
 */
export function loadState(storage = defaultStorage(), now = Date.now()) {
  const fresh = (status) => ({ state: createDefaultState(now), status });
  if (!storage) return fresh('unavailable');
  let text;
  try { text = storage.getItem(STORAGE_KEY); } catch { return fresh('unavailable'); }
  if (text === null || text === undefined) return fresh('new');
  try {
    let raw = JSON.parse(text);
    if (!isObject(raw) || !Number.isInteger(raw.version) || raw.version < 1) throw new Error('Format');
    let status = 'loaded';
    if (raw.version > SAVE_VERSION) {
      backup(storage, text);
      status = 'newer';
    }
    while (raw.version < SAVE_VERSION) {
      raw = { ...MIGRATIONS[raw.version](raw), version: raw.version + 1 };
    }
    const state = sanitizeState(raw, now);
    // Eine vorhandene, aber unlesbare Stadt nicht stillschweigend verlieren.
    if (raw.city != null && !state.city) backup(storage, text);
    return { state, status: raw.city != null && !state.city ? 'corrupt' : status };
  } catch {
    backup(storage, text);
    return fresh('corrupt');
  }
}

/** Speichert und setzt lastSavedAt. false, wenn das nicht ging. */
export function saveState(state, storage = defaultStorage(), now = Date.now()) {
  state.lastSavedAt = now;
  if (!storage) return false;
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

export function clearSave(storage = defaultStorage()) {
  try { storage?.removeItem(STORAGE_KEY); } catch { /* nichts zu tun */ }
}
