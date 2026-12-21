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
let pending;
export function getIndex() {
  if (!pending)
    pending = fetch('/suche.json')
      .then((r) => {
        if (!r.ok) throw Error('Index fehlt');
        return r.json();
      })
      .then((rows) =>
        rows.map((s) => {
          const t = tourBy(s.id);
          const haystack = normalize(
            [s.title, s.keywords, s.cat, s.date, s.desc, t?.sport, t?.name, t?.km, t?.tip].join(' '),
          );
          return { ...s, haystack };
        }),
      )
      .catch((err) => {
        pending = undefined;
        throw err;
      });
  return pending;
}
export function lookup(index, q, topic = 'Alle') {
  const tokens = normalize(q).split(/\s+/);
  return index.filter(
    (s) => (topic === 'Alle' || topic === s.cat) && tokens.every((token) => s.haystack.includes(token)),
  );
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
