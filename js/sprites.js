// Colonia Aurelia – selbst gezeichnete isometrische Grafiken. Nur Zeichenbefehle.
//
// Kachelkoordinaten: u nach rechts unten, v nach links unten, z nach oben, alles
// in Feldern. Eine Kachel ist 100 Einheiten breit und 50 hoch.

const TAU = Math.PI * 2;
export const sx = (u, v) => (u - v) * 50;
export const sy = (u, v, z = 0) => (u + v) * 25 - z * 50;
const P = (u, v, z = 0) => [sx(u, v), sy(u, v, z)];

/** Fester „Zufall“, damit nichts flimmert. */
export const noise = (a, b = 0, k = 0) => {
  const n = Math.sin(a * 127.1 + b * 311.7 + k * 74.7) * 43758.5453;
  return n - Math.floor(n);
};

// --- Grundformen -------------------------------------------------------------

function poly(c, points, fill, edge) {
  c.beginPath();
  c.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i++) c.lineTo(points[i][0], points[i][1]);
  c.closePath();
  c.fillStyle = fill;
  c.fill();
  if (edge) { c.strokeStyle = edge; c.lineWidth = 1; c.stroke(); }
}
function line(c, points, stroke, width) {
  c.beginPath();
  c.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i++) c.lineTo(points[i][0], points[i][1]);
  c.strokeStyle = stroke;
  c.lineWidth = width;
  c.lineCap = 'round';
  c.lineJoin = 'round';
  c.stroke();
}
function oval(c, x, y, rx, ry, fill) {
  c.beginPath();
  c.ellipse(x, y, rx, ry, 0, 0, TAU);
  c.fillStyle = fill;
  c.fill();
}
const flat = (c, u0, v0, u1, v1, fill, z = 0, edge) =>
  poly(c, [P(u0, v0, z), P(u1, v0, z), P(u1, v1, z), P(u0, v1, z)], fill, edge);
const shade = (c, u0, v0, u1, v1) => flat(c, u0 + 0.08, v0 + 0.02, u1 + 0.14, v1 + 0.08, 'rgba(45,30,10,.22)');

/** Quader: linke Seite (v = v1), rechte Seite (u = u1) und Deckel. */
function box(c, u0, v0, u1, v1, z0, z1, left, right, top) {
  poly(c, [P(u0, v1, z0), P(u1, v1, z0), P(u1, v1, z1), P(u0, v1, z1)], left, 'rgba(60,35,15,.35)');
  poly(c, [P(u1, v0, z0), P(u1, v1, z0), P(u1, v1, z1), P(u1, v0, z1)], right, 'rgba(60,35,15,.35)');
  // Sanftes Licht: oben hell, zum Boden hin dunkler.
  if (z1 - z0 >= 0.2) {
    const [, y1] = P(u1, v1, z1);
    const light = c.createLinearGradient(0, y1 - (u1 - u0) * 25, 0, sy(u1, v1, z0));
    light.addColorStop(0, 'rgba(255,240,200,.16)');
    light.addColorStop(0.55, 'rgba(255,240,200,0)');
    light.addColorStop(1, 'rgba(50,25,5,.28)');
    poly(c, [P(u0, v1, z0), P(u1, v1, z0), P(u1, v1, z1), P(u0, v1, z1)], light);
    poly(c, [P(u1, v0, z0), P(u1, v1, z0), P(u1, v1, z1), P(u1, v0, z1)], light);
  }
  if (top) flat(c, u0, v0, u1, v1, top, z1);
}
/** Tür oder Fenster auf der linken (side 'l') bzw. rechten Seite eines Quaders. */
function opening(c, side, at, edge, w, z0, z1, fill = '#4a3020') {
  const pts = side === 'l'
    ? [P(at, edge, z0), P(at + w, edge, z0), P(at + w, edge, z1), P(at, edge, z1)]
    : [P(edge, at, z0), P(edge, at + w, z0), P(edge, at + w, z1), P(edge, at, z1)];
  poly(c, pts, fill, '#e9dcc0');
}

const TILE = ['#c8603c', '#a5462c', '#8d3a25'];
const THATCH = ['#d9b65e', '#b8953f', '#9a7b30'];
const WOODROOF = ['#b98d52', '#98703c', '#7d5a2e'];

