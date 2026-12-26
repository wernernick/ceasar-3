// Colonia Aurelia – Kartenzeichnung auf <canvas>, alle Grafiken selbst gezeichnet.
// Kein Spielzustand wird verändert. Gezeichnet wird nur auf Anforderung.
//
// Nutzung
//   const view = createRenderer(canvas)
//   view.resize()                     nach Größenänderung der Zeichenfläche
//   view.setCity(city)                beim Öffnen einer Mission: Kamera setzen
//   view.draw(city, { info, selected, ghost, coverage })
//       info      analyze(city): Warnzeichen an Gebäuden
//       selected  Gebäude {type, x, y} mit Rahmen
//       ghost     {type, x, y, ok}: Vorschau beim Bauen (ok=false: rot)
//       coverage  coverageRect(...): eingefärbter Wirkungsbereich
//   view.cellAt(clientX, clientY)     {x, y} oder null außerhalb der Karte
//   view.panBy(dx, dy)                Verschieben in CSS-Pixeln
//   view.zoomAt(factor, clientX, clientY)
//   view.centerOn(x, y)
//   paintIcon(canvas, type)           Gebäude, 'demolish' oder 'look' als Knopf-Bild
// Nach panBy/zoomAt/centerOn/resize selbst draw() aufrufen.

import { BUILDINGS, TERRAIN } from './config.js';
import { createIndex } from './engine.js';

const U = 100;                       // Zeicheneinheiten je Feld
export const MIN_CELL = 14;
export const MAX_CELL = 88;
export const START_CELL = 44;        // Tippziel beim Öffnen

const TAU = Math.PI * 2;

// --- Grundformen -------------------------------------------------------------

function rect(c, x, y, w, h, fill, r = 0) {
  c.fillStyle = fill;
  c.beginPath();
  if (r && c.roundRect) c.roundRect(x, y, w, h, r);
  else c.rect(x, y, w, h);
  c.fill();
}
function disc(c, x, y, r, fill) {
  c.fillStyle = fill;
  c.beginPath();
  c.arc(x, y, r, 0, TAU);
  c.fill();
}
function poly(c, points, fill) {
  c.fillStyle = fill;
  c.beginPath();
  c.moveTo(points[0], points[1]);
  for (let i = 2; i < points.length; i += 2) c.lineTo(points[i], points[i + 1]);
  c.closePath();
  c.fill();
}
function line(c, points, stroke, width) {
  c.strokeStyle = stroke;
  c.lineWidth = width;
  c.lineCap = 'round';
  c.lineJoin = 'round';
  c.beginPath();
  c.moveTo(points[0], points[1]);
  for (let i = 2; i < points.length; i += 2) c.lineTo(points[i], points[i + 1]);
  c.stroke();
}
const shadow = (c, x, y, w, h) => rect(c, x + 5, y + 7, w, h, 'rgba(40,24,10,.28)', 6);

/** Walmdach von oben: helle und dunkle Seite mit First. */
function roof(c, x, y, w, h, light = '#c4593a', dark = '#9c3f28') {
  shadow(c, x, y, w, h);
  rect(c, x, y, w, h / 2, light);
  rect(c, x, y + h / 2, w, h / 2, dark);
  for (let i = x + 10; i < x + w - 4; i += 11) line(c, [i, y + 3, i, y + h - 3], 'rgba(60,15,5,.22)', 2);
  line(c, [x + 3, y + h / 2, x + w - 3, y + h / 2], '#e8a07a', 4);
}
function columns(c, x, y, n, gap, h) {
  for (let i = 0; i < n; i++) {
    rect(c, x + i * gap, y, 9, h, '#f4ecd8');
    rect(c, x + i * gap + 6, y, 3, h, '#c9bb9b');
    rect(c, x + i * gap - 2, y - 3, 13, 5, '#fff8e6');
  }
}
function tree(c, x, y, r) {
  disc(c, x + 4, y + 6, r, 'rgba(30,30,10,.25)');
  disc(c, x, y, r, '#3f6b33');
  disc(c, x - r * 0.3, y - r * 0.3, r * 0.55, '#57874a');
}

