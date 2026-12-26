// Colonia Aurelia – isometrische Karte auf <canvas>. Kein Spielzustand wird
// verändert. Grafiken (sprites.js) werden je Zoomstufe einmal gezeichnet und
// dann nur noch kopiert, damit es auf dem Handy flüssig bleibt.
//
// Nutzung
//   const view = createRenderer(canvas)
//   view.resize()                     nach Größenänderung der Zeichenfläche
//   view.setCity(city)                beim Öffnen einer Mission: Kamera setzen
//   view.tick(dt)                     je Frame, dt in Spielsekunden (0 = Pause);
//                                     true = Figuren haben sich bewegt, neu zeichnen
//   view.draw(city, { info, selected, ghost, coverage })
//       info      analyze(city): Warnzeichen und Figuren
//       selected  Gebäude {type, x, y} mit Rahmen
//       ghost     {type, x, y, ok}: Vorschau beim Bauen (ok=false: rot)
//       coverage  coverageRect(...): eingefärbter Wirkungsbereich
//   view.cellAt(clientX, clientY)     Bodenfeld {x, y} oder null
//   view.pick(clientX, clientY)       wie cellAt, trifft aber auch Dächer und Wände
//   view.panBy(dx, dy)                Verschieben in CSS-Pixeln
//   view.zoomAt(factor, clientX, clientY)
//   view.centerOn(x, y)
//   view.cellSize                     Maß für die Tippgenauigkeit in CSS-Pixeln
//   paintIcon(canvas, type)           Gebäude, 'demolish' oder 'look' als Knopf-Bild
// Nach panBy/zoomAt/centerOn/resize selbst draw() aufrufen.

import { BUILDINGS, TERRAIN } from './config.js';
import { createIndex } from './engine.js';
import { createWalkers } from './walkers.js';
import * as art from './sprites.js';

export const MIN_TILE = 30;          // Kachelbreite in CSS-Pixeln
export const MAX_TILE = 150;
export const START_TILE = 88;        // 88×44 px: sicheres Tippziel
const SIZE_PER_TILE = 0.5;           // cellSize = Kachelhöhe
const TOP = 100;                     // Platz über der Kachel (Einheiten)
const PAD = 14;
const FLOOR_TOP = 6;                 // Boden und Straßen ragen kaum nach oben
const MARGIN = 160;                  // Rand der Bodenebene zum Verschieben, CSS-Pixel
const TAU = Math.PI * 2;
const LIVELY = new Set(['pottery', 'temple', 'forum', 'well']);

/** Höhe über dem Boden in Feldern, für pick(). */
const HEIGHT = {
  road: 0, house: [0.4, 0.55, 0.75, 1.1, 0.85], well: 0.8, farm: 0.4, granary: 1.2,
  market: 0.45, temple: 1.4, claypit: 0.1, pottery: 0.6, forum: 0.7, garden: 0.2,
};

// --- Warnzeichen -------------------------------------------------------------

const BADGE_COLOR = { full: '#c28a2c', input: '#c28a2c', water: '#2f7fa8' };

function badge(c, kind) {
  const dot = (x, y, r, fill) => { c.beginPath(); c.arc(x, y, r, 0, TAU); c.fillStyle = fill; c.fill(); };
  const stroke = (pts) => {
    c.beginPath();
    c.moveTo(pts[0], pts[1]);
    for (let i = 2; i < pts.length; i += 2) c.lineTo(pts[i], pts[i + 1]);
    c.stroke();
  };
  dot(0, 0, 13, BADGE_COLOR[kind] ?? '#b23a2a');
  c.strokeStyle = '#fff';
  c.lineWidth = 2;
  c.beginPath();
  c.arc(0, 0, 13, 0, TAU);
  c.stroke();
  c.lineWidth = 3;
  c.lineCap = 'round';
  if (kind === 'road') { stroke([-5, -5, 5, 5]); stroke([5, -5, -5, 5]); }
  else if (kind === 'residents' || kind === 'workers') { dot(0, -4, 3.6, '#fff'); stroke([-5, 7, 0, 2, 5, 7]); }
  else if (kind === 'input') { stroke([-4, -4, 0, -7, 5, -3, 0, 1]); dot(0, 6, 2, '#fff'); }
  else if (kind === 'full') stroke([-6, -4, 6, -4, 6, 6, -6, 6, -6, -4]);
  else { dot(0, 2, 5, '#fff'); stroke([0, -7, 0, -2]); }
}

