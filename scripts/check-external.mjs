// Weekly network check, following the Goldenes Lamm workflow.
// HTTP 404/410 and DNS errors require two matching results; blocks and
// temporary failures are reported separately for manual editorial review.
import { readFileSync, readdirSync } from 'node:fs';
import { writeFile, appendFile } from 'node:fs/promises';
import { setTimeout as wait } from 'node:timers/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parse } from 'parse5';
import { siteConfig } from '../src/config/site.mjs';

export function addExternalLink(links, href, page) {
  if (!href || !/^(?:https?:)?\/\//i.test(href)) return;
  const url = new URL(href, siteConfig.url);
  // Same-site absolute links are covered by the internal site audit.
  if (['matthias-kuhn.at', 'www.matthias-kuhn.at'].includes(url.hostname)) return;
  url.hash = '';
  if (!links.has(url.href)) links.set(url.href, new Set());
  links.get(url.href).add(page);
}
function collect(node, page, links) {
  if (node.tagName === 'a') addExternalLink(links, node.attrs.find(a=>a.name==='href')?.value, page);
  for (const child of node.childNodes || []) collect(child, page, links);
}
export function collectLinks(dist = 'dist') {
  const links = new Map();
  for (const file of readdirSync(dist, { recursive:true }).filter(f=>f.endsWith('.html')).sort())
    collect(parse(readFileSync(dist + '/' + file, 'utf8')), '/' + file.replace(/index\.html$/, ''), links);
  return links;
}

async function probe(url) {
  try {
    const response = await fetch(url, {
      signal: AbortSignal.timeout(12_000), redirect:'follow',
      headers: { 'User-Agent': 'Matthias-Kuhn-Linkcheck/1.0 (+https://matthias-kuhn.at/)' },
    });
    await response.body?.cancel();
    return { status: response.status, detail: 'HTTP ' + response.status };
  } catch (error) {
    return { detail: error.name === 'TimeoutError' ? 'Zeitüberschreitung' : error.cause?.code ?? 'Verbindungsfehler' };
  }
}
export async function checkTarget(url, request=probe, pause=wait) {
  const first = await request(url);
  if (first.status >= 200 && first.status < 300) return {level:'ok'};
  if ([401,403,429].includes(first.status)) return {level:'warning',detail:first.detail};
  await pause(2_000);
  const second = await request(url);
  if (second.status >= 200 && second.status < 300) return {level:'ok'};
  const confirmed = first.detail === second.detail;
  const missing = [404,410].includes(second.status) || second.detail === 'ENOTFOUND';
  return {level:confirmed && missing ? 'error' : 'warning',
    detail:confirmed ? second.detail : `${first.detail} → ${second.detail}`};
}

export async function checkExternalLinks(links) {
  if (!links.size) throw new Error('Keine externen Links im Build gefunden.');
  console.log(`Prüfe ${links.size} externe Linkziele …`);
  const hosts = Map.groupBy(links.keys(), url=>new URL(url).hostname).values();
  const results = new Map();
  async function worker() {
    for (const group of hosts) {
      for (const url of group) results.set(url, await checkTarget(url));
    }
  }
  await Promise.all(Array.from({length:5}, worker));
  const failures=[], warnings=[];
  for (const [url,pages] of links) {
    const {level,detail} = results.get(url);
    if (level==='ok') continue;
    const sources = [...pages].sort();
    const item = {url,detail,sources};
    (level==='error'?failures:warnings).push(item);
    const message = `${detail} – ${url} auf ${sources.join(', ')}`;
    const escaped = message.replaceAll('%','%25').replaceAll('\r','%0D').replaceAll('\n','%0A');
    console.log(process.env.GITHUB_ACTIONS ? `::${level}::${escaped}` : `${level} ${message}`);
  }
  const counts = `${links.size} geprüft · ${links.size-failures.length-warnings.length} erreichbar · ${failures.length} Fehler · ${warnings.length} manuell prüfen`;
  console.log(counts);
  const list = (items)=>items.length ? items.flatMap(({url,detail,sources})=>[
    `- **${detail}** <${url}>  `,
    '  Verlinkt auf: '+sources.map(page=>`[${page}](${new URL(page,siteConfig.url)})`).join(', '),
  ]) : ['Keine.'];
  const report = ['## Externe Links','',counts,'','### Wiederholt nicht erreichbar','',...list(failures),'',
    '### Manuell prüfen','',...list(warnings),'',
    'HTTP-Fehler sind eine Momentaufnahme. Insbesondere Social-Media-Links können eine Anmeldung verlangen. Auch ein HTTP 200 beweist nicht, dass historische Inhalte noch vorhanden sind.',''].join('\n');
  if (process.env.GITHUB_STEP_SUMMARY) await appendFile(process.env.GITHUB_STEP_SUMMARY, report+'\n');
  if (process.env.LINK_REPORT_PATH) await writeFile(process.env.LINK_REPORT_PATH,report);
  if (failures.length) process.exitCode=1;
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  await checkExternalLinks(collectLinks());
}