// --- Gelände -----------------------------------------------------------------

/** Fester „Zufall“ je Feld, damit nichts flimmert. */
const noise = (x, y, k = 0) => {
  const v = Math.sin(x * 127.1 + y * 311.7 + k * 74.7) * 43758.5453;
  return v - Math.floor(v);
};

function paintTerrain(c, id, x, y) {
  const base = { grass: '#8fa857', fertile: '#a9833f', trees: '#7f9a4c', water: '#4c8fae', rock: '#97a064' };
  rect(c, 0, 0, U + 1, U + 1, base[id]);
  if (noise(x, y) > 0.5) rect(c, 0, 0, U + 1, U + 1, 'rgba(255,240,190,.05)');
  if (id === 'grass') {
    for (let k = 1; k <= 3; k++) {
      const px = 10 + noise(x, y, k) * 76;
      const py = 14 + noise(x, y, k + 9) * 74;
      line(c, [px - 4, py - 6, px, py, px + 4, py - 6], '#738c42', 3);
    }
  } else if (id === 'fertile') {
    for (let py = 14; py < U; py += 24) {
      line(c, [6, py, 94, py], '#8d6a30', 7);
      for (let px = 14 + (py % 3) * 4; px < 92; px += 22) disc(c, px, py - 6, 3.5, '#c9b45a');
    }
  } else if (id === 'water') {
    for (let k = 0; k < 2; k++) {
      const px = 8 + noise(x, y, k) * 50;
      const py = 28 + k * 42 + noise(x, y, k + 4) * 10;
      line(c, [px, py, px + 9, py - 6, px + 18, py, px + 27, py - 6, px + 36, py], 'rgba(220,245,255,.55)', 4);
    }
  } else if (id === 'trees') {
    tree(c, 30 + noise(x, y, 1) * 8, 34, 24);
    tree(c, 70, 44 + noise(x, y, 2) * 10, 22);
    tree(c, 42 + noise(x, y, 3) * 10, 72, 23);
  } else if (id === 'rock') {
    poly(c, [14, 78, 34, 30, 56, 22, 70, 50, 88, 80], '#8b857a');
    poly(c, [34, 30, 56, 22, 70, 50, 46, 52], '#b3ada0');
    poly(c, [8, 86, 26, 62, 44, 86], '#a29c90');
  }
}

/** Ufer: heller Rand dort, wo Wasser an Land stößt. */
function paintShore(c, sides) {
  const [n, e, s, w] = sides;
  if (n) rect(c, 0, 0, U, 9, '#d9c48c');
  if (s) rect(c, 0, U - 9, U, 9, '#d9c48c');
  if (w) rect(c, 0, 0, 9, U, '#d9c48c');
  if (e) rect(c, U - 9, 0, 9, U, '#d9c48c');
}

// --- Gebäude ------------------------------------------------------------------

function paintRoad(c, [n, e, s, w]) {
  const fill = '#b7a98d';
  rect(c, 22, 22, 56, 56, fill, n || e || s || w ? 4 : 18);
  if (n) rect(c, 22, -1, 56, 30, fill);
  if (s) rect(c, 22, 71, 56, 30, fill);
  if (w) rect(c, -1, 22, 30, 56, fill);
  if (e) rect(c, 71, 22, 30, 56, fill);
  for (const [px, py] of [[36, 36], [62, 42], [42, 63], [66, 66]]) disc(c, px, py, 6, '#a09277');
}

