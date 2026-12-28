// The approved HTML and the optimized WebP archives are tracked in Git.
// Materialize only their static assets, never execute embedded scripts.
import { readFileSync, readdirSync, mkdirSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';
import { createHash } from 'node:crypto';
import { collections, picture, tours } from '../src/data/tours.js';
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
const photoIds = Object.keys(JSON.parse(readFileSync('src/content/photos.json', 'utf8')));
if (packed.size !== 2 * photoIds.length || photoIds.some(id => !packed.has(id+'.webp') || !packed.has(id+'-s.webp')))
  throw Error('Incomplete media archive');

// Generate lightweight derivatives locally. Keep the originals for the lightbox.
const previews = join(output, 'preview');
mkdirSync(previews, { recursive: true });
// Preserve the 45% horizontal focal point used by the narrow hero layout.
write(join(previews, 'lake-mobile.webp'), await sharp('public/design/lake.jpeg')
  .extract({ left:414, top:0, width:1000, height:1080 }).webp({quality:80}).toBuffer());
const sets = new Map();
function resize(key, widths) {
  sets.set(key, new Set([...(sets.get(key) || []), ...widths]));
}
for (const group of Object.values(collections)) for (const [key] of group) resize(key, [120]);
for (const t of tours) if (t.image) resize(t.image, [420, 760]);
for (const t of Object.values(JSON.parse(readFileSync('src/data/featured.json', 'utf8')))) resize(t.image,[420]);
resize('lake', [1280]);
resize('5', [960]);
resize('ski', [1200]);
resize('9', [520]);
for (const [key, widths] of sets) {
  const input = readFileSync('public' + picture(key));
  const signature = createHash('sha256').update(input).update('webp80-v1').digest('hex');
  const stamp = join('.astro', 'preview-' + key + '.txt');
  const cached = existsSync(stamp) && readFileSync(stamp, 'utf8') === signature;
  for (const width of widths) {
    const file = join(previews, key + '-' + width + '.webp');
    if (!cached || !existsSync(file))
      write(file, await sharp(input).resize({width, withoutEnlargement: true}).webp({quality: 80}).toBuffer());
  }
  mkdirSync('.astro', {recursive:true});
  writeFileSync(stamp, signature);
}

// Render the decorative contour lines once, outside the browser.
const lines = Array.from({ length: 34 }, (_, i) => {
  const r = 65 + i * 20;
  const d = Array.from({ length: 97 }, (_, j) => {
    const a = (j * Math.PI) / 48,
      f =
        r *
        (1 + 0.12 * Math.sin(3 * a + r / 480) + 0.085 * Math.cos(5 * a) + 0.02 * Math.sin(9 * a + r / 120));
    return (
      (j ? 'L' : 'M') +
      (1260 + f * Math.cos(a) * 1.12).toFixed(1) +
      ' ' +
      (382 + f * Math.sin(a) - 0.36 * f * Math.cos(a)).toFixed(1)
    );
  }).join('');
  return '<path d="' + d + 'Z"/>';
}).join('');

write(join(output, 'contours.svg'), Buffer.from(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1400 760" preserveAspectRatio="xMaxYMid slice" fill="none" stroke="#87dbff" stroke-width=".8">' + lines + '</svg>',
));