/** Satteldach, First entlang u. colors: [vorn, Giebel, hinten]. */
function gable(c, u0, v0, u1, v1, z, rise, colors, wall = '#e4d5b0') {
  const mid = (v0 + v1) / 2;
  const top = z + rise;
  poly(c, [P(u0, v0, z), P(u1, v0, z), P(u1, mid, top), P(u0, mid, top)], colors[2]);
  poly(c, [P(u1, v0, z), P(u1, v1, z), P(u1, mid, top)], wall, 'rgba(60,35,15,.35)');
  poly(c, [P(u0, v1, z), P(u1, v1, z), P(u1, mid, top), P(u0, mid, top)], colors[0], colors[1]);
  const sheen = c.createLinearGradient(0, sy(u0, mid, top), 0, sy(u1, v1, z));
  sheen.addColorStop(0, 'rgba(255,230,190,.32)');
  sheen.addColorStop(1, 'rgba(60,20,0,.16)');
  poly(c, [P(u0, v1, z), P(u1, v1, z), P(u1, mid, top), P(u0, mid, top)], sheen);
  const n = Math.round((u1 - u0) * 9);
  for (let i = 1; i < n; i++) {
    const u = u0 + ((u1 - u0) * i) / n;
    line(c, [P(u, v1, z), P(u, mid, top)], 'rgba(70,25,8,.28)', 1.4);
  }
  line(c, [P(u0, v1, z), P(u1, v1, z)], colors[1], 3);
  line(c, [P(u0, mid, top), P(u1, mid, top)], '#efc49a', 2.6);
}

function column(c, u, v, z0, z1) {
  const [x, y0] = P(u, v, z0);
  const [, y1] = P(u, v, z1);
  c.fillStyle = '#f6eedb';
  c.fillRect(x - 3.6, y1, 7.2, y0 - y1);
  c.fillStyle = '#c3b495';
  c.fillRect(x + 1, y1, 2.6, y0 - y1);
  oval(c, x, y0, 5, 2.6, '#ddd0b2');
  c.fillStyle = '#fff9ea';
  c.fillRect(x - 5.5, y1 - 3, 11, 4);
}

function amphora(c, u, v, z = 0, s = 1) {
  const [x, y] = P(u, v, z);
  oval(c, x + 2 * s, y, 6 * s, 2.5 * s, 'rgba(40,20,5,.25)');
  oval(c, x, y - 8 * s, 5 * s, 8 * s, '#b8663c');
  c.fillStyle = '#9c5030';
  c.fillRect(x - 2 * s, y - 20 * s, 4 * s, 6 * s);
  oval(c, x - 1.6 * s, y - 10 * s, 1.6 * s, 4 * s, '#d8895a');
}
function sack(c, u, v, z = 0) {
  const [x, y] = P(u, v, z);
  oval(c, x, y - 5, 6, 7, '#cdb079');
  oval(c, x, y - 12, 2.5, 2.5, '#a98c58');
}

export function tree(c, u, v, kind, scale = 1) {
  const [x, y] = P(u, v);
  c.save();
  c.translate(x, y);
  c.scale(scale, scale);
  oval(c, 8, 2, 16, 6, 'rgba(30,40,10,.28)');
  c.fillStyle = '#6b4a2b';
  c.fillRect(-2.5, -14, 5, 15);
  if (kind === 0) {                              // Pinie
    oval(c, 0, -30, 19, 11, '#3f6a34');
    oval(c, -5, -34, 12, 7, '#56843f');
    oval(c, 7, -27, 9, 5, '#335829');
  } else if (kind === 1) {                       // Zypresse
    oval(c, 0, -34, 8, 27, '#2f5530');
    oval(c, -2.5, -38, 4, 19, '#47753c');
  } else {                                       // Ölbaum
    oval(c, -6, -22, 11, 10, '#6d8a52');
    oval(c, 7, -25, 11, 11, '#5d7b46');
    oval(c, 0, -32, 10, 9, '#85a166');
  }
  c.restore();
}

export function rock(c, seed) {
  for (let i = 0; i < 3; i++) {
    const u = 0.25 + noise(seed, i, 1) * 0.5;
    const v = 0.25 + noise(seed, i, 2) * 0.5;
    const [x, y] = P(u, v);
    const s = 0.7 + noise(seed, i, 3) * 0.6;
    oval(c, x + 5, y, 20 * s, 7 * s, 'rgba(40,30,10,.25)');
    poly(c, [[x - 18 * s, y], [x - 8 * s, y - 20 * s], [x + 4 * s, y - 25 * s], [x, y + 5 * s]], '#b4ad9f');
    poly(c, [[x, y + 5 * s], [x + 4 * s, y - 25 * s], [x + 14 * s, y - 13 * s], [x + 18 * s, y]], '#857f73');
  }
}

// --- Boden --------------------------------------------------------------------

const GROUND = { grass: '#8cab55', fertile: '#a8823f', water: '#4a8fb0', rock: '#9a9c68', trees: '#7e9c4b' };

