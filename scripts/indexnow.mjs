import { readFileSync, writeFileSync } from 'node:fs';
import { siteConfig } from '../src/config/site.mjs';

const key = process.env.INDEXNOW_KEY;
const [action, ...paths] = process.argv.slice(2);
if (action === 'prepare' && !key) process.exit(0);
if (!key || !/^[A-Za-z0-9-]{8,128}$/.test(key)) throw Error('INDEXNOW_KEY fehlt oder ist ungültig.');
const file = key + '.txt';
if (action === 'prepare') {
  writeFileSync('dist/' + file, key, { flag: 'wx' });
  process.exit(0);
}
if (!['send', 'check'].includes(action) || !paths.length)
  throw Error('Bitte check oder send und geänderte Pfade angeben, z. B. check /journal/ /tourenrechner/.');
const host = new URL(siteConfig.url).host;
const urlList = [...new Set(paths.map(path => {
  if (!/^\/(?:[a-z0-9_-]+\/)*$/.test(path)) throw Error('Nur öffentliche Seitenpfade mit abschließendem Slash angeben.');
  return new URL(path, siteConfig.url).href;
}))];
if (urlList.length > 10000) throw Error('Zu viele URLs.');
if (readFileSync('dist/' + file, 'utf8') !== key) throw Error('Abweichender Schlüssel im Build.');
console.log(urlList.length + ' URLs für ' + host);
if (action === 'check') process.exit(0);
const keyLocation = siteConfig.url + '/' + file;
const live = await fetch(keyLocation, {redirect:'error', signal:AbortSignal.timeout(10000)});
if (!live.ok || (await live.text()).trim() !== key) throw Error('Schlüssel auf der Live-Domain fehlt.');
const result = await fetch('https://api.indexnow.org/indexnow', {
  method:'POST', headers:{'Content-Type':'application/json; charset=utf-8'},
  body:JSON.stringify({host, key, keyLocation, urlList}), signal:AbortSignal.timeout(20000),
});
if (!result.ok) throw Error('IndexNow HTTP ' + result.status);
console.log('IndexNow HTTP ' + result.status);
