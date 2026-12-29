"""Prepare and activate a release without retransmitting unchanged files."""
from collections import Counter
import hashlib
import json
from pathlib import Path, PurePosixPath
import stat
import tempfile

from paramiko.sftp import CMD_EXTENDED, CMD_STATUS

MANIFEST = '.matthias-kuhn-files.json'
DELTA = '.matthias-kuhn-delta.json'
MARKER = '.matthias-kuhn-release'


def digest(stream):
    value = hashlib.sha256()
    while chunk := stream.read(256 * 1024):
        value.update(chunk)
    return value.hexdigest()


def safe_name(name):
    return bool(name and name not in {'.', '..'} and '/' not in name and '\\' not in name)


def attributes(sftp, path):
    try:
        return sftp.lstat(path)
    except FileNotFoundError:
        return None


def mkdirs(sftp, base, relative):
    current = base
    for part in PurePosixPath(relative).parts[:-1]:
        if not safe_name(part):
            raise ValueError('Invalid directory name')
        current += '/' + part
        attr = attributes(sftp, current)
        if attr is None:
            sftp.mkdir(current, 0o755)
        elif not stat.S_ISDIR(attr.st_mode):
            raise OSError('Unsafe existing directory')


def inventory(sftp, target):
    """List the managed release, leaving ACME challenges entirely alone."""
    found = {}
    def walk(directory, relative=''):
        for entry in sftp.listdir_attr(directory):
            name = entry.filename
            if not safe_name(name):
                raise OSError('Invalid remote path')
            if not relative and name in {'.well-known', MARKER, MANIFEST}:
                continue
            path = relative + name
            if stat.S_ISDIR(entry.st_mode):
                walk(f'{directory}/{name}', path + '/')
            elif stat.S_ISREG(entry.st_mode):
                found[path] = entry
            else:
                raise OSError('Unexpected remote file type')
    walk(target)
    return found


def read_manifest(sftp, target):
    path = f'{target}/{MANIFEST}'
    attr = attributes(sftp, path)
    if attr is None:
        return {}
    if not stat.S_ISREG(attr.st_mode) or attr.st_size > 5 * 1024 * 1024:
        raise OSError('Invalid release manifest')
    with sftp.open(path, 'rb') as stream:
        data = json.loads(stream.read())
    if not isinstance(data, dict) or data.get('version') != 1 or not isinstance(data.get('files'), dict):
        raise ValueError('Invalid release manifest')
    return data['files']


def write_json(sftp, path, value):
    data = (json.dumps(value, separators=(',', ':'), sort_keys=True) + '\n').encode()
    with sftp.open(path, 'wx') as stream:
        stream.write(data)
    if sftp.lstat(path).st_size != len(data):
        raise OSError('Incomplete manifest')


def stored_hash(sftp, target, path, attr, cache):
    item = cache.get(path, {})
    if isinstance(item, dict) and item.get('size') == attr.st_size and item.get('mtime') == attr.st_mtime:
        sha = item.get('sha256')
        if isinstance(sha, str) and len(sha) == 64:
            return sha
    # The first update of an existing release has no manifest. Read and hash
    # its files once, rather than assuming equal size means equal content.
    with sftp.open(f'{target}/{path}', 'rb') as stream:
        stream.prefetch(attr.st_size)
        return digest(stream)


def entry(attr, sha):
    return {'size': attr.st_size, 'mtime': attr.st_mtime, 'sha256': sha}


def hardlink(sftp, old, new):
    # OpenSSH's server-side hardlink extension. The stage and webroot are
    # siblings on the same filesystem; no file content crosses the network.
    sftp._request(CMD_EXTENDED, 'hardlink@openssh.com', sftp._adjust_cwd(old), sftp._adjust_cwd(new))


class LinkResponses:
    def __init__(self, sftp):
        self.sftp = sftp
        self.completed = 0
        self.failed = False

    def _async_response(self, command, message, _number):
        self.completed += 1
        try:
            if command != CMD_STATUS:
                raise OSError('Unexpected link response')
            self.sftp._convert_status(message)
        except OSError:
            self.failed = True


def hardlink_many(sftp, target, stage, names):
    # Pipeline a bounded number of independent requests so high latency does
    # not impose a round trip for every reused photo. Inspect every status.
    for i in range(0, len(names), 32):
        batch = names[i:i + 32]
        responses = LinkResponses(sftp)
        for name in batch:
            sftp._async_request(responses, CMD_EXTENDED, 'hardlink@openssh.com',
                                sftp._adjust_cwd(target + '/' + name),
                                sftp._adjust_cwd(stage + '/' + name))
        while responses.completed < len(batch):
            sftp._read_response()
        if responses.failed:
            raise OSError('Server-side link failed')


