"""Integration test against a local OpenSSH SFTP process, without a network login."""
import os
from pathlib import Path
import socket
import subprocess
import tempfile
from unittest.mock import patch

import paramiko

from deploy import IonosKeys, REQUIRED, Stop, deploy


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
    expect_stop(lambda: deploy(sftp, dist, '1-1', password, True))
    base.mkdir()
    deploy(sftp, dist, '1-2', None)
    assert not list(base.iterdir())
    other = base / 'prod'
    other.mkdir()
    (other / 'index.html').write_text('unchanged')
    target.symlink_to(other)
    expect_stop(lambda: deploy(sftp, dist, '1-3', password, True))
    target.unlink()
    target.mkdir()
    wp = target / 'wp-config.php'
    wp.touch()
    expect_stop(lambda: deploy(sftp, dist, '1-4', password, True))
    assert wp.exists() and not private.exists()
    wp.unlink()
    token = target / '.well-known' / 'token'
    token.parent.mkdir()
    token.write_text('keep')
    deploy(sftp, dist, '2-1', password, True)
    assert (target / 'index.html').read_bytes() == (dist / 'index.html').read_bytes()
    config = private / 'contact.php'
    assert config.stat().st_mode & 0o777 == 0o600
    assert not (target / 'contact.php').exists()
    assert subprocess.check_output(['php', '-r', "echo (require $argv[1])['password'];",
                                    str(config)]).decode() == password
    (target / 'old.txt').touch()
    rename = sftp.rename

    def fail_switch(source, destination):
        if source.endswith('/stage-2-2'):
            raise OSError('simulated activation failure')
        rename(source, destination)

    with patch.object(sftp, 'rename', fail_switch):
        try:
            deploy(sftp, dist, '2-2', password, True)
        except OSError as exc:
            assert str(exc) == 'simulated activation failure'
        else:
            raise AssertionError('Expected simulated failure')
    assert token.read_text() == 'keep' and (target / 'old.txt').exists()
    deploy(sftp, dist, '2-3', password, True)
    assert not (target / 'old.txt').exists()
    assert (private / 'before-2-3/old.txt').exists()
    assert token.read_text() == 'keep'
    assert (other / 'index.html').read_text() == 'unchanged'
    (target / '.matthias-kuhn-release').write_text('unknown')
    expect_stop(lambda: deploy(sftp, dist, '2-4', password, True))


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
        deploy(sftp, dist, '3-3', 'fake-password', publish=True, jailed=True)
        assert (target / 'index.html').read_text() == 'fixture'
        assert (private / 'contact.php').is_file()
        assert not (root / 'ci-pipeline').exists()
        for name in ['prod', 'staging']:
            assert (root / name / 'index.html').read_text() == name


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
    print('Local SFTP checks passed.')
