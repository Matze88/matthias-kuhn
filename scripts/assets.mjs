// The approved HTML and the optimized WebP archives are tracked in Git.
// Materialize only their static assets, never execute embedded scripts.
import { readFileSync, readdirSync, mkdirSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { unzipSync } from 'fflate';

const output = 'public/design';
mkdirSync(output, { recursive: true });
mkdirSync('public/fotos', { recursive: true });
function write(name, bytes) {
  if (!existsSync(name) || !readFileSync(name).equals(bytes)) writeFileSync(name, bytes);
}
const html = readFileSync('design/matthias-kuhn-tourenjournal.html', 'utf8');
const embedded = JSON.parse(html.split('const embedded=')[1].split(';\nconst assets')[0]);
const fonts = [...html.matchAll(/data:font\/woff2;base64,([A-Za-z0-9+/=]+)/g)];
if (fonts.length !== 3) throw Error('Expected three local fonts');
for (const [i, name] of ['dm', 'manrope', 'caveat'].entries()) {
  write(join(output, name + '.woff2'), Buffer.from(fonts[i][1], 'base64'));
}
write(
  join(output, 'OFL.txt'),
  Buffer.from(html.split('</style>')[1].split('<!--')[1].split('-->')[0].trim()),
);
for (const [id, uri] of Object.entries(embedded)) {
  if (!/^\w+$/.test(id)) throw Error('Invalid image key');
  const ext = uri.match(/^data:image\/(png|jpeg|webp|svg)(?:\+xml)?;base64,/)[1];
  write(join(output, id + '.' + ext), Buffer.from(uri.split(',')[1], 'base64'));
}
const packed = new Set();
for (const bundle of readdirSync('media')
  .filter((file) => file.endsWith('.zip'))
  .sort()) {
  const files = unzipSync(readFileSync(join('media', bundle)));
  for (const [name, data] of Object.entries(files)) {
    if (
      !/^\d+(-s)?\.webp$/.test(name) ||
      packed.has(name) ||
      Buffer.from(data.subarray(8, 12)).toString() !== 'WEBP'
    )
      throw Error('Unexpected image ' + name);
    packed.add(name);
    write(join('public/fotos', name), Buffer.from(data));
  }
}
if (packed.size !== 1378) throw Error('Incomplete media archive');
