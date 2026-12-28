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

Die Overrides in `package.json` halten die Astro-Typprüfung mit einer kompatiblen Kombination aus Language Server und astro2tsx lauffähig und aktualisieren für SVGO gezielt css-what sowie css-select mit domutils 4. Bei Updates mit `npm ci`, `npm run verify` und `npm audit` prüfen, ob sie entfernt werden können.

Geprüft werden unter anderem die 237 übernommenen WordPress-Einträge, der Suchindex, die Archivnavigation, die Anker, die 48 URLs der übergebenen Liste indexierter Seiten, die Sitemap sowie alle Fotos mit Vorschaudateien.

## Inhalte und Funktionen

- In `src/content/journal.json` stehen die Beiträge und Seiten, darunter die 227 Beiträge und 10 Seiten aus WordPress. `src/content.config.ts` definiert das Schema. Die originale WordPress-ID steht in `wpId`. Der Pfad in `path` ist die aktuelle öffentliche URL ohne Domain. Neue Einträge benötigen eine eindeutige ID und einen Pfad, aber keine WordPress-ID.
- Die Inhaltsblöcke enthalten kontrolliertes HTML oder geordnete Foto-IDs. HTML wird beim Build direkt ausgegeben. Nur geprüfte redaktionelle Inhalte einfügen. `src/content/photos.json` enthält Maße, Alternativtexte und Bildunterschriften.
- Die Startseite zeigt vier Titelgeschichten und sechs aktuelle Beiträge. Die neun früheren Startbilder sind unter `/about/#sportbilder` als fünf Panoramen mit vier alternativen Bildausschnitten für Smartphones eingebunden. Die übrigen Seiten und Artikel verwenden die gemeinsamen Komponenten in `src/components/`.
- `src/data/featured.json` enthält die ausgewählten Teaser aus dem Entwurf. Die Touren, Streckendaten und Titelgeschichten stehen in `src/data/tours.js`. Die Themenfilter ergänzen die ursprünglichen Kategorien und Schlagwörter.
- Unter `/journal/` stehen alle Beiträge als HTML-Links bereit. Mit JavaScript erscheinen jeweils zwölf Beiträge, mit Themenfiltern und Volltextsuche. Projekte, Bilder und Schlagwörter haben jeweils eine eigene Übersicht ohne nummerierte Folgeseiten. Der RSS-Feed unter `/feed.xml` enthält die jüngsten 20 Beiträge. Die Volltextsuche lädt `/suche.json` bei Bedarf. Merkliste und Skipflege-Checkliste verwenden den lokalen Browserspeicher. GPX-Dateien werden im geöffneten Tab verarbeitet.
- `scripts/assets.mjs` liest beim Astro-Start die lokalen Schriften, Logos und Titelbilder aus der freigegebenen HTML-Vorlage unter `design/` und entpackt die WebP-Archive aus `media/`. Deshalb gehören beide Verzeichnisse zum Projekt. Die erzeugten Verzeichnisse `public/fotos/` und `public/design/` sind vom Git-Stand ausgeschlossen.

## Strecken und Höhenprofile

Die zwölf Einträge in `src/data/tours.js` liefern die Planungswerte. Zehn davon haben vereinfachte Aufzeichnungen in `src/data/profiles.json`. Die Schlüssel entsprechen den Beitrags-IDs. Die FSF Munich Spring Classic hat eine eigene Streckenseite unter `/touren/fsf-munich-spring-classic/`. Sie ist über die Suche, die Merkliste und den Tourenrechner erreichbar. Die Zeitplanung verwendet die 306,8 km lange GPS-Runde aus 2024. Die Ausfahrt nach München 2026 und die Walchensee-Runde 2024 sind getrennte Touren. Gleiches gilt für die unterschiedlichen Jahrgänge von Vasaloppet und Lechlauf.

Die Skizzen bestehen aus getrennten Linienzügen mit je vier ganzen Zahlen pro Punkt (x und y im Zeichenbereich, Position in Tausendsteln der Gesamtstrecke, Höhe auf fünf Meter gerundet). Der Rechner verwendet die volle Planungsdistanz, die je nach Rennen von der GPS-Messung abweichen kann. Die Skizzen sind keine Navigationsdaten.