/** Welches Zeichen ein Gebäude trägt, oder null. */
function badgeFor(b, entry) {
  if (!entry) return null;
  if (entry.problem) return entry.problem;
  return b.type === 'house' && b.progress > 0 ? 'water' : null;
}

// --- Knopf-Bilder ------------------------------------------------------------

export function paintIcon(canvas, type, size = 40) {
  const ratio = Math.min(3, globalThis.devicePixelRatio || 1);
  canvas.width = canvas.height = Math.round(size * ratio);
  canvas.style.width = canvas.style.height = `${size}px`;
  const c = canvas.getContext('2d');
  if (type === 'demolish' || type === 'look') {
    c.scale(canvas.width / 100, canvas.width / 100);
    c.lineCap = 'round';
    if (type === 'demolish') {
      c.strokeStyle = '#a8713f';
      c.lineWidth = 12;
      c.beginPath(); c.moveTo(22, 82); c.lineTo(60, 40); c.stroke();
      c.fillStyle = '#c9c3b6';
      c.beginPath();
      for (const [x, y] of [[44, 20], [66, 10], [92, 36], [82, 56], [68, 42], [62, 46]]) c.lineTo(x, y);
      c.fill();
    } else {
      c.strokeStyle = '#f2e6cc';
      c.lineWidth = 9;
      c.beginPath(); c.arc(42, 42, 27, 0, TAU); c.stroke();
      c.lineWidth = 13;
      c.beginPath(); c.moveTo(63, 63); c.lineTo(86, 86); c.stroke();
    }
    return;
  }
  const span = BUILDINGS[type]?.size ?? 1;
  const height = span * 50 + (span > 1 ? 55 : 35);
  const k = canvas.width / Math.max(span * 100, height);
  c.scale(k, k);
  c.translate(canvas.width / k / 2, (canvas.height / k - height) / 2 + (height - span * 50));
  art.building(c, type, { level: 2, links: 10 });
}

// --- Karte -------------------------------------------------------------------

