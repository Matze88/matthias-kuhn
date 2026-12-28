"""Integration test against a local OpenSSH SFTP process, without a network login."""
import os
from pathlib import Path
import socket
import subprocess
import tempfile
from unittest.mock import patch

import paramiko

from deploy import IonosKeys, Stop, deploy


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
    other = root / 'prod'
    other.mkdir()
    (other / 'index.html').write_text('unchanged')
    password = "test'\\$secret"
    expect_stop(lambda: deploy(sftp, dist, '1-1', password, True))
    base.mkdir()
    deploy(sftp, dist, '1-2', None)
    assert not list(base.iterdir())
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


if __name__ == '__main__':
    expect_stop(lambda: IonosKeys().missing_host_key(None, None, paramiko.RSAKey.generate(2048)))
    server = os.getenv('SFTP_SERVER', '/usr/lib/openssh/sftp-server')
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
                test(sftp, root)
    print('Local SFTP checks passed.')
