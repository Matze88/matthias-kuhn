"""Integration test against a local OpenSSH SFTP process, without a network login."""
import os
from pathlib import Path
import socket
import subprocess
import tempfile
from unittest.mock import patch

import paramiko

from deploy import IonosKeys, REQUIRED, Stop, deploy
from deploy_files import MANIFEST, DELTA


def expect_stop(action):
    try:
        action()
    except Stop:
        return
    raise AssertionError('Expected deployment to be rejected')


def test(sftp, root):
    dist = Path('dist')
    base = root / 'ci-pipeline'
    target = base / 'matthias-kuhn-prod'
    private = base / '.matthias-kuhn-private'
    password = "test'\\$secret"
    expect_stop(lambda: deploy(sftp, dist, '1-1', password, True, turnstile='test-turnstile'))
    base.mkdir()
    deploy(sftp, dist, '1-2', None)
    assert not list(base.iterdir())
    other = base / 'prod'
    other.mkdir()
    (other / 'index.html').write_text('unchanged')
    target.symlink_to(other)
    expect_stop(lambda: deploy(sftp, dist, '1-3', password, True, turnstile='test-turnstile'))
    target.unlink()
    target.mkdir()
    wp = target / 'wp-config.php'
    wp.touch()
    expect_stop(lambda: deploy(sftp, dist, '1-4', password, True, turnstile='test-turnstile'))
    assert wp.exists() and not private.exists()
    wp.unlink()
    token = target / '.well-known' / 'token'
    token.parent.mkdir()
    token.write_text('keep')
    expect_stop(lambda: deploy(sftp, dist, '2-0', password, True))
    assert not private.exists()
    deploy(sftp, dist, '2-1', password, True, turnstile='test-turnstile')
    assert (target / 'index.html').read_bytes() == (dist / 'index.html').read_bytes()
    config = private / 'contact.php'
    assert config.stat().st_mode & 0o777 == 0o600
    assert not (target / 'contact.php').exists()
    assert subprocess.check_output(['php', '-r', "echo (require $argv[1])['password'];",
                                    str(config)]).decode() == password
    assert subprocess.check_output(['php', '-r', "echo (require $argv[1])['turnstileSecret'];",
                                    str(config)]).decode() == 'test-turnstile'
    assert b'test-turnstile' not in (target / 'index.html').read_bytes()
    (target / 'old.txt').touch()
    rename = sftp.rename

    def fail_switch(source, destination):
        if source.endswith('/stage-2-2'):
            raise OSError('simulated activation failure')
        rename(source, destination)

    with patch.object(sftp, 'rename', fail_switch):
        try:
            deploy(sftp, dist, '2-2', password, True, turnstile='test-turnstile')
        except OSError as exc:
            assert str(exc) == 'simulated activation failure'
        else:
            raise AssertionError('Expected simulated failure')
    assert token.read_text() == 'keep' and (target / 'old.txt').exists()
    deploy(sftp, dist, '2-3', password, True, turnstile='test-turnstile')
    assert not (target / 'old.txt').exists()
    assert (private / 'before-2-3/old.txt').exists()
    assert token.read_text() == 'keep'
    assert (other / 'index.html').read_text() == 'unchanged'
    (target / '.matthias-kuhn-release').write_text('unknown')
    expect_stop(lambda: deploy(sftp, dist, '2-4', password, True, turnstile='test-turnstile'))


def test_jailed(sftp, root):
    # The existing SFTP login maps /ci-pipeline to /. The two neighboring
    # mk-newmedia directories must never be treated as deployment targets.
    assert not (root / 'ci-pipeline').exists()
    for name in ['prod', 'staging']:
        (root / name).mkdir()
        (root / name / 'index.html').write_text(name)
    target = root / 'matthias-kuhn-prod'
    target.mkdir()
    private = root / '.matthias-kuhn-private'
    with tempfile.TemporaryDirectory() as fixture:
        dist = Path(fixture)
        for name in REQUIRED:
            file = dist / name
            file.parent.mkdir(parents=True, exist_ok=True)
            file.write_text('fixture')
        expect_stop(lambda: deploy(sftp, dist, '3-1', None))
        deploy(sftp, dist, '3-2', None, jailed=True)
        assert not private.exists() and not list(target.iterdir())
        deploy(sftp, dist, '3-3', 'fake-password', publish=True, jailed=True, turnstile='test-turnstile')
        assert (target / 'index.html').read_text() == 'fixture'
        assert (private / 'contact.php').is_file()
        assert not (root / 'ci-pipeline').exists()
        for name in ['prod', 'staging']:
            assert (root / name / 'index.html').read_text() == name


