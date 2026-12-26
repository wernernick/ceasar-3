# Colonia Aurelia – Bauplan

Ein eigenes, vereinfachtes Römer-Aufbauspiel für den Handy-Browser (iPhone,
Hochformat). Eigener Name, eigene Grafiken, Texte und Missionen; nichts wird aus
bestehenden Spielen übernommen. Oberfläche auf Deutsch.

Technik: statische Dateien ohne Build-Step, ES-Module mit relativen Pfaden und
`.js`-Endung, Speichern in `localStorage`, GitHub Pages.

## Spiel in Kürze
Auf einer Karte mit Wiesen, Ackerland, Wasser, Wald und Fels legt man Straßen und
Gebäude an. Wohnhäuser steigen auf, wenn sie Wasser, Nahrung, Tempel und Waren
bekommen. Einwohner arbeiten in Betrieben und zahlen Steuern. Jede Mission hat
Ziele (z. B. Einwohnerzahl). Die Zeit läuft in Monaten, mit Pause und Vorlauf.

Vereinfachungen: keine herumlaufenden Figuren (Versorgung wirkt im Umkreis und
braucht Straßenanschluss), kein Militär, kein Offline-Fortschritt.

## Pakete (jedes geht vor `main` durch Thread Q)
1. **Daten & Speicherstand:** `manifest.json`, `js/config.js`, `js/state.js`.
2. **Simulation:** `js/engine.js` – Monatstakt, Straßenanschluss, Versorgung im
   Umkreis, Arbeitskräfte, Nahrung und Waren, Aufstieg und Abstieg der Häuser,
   Steuern und Unterhalt. Rein rechnend, ohne DOM.
3. **Inhalt & Balancing:** `js/levels.js` – Missionen mit Karten und Zielen
   (Format für `startLevel()` in state.js), Abstimmung der Werte in `config.js`.
4. **Oberfläche & Grafik:** `index.html`, `style.css`, `js/render.js` (Karte mit
   eigenen Vektorgrafiken), `js/icons.js`.
5. **Zusammenbau & Steuerung:** `js/ui.js`, `js/main.js` – Tippen zum Bauen,
   Straßen ziehen, Karte verschieben und zoomen, Speichern, Versionsnummern
   gegen alten Browser-Cache.

## Hinweise aus der Prüfung von Paket 1
- Engine: Beim Laden bleiben nur `id, type, x, y, level, residents, progress`
  erhalten, `residents` wird abgerundet. Weitere Felder in `sanitizeBuildings()`
  (state.js) ergänzen, sonst gehen sie verloren.
- Engine: Ein beschädigter Stand kann Gebäude auf Wasser, Wald oder Fels
  enthalten; das muss die Engine aushalten.
- Engine und Oberfläche: `buildingAt()` durchsucht die ganze Liste. Je Takt oder
  Frame einen Feld-Index aufbauen.
- Inhalt: `startLevel()` füllt fehlendes Gelände still mit Wiese. Für `levels.js`
  prüfen, dass jede Karte genau size² gültige Zeichen hat.

## Prüfpunkte für Thread Q
- Läuft ohne Build-Step; alle Importe relativ mit `.js`.
- Nur eigene Grafiken (HTML/CSS/SVG/Canvas).
- Simulation übersteht leere Karte, fehlende Straßen, Abriss mitten im Betrieb
  und lange Pausen.
- Touch-Ziele mindestens 44 × 44 px, nichts bricht bei 360 px Breite um.
- Leerer oder kaputter Speicherstand wird abgefangen.

## Veröffentlichen
Bei jeder Veröffentlichung in `index.html` alle `?v=…` gemeinsam hochzählen
(CSS, `main.js`, Import-Map) und neue Module in die Import-Map eintragen.