Originalaufzeichnungen nur außerhalb des Repositories verarbeiten. Start- und Zielbereiche sowie alle erneuten Durchfahrten vor dem Vereinfachen entfernen. Bei jeder Lücke einen neuen Linienzug beginnen. Auch Verbindungen zwischen den verbleibenden Punkten vor der Projektion auf Überschneidungen mit den geschützten Bereichen prüfen. In den öffentlichen Daten stehen weder GPS-Koordinaten noch Zeitstempel, Gesundheitswerte oder Gerätekennungen. `npm run verify` kontrolliert das Format, die Zuordnung und den Ausschluss von GPX- und FIT-Dateien in `dist/`.

## Vor dem Livegang

Das Kontaktformular sendet über PHP und SMTP. Bei einem Fehler bleiben die Eingaben im Browser und lassen sich ins Mailprogramm übernehmen. Für das Hosting gelten die [Anleitung für IONOS und das Kontaktformular](DEPLOYMENT.md) und die dort beschriebenen Tests. Externe Videos und Aktivitäten öffnen sich über Links. Es sind keine Tracking-Skripte oder WordPress-Plugins aktiv. Die Cookie-Seite beschreibt die lokalen Funktionen.

Impressum, Datenschutzerklärung und Hinweise zum Browserspeicher stehen in `src/components/Legal.astro`. Beim erneuten Import werden die alten WordPress-Texte für diese Seiten übersprungen. Für IONOS Webhosting Premium (Vertragsbeginn 2008) sind anonymisierte IP-Adressen und bis zu acht Wochen Aufbewahrung der Zugriffsprotokolle hinterlegt. Bei einem Tarifwechsel die [IONOS-Hinweise zu Logdateien](https://www.ionos.de/hilfe/hosting/log-dateien/hinweise-zu-logdateien/) erneut abgleichen. Vor dem Livegang mögliche Drittlandtransfers und serverseitig gesetzte Cookies prüfen. Das Hosting, die Weiterleitung alter Sonderpfade und die Auslieferung der 404-Seite sind auf dem Zielserver zu prüfen.

## URL-Umstellung auf Apache

Beim Upload die versteckte Datei `dist/.htaccess` ins Web-Stammverzeichnis übernehmen. Bestehende Hosting-Regeln vorher abgleichen und die neuen Regeln vor einem etwaigen WordPress-Catch-all einsetzen. Die Regeln benötigen `mod_rewrite` und die Freigabe für `FileInfo`. Die Astro-Vorschau wertet sie nicht aus.

- `/news/` und `/category/news/` führen direkt auf `/journal/`.
- `/category/projekte/` wird zu `/projekte/`. Unterprojekte behalten ihren Slug. `/category/bilder/` wird zu `/journal/bilder/`.
- Nummerierte Archiv- und Schlagwortseiten leiten mit HTTP 301 auf die passende Übersicht. Der frühere Feed unter `/feed/` führt auf `/feed.xml`.
- Das frühere Autorenprofil unter `/author/matze/` führt auf `/about/`, seine Folgeseiten auf `/journal/`. Die bisherige Yoast-Sitemap und ihre sieben Teil-Sitemaps verweisen per HTTP 301 auf `/sitemap-index.xml`.
- Die alten Avada-Archive `/fusion_tb_category/content/` und `/element_category/sections/` sowie die beiden entfernten Finanzseiten liefern HTTP 410. Die historische Liste in `src/content/indexed.json` bleibt für die Weiterleitungstests erhalten.

## Tourenrechner, Bilder und Suchmaschinen

Bei Gastbeiträgen steuert `guestAuthor` die Autorenzeile und die Verfasserangabe in den strukturierten Daten. Matthias Kuhn bleibt Herausgeber. Für die Vasalauf-Galerie 2015 sind die ursprünglichen Titel in `caption` hinterlegt, unabhängig vom Alt-Text. Die Fotografen der Pitz-Nordics-Bilder sind den Metadaten der jeweiligen Aufnahme zugeordnet.

Für die Zeitberechnung, den Streckenvergleich und den Download zählt `km` aus `src/data/tours.js`. Wo der GPS-Track abweicht, bezeichnet `gpsKm` die vollständige Aufzeichnung. Das Höhenprofil nutzt deren Kilometrierung.

Der Menüpunkt Tourenrechner öffnet `/tourenrechner/`. Das Modul `Planner.astro` läuft auch auf der Startseite. Alte Links wie `/?tour=pitz#rechner` und neue Links wie `/tourenrechner/?tour=pitz#rechner` wählen dieselbe Strecke. Unterseiten verlinken auf die neue Seite. Den Rechner mit GPX-Import, Vergleich, Download und einer Ankunft nach Mitternacht testen, wenn sich die Berechnung ändert.

Der Build erzeugt mit Sharp lokale WebP-Vorschauen in `public/design/preview/` und schreibt die Höhenlinien als SVG. Die Bilder aus der alten Website bleiben in den Medienarchiven erhalten. Im Fotoarchiv beschreibt `alt` das Bild für Screenreader. Die Lightbox zeigt nur vorhandene Bildunterschriften und Fotocredits aus `caption` oder dem zugehörigen `figcaption`. Bei direkt eingebetteten Galeriebildern den Alt-Text auch im HTML des Beitrags pflegen. Die Prüfung gleicht ihn mit `src/content/photos.json` ab. Verlinkte Logos behalten den Linkzweck als Alternativtext. Dekorative Vorschaubilder im selben Link wie der Titel haben ein leeres `alt`-Attribut.

`/llms.txt` wird aus den aktuellen Beiträgen generiert. Die Sitemap führt bei Artikeln den letzten Änderungszeitpunkt aus dem Datenbestand. Bei einem vor Veröffentlichung bearbeiteten Beitrag gilt der Veröffentlichungszeitpunkt. Für redaktionelle Änderungen das Feld `modified` pflegen. Die Prüfung kontrolliert die Metadaten, Verweise auf das Autorenprofil und die Ziele in `llms.txt`. Die öffentliche robots.txt lässt Such- und KI-Crawler zu.

`npm run check:links` prüft die externen Links aus dem aktuellen Build separat. Das benötigt Netzwerkzugriff und ist unabhängig von `npm run verify`. Die Ausgabe enthält je Ziel die erste Fundstelle. Zeitüberschreitungen, blockierte Anfragen und Fehlercodes vor einer Änderung im Browser gegenprüfen.

## Livegang und IndexNow

1. Den geprüften Build über den manuellen Workflow `Deploy production` veröffentlichen. Die produktive Domain ist `https://matthias-kuhn.at`. Bei vorgeschalteter TLS-Terminierung die HTTPS-Erkennung am Hosting testen. Auf dem Zielserver die alte und neue URL eines Beitragsarchivs, die 404-Seite und beide entfernten Finanzseiten prüfen.
2. Header, Komprimierung und Browsercache im Netzwerk-Tab prüfen. Apache liefert bei aktiven Modulen `mod_headers`, `mod_filter` und `mod_deflate` Sicherheitsheader, Cache-Regeln und komprimierbare Textdateien mit gzip aus. Das Einbinden neuer externer Dienste erfordert eine Prüfung der Content Security Policy.
3. In der Google Search Console und bei Bing Webmaster Tools die Sitemap `https://matthias-kuhn.at/sitemap-index.xml` einreichen. Nach dem Wechsel die Indexierung von Journal, Rechner und Profil sowie die Core Web Vitals kontrollieren.
4. Optional für IndexNow einen eigenen Schlüssel als Umgebungsvariable `INDEXNOW_KEY` bereitstellen. Beim Build mit npm entsteht die öffentliche Verifizierungsdatei im Stamm von `dist/`. Den Schlüssel außerhalb des Repositorys verwalten. Ohne Variable entfällt diese Datei.
5. Mit derselben Variable prüft `npm run indexnow -- check /journal/ /tourenrechner/` die Pfade lokal. Erst nach Veröffentlichung meldet `npm run indexnow -- send /journal/ /tourenrechner/` die angegebenen Änderungen an IndexNow. Dieser Aufruf prüft vorab die Schlüsseldatei auf der Live-Domain. Der Build versendet keine URLs.

## Einmaliger Import

Für einen normalen Build ist kein Neuimport nötig. Die Skripte unter `scripts/migration/` dienen der Reproduktion aus dem ursprünglichen Export. Ein erneuter Import überschreibt die erzeugten Inhaltsdateien. Später ergänzte Seiten, Beiträge und Bilddaten sind im WordPress-Export nicht enthalten. Beim Abgleich die Einträge ohne `wpId` und ihre Fotodaten beibehalten. In einer separaten Arbeitskopie mit Python 3, beautifulsoup4 und lxml ausführen. Die privaten Quelldateien und das temporäre Verzeichnis liegen außerhalb dieses Repositorys.

```sh
python3 scripts/migration/photos.py ../upload ../tmp
node scripts/migration/images.mjs ../tmp
python3 scripts/migration/archive.py ../tmp
python3 scripts/migration/content.py ../upload ../tmp
npm run verify
```

Die Importauswahl ist auf veröffentlichte, passwortfreie Beiträge und Seiten beschränkt. Eingesandte Formulardaten, Entwürfe, Kontodaten und Rohbackups bleiben privat.
