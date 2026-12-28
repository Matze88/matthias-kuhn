# Veröffentlichung bei IONOS

Der Workflow **Deploy production** baut und testet Pull Requests ohne Zugangsdaten. Ein Merge löst keinen Upload aus. Nur ein manueller Lauf auf `main` kann auf das Environment `prod` zugreifen.

## Einmal einrichten

1. Im Repository unter [Settings → Environments](https://github.com/Matze88/matthias-kuhn/settings/environments) das Environment `prod` anlegen und unter **Deployment branches and tags** auf den Branch `main` beschränken.
2. Unter **Environment secrets** die vier Einträge aus der Tabelle hinterlegen. Die Anmeldedaten können dieselben sein wie bei mk-newmedia. Die Secrets des anderen Repositorys stehen hier nicht zur Verfügung. Auch Host und Benutzername werden als Secrets behandelt, damit sie in den öffentlichen Logs maskiert bleiben.
3. Bei IONOS PHP 8.4 mit OpenSSL und mbstring sowie HTTPS für die Domain einrichten. PHP benötigt Lese- und Schreibzugriff auf das private Nachbarverzeichnis. Dieses Verzeichnis und das übergeordnete Verzeichnis dürfen für keine Domain als Webroot dienen.

| Secret | Wert |
| --- | --- |
| `PROD_SFTP_HOST` | IONOS-Servername ohne Protokoll, Port oder Verzeichnis |
| `PROD_SFTP_USER` | Benutzername des vorhandenen SFTP-Zugangs |
| `PROD_SFTP_PASSWORD` | Passwort dieses SFTP-Zugangs |
| `PROD_SMTP_PASSWORD` | Postfachpasswort von `info@mk-newmedia.at` |

## Prüfen und veröffentlichen

Unter **Actions → Deploy production → Run workflow** den Branch `main` wählen. Der vorhandene SFTP-Zugang von mk-newmedia sieht `/ci-pipeline` als Stammverzeichnis `/`. Deshalb ist `ci_pipeline_is_root` standardmäßig aktiviert. Der SFTP-Zielpfad lautet `/matthias-kuhn-prod`, der vollständige Pfad bei IONOS `/ci-pipeline/matthias-kuhn-prod`. Die Option nur deaktivieren, falls ein anderer Zugang den übergeordneten Ordner mit `/ci-pipeline` anzeigt. Es gibt keinen automatischen Wechsel in ein anderes Verzeichnis. Die Nachbarordner `prod` und `staging` bleiben unverändert.

1. Zuerst **check** ausführen. Der Workflow prüft den Build, den [IONOS-Hostschlüssel](https://www.ionos.de/hilfe/hosting/ssh-zugaenge-einrichten-und-verwalten/uebersicht-der-ssh-fingerabdruecke-im-ionos-webhosting/), den SFTP-Login auf Port 22 und die Zielstruktur. Er schreibt nichts auf den Server. Schreibrechte und SMTP-Anmeldung werden dabei nicht getestet.
2. Für den Upload **publish** wählen. Das Ziel muss anfangs fehlen oder bis auf `.well-known` leer sein. Bei späteren Läufen dient `.matthias-kuhn-release` als Kennung. Der Workflow bricht bei fremden Inhalten ohne Kennung oder einer erkannten WordPress-Installation ab.
3. Bei der Erstveröffentlichung die Domain erst nach erfolgreichem Upload auf `/ci-pipeline/matthias-kuhn-prod` stellen. Die Zuordnung bei IONOS bleibt beim Deployment unverändert. Anschließend **check** mit `verify_domain` ausführen. Der Test ruft die Kontaktseite und den PHP-Endpunkt ohne Mailversand ab.
4. Eine echte Testanfrage mit einer zweiten, eigenen Adresse senden. Im Postfach `mk@matthias-kuhn.at` den Eingang prüfen. Bei „Antworten“ muss die eingetragene Adresse erscheinen. Der SMTP-Absender ist `info@mk-newmedia.at` über `smtp.ionos.de` mit STARTTLS auf Port 587.

## Dateien und Wiederherstellung

Der Workflow lädt die Website zuerst nach `.matthias-kuhn-private/stage-<Laufnummer>` hoch und kontrolliert die Dateigrößen. Er legt die SMTP-Konfiguration und einen zufälligen Schlüssel für den Spamschutz direkt in `.matthias-kuhn-private/contact.php` neben dem Webroot ab. Der Schlüssel wechselt bei jeder Veröffentlichung. Die Zähler für das Versandlimit beginnen damit neu. Ein Passwortwechsel wird mit dem nächsten **publish** übernommen.

Beim Umschalten wird der vorige Stand nach `.matthias-kuhn-private/before-<Laufnummer>` verschoben. `.well-known` bleibt erhalten. Bei einem Fehler beim Umbenennen versucht das Skript, den vorigen Stand wiederherzustellen. Wird die Verbindung in diesem Moment unterbrochen, per SFTP die Ordner kontrollieren. Für eine manuelle Wiederherstellung den aktuellen Stand separat sichern, `.well-known` mitnehmen und den gewünschten Ordner mit dem Präfix `before-` wieder als `matthias-kuhn-prod` einsetzen. Alte Sicherungen und abgebrochene Uploads nach Prüfung regelmäßig entfernen. Mailkonfiguration und `requests.json` bleiben im privaten Ordner.

## Lokal testen

Für den vollständigen Build werden zusätzlich PHP, Composer, Python 3 mit Paramiko und der OpenSSH-SFTP-Server benötigt. `SFTP_SERVER` kann auf einen anderen lokalen Pfad zur ausführbaren Datei zeigen.

```sh
npm ci
composer --working-dir=server install --no-dev --no-plugins --no-scripts
REQUIRE_SMTP=1 npm run verify
php server/tests/contact.php
python3 scripts/test_deploy.py
```

Der PHP-Test prüft die Adressen und erzeugt die Nachricht ohne Versand. Der SFTP-Test verwendet ein temporäres Verzeichnis und einen lokalen OpenSSH-Prozess. Die reine Astro-Vorschau führt kein PHP aus.