function paintHouse(c, level, residents) {
  if (level === 0 && residents <= 0) {           // abgesteckter Bauplatz
    rect(c, 12, 12, 76, 76, '#b99c66', 6);
    for (const [px, py] of [[18, 18], [82, 18], [18, 82], [82, 82]]) disc(c, px, py, 6, '#6b4a2b');
    line(c, [18, 18, 82, 18, 82, 82, 18, 82, 18, 18], '#e9dcb8', 3);
    return;
  }
  if (level === 0) {                             // Zelt
    disc(c, 50, 62, 40, 'rgba(90,60,25,.25)');
    shadow(c, 20, 38, 60, 42);
    poly(c, [12, 80, 50, 18, 50, 80], '#e6d3a8');
    poly(c, [50, 18, 88, 80, 50, 80], '#c4ab7a');
    poly(c, [40, 80, 50, 52, 60, 80], '#5a3f28');
    return;
  }
  if (level === 1) {                             // Hütte mit Strohdach
    roof(c, 18, 24, 62, 46, '#d6b45c', '#b3903f');
    rect(c, 40, 70, 18, 10, '#5a3f28');
    return;
  }
  if (level === 2) {                             // Haus mit Ziegeldach
    rect(c, 10, 66, 80, 22, '#eadfc2');
    roof(c, 10, 12, 80, 58);
    rect(c, 42, 70, 16, 18, '#5a3f28');
    rect(c, 18, 74, 12, 8, '#5b6f80');
    rect(c, 70, 74, 12, 8, '#5b6f80');
    return;
  }
  if (level === 3) {                             // Stadthaus mit Innenhof
    shadow(c, 6, 6, 88, 88);
    rect(c, 6, 6, 88, 88, '#efe4c8', 4);
    roof(c, 10, 10, 80, 26);
    roof(c, 10, 64, 80, 26);
    rect(c, 10, 36, 20, 28, '#a8462f');
    rect(c, 70, 36, 20, 28, '#a8462f');
    rect(c, 32, 38, 36, 24, '#d8c9a4');
    disc(c, 50, 50, 8, '#5fa6c0');
    return;
  }
  shadow(c, 4, 4, 92, 92);                       // Villa mit Säulen und Garten
  rect(c, 4, 4, 92, 92, '#f4ecd8', 4);
  roof(c, 8, 8, 84, 30, '#b8472f', '#8d3220');
  roof(c, 8, 40, 24, 52, '#b8472f', '#8d3220');
  rect(c, 36, 44, 56, 48, '#8fae62', 4);
  disc(c, 64, 68, 11, '#5fa6c0');
  disc(c, 44, 52, 6, '#3f6b33');
  disc(c, 84, 52, 6, '#3f6b33');
  columns(c, 40, 84, 4, 15, 10);
}

