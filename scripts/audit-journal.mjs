import { strict as assert } from 'node:assert';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { parse, parseFragment } from 'parse5';
import { siteConfig } from '../src/config/site.mjs';
import { collections, tours, slides } from '../src/data/tours.js';
import { lookup, prepareIndex } from '../src/scripts/search.js';

const read = (file) => readFileSync(file, 'utf8');
const parseJSON = (file) => JSON.parse(read(file));
const docs = parseJSON('src/content/journal.json');
const photos = parseJSON('src/content/photos.json');
for (const [id, photo] of Object.entries(photos)) {
  assert.ok(photo.alt?.trim(), 'Missing archive alt text for ' + id);
}
for (const items of Object.values(collections)) {
  for (const [key, alt] of items) assert.ok(alt?.trim(), 'Missing homepage gallery alt text for ' + key);
}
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
const historicalTargets = new Set(), activeTargets = new Set();
const vasaResult = 'https://results.vasaloppet.se/2026/?content=detail&fpid=search&pid=search&idp=0000171678885900001C5456&lang=EN&event=VL_999999167888590000000301';
let vasaResultFound = false;
const found = new Set();
const archive = new Set();
const idsByPage = new Map(),
  hashes = new Map();
const output = readdirSync('dist', { recursive: true });
const pages = output.filter((f) => f.endsWith('.html'));
assert.ok(!output.some((f) => /\.(?:fit|gpx)(?:\.gz)?$/i.test(f)), 'Raw track in build');
const profiles = parseJSON('src/data/profiles.json');
assert.ok(profiles.muenchen && profiles['wp-5966'], 'Expected both RC Reutte tours');
for (const [id, lines] of Object.entries(profiles)) {
  const tour = tours.find((t) => t.id === id);
  assert.ok(tour && docs.some((entry) => entry.id === id), 'Unknown tour ' + id);
  assert.ok(Array.isArray(lines) && lines.length > 0);
  let progress = 0;
  for (const line of lines) {
    assert.ok(Array.isArray(line) && line.length >= 2 && line[0][2] > progress, 'Invalid segment ' + id);
    for (const point of line) {
      assert.ok(Array.isArray(point) && point.length === 4 && point.every(Number.isInteger));
      const [x, y, fraction, height] = point;
      assert.ok(x >= 0 && x <= 444 && y >= 0 && y <= 224, 'Invalid sketch position ' + id);
      assert.ok(fraction >= progress && fraction < 1000 && height % 5 === 0, 'Invalid profile ' + id);
      progress = fraction;
    }
  }
}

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

assert.equal(sourceKeys.size, 237, 'Expected 237 retained WordPress entries');
assert.equal(posts.filter((e) => e.wpId).length, 227);
assert.equal(byPath.size, docs.length, 'Duplicate URLs');
const searchable = docs.filter(e => e.kind === 'post' || tours.some(t=>t.id===e.id));
assert.deepEqual(search.map((s) => s.url).sort(), searchable.map((e) => e.path).sort(), 'Incomplete search index');
const index = prepareIndex(search);
const vasa = lookup(index, '  VaSa  ');
assert.equal(lookup(index, '').length, searchable.length);
assert.equal(lookup(index, 'Munich Spring Classic', 'Rennrad')[0].id,'springclassics');
assert.equal(lookup(index, 'Langlauflehrer Seefeld', 'Langlauf')[0].id,'nordic-opening');
assert.ok(vasa.length >= 40, 'Missing full-text matches for vasa');
assert.match(vasa[0].title, /vasa/i);
assert.ok(vasa.some((item) => item.url === '/2020/02/premiere-toblach-cortina/'), 'Missing body match');
assert.ok(lookup(index, 'vasaloppet 2018', 'Langlauf').some(
  (item) => item.url === '/2018/03/vasaloppet-2018-rennbericht/',
));
assert.ok(lookup(index, 'vasa', 'Rennrad').every((item) => item.cat === 'Rennrad'));
const byId = new Map(posts.map(post => [post.id, post]));
assert.equal(byId.get('wp-596').guestAuthor, 'Sabine');
assert.equal(byId.get('daheim').guestAuthor, 'Matthias’ Partnerin');
for (const [topic, ids] of [['MTB', [17, 21, 109]], ['Langlauf', [24, 141, 163]]]) {
  const matches = lookup(index, '', topic);
  for (const id of ids) assert.ok(matches.some(item => item.id === 'wp-' + id), 'Wrong topic for ' + id);
}
for (const [id, km, gpsKm] of [['wp-5966',230,251.4], ['wp-5518',42,41.8], ['wp-1557',42,40.7]]) {
  const tour = tours.find(t=>t.id===id);
  assert.equal(tour.km,km);
  assert.equal(tour.gpsKm,gpsKm);
  const html = read('dist' + byId.get(id).path + 'index.html');
  assert.ok(html.includes('Zeit für ' + km + ' km berechnen'), id);
  assert.ok(html.includes('GPS-Track</dt><dd>' + gpsKm.toLocaleString('de-AT') + ' km'), id);
}
const vasaPhotos = byId.get('wp-887').blocks.flatMap(b=>b.photos || []);
assert.equal(vasaPhotos.length,16);
assert.ok(vasaPhotos.every(id=>photos[id].caption.trim()));
assert.equal(photos['910'].caption,'In Smågan war die Welt noch in Ordnung');
assert.match(photos['909'].caption,/Magnus Östh/);
assert.match(byId.get('pitz').description,/ersten Teilnahme an den Pitz Nordics/);
// Check the public build against the historical Search Console inventory.
const htaccess = read('dist/.htaccess');
assert.equal(htaccess, read('public/.htaccess'));
// Only unconditional legacy routes are evaluated here. Host and filesystem rules need Apache.
const rules = htaccess.split(/\r?\n/).filter((line, i, lines) =>
  line.startsWith('RewriteRule ') && !lines[i-1]?.startsWith('RewriteCond ')
).map(line => {
  const [, pattern, target, flags] = line.split(' ');
  return { regex: new RegExp(pattern), target, flags };
});
const ruleFor = path => rules.find(({regex}) => regex.test(path.slice(1)));
const gone = ['/zinseszinsrechner/', '/p2p-kredite-vergleich-oesterreich/',
  '/fusion_tb_category/content/', '/element_category/sections/'];
