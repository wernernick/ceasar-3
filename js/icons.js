// Colonia Aurelia – Bedien-Icons als Inline-SVG (24×24). Keine Imports.
//   icon(name)        SVG-Markup
//   mountIcons(root)  füllt alle [data-icon]

const PATHS = Object.freeze({
  money: '<circle cx="12" cy="12" r="9"/><path d="M9 8h6M9 16h6M12 8v8"/>',
  people: '<circle cx="9" cy="8" r="3.5"/><path d="M3 20a6 6 0 0 1 12 0M16 5a3 3 0 0 1 0 6M18 14a5 5 0 0 1 3 5"/>',
  calendar: '<path d="M4 6h16v14H4ZM4 10h16M8 3v5M16 3v5"/>',
  goals: '<path d="M6 21V4h12l-3 4 3 4H6"/>',
  pause: '<path d="M9 5v14M15 5v14"/>',
  play: '<path d="M8 5l11 7-11 7Z"/>',
  fast: '<path d="M3 6l8 6-8 6ZM13 6l8 6-8 6Z"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  restart: '<path d="M4 12a8 8 0 1 0 2.5-5.8M4 3v5h5"/>',
  missions: '<path d="M4 5h16M4 12h16M4 19h16"/>',
  grain: '<path d="M12 21V7M12 11 8 8M12 11l4-3M12 16l-4-3M12 16l4-3M12 7V3"/>',
  clay: '<path d="M4 19l4-9 5-3 4 5 3 7Z"/>',
  pottery: '<path d="M9 4h6M10 4v3q-5 3-4 8t6 5q5 0 6-5t-4-8V4"/>',
  warning: '<path d="M12 4 21 20H3ZM12 10v4M12 17v.5"/>',
  check: '<path d="m4 12.5 5 5L20 6.5"/>',
  lock: '<path d="M6 11h12v9H6ZM8.5 11V8a3.5 3.5 0 0 1 7 0v3"/>',
});

export function icon(name) {
  return Object.hasOwn(PATHS, name)
    ? `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${PATHS[name]}</svg>` : '';
}

export function mountIcons(root) {
  for (const el of root.querySelectorAll('[data-icon]')) el.innerHTML = icon(el.dataset.icon);
}
