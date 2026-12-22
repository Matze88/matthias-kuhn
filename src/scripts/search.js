import { tourBy } from '../data/tours.js';
import { I } from '../data/icons.js';

const normalize = (s) =>
  s
    .toLowerCase()
    .replaceAll('ä', 'ae')
    .replaceAll('ö', 'oe')
    .replaceAll('ü', 'ue')
    .replaceAll('ß', 'ss')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
export function prepareIndex(rows) {
  if (!Array.isArray(rows) || !rows.length) throw Error('Suchindex ist leer');
  return rows.map((s) => {
    const t = tourBy(s.id);
    const title = normalize(s.title);
    const metadata = [s.keywords, s.cat, s.date, s.desc, t?.sport, t?.name, t?.km, t?.tip];
    return { ...s, searchTitle: title, haystack: title + ' ' + normalize(metadata.join(' ')) };
  });
}
let pending;
export function getIndex() {
  if (!pending)
    pending = fetch('/suche.json', { cache: 'no-cache' })
      .then((r) => {
        if (!r.ok) throw Error('Index fehlt');
        return r.json();
      })
      .then(prepareIndex)
      .catch((err) => {
        pending = undefined;
        throw err;
      });
  return pending;
}
export function lookup(index, q, topic = 'Alle') {
  const query = normalize(q);
  const tokens = query.split(/\s+/);
  const titles = [], others = [];
  for (const item of index) {
    if (topic !== 'Alle' && topic !== item.cat) continue;
    if (!tokens.every((token) => item.haystack.includes(token))) continue;
    // Keep publication order within each group, including an unfiltered journal.
    if (query && tokens.every((token) => item.searchTitle.includes(token))) titles.push(item);
    else others.push(item);
  }
  return titles.concat(others);
}
export function bookmark(s) {
  const button = document.createElement('button');
  button.className = 'ico';
  button.dataset.save = s.id;
  button.setAttribute('aria-label', s.title + ' merken');
  button.innerHTML = I('bookmark');
  return button;
}
export function visual(s) {
  if (!s.image) {
    const placeholder = document.createElement('span');
    placeholder.className = 'text-cover';
    placeholder.innerHTML = I('mountain');
    placeholder.append(s.cat);
    return placeholder;
  }
  const img = new Image(620, 370);
  img.loading = 'lazy';
  img.alt = '';
  img.src = s.image;
  return img;
}
export const refresh = () => document.dispatchEvent(new Event('journal:refresh'));
