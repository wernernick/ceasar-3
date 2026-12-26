// Colonia Aurelia – Missionen. Nur Daten und reine Funktionen, kein DOM.
//
// Nutzung
//   startLevel(state, level)                       aus state.js
//   const goals = goalStatus(level, city, info)    info = analyze(city) aus engine.js
//   if (isWon(goals)) recordVictory(state)         aus state.js
//   isUnlocked(state, index)                       Mission wählbar?
//
// Karten: eine Zeile je Kartenzeile, Zeichen siehe TERRAIN in config.js.

import { HOUSE_LEVELS } from './config.js';

const level = ({ rows, ...def }) => Object.freeze({
  ...def, size: rows.length, terrain: rows.join(''), goals: Object.freeze(def.goals),
});

export const LEVELS = Object.freeze([
  level({
    id: 'tiber-furt', name: 'Die ersten Dächer', money: 1200,
    text: 'Ein paar Familien lagern am See. Lege eine Straße an, weise Wohnplätze aus und grabe Brunnen in ihrer Nähe.',
    goals: { population: 80 },
    rows: [
      '....ttt..ttt..tttt..',
      '...ttttt.ttt...ttt..',
      '..~~~~t...r...t.t...',
      '.~~~~t....rr........',
      '.~~~~~...........ttt',
      '..~~~~..........tttt',
      '..~~~...........t.t.',
      '...~..............t.',
      '..rr................',
      '.rrr................',
      '.rrr................',
      '...............f....',
      '..............ffff..',
      '..ttt........fffff..',
      '.ttttt.......ffffff.',
      '..ttt........ffffff.',
      '....t........fffff..',
      '..............tff...',
      '..............ttt...',
      '....................',
    ],
  }),
  level({
    id: 'kornfeld', name: 'Brot für die Siedlung', money: 1400,
    text: 'Am Fluss liegt gutes Ackerland. Ein Hof erntet, ein Speicher lagert, ein Markt verteilt. Ein Forum zieht die Steuern ein.',
    goals: { population: 300, houses: { level: 2, count: 16 } },
    rows: [
      '~~.....ffff.........',
      '.~~...ffffff..tt.t..',
      '.~~...ffffff..tttt..',
      '.~~..ffffffff.ttt...',
      '..~~.fffffff...t....',
      '..~~tffffff.........',
      '..~~t.ffff..........',
      '.tt~~...............',
      '...~~...............',
      '...~~...............',
      '....~~..............',
      '....~~..............',
      '....~~..............',
      '..r~~..........ff...',
      '..r~~.........ffft..',
      '...~~........ffffff.',
      '...~~........ffffff.',
      '..~~.........ffffff.',
      '..~~t..r.....tffff..',
      '.~~tt.rrr...ttff....',
    ],
  }),
  level({
    id: 'suedufer', name: 'Tempel am Südufer', money: 1600,
    text: 'Die Menschen wollen mehr als Brot. Wo ein Tempel steht, wachsen Stadthäuser.',
    goals: { population: 450, houses: { level: 3, count: 12 }, money: 500 },
    rows: [
      'ttt.....................',
      't.............t.........',
      't............ttt........',
      'tt..........ttttr.......',
      'tt...rrr.....ttrrr......',
      'tt...r..........r.......',
      '.t......................',
      '........................',
      '.....................ttt',
      '.....................ttt',
      '.....................ttt',
      '...t.t..................',
      '...ffff..........ff.....',
      't..ffffff.......fffff...',
      'ttfffffff......fffffff..',
      'ttfffffff......fffffff..',
      't.ffffff.......fffffff..',
      't..ffffff..~~~.fffffft..',
      '...ffff~~~~~~~~~~ffff...',
      '.....~~~~~~...~~~~~~....',
      '.~~~~~~..........~~~~~~~',
      '~~~~~...............~~~~',
      '~.......................',
      '........................',
    ],
  }),
  level({
    id: 'toepferviertel', name: 'Das Töpferviertel', money: 1800,
    text: 'Villen verlangen Geschirr und Gärten. Grabe Ton am Wasser und baue eine Töpferei.',
    goals: { population: 600, houses: { level: 4, count: 10 }, money: 1000 },
    rows: [
      '....rttt...ffff.~~......',
      '....r.tt.fffffff~~......',
      '....ttt..fffffff.~~.....',
      '...tttt.ffffffff.~~.....',
      '....ttt..ffffff..~~.....',
      'tt...tt..ffffff...~~....',
      'ttt........fff....~~t...',
      'tttt..............~~ttt.',
      'ttt................~~ttt',
      't..................~~ttt',
      '...................~~...',
      '...................~~...',
      '....................~~..',
      '....................~~..',
      '...................~~...',
      '...................~~...',
      '....fff............~~...',
      '...ffffff..........~~...',
      '..fffffff.....ttt.~~....',
      '..fffffff.....ttt.~~....',
      '..fffffff.....tt..~~....',
      '...ffffff........~~.....',
      'tttffffft..rr....~~.....',
      'ttt...ttt.rr.....~~.....',
    ],
  }),
  level({
    id: 'seenland', name: 'Die Provinzstadt', money: 2000,
    text: 'Zwei Gewässer, weites Land. Mehrere Viertel brauchen jeweils eigene Dienste.',
    goals: { population: 1200, houses: { level: 4, count: 25 }, money: 2500 },
    rows: [
      '................t...........',
      '...............ttt..........',
      '......r........ttt..........',
      '.....rrr....~~~tt...........',
      '......r..~~~~~~~~~~..tttr...',
      '....r.~~~~~~t..~~~~~~tttt...',
      '..~~~~~~~rttt......~~~~~~...',
      '~~~~~~.f...tt........~~~~~~~',
      '~~..ffff............fffff~~~',
      '.fffffffff.........fffffff..',
      '..ffffffff.........fffffff..',
      '.fffffffff........fffffffff.',
      '..fffffff.........ffffffff..',
      '..fffffff.........ffffffff..',
      '..fffff.............fffff...',
      '..ttff.f..............ftt.t.',
      '.......................tt.tt',
      '..........................tt',
      '...........................t',
      '.......................~~..t',
      '.......fffff.........~~~~...',
      '.....ffffff.....tttt.~~~~~~.',
      '.....fffffff....tttt.~~~~~~.',
      '....fffffffff....ttt~~~~~~..',
      '....fffffffff.....t...~~~~..',
      '.....ffffffff.....t.tr~r~rtt',
      '.....f.ffff........tt.r..ttt',
      '........f.........ttt....ttt',
    ],
  }),
  level({
    id: 'aurelia', name: 'Colonia Aurelia', money: 2500,
    text: 'Der Senat erwartet eine Stadt, die ihren Namen verdient.',
    goals: { population: 1800, houses: { level: 4, count: 55 }, money: 20000 },
    rows: [
      '....tt.~~~rr............ttt.....',
      '...ttt.~~~ffffff.......ttttt....',
      '...ttt.~~~ffffff....rr..tttt~...',
      '......~~~.ffffffff..rrr..t~~~...',
      '.....r~~~ffffffff...rr..~~~~~~..',
      '......~~~fffffffff.......~~~~~..',
      '.....~~~tfffffffff.......~~~~~..',
      '.....~~~tfffffffff.......~~~~...',
      '.....~~~t..ffffff..........~....',
      '....~~~tt.t.fff.................',
      '....~~~ttt......................',
      '....~~~ttt.................f....',
      '.....~~~.................ffff...',
      '.....~~~................ffffff..',
      '.....~~~................fffffff.',
      '.....~~~................fffffff.',
      '....tt~~~...............fffffff.',
      '....tt~~~................fffff..',
      '....ttt~~~................ffff..',
      '.......~~~......................',
      '.......~~~...............rr.....',
      '.......~~~...............rrr....',
      '......tt~~~..............rfff...',
      '.....ttt~~~ff...........ffffftt.',
      '......tt~~~ffff.....t.fffffffff.',
      '.......~~~ffffff....ttfffffffff.',
      '....tt.~~~fffffff..tttfffffffff.',
      '....ttt~~~fffffff...ttffffffff..',
      '...ttt~~~fffffff......ffffffff..',
      '.....t~~~ffffffff.......fffff...',
      '.....t~~~ffffffff.......fff.....',
      '.....~~~r...ff..................',
    ],
  }),
]);

