// Colonia Aurelia – Definitionen und Grundwerte.
// Nur Daten: kein DOM, keine Imports. Werte mit simulierten Partien abgestimmt.

/** Gelände: ein Zeichen je Feld in city.map.terrain (zeilenweise). */
export const TERRAIN = Object.freeze({
  '.': Object.freeze({ id: 'grass',   name: 'Wiese',    buildable: true }),
  'f': Object.freeze({ id: 'fertile', name: 'Ackerland', buildable: true }),
  't': Object.freeze({ id: 'trees',   name: 'Wald',     buildable: false, clearCost: 5 }),
  '~': Object.freeze({ id: 'water',   name: 'Wasser',   buildable: false }),
  'r': Object.freeze({ id: 'rock',    name: 'Fels',     buildable: false }),
});

export const MAP = Object.freeze({ minSize: 12, maxSize: 40, defaultSize: 24 });

export const ECONOMY = Object.freeze({
  startMoney: 1200,
  refundRatio: 0.5,          // Erstattung beim Abriss (abgerundet)
  maxValue: 1e12,
});

export const TIME = Object.freeze({
  secondsPerMonth: 10,        // bei Tempo 1
  speeds: Object.freeze([0, 1, 3]),
});

/**
 * Gebäude. size = Kantenlänge in Feldern, upkeep = Denare je Monat.
 * on: Gelände unter dem Gebäude (alle Felder). nextTo: Gelände, das angrenzen muss.
 * service/radius: versorgt Häuser im Umkreis. road: braucht Straßenanschluss.
 */
const building = (def) => Object.freeze({
  size: 1, workers: 0, upkeep: 0, road: true, on: Object.freeze(['grass', 'fertile']), ...def,
});

export const BUILDINGS = Object.freeze({
  road:    building({ name: 'Straße',     description: 'Verbindet Gebäude.', cost: 4, road: false }),
  house:   building({ name: 'Wohnplatz',  description: 'Hier siedeln Bürger.', cost: 15 }),
  well:    building({ name: 'Brunnen',    description: 'Wasser für Häuser in der Nähe.', cost: 40, upkeep: 1, road: false, service: 'water', radius: 3 }),
  farm:    building({ name: 'Weizenhof',  description: 'Erntet Getreide auf Ackerland.', cost: 150, size: 2, workers: 8, upkeep: 4, on: Object.freeze(['fertile']) }),
  granary: building({ name: 'Speicher',   description: 'Lagert Getreide.', cost: 160, size: 2, workers: 4, upkeep: 3 }),
  market:  building({ name: 'Markt',      description: 'Verteilt Nahrung und Waren.', cost: 120, workers: 5, upkeep: 4, service: 'food', radius: 6 }),
  temple:  building({ name: 'Tempel',     description: 'Beistand der Götter.', cost: 300, size: 2, workers: 4, upkeep: 8, service: 'faith', radius: 7 }),
  claypit: building({ name: 'Tongrube',   description: 'Gräbt Ton am Wasser.', cost: 140, workers: 6, upkeep: 3, nextTo: 'water' }),
  pottery: building({ name: 'Töpferei',   description: 'Macht aus Ton Geschirr.', cost: 180, workers: 6, upkeep: 3 }),
  forum:   building({ name: 'Forum',      description: 'Zieht Steuern im Umkreis ein.', cost: 200, size: 2, workers: 6, upkeep: 6, service: 'tax', radius: 8 }),
  garden:  building({ name: 'Garten',     description: 'Verschönert die Nachbarschaft.', cost: 25, road: false, service: 'beauty', radius: 2 }),
});

/**
 * Stufen der Wohnhäuser (building.level = Index). needs: nötige Versorgung.
 * tax = Denare je Einwohner und Monat (nur im Umkreis eines Forums).
 */
export const HOUSE_LEVELS = Object.freeze([
  Object.freeze({ name: 'Zelt',     capacity: 5,  tax: 0.1, needs: Object.freeze([]) }),
  Object.freeze({ name: 'Hütte',    capacity: 10, tax: 0.15, needs: Object.freeze(['water']) }),
  Object.freeze({ name: 'Haus',     capacity: 18, tax: 0.2, needs: Object.freeze(['water', 'food']) }),
  Object.freeze({ name: 'Stadthaus', capacity: 26, tax: 0.3, needs: Object.freeze(['water', 'food', 'faith']) }),
  Object.freeze({ name: 'Villa',    capacity: 32, tax: 0.4, needs: Object.freeze(['water', 'food', 'faith', 'goods', 'beauty']) }),
]);

/** Gemeinsame Lagerbestände der Stadt. */
export const GOODS = Object.freeze({
  grain:   Object.freeze({ name: 'Getreide' }),
  clay:    Object.freeze({ name: 'Ton' }),
  pottery: Object.freeze({ name: 'Geschirr' }),
});

/**
 * Betriebe. Ein Durchgang dauert `months` bei voller Besetzung und verbraucht
 * `input`, sobald er fertig ist. Fehlt Material oder Lagerplatz, wartet er.
 */
export const PRODUCTION = Object.freeze({
  farm:    Object.freeze({ months: 3, output: 'grain', amount: 48 }),
  claypit: Object.freeze({ months: 1, output: 'clay', amount: 10 }),
  pottery: Object.freeze({ months: 1, input: 'clay', inputAmount: 10, output: 'pottery', amount: 10 }),
});

/** Regeln der Simulation (engine.js). */
export const RULES = Object.freeze({
  workforceShare: 0.5,       // Anteil der Einwohner, der arbeitet
  minStaff: 0.5,             // ab diesem Anteil besetzt wirken Dienste und Speicher
  settlersPerMonth: 1,       // Zuzug je Haus
  leaversPerMonth: 3,        // Wegzug je Haus ohne Straßenanschluss
  graceMonths: 2,            // so lange hält ein Haus Mangel aus, bevor es absteigt
  grainPerResident: 0.2,     // je Monat, nur Häuser, die Nahrung brauchen
  potteryPerResident: 0.03,  // je Monat, nur Häuser, die Waren brauchen
  granaryCapacity: 200,      // Getreide je besetztem Speicher
  goodsCapacity: 100,        // Ton und Geschirr, stadtweit
  /** Wer bei Arbeitermangel zuerst Leute bekommt. */
  workPriority: Object.freeze(['farm', 'granary', 'market', 'forum', 'temple', 'claypit', 'pottery']),
});