export function createRenderer(canvas) {
  const c = canvas.getContext('2d');
  const crowd = createWalkers();
  const cam = { x: 0, y: 0, tile: START_TILE };   // x,y: Kartenpunkt in der Bildmitte
  const cache = new Map();
  let cacheScale = 0;
  let mapSize = 1;
  let width = 1;
  let height = 1;
  let ratio = 1;
  let shown = null;                                // zuletzt gezeichnete Stadt
  let clock = 0;
  let time = 0;                                   // läuft mit den Figuren: Rauch, Feuer, Fahnen
  // Boden und Straßen ändern sich selten: als eine fertige Ebene zwischenspeichern.
  const floor = document.createElement('canvas');
  let floorKey = '';
  let floorOrigin = [0, 0];                        // Kartenecke beim Zeichnen der Ebene

  function clampCamera() {
    cam.tile = Math.min(MAX_TILE, Math.max(MIN_TILE, cam.tile));
    cam.x = Math.min(mapSize, Math.max(0, cam.x));
    cam.y = Math.min(mapSize, Math.max(0, cam.y));
  }

  function resize() {
    ratio = Math.min(3, globalThis.devicePixelRatio || 1);
    width = canvas.clientWidth || 1;
    height = canvas.clientHeight || 1;
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
  }

  /** Bildschirmpunkt (CSS-Pixel) der Kartenecke 0,0. */
  const originX = () => width / 2 - (cam.x - cam.y) * cam.tile / 2;
  const originY = () => height / 2 - (cam.x + cam.y) * cam.tile / 4;
  const screen = (x, y) => [originX() + (x - y) * cam.tile / 2, originY() + (x + y) * cam.tile / 4];

  function toMap(px, py) {
    const a = (px - originX()) / (cam.tile / 2);
    const b = (py - originY()) / (cam.tile / 4);
    return [(a + b) / 2, (b - a) / 2];
  }
  function local(clientX, clientY) {
    const box = canvas.getBoundingClientRect();
    return [clientX - box.left, clientY - box.top];
  }
  const inside = (x, y) => x >= 0 && y >= 0 && x < mapSize && y < mapSize;

  function setCity(city) {
    mapSize = city.map.size;
    cam.tile = START_TILE;
    const list = city.buildings;
    const mean = (key) => (list.length ? list.reduce((s, b) => s + b[key] + 0.5, 0) / list.length : mapSize / 2);
    cam.x = mean('x');
    cam.y = mean('y');
    crowd.clear();
    shown = null;
    floorKey = '';
    resize();
    clampCamera();
  }

  /** Bild einer Grafik in der aktuellen Zoomstufe, aus dem Zwischenspeicher. */
  function sprite(key, span, paint, soft = false, top = TOP) {
    let image = cache.get(key);
    if (!image) {
      const w = span * 100 + PAD * 2;
      const h = span * 50 + top + PAD;
      const blank = () => {
        const el = document.createElement('canvas');
        el.width = Math.ceil(w * cacheScale);
        el.height = Math.ceil(h * cacheScale);
        return el;
      };
      image = blank();
      const g = image.getContext('2d');
      g.scale(image.width / w, image.height / h);
      g.translate(w / 2, top);
      paint(g);
      if (soft) {
        // Weicher Schlagschatten nach rechts unten; wird nur einmal berechnet.
        const flat = image;
        image = blank();
        const s = image.getContext('2d');
        s.shadowColor = 'rgba(35,22,8,.45)';
        s.shadowBlur = 7 * cacheScale;
        s.shadowOffsetX = 6 * cacheScale;
        s.shadowOffsetY = 3 * cacheScale;
        s.drawImage(flat, 0, 0);
      }
      image.top = top;
      cache.set(key, image);
    }
    return image;
  }

  /** Kopiert eine Grafik so, dass ihre Ecke u=0,v=0 auf Feld x,y liegt. */
  function stamp(image, x, y, span, grow = 0, to = c) {
    const k = cam.tile / 100 * ratio;
    const [px, py] = screen(x, y);
    const w = (span * 100 + PAD * 2) * k;
    const h = (span * 50 + image.top + PAD) * k;
    to.drawImage(image, px * ratio - w / 2 - grow, py * ratio - image.top * k - grow / 2, w + grow * 2, h + grow);
  }

  /** Zeichenkoordinaten in Feldeinheiten ab Feld x,y. */
  function place(x, y) {
    const k = cam.tile / 100 * ratio;
    const [px, py] = screen(x, y);
    c.setTransform(k, 0, 0, k, px * ratio, py * ratio);
  }

  function diamond(w, h, fill, stroke, lineWidth = 3) {
    c.beginPath();
    c.moveTo(0, 0);
    c.lineTo(art.sx(w, 0), art.sy(w, 0));
    c.lineTo(art.sx(w, h), art.sy(w, h));
    c.lineTo(art.sx(0, h), art.sy(0, h));
    c.closePath();
    if (fill) { c.fillStyle = fill; c.fill(); }
    if (stroke) { c.strokeStyle = stroke; c.lineWidth = lineWidth; c.stroke(); }
  }

  const look = (b) => {
    if (b.type === 'house') {
      const empty = b.level === 0 && b.residents <= 0;
      const seed = b.id % 2;
      return { key: `h${b.level}${empty ? 'e' : ''}${seed}`, opts: { level: b.level, empty, seed } };
    }
    if (b.type === 'farm') {
      const stage = Math.min(2, Math.floor((b.progress || 0) * 3));
      return { key: `farm${stage}`, opts: { stage } };
    }
    return { key: b.type, opts: {} };
  };

  function draw(city, { info = null, selected = null, ghost = null, coverage = null } = {}) {
    shown = city;
    mapSize = city.map.size;
    crowd.sync(city, info);
    const { size, terrain } = city.map;

    // Neue Grafiken nur, wenn sich der Zoom deutlich ändert.
    // Immer die nächstgrößere Stufe: verkleinern bleibt scharf, vergrößern nicht.
    const wanted = Math.min(4, 2 ** (Math.ceil(Math.log2(cam.tile * ratio / 100) * 2) / 2));
    if (wanted !== cacheScale) {
      cacheScale = wanted;
      cache.clear();
    }

    const index = createIndex(city);
    const half = cam.tile / 2;
    const id = (x, y) => (inside(x, y) ? TERRAIN[terrain[y * size + x]].id : null);
    const isRoad = (x, y) => inside(x, y) && index[y * size + x]?.type === 'road';
    const seen = (x, y, span = 1, margin = 0) => {
      const [px, py] = screen(x, y);
      return px + span * half > -20 - margin && px - span * half < width + 20 + margin
        && py + span * half > -10 - margin && py - TOP / 100 * cam.tile < height + 10 + margin;
    };
    const variantAt = (x, y) => Math.floor(art.noise(x, y) * 4);

    // 1. Boden und Straßen: flach, daher als Ebene mit Rand gezeichnet. Beim
    // Verschieben wird sie nur versetzt und erst neu gemalt, wenn der Rand endet.
    const edge = Math.round(MARGIN * ratio);
    const key = [canvas.width, canvas.height, cam.tile, city.levelId, city.nextId,
      city.buildings.length, terrain].join();
    let shiftX = Math.round((originX() - floorOrigin[0]) * ratio);
    let shiftY = Math.round((originY() - floorOrigin[1]) * ratio);
    if (key !== floorKey || Math.abs(shiftX) > edge || Math.abs(shiftY) > edge) {
      floorKey = key;
      floorOrigin = [originX(), originY()];
      shiftX = 0;
      shiftY = 0;
      const w = canvas.width + edge * 2;
      const h = canvas.height + edge * 2;
      if (floor.width !== w || floor.height !== h) {
        floor.width = w;
        floor.height = h;
      }
      const g2 = floor.getContext('2d');
      g2.setTransform(1, 0, 0, 1, 0, 0);
      g2.fillStyle = '#33402a';
      g2.fillRect(0, 0, w, h);
      g2.translate(edge, edge);
      for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
          if (!seen(x, y, 1, MARGIN)) continue;
          const kind = id(x, y);
          const variant = variantAt(x, y);
          let shore = 0;
          if (kind === 'water') {
            [[0, -1], [1, 0], [0, 1], [-1, 0]].forEach(([dx, dy], i) => {
              const other = id(x + dx, y + dy);
              if (other !== null && other !== 'water') shore |= 1 << i;
            });
          }
          stamp(sprite(`g${kind}${variant}.${shore}`, 1, (g) => art.ground(g, kind, variant, shore), false, FLOOR_TOP),
            x, y, 1, 0.7, g2);
          if (isRoad(x, y)) {
            const links = (isRoad(x, y - 1) ? 1 : 0) | (isRoad(x + 1, y) ? 2 : 0)
              | (isRoad(x, y + 1) ? 4 : 0) | (isRoad(x - 1, y) ? 8 : 0);
            stamp(sprite(`road${links}`, 1, (g) => art.road(g, links), false, FLOOR_TOP), x, y, 1, 0, g2);
          }
        }
      }
    }
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.drawImage(floor, shiftX - edge, shiftY - edge);

    const things = [];                  // alles mit Höhe: nach Tiefe sortiert
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const kind = id(x, y);
        if ((kind !== 'trees' && kind !== 'rock') || index[y * size + x] || !seen(x, y)) continue;
        const variant = variantAt(x, y);
        things.push({
          depth: x + y + 1,
          paint: () => stamp(sprite(`${kind}${variant}`, 1, (g) => {
            if (kind === 'rock') art.rock(g, variant + 2);
            else {
              art.tree(g, 0.3, 0.3, variant % 3, 1);
              art.tree(g, 0.72, 0.4, (variant + 1) % 3, 0.9);
              art.tree(g, 0.45, 0.76, variant % 2 ? 0 : 2, 1.05);
            }
          }, true), x, y, 1),
        });
      }
    }

    if (coverage) {
      const x0 = Math.max(0, coverage.x0);
      const y0 = Math.max(0, coverage.y0);
      place(x0, y0);
      diamond(Math.min(size - 1, coverage.x1) + 1 - x0, Math.min(size - 1, coverage.y1) + 1 - y0,
        'rgba(255,236,150,.25)', '#ffe896', 4);
      c.setTransform(1, 0, 0, 1, 0, 0);
    }

    // 2. Gebäude und Figuren von hinten nach vorn.
    const badges = [];
    for (const b of city.buildings) {
      if (b.type === 'road' || !BUILDINGS[b.type]) continue;
      const span = BUILDINGS[b.type].size;
      if (!seen(b.x, b.y, span)) continue;
      const { key, opts } = look(b);
      things.push({
        depth: b.x + b.y + span,
        box: [b.x, b.y, span],
        paint: () => {
          stamp(sprite(key, span, (g) => art.building(g, b.type, opts), true), b.x, b.y, span);
          if (LIVELY.has(b.type) && cam.tile >= 40 && info?.buildings.get(b.id)?.active) {
            place(b.x, b.y);
            art.lively(c, b.type, time + b.id);
            c.setTransform(1, 0, 0, 1, 0, 0);
          }
        },
      });
      const kind = info ? badgeFor(b, info.buildings.get(b.id)) : null;
      if (kind) badges.push([kind, b, span]);
    }
    const k = cam.tile / 100 * ratio;
    for (const w of crowd.list) {
      // Auf der Straße rechts gehen, damit Gegenverkehr aneinander vorbeikommt.
      const off = w.kind === 'farmer' ? 0 : 0.17;
      const x = w.x + 0.5 - w.dy * off + (w.kind === 'farmer' ? -0.5 : 0);
      const y = w.y + 0.5 + w.dx * off + (w.kind === 'farmer' ? -0.5 : 0);
      if (!seen(x - 0.5, y - 0.5)) continue;
      // Auf einem Feld eines großen Gebäudes (Acker) vor diesem zeichnen.
      const depth = w.kind === 'farmer' ? Math.floor(w.x) + Math.floor(w.y) + 2.5 : x + y;
      things.push({
        depth,
        paint: () => {
          const [px, py] = screen(x, y);
          c.setTransform(k * 1.15, 0, 0, k * 1.15, px * ratio, py * ratio);
          art.figure(c, w, w.dx - w.dy >= 0 ? 1 : -1);
          c.setTransform(1, 0, 0, 1, 0, 0);
        },
      });
    }
    // Figuren neben einem Gebäude: dahinter, wenn sie oberhalb oder links liegen.
    things.sort((a, b) => a.depth - b.depth);
    for (const thing of things) thing.paint();

    if (selected && BUILDINGS[selected.type]) {
      const span = BUILDINGS[selected.type].size;
      place(selected.x, selected.y);
      diamond(span, span, null, '#fff3b0', 5);
    }
    if (ghost && BUILDINGS[ghost.type]) {
      const span = BUILDINGS[ghost.type].size;
      place(ghost.x, ghost.y);
      diamond(span, span, ghost.ok ? 'rgba(130,235,115,.45)' : 'rgba(235,60,40,.55)');
      c.setTransform(1, 0, 0, 1, 0, 0);
      const opts = ghost.type === 'house' ? { empty: true } : { links: 0 };
      c.globalAlpha = 0.7;
      stamp(sprite(`ghost${ghost.type}`, span, (g) => art.building(g, ghost.type, opts)), ghost.x, ghost.y, span);
      c.globalAlpha = 1;
      place(ghost.x, ghost.y);
      diamond(span, span, null, ghost.ok ? '#d6ffc4' : '#ff9a80', 4);
    }
    // Warnzeichen zuletzt, damit nichts sie verdeckt.
    if (cam.tile >= 40) {
      for (const [kind, b, span] of badges) {
        const h = b.type === 'house' ? HEIGHT.house[b.level] : HEIGHT[b.type];
        const [px, py] = screen(b.x + span / 2, b.y + span / 2);
        const scale = Math.max(0.65, Math.min(1, cam.tile / 80)) * ratio;
        c.setTransform(scale, 0, 0, scale, px * ratio, (py - h * cam.tile / 2 - 8) * ratio);
        badge(c, kind);
      }
    }
    c.setTransform(1, 0, 0, 1, 0, 0);
  }

  function cellAt(clientX, clientY) {
    const [x, y] = toMap(...local(clientX, clientY)).map(Math.floor);
    return inside(x, y) ? { x, y } : null;
  }

  return {
    resize() { resize(); clampCamera(); },
    setCity,
    draw,
    tick(dt) {
      if (!shown || !(dt > 0)) return false;
      crowd.step(dt);
      time += Math.min(dt, 0.25);
      // Ohne Figuren gelegentlich neu zeichnen (Felder wachsen), sonst ruhen.
      clock += dt;
      if (crowd.list.length === 0 && clock < 0.5) return false;
      clock = 0;
      return true;
    },
    get cellSize() { return cam.tile * SIZE_PER_TILE; },
    cellAt,
    pick(clientX, clientY) {
      if (!shown) return null;
      const [px, py] = local(clientX, clientY);
      // Vorderstes Gebäude, dessen Körper den Punkt enthält.
      let best = null;
      for (const b of shown.buildings) {
        const def = BUILDINGS[b.type];
        if (!def || b.type === 'road') continue;
        const h = b.type === 'house' ? HEIGHT.house[b.level] : HEIGHT[b.type];
        const depth = b.x + b.y + def.size;
        if (best && depth <= best.depth) continue;
        for (let lift = 0; lift <= h + 0.001; lift += 0.1) {
          const [x, y] = toMap(px, py + lift * cam.tile / 2);
          if (x >= b.x && y >= b.y && x < b.x + def.size && y < b.y + def.size) {
            best = { depth, x: Math.floor(x), y: Math.floor(y) };
            break;
          }
        }
      }
      return best ? { x: best.x, y: best.y } : cellAt(clientX, clientY);
    },
    panBy(dx, dy) {
      const a = dx / (cam.tile / 2);
      const b = dy / (cam.tile / 4);
      cam.x -= (a + b) / 2;
      cam.y -= (b - a) / 2;
      clampCamera();
    },
    zoomAt(factor, clientX, clientY) {
      const [px, py] = local(clientX, clientY);
      const before = toMap(px, py);
      cam.tile = Math.min(MAX_TILE, Math.max(MIN_TILE, cam.tile * factor));
      const after = toMap(px, py);
      cam.x += before[0] - after[0];
      cam.y += before[1] - after[1];
      clampCamera();
    },
    centerOn(x, y) {
      cam.x = x + 0.5;
      cam.y = y + 0.5;
      clampCamera();
    },
  };
}
