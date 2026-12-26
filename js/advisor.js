// Colonia Aurelia – Berater: genau ein nächster Rat, das Wichtigste zuerst.
// Reine Funktion, kein DOM, nichts wird gespeichert. Die geführte erste Mission
// ergibt sich allein aus dem Zustand der Stadt.
//
// advice(city, info, level) -> { id, text, tool?, building? }
//   info = analyze(city), level = Mission oder freies Spiel aus levels.js.
//   id: bleibt gleich, solange der Rat derselbe ist (z. B. nur bei Wechsel einblenden).
//   tool: passendes Werkzeug (Gebäudetyp), building: id eines Gebäudes zum Hinspringen.
//   Ist ein Bau zu teuer, heißt der Rat 'save' und hat kein tool.

import {
  TERRAIN, BUILDINGS, HOUSE_LEVELS, PRODUCTION, RULES, SETTINGS, TRADE,
} from './config.js';
import { houseStatus, createIndex } from './engine.js';
import { goalStatus } from './levels.js';

const TOP_LEVEL = HOUSE_LEVELS.length - 1;
const FIRST_HOUSES = 8;          // so viele Wohnplätze, bevor Betriebe sinnvoll sind
const DEFAULT_LEVEL = 3;         // Stadthaus: trägt sich über Steuern, wenn kein Ziel mehr verlangt
const DEBT_MONTHS = 6;           // so weit voraus warnt der Berater vor leerer Kasse

/** Was bei Schulden zuerst weicht: [Gebäude, so viele bleiben stehen]. */
const CUTS = [['theatre', 0], ['baths', 0], ['temple', 0], ['harbour', 1], ['granary', 1], ['market', 1], ['pottery', 0], ['claypit', 0]];

/** Dienste, die ein einzelnes Gebäude im Umkreis erfüllt. */
const SERVICE_ADVICE = {
  water:   ['well', 'Hier fehlt Wasser. Setze einen Brunnen in die Nähe der Häuser.'],
  faith:   ['temple', 'Die Bürger wünschen sich einen Tempel in der Nähe.'],
  beauty:  ['garden', 'Ein Garten nebenan macht dieses Viertel schöner.'],
  bath:    ['baths', 'Eine Therme in der Nähe lässt Villen weiter aufsteigen.'],
  culture: ['theatre', 'Ein Theater in der Nähe fehlt noch zum Palast.'],
};

/**
 * Findet, wo noch gebaut werden kann. Das Geld zählt nicht. Plätze mit Straßenpflicht
 * müssen über freie Felder mit dem Straßennetz zu verbinden sein.
 * near: nur Plätze, von denen aus der Dienst dieses Haus erreicht.
 */
function spotFinder(city) {
  const { size, terrain } = city.map;
  const index = createIndex(city);
  const id = (x, y) => (x >= 0 && y >= 0 && x < size && y < size ? TERRAIN[terrain[y * size + x]].id : null);
  const reachable = new Set();
  index.forEach((b, cell) => { if (b?.type === 'road') reachable.add(cell); });
  for (const cell of reachable) {              // wächst während der Schleife
    const x = cell % size;
    const y = Math.floor(cell / size);
    for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) {
      const next = ny * size + nx;
      if (!index[next] && BUILDINGS.road.on.includes(id(nx, ny))) reachable.add(next);
    }
  }
  const fits = (def, x, y) => {
    let shore = !def.nextTo;
    let access = !def.road;
    for (let cy = y; cy < y + def.size; cy++) {
      for (let cx = x; cx < x + def.size; cx++) {
        if (index[cy * size + cx] || !def.on.includes(id(cx, cy))) return false;
        for (const [nx, ny] of [[cx + 1, cy], [cx - 1, cy], [cx, cy + 1], [cx, cy - 1]]) {
          if (nx >= x && ny >= y && nx < x + def.size && ny < y + def.size) continue;
          const ground = id(nx, ny);
          if (ground === null) continue;
          shore ||= ground === def.nextTo;
          access ||= reachable.has(ny * size + nx);
        }
      }
    }
    return shore && access;
  };
  return (type, near = null) => {
    const def = BUILDINGS[type];
    const from = (v) => (near ? Math.max(0, v - def.radius - def.size + 1) : 0);
    const to = (v) => Math.min(size - def.size, near ? v + def.radius : size);
    for (let y = from(near?.y); y <= to(near?.y); y++) {
      for (let x = from(near?.x); x <= to(near?.x); x++) if (fits(def, x, y)) return true;
    }
    return false;
  };
}