/** shore: Bitmaske der Landseiten eines Wasserfelds (1 N, 2 O, 4 S, 8 W). */
export function ground(c, id, variant, shore = 0) {
  poly(c, [P(0, 0), P(1, 0), P(1, 1), P(0, 1)], GROUND[id]);
  const r = (k) => noise(variant + 1, k, id.length);
  if (id === 'water') {
    for (let i = 0; i < 3; i++) {
      const [x, y] = P(0.2 + r(i) * 0.6, 0.2 + r(i + 5) * 0.6);
      line(c, [[x - 11, y], [x - 5, y - 2.5], [x + 1, y], [x + 7, y - 2.5]], 'rgba(215,242,255,.55)', 1.6);
    }
  } else if (id === 'fertile') {
    for (let v = 0.12; v < 1; v += 0.19) {
      line(c, [P(0.04, v), P(0.96, v)], '#8a6429', 3.4);
      for (let u = 0.1 + r(3) * 0.08; u < 0.95; u += 0.17) oval(c, sx(u, v), sy(u, v) - 3, 2, 2, '#bfae52');
    }
  } else {
    for (let i = 0; i < 9; i++) {
      const [x, y] = P(0.1 + r(i) * 0.8, 0.1 + r(i + 11) * 0.8);
      if (i < 3) oval(c, x, y, 11, 5, i % 2 ? 'rgba(255,240,170,.10)' : 'rgba(40,70,10,.10)');
      else line(c, [[x - 2.5, y - 4], [x, y], [x + 2.5, y - 4.5]], i % 2 ? '#6f8c3c' : '#a6c06a', 1.5);
    }
    if (id === 'grass' && variant === 3) {
      for (let i = 0; i < 4; i++) oval(c, ...P(0.3 + r(i + 20) * 0.4, 0.3 + r(i + 30) * 0.4), 1.8, 1.8, i % 2 ? '#f4e27a' : '#f0f0e6');
    }
  }
  if (shore) {
    const sand = '#dcc690';
    const foam = 'rgba(240,250,255,.7)';
    const edge = (u0, v0, u1, v1, fu0, fv0, fu1, fv1) => {
      flat(c, u0, v0, u1, v1, sand);
      line(c, [P(fu0, fv0), P(fu1, fv1)], foam, 2);
    };
    if (shore & 1) edge(0, 0, 1, 0.14, 0, 0.17, 1, 0.17);
    if (shore & 2) edge(0.86, 0, 1, 1, 0.83, 0, 0.83, 1);
    if (shore & 4) edge(0, 0.86, 1, 1, 0, 0.83, 1, 0.83);
    if (shore & 8) edge(0, 0, 0.14, 1, 0.17, 0, 0.17, 1);
  }
}

/** links: Bitmaske der Nachbarstraßen (1 N, 2 O, 4 S, 8 W). */
export function road(c, links) {
  const parts = [[0.2, 0.2, 0.8, 0.8]];
  if (links & 1) parts.push([0.2, -0.01, 0.8, 0.2]);
  if (links & 2) parts.push([0.8, 0.2, 1.01, 0.8]);
  if (links & 4) parts.push([0.2, 0.8, 0.8, 1.01]);
  if (links & 8) parts.push([-0.01, 0.2, 0.2, 0.8]);
  for (const [a, b, d, e] of parts) flat(c, a - 0.05, b - 0.05, d + 0.05, e + 0.05, '#8d7c5e');
  for (const [a, b, d, e] of parts) flat(c, a, b, d, e, '#bfb196');
  for (let i = 0; i < 16; i++) {
    const u = 0.26 + (i % 4) * 0.16 + noise(i, 1) * 0.05;
    const v = 0.26 + Math.floor(i / 4) * 0.16 + noise(i, 2) * 0.05;
    oval(c, sx(u, v), sy(u, v), 4.6, 2.4, i % 3 ? '#cdc0a5' : '#a79a80');
  }
}

// --- Gebäude ------------------------------------------------------------------

const plot = (c, s, fill, inset = 0.04) => flat(c, inset, inset, s - inset, s - inset, fill);

function tent(c, u, v, cloth, dark) {
  shade(c, u, v, u + 0.42, v + 0.36);
  const mid = v + 0.18;
  poly(c, [P(u, v), P(u + 0.42, v), P(u + 0.42, mid, 0.4), P(u, mid, 0.4)], dark);
  poly(c, [P(u, v + 0.36), P(u + 0.42, v + 0.36), P(u + 0.42, mid, 0.4), P(u, mid, 0.4)], cloth, dark);
  poly(c, [P(u + 0.42, v), P(u + 0.42, v + 0.36), P(u + 0.42, mid, 0.4)], '#bda271');
  poly(c, [P(u + 0.42, mid - 0.07), P(u + 0.42, mid + 0.07), P(u + 0.42, mid, 0.22)], '#4a3020');
}

