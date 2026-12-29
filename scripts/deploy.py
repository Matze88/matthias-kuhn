"""Publish a verified build via SFTP. The default operation is read-only."""
import argparse
import base64
import hashlib
import os
from pathlib import Path
import re
import secrets
import stat
import sys

import paramiko

from deploy_files import prepare, activate_delta

# IONOS Webhosting, see the provider link in DEPLOYMENT.md.
HOST_KEYS = {
    'J4oM+B2g7zZWAI3DolXR1e4vdIMrGO301kEN14/slsQ',
    'psLDE8kfhoS9GWrc/GTrdlPvyKPcWcGZv2JxOCvwF3w',
    '1gx2w8Rtv3wCgi7Jh8myf/KVd72cRQbow03UP8P095Q',
}
MARKER = '/.matthias-kuhn-release'
SITE = b'matthias-kuhn.at\n'
REQUIRED = ['index.html', '.htaccess', 'kontakt/index.html', 'sitemap-index.xml',
            'api/contact.php', 'api/mail/PHPMailer.php', 'api/mail/Exception.php',
            'api/mail/SMTP.php']


class Stop(Exception):
    """Only these messages are safe to print in public workflow logs."""


class IonosKeys(paramiko.MissingHostKeyPolicy):
    def missing_host_key(self, client, hostname, key):
        digest = hashlib.sha256(key.asbytes()).digest()
        if base64.b64encode(digest).decode().rstrip('=') not in HOST_KEYS:
            raise Stop('Unbekannter SSH-Hostschlüssel. IONOS-Fingerabdruck prüfen.')


def exists(sftp, path, check=stat.S_ISDIR):
    try:
        mode = sftp.lstat(path).st_mode
    except FileNotFoundError:
        return False
    if not check(mode):
        raise Stop('Unerwarteter Dateityp oder symbolischer Link am Ziel.')
    return True


def write_new(sftp, path, data):
    with sftp.open(path, 'wx') as stream:
        stream.write(data)
    if sftp.lstat(path).st_size != len(data):
        raise Stop('Unvollständige Datei auf dem Server.')


def inspect_target(sftp, target):
    if not exists(sftp, target):
        return False
    entries = set(sftp.listdir(target)) - {'.well-known'}
    if entries:
        if entries & {'wp-admin', 'wp-config.php', 'wp-login.php', 'index.php'} or not exists(
                sftp, target + MARKER, stat.S_ISREG):
            raise Stop('Im Ziel liegt bereits eine andere Website oder ein unbekannter Bestand.')
        with sftp.open(target + MARKER, 'rb') as stream:
            if stream.read(len(SITE) + 1) != SITE:
                raise Stop('Falsche Kennung im Zielverzeichnis.')
    exists(sftp, target + '/.well-known')
    return True


def inspect_parent_robots(sftp, root):
    # Only summarize matching directives. Never put hosting configuration
    # or other sites' settings in the public Actions log.
    path = root + '/.htaccess'
    try:
        attr = sftp.lstat(path)
        if not stat.S_ISREG(attr.st_mode) or attr.st_size > 256 * 1024:
            print('Übergeordnete .htaccess: Dateityp/Größe manuell prüfen.', flush=True)
            return
        with sftp.open(path, 'rb') as stream:
            lines = stream.read().decode('utf-8', errors='replace').splitlines()
        found = any(re.search(r'X-Robots-Tag', line, re.I) and re.search(r'\b(?:noindex|nofollow|noarchive)\b', line, re.I)
                    for line in lines if not line.lstrip().startswith('#'))
        print('Übergeordnete .htaccess: ' + ('Robots-Sperre gefunden (Geltungsbereich prüfen).' if found
                                            else 'Keine direkte Robots-Sperre gefunden.'), flush=True)
    except FileNotFoundError:
        print('Übergeordnete .htaccess: nicht vorhanden.', flush=True)
    except OSError:
        print('Übergeordnete .htaccess: nicht lesbar; bei Bedarf bei IONOS prüfen.', flush=True)