const PAINTERS = {
  well(c) {
    rect(c, 8, 8, 84, 84, '#c8b68c', 40);
    disc(c, 54, 56, 30, 'rgba(40,24,10,.28)');
    disc(c, 50, 50, 30, '#8f887a');
    disc(c, 50, 50, 20, '#2f6f92');
    disc(c, 43, 43, 6, '#a8d8ea');
    line(c, [18, 50, 82, 50], '#6b4a2b', 8);
  },
  farm(c) {
    rect(c, 6, 6, 188, 188, '#c7a24c', 8);
    for (let y = 22; y < 190; y += 22) {
      line(c, [14, y, 186, y], '#a98433', 8);
      for (let x = 22; x < 184; x += 18) line(c, [x, y, x + 5, y - 11], '#f0d878', 5);
    }
    rect(c, 108, 130, 72, 52, '#eadfc2');
    roof(c, 104, 108, 80, 52, '#a96a3a', '#86502a');
  },
  granary(c) {
    rect(c, 8, 8, 184, 184, '#c8b68c', 10);
    rect(c, 22, 140, 156, 40, '#e3d3ac');
    roof(c, 22, 26, 156, 120, '#b98a4a', '#946a33');
    for (const x of [44, 90, 136]) rect(c, x, 150, 22, 30, '#5a3f28', 10);
    for (const x of [60, 100, 140]) disc(c, x, 56, 9, '#3c2a1a');
  },
  market(c) {
    rect(c, 4, 4, 92, 92, '#d2c29a', 6);
    const stall = (x, y, color) => {
      shadow(c, x, y, 38, 30);
      for (let i = 0; i < 4; i++) rect(c, x + i * 9.5, y, 9.5, 30, i % 2 ? '#f4ecd8' : color);
    };
    stall(10, 12, '#b8472f');
    stall(52, 12, '#3f7d8f');
    stall(10, 56, '#c28a2c');
    for (const [x, y, f] of [[62, 66, '#c4593a'], [78, 72, '#d9b64c'], [66, 82, '#6d9a4a']]) disc(c, x, y, 8, f);
  },
  temple(c) {
    rect(c, 8, 10, 184, 182, '#d9ceb0', 6);
    rect(c, 18, 174, 164, 12, '#bfb296');
    shadow(c, 26, 20, 148, 148);
    rect(c, 26, 90, 148, 78, '#e9dfc6');
    poly(c, [16, 90, 100, 18, 184, 90], '#f4ecd8');
    poly(c, [38, 82, 100, 31, 162, 82], '#b8472f');
    disc(c, 100, 63, 11, '#e8c45a');
    columns(c, 36, 100, 5, 30, 66);
  },
  claypit(c) {
    rect(c, 4, 4, 92, 92, '#b98a5a', 12);
    disc(c, 46, 52, 32, '#8f5f38');
    disc(c, 50, 56, 20, '#6f4628');
    disc(c, 76, 26, 14, '#c9764a');
    disc(c, 66, 20, 9, '#d8895a');
    line(c, [14, 16, 40, 44], '#5a3f28', 6);
    line(c, [8, 24, 22, 10], '#8f887a', 8);
  },
  pottery(c) {
    rect(c, 4, 4, 92, 92, '#c8b68c', 6);
    roof(c, 8, 10, 56, 44);
    disc(c, 72, 34, 18, '#9c5a38');
    disc(c, 72, 34, 8, '#3c2a1a');
    for (const [x, y] of [[22, 74], [46, 78], [70, 72]]) {
      disc(c, x, y, 11, '#c9764a');
      rect(c, x - 5, y - 17, 10, 8, '#a85c36');
    }
  },
  forum(c) {
    rect(c, 6, 6, 188, 188, '#e3d8bc', 8);
    for (let x = 30; x < 180; x += 36) line(c, [x, 60, x, 182], '#cfc2a2', 3);
    for (let y = 80; y < 180; y += 36) line(c, [14, y, 186, y], '#cfc2a2', 3);
    roof(c, 14, 14, 172, 44);
    columns(c, 24, 62, 7, 25, 22);
    columns(c, 24, 160, 7, 25, 22);
    shadow(c, 80, 106, 40, 36);
    rect(c, 80, 106, 40, 36, '#b9ac8e');
    disc(c, 100, 112, 13, '#e8c45a');
  },
  garden(c) {
    rect(c, 6, 6, 88, 88, '#7f9f4f', 10);
    line(c, [50, 10, 50, 90], '#d9c48c', 10);
    line(c, [10, 50, 90, 50], '#d9c48c', 10);
    for (const [x, y] of [[28, 28], [72, 28], [28, 72], [72, 72]]) {
      tree(c, x, y, 13);
      disc(c, x + 4, y + 3, 3, '#e06a7c');
    }
    disc(c, 50, 50, 10, '#5fa6c0');
  },
};

function paintBuilding(c, type, { level = 0, residents = 0, links = [false, true, false, true] } = {}) {
  if (type === 'road') paintRoad(c, links);
  else if (type === 'house') paintHouse(c, level, residents);
  else PAINTERS[type]?.(c);
}

// --- Warnzeichen -------------------------------------------------------------

const BADGES = {
  road(c) { line(c, [-9, 9, 9, -9], '#fff', 6); line(c, [-9, -9, 9, 9], '#fff', 6); },
  residents(c) { disc(c, 0, -7, 6, '#fff'); poly(c, [-11, 13, 0, 0, 11, 13], '#fff'); },
  workers(c) { disc(c, 0, -7, 6, '#fff'); poly(c, [-11, 13, 0, 0, 11, 13], '#fff'); },
  input(c) { line(c, [-7, -7, 0, -12, 8, -6, 0, 2, 0, 5], '#fff', 5); disc(c, 0, 12, 3.5, '#fff'); },
  full(c) { rect(c, -10, -8, 20, 18, '#fff', 2); line(c, [-10, -2, 10, -2], '#8a5a12', 3); },
  water(c) { poly(c, [0, -13, 9, 4, 0, 11, -9, 4], '#fff'); },
};