function house(c, level, empty, seed) {
  if (level === 0 && empty) {
    plot(c, 1, '#b89b66', 0.08);
    for (const [u, v] of [[0.14, 0.14], [0.86, 0.14], [0.86, 0.86], [0.14, 0.86]]) {
      line(c, [P(u, v), P(u, v, 0.18)], '#6b4a2b', 3);
    }
    line(c, [P(0.14, 0.14, 0.13), P(0.86, 0.14, 0.13), P(0.86, 0.86, 0.13), P(0.14, 0.86, 0.13), P(0.14, 0.14, 0.13)], '#efe3c2', 1.2);
    return;
  }
  if (level === 0) {
    plot(c, 1, '#a99a62', 0.08);
    tent(c, 0.1, 0.12, '#e8d6ab', '#c2a875');
    tent(c, 0.46, 0.5, seed % 2 ? '#d9b889' : '#e0cfa0', '#b79a68');
    oval(c, sx(0.28, 0.7), sy(0.28, 0.7), 9, 4.5, '#5a4632');
    oval(c, sx(0.28, 0.7), sy(0.28, 0.7) - 4, 3.5, 5, '#f0913a');
    oval(c, sx(0.28, 0.7), sy(0.28, 0.7) - 3, 1.8, 3, '#ffd766');
    return;
  }
  if (level === 1) {
    plot(c, 1, '#b3a06c');
    shade(c, 0.16, 0.2, 0.82, 0.76);
    box(c, 0.16, 0.2, 0.82, 0.76, 0, 0.34, '#c9a878', '#a9885c');
    for (let u = 0.26; u < 0.82; u += 0.14) line(c, [P(u, 0.76, 0), P(u, 0.76, 0.34)], 'rgba(90,55,25,.45)', 1.6);
    opening(c, 'l', 0.4, 0.76, 0.16, 0, 0.24);
    gable(c, 0.1, 0.14, 0.88, 0.82, 0.34, 0.34, THATCH, '#c9a878');
    amphora(c, 0.88, 0.84, 0, 0.8);
    return;
  }
  if (level === 2) {
    plot(c, 1, '#c3b183');
    shade(c, 0.12, 0.14, 0.86, 0.82);
    box(c, 0.12, 0.14, 0.86, 0.82, 0, 0.5, '#efe3c4', '#cdbd99');
    box(c, 0.12, 0.14, 0.861, 0.821, 0, 0.1, '#b4614a', '#94493a');
    opening(c, 'l', 0.4, 0.82, 0.16, 0, 0.3);
    opening(c, 'l', 0.18, 0.82, 0.1, 0.24, 0.38, '#56708a');
    opening(c, 'l', 0.68, 0.82, 0.1, 0.24, 0.38, '#56708a');
    opening(c, 'r', 0.36, 0.86, 0.14, 0.22, 0.38, '#46607a');
    gable(c, 0.07, 0.08, 0.92, 0.88, 0.5, 0.36, TILE, '#efe3c4');
    return;
  }
  if (level === 3) {
    plot(c, 1, '#cbbd97');
    shade(c, 0.1, 0.08, 0.9, 0.88);
    box(c, 0.1, 0.08, 0.9, 0.58, 0, 0.9, '#f2e8cc', '#cfc09d');
    for (const u of [0.18, 0.4, 0.62]) opening(c, 'l', u, 0.58, 0.1, 0.62, 0.76, '#56708a');
    for (const v of [0.18, 0.38]) opening(c, 'r', v, 0.9, 0.09, 0.56, 0.72, '#46607a');
    gable(c, 0.05, 0.03, 0.95, 0.63, 0.9, 0.3, TILE, '#f2e8cc');
    box(c, 0.1, 0.58, 0.9, 0.9, 0, 0.44, '#e7cfa8', '#c6ad86');
    for (const u of [0.18, 0.66]) opening(c, 'l', u, 0.9, 0.12, 0.14, 0.32, '#56708a');
    opening(c, 'l', 0.42, 0.9, 0.16, 0, 0.3);
    flat(c, 0.1, 0.58, 0.9, 0.9, '#b8573a', 0.44);
    line(c, [P(0.1, 0.9, 0.56), P(0.9, 0.9, 0.56), P(0.9, 0.6, 0.56)], '#f6eedb', 3);
    for (let u = 0.1; u <= 0.91; u += 0.16) line(c, [P(u, 0.9, 0.44), P(u, 0.9, 0.56)], '#f6eedb', 2);
    tree(c, 0.3, 0.74, 2, 0.36);
    return;
  }
  plot(c, 1, '#d8cdb0', 0.01);
  box(c, 0.04, 0.04, 0.96, 0.34, 0, 0.62, '#f8f0da', '#d6c8a6');
  for (const u of [0.14, 0.36, 0.58, 0.8]) opening(c, 'l', u, 0.34, 0.08, 0.3, 0.48, '#56708a');
  gable(c, 0.02, 0.01, 0.98, 0.37, 0.62, 0.28, TILE, '#f8f0da');
  box(c, 0.04, 0.34, 0.32, 0.96, 0, 0.42, '#f8f0da', '#d6c8a6');
  flat(c, 0.04, 0.34, 0.32, 0.96, '#b8502f', 0.42);
  line(c, [P(0.18, 0.34, 0.5), P(0.18, 0.96, 0.5)], '#d9744c', 9);
  opening(c, 'l', 0.12, 0.96, 0.12, 0, 0.28);
  flat(c, 0.34, 0.36, 0.95, 0.95, '#86a955');
  flat(c, 0.52, 0.52, 0.8, 0.8, '#e8dfc6');
  flat(c, 0.56, 0.56, 0.76, 0.76, '#62b0cc');
  tree(c, 0.45, 0.45, 1, 0.55);
  tree(c, 0.9, 0.5, 1, 0.55);
  for (const u of [0.42, 0.6, 0.78, 0.95]) column(c, u, 0.96, 0, 0.3);
  line(c, [P(0.34, 0.96, 0.33), P(0.97, 0.96, 0.33)], '#f6eedb', 5);
}

