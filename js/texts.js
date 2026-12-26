// Colonia Aurelia – deutsche Texte zu Gebäuden, Problemen und Warnungen.
// Reine Funktionen, kein DOM. info = analyze(city) aus engine.js; nur nach einem
// Umbau oder einem Monatsbericht neu berechnen.
//
//   describeBuilding(city, info, building)  { title, text, rows: [[Begriff, Wert]], problems: [Satz] }
//   moneyWarning(city, info)                Satz oder null
//   buildProblemText(problem, type)         zu buildProblem() aus state.js

import { BUILDINGS, HOUSE_LEVELS, GOODS, PRODUCTION, RULES } from './config.js';
import { houseStatus } from './engine.js';

export const NEED_NAMES = Object.freeze({
  water: 'Wasser (Brunnen in der Nähe)',
  food: 'Nahrung (besetzter Markt und Getreide)',
  faith: 'Glaube (Tempel in der Nähe)',
  goods: 'Geschirr (Markt und Töpferei)',
  beauty: 'Schönheit (Garten in der Nähe)',
  road: 'eine Straße direkt am Haus',
  residents: 'mehr Bewohner (das Haus füllt sich noch)',
});

const FULL_TEXT = {
  farm: 'Kein Platz für Getreide: Baue einen weiteren Speicher und besetze ihn.',
  claypit: 'Das Tonlager ist voll. Eine Töpferei verbraucht den Ton.',
  pottery: 'Das Geschirrlager ist voll. Es wird erst gebraucht, wenn Häuser am Markt Geschirr abnehmen.',
};

function problemText(type, problem) {
  switch (problem) {
    case 'road': return 'Kein Straßenanschluss: Lege eine Straße direkt an das Gebäude.';
    case 'residents': return 'An dieser Straße wohnt niemand. Verbinde sie mit bewohnten Häusern.';
    case 'workers': return 'Zu wenig Arbeiter: Mehr Einwohner werden gebraucht.';
    case 'input': return 'Es fehlt Ton. Baue eine Tongrube am Wasser.';
    case 'full': return FULL_TEXT[type] ?? 'Das Lager ist voll.';
    default: return null;
  }
}

export function describeBuilding(city, info, building) {
  const def = BUILDINGS[building.type];
  const entry = info.buildings.get(building.id);
  const result = { title: def.name, text: def.description, rows: [], problems: [] };

  if (building.type === 'house') {
    const level = HOUSE_LEVELS[building.level];
    result.title = level.name;
    result.rows.push(['Bewohner', `${Math.floor(building.residents)} / ${level.capacity}`]);
    result.rows.push(['Im Forum-Bereich', entry?.taxed ? 'ja, zahlt Steuern' : 'nein, keine Steuern']);
    const { next, missing } = houseStatus(info, building);
    if (missing.length) {
      const goal = next === null ? 'Zum Halten fehlt' : `Für „${HOUSE_LEVELS[next].name}“ fehlt`;
      result.problems.push(`${goal}: ${missing.map((m) => NEED_NAMES[m] ?? m).join(', ')}.`);
    }
    if (building.progress > 0) result.problems.push('Mangel! Das Haus steigt bald ab.');
    return result;
  }

  if (def.workers) result.rows.push(['Arbeiter', `${entry?.staff ?? 0} / ${def.workers}`]);
  if (def.upkeep) result.rows.push(['Unterhalt', `${def.upkeep} Denare je Monat`]);
  if (def.radius) result.rows.push(['Reichweite', `${def.radius} Felder`]);
  const recipe = PRODUCTION[building.type];
  if (recipe) {
    result.rows.push(['Erzeugt', `${recipe.amount} ${GOODS[recipe.output].name} in ${recipe.months} Mon.`]);
    result.rows.push(['Fortschritt', `${Math.round(Math.min(1, building.progress) * 100)} %`]);
  }
  if (building.type === 'granary') result.rows.push(['Fasst', `${RULES.granaryCapacity} Getreide`]);
  const problem = problemText(building.type, entry?.problem);
  if (problem) result.problems.push(problem);
  return result;
}

/** Warnt, bevor Schulden eine Mission festfahren. */
export function moneyWarning(city, info) {
  const loss = info.upkeep - info.taxes;
  if (city.money < 0) return 'Die Kasse ist leer! Reiße Teures ab oder starte die Mission neu.';
  if (loss > 0 && city.money < loss * 12) {
    return `Das Geld wird knapp: ${loss} Denare Verlust je Monat.`;
  }
  return null;
}

export function buildProblemText(problem, type) {
  const def = BUILDINGS[type];
  switch (problem) {
    case 'outside': return 'Das passt nicht mehr auf die Karte.';
    case 'occupied': return 'Hier steht schon etwas.';
    case 'terrain': return type === 'farm' ? 'Ein Weizenhof braucht Ackerland auf allen Feldern.'
      : 'Auf diesem Gelände kann nicht gebaut werden.';
    case 'water': return `${def.name}: nur direkt am Wasser.`;
    case 'money': return `Zu wenig Denare: ${def.name} kostet ${def.cost}.`;
    default: return 'Hier kann nicht gebaut werden.';
  }
}