def prepare(sftp, dist, stage, target, present):
    old = inventory(sftp, target) if present else {}
    cache = read_manifest(sftp, target) if present else {}
    sftp.mkdir(stage, 0o755)
    paths = sorted(dist.rglob('*'))
    files = [p for p in paths if p.is_file()]
    for path in paths:
        if path.is_dir():
            sftp.mkdir(stage + '/' + path.relative_to(dist).as_posix(), 0o755)
    records, changed, reused = {}, [], []
    counts = Counter()
    atomic = True
    for i, path in enumerate(files, 1):
        name = path.relative_to(dist).as_posix()
        dest = stage + '/' + name
        existing = old.get(name)
        with path.open('rb') as stream:
            sha = digest(stream)
        size = path.stat().st_size
        same = (existing is not None and existing.st_size == size
                and stored_hash(sftp, target, name, existing, cache) == sha)
        if same:
            reused.append(name)
            counts['reused_bytes'] += size
            records[name] = entry(existing, sha)
            if len(reused) == 1:
                try:
                    hardlink(sftp, target + '/' + name, dest)
                except OSError:
                    # No dependence on host extensions for reuse. The delta
                    # activation will keep these files at their live paths.
                    atomic = False
                    print('Serverseitige Verknüpfungen nicht verfügbar. Verwende Differenz-Aktivierung.', flush=True)
        else:
            attr = sftp.put(str(path), dest, confirm=True)
            if attr.st_size != size:
                raise OSError('Incomplete file')
            records[name] = entry(attr, sha)
            changed.append(name)
            counts['sent_bytes'] += size
        if i % 100 == 0 or i == len(files):
            print(f'Fortschritt {i}/{len(files)}: {len(reused)} wiederverwendet, '
                  f'{len(changed)} übertragen ({counts["sent_bytes"] / 1048576:.1f} MiB).', flush=True)
    if atomic and len(reused) > 1:
        print(f'Verknüpfe {len(reused) - 1} unveränderte Dateien direkt auf dem Server.', flush=True)
        try:
            hardlink_many(sftp, target, stage, reused[1:])
        except OSError:
            atomic = False
            print('Serverseitige Verknüpfungen fehlgeschlagen. Verwende Differenz-Aktivierung.', flush=True)
    write_json(sftp, stage + '/' + MANIFEST, {'version': 1, 'files': records})
    removed = sorted(set(old) - set(records))
    print(f'Dateien: {len(reused)} unverändert ({counts["reused_bytes"] / 1048576:.1f} MiB), '
          f'{len(changed)} neu/geändert, {len(removed)} entfallen.', flush=True)
    return {'atomic': atomic, 'changed': changed, 'removed': removed, 'reused': reused,
            'old': old, 'has_manifest': present and attributes(sftp, target + '/' + MANIFEST) is not None}


def backup_copy(sftp, source, destination, expected):
    # Only files being replaced need to be backed up in delta mode. A
    # temporary local file keeps memory bounded and is deleted immediately.
    with tempfile.TemporaryFile() as temp:
        sftp.getfo(source, temp)
        if temp.tell() != expected:
            raise OSError('Incomplete backup')
        temp.seek(0)
        attr = sftp.putfo(temp, destination, file_size=expected, confirm=True)
        if attr.st_size != expected:
            raise OSError('Incomplete backup')


def activate_delta(sftp, target, stage, previous, plan):
    """Fallback for a host without hardlinks. Stage all uploads first, back
    up replaced files, then replace individual files atomically. Unchanged
    content stays at its original path; .well-known is never enumerated.
    """
    old, changed, removed = plan['old'], plan['changed'], plan['removed']
    replacements = sorted(set(changed) & set(old))
    additions = sorted(set(changed) - set(old))
    if plan['has_manifest']:
        replacements.append(MANIFEST)
    else:
        additions.append(MANIFEST)
    sftp.mkdir(previous, 0o700)
    # Confirm that path shapes match before publishing anything. The current
    # site uses stable directories and filename-based assets.
    for name in changed:
        attr = attributes(sftp, target + '/' + name)
        if attr is not None and not stat.S_ISREG(attr.st_mode):
            raise OSError('Remote path is not a regular file')
        current = target
        for component in PurePosixPath(name).parts[:-1]:
            current += '/' + component
            attr = attributes(sftp, current)
            if attr is not None and not stat.S_ISDIR(attr.st_mode):
                raise OSError('Unsafe live directory')
    # Persist the recovery plan before applying changes. It contains paths,
    # not credentials. The backup is outside the webroot.
    write_json(sftp, previous + '/' + DELTA,
               {'replaced': replacements, 'added': additions, 'removed': removed})
    for name in replacements:
        mkdirs(sftp, previous, name)
        attr = sftp.lstat(target + '/' + name)
        backup_copy(sftp, target + '/' + name, previous + '/' + name, attr.st_size)
    for name in removed:
        mkdirs(sftp, previous, name)
    # Install new dependencies/images before changing HTML and delete old
    # dependencies only once every page has been switched.
    def order(name):
        return (2 if name == MANIFEST else 1 if name.endswith('.html') else 0, name)
    applied = []
    try:
        for name in sorted(replacements + additions, key=order):
            mkdirs(sftp, target, name)
            if name in replacements:
                sftp.posix_rename(stage + '/' + name, target + '/' + name)
                applied.append(('replace', name))
            else:
                sftp.rename(stage + '/' + name, target + '/' + name)
                applied.append(('add', name))
        for name in removed:
            sftp.rename(target + '/' + name, previous + '/' + name)
            applied.append(('remove', name))
    except OSError:
        for action, name in reversed(applied):
            if action == 'replace':
                sftp.posix_rename(previous + '/' + name, target + '/' + name)
            elif action == 'add':
                sftp.rename(target + '/' + name, stage + '/' + name)
            else:
                sftp.rename(previous + '/' + name, target + '/' + name)
        raise