const BUILD = {
  well(c) {
    plot(c, 1, '#b9ab85', 0.14);
    const [x, y] = P(0.5, 0.5);
    oval(c, x + 6, y + 3, 26, 13, 'rgba(45,30,10,.25)');
    oval(c, x, y, 24, 12, '#8d867a');
    c.fillStyle = '#8d867a';
    c.fillRect(x - 24, y - 12, 48, 12);
    oval(c, x, y - 12, 24, 12, '#c3bcae');
    oval(c, x, y - 12, 17, 8.5, '#2f6f92');
    oval(c, x - 5, y - 14, 5, 2.5, '#9bd2e6');
    for (const dx of [-22, 22]) line(c, [[x + dx, y - 10], [x + dx, y - 44]], '#6b4a2b', 4);
    poly(c, [[x - 30, y - 42], [x, y - 60], [x + 30, y - 42], [x, y - 36]], '#b4553a', '#8d3a25');
  },
  farm(c, { stage = 2 }) {
    plot(c, 2, '#b08a44', 0.03);
    const tall = [5, 11, 17][stage];
    const color = ['#8fae4a', '#c9bb4e', '#eacb5c'][stage];
    for (let v = 0.2; v < 2; v += 0.22) {
      line(c, [P(0.1, v), P(1.9, v)], '#8a6429', 3);
      for (let u = 0.14; u < 1.9; u += 0.13) {
        if (u < 0.95 && v < 0.85) continue;
        const [x, y] = P(u, v);
        line(c, [[x, y], [x + 1.5, y - tall]], color, 2.4);
        if (stage) oval(c, x + 1.8, y - tall - 2, 1.8, 3.4, stage === 2 ? '#f6dc7a' : '#d8cc62');
      }
    }
    shade(c, 0.12, 0.14, 0.86, 0.74);
    box(c, 0.12, 0.14, 0.86, 0.74, 0, 0.42, '#e9dcba', '#c5b48c');
    opening(c, 'l', 0.36, 0.74, 0.2, 0, 0.3);
    gable(c, 0.07, 0.08, 0.92, 0.8, 0.42, 0.34, WOODROOF, '#e9dcba');
    for (const [u, v] of [[1.05, 0.3], [1.22, 0.42]]) {
      const [x, y] = P(u, v);
      oval(c, x, y - 7, 9, 10, '#d9b84e');
      line(c, [[x - 7, y - 8], [x + 7, y - 8]], '#9a7b30', 2);
    }
    line(c, [P(0.05, 1.97, 0.12), P(1.97, 1.97, 0.12), P(1.97, 0.05, 0.12)], '#7a5630', 2.5);
  },
  granary(c) {
    plot(c, 2, '#bcae8a', 0.03);
    shade(c, 0.16, 0.16, 1.8, 1.6);
    box(c, 0.14, 0.14, 1.82, 1.62, 0, 0.18, '#b3a58a', '#938670', '#cabd9f');
    box(c, 0.24, 0.24, 1.72, 1.5, 0.18, 0.82, '#d7b783', '#b4955f');
    for (let u = 0.34; u < 1.72; u += 0.2) line(c, [P(u, 1.5, 0.18), P(u, 1.5, 0.82)], 'rgba(100,62,25,.4)', 2);
    opening(c, 'l', 0.5, 1.5, 0.26, 0.18, 0.62);
    opening(c, 'l', 1.16, 1.5, 0.26, 0.18, 0.62);
    opening(c, 'r', 0.7, 1.72, 0.3, 0.18, 0.62);
    gable(c, 0.14, 0.12, 1.82, 1.62, 0.82, 0.62, WOODROOF, '#d7b783');
    for (const [u, v] of [[0.4, 1.8], [0.58, 1.84], [0.5, 1.72], [1.86, 0.5], [1.88, 0.72]]) sack(c, u, v);
  },
  market(c) {
    plot(c, 1, '#d3c39b', 0.02);
    const stall = (u, v, color) => {
      for (const [du, dv] of [[0, 0], [0.34, 0]]) line(c, [P(u + du, v + dv), P(u + du, v + dv, 0.46)], '#6b4a2b', 2.5);
      box(c, u, v + 0.04, u + 0.34, v + 0.26, 0, 0.18, '#a97c4a', '#8a6138', '#c49a60');
      for (let i = 0; i < 3; i++) oval(c, ...P(u + 0.07 + i * 0.1, v + 0.15, 0.22), 4, 3.5, ['#d9542f', '#e2b23c', '#6d9a3a'][i]);
      for (let i = 0; i < 4; i++) {
        const a = u + (i * 0.34) / 4;
        poly(c, [P(a, v, 0.52), P(a + 0.085, v, 0.52), P(a + 0.085, v + 0.3, 0.38), P(a, v + 0.3, 0.38)], i % 2 ? '#f4ecd8' : color);
      }
      for (const du of [0, 0.34]) line(c, [P(u + du, v + 0.3), P(u + du, v + 0.3, 0.38)], '#6b4a2b', 2.5);
    };
    stall(0.1, 0.08, '#b8472f');
    stall(0.56, 0.2, '#3f7d8f');
    stall(0.14, 0.56, '#c28a2c');
    amphora(c, 0.66, 0.78);
    amphora(c, 0.8, 0.7);
    sack(c, 0.78, 0.86);
  },
  temple(c) {
    plot(c, 2, '#d5cbb0', 0.02);
    shade(c, 0.14, 0.14, 1.86, 1.86);
    box(c, 0.12, 0.12, 1.88, 1.88, 0, 0.12, '#cfc4a8', '#aea389', '#e3dac0');
    box(c, 0.22, 0.22, 1.78, 1.68, 0.12, 0.26, '#d9cfb4', '#b9ae94', '#ece4cc');
    box(c, 0.34, 0.32, 1.66, 1.2, 0.26, 1.04, '#efe6cd', '#c9bc9c');
    opening(c, 'l', 0.84, 1.2, 0.32, 0.26, 0.78);
    for (let v = 0.34; v < 1.3; v += 0.3) column(c, 1.68, v, 0.26, 1.02);
    for (let i = 0; i < 5; i++) column(c, 0.34 + i * 0.335, 1.56, 0.26, 1.02);
    box(c, 0.26, 0.24, 1.76, 1.64, 1.02, 1.14, '#f6eedb', '#d3c6a6');
    gable(c, 0.22, 0.2, 1.8, 1.68, 1.14, 0.46, TILE, '#f6eedb');
    oval(c, ...P(1.8, 0.94, 1.3), 4.5, 6.5, '#e8c45a');
    oval(c, ...P(1.8, 0.94, 1.66), 3.5, 5, '#e8c45a');
    box(c, 1.62, 1.72, 1.82, 1.9, 0.12, 0.34, '#d6ccb2', '#b4a98f', '#8d8478');
  },
  claypit(c) {
    plot(c, 1, '#b98d5c', 0.02);
    flat(c, 0.14, 0.14, 0.78, 0.78, '#99673e');
    flat(c, 0.24, 0.24, 0.68, 0.68, '#7d5030');
    flat(c, 0.34, 0.34, 0.58, 0.58, '#5f3a22');
    for (const [u, v, s] of [[0.84, 0.24, 1.2], [0.86, 0.46, 0.9], [0.2, 0.86, 1]]) {
      const [x, y] = P(u, v);
      poly(c, [[x - 13 * s, y], [x, y - 15 * s], [x + 13 * s, y], [x, y + 5 * s]], '#c87a4c');
      poly(c, [[x, y - 15 * s], [x + 13 * s, y], [x, y + 5 * s]], '#a65f39');
    }
    line(c, [P(0.66, 0.8), P(0.8, 0.66, 0.4)], '#6b4a2b', 3);
    line(c, [P(0.62, 0.84), P(0.7, 0.76)], '#9a958a', 8);
  },
  pottery(c) {
    plot(c, 1, '#c2ad84', 0.02);
    shade(c, 0.08, 0.1, 0.56, 0.62);
    box(c, 0.08, 0.1, 0.56, 0.62, 0, 0.44, '#e6d3ac', '#c2ac84');
    opening(c, 'l', 0.22, 0.62, 0.18, 0, 0.3);
    gable(c, 0.04, 0.05, 0.6, 0.67, 0.44, 0.3, TILE, '#e6d3ac');
    const [x, y] = P(0.76, 0.42);
    oval(c, x, y, 20, 10, '#8e5034');
    c.beginPath();
    c.ellipse(x, y, 20, 26, 0, Math.PI, TAU);
    c.fillStyle = '#b0673f';
    c.fill();
    oval(c, x + 6, y - 6, 6, 7, '#3c2014');
    oval(c, x + 6, y - 4, 3, 4, '#f0913a');
    for (const [u, v] of [[0.3, 0.84], [0.46, 0.86], [0.62, 0.8], [0.78, 0.74]]) amphora(c, u, v);
  },
  forum(c) {
    plot(c, 2, '#ddd2b4', 0.01);
    for (let i = 1; i < 8; i++) {
      line(c, [P(i / 4, 0.05), P(i / 4, 1.95)], '#c6b998', 1);
      line(c, [P(0.05, i / 4), P(1.95, i / 4)], '#c6b998', 1);
    }
    box(c, 0.06, 0.06, 1.94, 0.3, 0, 0.66, '#eee3c6', '#c8b996');
    box(c, 0.06, 0.3, 0.3, 1.94, 0, 0.66, '#eee3c6', '#c8b996');
    for (let i = 0; i < 6; i++) column(c, 0.46 + i * 0.28, 0.52, 0, 0.6);
    for (let i = 0; i < 6; i++) column(c, 0.52, 0.46 + i * 0.28, 0, 0.6);
    box(c, 0.02, 0.02, 1.96, 0.6, 0.6, 0.7, '#f4ecd6', '#d2c3a0', '#b8573a');
    box(c, 0.02, 0.6, 0.6, 1.96, 0.6, 0.7, '#f4ecd6', '#d2c3a0', '#b8573a');
    shade(c, 1.1, 1.1, 1.42, 1.42);
    box(c, 1.08, 1.08, 1.42, 1.42, 0, 0.3, '#cfc4a8', '#a99e84', '#e3dac0');
    const [x, y] = P(1.25, 1.25, 0.3);
    poly(c, [[x - 6, y], [x - 4, y - 24], [x + 4, y - 24], [x + 6, y]], '#c99b3c');
    oval(c, x, y - 29, 5, 5, '#e8c45a');
    line(c, [[x + 3, y - 20], [x + 13, y - 34]], '#e8c45a', 3);
    for (const [u, v] of [[1.8, 0.9], [0.9, 1.8]]) tree(c, u, v, 1, 0.6);
  },
  garden(c) {
    plot(c, 1, '#7fa24c', 0.03);
    flat(c, 0.42, 0.06, 0.58, 0.94, '#e0d0a2');
    flat(c, 0.06, 0.42, 0.94, 0.58, '#e0d0a2');
    for (const [u, v] of [[0.24, 0.24], [0.76, 0.24], [0.24, 0.76], [0.76, 0.76]]) {
      for (let i = 0; i < 7; i++) {
        oval(c, ...P(u - 0.12 + noise(u, i, v) * 0.24, v - 0.12 + noise(v, i, u) * 0.24, 0.03), 2.4, 2.4, i % 2 ? '#e4657a' : '#f3d864');
      }
    }
    tree(c, 0.22, 0.22, 1, 0.62);
    const [x, y] = P(0.5, 0.5);
    oval(c, x, y, 15, 7.5, '#e9e0c8');
    oval(c, x, y - 1, 10, 5, '#62b0cc');
    line(c, [[x, y - 2], [x, y - 13]], '#dff4fb', 2);
    tree(c, 0.78, 0.24, 2, 0.5);
    tree(c, 0.24, 0.78, 2, 0.5);
    tree(c, 0.78, 0.78, 1, 0.62);
  },
};

