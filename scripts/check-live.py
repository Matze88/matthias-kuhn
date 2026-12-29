"""Read-only production smoke test for indexability, HTTPS and the contact endpoint."""
import argparse
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from html.parser import HTMLParser
import re
import sys
from urllib.error import HTTPError
from urllib.parse import urlsplit
from urllib.request import Request, urlopen
from xml.etree import ElementTree as ET

ORIGIN = 'https://matthias-kuhn.at'
BLOCKED = re.compile(r'\b(?:noindex|nofollow|noarchive|none)\b', re.I)
MAX_BYTES = 5 * 1024 * 1024


class Page(HTMLParser):
    def __init__(self):
        super().__init__()
        self.robots, self.canonicals = [], []

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag == 'meta' and attrs.get('name', '').lower() in {'robots', 'googlebot', 'bingbot'}:
            self.robots.append(attrs.get('content', ''))
        if tag == 'link' and 'canonical' in attrs.get('rel', '').lower().split():
            self.canonicals.append(attrs.get('href', ''))


def get(url):
    req = Request(url, headers={'User-Agent': 'matthias-kuhn.at production check/1.0', 'Accept-Encoding': 'identity'})
    try:
        response = urlopen(req, timeout=20)
    except HTTPError as exc:
        response = exc
    with response:
        body = response.read(MAX_BYTES + 1)
        if len(body) > MAX_BYTES:
            raise ValueError('Antwort unerwartet groß')
        return response.status, response.geturl(), response.headers, body


def public_url(url):
    p = urlsplit(url)
    return p.scheme == 'https' and p.netloc == 'matthias-kuhn.at' and not p.fragment


def headers_issues(headers):
    issues = []
    if BLOCKED.search(', '.join(headers.get_all('X-Robots-Tag', []))):
        issues.append('X-Robots-Tag blockiert Indexierung')
    match = re.search(r'(?:^|;)\s*max-age\s*=\s*(\d+)', headers.get('Strict-Transport-Security', ''), re.I)
    if not match or int(match.group(1)) < 31536000:
        issues.append('HSTS fehlt/zu kurz')
    return issues


def page_issues(url):
    try:
        code, final, headers, body = get(url)
        issues = headers_issues(headers)
        if code != 200 or final != url:
            issues.append(f'HTTP {code} oder Weiterleitung')
        if 'text/html' not in headers.get('Content-Type', ''):
            issues.append('HTML fehlt')
        page = Page()
        page.feed(body.decode('utf-8', errors='replace'))
        if any(BLOCKED.search(rule) for rule in page.robots):
            issues.append('Robots-Meta blockiert Indexierung')
        if page.canonicals != [url]:
            issues.append('Canonical stimmt nicht')
        return url, issues
    except (OSError, ValueError) as exc:
        return url, [f'Abruf fehlgeschlagen ({type(exc).__name__})']


def sitemap(url, visited, urls, failures):
    if not public_url(url) or url in visited or len(visited) >= 30:
        raise ValueError('Ungültiger oder wiederholter Sitemap-Pfad')
    visited.add(url)
    code, final, headers, body = get(url)
    if code != 200 or final != url:
        raise ValueError('Sitemap nicht direkt erreichbar')
    issues = headers_issues(headers)
    if issues:
        failures.append((url, issues))
    root = ET.fromstring(body)
    ns = '{http://www.sitemaps.org/schemas/sitemap/0.9}'
    if root.tag == ns + 'sitemapindex':
        for entry in root.findall(f'{ns}sitemap/{ns}loc'):
            sitemap(entry.text or '', visited, urls, failures)
    elif root.tag == ns + 'urlset':
        for entry in root.findall(f'{ns}url/{ns}loc'):
            loc = entry.text or ''
            if not public_url(loc) or loc in urls:
                raise ValueError('Ungültige oder doppelte Sitemap-URL')
            urls.add(loc)
    else:
        raise ValueError('Keine gültige Sitemap')


def run(sample=False):
    failures = []
    urls = set()
    sitemap(ORIGIN + '/sitemap-index.xml', set(), urls, failures)
    if not urls:
        raise ValueError('Leere Sitemap')
    for path in ['/robots.txt', '/llms.txt']:
        url = ORIGIN + path
        code, final, headers, body = get(url)
        issues = headers_issues(headers)
        if code != 200 or final != url or not body:
            issues.append(f'HTTP {code} oder leer')
        if path == '/robots.txt' and (b'Sitemap: ' + (ORIGIN + '/sitemap-index.xml').encode() not in body
                                     or re.search(rb'^\s*Disallow:\s*/\s*$', body, re.I | re.M)):
            issues.append('robots.txt prüfen')
        if issues:
            failures.append((url, issues))
    # The www and plain HTTP entrypoints must resolve to the canonical HTTPS origin.
    for url in ['http://matthias-kuhn.at/', 'https://www.matthias-kuhn.at/']:
        code, final, headers, _ = get(url)
        issues = headers_issues(headers)
        if code != 200 or final != ORIGIN + '/':
            issues.append('HTTPS-Weiterleitung stimmt nicht')
        if issues:
            failures.append((url, issues))
    # GET is intentionally used. A real submission would send an email.
    code, final, headers, _ = get(ORIGIN + '/api/contact.php')
    if code != 405 or final != ORIGIN + '/api/contact.php' or not re.search(
            r'\bnoindex\b', ', '.join(headers.get_all('X-Robots-Tag', [])), re.I):
        failures.append((ORIGIN + '/api/contact.php', ['GET/Noindex des Endpunkts stimmt nicht']))
    pages = sorted(urls)
    if sample:
        pages = [url for url in pages if url in {ORIGIN + '/', ORIGIN + '/journal/', ORIGIN + '/kontakt/', ORIGIN + '/about/'}]
    print(f'Sitemap: {len(urls)} URLs. Prüfe {len(pages)} HTML-Seiten.', flush=True)
    with ThreadPoolExecutor(max_workers=6) as pool:
        for i, (url, issues) in enumerate(pool.map(page_issues, pages), 1):
            if issues:
                failures.append((url, issues))
            if i % 50 == 0:
                print(f'Fortschritt: {i}/{len(pages)}', flush=True)
    counts = Counter(issue for _, issues in failures for issue in issues)
    for issue, count in counts.most_common():
        print(f'{count} × {issue}')
    for url, issues in failures[:12]:
        print(f'{url}: {", ".join(issues)}')
    if failures:
        print(f'{len(failures)} Antworten mit Prüffunden. Vor der Sitemap-Einreichung beheben.')
        return 1
    print('Öffentliche URLs indexierbar, HSTS aktiv, Kontakt-Endpunkt geschützt.')
    return 0


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--sample', action='store_true', help='Nur vier zentrale HTML-Seiten prüfen')
    try:
        sys.exit(run(parser.parse_args().sample))
    except (OSError, ValueError, ET.ParseError) as exc:
        sys.exit(f'Live-Prüfung fehlgeschlagen ({type(exc).__name__}): {exc}')