def test_incremental(sftp, root):
    target = root / 'matthias-kuhn-prod'
    private = root / '.matthias-kuhn-private'
    other = root / 'prod'
    other.mkdir()
    (other / 'index.html').write_text('unchanged')
    with tempfile.TemporaryDirectory() as fixture:
        dist = Path(fixture)
        for name in REQUIRED:
            file = dist / name
            file.parent.mkdir(parents=True, exist_ok=True)
            file.write_text('fixture')
        photos = dist / 'fotos'
        photos.mkdir()
        for name in ['same.webp', 'change.webp', 'remove.webp']:
            (photos / name).write_bytes(b'old')
        deploy(sftp, dist, '4-1', 'fake-password', publish=True, jailed=True, turnstile='test-turnstile')
        # Migrate an existing release without hashes. Identical sizes alone
        # must not hide a changed file. No unchanged file may be sent again.
        (target / MANIFEST).unlink()
        (photos / 'change.webp').write_bytes(b'new')
        (photos / 'remove.webp').unlink()
        (photos / 'add.webp').write_bytes(b'new file')
        with patch.object(sftp, 'put', wraps=sftp.put) as uploads:
            deploy(sftp, dist, '4-2', 'fake-password', publish=True, jailed=True, turnstile='test-turnstile')
            assert {Path(call.args[0]).name for call in uploads.call_args_list} == {'change.webp', 'add.webp'}
        assert (target / 'fotos/same.webp').read_bytes() == b'old'
        assert (target / 'fotos/change.webp').read_bytes() == b'new'
        assert not (target / 'fotos/remove.webp').exists()
        assert (private / 'before-4-2/fotos/change.webp').read_bytes() == b'old'
        assert (private / 'before-4-2/fotos/remove.webp').exists()
        assert (target / MANIFEST).exists()
        assert (target / 'fotos/same.webp').stat().st_ino == (private / 'before-4-2/fotos/same.webp').stat().st_ino
        # Hosts without the hardlink extension still never upload unchanged files.
        (photos / 'change.webp').write_bytes(b'xyz')
        (photos / 'add.webp').unlink()
        (photos / 'second.webp').write_bytes(b'second')
        with patch('deploy_files.hardlink', side_effect=OSError('unsupported')):
            with patch.object(sftp, 'put', wraps=sftp.put) as uploads:
                deploy(sftp, dist, '4-3', 'fake-password', publish=True, jailed=True, turnstile='test-turnstile')
                assert {Path(call.args[0]).name for call in uploads.call_args_list} == {'change.webp', 'second.webp'}
        assert (target / 'fotos/same.webp').read_bytes() == b'old'
        assert (target / 'fotos/change.webp').read_bytes() == b'xyz'
        assert (target / 'fotos/second.webp').exists()
        assert not (target / 'fotos/add.webp').exists()
        assert (private / f'before-4-3/{DELTA}').exists()
        assert (private / 'before-4-3/fotos/change.webp').read_bytes() == b'new'
        assert (private / 'before-4-3/fotos/add.webp').read_bytes() == b'new file'
        # An interrupted activation must restore replaced files and leave
        # unchanged assets intact. Manifest is switched after page assets.
        (photos / 'change.webp').write_bytes(b'bad')
        (dist / 'index.html').write_text('updated')
        replace = sftp.posix_rename
        def fail(source, destination):
            if '/stage-4-4/' in source and source.endswith('/index.html'):
                raise OSError('simulated delta failure')
            replace(source, destination)
        with patch('deploy_files.hardlink', side_effect=OSError('unsupported')):
            with patch.object(sftp, 'posix_rename', fail):
                try:
                    deploy(sftp, dist, '4-4', 'fake-password', publish=True, jailed=True, turnstile='test-turnstile')
                except OSError as exc:
                    assert str(exc) == 'simulated delta failure'
                else:
                    raise AssertionError('Expected simulated error')
        assert (target / 'fotos/change.webp').read_bytes() == b'xyz'
        assert (target / 'fotos/same.webp').read_bytes() == b'old'
        assert (target / 'index.html').read_text() == 'fixture'
        assert (other / 'index.html').read_text() == 'unchanged'


def run_test(server, test_case):
    with tempfile.TemporaryDirectory() as tmp:
        root = Path(tmp)

        class LocalSFTP(paramiko.SFTPClient):
            def _log(self, *args):
                pass  # A local socket has no SSH channel name.

            def _adjust_cwd(self, path):
                relative = Path(path).relative_to('/')
                assert '..' not in relative.parts
                return os.fsencode(root / relative)

        client, remote = socket.socketpair()
        with subprocess.Popen([server], stdin=remote, stdout=remote, cwd=tmp) as process:
            remote.close()
            with client, LocalSFTP(client) as sftp:
                test_case(sftp, root)


if __name__ == '__main__':
    expect_stop(lambda: IonosKeys().missing_host_key(None, None, paramiko.RSAKey.generate(2048)))
    server = os.getenv('SFTP_SERVER', '/usr/lib/openssh/sftp-server')
    run_test(server, test)
    run_test(server, test_jailed)
    run_test(server, test_incremental)
    print('Local SFTP checks passed.')
