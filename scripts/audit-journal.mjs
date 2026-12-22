import { strict as assert } from 'node:assert';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { parse, parseFragment } from 'parse5';
import { siteConfig } from '../src/config/site.mjs';
import { lookup, prepareIndex } from '../src/scripts/search.js';

const read = (file) => readFileSync(file, 'utf8');
const parseJSON = (file) => JSON.parse(read(file));
const docs = parseJSON('src/content/journal.json');
const photos = parseJSON('src/content/photos.json');
const indexed = parseJSON('src/content/indexed.json');
const search = parseJSON('dist/suche.json');
const sitemap = read('dist/sitemap-0.xml');
const byPath = new Map(docs.map((e) => [e.path, e]));
const posts = docs.filter((e) => e.kind === 'post');
const sourceKeys = new Set(docs.filter((e) => e.wpId).map((e) => e.wpId));
const legalPages = new Map([
  ['/impressum/', ['GISA-Zahl', 'Offenlegung']],
  ['/datenschutzerklaerung/', ['GPX-Dateien', 'Widerspruch', 'Serverprotokoll', 'IONOS SE']],
  ['/cookie-richtlinie/', ['mk-tourenjournal-favoriten-v1', 'mk-skipflege-v1']],
]);
const used = new Set();
const found = new Set();
const archive = new Set();
const idsByPage = new Map(),
  hashes = new Map();
const pages = readdirSync('dist', { recursive: true }).filter((f) => f.endsWith('.html'));

function* walk(node) {
  if (node.tagName) yield node;
  for (const child of node.childNodes || []) yield* walk(child);
}
function get(node, name) {
  return node.attrs.find((a) => a.name === name)?.value;
}
function text(node) {
  return node.nodeName === '#text' ? node.value : (node.childNodes || []).map(text).join('');
}
function normalized(node) {
  return text(node).replace(/\s+/gu, '');
}

assert.equal(sourceKeys.size, 239, 'Expected 239 original WordPress entries');
assert.equal(posts.filter((e) => e.wpId).length, 227);
assert.equal(byPath.size, docs.length, 'Duplicate URLs');
assert.deepEqual(search.map((s) => s.url).sort(), posts.map((e) => e.path).sort(), 'Incomplete search index');
const index = prepareIndex(search);
const vasa = lookup(index, '  VaSa  ');
assert.equal(lookup(index, '').length, posts.length);
assert.ok(vasa.length >= 40, 'Missing full-text matches for vasa');
assert.match(vasa[0].title, /vasa/i);
assert.ok(vasa.some((item) => item.url === '/2020/02/premiere-toblach-cortina/'), 'Missing body match');
assert.ok(lookup(index, 'vasaloppet 2018', 'Langlauf').some(
  (item) => item.url === '/2018/03/vasaloppet-2018-rennbericht/',
));
assert.ok(lookup(index, 'vasa', 'Rennrad').every((item) => item.cat === 'Rennrad'));
for (const path of indexed)
  assert.ok(existsSync('dist' + path + 'index.html'), 'Missing indexed path ' + path);
for (const file of pages) {
  const path = '/' + file.replace(/index\.html$/, '');
  const html = read('dist/' + file);
  const doc = parse(html);
  const nodes = [...walk(doc)];
  const ids = new Set();
  idsByPage.set(path, ids);
  assert.doesNotMatch(
    html,
    /\[\/?(?:fusion_[a-z_]+|gallery|caption|contact-form-7|rcb-cookie-policy)\b|\bwp-admin\b|\bflamingo_inbound\b/i,
    file,
  );
  let pageBody;
  for (const n of nodes) {
    const id = get(n, 'id');
    if (id) {
      assert.ok(!ids.has(id), 'Duplicate anchor ' + id + ' on ' + path);
      ids.add(id);
    }
    if (get(n, 'data-entry')) pageBody = n;
    if (n.tagName === 'link' && get(n, 'rel') === 'canonical')
      assert.equal(get(n, 'href'), siteConfig.url + path);
    if (n.tagName === 'a') {
      const href = get(n, 'href');
      assert.ok(href && !/^javascript:/i.test(href), 'Invalid href on ' + path);
      const u = new URL(href, siteConfig.url + path);
      if (u.origin === siteConfig.url && u.hash) hashes.set(u.pathname + u.hash, path);
      if (path.startsWith('/news/') && byPath.get(href)?.kind === 'post') archive.add(href);
    }
    const refs = [get(n, 'src'), ...(get(n, 'srcset') || '').split(',').map((s) => s.trim().split(' ')[0])];
    if (n.tagName === 'link' && ['icon', 'preload', 'alternate', 'stylesheet'].includes(get(n, 'rel')))
      refs.push(get(n, 'href'));
    for (const ref of refs.filter(Boolean)) {
      assert.ok(
        ref.startsWith('/') && existsSync('dist' + ref),
        'Missing local asset ' + ref + ' on ' + path,
      );
      const photo = ref.match(/^\/fotos\/(\d+)(?:-s)?\.webp$/);
      if (photo) used.add(photo[1]);
    }
  }
  if (legalPages.has(path)) {
    const body = nodes.find((n) => get(n, 'class') === 'legal');
    assert.ok(body, 'Missing legal notice on ' + path);
    const notice = text(body);
    for (const term of legalPages.get(path)) assert.ok(notice.includes(term), path + ' lacks ' + term);
    assert.doesNotMatch(notice, /Privacy Shield|Facebook Pixel|Google Analytics|Matomo/i, path);
    legalPages.delete(path);
  }
  const entry = byPath.get(path);
  if (!entry) continue;
  assert.equal(pageBody && get(pageBody, 'data-entry'), entry.id, 'Wrong entry at ' + path);
  found.add(entry.id);
  const rendered = normalized(pageBody);
  for (const block of entry.blocks) {
    if (block.html)
      assert.ok(rendered.includes(normalized(parseFragment(block.html))), 'Missing imported text on ' + path);
    for (const key of block.photos || [])
      assert.ok(html.includes('data-photo="' + key + '"'), 'Missing gallery image ' + key + ' on ' + path);
  }
  if (entry.kind === 'post') assert.ok(rendered.includes(entry.title.replace(/\s+/gu, '')), path);
  assert.equal(
    sitemap.includes('<loc>' + siteConfig.url + path + '</loc>'),
    !entry.noindex,
    'Sitemap ' + path,
  );
}
for (const [target, source] of hashes) {
  const [path, id] = target.split('#');
  assert.ok(idsByPage.get(path)?.has(decodeURIComponent(id)), 'Broken target ' + target + ' on ' + source);
}
assert.equal(legalPages.size, 0, 'Missing legal pages');
assert.equal(archive.size, posts.length, 'News archive omits posts');
assert.equal(found.size, docs.length);
for (const key of Object.keys(photos)) {
  assert.ok(used.has(key), 'Missing original image ' + key);
  for (const suffix of ['.webp', '-s.webp'])
    assert.ok(existsSync('dist/fotos/' + key + suffix), key + suffix);
}
console.log(
  'Verified ' +
    posts.length +
    ' posts, ' +
    (found.size - posts.length) +
    ' pages, ' +
    indexed.length +
    ' indexed paths, ' +
    used.size +
    ' images and previews across ' +
    pages.length +
    ' HTML documents.',
);
