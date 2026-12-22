# Matthias Kuhn · Tourenjournal

Statische Astro-Website für [matthias-kuhn.at](https://matthias-kuhn.at/) mit lokalem Fotoarchiv. Der Build ist ohne WordPress-Zugang, private Backups, CMS oder externe Dienste reproduzierbar.

## Lokal starten

Getestet mit Node.js 24.24.0 und npm 12.2.3. Für Node.js 24 ist mindestens 24.15.0 erforderlich. Nach dem Klonen im Projektverzeichnis ausführen.

```sh
npm ci
npm run dev
```

## Prüfen und als statische Website bauen

```sh
npm run verify
npm audit
npm run preview
```

`verify` führt die Typprüfung, den Build und die Prüfungen unter `scripts/audit-*.mjs` aus. Die produktionsfähigen Dateien liegen in `dist/`. Die Website verwendet absolute Pfade ab dem Domain-Stamm. Die lokale Vorschau befüllt keine externe Hosting-Umgebung.

Die Overrides in `package.json` halten die Astro-Typprüfung mit einer kompatiblen Kombination aus Language Server und astro2tsx lauffähig und verwenden die korrigierte Version von css-what für SVGO. Bei Updates mit `npm ci`, `npm run verify` und `npm audit` prüfen, ob sie entfernt werden können.

Geprüft werden unter anderem die 239 veröffentlichten WordPress-Einträge, der Suchindex, die Archivnavigation, die Anker, die 48 URLs der übergebenen Liste indexierter Seiten, die Sitemap sowie 689 Fotos mit Vorschaudateien.

## Inhalte und Funktionen

- In `src/content/journal.json` stehen die 227 Beiträge und 12 Seiten. `src/content.config.ts` definiert das Schema. Die originale WordPress-ID steht in `wpId`. Der Pfad in `path` ist die bisherige öffentliche URL ohne Domain. Neue Einträge benötigen eine eindeutige ID und einen Pfad, aber keine WordPress-ID.
- Die Inhaltsblöcke enthalten kontrolliertes HTML oder geordnete Foto-IDs. HTML wird beim Build direkt ausgegeben. Nur geprüfte redaktionelle Inhalte einfügen. `src/content/photos.json` enthält Maße, Alternativtexte und Bildunterschriften.
- Die Startseite und die News-Übersicht haben eigene Layouts. Der ursprüngliche Einführungstext und die neun alten Startbilder sind am Ende der ersten Archivseite unter `/news/` im Abschnitt „Meine Anfänge und Fotos aus dem Archiv“ erreichbar. Die übrigen Seiten und Artikel verwenden die gemeinsamen Komponenten in `src/components/`.
- `src/data/featured.json` enthält die ausgewählten Teaser aus dem Entwurf. Die Touren, Streckendaten und Titelgeschichten stehen in `src/data/tours.js`. Die Themenfilter ergänzen die ursprünglichen Kategorien und Schlagwörter.
- Das Archiv liegt unter `/news/`. Der RSS-Feed unter `/feed.xml` enthält die jüngsten 20 Beiträge. Die Volltextsuche lädt `/suche.json` bei Bedarf. Merkliste und Skipflege-Checkliste verwenden den lokalen Browserspeicher. GPX-Dateien werden im geöffneten Tab verarbeitet.
- `scripts/assets.mjs` liest beim Astro-Start die lokalen Schriften, Logos und Titelbilder aus der freigegebenen HTML-Vorlage unter `design/` und entpackt die WebP-Archive aus `media/`. Deshalb gehören beide Verzeichnisse zum Projekt. Die erzeugten Verzeichnisse `public/fotos/` und `public/design/` sind vom Git-Stand ausgeschlossen.

## Strecken und Höhenprofile

Die zwölf Einträge in `src/data/tours.js` liefern die Planungswerte. Zehn davon haben vereinfachte Aufzeichnungen in `src/data/profiles.json`. Die Schlüssel entsprechen den Beitrags-IDs. Die Munich Springclassics haben keinen eigenen Beitrag. Die Ausfahrt nach München 2026 und die Walchensee-Runde 2024 sind getrennte Touren. Gleiches gilt für die unterschiedlichen Jahrgänge von Vasaloppet und Lechlauf.

Die Skizzen bestehen aus getrennten Linienzügen mit je vier ganzen Zahlen pro Punkt (x und y im Zeichenbereich, Position in Tausendsteln der Gesamtstrecke, Höhe auf fünf Meter gerundet). Der Rechner verwendet die volle Planungsdistanz, die je nach Rennen von der GPS-Messung abweichen kann. Die Skizzen sind keine Navigationsdaten.

Originalaufzeichnungen nur außerhalb des Repositories verarbeiten. Start- und Zielbereiche sowie alle erneuten Durchfahrten vor dem Vereinfachen entfernen. Bei jeder Lücke einen neuen Linienzug beginnen. Auch Verbindungen zwischen den verbleibenden Punkten vor der Projektion auf Überschneidungen mit den geschützten Bereichen prüfen. In den öffentlichen Daten stehen weder GPS-Koordinaten noch Zeitstempel, Gesundheitswerte oder Gerätekennungen. `npm run verify` kontrolliert das Format, die Zuordnung und den Ausschluss von GPX- und FIT-Dateien in `dist/`.

## Vor dem Livegang

Die Kontaktseite öffnet einen E-Mail-Entwurf im Mailprogramm. Für einen direkten Versand über den Webserver muss ein eigener Versanddienst eingerichtet und getestet werden. Externe Videos und Aktivitäten öffnen sich über Links. Es sind keine Tracking-Skripte oder WordPress-Plugins aktiv. Die Cookie-Seite beschreibt die lokalen Funktionen.

Impressum, Datenschutzerklärung und Hinweise zum Browserspeicher stehen in `src/components/Legal.astro`. Beim erneuten Import werden die alten WordPress-Texte für diese Seiten übersprungen. Für IONOS Webhosting Premium (Vertragsbeginn 2008) sind anonymisierte IP-Adressen und bis zu acht Wochen Aufbewahrung der Zugriffsprotokolle hinterlegt. Bei einem Tarifwechsel die [IONOS-Hinweise zu Logdateien](https://www.ionos.de/hilfe/hosting/log-dateien/hinweise-zu-logdateien/) erneut abgleichen. Vor dem Livegang mögliche Drittlandtransfers und serverseitig gesetzte Cookies prüfen. Der archivierte P2P-Vergleich enthält historische Angaben. Das Hosting, die Weiterleitung alter Sonderpfade und die Auslieferung der 404-Seite sind auf dem Zielserver zu prüfen.

## Einmaliger Import

Für einen normalen Build ist kein Neuimport nötig. Die Skripte unter `scripts/migration/` dienen der Reproduktion aus dem ursprünglichen Export. Ein erneuter Import überschreibt die erzeugten Inhaltsdateien. In einer separaten Arbeitskopie mit Python 3, beautifulsoup4 und lxml ausführen. Die privaten Quelldateien und das temporäre Verzeichnis liegen außerhalb dieses Repositorys.

```sh
python3 scripts/migration/photos.py ../upload ../tmp
node scripts/migration/images.mjs ../tmp
python3 scripts/migration/archive.py ../tmp
python3 scripts/migration/content.py ../upload ../tmp
npm run verify
```

Die Importauswahl ist auf veröffentlichte, passwortfreie Beiträge und Seiten beschränkt. Eingesandte Formulardaten, Entwürfe, Kontodaten und Rohbackups bleiben privat.