export const levelById = (id) => LEVELS.find((l) => l.id === id) ?? null;

/** Die erste Mission ist offen, jede weitere nach Abschluss der vorigen. */
export function isUnlocked(state, index) {
  if (index === 0) return true;
  const previous = LEVELS[index - 1];
  return Boolean(previous && Object.hasOwn(state.completed, previous.id));
}

/**
 * Stand der Ziele: [{ id, label, have, need, done }]. Häuser zählen ab der
 * verlangten Stufe aufwärts.
 */
export function goalStatus(mission, city, info) {
  const { population, houses, money } = mission.goals;
  const list = [];
  const add = (id, label, have, need) => list.push({ id, label, have, need, done: have >= need });
  if (population) add('population', 'Einwohner', info.population, population);
  if (houses) {
    const have = info.houses.slice(houses.level).reduce((sum, n) => sum + n, 0);
    const name = HOUSE_LEVELS[houses.level].name;
    const best = houses.level === HOUSE_LEVELS.length - 1;
    add('houses', `Wohnhäuser: ${name}${best ? '' : ' oder besser'}`, have, houses.count);
  }
  if (money) add('money', 'Denare in der Kasse', Math.floor(city.money), money);
  return list;
}

export const isWon = (goals) => goals.length > 0 && goals.every((g) => g.done);
