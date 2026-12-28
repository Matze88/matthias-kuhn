import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { parse } from 'parse5';
import { siteConfig as site } from '../src/config/site.mjs';
import { lastModified } from '../src/lib/dates.mjs';

const read = file => readFileSync('dist/' + file, 'utf8');
const inventory = JSON.parse(readFileSync('src/content/journal.json', 'utf8'));
const posts = new Map(inventory.filter(e => e.kind === 'post').map(e => [e.path, e]));
const sitemap = read('sitemap-0.xml');
const llms = read('llms.txt');
const titles = new Set(), descriptions = new Set();
const localPath = url => {
  const u = new URL(url, site.url);
  assert.equal(u.origin, site.url);
  return u.pathname.slice(1);
};
const robotRules = read('robots.txt');
assert.ok(robotRules.includes('Sitemap: ' + site.url + '/sitemap-index.xml'));
for (const path of ['journal/', 'tourenrechner/', 'about/', 'touren/fsf-munich-spring-classic/']) {
  assert.ok(llms.includes('(' + site.url + '/' + path + ')'));
  assert.ok(sitemap.includes('<loc>' + site.url + '/' + path + '</loc>'));
}
for (const [,url] of llms.matchAll(/\]\((https?:[^)]+)\)/g)) {
  const path = localPath(url);
  assert.ok(existsSync('dist/' + path + (path.endsWith('/') || path === '' ? 'index.html' : '')), url);
}
const dates = new Map([...sitemap.matchAll(/<loc>([^<]+)<\/loc><lastmod>([^<]+)<\/lastmod>/g)]
  .map(([,url,date])=>[url, Date.parse(date)]));
function* elements(node) {
  if (node.tagName) yield node;
  for (const child of node.childNodes || []) yield* elements(child);
}
const attr = (node,key) => node?.attrs.find(a=>a.name===key)?.value;
for (const file of readdirSync('dist',{recursive:true}).filter(f=>f.endsWith('.html'))) {
  const path = '/' + file.replace(/index\.html$/, '');
  const raw = read(file);
  const tags = [...elements(parse(raw))];
  const title = tags.find(t=>t.tagName==='title')?.childNodes[0]?.value;
  const meta = key => attr(tags.find(t=>t.tagName==='meta' && [attr(t,'name'),attr(t,'property')].includes(key)),'content');
  const schemas = tags.filter(t=>attr(t,'type')==='application/ld+json').map(t=>JSON.parse(t.childNodes[0].value));
  const schema = type => schemas.find(s=>s['@type']===type);
  if (!meta('robots')?.includes('noindex')) {
    assert.match(meta('robots'), /max-image-preview:large/);
    assert.ok(title && !titles.has(title), 'Duplicate title ' + path);
    assert.ok(meta('description') && !descriptions.has(meta('description')), 'Duplicate description ' + path);
    titles.add(title);
    descriptions.add(meta('description'));
  }
  assert.ok(existsSync('dist/' + localPath(meta('og:image'))), 'Missing share image ' + path);
  assert.ok(raw.includes('href="/tourenrechner/"'), 'Missing planner link ' + path);
  if (path === '/about/') assert.equal(schema('ProfilePage').mainEntity['@id'], schema('Person')['@id']);
  if (path === '/tourenrechner/') {
    assert.equal(schema('WebApplication').url, site.url + path);
    assert.equal(tags.filter(t=>attr(t,'data-example')).length,3);
  }
  if (posts.has(path)) {
    const post = posts.get(path), article = schema('Article');
    assert.equal(article.publisher['@id'], schema('Person')['@id']);
    assert.doesNotMatch(meta('description'), /Fotos von Matthias Kuhn/);
    if (post.guestAuthor) {
      assert.deepEqual(article.author, { '@type': 'Person', name: post.guestAuthor });
      assert.ok(raw.includes('Gastbeitrag von ' + post.guestAuthor), path);
      assert.ok(!tags.some(t=>attr(t,'rel')==='author'), path + ' links to the publisher as author');
    } else {
      assert.equal(article.author.name, site.name);
      assert.equal(article.author.url, site.url + '/about/');
      assert.equal(article.author['@id'], schema('Person')['@id']);
    }
    assert.equal(article.dateModified, lastModified(post));
    assert.ok(Date.parse(article.dateModified) >= Date.parse(article.datePublished));
    if (!post.noindex) assert.equal(dates.get(site.url + path), Date.parse(article.dateModified), path);
  }
}
console.log('SEO verified for ' + titles.size + ' indexable pages, ' + dates.size + ' content dates and llms.txt.');
