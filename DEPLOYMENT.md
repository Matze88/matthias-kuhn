# Veröffentlichung bei IONOS

Der Workflow **Deploy production** baut und testet Pull Requests ohne Zugangsdaten. Ein Merge löst keinen Upload aus. Nur ein manueller Lauf auf `main` kann auf das Environment `prod` zugreifen.

## Einmal einrichten

1. Im Repository unter [Settings → Environments](https://github.com/Matze88/matthias-kuhn/settings/environments) das Environment `prod` anlegen und unter **Deployment branches and tags** auf den Branch `main` beschränken.
2. Unter **Environment secrets** die fünf Einträge aus der Tabelle hinterlegen. Die Anmeldedaten können dieselben sein wie bei mk-newmedia. Die Secrets des anderen Repositorys stehen hier nicht zur Verfügung. Auch Host und Benutzername werden als Secrets behandelt, damit sie in den öffentlichen Logs maskiert bleiben.
3. Bei IONOS PHP 8.4 mit OpenSSL und mbstring sowie HTTPS für die Domain einrichten. PHP benötigt ausgehenden HTTPS-Zugriff auf challenges.cloudflare.com (Siteverify über PHP-Streams mit allow_url_fopen), Lese- und Schreibzugriff auf das private Nachbarverzeichnis. Dieses Verzeichnis und das übergeordnete Verzeichnis dürfen für keine Domain als Webroot dienen.

| Secret | Wert |
| --- | --- |
| `PROD_SFTP_HOST` | IONOS-Servername ohne Protokoll, Port oder Verzeichnis |
| `PROD_SFTP_USER` | Benutzername des vorhandenen SFTP-Zugangs |
| `PROD_SFTP_PASSWORD` | Passwort dieses SFTP-Zugangs |
| `PROD_SMTP_PASSWORD` | Postfachpasswort von `info@mk-newmedia.at` |
| `PROD_TURNSTILE_SECRET` | Geheimer Schlüssel des Cloudflare-Turnstile-Widgets für matthias-kuhn.at |

## Prüfen und veröffentlichen

Unter **Actions → Deploy production → Run workflow** den Branch `main` wählen. Der vorhandene SFTP-Zugang von mk-newmedia sieht `/ci-pipeline` als Stammverzeichnis `/`. Deshalb ist `ci_pipeline_is_root` standardmäßig aktiviert. Der SFTP-Zielpfad lautet `/matthias-kuhn-prod`, der vollständige Pfad bei IONOS `/ci-pipeline/matthias-kuhn-prod`. Die Option nur deaktivieren, falls ein anderer Zugang den übergeordneten Ordner mit `/ci-pipeline` anzeigt. Es gibt keinen automatischen Wechsel in ein anderes Verzeichnis. Die Nachbarordner `prod` und `staging` bleiben unverändert.

1. Zuerst **check** ausführen. Der Workflow prüft den Build, den [IONOS-Hostschlüssel](https://www.ionos.de/hilfe/hosting/ssh-zugaenge-einrichten-und-verwalten/uebersicht-der-ssh-fingerabdruecke-im-ionos-webhosting/), den SFTP-Login auf Port 22 und die Zielstruktur. Er schreibt nichts auf den Server. Die übergeordnete `.htaccess` wird auf direkte Robots-Sperren geprüft, ohne ihren Inhalt in den Logs auszugeben. Schreibrechte und SMTP-Anmeldung werden dabei nicht getestet.
2. Für den Upload **publish** wählen. Das Ziel muss anfangs fehlen oder bis auf `.well-known` leer sein. Bei späteren Läufen dient `.matthias-kuhn-release` als Kennung. Der Workflow bricht bei fremden Inhalten ohne Kennung oder einer erkannten WordPress-Installation ab.
3. Die Zuordnung bei IONOS bleibt beim Deployment unverändert. Die Domain ist inzwischen auf `/ci-pipeline/matthias-kuhn-prod` geschaltet. **publish** prüft anschließend alle Sitemap-URLs, HSTS, robots.txt, llms.txt, den Kontaktformular-Endpunkt und die HTTPS-Weiterleitungen. Die gleiche Live-Prüfung lässt sich separat mit **check** und `verify_domain` starten. Sie sendet keine E-Mail.
4. In Cloudflare beim Turnstile-Widget den Hostnamen `matthias-kuhn.at` zulassen, Pre-Clearance deaktiviert lassen und eine echte Testanfrage mit einer zweiten, eigenen Adresse senden. Im Postfach `mk@matthias-kuhn.at` den Eingang prüfen. Bei „Antworten“ muss die eingetragene Adresse erscheinen. Der SMTP-Absender ist `info@mk-newmedia.at` über `smtp.ionos.de` mit STARTTLS auf Port 587.

## Dateien und Wiederherstellung

Der Workflow berechnet die SHA-256-Prüfsumme jeder Build-Datei. Ein geschütztes Manifest im Webroot hält Prüfsumme, Größe und Änderungszeit der veröffentlichten Dateien fest. Beim ersten Update seit Einführung des Manifests werden vorhandene gleich große Dateien einmal per SFTP gelesen und gehasht, um sie zuverlässig zu übernehmen. Dies kann einmalig länger dauern. Bei späteren Läufen werden die Prüfsummen mit dem Manifest und den aktuellen Server-Metadaten abgeglichen. Dateien mit gleicher Größe, aber geändertem Inhalt werden übertragen. Neue und geänderte Dateien werden in den privaten Stage-Ordner geladen und ihre Größe kontrolliert. Der Workflow zeigt regelmäßig die übertragenen und wiederverwendeten Dateien an. Manuelle Änderungen im Webroot sind kein Teil des Deployments und sollten im Repository erfolgen.

Wenn der SFTP-Server OpenSSH-Hardlinks unterstützt, wird aus den vorhandenen unveränderten Dateien und den neu übertragenen Dateien ein vollständiger neuer Stand im Stage-Ordner zusammengesetzt. Das benötigt keinen erneuten Netztransfer der unveränderten Inhalte. Beim Umschalten wird der vorige Stand nach `.matthias-kuhn-private/before-<Laufnummer>` verschoben. `.well-known` bleibt erhalten. Bei einem Fehler beim Umbenennen versucht das Skript, den vorigen Stand wiederherzustellen. Die Dateiinhalte der Hardlinks dürfen nicht manuell in-place bearbeitet werden, da mehrere Sicherungen dieselbe Datei referenzieren.

Falls der Server keine Hardlinks unterstützt, bleiben die unveränderten Dateien an Ort und Stelle. Alle neuen und geänderten Dateien werden vollständig in Stage vorbereitet. Ersetzte Dateien werden vor der Aktivierung gesichert und einzeln per atomarem SFTP-Rename ausgetauscht, alte Pfade wandern in die Sicherung. Neue Abhängigkeiten und Bilder werden vor den HTML-Seiten aktiviert. Der vorige Stand besteht in diesem Fall aus dem unveränderten Bestand und der Differenz-Sicherung. Die Datei `.matthias-kuhn-delta.json` im `before-`-Ordner dokumentiert, welche Dateien ersetzt, hinzugefügt oder entfernt wurden. Bei einem Fehler versucht der Workflow die bereits erfolgten Änderungen rückgängig zu machen. Eine vollständig gleichzeitige Umschaltung aller Dateien ist in diesem Modus nicht möglich.

Für die manuelle Wiederherstellung des unmittelbar vorherigen Stands zuerst den aktuellen Stand sichern. Ohne Delta-Kennung kann der gewünschte `before-`-Ordner wieder als `matthias-kuhn-prod` eingesetzt werden, dabei `.well-known` übernehmen. Mit Delta-Kennung die unter `replaced` und `removed` aufgeführten Sicherungsdateien an ihre ursprünglichen Pfade zurückkopieren und die unter `added` aufgeführten Dateien aus dem Webroot in die separate Sicherung verschieben. Bei einem Verbindungsabbruch während der Aktivierung zusätzlich Stage und Zielordner prüfen. Alte Sicherungen und abgebrochene Uploads nach Prüfung regelmäßig entfernen.

SMTP- und Turnstile-Konfiguration und ein zufälliger Schlüssel für den Spamschutz liegen weiterhin in `.matthias-kuhn-private/contact.php` neben dem Webroot. Der Schlüssel wechselt bei jeder Veröffentlichung. `requests.json` und SMTP-Konfiguration bleiben privat. Ein Passwortwechsel wird mit dem nächsten **publish** übernommen.

## Indexierung nach dem Livegang

Die Projekt-`.htaccess` entfernt geerbte `X-Robots-Tag`-Sperren für erfolgreiche öffentliche Antworten der produktiven Hostnamen. Vorschau-Hosts, Fehlerseiten und der PHP-Endpunkt bleiben unberührt. HTTPS-Antworten der produktiven Domain erhalten HSTS mit `max-age=31536000` (ohne `includeSubDomains` oder `preload`). Falls weiterhin `noindex` erscheint, die übergeordnete `.htaccess` und die Hosting-Konfiguration im IONOS-Konto auf eine zusätzliche Header-Regel prüfen. Staging weiterhin schützen. Die Live-Prüfung muss erfolgreich sein, bevor die Sitemap in Search Console und Bing Webmaster Tools eingereicht wird.

## Lokal testen

Für den vollständigen Build werden zusätzlich PHP, Composer, Python 3 mit Paramiko, der OpenSSH-SFTP-Server, Apache 2 und OpenSSL benötigt. `SFTP_SERVER` kann auf einen anderen lokalen Pfad zur ausführbaren Datei zeigen.

```sh
npm ci
composer --working-dir=server install --no-dev --no-plugins --no-scripts
REQUIRE_SMTP=1 npm run verify
php server/tests/contact.php
python3 scripts/test_deploy.py
python3 scripts/test_headers.py
```

Der PHP-Test prüft die Adressen und erzeugt die Nachricht ohne Versand. Der SFTP-Test verwendet ein temporäres Verzeichnis und einen lokalen OpenSSH-Prozess. Der Apache-Test simuliert eine geerbte Noindex-Sperre mit HTTPS und prüft die Trennung von Produktion und Vorschau. Die reine Astro-Vorschau führt kein PHP aus. Der Produktions-Sitekey ist öffentlich, der Secret Key wird nie in den Build geschrieben. Turnstile prüft Token, Hostname und Aktion vor dem Mailversand; bei Ausfall bleibt die direkte E-Mail-Adresse als Alternative. Die Live-Prüfung nach publish testet außerdem, dass ein fehlender Token mit HTTP 422 abgewiesen wird, ohne eine Mail zu versenden.

## Externe Links

Der separate Workflow **Externe Links prüfen** läuft wie beim Goldenen Lamm montags um 07:17 Uhr (Europe/Vienna) und kann manuell gestartet werden. Er baut die Website, prüft externe Ziele und listet alle Quellseiten pro Ziel auf. Nur wiederholt gleiche HTTP-404-/410- oder DNS-Fehler markieren den Lauf als fehlgeschlagen. Sperren, Zeitüberschreitungen und instabile Antworten bleiben Warnungen. Die Zusammenfassung und das Markdown-Artefakt stehen 30 Tage zur Verfügung. Der Linkcheck ist unabhängig vom Produktionsdeployment. Die [Bestandsaufnahme vom 29.12.2026](docs/linkpruefung-2026-12-29.md) enthält auch historische Ziele, die möglicherweise heute andere Inhalte anzeigen.