def deploy(sftp, dist, run, password, publish=False, jailed=False, turnstile=None):
    if not re.fullmatch(r'[0-9]+-[0-9]+', run):
        raise Stop('Ungültige Laufnummer.')
    if dist.is_symlink() or any(not (dist / name).is_file() for name in REQUIRED):
        raise Stop('Der Build ist unvollständig.')
    for path in dist.rglob('*'):
        if path.is_symlink() or (path.name.startswith('.') and path.name != '.htaccess'):
            raise Stop('Unzulässige Datei im Build.')
    # The login may already be restricted to /ci-pipeline. Never auto-detect a fallback.
    root = '' if jailed else '/ci-pipeline'
    if root and not exists(sftp, root):
        raise Stop('/ci-pipeline fehlt. Das Startverzeichnis des SFTP-Zugangs prüfen.')
    target = root + '/matthias-kuhn-prod'
    private = root + '/.matthias-kuhn-private'
    stage, previous = private + '/stage-' + run, private + '/before-' + run
    config = private + '/contact.php'
    present = inspect_target(sftp, target)
    prepared = exists(sftp, private)
    if prepared:
        if exists(sftp, stage) or exists(sftp, previous):
            raise Stop('Die Laufnummer ist bereits vorhanden.')
        exists(sftp, config, stat.S_ISREG)
        exists(sftp, private + '/requests.json', stat.S_ISREG)
    if not publish:
        inspect_parent_robots(sftp, root)
        print('SFTP-Ziel geprüft. Keine Dateien oder Einstellungen geändert.')
        return
    if not password or '\n' in password or '\r' in password:
        raise Stop('PROD_SMTP_PASSWORD fehlt oder enthält Zeilenumbrüche.')
    if not turnstile or '\n' in turnstile or '\r' in turnstile:
        raise Stop('PROD_TURNSTILE_SECRET fehlt oder enthält Zeilenumbrüche.')
    if not prepared:
        sftp.mkdir(private, 0o700)
    sftp.chmod(private, 0o700)
    if not exists(sftp, private + '/.htaccess', stat.S_ISREG):
        write_new(sftp, private + '/.htaccess', b'Require all denied\n')
    print('Lade den Build in ein separates Verzeichnis.', flush=True)
    plan = prepare(sftp, dist, stage, target, present)
    write_new(sftp, stage + MARKER, SITE)
    if inspect_target(sftp, target) != present:
        raise Stop('Ziel während des Uploads verändert.')
    # No credentials are placed in dist, in the artifact or in the web root.
    secret = password.replace('\\', '\\\\').replace("'", "\\'")
    turnstile_secret = turnstile.replace('\\', '\\\\').replace("'", "\\'")
    content = f"<?php\nreturn ['password' => '{secret}', 'rateKey' => '{secrets.token_hex(32)}', 'turnstileSecret' => '{turnstile_secret}'];\n"
    pending = config + '-' + run
    write_new(sftp, pending, content.encode())
    sftp.chmod(pending, 0o600)
    if exists(sftp, config, stat.S_ISREG):
        sftp.posix_rename(pending, config)
    else:
        sftp.rename(pending, config)

    print('Aktiviere den geprüften Build.', flush=True)
    if not plan['atomic']:
        activate_delta(sftp, target, stage, previous, plan)
        print('Veröffentlicht (Differenz-Aktivierung). Laufnummer ' + run)
        return
    if present:
        sftp.rename(target, previous)
    moved = False
    try:
        if present and exists(sftp, previous + '/.well-known'):
            sftp.rename(previous + '/.well-known', stage + '/.well-known')
            moved = True
        sftp.rename(stage, target)
    except OSError:
        if present:
            if moved:
                sftp.rename(stage + '/.well-known', previous + '/.well-known')
            sftp.rename(previous, target)
        raise
    print('Veröffentlicht. Laufnummer ' + run)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--publish', action='store_true')
    parser.add_argument('--ci-pipeline-is-root', action='store_true')
    args = parser.parse_args()
    for name in ['PROD_SFTP_HOST', 'PROD_SFTP_USER', 'PROD_SFTP_PASSWORD']:
        if not os.getenv(name):
            raise Stop(name + ' fehlt im Environment prod.')
    host = os.environ['PROD_SFTP_HOST']
    if not re.fullmatch(r'[a-zA-Z0-9.-]+', host):
        raise Stop('PROD_SFTP_HOST muss ein Hostname ohne Protokoll und Pfad sein.')
    run = os.environ['GITHUB_RUN_ID'] + '-' + os.environ['GITHUB_RUN_ATTEMPT']
    with paramiko.SSHClient() as client:
        client.set_missing_host_key_policy(IonosKeys())
        client.connect(host, port=22, username=os.environ['PROD_SFTP_USER'],
                       password=os.environ['PROD_SFTP_PASSWORD'], look_for_keys=False,
                       allow_agent=False, timeout=20, banner_timeout=20, auth_timeout=20)
        with client.open_sftp() as sftp:
            sftp.get_channel().settimeout(90)
            deploy(sftp, Path('dist'), run, os.getenv('PROD_SMTP_PASSWORD'),
                   args.publish, args.ci_pipeline_is_root, os.getenv('PROD_TURNSTILE_SECRET'))


if __name__ == '__main__':
    try:
        main()
    except Stop as exc:
        sys.exit(str(exc))
    except paramiko.AuthenticationException:
        sys.exit('SFTP-Anmeldung fehlgeschlagen.')
    except (OSError, paramiko.SSHException, EOFError, ValueError) as exc:
        sys.exit(f'SFTP-Fehler ({type(exc).__name__}). Zugang, Pfade, Rechte und Speicherplatz prüfen.')