export function building(c, type, { level = 0, empty = false, stage = 2, seed = 0, links = 10 } = {}) {
  if (type === 'road') road(c, links);
  else if (type === 'house') house(c, level, empty, seed);
  else BUILD[type]?.(c, { stage });
}

/** Bewegte Zutaten über dem fertigen Bild: Rauch, Altarfeuer, Fahnen, Wellen. */
export function lively(c, type, t) {
  if (type === 'pottery') {
    const [x, y] = P(0.76, 0.42);
    for (let i = 0; i < 4; i++) {
      const rise = (t * 0.35 + i / 4) % 1;
      oval(c, x - 2 + rise * 18 + Math.sin(t + i * 2) * 2, y - 30 - rise * 46, 4 + rise * 9, 3.5 + rise * 7,
        `rgba(236,232,220,${0.6 * (1 - rise)})`);
    }
  } else if (type === 'temple') {
    const flick = Math.sin(t * 11) * 1.2 + Math.sin(t * 17);
    const [x, y] = P(1.72, 1.81, 0.36);
    oval(c, x, y - 6, 9, 9, 'rgba(255,190,80,.22)');
    oval(c, x, y - 6 - flick / 2, 4, 7 + flick, '#f0913a');
    oval(c, x, y - 4, 2, 4 + flick / 2, '#ffdc70');
  } else if (type === 'forum') {
    for (const [u, v] of [[1.85, 0.16], [0.16, 1.85]]) {
      const [x, y] = P(u, v, 0.7);
      line(c, [[x, y], [x, y - 30]], '#6b4a2b', 2);
      const wave = Math.sin(t * 4 + u) * 2.5;
      poly(c, [[x, y - 30], [x + 9, y - 28 + wave], [x + 18, y - 30 + wave / 2], [x + 18, y - 19 + wave / 2],
        [x + 9, y - 17 + wave], [x, y - 19]], '#a8392a');
    }
  } else if (type === 'well') {
    const [x, y] = P(0.5, 0.5);
    const ring = (t * 0.6) % 1;
    c.beginPath();
    c.ellipse(x, y - 12, 4 + ring * 12, 2 + ring * 6, 0, 0, TAU);
    c.strokeStyle = `rgba(210,240,255,${0.7 * (1 - ring)})`;
    c.lineWidth = 1.2;
    c.stroke();
  }
}