function paintBadge(c, kind, x, y) {
  c.save();
  c.translate(x, y);
  disc(c, 0, 0, 20, kind === 'full' || kind === 'input' ? '#c28a2c' : kind === 'water' ? '#2f7fa8' : '#b23a2a');
  c.lineWidth = 3;
  c.strokeStyle = '#fff';
  c.beginPath();
  c.arc(0, 0, 20, 0, TAU);
  c.stroke();
  BADGES[kind]?.(c);
  c.restore();
}

/** Welches Zeichen ein Gebäude trägt, oder null. */
function badgeFor(b, entry) {
  if (!entry) return null;
  if (entry.problem) return entry.problem;
  // Häuser: nur Mangel, der sie absteigen lässt.
  if (b.type === 'house' && b.progress > 0) return 'water';
  return null;
}

// --- Knopf-Bilder ------------------------------------------------------------

export function paintIcon(canvas, type, size = 40) {
  const ratio = Math.min(3, globalThis.devicePixelRatio || 1);
  canvas.width = canvas.height = Math.round(size * ratio);
  canvas.style.width = canvas.style.height = `${size}px`;
  const c = canvas.getContext('2d');
  const span = BUILDINGS[type]?.size ?? 1;
  c.scale(canvas.width / (span * U), canvas.width / (span * U));
  if (type === 'demolish') {
    line(c, [22, 82, 60, 40], '#8a5a32', 12);
    poly(c, [44, 20, 66, 10, 92, 36, 82, 56, 68, 42, 62, 46], '#c9c3b6');
  } else if (type === 'look') {
    c.strokeStyle = '#f2e6cc';
    c.lineWidth = 9;
    c.beginPath();
    c.arc(42, 42, 27, 0, TAU);
    c.stroke();
    line(c, [63, 63, 86, 86], '#f2e6cc', 13);
  } else {
    paintBuilding(c, type, { level: 2, residents: 1 });
  }
}

// --- Karte -------------------------------------------------------------------