export function advice(city, info, level) {
  const goals = level?.goals ?? {};
  const status = goalStatus({ goals }, city, info);
  const free = status.length === 0;
  const all = city.buildings;
  const houses = all.filter((b) => b.type === 'house');
  const entryOf = (b) => info.buildings.get(b.id);
  const count = (type) => all.filter((b) => b.type === type).length;
  const hasSpot = spotFinder(city);
  const net = info.taxes - info.upkeep + info.trade.income - info.trade.cost;

  const say = (id, text, extra = {}) => ({ id, text, ...extra });
  /** Rat zum Bauen, zum Sparen, wenn das Geld fehlt, oder null ohne freien Platz. */
  const build = (type, text, building) => {
    const { name, cost, upkeep } = BUILDINGS[type];
    if (type !== 'road' && !hasSpot(type)) return null;
    const at = building ? { building: building.id } : {};
    // Erst bauen, wenn der Unterhalt ein Jahr lang gedeckt ist. Forum, Brunnen und Tempel
    // bringen selbst höhere Steuern.
    const burden = ['forum', 'well', 'temple'].includes(type) ? 0
      : upkeep * (city.settings?.upkeep ?? SETTINGS.upkeep.default);
    const covered = city.money - cost + 12 * (net - burden) >= 0;
    if (city.money >= cost && !covered && burden > 0) {
      return moreHouses(`${name} kostet Unterhalt. Erst braucht es mehr Steuerzahler.`);
    }
    if (city.money >= cost) return say(type, text, { tool: type, ...at });
    if (net > 0) return say('save', `Spare auf: ${name} für ${cost} Denare. ${text}`, at);
    return say('broke', 'Es kommt kein Geld herein. Reiße ab, was du nicht brauchst, oder starte neu.');
  };
  /** Betriebe brauchen Leute; ohne freie Arbeiter erst mehr Wohnplätze. */
  const staffed = (type, text, building) => {
    const spare = info.workforce - info.employed;
    if (spare >= BUILDINGS[type].workers * RULES.minStaff) return build(type, text, building);
    return moreHouses('Für neue Betriebe fehlen Arbeiter.');
  };
  const moreHouses = (reason) => {
    const filling = houses.find((b) => entryOf(b).connected
      && b.residents < HOUSE_LEVELS[b.level].capacity);
    // Erst abwarten, wenn schon viele Häuser noch Platz haben.
    const room = houses.reduce((sum, b) => sum + HOUSE_LEVELS[b.level].capacity - b.residents, 0);
    if (filling && room > 20 + info.population / 4) {
      return say('wait', `${reason} Es ziehen noch Bürger zu, lass die Zeit laufen.`);
    }
    return build('house', `${reason} Weise neue Wohnplätze an einer Straße aus.`);
  };

  // --- Grundlagen ---------------------------------------------------------------
  if (count('road') === 0) return build('road', 'Ziehe zuerst eine Straße. An ihr wächst deine Stadt.');
  if (houses.length === 0) {
    return build('house', 'Weise Wohnplätze direkt neben der Straße aus.')
      ?? say('full', 'An der Straße ist kein Platz für Häuser. Verlängere sie auf freies Land.', { tool: 'road' });
  }
  const loose = all.find((b) => entryOf(b)?.problem === 'road');
  if (loose) {
    return build('road', `${BUILDINGS[loose.type].name} ohne Anschluss: Führe eine Straße bis an die Kante.`, loose);
  }
  const lonely = all.find((b) => entryOf(b)?.problem === 'residents');
  if (lonely && info.population > 0) {
    return build('road', `${BUILDINGS[lonely.type].name} erreicht keine Bürger. Verbinde die Straße mit einem Wohnviertel.`, lonely);
  }

  // --- Was gerade gebraucht wird ---------------------------------------------------
  // Missionen verlangen nur, was ihre Ziele brauchen; im freien Spiel geht es bis ganz oben.
  const target = free ? TOP_LEVEL : goals.houses?.level ?? DEFAULT_LEVEL;
  const wanted = HOUSE_LEVELS[target].needs;
  const lacks = (b, need) => (wanted.includes(need) || HOUSE_LEVELS[b.level].needs.includes(need))
    && houseStatus(info, b).missing.includes(need);
  const lacking = (need) => houses.find((b) => lacks(b, need));
  // Ist rundum alles zugebaut, geht es woanders weiter statt mit einem unmöglichen Rat.
  const service = (need) => {
    const [type, text] = SERVICE_ADVICE[need];
    const house = houses.find((b) => lacks(b, need) && hasSpot(type, b));
    return house ? staffed(type, text, house) : null;
  };
  const untaxed = houses.filter((b) => !entryOf(b).taxed);

  const water = service('water');
  if (water) return water;
  if (city.money + DEBT_MONTHS * net < 0) {
    if (untaxed.length > 0 && city.money >= BUILDINGS.forum.cost) {
      const next = staffed('forum', 'Die Kasse leert sich. Ein Forum zieht Steuern ein.', untaxed[0]);
      if (next) return next;
    }
    if (city.money >= BUILDINGS.house.cost && !lacking('food')) {
      const next = moreHouses('Der Unterhalt übersteigt die Einnahmen.');
      if (next) return next;
    }
    // Im Minus kauft auch der Hafen nichts mehr ein: Teures abstoßen, bevor alles hungert.
    const cut = city.money < 0 && CUTS.find(([type, keep]) => count(type) > keep);
    if (cut) {
      const { name, upkeep } = BUILDINGS[cut[0]];
      return say('cut', `Die Stadt macht Schulden. Reiße ab, was am ehesten entbehrlich ist: ${name}, ${upkeep} Denare Unterhalt.`,
        { tool: 'demolish', building: all.filter((b) => b.type === cut[0]).at(-1).id });
    }
    return say('debt', 'Der Unterhalt frisst die Kasse auf. Baue nichts Neues und warte auf mehr Bürger.');
  }
  const firstHouses = Math.max(FIRST_HOUSES, target === 1 ? goals.houses?.count ?? 0 : 0);
  if (houses.length < firstHouses) {
    const next = build('house', `Baue weitere Wohnplätze: ${houses.length} von ${firstHouses}.`);
    if (next) return next;
  }

  if (target >= 2) {
    const idle = all.find((b) => entryOf(b)?.problem === 'workers');
    const taxFree = untaxed.length > 3 && untaxed.find((b) => hasSpot('forum', b));
    for (const step of [
      () => idle && moreHouses(`${BUILDINGS[idle.type].name}: Es fehlen Arbeiter.`),
      () => count('forum') === 0 && staffed('forum', 'Ein Forum zieht Steuern ein. Baue es mitten ins Wohnviertel.', untaxed[0]),
      () => count('temple') === 0 && info.houses[2] >= FIRST_HOUSES && service('faith'),
      feed,
      () => taxFree && staffed('forum', 'Diese Häuser zahlen keine Steuern. Ein weiteres Forum hilft.', taxFree),
      () => service('faith'), supplyGoods, () => service('beauty'),
      () => service('bath'), () => service('culture')]) {
      const next = step();
      if (next) return next;
    }
  }

  // --- Ziele ------------------------------------------------------------------------
  const open = (id) => status.find((g) => g.id === id && !g.done);
  if (open('houses')) {
    // Häuser, die das Ziel erreicht haben oder denen dafür gerade nichts fehlt.
    const promising = houses.filter((b) => b.level >= target
      || houseStatus(info, b).missing.every((need) => need === 'residents')).length;
    if (promising < goals.houses.count) {
      const next = moreHouses(`Für das Ziel „${HOUSE_LEVELS[target].name}“ braucht es ein neues Viertel mit Platz für alles Nötige.`)
        ?? makeRoom();
      if (next) return next;
    }
  }
  if (open('population')) {
    const next = moreHouses('Für das Ziel fehlen Einwohner.');
    if (next) return next;
  }
  if (open('trade')) {
    const next = exportGoods();
    if (next) return next;
  }
  if (open('grain')) {
    const next = info.grainCapacity < goals.grain * 1.2
      ? staffed('granary', 'Für den Vorrat brauchst du mehr Speicher.')
      : farmYield() <= info.consumption.grain * 1.1 ? moreGrain('Für den Vorrat muss mehr Getreide her.') : null;
    if (next) return next;
  }
  const waiting = status.find((g) => !g.done);
  const crowded = 'Es ist kein Platz mehr. Rode Wald oder reiße Entbehrliches ab.';
  if (waiting && !hasSpot('house')) return say('full', crowded);
  if (waiting) return say('wait', `Alles läuft. Lass die Zeit laufen, bis das Ziel erreicht ist: ${waiting.label}.`);
  if (free) return moreHouses('Deine Stadt ist gut versorgt und kann wachsen.') ?? makeRoom() ?? say('full', crowded);
  return say('done', 'Alle Ziele sind erreicht. Baue weiter oder wähle die nächste Mission.');

  // --- Nahrung, Waren, Handel ----------------------------------------------------------

  function port() {
    return all.find((b) => b.type === 'harbour');
  }

  /** Getreide je Monat aller Höfe, voll besetzt und ohne Ereignisse. */
  function farmYield() {
    return count('farm') * PRODUCTION.farm.amount / PRODUCTION.farm.months;
  }

  function moreGrain(reason) {
    if (hasSpot('farm')) {
      return staffed('farm', `${reason} Baue einen Weizenhof auf Ackerland.`);
    }
    if (count('harbour') === 0) return staffed('harbour', `${reason} Baue am Wasser einen Hafen, um es einzukaufen.`);
    if (city.trade.grain !== 'buy') {
      return say('buy-grain', `${reason} Stelle im Hafen Getreide auf Einkauf.`, { building: port().id });
    }
    if (count('granary') * RULES.granaryCapacity / 4 < info.population * grainNeed()) {
      return staffed('granary', `${reason} Mit einem weiteren Speicher kaufst du mehr auf Vorrat.`);
    }
    return staffed('harbour', `${reason} Ein weiterer Hafen bringt mehr Schiffe.`);
  }

  function grainNeed() {
    return RULES.grainPerResident * (city.settings?.appetite ?? SETTINGS.appetite.default);
  }

  function feed() {
    const need = info.population * grainNeed();
    const supply = farmYield() + Math.max(0, info.trade.amounts.grain ?? 0);
    if (count('farm') === 0 && city.trade?.grain !== 'buy') return moreGrain('Deine Bürger brauchen Getreide.');
    if (count('granary') === 0) return staffed('granary', 'Ohne Speicher verdirbt die Ernte. Baue einen.');
    if (count('market') === 0) return staffed('market', 'Ein Markt bringt das Getreide in die Häuser.', houses[0]);
    const hungry = lacking('food');
    if (!hungry) return null;
    if (count('granary') * RULES.granaryCapacity < need * 1.5) {
      const next = staffed('granary', 'Ein Speicher reicht für so viele Bürger nicht mehr.');
      if (next) return next;
    }
    const stock = city.stock.grain - info.consumption.grain;
    if (stock < hungry.residents * grainNeed()) {
      return supply < need * 1.1 ? moreGrain('Das Getreide reicht nicht.')
        : say('wait', 'Der Speicher füllt sich erst. Lass die Zeit laufen.');
    }
    return anotherMarket('food');
  }

  function anotherMarket(need) {
    const far = houses.find((b) => lacks(b, need) && hasSpot('market', b));
    return far ? staffed('market', 'Dieses Viertel liegt zu weit vom Markt. Baue einen weiteren.', far) : null;
  }

  function supplyGoods() {
    const house = lacking('goods');
    if (!house) return null;
    const need = houses.filter((b) => b.level >= 3).reduce((sum, b) => sum + b.residents, 0)
      * RULES.potteryPerResident * (city.settings?.appetite ?? SETTINGS.appetite.default);
    if (city.stock.pottery - info.consumption.pottery >= house.residents * RULES.potteryPerResident * 1.5) {
      return anotherMarket('goods');
    }
    if (city.trade?.pottery === 'buy' && count('harbour') > 0 && info.trade.amounts.pottery > 0) return null;
    return moreGoods(need, 'Villen verlangen Geschirr.');
  }

  function moreGoods(need, reason) {
    const monthly = (type) => count(type) * PRODUCTION[type].amount / PRODUCTION[type].months;
    if (count('claypit') === 0 && !hasSpot('claypit')) {
      if (count('harbour') === 0) return hasSpot('harbour') ? staffed('harbour', `${reason} Ein Hafen kann es einkaufen.`) : null;
      return say('buy-pottery', `${reason} Stelle im Hafen Geschirr auf Einkauf.`, { building: port().id });
    }
    if (count('claypit') === 0 || (monthly('claypit') < need && count('claypit') <= count('pottery'))) {
      return staffed('claypit', `${reason} Grabe am Wasser Ton.`);
    }
    if (monthly('pottery') < need || count('pottery') === 0) {
      return staffed('pottery', `${reason} Eine Töpferei macht es aus Ton.`);
    }
    return say('wait', 'Die Töpfereien arbeiten schon. Lass die Zeit laufen.');
  }

  /** Alles zugebaut: ein Haus opfern, damit seine Nachbarn bekommen, was ihnen fehlt. */
  function makeRoom() {
    for (const need of ['water', 'food', 'beauty']) {
      const type = need === 'food' ? 'market' : SERVICE_ADVICE[need][0];
      const { radius, name } = BUILDINGS[type];
      const group = houses.filter((b) => lacks(b, need));
      const victim = group.find((b) => group.some((other) => other !== b
        && Math.abs(other.x - b.x) <= radius && Math.abs(other.y - b.y) <= radius));
      if (victim) {
        return say('rebuild', `Hier fehlt Platz: Reiße dieses Haus ab und baue dort ${name}, dann steigen die Nachbarn auf.`,
          { tool: 'demolish', building: victim.id });
      }
    }
    return null;
  }

  function exportGoods() {
    if (count('harbour') === 0) return staffed('harbour', 'Ein Hafen am Wasser verkauft deine Überschüsse.');
    if (city.trade.pottery !== 'sell') {
      return say('sell-pottery', 'Stelle im Hafen Geschirr auf Verkauf.', { building: port().id });
    }
    if (info.trade.harbours * TRADE.amount < goals.trade / TRADE.prices.pottery.sell) {
      return staffed('harbour', 'Ein weiterer Hafen verkauft mehr.');
    }
    // Aus dem Lager geht im Monat höchstens, was darüber hinaus wieder hineinpasst.
    const most = RULES.goodsCapacity * (1 - TRADE.reserve);
    const need = goals.trade / TRADE.prices.pottery.sell + info.consumption.pottery;
    const potteries = count('pottery') * PRODUCTION.pottery.amount;
    if (potteries < Math.min(most, need)) return moreGoods(Math.min(most, need), 'Für den Verkauf brauchst du mehr Geschirr.');
    if (need <= most) return null;
    if (city.trade.clay !== 'sell') return say('sell-clay', 'Stelle im Hafen auch Ton auf Verkauf.', { building: port().id });
    const spare = count('claypit') * PRODUCTION.claypit.amount - potteries;
    return spare < most ? staffed('claypit', 'Grabe mehr Ton, als die Töpfereien brauchen, und verkaufe ihn.') : null;
  }
}
