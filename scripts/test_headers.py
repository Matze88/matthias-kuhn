"""Exercise the production .htaccess beneath an inherited noindex rule on Apache."""
import http.client
import os
from pathlib import Path
import shutil
import socket
import ssl
import subprocess
import tempfile
import time


def port():
    with socket.socket() as sock:
        sock.bind(('127.0.0.1', 0))
        return sock.getsockname()[1]


def test():
    apache = os.environ.get('APACHE_BIN', '/usr/sbin/apache2')
    modules = os.environ.get('APACHE_MODULE_DIR', '/usr/lib/apache2/modules')
    with tempfile.TemporaryDirectory() as tmp:
        root = Path(tmp)
        public = root / 'parent' / 'prod'
        public.mkdir(parents=True)
        (public.parent / '.htaccess').write_text('Header always set X-Robots-Tag "noindex, nofollow, noarchive"\nHeader onsuccess set X-Robots-Tag "noindex, nofollow"\n')
        shutil.copyfile('dist/.htaccess', public / '.htaccess')
        for name in ['index.html', '404.html', 'sitemap-index.xml', 'kontakt/index.html', 'api/contact.php']:
            path = public / name
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text('fixture')
        cert, key = root / 'cert.pem', root / 'key.pem'
        subprocess.run(['openssl', 'req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '1',
                        '-subj', '/CN=localhost', '-addext', 'subjectAltName=IP:127.0.0.1',
                        '-keyout', str(key), '-out', str(cert)], check=True,
                       stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        http_port, https_port = port(), port()
        while https_port == http_port:
            https_port = port()
        names = ['mpm_event', 'authz_core', 'dir', 'mime', 'rewrite', 'headers', 'filter',
                 'deflate', 'setenvif', 'ssl', 'socache_shmcb']
        lines = '\n'.join(f'LoadModule {name}_module "{modules}/mod_{name}.so"' for name in names)
        (root / 'mime.types').write_text('text/html html\napplication/xml xml\n')
        conf = root / 'httpd.conf'
        conf.write_text(f'''ServerRoot "{root}"
ServerName localhost
Listen 127.0.0.1:{http_port}
Listen 127.0.0.1:{https_port}
PidFile "{root}/apache.pid"
ErrorLog "{root}/error.log"
{lines}
TypesConfig "{root}/mime.types"
DocumentRoot "{public}"
<Directory "{public.parent}">
  Options FollowSymLinks
  AllowOverride FileInfo
  Require all granted
  DirectoryIndex index.html
</Directory>
<VirtualHost 127.0.0.1:{https_port}>
  ServerName matthias-kuhn.at
  ServerAlias www.matthias-kuhn.at preview.example
  SSLEngine on
  SSLCertificateFile "{cert}"
  SSLCertificateKeyFile "{key}"
</VirtualHost>
''')
        process = subprocess.Popen([apache, '-X', '-f', str(conf)],
                                   stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        try:
            for i in range(50):
                if process.poll() is not None:
                    raise RuntimeError((root / 'error.log').read_text() if (root / 'error.log').exists() else 'Apache failed')
                try:
                    with socket.create_connection(('127.0.0.1', http_port), timeout=.2):
                        break
                except OSError:
                    time.sleep(.1)
            else:
                raise RuntimeError('Apache did not start')
            context = ssl.create_default_context(cafile=str(cert))
            def probe(host, path, tls=True):
                conn = (http.client.HTTPSConnection('127.0.0.1', https_port, context=context, timeout=5) if tls
                        else http.client.HTTPConnection('127.0.0.1', http_port, timeout=5))
                try:
                    conn.request('HEAD', path, headers={'Host': host})
                    response = conn.getresponse()
                    return response.status, response.headers
                finally:
                    conn.close()
            for path in ['/', '/sitemap-index.xml']:
                code, headers = probe('matthias-kuhn.at', path)
                assert code == 200 and not headers.get_all('X-Robots-Tag'), (path, code, headers)
                assert headers.get_all('Strict-Transport-Security') == ['max-age=31536000']
                assert 'challenges.cloudflare.com' not in headers['Content-Security-Policy']
                code, headers = probe('preview.example', path)
                assert code == 200 and 'noindex' in ','.join(headers.get_all('X-Robots-Tag', []))
                assert not headers.get_all('Strict-Transport-Security')
            for path in ['/kontakt/', '/kontakt/index.html']:
                code, headers = probe('matthias-kuhn.at', path)
                assert code == 200 and 'frame-src https://challenges.cloudflare.com' in headers['Content-Security-Policy']
                assert len(headers.get_all('Content-Security-Policy')) == 1
            for path in ['/api/contact.php', '/404.html', '/missing/']:
                code, headers = probe('matthias-kuhn.at', path)
                assert code == (404 if path == '/missing/' else 200) and 'noindex' in ','.join(headers.get_all('X-Robots-Tag', []))
            code, headers = probe('www.matthias-kuhn.at', '/')
            assert code == 301 and headers['Location'] == 'https://matthias-kuhn.at/'
            assert headers['Strict-Transport-Security'] == 'max-age=31536000'
            code, headers = probe('matthias-kuhn.at', '/', tls=False)
            assert code == 301 and not headers.get_all('Strict-Transport-Security')
        finally:
            process.terminate()
            process.wait(timeout=10)
    print('Apache: inherited noindex, production HSTS, preview and error protection passed.')


if __name__ == '__main__':
    test()
