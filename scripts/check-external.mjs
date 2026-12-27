// Optional network check. A blocked or expired response needs editorial review.
import { readFileSync, readdirSync } from 'node:fs';
import { parse } from 'parse5';
import { siteConfig } from '../src/config/site.mjs';

const links = new Map();
function collect(node, page) {
  if (node.tagName === 'a') {
    const href = node.attrs.find(a=>a.name==='href')?.value;
    if (href && /^https?:\/\//i.test(href)) {
      const url = new URL(href);
      url.hash = '';
      if (url.origin !== siteConfig.url && !links.has(url.href)) links.set(url.href, page);
    }
  }
  for (const child of node.childNodes || []) collect(child, page);
}
for (const file of readdirSync('dist', { recursive:true }).filter(f=>f.endsWith('.html')))
  collect(parse(readFileSync('dist/' + file, 'utf8')), '/' + file.replace(/index\.html$/, ''));
let failures = 0;
const queue = [...links];
async function status(url, method) {
  const response = await fetch(url, {method, signal:AbortSignal.timeout(10000), redirect:'follow'});
  await response.body?.cancel();
  return response.status;
}
async function check() {
  while (queue.length) {
    const [url, page] = queue.shift();
    let code;
    try {
      code = await status(url, 'HEAD');
      if (code >= 400 && code !== 429) code = await status(url, 'GET');
    } catch (error) {
      code = error.cause?.code || error.name;
    }
    if (!(code >= 200 && code < 400)) {
      console.log(code, page, url);
      failures++;
    }
  }
}
await Promise.all(Array.from({length:4}, check));
console.log(links.size + ' externe Links geprüft, ' + failures + ' Rückmeldungen offen.');