export function createRenderer(canvas) {
  const c = canvas.getContext('2d');
  const cam = { x: 0, y: 0, cell: START_CELL };   // x,y: Kartenfeld in der Bildmitte
  let mapSize = 1;
  let width = 1;
  let height = 1;
  let ratio = 1;

  function clampCamera() {
    cam.cell = Math.min(MAX_CELL, Math.max(MIN_CELL, cam.cell));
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

  const originX = () => width / 2 - cam.x * cam.cell;
  const originY = () => height / 2 - cam.y * cam.cell;

  function local(clientX, clientY) {
    const box = canvas.getBoundingClientRect();
    return [clientX - box.left, clientY - box.top];
  }

  function setCity(city) {
    mapSize = city.map.size;
    cam.cell = START_CELL;
    const list = city.buildings;
    cam.x = list.length ? list.reduce((s, b) => s + b.x + 0.5, 0) / list.length : mapSize / 2;
    cam.y = list.length ? list.reduce((s, b) => s + b.y + 0.5, 0) / list.length : mapSize / 2;
    resize();
    clampCamera();
  }

  function draw(city, { info = null, selected = null, ghost = null, coverage = null } = {}) {
    mapSize = city.map.size;
    const { size, terrain } = city.map;
    const s = cam.cell;
    const ox = originX();
    const oy = originY();
    const index = createIndex(city);
    const x0 = Math.max(0, Math.floor(-ox / s));
    const y0 = Math.max(0, Math.floor(-oy / s));
    const x1 = Math.min(size - 1, Math.floor((width - ox) / s));
    const y1 = Math.min(size - 1, Math.floor((height - oy) / s));
    const terrainId = (x, y) => (x >= 0 && y >= 0 && x < size && y < size ? TERRAIN[terrain[y * size + x]].id : null);
    const place = (x, y) => {
      c.setTransform(ratio * s / U, 0, 0, ratio * s / U, ratio * (ox + x * s), ratio * (oy + y * s));
    };

    c.setTransform(1, 0, 0, 1, 0, 0);
    c.fillStyle = '#2b2118';
    c.fillRect(0, 0, canvas.width, canvas.height);

    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        place(x, y);
        const id = terrainId(x, y);
        paintTerrain(c, id, x, y);
        if (id === 'water') {
          paintShore(c, [[0, -1], [1, 0], [0, 1], [-1, 0]].map(([dx, dy]) => {
            const other = terrainId(x + dx, y + dy);
            return other !== null && other !== 'water';
          }));
        }
      }
    }

    const visible = city.buildings.filter((b) => {
      const span = BUILDINGS[b.type].size;
      return b.x + span > x0 && b.x <= x1 && b.y + span > y0 && b.y <= y1;
    });
    const isRoad = (x, y) => x >= 0 && y >= 0 && x < size && y < size && index[y * size + x]?.type === 'road';
    // Straßen zuerst, damit Schatten der Gebäude darüber liegen.
    for (const road of [true, false]) {
      for (const b of visible) {
        if ((b.type === 'road') !== road) continue;
        place(b.x, b.y);
        const links = road
          ? [isRoad(b.x, b.y - 1), isRoad(b.x + 1, b.y), isRoad(b.x, b.y + 1), isRoad(b.x - 1, b.y)]
          : undefined;
        paintBuilding(c, b.type, { level: b.level, residents: b.residents, links });
      }
    }

    if (coverage) {
      place(0, 0);
      const cx = Math.max(0, coverage.x0) * U;
      const cy = Math.max(0, coverage.y0) * U;
      const w = (Math.min(size - 1, coverage.x1) + 1) * U - cx;
      const h = (Math.min(size - 1, coverage.y1) + 1) * U - cy;
      rect(c, cx, cy, w, h, 'rgba(255,236,150,.22)');
      line(c, [cx, cy, cx + w, cy, cx + w, cy + h, cx, cy + h, cx, cy], '#ffe896', 6);
    }

    if (info && s >= 20) {
      for (const b of visible) {
        const kind = badgeFor(b, info.buildings.get(b.id));
        if (!kind) continue;
        place(b.x, b.y);
        paintBadge(c, kind, BUILDINGS[b.type].size * U - 24, 24);
      }
    }

    const frame = (x, y, span, color) => {
      place(x, y);
      const e = span * U;
      line(c, [2, 2, e - 2, 2, e - 2, e - 2, 2, e - 2, 2, 2], color, 8);
    };
    if (selected && BUILDINGS[selected.type]) frame(selected.x, selected.y, BUILDINGS[selected.type].size, '#fff3b0');
    if (ghost && BUILDINGS[ghost.type]) {
      const span = BUILDINGS[ghost.type].size;
      place(ghost.x, ghost.y);
      c.globalAlpha = 0.75;
      paintBuilding(c, ghost.type, { level: 0, residents: 0 });
      c.globalAlpha = 1;
      rect(c, 0, 0, span * U, span * U, ghost.ok ? 'rgba(120,230,110,.3)' : 'rgba(230,60,40,.45)');
      frame(ghost.x, ghost.y, span, ghost.ok ? '#c8ffb0' : '#ff8a70');
    }
  }

  return {
    resize() { resize(); clampCamera(); },
    setCity,
    draw,
    get cellSize() { return cam.cell; },
    cellAt(clientX, clientY) {
      const [px, py] = local(clientX, clientY);
      const x = Math.floor((px - originX()) / cam.cell);
      const y = Math.floor((py - originY()) / cam.cell);
      return x >= 0 && y >= 0 && x < mapSize && y < mapSize ? { x, y } : null;
    },
    panBy(dx, dy) {
      cam.x -= dx / cam.cell;
      cam.y -= dy / cam.cell;
      clampCamera();
    },
    zoomAt(factor, clientX, clientY) {
      const [px, py] = local(clientX, clientY);
      const mx = (px - originX()) / cam.cell;
      const my = (py - originY()) / cam.cell;
      cam.cell = Math.min(MAX_CELL, Math.max(MIN_CELL, cam.cell * factor));
      cam.x = mx - (px - width / 2) / cam.cell;
      cam.y = my - (py - height / 2) / cam.cell;
      clampCamera();
    },
    centerOn(x, y) {
      cam.x = x + 0.5;
      cam.y = y + 0.5;
      clampCamera();
    },
  };
}