for (const path of gone) {
  assert.match(ruleFor(path)?.flags || '', /\bG\b/, path);
  assert.ok(!existsSync('dist' + path + 'index.html') && !sitemap.includes(siteConfig.url + path));
}
const redirects = new Map([
  ['/author/matze/', '/about/'], ['/author/matze/page/2/', '/journal/'],
  ['/news/', '/journal/'], ['/news/page/38/', '/journal/'], ['/journal/page/2/', '/journal/'],
  ['/category/news/', '/journal/'], ['/category/bilder/page/3/', '/journal/bilder/'],
  ['/category/projekte/page/2/', '/projekte/'], ['/category/projekte/vasa2014/page/3/', '/projekte/vasa2014/'],
  ['/tag/wettkampf/page/9/', '/tag/wettkampf/'], ['/feed/', '/feed.xml'],
  ['/sport/werdegang/', '/about/'], ['/sport/ergebnisse/', '/about/ergebnisse/'],
]);
for (const name of ['sitemap_index', 'sitemap', 'wp-sitemap', 'post-sitemap', 'page-sitemap',
  'category-sitemap', 'post_tag-sitemap', 'author-sitemap', 'fusion_tb_category-sitemap', 'element_category-sitemap']) {
  redirects.set('/' + name + '.xml', '/sitemap-index.xml');
}
for (const path of indexed) {
  if (gone.includes(path)) continue;
  const target = path.replace(/page\/\d+\/$/, '').replace(/^\/(?:category\/)?news\/$/, '/journal/')
    .replace(/^\/category\/projekte\//, '/projekte/');
  if (path !== target) redirects.set(path, target);
  else assert.ok(existsSync('dist' + path + 'index.html'), 'Missing indexed path ' + path);
}
for (const [path, target] of redirects) {
  const rule = ruleFor(path);
  assert.ok(rule?.flags.includes('R=301'), 'Missing permanent redirect ' + path);
  assert.equal(path.slice(1).replace(rule.regex, rule.target), target, path);
  assert.ok(!ruleFor(target) && existsSync('dist' + target + (target.endsWith('/') ? 'index.html' : '')), target);
}
assert.doesNotMatch(sitemap, /matthias-kuhn\.at\/(?:news|category)\/|\/page\/\d+\//);
assert.equal((read('dist/feed.xml').match(/<item>/g) || []).length, 20);
for (const file of pages) {
  const path = '/' + file.replace(/index\.html$/, '');
  const html = read('dist/' + file);
  assert.ok(!ruleFor(path), 'Generated page shadowed by a rewrite ' + path);
  assert.ok(html.includes('href="/journal/"'), 'Missing journal link on ' + path);
  if (path === '/') assert.equal((html.match(/class="post"/g) || []).length, 6);
  if (path === '/journal/') {
    assert.doesNotMatch(html, /class="(?:archive-intro|archive-tools|pagination|more-row)"|<a [^>]*href="\/feed.xml"/);
    assert.ok(html.includes('id="topics"') && html.includes('id="query"'));
  }
  if (path === '/about/') {
    for (const id of ['3424','5214','3422','3423','3421','3530','3531','3532','3533'])
      assert.ok(html.includes('/fotos/' + id + '-s.webp'), 'Missing biography photo ' + id);
  }
  const doc = parse(html);
  const nodes = [...walk(doc)];
  if (path === '/') {
    const albums = nodes.filter(n=>get(n,'data-album')).map(n=>JSON.parse(get(n,'data-album')));
    assert.equal(albums.length, slides.length);
    assert.equal(nodes.filter(n=>get(n,'class')?.split(' ').includes('frame')).length, slides.length);
    for (const [i, slide] of slides.entries()) {
      const album = albums[i];
      assert.ok(album.length && nodes.some(n=>get(n,'href') === byId.get(slide.id).path),slide.id);
      for (const item of album) {
        assert.ok(item.alt && existsSync('dist'+item.src) && existsSync('dist'+item.thumb),item.src);
        if (slide.id === 'pitz') {
          assert.match(item.caption, /Tourismusverband Pitztal/);
          if (/finish/.test(item.src)) assert.match(item.caption, /Severin Wegener/);
          if (/start|snow/.test(item.src)) assert.match(item.caption, /Chris Riefenberg/);
        }
        if (slide.id === 'ran') {
          const key = item.src.match(/^\/fotos\/(\d+)\.webp$/)[1];
          assert.equal(item.alt,photos[key].alt);
          assert.equal(item.caption,photos[key].caption);
        }
      }
    }
  }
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
    const historicalUrl = get(n, 'data-historical-url');
    if (historicalUrl) {
      assert.equal(n.tagName, 'span', 'Historical reference must not be a link on ' + path);
      assert.match(text(n), /\(historischer Verweis\)$/);
      assert.ok(!get(n, 'href') && ![...walk(n)].some(child => child.tagName === 'a'));
      const original = new URL(historicalUrl);
      original.hash = '';
      historicalTargets.add(original.href);
    }
    if (n.tagName === 'a') {
      const href = get(n, 'href');
      assert.ok(href && !/^javascript:/i.test(href), 'Invalid href on ' + path);
      const u = new URL(href, siteConfig.url + path);
      if (path === '/2014/03/mein-erster-vasaloppet/' && u.href === vasaResult) vasaResultFound = true;
      if (u.origin !== siteConfig.url) {
        const target = new URL(u);
        target.hash = '';
        activeTargets.add(target.href);
      }
      if (u.origin === siteConfig.url && u.hash) hashes.set(u.pathname + u.hash, path);
      if (path === '/journal/' && byPath.get(href)?.kind === 'post') archive.add(href);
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
  // The home and journal indexes also use data-entry, but their linked thumbnails are decorative.
  for (const img of pageBody.tagName === 'article' ? walk(pageBody) : []) {
    if (img.tagName !== 'img') continue;
    const id = get(img, 'src')?.match(/^\/fotos\/(\d+)(?:-s)?\.webp$/)?.[1];
    if (!id) continue;
    const alt = get(img, 'alt');
    assert.ok(alt?.trim(), 'Missing article image description ' + id + ' on ' + path);
    // Images linking to another site describe their destination.
    const parent = img.parentNode;
    if (parent.tagName === 'a' && !get(parent, 'data-photo')) continue;
    assert.equal(alt, photos[id]?.alt, 'Outdated alt text for ' + id + ' on ' + path);
  }
  // These migrated inline elements used to render as one glued-together word.
  // Check the actual visible text, not the whitespace-free comparison below.
  const readableText = text(pageBody).replace(/\s+/gu, ' ');
  if (path === '/2018/01/pustertaler-skimarathon/')
    assert.ok(readableText.includes('Presse: Rundschau (historischer Verweis) Bezirks Blätter'), 'Missing spacing in press links');
  if (path === '/2019/01/dolomitenlauf-2018-abkuerzen-erlaubt/')
    assert.ok(readableText.includes('www.thomas-steurer.at Nachtrag offizielles Ergebnis Worldloppet Platz 2:'), 'Missing spacing after link');
  if (path === '/2013/11/neuer-rekord-im-bankdruecken/')
    assert.ok(readableText.includes('Rekord: 100kg Mein Kraftniveau'), 'Missing spacing after emphasis');
  const rendered = normalized(pageBody);
  if (entry.id === 'wp-5086') assert.ok(rendered.includes('1LiterHOLMENKOLNaturalBikeWash'));
  if (entry.id === 'wp-1338') assert.ok(rendered.includes('4h19m27s'));
  if (entry.id === 'wp-887') assert.ok(rendered.includes('InSmåganwardieWeltnochinOrdnung'));
  for (const block of entry.blocks) {
    if (block.html)
      assert.ok(rendered.includes(normalized(parseFragment(block.html))), 'Missing imported text on ' + path);
    for (const [key, crop] of Object.entries(block.mobilePhotos || {}))
      assert.equal(photos[key].alt, photos[crop].alt, 'Inconsistent alt text for crop ' + crop);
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
assert.ok(historicalTargets.size >= 18, 'Historical references missing');
for (const target of historicalTargets) assert.ok(!activeTargets.has(target), 'Historical target still linked: ' + target);
assert.ok(vasaResultFound, 'Updated Vasaloppet result link missing');
assert.equal(legalPages.size, 0, 'Missing legal pages');
assert.equal(archive.size, posts.length, 'Journal omits posts');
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