// --- Figuren ------------------------------------------------------------------

const TUNICS = ['#d9d2bd', '#b8472f', '#4f7d8c', '#c99a3a', '#7d8f4a'];
const DRESS = {
  carrier: '#9c6b3f', vendor: '#4f7d8c', collector: '#7a2f55', priest: '#f4f0e4',
  bearer: '#5f86a8', farmer: '#b58a3c',
};

/** Figur mit den Füßen im Ursprung, etwa 26 Einheiten hoch. facing: -1 links, 1 rechts. */
export function figure(c, w, facing) {
  const swing = Math.sin(w.phase) * 3.6;
  const color = DRESS[w.kind] ?? TUNICS[(w.tone ?? 0) % TUNICS.length];
  oval(c, 1, 0, 7, 3, 'rgba(30,20,5,.3)');
  line(c, [[-2, -9], [-2 + swing, 0]], '#8a5a3a', 2.8);
  line(c, [[2, -9], [2 - swing, 0]], '#8a5a3a', 2.8);
  poly(c, [[-4, -20], [4, -20], [6, -7], [-6, -7]], color, 'rgba(40,20,5,.55)');
  if (w.kind === 'collector' || w.kind === 'priest') line(c, [[-4, -19], [5, -9]], w.kind === 'priest' ? '#b8472f' : '#e8c45a', 2);
  oval(c, 0, -24, 4, 4.2, '#e0ac82');
  oval(c, -facing * 0.8, -26, 4, 2.6, w.kind === 'priest' ? '#f4f0e4' : '#4a3020');
  if (w.kind === 'farmer') {
    oval(c, 0, -27, 7.5, 2.6, '#e6cd7a');
    line(c, [[facing * 4, -15], [facing * 12, -3]], '#6b4a2b', 2);
  } else if (w.kind === 'bearer' || w.load === 'pots') {
    oval(c, -facing * 6, -21, 3.6, 6, '#b8663c');
  } else if (w.load === 'grain') {
    oval(c, -facing * 5.5, -20, 6, 6.5, '#d8bd80');
  } else if (w.load === 'clay') {
    oval(c, -facing * 5.5, -19, 6, 5.5, '#b5653c');
  } else if (w.kind === 'vendor') {
    oval(c, facing * 7, -10, 4.5, 3.5, '#a97c4a');
    oval(c, facing * 7, -13, 3, 2, '#d9542f');
  }
}
